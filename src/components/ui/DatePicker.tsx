import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Clock,
  X,
} from 'lucide-react';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

const MONTHS_FULL = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

const MONTHS_SHORT = [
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
] as const;

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'] as const;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getLocalToday(): { year: number; month: number; day: number; iso: string } {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const day = now.getDate();
  return {
    year,
    month,
    day,
    iso: `${year}-${pad2(month + 1)}-${pad2(day)}`,
  };
}

function parseValue(raw: string): {
  year: number;
  month: number;
  day: number;
  hour: string;
  minute: string;
} | null {
  if (!raw) return null;
  const [datePart, timePart] = raw.trim().split('T');
  const match = datePart.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (month < 0 || month > 11 || day < 1 || day > 31) return null;

  let hour = '09';
  let minute = '00';
  if (timePart) {
    const tMatch = timePart.match(/^(\d{2}):(\d{2})/);
    if (tMatch) {
      hour = tMatch[1];
      minute = tMatch[2];
    }
  }
  return { year, month, day, hour, minute };
}

function formatDisplay(raw: string, includeTime: boolean): string {
  const parsed = parseValue(raw);
  if (!parsed) return '';
  const base = `${pad2(parsed.day)} ${MONTHS_SHORT[parsed.month]} ${parsed.year}`;
  return includeTime ? `${base} · ${parsed.hour}:${parsed.minute}` : base;
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month + 1)}-${pad2(day)}`;
}

interface CalendarDayCell {
  year: number;
  month: number;
  day: number;
  iso: string;
  inCurrentMonth: boolean;
  isSunday: boolean;
}

function buildMonthGrid(year: number, month: number): CalendarDayCell[] {
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const prevMonthDate = new Date(year, month, 0);
  const prevYear = prevMonthDate.getFullYear();
  const prevMonth = prevMonthDate.getMonth();
  const daysInPrevMonth = prevMonthDate.getDate();

  const nextMonthDate = new Date(year, month + 1, 1);
  const nextYear = nextMonthDate.getFullYear();
  const nextMonth = nextMonthDate.getMonth();

  const cells: CalendarDayCell[] = [];

  for (let i = firstDayOfWeek - 1; i >= 0; i--) {
    const d = daysInPrevMonth - i;
    const col = cells.length % 7;
    cells.push({
      year: prevYear,
      month: prevMonth,
      day: d,
      iso: toIsoDate(prevYear, prevMonth, d),
      inCurrentMonth: false,
      isSunday: col === 0,
    });
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const col = cells.length % 7;
    cells.push({
      year,
      month,
      day: d,
      iso: toIsoDate(year, month, d),
      inCurrentMonth: true,
      isSunday: col === 0,
    });
  }

  let trailing = 1;
  while (cells.length < 42) {
    const col = cells.length % 7;
    cells.push({
      year: nextYear,
      month: nextMonth,
      day: trailing,
      iso: toIsoDate(nextYear, nextMonth, trailing),
      inCurrentMonth: false,
      isSunday: col === 0,
    });
    trailing++;
  }

  return cells;
}

export interface DatePickerProps {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  placeholder?: string;
  includeTime?: boolean;
  minDate?: string;
  maxDate?: string;
  className?: string;
  id?: string;
  ariaLabel?: string;
}

type CalendarViewMode = 'days' | 'months' | 'years';

export function DatePicker({
  value,
  onChange,
  required = false,
  disabled = false,
  placeholder,
  includeTime = false,
  minDate,
  maxDate,
  className = '',
  id,
  ariaLabel,
}: DatePickerProps) {
  const prefersReduced = useReducedMotion();
  const today = useMemo(() => getLocalToday(), []);
  const parsed = useMemo(() => parseValue(value), [value]);

  const [open, setOpen] = useState(false);
  const [viewMode, setViewMode] = useState<CalendarViewMode>('days');
  const [viewYear, setViewYear] = useState<number>(parsed?.year ?? today.year);
  const [viewMonth, setViewMonth] = useState<number>(parsed?.month ?? today.month);
  const [yearPageStart, setYearPageStart] = useState<number>(
    Math.floor((parsed?.year ?? today.year) / 12) * 12
  );
  const [timeHour, setTimeHour] = useState<string>(parsed?.hour ?? '09');
  const [timeMinute, setTimeMinute] = useState<string>(parsed?.minute ?? '00');

  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{
    top: number;
    left: number;
    placement: 'bottom' | 'top';
  }>({ top: 0, left: 0, placement: 'bottom' });

  const selectedDateIso = parsed ? toIsoDate(parsed.year, parsed.month, parsed.day) : '';

  // Sync internal calendar focus whenever external value changes
  useEffect(() => {
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.month);
      setYearPageStart(Math.floor(parsed.year / 12) * 12);
      setTimeHour(parsed.hour);
      setTimeMinute(parsed.minute);
    }
  }, [parsed]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const popoverWidth = 304;
    const estimatedHeight = includeTime ? 416 : 362;
    const gap = 6;
    const margin = 12;

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    let placement: 'bottom' | 'top' = 'bottom';
    let top = rect.bottom + gap;

    if (spaceBelow < estimatedHeight && spaceAbove > spaceBelow) {
      placement = 'top';
      top = Math.max(margin, rect.top - estimatedHeight - gap);
    } else if (top + estimatedHeight > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - estimatedHeight - margin);
    }

    let left = rect.left;
    if (left + popoverWidth > window.innerWidth - margin) {
      left = Math.max(margin, window.innerWidth - popoverWidth - margin);
    }
    if (left < margin) left = margin;

    setCoords({ top, left, placement });
  }, [includeTime]);

  useLayoutEffect(() => {
    if (!open) return;
    updatePosition();
  }, [open, updatePosition, viewMode]);

  useEffect(() => {
    if (!open) return;

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popoverRef.current?.contains(target)) {
        return;
      }
      setOpen(false);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    const handleReposition = () => updatePosition();

    document.addEventListener('mousedown', handleOutsideClick);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);

    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [open, updatePosition]);

  const cells = useMemo(() => buildMonthGrid(viewYear, viewMonth), [viewYear, viewMonth]);

  const isDateDisabled = useCallback(
    (iso: string) => {
      if (minDate && iso < minDate) return true;
      if (maxDate && iso > maxDate) return true;
      return false;
    },
    [minDate, maxDate]
  );

  const emitSelection = (dateIso: string, hr = timeHour, min = timeMinute, closeAfter = true) => {
    if (includeTime) {
      onChange(`${dateIso}T${hr}:${min}`);
    } else {
      onChange(dateIso);
      if (closeAfter) setOpen(false);
    }
  };

  const handleToggleOpen = () => {
    if (disabled) return;
    if (!open) {
      const anchor = parsed ?? today;
      setViewYear(anchor.year);
      setViewMonth(anchor.month);
      setYearPageStart(Math.floor(anchor.year / 12) * 12);
      setViewMode('days');
    }
    setOpen((prev) => !prev);
  };

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (cell: CalendarDayCell) => {
    if (isDateDisabled(cell.iso)) return;
    setViewYear(cell.year);
    setViewMonth(cell.month);
    emitSelection(cell.iso, timeHour, timeMinute, !includeTime);
  };

  const handleSelectToday = () => {
    if (isDateDisabled(today.iso)) return;
    setViewYear(today.year);
    setViewMonth(today.month);
    setYearPageStart(Math.floor(today.year / 12) * 12);
    setViewMode('days');
    emitSelection(today.iso, timeHour, timeMinute, !includeTime);
  };

  const handleClear = (e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    onChange('');
    setOpen(false);
  };

  const handleTimeChange = (nextHour: string, nextMinute: string) => {
    setTimeHour(nextHour);
    setTimeMinute(nextMinute);
    const targetDate = selectedDateIso || today.iso;
    onChange(`${targetDate}T${nextHour}:${nextMinute}`);
  };

  const displayValue = formatDisplay(value, includeTime);
  const defaultPlaceholder = includeTime ? 'Select date & time' : 'Select date';

  const hours = useMemo(() => Array.from({ length: 24 }, (_, i) => pad2(i)), []);
  const minutes = useMemo(() => Array.from({ length: 12 }, (_, i) => pad2(i * 5)), []);

  return (
    <div className={`relative ${className}`}>
      {/* Visually hidden native input preserves native HTML form `required` validation */}
      {required && (
        <input
          type="text"
          tabIndex={-1}
          aria-hidden="true"
          required
          value={value}
          onChange={() => {}}
          className="sr-only pointer-events-none"
        />
      )}

      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel || placeholder || defaultPlaceholder}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={handleToggleOpen}
        className={`w-full flex items-center justify-between gap-2 px-3.5 py-2 text-sm text-left bg-white dark:bg-slate-950/80 border rounded-lg transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          open
            ? 'border-blue-500 ring-2 ring-blue-500/25 dark:border-sky-400 dark:ring-sky-400/20'
            : 'border-slate-300/90 dark:border-slate-700/80 hover:border-slate-400 dark:hover:border-slate-600'
        }`}
      >
        <span
          className={`truncate tabular-nums ${
            displayValue
              ? 'text-slate-900 dark:text-slate-100 font-medium'
              : 'text-slate-400 dark:text-slate-500 font-normal'
          }`}
        >
          {displayValue || placeholder || defaultPlaceholder}
        </span>
        <span className="flex items-center gap-1 shrink-0">
          {value && !required && !disabled && (
            <span
              role="button"
              tabIndex={-1}
              aria-label="Clear date"
              onClick={handleClear}
              className="p-0.5 rounded text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <CalendarIcon
            className={`w-4 h-4 transition-colors ${
              open
                ? 'text-blue-700 dark:text-sky-400'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          />
        </span>
      </button>

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {open && (
              <motion.div
                ref={popoverRef}
                role="dialog"
                aria-label="Calendar date picker"
                initial={
                  prefersReduced
                    ? false
                    : {
                        opacity: 0,
                        scale: 0.97,
                        y: coords.placement === 'bottom' ? -6 : 6,
                      }
                }
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={
                  prefersReduced
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: 0.97,
                        y: coords.placement === 'bottom' ? -4 : 4,
                      }
                }
                transition={{ duration: 0.15, ease: EASE_OUT }}
                style={{
                  position: 'fixed',
                  top: coords.top,
                  left: coords.left,
                  width: 304,
                }}
                className="z-[80] bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200/90 dark:border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100 select-none"
              >
                {/* Brand top accent strip matching Modal & SectionCard */}
                <div className="h-1 w-full bg-gradient-to-r from-[#0b1f44] via-blue-600 to-indigo-500 dark:from-blue-500 dark:via-indigo-500 dark:to-sky-400" />

                <div className="p-3.5 space-y-3">
                  {/* Calendar Header Navigation */}
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      aria-label={
                        viewMode === 'days'
                          ? 'Previous month'
                          : viewMode === 'months'
                            ? 'Previous year'
                            : 'Previous 12 years'
                      }
                      onClick={() => {
                        if (viewMode === 'days') handlePrevMonth();
                        else if (viewMode === 'months') setViewYear((y) => y - 1);
                        else setYearPageStart((s) => s - 12);
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>

                    <div className="flex items-center gap-1">
                      {viewMode === 'days' && (
                        <>
                          <button
                            type="button"
                            onClick={() => setViewMode('months')}
                            className="px-2 py-1 text-sm font-semibold text-slate-900 dark:text-slate-50 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                          >
                            {MONTHS_FULL[viewMonth]}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setYearPageStart(Math.floor(viewYear / 12) * 12);
                              setViewMode('years');
                            }}
                            className="px-2 py-1 text-sm font-semibold tabular-nums text-blue-700 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors cursor-pointer"
                          >
                            {viewYear}
                          </button>
                        </>
                      )}

                      {viewMode === 'months' && (
                        <button
                          type="button"
                          onClick={() => {
                            setYearPageStart(Math.floor(viewYear / 12) * 12);
                            setViewMode('years');
                          }}
                          className="px-2.5 py-1 text-sm font-semibold tabular-nums text-blue-700 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors cursor-pointer"
                        >
                          {viewYear}
                        </button>
                      )}

                      {viewMode === 'years' && (
                        <button
                          type="button"
                          onClick={() => setViewMode('days')}
                          className="px-2.5 py-1 text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                        >
                          {yearPageStart} – {yearPageStart + 11}
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      aria-label={
                        viewMode === 'days'
                          ? 'Next month'
                          : viewMode === 'months'
                            ? 'Next year'
                            : 'Next 12 years'
                      }
                      onClick={() => {
                        if (viewMode === 'days') handleNextMonth();
                        else if (viewMode === 'months') setViewYear((y) => y + 1);
                        else setYearPageStart((s) => s + 12);
                      }}
                      className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-950 dark:hover:text-white transition-colors cursor-pointer"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Days Grid */}
                  {viewMode === 'days' && (
                    <div>
                      <div className="grid grid-cols-7 mb-1.5">
                        {WEEKDAYS.map((wd, idx) => (
                          <div
                            key={wd}
                            className={`h-7 flex items-center justify-center text-[11px] font-semibold ${
                              idx === 0
                                ? 'text-blue-700 dark:text-sky-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {wd}
                          </div>
                        ))}
                      </div>
                      <div className="grid grid-cols-7 gap-0.5">
                        {cells.map((cell) => {
                          const isSelected = selectedDateIso === cell.iso;
                          const isToday = today.iso === cell.iso;
                          const isDis = isDateDisabled(cell.iso);

                          return (
                            <button
                              key={cell.iso}
                              type="button"
                              disabled={isDis}
                              onClick={() => handleSelectDay(cell)}
                              className={`relative h-9 w-full rounded-lg text-xs tabular-nums flex items-center justify-center transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                                isSelected
                                  ? 'bg-gradient-to-br from-[#0e2a5c] to-blue-700 dark:from-blue-600 dark:to-indigo-600 text-white font-semibold shadow-sm'
                                  : isToday
                                    ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-sky-300 font-semibold ring-1 ring-blue-500/60 dark:ring-sky-400/60 hover:bg-blue-100 dark:hover:bg-blue-500/25'
                                    : cell.inCurrentMonth
                                      ? cell.isSunday
                                        ? 'text-blue-800 dark:text-sky-300/90 font-medium hover:bg-slate-100 dark:hover:bg-slate-800'
                                        : 'text-slate-800 dark:text-slate-100 font-medium hover:bg-slate-100 dark:hover:bg-slate-800'
                                      : 'text-slate-400 dark:text-slate-600 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 hover:text-slate-700 dark:hover:text-slate-300'
                              }`}
                            >
                              {cell.day}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Months Picker Grid */}
                  {viewMode === 'months' && (
                    <div className="grid grid-cols-3 gap-1.5 py-1">
                      {MONTHS_SHORT.map((label, mIdx) => {
                        const isSelected =
                          parsed?.year === viewYear && parsed?.month === mIdx;
                        const isCurrent = today.year === viewYear && today.month === mIdx;
                        return (
                          <button
                            key={label}
                            type="button"
                            onClick={() => {
                              setViewMonth(mIdx);
                              setViewMode('days');
                            }}
                            className={`h-10 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-gradient-to-br from-[#0e2a5c] to-blue-700 dark:from-blue-600 dark:to-indigo-600 text-white shadow-sm'
                                : isCurrent
                                  ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-sky-300 ring-1 ring-blue-500/50'
                                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Years Picker Grid */}
                  {viewMode === 'years' && (
                    <div className="grid grid-cols-3 gap-1.5 py-1">
                      {Array.from({ length: 12 }, (_, idx) => {
                        const yr = yearPageStart + idx;
                        const isSelected = parsed?.year === yr;
                        const isCurrent = today.year === yr;
                        return (
                          <button
                            key={yr}
                            type="button"
                            onClick={() => {
                              setViewYear(yr);
                              setViewMode('months');
                            }}
                            className={`h-10 rounded-lg text-xs font-semibold tabular-nums transition-all cursor-pointer ${
                              isSelected
                                ? 'bg-gradient-to-br from-[#0e2a5c] to-blue-700 dark:from-blue-600 dark:to-indigo-600 text-white shadow-sm'
                                : isCurrent
                                  ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-sky-300 ring-1 ring-blue-500/50'
                                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            }`}
                          >
                            {yr}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Optional Time Selector (for datetime-local fields) */}
                  {includeTime && (
                    <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-400">
                        <Clock className="w-3.5 h-3.5" />
                        Time
                      </span>
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="Hour"
                          value={timeHour}
                          onChange={(e) => handleTimeChange(e.target.value, timeMinute)}
                          className="px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                        >
                          {hours.map((h) => (
                            <option key={h} value={h}>
                              {h}
                            </option>
                          ))}
                        </select>
                        <span className="text-xs font-semibold text-slate-500">:</span>
                        <select
                          aria-label="Minute"
                          value={minutes.includes(timeMinute) ? timeMinute : '00'}
                          onChange={(e) => handleTimeChange(timeHour, e.target.value)}
                          className="px-2 py-1 text-xs font-mono tabular-nums bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                        >
                          {!minutes.includes(timeMinute) && (
                            <option value={timeMinute}>{timeMinute}</option>
                          )}
                          {minutes.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  )}

                  {/* Footer Actions */}
                  <div className="pt-2.5 border-t border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleSelectToday}
                      className="px-2.5 py-1 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/50 rounded-md transition-colors cursor-pointer"
                    >
                      Today
                    </button>
                    <div className="flex items-center gap-1.5">
                      {value && !required && (
                        <button
                          type="button"
                          onClick={handleClear}
                          className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-md transition-colors cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                      {includeTime && (
                        <button
                          type="button"
                          onClick={() => setOpen(false)}
                          className="px-3 py-1 text-xs font-semibold text-white bg-gradient-to-r from-[#0e2a5c] to-blue-700 dark:from-blue-600 dark:to-indigo-600 rounded-md shadow-2xs cursor-pointer"
                        >
                          Done
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </div>
  );
}
