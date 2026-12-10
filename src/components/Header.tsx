import React, { useState, useRef, useEffect } from 'react';
import {
  Share2,
  LogIn,
  LogOut,
  Database,
  Download,
  Upload,
  Cloud,
  AlertTriangle,
  RefreshCw,
  FolderKanban,
  FileSpreadsheet,
  CalendarClock,
  FileJson,
  RotateCcw,
  ChevronDown
} from 'lucide-react';
import { ThemeType, CloudSyncState } from '../types';
import { User } from 'firebase/auth';
import { useModalStore } from '../store/useModalStore';
import { PWAInstallPrompt } from './PWAInstallPrompt';

interface HeaderProps {
  theme: ThemeType;
  toggleTheme: (theme?: ThemeType) => void;
  openSettings: () => void;
  openGuide: () => void;
  isLocked: boolean;
  user?: User | null;
  cloudSyncState?: CloudSyncState;
  cloudSyncError?: string | null;
  login: () => void;
  logout: () => void;
  backupToSheets: () => void;
  forceSyncToCloud: () => void;
  pullFromCloud: () => void;
  onOpenBidLineImport: () => void;
  onTriggerSmartImport: () => void;
  onExportCSV: () => void;
  onExportICS: () => void;
  onBackupJSON: () => void;
  onTriggerRestoreJSON: () => void;
}

const themeIcons: Record<ThemeType, string> = {
  light: '☀️',
  dark: '🌙',
  ocean: '🌊',
  sunset: '🌅',
  forest: '🌲'
};

export const BUILD_ID = '2026-11-15 18:15 PST';

const themes: ThemeType[] = ['light', 'dark', 'ocean', 'sunset', 'forest'];

