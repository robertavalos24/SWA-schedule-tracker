import React, { useState, useMemo } from 'react';
import { Settings, FmlaCase, LogsState } from '../types';
import {
  Calendar,
  User,
  DollarSign,
  Percent,
  TrendingUp,
  Briefcase,
  Edit2,
  Info,
  Clock,
  ShieldCheck,
  History,
  Trash2,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal
} from 'lucide-react';
import { useModalStore } from '../store/useModalStore';

interface SettingsBarProps {
  settings: Settings;
  updateSettings: (newSettings: Partial<Settings>) => void;
  baseSalary: string;
  calculatedSalary: string;
  endOfYearSalary: string;
  hourlyRate: string;
  fmlaCases: FmlaCase[];
  logs: LogsState;
  viewYear: number;
  effectiveLevel: string;
  resetAppData: () => void;
}

export const SettingsBar: React.FC<SettingsBarProps> = ({
  settings,
  updateSettings,
  baseSalary,
  calculatedSalary,
  endOfYearSalary,
  hourlyRate,
  fmlaCases,
  logs,
  viewYear,
  effectiveLevel,
  resetAppData
}) => {
  const { openModal } = useModalStore();
  const [isExpanded, setIsExpanded] = useState(false);
  const [tempCalculatedSalary, setTempCalculatedSalary] = useState<string | undefined>(undefined);
  const [tempBaseSalary, setTempBaseSalary] = useState<string | undefined>(undefined);

  const formatSalaryInput = (val: string) => {
    const num = parseFloat(val.replace(/[^0-9.-]+/g, '')) || 0;
    return '$' + num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  const unformatSalaryInput = (val: string) => {
    return val.replace(/[^0-9.-]+/g, '');
  };

  const fmlaSummary = useMemo(() => {
    let status: 'none' | 'warning' | 'danger' = 'none';
    let totalUsed = 0;
    let totalContinuousHours = 0;
    const perCaseUsed: Record<string, number> = {};

    if (fmlaCases && fmlaCases.length > 0) {
      const today = new Date();
      for (const c of fmlaCases) {
        if ((c.leaveType === 'Continuous' || c.isContinuous) && c.continuousWeeks) {
          totalContinuousHours += c.continuousWeeks * 40;
        }
        if (c.startD) {
          const sDate = new Date(c.startD + 'T12:00:00');
          const eDate = new Date(sDate);
          eDate.setFullYear(eDate.getFullYear() + 1);
          eDate.setDate(eDate.getDate() - 1);

          const diffTime = eDate.getTime() - today.getTime();
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

          if (diffDays <= 7 && diffDays >= 0) {
            status = 'danger';
          } else if (diffDays <= 30 && diffDays >= 0 && status !== 'danger') {
            status = 'warning';
          }
        }
      }

      for (const d in logs) {
        const entries = logs[d];
        if (!Array.isArray(entries)) continue;
        for (let i = 0; i < entries.length; i++) {
          const e = entries[i];
          if (e.type === 'FMLA-P' || e.type === 'FML-UNP') {
            const hrs = parseFloat(e.hrs as any) || 8;
            totalUsed += hrs;
            if (fmlaCases.length <= 1) {
              const onlyKey = String(fmlaCases[0]?.num ?? '0');
              perCaseUsed[onlyKey] = (perCaseUsed[onlyKey] || 0) + hrs;
            } else if (e.fmlaCase !== undefined) {
              const key = String(e.fmlaCase);
              perCaseUsed[key] = (perCaseUsed[key] || 0) + hrs;
            }
          }
        }
      }
    }

    const overallRemaining = 480 - totalUsed - totalContinuousHours;
    return { status, overallRemaining, perCaseUsed };
  }, [fmlaCases, logs]);

  const activeLevel = settings.payHistory && settings.payHistory.length > 0 ? effectiveLevel : settings.empLevel;
  const effectiveHourlyOnly = hourlyRate.includes('/') ? hourlyRate.split('/')[1].trim() : hourlyRate;

  return (
    <div className="bg-[var(--card-bg)] rounded-2xl mb-3 shadow-xs border border-[var(--border-color)] box-border transition-colors">
      {/* Slim 1-Line Expandable Summary Bar */}
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        data-testid="settings-summary-bar"
        className="w-full px-3.5 sm:px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-[var(--hover-bg)]/60 rounded-2xl transition-colors"
      >
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-wrap text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-[var(--swa-blue)] whitespace-nowrap shrink-0">
            <SlidersHorizontal size={13} className="shrink-0" />
            <span>Level {activeLevel}</span>
          </span>

          <span className="text-[var(--text-muted)] opacity-50" aria-hidden="true">·</span>

          <span className="font-semibold text-[var(--text-main)] tabular-nums whitespace-nowrap">
            <span className="text-[var(--text-muted)] font-medium mr-1">Rate</span>
            {effectiveHourlyOnly}/hr
          </span>

          <span className="hidden md:inline text-[var(--text-muted)] opacity-50" aria-hidden="true">·</span>

          <span className="hidden md:inline font-semibold text-[var(--text-main)] tabular-nums whitespace-nowrap">
            <span className="text-[var(--text-muted)] font-medium mr-1">Salary</span>
            {endOfYearSalary !== calculatedSalary ? endOfYearSalary : calculatedSalary}
          </span>

          <span className="text-[var(--text-muted)] opacity-50" aria-hidden="true">·</span>

          <span className="font-semibold text-[var(--text-main)] tabular-nums whitespace-nowrap">
            <span className="text-[var(--text-muted)] font-medium mr-1">PTO Start</span>
            {settings.startPto || '0'}h
          </span>

          {fmlaCases && fmlaCases.length > 0 && (
            <>
              <span className="hidden sm:inline text-[var(--text-muted)] opacity-50" aria-hidden="true">·</span>
              <span
                className={`hidden sm:inline font-semibold tabular-nums whitespace-nowrap ${
                  fmlaSummary.status === 'danger' || fmlaSummary.overallRemaining < 40
                    ? 'text-[var(--swa-red)]'
                    : fmlaSummary.status === 'warning'
                    ? 'text-[var(--swa-orange)]'
                    : 'text-[var(--text-main)]'
                }`}
              >
                <span className="text-[var(--text-muted)] font-medium mr-1">FMLA</span>
                {fmlaSummary.overallRemaining.toFixed(1)}h
              </span>
            </>
          )}

          <span className="hidden lg:inline text-[var(--text-muted)] opacity-50" aria-hidden="true">·</span>

          <span className="hidden lg:inline text-[var(--text-muted)] font-medium whitespace-nowrap">
            {settings.enableTaxes === 'true'
              ? `Taxes: ${(settings.taxFilingStatus || 'single').toUpperCase()}`
              : 'Taxes: Off'}
          </span>
        </div>

        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--swa-blue)] whitespace-nowrap shrink-0">
          <span className="hidden sm:inline">{isExpanded ? 'Collapse' : 'Edit Parameters'}</span>
          {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </span>
      </button>

      {/* Expanded Parameter Editor */}
      {isExpanded && (
        <div className="px-3.5 sm:px-5 pb-4 pt-3 border-t border-[var(--border-color)] flex flex-col gap-3.5">
          {/* Primary Parameters Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-9 gap-2.5">
            {/* Hire Date */}
            <div className="bg-[var(--sub-bg)] p-2.5 rounded-xl border border-[var(--border-color)] flex flex-col justify-between">
              <label className="text-[11px] font-bold text-[var(--text-muted)] mb-1 flex items-center gap-1.5 whitespace-nowrap">
                <Calendar size={12} className="text-[var(--swa-blue)] shrink-0" />
                Hire Date
              </label>
              <input
                type="date"
                className="p-1.5 border border-[var(--border-color)] rounded-lg text-xs w-full box-border bg-[var(--input-bg)] text-[var(--text-main)] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--swa-blue)]/20"
                value={settings.hireDate}
                onChange={(e) => updateSettings({ hireDate: e.target.value })}
              />
            </div>

            {/* Level */}
            <div className="bg-[var(--sub-bg)] p-2.5 rounded-xl border border-[var(--border-color)] flex flex-col justify-between">
              <label className="text-[11px] font-bold text-[var(--text-muted)] mb-1 flex items-center gap-1.5 whitespace-nowrap">
                <User size={12} className="text-[var(--swa-blue)] shrink-0" />
                Level
              </label>
              <div className="relative">
                <select
                  className={`p-1.5 pr-6 border border-[var(--border-color)] rounded-lg text-xs w-full box-border bg-[var(--input-bg)] text-[var(--text-main)] font-bold focus:outline-none focus:ring-2 focus:ring-[var(--swa-blue)]/20 appearance-none cursor-pointer ${
                    settings.payHistory && settings.payHistory.length > 0 ? 'opacity-80 pointer-events-none' : ''
                  }`}
                  value={activeLevel}
                  disabled={!!(settings.payHistory && settings.payHistory.length > 0)}
                  onChange={(e) => {
                    const newLevel = e.target.value;
                    let newStiBonusPct = settings.stiBonusPct;
                    if (newLevel === 'P1') newStiBonusPct = '0';
                    else if (newLevel === 'P2') newStiBonusPct = '4';
                    else if (newLevel === 'P3' || newLevel === 'P4') newStiBonusPct = '5';
                    updateSettings({ empLevel: newLevel, stiBonusPct: newStiBonusPct });
                  }}
                >
                  <option value="P1">P1</option>
                  <option value="P2">P2</option>
                  <option value="P3">P3</option>
                  <option value="P4">P4</option>
                </select>
                <div className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
                  <ChevronDown size={12} />
                </div>
              </div>
            </div>

            {/* PTO As Of */}
            <div className="bg-[var(--sub-bg)] p-2.5 rounded-xl border border-[var(--border-color)] flex flex-col justify-between">
              <label className="text-[11px] font-bold text-[var(--text-muted)] mb-1 flex items-center gap-1.5 whitespace-nowrap">
                <Calendar size={12} className="text-[var(--swa-blue)] shrink-0" />
                PTO As Of
              </label>
              <input
                type="date"
                className="p-1.5 border border-[var(--border-color)] rounded-lg text-xs w-full box-border bg-[var(--input-bg)] text-[var(--text-main)] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--swa-blue)]/20"
                value={settings.asOfDate}
                onChange={(e) => updateSettings({ asOfDate: e.target.value })}
              />
            </div>

            {/* PTO Balance */}
            <div className="bg-[var(--sub-bg)] p-2.5 rounded-xl border border-[var(--border-color)] flex flex-col justify-between">
              <label
                className="text-[11px] font-bold text-[var(--text-muted)] mb-1 flex items-center justify-between gap-1 cursor-pointer hover:text-[var(--swa-orange)] transition-colors whitespace-nowrap"
                onClick={() => openModal('correction')}
                title="Click to add a PTO balance correction"
              >
                <span className="flex items-center gap-1.5">
                  <TrendingUp size={12} className="text-[var(--swa-blue)] shrink-0" />
                  PTO Bal
                </span>
                {(settings.correctionDate || settings.accrualChangeDate) && (
                  <span className="text-[9px] font-bold text-[var(--swa-orange)]" title="Correction applied">
                    Adj
                  </span>
                )}
              </label>
              <input
                type="number"
                step="any"
                className="p-1.5 border border-[var(--border-color)] rounded-lg text-xs w-full box-border bg-[var(--input-bg)] text-[var(--text-main)] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--swa-blue)]/20"
                value={settings.startPto}
                onChange={(e) => updateSettings({ startPto: e.target.value })}
              />
            </div>

            {/* Base Salary */}
            <div className="bg-[var(--sub-bg)] p-2.5 rounded-xl border border-[var(--border-color)] flex flex-col justify-between col-span-2 sm:col-span-1">
              <label className="text-[11px] font-bold text-[var(--text-muted)] mb-1 flex items-center gap-1.5 whitespace-nowrap">
                <DollarSign size={12} className="text-[var(--swa-blue)] shrink-0" />
                Base (Jan–Feb)
              </label>
              <input
                type="text"
                placeholder="$0.00"
                className={`p-1.5 border border-[var(--border-color)] rounded-lg text-xs w-full box-border bg-[var(--input-bg)] text-[var(--text-main)] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--swa-blue)]/20 ${
                  settings.payHistory && settings.payHistory.length > 0 ? 'opacity-70 cursor-not-allowed' : ''
                }`}
                value={tempBaseSalary !== undefined ? tempBaseSalary : baseSalary}
                readOnly={!!(settings.payHistory && settings.payHistory.length > 0)}
                onFocus={() => {
                  if (settings.payHistory && settings.payHistory.length > 0) return;
                  setTempBaseSalary(unformatSalaryInput(baseSalary));
                }}
                onBlur={(e) => {
                  if (settings.payHistory && settings.payHistory.length > 0) return;
                  const formatted = formatSalaryInput(e.target.value);
                  updateSettings({
                    salary: formatted,
                    initialSalary: formatted,
                    baseYear: viewYear.toString(),
                    initialYear: viewYear.toString()
                  });
                  setTempBaseSalary(undefined);
                }}
                onChange={(e) => {
                  if (settings.payHistory && settings.payHistory.length > 0) return;
                  setTempBaseSalary(e.target.value);
                }}
              />
            </div>

            {/* Hourly Rate */}
            <div className="bg-[var(--sub-bg)] p-2.5 rounded-xl border border-[var(--border-color)] flex flex-col justify-between">
              <label className="text-[11px] font-bold text-[var(--text-muted)] mb-1 flex items-center gap-1.5 whitespace-nowrap">
                <Clock size={12} className="text-[var(--swa-blue)] shrink-0" />
                Hourly Rate
              </label>
              <div className="p-1.5 border border-[var(--border-color)] rounded-lg text-xs w-full box-border bg-[var(--hover-bg)] font-bold tabular-nums text-[var(--swa-blue)] text-center truncate">
                {hourlyRate}
              </div>
            </div>

            {/* Raise % */}
            <div className="bg-[var(--sub-bg)] p-2.5 rounded-xl border border-[var(--border-color)] flex flex-col justify-between">
              <label className="text-[11px] font-bold text-[var(--text-muted)] mb-1 flex items-center gap-1.5 whitespace-nowrap">
                <Percent size={12} className="text-[var(--swa-blue)] shrink-0" />
                Raise %
              </label>
              <select
                className="p-1.5 border border-[var(--border-color)] rounded-lg text-xs w-full box-border bg-[var(--input-bg)] text-[var(--text-main)] font-bold tabular-nums focus:outline-none focus:ring-2 focus:ring-[var(--swa-blue)]/20 cursor-pointer"
                value={settings.pctIncrease}
                onChange={(e) => updateSettings({ pctIncrease: e.target.value })}
              >
                {Array.from({ length: 21 }, (_, i) => i * 0.5).map((val) => (
                  <option key={val} value={val.toFixed(1)}>
                    {val.toFixed(1)}%
                  </option>
                ))}
              </select>
            </div>

            {/* Current Salary (Mar-Dec) */}
            <div
              className="bg-[var(--sub-bg)] p-2.5 rounded-xl border border-[var(--border-color)] flex flex-col justify-between col-span-2 sm:col-span-1"
              title="Input current Mar-Dec salary to auto-calculate Jan-Feb Base Salary based on Raise %"
            >
              <label className="text-[11px] font-bold text-[var(--text-muted)] mb-1 flex items-center justify-between whitespace-nowrap">
                <span
                  className="flex items-center gap-1.5 cursor-pointer hover:text-[var(--swa-blue)] transition-colors truncate"
                  onClick={() => openModal('ytdSummary')}
                >
                  <DollarSign size={12} className="text-[var(--swa-blue)] shrink-0" />
                  Mar–Dec Salary
                </span>
                <Edit2
                  size={11}
                  className="opacity-60 cursor-pointer hover:opacity-100 transition-opacity shrink-0"
                  onClick={() => openModal('ytdSummary')}
                />
              </label>
              <input
                type="text"
                placeholder="$0.00"
                className={`p-1.5 border border-[var(--border-color)] rounded-lg text-xs w-full box-border bg-[var(--input-bg)] text-[var(--text-main)] font-bold tabular-nums text-center focus:outline-none focus:ring-2 focus:ring-[var(--swa-blue)]/20 ${
                  settings.payHistory && settings.payHistory.length > 0 ? 'opacity-70 cursor-not-allowed' : ''
                }`}
                value={tempCalculatedSalary !== undefined ? tempCalculatedSalary : calculatedSalary}
                readOnly={!!(settings.payHistory && settings.payHistory.length > 0)}
                onFocus={() => {
                  if (settings.payHistory && settings.payHistory.length > 0) return;
                  setTempCalculatedSalary(unformatSalaryInput(calculatedSalary));
                }}
                onChange={(e) => {
                  if (settings.payHistory && settings.payHistory.length > 0) return;
                  setTempCalculatedSalary(e.target.value);
                  const numVal = parseFloat(e.target.value.replace(/[^0-9.-]+/g, '')) || 0;
                  const pct = parseFloat(settings.pctIncrease) || 0;
                  const calculatedJanFeb = numVal / (1 + pct / 100);
                  const formattedJanFeb =
                    '$' +
                    calculatedJanFeb.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2
                    });
                  updateSettings({
                    salary: formattedJanFeb,
                    initialSalary: formattedJanFeb,
                    baseYear: viewYear.toString(),
                    initialYear: viewYear.toString()
                  });
                }}
                onBlur={() => {
                  setTempCalculatedSalary(undefined);
                }}
              />
            </div>

            {/* Latest Salary (Dec 31) */}
            {calculatedSalary !== endOfYearSalary && (
              <div className="bg-[var(--sub-bg)] p-2.5 rounded-xl border border-[var(--border-color)] flex flex-col justify-between col-span-2 sm:col-span-1">
                <label className="text-[11px] font-bold text-[var(--text-muted)] mb-1 flex items-center justify-between whitespace-nowrap">
                  <span
                    className="flex items-center gap-1.5 cursor-pointer hover:text-[var(--swa-blue)] transition-colors truncate"
                    onClick={() => openModal('ytdSummary')}
                  >
                    <DollarSign size={12} className="text-[var(--swa-blue)] shrink-0" />
                    Dec 31 Salary
                  </span>
                  <span title="Includes any promotions or adjustments during the year.">
                    <Info size={11} className="opacity-60 cursor-help shrink-0" />
                  </span>
                </label>
                <input
                  type="text"
                  className="p-1.5 border border-[var(--border-color)] rounded-lg text-xs w-full box-border bg-[var(--input-bg)] text-[var(--text-main)] font-bold tabular-nums text-center opacity-80 cursor-default"
                  value={endOfYearSalary}
                  readOnly
                />
              </div>
            )}
          </div>

          {/* Consolidated Action Row (FMLA, STI Bonus, Pay History & Adjustments) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 border-t border-[var(--border-color)] pt-3">
            {/* FMLA Manage */}
            <div className="relative group">
              <button
                type="button"
                onClick={() => openModal('fmlaManager')}
                className={`flex items-center justify-center gap-2 py-2 px-4 font-bold text-xs cursor-pointer bg-[var(--input-bg)] text-[var(--swa-blue)] border rounded-xl w-full transition-colors hover:bg-[var(--hover-bg)] whitespace-nowrap ${
                  fmlaSummary.status === 'danger'
                    ? 'border-[var(--swa-red)] text-[var(--swa-red)]'
                    : fmlaSummary.status === 'warning'
                    ? 'border-[var(--swa-orange)] text-[var(--swa-orange)]'
                    : 'border-[var(--border-color)] hover:border-[var(--swa-blue)]'
                }`}
              >
                <Briefcase size={14} className="shrink-0" />
                <span>Manage FMLA Cases</span>
                {fmlaCases && fmlaCases.length > 0 && (
                  <span className="text-[11px] font-mono tabular-nums opacity-80">
                    ({fmlaSummary.overallRemaining.toFixed(1)}h)
                  </span>
                )}
              </button>

              {fmlaCases && fmlaCases.length > 0 && (
                <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-max min-w-[200px] bg-[var(--card-bg)] border border-[var(--border-color)] text-[var(--text-main)] text-[11px] rounded-xl p-3 opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-opacity z-50 pointer-events-none shadow-xl">
                  <div className="font-bold mb-2 border-b border-[var(--border-color)] pb-1.5 text-[var(--swa-blue)] flex items-center gap-1.5">
                    <Info size={12} />
                    FMLA Balance Summary
                  </div>
                  <div className="space-y-1 tabular-nums">
                    <div className="flex justify-between gap-4 pb-1.5 border-b border-[var(--border-color)]">
                      <span className="font-semibold text-[var(--text-muted)]">Overall (480h):</span>
                      <span
                        className={`font-bold ${
                          fmlaSummary.overallRemaining <= 0 ? 'text-[var(--swa-red)]' : 'text-[var(--text-main)]'
                        }`}
                      >
                        {fmlaSummary.overallRemaining.toFixed(1)}h
                      </span>
                    </div>
                    {fmlaCases.map((c, i) => {
                      if (c.leaveType === 'Continuous' || c.isContinuous) {
                        return (
                          <div key={i} className="flex justify-between gap-4">
                            <span className="font-semibold">Case #{c.num}:</span>
                            <span className="font-bold text-[var(--text-muted)]">Continuous</span>
                          </div>
                        );
                      }
                      const used = fmlaSummary.perCaseUsed[String(c.num)] || 0;
                      const remaining = (parseFloat(c.bal as any) || 0) - used;
                      return (
                        <div key={i} className="flex justify-between gap-4">
                          <span className="font-semibold">Case #{c.num}:</span>
                          <span className={`font-bold ${remaining <= 0 ? 'text-[var(--swa-red)]' : 'text-[var(--text-main)]'}`}>
                            {c.bal ? `${remaining.toFixed(1)}h` : `-${used.toFixed(1)}h`}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* STI Bonus */}
            <button
              type="button"
              onClick={() => openModal('sti')}
              className="flex items-center justify-center gap-2 py-2 px-4 font-bold text-xs cursor-pointer bg-[var(--input-bg)] text-[var(--pay-green)] border border-[var(--border-color)] rounded-xl transition-colors hover:border-[var(--pay-green)] hover:bg-[var(--hover-bg)] whitespace-nowrap"
            >
              <TrendingUp size={14} className="shrink-0" />
              <span>STI Bonus Calculator</span>
            </button>

            {/* Consolidated Pay History, Promotions & Market Adjustments */}
            <button
              type="button"
              onClick={() => openModal('payHistory')}
              className="flex items-center justify-center gap-2 py-2 px-4 font-bold text-xs cursor-pointer bg-[var(--input-bg)] text-[var(--text-main)] border border-[var(--border-color)] rounded-xl transition-colors hover:border-[var(--swa-blue)] hover:bg-[var(--hover-bg)] whitespace-nowrap"
            >
              <History size={14} className="text-[var(--swa-blue)] shrink-0" />
              <span>Pay History, Promotions & Adj</span>
            </button>
          </div>

          {/* Row 3 - Tax Settings & Confirmation-Guarded Reset */}
          <div className="border-t border-[var(--border-color)] pt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 bg-[var(--sub-bg)] px-3 py-1.5 rounded-xl border border-[var(--border-color)]">
                <span className="text-xs font-bold text-[var(--text-main)] flex items-center gap-1.5">
                  <ShieldCheck size={14} className="text-[var(--pay-green)] shrink-0" />
                  Tax Withholding
                </span>
                <button
                  type="button"
                  className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-150 focus:outline-none ${
                    settings.enableTaxes === 'true' ? 'bg-[var(--pay-green)]' : 'bg-gray-300 dark:bg-zinc-700'
                  }`}
                  onClick={() => {
                    const newVal = settings.enableTaxes === 'true' ? 'false' : 'true';
                    updateSettings({ enableTaxes: newVal });
                    if (newVal === 'true') {
                      openModal('taxSettings');
                    }
                  }}
                >
                  <span
                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow transition duration-150 ${
                      settings.enableTaxes === 'true' ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {settings.enableTaxes === 'true' && (
                <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)] flex-wrap">
                  <span>
                    Filing: <strong className="text-[var(--text-main)] capitalize">{settings.taxFilingStatus || 'single'}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">
                    Dependents: <strong className="text-[var(--text-main)]">{settings.taxDependents || '0'}</strong>
                  </span>
                  {settings.fedTaxExempt === 'true' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-[var(--swa-red)] font-bold">Fed Exempt</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>TX State 0.00%</span>
                  <button
                    type="button"
                    onClick={() => openModal('taxSettings')}
                    className="ml-1 text-xs text-[var(--swa-blue)] hover:underline font-bold cursor-pointer"
                  >
                    Adjust
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={resetAppData}
              className="text-xs font-bold text-[var(--swa-red)] hover:bg-[var(--swa-red)]/10 px-3 py-1.5 rounded-xl border border-[var(--swa-red)]/30 transition-colors flex items-center gap-1.5 cursor-pointer ml-auto"
              title="Reset Calendar or Factory Reset"
            >
              <Trash2 size={12} />
              <span>Reset Options</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
