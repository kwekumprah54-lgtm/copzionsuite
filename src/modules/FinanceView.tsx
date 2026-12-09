import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Plus,
  PlusCircle,
  Trash2,
  CheckCircle2,
  XCircle,
  RotateCcw,
  FileSpreadsheet,
  Printer,
  BookOpen,
  Landmark,
  TrendingUp,
  TrendingDown,
  Scale,
  Building2,
  ShieldCheck,
  Calendar,
  CalendarDays,
  Sparkles,
  Tag,
  Banknote,
  CreditCard,
  UserCheck,
  FileText,
  Layers,
  Wallet,
  Info,
  Eye,
  Pencil,
  SlidersHorizontal,
  AlertTriangle,
  Hash,
  FileCheck2,
  ArrowUpRight,
  Search,
  Clock,
  CheckCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { hasPermission } from '../lib/permissions';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  DEFAULT_MINISTRIES,
  getMinistryAccountMeta,
  INCOME_CATEGORIES,
  isMinistryAccountCode,
  MINISTRY_ACCOUNTS,
  PAYMENT_METHODS,
  RECEIPT_WEEKS,
  WEEK_TYPES,
} from '../lib/constants';
import { exportToExcel, formatCurrency, todayIsoDate } from '../lib/utils';
import {
  approveAndPostPaymentVoucher,
  approvePaymentVoucher,
  createBankDeposit,
  createBudgetAllocation,
  createPaymentVoucher,
  deleteIncomeReceipt,
  deletePaymentVoucher,
  logAuditEvent,
  postApprovedVoucherToJournal,
  postIncomeReceipt,
  rejectPaymentVoucher,
  reverseJournalEntry,
  saveIncomeCategories,
  submitPaymentVoucher,
  syncMissingDefaultChartAccounts,
  toggleDepositReconciled,
  updateIncomeReceipt,
  updatePaymentVoucher,
  type VoucherSubmissionMode,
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
  SectionCard,
  StaggerGrid,
  StaggerItem,
  StatusText,
} from '../components/ui/Primitives';
import { ReceiptDetailModal } from '../components/finance/ReceiptDetailModal';
import { VoucherDetailModal } from '../components/finance/VoucherDetailModal';
import { IncomeCategoriesModal } from '../components/finance/IncomeCategoriesModal';
import type {
  FinanceReceiptItem,
  FinanceTransaction,
  IncomeCategoryOption,
  JournalEntry,
  PaymentMethod,
  PaymentVoucher,
  PaymentVoucherItem,
  ReceiptWeek,
  WeekType,
} from '../types';

interface ReceiptLineItem {
  id: string;
  category: string;
  amount: string;
  ministryAccount: string;
}

interface VoucherLineItem {
  id: string;
  description: string;
  debitAccountCode: string;
  amount: string;
}

const MINISTRY_INCOME_CATEGORY = 'Ministry Account Income';
const SHARED_LOCAL_FUNDRAISING_CODE = '4150';

function getWeekOfMonthLabel(isoDate: string): ReceiptWeek {
  const parts = isoDate.split('-');
  const day = Number(parts[2]);
  if (!Number.isFinite(day) || day < 1) return 'Week 1';
  const idx = Math.min(4, Math.max(0, Math.ceil(day / 7) - 1));
  return RECEIPT_WEEKS[idx];
}

function createReceiptLineItem(category: string = INCOME_CATEGORIES[0].label): ReceiptLineItem {
  return {
    id: `line_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    category,
    amount: '',
    ministryAccount: 'General Assembly',
  };
}

function createVoucherLineItem(debitAccountCode: string = '5010'): VoucherLineItem {
  return {
    id: `vline_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    description: '',
    debitAccountCode,
    amount: '',
  };
}

type FinanceTab =
  | 'statements'
  | 'receipts'
  | 'vouchers'
  | 'ledger'
  | 'coa'
  | 'deposits'
  | 'budgets';

