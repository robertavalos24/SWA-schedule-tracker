import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  RotateCcw,
  Save,
  Trash2,
  Settings as SettingsIcon,
  Plus,
  Minus,
} from 'lucide-react';
import {
  LogsState,
  MidCountsState,
  PaySimulationPreset,
  Settings,
} from '../types';
import {
  PaydayTarget,
  SurgeOtMode,
  WhatIfSimulationInput,
  getNextUpcomingPayday,
  stepPayday,
  simulateWhatIfPaycheck,
  formatMultiplierValue,
} from '../utils/calculations';
import { useToast } from '../contexts/ToastContext';

interface PaycheckSimulatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialPaycheck?: { y: number; m: number; d: number } | null;
  logs: LogsState;
  midCounts: MidCountsState;
  settings: Settings;
  stats: any;
  isSignedIn: boolean;
  updateSettings: (newSettings: Partial<Settings>) => void;
  onOpenPaySettings: () => void;
}

const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const fmtMoney = (val: number): string =>
  `$${Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtSignedMoney = (val: number): string => {
  if (Math.abs(val) < 0.005) return '$0.00';
  return `${val > 0 ? '+' : '-'}${fmtMoney(val)}`;
};

const clampStep = (val: number, min: number, max: number): number => {
  if (!Number.isFinite(val)) return min;
  return Math.min(max, Math.max(min, Math.round(val * 2) / 2));
};

export const PaycheckSimulatorModal: React.FC<PaycheckSimulatorModalProps> = ({
  isOpen,
  onClose,
  initialPaycheck,
  logs,
  midCounts,
  settings,
  stats,
  isSignedIn,
  updateSettings,
  onOpenPaySettings,
}) => {
  const { showToast } = useToast();

  const [targetPayday, setTargetPayday] = useState<PaydayTarget>(() =>
    getNextUpcomingPayday()
  );

  const [otHrs, setOtHrs] = useState<number>(0);
  const [dtHrs, setDtHrs] = useState<number>(0);
  const [surgeHrs, setSurgeHrs] = useState<number>(0);
  const [surgeMult, setSurgeMult] = useState<number>(2.5);
  const [surgeCustomInput, setSurgeCustomInput] = useState<string>('2.5');
  const [isCustomSurgeMult, setIsCustomSurgeMult] = useState<boolean>(false);
  const [surgeMode, setSurgeMode] = useState<SurgeOtMode>('pickup');
  const [holWorkedHrs, setHolWorkedHrs] = useState<number>(0);
  const [extraMidShifts, setExtraMidShifts] = useState<number>(0);
  const [wopHrs, setWopHrs] = useState<number>(0);
  const [k401PctOverride, setK401PctOverride] = useState<number | null>(null);
  const [previewTaxes, setPreviewTaxes] = useState<boolean>(
    settings.enableTaxes === 'true'
  );

  const [showMoreOptions, setShowMoreOptions] = useState<boolean>(false);
  const [showDetailedTable, setShowDetailedTable] = useState<boolean>(false);
  const [showSaveForm, setShowSaveForm] = useState<boolean>(false);
  const [scenarioName, setScenarioName] = useState<string>('');
  const [activePresetId, setActivePresetId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    if (initialPaycheck) {
      setTargetPayday({
        y: initialPaycheck.y,
        m: initialPaycheck.m,
        d: initialPaycheck.d === 20 ? 20 : 5,
      });
    } else {
      setTargetPayday(getNextUpcomingPayday());
    }
    setPreviewTaxes(settings.enableTaxes === 'true');
  }, [isOpen, initialPaycheck, settings.enableTaxes]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  const levers: WhatIfSimulationInput = useMemo(
    () => ({
      otHrs,
      dtHrs,
      surgeHrs,
      surgeMult,
      surgeMode,
      holWorkedHrs,
      extraMidShifts,
      wopHrs,
      k401PctOverride,
      previewTaxes,
    }),
    [
      otHrs,
      dtHrs,
      surgeHrs,
      surgeMult,
      surgeMode,
      holWorkedHrs,
      extraMidShifts,
      wopHrs,
      k401PctOverride,
      previewTaxes,
    ]
  );

  const sim = useMemo(
    () =>
      simulateWhatIfPaycheck(targetPayday, logs, midCounts, settings, levers),
    [targetPayday, logs, midCounts, settings, levers]
  );

  const savedPresets: PaySimulationPreset[] = useMemo(() => {
    if (!Array.isArray(settings.savedPaySimulations)) return [];
    return settings.savedPaySimulations;
  }, [settings.savedPaySimulations]);

  const secondaryActiveCount =
    (holWorkedHrs > 0 ? 1 : 0) +
    (extraMidShifts > 0 ? 1 : 0) +
    (wopHrs > 0 ? 1 : 0) +
    (k401PctOverride !== null ? 1 : 0) +
    (previewTaxes !== (settings.enableTaxes === 'true') ? 1 : 0);

  const hasAnyAdjustment =
    otHrs > 0 || dtHrs > 0 || surgeHrs > 0 || secondaryActiveCount > 0;

  const handleResetLevers = () => {
    setOtHrs(0);
    setDtHrs(0);
    setSurgeHrs(0);
    setSurgeMult(2.5);
    setSurgeCustomInput('2.5');
    setIsCustomSurgeMult(false);
    setSurgeMode('pickup');
    setHolWorkedHrs(0);
    setExtraMidShifts(0);
    setWopHrs(0);
    setK401PctOverride(null);
    setPreviewTaxes(settings.enableTaxes === 'true');
    setActivePresetId(null);
  };

  const handleSavePreset = () => {
    const cleanName = scenarioName.trim().slice(0, 60);
    if (!cleanName) {
      showToast('Enter a short name for this scenario first.', 'warning');
      return;
    }

    const existingIdx = savedPresets.findIndex(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase()
    );

    const presetObj: PaySimulationPreset = {
      id:
        existingIdx >= 0
          ? savedPresets[existingIdx].id
          : `sim_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: cleanName,
      otHrs: clampStep(otHrs, 0, 120),
      dtHrs: clampStep(dtHrs, 0, 120),
      surgeHrs: clampStep(surgeHrs, 0, 120),
      surgeMult: Math.min(10, Math.max(1.05, Math.round(surgeMult * 100) / 100)),
      surgeMode,
      holWorkedHrs: clampStep(holWorkedHrs, 0, 40),
      extraMidShifts: clampStep(extraMidShifts, 0, 20),
      wopHrs: clampStep(wopHrs, 0, 120),
      k401PctOverride:
        k401PctOverride !== null && Number.isFinite(k401PctOverride)
          ? Math.min(75, Math.max(0, Math.round(k401PctOverride * 10) / 10))
          : null,
      previewTaxes: Boolean(previewTaxes),
      updatedAt: Date.now(),
    };

    let nextPresets: PaySimulationPreset[];
    if (existingIdx >= 0) {
      nextPresets = [...savedPresets];
      nextPresets[existingIdx] = presetObj;
    } else {
      nextPresets = [presetObj, ...savedPresets].slice(0, 25);
    }

    updateSettings({ savedPaySimulations: nextPresets });
    setActivePresetId(presetObj.id);
    setScenarioName('');
    setShowSaveForm(false);
    showToast(
      isSignedIn
        ? `Saved "${cleanName}" to your cloud profile.`
        : `Saved "${cleanName}" for this session.`,
      'success'
    );
  };

  const handleLoadPreset = (preset: PaySimulationPreset) => {
    const nextHol = clampStep(preset.holWorkedHrs, 0, 40);
    const nextMid = clampStep(preset.extraMidShifts, 0, 20);
    const nextWop = clampStep(preset.wopHrs, 0, 120);
    const next401 =
      preset.k401PctOverride !== null && Number.isFinite(preset.k401PctOverride)
        ? preset.k401PctOverride
        : null;
    const loadedMult =
      preset.surgeMult !== undefined && Number.isFinite(preset.surgeMult)
        ? Math.min(10, Math.max(1.05, preset.surgeMult))
        : 2.5;

    setOtHrs(clampStep(preset.otHrs, 0, 120));
    setDtHrs(clampStep(preset.dtHrs, 0, 120));
    setSurgeHrs(clampStep(preset.surgeHrs || 0, 0, 120));
    setSurgeMult(loadedMult);
    setSurgeCustomInput(String(loadedMult));
    setIsCustomSurgeMult(loadedMult !== 2.5 && loadedMult !== 3);
    setSurgeMode(preset.surgeMode === 'upgrade' ? 'upgrade' : 'pickup');
    setHolWorkedHrs(nextHol);
    setExtraMidShifts(nextMid);
    setWopHrs(nextWop);
    setK401PctOverride(next401);
    setPreviewTaxes(Boolean(preset.previewTaxes));
    setActivePresetId(preset.id);

    if (nextHol > 0 || nextMid > 0 || nextWop > 0 || next401 !== null) {
      setShowMoreOptions(true);
    }
  };

  const handleDeletePreset = (id: string, name: string) => {
    const nextPresets = savedPresets.filter((p) => p.id !== id);
    updateSettings({ savedPaySimulations: nextPresets });
    if (activePresetId === id) {
      setActivePresetId(null);
    }
    showToast(`Removed scenario "${name}".`, 'info');
  };

  if (!isOpen) return null;

  const paydayOptions: { key: string; label: string; m: number; d: 5 | 20 }[] =
    [];
  for (let m = 0; m < 12; m++) {
    paydayOptions.push({
      key: `${m}-5`,
      label: `${SHORT_MONTHS[m]} 5, ${targetPayday.y}`,
      m,
      d: 5,
    });
    paydayOptions.push({
      key: `${m}-20`,
      label: `${SHORT_MONTHS[m]} 20, ${targetPayday.y}`,
      m,
      d: 20,
    });
  }

  const effectiveK401Pct =
    k401PctOverride !== null ? k401PctOverride : sim.baseline.k401Pct;

  const annualBaseGross = typeof stats?.yg === 'number' ? stats.yg : 0;
  const annualBaseNet =
    typeof stats?.estimatedNetYear === 'number' ? stats.estimatedNetYear : 0;
  const projectedAnnualGross = Math.max(0, annualBaseGross + sim.deltas.gross);
  const projectedAnnualNet = annualBaseNet + sim.deltas.estimatedNet;

  const filingLabel =
    settings.taxFilingStatus === 'married'
      ? 'Married Joint'
      : settings.taxFilingStatus === 'hoh'
      ? 'Head of Household'
      : 'Single';

  const nextUpcoming = getNextUpcomingPayday();
  const isOnNextUpcoming =
    targetPayday.y === nextUpcoming.y &&
    targetPayday.m === nextUpcoming.m &&
    targetPayday.d === nextUpcoming.d;

  const totalDeductionsAndTaxes =
    sim.simulated.k401Ded +
    sim.simulated.insuranceAmt +
    (previewTaxes ? sim.simulated.ficaAmt + sim.simulated.fedTaxAmt : 0);

  const adjustmentSummaryParts: string[] = [];
  if (otHrs > 0) adjustmentSummaryParts.push(`+${otHrs}h OT`);
  if (dtHrs > 0) adjustmentSummaryParts.push(`+${dtHrs}h DT`);
  if (surgeHrs > 0) {
    adjustmentSummaryParts.push(
      `+${surgeHrs}h ${formatMultiplierValue(surgeMult)}× ${surgeMode === 'upgrade' ? 'Upgrade' : 'Surge'}`
    );
  }
  if (holWorkedHrs > 0) adjustmentSummaryParts.push(`+${holWorkedHrs}h Holiday`);
  if (extraMidShifts > 0) adjustmentSummaryParts.push(`+${extraMidShifts} Mid`);
  if (wopHrs > 0) adjustmentSummaryParts.push(`-${wopHrs}h Unpaid`);

  return (
    <div
      className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center z-[1050] p-0 sm:p-4 overflow-y-auto"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      data-testid="paycheck-simulator-modal"
    >
      <div className="bg-[var(--card-bg)] text-[var(--text-main)] w-full max-w-2xl rounded-t-3xl sm:rounded-3xl shadow-2xl border border-[var(--border-color)] overflow-hidden sm:my-auto flex flex-col max-h-[92dvh] transition-opacity duration-150">
        {/* Clean Top Header + Simple Paycheck Picker */}
        <div
          className="px-4 sm:px-6 py-4 border-b border-[var(--border-color)] flex flex-wrap items-center justify-between gap-3"
          style={{ background: 'radial-gradient(22rem 9rem at 0% 0%, color-mix(in srgb, var(--ra-gold) 20%, transparent), transparent 70%), linear-gradient(to bottom, color-mix(in srgb, var(--ra-gold) 7%, var(--card-bg)), var(--card-bg))' }}
        >
          <div className="min-w-0">
            <h2 className="text-lg font-extrabold tracking-tight text-[var(--text-main)]">
              Simulate Overtime & Paycheck
            </h2>
            <div className="flex items-center gap-1.5 text-xs text-[var(--text-muted)] mt-0.5 flex-wrap">
              <span>Covers {sim.periodLabel}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {fmtMoney(sim.hrVal)}/hr base
              </span>
              {!isOnNextUpcoming && (
                <>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setTargetPayday(getNextUpcomingPayday())}
                    className="text-[var(--swa-blue)] font-semibold hover:underline cursor-pointer"
                  >
                    Jump to next check
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setTargetPayday((prev) => stepPayday(prev, -1))}
              className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--hover-bg)] text-[var(--text-main)] flex items-center justify-center transition-colors cursor-pointer"
              title="Previous Paycheck"
              aria-label="Previous Paycheck"
            >
              <ChevronLeft size={15} />
            </button>

            <select
              value={`${targetPayday.m}-${targetPayday.d}`}
              onChange={(e) => {
                const [mStr, dStr] = e.target.value.split('-');
                setTargetPayday((prev) => ({
                  ...prev,
                  m: parseInt(mStr, 10),
                  d: parseInt(dStr, 10) === 20 ? 20 : 5,
                }));
              }}
              className="h-8 px-2.5 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] text-xs font-semibold text-[var(--text-main)] focus:outline-none focus:ring-1 focus:ring-[var(--swa-blue)] cursor-pointer"
              aria-label="Select Payday"
              data-testid="sim-payday-select"
            >
              {paydayOptions.map((opt) => (
                <option
                  key={opt.key}
                  value={opt.key}
                  className="bg-[var(--card-bg)] text-[var(--text-main)]"
                >
                  Paid {opt.label}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setTargetPayday((prev) => stepPayday(prev, 1))}
              className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--card-bg)] hover:bg-[var(--hover-bg)] text-[var(--text-main)] flex items-center justify-center transition-colors cursor-pointer"
              title="Next Paycheck"
              aria-label="Next Paycheck"
            >
              <ChevronRight size={15} />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="ml-1 w-8 h-8 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--hover-bg)] flex items-center justify-center transition-colors cursor-pointer"
              aria-label="Close Paycheck Simulator"
              data-testid="paycheck-simulator-close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Workspace */}
        <div className="p-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 overflow-y-auto space-y-5 flex-1">
          {/* Missing Base Salary Guard */}
          {sim.currentSalary <= 0 && (
            <div className="p-3.5 rounded-xl border border-[var(--swa-orange)]/40 bg-[var(--swa-orange)]/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="text-xs text-[var(--text-main)]">
                <span className="font-semibold">Set up your base salary first.</span>{' '}
                <span className="text-[var(--text-muted)]">
                  Sign in to load your cloud pay profile or enter your salary in Settings to see real dollar amounts.
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPaySettings();
                }}
                className="px-3.5 py-2 rounded-lg bg-[var(--swa-blue)] text-white text-xs font-semibold hover:brightness-110 transition cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <SettingsIcon size={13} />
                <span>Pay Settings</span>
              </button>
            </div>
          )}

          {/* 1. Single Clear Hero Result Card */}
          <div className="p-4 sm:p-5 rounded-xl border border-[var(--border-color)] bg-[var(--sub-bg)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <div className="text-xs font-medium text-[var(--text-muted)]">
                Estimated Take-Home Check ({SHORT_MONTHS[targetPayday.m]} {targetPayday.d})
              </div>
              <div
                className="mt-1 text-3xl sm:text-4xl font-extrabold font-mono tabular-nums tracking-tight text-[var(--text-main)]"
                data-testid="sim-simulated-net"
              >
                {fmtMoney(sim.simulated.estimatedNet)}
              </div>
              <div className="mt-1.5 flex items-center gap-1.5 flex-wrap text-xs text-[var(--text-muted)]">
                <span>
                  Current scheduled:{' '}
                  <strong
                    className="font-mono tabular-nums font-semibold text-[var(--text-main)]"
                    data-testid="sim-baseline-net"
                  >
                    {fmtMoney(sim.baseline.estimatedNet)}
                  </strong>
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">
                  Gross {fmtMoney(sim.simulated.gross)}
                </span>
              </div>
            </div>

            <div className="sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-[var(--border-color)]">
              <div
                className={`text-2xl sm:text-3xl font-extrabold font-mono tabular-nums ${
                  sim.deltas.estimatedNet > 0.005
                    ? 'text-[var(--pay-green)]'
                    : sim.deltas.estimatedNet < -0.005
                    ? 'text-[var(--swa-red)]'
                    : 'text-[var(--text-muted)]'
                }`}
                data-testid="sim-net-delta"
              >
                {fmtSignedMoney(sim.deltas.estimatedNet)}
              </div>
              <div className="text-xs text-[var(--text-muted)] mt-0.5">
                {sim.deltas.estimatedNet > 0.005
                  ? 'extra in your pocket'
                  : sim.deltas.estimatedNet < -0.005
                  ? 'less take-home pay'
                  : 'no changes added yet'}
              </div>
              {sim.effectiveNetPerExtraHr !== null && (
                <div className="text-[11px] font-mono tabular-nums text-[var(--text-muted)] mt-1">
                  Real take-home: {fmtMoney(sim.effectiveNetPerExtraHr)}/hr
                </div>
              )}
            </div>
          </div>

          {/* 2. Quick 1-Tap Shift Pickups */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                Quick Add Shifts
              </span>
              {hasAnyAdjustment && (
                <button
                  type="button"
                  onClick={handleResetLevers}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--swa-red)] hover:underline cursor-pointer whitespace-nowrap"
                  data-testid="sim-reset-btn"
                >
                  <RotateCcw size={12} />
                  <span>Reset all to 0</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setOtHrs((v) => clampStep(v + 8, 0, 120))}
                className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] text-xs font-semibold text-[var(--text-main)] transition-colors cursor-pointer whitespace-nowrap"
                data-testid="sim-ot-plus-8"
              >
                +1 OT Shift (8h)
              </button>
              <button
                type="button"
                onClick={() => setOtHrs((v) => clampStep(v + 4, 0, 120))}
                className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] text-xs font-semibold text-[var(--text-main)] transition-colors cursor-pointer whitespace-nowrap"
                data-testid="sim-ot-plus-4"
              >
                +Half OT (4h)
              </button>
              <button
                type="button"
                onClick={() => setDtHrs((v) => clampStep(v + 8, 0, 120))}
                className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] text-xs font-semibold text-[var(--text-main)] transition-colors cursor-pointer whitespace-nowrap"
                data-testid="sim-dt-plus-8"
              >
                +1 Double Time (8h)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSurgeMult(2.5);
                  setSurgeCustomInput('2.5');
                  setIsCustomSurgeMult(false);
                  setSurgeHrs((v) => clampStep(v + 8, 0, 120));
                }}
                className="px-3 py-2 rounded-lg border border-[#BE123C]/40 bg-[#BE123C]/10 hover:bg-[#BE123C]/20 text-xs font-semibold text-[#BE123C] dark:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
                data-testid="sim-surge-2.5-plus-8"
              >
                +1 Surge 2.5× (8h)
              </button>
              <button
                type="button"
                onClick={() => {
                  setSurgeMult(3.0);
                  setSurgeCustomInput('3.0');
                  setIsCustomSurgeMult(false);
                  setSurgeHrs((v) => clampStep(v + 8, 0, 120));
                }}
                className="px-3 py-2 rounded-lg border border-[#BE123C]/40 bg-[#BE123C]/10 hover:bg-[#BE123C]/20 text-xs font-semibold text-[#BE123C] dark:text-rose-300 transition-colors cursor-pointer whitespace-nowrap"
                data-testid="sim-surge-3.0-plus-8"
              >
                +1 Surge 3.0× (8h)
              </button>
              <button
                type="button"
                onClick={() => {
                  setHolWorkedHrs((v) => clampStep(v + 8, 0, 40));
                  setShowMoreOptions(true);
                }}
                className="px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] text-xs font-semibold text-[var(--text-main)] transition-colors cursor-pointer whitespace-nowrap"
              >
                +Worked Holiday (8h)
              </button>
            </div>
          </div>

          {/* 3. Primary Overtime & Double Time Sliders */}
          <div className="rounded-xl border border-[var(--border-color)] divide-y divide-[var(--border-color)]">
            {/* Overtime (1.5x) */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-semibold text-[var(--text-main)]">
                    Overtime Hours (1.5×)
                  </span>
                  <span className="ml-2 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                    {fmtMoney(sim.hrVal * 1.5)}/hr
                  </span>
                </div>
                <span
                  className={`text-xs font-mono tabular-nums font-semibold ${
                    sim.deltas.ot > 0.005
                      ? 'text-[var(--pay-green)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {sim.deltas.ot > 0.005 ? `+${fmtMoney(sim.deltas.ot)} gross` : '$0.00'}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={48}
                  step={0.5}
                  value={Math.min(48, otHrs)}
                  onChange={(e) =>
                    setOtHrs(clampStep(parseFloat(e.target.value) || 0, 0, 120))
                  }
                  className="flex-1 accent-[var(--swa-blue)] cursor-pointer"
                  aria-label="Overtime Hours Slider"
                />

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setOtHrs((v) => clampStep(v - 0.5, 0, 120))}
                    className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                    aria-label="Decrease Overtime Hours"
                  >
                    <Minus size={13} />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    step={0.5}
                    value={otHrs}
                    onChange={(e) =>
                      setOtHrs(clampStep(parseFloat(e.target.value) || 0, 0, 120))
                    }
                    className="w-16 h-8 px-2 text-center rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] text-xs font-mono tabular-nums font-semibold text-[var(--text-main)]"
                    aria-label="Overtime Hours"
                    data-testid="sim-ot-input"
                  />
                  <button
                    type="button"
                    onClick={() => setOtHrs((v) => clampStep(v + 0.5, 0, 120))}
                    className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                    aria-label="Increase Overtime Hours"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              </div>
            </div>

            {/* Double Time (2.0x) */}
            <div className="p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-sm font-semibold text-[var(--text-main)]">
                    Double Time Hours (2.0×)
                  </span>
                  <span className="ml-2 text-xs font-mono tabular-nums text-[var(--text-muted)]">
                    {fmtMoney(sim.hrVal * 2.0)}/hr
                  </span>
                </div>
                <span
                  className={`text-xs font-mono tabular-nums font-semibold ${
                    sim.deltas.dt > 0.005
                      ? 'text-[var(--pay-green)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  {sim.deltas.dt > 0.005 ? `+${fmtMoney(sim.deltas.dt)} gross` : '$0.00'}
                </span>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={48}
                  step={0.5}
                  value={Math.min(48, dtHrs)}
                  onChange={(e) =>
                    setDtHrs(clampStep(parseFloat(e.target.value) || 0, 0, 120))
                  }
                  className="flex-1 accent-[var(--swa-blue)] cursor-pointer"
                  aria-label="Double Time Hours Slider"
                />

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setDtHrs((v) => clampStep(v - 0.5, 0, 120))}
                    className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                    aria-label="Decrease Double Time Hours"
                  >
                    <Minus size={13} />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    step={0.5}
                    value={dtHrs}
                    onChange={(e) =>
                      setDtHrs(clampStep(parseFloat(e.target.value) || 0, 0, 120))
                    }
                    className="w-16 h-8 px-2 text-center rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] text-xs font-mono tabular-nums font-semibold text-[var(--text-main)]"
                    aria-label="Double Time Hours"
                    data-testid="sim-dt-input"
                  />
                  <button
                    type="button"
                    onClick={() => setDtHrs((v) => clampStep(v + 0.5, 0, 120))}
                    className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                    aria-label="Increase Double Time Hours"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              </div>
            </div>

            {/* Surge / Non-Regular Overtime (2.5x, 3.0x & Custom) */}
            <div className="p-4 space-y-3" data-testid="sim-surge-section">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-[var(--text-main)]">
                    Surge / Non-Regular OT
                  </span>
                  <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                    +{fmtMoney(sim.hrVal * sim.simulated.effectiveSurgeMult)}/hr
                  </span>
                </div>
                <span
                  className={`text-xs font-mono tabular-nums font-semibold ${
                    sim.deltas.surge > 0.005
                      ? 'text-[var(--pay-green)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                  data-testid="sim-surge-delta"
                >
                  {sim.deltas.surge > 0.005 ? `+${fmtMoney(sim.deltas.surge)} gross` : '$0.00'}
                </span>
              </div>

              {/* Rate Selector + Pickup vs Scheduled Upgrade Mode */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--sub-bg)] border border-[var(--border-color)]">
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomSurgeMult(false);
                      setSurgeMult(2.5);
                      setSurgeCustomInput('2.5');
                    }}
                    data-testid="sim-surge-rate-2.5"
                    className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      !isCustomSurgeMult && surgeMult === 2.5
                        ? 'bg-[#BE123C] text-white shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    2.5×
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCustomSurgeMult(false);
                      setSurgeMult(3.0);
                      setSurgeCustomInput('3.0');
                    }}
                    data-testid="sim-surge-rate-3.0"
                    className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      !isCustomSurgeMult && surgeMult === 3.0
                        ? 'bg-[#BE123C] text-white shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    3.0×
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsCustomSurgeMult(true)}
                    data-testid="sim-surge-rate-custom"
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      isCustomSurgeMult
                        ? 'bg-[#BE123C] text-white shadow-xs'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                  >
                    Custom
                  </button>
                  {isCustomSurgeMult && (
                    <div className="flex items-center gap-1 pl-1 pr-0.5">
                      <input
                        type="number"
                        step="0.25"
                        min="1.05"
                        max="10"
                        value={surgeCustomInput}
                        onChange={(e) => {
                          const val = e.target.value;
                          setSurgeCustomInput(val);
                          const parsed = parseFloat(val);
                          if (Number.isFinite(parsed) && parsed >= 1.05) {
                            setSurgeMult(Math.min(10, Math.round(parsed * 100) / 100));
                          }
                        }}
                        aria-label="Custom Surge Multiplier"
                        data-testid="sim-surge-custom-mult"
                        className="w-14 h-6 px-1.5 text-center rounded border border-[var(--border-color)] bg-[var(--input-bg)] text-xs font-mono tabular-nums font-semibold text-[var(--text-main)]"
                      />
                      <span className="text-xs font-mono text-[var(--text-muted)]">×</span>
                    </div>
                  )}
                </div>

                <div className="inline-flex items-center gap-1 p-1 rounded-lg bg-[var(--sub-bg)] border border-[var(--border-color)]">
                  <button
                    type="button"
                    onClick={() => setSurgeMode('pickup')}
                    data-testid="sim-surge-mode-pickup"
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      surgeMode === 'pickup'
                        ? 'bg-[var(--card-bg)] text-[var(--text-main)] shadow-xs border border-[var(--border-color)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                    title={`Unscheduled extra shift: adds full ${formatMultiplierValue(surgeMult)}x`}
                  >
                    Extra Pickup (+{formatMultiplierValue(surgeMult)}×)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSurgeMode('upgrade')}
                    data-testid="sim-surge-mode-upgrade"
                    className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      surgeMode === 'upgrade'
                        ? 'bg-[var(--card-bg)] text-[var(--text-main)] shadow-xs border border-[var(--border-color)]'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-main)]'
                    }`}
                    title={`Already salaried 1.0x workday: adds +${formatMultiplierValue(Math.max(0, surgeMult - 1))}x premium`}
                  >
                    Shift Upgrade (+{formatMultiplierValue(Math.max(0, surgeMult - 1))}×)
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <input
                  type="range"
                  min={0}
                  max={48}
                  step={0.5}
                  value={Math.min(48, surgeHrs)}
                  onChange={(e) =>
                    setSurgeHrs(clampStep(parseFloat(e.target.value) || 0, 0, 120))
                  }
                  className="flex-1 accent-[#BE123C] cursor-pointer"
                  aria-label="Surge Overtime Hours Slider"
                />

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSurgeHrs((v) => clampStep(v - 0.5, 0, 120))}
                    className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                    aria-label="Decrease Surge Overtime Hours"
                  >
                    <Minus size={13} />
                  </button>
                  <input
                    type="number"
                    min={0}
                    max={120}
                    step={0.5}
                    value={surgeHrs}
                    onChange={(e) =>
                      setSurgeHrs(clampStep(parseFloat(e.target.value) || 0, 0, 120))
                    }
                    className="w-16 h-8 px-2 text-center rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] text-xs font-mono tabular-nums font-semibold text-[var(--text-main)]"
                    aria-label="Surge Overtime Hours"
                    data-testid="sim-surge-input"
                  />
                  <button
                    type="button"
                    onClick={() => setSurgeHrs((v) => clampStep(v + 0.5, 0, 120))}
                    className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                    aria-label="Increase Surge Overtime Hours"
                  >
                    <Plus size={13} />
                  </button>
                </div>
              </div>
            </div>

            {/* Progressive Disclosure: Secondary Adjustments */}
            <div>
              <button
                type="button"
                onClick={() => setShowMoreOptions((prev) => !prev)}
                className="w-full px-4 py-3 flex items-center justify-between gap-2 text-left bg-[var(--sub-bg)]/60 hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
              >
                <div className="text-xs font-semibold text-[var(--text-main)]">
                  More Options (Holiday, Midnights, Unpaid Time, 401k & Taxes)
                  {secondaryActiveCount > 0 && (
                    <span className="ml-2 text-[var(--swa-blue)] font-mono tabular-nums">
                      · {secondaryActiveCount} active
                    </span>
                  )}
                </div>
                <ChevronDown
                  size={15}
                  className={`text-[var(--text-muted)] transition-transform duration-150 shrink-0 ${
                    showMoreOptions ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {showMoreOptions && (
                <div className="divide-y divide-[var(--border-color)] border-t border-[var(--border-color)]">
                  {/* Worked Holiday Bonus */}
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-main)]">
                        Worked Holiday Hours (+1.0× bonus)
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                        +{fmtMoney(sim.hrVal)}/hr holiday premium
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setHolWorkedHrs((v) => clampStep(v - 0.5, 0, 40))
                        }
                        className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                        aria-label="Decrease Worked Holiday Hours"
                      >
                        <Minus size={13} />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={40}
                        step={0.5}
                        value={holWorkedHrs}
                        onChange={(e) =>
                          setHolWorkedHrs(
                            clampStep(parseFloat(e.target.value) || 0, 0, 40)
                          )
                        }
                        className="w-16 h-8 px-2 text-center rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] text-xs font-mono tabular-nums font-semibold text-[var(--text-main)]"
                        aria-label="Worked Holiday Hours"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setHolWorkedHrs((v) => clampStep(v + 0.5, 0, 40))
                        }
                        className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                        aria-label="Increase Worked Holiday Hours"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Extra Midnight Shifts */}
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-main)]">
                        Extra Midnight Shifts
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                        {fmtMoney(sim.midRate)}/shift ({sim.currentLevel || 'P1'})
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExtraMidShifts((v) => clampStep(v - 0.5, 0, 20))
                        }
                        className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                        aria-label="Decrease Extra Midnight Shifts"
                      >
                        <Minus size={13} />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={20}
                        step={0.5}
                        value={extraMidShifts}
                        onChange={(e) =>
                          setExtraMidShifts(
                            clampStep(parseFloat(e.target.value) || 0, 0, 20)
                          )
                        }
                        className="w-16 h-8 px-2 text-center rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] text-xs font-mono tabular-nums font-semibold text-[var(--text-main)]"
                        aria-label="Extra Midnight Shifts"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setExtraMidShifts((v) => clampStep(v + 0.5, 0, 20))
                        }
                        className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                        aria-label="Increase Extra Midnight Shifts"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Unpaid / WOP Hours */}
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-main)]">
                        Unpaid Time Off (WOP Hours)
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                        -{fmtMoney(sim.hrVal)}/hr gross reduction
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setWopHrs((v) => clampStep(v - 0.5, 0, 120))}
                        className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                        aria-label="Decrease Unpaid WOP Hours"
                      >
                        <Minus size={13} />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={120}
                        step={0.5}
                        value={wopHrs}
                        onChange={(e) =>
                          setWopHrs(clampStep(parseFloat(e.target.value) || 0, 0, 120))
                        }
                        className="w-16 h-8 px-2 text-center rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] text-xs font-mono tabular-nums font-semibold text-[var(--text-main)]"
                        aria-label="Unpaid WOP Hours"
                        data-testid="sim-wop-input"
                      />
                      <button
                        type="button"
                        onClick={() => setWopHrs((v) => clampStep(v + 0.5, 0, 120))}
                        className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                        aria-label="Increase Unpaid WOP Hours"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>

                  {/* 401(k) Contribution % */}
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-main)]">
                        401(k) Pre-Tax Contribution %
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                        Default {sim.baseline.k401Pct}%
                        {k401PctOverride !== null && (
                          <>
                            {' · '}
                            <button
                              type="button"
                              onClick={() => setK401PctOverride(null)}
                              className="text-[var(--swa-blue)] font-sans font-semibold hover:underline cursor-pointer"
                            >
                              Reset to default
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setK401PctOverride(
                            Math.max(0, Math.round((effectiveK401Pct - 1) * 10) / 10)
                          )
                        }
                        className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                        aria-label="Decrease 401k Percentage"
                      >
                        <Minus size={13} />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={75}
                        step={1}
                        value={effectiveK401Pct}
                        onChange={(e) => {
                          const raw = parseFloat(e.target.value);
                          setK401PctOverride(
                            Number.isFinite(raw)
                              ? Math.min(75, Math.max(0, raw))
                              : 0
                          );
                        }}
                        className="w-16 h-8 px-2 text-center rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] text-xs font-mono tabular-nums font-semibold text-[var(--text-main)]"
                        aria-label="401k Contribution Percentage"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setK401PctOverride(
                            Math.min(75, Math.round((effectiveK401Pct + 1) * 10) / 10)
                          )
                        }
                        className="w-8 h-8 rounded-lg border border-[var(--border-color)] bg-[var(--sub-bg)] hover:bg-[var(--hover-bg)] flex items-center justify-center cursor-pointer"
                        aria-label="Increase 401k Percentage"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Tax Withholding Toggle */}
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[var(--text-main)]">
                        Include Estimated Taxes (FICA & Federal)
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        {filingLabel} · {parseInt(settings.taxDependents, 10) || 0} dependents
                        {settings.fedTaxExempt === 'true' ? ' · Fed Exempt' : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={previewTaxes}
                      onClick={() => setPreviewTaxes((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        previewTaxes
                          ? 'bg-[var(--swa-blue)] text-white border-[var(--swa-blue)]'
                          : 'bg-[var(--sub-bg)] text-[var(--text-muted)] border-[var(--border-color)] hover:text-[var(--text-main)]'
                      }`}
                      data-testid="sim-tax-toggle"
                    >
                      {previewTaxes ? 'Taxes On' : 'Taxes Off'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 4. Simple 4-Line Paycheck Summary + Optional Full Breakdown */}
          <div className="rounded-xl border border-[var(--border-color)] overflow-hidden">
            <div className="px-4 py-2.5 bg-[var(--sub-bg)] border-b border-[var(--border-color)] flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-main)]">
                How This Check Adds Up
              </span>
              <button
                type="button"
                onClick={() => setShowDetailedTable((prev) => !prev)}
                className="text-xs font-semibold text-[var(--swa-blue)] hover:underline cursor-pointer whitespace-nowrap"
              >
                {showDetailedTable ? 'Hide full breakdown' : 'View full breakdown'}
              </button>
            </div>

            {!showDetailedTable ? (
              <div className="divide-y divide-[var(--border-color)] text-xs">
                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)]">
                    Scheduled Gross Pay
                  </span>
                  <span className="font-mono tabular-nums font-medium text-[var(--text-main)]">
                    {fmtMoney(sim.baseline.gross)}
                  </span>
                </div>

                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)]">
                    Simulated Changes
                    {adjustmentSummaryParts.length > 0
                      ? ` (${adjustmentSummaryParts.join(', ')})`
                      : ''}
                  </span>
                  <span
                    className={`font-mono tabular-nums font-semibold ${
                      sim.deltas.gross > 0.005
                        ? 'text-[var(--pay-green)]'
                        : sim.deltas.gross < -0.005
                        ? 'text-[var(--swa-red)]'
                        : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {fmtSignedMoney(sim.deltas.gross)}
                  </span>
                </div>

                <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="text-[var(--text-muted)]">
                    401(k) ({sim.simulated.k401Pct}%), Insurance
                    {previewTaxes ? ' & Est. Taxes' : ' (Taxes Off)'}
                  </span>
                  <span className="font-mono tabular-nums font-medium text-[var(--text-muted)]">
                    -{fmtMoney(totalDeductionsAndTaxes)}
                  </span>
                </div>

                <div className="px-4 py-3 bg-[var(--sub-bg)]/60 flex items-center justify-between gap-3 font-bold text-sm">
                  <span className="text-[var(--text-main)]">
                    Estimated Take-Home Pay
                  </span>
                  <span className="font-mono tabular-nums text-[var(--pay-green)]">
                    {fmtMoney(sim.simulated.estimatedNet)}
                  </span>
                </div>
              </div>
            ) : (
              <div>
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-[var(--sub-bg)]/50 border-b border-[var(--border-color)] text-[11px] font-semibold text-[var(--text-muted)]">
                    <tr>
                      <th className="py-2 px-3 text-left">Line Item</th>
                      <th className="py-2 px-3 text-right">Scheduled</th>
                      <th className="py-2 px-3 text-right">Simulated</th>
                      <th className="py-2 px-3 text-right">Diff</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)] font-mono tabular-nums">
                    <tr>
                      <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                        Base Salary (1/24)
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                        {fmtMoney(sim.baseline.basePay)}
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-main)]">
                        {fmtMoney(sim.simulated.basePay)}
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                        $0.00
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                        Overtime 1.5× ({sim.simulated.otHrs}h)
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                        {fmtMoney(sim.baseline.ot)}
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-main)]">
                        {fmtMoney(sim.simulated.ot)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right font-semibold ${
                          sim.deltas.ot > 0.005
                            ? 'text-[var(--pay-green)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {fmtSignedMoney(sim.deltas.ot)}
                      </td>
                    </tr>

                    {(sim.baseline.dt > 0 || sim.simulated.dt > 0) && (
                      <tr>
                        <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                          Double Time 2.0× ({sim.simulated.dtHrs}h)
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                          {fmtMoney(sim.baseline.dt)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-main)]">
                          {fmtMoney(sim.simulated.dt)}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[var(--pay-green)]">
                          {fmtSignedMoney(sim.deltas.dt)}
                        </td>
                      </tr>
                    )}

                    {(sim.baseline.surge > 0 || sim.simulated.surge > 0) && (
                      <tr>
                        <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                          Surge OT {formatMultiplierValue(sim.simulated.surgeMult)}×
                          {sim.simulated.surgeMode === 'upgrade'
                            ? ` (+${formatMultiplierValue(sim.simulated.effectiveSurgeMult)}× upg)`
                            : ''}{' '}
                          ({sim.simulated.surgeHrs}h)
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                          {fmtMoney(sim.baseline.surge)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-main)]">
                          {fmtMoney(sim.simulated.surge)}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[var(--pay-green)]">
                          {fmtSignedMoney(sim.deltas.surge)}
                        </td>
                      </tr>
                    )}

                    {(sim.baseline.holPay > 0 || sim.simulated.holPay > 0) && (
                      <tr>
                        <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                          Worked Holiday ({sim.simulated.holHrs}h)
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                          {fmtMoney(sim.baseline.holPay)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-main)]">
                          {fmtMoney(sim.simulated.holPay)}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[var(--pay-green)]">
                          {fmtSignedMoney(sim.deltas.holPay)}
                        </td>
                      </tr>
                    )}

                    {(sim.baseline.midAmt > 0 || sim.simulated.midAmt > 0) && (
                      <tr>
                        <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                          Midnight Diff ({sim.simulated.midCount})
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                          {fmtMoney(sim.baseline.midAmt)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-main)]">
                          {fmtMoney(sim.simulated.midAmt)}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[var(--pay-green)]">
                          {fmtSignedMoney(sim.deltas.midAmt)}
                        </td>
                      </tr>
                    )}

                    {sim.baseline.stiAmt > 0 && (
                      <tr>
                        <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                          STI Bonus (Mar 5)
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                          {fmtMoney(sim.baseline.stiAmt)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-main)]">
                          {fmtMoney(sim.simulated.stiAmt)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                          $0.00
                        </td>
                      </tr>
                    )}

                    {(sim.baseline.totalLoss > 0 || sim.simulated.totalLoss > 0) && (
                      <tr>
                        <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                          Unpaid / WOP Reduction
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--swa-red)]">
                          -{fmtMoney(sim.baseline.totalLoss)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--swa-red)]">
                          -{fmtMoney(sim.simulated.totalLoss)}
                        </td>
                        <td className="py-2 px-3 text-right font-semibold text-[var(--swa-red)]">
                          {sim.deltas.totalLoss > 0.005
                            ? `-${fmtMoney(sim.deltas.totalLoss)}`
                            : '$0.00'}
                        </td>
                      </tr>
                    )}

                    <tr className="bg-[var(--sub-bg)] font-semibold">
                      <td className="py-2 px-3 font-sans text-[var(--text-main)]">
                        Gross Paycheck
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-main)]">
                        {fmtMoney(sim.baseline.gross)}
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-main)]">
                        {fmtMoney(sim.simulated.gross)}
                      </td>
                      <td
                        className={`py-2 px-3 text-right ${
                          sim.deltas.gross > 0.005
                            ? 'text-[var(--pay-green)]'
                            : sim.deltas.gross < -0.005
                            ? 'text-[var(--swa-red)]'
                            : 'text-[var(--text-muted)]'
                        }`}
                      >
                        {fmtSignedMoney(sim.deltas.gross)}
                      </td>
                    </tr>

                    <tr>
                      <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                        401(k) ({sim.simulated.k401Pct}%)
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                        -{fmtMoney(sim.baseline.k401Ded)}
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-main)]">
                        -{fmtMoney(sim.simulated.k401Ded)}
                      </td>
                      <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                        {Math.abs(sim.deltas.k401Ded) < 0.005
                          ? '$0.00'
                          : fmtSignedMoney(-sim.deltas.k401Ded)}
                      </td>
                    </tr>

                    {sim.simulated.insuranceAmt > 0 && (
                      <tr>
                        <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                          Insurance
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                          -{fmtMoney(sim.baseline.insuranceAmt)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-main)]">
                          -{fmtMoney(sim.simulated.insuranceAmt)}
                        </td>
                        <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                          $0.00
                        </td>
                      </tr>
                    )}

                    {previewTaxes && (
                      <>
                        <tr>
                          <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                            FICA Tax (7.65%)
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                            -{fmtMoney(sim.baseline.ficaAmt)}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--text-main)]">
                            -{fmtMoney(sim.simulated.ficaAmt)}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                            {Math.abs(sim.deltas.ficaAmt) < 0.005
                              ? '$0.00'
                              : fmtSignedMoney(-sim.deltas.ficaAmt)}
                          </td>
                        </tr>
                        <tr>
                          <td className="py-2 px-3 font-sans font-medium text-[var(--text-main)]">
                            Est. Federal Tax
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                            -{fmtMoney(sim.baseline.fedTaxAmt)}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--text-main)]">
                            -{fmtMoney(sim.simulated.fedTaxAmt)}
                          </td>
                          <td className="py-2 px-3 text-right text-[var(--text-muted)]">
                            {Math.abs(sim.deltas.fedTaxAmt) < 0.005
                              ? '$0.00'
                              : fmtSignedMoney(-sim.deltas.fedTaxAmt)}
                          </td>
                        </tr>
                      </>
                    )}

                    <tr className="bg-[var(--sub-bg)] font-bold text-sm">
                      <td className="py-2.5 px-3 font-sans text-[var(--text-main)]">
                        Est. Take-Home Pay
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--text-main)]">
                        {fmtMoney(sim.baseline.estimatedNet)}
                      </td>
                      <td className="py-2.5 px-3 text-right text-[var(--pay-green)]">
                        {fmtMoney(sim.simulated.estimatedNet)}
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right ${
                          sim.deltas.estimatedNet > 0.005
                            ? 'text-[var(--pay-green)]'
                            : sim.deltas.estimatedNet < -0.005
                            ? 'text-[var(--swa-red)]'
                            : 'text-[var(--text-main)]'
                        }`}
                      >
                        {fmtSignedMoney(sim.deltas.estimatedNet)}
                      </td>
                    </tr>
                  </tbody>
                </table>

                <div className="px-3 py-2 bg-[var(--sub-bg)]/40 border-t border-[var(--border-color)] flex items-center justify-between gap-2 flex-wrap text-[11px] text-[var(--text-muted)]">
                  <span>Annual Impact</span>
                  <span className="font-mono tabular-nums text-[var(--text-main)]">
                    Gross {fmtMoney(annualBaseGross)} → {fmtMoney(projectedAnnualGross)}
                    {' · '}
                    Net {fmtMoney(annualBaseNet)} → {fmtMoney(projectedAnnualNet)}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 5. Compact Saved Scenarios Bar */}
          <div className="pt-2 border-t border-[var(--border-color)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-muted)]">
                Saved Scenarios {savedPresets.length > 0 ? `(${savedPresets.length})` : ''}
              </span>

              {!showSaveForm ? (
                <button
                  type="button"
                  onClick={() => setShowSaveForm(true)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--swa-blue)] hover:underline cursor-pointer"
                >
                  <Save size={12} />
                  <span>Save current scenario</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowSaveForm(false)}
                  className="text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                >
                  Cancel
                </button>
              )}
            </div>

            {showSaveForm && (
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  maxLength={60}
                  placeholder="Name (e.g. 2 OT Shifts)..."
                  value={scenarioName}
                  onChange={(e) => setScenarioName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSavePreset();
                    }
                  }}
                  className="flex-1 px-3 py-2 rounded-lg border border-[var(--border-color)] bg-[var(--input-bg)] text-xs text-[var(--text-main)] focus:outline-none focus:ring-1 focus:ring-[var(--swa-blue)]"
                  data-testid="sim-preset-name-input"
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[var(--swa-blue)] text-white text-xs font-semibold hover:brightness-110 transition cursor-pointer whitespace-nowrap shrink-0"
                  data-testid="sim-save-preset-btn"
                >
                  <Save size={13} />
                  <span>Save</span>
                </button>
              </div>
            )}

            {savedPresets.length > 0 && (
              <div className="flex items-center gap-2 flex-wrap">
                {savedPresets.map((preset) => {
                  const isSelected = activePresetId === preset.id;
                  return (
                    <div
                      key={preset.id}
                      className={`inline-flex items-center rounded-lg border text-xs transition-colors ${
                        isSelected
                          ? 'border-[var(--swa-blue)] bg-[var(--swa-blue)]/10 text-[var(--text-main)]'
                          : 'border-[var(--border-color)] bg-[var(--sub-bg)] text-[var(--text-main)]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleLoadPreset(preset)}
                        className="px-2.5 py-1.5 font-semibold hover:underline cursor-pointer truncate max-w-[180px]"
                      >
                        {preset.name}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePreset(preset.id, preset.name)}
                        className="pr-2 pl-1 py-1.5 text-[var(--text-muted)] hover:text-[var(--swa-red)] cursor-pointer"
                        title={`Delete ${preset.name}`}
                        aria-label={`Delete ${preset.name}`}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
