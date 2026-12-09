import React, { useMemo, useState } from 'react';
import {
  Plus,
  UserCheck,
  ClipboardList,
  HeartHandshake,
  Clock,
  LayoutGrid,
  Table2,
  MapPin,
  Phone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { hasPermission } from '../lib/permissions';
import { DEFAULT_SHEPHERDING_GROUPS } from '../lib/constants';
import { formatShortMemberId, todayIsoDate } from '../lib/utils';
import {
  addConvertFollowUp,
  convertNewConvertToMember,
  createConvert,
  getConvertFollowUps,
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
import type { ConvertFollowUp, NewConvert } from '../types';

export function ConvertsView() {
  const { profile, settings } = useAuth();
  const { converts } = useData();

  const canCreate = hasPermission(profile, 'converts', 'create');
  const canConvert = hasPermission(profile, 'members', 'create');

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<NewConvert | null>(null);
  const [followUps, setFollowUps] = useState<ConvertFollowUp[]>([]);
  const [loadingFu, setLoadingFu] = useState(false);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    gender: 'Male' as 'Male' | 'Female',
    phone: '',
    email: '',
    address: '',
    conversionDate: todayIsoDate(),
    conversionPlace: 'Sunday Morning Worship Service',
    followUpLeader: '',
    shepherdingGroup: '',
    notes: '',
  });

  const [fuForm, setFuForm] = useState({
    weekNumber: 1,
    activityType: 'Phone Call' as ConvertFollowUp['activityType'],
    activityDate: todayIsoDate(),
    outcome: '',
    notes: '',
  });

  const groups = settings?.shepherdingGroups?.length
    ? settings.shepherdingGroups
    : DEFAULT_SHEPHERDING_GROUPS;

  const sorted = useMemo(
    () => [...converts].sort((a, b) => (b.conversionDate || '').localeCompare(a.conversionDate || '')),
    [converts]
  );

  const openCarePlan = async (c: NewConvert) => {
    setSelected(c);
    setLoadingFu(true);
    try {
      const list = await getConvertFollowUps(c.id);
      setFollowUps(list);
      const nextWeek = Math.min(12, Math.max(1, list.length + 1));
      setFuForm((f) => ({ ...f, weekNumber: nextWeek, outcome: '', notes: '' }));
    } catch {
      setFollowUps([]);
    } finally {
      setLoadingFu(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      await createConvert({ ...form, status: 'Active Follow-up' }, profile);
      setBanner({ type: 'success', message: `Registered new convert ${form.fullName} into 12-week follow-up care.` });
      setForm({
        fullName: '',
        gender: 'Male',
        phone: '',
        email: '',
        address: '',
        conversionDate: todayIsoDate(),
        conversionPlace: 'Sunday Morning Worship Service',
        followUpLeader: '',
        shepherdingGroup: '',
        notes: '',
      });
      setCreateOpen(false);
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Unable to save convert.' });
    } finally {
      setSaving(false);
    }
  };

  const handleLogFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selected) return;
    setSaving(true);
    try {
      await addConvertFollowUp(selected.id, fuForm, profile);
      const list = await getConvertFollowUps(selected.id);
      setFollowUps(list);
      setFuForm({
        weekNumber: Math.min(12, list.length + 1),
        activityType: 'Phone Call',
        activityDate: todayIsoDate(),
        outcome: '',
        notes: '',
      });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Failed to log follow-up.' });
    } finally {
      setSaving(false);
    }
  };

  const handlePromoteToMember = async (c: NewConvert) => {
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await convertNewConvertToMember(c, profile);
      setBanner({
        type: 'success',
        message: `${c.fullName} converted to Full Member (${formatShortMemberId(res.membershipNumber)}) with convert history preserved.`,
      });
      setSelected(null);
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Conversion failed.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        accent="teal"
        icon={<HeartHandshake className="w-5 h-5" />}
        title="New Convert Management"
        description="Three-month (12-week) discipleship follow-up schedule with controlled conversion to full membership."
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
              <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Register Convert
              </button>
            )}
          </div>
        }
      />

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StaggerItem>
          <KpiTile
            label="Total New Converts"
            value={converts.length}
            tone="teal"
            icon={<HeartHandshake className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="In Active 3-Month Follow-up"
            value={converts.filter((c) => c.status === 'Active Follow-up').length}
            tone="warning"
            icon={<Clock className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Converted to Full Members"
            value={converts.filter((c) => c.status === 'Converted to Member').length}
            tone="positive"
            icon={<UserCheck className="w-4 h-4" />}
          />
        </StaggerItem>
      </StaggerGrid>

      {sorted.length === 0 ? (
        <EmptyState
          title="No new converts registered"
          description="Record new converts to launch their 12-week weekly follow-up schedule and assign a shepherding leader."
        />
      ) : viewMode === 'cards' ? (
        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sorted.map((c) => {
            const topColor =
              c.status === 'Converted to Member'
                ? 'from-emerald-500 to-teal-400'
                : c.status === 'Active Follow-up'
                  ? 'from-teal-500 to-cyan-400'
                  : 'from-slate-500 to-slate-400';
            const initials = c.fullName
              .split(/\s+/)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase() || '')
              .join('');
            return (
              <StaggerItem key={c.id}>
                <div className="surface-card surface-card-hover overflow-hidden flex flex-col justify-between h-full">
                  <div>
                    <div className={`h-1 w-full bg-gradient-to-r ${topColor}`} />
                    <div className="p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-teal-600 to-cyan-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-950 dark:text-slate-50 truncate">
                              {c.fullName}
                            </h3>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {c.gender} · Converted <span className="tabular-nums">{c.conversionDate}</span>
                            </div>
                          </div>
                        </div>
                        <StatusText
                          label={c.status}
                          tone={
                            c.status === 'Converted to Member'
                              ? 'positive'
                              : c.status === 'Active Follow-up'
                                ? 'info'
                                : 'neutral'
                          }
                        />
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                          <span className="font-mono text-slate-800 dark:text-slate-200">{c.phone}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400 shrink-0" />
                          <span className="truncate">{c.conversionPlace || 'Assembly Service'}</span>
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Leader:{' '}
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {c.followUpLeader || 'Unassigned'}
                          </span>
                          {c.shepherdingGroup ? ` · ${c.shepherdingGroup}` : ''}
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-900/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      12-Week Care Plan
                    </span>
                    <button
                      type="button"
                      onClick={() => openCarePlan(c)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      <ClipboardList className="w-3.5 h-3.5" />
                      Open Care Plan
                    </button>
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
                  <th className="py-3 px-4">Convert Name</th>
                  <th className="py-3 px-4">Conversion Date &amp; Place</th>
                  <th className="py-3 px-4">Follow-up Leader / Cell</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sorted.map((c) => (
                  <tr key={c.id} className="hover:bg-teal-50/35 dark:hover:bg-teal-500/8 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-950 dark:text-slate-100">{c.fullName}</div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{c.phone}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900 dark:text-slate-200 tabular-nums">{c.conversionDate}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{c.conversionPlace || '—'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900 dark:text-slate-200">{c.followUpLeader || 'Unassigned'}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{c.shepherdingGroup || '—'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusText
                        label={c.status}
                        tone={
                          c.status === 'Converted to Member'
                            ? 'positive'
                            : c.status === 'Active Follow-up'
                              ? 'info'
                              : 'neutral'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openCarePlan(c)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                      >
                        <ClipboardList className="w-3.5 h-3.5" />
                        12-Week Care Plan
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Register Convert Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Register New Convert"
        subtitle="Capture conversion details and assign a follow-up leader."
      >
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Full Name *</label>
              <input
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                className={inputClass}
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
              <label className={labelClass}>Phone *</label>
              <input
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Conversion Date *</label>
              <DatePicker
                required
                value={form.conversionDate}
                onChange={(val) => setForm({ ...form, conversionDate: val })}
                placeholder="Select conversion date"
              />
            </div>
            <div>
              <label className={labelClass}>Place / Event of Conversion</label>
              <input
                value={form.conversionPlace}
                onChange={(e) => setForm({ ...form, conversionPlace: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Assigned Follow-up Leader</label>
              <input
                value={form.followUpLeader}
                onChange={(e) => setForm({ ...form, followUpLeader: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Shepherding Group</label>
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
              <label className={labelClass}>Residential Address</label>
              <input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Saving...' : 'Save Convert'}
            </button>
          </div>
        </form>
      </Modal>

      {/* 12-Week Follow-up Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.fullName} — 3-Month Follow-up Care` : ''}
        subtitle={
          selected
            ? `Converted ${selected.conversionDate} · Leader: ${selected.followUpLeader || 'Unassigned'}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {selected && (
          <div className="space-y-6">
            {/* 12-Week Progress Strip */}
            <div>
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                12-Week Discipleship Milestones ({new Set(followUps.map((f) => f.weekNumber)).size}/12 weeks logged)
              </div>
              <div className="grid grid-cols-6 sm:grid-cols-12 gap-1.5">
                {Array.from({ length: 12 }, (_, idx) => {
                  const wk = idx + 1;
                  const done = followUps.some((f) => f.weekNumber === wk);
                  return (
                    <div
                      key={wk}
                      className={`py-1.5 text-center text-xs font-mono rounded-md border transition-colors ${
                        done
                          ? 'bg-teal-600 text-white border-teal-500'
                          : 'bg-slate-50 dark:bg-slate-800/70 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      W{wk}
                    </div>
                  );
                })}
              </div>
            </div>

            {selected.status !== 'Converted to Member' && canConvert && (
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="text-xs text-slate-700 dark:text-slate-300">
                  Ready for full church membership? This creates a linked member profile with a unique
                  membership number while preserving the convert record.
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handlePromoteToMember(selected)}
                  className={primaryBtnClass}
                >
                  <UserCheck className="w-4 h-4" />
                  Convert to Full Member
                </button>
              </div>
            )}

            {selected.status !== 'Converted to Member' && canCreate && (
              <form onSubmit={handleLogFollowUp} className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
                <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">Record Weekly Activity</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>Week (1–12)</label>
                    <input
                      type="number"
                      min={1}
                      max={12}
                      value={fuForm.weekNumber}
                      onChange={(e) => setFuForm({ ...fuForm, weekNumber: Number(e.target.value) })}
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Activity Type</label>
                    <select
                      value={fuForm.activityType}
                      onChange={(e) =>
                        setFuForm({
                          ...fuForm,
                          activityType: e.target.value as ConvertFollowUp['activityType'],
                        })
                      }
                      className={inputClass}
                    >
                      <option value="Phone Call">Phone Call</option>
                      <option value="Home Visit">Home Visit</option>
                      <option value="Church Attendance">Church Attendance</option>
                      <option value="Discipleship Class">Discipleship Class</option>
                      <option value="Message">Message</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Date</label>
                    <DatePicker
                      value={fuForm.activityDate}
                      onChange={(val) => setFuForm({ ...fuForm, activityDate: val })}
                      placeholder="Select activity date"
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Outcome *</label>
                  <input
                    required
                    value={fuForm.outcome}
                    onChange={(e) => setFuForm({ ...fuForm, outcome: e.target.value })}
                    placeholder="e.g., Attended Sunday service and completed Lesson 2"
                    className={inputClass}
                  />
                </div>
                <div className="flex justify-end">
                  <button type="submit" disabled={saving} className={secondaryBtnClass}>
                    Add Follow-up Log
                  </button>
                </div>
              </form>
            )}

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">Activity History</div>
              {loadingFu ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Loading activities...</p>
              ) : followUps.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No weekly follow-ups logged yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {followUps.map((f) => (
                    <div key={f.id} className="py-2 flex items-start justify-between gap-4">
                      <div>
                        <span className="font-mono font-semibold text-teal-700 dark:text-teal-400">
                          Week {f.weekNumber}
                        </span>{' '}
                        · <span className="font-medium text-slate-900 dark:text-slate-100">{f.activityType}</span> —{' '}
                        <span className="text-slate-700 dark:text-slate-300">{f.outcome}</span>
                      </div>
                      <span className="text-slate-500 dark:text-slate-400 whitespace-nowrap">{f.activityDate}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
