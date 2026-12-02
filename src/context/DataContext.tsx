import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { collection, limit, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { DEFAULT_ASSEMBLY_ID } from '../lib/constants';
import { hasPermission } from '../lib/permissions';
import { syncAllMemberPortalProfiles } from '../services/firestoreService';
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
}

const DataContext = createContext<DataContextValue | null>(null);

export function DataProvider({ children }: { children: React.ReactNode }) {
  const { profile, settings } = useAuth();
  const lastPortalSyncSigRef = useRef<string>('');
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

  useEffect(() => {
    if (!profile || !profile.active || profile.role === 'pending' || profile.role === 'member') {
      setLoadingData(false);
      return;
    }

    setLoadingData(true);
    const unsubs: Array<() => void> = [];

    const subscribe = <T extends { id: string }>(
      colName: string,
      setter: React.Dispatch<React.SetStateAction<T[]>>,
      maxRows = 500,
      customFilter?: { field: string; value: string }
    ) => {
      const f = customFilter ?? { field: 'assemblyId', value: DEFAULT_ASSEMBLY_ID };
      const q = query(collection(db, colName), where(f.field, '==', f.value), limit(maxRows));
      const u = onSnapshot(
        q,
        (snap) => {
          const rows = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<T, 'id'>) })) as T[];
          setter(rows);
        },
        (err) => {
          console.warn(`Listener error on ${colName}:`, err.message);
        }
      );
      unsubs.push(u);
    };

    subscribe<Member>('members', setMembers);
    subscribe<NewConvert>('converts', setConverts);
    subscribe<Visitor>('visitors', setVisitors);
    subscribe<BaptismRecord>('baptisms', setBaptisms);
    subscribe<AttendanceSession>('attendanceSessions', setAttendanceSessions);
    subscribe<AttendanceRecord>('attendanceRecords', setAttendanceRecords, 1000);
    subscribe<ChurchAsset>('assets', setAssets);
    subscribe<AssetMaintenance>('assetMaintenance', setAssetMaintenance);
    subscribe<SmsCampaign>('smsCampaigns', setSmsCampaigns);

    if (hasPermission(profile, 'children', 'view')) {
      subscribe<ChildProfile>('children', setChildrenList);
    } else {
      setChildrenList([]);
    }

    if (
      hasPermission(profile, 'finance', 'view') ||
      hasPermission(profile, 'monthly_report', 'view') ||
      hasPermission(profile, 'tithes_statement', 'view')
    ) {
      subscribe<ChartAccount>('accounts', setAccounts);
      subscribe<JournalEntry>('journalEntries', setJournalEntries);
      subscribe<FinanceTransaction>('transactions', setTransactions);
      subscribe<PaymentVoucher>('paymentVouchers', setPaymentVouchers);
      subscribe<BankDeposit>('bankDeposits', setBankDeposits);
      subscribe<BudgetAllocation>('budgets', setBudgets);
    } else {
      setAccounts([]);
      setJournalEntries([]);
      setTransactions([]);
      setPaymentVouchers([]);
      setBankDeposits([]);
      setBudgets([]);
    }

    if (profile.role === 'admin') {
      const uq = query(collection(db, 'users'), limit(200));
      unsubs.push(
        onSnapshot(
          uq,
          (snap) => {
            setUsers(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) }))
            );
          },
          (err) => console.warn('Users listener error:', err.message)
        )
      );
    } else {
      setUsers([]);
    }

    if (profile.role === 'admin' || profile.role === 'presiding_elder') {
      subscribe<AuditLog>('auditLogs', setAuditLogs, 300);
    } else {
      setAuditLogs([]);
    }

    const timer = setTimeout(() => setLoadingData(false), 350);

    return () => {
      clearTimeout(timer);
      unsubs.forEach((u) => u());
    };
  }, [profile?.uid, profile?.role, profile?.active]);

  // Keep read-only member self-service portal lookup docs synchronized for existing members
  useEffect(() => {
    if (!profile || !profile.active) return;
    const canSync =
      profile.role === 'admin' ||
      hasPermission(profile, 'members', 'create') ||
      hasPermission(profile, 'members', 'edit');
    if (!canSync || members.length === 0) return;

    const assemblyName = settings?.churchName || 'The Church of Pentecost — Zion Assembly';
    const sig = `${assemblyName}|${members.length}|${members
      .filter((m) => !m.archived)
      .map((m) => `${m.id}:${m.updatedAt?.toMillis?.() ?? 0}`)
      .sort()
      .join(',')}`;
    if (lastPortalSyncSigRef.current === sig) return;
    lastPortalSyncSigRef.current = sig;

    void syncAllMemberPortalProfiles(members, assemblyName);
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
