import type { Metadata } from 'next';
import Link from 'next/link';
import { Home, LayoutDashboard, HelpCircle, Mail, Info } from 'lucide-react';

export const metadata: Metadata = {
  title: 'Page not found | Savvey Savers',
};

const GREEN = '#0c4e43';
const TERRACOTTA = '#d97746';

/** The "0" in 404, drawn as a stack of coins with a £ on top. */
function CoinZero() {
  return (
    <svg viewBox="0 -14 120 164" aria-hidden="true" style={{ width: 'clamp(84px, 22vw, 132px)', height: 'auto', margin: '0 clamp(4px, 1.5vw, 12px)' }}>
      <ellipse cx="60" cy="132" rx="44" ry="10" fill="rgba(12,78,67,0.10)" />
      {[104, 88, 72].map((y, i) => (
        <g key={y}>
          <rect x="18" y={y} width="84" height="18" rx="2" fill={i % 2 ? '#e7a06f' : TERRACOTTA} />
          <ellipse cx="60" cy={y + 18} rx="42" ry="9" fill={i % 2 ? '#c96a3c' : '#b95e33'} />
          <ellipse cx="60" cy={y} rx="42" ry="9" fill={i % 2 ? '#f0b88f' : '#e8945f'} />
        </g>
      ))}
      <g className="nf-coin">
        <circle cx="60" cy="40" r="34" fill="#f2c14e" stroke="#d9a334" strokeWidth="5" />
        <circle cx="60" cy="40" r="25" fill="none" stroke="#e5b043" strokeWidth="2" strokeDasharray="3 4" />
        <text x="60" y="52" textAnchor="middle" fontSize="34" fontWeight="800" fill="#8a5a12" fontFamily="var(--font-family-title)">£</text>
      </g>
    </svg>
  );
}

export default function NotFound() {
  const quickLinks = [
    { href: '/about-us', label: 'About us', icon: Info },
    { href: '/faqs', label: 'FAQs', icon: HelpCircle },
    { href: 'mailto:admin@savveysavers.com', label: 'Contact support', icon: Mail },
  ];

  return (
    <main
      style={{
        minHeight: '100vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '32px 20px',
        background: 'radial-gradient(circle at 50% 0%, #fbf8f1 0%, #f4f0e6 55%, #eae5d8 100%)',
        position: 'relative',
        overflow: 'hidden',
        textAlign: 'center',
      }}
    >
      <style>{`
        @keyframes nf-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(-8px) } }
        .nf-coin { animation: nf-float 3.2s ease-in-out infinite; transform-box: fill-box; }
        .nf-btn { transition: transform .15s ease, box-shadow .15s ease, background-color .15s ease; }
        .nf-btn:hover { transform: translateY(-2px); }
        .nf-link:hover { color: ${GREEN}; border-color: ${GREEN}; }
        @media (prefers-reduced-motion: reduce) { .nf-coin { animation: none } }
      `}</style>

      {/* Soft background shapes */}
      <div aria-hidden="true" style={{ position: 'absolute', width: 420, height: 420, borderRadius: '50%', background: 'rgba(12,78,67,0.06)', top: -160, left: -140 }} />
      <div aria-hidden="true" style={{ position: 'absolute', width: 320, height: 320, borderRadius: '50%', background: 'rgba(217,119,70,0.08)', bottom: -120, right: -100 }} />

      <div style={{ position: 'relative', maxWidth: 560, width: '100%' }}>
        <Link href="/" aria-label="Savvey Savers home" style={{ display: 'inline-block', marginBottom: 20 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo_new-removebg-preview.png" alt="Savvey Savers Collective" style={{ width: 64, height: 64, objectFit: 'contain' }} />
        </Link>

        <div
          aria-label="404"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: 'var(--font-family-title)',
            fontWeight: 800,
            fontSize: 'clamp(96px, 26vw, 168px)',
            lineHeight: 1,
            color: GREEN,
            letterSpacing: '-0.04em',
            marginBottom: 12,
          }}
        >
          <span>4</span>
          <CoinZero />
          <span>4</span>
        </div>

        <h1 style={{ fontFamily: 'var(--font-family-title)', fontSize: 'clamp(1.5rem, 4.5vw, 2rem)', fontWeight: 800, color: '#1a1a1a', margin: '8px 0 12px' }}>
          This page has gone missing
        </h1>
        <p style={{ color: '#57655c', fontSize: '1rem', lineHeight: 1.65, margin: '0 auto 28px', maxWidth: 440 }}>
          The link may be out of date, or the page may have moved. Don&apos;t worry, your savings are exactly where you left them.
        </p>

        <div style={{ display: 'flex', gap: 12, justifyContent: 'center', flexWrap: 'wrap', marginBottom: 32 }}>
          <Link
            href="/"
            className="nf-btn"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, padding: '13px 24px', borderRadius: 12,
              backgroundColor: GREEN, color: '#fff', fontWeight: 700, fontSize: '0.95rem', textDecoration: 'none',
              boxShadow: '0 8px 20px rgba(12,78,67,0.22)',
            }}
          >
            <Home size={18} /> Back to homepage
          </Link>
          <Link
            href="/dashboard"
            className="nf-btn"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 8, padding: '13px 24px', borderRadius: 12,
              backgroundColor: '#fff', color: GREEN, fontWeight: 700, fontSize: '0.95rem', textDecoration: 'none',
              border: `1.5px solid ${GREEN}`,
            }}
          >
            <LayoutDashboard size={18} /> Go to my dashboard
          </Link>
        </div>

        <div style={{ borderTop: '1px solid #dcd7ca', paddingTop: 20 }}>
          <p style={{ fontSize: '0.8rem', fontWeight: 600, color: '#8a968f', textTransform: 'uppercase', letterSpacing: '0.08em', margin: '0 0 12px' }}>
            Or try one of these
          </p>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap' }}>
            {quickLinks.map(({ href, label, icon: Icon }) => (
              <a
                key={href}
                href={href}
                className="nf-link"
                style={{
                  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 999,
                  border: '1px solid #dcd7ca', backgroundColor: 'rgba(255,255,255,0.7)', color: '#57655c',
                  fontSize: '0.86rem', fontWeight: 600, textDecoration: 'none',
                }}
              >
                <Icon size={15} /> {label}
              </a>
            ))}
          </div>
        </div>
      </div>
    </main>
  );
}
