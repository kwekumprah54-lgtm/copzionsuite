import React, { useMemo, useState } from 'react';
import {
  Plus,
  UserCheck,
  PhoneCall,
  UserPlus,
  LayoutGrid,
  Table2,
  Calendar,
  Phone,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { hasPermission } from '../lib/permissions';
import { DEFAULT_SERVICE_CATEGORIES } from '../lib/constants';
import { formatShortMemberId, todayIsoDate } from '../lib/utils';
import {
  addVisitorFollowUp,
  convertVisitorToMember,
  createVisitor,
  getVisitorFollowUps,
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
import type { Visitor, VisitorFollowUp } from '../types';

export function VisitorsView() {
  const { profile, settings } = useAuth();
  const { visitors } = useData();

  const canCreate = hasPermission(profile, 'visitors', 'create');
  const canConvert = hasPermission(profile, 'members', 'create');

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [createOpen, setCreateOpen] = useState(false);
  const [selected, setSelected] = useState<Visitor | null>(null);
  const [followUps, setFollowUps] = useState<VisitorFollowUp[]>([]);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const services = settings?.serviceCategories?.length
    ? settings.serviceCategories
    : DEFAULT_SERVICE_CATEGORIES;

  const [form, setForm] = useState({
    fullName: '',
    gender: 'Male' as 'Male' | 'Female',
    phone: '',
    email: '',
    address: '',
    firstVisitDate: todayIsoDate(),
    serviceAttended: services[0],
    invitingMember: '',
    followUpLeader: '',
    notes: '',
  });

  const [fuForm, setFuForm] = useState({
    activityType: 'Phone Call' as VisitorFollowUp['activityType'],
    activityDate: todayIsoDate(),
    outcome: '',
    nextStatus: 'Contacted' as Visitor['followUpStatus'],
  });

  const sorted = useMemo(
    () => [...visitors].sort((a, b) => (b.lastVisitDate || '').localeCompare(a.lastVisitDate || '')),
    [visitors]
  );

  const openFollowUp = async (v: Visitor) => {
    setSelected(v);
    try {
      const list = await getVisitorFollowUps(v.id);
      setFollowUps(list);
    } catch {
      setFollowUps([]);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      await createVisitor(
        {
          ...form,
          lastVisitDate: form.firstVisitDate,
          visitCount: 1,
          followUpStatus: 'Pending',
        },
        profile
      );
      setBanner({ type: 'success', message: `Recorded visitor ${form.fullName}.` });
      setCreateOpen(false);
      setForm({
        fullName: '',
        gender: 'Male',
        phone: '',
        email: '',
        address: '',
        firstVisitDate: todayIsoDate(),
        serviceAttended: services[0],
        invitingMember: '',
        followUpLeader: '',
        notes: '',
      });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Unable to save visitor.' });
    } finally {
      setSaving(false);
    }
  };

  const handleLogFollowUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !selected) return;
    setSaving(true);
    try {
      await addVisitorFollowUp(
        selected,
        {
          activityType: fuForm.activityType,
          activityDate: fuForm.activityDate,
          outcome: fuForm.outcome,
        },
        fuForm.nextStatus,
        profile
      );
      const list = await getVisitorFollowUps(selected.id);
      setFollowUps(list);
      setFuForm({ ...fuForm, outcome: '' });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Failed to log activity.' });
    } finally {
      setSaving(false);
    }
  };

  const handleConvert = async (v: Visitor) => {
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await convertVisitorToMember(v, profile);
      setBanner({
        type: 'success',
        message: `Visitor ${v.fullName} converted to Full Member (${formatShortMemberId(res.membershipNumber)}). Original visit history preserved.`,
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
        accent="cobalt"
        icon={<UserPlus className="w-5 h-5" />}
        title="Visitors Management"
        description="Track first-time and repeat church visitors, follow-up calls, home visits, and conversion to membership."
        actions={
          <div className="flex items-center gap-2.5">
            <div className="flex items-center bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 p-1 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-blue-600 text-white shadow-xs'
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
                    ? 'bg-blue-600 text-white shadow-xs'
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
                Log Visitor
              </button>
            )}
          </div>
        }
      />

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StaggerItem>
          <KpiTile
            label="Total Visitors"
            value={visitors.length}
            tone="primary"
            icon={<UserPlus className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Pending / Active Follow-up"
            value={visitors.filter((v) => v.followUpStatus === 'Pending' || v.followUpStatus === 'Contacted').length}
            tone="warning"
            icon={<PhoneCall className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Converted to Members"
            value={visitors.filter((v) => v.followUpStatus === 'Converted to Member').length}
            tone="positive"
            icon={<UserCheck className="w-4 h-4" />}
          />
        </StaggerItem>
      </StaggerGrid>

      {sorted.length === 0 ? (
        <EmptyState
          title="No visitors logged yet"
          description="Capture visitor contact details, service attended, inviting member, and assign follow-up care."
        />
      ) : viewMode === 'cards' ? (
        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sorted.map((v) => {
            const topColor =
              v.followUpStatus === 'Converted to Member'
                ? 'from-emerald-500 to-teal-400'
                : v.followUpStatus === 'Pending'
                  ? 'from-amber-500 to-orange-400'
                  : 'from-blue-600 to-indigo-500';
            const initials = v.fullName
              .split(/\s+/)
              .slice(0, 2)
              .map((p) => p[0]?.toUpperCase() || '')
              .join('');
            return (
              <StaggerItem key={v.id}>
                <div className="surface-card surface-card-hover overflow-hidden flex flex-col justify-between h-full">
                  <div>
                    <div className={`h-1 w-full bg-gradient-to-r ${topColor}`} />
                    <div className="p-5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {initials}
                          </div>
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold text-slate-950 dark:text-slate-50 truncate">
                              {v.fullName}
                            </h3>
                            <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                              {v.visitCount} visit{v.visitCount === 1 ? '' : 's'} · {v.gender}
                            </div>
                          </div>
                        </div>
                        <StatusText
                          label={v.followUpStatus}
                          tone={
                            v.followUpStatus === 'Converted to Member'
                              ? 'positive'
                              : v.followUpStatus === 'Pending'
                                ? 'warning'
                                : 'info'
                          }
                        />
                      </div>

                      <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                        <div className="flex items-center gap-2">
                          <Phone className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                          <span className="font-mono text-slate-800 dark:text-slate-200">{v.phone}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Calendar className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400 shrink-0" />
                          <span className="tabular-nums">
                            First: {v.firstVisitDate} · Last: {v.lastVisitDate}
                          </span>
                        </div>
                        <div className="text-slate-500 dark:text-slate-400 truncate">
                          {v.serviceAttended || 'Assembly Service'} · Invited by{' '}
                          <span className="font-medium text-slate-800 dark:text-slate-200">
                            {v.invitingMember || 'Walk-in'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-900/60 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Leader: {v.followUpLeader || 'Unassigned'}
                    </span>
                    <button
                      type="button"
                      onClick={() => openFollowUp(v)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <PhoneCall className="w-3.5 h-3.5" />
                      Follow-up / Convert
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
                  <th className="py-3 px-4">Visitor</th>
                  <th className="py-3 px-4">First / Last Visit</th>
                  <th className="py-3 px-4">Visits</th>
                  <th className="py-3 px-4">Service &amp; Inviter</th>
                  <th className="py-3 px-4">Follow-up Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {sorted.map((v) => (
                  <tr key={v.id} className="hover:bg-blue-50/35 dark:hover:bg-blue-500/8 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-950 dark:text-slate-100">{v.fullName}</div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{v.phone}</div>
                    </td>
                    <td className="py-3 px-4 text-xs tabular-nums text-slate-700 dark:text-slate-300">
                      <div>First: {v.firstVisitDate}</div>
                      <div className="text-slate-500 dark:text-slate-400">Last: {v.lastVisitDate}</div>
                    </td>
                    <td className="py-3 px-4 font-mono text-sm tabular-nums text-slate-900 dark:text-slate-100">
                      {v.visitCount}
                    </td>
                    <td className="py-3 px-4">
                      <div className="text-slate-900 dark:text-slate-200">{v.serviceAttended || '—'}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Invited by: {v.invitingMember || 'Walk-in'}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <StatusText
                        label={v.followUpStatus}
                        tone={
                          v.followUpStatus === 'Converted to Member'
                            ? 'positive'
                            : v.followUpStatus === 'Pending'
                              ? 'warning'
                              : 'info'
                        }
                      />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openFollowUp(v)}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                      >
                        <PhoneCall className="w-3.5 h-3.5" />
                        Follow-up / Convert
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Record New Visitor">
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
              <label className={labelClass}>Visit Date *</label>
              <DatePicker
                required
                value={form.firstVisitDate}
                onChange={(val) => setForm({ ...form, firstVisitDate: val })}
                placeholder="Select visit date"
              />
            </div>
            <div>
              <label className={labelClass}>Service Attended</label>
              <select
                value={form.serviceAttended}
                onChange={(e) => setForm({ ...form, serviceAttended: e.target.value })}
                className={inputClass}
              >
                {services.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Inviting Member</label>
              <input
                value={form.invitingMember}
                onChange={(e) => setForm({ ...form, invitingMember: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Follow-up Leader</label>
              <input
                value={form.followUpLeader}
                onChange={(e) => setForm({ ...form, followUpLeader: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Address</label>
              <input
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Saving...' : 'Save Visitor'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected ? `${selected.fullName} — Visitor Follow-up` : ''}
        subtitle={selected ? `Visits: ${selected.visitCount} · Phone: ${selected.phone}` : undefined}
      >
        {selected && (
          <div className="space-y-5">
            {selected.followUpStatus !== 'Converted to Member' && canConvert && (
              <div className="bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 rounded-xl p-4 flex items-center justify-between gap-4">
                <span className="text-xs text-slate-700 dark:text-slate-300">
                  Link this visitor directly to a new Full Member record without duplicating identity.
                </span>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleConvert(selected)}
                  className={primaryBtnClass}
                >
                  <UserCheck className="w-4 h-4" />
                  Convert to Member
                </button>
              </div>
            )}

            {selected.followUpStatus !== 'Converted to Member' && canCreate && (
              <form onSubmit={handleLogFollowUp} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className={labelClass}>Activity</label>
                    <select
                      value={fuForm.activityType}
                      onChange={(e) =>
                        setFuForm({
                          ...fuForm,
                          activityType: e.target.value as VisitorFollowUp['activityType'],
                        })
                      }
                      className={inputClass}
                    >
                      <option value="Phone Call">Phone Call</option>
                      <option value="Home Visit">Home Visit</option>
                      <option value="Repeat Service Visit">Repeat Service Visit (+1 visit)</option>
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
                  <div>
                    <label className={labelClass}>Updated Status</label>
                    <select
                      value={fuForm.nextStatus}
                      onChange={(e) =>
                        setFuForm({
                          ...fuForm,
                          nextStatus: e.target.value as Visitor['followUpStatus'],
                        })
                      }
                      className={inputClass}
                    >
                      <option value="Pending">Pending</option>
                      <option value="Contacted">Contacted</option>
                      <option value="Visited">Visited</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Outcome / Notes *</label>
                  <input
                    required
                    value={fuForm.outcome}
                    onChange={(e) => setFuForm({ ...fuForm, outcome: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div className="flex justify-end">
                  <button type="submit" disabled={saving} className={secondaryBtnClass}>
                    Save Activity
                  </button>
                </div>
              </form>
            )}

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Follow-up History
              </div>
              {followUps.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No follow-up entries yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                  {followUps.map((f) => (
                    <div key={f.id} className="py-2 flex items-start justify-between gap-4">
                      <div>
                        <span className="font-medium text-slate-900 dark:text-slate-100">{f.activityType}:</span>{' '}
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
