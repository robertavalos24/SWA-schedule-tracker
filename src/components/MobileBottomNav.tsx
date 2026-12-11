import React, { useEffect, useRef, useState } from 'react';
import { 
  Calendar, CalendarCheck, Plus, BarChart3, Menu, 
  DollarSign, Clock, ShieldCheck, Moon, X, Settings as SettingsIcon,
  Cloud, FileSpreadsheet, Download, Upload, Moon as MoonIcon, Sun as SunIcon,
  ChevronRight, Smartphone, RefreshCw, List, BookOpen, LayoutGrid
} from 'lucide-react';
import { PWAInstallPrompt } from './PWAInstallPrompt';
import { ThemeType, CloudSyncState } from '../types';
import { formatPto } from '../utils/calculations';

interface MobileBottomNavProps {
  currentView: 'grid' | 'list';
  onToggleCalendarView: () => void;
  onJumpToToday: () => void;
  onOpenQuickLog: () => void;
  onOpenSettings: () => void;
  onOpenGuide: () => void;
  stats: any;
  theme: ThemeType;
  toggleTheme: (theme?: ThemeType) => void;
  user: any;
  cloudSyncState?: CloudSyncState;
  cloudSyncError?: string | null;
  login: () => void;
  logout: () => void;
  forceSyncToCloud: () => void;
  pullFromCloud: () => void;
  onOpenModal: (name: any) => void;
}

