import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sendEmail, sendTemplatedEmail } from '@/lib/email';
import { cookies } from 'next/headers';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import {
  formatSscDocRef,
  getBusinessProfile,
  getPostcodeSuffix,
} from '@/lib/sscDocuments';
import { generateFeeInvoicePdf } from '@/lib/sscPdf';

async function checkAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return false;
  const payload = await verifyToken(token);
  return payload?.role === 'ADMIN';
}

async function getUserSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return await verifyToken(token);
}

export async function GET(request: Request) {
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const { searchParams } = new URL(request.url);
  const userId = searchParams.get('userId');

  if (session.role !== 'ADMIN') {
    // If a member is requesting, they must provide a userId, and it must be their own
    if (!userId || userId !== session.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
    }
  }

  if (userId) {
    const records = await db.membershipFeeRecord.findMany({ where: { userId } });
    const sorted = [...records].sort((a, b) => b.year - a.year);
    return NextResponse.json(sorted);
  }

  // Only admins can get all records
  const allRecords = await db.membershipFeeRecord.findMany();
  return NextResponse.json(allRecords);
}

export async function POST(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { action, userId, year, baseFee, adminFee, recordId, amountPaid, paidAt } = body;

    if (!userId) {
      return NextResponse.json({ error: 'User ID is required.' }, { status: 400 });
    }

    const user = await db.user.findUnique({ where: { id: userId } });
    if (!user) {
      return NextResponse.json({ error: 'User not found.' }, { status: 404 });
    }

    if (user.role === 'ADMIN') {
      return NextResponse.json({ error: 'Administrators are exempt from membership fees.' }, { status: 400 });
    }

    if (action === 'REQUEST') {
      const parsedYear = Number(year);
      const parsedBase = Number(baseFee) || 0;
      const parsedAdmin = Number(adminFee) || 0;
      const totalFee = parsedBase + parsedAdmin;

      if (!parsedYear || totalFee <= 0) {
        return NextResponse.json({ error: 'Valid membership year and positive fee amounts are required.' }, { status: 400 });
      }

      // Flag if record already exists for this year
      const existingRecords = await db.membershipFeeRecord.findMany({ where: { userId, year: parsedYear } });
      if (existingRecords.length > 0) {
        return NextResponse.json({ error: `A membership fee request has already been created for the year ${parsedYear}.` }, { status: 400 });
      }

      const record = await db.membershipFeeRecord.create({ data: {
        userId,
        year: parsedYear,
        baseFee: parsedBase,
        adminFee: parsedAdmin,
        totalFee: totalFee,
        status: 'PENDING',
        requestedAt: new Date()
      } });

      // Update user fee status flag
      await db.user.update({
        where: { id: userId },
        data: {
          membershipFeeConfirmed: false
        }
      });

      // Send Membership & Administration Fee Invoice (SSC-FI)
      if (user.email) {
        const profile = await getBusinessProfile();
        const now = new Date();
        const memberDisplayId = user.displayId || user.id;
        const docRef = formatSscDocRef('SSC-FI', parsedYear, now.getMonth() + 1, memberDisplayId);
        const issueDateStr = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
        const dueDate = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });
        const unitFee = profile.additionalSlotAdminFee || 10;
        const slotQty = unitFee > 0 ? Math.round(parsedAdmin / unitFee) : 0;
        const vatAmount = profile.vatRate > 0 ? Number(((totalFee * profile.vatRate) / 100).toFixed(2)) : 0;

        const pdfBuffer = await generateFeeInvoicePdf({
          docRef,
          issueDate: issueDateStr,
          memberName: user.name,
          memberDisplayId,
          postcodeSuffix: getPostcodeSuffix(user.postCode),
          membershipYear: parsedYear,
          dueDate,
          baseFee: parsedBase,
          additionalSlotQty: slotQty,
          additionalSlotFeePerUnit: unitFee,
          vatAmount,
          profile,
        });

        const firstName = user.firstName || user.name.split(' ')[0] || user.name;
        await sendEmail({
          to: user.email,
          subject: `Membership & Administration Fee Invoice - ${parsedYear} (${docRef})`,
          body: `Dear <b>${firstName}</b>,\n\nPlease find attached your Membership &amp; Administration Fee Invoice (<b>${docRef}</b>) for <b>${parsedYear}</b>.\n\nYou can also log into your member portal to view and download this invoice at any time:\n<a href="https://www.savveysavers.com/dashboard/documents" style="color: #0E4F45; font-weight: 600;">View &amp; Download in Portal</a>\n\nKind Regards,\n<b>Savvey Savers Network Support</b>`,
          attachments: [
            {
              filename: `${docRef}.pdf`,
              content: pdfBuffer,
              contentType: 'application/pdf',
            },
          ],
        });
      }

      // Create in-app notification
      await db.notification.create({ data: {
        userId,
        message: `Membership Fee request for ${parsedYear} (£${totalFee.toFixed(2)}) has been issued.`,
        type: 'FEE_REQUEST',
        isRead: false,
        createdAt: new Date() } });

      return NextResponse.json({ success: true, record });

    } else if (action === 'EDIT') {
      const parsedBase = baseFee !== undefined ? Number(baseFee) : undefined;
      const parsedAdmin = adminFee !== undefined ? Number(adminFee) : undefined;
      const parsedYear = year !== undefined ? Number(year) : undefined;

      let recordToEdit;
      if (recordId) {
        recordToEdit = await db.membershipFeeRecord.findUnique({ where: { id: recordId } });
      } else if (year) {
        const userRecords = await db.membershipFeeRecord.findMany({ where: { userId, year: Number(year) } });
        recordToEdit = userRecords[0];
      }

      if (!recordToEdit) {
        return NextResponse.json({ error: 'Membership fee record not found.' }, { status: 404 });
      }

      const newBase = parsedBase !== undefined ? parsedBase : recordToEdit.baseFee;
      const newAdmin = parsedAdmin !== undefined ? parsedAdmin : recordToEdit.adminFee;
      const newYear = parsedYear !== undefined ? parsedYear : recordToEdit.year;
      const newTotal = newBase + newAdmin;

      const record = await db.membershipFeeRecord.update({
        where: { id: recordToEdit.id },
        data: {
          baseFee: newBase,
          adminFee: newAdmin,
          year: newYear,
          totalFee: newTotal,
          updatedAt: new Date().toISOString()
        }
      });

      return NextResponse.json({ success: true, record });

    } else if (action === 'RECORD_PAYMENT' || action === 'CONFIRM_PAYMENT') {
      const parsedAmount = Number(amountPaid);
      const parsedBaseFee = baseFee !== undefined ? Number(baseFee) : undefined;
      const parsedAdminFee = adminFee !== undefined ? Number(adminFee) : undefined;
      const paymentDate = paidAt ? new Date(paidAt) : new Date();

      let recordToUpdate;
      if (recordId) {
        recordToUpdate = await db.membershipFeeRecord.findUnique({ where: { id: recordId } });
      } else if (year) {
        const userRecords = await db.membershipFeeRecord.findMany({ where: { userId, year: Number(year) } });
        recordToUpdate = userRecords.find((r) => r.status === 'PENDING') || userRecords[0];
      } else {
        const userRecords = await db.membershipFeeRecord.findMany({ where: { userId } });
        const pendingRecord = userRecords.find((r) => r.status === 'PENDING') || userRecords[0];
        recordToUpdate = pendingRecord;
      }

      if (recordToUpdate) {
        const finalBase = parsedBaseFee !== undefined ? parsedBaseFee : recordToUpdate.baseFee;
        const finalAdmin = parsedAdminFee !== undefined ? parsedAdminFee : recordToUpdate.adminFee;
        const finalTotal = parsedAmount || (finalBase + finalAdmin);
        await db.membershipFeeRecord.update({
          where: { id: recordToUpdate.id },
          data: {
            status: 'PAID',
            baseFee: finalBase,
            adminFee: finalAdmin,
            totalFee: finalTotal,
            paidAt: paymentDate
          }
        });
      } else {
        // Create paid record if none existed
        const finalBase = parsedBaseFee !== undefined ? parsedBaseFee : (parsedAmount || 0);
        const finalAdmin = parsedAdminFee !== undefined ? parsedAdminFee : 0;
        const finalTotal = parsedAmount || (finalBase + finalAdmin);
        await db.membershipFeeRecord.create({ data: {
          userId,
          year: year ? Number(year) : new Date().getFullYear(),
          baseFee: finalBase,
          adminFee: finalAdmin,
          totalFee: finalTotal,
          status: 'PAID',
          requestedAt: paymentDate,
          paidAt: paymentDate
        } });
      }

      // Mark user fee confirmed
      await db.user.update({
        where: { id: userId },
        data: {
          membershipFeeConfirmed: true,
          membershipFeeConfirmedAt: paymentDate
        }
      });

      // Email notifications for membership fee confirmation are disabled per admin preference
      // In-app notifications remain active so members see confirmation when logging into the platform

      // Create in-app notification
      await db.notification.create({ data: {
        userId,
        message: `Your membership fee payment of £${(parsedAmount || recordToUpdate?.totalFee || 0).toFixed(2)} has been confirmed.`,
        type: 'FEE_PAID',
        isRead: false,
        createdAt: new Date() } });

      return NextResponse.json({ success: true });

    } else if (action === 'REMIND') {
      // Send reminder email to pay up
      const userRecords = await db.membershipFeeRecord.findMany({ where: { userId, status: 'PENDING' } });
      const pendingFee = userRecords[0];
      const dueAmount = pendingFee ? pendingFee.totalFee : 230;

      await sendTemplatedEmail("14", user.email, {
        name: user.name,
        current_month: (pendingFee ? pendingFee.year : new Date().getFullYear()).toString()
      });

      await db.notification.create({ data: {
        userId,
        message: `Reminder: Please settle your outstanding membership fee of £${dueAmount.toFixed(2)}.`,
        type: 'FEE_REMINDER',
        isRead: false,
        createdAt: new Date() } });

      return NextResponse.json({ success: true, message: 'Reminder email sent successfully.' });

    } else {
      return NextResponse.json({ error: 'Invalid action.' }, { status: 400 });
    }

  } catch (err: any) {
    console.error('Membership fee action error:', err);
    return NextResponse.json({ error: `Failed: ${err.message || String(err)}` }, { status: 500 });
  }
}
