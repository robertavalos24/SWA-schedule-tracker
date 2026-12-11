import React, { useEffect, useRef, useState } from 'react';
import {
  Sun, Moon, Sunset, Coffee, ArrowLeftRight, Plane, Activity,
  Plus, Calendar as CalendarIcon, X, Clock, ChevronRight, Lock
} from 'lucide-react';
import { useToast } from '../contexts/ToastContext';

interface QuickLogSpeedDialProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveShift: (type: string, hrs?: string, extraOptions?: any, targetDate?: string) => void;
  onOpenFullModal: (dateStr: string) => void;
  defaultDate?: string;
  isLocked: boolean;
}

const toKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const offsetKey = (days: number) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toKey(d);
};

interface Preset {
  id: string;
  name: string;
  time: string;
  hrs: string;
  type: string;
  extra?: Record<string, unknown>;
  icon: React.ReactNode;
  tone: string;
  main?: boolean;
}

const PRESETS: Preset[] = [
  { id: 'am', name: 'AM shift', time: '06:00 – 14:30', hrs: '8', type: 'WORK-AM', icon: <Sun size={20} />, tone: 'var(--sh-am)', main: true },
  { id: 'pm', name: 'PM shift', time: '14:00 – 22:30', hrs: '8', type: 'WORK-PM', icon: <Sunset size={20} />, tone: 'var(--sh-pm)', main: true },
  { id: 'mid', name: 'MID shift', time: '22:00 – 06:30', hrs: '8', type: 'WORK-MID', icon: <Moon size={20} />, tone: 'var(--ra-purple)', main: true },
  { id: 'pto', name: 'PTO / vacation', time: 'Paid time off', hrs: '8', type: 'PTO', icon: <Plane size={18} />, tone: 'var(--ra-purple)' },
  { id: 'rdo', name: 'RDO / off', time: 'Scheduled day off', hrs: '0', type: 'WOP', extra: { label: 'RDO' }, icon: <Coffee size={18} />, tone: 'var(--sh-oth)' },
  { id: 'trade-off', name: 'Traded off', time: 'Gave it to a coworker', hrs: '8', type: 'WOP', extra: { label: 'TRADED OFF' }, icon: <ArrowLeftRight size={18} />, tone: 'var(--sh-oth)' },
  { id: 'fmla', name: 'FMLA / sick', time: 'Paid or unpaid', hrs: '8', type: 'FMLA-P', icon: <Activity size={18} />, tone: 'var(--ra-teal)' },
];

const PICKUP_SHIFTS = [
  { label: 'AM', type: 'WORK-AM', tone: 'var(--sh-am)' },
  { label: 'PM', type: 'WORK-PM', tone: 'var(--sh-pm)' },
  { label: 'MID', type: 'WORK-MID', tone: 'var(--ra-purple)' },
];

