import React, { useEffect } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Calendar, Cake, User, X } from 'lucide-react';
import { calculateAge, formatShortMemberId } from '../../lib/utils';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

interface MemberPhotoLightboxProps {
  open: boolean;
  onClose: () => void;
  photoUrl?: string | null;
  fullName: string;
  initials?: string;
  dateOfBirth?: string | null;
  memberId?: string | null;
}

export function MemberPhotoLightbox({
  open,
  onClose,
  photoUrl,
  fullName,
  initials = 'M',
  dateOfBirth,
  memberId,
}: MemberPhotoLightboxProps) {
  const prefersReduced = useReducedMotion();
  const age = calculateAge(dateOfBirth ?? undefined);
  const shortId = memberId ? formatShortMemberId(memberId) : null;

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          key="member-photo-backdrop"
          initial={prefersReduced ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          role="dialog"
          aria-modal="true"
          aria-label={`Photo view for ${fullName}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/85 backdrop-blur-md p-4 sm:p-6 overflow-y-auto"
        >
          <motion.div
            key="member-photo-panel"
            initial={prefersReduced ? false : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="w-full max-w-[640px] bg-white dark:bg-[#0f172a] border border-slate-200/90 dark:border-slate-700/80 rounded-2xl shadow-2xl overflow-hidden"
          >
            {/* Wide Image Stage */}
            <div className="relative w-full aspect-[16/10] max-h-[65vh] bg-gradient-to-br from-[#070d19] via-[#0b1830] to-[#11274d] flex items-center justify-center overflow-hidden">
              <button
                type="button"
                onClick={onClose}
                aria-label="Close photo view"
                className="absolute top-3.5 right-3.5 z-10 p-2 rounded-full bg-slate-950/70 hover:bg-slate-950/90 text-white border border-white/20 backdrop-blur-sm transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>

              {photoUrl ? (
                <img
                  src={photoUrl}
                  alt={fullName}
                  className="max-w-full max-h-full object-contain select-none"
                />
              ) : (
                <div className="flex flex-col items-center justify-center gap-3 px-6 text-center">
                  <div className="w-28 h-28 sm:w-32 sm:h-32 rounded-3xl bg-white/10 ring-2 ring-white/20 flex items-center justify-center text-4xl sm:text-5xl font-bold tracking-tight text-white shadow-lg">
                    {initials}
                  </div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-200/80">
                    <User className="w-3.5 h-3.5" />
                    <span>No profile photo uploaded yet</span>
                  </div>
                </div>
              )}
            </div>

            {/* Member Details Under Image: Full Name, Age & Date of Birth */}
            <div className="px-6 py-5 border-t border-slate-200/80 dark:border-slate-800 bg-white dark:bg-[#0f172a]">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
                  {fullName}
                </h2>
                {shortId && (
                  <span className="font-mono text-xs font-bold tabular-nums text-blue-700 dark:text-sky-400">
                    ID {shortId}
                  </span>
                )}
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800/80 grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                    <Cake className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Age
                    </div>
                    <div className="text-sm font-bold tabular-nums text-slate-950 dark:text-slate-100">
                      {age !== null ? `${age} years` : 'Not recorded'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Date of Birth
                    </div>
                    <div className="font-mono text-sm font-bold tabular-nums text-slate-950 dark:text-slate-100">
                      {dateOfBirth && dateOfBirth.trim() ? dateOfBirth : 'Not recorded'}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
