import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { DEFAULT_ASSEMBLY_ID, DEFAULT_CHART_OF_ACCOUNTS } from '../lib/constants';
import { hasPermission } from '../lib/permissions';
import { getSaveIndicatorState } from '../lib/saveIndicator';
import { formatMemberFullName, formatShortMemberId } from '../lib/utils';
import {
  fromSnakeRows,
  shortenStoredMemberIds,
  subscribeDataChanges,
  subscribeMemberOptimistic,
  syncAllMemberPortalProfiles,
} from '../services/supabaseService';
import { useAuth } from './AuthContext';
import type {
  AssetMaintenance,
  AttendanceRecord,
  AttendanceSession,
  AuditLog,
  BankDeposit,
  BaptismRecord,
  BudgetAllocation,
  ChartAccount,
  ChildProfile,
  ChurchAsset,
  FinanceTransaction,
  JournalEntry,
  Member,
  NewConvert,
  PaymentVoucher,
  SmsCampaign,
  UserProfile,
  Visitor,
} from '../types';

interface DataContextValue {
  members: Member[];
  converts: NewConvert[];
  visitors: Visitor[];
  childrenList: ChildProfile[];
  baptisms: BaptismRecord[];
  attendanceSessions: AttendanceSession[];
  attendanceRecords: AttendanceRecord[];
  accounts: ChartAccount[];
  journalEntries: JournalEntry[];
  transactions: FinanceTransaction[];
  paymentVouchers: PaymentVoucher[];
  bankDeposits: BankDeposit[];
  budgets: BudgetAllocation[];
  assets: ChurchAsset[];
  assetMaintenance: AssetMaintenance[];
  smsCampaigns: SmsCampaign[];
  users: UserProfile[];
  auditLogs: AuditLog[];
  loadingData: boolean;
  refreshData: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

const PORTAL_SYNC_SIG_KEY = 'cop_zion_portal_sync_sig_v1';

function readPortalSyncSig(): string {
  try {
    return localStorage.getItem(PORTAL_SYNC_SIG_KEY) || '';
  } catch {
    return '';
  }
}

function writePortalSyncSig(sig: string): void {
  try {
    localStorage.setItem(PORTAL_SYNC_SIG_KEY, sig);
  } catch {
    // Ignore storage errors
  }
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { profile, settings, authMode } = useAuth();
  const lastPortalSyncSigRef = useRef<string>(readPortalSyncSig());
  const portalSyncSessionAssemblyRef = useRef<string>('');
  const lastMemberIdShortenSigRef = useRef<string>('');
  const lastAttendanceIdShortenSigRef = useRef<string>('');
  const lastLocalEmitAtRef = useRef<Map<string, number>>(new Map());
  const canEditMembers = Boolean(
    profile &&
      profile.active &&
      (profile.role === 'admin' ||
        hasPermission(profile, 'members', 'create') ||
        hasPermission(profile, 'members', 'edit'))
  );
  const [members, setMembers] = useState<Member[]>([]);
  const [converts, setConverts] = useState<NewConvert[]>([]);
  const [visitors, setVisitors] = useState<Visitor[]>([]);
  const [childrenList, setChildrenList] = useState<ChildProfile[]>([]);
  const [baptisms, setBaptisms] = useState<BaptismRecord[]>([]);
  const [attendanceSessions, setAttendanceSessions] = useState<AttendanceSession[]>([]);
  const [attendanceRecords, setAttendanceRecords] = useState<AttendanceRecord[]>([]);
  const [accounts, setAccounts] = useState<ChartAccount[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [transactions, setTransactions] = useState<FinanceTransaction[]>([]);
  const [paymentVouchers, setPaymentVouchers] = useState<PaymentVoucher[]>([]);
  const [bankDeposits, setBankDeposits] = useState<BankDeposit[]>([]);
  const [budgets, setBudgets] = useState<BudgetAllocation[]>([]);
  const [assets, setAssets] = useState<ChurchAsset[]>([]);
  const [assetMaintenance, setAssetMaintenance] = useState<AssetMaintenance[]>([]);
  const [smsCampaigns, setSmsCampaigns] = useState<SmsCampaign[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [loadingData, setLoadingData] = useState(true);

  const canViewChildren = Boolean(profile && hasPermission(profile, 'children', 'view'));
  const canViewFinance = Boolean(
    profile &&
      (hasPermission(profile, 'finance', 'view') ||
        hasPermission(profile, 'monthly_report', 'view') ||
        hasPermission(profile, 'tithes_statement', 'view'))
  );
  const canViewUsers = profile?.role === 'admin';
  const canViewAudit = profile?.role === 'admin' || profile?.role === 'presiding_elder';

  const fetchTable = useCallback(
    async <T,>(
      table: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      maxRows = 500,
      filterByAssembly = true,
      orderCol?: string
    ) => {
      if (!isSupabaseConfigured) return;
      let q = supabase.from(table).select('*');
      if (filterByAssembly) {
        q = q.eq('assembly_id', DEFAULT_ASSEMBLY_ID);
      }
      if (orderCol) {
        q = q.order(orderCol, { ascending: false });
      }
      const { data, error } = await q.limit(maxRows);
      if (error) {
        console.warn(`Supabase fetch warning on ${table}:`, error.message);
        return;
      }
      if (table === 'members') {
        const rawMembers = fromSnakeRows<Member>(data as Record<string, unknown>[]);
        const needsShortening = rawMembers.filter(
          (m) => m.membershipNumber && m.membershipNumber !== formatShortMemberId(m.membershipNumber)
        );
        if (needsShortening.length > 0 && canEditMembers) {
          const sig = needsShortening.map((m) => `${m.id}:${m.membershipNumber}`).sort().join(',');
          if (lastMemberIdShortenSigRef.current !== sig) {
            lastMemberIdShortenSigRef.current = sig;
            window.setTimeout(() => {
              if (getSaveIndicatorState().activeCount === 0) {
                void shortenStoredMemberIds(rawMembers);
              }
            }, 1500);
          }
        }
        setter(
          rawMembers.map((m) => ({
            ...m,
            membershipNumber: formatShortMemberId(m.membershipNumber),
            fullName: formatMemberFullName(m),
          })) as unknown as T[]
        );
        return;
      }
      if (table === 'attendance_records') {
        const rawAttendance = fromSnakeRows<AttendanceRecord>(data as Record<string, unknown>[]);
        const needsShortening = rawAttendance.filter(
          (r) => r.membershipNumber && r.membershipNumber !== formatShortMemberId(r.membershipNumber)
        );
        if (needsShortening.length > 0 && canEditMembers) {
          const sig = needsShortening.map((r) => `${r.id}:${r.membershipNumber}`).sort().join(',');
          if (lastAttendanceIdShortenSigRef.current !== sig) {
            lastAttendanceIdShortenSigRef.current = sig;
            window.setTimeout(() => {
              if (getSaveIndicatorState().activeCount === 0) {
                void shortenStoredMemberIds([], rawAttendance);
              }
            }, 1500);
          }
        }
        setter(
          rawAttendance.map((r) => ({
            ...r,
            membershipNumber: r.membershipNumber
              ? formatShortMemberId(r.membershipNumber)
              : r.membershipNumber,
          })) as unknown as T[]
        );
        return;
      }
      setter(fromSnakeRows<T>(data as Record<string, unknown>[]));
    },
    [canEditMembers]
  );

  const refreshPhaseTables = useCallback(
    async (phase: 'core' | 'secondary', tables?: string[]) => {
      if (
        !isSupabaseConfigured ||
        !profile ||
        !profile.active ||
        profile.role === 'pending' ||
        profile.role === 'member'
      ) {
        return;
      }

      const want = (t: string) => !tables || tables.includes(t);
      const jobs: Promise<void>[] = [];

      if (phase === 'core') {
        if (want('members')) jobs.push(fetchTable<Member>('members', setMembers));
        if (want('converts')) jobs.push(fetchTable<NewConvert>('converts', setConverts));
        if (want('visitors')) jobs.push(fetchTable<Visitor>('visitors', setVisitors));
        if (want('attendance_sessions')) {
          jobs.push(fetchTable<AttendanceSession>('attendance_sessions', setAttendanceSessions));
        }

        if (canViewChildren && want('children')) {
          jobs.push(fetchTable<ChildProfile>('children', setChildrenList));
        } else if (!canViewChildren) {
          setChildrenList([]);
        }

        if (canViewFinance) {
          if (want('accounts')) jobs.push(fetchTable<ChartAccount>('accounts', setAccounts));
          if (want('transactions')) {
            jobs.push(fetchTable<FinanceTransaction>('transactions', setTransactions));
          }
          if (want('payment_vouchers')) {
            jobs.push(fetchTable<PaymentVoucher>('payment_vouchers', setPaymentVouchers));
          }
        } else {
          setAccounts([]);
          setJournalEntries([]);
          setTransactions([]);
          setPaymentVouchers([]);
          setBankDeposits([]);
          setBudgets([]);
        }
      } else {
        if (want('baptisms')) jobs.push(fetchTable<BaptismRecord>('baptisms', setBaptisms));
        if (want('attendance_records')) {
          jobs.push(fetchTable<AttendanceRecord>('attendance_records', setAttendanceRecords, 1000));
        }
        if (want('assets')) jobs.push(fetchTable<ChurchAsset>('assets', setAssets));
        if (want('asset_maintenance')) {
          jobs.push(fetchTable<AssetMaintenance>('asset_maintenance', setAssetMaintenance));
        }
        if (want('sms_campaigns')) {
          jobs.push(fetchTable<SmsCampaign>('sms_campaigns', setSmsCampaigns));
        }

        if (canViewFinance) {
          if (want('journal_entries')) {
            jobs.push(fetchTable<JournalEntry>('journal_entries', setJournalEntries));
          }
          if (want('bank_deposits')) {
            jobs.push(fetchTable<BankDeposit>('bank_deposits', setBankDeposits));
          }
          if (want('budgets')) {
            jobs.push(fetchTable<BudgetAllocation>('budgets', setBudgets));
          }
        }

        if (canViewUsers && want('users')) {
          jobs.push(fetchTable<UserProfile>('users', setUsers, 200, false));
        } else if (!canViewUsers) {
          setUsers([]);
        }

        if (canViewAudit && want('audit_logs')) {
          jobs.push(fetchTable<AuditLog>('audit_logs', setAuditLogs, 300, true, 'created_at'));
        } else if (!canViewAudit) {
          setAuditLogs([]);
        }
      }

      if (jobs.length > 0) {
        await Promise.all(jobs);
      }
    },
    [profile, canViewChildren, canViewFinance, canViewUsers, canViewAudit, fetchTable]
  );

  const refreshSpecificTables = useCallback(
    async (tables?: string[]) => {
      await Promise.all([
        refreshPhaseTables('core', tables),
        refreshPhaseTables('secondary', tables),
      ]);
    },
    [refreshPhaseTables]
  );

  const refreshData = useCallback(async () => {
    await refreshPhaseTables('core');
    void refreshPhaseTables('secondary');
  }, [refreshPhaseTables]);

  useEffect(() => {
    if (
      !profile ||
      !profile.active ||
      profile.role === 'pending' ||
      profile.role === 'member'
    ) {
      setLoadingData(false);
      return;
    }

    if (!isSupabaseConfigured || authMode === 'server_admin') {
      setUsers(canViewUsers ? [profile] : []);
      if (canViewFinance) {
        setAccounts(
          DEFAULT_CHART_OF_ACCOUNTS.map((a) => ({
            id: `acct_${a.code}`,
            assemblyId: DEFAULT_ASSEMBLY_ID,
            code: a.code,
            name: a.name,
            accountType: a.accountType,
            category: a.category,
            ministry: a.ministry,
            active: true,
            createdByUid: profile.uid,
          }))
        );
      }
      setLoadingData(false);
      return;
    }

    let cancelled = false;
    let secondaryTimer: number | undefined;
    let membersRefreshTimer: number | undefined;
    const realtimeTimers = new Map<string, number>();
    setLoadingData(true);

    void refreshPhaseTables('core').finally(() => {
      if (cancelled) return;
      setLoadingData(false);
      // Load secondary module tables immediately after core dashboard/directory data renders
      secondaryTimer = window.setTimeout(() => {
        if (!cancelled) {
          void refreshPhaseTables('secondary');
        }
      }, 25);
    });

    // Apply single-member creates, edits, and deletes immediately in memory without waiting for a full table reload
    const unsubOptimistic = subscribeMemberOptimistic((event) => {
      if (cancelled) return;
      if (event.type === 'delete') {
        setMembers((prev) => prev.filter((m) => m.id !== event.memberId));
        return;
      }
      const normalized: Member = {
        ...event.member,
        membershipNumber: formatShortMemberId(event.member.membershipNumber),
        fullName: formatMemberFullName(event.member),
      };
      setMembers((prev) => {
        const idx = prev.findIndex((m) => m.id === normalized.id);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = normalized;
          return next;
        }
        return [normalized, ...prev];
      });
    });

    // Immediate UI updates whenever any local service writes to a table
    const unsubLocal = subscribeDataChanges((tables) => {
      const now = Date.now();
      for (const table of tables) {
        lastLocalEmitAtRef.current.set(table, now);
      }
      const nonMemberTables = tables.filter((t) => t !== 'members');
      if (nonMemberTables.length > 0) {
        void refreshSpecificTables(nonMemberTables);
      }
      if (tables.includes('members')) {
        if (membersRefreshTimer !== undefined) {
          window.clearTimeout(membersRefreshTimer);
        }
        // Coalesce heavy members table re-fetches; UI already updated optimistically
        membersRefreshTimer = window.setTimeout(() => {
          membersRefreshTimer = undefined;
          if (!cancelled && getSaveIndicatorState().activeCount === 0) {
            void refreshSpecificTables(['members']);
          }
        }, 1200);
      }
    });

    // Live cross-tab / multi-officer synchronization via Supabase Realtime
    const watchedTables = [
      'members',
      'converts',
      'visitors',
      'baptisms',
      'attendance_sessions',
      'attendance_records',
      'assets',
      'asset_maintenance',
      'sms_campaigns',
      ...(canViewChildren ? ['children'] : []),
      ...(canViewFinance
        ? [
            'accounts',
            'journal_entries',
            'transactions',
            'payment_vouchers',
            'bank_deposits',
            'budgets',
          ]
        : []),
      ...(canViewUsers ? ['users'] : []),
      ...(canViewAudit ? ['audit_logs'] : []),
    ];

    const channel = supabase.channel(`assembly_realtime_${profile.uid}`);
    for (const table of watchedTables) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => {
          const lastLocalAt = lastLocalEmitAtRef.current.get(table) ?? 0;
          if (Date.now() - lastLocalAt < 4000) {
            return;
          }
          const existingTimer = realtimeTimers.get(table);
          if (existingTimer !== undefined) {
            window.clearTimeout(existingTimer);
          }
          const timerId = window.setTimeout(() => {
            realtimeTimers.delete(table);
            if (!cancelled) {
              void refreshSpecificTables([table]);
            }
          }, 300);
          realtimeTimers.set(table, timerId);
        }
      );
    }
    channel.subscribe();

    return () => {
      cancelled = true;
      if (secondaryTimer !== undefined) {
        window.clearTimeout(secondaryTimer);
      }
      if (membersRefreshTimer !== undefined) {
        window.clearTimeout(membersRefreshTimer);
      }
      realtimeTimers.forEach((timerId) => window.clearTimeout(timerId));
      realtimeTimers.clear();
      unsubOptimistic();
      unsubLocal();
      void supabase.removeChannel(channel);
    };
  }, [
    authMode,
    profile?.uid,
    profile?.role,
    profile?.active,
    canViewChildren,
    canViewFinance,
    canViewUsers,
    canViewAudit,
    refreshPhaseTables,
    refreshSpecificTables,
  ]);