/** Shared mobile bottom sheet: dialog semantics, Escape to close, scroll lock, focus on open. */
const Sheet: React.FC<{ title: string; eyebrow: string; icon: React.ReactNode; accent: string; onClose: () => void; children: React.ReactNode }> = ({ title, eyebrow, icon, accent, onClose, children }) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  const titleId = `sheet-${eyebrow.replace(/\W+/g, '-').toLowerCase()}`;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = window.setTimeout(() => closeRef.current?.focus(), 50);
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = prev; window.clearTimeout(t); };
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-[1000] flex items-end justify-center bg-slate-950/55 backdrop-blur-sm md:hidden"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div role="dialog" aria-modal="true" aria-labelledby={titleId} className="w-full bg-[var(--card-bg)] border-t border-[var(--border-color)] rounded-t-[1.75rem] shadow-2xl max-h-[88dvh] overflow-y-auto">
        <div className="pt-2.5"><div className="sheet-handle" aria-hidden="true" /></div>
        <div className="modal-hero relative !pt-4" style={{ ['--accent' as any]: accent }}>
          <span className="modal-hero-icon">{icon}</span>
          <div className="min-w-0">
            <p className="modal-hero-eyebrow">{eyebrow}</p>
            <h3 id={titleId} className="modal-hero-title">{title}</h3>
          </div>
          <button
            ref={closeRef}
            onClick={onClose}
            className="absolute top-3.5 right-3.5 w-11 h-11 flex items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--hover-bg)] active:scale-90 transition-all cursor-pointer"
            aria-label={`Close ${title}`}
          >
            <X size={20} />
          </button>
        </div>
        <div className="p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-3.5">{children}</div>
      </div>
    </div>
  );
};

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentView,
  onToggleCalendarView,
  onJumpToToday,
  onOpenQuickLog,
  onOpenSettings,
  onOpenGuide,
  stats,
  theme,
  toggleTheme,
  user,
  cloudSyncState = 'idle',
  cloudSyncError = null,
  login,
  logout,
  forceSyncToCloud,
  pullFromCloud,
  onOpenModal,
}) => {
  const [activeSheet, setActiveSheet] = useState<'stats' | 'menu' | null>(null);

  const triggerHaptic = () => {
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(10);
      }
    } catch (e) {}
  };

  const getDaysUntil = (dateStr?: string) => {
    if (!dateStr || dateStr === 'N/A' || dateStr === 'No Expiration') return null;
    const dropDate = new Date(dateStr);
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const diffTime = dropDate.getTime() - today.getTime();
    return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
  };

  const close = () => setActiveSheet(null);
  const dropDays = stats ? getDaysUntil(stats.dropDateText) : null;
  const navItem = (active: boolean) =>
    `nav-item ${active ? 'is-active' : ''}`;

  return (
    <>
      <nav
        data-testid="mobile-bottom-nav"
        className="mobile-nav fixed bottom-0 left-0 right-0 z-40 md:hidden pb-[env(safe-area-inset-bottom)]"
        aria-label="Main"
      >
        <div className="max-w-md mx-auto h-16 px-1.5 flex items-stretch justify-around">
          <button
            onClick={() => { triggerHaptic(); onToggleCalendarView(); }}
            className={navItem(false)}
            aria-label={currentView === 'grid' ? 'Showing month grid. Switch to agenda list' : 'Showing agenda list. Switch to month grid'}
          >
            {currentView === 'grid' ? <LayoutGrid size={20} /> : <List size={20} />}
            <span>{currentView === 'grid' ? 'Grid' : 'List'}</span>
          </button>

          <button onClick={() => { triggerHaptic(); onJumpToToday(); }} className={navItem(false)} aria-label="Jump to today">
            <CalendarCheck size={20} />
            <span>Today</span>
          </button>

          <div className="flex-1 flex justify-center">
            <button
              onClick={() => { triggerHaptic(); onOpenQuickLog(); }}
              className="nav-fab"
              aria-label="Log a shift"
              title="Log a shift"
            >
              <Plus size={26} strokeWidth={2.6} />
            </button>
          </div>

          <button
            onClick={() => { triggerHaptic(); setActiveSheet(activeSheet === 'stats' ? null : 'stats'); }}
            className={navItem(activeSheet === 'stats')}
            aria-expanded={activeSheet === 'stats'}
            aria-haspopup="dialog"
          >
            <BarChart3 size={20} />
            <span>Stats</span>
          </button>

          <button
            onClick={() => { triggerHaptic(); setActiveSheet(activeSheet === 'menu' ? null : 'menu'); }}
            className={navItem(activeSheet === 'menu')}
            aria-expanded={activeSheet === 'menu'}
            aria-haspopup="dialog"
          >
            <Menu size={20} />
            <span>Menu</span>
          </button>
        </div>
      </nav>

      {activeSheet === 'stats' && (
        <Sheet title="Your stats at a glance" eyebrow="This month" icon={<BarChart3 className="w-6 h-6" />} accent="var(--swa-blue)" onClose={close}>
          {stats && (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="sub-card" style={{ ['--tone' as any]: 'var(--swa-blue)' }}>
                <div className="sub-card-label">PTO left</div>
                <div className="sub-card-value">{formatPto(stats.ptoEnd || 0)}<small>h</small></div>
                <div className="sub-card-foot">Holidays: <b>{stats.holEnd ? (stats.holEnd / 8).toFixed(0) : 0} days</b></div>
              </div>
              <div className="sub-card" style={{ ['--tone' as any]: 'var(--pay-green)' }}>
                <div className="sub-card-label">Attendance</div>
                <div className="sub-card-value" style={{ color: stats.attColor || 'var(--pay-green)' }}>{stats.attLetter || 'Clean'}</div>
                <div className="sub-card-foot">Level <b>{stats.attMet || 0}</b> of 3</div>
              </div>
              <div className="sub-card" style={{ ['--tone' as any]: stats.unptoHrs > 0 ? 'var(--swa-orange)' : 'var(--pay-green)' }}>
                <div className="sub-card-label">Unpaid hours</div>
                <div className="sub-card-value">{stats.unptoHrs !== undefined ? Number(stats.unptoHrs.toFixed(1)) : 0}<small>h</small></div>
                <div className="sub-card-foot">UNPTO · <b>{stats.uuCount || 0}</b> unscheduled</div>
              </div>
              <div className="sub-card" style={{ ['--tone' as any]: 'var(--ra-purple)' }}>
                <div className="sub-card-label">Next point drops</div>
                <div className="sub-card-value">{dropDays !== null ? <>{dropDays}<small>days</small></> : 'None'}</div>
                <div className="sub-card-foot">{stats.dropDateText && stats.dropDateText !== 'N/A' ? <>On <b>{stats.dropDateText}</b></> : 'No points to drop'}</div>
              </div>
            </div>
          )}
          <button
            onClick={() => { close(); onOpenModal('ytdSummary'); }}
            className="btn-primary w-full justify-center !py-3"
          >
            See full pay breakdown <ChevronRight size={16} />
          </button>
        </Sheet>
      )}

      {activeSheet === 'menu' && (
        <Sheet title="Menu & tools" eyebrow="Menu" icon={<Menu className="w-6 h-6" />} accent="var(--swa-blue)" onClose={close}>
          <PWAInstallPrompt variant="menu-item" />

          {/* Cloud sync */}
          <div className="sub-card !p-3.5 space-y-2.5" style={{ ['--tone' as any]: user && (cloudSyncState === 'error' || cloudSyncError) ? 'var(--swa-red)' : user ? 'var(--pay-green)' : 'var(--text-muted)' }}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="ql-row-icon !w-9 !h-9"><Cloud size={17} /></span>
                <div className="min-w-0">
                  <div className="text-[13px] font-extrabold text-[var(--text-main)] truncate">
                    {!user ? 'Cloud sync is off' : cloudSyncState === 'error' || cloudSyncError ? 'Sync failed' : 'Cloud sync on'}
                  </div>
                  <div className="text-[11px] font-semibold text-[var(--text-muted)] truncate">
                    {user ? `Signed in as ${user.email?.split('@')[0]}` : 'Sign in to back up and use other devices'}
                  </div>
                </div>
              </div>
              {user ? (
                <button onClick={logout} className="day-chip !min-h-11 !px-3 shrink-0">Sign out</button>
              ) : (
                <button onClick={login} className="day-chip is-active !min-h-11 !px-3.5 shrink-0">Sign in</button>
              )}
            </div>
            {user && (cloudSyncState === 'error' || cloudSyncError) && (
              <div className="text-[12px] font-semibold text-[var(--text-main)] bg-[var(--swa-red)]/10 border border-[var(--swa-red)]/30 rounded-xl px-3 py-2 break-words">
                {cloudSyncError || 'Cloud sync failed. Check your connection, then tap Push.'}
              </div>
            )}
            {user && (
              <div className="grid grid-cols-2 gap-2">
                <button onClick={forceSyncToCloud} className="day-chip gap-1.5"><RefreshCw size={14} /> Push to cloud</button>
                <button onClick={pullFromCloud} className="day-chip gap-1.5"><Download size={14} /> Pull from cloud</button>
              </div>
            )}
          </div>

          {/* Tools */}
          <div className="grid grid-cols-1 gap-2">
            {[
              { t: 'Import bid line', d: 'Pick your line from the bid workbook', icon: <FileSpreadsheet size={18} />, tone: 'var(--swa-blue)', go: () => onOpenModal('bidLineImport') },
              { t: 'Pay & PTO settings', d: 'Salary, hire date, level', icon: <SettingsIcon size={18} />, tone: 'var(--swa-blue)', go: () => onOpenSettings() },
              { t: 'FMLA cases', d: 'Balances and expiration dates', icon: <ShieldCheck size={18} />, tone: 'var(--ra-teal)', go: () => onOpenModal('fmlaManager') },
              { t: 'Pay history', d: 'Raises, promotions and rates', icon: <DollarSign size={18} />, tone: 'var(--pay-green)', go: () => onOpenModal('payHistory') },
              { t: 'User guide', d: 'Rules and shift codes explained', icon: <BookOpen size={18} />, tone: 'var(--ra-purple)', go: () => onOpenGuide() },
            ].map(item => (
              <button key={item.t} onClick={() => { close(); item.go(); }} className="ql-row w-full" style={{ ['--tone' as any]: item.tone }}>
                <span className="ql-row-icon">{item.icon}</span>
                <span className="min-w-0 text-left">
                  <span className="block text-[13px] font-extrabold text-[var(--text-main)]">{item.t}</span>
                  <span className="block text-[11px] font-semibold text-[var(--text-muted)]">{item.d}</span>
                </span>
                <ChevronRight size={16} className="ml-auto text-[var(--text-muted)]" />
              </button>
            ))}
          </div>

          {/* Theme */}
          <div>
            <p className="section-eyebrow !mb-2">Color theme</p>
            <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label="Color theme">
              {(['light', 'dark', 'ocean', 'sunset', 'forest'] as ThemeType[]).map((t) => (
                <button
                  key={t}
                  role="radio"
                  aria-checked={theme === t}
                  onClick={() => toggleTheme(t)}
                  className={`day-chip capitalize !text-[11px] !px-1 ${theme === t ? 'is-active' : ''}`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
};
