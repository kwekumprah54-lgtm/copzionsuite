import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  Award,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Camera,
  Check,
  ClipboardList,
  Droplets,
  FileText,
  Flame,
  GraduationCap,
  Hash,
  Heart,
  HeartHandshake,
  Home,
  Layers,
  Mail,
  Map,
  MapPin,
  Navigation,
  Phone,
  PhoneCall,
  PhoneForwarded,
  Plane,
  Shield,
  ShieldAlert,
  Signpost,
  StickyNote,
  Trash2,
  User,
  UserCheck,
  UserCircle2,
  Users,
} from 'lucide-react';
import {
  EDUCATION_LEVELS,
  MARITAL_STATUSES,
  MEMBER_TITLES,
  MEMBERSHIP_STATUSES,
  OFFICER_CLASSES,
} from '../../lib/constants';
import { calculateAge, formatShortMemberId } from '../../lib/utils';
import {
  AnimatedProgressBar,
  DatePicker,
  inputClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives';
import type { Member } from '../../types';

export type MemberFormStep = 'personal' | 'contact' | 'church' | 'lifecycle';

export type MemberFormState = {
  title: string;
  firstName: string;
  middleName: string;
  surname: string;
  dateOfBirth: string;
  gender: 'Male' | 'Female';
  maritalStatus: 'Single' | 'Married' | 'Divorced' | 'Widowed';
  hometown: string;
  placeOfBirth: string;
  occupation: string;
  educationLevel: 'Basic' | 'Secondary' | 'Tertiary' | 'No Education';
  photoUrl: string;
  primaryPhone: string;
  alternativePhone: string;
  email: string;
  gpsAddress: string;
  houseNumber: string;
  residentialAddress: string;
  suburb: string;
  streetName: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelationship: string;
  officerClass: Member['officerClass'];
  shepherdingGroup: string;
  ministry: string;
  waterBaptised: boolean;
  waterBaptismDate: string;
  baptismMinister: string;
  baptismDistrict: string;
  holySpiritBaptised: boolean;
  holySpiritBaptismDate: string;
  membershipStatus: Member['membershipStatus'];
  isSuspended: boolean;
  suspensionDate: string;
  suspensionReason: string;
  suspensionEndDate: string;
  transferDistrict: string;
  transferDate: string;
  transferReason: string;
  travelDate: string;
  travelDestination: string;
  travelReason: string;
  isSchooling: boolean;
  schoolName: string;
  schoolProgramme: string;
  schoolStartDate: string;
  schoolExpectedGraduation: string;
  schoolNotes: string;
  onboardingComplete: boolean;
  membershipClassCompleted: boolean;
  notes: string;
  statusChangeReason: string;
};

type IconTone = 'blue' | 'emerald' | 'violet' | 'amber' | 'rose' | 'teal';

const ICON_TONE_CLASSES: Record<IconTone, string> = {
  blue: 'text-blue-600 dark:text-sky-400',
  emerald: 'text-emerald-600 dark:text-emerald-400',
  violet: 'text-violet-600 dark:text-violet-400',
  amber: 'text-amber-600 dark:text-amber-400',
  rose: 'text-rose-600 dark:text-rose-400',
  teal: 'text-teal-600 dark:text-teal-400',
};

function FieldTitle({
  icon: Icon,
  label,
  required,
  tone = 'blue',
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  required?: boolean;
  tone?: IconTone;
}) {
  return (
    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
      <Icon className={`w-3.5 h-3.5 shrink-0 ${ICON_TONE_CLASSES[tone]}`} />
      <span>{label}</span>
      {required && <span className="text-rose-600 dark:text-rose-400 font-bold">*</span>}
    </label>
  );
}

function ProfileRow({
  icon: Icon,
  label,
  value,
  mono = false,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: string;
  mono?: boolean;
}) {
  const isEmpty = !value || value === '—';
  return (
    <div className="flex items-start gap-2 py-1">
      <Icon className="w-3.5 h-3.5 text-sky-300/80 shrink-0 mt-0.5" />
      <div className="min-w-0 flex-1">
        <div className="text-[10.5px] text-blue-200/75 leading-tight">{label}</div>
        <div
          className={`text-xs mt-0.5 break-words ${mono ? 'font-mono tabular-nums' : ''} ${
            isEmpty ? 'text-blue-200/40 italic' : 'text-white font-medium'
          }`}
        >
          {isEmpty ? 'Not provided yet' : value}
        </div>
      </div>
    </div>
  );
}

interface MemberRegistrationModalProps {
  open: boolean;
  onClose: () => void;
  editingMember: Member | null;
  formStep: MemberFormStep;
  setFormStep: (step: MemberFormStep) => void;
  form: MemberFormState;
  setForm: React.Dispatch<React.SetStateAction<MemberFormState>>;
  groups: string[];
  ministries: string[];
  saving: boolean;
  formError?: string | null;
  processingPhoto: boolean;
  photoError: string | null;
  setPhotoError: (msg: string | null) => void;
  photoInputRef: React.RefObject<HTMLInputElement | null>;
  onPhotoChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSubmit: (e: React.FormEvent) => void;
}

const STEPS: Array<{
  k: MemberFormStep;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    k: 'personal',
    label: 'Personal Info',
    shortLabel: 'Personal',
    icon: User,
    activeClass: 'bg-blue-700 dark:bg-blue-600 text-white shadow-sm',
  },
  {
    k: 'contact',
    label: 'Contact & Address',
    shortLabel: 'Contact',
    icon: PhoneCall,
    activeClass: 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-sm',
  },
  {
    k: 'church',
    label: 'Church & Baptism',
    shortLabel: 'Church',
    icon: Shield,
    activeClass: 'bg-violet-700 dark:bg-violet-600 text-white shadow-sm',
  },
  {
    k: 'lifecycle',
    label: 'Status & Flags',
    shortLabel: 'Status',
    icon: Activity,
    activeClass: 'bg-amber-600 dark:bg-amber-600 text-white shadow-sm',
  },
];

