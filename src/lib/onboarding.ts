/**
 * New member onboarding rules.
 *
 * A member only sees the dashboard once at least one of their savings commitments has an
 * allocated collection month. Until then they stay in the guided journey at /onboarding.
 */

export const UNALLOCATED_MONTH = 'To be allocated';

/** The savings cycle new members join through onboarding. */
export const ONBOARDING_CYCLE_YEAR = 2027;

type CommitmentLike = { collectionMonth?: string | null; status?: string | null };

export function isAllocated(c: CommitmentLike): boolean {
  return !!c.collectionMonth && c.collectionMonth !== UNALLOCATED_MONTH && c.status !== 'CANCELLED';
}

export function hasAllocatedCommitment(commitments: CommitmentLike[]): boolean {
  return commitments.some(isAllocated);
}

/** localStorage key recording that a member has seen the "Onboarding Complete" screen on this device. */
export function onboardingSeenKey(userId: string): string {
  return `savvey_onboarding_complete_seen_${userId}`;
}
