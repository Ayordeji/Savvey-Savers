'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { onboardingSeenKey } from '@/lib/onboarding';

/**
 * For newly allocated members who haven't seen the "Onboarding Complete" screen on this device yet,
 * send them there once before they use the dashboard.
 */
export default function OnboardingCompleteCheck({ userId }: { userId: string }) {
  const router = useRouter();
  useEffect(() => {
    if (!localStorage.getItem(onboardingSeenKey(userId))) {
      router.replace('/onboarding');
    }
  }, [userId, router]);
  return null;
}
