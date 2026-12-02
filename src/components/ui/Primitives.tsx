import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { X, AlertCircle, CheckCircle2, Info } from 'lucide-react';

export type AccentTone = 'navy' | 'cobalt' | 'emerald' | 'teal' | 'amber' | 'violet' | 'rose';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

const HEADER_ACCENTS: Record<
  AccentTone,
  { bar: string; wash: string; iconBg: string; iconText: string }
> = {
  navy: {
    bar: 'from-[#0b1f44] via-blue-600 to-indigo-500 dark:from-blue-500 dark:via-indigo-500 dark:to-sky-400',
    wash: 'from-blue-50/75 via-white/90 to-white/90 dark:from-blue-950/45 dark:via-slate-900/80 dark:to-slate-900/75',
    iconBg: 'bg-[#0b1f44] dark:bg-blue-600/90 ring-1 ring-blue-400/20',
    iconText: 'text-white',
  },
  cobalt: {
    bar: 'from-blue-700 via-indigo-600 to-sky-500 dark:from-blue-500 dark:via-sky-400 dark:to-indigo-400',
    wash: 'from-blue-50/80 via-white/90 to-white/90 dark:from-blue-950/45 dark:via-slate-900/80 dark:to-slate-900/75',
    iconBg: 'bg-blue-700 dark:bg-blue-600 ring-1 ring-blue-400/25',
    iconText: 'text-white',
  },
  emerald: {
    bar: 'from-emerald-700 via-teal-600 to-emerald-500 dark:from-emerald-400 dark:via-teal-400 dark:to-emerald-500',
    wash: 'from-emerald-50/80 via-white/90 to-white/90 dark:from-emerald-950/40 dark:via-slate-900/80 dark:to-slate-900/75',
    iconBg: 'bg-emerald-700 dark:bg-emerald-600 ring-1 ring-emerald-400/25',
    iconText: 'text-white',
  },
  teal: {
    bar: 'from-teal-700 via-cyan-600 to-sky-500 dark:from-teal-400 dark:via-cyan-400 dark:to-sky-400',
    wash: 'from-teal-50/80 via-white/90 to-white/90 dark:from-teal-950/40 dark:via-slate-900/80 dark:to-slate-900/75',
    iconBg: 'bg-teal-700 dark:bg-teal-600 ring-1 ring-teal-400/25',
    iconText: 'text-white',
  },
  amber: {
    bar: 'from-amber-600 via-orange-500 to-amber-400 dark:from-amber-400 dark:via-orange-400 dark:to-yellow-400',
    wash: 'from-amber-50/80 via-white/90 to-white/90 dark:from-amber-950/35 dark:via-slate-900/80 dark:to-slate-900/75',
    iconBg: 'bg-amber-600 dark:bg-amber-500 ring-1 ring-amber-300/30',
    iconText: 'text-white',
  },
  violet: {
    bar: 'from-violet-700 via-indigo-600 to-purple-500 dark:from-violet-400 dark:via-indigo-400 dark:to-purple-400',
    wash: 'from-violet-50/80 via-white/90 to-white/90 dark:from-violet-950/40 dark:via-slate-900/80 dark:to-slate-900/75',
    iconBg: 'bg-violet-700 dark:bg-violet-600 ring-1 ring-violet-400/25',
    iconText: 'text-white',
  },
  rose: {
    bar: 'from-rose-700 via-pink-600 to-rose-500 dark:from-rose-400 dark:via-pink-400 dark:to-rose-500',
    wash: 'from-rose-50/80 via-white/90 to-white/90 dark:from-rose-950/40 dark:via-slate-900/80 dark:to-slate-900/75',
    iconBg: 'bg-rose-700 dark:bg-rose-600 ring-1 ring-rose-400/25',
    iconText: 'text-white',
  },
};

