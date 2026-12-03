import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import { sendEmail } from '@/lib/email';
import {
  buildContributionNoticeHtml,
  buildContributionReceiptHtml,
  buildFeeInvoiceHtml,
  buildHarvestStatementHtml,
  formatSscDocRef,
  getBusinessProfile,
  getLastDayOfMonthFormatted,
} from '@/lib/sscDocuments';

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

    const sampleSlots = [
      { slotId: 'SC-00233', amount: 1000 },
      { slotId: 'SC-00234', amount: 1000 },
      { slotId: 'SC-00235', amount: 1000 },
    ];

    let subject = '';
    let html = '';

    if (docType === 'CN') {
      const docRef = formatSscDocRef('SSC-CN', year, monthNum, 'M000362');
      subject = `[TEST] Monthly Contribution Notice - ${periodStr} (${docRef})`;
      html = buildContributionNoticeHtml({
        docRef,
        issueDate: `20 ${periodStr}`,
        memberName: 'Sample Member',
        memberDisplayId: 'M-000362',
        postcodeSuffix: '1AA',
        contributionPeriod: periodStr,
        dueDate: dueDateStr,
        slots: sampleSlots,
        previousOutstanding: 0,
        profile,
      });
    } else if (docType === 'CR') {
      const docRef = formatSscDocRef('SSC-CR', year, monthNum, 'M000362');
      const relatedNoticeRef = formatSscDocRef('SSC-CN', year, monthNum, 'M000362');
      subject = `[TEST] Contribution Receipt - ${periodStr} (${docRef})`;
      html = buildContributionReceiptHtml({
        docRef,
        issueDate: todayStr,
        memberName: 'Sample Member',
        memberDisplayId: 'M-000362',
        postcodeSuffix: '1AA',
        contributionPeriod: periodStr,
        paymentReceivedOn: todayStr,
        slots: sampleSlots,
        relatedNoticeRef,
        outstandingBalance: 0,
      });
    } else if (docType === 'FI') {
      const docRef = formatSscDocRef('SSC-FI', year, monthNum, 'M000362');
      const unitFee = profile.additionalSlotAdminFee || 10;
      const vatAmount = profile.vatRate > 0 ? Number((((profile.baseMembershipFee + unitFee * 3) * profile.vatRate) / 100).toFixed(2)) : 0;
      subject = `[TEST] Membership & Administration Fee Invoice - ${year} (${docRef})`;
      html = buildFeeInvoiceHtml({
        docRef,
        issueDate: todayStr,
        memberName: 'Sample Member',
        memberDisplayId: 'M-000362',
        postcodeSuffix: '1AA',
        membershipYear: year,
        dueDate: dueDateStr,
        baseFee: profile.baseMembershipFee,
        additionalSlotQty: 3,
        additionalSlotFeePerUnit: unitFee,
        vatAmount,
        profile,
      });
    } else if (docType === 'HS') {
      const docRef = formatSscDocRef('SSC-HS', year, monthNum, 'SC00233');
      subject = `[TEST] Harvest Payment Statement - ${periodStr} (${docRef})`;
      html = buildHarvestStatementHtml({
        docRef,
        issueDate: todayStr,
        memberName: 'Sample Member',
        memberDisplayId: 'M-000362',
        postcodeSuffix: '1AA',
        harvestPeriod: periodStr,
        paymentDate: todayStr,
        slots: [{ slotId: 'SC-00233', amount: 12000 }],
        deductionAmount: 250,
        deductionNote: 'Sample agreed deduction',
      });
    } else {
      return NextResponse.json({ error: 'Invalid docType.' }, { status: 400 });
    }

    const res = await sendEmail({
      to: targetEmail,
      subject,
      body: subject,
      html,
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
