import React, { useMemo, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import {
  Database,
  Info,
  Calendar,
  Printer,
  LayoutDashboard,
  Users,
  Droplets,
  HeartHandshake,
  Landmark,
  Baby,
  Cake,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { useTheme } from '../context/ThemeContext';
import { hasPermission } from '../lib/permissions';
import { calculateAge, formatCurrency, formatShortMemberId, isBirthdayToday } from '../lib/utils';
import { seedSampleAssemblyData } from '../services/supabaseService';
import {
  AnimatedValue,
  Banner,
  KpiTile,
  Modal,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  SectionCard,
  StaggerGrid,
  StaggerItem,
  StatusText,
} from '../components/ui/Primitives';
import type { ModuleKey } from '../types';

export function DashboardView({ onNavigate }: { onNavigate: (m: ModuleKey) => void }) {
  const { profile, settings } = useAuth();
  const { isDark } = useTheme();
  const {
    members,
    childrenList,
    converts,
    visitors,
    attendanceSessions,
    transactions,
    paymentVouchers,
    loadingData,
  } = useData();

  const [periodFilter, setPeriodFilter] = useState<'all' | '30d' | '90d' | 'ytd'>('all');
  const [showDefinitions, setShowDefinitions] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const currency = settings?.currency || 'GHS';
  const canSeeFinance = hasPermission(profile, 'finance', 'view');
  const canSeeChildren = hasPermission(profile, 'children', 'view');

  const chartGridStroke = isDark ? 'rgba(148, 163, 184, 0.14)' : '#e2e8f0';
  const chartAxisTick = isDark ? '#94a3b8' : '#475569';
  const chartTooltipStyle: React.CSSProperties = isDark
    ? {
        backgroundColor: 'rgba(15, 23, 42, 0.96)',
        border: '1px solid rgba(148, 163, 184, 0.25)',
        borderRadius: '0.75rem',
        color: '#f8fafc',
        fontSize: '12px',
      }
    : {
        backgroundColor: 'rgba(255, 255, 255, 0.96)',
        border: '1px solid #cbd5e1',
        borderRadius: '0.75rem',
        color: '#0f172a',
        fontSize: '12px',
      };

  const cutoffIso = useMemo(() => {
    const now = new Date();
    if (periodFilter === '30d') {
      return new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
    }
    if (periodFilter === '90d') {
      return new Date(now.getTime() - 90 * 86400000).toISOString().slice(0, 10);
    }
    if (periodFilter === 'ytd') {
      return `${now.getFullYear()}-01-01`;
    }
    return '';
  }, [periodFilter]);

  const stats = useMemo(() => {
    const activeNonArchived = members.filter((m) => !m.archived);
    const totalAdults = activeNonArchived.length;
    const maleAdults = activeNonArchived.filter((m) => m.gender === 'Male').length;
    const femaleAdults = activeNonArchived.filter((m) => m.gender === 'Female').length;
    const activeMembers = activeNonArchived.filter((m) => m.membershipStatus === 'Active').length;
    const waterBaptised = activeNonArchived.filter((m) => m.waterBaptised).length;
    const retiredOfficers = activeNonArchived.filter((m) => m.officerClass === 'Retired Officer').length;

    const officersByClass = {
      Pastor: activeNonArchived.filter((m) => m.officerClass === 'Pastor').length,
      "Pastor's Wife": activeNonArchived.filter((m) => m.officerClass === "Pastor's Wife").length,
      Elder: activeNonArchived.filter((m) => m.officerClass === 'Elder').length,
      Deacon: activeNonArchived.filter((m) => m.officerClass === 'Deacon').length,
      Deaconess: activeNonArchived.filter((m) => m.officerClass === 'Deaconess').length,
      'Retired Officer': retiredOfficers,
    };

    let band13_19 = 0;
    let band20_35 = 0;
    let bandAbove35 = 0;
    activeNonArchived.forEach((m) => {
      const age = calculateAge(m.dateOfBirth);
      if (age === null) return;
      if (age >= 13 && age <= 19) band13_19++;
      else if (age >= 20 && age <= 35) band20_35++;
      else if (age > 35) bandAbove35++;
    });

    const activeKids = childrenList.filter((c) => !c.archived);
    const totalChildren = activeKids.length;
    const maleChildren = activeKids.filter((c) => c.gender === 'Male').length;
    const femaleChildren = activeKids.filter((c) => c.gender === 'Female').length;
    let child0_6 = 0;
    let child7_9 = 0;
    let child10_12 = 0;
    activeKids.forEach((c) => {
      const age = calculateAge(c.dateOfBirth);
      if (age !== null) {
        if (age <= 6) child0_6++;
        else if (age <= 9) child7_9++;
        else child10_12++;
      } else if (c.classDepartment === 'Nursery (0-6)') child0_6++;
      else if (c.classDepartment === 'Beginners (7-9)') child7_9++;
      else child10_12++;
    });

    const sevenDaysAgo = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);
    const monthPrefix = new Date().toISOString().slice(0, 7);

    const visitorsThisWeek = visitors.filter((v) => (v.lastVisitDate || '') >= sevenDaysAgo).length;
    const convertsThisWeek = converts.filter((c) => (c.conversionDate || '') >= sevenDaysAgo).length;
    const convertsThisMonth = converts.filter((c) => (c.conversionDate || '').startsWith(monthPrefix)).length;

    const birthdaysToday = activeNonArchived.filter((m) => isBirthdayToday(m.dateOfBirth));
    const recentMembers = [...activeNonArchived]
      .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
      .slice(0, 5);

    const postedIncome = transactions
      .filter((t) => t.status === 'Posted' && (!cutoffIso || t.transactionDate >= cutoffIso))
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const postedExpense = paymentVouchers
      .filter((v) => v.status === 'posted' && (!cutoffIso || v.voucherDate >= cutoffIso))
      .reduce((sum, v) => sum + (Number(v.amount) || 0), 0);

    const pendingVouchers = paymentVouchers.filter((v) => v.status === 'submitted').length;

    const attendanceSeries = [...attendanceSessions]
      .filter((s) => !cutoffIso || s.sessionDate >= cutoffIso)
      .sort((a, b) => a.sessionDate.localeCompare(b.sessionDate))
      .slice(-8)
      .map((s) => ({
        date: s.sessionDate.slice(5),
        present: s.presentCount || 0,
        title: s.title,
      }));

    // Group income by category for chart
    const incomeByCatMap: Record<string, number> = {};
    transactions
      .filter((t) => t.status === 'Posted' && (!cutoffIso || t.transactionDate >= cutoffIso))
      .forEach((t) => {
        incomeByCatMap[t.category] = (incomeByCatMap[t.category] || 0) + (Number(t.amount) || 0);
      });
    const financeSeries = Object.entries(incomeByCatMap)
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 6);

    return {
      totalAdults,
      maleAdults,
      femaleAdults,
      activeMembers,
      waterBaptised,
      retiredOfficers,
      officersByClass,
      band13_19,
      band20_35,
      bandAbove35,
      totalChildren,
      maleChildren,
      femaleChildren,
      child0_6,
      child7_9,
      child10_12,
      visitorsThisWeek,
      convertsThisWeek,
      convertsThisMonth,
      birthdaysToday,
      recentMembers,
      postedIncome,
      postedExpense,
      pendingVouchers,
      attendanceSeries,
      financeSeries,
    };
  }, [members, childrenList, converts, visitors, attendanceSessions, transactions, paymentVouchers, cutoffIso]);

  const handleSeedSample = async () => {
    if (!profile) return;
    setSeeding(true);
    setBanner(null);
    try {
      await seedSampleAssemblyData(profile);
      setBanner({
        type: 'success',
        message: 'Sample COP Zion Assembly records created across Members, Children, Converts, Visitors, Baptism, Finance, and Assets.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to seed sample records.',
      });
    } finally {
      setSeeding(false);
    }
  };

  const ageBandData = [
    { name: '13–19 yrs', count: stats.band13_19 },
    { name: '20–35 yrs', count: stats.band20_35 },
    { name: 'Above 35', count: stats.bandAbove35 },
  ];

  const genderPie = [
    { name: 'Male', value: stats.maleAdults },
    { name: 'Female', value: stats.femaleAdults },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        accent="navy"
        icon={<LayoutDashboard className="w-5 h-5" />}
        title="Executive Assembly Dashboard"
        description="Live statistics computed exclusively from authorized Supabase assembly records."
        actions={
          <>
            <div className="flex items-center bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/80 p-1 rounded-lg text-xs">
              {(
                [
                  { k: 'all', label: 'All Time' },
                  { k: '30d', label: '30 Days' },
                  { k: '90d', label: '90 Days' },
                  { k: 'ytd', label: 'Year to Date' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.k}
                  type="button"
                  onClick={() => setPeriodFilter(opt.k)}
                  className={`px-2.5 py-1.5 rounded-md font-semibold transition-all cursor-pointer whitespace-nowrap ${
                    periodFilter === opt.k
                      ? 'bg-blue-600 text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setShowDefinitions(true)}
              className={secondaryBtnClass}
            >
              <Info className="w-4 h-4 text-blue-600 dark:text-sky-400" />
              Metric Definitions
            </button>
            <button type="button" onClick={() => window.print()} className={secondaryBtnClass}>
              <Printer className="w-4 h-4 text-slate-600 dark:text-slate-300" />
              Print Summary
            </button>
          </>
        }
      />

      {banner && (
        <Banner
          type={banner.type}
          message={banner.message}
          onDismiss={() => setBanner(null)}
        />
      )}

      {!loadingData && members.length === 0 && profile?.role === 'admin' && (
        <div className="rounded-2xl bg-gradient-to-r from-[#0b1f44] via-[#13326b] to-blue-800 text-white p-6 shadow-md border border-blue-400/20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-5">
          <div>
            <h2 className="text-lg font-bold text-white">
              Your Supabase assembly database is ready
            </h2>
            <p className="mt-1.5 text-sm text-blue-100/85 max-w-2xl leading-relaxed">
              Begin registering live members directly, or populate starter COP Zion Assembly records
              into your database to evaluate every dashboard metric, chart, and workflow immediately.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-white/12 hover:bg-white/20 border border-white/20 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              Register First Member
            </button>
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedSample}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-[#0b1f44] bg-white hover:bg-blue-50 disabled:opacity-50 rounded-lg shadow-xs transition-colors whitespace-nowrap cursor-pointer"
            >
              <Database className="w-4 h-4 text-blue-700" />
              {seeding ? 'Populating Database...' : 'Load Sample Assembly Data'}
            </button>
          </div>
        </div>
      )}

      {/* Primary KPI Strip */}
      <section aria-label="Core Assembly Metrics">
        <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StaggerItem>
            <KpiTile
              label="Total Adult Members"
              value={stats.totalAdults}
              subtext={`${stats.maleAdults} Male · ${stats.femaleAdults} Female · ${stats.activeMembers} Active`}
              tone="primary"
              icon={<Users className="w-4 h-4" />}
            />
          </StaggerItem>
          <StaggerItem>
            <KpiTile
              label="Water-Baptised Adults"
              value={stats.waterBaptised}
              subtext={
                stats.totalAdults > 0
                  ? `${Math.round((stats.waterBaptised / stats.totalAdults) * 100)}% of adult directory`
                  : '0% of adult directory'
              }
              tone="teal"
              icon={<Droplets className="w-4 h-4" />}
            />
          </StaggerItem>
          <StaggerItem>
            <KpiTile
              label="New Converts & Visitors"
              value={`${stats.convertsThisMonth} / ${stats.visitorsThisWeek}`}
              subtext={`${stats.convertsThisMonth} converts this month · ${stats.visitorsThisWeek} visitors (7d)`}
              tone="violet"
              icon={<HeartHandshake className="w-4 h-4" />}
            />
          </StaggerItem>
          <StaggerItem>
            {canSeeFinance ? (
              <KpiTile
                label="Posted Income vs Expenditure"
                value={formatCurrency(stats.postedIncome - stats.postedExpense, currency)}
                subtext={`In: ${formatCurrency(stats.postedIncome, currency)} · Out: ${formatCurrency(stats.postedExpense, currency)}`}
                tone={stats.postedIncome >= stats.postedExpense ? 'positive' : 'danger'}
                icon={<Landmark className="w-4 h-4" />}
              />
            ) : (
              <KpiTile
                label="Total Children Ministry"
                value={canSeeChildren ? stats.totalChildren : 'Restricted'}
                subtext={
                  canSeeChildren
                    ? `${stats.maleChildren} Male · ${stats.femaleChildren} Female`
                    : 'Authorized roles only'
                }
                tone="warning"
                icon={<Baby className="w-4 h-4" />}
              />
            )}
          </StaggerItem>
        </StaggerGrid>
      </section>

      {/* Officers Breakdown & Children Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard
          title="Officer Leadership Totals"
          subtitle="Active leadership classes across Zion Assembly"
          accent="cobalt"
          action={
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
            >
              View Directory
            </button>
          }
        >
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {Object.entries(stats.officersByClass).map(([cls, count], idx) => {
              const tints = [
                'bg-blue-50/80 text-blue-950 dark:bg-blue-500/12 dark:text-blue-200 border border-blue-200/50 dark:border-blue-500/20',
                'bg-indigo-50/80 text-indigo-950 dark:bg-indigo-500/12 dark:text-indigo-200 border border-indigo-200/50 dark:border-indigo-500/20',
                'bg-teal-50/80 text-teal-950 dark:bg-teal-500/12 dark:text-teal-200 border border-teal-200/50 dark:border-teal-500/20',
                'bg-violet-50/80 text-violet-950 dark:bg-violet-500/12 dark:text-violet-200 border border-violet-200/50 dark:border-violet-500/20',
                'bg-amber-50/80 text-amber-950 dark:bg-amber-500/12 dark:text-amber-200 border border-amber-200/50 dark:border-amber-500/20',
                'bg-slate-100/80 text-slate-900 dark:bg-slate-800/70 dark:text-slate-200 border border-slate-200/60 dark:border-slate-700/60',
              ];
              const tint = tints[idx % tints.length];
              return (
                <div key={cls} className={`rounded-xl p-3.5 transition-colors ${tint}`}>
                  <div className="text-xs font-medium opacity-80">{cls}</div>
                  <div className="mt-1.5 text-2xl font-bold tabular-nums">
                    <AnimatedValue value={count} />
                  </div>
                </div>
              );
            })}
          </div>
        </SectionCard>

        <SectionCard
          title="Children Ministry & Age Bands"
          subtitle="Department totals and pending voucher approvals"
          accent="violet"
          action={
            canSeeChildren ? (
              <button
                type="button"
                onClick={() => onNavigate('children')}
                className="text-xs font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
              >
                Open Children Register
              </button>
            ) : undefined
          }
        >
          {canSeeChildren ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div className="rounded-xl p-3.5 bg-violet-50/80 dark:bg-violet-500/12 border border-violet-200/50 dark:border-violet-500/20 text-violet-950 dark:text-violet-100">
                <div className="text-xs font-medium text-violet-700 dark:text-violet-300">Total Children</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums">
                  <AnimatedValue value={stats.totalChildren} />
                </div>
              </div>
              <div className="rounded-xl p-3.5 bg-sky-50/80 dark:bg-sky-500/12 border border-sky-200/50 dark:border-sky-500/20 text-sky-950 dark:text-sky-100">
                <div className="text-xs font-medium text-sky-700 dark:text-sky-300">Boys / Girls</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums">
                  {stats.maleChildren} / {stats.femaleChildren}
                </div>
              </div>
              <div className="rounded-xl p-3.5 bg-emerald-50/75 dark:bg-emerald-500/12 border border-emerald-200/50 dark:border-emerald-500/20 text-emerald-950 dark:text-emerald-100">
                <div className="text-xs font-medium text-emerald-700 dark:text-emerald-300">Ages 0–6 (Nursery)</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums">
                  <AnimatedValue value={stats.child0_6} />
                </div>
              </div>
              <div className="rounded-xl p-3.5 bg-teal-50/75 dark:bg-teal-500/12 border border-teal-200/50 dark:border-teal-500/20 text-teal-950 dark:text-teal-100">
                <div className="text-xs font-medium text-teal-700 dark:text-teal-300">Ages 7–9 (Beginners)</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums">
                  <AnimatedValue value={stats.child7_9} />
                </div>
              </div>
              <div className="rounded-xl p-3.5 bg-indigo-50/75 dark:bg-indigo-500/12 border border-indigo-200/50 dark:border-indigo-500/20 text-indigo-950 dark:text-indigo-100">
                <div className="text-xs font-medium text-indigo-700 dark:text-indigo-300">Ages 10–12 (Juniors)</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums">
                  <AnimatedValue value={stats.child10_12} />
                </div>
              </div>
              <div className="rounded-xl p-3.5 bg-amber-50/85 dark:bg-amber-500/12 border border-amber-200/50 dark:border-amber-500/20 text-amber-950 dark:text-amber-100">
                <div className="text-xs font-medium text-amber-800 dark:text-amber-300">Pending Approvals</div>
                <div className="mt-1.5 text-2xl font-bold tabular-nums text-amber-800 dark:text-amber-300">
                  {canSeeFinance ? <AnimatedValue value={stats.pendingVouchers} /> : '—'}
                </div>
              </div>
            </div>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              Children personal records and statistics are restricted to authorized pastoral and
              children ministry roles.
            </p>
          )}
        </SectionCard>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <SectionCard title="Adult Age Bands" subtitle="Congregation demographics" accent="cobalt">
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ageBandData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: chartAxisTick }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: chartAxisTick }} />
                <Tooltip contentStyle={chartTooltipStyle} />
                <Bar dataKey="count" fill={isDark ? '#60a5fa' : '#2563eb'} radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </SectionCard>

        <SectionCard title="Recent Service Attendance" subtitle="Headcount per recorded session" accent="violet">
          {stats.attendanceSeries.length === 0 ? (
            <div className="h-56 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
              No attendance sessions recorded yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stats.attendanceSeries} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: chartAxisTick }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: chartAxisTick }} />
                  <Tooltip contentStyle={chartTooltipStyle} />
                  <Bar dataKey="present" fill={isDark ? '#818cf8' : '#4f46e5'} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>

        <SectionCard
          title={canSeeFinance ? 'Income by Category' : 'Adult Gender Distribution'}
          subtitle={canSeeFinance ? 'Posted receipts breakdown' : 'Male vs Female adults'}
          accent="emerald"
        >
          {canSeeFinance ? (
            stats.financeSeries.length === 0 ? (
              <div className="h-56 flex items-center justify-center text-sm text-slate-500 dark:text-slate-400">
                No posted financial receipts in this period.
              </div>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={stats.financeSeries}
                    layout="vertical"
                    margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke={chartGridStroke} horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 11, fill: chartAxisTick }} />
                    <YAxis
                      type="category"
                      dataKey="name"
                      width={95}
                      tick={{ fontSize: 11, fill: chartAxisTick }}
                    />
                    <Tooltip
                      contentStyle={chartTooltipStyle}
                      formatter={(val) => formatCurrency(Number(val ?? 0), currency)}
                    />
                    <Bar dataKey="amount" fill={isDark ? '#34d399' : '#059669'} radius={[0, 6, 6, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={genderPie} dataKey="value" nameKey="name" innerRadius={48} outerRadius={78}>
                    <Cell fill={isDark ? '#60a5fa' : '#2563eb'} />
                    <Cell fill={isDark ? '#2dd4bf' : '#0d9488'} />
                  </Pie>
                  <Tooltip contentStyle={chartTooltipStyle} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </SectionCard>
      </div>

      {/* Bottom Row: Birthdays Today & Recent Registrations */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <SectionCard
          title="Birthdays Today"
          subtitle="Celebrants in the assembly directory"
          accent="amber"
          action={
            <span className="text-xs font-medium text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5" />
              {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long' })}
            </span>
          }
        >
          {stats.birthdaysToday.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              No member birthdays recorded for today.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {stats.birthdaysToday.map((m) => (
                <div key={m.id} className="py-3 flex items-center justify-between text-sm gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-amber-100 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <Cake className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-950 dark:text-slate-100 truncate">
                        {m.fullName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {m.officerClass} · {m.primaryPhone}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate('sms')}
                    className="text-xs font-semibold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer shrink-0"
                  >
                    Send Greeting
                  </button>
                </div>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard
          title="Recent Registrations"
          subtitle="Newest members added to Zion Assembly"
          accent="teal"
          action={
            <button
              type="button"
              onClick={() => onNavigate('members')}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Manage Members
            </button>
          }
        >
          {stats.recentMembers.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">No members registered yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {stats.recentMembers.map((m) => (
                <div key={m.id} className="py-3 flex items-center justify-between text-sm gap-4">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                      {(m.firstName?.[0] || '') + (m.surname?.[0] || '')}
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-950 dark:text-slate-100 truncate">
                        {m.fullName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        <span className="font-mono text-blue-700 dark:text-sky-400">
                          {formatShortMemberId(m.membershipNumber)}
                        </span>{' '}
                        ·{' '}
                        {m.officerClass} · {m.shepherdingGroup || 'Unassigned'}
                      </div>
                    </div>
                  </div>
                  <StatusText
                    label={m.membershipStatus}
                    tone={m.membershipStatus === 'Active' ? 'positive' : 'neutral'}
                  />
                </div>
              ))}
            </div>
          )}
        </SectionCard>
      </div>

      <Modal
        open={showDefinitions}
        onClose={() => setShowDefinitions(false)}
        title="Dashboard Metric Definitions"
        subtitle="Calculation rules enforced across COP Zion Ass. Management Suite"
      >
        <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300">
          <p>
            <strong className="text-slate-950 dark:text-white">Total Adult Members:</strong> Count of non-archived
            member records in the assembly directory.
          </p>
          <p>
            <strong className="text-slate-950 dark:text-white">Adult Age Bands:</strong> Calculated dynamically from
            recorded Date of Birth into 13–19, 20–35, and Above 35 years.
          </p>
          <p>
            <strong className="text-slate-950 dark:text-white">Children Age Bands:</strong> Calculated from Children
            Ministry profiles into 0–6 (Nursery), 7–9 (Beginners), and 10–12 (Juniors).
          </p>
          <p>
            <strong className="text-slate-950 dark:text-white">Posted Income &amp; Expenditure:</strong> Derived
            exclusively from Posted Income Receipts and Posted Payment Vouchers backed by balanced
            double-entry Journal Entries (excluding reversed or draft records).
          </p>
          <p>
            <strong className="text-slate-950 dark:text-white">Visitors / Converts This Week:</strong> Records with
            visit or conversion dates within the last 7 calendar days.
          </p>
        </div>
      </Modal>
    </div>
  );
}
