import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { sendEmail } from '@/lib/email';
import { cookies } from 'next/headers';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import {
  buildContributionNoticeHtml,
  formatSscDocRef,
  getBusinessProfile,
  getLastDayOfMonthFormatted,
  getPostcodeSuffix,
} from '@/lib/sscDocuments';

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

    // Filter out slots already confirmed for targetMonthName + targetYear
    const unpaidSlots = member.commitments.filter(cmt => {
      const confirmed = member.payments.some(
        p =>
          p.commitmentId === cmt.id &&
          p.month?.toLowerCase() === targetMonthName.toLowerCase() &&
          p.year === targetYear &&
          p.status === 'CONFIRMED'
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

    const noticeHtml = buildContributionNoticeHtml({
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

    if (!options.dryRun && member.email) {
      const emailRes = await sendEmail({
        to: member.email,
        subject: `Monthly Contribution Notice - ${periodStr} (${docRef})`,
        body: `Dear ${member.firstName || member.name},\n\nPlease find your Monthly Contribution Notice (${docRef}) for ${periodStr} below.`,
        html: noticeHtml,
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
