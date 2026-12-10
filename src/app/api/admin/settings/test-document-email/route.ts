import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import { db } from '@/lib/db';
import { sendEmail } from '@/lib/email';
import {
  formatSscDocRef,
  getBusinessProfile,
  getLastDayOfMonthFormatted,
  getPostcodeSuffix,
} from '@/lib/sscDocuments';
import {
  generateContributionNoticePdf,
  generateContributionReceiptPdf,
  generateFeeInvoicePdf,
  generateHarvestStatementPdf,
} from '@/lib/sscPdf';

export async function POST(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const session = await verifyToken(token);
  if (!session || session.role !== 'ADMIN') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  try {
    const { docType, toEmail } = await request.json();
    const targetEmail = (toEmail || session.email || '').trim();
    if (!targetEmail) {
      return NextResponse.json({ error: 'Recipient email is required.' }, { status: 400 });
    }

    const profile = await getBusinessProfile();
    const now = new Date();
    const year = now.getFullYear();
    const monthNum = now.getMonth() + 1;
    const monthName = now.toLocaleString('en-GB', { month: 'long' });
    const periodStr = `${monthName} ${year}`;
    const todayStr = now.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    const dueDateStr = getLastDayOfMonthFormatted(year, monthName);

    // Look up member by targetEmail so test documents reflect their real savings commitment(s)
    const matchedUser = await db.user.findFirst({
      where: {
        email: { equals: targetEmail, mode: 'insensitive' },
      },
      include: {
        commitments: {
          where: { status: { not: 'CANCELLED' } },
          orderBy: { collectionYear: 'desc' },
        },
      },
    });

    const memberName = matchedUser?.name || 'Sample Member';
    const firstName = matchedUser?.firstName || memberName.split(' ')[0] || 'Member';
    const memberDisplayId = matchedUser?.displayId || matchedUser?.id || 'M-000362';
    const postcodeSuffix = matchedUser ? getPostcodeSuffix(matchedUser.postCode) : '1AA';

    const activeOrLatestCommitments = matchedUser?.commitments?.length
      ? (() => {
          const currentYrCmts = matchedUser.commitments.filter(
            (c) => Number(c.collectionYear) === year && (c.status === 'ACTIVE' || c.status === 'PENDING')
          );
          const list = currentYrCmts.length > 0 ? currentYrCmts : matchedUser.commitments;
          return list.map((c) => ({
            slotId: c.displayId || c.id,
            amount: Number(c.amount || 0),
          }));
        })()
      : [
          { slotId: 'SC-00233', amount: 1000 },
          { slotId: 'SC-00234', amount: 1000 },
          { slotId: 'SC-00235', amount: 1000 },
        ];

    const idSuffix = memberDisplayId.replace(/[^A-Za-z0-9]/g, '');
    let subject = '';
    let docRef = '';
    let docLabel = '';
    let pdfBuffer: Buffer;

    if (docType === 'CN') {
      docRef = formatSscDocRef('SSC-CN', year, monthNum, idSuffix);
      docLabel = 'Monthly Contribution Notice';
      subject = `[TEST] Monthly Contribution Notice - ${periodStr} (${docRef})`;
      pdfBuffer = await generateContributionNoticePdf({
        docRef,
        issueDate: `20 ${periodStr}`,
        memberName,
        memberDisplayId,
        postcodeSuffix,
        contributionPeriod: periodStr,
        dueDate: dueDateStr,
        slots: activeOrLatestCommitments,
        previousOutstanding: 0,
        profile,
      });
    } else if (docType === 'CR') {
      docRef = formatSscDocRef('SSC-CR', year, monthNum, idSuffix);
      const relatedNoticeRef = formatSscDocRef('SSC-CN', year, monthNum, idSuffix);
      docLabel = 'Contribution Receipt';
      subject = `[TEST] Contribution Receipt - ${periodStr} (${docRef})`;
      pdfBuffer = await generateContributionReceiptPdf({
        docRef,
        issueDate: todayStr,
        memberName,
        memberDisplayId,
        postcodeSuffix,
        contributionPeriod: periodStr,
        paymentReceivedOn: todayStr,
        slots: activeOrLatestCommitments,
        relatedNoticeRef,
        outstandingBalance: 0,
        profile,
      });
    } else if (docType === 'FI') {
      docRef = formatSscDocRef('SSC-FI', year, monthNum, idSuffix);
      docLabel = 'Membership & Administration Fee Invoice';
      const unitFee = profile.additionalSlotAdminFee || 10;
      const totalMonthly = activeOrLatestCommitments.reduce((sum, s) => sum + s.amount, 0);
      const slotQty = Math.max(0, Math.floor(totalMonthly / 1000) - 1);
      const vatAmount = profile.vatRate > 0 ? Number((((profile.baseMembershipFee + unitFee * slotQty) * profile.vatRate) / 100).toFixed(2)) : 0;
      subject = `[TEST] Membership & Administration Fee Invoice - ${year} (${docRef})`;
      pdfBuffer = await generateFeeInvoicePdf({
        docRef,
        issueDate: todayStr,
        memberName,
        memberDisplayId,
        postcodeSuffix,
        membershipYear: year,
        dueDate: dueDateStr,
        baseFee: profile.baseMembershipFee,
        additionalSlotQty: slotQty,
        additionalSlotFeePerUnit: unitFee,
        vatAmount,
        profile,
      });
    } else if (docType === 'HS') {
      const firstSlot = activeOrLatestCommitments[0] || { slotId: 'SC-00233', amount: 1000 };
      docRef = formatSscDocRef('SSC-HS', year, monthNum, firstSlot.slotId);
      docLabel = 'Harvest Payment Statement';
      subject = `[TEST] Harvest Payment Statement - ${periodStr} (${docRef})`;
      pdfBuffer = await generateHarvestStatementPdf({
        docRef,
        issueDate: todayStr,
        memberName,
        memberDisplayId,
        postcodeSuffix,
        harvestPeriod: periodStr,
        paymentDate: todayStr,
        slots: [{ slotId: firstSlot.slotId, amount: firstSlot.amount * 12 }],
        deductionAmount: 250,
        deductionNote: 'Sample agreed deduction',
        profile,
      });
    } else {
      return NextResponse.json({ error: 'Invalid docType.' }, { status: 400 });
    }

    const coverBody = `Dear <b>${firstName}</b>,\n\nPlease find attached your test <b>${docLabel}</b> (<b>${docRef}</b>) as a PDF document.\n\nYou can also log into your member portal to view and download your documents at any time:\n<a href="https://www.savveysavers.com/dashboard/documents" style="color: #0E4F45; font-weight: 600;">View &amp; Download in Portal</a>\n\nKind Regards,\n<b>Savvey Savers Network Support</b>`;

    const res = await sendEmail({
      to: targetEmail,
      subject,
      body: coverBody,
      attachments: [
        {
          filename: `${docRef}.pdf`,
          content: pdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    });

    if (!res.success) {
      return NextResponse.json({ error: (res as any).error || 'Failed to send test email.' }, { status: 500 });
    }

    return NextResponse.json({ success: true, sentTo: targetEmail });
  } catch (err: any) {
    console.error('Test document email error:', err);
    return NextResponse.json({ error: 'Failed to send test document email.' }, { status: 500 });
  }
}