export const Header: React.FC<HeaderProps> = ({
  theme,
  toggleTheme,
  openSettings,
  openGuide,
  isLocked,
  user,
  cloudSyncState = 'idle',
  cloudSyncError = null,
  login,
  logout,
  backupToSheets,
  forceSyncToCloud,
  pullFromCloud,
  onOpenBidLineImport,
  onTriggerSmartImport,
  onExportCSV,
  onExportICS,
  onBackupJSON,
  onTriggerRestoreJSON
}) => {
  const { openModal } = useModalStore();
  const [isThemeDropdownOpen, setIsThemeDropdownOpen] = useState(false);
  const [isToolsDropdownOpen, setIsToolsDropdownOpen] = useState(false);
  const [lockupImgError, setLockupImgError] = useState(false);
  const [iconImgError, setIconImgError] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const toolsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsThemeDropdownOpen(false);
      }
      if (toolsRef.current && !toolsRef.current.contains(event.target as Node)) {
        setIsToolsDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsThemeDropdownOpen(false);
        setIsToolsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const handleShare = async () => {
    setIsToolsDropdownOpen(false);
    const url = window.location.href;
    const shareData = {
      title: 'LUV TRACKER — SWA Schedule & Attendance',
      text: `Check out my LUV TRACKER SWA Attendance & Pay Tracker`,
      url: url,
    };

    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
      } catch (err) {
        if ((err as Error).name !== 'AbortError') {
          console.error('Error sharing:', err);
        }
      }
    } else {
      const subject = encodeURIComponent(`Check out LUV TRACKER — SWA Schedule & Attendance`);
      const body = encodeURIComponent(`Hey, check out this LUV TRACKER SWA Attendance & Pay tracker I'm using: ${url}`);
      window.location.href = `mailto:?subject=${subject}&body=${body}`;
    }
  };

  return (
    <>
      {/* Fixed Solid Safe-Area Top Shield (prevents any iOS rubber-band overscroll bleed behind Dynamic Island) */}
      <div
        className="fixed top-0 left-0 right-0 h-[env(safe-area-inset-top)] bg-[var(--header-bg)] z-[60] pointer-events-none transition-colors"
        aria-hidden="true"
        data-testid="safe-area-top-shield"
      />
      <header
        data-testid="app-header"
        className="sticky top-0 z-50 bg-[var(--header-bg)] text-white shadow-sm border-b-[3px] border-[var(--header-border)] pt-[env(safe-area-inset-top)] transition-colors"
      >
        {/* Top Tri-Color Airline Stripe (sits directly below safe-area-inset-top, right above logo row) */}
        <div className="w-full h-1 flex" data-testid="header-tricolor-stripe">
          <div className="flex-1 bg-[var(--swa-blue)]"></div>
          <div className="flex-1 bg-[var(--swa-red)]"></div>
          <div className="flex-1 bg-[var(--swa-yellow)]"></div>
        </div>

      <div className="max-w-[1600px] mx-auto px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-4 flex-wrap">
        {/* Brand Header: Horizontal v3 Lockup on Desktop, Square v3 Icon on Mobile */}
        <div className="flex items-center gap-2.5 min-w-0" data-testid="brand-header">
          {/* Mobile Square v3 Icon Badge */}
          <div className="sm:hidden relative w-8 h-8 rounded-xl bg-[#080E1E] border border-white/20 shadow-sm overflow-hidden flex items-center justify-center shrink-0">
            {!iconImgError ? (
              <img
                src="/assets/aistudio/luv-tracker-v3-icon_3974ab64.jpg"
                alt="LUV TRACKER icon"
                referrerPolicy="no-referrer"
                loading="eager"
                decoding="async"
                onError={() => setIconImgError(true)}
                className="absolute max-w-none w-[160%] h-[160%] -left-[30%] -top-[29.4%] select-none pointer-events-none"
              />
            ) : (
              <svg viewBox="0 0 512 512" className="w-6 h-6" aria-hidden="true">
                <path
                  fill="#FFFFFF"
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M103.2 181.6 L332.8 83.2 L152.8 428.0 Z M167.2 215.2 L242.4 183.2 L181.6 288.8 Z"
                />
                <polygon fill="#01E1AF" points="348.8,124.8 408.0,99.2 356.0,402.4 295.2,428.0" />
              </svg>
            )}
          </div>

          {/* Desktop & Tablet Horizontal v3 Lockup Badge */}
          <div className="hidden sm:flex relative w-[144px] h-[36px] rounded-xl bg-[#080E1E] border border-white/20 shadow-sm overflow-hidden items-center justify-center shrink-0 px-2.5">
            {!lockupImgError ? (
              <img
                src="/assets/aistudio/luv-tracker-v3-lockup_7832cc82.jpg"
                alt="LUV TRACKER"
                referrerPolicy="no-referrer"
                loading="eager"
                decoding="async"
                onError={() => setLockupImgError(true)}
                className="absolute max-w-none w-[114.3%] h-[250%] -left-[8.75%] -top-[75%] select-none pointer-events-none"
              />
            ) : (
              <div className="flex items-center gap-1.5 whitespace-nowrap">
                <svg viewBox="0 0 512 512" className="w-5 h-5 shrink-0" aria-hidden="true">
                  <path
                    fill="#FFFFFF"
                    fillRule="evenodd"
                    clipRule="evenodd"
                    d="M103.2 181.6 L332.8 83.2 L152.8 428.0 Z M167.2 215.2 L242.4 183.2 L181.6 288.8 Z"
                  />
                  <polygon fill="#01E1AF" points="348.8,124.8 408.0,99.2 356.0,402.4 295.2,428.0" />
                </svg>
                <span className="text-xs font-extrabold tracking-wide text-white">
                  LUV <span className="text-[#01E1AF]">TRACKER</span>
                </span>
              </div>
            )}
          </div>

          {/* Mobile Title + Shared Build Metadata */}
          <div className="flex flex-col justify-center min-w-0">
            <span className="sm:hidden font-extrabold text-sm tracking-tight leading-tight whitespace-nowrap">
              LUV TRACKER
            </span>
            <div className="flex items-center gap-1.5 text-[10px] text-white/70 font-medium leading-tight whitespace-nowrap">
              <span className="hidden lg:inline">SWA Schedule & Pay</span>
              <span className="hidden lg:inline opacity-50" aria-hidden="true">·</span>
              <span className="font-mono tracking-tight tabular-nums" data-testid="build-id">
                Build {BUILD_ID}
              </span>
            </div>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Cloud Sync Auth Cluster */}
          {user ? (
            <div className="flex items-center gap-1 bg-white/10 p-1 rounded-xl border border-white/15">
              {cloudSyncState === 'error' || cloudSyncError ? (
                <button
                  className="bg-rose-500/25 text-rose-200 border border-rose-400/50 rounded-lg px-2 py-1 text-[11px] font-bold hover:bg-rose-500/35 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  onClick={() => openModal('cloudStatus')}
                  title={`Sync Failed: ${cloudSyncError || 'Unable to sync with Firestore'}. Click for details.`}
                >
                  <AlertTriangle size={13} className="text-rose-300 shrink-0" />
                  <span>Sync Failed</span>
                </button>
              ) : cloudSyncState === 'syncing' ? (
                <button
                  className="bg-sky-500/20 text-sky-100 border border-sky-400/30 rounded-lg px-2 py-1 text-[11px] font-bold hover:bg-sky-500/30 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  onClick={() => openModal('cloudStatus')}
                  title={`Syncing schedule for ${user.email}...`}
                >
                  <RefreshCw size={12} className="text-sky-300 animate-spin shrink-0" />
                  <span className="hidden md:inline">Syncing</span>
                </button>
              ) : cloudSyncState === 'synced' ? (
                <button
                  className="bg-emerald-500/20 text-emerald-100 border border-emerald-400/30 rounded-lg px-2 py-1 text-[11px] font-bold hover:bg-emerald-500/30 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  onClick={() => openModal('cloudStatus')}
                  title={`Cloud synced as ${user.email}. Click for Cloud & Firebase Diagnostics.`}
                >
                  {user.photoURL ? (
                    <img src={user.photoURL} alt="Profile" referrerPolicy="no-referrer" className="w-3.5 h-3.5 rounded-full" />
                  ) : (
                    <Cloud size={12} className="text-emerald-300 shrink-0" />
                  )}
                  <span className="hidden md:inline">Synced</span>
                </button>
              ) : (
                <button
                  className="bg-white/15 text-white/90 border border-white/25 rounded-lg px-2 py-1 text-[11px] font-bold hover:bg-white/25 transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                  onClick={() => openModal('cloudStatus')}
                  title={`Signed in as ${user.email}. Click for Cloud Diagnostics.`}
                >
                  {user.photoURL ? (
                    <img src={user.photoURL} alt="Profile" referrerPolicy="no-referrer" className="w-3.5 h-3.5 rounded-full" />
                  ) : (
                    <Cloud size={12} className="text-white/80 shrink-0" />
                  )}
                  <span className="hidden md:inline">Signed In</span>
                </button>
              )}

              <button
                className="bg-[var(--swa-orange)] hover:brightness-110 text-white rounded-lg px-2 py-1 text-[10px] sm:text-xs font-bold transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 active:scale-95"
                onClick={pullFromCloud}
                title="Pull latest data from Firebase cloud"
              >
                <Download size={12} />
                <span className="hidden lg:inline">Pull</span>
              </button>

              <button
                className="bg-[var(--swa-blue)] hover:brightness-110 text-white rounded-lg px-2 py-1 text-[10px] sm:text-xs font-bold transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 active:scale-95"
                onClick={forceSyncToCloud}
                title="Push local data to Firebase cloud"
              >
                <Upload size={12} />
                <span className="hidden lg:inline">Push</span>
              </button>

              <button
                className="bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/35 text-rose-100 hover:text-white rounded-lg px-2 py-1 text-[10px] sm:text-xs font-bold transition-all flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0 active:scale-95"
                onClick={logout}
                title="Sign out and wipe schedule data from this browser"
                data-testid="header-sign-out-btn"
              >
                <LogOut size={12} className="shrink-0" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button
                className="bg-white/15 hover:bg-white/25 border border-white/20 text-white rounded-xl px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold transition-all flex items-center gap-1.5 active:scale-95 cursor-pointer whitespace-nowrap shrink-0"
                onClick={login}
                title="Sign in to sync your schedule across devices"
              >
                <LogIn size={13} />
                <span>Sync Cloud</span>
              </button>
              <button
                className="bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl p-1.5 sm:p-2 text-xs font-bold transition-all active:scale-95 cursor-pointer"
                onClick={() => openModal('cloudStatus')}
                title="Firebase & Cloud Diagnostics"
              >
                <Cloud size={13} />
              </button>
            </div>
          )}

          {/* Unified Data & Tools Dropdown (Import, Export, Sheets, Share) */}
          <div className="relative" ref={toolsRef}>
            <button
              type="button"
              onClick={() => setIsToolsDropdownOpen((prev) => !prev)}
              data-testid="header-data-tools-btn"
              className="bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              title="Import, Export, Google Sheets & Share"
            >
              <FolderKanban size={13} className="shrink-0" />
              <span className="hidden md:inline">Data & Tools</span>
              <ChevronDown size={12} className={`opacity-75 transition-transform duration-150 ${isToolsDropdownOpen ? 'rotate-180' : ''}`} />
            </button>

            {isToolsDropdownOpen && (
              <div className="absolute top-full mt-2 right-0 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-xl shadow-2xl overflow-hidden z-50 w-60 p-1.5 text-[var(--text-main)]">
                <div className="px-2.5 py-1 text-[10px] font-bold text-[var(--text-muted)] tracking-wide">
                  Import Schedule
                </div>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => {
                    setIsToolsDropdownOpen(false);
                    onOpenBidLineImport();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors hover:bg-[var(--hover-bg)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <FileSpreadsheet size={14} className="text-[var(--swa-blue)] shrink-0" />
                  <span>Bid Line Importer (.xlsx)</span>
                </button>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => {
                    setIsToolsDropdownOpen(false);
                    onTriggerSmartImport();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors hover:bg-[var(--hover-bg)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Upload size={14} className="text-[var(--pay-green)] shrink-0" />
                  <span>Smart Import (RosterApps)</span>
                </button>

                <div className="my-1 border-t border-[var(--border-color)]" />
                <div className="px-2.5 py-1 text-[10px] font-bold text-[var(--text-muted)] tracking-wide">
                  Export & Cloud Backup
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsToolsDropdownOpen(false);
                    backupToSheets();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors hover:bg-[var(--hover-bg)] cursor-pointer"
                >
                  <Database size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>Backup to Google Sheets</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsToolsDropdownOpen(false);
                    onExportCSV();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors hover:bg-[var(--hover-bg)] cursor-pointer"
                >
                  <Download size={14} className="text-[var(--pay-green)] shrink-0" />
                  <span>Export Excel (.csv)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsToolsDropdownOpen(false);
                    onExportICS();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors hover:bg-[var(--hover-bg)] cursor-pointer"
                >
                  <CalendarClock size={14} className="text-[var(--swa-orange)] shrink-0" />
                  <span>Calendar Sync (.ics)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsToolsDropdownOpen(false);
                    onBackupJSON();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors hover:bg-[var(--hover-bg)] cursor-pointer"
                >
                  <FileJson size={14} className="text-[var(--swa-blue)] shrink-0" />
                  <span>Download Backup (.json)</span>
                </button>
                <button
                  type="button"
                  disabled={isLocked}
                  onClick={() => {
                    setIsToolsDropdownOpen(false);
                    onTriggerRestoreJSON();
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors hover:bg-[var(--hover-bg)] disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  <RotateCcw size={14} className="text-[var(--ra-purple)] shrink-0" />
                  <span>Restore Backup (.json)</span>
                </button>

                <div className="my-1 border-t border-[var(--border-color)]" />
                <button
                  type="button"
                  onClick={handleShare}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs font-semibold flex items-center gap-2.5 transition-colors hover:bg-[var(--hover-bg)] cursor-pointer"
                >
                  <Share2 size={14} className="text-[var(--text-muted)] shrink-0" />
                  <span>Share LUV Tracker</span>
                </button>
              </div>
            )}
          </div>

          {/* PWA Install Button */}
          <PWAInstallPrompt variant="button" />

          {/* Theme Selector */}
          <div className="relative" ref={dropdownRef}>
            <button
              className="bg-white/10 hover:bg-white/20 border border-white/20 text-white rounded-xl px-2.5 py-1.5 text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              onClick={() => setIsThemeDropdownOpen(!isThemeDropdownOpen)}
              title="Change Theme"
            >
              <span>{themeIcons[theme]}</span>
              <span className="hidden lg:inline capitalize">{theme}</span>
              <ChevronDown size={11} className="opacity-70" />
            </button>

            {isThemeDropdownOpen && (
              <div className="absolute top-full mt-2 right-0 bg-[var(--card-bg)] border border-[var(--border-color)] rounded-xl shadow-2xl overflow-hidden z-50 min-w-[140px] p-1">
                {themes.map((t) => (
                  <button
                    key={t}
                    className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold capitalize flex items-center gap-2 transition-colors cursor-pointer ${
                      theme === t
                        ? 'text-[var(--swa-blue)] bg-[var(--swa-blue)]/10 font-black'
                        : 'text-[var(--text-main)] hover:bg-[var(--hover-bg)]'
                    }`}
                    onClick={() => {
                      toggleTheme(t);
                      setIsThemeDropdownOpen(false);
                    }}
                  >
                    <span className="text-sm">{themeIcons[t]}</span>
                    <span>{t}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Settings Button */}
          <button
            className={`border rounded-xl px-2.5 sm:px-3 py-1.5 text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
              isLocked
                ? 'bg-white/5 border-white/10 text-white/40 cursor-not-allowed'
                : 'bg-white/10 border-white/20 text-white hover:bg-white/20 cursor-pointer'
            }`}
            onClick={() => {
              if (!isLocked) openSettings();
            }}
            disabled={isLocked}
            title="App Settings"
          >
            <span>⚙️</span>
            <span className="hidden sm:inline">Settings</span>
          </button>

          {/* User Guide Button */}
          <button
            className="bg-white/10 border border-white/20 text-white rounded-xl w-8 h-8 flex items-center justify-center font-black text-xs hover:bg-white/20 transition-colors cursor-pointer shrink-0"
            onClick={openGuide}
            title="User Guide"
          >
            ?
          </button>
        </div>
      </div>

      {user && (cloudSyncState === 'error' || cloudSyncError) && (
        <div className="bg-rose-950 border-t border-rose-500/40 px-3 sm:px-6 py-1.5 text-rose-100 text-[11px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle size={14} className="text-rose-400 shrink-0" />
            <span className="font-semibold truncate">
              Cloud Sync Error: {cloudSyncError || 'Failed to sync changes to Firestore.'}
            </span>
          </div>
          <button
            onClick={forceSyncToCloud}
            className="px-2.5 py-0.5 rounded bg-rose-500 hover:bg-rose-400 text-white font-bold text-[10px] shrink-0 cursor-pointer transition-colors"
          >
            Retry Push
          </button>
        </div>
      )}
      </header>
    </>
  );
};