export function AnimatedValue({ value }: { value: string | number }) {
  const prefersReduced = useReducedMotion();
  const [display, setDisplay] = useState<string>(String(value));
  const prevNumericRef = useRef<number | null>(null);

  useEffect(() => {
    if (prefersReduced) {
      setDisplay(String(value));
      return;
    }

    // Parse either raw number or single numeric currency/metric string (skip compound values like "12 / 5")
    const raw = String(value);
    if (typeof value === 'number' && Number.isFinite(value)) {
      const start = prevNumericRef.current ?? 0;
      const end = value;
      prevNumericRef.current = end;
      if (start === end) {
        setDisplay(String(end));
        return;
      }
      const duration = 360;
      const t0 = performance.now();
      let frameId = 0;
      const tick = (now: number) => {
        const p = Math.min(1, (now - t0) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        const current = Math.round(start + (end - start) * eased);
        setDisplay(current.toLocaleString());
        if (p < 1) frameId = requestAnimationFrame(tick);
      };
      frameId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(frameId);
    }

    // Match currency strings like "GHS 1,250.00" or "-GHS 400.00"
    const match = raw.match(/^([^\d-]*)(-?[\d,]+(?:\.(\d+))?)(.*)$/);
    const hasExtraDigits = raw.includes('/') || raw.includes('·');
    if (match && !hasExtraDigits) {
      const [, prefix, numPart, decPart, suffix] = match;
      const end = Number(numPart.replace(/,/g, ''));
      if (Number.isFinite(end)) {
        const decimals = decPart ? decPart.length : 0;
        const start = prevNumericRef.current ?? 0;
        prevNumericRef.current = end;
        if (start === end) {
          setDisplay(raw);
          return;
        }
        const duration = 400;
        const t0 = performance.now();
        let frameId = 0;
        const tick = (now: number) => {
          const p = Math.min(1, (now - t0) / duration);
          const eased = 1 - Math.pow(1 - p, 3);
          const current = start + (end - start) * eased;
          const formatted = current.toLocaleString(undefined, {
            minimumFractionDigits: decimals,
            maximumFractionDigits: decimals,
          });
          setDisplay(`${prefix}${formatted}${suffix}`);
          if (p < 1) frameId = requestAnimationFrame(tick);
        };
        frameId = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(frameId);
      }
    }

    setDisplay(raw);
  }, [value, prefersReduced]);

  return <>{display}</>;
}

export function AnimatedProgressBar({
  percent,
  barClass = 'bg-gradient-to-r from-emerald-500 to-teal-400',
  trackClass = 'bg-slate-200/80 dark:bg-slate-800',
  heightClass = 'h-1.5',
}: {
  percent: number;
  barClass?: string;
  trackClass?: string;
  heightClass?: string;
}) {
  const prefersReduced = useReducedMotion();
  const clamped = Math.max(0, Math.min(100, percent));

  return (
    <div className={`${heightClass} w-full rounded-full overflow-hidden ${trackClass}`}>
      <motion.div
        className={`h-full w-full rounded-full origin-left ${barClass}`}
        initial={prefersReduced ? { scaleX: clamped / 100 } : { scaleX: 0 }}
        animate={{ scaleX: clamped / 100 }}
        transition={prefersReduced ? { duration: 0 } : { duration: 0.45, ease: EASE_OUT }}
      />
    </div>
  );
}

export function StaggerGrid({
  children,
  className = '',
  stagger = 0.035,
}: {
  children: React.ReactNode;
  className?: string;
  stagger?: number;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      initial={prefersReduced ? false : 'hidden'}
      animate="visible"
      variants={{
        hidden: {},
        visible: {
          transition: { staggerChildren: prefersReduced ? 0 : stagger },
        },
      }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  return (
    <motion.div
      variants={
        prefersReduced
          ? undefined
          : {
              hidden: { opacity: 0, y: 10 },
              visible: {
                opacity: 1,
                y: 0,
                transition: { duration: 0.2, ease: EASE_OUT },
              },
            }
      }
      className={className}
    >
      {children}
    </motion.div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  accent = 'navy',
  icon,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  accent?: AccentTone;
  icon?: React.ReactNode;
}) {
  const palette = HEADER_ACCENTS[accent];
  const prefersReduced = useReducedMotion();

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: EASE_OUT }}
      className={`surface-card overflow-hidden bg-gradient-to-r ${palette.wash}`}
    >
      <div className={`h-1.5 w-full bg-gradient-to-r ${palette.bar}`} />
      <div className="px-5 py-5 sm:px-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className={`flex ${description ? 'items-start' : 'items-center'} gap-4 min-w-0`}>
          {icon && (
            <div
              className={`w-11 h-11 rounded-xl ${palette.iconBg} ${palette.iconText} flex items-center justify-center shrink-0 shadow-sm`}
            >
              {icon}
            </div>
          )}
          <div className="min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
              {title}
            </h1>
            {description && (
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400 max-w-2xl leading-relaxed">
                {description}
              </p>
            )}
          </div>
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2.5 shrink-0">{actions}</div>}
      </div>
    </motion.div>
  );
}

export type KpiTone = 'default' | 'primary' | 'positive' | 'warning' | 'danger' | 'violet' | 'teal';

const KPI_STYLES: Record<
  KpiTone,
  {
    surface: string;
    topBar: string;
    value: string;
    iconBox: string;
  }
