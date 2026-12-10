import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sendEmail } from '@/lib/email';
import { cookies } from 'next/headers';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import {
  formatSscDocRef,
  getBusinessProfile,
  getLastDayOfMonthFormatted,
  getPostcodeSuffix,
} from '@/lib/sscDocuments';
import { generateContributionNoticePdf } from '@/lib/sscPdf';

async function isAuthorized(request: Request) {
  // Allow Vercel Cron secret OR authenticated Admin session
  const authHeader = request.headers.get('authorization');
  if (process.env.CRON_SECRET && authHeader === `Bearer ${process.env.CRON_SECRET}`) {
    return true;
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return false;
  const session = await verifyToken(token);
  return session?.role === 'ADMIN';
}

async function dispatchMonthlyContributionNotices(options: { month?: string; year?: number; dryRun?: boolean } = {}) {
  const now = new Date();
  const monthNames = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];

  const targetYear = options.year || now.getFullYear();
  const targetMonthName = options.month || monthNames[now.getMonth()];
  const targetMonthIdx = monthNames.findIndex(m => m.toLowerCase() === targetMonthName.toLowerCase());
  const monthNum = targetMonthIdx === -1 ? now.getMonth() + 1 : targetMonthIdx + 1;

  const issueDateStr = new Date(targetYear, monthNum - 1, 20).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const dueDateStr = getLastDayOfMonthFormatted(targetYear, targetMonthName);
  const periodStr = `${targetMonthName} ${targetYear}`;
  const profile = await getBusinessProfile();

  // Fetch all active members and their active commitments for targetYear
  const members = await db.user.findMany({
    where: { role: 'MEMBER', isActive: true },
    include: {
      commitments: {
        where: {
          collectionYear: targetYear,
          status: { in: ['ACTIVE', 'PENDING'] },
        },
      },
      payments: {
        where: {
          year: targetYear,
        },
      },
    },
  });

  let sentCount = 0;
  let skippedCount = 0;
  const results: Array<{ memberId: string; memberName: string; docRef: string; slotsCount: number; totalDue: number }> = [];

  for (const member of members) {
    if (!member.commitments || member.commitments.length === 0) {
      skippedCount++;
      continue;
    }

    // Filter out slots that already have a confirmed/recorded payment for targetMonthName + targetYear
    const unpaidSlots = member.commitments.filter(cmt => {
      const confirmed = member.payments.some(
        p =>
          p.commitmentId === cmt.id &&
          p.month?.trim().toLowerCase() === targetMonthName.toLowerCase() &&
          p.year === targetYear &&
          ['CONFIRMED', 'PAID', 'RECORDED'].includes((p.status || '').toUpperCase())
      );
      return !confirmed;
    });

    if (unpaidSlots.length === 0) {
      skippedCount++;
      continue;
    }

    const memberDisplayId = member.displayId || member.id;
    const docRef = formatSscDocRef('SSC-CN', targetYear, monthNum, memberDisplayId);
    const totalDue = unpaidSlots.reduce((sum, s) => sum + Number(s.amount || 0), 0);
    const firstName = member.firstName || member.name.split(' ')[0] || member.name;

    if (!options.dryRun && member.email) {
      const pdfBuffer = await generateContributionNoticePdf({
        docRef,
        issueDate: issueDateStr,
        memberName: member.name,
        memberDisplayId,
        postcodeSuffix: getPostcodeSuffix(member.postCode),
        contributionPeriod: periodStr,
        dueDate: dueDateStr,
        slots: unpaidSlots.map(s => ({
          slotId: s.displayId || s.id,
          amount: Number(s.amount || 0),
        })),
        previousOutstanding: 0,
        profile,
      });

      const coverBody = `Dear <b>${firstName}</b>,\n\nPlease find attached your Monthly Contribution Notice (<b>${docRef}</b>) for <b>${periodStr}</b>.\n\nTotal contribution due: <b>£${totalDue.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</b>\nPayment due date: <b>${dueDateStr}</b>\n\nYou can also log into your member portal to view and download this notice at any time:\n<a href="https://www.savveysavers.com/dashboard/documents" style="color: #0E4F45; font-weight: 600;">View &amp; Download in Portal</a>\n\nKind Regards,\n<b>Savvey Savers Network Support</b>`;

      const emailRes = await sendEmail({
        to: member.email,
        subject: `Monthly Contribution Notice - ${periodStr} (${docRef})`,
        body: coverBody,
        attachments: [
          {
            filename: `${docRef}.pdf`,
            content: pdfBuffer,
            contentType: 'application/pdf',
          },
        ],
      });

      if (emailRes.success) {
        sentCount++;
        await db.notification.create({
          data: {
            userId: member.id,
            message: `Monthly Contribution Notice (${docRef}) for ${periodStr} — £${totalDue.toLocaleString('en-GB', { minimumFractionDigits: 2 })} due by ${dueDateStr}.`,
            type: 'PAYMENT_REMINDER',
            isRead: false,
          },
        });
      }
    }

    results.push({
      memberId: memberDisplayId,
      memberName: member.name,
      docRef,
      slotsCount: unpaidSlots.length,
      totalDue,
    });
  }

  return {
    success: true,
    period: periodStr,
    dryRun: Boolean(options.dryRun),
    sentCount,
    skippedCount,
    noticesGenerated: results.length,
    notices: results,
  };
}

export async function GET(request: Request) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const res = await dispatchMonthlyContributionNotices();
  return NextResponse.json(res);
}

export async function POST(request: Request) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const res = await dispatchMonthlyContributionNotices({
    month: body.month,
    year: body.year ? Number(body.year) : undefined,
    dryRun: Boolean(body.dryRun),
  });
  return NextResponse.json(res);
}
