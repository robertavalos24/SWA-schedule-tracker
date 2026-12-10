import React from 'react';
import { CalendarDays, Download, FileSpreadsheet, HardDriveDownload, RotateCcw, Trash2, Upload } from 'lucide-react';

interface DataToolsProps {
  isLocked: boolean;
  onBidLine: () => void;
  onSmartImport: () => void;
  onExportExcel: () => void;
  onExportCalendar: () => void;
  onBackup: () => void;
  onRestore: () => void;
  onReset: () => void;
}

const Tool: React.FC<{
  icon: React.ReactNode; title: string; desc: string; onClick: () => void; tone: string;
}> = ({ icon, title, desc, onClick, tone }) => (
  <button onClick={onClick} className="tool-tile group" style={{ ['--tone' as any]: tone }}>
    <span className="tool-icon">{icon}</span>
    <span className="min-w-0 text-left">
      <span className="block text-[13px] font-extrabold text-[var(--text-main)]">{title}</span>
      <span className="block text-[11px] font-semibold text-[var(--text-muted)] leading-snug">{desc}</span>
    </span>
  </button>
);

export const DataTools: React.FC<DataToolsProps> = ({
  isLocked, onBidLine, onSmartImport, onExportExcel, onExportCalendar, onBackup, onRestore, onReset,
}) => (
  <section className="card mt-6 sm:mt-8 p-4 sm:p-5" aria-label="Data and backup">
    <div className={`grid gap-5 ${isLocked ? "" : "md:grid-cols-[1fr_2fr]"}`}>
      {!isLocked && (
        <div>
          <h3 className="section-eyebrow">Bring schedules in</h3>
          <div className="grid gap-2">
            <Tool tone="var(--swa-blue)" icon={<FileSpreadsheet size={18} />} title="Import bid line" desc="Pick your line from the bid workbook (.xlsx)" onClick={onBidLine} />
            <Tool tone="var(--pay-green)" icon={<Upload size={18} />} title="Smart import" desc="RosterApps report: CSV, Excel, HTML or XML" onClick={onSmartImport} />
          </div>
        </div>
      )}
      <div>
        <h3 className="section-eyebrow">Save & export</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          <Tool tone="var(--swa-blue)" icon={<HardDriveDownload size={18} />} title="Download backup" desc="Everything in one JSON file (Ctrl/⌘ + S)" onClick={onBackup} />
          <Tool tone="var(--ra-purple)" icon={<RotateCcw size={18} />} title="Restore backup" desc="Load a JSON backup; replaces current data" onClick={onRestore} />
          <Tool tone="var(--pay-green)" icon={<Download size={18} />} title="Export to Excel" desc="Spreadsheet of every logged entry" onClick={onExportExcel} />
          <Tool tone="var(--swa-orange)" icon={<CalendarDays size={18} />} title="Add to phone calendar" desc="Download an .ics file of your shifts" onClick={onExportCalendar} />
        </div>
      </div>
    </div>
    {!isLocked && (
      <div className="mt-5 pt-4 border-t border-dashed border-[var(--border-color)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <p className="text-[11px] font-semibold text-[var(--text-muted)]">
          <span className="font-extrabold text-[var(--swa-red)]">Danger zone.</span> Download a backup before erasing anything.
        </p>
        <button
          onClick={onReset}
          className="inline-flex items-center gap-2 border border-[var(--swa-red)]/40 text-[var(--swa-red)] px-4 py-2 font-bold rounded-xl text-xs transition hover:bg-[var(--swa-red)] hover:text-white active:scale-95 cursor-pointer"
        >
          <Trash2 size={13} /> Reset calendar data…
        </button>
      </div>
    )}
  </section>
);
