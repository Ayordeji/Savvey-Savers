import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import { db } from '@/lib/db';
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

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export async function GET(request: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const session = await verifyToken(token);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const { searchParams } = new URL(request.url);
    const type = searchParams.get('type');
    const requestedUserId = searchParams.get('userId') || session.id;

    if (session.role !== 'ADMIN' && requestedUserId !== session.id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    const user = await db.user.findUnique({
      where: { id: requestedUserId },
      include: {
        commitments: { where: { status: { not: 'CANCELLED' } } },
        payments: true,
        membershipFeeRecords: true,
      },
    });

    if (!user) return NextResponse.json({ error: 'Member not found' }, { status: 404 });

    const profile = await getBusinessProfile();
    const memberDisplayId = user.displayId || user.id;
    const idSuffix = memberDisplayId.replace(/[^A-Za-z0-9]/g, '');
    const postcodeSuffix = getPostcodeSuffix(user.postCode);

    let pdfBuffer: Buffer;
    let filename = 'document.pdf';

    if (type === 'CN' || type === 'CR') {
      const year = Number(searchParams.get('year')) || new Date().getFullYear();
      const monthName = searchParams.get('month') || MONTH_NAMES[new Date().getMonth()];
      const mIdx = MONTH_NAMES.findIndex((m) => m.toLowerCase() === monthName.toLowerCase());
      const monthNum = mIdx === -1 ? new Date().getMonth() + 1 : mIdx + 1;
      const periodStr = `${monthName} ${year}`;
      const yearCmts = user.commitments.filter((c) => Number(c.collectionYear) === year);

      if (type === 'CN') {
        const docRef = formatSscDocRef('SSC-CN', year, monthNum, idSuffix);
        filename = `${docRef}.pdf`;
        const issueDate = new Date(year, monthNum - 1, 20).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });
        const unpaidSlots = yearCmts.filter(
          (c) =>
            !user.payments.some(
              (p) =>
                p.commitmentId === c.id &&
                p.year === year &&
                p.month?.trim().toLowerCase() === monthName.toLowerCase() &&
                ['CONFIRMED', 'PAID', 'RECORDED'].includes((p.status || '').toUpperCase())
            )
        );
        const slotsToShow = (unpaidSlots.length > 0 ? unpaidSlots : yearCmts).map((c) => ({
          slotId: c.displayId || c.id,
          amount: Number(c.amount || 0),
        }));
        pdfBuffer = await generateContributionNoticePdf({
          docRef,
          issueDate,
          memberName: user.name,
          memberDisplayId,
          postcodeSuffix,
          contributionPeriod: periodStr,
          dueDate: getLastDayOfMonthFormatted(year, monthName),
          slots: slotsToShow,
          previousOutstanding: 0,
          profile,
        });
      } else {
        const docRef = formatSscDocRef('SSC-CR', year, monthNum, idSuffix);
        const relatedNoticeRef = formatSscDocRef('SSC-CN', year, monthNum, idSuffix);
        filename = `${docRef}.pdf`;
        const confirmedPayment = user.payments.find(
          (p) =>
            p.year === year &&
            p.month?.trim().toLowerCase() === monthName.toLowerCase() &&
            ['CONFIRMED', 'PAID', 'RECORDED'].includes((p.status || '').toUpperCase())
        );
        const paidDateStr = new Date(
          confirmedPayment?.confirmedAt || confirmedPayment?.createdAt || new Date()
        ).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
        pdfBuffer = await generateContributionReceiptPdf({
          docRef,
          issueDate: paidDateStr,
          memberName: user.name,
          memberDisplayId,
          postcodeSuffix,
          contributionPeriod: periodStr,
          paymentReceivedOn: paidDateStr,
          slots: yearCmts.map((c) => ({
            slotId: c.displayId || c.id,
            amount: Number(c.amount || 0),
          })),
          relatedNoticeRef,
          outstandingBalance: 0,
          profile,
        });
      }
    } else if (type === 'FI') {
      const recordId = searchParams.get('recordId');
      const fee = user.membershipFeeRecords.find((f) => f.id === recordId) || user.membershipFeeRecords[0];
      if (!fee) return NextResponse.json({ error: 'Fee record not found' }, { status: 404 });

      const reqDate = fee.requestedAt ? new Date(fee.requestedAt) : new Date(fee.year, 0, 1);
      const docRef = formatSscDocRef('SSC-FI', fee.year, reqDate.getMonth() + 1, idSuffix);
      filename = `${docRef}.pdf`;
      const unitFee = profile.additionalSlotAdminFee || 10;
      const slotQty = unitFee > 0 ? Math.round(Number(fee.adminFee || 0) / unitFee) : 0;
      const vatAmount = profile.vatRate > 0 ? Number(((Number(fee.totalFee) * profile.vatRate) / 100).toFixed(2)) : 0;
      const issueDateStr = reqDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
      const dueDateStr = new Date(reqDate.getTime() + 14 * 24 * 60 * 60 * 1000).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

      pdfBuffer = await generateFeeInvoicePdf({
        docRef,
        issueDate: issueDateStr,
        memberName: user.name,
        memberDisplayId,
        postcodeSuffix,
        membershipYear: fee.year,
        dueDate: dueDateStr,
        baseFee: Number(fee.baseFee || 0),
        additionalSlotQty: slotQty,
        additionalSlotFeePerUnit: unitFee,
        vatAmount,
        profile,
      });
    } else if (type === 'HS') {
      const commitmentId = searchParams.get('commitmentId');
      const cmt = user.commitments.find((c) => c.id === commitmentId);
      if (!cmt || !cmt.harvestReleasedAt) {
        return NextResponse.json({ error: 'Harvest statement not found' }, { status: 404 });
      }
      const mIdx = MONTH_NAMES.findIndex((m) => m.toLowerCase() === (cmt.collectionMonth || '').toLowerCase());
      const monthNum = mIdx === -1 ? 12 : mIdx + 1;
      const docRef = formatSscDocRef('SSC-HS', Number(cmt.collectionYear), monthNum, cmt.displayId || cmt.id);
      filename = `${docRef}.pdf`;
      const targetGross = Number(cmt.amount || 0) * 12;
      const netPaid = Number(cmt.harvestAmount ?? targetGross);
      const deduction = Math.max(0, targetGross - netPaid);
      const releaseDateStr = new Date(cmt.harvestReleasedAt).toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });

      pdfBuffer = await generateHarvestStatementPdf({
        docRef,
        issueDate: releaseDateStr,
        memberName: user.name,
        memberDisplayId,
        postcodeSuffix,
        harvestPeriod: `${cmt.collectionMonth} ${cmt.collectionYear}`,
        paymentDate: releaseDateStr,
        slots: [{ slotId: cmt.displayId || cmt.id, amount: targetGross }],
        deductionAmount: deduction,
        profile,
      });
    } else {
      return NextResponse.json({ error: 'Invalid document type' }, { status: 400 });
    }

    return new NextResponse(new Uint8Array(pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('Error generating PDF download:', err);
    return NextResponse.json({ error: 'Failed to generate PDF.' }, { status: 500 });
  }
}