> = {
  default: {
    surface: 'bg-gradient-to-br from-white/95 to-slate-50/85 dark:from-slate-900/85 dark:to-slate-900/60',
    topBar: 'from-slate-600 to-slate-400 dark:from-slate-400 dark:to-slate-600',
    value: 'text-slate-950 dark:text-slate-50',
    iconBox: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  primary: {
    surface: 'bg-gradient-to-br from-white/95 via-white/90 to-blue-50/75 dark:from-slate-900/85 dark:via-slate-900/75 dark:to-blue-950/45',
    topBar: 'from-blue-700 to-indigo-500 dark:from-blue-400 dark:to-indigo-400',
    value: 'text-blue-900 dark:text-blue-300',
    iconBox: 'bg-blue-100/90 text-blue-800 dark:bg-blue-500/15 dark:text-blue-300 ring-1 ring-blue-500/20',
  },
  positive: {
    surface: 'bg-gradient-to-br from-white/95 via-white/90 to-emerald-50/75 dark:from-slate-900/85 dark:via-slate-900/75 dark:to-emerald-950/40',
    topBar: 'from-emerald-600 to-teal-500 dark:from-emerald-400 dark:to-teal-400',
    value: 'text-emerald-800 dark:text-emerald-300',
    iconBox: 'bg-emerald-100/90 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300 ring-1 ring-emerald-500/20',
  },
  warning: {
    surface: 'bg-gradient-to-br from-white/95 via-white/90 to-amber-50/80 dark:from-slate-900/85 dark:via-slate-900/75 dark:to-amber-950/40',
    topBar: 'from-amber-500 to-orange-400 dark:from-amber-400 dark:to-orange-400',
    value: 'text-amber-800 dark:text-amber-300',
    iconBox: 'bg-amber-100/90 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300 ring-1 ring-amber-500/20',
  },
  danger: {
    surface: 'bg-gradient-to-br from-white/95 via-white/90 to-rose-50/75 dark:from-slate-900/85 dark:via-slate-900/75 dark:to-rose-950/40',
    topBar: 'from-rose-600 to-red-500 dark:from-rose-400 dark:to-red-400',
    value: 'text-rose-800 dark:text-rose-300',
    iconBox: 'bg-rose-100/90 text-rose-800 dark:bg-rose-500/15 dark:text-rose-300 ring-1 ring-rose-500/20',
  },
  violet: {
    surface: 'bg-gradient-to-br from-white/95 via-white/90 to-violet-50/75 dark:from-slate-900/85 dark:via-slate-900/75 dark:to-violet-950/45',
    topBar: 'from-violet-600 to-indigo-500 dark:from-violet-400 dark:to-indigo-400',
    value: 'text-violet-900 dark:text-violet-300',
    iconBox: 'bg-violet-100/90 text-violet-800 dark:bg-violet-500/15 dark:text-violet-300 ring-1 ring-violet-500/20',
  },
  teal: {
    surface: 'bg-gradient-to-br from-white/95 via-white/90 to-teal-50/75 dark:from-slate-900/85 dark:via-slate-900/75 dark:to-teal-950/40',
    topBar: 'from-teal-600 to-cyan-500 dark:from-teal-400 dark:to-cyan-400',
    value: 'text-teal-900 dark:text-teal-300',
    iconBox: 'bg-teal-100/90 text-teal-800 dark:bg-teal-500/15 dark:text-teal-300 ring-1 ring-teal-500/20',
  },
};

export function KpiTile({
  label,
  value,
  subtext,
  tone = 'default',
  icon,
}: {
  label: string;
  value: string | number;
  subtext?: string;
  tone?: KpiTone;
  icon?: React.ReactNode;
}) {
  const s = KPI_STYLES[tone];

  return (
    <div className={`surface-card surface-card-hover overflow-hidden ${s.surface}`}>
      <div className={`h-1 w-full bg-gradient-to-r ${s.topBar}`} />
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">{label}</div>
          {icon && (
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${s.iconBox}`}>
              {icon}
            </div>
          )}
        </div>
        <div className={`mt-2.5 text-2xl sm:text-[26px] font-bold tabular-nums tracking-tight ${s.value}`}>
          <AnimatedValue value={value} />
        </div>
        {subtext && (
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 leading-snug">{subtext}</div>
        )}
      </div>
    </div>
  );
}

export function SectionCard({
  title,
  subtitle,
  action,
  children,
  accent = 'navy',
  noPadding = false,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  accent?: AccentTone;
  noPadding?: boolean;
  className?: string;
}) {
  const bar = HEADER_ACCENTS[accent].bar;
  return (
    <div className={`surface-card overflow-hidden ${className}`}>
      {title && (
        <div className="border-b border-slate-200/80 dark:border-slate-800/80 bg-gradient-to-r from-slate-50/90 to-white/80 dark:from-slate-900/90 dark:to-slate-900/50 px-5 py-4 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <span className={`w-1.5 h-4 rounded-full bg-gradient-to-b ${bar} shrink-0`} aria-hidden="true" />
              <h2 className="text-base font-semibold text-slate-950 dark:text-slate-100 truncate">{title}</h2>
            </div>
            {subtitle && (
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 pl-4">{subtitle}</p>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      <div className={noPadding ? '' : 'p-5 sm:p-6'}>{children}</div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="surface-card bg-gradient-to-b from-white/95 to-slate-50/75 dark:from-slate-900/85 dark:to-slate-950/75 px-6 py-14 text-center">
      <div className="w-12 h-12 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 flex items-center justify-center mx-auto mb-3.5 border border-blue-100 dark:border-blue-500/20">
        <Info className="w-5 h-5" />
      </div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
      <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
        {description}
      </p>
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function StatusText({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'positive' | 'warning' | 'danger' | 'info';
}) {
  const color =
    tone === 'positive'
      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
      : tone === 'warning'
        ? 'text-amber-700 dark:text-amber-400 font-semibold'
        : tone === 'danger'
          ? 'text-rose-700 dark:text-rose-400 font-semibold'
          : tone === 'info'
            ? 'text-blue-700 dark:text-sky-400 font-semibold'
            : 'text-slate-600 dark:text-slate-400 font-medium';

  return <span className={`text-xs whitespace-nowrap ${color}`}>{label}</span>;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-2xl',
  noPadding = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
  noPadding?: boolean;
}) {
  const prefersReduced = useReducedMotion();

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="modal-backdrop"
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0 }}
          transition={{ duration: 0.16 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            key="modal-panel"
            initial={prefersReduced ? false : { opacity: 0, scale: 0.97, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className={`w-full ${maxWidth} bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-700/70 rounded-2xl shadow-2xl max-h-[92vh] flex flex-col overflow-hidden text-slate-900 dark:text-slate-100`}
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#0b1f44] via-blue-600 to-indigo-500 dark:from-blue-500 dark:via-indigo-500 dark:to-sky-400 shrink-0" />
            <div className="flex items-start justify-between gap-4 px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/80 shrink-0">
              <div>
                <h2 className="text-lg font-bold text-slate-950 dark:text-slate-50">{title}</h2>
                {subtitle && (
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className={`${noPadding ? '' : 'p-6'} overflow-y-auto flex-1`}>{children}</div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Banner({
  type,
  message,
  onDismiss,
}: {
  type: 'error' | 'success' | 'info';
  message: string;
  onDismiss?: () => void;
}) {
  const prefersReduced = useReducedMotion();
  const styles =
    type === 'error'
      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-500/30 text-rose-950 dark:text-rose-100'
      : type === 'success'
        ? 'bg-emerald-50 dark:bg-emerald-950/45 border-emerald-200 dark:border-emerald-500/30 text-emerald-950 dark:text-emerald-100'
        : 'bg-blue-50 dark:bg-blue-950/45 border-blue-200 dark:border-blue-500/30 text-blue-950 dark:text-blue-100';

  const Icon = type === 'error' ? AlertCircle : type === 'success' ? CheckCircle2 : Info;
  const iconColor =
    type === 'error'
      ? 'text-rose-600 dark:text-rose-400'
      : type === 'success'
        ? 'text-emerald-600 dark:text-emerald-400'
        : 'text-blue-700 dark:text-sky-400';

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.16, ease: EASE_OUT }}
      className={`flex items-center justify-between gap-3 px-4 py-3.5 border rounded-xl text-sm shadow-xs ${styles}`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <Icon className={`w-4 h-4 shrink-0 ${iconColor}`} />
        <span className="font-medium">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          className="text-xs font-semibold underline hover:opacity-80 cursor-pointer shrink-0"
        >
          Dismiss
        </button>
      )}
    </motion.div>
  );
}

export const inputClass =
  'w-full px-3.5 py-2 text-sm bg-white dark:bg-slate-950/80 border border-slate-300/90 dark:border-slate-700/80 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500/25 focus:border-blue-500 transition-colors';

export const labelClass = 'block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5';

export const primaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-[#0e2a5c] to-blue-700 dark:from-blue-600 dark:to-indigo-600 hover:from-[#0b2149] hover:to-blue-800 dark:hover:from-blue-500 dark:hover:to-indigo-500 active:scale-[0.98] disabled:opacity-50 rounded-lg shadow-xs transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer';

export const secondaryBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-800/80 border border-slate-300/90 dark:border-slate-700/80 hover:bg-slate-50 dark:hover:bg-slate-700/80 hover:border-slate-400 dark:hover:border-slate-600 active:scale-[0.98] disabled:opacity-50 rounded-lg shadow-2xs transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer';

export const dangerBtnClass =
  'inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-gradient-to-r from-rose-700 to-red-600 dark:from-rose-600 dark:to-red-500 hover:from-rose-800 hover:to-red-700 active:scale-[0.98] disabled:opacity-50 rounded-lg shadow-xs transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer';

export { DatePicker } from './DatePicker';

