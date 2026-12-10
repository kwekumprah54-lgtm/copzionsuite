import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Check } from 'lucide-react';
import { SYSTEM_LOGO_URL } from '../lib/constants';
import {
  getSaveIndicatorState,
  subscribeSaveIndicator,
  type SaveIndicatorState,
} from '../lib/saveIndicator';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function BrandLogoLoader({
  label = 'Loading...',
  subtitle = 'The Church of Pentecost · Zion Assembly',
  saved = false,
  size = 'md',
}: {
  label?: string;
  subtitle?: string;
  saved?: boolean;
  size?: 'sm' | 'md' | 'lg';
}) {
  const prefersReduced = useReducedMotion();

  const outerClass =
    size === 'sm' ? 'w-16 h-16' : size === 'lg' ? 'w-28 h-28' : 'w-22 h-22';
  const crestClass =
    size === 'sm' ? 'w-11 h-11 p-1.5 rounded-xl' : size === 'lg' ? 'w-20 h-20 p-2.5 rounded-2xl' : 'w-16 h-16 p-2 rounded-2xl';

  return (
    <div className="flex flex-col items-center text-center select-none">
      <div className={`relative flex items-center justify-center ${outerClass}`}>
        {/* Ambient halo */}
        <motion.div
          aria-hidden="true"
          animate={
            prefersReduced
              ? undefined
              : saved
                ? { scale: [1, 1.15, 1], opacity: [0.45, 0.8, 0.45] }
                : { scale: [0.96, 1.1, 0.96], opacity: [0.35, 0.65, 0.35] }
          }
          transition={{
            duration: saved ? 0.7 : 2.2,
            repeat: saved ? 0 : Infinity,
            ease: 'easeInOut',
          }}
          className={`pointer-events-none absolute inset-0 rounded-full blur-xl ${
            saved
              ? 'bg-gradient-to-tr from-emerald-500/40 via-teal-400/30 to-sky-400/30'
              : 'bg-gradient-to-tr from-blue-600/35 via-indigo-500/25 to-amber-400/35'
          }`}
        />

        {/* Outer rotating orbital track */}
        <motion.div
          aria-hidden="true"
          animate={prefersReduced || saved ? { rotate: 0 } : { rotate: 360 }}
          transition={
            prefersReduced || saved
              ? { duration: 0.25 }
              : { duration: 3.4, repeat: Infinity, ease: 'linear' }
          }
          className={`pointer-events-none absolute -inset-1.5 rounded-full border border-dashed ${
            saved
              ? 'border-emerald-500/70 dark:border-emerald-400/70'
              : 'border-blue-600/45 dark:border-sky-400/45'
          }`}
        />

        {/* Counter-rotating royal blue & gold loading arc */}
        <motion.div
          aria-hidden="true"
          animate={prefersReduced || saved ? { rotate: 0 } : { rotate: -360 }}
          transition={
            prefersReduced || saved
              ? { duration: 0.25 }
              : { duration: 1.4, repeat: Infinity, ease: 'linear' }
          }
          className={`pointer-events-none absolute inset-0 rounded-full border-[2.5px] ${
            saved
              ? 'border-emerald-500 dark:border-emerald-400'
              : 'border-transparent border-t-blue-600 border-r-amber-400 dark:border-t-sky-400 dark:border-r-amber-300'
          }`}
        />

        {/* Navy emblem housing the official COP logo */}
        <motion.div
          animate={
            prefersReduced
              ? undefined
              : saved
                ? { scale: [1, 1.07, 1] }
                : { scale: [1, 1.03, 1] }
          }
          transition={{
            duration: saved ? 0.35 : 1.6,
            repeat: saved ? 0 : Infinity,
            ease: 'easeInOut',
          }}
          className={`relative z-10 ${crestClass} bg-gradient-to-br from-[#081a38] via-[#102c5c] to-[#193d7a] shadow-lg ring-1 ring-white/30 dark:ring-sky-300/30 flex items-center justify-center`}
        >
          <img
            src={SYSTEM_LOGO_URL}
            alt="The Church of Pentecost logo"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain drop-shadow-sm"
          />

          <AnimatePresence>
            {saved && (
              <motion.span
                initial={prefersReduced ? false : { scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0, opacity: 0 }}
                transition={{ duration: 0.2, ease: EASE_OUT }}
                className="absolute -bottom-1.5 -right-1.5 w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-md ring-2 ring-white dark:ring-slate-900"
              >
                <Check className="w-3.5 h-3.5 stroke-[3]" />
              </motion.span>
            )}
          </AnimatePresence>
        </motion.div>
      </div>

      <div className="mt-3.5 space-y-0.5">
        <div className="text-sm font-bold text-slate-950 dark:text-slate-50 tracking-tight">
          {label}
        </div>
        {subtitle && (
          <div className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</div>
        )}
      </div>
    </div>
  );
}

export function GlobalSaveOverlay() {
  const prefersReduced = useReducedMotion();
  const [state, setState] = useState<SaveIndicatorState>(() => getSaveIndicatorState());

  useEffect(() => {
    return subscribeSaveIndicator(setState);
  }, []);

  const visible = state.phase !== 'idle';
  const isSaved = state.phase === 'saved';

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="global-save-overlay"
          role="status"
          aria-live="polite"
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16, ease: EASE_OUT }}
          className={`no-print fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-950/20 dark:bg-slate-950/45 backdrop-blur-[2px] ${
            isSaved ? 'pointer-events-none' : 'pointer-events-auto'
          }`}
        >
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, scale: 0.94, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 6 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="w-full max-w-[270px] rounded-2xl bg-white/95 dark:bg-slate-900/95 border border-slate-200/90 dark:border-slate-700/80 shadow-2xl px-6 py-5"
          >
            <BrandLogoLoader
              size="md"
              saved={isSaved}
              label={isSaved ? 'Saved Successfully' : state.label || 'Saving...'}
              subtitle={
                isSaved
                  ? `${state.label || 'Record'} synced`
                  : 'Please wait while saving...'
              }
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
