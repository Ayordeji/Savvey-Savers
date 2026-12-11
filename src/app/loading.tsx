/** Shown while a page loads when there is no closer loading screen (e.g. opening the dashboard). */
export default function GlobalLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'radial-gradient(circle at 50% 30%, #fbf8f1 0%, #f4f0e6 60%, #eae5d8 100%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 18,
      }}
    >
      <style>{`
        @keyframes savvey-load-spin { to { transform: rotate(360deg) } }
        @keyframes savvey-load-pulse { 0%,100% { transform: scale(1) } 50% { transform: scale(1.05) } }
        @media (prefers-reduced-motion: reduce) { .savvey-load-ring, .savvey-load-logo { animation: none !important } }
      `}</style>
      <div style={{ position: 'relative', width: 84, height: 84, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <span
          className="savvey-load-ring"
          style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '3px solid #d3e6d8', borderTopColor: '#0c4e43', borderRightColor: '#d97746', animation: 'savvey-load-spin 0.9s linear infinite' }}
        />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className="savvey-load-logo"
          src="/logo_new-removebg-preview.png"
          alt=""
          style={{ width: 52, height: 52, objectFit: 'contain', animation: 'savvey-load-pulse 1.8s ease-in-out infinite' }}
        />
      </div>
      <p style={{ margin: 0, color: '#0c4e43', fontSize: '0.92rem', fontWeight: 600, letterSpacing: '0.02em' }}>Loading…</p>
    </div>
  );
}
