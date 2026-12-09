import React, { useMemo, useState } from 'react';
import {
  Plus,
  CheckCircle2,
  Printer,
  ShieldCheck,
  Baby,
  Droplets,
  Award,
  Clock,
  LayoutGrid,
  Table2,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { SYSTEM_LOGO_URL } from '../lib/constants';
import { hasPermission } from '../lib/permissions';
import { calculateAge, formatShortMemberId, todayIsoDate } from '../lib/utils';
import {
  createBaptismRecord,
  createChildProfile,
  incrementChildAttendance,
  markBaptismCompleted,
} from '../services/supabaseService';
import {
  Banner,
  DatePicker,
  EmptyState,
  inputClass,
  KpiTile,
  labelClass,
  Modal,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  StaggerGrid,
  StaggerItem,
  StatusText,
} from '../components/ui/Primitives';
import type { BaptismRecord, ChildProfile } from '../types';

export function ChildrenView() {
  const { profile } = useAuth();
  const { childrenList, members } = useData();
  const canCreate = hasPermission(profile, 'children', 'create');

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [open, setOpen] = useState(false);
  const [classFilter, setClassFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    dateOfBirth: '',
    gender: 'Male' as 'Male' | 'Female',
    guardianMemberId: '',
    guardianName: '',
    guardianPhone: '',
    guardianRelationship: 'Parent',
    classDepartment: 'Nursery (0-6)' as ChildProfile['classDepartment'],
    dedicatedOrBaptised: false,
    medicalOrMinistryNotes: '',
  });

  const activeKids = useMemo(
    () =>
      childrenList
        .filter((c) => !c.archived)
        .filter((c) => (!classFilter ? true : c.classDepartment === classFilter))
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [childrenList, classFilter]
  );

  const handleGuardianLink = (memberId: string) => {
    const m = members.find((x) => x.id === memberId);
    if (m) {
      setForm({
        ...form,
        guardianMemberId: m.id,
        guardianName: m.fullName,
        guardianPhone: m.primaryPhone,
      });
    } else {
      setForm({ ...form, guardianMemberId: '' });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      await createChildProfile({ ...form, attendanceCount: 0 }, profile);
      setBanner({ type: 'success', message: `Registered child profile for ${form.fullName}.` });
      setOpen(false);
      setForm({
        fullName: '',
        dateOfBirth: '',
        gender: 'Male',
        guardianMemberId: '',
        guardianName: '',
        guardianPhone: '',
        guardianRelationship: 'Parent',
        classDepartment: 'Nursery (0-6)',
        dedicatedOrBaptised: false,
        medicalOrMinistryNotes: '',
      });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Unable to save child profile.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        accent="violet"
        icon={<Baby className="w-5 h-5" />}
        title="Children Ministry"
        description="Safeguarded register of children (ages 0–12) with parent/guardian links and class department tracking."
        actions={
          <div className="flex items-center gap-2.5">
            <div className="flex items-center bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 p-1 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-violet-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Table
              </button>
            </div>
            {canCreate && (
              <button type="button" onClick={() => setOpen(true)} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Register Child
              </button>
            )}
          </div>
        }
      />

      <div className="bg-violet-50 dark:bg-violet-950/35 border border-violet-200/90 dark:border-violet-500/25 rounded-xl px-4 py-3 text-xs text-violet-950 dark:text-violet-200 flex items-center gap-2.5 shadow-2xs">
        <ShieldCheck className="w-4 h-4 text-violet-700 dark:text-violet-400 shrink-0" />
        <span>
          Children records are access-restricted in Supabase Row Level Security strictly to authorized
          Admin, Presiding Elder, Local Secretary, and Ministry Leader roles.
        </span>
      </div>

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <KpiTile
            label="Total Children"
            value={childrenList.filter((c) => !c.archived).length}
            tone="violet"
            icon={<Baby className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Nursery (0–6)"
            value={childrenList.filter((c) => !c.archived && c.classDepartment === 'Nursery (0-6)').length}
            tone="positive"
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Beginners (7–9)"
            value={childrenList.filter((c) => !c.archived && c.classDepartment === 'Beginners (7-9)').length}
            tone="teal"
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Juniors (10–12)"
            value={childrenList.filter((c) => !c.archived && c.classDepartment === 'Juniors (10-12)').length}
            tone="primary"
          />
        </StaggerItem>
      </StaggerGrid>

      <div className="flex flex-wrap items-center gap-2">
        {['', 'Nursery (0-6)', 'Beginners (7-9)', 'Juniors (10-12)'].map((cls) => (
          <button
            key={cls || 'all'}
            type="button"
            onClick={() => setClassFilter(cls)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
              classFilter === cls
                ? 'bg-violet-600 text-white border-violet-500 shadow-xs'
                : 'bg-white/90 dark:bg-slate-900/75 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700/80 hover:bg-violet-50/50 dark:hover:bg-violet-500/10'
            }`}
          >
            {cls || 'All Departments'}
          </button>
        ))}
      </div>

      {activeKids.length === 0 ? (
        <EmptyState
          title="No children registered in this department"
          description="Add a child profile and link them to their parent or guardian member record."
        />
      ) : viewMode === 'cards' ? (
        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {activeKids.map((c) => {
            const age = calculateAge(c.dateOfBirth);
            const deptBar =
              c.classDepartment === 'Nursery (0-6)'
                ? 'from-emerald-500 to-teal-400'
                : c.classDepartment === 'Beginners (7-9)'
                  ? 'from-teal-500 to-sky-400'
                  : 'from-violet-600 to-indigo-400';
            return (
              <StaggerItem key={c.id}>
                <div className="surface-card surface-card-hover overflow-hidden flex flex-col justify-between h-full">
                  <div>
                    <div className={`h-1 w-full bg-gradient-to-r ${deptBar}`} />
                    <div className="p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-violet-100 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 flex items-center justify-center shrink-0">
                            <User className="w-4 h-4" />
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-950 dark:text-slate-50 truncate">
                              {c.fullName}
                            </h3>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {c.gender} · {age !== null ? `${age} yrs` : c.dateOfBirth}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-semibold text-violet-700 dark:text-violet-300 whitespace-nowrap">
                          {c.classDepartment.split(' ')[0]}
                        </span>
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <div>
                          Guardian:{' '}
                          <span className="font-semibold text-slate-900 dark:text-slate-100">{c.guardianName}</span>{' '}
                          <span className="text-slate-500 dark:text-slate-400">
                            ({c.guardianRelationship || 'Guardian'})
                          </span>
                        </div>
                        <div className="font-mono text-slate-700 dark:text-slate-300">{c.guardianPhone}</div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Dedicated:{' '}
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {c.dedicatedOrBaptised ? 'Yes' : 'No'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-900/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs text-slate-600 dark:text-slate-400">
                      Attendance:{' '}
                      <strong className="font-mono tabular-nums text-slate-950 dark:text-slate-100">
                        {c.attendanceCount}
                      </strong>
                    </span>
                    {canCreate && (
                      <button
                        type="button"
                        onClick={() => void incrementChildAttendance(c)}
                        className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                      >
                        +1 Present
                      </button>
                    )}
                  </div>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      ) : (
        <div className="surface-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/80 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4">Child Name</th>
                  <th className="py-3 px-4">Age / Class</th>
                  <th className="py-3 px-4">Guardian &amp; Contact</th>
                  <th className="py-3 px-4">Dedicated</th>
                  <th className="py-3 px-4 text-right">Attendance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {activeKids.map((c) => {
                  const age = calculateAge(c.dateOfBirth);
                  return (
                    <tr key={c.id} className="hover:bg-violet-50/30 dark:hover:bg-violet-500/8 transition-colors">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-950 dark:text-slate-100">{c.fullName}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {c.gender} · DOB {c.dateOfBirth}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-900 dark:text-slate-200">{c.classDepartment}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {age !== null ? `${age} years old` : '—'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-900 dark:text-slate-200">
                          {c.guardianName} ({c.guardianRelationship || 'Guardian'})
                        </div>
                        <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{c.guardianPhone}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                        {c.dedicatedOrBaptised ? 'Yes' : 'No'}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span className="font-mono tabular-nums mr-3 font-semibold text-slate-900 dark:text-slate-100">
                          {c.attendanceCount}
                        </span>
                        {canCreate && (
                          <button
                            type="button"
                            onClick={() => void incrementChildAttendance(c)}
                            className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                          >
                            +1 Present
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Register Child Profile">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Child Full Name *</label>
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Date of Birth *</label>
              <DatePicker
                required
                value={form.dateOfBirth}
                onChange={(val) => setForm({ ...form, dateOfBirth: val })}
                placeholder="Select date of birth"
              />
            </div>
            <div>
              <label className={labelClass}>Gender *</label>
              <select
                value={form.gender}
                onChange={(e) => setForm({ ...form, gender: e.target.value as 'Male' | 'Female' })}
                className={inputClass}
              >
                <option value="Male">Male</option>
                <option value="Female">Female</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Class Department *</label>
              <select
                value={form.classDepartment}
                onChange={(e) =>
                  setForm({ ...form, classDepartment: e.target.value as ChildProfile['classDepartment'] })
                }
                className={inputClass}
              >
                <option value="Nursery (0-6)">Nursery (0-6)</option>
                <option value="Beginners (7-9)">Beginners (7-9)</option>
                <option value="Juniors (10-12)">Juniors (10-12)</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Link Parent / Guardian from Adult Directory (Optional)</label>
              <select
                value={form.guardianMemberId}
                onChange={(e) => handleGuardianLink(e.target.value)}
                className={inputClass}
              >
                <option value="">Manual guardian entry</option>
                {members
                  .filter((m) => !m.archived)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.fullName} ({formatShortMemberId(m.membershipNumber)}) — {m.primaryPhone}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Guardian Full Name *</label>
              <input
                required
                value={form.guardianName}
                onChange={(e) => setForm({ ...form, guardianName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Guardian Phone *</label>
              <input
                required
                value={form.guardianPhone}
                onChange={(e) => setForm({ ...form, guardianPhone: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Relationship</label>
              <input
                value={form.guardianRelationship}
                onChange={(e) => setForm({ ...form, guardianRelationship: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.dedicatedOrBaptised}
                  onChange={(e) => setForm({ ...form, dedicatedOrBaptised: e.target.checked })}
                />
                Child Dedicated
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Saving...' : 'Save Child Profile'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function BaptismView() {
  const { profile, settings } = useAuth();
  const { baptisms, members } = useData();
  const canCreate = hasPermission(profile, 'baptisms', 'create');

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [open, setOpen] = useState(false);
  const [certRecord, setCertRecord] = useState<BaptismRecord | null>(null);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [form, setForm] = useState({
    memberId: '',
    candidateName: '',
    baptismDate: todayIsoDate(),
    venue: 'Zion Central Baptismal Pool',
    officiatingMinister: '',
    district: settings?.district || 'Zion Central District',
    status: 'Candidate' as BaptismRecord['status'],
    notes: '',
  });

  const sorted = useMemo(
    () => [...baptisms].sort((a, b) => (b.baptismDate || '').localeCompare(a.baptismDate || '')),
    [baptisms]
  );

  const handleMemberSelect = (memberId: string) => {
    const m = members.find((x) => x.id === memberId);
    if (m) {
      setForm({ ...form, memberId: m.id, candidateName: m.fullName });
    } else {
      setForm({ ...form, memberId: '' });
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      await createBaptismRecord(form, profile);
      setBanner({ type: 'success', message: `Saved baptism record for ${form.candidateName}.` });
      setOpen(false);
      setForm({
        memberId: '',
        candidateName: '',
        baptismDate: todayIsoDate(),
        venue: 'Zion Central Baptismal Pool',
        officiatingMinister: '',
        district: settings?.district || 'Zion Central District',
        status: 'Candidate',
        notes: '',
      });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Unable to save record.' });
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async (rec: BaptismRecord) => {
    if (!profile) return;
    setSaving(true);
    try {
      await markBaptismCompleted(rec, profile);
      setBanner({
        type: 'success',
        message: `Marked ${rec.candidateName} as Baptised and issued a unique baptism certificate number.`,
      });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Failed to update record.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        accent="teal"
        icon={<Droplets className="w-5 h-5" />}
        title="Water Baptism Register"
        description="Manage baptism candidates, officiating ministers, historical register, and printable certificates."
        actions={
          <div className="flex items-center gap-2.5">
            <div className="flex items-center bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 p-1 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                Cards
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'table'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Table
              </button>
            </div>
            {canCreate && (
              <button type="button" onClick={() => setOpen(true)} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Register Candidate
              </button>
            )}
          </div>
        }
      />

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StaggerItem>
          <KpiTile
            label="Total Register Entries"
            value={baptisms.length}
            tone="teal"
            icon={<Droplets className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Baptised with Certificates"
            value={baptisms.filter((b) => b.status === 'Baptised').length}
            tone="positive"
            icon={<Award className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Candidates / Scheduled"
            value={baptisms.filter((b) => b.status === 'Candidate' || b.status === 'Scheduled').length}
            tone="warning"
            icon={<Clock className="w-4 h-4" />}
          />
        </StaggerItem>
      </StaggerGrid>

      {sorted.length === 0 ? (
        <EmptyState
          title="No baptism records yet"
          description="Register baptism candidates or record historical water baptisms linked to member profiles."
        />
      ) : viewMode === 'cards' ? (
        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sorted.map((b) => {
            const topColor =
              b.status === 'Baptised'
                ? 'from-emerald-500 to-teal-400'
                : 'from-sky-500 to-blue-500';
            return (
              <StaggerItem key={b.id}>
                <div className="surface-card surface-card-hover overflow-hidden flex flex-col justify-between h-full">
                  <div>
                    <div className={`h-1 w-full bg-gradient-to-r ${topColor}`} />
                    <div className="p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-mono text-xs text-teal-700 dark:text-teal-400 font-semibold">
                            {b.certificateNumber || 'Certificate Pending'}
                          </div>
                          <h3 className="mt-1 text-base font-bold text-slate-950 dark:text-slate-50 truncate">
                            {b.candidateName}
                          </h3>
                        </div>
                        <StatusText
                          label={b.status}
                          tone={b.status === 'Baptised' ? 'positive' : 'info'}
                        />
                      </div>
                      <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                        <div>
                          Date:{' '}
                          <span className="font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                            {b.baptismDate}
                          </span>{' '}
                          · {b.venue}
                        </div>
                        <div>
                          Minister:{' '}
                          <span className="font-medium text-slate-900 dark:text-slate-100">
                            {b.officiatingMinister}
                          </span>
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          {b.district || 'Zion Central District'}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-900/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-3">
                    {b.status !== 'Baptised' && canCreate && (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleComplete(b)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Mark Baptised
                      </button>
                    )}
                    {b.status === 'Baptised' && (
                      <button
                        type="button"
                        onClick={() => setCertRecord(b)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print Certificate
                      </button>
                    )}
                  </div>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerGrid>
      ) : (
        <div className="surface-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/80 text-xs font-semibold text-slate-600 dark:text-slate-400">
                  <th className="py-3 px-4">Certificate No</th>
                  <th className="py-3 px-4">Candidate</th>
                  <th className="py-3 px-4">Date &amp; Venue</th>
                  <th className="py-3 px-4">Officiating Minister</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sorted.map((b) => (
                  <tr key={b.id} className="hover:bg-teal-50/35 dark:hover:bg-teal-500/8 transition-colors">
                    <td className="py-3 px-4 font-mono text-xs text-teal-700 dark:text-teal-400 font-semibold">
                      {b.certificateNumber || 'Pending'}
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-950 dark:text-slate-100">
                      {b.candidateName}
                    </td>
                    <td className="py-3 px-4">
                      <div className="tabular-nums text-slate-900 dark:text-slate-200">{b.baptismDate}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{b.venue}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900 dark:text-slate-200">{b.officiatingMinister}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{b.district || '—'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusText
                        label={b.status}
                        tone={b.status === 'Baptised' ? 'positive' : 'info'}
                      />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-3">
                      {b.status !== 'Baptised' && canCreate && (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleComplete(b)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Baptised
                        </button>
                      )}
                      {b.status === 'Baptised' && (
                        <button
                          type="button"
                          onClick={() => setCertRecord(b)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          Certificate
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={open} onClose={() => setOpen(false)} title="Register Water Baptism Candidate">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className={labelClass}>Link Existing Member (Recommended)</label>
            <select
              value={form.memberId}
              onChange={(e) => handleMemberSelect(e.target.value)}
              className={inputClass}
            >
              <option value="">Manual candidate name</option>
              {members
                .filter((m) => !m.archived)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.fullName} ({formatShortMemberId(m.membershipNumber)})
                  </option>
                ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Candidate Full Name *</label>
              <input
                required
                value={form.candidateName}
                onChange={(e) => setForm({ ...form, candidateName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Baptism Date *</label>
              <DatePicker
                required
                value={form.baptismDate}
                onChange={(val) => setForm({ ...form, baptismDate: val })}
                placeholder="Select baptism date"
              />
            </div>
            <div>
              <label className={labelClass}>Venue *</label>
              <input
                required
                value={form.venue}
                onChange={(e) => setForm({ ...form, venue: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Officiating Minister *</label>
              <input
                required
                value={form.officiatingMinister}
                onChange={(e) => setForm({ ...form, officiatingMinister: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>District</label>
              <input
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as BaptismRecord['status'] })
                }
                className={inputClass}
              >
                <option value="Candidate">Candidate</option>
                <option value="Scheduled">Scheduled</option>
                <option value="Baptised">Baptised</option>
                <option value="Deferred">Deferred</option>
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Saving...' : 'Save Baptism Record'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Printable Certificate Modal */}
      <Modal
        open={Boolean(certRecord)}
        onClose={() => setCertRecord(null)}
        title="Certificate of Water Baptism"
        maxWidth="max-w-2xl"
      >
        {certRecord && (
          <div className="space-y-5">
            <div className="border-2 border-slate-900 p-8 text-center bg-white">
              <div className="w-16 h-16 rounded-full bg-[#0b1f44] p-2 mx-auto mb-3 flex items-center justify-center shadow-xs">
                <img
                  src={SYSTEM_LOGO_URL}
                  alt="The Church of Pentecost emblem"
                  className="w-full h-full object-contain"
                />
              </div>
              <div className="text-xs tracking-widest font-semibold text-blue-900">
                THE CHURCH OF PENTECOST
              </div>
              <div className="text-sm font-semibold text-slate-700 mt-1">
                {settings?.churchName || 'Zion Assembly'} — {certRecord.district || 'Zion Central District'}
              </div>
              <h3 className="mt-6 text-2xl font-bold text-slate-950">
                Certificate of Water Baptism
              </h3>
              <p className="mt-4 text-sm text-slate-600">This is to certify that</p>
              <div className="mt-2 text-2xl font-bold text-blue-900">{certRecord.candidateName}</div>
              <p className="mt-4 text-sm text-slate-700 max-w-md mx-auto leading-relaxed">
                was baptised by immersion in water in the name of the Father, and of the Son, and of
                the Holy Spirit on <strong className="tabular-nums">{certRecord.baptismDate}</strong> at{' '}
                <strong>{certRecord.venue}</strong>.
              </p>
              <div className="mt-8 pt-6 border-t border-slate-200 grid grid-cols-2 gap-6 text-xs text-slate-700">
                <div>
                  <div className="font-semibold text-slate-950">{certRecord.officiatingMinister}</div>
                  <div className="text-slate-500 mt-0.5">Officiating Minister</div>
                </div>
                <div>
                  <div className="font-mono font-semibold text-slate-950">
                    {certRecord.certificateNumber}
                  </div>
                  <div className="text-slate-500 mt-0.5">Official Certificate Number</div>
                </div>
              </div>
            </div>
            <div className="flex justify-end no-print">
              <button type="button" onClick={() => window.print()} className={primaryBtnClass}>
                <Printer className="w-4 h-4" />
                Print Official Certificate
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