  // Keep read-only member self-service portal lookup records synchronized when member records change
  useEffect(() => {
    if (!isSupabaseConfigured || !profile || !profile.active) return;
    const canSync =
      profile.role === 'admin' ||
      hasPermission(profile, 'members', 'create') ||
      hasPermission(profile, 'members', 'edit');
    if (!canSync || members.length === 0) return;

    const assemblyName = settings?.churchName || 'The Church of Pentecost — Zion Assembly';
    const sig = `${assemblyName}|${members.length}|${members
      .filter((m) => !m.archived)
      .map((m) => `${m.id}:${m.updatedAt ?? ''}`)
      .sort()
      .join(',')}`;
    if (lastPortalSyncSigRef.current === sig) {
      portalSyncSessionAssemblyRef.current = assemblyName;
      return;
    }

    // Individual create/update/delete calls already sync the affected member's portal record;
    // only run the full-directory sync once per session or when the assembly name changes.
    if (portalSyncSessionAssemblyRef.current === assemblyName) {
      lastPortalSyncSigRef.current = sig;
      writePortalSyncSig(sig);
      return;
    }

    const timer = window.setTimeout(() => {
      if (getSaveIndicatorState().activeCount > 0) return;
      lastPortalSyncSigRef.current = sig;
      portalSyncSessionAssemblyRef.current = assemblyName;
      void syncAllMemberPortalProfiles(members, assemblyName).then(() => {
        writePortalSyncSig(sig);
      });
    }, 4500);

    return () => window.clearTimeout(timer);
  }, [profile, members, settings?.churchName]);

  return (
    <DataContext.Provider
      value={{
        members,
        converts,
        visitors,
        childrenList,
        baptisms,
        attendanceSessions,
        attendanceRecords,
        accounts,
        journalEntries,
        transactions,
        paymentVouchers,
        bankDeposits,
        budgets,
        assets,
        assetMaintenance,
        smsCampaigns,
        users,
        auditLogs,
        loadingData,
        refreshData,
      }}
    >
      {children}
    </DataContext.Provider>
  );
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData must be used inside DataProvider');
  return ctx;
}
