import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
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
  Calendar,
  Briefcase,
  Mail,
  Home,
  Award,
} from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { SYSTEM_LOGO_URL } from '../lib/constants';
import { secondaryBtnClass, StatusText } from '../components/ui/Primitives';
import type { MemberPortalProfile } from '../types';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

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
}

function FieldRow({ label, value }: FieldRowProps) {
  return (
    <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 border-b border-slate-100 dark:border-slate-800/80 last:border-b-0">
      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</span>
      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 sm:text-right break-words">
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

  return (
    <div className="min-h-screen bg-[#eef2f7] dark:bg-[#070d19] flex flex-col">
      {/* Strictly Minimal Read-Only Header (No Sidebar, No Search, No Dashboard Navigation) */}
      <header className="sticky top-0 z-30 surface-glass border-b border-slate-200/80 dark:border-slate-800">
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
                <span>Member Profile Portal · View Only</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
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
              onClick={onSignOut}
              className={`${secondaryBtnClass} py-2 px-3.5`}
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Read-Only Member Profile Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-7 space-y-6">
        {/* Hero Identity Card */}
        <motion.section
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: EASE_OUT }}
          className="surface-card overflow-hidden"
        >
          <div className="bg-gradient-to-r from-[#091830] via-[#0e2650] to-[#133369] px-6 py-6 sm:px-8 sm:py-7 text-white relative overflow-hidden">
            <div
              className="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-blue-500/20 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-5">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white/15 ring-2 ring-white/25 overflow-hidden flex items-center justify-center shrink-0 shadow-lg">
                {member.photoUrl ? (
                  <img
                    src={member.photoUrl}
                    alt={member.fullName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                    {getInitials(member)}
                  </span>
                )}
              </div>

              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-200 uppercase tracking-wider">
                  <Award className="w-3.5 h-3.5 text-amber-300" />
                  <span>{member.officerClass}</span>
                  <span className="text-white/40">•</span>
                  <span className="font-mono">{member.membershipNumber}</span>
                </div>
                <h1 className="mt-1.5 text-2xl sm:text-3xl font-bold tracking-tight text-white break-words">
                  {member.fullName}
                </h1>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-blue-100/90">
                  <span className="inline-flex items-center gap-1.5">
                    <Church className="w-3.5 h-3.5 text-sky-300" />
                    {member.assemblyName}
                  </span>
                  {member.ministry && (
                    <span className="inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                      {member.ministry}
                    </span>
                  )}
                  {member.shepherdingGroup && (
                    <span className="inline-flex items-center gap-1.5">
                      <HeartHandshake className="w-3.5 h-3.5 text-amber-300" />
                      {member.shepherdingGroup}
                    </span>
                  )}
                </div>
              </div>

              <div className="sm:text-right shrink-0">
                <div className="inline-flex flex-col sm:items-end gap-1 rounded-xl bg-white/10 border border-white/15 px-4 py-2.5 backdrop-blur-sm">
                  <span className="text-[11px] uppercase tracking-wider text-blue-200/80 font-semibold">
                    Membership Status
                  </span>
                  <span className="text-sm font-bold text-white">{member.membershipStatus}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Read-Only Governance Notice Strip */}
          <div className="px-6 py-3 sm:px-8 bg-slate-50/90 dark:bg-slate-900/60 border-t border-slate-200/80 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
              <span>
                Your account has read-only profile access. To request corrections or updates, please
                contact the Local Secretary or Presiding Elder.
              </span>
            </div>
            <StatusText
              label={member.membershipStatus}
              tone={getStatusTone(member.membershipStatus)}
            />
          </div>
        </motion.section>

        {/* Two-Column Profile Details Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Personal Information */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: prefersReduced ? 0 : 0.04, ease: EASE_OUT }}
            className="surface-card overflow-hidden"
          >
            <div className="h-1 w-full bg-gradient-to-r from-[#0b1f44] to-blue-600" />
            <div className="p-6">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-9 h-9 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-sky-400 flex items-center justify-center">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                    Personal Information
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Identity and demographic record
                  </p>
                </div>
              </div>
              <div>
                <FieldRow label="Title" value={member.title} />
                <FieldRow label="Full Name" value={member.fullName} />
                <FieldRow label="Gender" value={member.gender} />
                <FieldRow label="Date of Birth" value={member.dateOfBirth} />
                <FieldRow label="Marital Status" value={member.maritalStatus} />
                <FieldRow label="Occupation" value={member.occupation} />
                <FieldRow label="Education Level" value={member.educationLevel} />
                <FieldRow label="Hometown" value={member.hometown} />
                <FieldRow label="Place of Birth" value={member.placeOfBirth} />
              </div>
            </div>
          </motion.div>

          {/* Contact & Residence */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: prefersReduced ? 0 : 0.08, ease: EASE_OUT }}
            className="surface-card overflow-hidden"
          >
            <div className="h-1 w-full bg-gradient-to-r from-emerald-600 to-teal-500" />
            <div className="p-6">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-9 h-9 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
                  <MapPin className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                    Contact &amp; Residence
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Registered communication and address details
                  </p>
                </div>
              </div>
              <div>
                <FieldRow label="Primary Phone" value={member.primaryPhone} />
                <FieldRow label="Alternative Phone" value={member.alternativePhone} />
                <FieldRow label="Email Address" value={member.email} />
                <FieldRow label="GhanaPost GPS Address" value={member.gpsAddress} />
                <FieldRow label="House Number" value={member.houseNumber} />
                <FieldRow label="Street Name" value={member.streetName} />
                <FieldRow label="Suburb / Area" value={member.suburb} />
                <FieldRow label="Residential Address" value={member.residentialAddress} />
              </div>
            </div>
          </motion.div>

          {/* Church Placement & Spiritual Milestones */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: prefersReduced ? 0 : 0.12, ease: EASE_OUT }}
            className="surface-card overflow-hidden"
          >
            <div className="h-1 w-full bg-gradient-to-r from-indigo-600 to-violet-600" />
            <div className="p-6">
              <div className="flex items-center gap-2.5 mb-4">
                <div className="w-9 h-9 rounded-xl bg-indigo-50 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-400 flex items-center justify-center">
                  <Droplets className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                    Church Standing &amp; Baptism
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Assembly fellowship and spiritual milestones
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 mb-4">
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Water Baptism
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                    {member.waterBaptised ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>Baptised</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 text-slate-400" />
                        <span>Not Recorded</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 border border-slate-200/70 dark:border-slate-800 p-3">
                  <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    Holy Spirit Baptism
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-sm font-bold text-slate-900 dark:text-slate-100">
                    {member.holySpiritBaptised ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                        <span>Baptised</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="w-4 h-4 text-slate-400" />
                        <span>Not Recorded</span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <FieldRow label="Assembly" value={member.assemblyName} />
                <FieldRow label="Membership Number" value={member.membershipNumber} />
                <FieldRow label="Officer Class" value={member.officerClass} />
                <FieldRow label="Ministry" value={member.ministry} />
                <FieldRow label="Shepherding Group" value={member.shepherdingGroup} />
                {member.waterBaptised && (
                  <>
                    <FieldRow label="Water Baptism Date" value={member.waterBaptismDate} />
                    <FieldRow label="Officiating Minister" value={member.baptismMinister} />
                    <FieldRow label="Baptism District" value={member.baptismDistrict} />
                  </>
                )}
                {member.holySpiritBaptised && (
                  <FieldRow label="Holy Spirit Baptism Date" value={member.holySpiritBaptismDate} />
                )}
                <FieldRow
                  label="Membership Class Completed"
                  value={member.membershipClassCompleted ? 'Yes' : 'Not Yet'}
                />
              </div>
            </div>
          </motion.div>

          {/* Emergency Contact & Schooling */}
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, delay: prefersReduced ? 0 : 0.16, ease: EASE_OUT }}
            className="space-y-6"
          >
            <div className="surface-card overflow-hidden">
              <div className="h-1 w-full bg-gradient-to-r from-amber-500 to-orange-500" />
              <div className="p-6">
                <div className="flex items-center gap-2.5 mb-4">
                  <div className="w-9 h-9 rounded-xl bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                    <Phone className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                      Emergency Contact
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Next of kin on file for pastoral care
                    </p>
                  </div>
                </div>
                <div>
                  <FieldRow label="Contact Name" value={member.emergencyContactName} />
                  <FieldRow label="Relationship" value={member.emergencyContactRelationship} />
                  <FieldRow label="Contact Phone" value={member.emergencyContactPhone} />
                </div>
              </div>
            </div>

            {member.isSchooling && (
              <div className="surface-card overflow-hidden">
                <div className="h-1 w-full bg-gradient-to-r from-sky-500 to-blue-600" />
                <div className="p-6">
                  <div className="flex items-center gap-2.5 mb-4">
                    <div className="w-9 h-9 rounded-xl bg-sky-50 dark:bg-sky-500/15 text-sky-700 dark:text-sky-400 flex items-center justify-center">
                      <GraduationCap className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-950 dark:text-slate-50">
                        Education &amp; Schooling
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Current institution and academic programme
                      </p>
                    </div>
                  </div>
                  <div>
                    <FieldRow label="Institution / School" value={member.schoolName} />
                    <FieldRow label="Programme / Course" value={member.schoolProgramme} />
                    <FieldRow label="Start Date" value={member.schoolStartDate} />
                    <FieldRow
                      label="Expected Graduation"
                      value={member.schoolExpectedGraduation}
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Quick Summary Strip */}
            <div className="surface-card p-5 bg-gradient-to-br from-slate-50 to-white dark:from-slate-900/90 dark:to-slate-900/40">
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                  <span className="truncate">DOB: {member.dateOfBirth || '—'}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Briefcase className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <span className="truncate">{member.occupation || '—'}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Mail className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span className="truncate">{member.email || '—'}</span>
                </div>
                <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                  <Home className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                  <span className="truncate">{member.suburb || member.hometown || '—'}</span>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </main>
    </div>
  );
}
