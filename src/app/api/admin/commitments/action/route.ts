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
import {
  generateContributionReceiptPdf,
  generateHarvestStatementPdf,
} from '@/lib/sscPdf';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

async function maybeSendConsolidatedContributionReceipt(member: any, month: string, year: number) {
  if (!member?.email || !month || !year) return;
  try {
    const activeCommitments = await db.commitment.findMany({
      where: {
        memberId: member.id,
        collectionYear: year,
        status: { in: ['ACTIVE', 'PENDING'] },
      },
    });
    if (activeCommitments.length === 0) return;

    const confirmedPayments = await db.payment.findMany({
      where: {
        userId: member.id,
        year,
        status: 'CONFIRMED',
      },
    });

    const allSlotsPaidForMonth = activeCommitments.every((cmt) =>
      confirmedPayments.some(
        (p) => p.commitmentId === cmt.id && p.month?.toLowerCase() === month.toLowerCase()
      )
    );

    if (!allSlotsPaidForMonth) return;

    const mIdx = MONTH_NAMES.findIndex((m) => m.toLowerCase() === month.toLowerCase());
    const monthNum = mIdx === -1 ? new Date().getMonth() + 1 : mIdx + 1;
    const memberDisplayId = member.displayId || member.id;
    const docRef = formatSscDocRef('SSC-CR', year, monthNum, memberDisplayId);
    const relatedNoticeRef = formatSscDocRef('SSC-CN', year, monthNum, memberDisplayId);
    const todayStr = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const periodStr = `${month} ${year}`;

    const profile = await getBusinessProfile();
    const pdfBuffer = await generateContributionReceiptPdf({
      docRef,
      issueDate: todayStr,
      memberName: member.name,
      memberDisplayId,
      postcodeSuffix: getPostcodeSuffix(member.postCode),
      contributionPeriod: periodStr,
      paymentReceivedOn: todayStr,
      slots: activeCommitments.map((c) => ({
        slotId: c.displayId || c.id,
        amount: Number(c.amount || 0),
      })),
      relatedNoticeRef,
      outstandingBalance: 0,
      profile,
    });

    const firstName = member.firstName || member.name.split(' ')[0] || member.name;
    await sendEmail({
      to: member.email,
      subject: `Contribution Receipt - ${periodStr} (${docRef})`,
      body: `Dear <b>${firstName}</b>,\n\nAll your savings contribution slots for <b>${periodStr}</b> have been confirmed. Please find your official Contribution Receipt (<b>${docRef}</b>) attached as a PDF.\n\nYou can also log into your member portal to view and download your receipts at any time:\n<a href="https://www.savveysavers.com/dashboard/documents" style="color: #0E4F45; font-weight: 600;">View &amp; Download in Portal</a>\n\nKind Regards,\n<b>Savvey Savers Network Support</b>`,
      attachments: [
        {
          filename: `${docRef}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });
  } catch (err) {
    console.warn('[maybeSendConsolidatedContributionReceipt] Non-blocking error:', err);
  }
}

async function getUserSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyToken(token);
}

export async function POST(request: Request) {
  const session = await getUserSession();
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const { action, commitmentId, paymentId, month, year, amount, memberId, receiptUrl, sendNotification, sendEmail: sendEmailFlag, templateId, memberIds, commitmentIds, deductionAmount, deductionNote } = await request.json();

    // Check whether email notification is requested (defaults to true unless explicitly turned off)
    const notifyByEmail = sendEmailFlag === true || sendEmailFlag === 'true' || sendNotification === 'yes' || sendNotification === true || (sendEmailFlag === undefined && sendNotification === undefined);

    if (!action) {
      return NextResponse.json({ error: 'Action is required.' }, { status: 400 });
    }

    // Admins only actions: Confirm Payment, Record Past Payment, Release Harvest, Send Reminder
    if (session.role !== 'ADMIN') {
      return NextResponse.json({ error: 'Unauthorized admin action.' }, { status: 403 });
    }

    // --- Action 1: CONFIRM_PAYMENT ---
    if (action === 'CONFIRM_PAYMENT') {
      if (!paymentId && !commitmentId) {
        return NextResponse.json({ error: 'Payment ID or Commitment ID is required.' }, { status: 400 });
      }

      let payment;
      if (paymentId) {
        payment = await db.payment.findUnique({ where: { id: paymentId } });
      } else {
        payment = await db.payment.findFirst({ where: { commitmentId, status: 'PENDING' } });
      }

      if (!payment) {
        return NextResponse.json({ error: 'Payment record not found.' }, { status: 404 });
      }

      const cmt = await db.commitment.findUnique({ where: { id: payment.commitmentId } });
      const member = cmt ? await db.user.findUnique({ where: { id: cmt.memberId } }) : null;

      // Update payment to CONFIRMED — the commitment stays ACTIVE
      await db.payment.update({
        where: { id: paymentId },
        data: {
          status: 'CONFIRMED',
          confirmedAt: new Date()
        }
      });

      // NOTE: Commitment status is NOT changed here.
      // The commitment only moves to COMPLETED when the admin explicitly releases the harvest.

      if (member && cmt) {
        // Dispatch Email Notification (only if enabled by admin)
        if (notifyByEmail) {
          try {
            await sendTemplatedEmail("22", member.email, {
              fullMonthName: `${payment.month} ${payment.year}`,
              name: member.name,
              amount: String(payment.amount),
              url: `${process.env.NEXTAUTH_URL || 'https://savveysavers.com'}/dashboard/payments`
            });
            await maybeSendConsolidatedContributionReceipt(member, payment.month, payment.year);
          } catch (emailErr) {
            console.error('[CONFIRM_PAYMENT] Failed to send email notice:', emailErr);
          }
        }

        // Member Notification
        await db.notification.create({ data: {
          userId: member.id,
          message: `Your contribution payment of £${payment.amount} for ${payment.month} ${payment.year} has been recorded in your membership account.`,
          type: 'PAYMENT_RECORDED',
          isRead: false
        } });
      }

      await db.auditLog.create({ data: {
        action: 'PAYMENT_CONFIRM',
        details: `Confirmed savings payment of £${payment.amount} for ${payment.month} ${payment.year}. (Email notice: ${notifyByEmail ? 'Sent' : 'Muted'})`,
        userId: session.id
      } });

      return NextResponse.json({ success: true });
    }

    // --- Action: BULK_CONFIRM_PAYMENTS ---
    if (action === 'BULK_CONFIRM_PAYMENTS') {
      const targetCommitmentIds: string[] = Array.isArray(commitmentIds) ? commitmentIds : [];
      if (targetCommitmentIds.length === 0) {
        return NextResponse.json({ error: 'At least one commitment must be selected.' }, { status: 400 });
      }
      if (!month || !year) {
        return NextResponse.json({ error: 'Month and year are required.' }, { status: 400 });
      }

      const parsedYear = parseInt(String(year), 10);
      let confirmedCount = 0;
      let alreadyConfirmedCount = 0;
      const bulkReceiptMembers = new Map<string, any>();

      for (const cId of targetCommitmentIds) {
        const cmt = await db.commitment.findUnique({
          where: { id: cId },
          include: { user: true, payments: true }
        });
        if (!cmt) continue;

        // Check if confirmed payment already exists
        const existingConfirmed = (cmt.payments || []).find(
          p => p.month?.toLowerCase() === month.toLowerCase() &&
               p.year === parsedYear &&
               p.status === 'CONFIRMED'
        );

        if (existingConfirmed) {
          alreadyConfirmedCount++;
          continue;
        }

        // Check if there is an existing pending payment to update
        const existingPending = (cmt.payments || []).find(
          p => p.month?.toLowerCase() === month.toLowerCase() &&
               p.year === parsedYear &&
               p.status === 'PENDING'
        );

        if (existingPending) {
          await db.payment.update({
            where: { id: existingPending.id },
            data: {
              status: 'CONFIRMED',
              confirmedAt: new Date()
            }
          });
        } else {
          await db.payment.create({
            data: {
              commitmentId: cmt.id,
              userId: cmt.memberId,
              amount: Number(cmt.amount),
              month,
              year: parsedYear,
              status: 'CONFIRMED',
              confirmedAt: new Date()
            }
          });
        }

        confirmedCount++;

        const member = cmt.user;
        if (member) {
          // Dispatch Email Notification (if enabled)
          if (notifyByEmail) {
            try {
              await sendTemplatedEmail("22", member.email, {
                fullMonthName: `${month} ${parsedYear}`,
                name: member.name,
                amount: String(cmt.amount),
                url: `${process.env.NEXTAUTH_URL || 'https://savveysavers.com'}/dashboard/payments`
              });
            } catch (emailErr) {
              console.error(`[BULK_CONFIRM_PAYMENTS] Email dispatch error for ${member.email}:`, emailErr);
            }
          }

          // Member In-App Notification
          await db.notification.create({
            data: {
              userId: member.id,
              message: `Your contribution payment of £${cmt.amount} for ${month} ${parsedYear} has been recorded in your membership account.`,
              type: 'PAYMENT_RECORDED',
              isRead: false
            }
          });
          if (notifyByEmail) {
            bulkReceiptMembers.set(member.id, member);
          }
        }
      }

      for (const m of bulkReceiptMembers.values()) {
        await maybeSendConsolidatedContributionReceipt(m, month, parsedYear);
      }

      await db.auditLog.create({
        data: {
          action: 'BULK_PAYMENT_CONFIRM',
          details: `Mass confirmed payments for ${confirmedCount} commitment(s) for ${month} ${parsedYear}. (${alreadyConfirmedCount} already confirmed and skipped. Email notice: ${notifyByEmail ? 'Sent' : 'Muted'})`,
          userId: session.id
        }
      });

      return NextResponse.json({
        success: true,
        confirmedCount,
        alreadyConfirmedCount,
        total: targetCommitmentIds.length
      });
    }

    // --- Action 2: RECORD_PAST_PAYMENT ---
    if (action === 'RECORD_PAST_PAYMENT') {
      if (!commitmentId || !month || !year || !amount) {
        return NextResponse.json({ error: 'Commitment, month, year, and amount are required.' }, { status: 400 });
      }

      const cmt = await db.commitment.findUnique({ where: { id: commitmentId } });
      if (!cmt) {
        return NextResponse.json({ error: 'Commitment not found.' }, { status: 404 });
      }

      const member = await db.user.findUnique({ where: { id: cmt.memberId } });

      // Check if payment already exists for this commitment, month, and year to prevent duplicates
      const existingPayment = await db.payment.findFirst({
        where: {
          commitmentId,
          month: { equals: month, mode: 'insensitive' },
          year: parseInt(year),
          status: 'CONFIRMED'
        }
      });
      if (existingPayment) {
        return NextResponse.json({ success: true, payment: existingPayment, alreadyExists: true });
      }

      // Create confirmed payment
      const pastPayment = await db.payment.create({ data: {
        commitmentId,
        userId: cmt.memberId,
        amount: parseFloat(amount),
        month,
        year: parseInt(year),
        status: 'CONFIRMED',
        confirmedAt: new Date(),
        receiptUrl: receiptUrl || null
      } });

      if (member) {
        // Dispatch Email Notification (only if enabled by admin)
        if (notifyByEmail) {
          try {
            await sendTemplatedEmail("22", member.email, {
              fullMonthName: `${month} ${year}`,
              name: member.name,
              amount: String(amount),
              url: `${process.env.NEXTAUTH_URL || 'https://savveysavers.com'}/dashboard/payments`
            });
            await maybeSendConsolidatedContributionReceipt(member, month, parseInt(year));
          } catch (emailErr) {
            console.error('[RECORD_PAST_PAYMENT] Failed to send email notice:', emailErr);
          }
        }

        // Member Notification
        await db.notification.create({ data: {
          userId: member.id,
          message: `Your contribution payment of £${amount} for ${month} ${year} has been recorded in your membership account.`,
          type: 'PAYMENT_RECORDED',
          isRead: false
        } });
      }

      // Admin Activity Notification: only notify admin if they were recording for someone else
      if (member && session.id !== member.id) {
        await db.notification.create({ data: {
          userId: session.id,
          message: `You successfully recorded a payment of £${amount} for ${member.name || 'Member'} (${month} ${year}).`,
          type: 'SYSTEM',
          isRead: false
        } });
      }

      await db.auditLog.create({ data: {
        action: 'PAST_PAYMENT_RECORD',
        details: `Recorded past payment of £${amount} for ${month} ${year} under commitment ${commitmentId}.`,
        userId: session.id
      } });

      return NextResponse.json({ success: true, payment: pastPayment });
    }

    // --- Action 2b: UNMARK_PAYMENT ---
    if (action === 'UNMARK_PAYMENT') {
      if (!commitmentId) {
        return NextResponse.json({ error: 'Commitment ID is required.' }, { status: 400 });
      }

      if (paymentId) {
        await db.payment.delete({ where: { id: paymentId } });
      } else if (month) {
        const found = await db.payment.findFirst({
          where: {
            commitmentId,
            month: { startsWith: month, mode: 'insensitive' }
          }
        });
        if (found) {
          await db.payment.delete({ where: { id: found.id } });
        }
      }

      await db.auditLog.create({ data: {
        action: 'PAYMENT_UNMARK',
        details: `Unmarked payment for commitment ${commitmentId} (${month || 'selected'}).`,
        userId: session.id
      } });

      return NextResponse.json({ success: true });
    }

    // --- Action 3: RELEASE_HARVEST ---
    if (action === 'RELEASE_HARVEST') {
      if (!commitmentId) {
        return NextResponse.json({ error: 'Commitment ID is required.' }, { status: 400 });
      }

      const cmt = await db.commitment.findUnique({ where: { id: commitmentId } });
      if (!cmt) {
        return NextResponse.json({ error: 'Commitment not found.' }, { status: 404 });
      }

      const member = await db.user.findUnique({ where: { id: cmt.memberId } });

      // Compute total target payout amount (monthly amount * 12) minus any agreed deductions
      const targetHarvestAmount = (Number(cmt.amount) || 0) * 12;
      const parsedDeduction = Math.max(0, Number(deductionAmount) || 0);
      const harvestAmount = Math.max(0, targetHarvestAmount - parsedDeduction);

      // Update commitment: record the harvest amount and harvestReleasedAt.
      // In rotating savings (Ajo), receiving the harvest does not end the commitment during the active year,
      // as members continue making monthly contributions through December. Only mark COMPLETED if the cycle year has ended.
      const currentYear = new Date().getFullYear();
      const isPastCycle = Number(cmt.collectionYear) < currentYear;

      await db.commitment.update({
        where: { id: commitmentId },
        data: {
          status: isPastCycle ? 'COMPLETED' : 'ACTIVE',
          harvestAmount,
          harvestReleasedAt: new Date()
        }
      });

      if (member) {
        const host = request.headers.get('host') || 'savveysavers.com';
        const protocol = request.headers.get('x-forwarded-proto') || 'https';
        const origin = `${protocol}://${host}`;
        
        await sendTemplatedEmail("23", member.email, {
          name: member.name,
          saving_goal: cmt.goal,
          url: `${origin}/dashboard/commitments`
        });

        // Also send official Harvest Payment Statement (SSC-HS) PDF attachment
        if (member.email) {
          const mIdx = MONTH_NAMES.findIndex((m) => m.toLowerCase() === (cmt.collectionMonth || '').toLowerCase());
          const monthNum = mIdx === -1 ? new Date().getMonth() + 1 : mIdx + 1;
          const memberDisplayId = member.displayId || member.id;
          const docRef = formatSscDocRef('SSC-HS', Number(cmt.collectionYear) || new Date().getFullYear(), monthNum, cmt.displayId || cmt.id);
          const todayStr = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
          const profile = await getBusinessProfile();
          const pdfBuffer = await generateHarvestStatementPdf({
            docRef,
            issueDate: todayStr,
            memberName: member.name,
            memberDisplayId,
            postcodeSuffix: getPostcodeSuffix(member.postCode),
            harvestPeriod: `${cmt.collectionMonth} ${cmt.collectionYear}`,
            paymentDate: todayStr,
            slots: [{ slotId: cmt.displayId || cmt.id, amount: targetHarvestAmount }],
            deductionAmount: parsedDeduction,
            deductionNote: deductionNote || undefined,
            profile,
          });
          const firstName = member.firstName || member.name.split(' ')[0] || member.name;
          await sendEmail({
            to: member.email,
            subject: `Harvest Payment Statement - ${cmt.collectionMonth} ${cmt.collectionYear} (${docRef})`,
            body: `Dear <b>${firstName}</b>,\n\nPlease find attached your official Harvest Payment Statement (<b>${docRef}</b>) for <b>${cmt.collectionMonth} ${cmt.collectionYear}</b>.\n\nYou can also log into your member portal to view and download your statements at any time:\n<a href="https://www.savveysavers.com/dashboard/documents" style="color: #0E4F45; font-weight: 600;">View &amp; Download in Portal</a>\n\nKind Regards,\n<b>Savvey Savers Network Support</b>`,
            attachments: [
              {
                filename: `${docRef}.pdf`,
                content: pdfBuffer,
                contentType: 'application/pdf',
              },
            ],
          });
        }

        // Member Notification
        await db.notification.create({ data: {
          userId: member.id,
          message: `Congratulations! Your harvest payout of £${harvestAmount} has been released.`,
          type: 'HARVEST_RELEASED',
          isRead: false
        } });
      }

      // Admin Notification
      await db.notification.create({ data: {
        userId: session.id,
        message: `You successfully released a harvest payout of £${harvestAmount} for ${member?.name || 'Unknown'} (${cmt.collectionMonth} ${cmt.collectionYear}).`,
        type: 'SYSTEM',
        isRead: false
      } });

      await db.auditLog.create({ data: {
        action: 'HARVEST_RELEASE',
        details: `Released payout harvest of £${harvestAmount} (Target: £${targetHarvestAmount}${parsedDeduction > 0 ? `, Deductions: £${parsedDeduction}${deductionNote ? ` - ${deductionNote}` : ''}` : ''}) for commitment ${commitmentId}.`,
        userId: session.id
      } });

      return NextResponse.json({ success: true });
    }

    // --- Action 4: SEND_REMINDER ---
    if (action === 'SEND_REMINDER') {
      const chosenTemplate = String(templateId || '14') === '27' ? '27' : '14';
      const isOverdue = chosenTemplate === '27';
      const targetMemberIds: string[] = Array.isArray(memberIds)
        ? memberIds
        : memberId
        ? [memberId]
        : [];
      const targetCommitmentIds: string[] = Array.isArray(commitmentIds)
        ? commitmentIds
        : commitmentId
        ? [commitmentId]
        : [];

      if (targetMemberIds.length === 0 && targetCommitmentIds.length === 0) {
        return NextResponse.json({ error: 'At least one member or commitment is required.' }, { status: 400 });
      }

      let count = 0;
      const currentMonthStr = new Date().toLocaleString('default', { month: 'long', year: 'numeric' });

      if (targetCommitmentIds.length > 0) {
        for (const cId of targetCommitmentIds) {
          const cmt = await db.commitment.findUnique({ where: { id: cId } });
          if (cmt) {
            const member = await db.user.findUnique({ where: { id: cmt.memberId } });
            if (member) {
              await sendTemplatedEmail(chosenTemplate, member.email, {
                name: member.name,
                current_month: currentMonthStr
              });
              await db.notification.create({ data: {
                userId: member.id,
                message: isOverdue
                  ? `Overdue Notice: Your savings payment for ${currentMonthStr} is now overdue.`
                  : `Friendly reminder regarding your savings commitment "${cmt.goal}".`,
                type: 'REMINDER_SENT',
                isRead: false
              } });
              count++;
            }
          }
        }
      } else {
        for (const mId of targetMemberIds) {
          const member = await db.user.findUnique({ where: { id: mId } });
          if (member) {
            await sendTemplatedEmail(chosenTemplate, member.email, {
              name: member.name,
              current_month: currentMonthStr
            });
            await db.notification.create({ data: {
              userId: member.id,
              message: isOverdue
                ? `Overdue Notice: Your savings payment for ${currentMonthStr} is now overdue.`
                : `Friendly reminder sent by coordinator regarding your savings commitments.`,
              type: 'REMINDER_SENT',
              isRead: false
            } });
            count++;
          }
        }
      }

      await db.auditLog.create({ data: {
        action: isOverdue ? 'SEND_OVERDUE_REMINDER' : 'SEND_REMINDER',
        details: isOverdue
          ? `Sent bulk overdue contribution reminder emails to ${count} recipient(s).`
          : `Sent bulk contribution reminder emails to ${count} recipient(s).`,
        userId: session.id
      } });

      return NextResponse.json({ success: true, count });
    }

    return NextResponse.json({ error: 'Invalid action.' }, { status: 400 });

  } catch (err: any) {
    console.error('Commitment action error:', err);
    return NextResponse.json({ error: 'Failed to execute commitment action.' }, { status: 500 });
  }
}
