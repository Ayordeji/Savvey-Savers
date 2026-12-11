/**
 * Shown instantly inside the dashboard content area while the next page loads.
 * The sidebar and header stay in place.
 */
export default function DashboardLoading() {
  const block = (w: string, h: number, extra: React.CSSProperties = {}) => (
    <div className="dash-skeleton" style={{ width: w, height: h, borderRadius: 10, ...extra }} />
  );

  return (
    <div role="status" aria-live="polite" aria-label="Loading page" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <style>{`
        @keyframes dash-shimmer { 0% { background-position: -400px 0 } 100% { background-position: 400px 0 } }
        .dash-skeleton {
          background: linear-gradient(90deg, #ece7db 0px, #f7f4ec 120px, #ece7db 240px);
          background-size: 800px 100%;
          animation: dash-shimmer 1.3s ease-in-out infinite;
        }
        @keyframes dash-spin { to { transform: rotate(360deg) } }
        @media (prefers-reduced-motion: reduce) { .dash-skeleton { animation: none } }
      `}</style>

      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <span style={{ width: 18, height: 18, borderRadius: '50%', border: '2.5px solid #d3e6d8', borderTopColor: '#0c4e43', animation: 'dash-spin 0.7s linear infinite', flexShrink: 0 }} />
        <span style={{ fontSize: '0.9rem', fontWeight: 600, color: '#0c4e43' }}>Loading…</span>
      </div>

      {block('260px', 26)}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16 }}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} style={{ backgroundColor: '#fff', border: '1px solid #ece8e2', borderRadius: 16, padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            {block('55%', 12)}
            {block('70%', 24)}
            {block('40%', 10)}
          </div>
        ))}
      </div>
      <div style={{ backgroundColor: '#fff', border: '1px solid #ece8e2', borderRadius: 16, padding: 18, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {block('30%', 16)}
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
            {block('18%', 14)}
            {block('32%', 14)}
            {block('20%', 14)}
            {block('14%', 14, { marginLeft: 'auto' })}
          </div>
        ))}
      </div>
    </div>
  );
}
