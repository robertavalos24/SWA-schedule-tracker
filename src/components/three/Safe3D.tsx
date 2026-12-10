import React, { Component, ReactNode, Suspense, useEffect, useState } from 'react';
import { hasWebGL } from '../../utils/scheduleInsights';

/** Catches WebGL/three errors so a 3D failure never takes down the app. */
class ThreeBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(err: unknown) { console.warn('3D view disabled:', err); }
  render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

/** Renders children only when WebGL works and the element is on screen. */
export const Safe3D: React.FC<{ fallback: ReactNode; children: ReactNode; className?: string }> = ({ fallback, children, className }) => {
  const ref = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const supported = hasWebGL();

  useEffect(() => {
    const el = ref.current;
    if (!el || !supported) return;
    if (!('IntersectionObserver' in window)) { setVisible(true); return; }
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { rootMargin: '120px' });
    io.observe(el);
    return () => io.disconnect();
  }, [supported]);

  return (
    <div ref={ref} className={className}>
      {!supported ? fallback : visible ? (
        <ThreeBoundary fallback={fallback}>
          <Suspense fallback={fallback}>{children}</Suspense>
        </ThreeBoundary>
      ) : fallback}
    </div>
  );
};

const KEY = 'swa_3d_enabled';
export const use3DPreference = () => {
  const [enabled, setEnabled] = useState<boolean>(() => {
    try { return localStorage.getItem(KEY) !== 'false'; } catch { return true; }
  });
  useEffect(() => {
    const sync = (e: Event) => setEnabled((e as CustomEvent<boolean>).detail);
    window.addEventListener('swa-3d-pref', sync);
    return () => window.removeEventListener('swa-3d-pref', sync);
  }, []);
  const set = (v: boolean) => {
    try { localStorage.setItem(KEY, String(v)); } catch {}
    window.dispatchEvent(new CustomEvent('swa-3d-pref', { detail: v }));
  };
  return [enabled, set] as const;
};

/** Re-reads CSS theme variables whenever the theme attribute on <body> changes. */
export const useThemeTick = () => {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const mo = new MutationObserver(() => setTick(t => t + 1));
    mo.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return tick;
};
