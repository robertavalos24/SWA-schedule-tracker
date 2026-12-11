import React from 'react';
import { Lock, Unlock, Trash2, Plus, Undo2, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Calendar as CalendarIcon, CalendarDays, CalendarClock } from 'lucide-react';
import { useModalStore } from '../store/useModalStore';

interface ControlsProps {
  viewMonth: number;
  viewYear: number;
  isYearView: boolean;
  moveMonth: (n: number) => void;
  moveYear: (n: number) => void;
  setViewMonth: (m: number) => void;
  jumpToToday: () => void;
  toggleView: () => void;
  undoLogs: () => void;
  canUndo: boolean;
  isLocked: boolean;
  copyPreviousMonth: () => void;
  exportICS: () => void;
  lockedMonths?: string[];
  toggleLockMonth?: (year: number, month: number) => void;
  triggerClearMonth?: (year: number, month: number) => void;
}

export const Controls: React.FC<ControlsProps> = ({
  viewMonth, viewYear, isYearView, moveMonth, moveYear, setViewMonth, jumpToToday, toggleView, undoLogs, canUndo, isLocked,
  copyPreviousMonth, exportICS, lockedMonths = [], toggleLockMonth, triggerClearMonth
}) => {
  const { openModal } = useModalStore();

  const months = [
    "JANUARY", "FEBRUARY", "MARCH", "APRIL", "MAY", "JUNE", 
    "JULY", "AUGUST", "SEPTEMBER", "OCTOBER", "NOVEMBER", "DECEMBER"
  ];

  const currentMonthKey = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;
  const isCurrentMonthLocked = isLocked || lockedMonths.includes(currentMonthKey);

  return (
    <div className="flex flex-col gap-2.5 mb-3">
      <div className="card flex flex-col md:flex-row items-center justify-between gap-2.5 sm:gap-3 p-2.5 sm:p-3 !overflow-visible">
        {/* Left Actions */}
        <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap w-full md:w-auto order-2 md:order-1">
          {!isYearView && (
            <>
              <button 
                onClick={() => triggerClearMonth ? triggerClearMonth(viewYear, viewMonth) : openModal('confirmClearMonth')} 
                disabled={isCurrentMonthLocked}
                className="tb-btn tb-btn-danger"
                title={isCurrentMonthLocked ? "This month is locked" : "Remove every entry in this month (asks first)"}
              >
                <Trash2 size={13} />
                <span className="sm:hidden">Clear</span><span className="hidden sm:inline">Clear month</span>
              </button>

              {toggleLockMonth && (
                <button 
                  onClick={() => toggleLockMonth(viewYear, viewMonth)} 
                  className={`tb-btn ${lockedMonths.includes(currentMonthKey) ? 'tb-btn-active' : ''}`}
                  aria-pressed={lockedMonths.includes(currentMonthKey)}
                  title="Lock or unlock this month to prevent accidental changes"
                >
                  {lockedMonths.includes(currentMonthKey) ? (
                    <><Lock size={13} /> <span className="sm:hidden">Locked</span><span className="hidden sm:inline">Month locked</span></>
                  ) : (
                    <><Unlock size={13} /> <span className="sm:hidden">Lock</span><span className="hidden sm:inline">Lock month</span></>
                  )}
                </button>
              )}
            </>
          )}

          <button 
            onClick={undoLogs} 
            disabled={!canUndo || isCurrentMonthLocked}
            className="tb-btn"
            title={isCurrentMonthLocked ? "This month is locked" : canUndo ? "Undo your last change" : "Nothing to undo yet"}
          >
            <Undo2 size={13} />
            <span>Undo</span>
          </button>
        </div>
        
        {/* Center: Month/Year Navigator */}
        <div className="flex items-center justify-center gap-1 sm:gap-2 bg-[var(--sub-bg)] p-1.5 sm:p-2 rounded-2xl border border-[var(--border-color)] w-full md:w-auto order-1 md:order-2">
          <button 
            onClick={() => moveYear(-1)} 
            className="tb-icon"
            title="Previous year (↑)" aria-label="Previous year"
          >
            <ChevronsLeft size={16} />
          </button>
          
          {!isYearView && (
            <button 
              onClick={() => moveMonth(-1)} 
              className="tb-icon"
              title="Previous month (←)" aria-label="Previous month"
            >
              <ChevronLeft size={16} />
            </button>
          )}
          
          {!isYearView ? (
            <div className="mx-1 sm:mx-3 flex items-center justify-center px-1 sm:px-2">
              <div className="relative flex items-center">
                <select 
                  className="border-none bg-transparent text-base sm:text-lg font-extrabold text-[var(--text-main)] uppercase cursor-pointer outline-none text-center tracking-wide relative z-10 pr-5 sm:pr-6 appearance-none"
                  aria-label="Choose month"
                  value={viewMonth}
                  onChange={(e) => setViewMonth(parseInt(e.target.value))}
                >
                  {months.map((m, i) => <option key={i} value={i} className="bg-[var(--card-bg)] text-[var(--text-main)]">{m}</option>)}
                </select>
                <div className="pointer-events-none absolute right-0.5 top-1/2 -translate-y-1/2 text-[var(--text-main)] opacity-50 z-20">
                  <svg width="8" height="5" viewBox="0 0 10 6" fill="none" xmlns="http://www.w3.org/2000/svg">
                    <path d="M1 1L5 5L9 1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                  </svg>
                </div>
              </div>
              <span className="text-base sm:text-lg font-extrabold text-[var(--swa-blue)] ml-1 sm:ml-2 tracking-wide tabular-nums">{viewYear}</span>
            </div>
          ) : (
            <strong className="mx-3 sm:mx-6 text-[var(--text-main)] uppercase text-base sm:text-lg font-black tracking-wider block">
              Annual {viewYear}
            </strong>
          )}

          {!isYearView && (
            <button 
              onClick={() => moveMonth(1)} 
              className="tb-icon"
              title="Next month (→)" aria-label="Next month"
            >
              <ChevronRight size={16} />
            </button>
          )}
          
          <button 
            onClick={() => moveYear(1)} 
            className="tb-icon"
            title="Next year (↓)" aria-label="Next year"
          >
            <ChevronsRight size={16} />
          </button>
        </div>
        
        {/* Right Actions */}
        <div className="flex items-center justify-center sm:justify-end gap-2 flex-wrap w-full md:w-auto order-3">
          <button 
            onClick={exportICS} 
            className="tb-btn"
            title="Download an .ics file to add your shifts to Google, Apple or Outlook calendar"
          >
            <CalendarClock size={13} />
            <span className="sm:hidden">Export</span><span className="hidden sm:inline">Add to calendar</span>
          </button>
          <button 
            onClick={jumpToToday} 
            className="tb-btn"
            title="Jump to today (T)"
          >
            <CalendarIcon size={13} />
            <span>Today</span>
          </button>
          <button 
            onClick={toggleView} 
            className="tb-btn tb-btn-primary"
            title={isYearView ? 'Back to the month calendar' : 'See the whole year at once'}
          >
            <CalendarDays size={13} />
            <span>{isYearView ? "Month" : "Year"}<span className="hidden sm:inline"> view</span></span>
          </button>
        </div>
      </div>
    </div>
  );
};