export const QuickLogSpeedDial: React.FC<QuickLogSpeedDialProps> = ({
  isOpen,
  onClose,
  onSaveShift,
  onOpenFullModal,
  defaultDate,
  isLocked
}) => {
  const { showToast } = useToast();
  const [selectedDate, setSelectedDate] = useState<string>(defaultDate || offsetKey(0));
  const [pickupOpen, setPickupOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Every time the sheet opens, start on the requested date, or today.
  useEffect(() => {
    if (isOpen) {
      setSelectedDate(defaultDate || offsetKey(0));
      setPickupOpen(false);
    }
  }, [defaultDate, isOpen]);

  // Escape closes; lock page scroll while open; move focus into the sheet.
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => closeRef.current?.focus(), 50);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      window.clearTimeout(t);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const triggerHaptic = () => {
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(12);
    } catch (e) {}
  };

  const handleQuickLog = (type: string, hrs: string = '8', extraOptions: any = {}) => {
    if (isLocked) {
      showToast('The calendar is locked. Tap the lock button to unlock it first.', 'error');
      return;
    }
    triggerHaptic();
    onSaveShift(type, hrs, extraOptions, selectedDate);
    onClose();
  };

  const chips = [
    { label: 'Yesterday', key: offsetKey(-1) },
    { label: 'Today', key: offsetKey(0) },
    { label: 'Tomorrow', key: offsetKey(1) },
  ];
  const isChipDate = chips.some(c => c.key === selectedDate);
  const selectedPretty = new Date(selectedDate + 'T00:00:00').toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });

  const mainPresets = PRESETS.filter(p => p.main);
  const otherPresets = PRESETS.filter(p => !p.main);

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-sm"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quicklog-title"
        className="w-full max-w-lg bg-[var(--card-bg)] border border-[var(--border-color)] rounded-t-[1.75rem] sm:rounded-3xl shadow-2xl max-h-[92dvh] overflow-y-auto"
      >
        <div className="sm:hidden pt-2.5"><div className="sheet-handle" aria-hidden="true" /></div>

        <div className="modal-hero !pt-4 sm:!pt-6" style={{ ['--accent' as any]: 'var(--swa-blue)' }}>
          <span className="modal-hero-icon"><Clock className="w-6 h-6" /></span>
          <div className="min-w-0">
            <p className="modal-hero-eyebrow">Quick log</p>
            <h2 id="quicklog-title" className="modal-hero-title">Log a shift</h2>
            <p className="modal-hero-sub">Pick the day, then tap what happened. You can undo right after.</p>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="absolute top-4 right-4 w-11 h-11 flex items-center justify-center rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--hover-bg)] cursor-pointer"
            aria-label="Close quick log"
          >
            <X size={20} />
          </button>
        </div>

        <div className="p-4 sm:p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4">
          {isLocked && (
            <div className="flex items-center gap-2.5 rounded-2xl border border-[var(--ra-gold)]/40 bg-[var(--ra-gold)]/10 px-3.5 py-3 text-[13px] font-semibold text-[var(--text-main)]">
              <Lock size={16} className="text-[var(--ra-gold)] shrink-0" />
              The calendar is locked. Tap the round lock button to unlock it, then log your shift.
            </div>
          )}

          {/* Day picker */}
          <div>
            <p className="section-eyebrow !mb-2 flex items-center gap-1.5"><CalendarIcon size={12} /> Day</p>
            <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Day to log">
              {chips.map(c => (
                <button
                  key={c.label}
                  type="button"
                  role="radio"
                  aria-checked={selectedDate === c.key}
                  onClick={() => setSelectedDate(c.key)}
                  className={`day-chip ${selectedDate === c.key ? 'is-active' : ''}`}
                >
                  {c.label}
                </button>
              ))}
              <label className={`day-chip relative cursor-pointer ${!isChipDate ? 'is-active' : ''}`}>
                <span>{isChipDate ? 'Other…' : new Date(selectedDate + 'T00:00:00').toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => e.target.value && setSelectedDate(e.target.value)}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                  aria-label="Pick another date"
                />
              </label>
            </div>
            <p className="mt-2 text-[12px] font-semibold text-[var(--text-muted)]">
              Logging for <span className="text-[var(--text-main)] font-extrabold">{selectedPretty}</span>
            </p>
          </div>

          {/* Main shifts: big, thumb-friendly */}
          <div className="grid grid-cols-3 gap-2" aria-disabled={isLocked}>
            {mainPresets.map(p => (
              <button
                key={p.id}
                type="button"
                disabled={isLocked}
                onClick={() => handleQuickLog(p.type, p.hrs, p.extra)}
                className="ql-main"
                style={{ ['--tone' as any]: p.tone }}
              >
                <span className="ql-main-icon">{p.icon}</span>
                <span className="block text-[14px] font-extrabold text-[var(--text-main)] leading-tight">{p.name}</span>
                <span className="block text-[11px] font-semibold text-[var(--text-muted)] tabular-nums">{p.time}</span>
              </button>
            ))}
          </div>

          {/* Picked up a shift: choose which one */}
          <div className="rounded-2xl border border-[var(--border-color)] overflow-hidden">
            <button
              type="button"
              disabled={isLocked}
              onClick={() => setPickupOpen(o => !o)}
              aria-expanded={pickupOpen}
              className="ql-row w-full"
              style={{ ['--tone' as any]: 'var(--swa-blue)' }}
            >
              <span className="ql-row-icon"><Plus size={18} /></span>
              <span className="min-w-0 text-left">
                <span className="block text-[13px] font-extrabold text-[var(--text-main)]">Picked up a shift</span>
                <span className="block text-[11px] font-semibold text-[var(--text-muted)]">Trade pickup at straight time</span>
              </span>
              <ChevronRight size={16} className={`ml-auto text-[var(--text-muted)] transition-transform ${pickupOpen ? 'rotate-90' : ''}`} />
            </button>
            {pickupOpen && (
              <div className="grid grid-cols-3 gap-2 p-2.5 pt-0">
                {PICKUP_SHIFTS.map(s => (
                  <button
                    key={s.type}
                    type="button"
                    onClick={() => handleQuickLog(s.type, '8', { label: 'PICKUP' })}
                    className="day-chip !text-[13px]"
                    style={{ ['--tone' as any]: s.tone }}
                  >
                    {s.label} pickup
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Time off and other */}
          <div className="grid grid-cols-2 gap-2">
            {otherPresets.map(p => (
              <button
                key={p.id}
                type="button"
                disabled={isLocked}
                onClick={() => handleQuickLog(p.type, p.hrs, p.extra)}
                className="ql-row"
                style={{ ['--tone' as any]: p.tone }}
              >
                <span className="ql-row-icon">{p.icon}</span>
                <span className="min-w-0 text-left">
                  <span className="block text-[13px] font-extrabold text-[var(--text-main)] truncate">{p.name}</span>
                  <span className="block text-[11px] font-semibold text-[var(--text-muted)] truncate">{p.time}</span>
                </span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenFullModal(selectedDate);
            }}
            className="btn-soft w-full justify-between !py-3"
          >
            <span className="text-[13px]">More: custom hours, OT, holiday…</span>
            <ChevronRight size={16} className="text-[var(--text-muted)]" />
          </button>
        </div>
      </div>
    </div>
  );
};
