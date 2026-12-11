import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import { hasAllocatedCommitment, isAllocated, ONBOARDING_CYCLE_YEAR } from '@/lib/onboarding';
import OnboardingFlow, { type OnboardingStage } from './OnboardingFlow';

export const dynamic = 'force-dynamic';

export default async function OnboardingPage() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) redirect('/login');

  const payload = await verifyToken(token);
  if (!payload) redirect('/login');

  const user = await db.user.findUnique({ where: { id: payload.id } });
  if (!user || !user.isActive) redirect('/login');
  if (user.role !== 'MEMBER') redirect('/dashboard');

  const commitments = await db.commitment.findMany({
    where: { memberId: user.id, status: { not: 'CANCELLED' } },
    orderBy: { createdAt: 'asc' },
  });

  const confirmedPayments = await db.payment.count({
    where: { userId: user.id, status: { in: ['CONFIRMED', 'PAID', 'RECORDED'] } },
  });

  // Existing members (any commitment in a cycle before the onboarding cycle) never see the new-member screens
  const isExistingMember = commitments.some((c) => Number(c.collectionYear) < ONBOARDING_CYCLE_YEAR);

  let stage: OnboardingStage;
  let shown = commitments;
  if (commitments.length === 0) {
    stage = 'READY';
  } else if (!hasAllocatedCommitment(commitments)) {
    stage = 'AWAITING';
    shown = commitments.filter((c) => !isAllocated(c));
  } else if (confirmedPayments === 0 && !isExistingMember) {
    // New member, allocated but not yet contributing: show "Onboarding Complete" (once per device, checked client-side)
    stage = 'COMPLETE';
    shown = commitments.filter((c) => isAllocated(c) && Number(c.collectionYear) >= ONBOARDING_CYCLE_YEAR);
  } else {
    redirect('/dashboard');
  }

  return (
    <OnboardingFlow
      stage={stage}
      user={{
        id: user.id,
        firstName: user.firstName || user.name?.split(' ')[0] || 'there',
        membershipFeeConfirmed: Boolean(user.membershipFeeConfirmed),
      }}
      commitments={shown.map((c) => ({
        id: c.id,
        displayId: c.displayId || c.id,
        amount: Number(c.amount) || 0,
        goal: c.goal || 'Savings',
        collectionMonth: c.collectionMonth || '',
        collectionYear: Number(c.collectionYear),
      }))}
    />
  );
}
