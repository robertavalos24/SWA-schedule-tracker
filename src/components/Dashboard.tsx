import React, { useState, useMemo, useEffect } from 'react';
import { TrendingUp, Calendar, ShieldCheck, Moon, Eye, EyeOff, Bell, ChevronDown, ChevronUp } from 'lucide-react';
import { CardPrefs, FmlaCase, LogsState } from '../types';
import { useModalStore } from '../store/useModalStore';
import { useToast } from '../contexts/ToastContext';
import { formatPto } from '../utils/calculations';

interface DashboardProps {
  cardPrefs: CardPrefs;
  updateCardPrefs: (prefs: CardPrefs) => void;
  stats: any;
  isYearView: boolean;
  fmlaCases: FmlaCase[];
  logs: LogsState;
  isLocked: boolean;
  viewYear: number;
  onOpenSimulator?: () => void;
}

const getDaysUntil = (dateStr: string) => {
  if (!dateStr || dateStr === 'N/A' || dateStr === 'No Expiration') return null;
  const dropDate = new Date(dateStr);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffTime = dropDate.getTime() - today.getTime();
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
};

export const Dashboard: React.FC<DashboardProps> = ({
  cardPrefs,
  updateCardPrefs,
  stats,
  isYearView,
  fmlaCases,
  logs,
  isLocked,
  onOpenSimulator
}) => {
  const { modals: modalsState, openModal } = useModalStore();
  const { showToast } = useToast();
  const isYtdSummaryOpen = modalsState.ytdSummary;

  const [isPayCensored, setIsPayCensored] = useState(true);
  const [isPtoExpanded, setIsPtoExpanded] = useState(false);
  const [showReminders, setShowReminders] = useState(false);

  const attDays = useMemo(() => getDaysUntil(stats.dropDateText), [stats.dropDateText]);
  const perfDays = useMemo(() => getDaysUntil(stats.manualDropDateText), [stats.manualDropDateText]);

  // Single-pass memoized FMLA usage & expiration warnings
  const { fmlaWarnings, fmlaExpirationWarnings, overallFmlaRemaining } = useMemo(() => {
    const cases = fmlaCases || [];
    let totalFmlaUsed = 0;
    let totalContinuousHours = 0;
    const perCaseUsed: Record<string, number> = {};

    for (const c of cases) {
      if ((c.leaveType === 'Continuous' || c.isContinuous) && c.continuousWeeks) {
        totalContinuousHours += c.continuousWeeks * 40;
      }
    }

    for (const ds in logs) {
      const entries = logs[ds];
      if (!Array.isArray(entries)) continue;
      for (let i = 0; i < entries.length; i++) {
        const e = entries[i];
        if (e.type === 'FMLA-P' || e.type === 'FML-UNP') {
          const hrs = parseFloat(e.hrs as any) || 8;
          totalFmlaUsed += hrs;
          if (cases.length <= 1 && cases[0]) {
            const k = String(cases[0].num);
            perCaseUsed[k] = (perCaseUsed[k] || 0) + hrs;
          } else if (e.fmlaCase !== undefined) {
            const k = String(e.fmlaCase);
            perCaseUsed[k] = (perCaseUsed[k] || 0) + hrs;
          }
        }
      }
    }

    const currentYearStr = new Date().getFullYear().toString();
    const warnings = cases
      .filter((c) => c.leaveType !== 'Continuous' && !c.isContinuous)
      .map((c) => {
        const used = perCaseUsed[String(c.num)] || 0;
        const remaining = (c.bal || 0) - used;
        const year = c.startD ? c.startD.split('-')[0] : currentYearStr;
        return { ...c, remaining, year };
      })
      .filter((c) => c.remaining < 40);

    const expWarnings = cases
      .map((c) => {
        if (!c.startD) return null;
        const startDate = new Date(c.startD + 'T00:00:00');
        const expDate = new Date(startDate);
        expDate.setFullYear(expDate.getFullYear() + 1);
        const ds = expDate.toISOString().split('T')[0];
        const daysUntil = getDaysUntil(ds);
        return { num: c.num, expDate: ds, daysUntil };
      })
      .filter(
        (c): c is { num: string; expDate: string; daysUntil: number } =>
          c !== null && c.daysUntil !== null && c.daysUntil <= 30 && c.daysUntil >= 0
      );

    return {
      fmlaWarnings: warnings,
      fmlaExpirationWarnings: expWarnings,
      overallFmlaRemaining: 480 - totalFmlaUsed - totalContinuousHours
    };
  }, [fmlaCases, logs]);

  useEffect(() => {
    if (overallFmlaRemaining < 40) {
      showToast(`Warning: Overall FMLA balance is low (${overallFmlaRemaining.toFixed(1)}h remaining).`, 'error');
    }
    fmlaExpirationWarnings.forEach((w) => {
      showToast(`FMLA Case #${w.num} is expiring in ${w.daysUntil} days.`, 'warning');
    });
    if (attDays !== null && attDays <= 14 && attDays >= 0) {
      showToast(`An attendance point will drop off in ${attDays} days!`, 'success');
    }
  }, []); // Only on initial mount

  useEffect(() => {
    if (!isYtdSummaryOpen) {
      setIsPayCensored(true);
    }
  }, [isYtdSummaryOpen]);

  const [isMobileCardsExpanded, setIsMobileCardsExpanded] = useState(() => {
    try {
      return localStorage.getItem('swa_mobile_cards_expanded') === 'true';
    } catch {
      return false;
    }
  });

  const toggleMobileCards = () => {
    setIsMobileCardsExpanded((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('swa_mobile_cards_expanded', String(next));
      } catch {}
      return next;
    });
  };

  const handleCardDrop = (e: React.DragEvent<HTMLDivElement>, targetCardId: string) => {
    e.preventDefault();
    const draggedId = e.dataTransfer.getData('cardId');
    if (draggedId && draggedId !== targetCardId) {
      const currentOrder = cardPrefs.cardOrder || ['timeoff', 'att', 'mid', 'pay'];
      const dragIndex = currentOrder.indexOf(draggedId);
      const dropIndex = currentOrder.indexOf(targetCardId);
      if (dragIndex > -1 && dropIndex > -1) {
        const newOrder = [...currentOrder];
        newOrder.splice(dragIndex, 1);
        newOrder.splice(dropIndex, 0, draggedId);
        updateCardPrefs({ ...cardPrefs, cardOrder: newOrder });
      }
    }
  };

  const hasReminders =
    fmlaWarnings.length > 0 ||
    fmlaExpirationWarnings.length > 0 ||
    overallFmlaRemaining < 40 ||
    (attDays !== null && attDays <= 30) ||
    (perfDays !== null && perfDays <= 30);

  return (
    <div className="flex flex-col gap-2.5 mb-3.5">
      {/* Reminders / Alerts Strip */}
      {hasReminders && (
        <div className="card !border-[var(--swa-orange)]/30 px-4 py-3 flex flex-col gap-2">
          <button
            type="button"
            className="w-full font-bold flex items-center justify-between text-xs text-[var(--swa-blue)] cursor-pointer select-none text-left"
            onClick={() => setShowReminders(!showReminders)}
          >
            <span className="flex items-center gap-2 font-bold">
              <Bell size={14} className="text-[var(--swa-orange)] shrink-0" />
              <span>Reminders &amp; upcoming drop-offs</span>
            </span>
            {showReminders ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>

          {showReminders && (
            <div className="flex flex-col gap-1.5 border-t border-[var(--border-color)] pt-2.5 text-xs tabular-nums">
              {overallFmlaRemaining < 40 && (
                <div className="font-semibold text-[var(--swa-red)]">
                  Overall FMLA Balance — Only <strong>{overallFmlaRemaining.toFixed(1)} hours</strong> remaining
                </div>
              )}
              {fmlaWarnings.map((w) => (
                <div key={w.num} className="font-semibold text-[var(--swa-red)]">
                  FMLA Case #{w.num} ({w.year}) — Only <strong>{w.remaining.toFixed(1)} hours</strong> remaining
                </div>
              ))}
              {fmlaExpirationWarnings.map((w) => (
                <div key={w.num} className="font-semibold text-[var(--swa-orange)]">
                  FMLA Case #{w.num} expires in <strong>{w.daysUntil} days</strong> ({w.expDate})
                </div>
              ))}
              {attDays !== null && attDays <= 30 && attDays >= 0 && (
                <div className="font-semibold text-[var(--swa-orange)]">
                  Attendance point drops off in <strong>{attDays} days</strong> ({stats.dropDateText})
                </div>
              )}
              {perfDays !== null && perfDays <= 30 && perfDays >= 0 && (
                <div className="font-semibold text-[var(--swa-orange)]">
                  Performance point drops off in <strong>{perfDays} days</strong> ({stats.manualDropDateText})
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mobile Compact Summary Ribbon */}
      <div className="sm:hidden card p-3">
        <div className="grid grid-cols-4 gap-1 text-center divide-x divide-[var(--border-color)] tabular-nums">
          <div className="px-1">
            <span className="text-[9px] font-bold text-[var(--text-muted)] block">Unpaid</span>
            <span
              className={`text-xs font-bold truncate block ${
                stats.unptoHrs > 0 ? 'text-[var(--swa-red)]' : 'text-[var(--pay-green)]'
              }`}
            >
              {stats.unptoHrs !== undefined ? Number(stats.unptoHrs.toFixed(1)) : 0}h
            </span>
          </div>
          <div className="px-1">
            <span className="text-[9px] font-bold text-[var(--text-muted)] block">Next drop</span>
            <span
              className={`text-xs font-bold truncate block ${
                attDays !== null ? 'text-[var(--swa-blue)]' : 'text-[var(--text-muted)]'
              }`}
            >
              {attDays !== null
                ? `${attDays}d`
                : stats.dropDateText && stats.dropDateText !== 'N/A'
                ? stats.dropDateText
                : 'None'}
            </span>
          </div>
          <div className="px-1">
            <span className="text-[9px] font-bold text-[var(--text-muted)] block">Status</span>
            <span className="text-xs font-bold truncate block" style={{ color: stats.attColor || 'var(--pay-green)' }}>
              {stats.attLetter || 'Clean'}
            </span>
          </div>
          <div className="px-1">
            <span className="text-[9px] font-bold text-[var(--text-muted)] block">PTO left</span>
            <span className="text-xs font-bold text-[var(--swa-blue)] truncate block">
              {formatPto(stats.ptoEnd || 0)}h
            </span>
          </div>
        </div>

        <button
          onClick={toggleMobileCards}
          className="mt-2 w-full py-1 rounded-xl bg-[var(--sub-bg)] text-[10px] font-bold text-[var(--text-muted)] hover:text-[var(--text-main)] flex items-center justify-center gap-1 transition-colors cursor-pointer"
        >
          <span>{isMobileCardsExpanded ? 'Hide detail cards' : 'Show detail cards'}</span>
          {isMobileCardsExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>

      {/* Streamlined 4-Card Bento KPI Row */}
      <div
        className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 ${
          isMobileCardsExpanded ? 'grid' : 'hidden sm:grid'
        }`}
      >
        {(cardPrefs.cardOrder || ['timeoff', 'att', 'mid', 'pay']).map((cardId) => {
          if (cardId === 'timeoff' && !isYearView && cardPrefs.timeoff) {
            return (
              <div
                key={cardId}
                draggable={!isLocked}
                onDragStart={(e) => e.dataTransfer.setData('cardId', cardId)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleCardDrop(e, cardId)}
                className="stat-card stat-card--timeoff"
                title={isLocked ? undefined : 'Drag to rearrange cards'}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3.5">
                    <div className="stat-card-title">
                      <Calendar size={15} />
                      <span>Time Off Balances</span>
                    </div>
                    <span className="stat-meta">
                      Start {formatPto(stats.ptoStart)}h
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 py-1 tabular-nums">
                    <div>
                      <div className="stat-label" title="PTO hours you will have at the end of this month, after accruals and any PTO you have scheduled.">Projected PTO</div>
                      <div
                        className={`stat-value ${
                          stats.ptoEnd < 0 ? 'text-[var(--swa-red)]' : 'text-[var(--text-main)]'
                        }`}
                      >
                        {formatPto(stats.ptoEnd)}
                        <span className="text-xs font-semibold text-[var(--text-muted)] ml-0.5">h</span>
                      </div>
                    </div>
                    <div className="border-l border-[var(--border-color)] pl-3">
                      <div className="stat-label" title="Floating holiday days left at the end of this month.">Projected HOL</div>
                      <div
                        className={`stat-value ${
                          stats.holEnd < 0 ? 'text-[var(--swa-red)]' : 'text-[var(--text-main)]'
                        }`}
                      >
                        {(stats.holEnd / 8).toFixed(0)}
                        <span className="text-xs font-semibold text-[var(--text-muted)] ml-0.5">d</span>
                      </div>
                    </div>
                  </div>

                  {isPtoExpanded && (
                    <div className="mt-2.5 pt-2.5 border-t border-[var(--border-color)] text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-2 tabular-nums">
                      <span>Tier {stats.currentTier.y}+ yrs</span>
                      <span aria-hidden="true">·</span>
                      <span>+{formatPto(stats.currentTier.a)}h/mo</span>
                      <span aria-hidden="true">·</span>
                      <span>Cap {formatPto(stats.currentTier.c)}h</span>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4">
                  <button
                    type="button"
                    className="card-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsPtoExpanded(!isPtoExpanded);
                    }}
                  >
                    {isPtoExpanded ? 'Hide accrual' : 'Accrual rate'}
                  </button>
                  <button
                    type="button"
                    className="card-btn card-btn-primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      openModal('timeoffDetails');
                    }}
                  >
                    View details
                  </button>
                </div>
              </div>
            );
          }

          if (cardId === 'att' && cardPrefs.att) {
            return (
              <div
                key={cardId}
                draggable={!isLocked}
                onDragStart={(e) => e.dataTransfer.setData('cardId', cardId)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleCardDrop(e, cardId)}
                className={`stat-card stat-card--att ${stats.tMet > 0 ? `alert-lvl-${stats.tMet}` : ''}`}
                title={isLocked ? undefined : 'Drag to rearrange cards'}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3.5">
                    <div className="stat-card-title">
                      <ShieldCheck size={15} />
                      <span>Status Levels</span>
                    </div>
                    <span className="stat-meta">
                      {isYearView
                        ? stats.isAsOfToday
                          ? `As of ${stats.todayStr}`
                          : 'Year-End'
                        : `Lvl ${stats.attMet} · ${stats.manualMet}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 py-1">
                    <div>
                      <div className="stat-label" title="Your attendance status from absences, tardies and no-shows in the rolling 12 months.">Attendance</div>
                      <div className="stat-value" style={{ color: stats.attColor }}>
                        {stats.attLetter}
                      </div>
                    </div>
                    <div className="border-l border-[var(--border-color)] pl-3">
                      <div className="stat-label" title="Status from performance letters you have entered.">Performance</div>
                      <div className="stat-value" style={{ color: stats.manualColor }}>
                        {stats.manualLetter}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-2 tabular-nums">
                    <span className="truncate">
                      Att Drop:{' '}
                      <strong className={stats.dropDateText !== 'N/A' ? 'text-[var(--swa-red)]' : 'text-[var(--text-main)]'}>
                        {stats.dropDateText}
                      </strong>
                    </span>
                    {stats.manualDropDateText !== 'N/A' && (
                      <span className="truncate text-[var(--swa-red)] font-semibold">
                        Perf: {stats.manualDropDateText}
                      </span>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4">
                  <button
                    type="button"
                    className="card-btn card-btn-primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      openModal('attendanceDetails');
                    }}
                  >
                    View details
                  </button>
                  <button
                    type="button"
                    disabled={isLocked}
                    className="card-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      openModal('override');
                    }}
                  >
                    Override
                  </button>
                </div>
              </div>
            );
          }

          if (cardId === 'mid' && !isYearView && cardPrefs.mid) {
            return (
              <div
                key={cardId}
                draggable={!isLocked}
                onDragStart={(e) => e.dataTransfer.setData('cardId', cardId)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleCardDrop(e, cardId)}
                className="stat-card stat-card--mid"
                title={isLocked ? undefined : 'Drag to rearrange cards'}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3.5">
                    <div className="stat-card-title">
                      <Moon size={15} />
                      <span>Midnight Shifts</span>
                    </div>
                    <span className="stat-meta">
                      YTD ${stats.midYearAmt.toFixed(2)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 py-1 tabular-nums">
                    <div>
                      <div className="stat-label" title="Midnight (MID) shifts worked this month.">Month Count</div>
                      <div className="stat-value text-[var(--ra-purple)]">
                        {stats.midMonthCount}
                      </div>
                    </div>
                    <div className="border-l border-[var(--border-color)] pl-3">
                      <div className="stat-label" title="Extra pay earned from midnight shift differential this month.">Month Diff</div>
                      <div className="stat-value text-[var(--ra-gold)]">
                        ${stats.midMonthAmt.toFixed(2)}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="mt-4">
                  <button
                    type="button"
                    className="card-btn card-btn-primary w-full"
                    onClick={(e) => {
                      e.stopPropagation();
                      openModal('bulkMid');
                    }}
                  >
                    View details
                  </button>
                </div>
              </div>
            );
          }

          if (cardId === 'pay' && cardPrefs.pay) {
            return (
              <div
                key={cardId}
                draggable={!isLocked}
                onDragStart={(e) => e.dataTransfer.setData('cardId', cardId)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => handleCardDrop(e, cardId)}
                className="stat-card stat-card--pay"
                title={isLocked ? undefined : 'Drag to rearrange cards'}
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <div className="stat-card-title">
                      <TrendingUp size={15} />
                      <span>Annual Gross Pay</span>
                    </div>
                    <button
                      type="button"
                      className="p-1 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] hover:bg-[var(--hover-bg)] transition-colors cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        setIsPayCensored(!isPayCensored);
                      }}
                      title={isPayCensored ? 'Click to reveal pay' : 'Click to hide pay'}
                    >
                      {isPayCensored ? <EyeOff size={13} /> : <Eye size={13} />}
                    </button>
                  </div>

                  <div className="stat-label mb-0.5">This year (gross)</div>
                  <div className="stat-value text-[var(--pay-green)] tabular-nums">
                    {isPayCensored
                      ? '$ ••••••'
                      : `$${stats.yg.toLocaleString('en-US', {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2
                        })}`}
                  </div>

                  <div
                    className={`mt-1.5 text-[11px] text-[var(--text-muted)] flex items-center justify-between gap-2 tabular-nums transition-opacity duration-150 ${
                      isPayCensored ? 'opacity-0 select-none' : 'opacity-100'
                    }`}
                  >
                    <span>
                      {(stats.surgeYearAmt || 0) > 0 ? 'OT/Surge ' : 'OT/DT '}
                      <strong className="text-[var(--ra-gold)]">
                        $
                        {(stats.otYearAmt + stats.dtYearAmt + (stats.surgeYearAmt || 0)).toLocaleString('en-US', {
                          maximumFractionDigits: 0
                        })}
                      </strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Est. Net{' '}
                      <strong className="text-[var(--pay-green)]">
                        $
                        {stats.estimatedNetYear.toLocaleString('en-US', {
                          maximumFractionDigits: 0
                        })}
                      </strong>
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 mt-4">
                  <button
                    type="button"
                    className="card-btn card-btn-primary"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (isPayCensored) {
                        setIsPayCensored(false);
                      } else {
                        openModal('ytdSummary');
                      }
                    }}
                  >
                    {isPayCensored ? 'Show pay' : 'Breakdown'}
                  </button>
                  <button
                    type="button"
                    className="card-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (onOpenSimulator) {
                        onOpenSimulator();
                      } else {
                        openModal('paySimulator');
                      }
                    }}
                    data-testid="dashboard-open-simulator-btn"
                  >
                    Simulate
                  </button>
                </div>
              </div>
            );
          }

          return null;
        })}
      </div>
    </div>
  );
};
