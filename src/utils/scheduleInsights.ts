import { LogEntry, LogsState } from '../types';

export const toDateKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const num = (v: unknown) => {
  const n = parseFloat(v as any);
  return Number.isFinite(n) ? n : 0;
};

export const isWorkType = (t: string) => t.startsWith('WORK') || t === 'OT' || t === 'DT' || t === 'OT-DT' || t === 'HOL-W';
export const isLeaveType = (t: string) =>
  t === 'PTO' || t === 'HOL' || t.startsWith('FMLA') || t.startsWith('FML') || t.startsWith('MED');
export const isAbsenceType = (t: string) =>
  ['UNPTO', 'UNSCHED', 'UNPAID-UNSCHED', 'TARDY', 'NO-SHOW', 'INF'].includes(t);

const SHIFT_NAMES: Record<string, string> = {
  'WORK-AM': 'AM shift',
  'WORK-PM': 'PM shift',
  'WORK-MID': 'MID shift',
  'WORK-PROJ': 'Project shift',
  'WORK-SW1': 'Swing 1',
  'WORK-SW2': 'Swing 2',
  'WORK-SW3': 'Swing 3',
  WORK: 'Shift',
  OT: 'Overtime',
  DT: 'Double time',
  'OT-DT': 'OT / DT',
  'HOL-W': 'Holiday worked',
  PTO: 'PTO',
  HOL: 'Holiday',
  WOP: 'Day off',
  'FMLA-P': 'FMLA (paid)',
  'FML-UNP': 'FMLA (unpaid)',
  NOTE: 'Note',
};

export const describeEntry = (e: LogEntry) => {
  const base = SHIFT_NAMES[e.type] || e.type.replace(/-/g, ' ');
  return e.label && e.label !== base ? `${base} · ${e.label}` : base;
};

export interface DayInfo {
  day: number;
  key: string;
  worked: boolean;
  leave: boolean;
  absence: boolean;
  hours: number;
}

/** Per-day summary for a single month, used by the 3D orbit ring. */
export const getMonthDays = (logs: LogsState, year: number, month: number): DayInfo[] => {
  const count = new Date(year, month + 1, 0).getDate();
  const out: DayInfo[] = [];
  for (let d = 1; d <= count; d++) {
    const key = toDateKey(new Date(year, month, d));
    const entries = Array.isArray(logs[key]) ? logs[key] : [];
    let hours = 0;
    let worked = false, leave = false, absence = false;
    for (const e of entries) {
      if (!e || !e.type) continue;
      if (isWorkType(e.type)) { worked = true; hours += num(e.hrs); }
      else if (isLeaveType(e.type)) leave = true;
      else if (isAbsenceType(e.type)) absence = true;
    }
    out.push({ day: d, key, worked, leave, absence, hours });
  }
  return out;
};

export interface UpcomingShift {
  date: Date;
  key: string;
  entries: LogEntry[];
  daysAway: number;
}

/** Today's entries plus the next scheduled work day (searches 90 days ahead). */
export const getTodayAndNext = (logs: LogsState, now = new Date()) => {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayKey = toDateKey(today);
  const todayEntries = (Array.isArray(logs[todayKey]) ? logs[todayKey] : []).filter(e => e && e.type);
  let next: UpcomingShift | null = null;
  for (let i = 1; i <= 90; i++) {
    const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const key = toDateKey(d);
    const entries = (Array.isArray(logs[key]) ? logs[key] : []).filter(e => e && e.type && isWorkType(e.type));
    if (entries.length) { next = { date: d, key, entries, daysAway: i }; break; }
  }
  return { todayKey, todayEntries, next };
};

export const hasWebGL = (() => {
  let cached: boolean | null = null;
  return () => {
    if (cached !== null) return cached;
    try {
      const c = document.createElement('canvas');
      cached = !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch {
      cached = false;
    }
    return cached;
  };
})();

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Reads a CSS custom property from the document root (theme-aware colors for 3D). */
export const cssVar = (name: string, fallback: string) => {
  if (typeof window === 'undefined') return fallback;
  const v = getComputedStyle(document.body).getPropertyValue(name).trim();
  return v || fallback;
};
