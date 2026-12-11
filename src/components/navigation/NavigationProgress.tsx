'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';

/** Fire this before a programmatic navigation (router.push) to show the progress bar. */
export const NAVIGATION_START_EVENT = 'savvey:navigation-start';
export function startNavigationProgress() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(NAVIGATION_START_EVENT));
}

const BRAND = '#0c4e43';
const ACCENT = '#d97746';

/**
 * A slim progress bar at the top of the screen, shown from the moment a member clicks a link
 * until the next page has loaded, so they know their click has registered.
 */
export default function NavigationProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const routeKey = `${pathname}?${searchParams.toString()}`;

  const [progress, setProgress] = useState(0);
  const [visible, setVisible] = useState(false);
  const [showChip, setShowChip] = useState(false);

  const active = useRef(false);
  const timers = useRef<number[]>([]);
  const trickle = useRef<number | null>(null);

  const clearTimers = () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    if (trickle.current) window.clearInterval(trickle.current);
    trickle.current = null;
  };

  const finish = () => {
    if (!active.current) return;
    active.current = false;
    clearTimers();
    setShowChip(false);
    setProgress(100);
    timers.current.push(window.setTimeout(() => setVisible(false), 250));
    timers.current.push(window.setTimeout(() => setProgress(0), 550));
  };

  const start = () => {
    clearTimers();
    active.current = true;
    setVisible(true);
    setProgress(12);
    // Creep towards 90% while the page loads.
    trickle.current = window.setInterval(() => {
      setProgress((p) => (p < 90 ? p + Math.max(0.6, (90 - p) * 0.08) : p));
    }, 200);
    // If the page is slow, add a small "Loading…" label as well.
    timers.current.push(window.setTimeout(() => setShowChip(true), 700));
    // Never leave it running if the navigation doesn't happen.
    timers.current.push(window.setTimeout(finish, 15000));
  };

  // Complete when the new page (path or query) has rendered.
  useEffect(() => {
    const raf = window.requestAnimationFrame(finish);
    return () => window.cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const anchor = (e.target as HTMLElement | null)?.closest('a');
      if (!anchor || anchor.hasAttribute('download')) return;
      const target = anchor.getAttribute('target');
      if (target && target !== '_self') return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) return;

      let url: URL;
      try {
        url = new URL(href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin || url.pathname.startsWith('/api/')) return;
      // Same page (or only a #section on it): nothing to wait for.
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      start();
    };
    const onProgrammatic = () => start();

    document.addEventListener('click', onClick, true);
    window.addEventListener(NAVIGATION_START_EVENT, onProgrammatic);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener(NAVIGATION_START_EVENT, onProgrammatic);
      clearTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div
        aria-hidden="true"
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          height: '3px',
          width: `${progress}%`,
          zIndex: 100000,
          opacity: visible ? 1 : 0,
          background: `linear-gradient(90deg, ${BRAND}, #1f7a5f 70%, ${ACCENT})`,
          boxShadow: `0 0 10px rgba(12,78,67,0.45), 0 0 4px rgba(217,119,70,0.5)`,
          borderRadius: '0 3px 3px 0',
          transition: `width ${progress === 0 ? '0s' : '0.25s'} ease-out, opacity 0.3s ease`,
          pointerEvents: 'none',
        }}
      />
      {showChip && visible && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            top: '14px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 100000,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            padding: '7px 14px 7px 10px',
            borderRadius: '999px',
            backgroundColor: '#ffffff',
            border: '1px solid #e6e1d5',
            boxShadow: '0 6px 20px rgba(9,14,12,0.12)',
            fontSize: '0.8rem',
            fontWeight: 600,
            color: BRAND,
            pointerEvents: 'none',
            animation: 'savvey-nav-fade 0.2s ease-out',
          }}
        >
          <span className="savvey-nav-spinner" />
          Loading…
        </div>
      )}
      <style>{`
        @keyframes savvey-nav-spin { to { transform: rotate(360deg) } }
        @keyframes savvey-nav-fade { from { opacity: 0; transform: translate(-50%, -4px) } to { opacity: 1; transform: translate(-50%, 0) } }
        .savvey-nav-spinner { width: 14px; height: 14px; border-radius: 50%; border: 2px solid #d3e6d8; border-top-color: ${BRAND}; animation: savvey-nav-spin 0.7s linear infinite; }
        @media (prefers-reduced-motion: reduce) { .savvey-nav-spinner { animation-duration: 1.6s } }
      `}</style>
    </>
  );
}
