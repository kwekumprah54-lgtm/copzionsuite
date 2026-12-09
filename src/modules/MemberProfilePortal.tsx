import React, { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  User,
  Phone,
  MapPin,
  Church,
  Droplets,
  HeartHandshake,
  GraduationCap,
  ShieldCheck,
  LogOut,
  Sun,
  Moon,
  Lock,
  CheckCircle2,
  XCircle,
  Printer,
  Copy,
  Check,
  Award,
  Expand,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { SYSTEM_LOGO_URL } from '../lib/constants';
import { calculateAge, formatShortMemberId, todayIsoDate, triggerProfilePrint } from '../lib/utils';
import { secondaryBtnClass, StatusText } from '../components/ui/Primitives';
import { MemberPhotoLightbox } from '../components/members/MemberPhotoLightbox';
import type { MemberPortalProfile } from '../types';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

type PortalSectionTab = 'all' | 'identity' | 'church' | 'care';

const PORTAL_TABS: Array<{ key: PortalSectionTab; label: string }> = [
  { key: 'all', label: 'All Sections' },
  { key: 'identity', label: 'Identity & Contact' },
  { key: 'church', label: 'Church & Baptism' },
  { key: 'care', label: 'Emergency & Schooling' },
];

function getInitials(member: MemberPortalProfile): string {
  const parts = [member.firstName, member.surname].filter(Boolean);
  if (parts.length === 0) return 'M';
  return parts.map((p) => p[0]?.toUpperCase() || '').join('');
}

function getStatusTone(status: string): 'positive' | 'warning' | 'danger' | 'info' | 'neutral' {
  if (status === 'Active' || status === 'Transferred In') return 'positive';
  if (status === 'Traveled' || status === 'Old Age') return 'info';
  if (status === 'Inactive' || status === 'Transferred Out') return 'warning';
  if (status === 'Deceased') return 'danger';
  return 'neutral';
}

interface FieldRowProps {
  label: string;
  value?: string | null;
  mono?: boolean;
}

function FieldRow({ label, value, mono = false }: FieldRowProps) {
  return (
    <div className="profile-print-row py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      <span
        className={`text-sm font-semibold text-slate-900 dark:text-slate-100 sm:text-right break-words ${
          mono ? 'font-mono tabular-nums' : ''
        }`}
      >
        {value && value.trim() ? value : '—'}
      </span>
    </div>
  );
}

interface MemberProfilePortalProps {
  member: MemberPortalProfile;
  onSignOut: () => void;
}

export function MemberProfilePortal({ member, onSignOut }: MemberProfilePortalProps) {
  const { isDark, toggleTheme } = useTheme();
  const prefersReduced = useReducedMotion();
  const [activeTab, setActiveTab] = useState<PortalSectionTab>('all');
  const [copiedId, setCopiedId] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);

  const shortId = formatShortMemberId(member.membershipNumber);
  const age = calculateAge(member.dateOfBirth);

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(shortId);
      setCopiedId(true);
      window.setTimeout(() => setCopiedId(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  const showIdentity = activeTab === 'all' || activeTab === 'identity';
  const showChurch = activeTab === 'all' || activeTab === 'church';
  const showCare = activeTab === 'all' || activeTab === 'care';

  return (
    <div className="min-h-screen bg-[#f4f6fa] dark:bg-[#070d19] flex flex-col">
      {/* Strictly Minimal Read-Only Top Bar */}
      <header className="sticky top-0 z-30 surface-glass border-b border-slate-200/80 dark:border-slate-800 no-print">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#0b1f44] via-blue-800 to-indigo-700 p-1.5 flex items-center justify-center shadow-sm ring-1 ring-blue-400/25 shrink-0">
              <img
                src={SYSTEM_LOGO_URL}
                alt="The Church of Pentecost logo"
                className="w-full h-full object-contain"
              />
            </div>
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-950 dark:text-slate-50 truncate">
                {member.assemblyName || 'The Church of Pentecost — Zion Assembly'}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                <Lock className="w-3 h-3 text-blue-600 dark:text-sky-400 shrink-0" />
                <span className="truncate">Member Profile · View Only</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-400" />
              ) : (
                <Moon className="w-4 h-4 text-indigo-600" />
              )}
            </button>
            <button
              type="button"
              onClick={() => triggerProfilePrint(() => setActiveTab('all'))}
              className={`${secondaryBtnClass} py-2 px-3.5 whitespace-nowrap`}
            >
              <Printer className="w-4 h-4" />
              <span>Print Details</span>
            </button>
            <button
              type="button"
              onClick={onSignOut}
              className={`${secondaryBtnClass} py-2 px-3.5 whitespace-nowrap`}
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Read-Only Member Profile Content */}
      <main
        id="printable-profile-sheet"
        className="print-sheet flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-7 space-y-6"
      >
        {/* Official Print-Only Document Header */}
        <div className="profile-print-header hidden print:flex items-center justify-between gap-4 pb-4 border-b-2 border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#0e2a5c] p-1.5 flex items-center justify-center shrink-0">
              <img
                src={SYSTEM_LOGO_URL}
                alt="The Church of Pentecost logo"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="text-sm font-bold text-slate-950">
                {member.assemblyName || 'The Church of Pentecost — Zion Assembly'}
              </div>
              <div className="text-[11px] text-slate-600">
                Official Member Personal Profile Record · ID {shortId}
              </div>
            </div>
          </div>
          <div className="text-right text-[11px] text-slate-600">
            <div>Printed: {todayIsoDate()}</div>
            <div className="font-semibold text-slate-900">{member.membershipStatus}</div>
          </div>
        </div>

        {/* Executive Hero Identity Card */}
        <motion.section
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: EASE_OUT }}
          className="surface-card overflow-hidden"
        >
          {/* Sculpted Navy Architectural Header */}
          <div className="profile-print-hero bg-gradient-to-r from-[#091830] via-[#0e2650] to-[#133369] px-6 py-6 sm:px-8 sm:py-7 text-white relative overflow-hidden">
            <div
              className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-sky-400/15 blur-3xl no-print"
              aria-hidden="true"
            />
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
              <div className="flex items-center gap-5 min-w-0">
                <button
                  type="button"
                  onClick={() => setPhotoOpen(true)}
                  aria-label={`View wide photo for ${member.fullName}`}
                  title="Click to view wide photo"
                  className="profile-print-avatar group relative w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white/12 ring-2 ring-white/25 hover:ring-sky-300/75 overflow-hidden flex items-center justify-center shrink-0 shadow-lg transition-all cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-sky-300"
                >
                  {member.photoUrl ? (
                    <img
                      src={member.photoUrl}
                      alt={member.fullName}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                    />
                  ) : (
                    <span className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                      {getInitials(member)}
                    </span>
                  )}
                  <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-lg bg-slate-950/70 text-white/90 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity no-print">
                    <Expand className="w-3.5 h-3.5" />
                  </span>
                </button>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-200 uppercase tracking-wider">
                    <Award className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <span>{member.officerClass}</span>
                    <span className="text-white/35">·</span>
                    <span className="font-mono tabular-nums tracking-normal text-sky-200">
                      ID {shortId}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyId}
                      title="Copy Member ID"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[11px] font-medium normal-case tracking-normal text-white/90 transition-colors cursor-pointer no-print"
                    >
                      {copiedId ? (
                        <>
                          <Check className="w-3 h-3 text-emerald-300" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>

                  <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-white break-words">
                    {member.fullName}
                  </h1>

                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-blue-100/85">
                    <span className="inline-flex items-center gap-1.5">
                      <Church className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                      {member.assemblyName || 'Zion Assembly'}
                    </span>
                    {member.hometown && (
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                        Hometown: {member.hometown}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="sm:text-right shrink-0 flex sm:flex-col items-start sm:items-end justify-between gap-2 border-t sm:border-t-0 border-white/15 pt-3 sm:pt-0">
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-blue-200/80 font-semibold">
                    Assembly Standing
                  </div>
                  <div className="mt-0.5 text-base font-bold text-white">
                    {member.membershipStatus}
                  </div>
                </div>
                <div className="text-xs text-blue-200/85 font-medium">
                  {member.membershipClassCompleted
                    ? 'Membership Class Completed'
                    : 'Membership Class Pending'}
                </div>
                <button
                  type="button"
                  onClick={() => triggerProfilePrint(() => setActiveTab('all'))}
                  className="no-print inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-white text-[#0e2a5c] hover:bg-blue-50 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print My Details
                </button>
              </div>
            </div>
          </div>

          {/* 4-Column Hairline Key Identity Strip */}
          <div className="profile-print-cols-4 grid grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800 bg-white dark:bg-[#0f172a]">
            <div className="px-5 py-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Member ID
              </div>
              <div className="mt-1 font-mono text-base font-bold tabular-nums text-blue-700 dark:text-sky-400">
                {shortId}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Primary Phone
              </div>
              <div className="mt-1 font-mono text-sm font-semibold tabular-nums text-slate-950 dark:text-slate-100">
                {member.primaryPhone || '—'}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Shepherding Group
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-950 dark:text-slate-100 truncate">
                {member.shepherdingGroup || 'Unassigned'}
              </div>
            </div>
            <div className="px-5 py-4">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Ministry
              </div>
              <div className="mt-1 text-sm font-semibold text-slate-950 dark:text-slate-100 truncate">
                {member.ministry || 'General Assembly'}
              </div>
            </div>
          </div>

          {/* Read-Only Governance Notice Strip */}
          <div className="no-print px-6 py-3 sm:px-8 bg-slate-50/90 dark:bg-slate-900/60 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
              <span>
                Read-only profile access. Contact the Local Secretary or Presiding Elder to request
                record updates.
              </span>
            </div>
            <StatusText
              label={member.membershipStatus}
              tone={getStatusTone(member.membershipStatus)}
            />
          </div>
        </motion.section>

        {/* Section Filter Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 no-print">
          <div
            role="tablist"
            aria-label="Profile sections"
            className="inline-flex flex-wrap items-center gap-1 p-1 bg-white dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl shadow-2xs"
          >
            {PORTAL_TABS.map((t) => {
              const isActive = activeTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(t.key)}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'bg-[#0e2a5c] dark:bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>

          <div className="text-xs text-slate-500 dark:text-slate-400 font-medium">
            {member.waterBaptised ? 'Water Baptised' : 'Water Baptism Pending'} ·{' '}
            {member.holySpiritBaptised ? 'Spirit Baptised' : 'Spirit Baptism Not Recorded'}
          </div>
        </div>

        {/* Profile Detail Sections */}
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: EASE_OUT }}
            className="profile-print-grid grid grid-cols-1 lg:grid-cols-2 gap-6"
          >
            {showIdentity && (
              <>
                {/* Personal Information */}
                <section className="surface-card overflow-hidden">
                  <div className="profile-print-section-head px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
                    <div className="profile-print-icon w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                        Personal Information
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 print:hidden">
                        Identity and demographic record
                      </p>
                    </div>
                  </div>
                  <div className="profile-print-body px-6 py-2 divide-y divide-slate-100 dark:divide-slate-800/80">
                    <FieldRow label="Title" value={member.title} />
                    <FieldRow label="Full Name" value={member.fullName} />
                    <FieldRow label="Gender" value={member.gender} />
                    <FieldRow
                      label="Date of Birth"
                      value={
                        member.dateOfBirth
                          ? age !== null
                            ? `${member.dateOfBirth} (${age} yrs)`
                            : member.dateOfBirth
                          : undefined
                      }
                      mono
                    />
                    <FieldRow label="Marital Status" value={member.maritalStatus} />
                    <FieldRow label="Occupation" value={member.occupation} />
                    <FieldRow label="Education Level" value={member.educationLevel} />
                    <FieldRow label="Hometown" value={member.hometown} />
                    <FieldRow label="Place of Birth" value={member.placeOfBirth} />
                  </div>
                </section>

                {/* Contact & Residence */}
                <section className="surface-card overflow-hidden">
                  <div className="profile-print-section-head px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
                    <div className="profile-print-icon w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                        Contact &amp; Residence
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 print:hidden">
                        Registered communication and address details
                      </p>
                    </div>
                  </div>
                  <div className="profile-print-body px-6 py-2 divide-y divide-slate-100 dark:divide-slate-800/80">
                    <FieldRow label="Primary Phone" value={member.primaryPhone} mono />
                    <FieldRow label="Alternative Phone" value={member.alternativePhone} mono />
                    <FieldRow label="Email Address" value={member.email} />
                    <FieldRow label="GhanaPost GPS Address" value={member.gpsAddress} mono />
                    <FieldRow label="House Number" value={member.houseNumber} mono />
                    <FieldRow label="Street Name" value={member.streetName} />
                    <FieldRow label="Suburb / Area" value={member.suburb} />
                    <FieldRow label="Residential Address" value={member.residentialAddress} />
                  </div>
                </section>
              </>
            )}

            {showChurch && (
              <section
                className={`surface-card overflow-hidden ${
                  activeTab === 'church' ? 'lg:col-span-2' : ''
                }`}
              >
                <div className="profile-print-section-head px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
                  <div className="profile-print-icon w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <Droplets className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                      Church Standing &amp; Baptism
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 print:hidden">
                      Assembly fellowship and spiritual milestones
                    </p>
                  </div>
                </div>

                {/* Hairline-divided Baptism Milestone Strip (Zero Nested Cards) */}
                <div className="profile-print-baptism-strip grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800 border-b border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40">
                  <div className="px-6 py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Water Baptism
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-950 dark:text-slate-100">
                        {member.waterBaptised ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Baptised</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Not Recorded</span>
                          </>
                        )}
                      </div>
                    </div>
                    {member.waterBaptised && member.waterBaptismDate && (
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {member.waterBaptismDate}
                      </span>
                    )}
                  </div>

                  <div className="px-6 py-3.5 flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Holy Spirit Baptism
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs sm:text-sm font-bold text-slate-950 dark:text-slate-100">
                        {member.holySpiritBaptised ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>Baptised</span>
                          </>
                        ) : (
                          <>
                            <XCircle className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>Not Recorded</span>
                          </>
                        )}
                      </div>
                    </div>
                    {member.holySpiritBaptised && member.holySpiritBaptismDate && (
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {member.holySpiritBaptismDate}
                      </span>
                    )}
                  </div>
                </div>

                <div className="profile-print-body px-6 py-2 divide-y divide-slate-100 dark:divide-slate-800/80">
                  <FieldRow label="Assembly" value={member.assemblyName} />
                  <FieldRow label="Member ID" value={shortId} mono />
                  <FieldRow label="Officer Class" value={member.officerClass} />
                  <FieldRow label="Ministry" value={member.ministry} />
                  <FieldRow label="Shepherding Group" value={member.shepherdingGroup} />
                  {member.waterBaptised && (
                    <>
                      <FieldRow label="Water Baptism Date" value={member.waterBaptismDate} mono />
                      <FieldRow label="Officiating Minister" value={member.baptismMinister} />
                      <FieldRow label="Baptism District" value={member.baptismDistrict} />
                    </>
                  )}
                  {member.holySpiritBaptised && (
                    <FieldRow
                      label="Holy Spirit Baptism Date"
                      value={member.holySpiritBaptismDate}
                      mono
                    />
                  )}
                  <FieldRow
                    label="Membership Class Completed"
                    value={member.membershipClassCompleted ? 'Yes' : 'Not Yet'}
                  />
                </div>
              </section>
            )}

            {showCare && (
              <div
                className={`profile-print-care-stack space-y-6 ${
                  activeTab === 'care'
                    ? 'lg:col-span-2 grid grid-cols-1 lg:grid-cols-2 gap-6 space-y-0'
                    : ''
                }`}
              >
                <section className="surface-card overflow-hidden">
                  <div className="profile-print-section-head px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
                    <div className="profile-print-icon w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                      <Phone className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                        Emergency Contact
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 print:hidden">
                        Next of kin on file for pastoral care
                      </p>
                    </div>
                  </div>
                  <div className="profile-print-body px-6 py-2 divide-y divide-slate-100 dark:divide-slate-800/80">
                    <FieldRow label="Contact Name" value={member.emergencyContactName} />
                    <FieldRow label="Relationship" value={member.emergencyContactRelationship} />
                    <FieldRow label="Contact Phone" value={member.emergencyContactPhone} mono />
                  </div>
                </section>

                <section className="surface-card overflow-hidden">
                  <div className="profile-print-section-head px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
                    <div className="profile-print-icon w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-400 flex items-center justify-center shrink-0">
                      {member.isSchooling ? (
                        <GraduationCap className="w-4 h-4" />
                      ) : (
                        <HeartHandshake className="w-4 h-4" />
                      )}
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                        {member.isSchooling ? 'Education & Schooling' : 'Pastoral Care Summary'}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400 print:hidden">
                        {member.isSchooling
                          ? 'Current institution and academic programme'
                          : 'Fellowship and care quick reference'}
                      </p>
                    </div>
                  </div>
                  <div className="profile-print-body px-6 py-2 divide-y divide-slate-100 dark:divide-slate-800/80">
                    {member.isSchooling ? (
                      <>
                        <FieldRow label="Institution / School" value={member.schoolName} />
                        <FieldRow label="Programme / Course" value={member.schoolProgramme} />
                        <FieldRow label="Start Date" value={member.schoolStartDate} mono />
                        <FieldRow
                          label="Expected Graduation"
                          value={member.schoolExpectedGraduation}
                          mono
                        />
                      </>
                    ) : (
                      <>
                        <FieldRow label="Shepherding Group" value={member.shepherdingGroup} />
                        <FieldRow label="Ministry Department" value={member.ministry} />
                        <FieldRow label="Residential Suburb" value={member.suburb} />
                        <FieldRow
                          label="Care Standing"
                          value={
                            member.membershipStatus === 'Active'
                              ? 'Active Fellowship'
                              : member.membershipStatus
                          }
                        />
                      </>
                    )}
                  </div>
                </section>

                {member.isSchooling && (
                  <section className="surface-card overflow-hidden lg:col-span-2">
                    <div className="profile-print-section-head px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-3">
                      <div className="profile-print-icon w-9 h-9 rounded-xl bg-teal-50 dark:bg-teal-500/15 text-teal-700 dark:text-teal-400 flex items-center justify-center shrink-0">
                        <ShieldCheck className="w-4 h-4" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                          Pastoral Quick Reference
                        </h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400 print:hidden">
                          Key fellowship details at a glance
                        </p>
                      </div>
                    </div>
                    <div className="profile-print-cols-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 dark:divide-slate-800/80">
                      <div className="px-6 py-3.5">
                        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          Date of Birth
                        </div>
                        <div className="mt-0.5 font-mono text-xs sm:text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {member.dateOfBirth || '—'}
                        </div>
                      </div>
                      <div className="px-6 py-3.5">
                        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          Occupation
                        </div>
                        <div className="mt-0.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {member.occupation || '—'}
                        </div>
                      </div>
                      <div className="px-6 py-3.5">
                        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          Email Address
                        </div>
                        <div className="mt-0.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {member.email || '—'}
                        </div>
                      </div>
                      <div className="px-6 py-3.5">
                        <div className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          Suburb / Hometown
                        </div>
                        <div className="mt-0.5 text-xs sm:text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {member.suburb || member.hometown || '—'}
                        </div>
                      </div>
                    </div>
                  </section>
                )}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </main>

      <MemberPhotoLightbox
        open={photoOpen}
        onClose={() => setPhotoOpen(false)}
        photoUrl={member.photoUrl}
        fullName={member.fullName}
        initials={getInitials(member)}
        dateOfBirth={member.dateOfBirth}
        memberId={member.membershipNumber}
      />
    </div>
  );
}
