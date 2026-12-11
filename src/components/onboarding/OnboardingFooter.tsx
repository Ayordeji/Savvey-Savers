'use client';

import { Headphones, LogOut } from 'lucide-react';

export const SUPPORT_EMAIL = 'admin@savveysavers.com';

/** Contact Support / Sign Out links shown at the bottom of every onboarding screen. */
export default function OnboardingFooter({ showSignOut = true }: { showSignOut?: boolean }) {
  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore — we redirect regardless
    }
    window.location.href = '/';
  };

  return (
    <div style={{ display: 'flex', justifyContent: showSignOut ? 'space-between' : 'center', alignItems: 'center', marginTop: '22px', paddingTop: '16px', borderTop: '1px solid #ECE8E2', fontSize: '0.8rem', fontWeight: 600 }}>
      <a href={`mailto:${SUPPORT_EMAIL}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#111827', textDecoration: 'none' }}>
        <Headphones size={15} /> Contact Support
      </a>
      {showSignOut && (
        <button type="button" onClick={handleSignOut} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', background: 'none', border: 'none', color: '#111827', fontWeight: 600, fontSize: '0.8rem', cursor: 'pointer', padding: 0 }}>
          <LogOut size={15} /> Sign Out
        </button>
      )}
    </div>
  );
}
