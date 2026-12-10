import React, { useEffect } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Keyboard, X } from 'lucide-react';

const SHORTCUTS: [string[], string][] = [
  [['N'], 'Log a shift (quick log)'],
  [['T'], 'Jump to today'],
  [['←', '→'], 'Previous / next month'],
  [['↑', '↓'], 'Previous / next year'],
  [['Ctrl', 'S'], 'Download a JSON backup'],
  [['?'], 'Show this help'],
  [['Esc'], 'Close dialogs'],
];

export const ShortcutsOverlay: React.FC<{ open: boolean; onClose: () => void }> = ({ open, onClose }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="modal flex"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={e => { if (e.target === e.currentTarget) onClose(); }}
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard shortcuts"
        >
          <motion.div
            className="modal-box max-w-[420px]"
            initial={{ y: 24, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 16, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 380, damping: 30 }}
          >
            <div className="flex items-center justify-between mb-4">
              <h3 className="m-0 text-base font-extrabold flex items-center gap-2"><Keyboard size={18} className="text-[var(--swa-blue)]" /> Keyboard shortcuts</h3>
              <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--hover-bg)] cursor-pointer" aria-label="Close"><X size={16} /></button>
            </div>
            <ul className="space-y-1.5">
              {SHORTCUTS.map(([keys, label]) => (
                <li key={label} className="flex items-center justify-between gap-3 py-1.5 px-2 rounded-lg hover:bg-[var(--hover-bg)]">
                  <span className="text-sm font-semibold text-[var(--text-main)]">{label}</span>
                  <span className="flex gap-1">{keys.map(k => <kbd key={k} className="kbd">{k}</kbd>)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-4 text-[11px] text-[var(--text-muted)] font-semibold">Shortcuts are paused while you type in a field.</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
