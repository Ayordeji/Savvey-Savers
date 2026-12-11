import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { db } from '@/lib/db';
import { verifyToken, COOKIE_NAME } from '@/lib/auth';
import Sidebar from './Sidebar';
import HeaderTitle from './HeaderTitle';
import DashboardTransitionLoader from './TransitionLoader';
import styles from './layout.module.css';
import Link from 'next/link';
import GlobalHeader from './GlobalHeader';
import SessionTimeout from './SessionTimeout';
import TermsAgreementModal from './TermsAgreementModal';
import OnboardingCompleteCheck from './OnboardingCompleteCheck';
import { hasAllocatedCommitment, ONBOARDING_CYCLE_YEAR } from '@/lib/onboarding';

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;

  if (!token) {
    redirect('/');
  }

  const payload = await verifyToken(token!);
  if (!payload) {
    // Delete the stale/invalid cookie so the browser doesn't loop
    cookieStore.delete(COOKIE_NAME);
    redirect('/');
  }


  let user: any = null;
  let unreadCount = 0;

  try {
    user = await db.user.findUnique({ where: { id: payload.id } });
    if (!user && payload.email) {
      user = await db.user.findUnique({ where: { email: payload.email } });
    }
  } catch (dbErr: any) {
    if (dbErr?.digest === 'NEXT_REDIRECT' || dbErr?.message?.includes('NEXT_REDIRECT')) {
      throw dbErr;
    }
    console.error('DashboardLayout user query error:', dbErr);
  }

  if (!user || !user.isActive) {
    // Delete stale or inactive cookie
    cookieStore.delete(COOKIE_NAME);
    redirect('/');
  }

  // New members stay in the guided onboarding journey until a collection month is allocated
  let showOnboardingCompleteCheck = false;
  if (user.role === 'MEMBER') {
    let gateToOnboarding = false;
    try {
      const memberCommitments = await db.commitment.findMany({
        where: { memberId: user.id, status: { not: 'CANCELLED' } },
        select: { collectionMonth: true, status: true, collectionYear: true },
      });
      if (!hasAllocatedCommitment(memberCommitments)) {
        gateToOnboarding = true;
      } else {
        const confirmedPayments = await db.payment.count({
          where: { userId: user.id, status: { in: ['CONFIRMED', 'PAID', 'RECORDED'] } },
        });
        // Only brand-new members (no commitments before the onboarding cycle) get the one-off "Onboarding Complete" screen
        const isExistingMember = memberCommitments.some((c) => Number(c.collectionYear) < ONBOARDING_CYCLE_YEAR);
        showOnboardingCompleteCheck = confirmedPayments === 0 && !isExistingMember;
      }
    } catch (gateErr) {
      console.warn('DashboardLayout onboarding gate error:', gateErr);
    }
    if (gateToOnboarding) {
      redirect('/onboarding');
    }
  }

  try {
    const unreadNotifications = await db.notification.findMany({
      where: { userId: user.id, isRead: false }
    });
    unreadCount = unreadNotifications.length;
  } catch (notifErr) {
    console.warn('DashboardLayout notification query error:', notifErr);
  }

  let agreementHtml: string | undefined;
  if (!user.termsAccepted) {
    try {
      const setting = await db.setting.findUnique({ where: { key: 'membershipAgreement' } });
      if (setting && typeof setting.value === 'string') {
        agreementHtml = setting.value;
      }
    } catch (setErr) {
      console.warn('DashboardLayout agreement setting error:', setErr);
    }
  }

  return (
    <div className={styles.dashboardContainer}>
      <SessionTimeout />
      {showOnboardingCompleteCheck && <OnboardingCompleteCheck userId={user.id} />}
      <TermsAgreementModal
        initialTermsAccepted={Boolean(user.termsAccepted)}
        userRole={user.role}
        agreementHtml={agreementHtml}
      />
      <DashboardTransitionLoader />
      <Sidebar user={{
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role as 'ADMIN' | 'MEMBER',
        membership: user.membership || undefined
      }} />

      <main className={styles.mainContent}>
        <GlobalHeader
          user={{
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role as 'ADMIN' | 'MEMBER',
            membership: user.membership || undefined,
            displayId: (user as any).displayId || user.id,
            isSuperAdmin: user.isSuperAdmin === true || (user.id === 'usr_admin' && user.isSuperAdmin !== false)
          }}
          unreadCount={unreadCount}
        />

        <div className={styles.pageBody}>
          {children}
        </div>
      </main>
    </div>
  );
}
