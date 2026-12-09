import React, { useMemo, useState } from 'react';
import {
  Send,
  Plus,
  Wrench,
  Printer,
  MessageSquare,
  Users,
  Wallet,
  Package,
  TrendingDown,
  MapPin,
  LayoutGrid,
  Table2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { hasPermission } from '../lib/permissions';
import {
  ASSET_CATEGORIES,
  DEFAULT_SHEPHERDING_GROUPS,
  SMS_TEMPLATES,
} from '../lib/constants';
import { calculateAssetBookValue, formatCurrency, todayIsoDate } from '../lib/utils';
import {
  addAssetMaintenance,
  createAsset,
  createSmsCampaign,
} from '../services/supabaseService';
import {
  AnimatedProgressBar,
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
import type { AssetMaintenance, ChurchAsset, SmsCampaign } from '../types';

export function SmsView() {
  const { profile, settings } = useAuth();
  const { smsCampaigns, members, visitors, converts } = useData();
  const canCreate = hasPermission(profile, 'sms', 'create');

  const currency = settings?.currency || 'GHS';
  const unitCost = settings?.smsCostPerUnit ?? 0.05;
  const groups = settings?.shepherdingGroups?.length
    ? settings.shepherdingGroups
    : DEFAULT_SHEPHERDING_GROUPS;

  const [composeOpen, setComposeOpen] = useState(false);
  const [confirmStep, setConfirmStep] = useState(false);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [form, setForm] = useState({
    title: '',
    templateType: 'Service Reminder' as SmsCampaign['templateType'],
    audienceType: 'All Members' as SmsCampaign['audienceType'],
    audienceFilter: '',
    messageBody: SMS_TEMPLATES['Service Reminder'],
    scheduledFor: '',
  });

  const recipients = useMemo(() => {
    const activeMembers = members.filter((m) => !m.archived && m.primaryPhone);
    if (form.audienceType === 'All Members') {
      return activeMembers.map((m) => ({ name: m.fullName, phone: m.primaryPhone }));
    }
    if (form.audienceType === 'Officers') {
      return activeMembers
        .filter((m) => m.officerClass !== 'Member')
        .map((m) => ({ name: m.fullName, phone: m.primaryPhone }));
    }
    if (form.audienceType === 'Shepherding Group') {
      return activeMembers
        .filter((m) => !form.audienceFilter || m.shepherdingGroup === form.audienceFilter)
        .map((m) => ({ name: m.fullName, phone: m.primaryPhone }));
    }
    if (form.audienceType === 'Visitors') {
      return visitors.filter((v) => v.phone).map((v) => ({ name: v.fullName, phone: v.phone }));
    }
    if (form.audienceType === 'New Converts') {
      return converts.filter((c) => c.phone).map((c) => ({ name: c.fullName, phone: c.phone }));
    }
    if (form.audienceType === 'Individual' && form.audienceFilter.trim()) {
      return [{ name: 'Direct Recipient', phone: form.audienceFilter.trim() }];
    }
    return [];
  }, [form.audienceType, form.audienceFilter, members, visitors, converts]);

  const smsPages = Math.max(1, Math.ceil(form.messageBody.length / 160));
  const estimatedCost = Number((recipients.length * smsPages * unitCost).toFixed(2));

  const handleConfirmSend = async () => {
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      const isScheduled = Boolean(form.scheduledFor);
      await createSmsCampaign(
        {
          title: form.title || `${form.templateType} — ${todayIsoDate()}`,
          templateType: form.templateType,
          audienceType: form.audienceType,
          audienceFilter: form.audienceFilter || undefined,
          messageBody: form.messageBody,
          recipientCount: recipients.length,
          deliveredCount: isScheduled ? 0 : recipients.length,
          failedCount: 0,
          estimatedCost,
          status: isScheduled ? 'Scheduled' : 'Sent',
          scheduledFor: form.scheduledFor || undefined,
          providerRef: `GATEWAY-${settings?.smsSenderId || 'COP-ZION'}-${Date.now().toString().slice(-6)}`,
        },
        profile
      );
      setBanner({
        type: 'success',
        message: isScheduled
          ? `Scheduled SMS campaign for ${recipients.length} recipients.`
          : `Logged & queued SMS campaign for ${recipients.length} recipients (${formatCurrency(estimatedCost, currency)}).`,
      });
      setComposeOpen(false);
      setConfirmStep(false);
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Unable to save campaign.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        accent="amber"
        icon={<MessageSquare className="w-5 h-5" />}
        title="Bulk SMS & Notifications"
        description="Targeted church announcements, birthday greetings, service reminders, cost estimation, and campaign delivery history."
        actions={
          canCreate ? (
            <button
              type="button"
              onClick={() => {
                setConfirmStep(false);
                setComposeOpen(true);
              }}
              className={primaryBtnClass}
            >
              <Send className="w-4 h-4" />
              New SMS Campaign
            </button>
          ) : undefined
        }
      />

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StaggerItem>
          <KpiTile
            label="Campaigns Logged"
            value={smsCampaigns.length}
            tone="warning"
            icon={<MessageSquare className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Total Recipients Reached"
            value={smsCampaigns.reduce((s, c) => s + (c.deliveredCount || 0), 0)}
            tone="positive"
            icon={<Users className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Cumulative SMS Spend"
            value={formatCurrency(
              smsCampaigns.reduce((s, c) => s + (c.estimatedCost || 0), 0),
              currency
            )}
            tone="primary"
            icon={<Wallet className="w-4 h-4" />}
          />
        </StaggerItem>
      </StaggerGrid>

      {smsCampaigns.length === 0 ? (
        <EmptyState
          title="No SMS campaigns sent yet"
          description="Compose announcements, service reminders, or birthday greetings with recipient preview and cost review."
        />
      ) : (
        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[...smsCampaigns]
            .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
            .map((c) => (
              <StaggerItem key={c.id} className="surface-card surface-card-hover overflow-hidden flex flex-col justify-between">
                <div>
                  <div
                    className={`h-1 w-full bg-gradient-to-r ${
                      c.status === 'Sent'
                        ? 'from-emerald-600 to-teal-500'
                        : c.status === 'Scheduled'
                          ? 'from-blue-600 to-indigo-500'
                          : 'from-amber-500 to-orange-400'
                    }`}
                  />
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-slate-950 dark:text-slate-100 truncate">{c.title}</h3>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                          {c.audienceType}
                          {c.audienceFilter ? ` · ${c.audienceFilter}` : ''} · {c.templateType}
                        </div>
                      </div>
                      <StatusText
                        label={c.status}
                        tone={c.status === 'Sent' ? 'positive' : c.status === 'Scheduled' ? 'info' : 'neutral'}
                      />
                    </div>
                    <p className="mt-3 text-xs text-slate-700 dark:text-slate-200 leading-relaxed bg-slate-50/90 dark:bg-slate-900/60 rounded-lg p-3 border border-slate-100 dark:border-slate-800">
                      {c.messageBody}
                    </p>
                  </div>
                </div>
                <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-600 dark:text-slate-300">
                    Delivered:{' '}
                    <strong className="font-mono tabular-nums text-slate-950 dark:text-slate-100">
                      {c.deliveredCount} / {c.recipientCount}
                    </strong>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-blue-900 dark:text-blue-300">
                    {formatCurrency(c.estimatedCost, currency)}
                  </span>
                </div>
              </StaggerItem>
            ))}
        </StaggerGrid>
      )}

      <Modal
        open={composeOpen}
        onClose={() => setComposeOpen(false)}
        title={confirmStep ? 'Review & Confirm Bulk SMS Send' : 'Compose Bulk SMS Campaign'}
        subtitle={`Sender ID: ${settings?.smsSenderId || 'COP-ZION'} · Rate: ${formatCurrency(unitCost, currency)} / SMS unit`}
      >
        {!confirmStep ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={labelClass}>Campaign Title *</label>
                <input
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="Sunday Service Reminder"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Message Template</label>
                <select
                  value={form.templateType}
                  onChange={(e) => {
                    const tpl = e.target.value as SmsCampaign['templateType'];
                    setForm({ ...form, templateType: tpl, messageBody: SMS_TEMPLATES[tpl] ?? '' });
                  }}
                  className={inputClass}
                >
                  {Object.keys(SMS_TEMPLATES).map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Audience Segment</label>
                <select
                  value={form.audienceType}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      audienceType: e.target.value as SmsCampaign['audienceType'],
                      audienceFilter: '',
                    })
                  }
                  className={inputClass}
                >
                  <option value="All Members">All Active Members</option>
                  <option value="Officers">Church Officers Only</option>
                  <option value="Shepherding Group">Selected Shepherding Group</option>
                  <option value="Visitors">Visitors</option>
                  <option value="New Converts">New Converts</option>
                  <option value="Individual">Individual Phone Number</option>
                </select>
              </div>
              {form.audienceType === 'Shepherding Group' && (
                <div>
                  <label className={labelClass}>Shepherding Group</label>
                  <select
                    value={form.audienceFilter}
                    onChange={(e) => setForm({ ...form, audienceFilter: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">All Groups</option>
                    {groups.map((g) => (
                      <option key={g} value={g}>
                        {g}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {form.audienceType === 'Individual' && (
                <div>
                  <label className={labelClass}>Phone Number</label>
                  <input
                    value={form.audienceFilter}
                    onChange={(e) => setForm({ ...form, audienceFilter: e.target.value })}
                    placeholder="+233240000000"
                    className={inputClass}
                  />
                </div>
              )}
              <div>
                <label className={labelClass}>Schedule Date/Time (Optional)</label>
                <DatePicker
                  includeTime
                  value={form.scheduledFor}
                  onChange={(val) => setForm({ ...form, scheduledFor: val })}
                  placeholder="Send immediately (optional)"
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>
                Message Body ({form.messageBody.length} chars · {smsPages} SMS page{smsPages > 1 ? 's' : ''})
              </label>
              <textarea
                rows={4}
                maxLength={640}
                value={form.messageBody}
                onChange={(e) => setForm({ ...form, messageBody: e.target.value })}
                className={inputClass}
              />
            </div>
            <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg px-4 py-3 text-xs text-slate-700 dark:text-slate-300 flex items-center justify-between">
              <span>
                Matched Recipients: <strong className="font-mono text-slate-950 dark:text-slate-100">{recipients.length}</strong>
              </span>
              <span>
                Estimated Cost:{' '}
                <strong className="font-mono text-slate-950 dark:text-slate-100">{formatCurrency(estimatedCost, currency)}</strong>
              </span>
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setComposeOpen(false)} className={secondaryBtnClass}>
                Cancel
              </button>
              <button
                type="button"
                disabled={recipients.length === 0 || form.messageBody.trim().length < 2}
                onClick={() => setConfirmStep(true)}
                className={primaryBtnClass}
              >
                Review Before Sending
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 rounded-lg p-4 text-sm space-y-2">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Audience:</span>{' '}
                <strong className="text-slate-950 dark:text-slate-100">
                  {form.audienceType} ({recipients.length} recipients)
                </strong>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Estimated Cost:</span>{' '}
                <strong className="font-mono text-slate-950 dark:text-slate-100">
                  {formatCurrency(estimatedCost, currency)}
                </strong>
              </div>
              <div className="pt-2 border-t border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200">{form.messageBody}</div>
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Recipient preview:{' '}
              {recipients
                .slice(0, 6)
                .map((r) => `${r.name} (${r.phone})`)
                .join(', ')}
              {recipients.length > 6 ? ` +${recipients.length - 6} more` : ''}
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button type="button" onClick={() => setConfirmStep(false)} className={secondaryBtnClass}>
                Back to Edit
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleConfirmSend}
                className={primaryBtnClass}
              >
                {saving ? 'Dispatching...' : 'Confirm & Dispatch Campaign'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

export function AssetsView() {
  const { profile, settings } = useAuth();
  const { assets, assetMaintenance } = useData();
  const canManage = hasPermission(profile, 'assets', 'create');
  const currency = settings?.currency || 'GHS';

  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [createOpen, setCreateOpen] = useState(false);
  const [maintAsset, setMaintAsset] = useState<ChurchAsset | null>(null);
  const [categoryFilter, setCategoryFilter] = useState('');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [form, setForm] = useState({
    name: '',
    category: ASSET_CATEGORIES[0],
    description: '',
    purchaseDate: todayIsoDate(),
    purchaseValue: '',
    usefulLifeYears: '5',
    salvageValue: '0',
    location: 'Main Sanctuary',
    condition: 'Excellent' as ChurchAsset['condition'],
    responsibleOfficer: '',
    warrantyExpiry: '',
    documentRef: '',
  });

  const [maintForm, setMaintForm] = useState({
    maintenanceDate: todayIsoDate(),
    maintenanceType: 'Routine Service' as AssetMaintenance['maintenanceType'],
    vendorOrTechnician: '',
    cost: '0',
    status: 'Completed' as AssetMaintenance['status'],
    notes: '',
  });

  const visibleAssets = useMemo(
    () =>
      assets
        .filter((a) => !a.archived)
        .filter((a) => (!categoryFilter ? true : a.category === categoryFilter)),
    [assets, categoryFilter]
  );

  const totals = useMemo(() => {
    let original = 0;
    let book = 0;
    visibleAssets.forEach((a) => {
      original += Number(a.purchaseValue) || 0;
      book += calculateAssetBookValue(a).bookValue;
    });
    const maintenanceTotal = assetMaintenance.reduce((s, m) => s + (Number(m.cost) || 0), 0);
    return { original, book, maintenanceTotal };
  }, [visibleAssets, assetMaintenance]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      await createAsset(
        {
          ...form,
          purchaseValue: Number(form.purchaseValue),
          usefulLifeYears: Number(form.usefulLifeYears),
          salvageValue: Number(form.salvageValue),
        },
        profile
      );
      setBanner({ type: 'success', message: `Registered church asset "${form.name}".` });
      setCreateOpen(false);
      setForm({ ...form, name: '', description: '', purchaseValue: '' });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Unable to save asset.' });
    } finally {
      setSaving(false);
    }
  };

  const handleLogMaintenance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !maintAsset) return;
    setSaving(true);
    setBanner(null);
    try {
      await addAssetMaintenance(
        maintAsset,
        {
          ...maintForm,
          cost: Number(maintForm.cost),
        },
        profile
      );
      setBanner({ type: 'success', message: `Logged maintenance record for ${maintAsset.assetCode}.` });
      setMaintAsset(null);
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Failed to log maintenance.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        accent="amber"
        icon={<Package className="w-5 h-5" />}
        title="Equipment & Asset Management"
        description="Church property register with unique asset codes, straight-line depreciation, book value, and maintenance history."
        actions={
          <>
            <div className="flex items-center bg-slate-100 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 p-1 rounded-lg text-xs">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md font-semibold transition-all cursor-pointer ${
                  viewMode === 'cards'
                    ? 'bg-amber-600 text-white shadow-xs'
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
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                <Table2 className="w-3.5 h-3.5" />
                Table
              </button>
            </div>
            <button type="button" onClick={() => window.print()} className={secondaryBtnClass}>
              <Printer className="w-4 h-4" />
              Print Register
            </button>
            {canManage && (
              <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Register Asset
              </button>
            )}
          </>
        }
      />

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <KpiTile
            label="Registered Assets"
            value={visibleAssets.length}
            tone="primary"
            icon={<Package className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Purchase Cost Total"
            value={formatCurrency(totals.original, currency)}
            tone="violet"
            icon={<Wallet className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Current Net Book Value"
            value={formatCurrency(totals.book, currency)}
            tone="positive"
            icon={<TrendingDown className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Maintenance & Repairs Spend"
            value={formatCurrency(totals.maintenanceTotal, currency)}
            tone="warning"
            icon={<Wrench className="w-4 h-4" />}
          />
        </StaggerItem>
      </StaggerGrid>

      <div className="flex items-center gap-3">
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3.5 py-2 text-sm bg-white dark:bg-[#0e172a] border border-slate-300/90 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg shadow-2xs"
        >
          <option value="">All Asset Categories</option>
          {ASSET_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      {visibleAssets.length === 0 ? (
        <EmptyState
          title="No equipment or assets registered"
          description="Register chairs, speakers, microphones, instruments, media equipment, and track warranties and repairs."
        />
      ) : viewMode === 'cards' ? (
        <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {visibleAssets.map((a) => {
            const dep = calculateAssetBookValue(a);
            const valueRatio =
              a.purchaseValue > 0 ? Math.max(0, Math.min(100, Math.round((dep.bookValue / a.purchaseValue) * 100))) : 100;
            const condBar =
              a.condition === 'Excellent' || a.condition === 'Good'
                ? 'from-emerald-600 to-teal-500'
                : a.condition === 'Needs Repair'
                  ? 'from-amber-500 to-orange-500'
                  : 'from-rose-600 to-red-500';
            return (
              <StaggerItem key={a.id} className="surface-card surface-card-hover overflow-hidden flex flex-col justify-between">
                <div>
                  <div className={`h-1 w-full bg-gradient-to-r ${condBar}`} />
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono text-xs font-semibold text-amber-800 dark:text-amber-300">{a.assetCode}</div>
                        <h3 className="mt-1 text-sm font-bold text-slate-950 dark:text-slate-100 truncate">{a.name}</h3>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{a.category}</div>
                      </div>
                      <StatusText
                        label={a.condition}
                        tone={
                          a.condition === 'Excellent' || a.condition === 'Good'
                            ? 'positive'
                            : a.condition === 'Needs Repair'
                              ? 'warning'
                              : 'danger'
                        }
                      />
                    </div>

                    <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="truncate">{a.location}</span>
                      </div>
                      <div>
                        Custodian: <span className="font-medium text-slate-900 dark:text-slate-100">{a.responsibleOfficer || 'Unassigned'}</span> ·{' '}
                        <span className="tabular-nums">{a.purchaseDate}</span>
                      </div>
                      <div className="pt-2">
                        <div className="flex items-baseline justify-between text-xs mb-1">
                          <span className="text-slate-500 dark:text-slate-400">Net Book Value ({valueRatio}%)</span>
                          <span className="font-mono font-bold tabular-nums text-emerald-800 dark:text-emerald-400">
                            {formatCurrency(dep.bookValue, currency)}
                          </span>
                        </div>
                        <AnimatedProgressBar
                          percent={valueRatio}
                          barClass="bg-gradient-to-r from-emerald-500 to-teal-400"
                        />
                        <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                          Original Cost: {formatCurrency(a.purchaseValue, currency)}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">{a.usefulLifeYears} yr life</span>
                  {canManage && (
                    <button
                      type="button"
                      onClick={() => setMaintAsset(a)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 dark:text-blue-300 hover:underline cursor-pointer"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      Log Repair
                    </button>
                  )}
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
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Asset Code</th>
                  <th className="py-3 px-4">Equipment &amp; Location</th>
                  <th className="py-3 px-4">Custodian</th>
                  <th className="py-3 px-4 text-right">Purchase / Book Value</th>
                  <th className="py-3 px-4">Condition</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {visibleAssets.map((a) => {
                  const dep = calculateAssetBookValue(a);
                  return (
                    <tr key={a.id} className="hover:bg-amber-50/35 dark:hover:bg-amber-950/20 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-amber-800 dark:text-amber-300 font-semibold whitespace-nowrap">
                        {a.assetCode}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-semibold text-slate-950 dark:text-slate-100">{a.name}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {a.category} · {a.location}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-700 dark:text-slate-300">
                        <div>{a.responsibleOfficer || 'Unassigned'}</div>
                        <div className="text-slate-500 dark:text-slate-400">Purchased {a.purchaseDate}</div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                        <div className="font-semibold text-emerald-800 dark:text-emerald-400">
                          {formatCurrency(dep.bookValue, currency)}
                        </div>
                        <div className="text-slate-500 dark:text-slate-400">
                          Cost: {formatCurrency(a.purchaseValue, currency)}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusText
                          label={a.condition}
                          tone={
                            a.condition === 'Excellent' || a.condition === 'Good'
                              ? 'positive'
                              : a.condition === 'Needs Repair'
                                ? 'warning'
                                : 'danger'
                          }
                        />
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => setMaintAsset(a)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-blue-800 dark:text-blue-300 hover:underline cursor-pointer"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            Log Repair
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

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Register Church Asset">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Asset / Equipment Name *</label>
              <input
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Category</label>
              <select
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className={inputClass}
              >
                {ASSET_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Location *</label>
              <input
                required
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Purchase Date *</label>
              <DatePicker
                required
                value={form.purchaseDate}
                onChange={(val) => setForm({ ...form, purchaseDate: val })}
                placeholder="Select purchase date"
              />
            </div>
            <div>
              <label className={labelClass}>Purchase Value ({currency}) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={form.purchaseValue}
                onChange={(e) => setForm({ ...form, purchaseValue: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Useful Life (Years)</label>
              <input
                type="number"
                min="1"
                max="50"
                value={form.usefulLifeYears}
                onChange={(e) => setForm({ ...form, usefulLifeYears: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Salvage Value ({currency})</label>
              <input
                type="number"
                min="0"
                value={form.salvageValue}
                onChange={(e) => setForm({ ...form, salvageValue: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Condition</label>
              <select
                value={form.condition}
                onChange={(e) =>
                  setForm({ ...form, condition: e.target.value as ChurchAsset['condition'] })
                }
                className={inputClass}
              >
                <option value="Excellent">Excellent</option>
                <option value="Good">Good</option>
                <option value="Fair">Fair</option>
                <option value="Needs Repair">Needs Repair</option>
                <option value="Disposed">Disposed</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Responsible Officer</label>
              <input
                value={form.responsibleOfficer}
                onChange={(e) => setForm({ ...form, responsibleOfficer: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Saving...' : 'Save Asset'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(maintAsset)}
        onClose={() => setMaintAsset(null)}
        title={`Log Maintenance — ${maintAsset?.assetCode || ''}`}
        subtitle={maintAsset?.name}
      >
        <form onSubmit={handleLogMaintenance} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Date *</label>
              <DatePicker
                required
                value={maintForm.maintenanceDate}
                onChange={(val) => setMaintForm({ ...maintForm, maintenanceDate: val })}
                placeholder="Select maintenance date"
              />
            </div>
            <div>
              <label className={labelClass}>Maintenance Type</label>
              <select
                value={maintForm.maintenanceType}
                onChange={(e) =>
                  setMaintForm({
                    ...maintForm,
                    maintenanceType: e.target.value as AssetMaintenance['maintenanceType'],
                  })
                }
                className={inputClass}
              >
                <option value="Routine Service">Routine Service</option>
                <option value="Repair">Repair</option>
                <option value="Inspection">Inspection</option>
                <option value="Upgrade">Upgrade</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Technician / Vendor</label>
              <input
                value={maintForm.vendorOrTechnician}
                onChange={(e) => setMaintForm({ ...maintForm, vendorOrTechnician: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Service Cost ({currency})</label>
              <input
                type="number"
                step="0.01"
                min="0"
                value={maintForm.cost}
                onChange={(e) => setMaintForm({ ...maintForm, cost: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Notes</label>
            <textarea
              rows={2}
              value={maintForm.notes}
              onChange={(e) => setMaintForm({ ...maintForm, notes: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setMaintAsset(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              Save Maintenance Record
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
