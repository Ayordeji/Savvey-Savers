import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import { db } from '@/lib/db';
import { formatSscDocRef } from '@/lib/sscDocuments';

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export interface DocumentListItem {
  id: string;
  docRef: string;
  type: 'CN' | 'CR' | 'FI' | 'HS';
  title: string;
  period: string;
  issueDate: string;
  amount: number;
  memberId: string;
  memberName: string;
  memberDisplayId: string;
  downloadUrl: string;
}

export async function GET() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const session = await verifyToken(token);
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const isAdmin = session.role === 'ADMIN';
    const users = await db.user.findMany({
      where: isAdmin ? { role: 'MEMBER' } : { id: session.id },
      include: {
        commitments: {
          where: { status: { not: 'CANCELLED' } },
        },
        payments: true,
        membershipFeeRecords: true,
      },
      orderBy: { name: 'asc' },
    });

    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonthIdx = now.getMonth(); // 0-11
    const docs: DocumentListItem[] = [];

    for (const user of users) {
      const memberDisplayId = user.displayId || user.id;
      const idSuffix = memberDisplayId.replace(/[^A-Za-z0-9]/g, '');

      // Group commitments by collectionYear
      const cmtsByYear = new Map<number, typeof user.commitments>();
      for (const c of user.commitments) {
        const yr = Number(c.collectionYear);
        if (!cmtsByYear.has(yr)) cmtsByYear.set(yr, []);
        cmtsByYear.get(yr)!.push(c);
      }

      for (const [yr, yearCmts] of cmtsByYear.entries()) {
        if (yr > currentYear) continue; // Future cycle hasn't started monthly notices yet
        const maxMonthIdx = yr < currentYear ? 11 : currentMonthIdx;

        for (let mIdx = 0; mIdx <= maxMonthIdx; mIdx++) {
          const monthName = MONTH_NAMES[mIdx];
          const monthNum = mIdx + 1;
          const period = `${monthName} ${yr}`;

          const allPaidForMonth = yearCmts.every((c) =>
            user.payments.some(
              (p) =>
                p.commitmentId === c.id &&
                p.year === yr &&
                p.month?.trim().toLowerCase() === monthName.toLowerCase() &&
                ['CONFIRMED', 'PAID', 'RECORDED'].includes((p.status || '').toUpperCase())
            )
          );

          const totalMonthly = yearCmts.reduce((s, c) => s + Number(c.amount || 0), 0);

          // The Monthly Contribution Notice is issued for every month of the cycle, paid or not,
          // so it can always be viewed or downloaded. Members see the current month's notice from
          // the 20th (when it is emailed); admins can generate it at any time.
          const noticeIssued = yr < currentYear || mIdx < currentMonthIdx || now.getDate() >= 20 || isAdmin;
          if (noticeIssued) {
            docs.push({
              id: `CN-${user.id}-${yr}-${monthNum}`,
              docRef: formatSscDocRef('SSC-CN', yr, monthNum, idSuffix),
              type: 'CN',
              title: 'Monthly Contribution Notice',
              period,
              issueDate: `20 ${monthName.slice(0, 3)} ${yr}`,
              amount: totalMonthly,
              memberId: user.id,
              memberName: user.name,
              memberDisplayId,
              downloadUrl: `/api/documents/download?type=CN&userId=${encodeURIComponent(user.id)}&year=${yr}&month=${encodeURIComponent(monthName)}`,
            });
          }

          // The Contribution Receipt appears once every slot for the month is paid.
          if (allPaidForMonth) {
            const confirmedPayment = user.payments.find(
              (p) =>
                p.year === yr &&
                p.month?.trim().toLowerCase() === monthName.toLowerCase() &&
                ['CONFIRMED', 'PAID', 'RECORDED'].includes((p.status || '').toUpperCase())
            );
            const issueDt = confirmedPayment?.confirmedAt || confirmedPayment?.createdAt || new Date(yr, mIdx, 28);
            docs.push({
              id: `CR-${user.id}-${yr}-${monthNum}`,
              docRef: formatSscDocRef('SSC-CR', yr, monthNum, idSuffix),
              type: 'CR',
              title: 'Contribution Receipt',
              period,
              issueDate: new Date(issueDt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
              amount: totalMonthly,
              memberId: user.id,
              memberName: user.name,
              memberDisplayId,
              downloadUrl: `/api/documents/download?type=CR&userId=${encodeURIComponent(user.id)}&year=${yr}&month=${encodeURIComponent(monthName)}`,
            });
          }
        }
      }

      // Fee Invoices
      for (const fee of user.membershipFeeRecords) {
        const reqDate = fee.requestedAt ? new Date(fee.requestedAt) : new Date(fee.year, 0, 1);
        const docRef = formatSscDocRef('SSC-FI', fee.year, reqDate.getMonth() + 1, idSuffix);
        docs.push({
          id: `FI-${fee.id}`,
          docRef,
          type: 'FI',
          title: 'Membership & Admin Fee Invoice',
          period: String(fee.year),
          issueDate: reqDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
          amount: Number(fee.totalFee || 0),
          memberId: user.id,
          memberName: user.name,
          memberDisplayId,
          downloadUrl: `/api/documents/download?type=FI&userId=${encodeURIComponent(user.id)}&recordId=${encodeURIComponent(fee.id)}`,
        });
      }

      // Harvest Statements
      for (const cmt of user.commitments) {
        if (cmt.harvestReleasedAt) {
          const mIdx = MONTH_NAMES.findIndex((m) => m.toLowerCase() === (cmt.collectionMonth || '').toLowerCase());
          const monthNum = mIdx === -1 ? 12 : mIdx + 1;
          const docRef = formatSscDocRef('SSC-HS', Number(cmt.collectionYear), monthNum, cmt.displayId || cmt.id);
          docs.push({
            id: `HS-${cmt.id}`,
            docRef,
            type: 'HS',
            title: 'Harvest Payment Statement',
            period: `${cmt.collectionMonth} ${cmt.collectionYear}`,
            issueDate: new Date(cmt.harvestReleasedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }),
            amount: Number(cmt.harvestAmount ?? Number(cmt.amount) * 12),
            memberId: user.id,
            memberName: user.name,
            memberDisplayId,
            downloadUrl: `/api/documents/download?type=HS&userId=${encodeURIComponent(user.id)}&commitmentId=${encodeURIComponent(cmt.id)}`,
          });
        }
      }
    }

    return NextResponse.json({ documents: docs });
  } catch (err) {
    console.error('Error listing documents:', err);
    return NextResponse.json({ error: 'Failed to load documents.' }, { status: 500 });
  }
}