export function MemberRegistrationModal({
  open,
  onClose,
  editingMember,
  formStep,
  setFormStep,
  form,
  setForm,
  groups,
  ministries,
  saving,
  formError,
  processingPhoto,
  photoError,
  setPhotoError,
  photoInputRef,
  onPhotoChange,
  onSubmit,
}: MemberRegistrationModalProps) {
  const liveFullName = [form.firstName, form.middleName, form.surname]
    .filter(Boolean)
    .join(' ')
    .trim();
  const initials = `${(form.firstName || form.surname || 'M')[0] ?? 'M'}${(form.surname || '')[0] ?? ''}`.toUpperCase();
  const liveAge = calculateAge(form.dateOfBirth);

  const filledChecks = [
    Boolean(form.firstName.trim() && form.surname.trim()),
    Boolean(form.dateOfBirth || form.occupation || form.hometown),
    Boolean(form.primaryPhone.trim().length >= 5),
    Boolean(form.suburb || form.residentialAddress || form.gpsAddress || form.email),
    Boolean(form.shepherdingGroup || form.officerClass !== 'Member'),
    Boolean(form.photoUrl),
  ];
  const completionPct = Math.round(
    (filledChecks.filter(Boolean).length / filledChecks.length) * 100
  );

  const stepIndex = STEPS.findIndex((s) => s.k === formStep);
  const canGoBack = stepIndex > 0;
  const canGoNext = stepIndex < STEPS.length - 1;

  const locationSummary = [
    form.houseNumber,
    form.streetName,
    form.suburb,
    form.residentialAddress,
    form.gpsAddress,
  ]
    .filter(Boolean)
    .join(' · ');

  const baptismSummary = [
    form.waterBaptised
      ? `Water${form.waterBaptismDate ? ` (${form.waterBaptismDate})` : ' ✓'}`
      : 'Water: No',
    form.holySpiritBaptised
      ? `Holy Spirit${form.holySpiritBaptismDate ? ` (${form.holySpiritBaptismDate})` : ' ✓'}`
      : 'Spirit: No',
  ].join(' · ');

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={
        editingMember
          ? `Edit Adult Member — ${formatShortMemberId(editingMember.membershipNumber)}`
          : 'Register New Adult Member'
      }
      subtitle="Live profile preview paired with guided registration steps."
      maxWidth="max-w-4xl"
      noPadding
    >
      <form
        onSubmit={onSubmit}
        className="grid grid-cols-1 lg:grid-cols-12 lg:h-[min(520px,calc(86vh-80px))]"
      >
        {/* LEFT PANEL: COMPACT LIVE MEMBER PROFILE */}
        <aside className="lg:col-span-4 bg-gradient-to-b from-[#0b1f44] via-[#112d60] to-[#0a1c3d] dark:from-[#081329] dark:via-[#0d2044] dark:to-[#071124] text-white p-4 flex flex-col gap-3.5 lg:overflow-y-auto border-b lg:border-b-0 lg:border-r border-blue-900/60 dark:border-slate-800">
          {/* Portrait & Identity Hero */}
          <div className="flex flex-col items-center text-center pt-0.5">
            <div className="relative group">
              <div className="w-[74px] h-[74px] rounded-xl overflow-hidden border-2 border-sky-300/40 bg-white/10 backdrop-blur-md flex items-center justify-center shadow-lg">
                {form.photoUrl ? (
                  <img
                    src={form.photoUrl}
                    alt={liveFullName || 'Member profile preview'}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-sky-200/80">
                    {form.firstName || form.surname ? (
                      <span className="text-xl font-bold tracking-tight text-white">
                        {initials}
                      </span>
                    ) : (
                      <>
                        <Camera className="w-5 h-5" />
                        <span className="text-[10px] font-medium mt-0.5">No Photo</span>
                      </>
                    )}
                  </div>
                )}
              </div>
              <input
                ref={photoInputRef}
                type="file"
                accept="image/*"
                onChange={onPhotoChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={processingPhoto}
                onClick={() => photoInputRef.current?.click()}
                title={form.photoUrl ? 'Change Profile Picture' : 'Upload Profile Picture'}
                className="absolute -bottom-1.5 -right-1.5 w-7 h-7 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 flex items-center justify-center shadow-md border-2 border-[#0e2652] transition-colors cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                disabled={processingPhoto}
                onClick={() => photoInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/15 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5 text-sky-300" />
                {processingPhoto
                  ? 'Optimizing...'
                  : form.photoUrl
                    ? 'Change Photo'
                    : 'Upload Photo'}
              </button>
              {form.photoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({ ...prev, photoUrl: '' }));
                    setPhotoError(null);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-rose-200 bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 rounded-lg transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Remove
                </button>
              )}
            </div>
            {photoError && <p className="mt-1.5 text-xs text-rose-300">{photoError}</p>}

            <h3 className="mt-2.5 text-base font-bold tracking-tight text-white leading-snug break-words max-w-full">
              {liveFullName || 'New Adult Member'}
            </h3>
            <div className="mt-0.5 text-xs font-mono text-sky-300/90 tabular-nums">
              {editingMember ? formatShortMemberId(editingMember.membershipNumber) : 'ZA-AUTO'}
            </div>
            <div className="mt-1 text-xs text-blue-100/85">
              <span>{form.officerClass}</span>
              <span className="mx-1.5 text-blue-300/50">·</span>
              <span
                className={
                  form.membershipStatus === 'Active'
                    ? 'text-emerald-300 font-semibold'
                    : form.membershipStatus === 'Deceased'
                      ? 'text-rose-300 font-semibold'
                      : 'text-amber-300 font-semibold'
                }
              >
                {form.membershipStatus}
              </span>
            </div>
          </div>

          {/* Profile Readiness Bar */}
          <div className="bg-white/7 border border-white/10 rounded-xl p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-blue-100">Profile Completeness</span>
              <span className="font-mono font-bold tabular-nums text-sky-300">
                {completionPct}%
              </span>
            </div>
            <AnimatedProgressBar
              percent={completionPct}
              barClass="bg-gradient-to-r from-sky-400 via-cyan-300 to-emerald-400"
              trackClass="bg-white/15"
            />
          </div>

          {/* Detailed Profile Breakdown */}
          <div className="space-y-2.5 text-left flex-1">
            {/* Personal Summary */}
            <div className="pt-2 border-t border-white/12">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-sky-300 flex items-center gap-1.5">
                  <User className="w-3.5 h-3.5" />
                  Detailed Profile
                </span>
                <button
                  type="button"
                  onClick={() => setFormStep('personal')}
                  className="text-[11px] text-blue-200/80 hover:text-white underline cursor-pointer"
                >
                  Edit
                </button>
              </div>
              <div className="divide-y divide-white/8">
                <ProfileRow
                  icon={Award}
                  label="Title (Optional)"
                  value={form.title}
                />
                <ProfileRow
                  icon={Calendar}
                  label="Gender · Date of Birth"
                  value={`${form.gender}${
                    form.dateOfBirth
                      ? ` · ${form.dateOfBirth}${liveAge !== null ? ` (${liveAge} yrs)` : ''}`
                      : ''
                  }`}
                />
                <ProfileRow
                  icon={Heart}
                  label="Marital Status · Education"
                  value={`${form.maritalStatus} · ${form.educationLevel}`}
                />
                <ProfileRow
                  icon={Briefcase}
                  label="Occupation · Hometown"
                  value={[form.occupation, form.hometown].filter(Boolean).join(' · ')}
                />
              </div>
            </div>

            {/* Contact Summary */}
            <div className="pt-2 border-t border-white/12">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-emerald-300 flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5" />
                  Contact &amp; Residence
                </span>
                <button
                  type="button"
                  onClick={() => setFormStep('contact')}
                  className="text-[11px] text-blue-200/80 hover:text-white underline cursor-pointer"
                >
                  Edit
                </button>
              </div>
              <div className="divide-y divide-white/8">
                <ProfileRow
                  icon={Phone}
                  label="Primary Phone"
                  value={form.primaryPhone}
                  mono
                />
                <ProfileRow icon={Mail} label="Email Address" value={form.email} />
                <ProfileRow icon={MapPin} label="Address / GPS" value={locationSummary} />
                <ProfileRow
                  icon={ShieldAlert}
                  label="Emergency Contact"
                  value={[
                    form.emergencyContactName,
                    form.emergencyContactRelationship
                      ? `(${form.emergencyContactRelationship})`
                      : '',
                    form.emergencyContactPhone,
                  ]
                    .filter(Boolean)
                    .join(' ')}
                />
              </div>
            </div>

            {/* Church & Lifecycle Summary */}
            <div className="pt-2 border-t border-white/12">
              <div className="flex items-center justify-between mb-1">
                <span className="text-xs font-semibold text-violet-300 flex items-center gap-1.5">
                  <Shield className="w-3.5 h-3.5" />
                  Assembly &amp; Standing
                </span>
                <button
                  type="button"
                  onClick={() => setFormStep('church')}
                  className="text-[11px] text-blue-200/80 hover:text-white underline cursor-pointer"
                >
                  Edit
                </button>
              </div>
              <div className="divide-y divide-white/8">
                <ProfileRow
                  icon={Users}
                  label="Shepherding Group · Ministry"
                  value={`${form.shepherdingGroup || 'Unassigned'} · ${form.ministry}`}
                />
                <ProfileRow
                  icon={Droplets}
                  label="Baptism Records"
                  value={baptismSummary}
                />
                {(form.isSuspended || form.isSchooling || form.transferDistrict || form.travelDestination) && (
                  <ProfileRow
                    icon={Activity}
                    label="Active Contextual Flags"
                    value={[
                      form.isSuspended ? 'Suspended' : null,
                      form.isSchooling
                        ? `Schooling${form.schoolName ? ` (${form.schoolName})` : ''}`
                        : null,
                      form.transferDistrict ? `Transfer: ${form.transferDistrict}` : null,
                      form.travelDestination ? `Traveled: ${form.travelDestination}` : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* RIGHT PANEL: FILL INFORMATION FORM */}
        <div className="lg:col-span-8 bg-slate-50/90 dark:bg-slate-950/75 flex flex-col lg:overflow-hidden">
          {/* Interactive Section Stepper */}
          <div className="px-4 sm:px-5 pt-3 pb-2.5 bg-white/90 dark:bg-slate-900/90 border-b border-slate-200/80 dark:border-slate-800 shrink-0">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {STEPS.map((step, idx) => {
                const StepIcon = step.icon;
                const isActive = formStep === step.k;
                const isComplete =
                  (step.k === 'personal' && Boolean(form.firstName.trim() && form.surname.trim())) ||
                  (step.k === 'contact' && form.primaryPhone.trim().length >= 5) ||
                  (step.k === 'church' && Boolean(form.shepherdingGroup || form.waterBaptised)) ||
                  (step.k === 'lifecycle' && Boolean(form.membershipStatus));

                return (
                  <button
                    key={step.k}
                    type="button"
                    onClick={() => setFormStep(step.k)}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer border ${
                      isActive
                        ? `${step.activeClass} border-transparent`
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200/90 dark:border-slate-700/70 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="flex items-center gap-1.5 min-w-0">
                      <StepIcon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        {idx + 1}. {step.shortLabel}
                      </span>
                    </span>
                    {isComplete && !isActive && (
                      <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Form Fields Area */}
          <div className="p-4 sm:p-5 space-y-3.5 flex-1 lg:overflow-y-auto">
            {formStep === 'personal' && (
              <div className="space-y-3.5">
                {/* Identity Block — Cobalt Blue Tint */}
                <div className="rounded-xl p-3.5 bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200/80 dark:border-blue-500/20 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-blue-200/60 dark:border-blue-500/20">
                    <div className="w-6 h-6 rounded-lg bg-blue-700 dark:bg-blue-600 text-white flex items-center justify-center shadow-2xs">
                      <UserCircle2 className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Identity &amp; Naming
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Legal full name as registered in the assembly roll, with optional title selection.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-4">
                      <FieldTitle icon={Award} label="Title (Optional)" tone="blue" />
                      <select
                        value={form.title}
                        onChange={(e) => setForm({ ...form, title: e.target.value })}
                        className={inputClass}
                      >
                        <option value="">Select title (optional)</option>
                        {MEMBER_TITLES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                        {form.title &&
                          !(MEMBER_TITLES as readonly string[]).includes(form.title) && (
                            <option value={form.title}>{form.title}</option>
                          )}
                      </select>
                    </div>
                    <div className="sm:col-span-8">
                      <FieldTitle icon={User} label="First Name" required tone="blue" />
                      <input
                        required
                        value={form.firstName}
                        onChange={(e) => setForm({ ...form, firstName: e.target.value })}
                        placeholder="e.g., Samuel"
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <FieldTitle icon={UserCheck} label="Middle Name" tone="blue" />
                      <input
                        value={form.middleName}
                        onChange={(e) => setForm({ ...form, middleName: e.target.value })}
                        placeholder="Optional middle name"
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-6">
                      <FieldTitle icon={UserCircle2} label="Surname" required tone="blue" />
                      <input
                        required
                        value={form.surname}
                        onChange={(e) => setForm({ ...form, surname: e.target.value })}
                        placeholder="e.g., Mensah"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                {/* Demographics & Background — Soft Indigo/Teal Tint */}
                <div className="rounded-xl p-3.5 bg-indigo-50/45 dark:bg-indigo-950/20 border border-indigo-200/75 dark:border-indigo-500/20 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-indigo-200/60 dark:border-indigo-500/20">
                    <div className="w-6 h-6 rounded-lg bg-indigo-600 dark:bg-indigo-500 text-white flex items-center justify-center shadow-2xs">
                      <Briefcase className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Demographics &amp; Background
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Date of birth, marital standing, education, profession, and hometown.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <FieldTitle icon={Calendar} label="Date of Birth" tone="violet" />
                      <DatePicker
                        value={form.dateOfBirth}
                        onChange={(val) => setForm({ ...form, dateOfBirth: val })}
                        placeholder="Select date of birth"
                      />
                    </div>
                    <div>
                      <FieldTitle icon={Users} label="Gender" required tone="violet" />
                      <select
                        value={form.gender}
                        onChange={(e) =>
                          setForm({ ...form, gender: e.target.value as 'Male' | 'Female' })
                        }
                        className={inputClass}
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                      </select>
                    </div>
                    <div>
                      <FieldTitle icon={Heart} label="Marital Status" tone="violet" />
                      <select
                        value={form.maritalStatus}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            maritalStatus: e.target.value as MemberFormState['maritalStatus'],
                          })
                        }
                        className={inputClass}
                      >
                        {MARITAL_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <FieldTitle icon={GraduationCap} label="Education Level" tone="violet" />
                      <select
                        value={form.educationLevel}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            educationLevel: e.target.value as MemberFormState['educationLevel'],
                          })
                        }
                        className={inputClass}
                      >
                        {EDUCATION_LEVELS.map((ed) => (
                          <option key={ed} value={ed}>
                            {ed}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <FieldTitle icon={Briefcase} label="Occupation" tone="violet" />
                      <input
                        value={form.occupation}
                        onChange={(e) => setForm({ ...form, occupation: e.target.value })}
                        placeholder="e.g., Teacher, Nurse, Entrepreneur"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={Home} label="Hometown" tone="violet" />
                      <input
                        value={form.hometown}
                        onChange={(e) => setForm({ ...form, hometown: e.target.value })}
                        placeholder="e.g., Cape Coast"
                        className={inputClass}
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <FieldTitle icon={MapPin} label="Place of Birth" tone="violet" />
                      <input
                        value={form.placeOfBirth}
                        onChange={(e) => setForm({ ...form, placeOfBirth: e.target.value })}
                        placeholder="City / town of birth"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {formStep === 'contact' && (
              <div className="space-y-3.5">
                {/* Direct Reach & Location — Emerald Tint */}
                <div className="rounded-xl p-3.5 bg-emerald-50/55 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-500/20 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-emerald-200/60 dark:border-emerald-500/20">
                    <div className="w-6 h-6 rounded-lg bg-emerald-700 dark:bg-emerald-600 text-white flex items-center justify-center shadow-2xs">
                      <Phone className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Direct Contact &amp; Residence
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Phone numbers for pastoral care, SMS outreach, and home visitation address.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <FieldTitle icon={Phone} label="Primary Phone" required tone="emerald" />
                      <input
                        required
                        value={form.primaryPhone}
                        onChange={(e) => setForm({ ...form, primaryPhone: e.target.value })}
                        placeholder="+233240000000"
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={PhoneForwarded} label="Alternative Phone" tone="emerald" />
                      <input
                        value={form.alternativePhone}
                        onChange={(e) => setForm({ ...form, alternativePhone: e.target.value })}
                        placeholder="Optional secondary line"
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={Mail} label="Email Address" tone="emerald" />
                      <input
                        type="email"
                        value={form.email}
                        onChange={(e) => setForm({ ...form, email: e.target.value })}
                        placeholder="member@example.com"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={Navigation} label="GhanaPost GPS Address" tone="emerald" />
                      <input
                        value={form.gpsAddress}
                        onChange={(e) => setForm({ ...form, gpsAddress: e.target.value })}
                        placeholder="GA-184-2290"
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={Hash} label="House Number" tone="emerald" />
                      <input
                        value={form.houseNumber}
                        onChange={(e) => setForm({ ...form, houseNumber: e.target.value })}
                        placeholder="e.g., Hse No. 14B"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={MapPin} label="Suburb / Area" tone="emerald" />
                      <input
                        value={form.suburb}
                        onChange={(e) => setForm({ ...form, suburb: e.target.value })}
                        placeholder="e.g., Madina, Kasoa"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={Signpost} label="Street Name" tone="emerald" />
                      <input
                        value={form.streetName}
                        onChange={(e) => setForm({ ...form, streetName: e.target.value })}
                        placeholder="Street or lane name"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={Building2} label="Residential Address" tone="emerald" />
                      <input
                        value={form.residentialAddress}
                        onChange={(e) => setForm({ ...form, residentialAddress: e.target.value })}
                        placeholder="Nearest landmark or directions"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                {/* Emergency Contact — Warm Amber Tint */}
                <div className="rounded-xl p-3.5 bg-amber-50/55 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-500/20 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-amber-200/60 dark:border-amber-500/20">
                    <div className="w-6 h-6 rounded-lg bg-amber-600 dark:bg-amber-500 text-white flex items-center justify-center shadow-2xs">
                      <ShieldAlert className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Emergency Next-of-Kin
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Trusted family member or guardian to contact in urgent situations.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <FieldTitle icon={User} label="Contact Name" tone="amber" />
                      <input
                        value={form.emergencyContactName}
                        onChange={(e) =>
                          setForm({ ...form, emergencyContactName: e.target.value })
                        }
                        placeholder="Full name"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={PhoneCall} label="Emergency Phone" tone="amber" />
                      <input
                        value={form.emergencyContactPhone}
                        onChange={(e) =>
                          setForm({ ...form, emergencyContactPhone: e.target.value })
                        }
                        placeholder="+233..."
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                    <div>
                      <FieldTitle icon={HeartHandshake} label="Relationship" tone="amber" />
                      <input
                        value={form.emergencyContactRelationship}
                        onChange={(e) =>
                          setForm({ ...form, emergencyContactRelationship: e.target.value })
                        }
                        placeholder="Spouse, Parent, Sibling"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            {formStep === 'church' && (
              <div className="space-y-3.5">
                {/* Assembly Placement — Violet Tint */}
                <div className="rounded-xl p-3.5 bg-violet-50/55 dark:bg-violet-950/25 border border-violet-200/80 dark:border-violet-500/20 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-violet-200/60 dark:border-violet-500/20">
                    <div className="w-6 h-6 rounded-lg bg-violet-700 dark:bg-violet-600 text-white flex items-center justify-center shadow-2xs">
                      <Shield className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Assembly Role &amp; Cell Assignment
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Leadership designation, home cell shepherding group, and active ministry.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <FieldTitle icon={Shield} label="Officer Class" tone="violet" />
                      <select
                        value={form.officerClass}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            officerClass: e.target.value as Member['officerClass'],
                          })
                        }
                        className={inputClass}
                      >
                        {OFFICER_CLASSES.map((c) => (
                          <option key={c} value={c}>
                            {c}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <FieldTitle icon={Users} label="Shepherding Group" tone="violet" />
                      <select
                        value={form.shepherdingGroup}
                        onChange={(e) => setForm({ ...form, shepherdingGroup: e.target.value })}
                        className={inputClass}
                      >
                        <option value="">Unassigned</option>
                        {groups.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <FieldTitle icon={Layers} label="Ministry / Department" tone="violet" />
                      <select
                        value={form.ministry}
                        onChange={(e) => setForm({ ...form, ministry: e.target.value })}
                        className={inputClass}
                      >
                        {ministries.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>

                {/* Spiritual Milestones — Teal Tint */}
                <div className="rounded-xl p-3.5 bg-teal-50/55 dark:bg-teal-950/25 border border-teal-200/80 dark:border-teal-500/20 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-teal-200/60 dark:border-teal-500/20">
                    <div className="w-6 h-6 rounded-lg bg-teal-700 dark:bg-teal-600 text-white flex items-center justify-center shadow-2xs">
                      <Droplets className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Baptism &amp; Spiritual Milestones
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Water baptism by immersion and Holy Spirit baptism records.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      className={`flex items-center gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                        form.waterBaptised
                          ? 'bg-white dark:bg-slate-900 border-teal-400 dark:border-teal-500/60 shadow-2xs'
                          : 'bg-white/60 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700/80'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={form.waterBaptised}
                        onChange={(e) => setForm({ ...form, waterBaptised: e.target.checked })}
                        className="rounded"
                      />
                      <Droplets className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        Water Baptised
                      </span>
                    </label>

                    <label
                      className={`flex items-center gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                        form.holySpiritBaptised
                          ? 'bg-white dark:bg-slate-900 border-amber-400 dark:border-amber-500/60 shadow-2xs'
                          : 'bg-white/60 dark:bg-slate-900/50 border-slate-200 dark:border-slate-700/80'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={form.holySpiritBaptised}
                        onChange={(e) =>
                          setForm({ ...form, holySpiritBaptised: e.target.checked })
                        }
                        className="rounded"
                      />
                      <Flame className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                      <span className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                        Holy Spirit Baptised
                      </span>
                    </label>
                  </div>

                  {form.waterBaptised && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                      <div>
                        <FieldTitle icon={Calendar} label="Water Baptism Date" tone="teal" />
                        <DatePicker
                          value={form.waterBaptismDate}
                          onChange={(val) => setForm({ ...form, waterBaptismDate: val })}
                          placeholder="Select baptism date"
                        />
                      </div>
                      <div>
                        <FieldTitle icon={UserCheck} label="Officiating Minister" tone="teal" />
                        <input
                          value={form.baptismMinister}
                          onChange={(e) => setForm({ ...form, baptismMinister: e.target.value })}
                          placeholder="Pastor / Elder name"
                          className={inputClass}
                        />
                      </div>
                      <div>
                        <FieldTitle icon={Map} label="Baptism District" tone="teal" />
                        <input
                          value={form.baptismDistrict}
                          onChange={(e) => setForm({ ...form, baptismDistrict: e.target.value })}
                          placeholder="District name"
                          className={inputClass}
                        />
                      </div>
                    </div>
                  )}

                  {form.holySpiritBaptised && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-teal-200/50 dark:border-teal-500/20">
                      <div>
                        <FieldTitle icon={Calendar} label="Holy Spirit Baptism Date" tone="amber" />
                        <DatePicker
                          value={form.holySpiritBaptismDate}
                          onChange={(val) => setForm({ ...form, holySpiritBaptismDate: val })}
                          placeholder="Select date"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {formStep === 'lifecycle' && (
              <div className="space-y-3.5">
                {/* Core Standing — Amber Tint */}
                <div className="rounded-xl p-3.5 bg-amber-50/55 dark:bg-amber-950/20 border border-amber-200/80 dark:border-amber-500/20 space-y-3">
                  <div className="flex items-center gap-2 pb-2 border-b border-amber-200/60 dark:border-amber-500/20">
                    <div className="w-6 h-6 rounded-lg bg-amber-600 dark:bg-amber-500 text-white flex items-center justify-center shadow-2xs">
                      <Activity className="w-3.5 h-3.5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        Core Membership Standing
                      </h4>
                      <p className="text-[11px] text-slate-600 dark:text-slate-400">
                        Primary directory standing and optional audit trail note.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <FieldTitle icon={Activity} label="Core Membership Status" tone="amber" />
                      <select
                        value={form.membershipStatus}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            membershipStatus: e.target.value as Member['membershipStatus'],
                          })
                        }
                        className={inputClass}
                      >
                        {MEMBERSHIP_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <FieldTitle
                        icon={FileText}
                        label="Lifecycle Change Reason (Audit Note)"
                        tone="amber"
                      />
                      <input
                        value={form.statusChangeReason}
                        onChange={(e) => setForm({ ...form, statusChangeReason: e.target.value })}
                        placeholder="Optional explanation for status update"
                        className={inputClass}
                      />
                    </div>
                  </div>
                </div>

                {/* Contextual Flags — Rose (Suspension) & Sky (Schooling) */}
                <div className="grid grid-cols-1 gap-4">
                  <div className="rounded-xl p-4 bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/80 dark:border-rose-500/25 space-y-3">
                    <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isSuspended}
                        onChange={(e) => setForm({ ...form, isSuspended: e.target.checked })}
                      />
                      <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0" />
                      <span>Suspension Record Active (Tracked Separately from Core Status)</span>
                    </label>
                    {form.isSuspended && (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                        <div>
                          <FieldTitle icon={Calendar} label="Suspension Date" tone="rose" />
                          <DatePicker
                            value={form.suspensionDate}
                            onChange={(val) => setForm({ ...form, suspensionDate: val })}
                            placeholder="Select start date"
                          />
                        </div>
                        <div>
                          <FieldTitle icon={Calendar} label="Expected End Date" tone="rose" />
                          <DatePicker
                            value={form.suspensionEndDate}
                            onChange={(val) => setForm({ ...form, suspensionEndDate: val })}
                            placeholder="Select end date"
                          />
                        </div>
                        <div>
                          <FieldTitle icon={ClipboardList} label="Reason" tone="rose" />
                          <input
                            value={form.suspensionReason}
                            onChange={(e) =>
                              setForm({ ...form, suspensionReason: e.target.value })
                            }
                            placeholder="Disciplinary note"
                            className={inputClass}
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="rounded-xl p-4 bg-sky-50/55 dark:bg-sky-950/20 border border-sky-200/80 dark:border-sky-500/25 space-y-3">
                    <label className="inline-flex items-center gap-2.5 text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={form.isSchooling}
                        onChange={(e) => setForm({ ...form, isSchooling: e.target.checked })}
                      />
                      <GraduationCap className="w-4 h-4 text-blue-600 dark:text-sky-400 shrink-0" />
                      <span>Currently Schooling (Separate Contextual Flag)</span>
                    </label>
                    {form.isSchooling && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                        <div>
                          <FieldTitle icon={Building2} label="Institution / School" tone="blue" />
                          <input
                            value={form.schoolName}
                            onChange={(e) => setForm({ ...form, schoolName: e.target.value })}
                            placeholder="University / College / SHS"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <FieldTitle icon={BookOpen} label="Programme / Course" tone="blue" />
                          <input
                            value={form.schoolProgramme}
                            onChange={(e) =>
                              setForm({ ...form, schoolProgramme: e.target.value })
                            }
                            placeholder="Programme of study"
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <FieldTitle icon={Calendar} label="Start Date" tone="blue" />
                          <DatePicker
                            value={form.schoolStartDate}
                            onChange={(val) => setForm({ ...form, schoolStartDate: val })}
                            placeholder="Select start date"
                          />
                        </div>
                        <div>
                          <FieldTitle icon={Calendar} label="Expected Graduation" tone="blue" />
                          <DatePicker
                            value={form.schoolExpectedGraduation}
                            onChange={(val) =>
                              setForm({ ...form, schoolExpectedGraduation: val })
                            }
                            placeholder="Select graduation date"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Mobility & Pastoral Notes — Cool Slate Tint */}
                <div className="rounded-xl p-3.5 bg-white dark:bg-slate-900/70 border border-slate-200/90 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <FieldTitle
                      icon={ArrowLeftRight}
                      label="Transfer Destination / Origin District"
                      tone="teal"
                    />
                    <input
                      value={form.transferDistrict}
                      onChange={(e) => setForm({ ...form, transferDistrict: e.target.value })}
                      placeholder="District transferred to or from"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <FieldTitle
                      icon={Plane}
                      label="Travel Destination (If Traveled)"
                      tone="teal"
                    />
                    <input
                      value={form.travelDestination}
                      onChange={(e) => setForm({ ...form, travelDestination: e.target.value })}
                      placeholder="City or country"
                      className={inputClass}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <FieldTitle icon={StickyNote} label="Pastoral / Review Notes" tone="blue" />
                    <textarea
                      rows={2}
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                      placeholder="Pastoral visitation notes or special care considerations..."
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Inline Validation / Save Error */}
          {formError && (
            <div className="mx-4 sm:mx-5 mb-2.5 rounded-lg border border-rose-200 dark:border-rose-800/80 bg-rose-50 dark:bg-rose-950/60 px-3 py-2 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2 shrink-0">
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          {/* Sticky Form Footer */}
          <div className="px-4 sm:px-5 py-3 bg-white/95 dark:bg-slate-900/95 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2">
              {canGoBack && (
                <button
                  type="button"
                  onClick={() => setFormStep(STEPS[stepIndex - 1].k)}
                  className={secondaryBtnClass}
                >
                  <ArrowLeft className="w-4 h-4" />
                  Previous
                </button>
              )}
              {canGoNext && (
                <button
                  type="button"
                  onClick={() => setFormStep(STEPS[stepIndex + 1].k)}
                  className={secondaryBtnClass}
                >
                  Next Section
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5 ml-auto">
              <button type="button" onClick={onClose} className={secondaryBtnClass}>
                Cancel
              </button>
              <button type="submit" disabled={saving} className={primaryBtnClass}>
                {saving
                  ? 'Saving member record...'
                  : editingMember
                    ? 'Update Member'
                    : 'Save Member'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </Modal>
  );
}
