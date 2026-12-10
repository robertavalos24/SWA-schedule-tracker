import React, { lazy, useMemo, useState } from 'react';
import { BarChart3, ChevronDown, MousePointerClick } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { LogsState } from '../types';
import { getYearTotals, cssVar, prefersReducedMotion } from '../utils/scheduleInsights';
import { Safe3D, use3DPreference, useThemeTick } from './three/Safe3D';
import type { SkylinePalette } from './three/SkylineScene';

const SkylineScene = lazy(() => import('./three/SkylineScene'));

interface YearSkylineProps {
  logs: LogsState;
  viewYear: number;
  viewMonth: number;
  isYearView: boolean;
  onSelectMonth: (m: number) => void;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const fmt = (n: number) => (n % 1 ? n.toFixed(1) : String(n));

/** 2D fallback: simple stacked bars (also used when 3D is turned off). */
const FlatBars: React.FC<{ totals: ReturnType<typeof getYearTotals>; onSelect: (m: number) => void; current: number | null }> = ({ totals, onSelect, current }) => {
  const peak = Math.max(1, ...totals.map(t => t.work + t.overtime + t.leave + t.absence));
  return (
    <div className="h-full flex items-end gap-1.5 sm:gap-2 px-4 pb-8 pt-6">
      {totals.map(t => {
        const segs = [
          { v: t.absence, c: 'var(--swa-red)' },
          { v: t.leave, c: 'var(--ra-purple)' },
          { v: t.overtime, c: 'var(--ra-gold)' },
          { v: t.work, c: 'var(--swa-blue)' },
        ];
        return (
          <button key={t.month} onClick={() => onSelect(t.month)} className="flex-1 h-full flex flex-col justify-end items-stretch group cursor-pointer" title={MONTHS[t.month]}>
            {segs.map((s, i) => s.v > 0 && (
              <span key={i} style={{ height: `${(s.v / peak) * 100}%`, background: s.c }} className="block first:rounded-t-md group-hover:brightness-110" />
            ))}
            <span className={`mt-1 text-[9px] font-extrabold text-center ${current === t.month ? 'text-[var(--swa-blue)]' : 'text-[var(--text-muted)]'}`}>{MONTHS[t.month].slice(0, 3).toUpperCase()}</span>
          </button>
        );
      })}
    </div>
  );
};

export const YearSkyline: React.FC<YearSkylineProps> = ({ logs, viewYear, viewMonth, isYearView, onSelectMonth }) => {
  const [open, setOpen] = useState<boolean>(() => {
    try { return localStorage.getItem('swa_skyline_open') !== 'false'; } catch { return true; }
  });
  const [show3D] = use3DPreference();
  const themeTick = useThemeTick();
  const [hovered, setHovered] = useState<number | null>(null);
  const totals = useMemo(() => getYearTotals(logs, viewYear), [logs, viewYear]);

  const year = totals.reduce(
    (a, t) => ({ work: a.work + t.work, overtime: a.overtime + t.overtime, leave: a.leave + t.leave, days: a.days + t.daysWorked }),
    { work: 0, overtime: 0, leave: 0, days: 0 }
  );

  const palette: SkylinePalette = useMemo(() => {
    const theme = document.body.getAttribute('data-theme');
    const dark = !!theme && theme !== 'light';
    return {
      work: cssVar('--swa-blue', '#243C96'),
      overtime: cssVar('--ra-gold', '#D37B22'),
      leave: cssVar('--ra-purple', '#800080'),
      absence: cssVar('--swa-red', '#FF1919'),
      ground: dark ? cssVar('--sub-bg', '#1E293B') : '#e2e8f0',
      label: dark ? '#94a3b8' : '#64748b',
      highlight: cssVar('--swa-yellow', '#FFBF27'),
      dark,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeTick]);

  const toggle = () => setOpen(o => {
    try { localStorage.setItem('swa_skyline_open', String(!o)); } catch {}
    return !o;
  });

  const h = hovered !== null ? totals[hovered] : null;
  const current = isYearView ? null : viewMonth;

  return (
    <section className="card mb-4 sm:mb-6" aria-label={`${viewYear} hours by month`}>
      <button onClick={toggle} className="w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 cursor-pointer hover:bg-[var(--hover-bg)]/60 transition" aria-expanded={open}>
        <span className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-[var(--swa-blue)]/12 text-[var(--swa-blue)] flex items-center justify-center shrink-0"><BarChart3 size={16} /></span>
          <span className="text-left min-w-0">
            <span className="block text-sm font-extrabold text-[var(--text-main)]">{viewYear} Skyline</span>
            <span className="block text-[11px] font-semibold text-[var(--text-muted)] truncate">
              {fmt(year.work + year.overtime)} hrs worked · {fmt(year.overtime)} OT · {year.days} days
            </span>
          </span>
        </span>
        <ChevronDown size={18} className={`text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="overflow-hidden"
          >
            <div className="relative h-[260px] sm:h-[320px] border-t border-[var(--border-color)] skyline-bg">
              {show3D ? (
                <Safe3D className="absolute inset-0" fallback={<FlatBars totals={totals} onSelect={onSelectMonth} current={current} />}>
                  <SkylineScene
                    totals={totals}
                    palette={palette}
                    hovered={hovered}
                    current={current}
                    onHover={setHovered}
                    onSelect={onSelectMonth}
                    animate={!prefersReducedMotion()}
                  />
                </Safe3D>
              ) : (
                <FlatBars totals={totals} onSelect={onSelectMonth} current={current} />
              )}

              {/* Hover read-out */}
              <div className="absolute top-3 left-3 pointer-events-none">
                {h ? (
                  <div className="rounded-2xl bg-[var(--card-bg)]/85 backdrop-blur-md border border-[var(--border-color)] px-3.5 py-2.5 shadow-lg min-w-[170px]">
                    <p className="text-xs font-extrabold text-[var(--text-main)]">{MONTHS[h.month]} {viewYear}</p>
                    <dl className="mt-1 grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                      <dt>Regular</dt><dd className="text-right text-[var(--text-main)]">{fmt(h.work)}h</dd>
                      <dt>Overtime</dt><dd className="text-right text-[var(--text-main)]">{fmt(h.overtime)}h</dd>
                      <dt>Leave</dt><dd className="text-right text-[var(--text-main)]">{fmt(h.leave)}h</dd>
                      <dt>Absences</dt><dd className="text-right text-[var(--text-main)]">{fmt(h.absence)}h</dd>
                    </dl>
                    <p className="mt-1.5 text-[10px] font-bold text-[var(--swa-blue)]">Click to open this month</p>
                  </div>
                ) : (
                  <p className="text-[10px] font-bold text-[var(--text-muted)] flex items-center gap-1 bg-[var(--card-bg)]/70 backdrop-blur-md rounded-lg px-2 py-1 border border-[var(--border-color)]">
                    <MousePointerClick size={11} /> Hover a month for details · click to open it
                  </p>
                )}
              </div>

              <div className="absolute bottom-2.5 right-3 flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold text-[var(--text-muted)] bg-[var(--card-bg)]/70 backdrop-blur-md rounded-xl px-2.5 py-1.5 border border-[var(--border-color)] pointer-events-none">
                <span className="flex items-center gap-1"><i className="legend-dot bg-[var(--swa-blue)]" />Regular</span>
                <span className="flex items-center gap-1"><i className="legend-dot bg-[var(--ra-gold)]" />OT/DT</span>
                <span className="flex items-center gap-1"><i className="legend-dot bg-[var(--ra-purple)]" />Leave</span>
                <span className="flex items-center gap-1"><i className="legend-dot bg-[var(--swa-red)]" />Absence</span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
};