export function FinanceView() {
  const { profile, settings } = useAuth();
  const { accounts, journalEntries, transactions, paymentVouchers, bankDeposits, budgets } =
    useData();

  const canManage = hasPermission(profile, 'finance', 'create');
  const canApprove = hasPermission(profile, 'finance', 'approve');
  const isAdmin = profile?.role === 'admin';
  const currency = settings?.currency || 'GHS';
  const ministries = settings?.ministries?.length ? settings.ministries : DEFAULT_MINISTRIES;
  const ministryAccountOptions = useMemo(() => {
    const base = MINISTRY_ACCOUNTS.map((m) => ({
      ministry: m.ministry as string,
      code: m.code as string,
      name: m.name as string,
    }));
    const knownLower = new Set(base.map((m) => m.ministry.toLowerCase()));
    ministries.forEach((m) => {
      const trimmed = m.trim();
      if (
        trimmed &&
        trimmed.toLowerCase() !== 'general assembly' &&
        !knownLower.has(trimmed.toLowerCase())
      ) {
        knownLower.add(trimmed.toLowerCase());
        base.push({
          ministry: trimmed,
          code: '4130',
          name: `${trimmed} Ministry Account`,
        });
      }
    });
    return base;
  }, [ministries]);

  const syncedAccountsRef = useRef(false);
  useEffect(() => {
    if (!canManage || !profile || syncedAccountsRef.current) return;
    const existingCodes = new Set(accounts.map((a) => a.code));
    const hasMissing = DEFAULT_CHART_OF_ACCOUNTS.some((acc) => !existingCodes.has(acc.code));
    if (hasMissing) {
      syncedAccountsRef.current = true;
      void syncMissingDefaultChartAccounts(profile);
    }
  }, [canManage, profile, accounts]);

  const activeIncomeCategories = useMemo<IncomeCategoryOption[]>(
    () =>
      settings?.incomeCategories && settings.incomeCategories.length > 0
        ? settings.incomeCategories
        : INCOME_CATEGORIES,
    [settings?.incomeCategories]
  );

  const [tab, setTab] = useState<FinanceTab>('statements');
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [editingReceipt, setEditingReceipt] = useState<FinanceTransaction | null>(null);
  const [viewingReceipt, setViewingReceipt] = useState<FinanceTransaction | null>(null);
  const [autoPrintReceipt, setAutoPrintReceipt] = useState(false);
  const [deletingReceipt, setDeletingReceipt] = useState<FinanceTransaction | null>(null);
  const [manageCategoriesOpen, setManageCategoriesOpen] = useState(false);
  const [voucherOpen, setVoucherOpen] = useState(false);
  const [editingVoucher, setEditingVoucher] = useState<PaymentVoucher | null>(null);
  const [viewingVoucher, setViewingVoucher] = useState<PaymentVoucher | null>(null);
  const [autoPrintVoucher, setAutoPrintVoucher] = useState(false);
  const [deletingVoucher, setDeletingVoucher] = useState<PaymentVoucher | null>(null);
  const [depositOpen, setDepositOpen] = useState(false);
  const [budgetOpen, setBudgetOpen] = useState(false);
  const [reversingEntry, setReversingEntry] = useState<JournalEntry | null>(null);
  const [reversalReason, setReversalReason] = useState('');
  const [rejectingVoucher, setRejectingVoucher] = useState<PaymentVoucher | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [voucherStatusFilter, setVoucherStatusFilter] = useState<
    'all' | 'pending' | 'posted' | 'draft' | 'rejected'
  >('all');
  const [voucherSearch, setVoucherSearch] = useState('');

  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const [receiptForm, setReceiptForm] = useState(() => {
    const today = todayIsoDate();
    return {
      transactionDate: today,
      week: getWeekOfMonthLabel(today),
      weekType: WEEK_TYPES[0] as WeekType,
      items: [createReceiptLineItem(INCOME_CATEGORIES[0].label)],
      paymentMethod: 'Cash' as PaymentMethod,
      payerName: '',
      debitAccountCode: '1010',
      notes: '',
    };
  });

  const totalReceiptAmount = useMemo(
    () =>
      receiptForm.items.reduce((sum, item) => {
        const parsed = parseFloat(item.amount);
        return sum + (Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
      }, 0),
    [receiptForm.items]
  );

  const openNewReceiptModal = () => {
    const today = todayIsoDate();
    setEditingReceipt(null);
    setReceiptForm({
      transactionDate: today,
      week: getWeekOfMonthLabel(today),
      weekType: WEEK_TYPES[0],
      items: [createReceiptLineItem(activeIncomeCategories[0]?.label || INCOME_CATEGORIES[0].label)],
      paymentMethod: 'Cash',
      payerName: '',
      debitAccountCode: '1010',
      notes: '',
    });
    setReceiptOpen(true);
  };

  const openEditReceiptModal = (tx: FinanceTransaction) => {
    const mappedItems: ReceiptLineItem[] =
      tx.items && tx.items.length > 0
        ? tx.items.map((item, idx) => ({
            id: `edit_${tx.id}_${idx}_${Date.now()}`,
            category: item.category,
            amount: String(item.amount),
            ministryAccount: item.ministryAccount || 'General Assembly',
          }))
        : [
            {
              id: `edit_${tx.id}_0_${Date.now()}`,
              category: tx.category,
              amount: String(tx.amount),
              ministryAccount: tx.ministryAccount || 'General Assembly',
            },
          ];

    setViewingReceipt(null);
    setAutoPrintReceipt(false);
    setEditingReceipt(tx);
    setReceiptForm({
      transactionDate: tx.transactionDate,
      week: tx.week || getWeekOfMonthLabel(tx.transactionDate),
      weekType: tx.weekType || WEEK_TYPES[0],
      items: mappedItems,
      paymentMethod: tx.paymentMethod,
      payerName: tx.payerName || '',
      debitAccountCode: tx.debitAccountCode || '1010',
      notes: tx.notes || '',
    });
    setReceiptOpen(true);
  };

  const handleAddReceiptLine = () => {
    const usedCategories = new Set(receiptForm.items.map((item) => item.category));
    const nextCategory =
      activeIncomeCategories.find((c) => !usedCategories.has(c.label))?.label ||
      activeIncomeCategories[0]?.label ||
      INCOME_CATEGORIES[0].label;
    setReceiptForm((prev) => ({
      ...prev,
      items: [...prev.items, createReceiptLineItem(nextCategory)],
    }));
  };

  const handleUpdateReceiptLine = (
    id: string,
    patch: Partial<Omit<ReceiptLineItem, 'id'>>
  ) => {
    setReceiptForm((prev) => ({
      ...prev,
      items: prev.items.map((item) => {
        if (item.id !== id) return item;
        const updated = { ...item, ...patch };
        if (patch.category === MINISTRY_INCOME_CATEGORY) {
          if (
            !updated.ministryAccount ||
            updated.ministryAccount === 'General Assembly'
          ) {
            updated.ministryAccount = MINISTRY_ACCOUNTS[0].ministry;
          }
        } else if (patch.category && patch.category !== MINISTRY_INCOME_CATEGORY) {
          updated.ministryAccount = 'General Assembly';
        }
        return updated;
      }),
    }));
  };

  const handleRemoveReceiptLine = (id: string) => {
    setReceiptForm((prev) => {
      if (prev.items.length <= 1) {
        return {
          ...prev,
          items: [
            createReceiptLineItem(
              activeIncomeCategories[0]?.label || INCOME_CATEGORIES[0].label
            ),
          ],
        };
      }
      return {
        ...prev,
        items: prev.items.filter((item) => item.id !== id),
      };
    });
  };

  const [voucherForm, setVoucherForm] = useState<{
    voucherDate: string;
    payeeName: string;
    chequeNumber: string;
    creditAccountCode: string;
    ministryAccount: string;
    items: VoucherLineItem[];
    postMode: VoucherSubmissionMode;
  }>(() => ({
    voucherDate: todayIsoDate(),
    payeeName: '',
    chequeNumber: '',
    creditAccountCode: '1010',
    ministryAccount: 'General Assembly',
    items: [createVoucherLineItem('5010')],
    postMode: 'submit',
  }));

  const totalVoucherAmount = useMemo(
    () =>
      voucherForm.items.reduce((sum, item) => {
        const parsed = parseFloat(item.amount);
        return sum + (Number.isFinite(parsed) && parsed > 0 ? parsed : 0);
      }, 0),
    [voucherForm.items]
  );

  const openNewVoucherModal = () => {
    setEditingVoucher(null);
    setVoucherForm({
      voucherDate: todayIsoDate(),
      payeeName: '',
      chequeNumber: '',
      creditAccountCode: '1010',
      ministryAccount: 'General Assembly',
      items: [createVoucherLineItem('5010')],
      postMode: isAdmin ? 'post_now' : 'submit',
    });
    setVoucherOpen(true);
  };

  const openEditVoucherModal = (v: PaymentVoucher) => {
    const mappedItems: VoucherLineItem[] =
      v.items && v.items.length > 0
        ? v.items.map((item, idx) => ({
            id: `vedit_${v.id}_${idx}_${Date.now()}`,
            description: item.description,
            debitAccountCode: item.debitAccountCode,
            amount: String(item.amount),
          }))
        : [
            {
              id: `vedit_${v.id}_0_${Date.now()}`,
              description: v.description,
              debitAccountCode: v.expenseAccountCode || '5010',
              amount: String(v.amount),
            },
          ];

    setViewingVoucher(null);
    setAutoPrintVoucher(false);
    setEditingVoucher(v);
    setVoucherForm({
      voucherDate: v.voucherDate,
      payeeName: v.payeeName,
      chequeNumber: v.chequeNumber || '',
      creditAccountCode: v.creditAccountCode || '1010',
      ministryAccount: v.ministryAccount || 'General Assembly',
      items: mappedItems,
      postMode: 'draft',
    });
    setVoucherOpen(true);
  };

  const handleAddVoucherLine = () => {
    const lastCode =
      voucherForm.items[voucherForm.items.length - 1]?.debitAccountCode || '5010';
    setVoucherForm((prev) => ({
      ...prev,
      items: [...prev.items, createVoucherLineItem(lastCode)],
    }));
  };

  const handleUpdateVoucherLine = (
    id: string,
    patch: Partial<Omit<VoucherLineItem, 'id'>>
  ) => {
    setVoucherForm((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.id === id ? { ...item, ...patch } : item
      ),
    }));
  };

  const handleRemoveVoucherLine = (id: string) => {
    setVoucherForm((prev) => {
      if (prev.items.length <= 1) {
        return {
          ...prev,
          items: [createVoucherLineItem('5010')],
        };
      }
      return {
        ...prev,
        items: prev.items.filter((item) => item.id !== id),
      };
    });
  };

  const [depositForm, setDepositForm] = useState({
    depositDate: todayIsoDate(),
    bankName: 'GCB Bank PLC',
    accountNumber: '',
    slipReference: '',
    amount: '',
    reconciled: false,
    notes: '',
  });

  const [budgetForm, setBudgetForm] = useState({
    fiscalYear: new Date().getFullYear(),
    period: 'Annual' as 'Annual' | 'Q1' | 'Q2' | 'Q3' | 'Q4',
    accountCode: '5010',
    ministryAccount: 'General Assembly',
    allocatedAmount: '',
    notes: '',
  });

  const mergedActiveAccounts = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; accountType: string; category?: string; ministry?: string }
    >();
    DEFAULT_CHART_OF_ACCOUNTS.forEach((a) => {
      map.set(a.code, {
        code: a.code,
        name: a.name,
        accountType: a.accountType,
        category: a.category,
        ministry: a.ministry,
      });
    });
    accounts
      .filter((a) => a.active)
      .forEach((a) => {
        map.set(a.code, {
          code: a.code,
          name: a.name,
          accountType: a.accountType,
          category: a.category,
          ministry: a.ministry,
        });
      });
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [accounts]);

  const assetAccounts = useMemo(
    () => mergedActiveAccounts.filter((a) => a.accountType === 'Asset'),
    [mergedActiveAccounts]
  );
  const expenseAccounts = useMemo(
    () => mergedActiveAccounts.filter((a) => a.accountType === 'Expense'),
    [mergedActiveAccounts]
  );
  const receiptFundAccounts = useMemo(
    () => mergedActiveAccounts.filter((a) => a.accountType === 'Income'),
    [mergedActiveAccounts]
  );

  // Compute live double-entry trial balance & income statement from Posted Journal Entries
  const financialSummary = useMemo(() => {
    const accountBalances: Record<string, { debit: number; credit: number }> = {};
    journalEntries.forEach((je) => {
      je.lines.forEach((line) => {
        if (!accountBalances[line.accountCode]) {
          accountBalances[line.accountCode] = { debit: 0, credit: 0 };
        }
        accountBalances[line.accountCode].debit += Number(line.debit) || 0;
        accountBalances[line.accountCode].credit += Number(line.credit) || 0;
      });
    });

    const totalPostedIncome = transactions
      .filter((t) => t.status === 'Posted')
      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
    const postedVouchers = paymentVouchers.filter((v) => v.status === 'posted');
    const pendingVouchers = paymentVouchers.filter(
      (v) => v.status === 'submitted' || v.status === 'approved' || v.status === 'draft'
    );
    const awaitingApprovalOrPostVouchers = paymentVouchers.filter(
      (v) => v.status === 'submitted' || v.status === 'approved'
    );
    const totalPostedExpense = postedVouchers.reduce(
      (s, v) => s + (Number(v.amount) || 0),
      0
    );
    const pendingExpenditure = pendingVouchers.reduce(
      (s, v) => s + (Number(v.amount) || 0),
      0
    );
    const awaitingPostExpenditure = awaitingApprovalOrPostVouchers.reduce(
      (s, v) => s + (Number(v.amount) || 0),
      0
    );
    const totalDeposits = bankDeposits.reduce((s, d) => s + (Number(d.amount) || 0), 0);
    const reconciledDeposits = bankDeposits
      .filter((d) => d.reconciled)
      .reduce((s, d) => s + (Number(d.amount) || 0), 0);

    const incomeByCategory: Record<string, number> = {};
    transactions
      .filter((t) => t.status === 'Posted')
      .forEach((t) => {
        if (t.items && t.items.length > 0) {
          t.items.forEach((item) => {
            const key =
              isMinistryAccountCode(item.creditAccountCode) &&
              item.ministryAccount &&
              item.ministryAccount !== 'General Assembly'
                ? `${item.ministryAccount} Ministry (${item.creditAccountCode})`
                : item.category;
            incomeByCategory[key] =
              (incomeByCategory[key] || 0) + (Number(item.amount) || 0);
          });
        } else {
          const key =
            isMinistryAccountCode(t.creditAccountCode) &&
            t.ministryAccount &&
            t.ministryAccount !== 'General Assembly'
              ? `${t.ministryAccount} Ministry (${t.creditAccountCode})`
              : t.category;
          incomeByCategory[key] =
            (incomeByCategory[key] || 0) + (Number(t.amount) || 0);
        }
      });

    const expenseByAccount: Record<string, number> = {};
    postedVouchers.forEach((v) => {
      if (v.items && v.items.length > 0) {
        v.items.forEach((item) => {
          expenseByAccount[item.debitAccountCode] =
            (expenseByAccount[item.debitAccountCode] || 0) + (Number(item.amount) || 0);
        });
      } else {
        expenseByAccount[v.expenseAccountCode] =
          (expenseByAccount[v.expenseAccountCode] || 0) + (Number(v.amount) || 0);
      }
    });

    return {
      accountBalances,
      totalPostedIncome,
      totalPostedExpense,
      postedVoucherCount: postedVouchers.length,
      pendingExpenditure,
      pendingVoucherCount: pendingVouchers.length,
      awaitingPostExpenditure,
      awaitingPostCount: awaitingApprovalOrPostVouchers.length,
      netSurplus: totalPostedIncome - totalPostedExpense,
      totalDeposits,
      reconciledDeposits,
      incomeByCategory,
      expenseByAccount,
    };
  }, [journalEntries, transactions, paymentVouchers, bankDeposits]);

  const voucherFilterCounts = useMemo(() => {
    let pending = 0;
    let posted = 0;
    let draft = 0;
    let rejected = 0;
    paymentVouchers.forEach((v) => {
      if (v.status === 'posted') posted += 1;
      else if (v.status === 'submitted' || v.status === 'approved') pending += 1;
      else if (v.status === 'draft') draft += 1;
      else if (v.status === 'rejected' || v.status === 'reversed') rejected += 1;
    });
    return { all: paymentVouchers.length, pending, posted, draft, rejected };
  }, [paymentVouchers]);

  const filteredVouchers = useMemo(() => {
    const query = voucherSearch.trim().toLowerCase();
    return [...paymentVouchers]
      .filter((v) => {
        if (voucherStatusFilter === 'pending') {
          if (v.status !== 'submitted' && v.status !== 'approved') return false;
        } else if (voucherStatusFilter === 'posted') {
          if (v.status !== 'posted') return false;
        } else if (voucherStatusFilter === 'draft') {
          if (v.status !== 'draft') return false;
        } else if (voucherStatusFilter === 'rejected') {
          if (v.status !== 'rejected' && v.status !== 'reversed') return false;
        }
        if (!query) return true;
        const itemText = (v.items || [])
          .map((i) => `${i.description} ${i.debitAccountCode} ${i.debitAccountName}`)
          .join(' ')
          .toLowerCase();
        return (
          v.voucherNumber.toLowerCase().includes(query) ||
          v.payeeName.toLowerCase().includes(query) ||
          (v.chequeNumber || '').toLowerCase().includes(query) ||
          v.description.toLowerCase().includes(query) ||
          v.expenseAccountCode.toLowerCase().includes(query) ||
          v.creditAccountCode.toLowerCase().includes(query) ||
          itemText.includes(query)
        );
      })
      .sort((a, b) => {
        const d = b.voucherDate.localeCompare(a.voucherDate);
        return d !== 0 ? d : b.voucherNumber.localeCompare(a.voucherNumber);
      });
  }, [paymentVouchers, voucherStatusFilter, voucherSearch]);

  const filteredVouchersTotal = useMemo(
    () => filteredVouchers.reduce((sum, v) => sum + (Number(v.amount) || 0), 0),
    [filteredVouchers]
  );

  const handlePostReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    const validItems = receiptForm.items.map((item) => ({
      ...item,
      numericAmount: Number(item.amount),
    }));

    if (validItems.length === 0) {
      setBanner({ type: 'error', message: 'Add at least one income category and amount.' });
      return;
    }

    const invalidLine = validItems.find(
      (item) => !Number.isFinite(item.numericAmount) || item.numericAmount <= 0
    );
    if (invalidLine) {
      setBanner({
        type: 'error',
        message: `Enter a valid amount greater than zero for ${invalidLine.category}.`,
      });
      return;
    }

    const debitAcc = accounts.find((a) => a.code === receiptForm.debitAccountCode);
    const debitAccountName =
      debitAcc?.name ||
      DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === receiptForm.debitAccountCode)?.name ||
      receiptForm.debitAccountCode;

    const receiptItems: FinanceReceiptItem[] = validItems.map((item) => {
      const catMeta =
        activeIncomeCategories.find((c) => c.label === item.category) ||
        INCOME_CATEGORIES.find((c) => c.label === item.category);
      const isMinistryLine = item.category === MINISTRY_INCOME_CATEGORY;
      const ministryAccount = isMinistryLine
        ? item.ministryAccount && item.ministryAccount !== 'General Assembly'
          ? item.ministryAccount
          : MINISTRY_ACCOUNTS[0].ministry
        : 'General Assembly';
      const ministryMeta = isMinistryLine ? getMinistryAccountMeta(ministryAccount) : null;
      const creditCode = isMinistryLine
        ? ministryMeta?.code || '4130'
        : catMeta?.accountCode || '4030';
      const creditAcc = accounts.find((a) => a.code === creditCode);
      const defaultCreditAcc = DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === creditCode);

      return {
        category: item.category,
        creditAccountCode: creditCode,
        creditAccountName:
          creditAcc?.name ||
          ministryMeta?.name ||
          defaultCreditAcc?.name ||
          item.category,
        ministryAccount,
        amount: item.numericAmount,
      };
    });

    const grandTotal = receiptItems.reduce((sum, item) => sum + item.amount, 0);

    setSaving(true);
    setBanner(null);
    try {
      if (editingReceipt) {
        await updateIncomeReceipt(
          editingReceipt,
          {
            transactionDate: receiptForm.transactionDate,
            week: receiptForm.week,
            weekType: receiptForm.weekType,
            paymentMethod: receiptForm.paymentMethod,
            payerName: receiptForm.payerName,
            debitAccountCode: receiptForm.debitAccountCode,
            debitAccountName,
            notes: receiptForm.notes,
            items: receiptItems,
          },
          profile
        );
        setBanner({
          type: 'success',
          message: `Updated Income Receipt ${editingReceipt.receiptNumber} (${receiptForm.week} · ${receiptForm.weekType}) totaling ${formatCurrency(grandTotal, currency)}.`,
        });
      } else {
        const res = await postIncomeReceipt(
          {
            transactionDate: receiptForm.transactionDate,
            week: receiptForm.week,
            weekType: receiptForm.weekType,
            paymentMethod: receiptForm.paymentMethod,
            payerName: receiptForm.payerName,
            debitAccountCode: receiptForm.debitAccountCode,
            debitAccountName,
            notes: receiptForm.notes,
            items: receiptItems,
          },
          profile
        );
        setBanner({
          type: 'success',
          message: `Posted Income Receipt ${res.receiptNumber} (${receiptItems.length} ${receiptItems.length === 1 ? 'category' : 'categories'} · ${receiptForm.week} · ${receiptForm.weekType}) totaling ${formatCurrency(grandTotal, currency)} via Journal ${res.entryNumber}.`,
        });
      }

      setReceiptOpen(false);
      setEditingReceipt(null);
      setReceiptForm((prev) => ({
        ...prev,
        items: [createReceiptLineItem(activeIncomeCategories[0]?.label || INCOME_CATEGORIES[0].label)],
        payerName: '',
        notes: '',
      }));
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save receipt.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteReceipt = async () => {
    if (!profile || !deletingReceipt) return;
    setSaving(true);
    setBanner(null);
    try {
      await deleteIncomeReceipt(deletingReceipt, profile);
      setBanner({
        type: 'success',
        message: `Deleted Income Receipt ${deletingReceipt.receiptNumber} and its linked journal entry.`,
      });
      if (viewingReceipt?.id === deletingReceipt.id) {
        setViewingReceipt(null);
      }
      setDeletingReceipt(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to delete receipt.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveIncomeCategories = async (updated: IncomeCategoryOption[]) => {
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      await saveIncomeCategories(updated, profile);
      setBanner({
        type: 'success',
        message: `Saved income categories (${updated.length} active).`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to update income categories.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateVoucher = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    if (voucherForm.items.length === 0) {
      setBanner({ type: 'error', message: 'Add at least one payment voucher entry.' });
      return;
    }

    const mappedItems: PaymentVoucherItem[] = [];
    for (let idx = 0; idx < voucherForm.items.length; idx++) {
      const row = voucherForm.items[idx];
      const desc = row.description.trim();
      const amt = Number(row.amount);
      if (desc.length < 2) {
        setBanner({
          type: 'error',
          message: `Enter a clear item description / narration for Entry #${idx + 1}.`,
        });
        return;
      }
      if (!Number.isFinite(amt) || amt <= 0) {
        setBanner({
          type: 'error',
          message: `Enter a valid amount greater than zero for Entry #${idx + 1}.`,
        });
        return;
      }
      const accMeta = mergedActiveAccounts.find((a) => a.code === row.debitAccountCode);
      mappedItems.push({
        description: desc,
        debitAccountCode: row.debitAccountCode,
        debitAccountName: accMeta?.name || row.debitAccountCode,
        amount: amt,
      });
    }

    const grandTotal = mappedItems.reduce((sum, item) => sum + item.amount, 0);

    setSaving(true);
    setBanner(null);
    try {
      if (editingVoucher) {
        const res = await updatePaymentVoucher(
          editingVoucher,
          {
            voucherDate: voucherForm.voucherDate,
            payeeName: voucherForm.payeeName,
            chequeNumber: voucherForm.chequeNumber,
            creditAccountCode: voucherForm.creditAccountCode,
            ministryAccount: voucherForm.ministryAccount,
            items: mappedItems,
            postMode: voucherForm.postMode,
          },
          profile,
          accounts
        );
        setBanner({
          type: 'success',
          message:
            res.status === 'posted'
              ? `Updated & posted Payment Voucher ${editingVoucher.voucherNumber} totaling ${formatCurrency(grandTotal, currency)} to the ledger via ${res.entryNumber}. Posted Expenditure has been updated.`
              : `Updated Payment Voucher ${editingVoucher.voucherNumber} (${mappedItems.length} ${mappedItems.length === 1 ? 'entry' : 'entries'}) totaling ${formatCurrency(grandTotal, currency)}.`,
        });
      } else {
        const res = await createPaymentVoucher(
          {
            voucherDate: voucherForm.voucherDate,
            payeeName: voucherForm.payeeName,
            chequeNumber: voucherForm.chequeNumber,
            creditAccountCode: voucherForm.creditAccountCode,
            ministryAccount: voucherForm.ministryAccount,
            items: mappedItems,
            postMode: voucherForm.postMode,
          },
          profile,
          accounts
        );
        setBanner({
          type: 'success',
          message:
            res.status === 'posted'
              ? `Posted Payment Voucher ${res.voucherNumber} (${mappedItems.length} ${mappedItems.length === 1 ? 'entry' : 'entries'}) for ${voucherForm.payeeName} totaling ${formatCurrency(grandTotal, currency)} via ${res.entryNumber}. Posted Expenditure updated.`
              : res.status === 'submitted'
                ? `Submitted Payment Voucher ${res.voucherNumber} totaling ${formatCurrency(grandTotal, currency)} for approval. Approve & Post it in Payment Vouchers to reflect in Posted Expenditure.`
                : `Saved Draft Payment Voucher ${res.voucherNumber} totaling ${formatCurrency(grandTotal, currency)}.`,
        });
      }

      setVoucherOpen(false);
      setEditingVoucher(null);
      setVoucherForm({
        voucherDate: todayIsoDate(),
        payeeName: '',
        chequeNumber: '',
        creditAccountCode: '1010',
        ministryAccount: 'General Assembly',
        items: [createVoucherLineItem('5010')],
        postMode: isAdmin ? 'post_now' : 'submit',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save voucher.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteVoucher = async () => {
    if (!profile || !deletingVoucher) return;
    setSaving(true);
    setBanner(null);
    try {
      await deletePaymentVoucher(deletingVoucher, profile);
      setBanner({
        type: 'success',
        message: `Deleted ${deletingVoucher.status} Payment Voucher ${deletingVoucher.voucherNumber}.`,
      });
      if (viewingVoucher?.id === deletingVoucher.id) {
        setViewingVoucher(null);
      }
      setDeletingVoucher(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to delete payment voucher.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleApproveVoucher = async (v: PaymentVoucher) => {
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      await approvePaymentVoucher(v, profile);
      setBanner({ type: 'success', message: `Approved voucher ${v.voucherNumber}. Ready for ledger posting.` });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Approval blocked.' });
    } finally {
      setSaving(false);
    }
  };

  const handleApproveAndPostVoucher = async (v: PaymentVoucher) => {
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      const jeNum = await approveAndPostPaymentVoucher(v, accounts, profile);
      setBanner({
        type: 'success',
        message: `Approved & posted ${v.voucherNumber} (${formatCurrency(v.amount, currency)}) to the double-entry ledger via ${jeNum}. Posted Expenditure has been updated.`,
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to approve and post voucher.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRejectVoucherSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !rejectingVoucher) return;
    setSaving(true);
    setBanner(null);
    try {
      await rejectPaymentVoucher(rejectingVoucher, rejectReason, profile);
      setBanner({ type: 'info', message: `Rejected voucher ${rejectingVoucher.voucherNumber}.` });
      setRejectingVoucher(null);
      setRejectReason('');
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Unable to reject voucher.' });
    } finally {
      setSaving(false);
    }
  };

  const handlePostVoucher = async (v: PaymentVoucher) => {
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      const jeNum = await postApprovedVoucherToJournal(v, accounts, profile);
      setBanner({ type: 'success', message: `Posted ${v.voucherNumber} to double-entry ledger via ${jeNum}.` });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Posting failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleReverseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !reversingEntry) return;
    setSaving(true);
    setBanner(null);
    try {
      const revNum = await reverseJournalEntry(
        reversingEntry.id,
        reversingEntry,
        reversalReason,
        profile
      );
      setBanner({
        type: 'success',
        message: `Posted compensating reversal entry ${revNum} for ${reversingEntry.entryNumber}. Original entry remains immutable.`,
      });
      setReversingEntry(null);
      setReversalReason('');
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Reversal failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateDeposit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    try {
      await createBankDeposit({ ...depositForm, amount: Number(depositForm.amount) }, profile);
      setBanner({ type: 'success', message: `Recorded bank deposit slip ${depositForm.slipReference}.` });
      setDepositOpen(false);
      setDepositForm({ ...depositForm, slipReference: '', amount: '', notes: '' });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Deposit failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCreateBudget = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    const acc = accounts.find((a) => a.code === budgetForm.accountCode);
    setSaving(true);
    try {
      await createBudgetAllocation(
        {
          fiscalYear: budgetForm.fiscalYear,
          period: budgetForm.period,
          accountCode: budgetForm.accountCode,
          accountName: acc?.name || budgetForm.accountCode,
          ministryAccount: budgetForm.ministryAccount,
          allocatedAmount: Number(budgetForm.allocatedAmount),
          notes: budgetForm.notes,
        },
        profile
      );
      setBanner({ type: 'success', message: `Saved budget allocation for ${acc?.name || budgetForm.accountCode}.` });
      setBudgetOpen(false);
      setBudgetForm({ ...budgetForm, allocatedAmount: '', notes: '' });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Budget save failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleExportFinanceExcel = async () => {
    if (!profile) return;
    const rows = journalEntries.map((je) => ({
      'Journal No': je.entryNumber,
      Date: je.entryDate,
      Type: je.referenceType,
      Description: je.description,
      Status: je.status,
      'Total Debit': je.totalDebit,
      'Total Credit': je.totalCredit,
      'Posted By': je.postedByName || je.postedByUid,
    }));
    exportToExcel(rows, `cop-zion-ledger-${todayIsoDate()}.xlsx`, 'General Ledger');
    await logAuditEvent({
      actorUid: profile.uid,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'EXPORT_FINANCE_LEDGER',
      module: 'Finance',
      summary: `Exported ${rows.length} journal entries to Excel`,
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Finance & Double-Entry Accounting"
        description="Balanced general ledger, tithes & offerings receipts, multi-signatory payment vouchers, bank reconciliation, and budgets."
        accent="emerald"
        icon={<Landmark className="w-5 h-5" />}
        actions={
          <>
            <button type="button" onClick={handleExportFinanceExcel} className={secondaryBtnClass}>
              <FileSpreadsheet className="w-4 h-4" />
              Export Ledger
            </button>
            <button type="button" onClick={() => window.print()} className={secondaryBtnClass}>
              <Printer className="w-4 h-4" />
              Print Statement
            </button>
            {canManage && (
              <>
                <button
                  type="button"
                  onClick={openNewVoucherModal}
                  className={secondaryBtnClass}
                >
                  <Plus className="w-4 h-4" />
                  Payment Voucher
                </button>
                <button
                  type="button"
                  onClick={openNewReceiptModal}
                  className={primaryBtnClass}
                >
                  <Plus className="w-4 h-4" />
                  Record Income Receipt
                </button>
              </>
            )}
          </>
        }
      />

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <KpiTile
            label="Posted Income (Tithes & Offerings)"
            value={formatCurrency(financialSummary.totalPostedIncome, currency)}
            tone="positive"
            icon={<TrendingUp className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Posted Expenditure"
            value={formatCurrency(financialSummary.totalPostedExpense, currency)}
            tone="danger"
            icon={<TrendingDown className="w-4 h-4" />}
            subtext={
              financialSummary.pendingVoucherCount > 0
                ? `Pending posting: ${formatCurrency(financialSummary.pendingExpenditure, currency)} (${financialSummary.pendingVoucherCount})`
                : `${financialSummary.postedVoucherCount} posted ${financialSummary.postedVoucherCount === 1 ? 'voucher' : 'vouchers'}`
            }
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Net Assembly Surplus"
            value={formatCurrency(financialSummary.netSurplus, currency)}
            tone="primary"
            icon={<Scale className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Reconciled Bank Deposits"
            value={formatCurrency(financialSummary.reconciledDeposits, currency)}
            tone="teal"
            icon={<Building2 className="w-4 h-4" />}
            subtext={`Total lodged: ${formatCurrency(financialSummary.totalDeposits, currency)}`}
          />
        </StaggerItem>
      </StaggerGrid>

      {/* Finance Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1.5 bg-white/90 dark:bg-[#111c33]/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 rounded-xl shadow-2xs w-fit">
        {(
          [
            { k: 'statements', label: 'Income & Expenditure Statement' },
            { k: 'receipts', label: `Income Receipts (${transactions.length})` },
            { k: 'vouchers', label: `Payment Vouchers (${paymentVouchers.length})` },
            { k: 'ledger', label: `Journal Ledger (${journalEntries.length})` },
            { k: 'coa', label: 'Chart of Accounts' },
            { k: 'deposits', label: 'Bank Reconciliation' },
            { k: 'budgets', label: 'Budgets' },
          ] as const
        ).map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setTab(t.k)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-all cursor-pointer ${
              tab === t.k
                ? 'bg-emerald-700 dark:bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/70'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. Statements */}
      {tab === 'statements' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SectionCard
            title="Income Summary by Approved Category"
            subtitle="Posted tithes, missions, and ministry receipts"
            accent="emerald"
          >
            {Object.keys(financialSummary.incomeByCategory).length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">No posted income receipts yet.</p>
            ) : (
              <div className="space-y-3 text-sm">
                {Object.entries(financialSummary.incomeByCategory).map(([cat, amt]) => {
                  const pct =
                    financialSummary.totalPostedIncome > 0
                      ? Math.min(100, Math.round((amt / financialSummary.totalPostedIncome) * 100))
                      : 0;
                  return (
                    <div key={cat} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-800 dark:text-slate-200 font-medium">{cat}</span>
                        <span className="font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(amt, currency)}
                        </span>
                      </div>
                      <AnimatedProgressBar
                        percent={pct}
                        barClass="bg-gradient-to-r from-emerald-500 to-teal-400"
                      />
                    </div>
                  );
                })}
                <div className="pt-3 mt-2 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between font-semibold text-slate-950 dark:text-slate-100">
                  <span>Total Posted Income</span>
                  <span className="font-mono tabular-nums text-emerald-800 dark:text-emerald-400">
                    {formatCurrency(financialSummary.totalPostedIncome, currency)}
                  </span>
                </div>
              </div>
            )}
          </SectionCard>

          <SectionCard
            title="Trial Balance (Active Ledger Accounts)"
            subtitle="Balanced debit and credit totals across posted journals"
            accent="cobalt"
          >
            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {Object.entries(financialSummary.accountBalances)
                .sort(([codeA], [codeB]) => codeA.localeCompare(codeB))
                .map(([code, bal]) => {
                  const accName =
                    accounts.find((a) => a.code === code)?.name ||
                    DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === code)?.name ||
                    code;
                  return (
                    <div key={code} className="py-2.5 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-mono text-blue-700 dark:text-blue-300 font-medium mr-2">{code}</span>
                        <span className="font-medium text-slate-900 dark:text-slate-100">{accName}</span>
                      </div>
                      <div className="font-mono tabular-nums text-right shrink-0">
                        <span className="text-slate-700 dark:text-slate-300 mr-3">Dr {bal.debit.toFixed(2)}</span>
                        <span className="text-slate-700 dark:text-slate-300">Cr {bal.credit.toFixed(2)}</span>
                      </div>
                    </div>
                  );
                })}
              {Object.keys(financialSummary.accountBalances).length === 0 && (
                <p className="text-sm text-slate-500 dark:text-slate-400">Post a receipt or voucher to populate ledger balances.</p>
              )}
            </div>
          </SectionCard>
        </div>
      )}

      {/* 2. Income Receipts */}
      {tab === 'receipts' && (
        transactions.length === 0 ? (
          <EmptyState
            title="No income receipts posted"
            description="Record Tithes, Missions Offering, Freewill Offering, Evening Service, Local Offering, FundRaising, PENTSOS, PU Offering, GPCC, Welfare, or Ministry offerings."
          />
        ) : (
          <div className="surface-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Receipt No</th>
                    <th className="py-3 px-4">Date / Week</th>
                    <th className="py-3 px-4">Income Categories</th>
                    <th className="py-3 px-4">Payer / Method</th>
                    <th className="py-3 px-4 text-right">Amount</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {[...transactions]
                    .sort((a, b) => {
                      const d = b.transactionDate.localeCompare(a.transactionDate);
                      return d !== 0 ? d : b.receiptNumber.localeCompare(a.receiptNumber);
                    })
                    .map((t) => {
                      const lineItems = t.items && t.items.length > 0 ? t.items : null;
                      return (
                        <tr key={t.id} className="hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20 transition-colors">
                          <td className="py-3 px-4">
                            <button
                              type="button"
                              onClick={() => {
                                setAutoPrintReceipt(false);
                                setViewingReceipt(t);
                              }}
                              className="font-mono text-xs text-emerald-800 dark:text-emerald-400 font-semibold hover:underline cursor-pointer"
                            >
                              {t.receiptNumber}
                            </button>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono text-xs text-slate-700 dark:text-slate-300">
                              {t.transactionDate}
                            </div>
                            {(t.week || t.weekType) && (
                              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {[t.week, t.weekType].filter(Boolean).join(' · ')}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {lineItems && lineItems.length > 1 ? (
                              <div className="space-y-0.5">
                                <div className="font-medium text-slate-950 dark:text-slate-100">
                                  {lineItems.length} Income Categories
                                </div>
                                <div className="text-xs text-slate-500 dark:text-slate-400 max-w-xs truncate">
                                  {lineItems
                                    .map((i) =>
                                      isMinistryAccountCode(i.creditAccountCode) && i.ministryAccount
                                        ? `${i.ministryAccount} (${i.creditAccountCode})`
                                        : i.category
                                    )
                                    .join(', ')}
                                </div>
                              </div>
                            ) : (
                              <div>
                                <div className="font-medium text-slate-950 dark:text-slate-100">
                                  {lineItems ? lineItems[0].category : t.category}{' '}
                                  <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                                    ({lineItems ? lineItems[0].creditAccountCode : t.creditAccountCode})
                                  </span>
                                </div>
                                {isMinistryAccountCode(
                                  lineItems ? lineItems[0].creditAccountCode : t.creditAccountCode
                                ) && (
                                  <div className="text-xs text-indigo-700 dark:text-indigo-300">
                                    {(lineItems ? lineItems[0].ministryAccount : t.ministryAccount) || 'General Assembly'}
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="text-slate-900 dark:text-slate-100">{t.payerName || 'Assembly Collection'}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">{t.paymentMethod}</div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                            {formatCurrency(t.amount, currency)}
                          </td>
                          <td className="py-3 px-4">
                            <StatusText
                              label={t.status}
                              tone={t.status === 'Posted' ? 'positive' : 'danger'}
                            />
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                title="View receipt"
                                aria-label={`View ${t.receiptNumber}`}
                                onClick={() => {
                                  setAutoPrintReceipt(false);
                                  setViewingReceipt(t);
                                }}
                                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Print receipt"
                                aria-label={`Print ${t.receiptNumber}`}
                                onClick={() => {
                                  setViewingReceipt(t);
                                  setAutoPrintReceipt(true);
                                }}
                                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                              {canManage && t.status === 'Posted' && (
                                <button
                                  type="button"
                                  title="Edit receipt"
                                  aria-label={`Edit ${t.receiptNumber}`}
                                  onClick={() => openEditReceiptModal(t)}
                                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {canManage && (
                                <button
                                  type="button"
                                  title="Delete receipt"
                                  aria-label={`Delete ${t.receiptNumber}`}
                                  onClick={() => setDeletingReceipt(t)}
                                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                </tbody>
              </table>
            </div>
          </div>
        )
      )}

      {/* 3. Payment Vouchers */}
      {tab === 'vouchers' && (
        <div className="space-y-4">
          {/* Actionable Pending Posting Callout */}
          {financialSummary.awaitingPostCount > 0 && (
            <div className="rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-500/30 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div>
                  <span className="font-semibold">
                    {financialSummary.awaitingPostCount}{' '}
                    {financialSummary.awaitingPostCount === 1 ? 'voucher' : 'vouchers'} totaling{' '}
                    <span className="font-mono tabular-nums font-bold">
                      {formatCurrency(financialSummary.awaitingPostExpenditure, currency)}
                    </span>{' '}
                    {financialSummary.awaitingPostCount === 1 ? 'is' : 'are'} awaiting posting.
                  </span>{' '}
                  <span className="text-amber-800 dark:text-amber-200/90">
                    Click <strong>Approve &amp; Post</strong> or <strong>Post to Ledger</strong> below so it reflects in Posted Expenditure and the General Ledger.
                  </span>
                </div>
              </div>
              {voucherStatusFilter !== 'pending' && (
                <button
                  type="button"
                  onClick={() => setVoucherStatusFilter('pending')}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold transition-colors cursor-pointer shrink-0"
                >
                  Show Pending ({voucherFilterCounts.pending})
                </button>
              )}
            </div>
          )}

          {/* Filter, Search & Action Toolbar */}
          <div className="surface-card p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { k: 'all', label: 'All', count: voucherFilterCounts.all },
                  { k: 'pending', label: 'Pending Posting', count: voucherFilterCounts.pending },
                  { k: 'posted', label: 'Posted', count: voucherFilterCounts.posted },
                  { k: 'draft', label: 'Draft', count: voucherFilterCounts.draft },
                  { k: 'rejected', label: 'Rejected / Reversed', count: voucherFilterCounts.rejected },
                ] as const
              ).map((f) => {
                const active = voucherStatusFilter === f.k;
                return (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setVoucherStatusFilter(f.k)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-950 shadow-2xs'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    {f.label}{' '}
                    <span
                      className={`font-mono tabular-nums ml-1 ${
                        active
                          ? 'text-slate-300 dark:text-slate-600'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      ({f.count})
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative flex-1 sm:flex-initial sm:w-64">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={voucherSearch}
                  onChange={(e) => setVoucherSearch(e.target.value)}
                  placeholder="Search PV no, payee, cheque..."
                  className={`${inputClass} pl-8 py-1.5 text-xs`}
                />
              </div>
              {canManage && (
                <button
                  type="button"
                  onClick={openNewVoucherModal}
                  className={`${primaryBtnClass} text-xs py-2`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Raise Voucher
                </button>
              )}
            </div>
          </div>

          {paymentVouchers.length === 0 ? (
            <EmptyState
              title="No payment vouchers created"
              description="Raise an expenditure payment voucher to record disbursements and post them to the general ledger."
            />
          ) : filteredVouchers.length === 0 ? (
            <EmptyState
              title="No matching payment vouchers"
              description="Try clearing the search query or switching the status filter above."
            />
          ) : (
            <div className="surface-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-4 whitespace-nowrap">Voucher &amp; Date</th>
                      <th className="py-3 px-4 min-w-[220px]">Payee &amp; Narration</th>
                      <th className="py-3 px-4 min-w-[190px]">Accounts (Dr / Cr)</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Amount</th>
                      <th className="py-3 px-4 min-w-[165px]">Status &amp; Officers</th>
                      <th className="py-3 px-4 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {filteredVouchers.map((v) => {
                      const isSelf = v.submittedByUid === profile?.uid;
                      const canApproveThis = canApprove && (!isSelf || isAdmin);
                      const lineItems = v.items && v.items.length > 0 ? v.items : null;
                      const debitCodes = lineItems
                        ? Array.from(new Set(lineItems.map((i) => i.debitAccountCode)))
                        : [v.expenseAccountCode];
                      const primaryDebitCode = debitCodes[0];
                      const primaryDebitName =
                        mergedActiveAccounts.find((a) => a.code === primaryDebitCode)?.name ||
                        lineItems?.[0]?.debitAccountName ||
                        primaryDebitCode;
                      const creditAccName =
                        mergedActiveAccounts.find((a) => a.code === v.creditAccountCode)?.name ||
                        v.creditAccountCode;

                      return (
                        <tr
                          key={v.id}
                          className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors align-top"
                        >
                          {/* 1. Voucher & Date */}
                          <td className="py-3.5 px-4 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setAutoPrintVoucher(false);
                                setViewingVoucher(v);
                              }}
                              className="font-mono text-xs font-bold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              {v.voucherNumber}
                            </button>
                            <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                              {v.voucherDate}
                            </div>
                            {v.chequeNumber && (
                              <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300 mt-0.5">
                                Chq #{v.chequeNumber}
                              </div>
                            )}
                          </td>

                          {/* 2. Payee & Narration */}
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-slate-950 dark:text-slate-100 leading-snug">
                              {v.payeeName}
                            </div>
                            <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-2 max-w-sm leading-relaxed">
                              {lineItems && lineItems.length > 1
                                ? `${lineItems[0].description} (+${lineItems.length - 1} more ${lineItems.length - 1 === 1 ? 'entry' : 'entries'})`
                                : v.description}
                            </div>
                          </td>

                          {/* 3. Accounts (Dr / Cr) */}
                          <td className="py-3.5 px-4 text-xs">
                            <div className="flex items-baseline gap-1.5 text-slate-800 dark:text-slate-200">
                              <span className="font-mono font-semibold text-indigo-700 dark:text-indigo-300 shrink-0">
                                Dr {primaryDebitCode}
                              </span>
                              <span className="text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                                {debitCodes.length > 1
                                  ? `+${debitCodes.length - 1} more ${debitCodes.length - 1 === 1 ? 'acct' : 'accts'}`
                                  : primaryDebitName}
                              </span>
                            </div>
                            <div className="flex items-baseline gap-1.5 mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <span className="font-mono font-medium shrink-0">
                                Cr {v.creditAccountCode}
                              </span>
                              <span className="truncate max-w-[160px]">{creditAccName}</span>
                            </div>
                          </td>

                          {/* 4. Amount */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="font-mono tabular-nums font-bold text-slate-950 dark:text-slate-100">
                              {formatCurrency(v.amount, currency)}
                            </div>
                            {lineItems && lineItems.length > 1 && (
                              <div className="text-[11px] text-slate-400 dark:text-slate-500 mt-0.5">
                                {lineItems.length} line entries
                              </div>
                            )}
                          </td>

                          {/* 5. Status & Officers */}
                          <td className="py-3.5 px-4 text-xs">
                            <StatusText
                              label={v.status.toUpperCase()}
                              tone={
                                v.status === 'posted'
                                  ? 'positive'
                                  : v.status === 'approved'
                                    ? 'info'
                                    : v.status === 'rejected' || v.status === 'reversed'
                                      ? 'danger'
                                      : 'warning'
                              }
                            />
                            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                              By: {v.submittedByName || 'Officer'}
                            </div>
                            {v.firstApproverName && (
                              <div className="text-[11px] text-emerald-700 dark:text-emerald-400">
                                Approved: {v.firstApproverName}
                              </div>
                            )}
                            {v.rejectionReason && (
                              <div className="text-[11px] text-rose-700 dark:text-rose-400 line-clamp-1">
                                Reason: {v.rejectionReason}
                              </div>
                            )}
                          </td>

                          {/* 6. Actions */}
                          <td className="py-3.5 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {/* Primary Workflow Actions */}
                              {v.status === 'draft' && canManage && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => profile && void submitPaymentVoucher(v, profile)}
                                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border border-blue-200/80 dark:border-blue-500/30 hover:bg-blue-100 dark:hover:bg-blue-900/50 transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  Submit
                                </button>
                              )}

                              {v.status === 'submitted' && canApprove && (
                                <>
                                  {canApproveThis ? (
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => handleApproveAndPostVoucher(v)}
                                      title="Approve voucher and post immediately to the General Ledger"
                                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                                    >
                                      <CheckCheck className="w-3.5 h-3.5" />
                                      Approve &amp; Post
                                    </button>
                                  ) : (
                                    <span
                                      title="Separation of duties: a second authorized finance officer must approve"
                                      className="text-[11px] font-medium text-amber-700 dark:text-amber-300 px-1.5"
                                    >
                                      Awaiting 2nd Officer
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    disabled={saving}
                                    title="Reject voucher"
                                    aria-label={`Reject ${v.voucherNumber}`}
                                    onClick={() => setRejectingVoucher(v)}
                                    className="p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    <XCircle className="w-4 h-4" />
                                  </button>
                                </>
                              )}

                              {v.status === 'approved' && canManage && (
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => handlePostVoucher(v)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
                                >
                                  <BookOpen className="w-3.5 h-3.5" />
                                  Post to Ledger
                                </button>
                              )}

                              <span
                                className="h-4 w-px bg-slate-200 dark:bg-slate-700/80 mx-0.5"
                                aria-hidden="true"
                              />

                              {/* Document Utility Icons */}
                              <button
                                type="button"
                                title="View voucher"
                                aria-label={`View ${v.voucherNumber}`}
                                onClick={() => {
                                  setAutoPrintVoucher(false);
                                  setViewingVoucher(v);
                                }}
                                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-sky-400 hover:bg-blue-50 dark:hover:bg-blue-950/40 transition-colors cursor-pointer"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                title="Print voucher"
                                aria-label={`Print ${v.voucherNumber}`}
                                onClick={() => {
                                  setViewingVoucher(v);
                                  setAutoPrintVoucher(true);
                                }}
                                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-emerald-700 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors cursor-pointer"
                              >
                                <Printer className="w-4 h-4" />
                              </button>
                              {v.status === 'draft' && canManage && (
                                <button
                                  type="button"
                                  title="Edit draft voucher"
                                  aria-label={`Edit ${v.voucherNumber}`}
                                  onClick={() => openEditVoucherModal(v)}
                                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                              )}
                              {(v.status === 'draft' || v.status === 'rejected') && canManage && (
                                <button
                                  type="button"
                                  title="Delete voucher"
                                  aria-label={`Delete ${v.voucherNumber}`}
                                  onClick={() => setDeletingVoucher(v)}
                                  className="p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Clean Table Summary Footer */}
              <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3 text-xs">
                <span className="text-slate-600 dark:text-slate-400">
                  Showing <strong className="text-slate-900 dark:text-slate-100">{filteredVouchers.length}</strong> of{' '}
                  <strong className="text-slate-900 dark:text-slate-100">{paymentVouchers.length}</strong> payment{' '}
                  {paymentVouchers.length === 1 ? 'voucher' : 'vouchers'}
                </span>
                <div className="flex flex-wrap items-center gap-4">
                  <span className="text-slate-600 dark:text-slate-400">
                    Posted Expenditure:{' '}
                    <strong className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(financialSummary.totalPostedExpense, currency)}
                    </strong>
                  </span>
                  <span className="text-slate-600 dark:text-slate-400">
                    Listed Total:{' '}
                    <strong className="font-mono tabular-nums text-slate-950 dark:text-slate-100">
                      {formatCurrency(filteredVouchersTotal, currency)}
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 4. Immutable Journal Ledger */}
      {tab === 'ledger' && (
        journalEntries.length === 0 ? (
          <EmptyState
            title="No posted journal entries"
            description="Every posted income receipt and payment voucher writes an immutable balanced double-entry journal."
          />
        ) : (
          <StaggerGrid className="space-y-4">
            {[...journalEntries]
              .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime())
              .map((je) => {
                const topAccent =
                  je.referenceType === 'Reversal'
                    ? 'from-amber-500 to-orange-500'
                    : je.status === 'Posted'
                      ? 'from-emerald-600 to-teal-500'
                      : 'from-rose-600 to-red-500';
                return (
                  <StaggerItem key={je.id} className="surface-card overflow-hidden">
                    <div className={`h-1 bg-gradient-to-r ${topAccent}`} />
                    <div className="p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800/80">
                        <div>
                          <span className="font-mono text-xs font-semibold text-blue-700 dark:text-blue-300 mr-2">
                            {je.entryNumber}
                          </span>
                          <span className="text-sm font-semibold text-slate-950 dark:text-slate-100">{je.description}</span>
                          <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                            {je.entryDate} · {je.referenceType} · Posted by {je.postedByName || 'Officer'}
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <StatusText
                            label={je.status}
                            tone={je.status === 'Posted' ? 'positive' : 'danger'}
                          />
                          {je.status === 'Posted' && je.referenceType !== 'Reversal' && canApprove && (
                            <button
                              type="button"
                              onClick={() => {
                                setReversingEntry(je);
                                setReversalReason('');
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-red-700 dark:text-rose-400 hover:underline cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              Post Reversal
                            </button>
                          )}
                        </div>
                      </div>
                      <table className="w-full text-xs mt-3">
                        <thead>
                          <tr className="text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800/80">
                            <th className="py-1.5 text-left">Account</th>
                            <th className="py-1.5 text-left">Memo</th>
                            <th className="py-1.5 text-right">Debit</th>
                            <th className="py-1.5 text-right">Credit</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-50 dark:divide-slate-800/60">
                          {je.lines.map((line, idx) => (
                            <tr key={idx}>
                              <td className="py-2 font-medium text-slate-900 dark:text-slate-100">
                                <span className="font-mono text-blue-700 dark:text-blue-300 mr-1.5">{line.accountCode}</span>
                                {line.accountName}
                              </td>
                              <td className="py-2 text-slate-600 dark:text-slate-300">{line.memo || '—'}</td>
                              <td className="py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                {line.debit > 0 ? formatCurrency(line.debit, currency) : '—'}
                              </td>
                              <td className="py-2 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                                {line.credit > 0 ? formatCurrency(line.credit, currency) : '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </StaggerItem>
                );
              })}
          </StaggerGrid>
        )
      )}

      {/* 5. Chart of Accounts */}
      {tab === 'coa' && (
        <div className="space-y-4">
          {canManage && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setManageCategoriesOpen(true)}
                className={secondaryBtnClass}
              >
                <SlidersHorizontal className="w-4 h-4" />
                Manage Income Categories ({activeIncomeCategories.length})
              </button>
            </div>
          )}

          {/* Dedicated Individual Ministry Accounts Summary */}
          <div className="surface-card p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-800 dark:text-indigo-300">
              <Building2 className="w-4 h-4" />
              Dedicated Ministry Ledger Accounts
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {MINISTRY_ACCOUNTS.map((m) => {
                const bal = financialSummary.accountBalances[m.code];
                const netCredit = bal ? Math.max(0, bal.credit - bal.debit) : 0;
                return (
                  <div
                    key={m.code}
                    className="rounded-xl bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-200/80 dark:border-indigo-500/25 p-3 space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">
                        {m.ministry}
                      </span>
                      <span className="font-mono text-xs font-bold text-indigo-700 dark:text-indigo-300">
                        {m.code}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {m.name}
                    </div>
                    <div className="pt-1 font-mono tabular-nums text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      {formatCurrency(netCredit, currency)}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="surface-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Code</th>
                    <th className="py-3 px-4">Account Name</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Category / Ministry</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {[
                    ...accounts,
                    ...DEFAULT_CHART_OF_ACCOUNTS.filter(
                      (def) => !accounts.some((a) => a.code === def.code)
                    ).map((def) => ({
                      id: `default_${def.code}`,
                      ...def,
                    })),
                  ]
                    .sort((a, b) => a.code.localeCompare(b.code))
                    .map((a) => (
                      <tr key={a.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-2.5 px-4 font-mono text-xs font-medium text-blue-700 dark:text-blue-300">{a.code}</td>
                        <td className="py-2.5 px-4 font-medium text-slate-950 dark:text-slate-100">{a.name}</td>
                        <td className="py-2.5 px-4 text-xs font-medium text-slate-700 dark:text-slate-300">{a.accountType}</td>
                        <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400">
                          {a.category || '—'} · {a.ministry || 'General Assembly'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* 6. Bank Deposits & Reconciliation */}
      {tab === 'deposits' && (
        <div className="space-y-4">
          {canManage && (
            <div className="flex justify-end">
              <button type="button" onClick={() => setDepositOpen(true)} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Log Bank Deposit
              </button>
            </div>
          )}
          {bankDeposits.length === 0 ? (
            <EmptyState
              title="No bank deposits recorded"
              description="Log cash/cheque bank lodgements and mark them reconciled against monthly bank statements."
            />
          ) : (
            <div className="surface-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4">Date</th>
                      <th className="py-3 px-4">Bank &amp; Slip Ref</th>
                      <th className="py-3 px-4 text-right">Amount</th>
                      <th className="py-3 px-4">Reconciliation</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {bankDeposits.map((d) => (
                      <tr key={d.id} className="hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20 transition-colors">
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">{d.depositDate}</td>
                        <td className="py-3 px-4">
                          <div className="font-medium text-slate-950 dark:text-slate-100">{d.bankName}</div>
                          <div className="text-xs font-mono text-slate-500 dark:text-slate-400">Slip: {d.slipReference}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-950 dark:text-slate-100">
                          {formatCurrency(d.amount, currency)}
                        </td>
                        <td className="py-3 px-4">
                          <StatusText
                            label={d.reconciled ? `Reconciled (${d.reconciledDate || ''})` : 'Pending'}
                            tone={d.reconciled ? 'positive' : 'warning'}
                          />
                        </td>
                        <td className="py-3 px-4 text-right">
                          {canManage && (
                            <button
                              type="button"
                              onClick={() => profile && void toggleDepositReconciled(d, profile)}
                              className="text-xs font-medium text-blue-700 dark:text-blue-300 hover:underline cursor-pointer"
                            >
                              {d.reconciled ? 'Mark Pending' : 'Mark Reconciled'}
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
        </div>
      )}

      {/* 7. Budgets vs Actuals */}
      {tab === 'budgets' && (
        <div className="space-y-4">
          {canManage && (
            <div className="flex justify-end">
              <button type="button" onClick={() => setBudgetOpen(true)} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Set Budget Allocation
              </button>
            </div>
          )}
          {budgets.length === 0 ? (
            <EmptyState
              title="No budgets allocated yet"
              description="Define annual or quarterly budget ceilings per expense account and ministry to monitor variance."
            />
          ) : (
            <div className="surface-card overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                      <th className="py-3 px-4">Period</th>
                      <th className="py-3 px-4">Account / Ministry</th>
                      <th className="py-3 px-4 text-right">Allocated</th>
                      <th className="py-3 px-4 text-right">Actual Spent</th>
                      <th className="py-3 px-4 text-right">Remaining</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {budgets.map((b) => {
                      const actual = financialSummary.expenseByAccount[b.accountCode] || 0;
                      const remaining = b.allocatedAmount - actual;
                      const utilPct =
                        b.allocatedAmount > 0 ? Math.min(100, Math.round((actual / b.allocatedAmount) * 100)) : 0;
                      return (
                        <tr key={b.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                          <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300">
                            {b.fiscalYear} · {b.period}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-slate-950 dark:text-slate-100">
                              {b.accountCode} — {b.accountName}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">{b.ministryAccount || 'General Assembly'}</div>
                            <div className="mt-1.5 w-40">
                              <AnimatedProgressBar
                                percent={utilPct}
                                barClass={
                                  remaining < 0
                                    ? 'bg-rose-500'
                                    : utilPct >= 80
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                }
                              />
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {formatCurrency(b.allocatedAmount, currency)}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800 dark:text-slate-200">
                            {formatCurrency(actual, currency)}
                          </td>
                          <td
                            className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                              remaining < 0 ? 'text-red-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {formatCurrency(remaining, currency)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Income Receipt Modal (Create & Edit with Single Unique Receipt Number) */}
      <Modal
        open={receiptOpen}
        onClose={() => {
          setReceiptOpen(false);
          setEditingReceipt(null);
        }}
        title={
          editingReceipt
            ? `Edit Income Receipt — ${editingReceipt.receiptNumber}`
            : 'Record Income Receipt'
        }
        subtitle={
          editingReceipt
            ? 'Updates this receipt and its balanced double-entry journal while keeping the same unique receipt number.'
            : 'Generates one unique receipt number for single or multiple income categories with a balanced double-entry journal.'
        }
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handlePostReceipt} className="space-y-5">
          {/* Live Total Amount Summary Card */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0b1f44] via-[#122f63] to-emerald-900 text-white p-5 shadow-md border border-blue-900/40 dark:border-emerald-500/20">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center shrink-0">
                  <Wallet className="w-6 h-6 text-emerald-300" />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200/90">
                    {editingReceipt
                      ? `Receipt ${editingReceipt.receiptNumber} · Total Amount`
                      : 'Total Receipt Amount'}
                  </p>
                  <p className="mt-0.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-white">
                    {formatCurrency(totalReceiptAmount, currency)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap sm:flex-col sm:items-end gap-x-4 gap-y-1 text-xs text-blue-100/90 border-t sm:border-t-0 pt-3 sm:pt-0 border-white/15">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <CalendarDays className="w-3.5 h-3.5 text-emerald-300" />
                  {receiptForm.transactionDate} · {receiptForm.week}
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-200">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  {receiptForm.weekType}
                </span>
                <span className="inline-flex items-center gap-1.5 text-blue-200/90">
                  <Layers className="w-3.5 h-3.5 text-sky-300" />
                  {receiptForm.items.length}{' '}
                  {receiptForm.items.length === 1 ? 'Income Line' : 'Income Lines'} ·{' '}
                  {receiptForm.paymentMethod}
                </span>
              </div>
            </div>
          </div>

          {/* Section 1: Date, Week, Week Type & Settlement Details */}
          <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/45 border border-slate-200/90 dark:border-slate-700/70 p-4 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <span className="w-6 h-6 rounded-lg bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                <Calendar className="w-3.5 h-3.5" />
              </span>
              Receipt Schedule &amp; Settlement
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Date *</span>
                </label>
                <DatePicker
                  required
                  value={receiptForm.transactionDate}
                  onChange={(val) =>
                    setReceiptForm((prev) => ({
                      ...prev,
                      transactionDate: val,
                      week: getWeekOfMonthLabel(val),
                    }))
                  }
                  placeholder="Select receipt date"
                />
              </div>

              <div>
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <CalendarDays className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                  <span>Week *</span>
                </label>
                <select
                  required
                  value={receiptForm.week}
                  onChange={(e) =>
                    setReceiptForm((prev) => ({
                      ...prev,
                      week: e.target.value as ReceiptWeek,
                    }))
                  }
                  className={inputClass}
                >
                  {RECEIPT_WEEKS.map((w) => (
                    <option key={w} value={w}>
                      {w}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Week Type *</span>
                </label>
                <select
                  required
                  value={receiptForm.weekType}
                  onChange={(e) =>
                    setReceiptForm((prev) => ({
                      ...prev,
                      weekType: e.target.value as WeekType,
                    }))
                  }
                  className={inputClass}
                >
                  {WEEK_TYPES.map((wt) => (
                    <option key={wt} value={wt}>
                      {wt}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <CreditCard className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  <span>Payment Method</span>
                </label>
                <select
                  value={receiptForm.paymentMethod}
                  onChange={(e) =>
                    setReceiptForm((prev) => ({
                      ...prev,
                      paymentMethod: e.target.value as PaymentMethod,
                    }))
                  }
                  className={inputClass}
                >
                  {PAYMENT_METHODS.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <Landmark className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Debit Asset Account</span>
                </label>
                <select
                  value={receiptForm.debitAccountCode}
                  onChange={(e) =>
                    setReceiptForm((prev) => ({
                      ...prev,
                      debitAccountCode: e.target.value,
                    }))
                  }
                  className={inputClass}
                >
                  {assetAccounts.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} — {a.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <UserCheck className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Payer / Batch Reference</span>
                </label>
                <input
                  value={receiptForm.payerName}
                  onChange={(e) =>
                    setReceiptForm((prev) => ({ ...prev, payerName: e.target.value }))
                  }
                  placeholder="Member name or Sunday Service Offering Batch"
                  className={inputClass}
                />
              </div>
            </div>
          </div>

          {/* Section 2: Multi-Item Income Categories & Amounts */}
          <div className="rounded-xl bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200/80 dark:border-emerald-500/25 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                <span className="w-6 h-6 rounded-lg bg-emerald-100 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <Layers className="w-3.5 h-3.5" />
                </span>
                Income Categories &amp; Amounts
              </div>
              <div className="flex items-center gap-2">
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setManageCategoriesOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors cursor-pointer"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Manage Categories
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleAddReceiptLine}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 dark:bg-emerald-500 dark:hover:bg-emerald-400 text-white dark:text-slate-950 shadow-xs transition-colors cursor-pointer"
                >
                  <PlusCircle className="w-3.5 h-3.5" />
                  Add More
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {receiptForm.items.map((item, idx) => {
                const rowCategoryOptions = activeIncomeCategories.some(
                  (c) => c.label === item.category
                )
                  ? activeIncomeCategories
                  : [
                      ...activeIncomeCategories,
                      {
                        label: item.category,
                        accountCode:
                          INCOME_CATEGORIES.find((c) => c.label === item.category)?.accountCode ||
                          '4030',
                      },
                    ];
                const catMeta = rowCategoryOptions.find((c) => c.label === item.category);
                const isMinistryIncome = item.category === MINISTRY_INCOME_CATEGORY;
                const isSharedLocalFundraising =
                  catMeta?.accountCode === SHARED_LOCAL_FUNDRAISING_CODE;

                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 p-3.5 space-y-3 shadow-2xs"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-7">
                        <label className={`${labelClass} flex items-center gap-1.5`}>
                          <Tag className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>
                            Income Category {receiptForm.items.length > 1 ? `#${idx + 1}` : ''} *
                          </span>
                        </label>
                        <select
                          value={item.category}
                          onChange={(e) =>
                            handleUpdateReceiptLine(item.id, { category: e.target.value })
                          }
                          className={inputClass}
                        >
                          {rowCategoryOptions.map((c) => (
                            <option key={c.label} value={c.label}>
                              {c.label} ({c.accountCode})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-4">
                        <label className={`${labelClass} flex items-center gap-1.5`}>
                          <Banknote className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          <span>Amount ({currency}) *</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          placeholder="0.00"
                          value={item.amount}
                          onChange={(e) =>
                            handleUpdateReceiptLine(item.id, { amount: e.target.value })
                          }
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveReceiptLine(item.id)}
                          title={
                            receiptForm.items.length > 1
                              ? 'Delete income category line'
                              : 'Clear income line'
                          }
                          aria-label={`Delete income line ${idx + 1}`}
                          className="h-[38px] w-full sm:w-[38px] inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {isSharedLocalFundraising && (
                      <div className="flex items-center gap-1.5 text-xs text-teal-800 dark:text-teal-300 bg-teal-50/80 dark:bg-teal-950/40 border border-teal-200/70 dark:border-teal-500/25 rounded-lg px-2.5 py-1.5">
                        <Info className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          Posts to shared account <strong className="font-mono">4150</strong> — Local Offering &amp; FundRaising.
                        </span>
                      </div>
                    )}

                    {isMinistryIncome && (() => {
                      const selectedMinistry =
                        item.ministryAccount && item.ministryAccount !== 'General Assembly'
                          ? item.ministryAccount
                          : ministryAccountOptions[0]?.ministry || 'Children';
                      const selectedMeta =
                        ministryAccountOptions.find(
                          (m) => m.ministry.toLowerCase() === selectedMinistry.toLowerCase()
                        ) || MINISTRY_ACCOUNTS[0];
                      return (
                        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
                          <label className={`${labelClass} flex items-center gap-1.5`}>
                            <Building2 className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            <span>Select Ministry Account *</span>
                          </label>
                          <select
                            required
                            value={selectedMinistry}
                            onChange={(e) =>
                              handleUpdateReceiptLine(item.id, {
                                ministryAccount: e.target.value,
                              })
                            }
                            className={inputClass}
                          >
                            {ministryAccountOptions.map((m) => (
                              <option key={m.ministry} value={m.ministry}>
                                {m.ministry} ({m.code} — {m.name})
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1.5 text-xs text-indigo-800 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/40 border border-indigo-200/70 dark:border-indigo-500/25 rounded-lg px-2.5 py-1.5">
                            <Building2 className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Posts directly to account{' '}
                              <strong className="font-mono">{selectedMeta.code}</strong> —{' '}
                              {selectedMeta.name}.
                            </span>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>

            {/* Footer bar inside Income Breakdown card with Add More & Running Total */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-emerald-200/70 dark:border-emerald-500/20">
              <button
                type="button"
                onClick={handleAddReceiptLine}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:text-emerald-950 dark:hover:text-emerald-200 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add another income category
              </button>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Total ({receiptForm.items.length} {receiptForm.items.length === 1 ? 'item' : 'items'}):
                </span>
                <span className="font-mono tabular-nums font-bold text-emerald-800 dark:text-emerald-300">
                  {formatCurrency(totalReceiptAmount, currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Optional Notes */}
          <div>
            <label className={`${labelClass} flex items-center gap-1.5`}>
              <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Notes / Service Remarks (Optional)</span>
            </label>
            <input
              value={receiptForm.notes}
              onChange={(e) =>
                setReceiptForm((prev) => ({ ...prev, notes: e.target.value }))
              }
              placeholder="Optional treasury counting notes or service remarks"
              className={inputClass}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setReceiptOpen(false);
                setEditingReceipt(null);
              }}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              <CheckCircle2 className="w-4 h-4" />
              {saving
                ? editingReceipt
                  ? 'Saving...'
                  : 'Posting...'
                : editingReceipt
                  ? 'Save Receipt Changes'
                  : 'Post Balanced Receipt'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Payment Voucher Modal (Multi-Entry with Single Unique Voucher Number & Linked Receipt Accounts) */}
      <Modal
        open={voucherOpen}
        onClose={() => {
          setVoucherOpen(false);
          setEditingVoucher(null);
        }}
        title={
          editingVoucher
            ? `Edit Payment Voucher — ${editingVoucher.voucherNumber}`
            : 'Raise Payment Voucher'
        }
        subtitle={
          editingVoucher
            ? 'Updates this draft payment voucher while preserving its unique voucher number.'
            : 'Generates one unique payment voucher number for single or multiple disbursement entries linked to receipt or expense accounts.'
        }
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleCreateVoucher} className="space-y-5">
          {/* Live Total Payment Voucher Amount Hero Card */}
          <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-[#0b1f44] via-[#1c2b59] to-[#4c1d2e] text-white p-5 shadow-md border border-blue-900/40 dark:border-rose-500/20">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-6 h-6 text-amber-300" />
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-amber-200/90">
                    {editingVoucher
                      ? `Voucher ${editingVoucher.voucherNumber} · Total Amount`
                      : 'Total Payment Voucher Amount'}
                  </p>
                  <p className="mt-0.5 text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight text-white">
                    {formatCurrency(totalVoucherAmount, currency)}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap sm:flex-col sm:items-end gap-x-4 gap-y-1 text-xs text-blue-100/90 border-t sm:border-t-0 pt-3 sm:pt-0 border-white/15">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <Calendar className="w-3.5 h-3.5 text-amber-300" />
                  {voucherForm.voucherDate}
                </span>
                <span className="inline-flex items-center gap-1.5 text-amber-200">
                  <Hash className="w-3.5 h-3.5 text-amber-300" />
                  {voucherForm.chequeNumber.trim()
                    ? `Cheque #${voucherForm.chequeNumber.trim()}`
                    : 'No Cheque No (Cash / Transfer)'}
                </span>
                <span className="inline-flex items-center gap-1.5 text-blue-200/90">
                  <Layers className="w-3.5 h-3.5 text-sky-300" />
                  {voucherForm.items.length}{' '}
                  {voucherForm.items.length === 1 ? 'Entry' : 'Entries'} · Cr{' '}
                  {voucherForm.creditAccountCode}
                </span>
              </div>
            </div>
          </div>

          {/* Section 1: Voucher Header & Settlement Details */}
          <div className="rounded-xl bg-slate-50/90 dark:bg-slate-800/45 border border-slate-200/90 dark:border-slate-700/70 p-4 space-y-4">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              <span className="w-6 h-6 rounded-lg bg-blue-100 dark:bg-blue-500/20 text-blue-700 dark:text-blue-300 flex items-center justify-center">
                <Landmark className="w-3.5 h-3.5" />
              </span>
              Voucher Details &amp; Settlement Source
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Voucher Date *</span>
                </label>
                <DatePicker
                  required
                  value={voucherForm.voucherDate}
                  onChange={(val) =>
                    setVoucherForm((prev) => ({ ...prev, voucherDate: val }))
                  }
                  placeholder="Select voucher date"
                />
              </div>

              <div>
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <Hash className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  <span>Cheque Number</span>
                </label>
                <input
                  value={voucherForm.chequeNumber}
                  onChange={(e) =>
                    setVoucherForm((prev) => ({
                      ...prev,
                      chequeNumber: e.target.value,
                    }))
                  }
                  placeholder="e.g., CHQ-004821 (optional for cash)"
                  maxLength={40}
                  className={`${inputClass} font-mono`}
                />
              </div>

              <div>
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <UserCheck className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  <span>Payee Name *</span>
                </label>
                <input
                  required
                  value={voucherForm.payeeName}
                  onChange={(e) =>
                    setVoucherForm((prev) => ({ ...prev, payeeName: e.target.value }))
                  }
                  placeholder="Vendor, officer, utility company, or ministry leader"
                  maxLength={140}
                  className={inputClass}
                />
              </div>

              <div>
                <label className={`${labelClass} flex items-center gap-1.5`}>
                  <Landmark className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  <span>Credit Cash / Bank Account *</span>
                </label>
                <select
                  value={voucherForm.creditAccountCode}
                  onChange={(e) =>
                    setVoucherForm((prev) => ({
                      ...prev,
                      creditAccountCode: e.target.value,
                    }))
                  }
                  className={inputClass}
                >
                  {assetAccounts.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} — {a.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Section 2: Multi-Entry Disbursement Lines */}
          <div className="rounded-xl bg-amber-50/55 dark:bg-amber-950/15 border border-amber-200/80 dark:border-amber-500/25 p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-950 dark:text-amber-300">
                <span className="w-6 h-6 rounded-lg bg-amber-100 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                  <Layers className="w-3.5 h-3.5" />
                </span>
                Voucher Entries (Linked Receipt &amp; Expense Accounts)
              </div>
              <button
                type="button"
                onClick={handleAddVoucherLine}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-amber-600 hover:bg-amber-700 dark:bg-amber-500 dark:hover:bg-amber-400 text-white dark:text-slate-950 shadow-xs transition-colors cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                Add More
              </button>
            </div>

            <div className="space-y-3">
              {voucherForm.items.map((item, idx) => {
                const selectedAcc = mergedActiveAccounts.find(
                  (a) => a.code === item.debitAccountCode
                );
                const isReceiptFundAccount =
                  selectedAcc?.accountType === 'Income' ||
                  item.debitAccountCode.startsWith('4');
                const bal = financialSummary.accountBalances[item.debitAccountCode];
                const availableFundBalance = bal
                  ? Math.max(0, bal.credit - bal.debit)
                  : 0;
                const parsedLineAmount = parseFloat(item.amount) || 0;
                const exceedsFundBalance =
                  isReceiptFundAccount &&
                  parsedLineAmount > 0 &&
                  parsedLineAmount > availableFundBalance;

                return (
                  <div
                    key={item.id}
                    className="rounded-xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-700/80 p-3.5 space-y-3 shadow-2xs"
                  >
                    {/* Row 1: Item Description/Narration + Delete */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-11">
                        <label className={`${labelClass} flex items-center gap-1.5`}>
                          <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span>
                            Item Description / Narration{' '}
                            {voucherForm.items.length > 1 ? `#${idx + 1}` : ''} *
                          </span>
                        </label>
                        <input
                          required
                          minLength={2}
                          maxLength={240}
                          value={item.description}
                          onChange={(e) =>
                            handleUpdateVoucherLine(item.id, {
                              description: e.target.value,
                            })
                          }
                          placeholder="e.g., Sunday School teaching materials, utility bill, or ministry programme disbursement"
                          className={inputClass}
                        />
                      </div>

                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleRemoveVoucherLine(item.id)}
                          title={
                            voucherForm.items.length > 1
                              ? 'Delete voucher entry'
                              : 'Clear entry'
                          }
                          aria-label={`Delete voucher entry ${idx + 1}`}
                          className="h-[38px] w-full sm:w-[38px] inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    {/* Row 2: Debit Expense / Linked Receipt Account + Amount */}
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                      <div className="sm:col-span-8">
                        <label className={`${labelClass} flex items-center gap-1.5`}>
                          <ArrowUpRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Debit Expense / Linked Receipt Account *</span>
                        </label>
                        <select
                          required
                          value={item.debitAccountCode}
                          onChange={(e) =>
                            handleUpdateVoucherLine(item.id, {
                              debitAccountCode: e.target.value,
                            })
                          }
                          className={inputClass}
                        >
                          <optgroup label="Receipt &amp; Ministry Accounts (Debit Assigned Fund)">
                            {receiptFundAccounts.map((a) => (
                              <option key={a.code} value={a.code}>
                                {a.code} — {a.name}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Expense Accounts">
                            {expenseAccounts.map((a) => (
                              <option key={a.code} value={a.code}>
                                {a.code} — {a.name}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                      </div>

                      <div className="sm:col-span-4">
                        <label className={`${labelClass} flex items-center gap-1.5`}>
                          <Banknote className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                          <span>Amount ({currency}) *</span>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          required
                          placeholder="0.00"
                          value={item.amount}
                          onChange={(e) =>
                            handleUpdateVoucherLine(item.id, {
                              amount: e.target.value,
                            })
                          }
                          className={`${inputClass} font-mono tabular-nums`}
                        />
                      </div>
                    </div>

                    {/* Linked Account Context Bar */}
                    {isReceiptFundAccount ? (
                      <div
                        className={`flex flex-wrap items-center justify-between gap-2 text-xs rounded-lg px-2.5 py-1.5 border ${
                          exceedsFundBalance
                            ? 'text-amber-900 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border-amber-300/80 dark:border-amber-500/35'
                            : 'text-indigo-800 dark:text-indigo-300 bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-200/70 dark:border-indigo-500/25'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1.5">
                          <Building2 className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Debits assigned receipt account{' '}
                            <strong className="font-mono">{item.debitAccountCode}</strong> —{' '}
                            {selectedAcc?.name || item.debitAccountCode}
                          </span>
                        </span>
                        <span className="font-mono tabular-nums font-semibold">
                          Balance: {formatCurrency(availableFundBalance, currency)}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-slate-200/70 dark:border-slate-700/60 rounded-lg px-2.5 py-1.5">
                        <Info className="w-3.5 h-3.5 shrink-0 text-slate-500 dark:text-slate-400" />
                        <span>
                          Debits expense account{' '}
                          <strong className="font-mono">{item.debitAccountCode}</strong> —{' '}
                          {selectedAcc?.name || item.debitAccountCode}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Footer bar inside Voucher Entries card */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-amber-200/70 dark:border-amber-500/20">
              <button
                type="button"
                onClick={handleAddVoucherLine}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300 hover:text-amber-950 dark:hover:text-amber-200 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Add another voucher entry
              </button>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  Total ({voucherForm.items.length}{' '}
                  {voucherForm.items.length === 1 ? 'entry' : 'entries'}):
                </span>
                <span className="font-mono tabular-nums font-bold text-rose-800 dark:text-rose-300">
                  {formatCurrency(totalVoucherAmount, currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Posting & Governance Workflow Selection */}
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-300">
              <ShieldCheck className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
              <span>Voucher Action</span>
            </div>
            <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-2.5`}>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() =>
                    setVoucherForm((prev) => ({ ...prev, postMode: 'post_now' }))
                  }
                  className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                    voucherForm.postMode === 'post_now'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 dark:border-emerald-400 ring-1 ring-emerald-500/30'
                      : 'bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckCheck className="w-3.5 h-3.5" />
                    Post to Ledger Now
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                    Updates Posted Expenditure &amp; account balances immediately.
                  </p>
                </button>
              )}

              <button
                type="button"
                onClick={() =>
                  setVoucherForm((prev) => ({ ...prev, postMode: 'submit' }))
                }
                className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                  voucherForm.postMode === 'submit'
                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 dark:border-blue-400 ring-1 ring-blue-500/30'
                    : 'bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-800 dark:text-blue-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Submit for Approval
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Queues voucher for signatory approval before posting.
                </p>
              </button>

              <button
                type="button"
                onClick={() =>
                  setVoucherForm((prev) => ({ ...prev, postMode: 'draft' }))
                }
                className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                  voucherForm.postMode === 'draft'
                    ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-500 dark:border-amber-400 ring-1 ring-amber-500/30'
                    : 'bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300">
                  <FileText className="w-3.5 h-3.5" />
                  Save as Draft
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  Keep editable before submitting or posting.
                </p>
              </button>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => {
                setVoucherOpen(false);
                setEditingVoucher(null);
              }}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              <CheckCircle2 className="w-4 h-4" />
              {saving
                ? 'Saving...'
                : voucherForm.postMode === 'post_now'
                  ? editingVoucher
                    ? 'Save & Post to Ledger'
                    : 'Create & Post to Ledger'
                  : voucherForm.postMode === 'submit'
                    ? editingVoucher
                      ? 'Save & Submit Voucher'
                      : 'Create & Submit Voucher'
                    : editingVoucher
                      ? 'Save Draft Changes'
                      : 'Save Draft Voucher'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bank Deposit Modal */}
      <Modal open={depositOpen} onClose={() => setDepositOpen(false)} title="Record Bank Deposit">
        <form onSubmit={handleCreateDeposit} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Deposit Date *</label>
              <DatePicker
                required
                value={depositForm.depositDate}
                onChange={(val) => setDepositForm({ ...depositForm, depositDate: val })}
                placeholder="Select deposit date"
              />
            </div>
            <div>
              <label className={labelClass}>Bank Name *</label>
              <input
                required
                value={depositForm.bankName}
                onChange={(e) => setDepositForm({ ...depositForm, bankName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Deposit Slip Reference *</label>
              <input
                required
                value={depositForm.slipReference}
                onChange={(e) => setDepositForm({ ...depositForm, slipReference: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Amount ({currency}) *</label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                required
                value={depositForm.amount}
                onChange={(e) => setDepositForm({ ...depositForm, amount: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setDepositOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              Save Deposit
            </button>
          </div>
        </form>
      </Modal>

      {/* Budget Allocation Modal */}
      <Modal open={budgetOpen} onClose={() => setBudgetOpen(false)} title="Set Budget Allocation">
        <form onSubmit={handleCreateBudget} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={labelClass}>Fiscal Year</label>
              <input
                type="number"
                value={budgetForm.fiscalYear}
                onChange={(e) => setBudgetForm({ ...budgetForm, fiscalYear: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Period</label>
              <select
                value={budgetForm.period}
                onChange={(e) =>
                  setBudgetForm({ ...budgetForm, period: e.target.value as typeof budgetForm.period })
                }
                className={inputClass}
              >
                <option value="Annual">Annual</option>
                <option value="Q1">Q1</option>
                <option value="Q2">Q2</option>
                <option value="Q3">Q3</option>
                <option value="Q4">Q4</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Expense Account</label>
              <select
                value={budgetForm.accountCode}
                onChange={(e) => setBudgetForm({ ...budgetForm, accountCode: e.target.value })}
                className={inputClass}
              >
                {expenseAccounts.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.code} — {a.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Allocated Amount ({currency}) *</label>
              <input
                type="number"
                step="0.01"
                min="0"
                required
                value={budgetForm.allocatedAmount}
                onChange={(e) => setBudgetForm({ ...budgetForm, allocatedAmount: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setBudgetOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              Save Budget
            </button>
          </div>
        </form>
      </Modal>

      {/* Reversal Entry Modal */}
      <Modal
        open={Boolean(reversingEntry)}
        onClose={() => setReversingEntry(null)}
        title={`Post Compensating Reversal — ${reversingEntry?.entryNumber || ''}`}
        subtitle="Posted journal entries are never edited or deleted. A balanced opposite entry will be posted."
      >
        <form onSubmit={handleReverseSubmit} className="space-y-4">
          <div>
            <label className={labelClass}>Mandatory Reversal Reason *</label>
            <textarea
              required
              minLength={3}
              rows={2}
              value={reversalReason}
              onChange={(e) => setReversalReason(e.target.value)}
              placeholder="e.g., Duplicate posting or wrong account classification"
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setReversingEntry(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              Confirm Reversal Posting
            </button>
          </div>
        </form>
      </Modal>

      {/* Reject Voucher Modal */}
      <Modal
        open={Boolean(rejectingVoucher)}
        onClose={() => setRejectingVoucher(null)}
        title={`Reject Voucher — ${rejectingVoucher?.voucherNumber || ''}`}
      >
        <form onSubmit={handleRejectVoucherSubmit} className="space-y-4">
          <div>
            <label className={labelClass}>Rejection Reason *</label>
            <textarea
              required
              minLength={3}
              rows={2}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setRejectingVoucher(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              Confirm Rejection
            </button>
          </div>
        </form>
      </Modal>

      {/* Official Receipt View & Print Modal */}
      <ReceiptDetailModal
        receipt={viewingReceipt}
        autoPrint={autoPrintReceipt}
        onAutoPrintHandled={() => setAutoPrintReceipt(false)}
        onClose={() => {
          setViewingReceipt(null);
          setAutoPrintReceipt(false);
        }}
        onEdit={(tx) => openEditReceiptModal(tx)}
        onDelete={(tx) => {
          setViewingReceipt(null);
          setAutoPrintReceipt(false);
          setDeletingReceipt(tx);
        }}
        canManage={canManage}
        currency={currency}
        settings={settings}
        accounts={accounts}
      />

      {/* Delete Income Receipt Confirmation Modal */}
      <Modal
        open={Boolean(deletingReceipt)}
        onClose={() => setDeletingReceipt(null)}
        title={`Delete Receipt — ${deletingReceipt?.receiptNumber || ''}`}
        subtitle="Permanently removes this receipt and its linked double-entry journal from the ledger."
        maxWidth="max-w-md"
      >
        {deletingReceipt && (
          <div className="space-y-4">
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 p-4 flex items-start gap-3 text-sm text-rose-950 dark:text-rose-100">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Are you sure you want to delete {deletingReceipt.receiptNumber}?
                </p>
                <p className="text-xs text-rose-800 dark:text-rose-200/90">
                  Date: <span className="font-mono">{deletingReceipt.transactionDate}</span> · Amount:{' '}
                  <span className="font-mono font-semibold">
                    {formatCurrency(deletingReceipt.amount, currency)}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDeletingReceipt(null)}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmDeleteReceipt()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                {saving ? 'Deleting...' : 'Delete Receipt'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Official Payment Voucher View & Print Modal */}
      <VoucherDetailModal
        voucher={viewingVoucher}
        autoPrint={autoPrintVoucher}
        onAutoPrintHandled={() => setAutoPrintVoucher(false)}
        onClose={() => {
          setViewingVoucher(null);
          setAutoPrintVoucher(false);
        }}
        onEdit={(v) => openEditVoucherModal(v)}
        onDelete={(v) => {
          setViewingVoucher(null);
          setAutoPrintVoucher(false);
          setDeletingVoucher(v);
        }}
        canManage={canManage}
        currency={currency}
        settings={settings}
        accounts={accounts}
      />

      {/* Delete Draft/Rejected Payment Voucher Confirmation Modal */}
      <Modal
        open={Boolean(deletingVoucher)}
        onClose={() => setDeletingVoucher(null)}
        title={`Delete Payment Voucher — ${deletingVoucher?.voucherNumber || ''}`}
        subtitle="Permanently deletes this unposted payment voucher."
        maxWidth="max-w-md"
      >
        {deletingVoucher && (
          <div className="space-y-4">
            <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 p-4 flex items-start gap-3 text-sm text-rose-950 dark:text-rose-100">
              <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold">
                  Delete {deletingVoucher.voucherNumber} ({deletingVoucher.payeeName})?
                </p>
                <p className="text-xs text-rose-800 dark:text-rose-200/90">
                  Date: <span className="font-mono">{deletingVoucher.voucherDate}</span> · Total:{' '}
                  <span className="font-mono font-semibold">
                    {formatCurrency(deletingVoucher.amount, currency)}
                  </span>
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setDeletingVoucher(null)}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleConfirmDeleteVoucher()}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-xs disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                {saving ? 'Deleting...' : 'Delete Voucher'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Manage / Delete Income Categories Modal */}
      <IncomeCategoriesModal
        open={manageCategoriesOpen}
        onClose={() => setManageCategoriesOpen(false)}
        categories={activeIncomeCategories}
        saving={saving}
        onSave={handleSaveIncomeCategories}
      />
    </div>
  );
}
