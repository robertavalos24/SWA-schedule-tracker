import React, { lazy, useMemo } from 'react';
import { motion } from 'motion/react';
import { CalendarCheck2, CalendarPlus, Box, Clock3, Sparkles, Upload, Keyboard } from 'lucide-react';
import { LogsState } from '../types';
import {
  getMonthDays, getTodayAndNext, describeEntry, cssVar, prefersReducedMotion, isWorkType,
} from '../utils/scheduleInsights';
import { Safe3D, use3DPreference, useThemeTick } from './three/Safe3D';
import type { BoardPalette } from './three/MonthBoardScene';

const MonthBoardScene = lazy(() => import('./three/MonthBoardScene'));

interface FlightDeckProps {
  logs: LogsState;
  viewMonth: number;
  viewYear: number;
  isLocked: boolean;
  onQuickLog: () => void;
  onJumpToday: () => void;
  onOpenDay: (dateKey: string) => void;
  onImport: () => void;
  onShowShortcuts: () => void;
}

const greeting = (h: number) => (h < 5 ? 'Working late' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening');

/** Flat mini calendar: used when 3D is off, loading, or unsupported. */
const BoardFallback: React.FC<{ days: ReturnType<typeof getMonthDays>; firstWeekday: number; todayIndex: number }> = ({ days, firstWeekday, todayIndex }) => (
  <div className="w-full h-full flex items-center justify-center p-6 pt-12 pb-14">
    <div className="grid grid-cols-7 gap-1.5 w-full max-w-[320px]">
      {Array.from({ length: firstWeekday }).map((_, i) => <span key={`e${i}`} />)}
      {days.map((d, i) => {
        const bg = i === todayIndex ? 'var(--swa-yellow)' : d.worked ? 'var(--swa-blue)' : d.leave ? 'var(--ra-purple)' : d.absence ? 'var(--swa-red)' : 'var(--border-color)';
        return (
          <span
            key={d.key}
            className="aspect-square rounded-md"
            style={{ background: bg, opacity: todayIndex >= 0 && i < todayIndex ? 0.6 : 1 }}
            title={`${d.day}${d.worked ? ` · ${d.hours}h worked` : ''}`}
          />
        );
      })}
    </div>
  </div>
);

export const FlightDeck: React.FC<FlightDeckProps> = ({
  logs, viewMonth, viewYear, isLocked, onQuickLog, onJumpToday, onOpenDay, onImport, onShowShortcuts,
}) => {
  const [show3D, setShow3D] = use3DPreference();
  const themeTick = useThemeTick();
  const now = new Date();
  const isCurrentMonth = viewMonth === now.getMonth() && viewYear === now.getFullYear();

  const days = useMemo(() => getMonthDays(logs, viewYear, viewMonth), [logs, viewYear, viewMonth]);
  const { todayKey, todayEntries, next } = useMemo(() => getTodayAndNext(logs), [logs]);

  const monthHours = days.reduce((s, d) => s + d.hours, 0);
  const daysWorked = days.filter(d => d.worked).length;
  const leaveDays = days.filter(d => d.leave).length;
  const monthName = new Date(viewYear, viewMonth, 1).toLocaleString(undefined, { month: 'long' });

  const palette: BoardPalette = useMemo(() => {
    const dark = document.body.getAttribute('data-theme') !== 'light' && !!document.body.getAttribute('data-theme');
    return {
      primary: cssVar('--swa-blue', '#243C96'),
      gold: cssVar('--swa-yellow', '#FFBF27'),
      leave: cssVar('--ra-purple', '#800080'),
      danger: cssVar('--swa-red', '#FF1919'),
      empty: dark ? cssVar('--hover-bg', '#1E293B') : '#e2e8f0',
      base: dark ? cssVar('--sub-bg', '#1E293B') : '#f1f5f9',
      dark,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [themeTick]);

  const animate = !prefersReducedMotion();
  const firstWeekday = new Date(viewYear, viewMonth, 1).getDay();
  const todayIndex = isCurrentMonth ? now.getDate() - 1 : -1;
  const todayWork = todayEntries.filter(e => isWorkType(e.type));
  const nextLabel = next
    ? next.daysAway === 1
      ? 'Tomorrow'
      : next.date.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })
    : null;

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
      className="flight-deck relative mb-4 sm:mb-6 overflow-hidden rounded-[1.75rem] border border-[var(--border-color)]"
      aria-label="Today at a glance"
    >
      <div className="flight-deck-glow" aria-hidden="true" />
      <div className="relative grid lg:grid-cols-[1.15fr_1fr] gap-2">
        {/* Left: today + next */}
        <div className="p-4 sm:p-6 lg:p-7 flex flex-col gap-4 min-w-0">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--text-muted)] flex items-center gap-1.5">
                <Sparkles size={12} className="text-[var(--swa-yellow)]" />
                {now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-[var(--text-main)]">
                {greeting(now.getHours())}<span className="text-[var(--swa-blue)]">.</span>
              </h2>
            </div>
            <button
              onClick={onShowShortcuts}
              className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-bold text-[var(--text-muted)] hover:text-[var(--text-main)] px-2.5 py-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)]/60 hover:bg-[var(--hover-bg)] transition cursor-pointer"
              title="Keyboard shortcuts (?)"
            >
              <Keyboard size={13} /> Shortcuts
            </button>
          </div>

          <div className="grid sm:grid-cols-2 gap-3">
            <button
              onClick={() => onOpenDay(todayKey)}
              disabled={isLocked}
              className="deck-tile text-left group disabled:cursor-default"
              title={isLocked ? 'Unlock the calendar to edit today' : "Open today's entries"}
            >
              <span className="deck-tile-label"><CalendarCheck2 size={13} /> Today</span>
              {todayEntries.length ? (
                <span className="block mt-1.5 space-y-0.5">
                  {todayEntries.slice(0, 2).map((e, i) => (
                    <span key={i} className="block text-base font-extrabold text-[var(--text-main)] truncate">
                      {describeEntry(e)}
                      {isWorkType(e.type) && Number(e.hrs) > 0 && (
                        <span className="ml-1.5 text-xs font-bold text-[var(--text-muted)]">{Number(e.hrs)}h</span>
                      )}
                    </span>
                  ))}
                  {todayEntries.length > 2 && <span className="text-xs text-[var(--text-muted)]">+{todayEntries.length - 2} more</span>}
                </span>
              ) : (
                <span className="block mt-1.5 text-base font-extrabold text-[var(--text-main)]">
                  Nothing logged
                  {!isLocked && <span className="block text-xs font-semibold text-[var(--swa-blue)] group-hover:underline">Tap to add an entry →</span>}
                </span>
              )}
              {todayWork.length > 0 && <span className="deck-pill bg-[var(--swa-blue)]/12 text-[var(--swa-blue)]">On duty</span>}
            </button>

            <div className="deck-tile">
              <span className="deck-tile-label"><Clock3 size={13} /> Next shift</span>
              {next ? (
                <>
                  <span className="block mt-1.5 text-base font-extrabold text-[var(--text-main)] truncate">{describeEntry(next.entries[0])}</span>
                  <span className="block text-xs font-semibold text-[var(--text-muted)]">{nextLabel}</span>
                  <span className="deck-pill bg-[var(--swa-yellow)]/20 text-[var(--text-main)]">
                    {next.daysAway === 1 ? 'in 1 day' : `in ${next.daysAway} days`}
                  </span>
                </>
              ) : (
                <span className="block mt-1.5 text-sm font-semibold text-[var(--text-muted)]">No upcoming shifts in the next 90 days. Import your bid line to fill them in.</span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { k: 'Hours', v: monthHours % 1 ? monthHours.toFixed(1) : String(monthHours), sub: monthName },
              { k: 'Days worked', v: String(daysWorked), sub: `of ${days.length}` },
              { k: 'Leave days', v: String(leaveDays), sub: 'PTO · FMLA · HOL' },
            ].map(s => (
              <div key={s.k} className="rounded-2xl bg-[var(--card-bg)]/70 border border-[var(--border-color)] px-3 py-2.5 backdrop-blur-sm">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">{s.k}</p>
                <p className="text-xl sm:text-2xl font-extrabold tracking-tight text-[var(--text-main)] leading-tight">{s.v}</p>
                <p className="text-[10px] font-semibold text-[var(--text-muted)] truncate">{s.sub}</p>
              </div>
            ))}
          </div>

          <div className="hidden sm:flex flex-wrap gap-2">
            {!isLocked && (
              <button onClick={onQuickLog} className="btn-primary">
                <CalendarPlus size={15} /> Log a shift <kbd className="kbd-hint">N</kbd>
              </button>
            )}
            {!isCurrentMonth && (
              <button onClick={onJumpToday} className="btn-soft">
                <CalendarCheck2 size={15} /> Back to today <kbd className="kbd-hint">T</kbd>
              </button>
            )}
            {!isLocked && (
              <button onClick={onImport} className="btn-soft">
                <Upload size={15} /> Import bid line
              </button>
            )}
          </div>
        </div>

        {/* Right: 3D orbit */}
        <div className="relative min-h-[220px] sm:min-h-[300px] lg:min-h-0 -mt-3 sm:mt-0">
          {show3D ? (
            <Safe3D className="absolute inset-0" fallback={<BoardFallback days={days} firstWeekday={firstWeekday} todayIndex={todayIndex} />}>
              <MonthBoardScene
                days={days}
                firstWeekday={firstWeekday}
                todayIndex={todayIndex}
                palette={palette}
                animate={animate}
              />
            </Safe3D>
          ) : (
            <BoardFallback days={days} firstWeekday={firstWeekday} todayIndex={todayIndex} />
          )}
          <div className="absolute left-4 bottom-3 pointer-events-none flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-bold text-[var(--text-muted)] bg-[var(--card-bg)]/70 backdrop-blur-md rounded-xl px-2.5 py-1.5 border border-[var(--border-color)]">
            <span className="flex items-center gap-1"><i className="legend-dot bg-[var(--swa-blue)]" />Worked</span>
            <span className="flex items-center gap-1"><i className="legend-dot bg-[var(--ra-purple)]" />Leave</span>
            <span className="flex items-center gap-1"><i className="legend-dot bg-[var(--swa-red)]" />Absence</span>
            {isCurrentMonth && <span className="flex items-center gap-1"><i className="legend-dot bg-[var(--swa-yellow)]" />Today</span>}
          </div>
          <div className="absolute top-3 left-4 right-4 flex items-center justify-between gap-2">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[var(--text-muted)] pointer-events-none truncate">
              {monthName} {viewYear} · taller = more hours
            </p>
            <button
              onClick={() => setShow3D(!show3D)}
              className="shrink-0 inline-flex items-center gap-1 text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-main)] bg-[var(--card-bg)]/70 backdrop-blur-md rounded-xl px-2.5 py-1.5 border border-[var(--border-color)] cursor-pointer"
              title={show3D ? 'Turn off 3D views (saves battery)' : 'Turn on 3D views'}
              aria-pressed={show3D}
            >
              <Box size={12} /> 3D {show3D ? 'on' : 'off'}
            </button>
          </div>
        </div>
      </div>
    </motion.section>
  );
};
