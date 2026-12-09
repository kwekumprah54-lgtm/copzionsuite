import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Receipt,
  Printer,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  Calendar,
  Coins,
  Zap,
  Droplets,
  Wine,
  Plus,
  CheckCircle2,
  CheckCheck,
  ShieldCheck,
  FileText,
  Scale,
  TrendingDown,
  Hash,
  UserCheck,
  Landmark,
  Banknote,
  AlertCircle,
  Pencil,
  Trash2,
  Eye,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { hasPermission } from '../lib/permissions';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  MONTH_NAMES,
  RECEIPT_WEEKS,
  SYSTEM_LOGO_URL,
  TITHES_EXPENSE_ACCOUNTS,
} from '../lib/constants';
import { exportToExcel, formatCurrency, todayIsoDate, triggerTithesPrint } from '../lib/utils';
import {
  createPaymentVoucher,
  deleteTithesExpenseItem,
  logAuditEvent,
  syncMissingDefaultChartAccounts,
  updatePostedPaymentVoucher,
  type VoucherSubmissionMode,
} from '../services/supabaseService';
import {
  Banner,
  DatePicker,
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
} from '../components/ui/Primitives';
import type { PaymentVoucher, PaymentVoucherItem, ReceiptWeek } from '../types';

interface WeeklyTitheItem {
  id: string;
  week: ReceiptWeek;
  date: string;
  weekType: string;
  receiptNumber: string;
  paymentMethod: string;
  amount: number;
}

type TithesExpenseBucketKey = 'light_bill' | 'water_bill' | 'communion' | 'other';

interface TithesExpenseEntry {
  id: string;
  voucher: PaymentVoucher;
  itemIndex: number;
  date: string;
  voucherNumber: string;
  chequeNumber?: string;
  bucket: TithesExpenseBucketKey;
  bucketLabel: string;
  accountCode: string;
  payeeName: string;
  description: string;
  amount: number;
}

function getMonthPrefix(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function toIsoDate(year: number, monthIndex: number, day: number): string {
  const dt = new Date(Date.UTC(year, monthIndex, day));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function addDaysToIso(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

function formatOrdinalDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const mod100 = d % 100;
  const suffix =
    mod100 >= 11 && mod100 <= 13
      ? 'th'
      : d % 10 === 1
        ? 'st'
        : d % 10 === 2
          ? 'nd'
          : d % 10 === 3
            ? 'rd'
            : 'th';
  const monthName = MONTH_NAMES[m - 1] || '';
  return `${d}${suffix} ${monthName}, ${y}`;
}

function formatLongDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const monthName = MONTH_NAMES[m - 1] || '';
  return `${monthName} ${d}, ${y}`;
}

function formatStatementNumber(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getSundaysInMonth(year: number, monthIndex: number): string[] {
  const daysInMonth = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  const sundays: string[] = [];
  for (let day = 1; day <= daysInMonth; day++) {
    if (new Date(Date.UTC(year, monthIndex, day)).getUTCDay() === 0) {
      sundays.push(toIsoDate(year, monthIndex, day));
    }
  }
  return sundays;
}

interface StatementWeekSlot {
  statementWeek: ReceiptWeek;
  startDate: string;
  endDate: string;
}

function getTithesStatementPeriod(
  year: number,
  monthIndex: number
): {
  monthPrefix: string;
  nextMonthPrefix: string;
  periodStartDate: string;
  periodEndDate: string;
  periodStartDisplay: string;
  periodEndDisplay: string;
  periodSummaryLabel: string;
  slots: StatementWeekSlot[];
} {
  const nextMonthIndex = (monthIndex + 1) % 12;
  const nextYear = monthIndex === 11 ? year + 1 : year;
  const monthPrefix = getMonthPrefix(year, monthIndex);
  const nextMonthPrefix = getMonthPrefix(nextYear, nextMonthIndex);

  // Church of Pentecost monthly tithes cycle:
  // Starts on the 2nd Sunday of the selected month (e.g., 8th November, 2026)
  // and ends on the 1st Sunday of the following month (e.g., 6th December, 2026).
  const currentMonthSundays = getSundaysInMonth(year, monthIndex);
  const nextMonthFirstSunday = getSundaysInMonth(nextYear, nextMonthIndex)[0];
  const cycleSundays = [...currentMonthSundays.slice(1), nextMonthFirstSunday];

  const slots: StatementWeekSlot[] = cycleSundays.map((sundayIso, idx) => {
    const isLastSlot = idx === cycleSundays.length - 1;
    return {
      statementWeek: RECEIPT_WEEKS[idx] || (`Week ${idx + 1}` as ReceiptWeek),
      startDate: sundayIso,
      endDate: isLastSlot ? sundayIso : addDaysToIso(sundayIso, 6),
    };
  });

  const periodStartDate = slots[0].startDate;
  const periodEndDate = slots[slots.length - 1].endDate;
  const periodStartDisplay = formatOrdinalDate(periodStartDate);
  const periodEndDisplay = formatOrdinalDate(periodEndDate);
  const periodSummaryLabel = `${periodStartDisplay} – ${periodEndDisplay}`;

  return {
    monthPrefix,
    nextMonthPrefix,
    periodStartDate,
    periodEndDate,
    periodStartDisplay,
    periodEndDisplay,
    periodSummaryLabel,
    slots,
  };
}

function classifyTithesExpenseBucket(
  accountCode: string,
  description: string,
  payeeName: string,
  ministryAccount?: string
): TithesExpenseBucketKey | null {
  if (accountCode === '5011') return 'light_bill';
  if (accountCode === '5012') return 'water_bill';
  if (accountCode === '5013') return 'communion';

  const text = `${description} ${payeeName}`.toLowerCase();
  const isTithesLinked =
    accountCode === '4010' ||
    (ministryAccount || '').trim().toLowerCase() === 'tithes';
  const isUtilityAccount = accountCode === '5010';

  if (/\b(light|electric|electricity|ecg|power|prepaid)\b/.test(text) && (isTithesLinked || isUtilityAccount)) {
    return 'light_bill';
  }
  if (/\b(water|gwcl|borehole)\b/.test(text) && (isTithesLinked || isUtilityAccount)) {
    return 'water_bill';
  }
  if (/\b(communion|lord'?s supper|bread|wine)\b/.test(text) && (isTithesLinked || isUtilityAccount || accountCode === '5050' || accountCode === '5060')) {
    return 'communion';
  }
  if (isTithesLinked) {
    return 'other';
  }
  return null;
}

const BUCKET_LABELS: Record<TithesExpenseBucketKey, string> = {
  light_bill: 'Light Bill (Electricity)',
  water_bill: 'Water Bill',
  communion: "Communion (Lord's Supper)",
  other: 'Other Tithes Deduction',
};

const BUCKET_SHORT_LABELS: Record<TithesExpenseBucketKey, string> = {
  light_bill: 'Light Bill',
  water_bill: 'Water Bill',
  communion: 'Communion',
  other: 'Other Deduction',
};

export function TithesStatementView() {
  const { profile, settings } = useAuth();
  const { accounts, transactions, paymentVouchers } = useData();
  const currency = settings?.currency || 'GHS';
  const canManage = hasPermission(profile, 'tithes_statement', 'create');
  const canEdit =
    hasPermission(profile, 'tithes_statement', 'edit') ||
    hasPermission(profile, 'finance', 'edit');
  const isAdmin = profile?.role === 'admin';

  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<number>(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState<number>(now.getMonth());
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [editingExpense, setEditingExpense] = useState<TithesExpenseEntry | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TithesExpenseEntry | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);

  const [expenseForm, setExpenseForm] = useState<{
    expenseKey: 'light_bill' | 'water_bill' | 'communion' | 'other';
    voucherDate: string;
    payeeName: string;
    description: string;
    amount: string;
    chequeNumber: string;
    creditAccountCode: string;
    postMode: VoucherSubmissionMode;
  }>(() => ({
    expenseKey: 'light_bill',
    voucherDate: todayIsoDate(),
    payeeName: TITHES_EXPENSE_ACCOUNTS[0].defaultPayee,
    description: 'Monthly Church Electricity / Light Bill',
    amount: '',
    chequeNumber: '',
    creditAccountCode: '1010',
    postMode: 'submit',
  }));

  // Ensure new 5011/5012/5013 tithes expense accounts exist in Supabase Chart of Accounts
  const syncedRef = useRef(false);
  useEffect(() => {
    if (!canManage || !profile || syncedRef.current) return;
    const existingCodes = new Set(accounts.map((a) => a.code));
    const missingTitheAccounts = TITHES_EXPENSE_ACCOUNTS.some((a) => !existingCodes.has(a.code));
    if (missingTitheAccounts) {
      syncedRef.current = true;
      void syncMissingDefaultChartAccounts(profile);
    }
  }, [canManage, profile, accounts]);

  const monthPrefix = getMonthPrefix(selectedYear, selectedMonth);
  const monthLabel = `${MONTH_NAMES[selectedMonth]} ${selectedYear}`;

  const availableYears = useMemo(() => {
    const years = new Set<number>([new Date().getFullYear(), selectedYear]);
    transactions.forEach((t) => {
      const y = Number(t.transactionDate?.slice(0, 4));
      if (Number.isFinite(y) && y >= 2020) years.add(y);
    });
    paymentVouchers.forEach((v) => {
      const y = Number(v.voucherDate?.slice(0, 4));
      if (Number.isFinite(y) && y >= 2020) years.add(y);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [transactions, paymentVouchers, selectedYear]);

  const assetAccounts = useMemo(() => {
    const map = new Map<string, { code: string; name: string }>();
    DEFAULT_CHART_OF_ACCOUNTS.filter((a) => a.accountType === 'Asset').forEach((a) =>
      map.set(a.code, { code: a.code, name: a.name })
    );
    accounts
      .filter((a) => a.active && a.accountType === 'Asset')
      .forEach((a) => map.set(a.code, { code: a.code, name: a.name }));
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [accounts]);

  // Compute Weekly Tithes Schedule (Week 1 starts from the 2nd Sunday/2nd Week of the selected month and ends at 1st Week of following month)
  const tithesStatement = useMemo(() => {
    const period = getTithesStatementPeriod(selectedYear, selectedMonth);
    const bySlot = new Map<string, WeeklyTitheItem[]>();
    period.slots.forEach((slot) => bySlot.set(slot.statementWeek, []));

    let monthlyMissionsOffering = 0;
    let missionsReceiptCount = 0;

    transactions
      .filter((t) => t.status === 'Posted')
      .forEach((t) => {
        const matchedSlot = period.slots.find(
          (slot) =>
            t.transactionDate >= slot.startDate &&
            t.transactionDate <= slot.endDate
        );
        if (!matchedSlot) return;

        const items =
          t.items && t.items.length > 0
            ? t.items
            : [
                {
                  category: t.category,
                  creditAccountCode: t.creditAccountCode,
                  creditAccountName: t.category,
                  ministryAccount: t.ministryAccount,
                  amount: Number(t.amount) || 0,
                },
              ];

        const titheAmountInReceipt = items
          .filter(
            (i) =>
              i.creditAccountCode === '4010' ||
              i.category.trim().toLowerCase() === 'tithes'
          )
          .reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

        if (titheAmountInReceipt > 0) {
          bySlot.get(matchedSlot.statementWeek)!.push({
            id: t.id,
            week: matchedSlot.statementWeek,
            date: t.transactionDate,
            weekType: t.weekType || 'Local Week',
            receiptNumber: t.receiptNumber,
            paymentMethod: t.paymentMethod,
            amount: titheAmountInReceipt,
          });
        }

        const missionsAmountInReceipt = items
          .filter(
            (i) =>
              i.creditAccountCode === '4020' ||
              i.category.trim().toLowerCase() === 'missions offering'
          )
          .reduce((sum, i) => sum + (Number(i.amount) || 0), 0);

        if (missionsAmountInReceipt > 0) {
          monthlyMissionsOffering += missionsAmountInReceipt;
          missionsReceiptCount += 1;
        }
      });

    const weeklySchedules = period.slots.map((slot) => {
      const entries = (bySlot.get(slot.statementWeek) || []).sort((a, b) => {
        const d = a.date.localeCompare(b.date);
        return d !== 0 ? d : a.receiptNumber.localeCompare(b.receiptNumber);
      });
      const weekTotal = entries.reduce((sum, e) => sum + e.amount, 0);
      return {
        week: slot.statementWeek,
        startDate: slot.startDate,
        endDate: slot.endDate,
        entries,
        weekTotal,
      };
    });

    const grossMonthlyTithes = weeklySchedules.reduce((s, w) => s + w.weekTotal, 0);
    const activeWeeksCount = weeklySchedules.filter((w) => w.weekTotal > 0).length;
    const totalTitheReceipts = weeklySchedules.reduce((s, w) => s + w.entries.length, 0);
    const avgWeeklyTithes = activeWeeksCount > 0 ? grossMonthlyTithes / activeWeeksCount : 0;

    // Extract Monthly Tithes Expenses within the Tithes Statement Period (2nd Week of Month to 1st Week of Following Month)
    const expenseEntries: TithesExpenseEntry[] = [];
    let pendingTitheExpensesCount = 0;
    let pendingTitheExpensesAmount = 0;

    paymentVouchers
      .filter(
        (v) =>
          v.voucherDate >= period.periodStartDate &&
          v.voucherDate <= period.periodEndDate
      )
      .forEach((v) => {
        const items =
          v.items && v.items.length > 0
            ? v.items
            : [
                {
                  description: v.description,
                  debitAccountCode: v.expenseAccountCode,
                  debitAccountName: v.expenseAccountCode,
                  amount: Number(v.amount) || 0,
                },
              ];

        items.forEach((item, idx) => {
          const bucket = classifyTithesExpenseBucket(
            item.debitAccountCode,
            item.description,
            v.payeeName,
            v.ministryAccount
          );
          if (!bucket) return;

          const amt = Number(item.amount) || 0;
          if (v.status === 'posted') {
            expenseEntries.push({
              id: `${v.id}_${idx}`,
              voucher: v,
              itemIndex: idx,
              date: v.voucherDate,
              voucherNumber: v.voucherNumber,
              chequeNumber: v.chequeNumber,
              bucket,
              bucketLabel: BUCKET_LABELS[bucket],
              accountCode: item.debitAccountCode,
              payeeName: v.payeeName,
              description: item.description,
              amount: amt,
            });
          } else if (v.status === 'draft' || v.status === 'submitted' || v.status === 'approved') {
            pendingTitheExpensesCount += 1;
            pendingTitheExpensesAmount += amt;
          }
        });
      });

    expenseEntries.sort((a, b) => {
      const d = a.date.localeCompare(b.date);
      return d !== 0 ? d : a.voucherNumber.localeCompare(b.voucherNumber);
    });

    const totalsByBucket: Record<TithesExpenseBucketKey, { total: number; count: number }> = {
      light_bill: { total: 0, count: 0 },
      water_bill: { total: 0, count: 0 },
      communion: { total: 0, count: 0 },
      other: { total: 0, count: 0 },
    };

    expenseEntries.forEach((e) => {
      totalsByBucket[e.bucket].total += e.amount;
      totalsByBucket[e.bucket].count += 1;
    });

    const totalTithesExpenses =
      totalsByBucket.light_bill.total +
      totalsByBucket.water_bill.total +
      totalsByBucket.communion.total +
      totalsByBucket.other.total;

    const grossTithesBalance = Math.round((grossMonthlyTithes - totalTithesExpenses) * 100) / 100;
    const ldfAmount = Math.round(Math.max(0, grossTithesBalance) * 10) / 100;
    const netTithes = Math.round((grossTithesBalance - ldfAmount) * 100) / 100;
    const roundedMissionsOffering = Math.round(monthlyMissionsOffering * 100) / 100;
    const summaryTotal = Math.round((netTithes + roundedMissionsOffering) * 100) / 100;

    return {
      period,
      weeklySchedules,
      grossMonthlyTithes,
      activeWeeksCount,
      totalTitheReceipts,
      avgWeeklyTithes,
      expenseEntries,
      totalsByBucket,
      totalTithesExpenses,
      grossTithesBalance,
      ldfAmount,
      netTithes,
      monthlyMissionsOffering: roundedMissionsOffering,
      missionsReceiptCount,
      summaryTotal,
      pendingTitheExpensesCount,
      pendingTitheExpensesAmount,
    };
  }, [transactions, paymentVouchers, monthPrefix, selectedYear, selectedMonth]);

  const openRecordExpenseModal = (
    preset: 'light_bill' | 'water_bill' | 'communion' | 'other' = 'light_bill'
  ) => {
    setEditingExpense(null);
    const presetMeta = TITHES_EXPENSE_ACCOUNTS.find((a) => a.key === preset);
    const today = todayIsoDate();
    const defaultDate =
      today >= tithesStatement.period.periodStartDate &&
      today <= tithesStatement.period.periodEndDate
        ? today
        : tithesStatement.period.periodStartDate;
    setExpenseForm({
      expenseKey: preset,
      voucherDate: defaultDate,
      payeeName: presetMeta?.defaultPayee || '',
      description:
        preset === 'light_bill'
          ? `Light Bill (Electricity) — ${monthLabel}`
          : preset === 'water_bill'
            ? `Water Bill — ${monthLabel}`
            : preset === 'communion'
              ? `Communion (Lord's Supper Elements) — ${monthLabel}`
              : `Tithes Expense — ${monthLabel}`,
      amount: '',
      chequeNumber: '',
      creditAccountCode: '1010',
      postMode: isAdmin ? 'post_now' : 'submit',
    });
    setExpenseModalOpen(true);
  };

  const openEditExpenseModal = (entry: TithesExpenseEntry) => {
    setEditingExpense(entry);
    setExpenseForm({
      expenseKey: entry.bucket,
      voucherDate: entry.date,
      payeeName: entry.payeeName,
      description: entry.description,
      amount: entry.amount.toFixed(2),
      chequeNumber: entry.chequeNumber || '',
      creditAccountCode: entry.voucher.creditAccountCode || '1010',
      postMode: 'post_now',
    });
    setExpenseModalOpen(true);
  };

  const handleSelectExpenseType = (
    key: 'light_bill' | 'water_bill' | 'communion' | 'other'
  ) => {
    const meta = TITHES_EXPENSE_ACCOUNTS.find((a) => a.key === key);
    setExpenseForm((prev) => ({
      ...prev,
      expenseKey: key,
      payeeName: editingExpense ? prev.payeeName : meta?.defaultPayee || prev.payeeName,
      description: editingExpense
        ? prev.description
        : key === 'light_bill'
          ? `Light Bill (Electricity) — ${monthLabel}`
          : key === 'water_bill'
            ? `Water Bill — ${monthLabel}`
            : key === 'communion'
              ? `Communion (Lord's Supper Elements) — ${monthLabel}`
              : '',
    }));
  };

  const handleSaveTithesExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;

    const amt = Number(expenseForm.amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setBanner({ type: 'error', message: 'Enter a valid expense amount greater than zero.' });
      return;
    }

    const meta = TITHES_EXPENSE_ACCOUNTS.find((a) => a.key === expenseForm.expenseKey);
    const debitAccountCode = meta ? meta.code : '4010';
    const debitAccountName = meta ? meta.name : 'Tithes Income';

    setSaving(true);
    setBanner(null);
    try {
      if (editingExpense) {
        const baseItems: PaymentVoucherItem[] =
          editingExpense.voucher.items && editingExpense.voucher.items.length > 0
            ? [...editingExpense.voucher.items]
            : [
                {
                  description: editingExpense.voucher.description,
                  debitAccountCode: editingExpense.voucher.expenseAccountCode,
                  debitAccountName: editingExpense.voucher.expenseAccountCode,
                  amount: Number(editingExpense.voucher.amount) || 0,
                },
              ];

        const updatedItem: PaymentVoucherItem = {
          description: expenseForm.description.trim(),
          debitAccountCode,
          debitAccountName,
          amount: amt,
        };
        const nextItems = baseItems.map((it, i) =>
          i === editingExpense.itemIndex ? updatedItem : it
        );

        await updatePostedPaymentVoucher(
          editingExpense.voucher,
          {
            voucherDate: expenseForm.voucherDate,
            payeeName: expenseForm.payeeName.trim() || meta?.defaultPayee || 'Tithes Expense Payee',
            chequeNumber: expenseForm.chequeNumber.trim() || undefined,
            creditAccountCode: expenseForm.creditAccountCode,
            ministryAccount: editingExpense.voucher.ministryAccount || 'Tithes',
            items: nextItems,
          },
          profile,
          accounts
        );

        setBanner({
          type: 'success',
          message: `Updated ${meta?.label || 'Tithes Expense'} (${formatCurrency(amt, currency)}) under ${editingExpense.voucherNumber}. Tithes Statement & Ledger recalculated.`,
        });
        setExpenseModalOpen(false);
        setEditingExpense(null);
        return;
      }

      const res = await createPaymentVoucher(
        {
          voucherDate: expenseForm.voucherDate,
          payeeName: expenseForm.payeeName.trim() || meta?.defaultPayee || 'Tithes Expense Payee',
          chequeNumber: expenseForm.chequeNumber.trim() || undefined,
          creditAccountCode: expenseForm.creditAccountCode,
          ministryAccount: 'Tithes',
          postMode: expenseForm.postMode,
          items: [
            {
              description: expenseForm.description.trim(),
              debitAccountCode,
              debitAccountName,
              amount: amt,
            },
          ],
        },
        profile,
        accounts
      );

      setBanner({
        type: 'success',
        message:
          res.status === 'posted'
            ? `Recorded & posted ${meta?.label || 'Tithes Expense'} (${formatCurrency(amt, currency)}) under ${res.voucherNumber} / ${res.entryNumber}. Tithes Statement updated.`
            : `Recorded ${meta?.label || 'Tithes Expense'} (${formatCurrency(amt, currency)}) under ${res.voucherNumber} (${res.status}). Approve & post it in Payment Vouchers to deduct from this statement.`,
      });
      setExpenseModalOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to save tithes expense.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDeleteExpense = async () => {
    if (!profile || !deleteTarget) return;
    setDeleting(true);
    setBanner(null);
    try {
      await deleteTithesExpenseItem(deleteTarget.voucher, deleteTarget.itemIndex, profile, accounts);
      setBanner({
        type: 'success',
        message: `Deleted ${deleteTarget.bucketLabel} (${formatCurrency(deleteTarget.amount, currency)}) from ${deleteTarget.voucherNumber}. Tithes Statement & Ledger updated.`,
      });
      setDeleteTarget(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to delete tithes expense.',
      });
    } finally {
      setDeleting(false);
    }
  };

  const handlePrevMonth = () => {
    if (selectedMonth === 0) {
      setSelectedMonth(11);
      setSelectedYear((y) => y - 1);
    } else {
      setSelectedMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonth === 11) {
      setSelectedMonth(0);
      setSelectedYear((y) => y + 1);
    } else {
      setSelectedMonth((m) => m + 1);
    }
  };

  const handleExportExcel = async () => {
    const weeklyRows = tithesStatement.weeklySchedules.flatMap((ws) => {
      if (ws.entries.length === 0) {
        return [
          {
            Section: 'WEEKLY TITHES',
            Period: ws.week,
            Date: '—',
            Reference: '—',
            Details: 'No tithes recorded',
            Amount: 0,
          },
        ];
      }
      return ws.entries.map((entry) => ({
        Section: 'WEEKLY TITHES',
        Period: ws.week,
        Date: entry.date,
        Reference: entry.receiptNumber,
        Details: `${entry.weekType} · ${entry.paymentMethod}`,
        Amount: Number(entry.amount.toFixed(2)),
      }));
    });

    const summaryRows = [
      ...weeklyRows,
      {
        Section: 'GROSS TITHES TOTAL',
        Period: tithesStatement.period.periodSummaryLabel,
        Date: `${tithesStatement.period.periodStartDate} to ${tithesStatement.period.periodEndDate}`,
        Reference: `${tithesStatement.totalTitheReceipts} receipts`,
        Details: `Total Monthly Tithes Collected (${tithesStatement.weeklySchedules.length} weeks)`,
        Amount: Number(tithesStatement.grossMonthlyTithes.toFixed(2)),
      },
      {
        Section: 'TITHES EXPENSE',
        Period: 'Light Bill',
        Date: monthPrefix,
        Reference: '5011',
        Details: `${tithesStatement.totalsByBucket.light_bill.count} entries`,
        Amount: -Number(tithesStatement.totalsByBucket.light_bill.total.toFixed(2)),
      },
      {
        Section: 'TITHES EXPENSE',
        Period: 'Water Bill',
        Date: monthPrefix,
        Reference: '5012',
        Details: `${tithesStatement.totalsByBucket.water_bill.count} entries`,
        Amount: -Number(tithesStatement.totalsByBucket.water_bill.total.toFixed(2)),
      },
      {
        Section: 'TITHES EXPENSE',
        Period: 'Communion',
        Date: monthPrefix,
        Reference: '5013',
        Details: `${tithesStatement.totalsByBucket.communion.count} entries`,
        Amount: -Number(tithesStatement.totalsByBucket.communion.total.toFixed(2)),
      },
      ...(tithesStatement.totalsByBucket.other.total > 0
        ? [
            {
              Section: 'TITHES EXPENSE',
              Period: 'Other Tithes Deduction',
              Date: monthPrefix,
              Reference: '4010',
              Details: `${tithesStatement.totalsByBucket.other.count} entries`,
              Amount: -Number(tithesStatement.totalsByBucket.other.total.toFixed(2)),
            },
          ]
        : []),
      {
        Section: 'TOTAL EXPENSES',
        Period: monthLabel,
        Date: '',
        Reference: '',
        Details: 'Total Tithes Expenses',
        Amount: -Number(tithesStatement.totalTithesExpenses.toFixed(2)),
      },
      {
        Section: 'GROSS TITHES BALANCE',
        Period: monthLabel,
        Date: '',
        Reference: '',
        Details: 'Gross Tithes minus Tithes Expenses',
        Amount: Number(tithesStatement.grossTithesBalance.toFixed(2)),
      },
      {
        Section: 'LDF (10%)',
        Period: monthLabel,
        Date: '',
        Reference: '10%',
        Details: 'Less: LDF (Local Development Fund — 10% of Gross Tithes Balance)',
        Amount: -Number(tithesStatement.ldfAmount.toFixed(2)),
      },
      {
        Section: 'NET TITHES',
        Period: monthLabel,
        Date: '',
        Reference: '',
        Details: 'Net Tithes (Gross Tithes Balance minus 10% LDF)',
        Amount: Number(tithesStatement.netTithes.toFixed(2)),
      },
      {
        Section: 'SUMMARY',
        Period: 'Net Tithes',
        Date: monthPrefix,
        Reference: '4010',
        Details: 'Net Tithes',
        Amount: Number(tithesStatement.netTithes.toFixed(2)),
      },
      {
        Section: 'SUMMARY',
        Period: 'Missions Offering',
        Date: monthPrefix,
        Reference: '4020',
        Details: `Missions Offering (${tithesStatement.missionsReceiptCount} receipts)`,
        Amount: Number(tithesStatement.monthlyMissionsOffering.toFixed(2)),
      },
      {
        Section: 'SUMMARY TOTAL',
        Period: monthLabel,
        Date: '',
        Reference: '',
        Details: 'Total (Net Tithes + Missions Offering)',
        Amount: Number(tithesStatement.summaryTotal.toFixed(2)),
      },
    ];

    exportToExcel(summaryRows, `cop-zion-tithes-statement-${monthPrefix}.xlsx`, 'Tithes Statement');
    if (profile) {
      await logAuditEvent({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: 'EXPORT_TITHES_STATEMENT',
        module: 'Finance',
        summary: `Exported Monthly Tithes Statement for ${monthLabel} (Gross: GHS ${tithesStatement.grossMonthlyTithes.toFixed(2)}, LDF 10%: GHS ${tithesStatement.ldfAmount.toFixed(2)}, Net Tithes: GHS ${tithesStatement.netTithes.toFixed(2)}, Missions: GHS ${tithesStatement.monthlyMissionsOffering.toFixed(2)}, Total: GHS ${tithesStatement.summaryTotal.toFixed(2)})`,
      });
    }
    setBanner({
      type: 'success',
      message: `Exported Monthly Tithes Statement for ${monthLabel} to Excel.`,
    });
  };

  const statementDateDisplay = formatLongDate(tithesStatement.period.periodEndDate);
  const weekCollections = [0, 1, 2, 3, 4].map(
    (idx) => tithesStatement.weeklySchedules[idx]?.weekTotal ?? 0
  );
  const districtDisplay = settings?.district || 'Zion Central District';
  const assemblyDisplay = settings?.churchName || 'COP Zion Assembly';
  const monthEndingDisplay = `${MONTH_NAMES[selectedMonth].toUpperCase()} ${selectedYear}`;

  const renderOfficialStatementSheet = (sheetId?: string, extraClassName = '') => (
    <div
      id={sheetId}
      className={`bg-white text-slate-900 ${extraClassName}`}
      style={{ colorScheme: 'light' }}
    >
      {/* Colorized COP Masthead with App Logo */}
      <div className="rounded-lg overflow-hidden border-2 border-[#0b1f44] mb-3">
        <div
          className="px-4 py-2.5 flex items-center justify-between gap-3 text-white border-b-[3px] border-[#eab308]"
          style={{
            background: 'linear-gradient(90deg, #091836 0%, #0e2a5c 55%, #16408a 100%)',
          }}
        >
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-full bg-[#07142d] border-2 border-[#fbbf24] p-1 flex items-center justify-center shrink-0 shadow-sm">
              <img
                src={SYSTEM_LOGO_URL}
                alt="The Church of Pentecost logo"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <div className="text-[17px] font-extrabold tracking-wide leading-tight text-white">
                The Church of Pentecost
              </div>
              <div className="mt-0.5 flex items-center gap-2">
                <span className="inline-block px-2 py-0.5 rounded bg-[#fbbf24] text-[#091836] text-[10px] font-extrabold uppercase tracking-[0.18em]">
                  Tithes Statement
                </span>
                <span className="text-[10.5px] font-medium text-blue-100">
                  {settings?.area || 'Official Monthly Remittance Return'}
                </span>
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-amber-200">
              Statement Period
            </div>
            <div className="text-xs font-bold text-white mt-0.5">
              {tithesStatement.period.periodSummaryLabel}
            </div>
            <div className="text-[10px] text-blue-200 font-mono mt-0.5">
              Currency: {currency}
            </div>
          </div>
        </div>

        {/* Metadata Bar: District, Assembly, Date, Month Ending */}
        <div className="bg-[#f8fafc] px-4 py-2 grid grid-cols-2 gap-x-6 gap-y-1.5 text-[11.5px] border-t border-slate-200">
          <div className="flex items-baseline gap-2">
            <span className="font-semibold text-[#0e2a5c] shrink-0">District</span>
            <span className="flex-1 border-b border-slate-500 pb-0.5 text-center font-bold uppercase text-slate-950">
              {districtDisplay}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-semibold text-[#0e2a5c] shrink-0">Assembly</span>
            <span className="flex-1 border-b border-slate-500 pb-0.5 text-center font-bold uppercase text-slate-950">
              {assemblyDisplay}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-semibold text-[#0e2a5c] shrink-0">Date</span>
            <span className="flex-1 border-b border-slate-500 pb-0.5 text-center font-semibold text-slate-900">
              {statementDateDisplay}
            </span>
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-semibold text-[#0e2a5c] shrink-0">Month Ending</span>
            <span className="flex-1 border-b border-slate-500 pb-0.5 text-center font-bold uppercase text-[#0e2a5c]">
              {monthEndingDisplay}
            </span>
          </div>
        </div>
      </div>

      {/* Main Official Lines 1–16 Statement Table */}
      <table className="w-full border-collapse border-2 border-[#0b1f44] text-[11.5px] leading-tight">
        <colgroup>
          <col style={{ width: '54%' }} />
          <col style={{ width: '23%' }} />
          <col style={{ width: '23%' }} />
        </colgroup>
        <tbody>
          {/* CASH RECEIVED SECTION */}
          <tr className="bg-[#dbeafe] text-[#0b1f44]">
            <td className="py-1 px-2.5 font-extrabold uppercase tracking-wider border-b border-[#0b1f44]/40">
              <span className="inline-block w-6" />
              CASH RECEIVED
            </td>
            <td className="border-l-2 border-r border-b border-[#0b1f44] bg-[#eff6ff] py-1 px-2 text-center text-[9.5px] font-bold uppercase tracking-wider text-[#1e40af]">
              Collections / Deductions
            </td>
            <td className="border-b border-[#0b1f44] bg-[#e0f2fe] py-1 px-2 text-center text-[9.5px] font-bold uppercase tracking-wider text-[#0b1f44]">
              Summary Totals
            </td>
          </tr>

          {[
            { num: 1, label: '1st Week Collections', val: weekCollections[0] },
            { num: 2, label: '2nd Week Collections', val: weekCollections[1] },
            { num: 3, label: '3rd Week Collections', val: weekCollections[2] },
            { num: 4, label: '4th Week Collections', val: weekCollections[3] },
            { num: 5, label: '5th Week Collections', val: weekCollections[4] },
          ].map((row, i) => (
            <tr key={row.num} className={i % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
              <td className="py-1 px-2.5 border-b border-slate-200 text-slate-900">
                <span className="inline-block w-6 font-mono font-semibold text-[#1e40af]">
                  {row.num}
                </span>
                <span>{row.label}</span>
              </td>
              <td className="py-1 px-2 border-l-2 border-r border-b border-[#0b1f44] bg-white">
                <div className="flex items-center justify-between font-mono tabular-nums">
                  <span className="text-[10px] font-semibold text-[#1e40af]">{currency}</span>
                  <span className="font-medium text-slate-950">
                    {formatStatementNumber(row.val)}
                  </span>
                </div>
              </td>
              <td className="border-b border-slate-100 bg-slate-50/40" />
            </tr>
          ))}

          {/* Line 6: Total Tithes */}
          <tr className="bg-[#f0fdf4]">
            <td className="py-1.5 px-2.5 border-b border-[#0b1f44]/50 font-bold text-[#0b1f44]">
              <span className="inline-block w-6 font-mono text-[#047857]">6</span>
              <span>Total Tithes</span>
            </td>
            <td
              className="border-l-2 border-r border-b border-[#0b1f44]"
              style={{
                background: 'linear-gradient(135deg, #cbd5e1 0%, #94a3b8 100%)',
              }}
            />
            <td className="py-1.5 px-2 border-b border-[#0b1f44] bg-[#dcfce7]">
              <div className="flex items-center justify-between font-mono tabular-nums font-bold text-[#065f46]">
                <span className="text-[10px]">{currency}</span>
                <span>{formatStatementNumber(tithesStatement.grossMonthlyTithes)}</span>
              </div>
            </td>
          </tr>

          {/* DEDUCT LOCAL EXPENSES SECTION */}
          <tr className="bg-[#ffe4e6] text-[#9f1239]">
            <td className="py-1 px-2.5 font-extrabold uppercase tracking-wider border-b border-[#0b1f44]/30">
              <span className="inline-block w-6" />
              DEDUCT LOCAL EXPENSES
            </td>
            <td className="border-l-2 border-r border-b border-[#0b1f44] bg-[#fff1f2]" />
            <td className="border-b border-slate-100 bg-white" />
          </tr>

          {[
            { num: 7, label: 'Light', val: tithesStatement.totalsByBucket.light_bill.total },
            { num: 8, label: 'Water', val: tithesStatement.totalsByBucket.water_bill.total },
            { num: 9, label: 'Communion', val: tithesStatement.totalsByBucket.communion.total },
          ].map((row) => (
            <tr key={row.num} className="bg-white">
              <td className="py-1 px-2.5 border-b border-slate-200 text-slate-900">
                <span className="inline-block w-6 font-mono font-semibold text-[#be123c]">
                  {row.num}
                </span>
                <span>{row.label}</span>
              </td>
              <td className="py-1 px-2 border-l-2 border-r border-b border-[#0b1f44] bg-[#fff1f2]/75">
                <div className="flex items-center justify-between font-mono tabular-nums text-[#be123c]">
                  <span className="text-[10px] font-semibold">{currency}</span>
                  <span className="font-semibold">{formatStatementNumber(row.val)}</span>
                </div>
              </td>
              <td className="border-b border-slate-100 bg-white" />
            </tr>
          ))}

          {/* Line 10: Total Expenses */}
          <tr className="bg-[#fff1f2]">
            <td className="py-1 px-2.5 border-b border-slate-300 font-bold text-[#881337]">
              <span className="inline-block w-6 font-mono">10</span>
              <span>
                Total Expenses
                {tithesStatement.totalsByBucket.other.total > 0 && (
                  <span className="ml-1.5 text-[9.5px] font-normal text-[#9f1239]">
                    (incl. Other: {currency}{' '}
                    {formatStatementNumber(tithesStatement.totalsByBucket.other.total)})
                  </span>
                )}
              </span>
            </td>
            <td className="py-1 px-2 border-l-2 border-r border-b border-[#0b1f44] bg-[#ffe4e6]">
              <div className="flex items-center justify-between font-mono tabular-nums font-bold text-[#881337]">
                <span className="text-[10px]">{currency}</span>
                <span>{formatStatementNumber(tithesStatement.totalTithesExpenses)}</span>
              </div>
            </td>
            <td className="border-b border-slate-200 bg-white" />
          </tr>

          {/* Line 11: Gross Tithes */}
          <tr className="bg-[#eff6ff]">
            <td className="py-1.5 px-2.5 border-b border-[#0b1f44]/50 font-bold text-[#0b1f44]">
              <span className="inline-block w-6 font-mono text-[#1d4ed8]">11</span>
              <span>Gross Tithes</span>
            </td>
            <td className="border-l-2 border-r border-b border-[#0b1f44] bg-white" />
            <td className="py-1.5 px-2 border-b border-[#0b1f44] bg-[#dbeafe]">
              <div className="flex items-center justify-between font-mono tabular-nums font-bold text-[#0b1f44]">
                <span className="text-[10px]">{currency}</span>
                <span>{formatStatementNumber(tithesStatement.grossTithesBalance)}</span>
              </div>
            </td>
          </tr>

          {/* ALLOWABLE DEDUCTIONS SECTION */}
          <tr className="bg-[#fef3c7] text-[#92400e]">
            <td className="py-1 px-2.5 font-extrabold uppercase tracking-wider border-b border-[#0b1f44]/30">
              <span className="inline-block w-6" />
              ALLOWABLE DEDUCTIONS
            </td>
            <td className="border-l-2 border-r border-b border-[#0b1f44] bg-[#fffbeb]" />
            <td className="border-b border-slate-100 bg-white" />
          </tr>

          {/* Line 12: Local Development Fund 10% */}
          <tr className="bg-white">
            <td className="py-1 px-2.5 border-b border-slate-200 text-slate-900">
              <span className="inline-block w-6 font-mono font-semibold text-[#b45309]">12</span>
              <span>Local Development Fund 10%</span>
            </td>
            <td className="py-1 px-2 border-l-2 border-r border-b border-[#0b1f44] bg-[#fffbeb]">
              <div className="flex items-center justify-between font-mono tabular-nums text-[#92400e]">
                <span className="text-[10px] font-semibold">{currency}</span>
                <span className="font-semibold">
                  {formatStatementNumber(tithesStatement.ldfAmount)}
                </span>
              </div>
            </td>
            <td className="border-b border-slate-200 bg-white" />
          </tr>

          {/* Line 13: Net Tithes to District Office */}
          <tr className="bg-[#eff6ff]">
            <td className="py-1.5 px-2.5 border-b border-slate-300 font-bold text-[#0b1f44]">
              <span className="inline-block w-6 font-mono text-[#1d4ed8]">13</span>
              <span>Net Tithes to District Office</span>
            </td>
            <td className="border-l-2 border-r border-b border-[#0b1f44] bg-white" />
            <td className="py-1.5 px-2 border-b border-[#0b1f44] bg-[#dbeafe]">
              <div className="flex items-center justify-between font-mono tabular-nums font-bold text-[#0b1f44]">
                <span className="text-[10px]">{currency}</span>
                <span>{formatStatementNumber(tithesStatement.netTithes)}</span>
              </div>
            </td>
          </tr>

          {/* Line 14: Missions Offering */}
          <tr className="bg-white">
            <td className="py-1.5 px-2.5 border-b border-slate-300 text-slate-900">
              <span className="inline-block w-6 font-mono font-semibold text-[#047857]">14</span>
              <span>Missions Offering</span>
            </td>
            <td className="py-1.5 px-2 border-l-2 border-r border-b border-[#0b1f44] bg-[#ecfdf5]">
              <div className="flex items-center justify-between font-mono tabular-nums text-[#065f46]">
                <span className="text-[10px] font-semibold">{currency}</span>
                <span className="font-semibold">
                  {formatStatementNumber(tithesStatement.monthlyMissionsOffering)}
                </span>
              </div>
            </td>
            <td className="border-b border-[#0b1f44]/50 bg-white" />
          </tr>

          {/* Line 15: Total Net Tithes and Missions Offering */}
          <tr className="bg-[#ecfdf5]">
            <td className="py-1.5 px-2.5 border-b border-[#0b1f44]/50 font-bold text-[#065f46]">
              <span className="inline-block w-6 font-mono">15</span>
              <span>Total Net Tithes and Missions Offering</span>
            </td>
            <td
              className="border-l-2 border-r border-b border-[#0b1f44]"
              style={{
                background: 'linear-gradient(135deg, #cbd5e1 0%, #94a3b8 100%)',
              }}
            />
            <td className="py-1.5 px-2 border-b border-[#0b1f44] bg-[#d1fae5]">
              <div className="flex items-center justify-between font-mono tabular-nums font-bold text-[#065f46]">
                <span className="text-[10px]">{currency}</span>
                <span>{formatStatementNumber(tithesStatement.summaryTotal)}</span>
              </div>
            </td>
          </tr>

          {/* Line 16: Amount Payable */}
          <tr className="bg-[#eff6ff]">
            <td className="py-2 px-2.5 font-extrabold text-[#0b1f44]">
              <span className="inline-block w-6 font-mono text-[#1d4ed8]">16</span>
              <span>Amount Payable (Lines 13 &amp; 14)</span>
            </td>
            <td
              className="border-l-2 border-r border-[#0b1f44]"
              style={{
                background: 'linear-gradient(135deg, #94a3b8 0%, #64748b 100%)',
              }}
            />
            <td className="py-2 px-2 bg-[#0b1f44] text-white">
              <div className="flex items-center justify-between font-mono tabular-nums font-extrabold text-white">
                <span className="text-[10px] text-[#fbbf24]">{currency}</span>
                <span className="text-[12.5px]">
                  {formatStatementNumber(tithesStatement.summaryTotal)}
                </span>
              </div>
            </td>
          </tr>
        </tbody>
      </table>

      {/* Local Assembly Signatories */}
      <div className="grid grid-cols-2 gap-8 pt-6 pb-3 text-[11px] text-slate-800">
        <div>
          <div className="flex items-end gap-2">
            <span className="italic font-medium text-[#0e2a5c] shrink-0">Received by</span>
            <span className="flex-1 border-b border-slate-700 h-4" />
          </div>
          <div className="text-center font-bold italic text-slate-900 mt-1 pl-12">
            Presiding Elder
          </div>
        </div>
        <div>
          <div className="flex items-end gap-2">
            <span className="italic font-medium text-[#0e2a5c] shrink-0">Prepared by</span>
            <span className="flex-1 border-b border-slate-700 h-4" />
          </div>
          <div className="text-center font-bold italic text-slate-900 mt-1 pl-12">
            Local Financial Secretary
          </div>
        </div>
      </div>

      {/* District Financial Secretary Receipt Section */}
      <div className="border-2 border-[#0b1f44] rounded-md overflow-hidden mt-1">
        <div className="bg-[#dbeafe] border-b border-[#0b1f44] py-1 px-3 text-center">
          <div className="text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#0b1f44]">
            RECEIPT
          </div>
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#1e40af]">
            (TO BE FILLED BY DISTRICT FINANCIAL SECRETARY)
          </div>
        </div>

        <div className="px-4 py-2.5 space-y-2.5 text-[11px] italic text-slate-900 bg-white">
          <div className="flex items-end gap-2">
            <span className="shrink-0">Received by</span>
            <span className="flex-1 border-b border-dotted border-slate-600 h-3.5" />
            <span className="shrink-0">the sum of</span>
            <span className="flex-1 border-b border-dotted border-slate-600 h-3.5" />
          </div>

          <div className="flex items-end gap-2">
            <span className="flex-1 border-b border-dotted border-slate-600 h-3.5" />
            <span className="shrink-0 font-semibold not-italic text-[#0b1f44]">Cedis</span>
          </div>

          <div className="flex items-end gap-2">
            <span className="shrink-0">being Tithes and offerings for Month</span>
            <span className="flex-1 border-b border-dotted border-slate-600 h-3.5" />
          </div>

          <div className="grid grid-cols-2 gap-10 pt-2 items-end">
            <div className="flex items-end gap-2">
              <span className="shrink-0">Date</span>
              <span className="flex-1 border-b border-dotted border-slate-600 h-3.5" />
            </div>
            <div>
              <div className="border-b border-slate-800 h-4" />
              <div className="text-center text-[10px] font-extrabold not-italic uppercase tracking-wider text-[#0b1f44] mt-1">
                DIST. FINANCIAL SECRETARY
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Statutory Submission Note */}
      <div className="mt-2.5 rounded-md bg-[#fffbeb] border border-[#f59e0b]/70 px-3 py-1.5 text-center text-[10px] font-bold text-[#78350f] leading-snug">
        NOTE: The Monthly Statement must be completed and submitted with the Total Amount payable
        (Line 16) to the District Office before the 9th Calendar day of every month.
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Screen Header */}
      <div className="no-print">
        <PageHeader
          title="Monthly Tithes Statement"
          accent="amber"
          icon={<Receipt className="w-5 h-5" />}
          actions={
            <>
              <button type="button" onClick={handleExportExcel} className={secondaryBtnClass}>
                <FileSpreadsheet className="w-4 h-4" />
                Export Excel
              </button>
              <button
                type="button"
                onClick={() => setPreviewOpen(true)}
                className={secondaryBtnClass}
              >
                <Eye className="w-4 h-4" />
                Official Form Preview
              </button>
              <button
                type="button"
                onClick={() => triggerTithesPrint()}
                className={secondaryBtnClass}
              >
                <Printer className="w-4 h-4" />
                Print Statement
              </button>
              {canManage && (
                <button
                  type="button"
                  onClick={() => openRecordExpenseModal('light_bill')}
                  className={primaryBtnClass}
                >
                  <Plus className="w-4 h-4" />
                  Record Tithes Expense
                </button>
              )}
            </>
          }
        />
      </div>

      {banner && (
        <div className="no-print">
          <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />
        </div>
      )}

      {/* Screen-only Interactive Dashboard Wrapper */}
      <div className="space-y-6 no-print">

      {/* Month & Quick Expense Toolbar */}
      <div className="no-print surface-card p-3.5 space-y-2.5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 mr-1">
              <Calendar className="w-4 h-4 text-amber-600 dark:text-amber-400" />
              Statement Month:
            </span>
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="Previous month"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <select
              aria-label="Select month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className={`${inputClass} w-auto py-1.5 text-xs font-semibold`}
            >
              {MONTH_NAMES.map((m, idx) => (
                <option key={m} value={idx}>
                  {m}
                </option>
              ))}
            </select>
            <select
              aria-label="Select year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className={`${inputClass} w-auto py-1.5 text-xs font-mono font-semibold`}
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="Next month"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const d = new Date();
                setSelectedYear(d.getFullYear());
                setSelectedMonth(d.getMonth());
              }}
              className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-500/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
            >
              This Month
            </button>
          </div>

          {canManage && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                Quick Add:
              </span>
              <button
                type="button"
                onClick={() => openRecordExpenseModal('light_bill')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 border border-amber-200/80 dark:border-amber-500/30 hover:bg-amber-100 dark:hover:bg-amber-900/40 transition-colors cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                Light Bill
              </button>
              <button
                type="button"
                onClick={() => openRecordExpenseModal('water_bill')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-sky-50 dark:bg-sky-950/40 text-sky-800 dark:text-sky-300 border border-sky-200/80 dark:border-sky-500/30 hover:bg-sky-100 dark:hover:bg-sky-900/40 transition-colors cursor-pointer"
              >
                <Droplets className="w-3.5 h-3.5" />
                Water Bill
              </button>
              <button
                type="button"
                onClick={() => openRecordExpenseModal('communion')}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200/80 dark:border-rose-500/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors cursor-pointer"
              >
                <Wine className="w-3.5 h-3.5" />
                Communion
              </button>
            </div>
          )}
        </div>

        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-amber-500 shrink-0" />
            <span>
              <strong>Tithes Cycle:</strong> {tithesStatement.period.periodSummaryLabel}
            </span>
          </span>
          <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {tithesStatement.weeklySchedules.length} Sundays ({tithesStatement.period.periodStartDate} to {tithesStatement.period.periodEndDate})
          </span>
        </div>
      </div>

      {/* Pending Tithes Expenses Notice */}
      {tithesStatement.pendingTitheExpensesCount > 0 && (
        <div className="no-print rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-500/30 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            <strong>{tithesStatement.pendingTitheExpensesCount}</strong> tithes expense{' '}
            {tithesStatement.pendingTitheExpensesCount === 1 ? 'voucher' : 'vouchers'} totaling{' '}
            <strong className="font-mono tabular-nums">
              {formatCurrency(tithesStatement.pendingTitheExpensesAmount, currency)}
            </strong>{' '}
            in this statement cycle {tithesStatement.pendingTitheExpensesCount === 1 ? 'is' : 'are'} awaiting
            approval/posting in Finance &amp; Ledger.
          </span>
        </div>
      )}

      {/* Top 4 KPI Tiles */}
      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <KpiTile
            label={`Gross Monthly Tithes (${MONTH_NAMES[selectedMonth]})`}
            value={formatCurrency(tithesStatement.grossMonthlyTithes, currency)}
            tone="positive"
            icon={<Coins className="w-4 h-4" />}
            subtext={`Expenses: ${formatCurrency(tithesStatement.totalTithesExpenses, currency)} · Balance: ${formatCurrency(tithesStatement.grossTithesBalance, currency)}`}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="LDF — Local Dev. Fund (10%)"
            value={formatCurrency(tithesStatement.ldfAmount, currency)}
            tone="warning"
            icon={<TrendingDown className="w-4 h-4" />}
            subtext={`10% of Gross Tithes Balance (${formatCurrency(tithesStatement.grossTithesBalance, currency)})`}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Net Tithes"
            value={formatCurrency(tithesStatement.netTithes, currency)}
            tone="primary"
            icon={<Scale className="w-4 h-4" />}
            subtext="Gross Tithes Balance minus 10% LDF"
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Total (Net Tithes + Missions)"
            value={formatCurrency(tithesStatement.summaryTotal, currency)}
            tone="teal"
            icon={<Receipt className="w-4 h-4" />}
            subtext={`Missions Offering (4020): ${formatCurrency(tithesStatement.monthlyMissionsOffering, currency)}`}
          />
        </StaggerItem>
      </StaggerGrid>

      {/* SECTION 1: WEEK-BY-WEEK MONTHLY TITHES SCHEDULE */}
      <SectionCard
        title={`Monthly Tithes Collection (Week by Week) — ${monthLabel}`}
        subtitle={`Cycle: ${tithesStatement.period.periodSummaryLabel}`}
        accent="amber"
      >
        <div className="overflow-x-auto rounded-xl border border-slate-200/90 dark:border-slate-800">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4 whitespace-nowrap">Week</th>
                <th className="py-3 px-4 whitespace-nowrap">Service Date</th>
                <th className="py-3 px-4">Week Type</th>
                <th className="py-3 px-4 whitespace-nowrap">Receipt No.</th>
                <th className="py-3 px-4 whitespace-nowrap">Payment Method</th>
                <th className="py-3 px-4 text-right whitespace-nowrap">Tithes Amount ({currency})</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {tithesStatement.weeklySchedules.map((ws) => {
                if (ws.entries.length === 0) {
                  return (
                    <tr
                      key={ws.week}
                      className="text-slate-400 dark:text-slate-500 bg-slate-50/35 dark:bg-slate-900/20"
                    >
                      <td className="py-3 px-4 font-semibold text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {ws.week}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs">—</td>
                      <td className="py-3 px-4 text-xs italic">No tithes recorded</td>
                      <td className="py-3 px-4 font-mono text-xs">—</td>
                      <td className="py-3 px-4 text-xs">—</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(0, currency)}
                      </td>
                    </tr>
                  );
                }

                return (
                  <React.Fragment key={ws.week}>
                    {ws.entries.map((entry, idx) => (
                      <tr
                        key={entry.id}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                      >
                        <td className="py-3 px-4 font-semibold text-slate-950 dark:text-slate-100 whitespace-nowrap">
                          {idx === 0 ? ws.week : ''}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                          {entry.date}
                        </td>
                        <td className="py-3 px-4 text-slate-800 dark:text-slate-200">
                          {entry.weekType}
                        </td>
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-blue-700 dark:text-sky-400 whitespace-nowrap">
                          {entry.receiptNumber}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {entry.paymentMethod}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-slate-950 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(entry.amount, currency)}
                        </td>
                      </tr>
                    ))}
                    {ws.entries.length > 1 && (
                      <tr className="bg-amber-50/45 dark:bg-amber-950/15 text-xs font-semibold text-amber-950 dark:text-amber-200">
                        <td className="py-2 px-4" colSpan={5}>
                          {ws.week} Subtotal ({ws.entries.length} receipts)
                        </td>
                        <td className="py-2 px-4 text-right font-mono tabular-nums">
                          {formatCurrency(ws.weekTotal, currency)}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 dark:border-slate-700 bg-emerald-50/70 dark:bg-emerald-950/25 font-bold text-slate-950 dark:text-white">
                <td className="py-3.5 px-4 text-xs uppercase tracking-wider" colSpan={5}>
                  TOTAL GROSS TITHES COLLECTED — {monthLabel} ({tithesStatement.period.periodSummaryLabel})
                </td>
                <td className="py-3.5 px-4 text-right font-mono tabular-nums text-base text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                  {formatCurrency(tithesStatement.grossMonthlyTithes, currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </SectionCard>

      {/* SECTION 2: TITHES EXPENSES (FULL-WIDTH WITH WELL-ARRANGED CATEGORY & NARRATION DETAILS) */}
      <SectionCard
        title={`Tithes Expenses (Light Bill, Water Bill & Communion) — ${monthLabel}`}
        subtitle={`Approved statutory deductions charged within ${tithesStatement.period.periodSummaryLabel}`}
        accent="rose"
      >
        {/* 3 Statutory Category Summary Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 mb-5">
          <div className="rounded-xl bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200/80 dark:border-amber-500/25 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-900 dark:text-amber-300">
                <Zap className="w-3.5 h-3.5" />
                Light Bill (Electricity)
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                {formatCurrency(tithesStatement.totalsByBucket.light_bill.total, currency)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Account 5011 · {tithesStatement.totalsByBucket.light_bill.count}{' '}
                {tithesStatement.totalsByBucket.light_bill.count === 1 ? 'entry' : 'entries'}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5" />
            </div>
          </div>

          <div className="rounded-xl bg-sky-50/70 dark:bg-sky-950/25 border border-sky-200/80 dark:border-sky-500/25 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-900 dark:text-sky-300">
                <Droplets className="w-3.5 h-3.5" />
                Water Bill
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                {formatCurrency(tithesStatement.totalsByBucket.water_bill.total, currency)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Account 5012 · {tithesStatement.totalsByBucket.water_bill.count}{' '}
                {tithesStatement.totalsByBucket.water_bill.count === 1 ? 'entry' : 'entries'}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Droplets className="w-5 h-5" />
            </div>
          </div>

          <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/80 dark:border-rose-500/25 p-4 flex items-center justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-900 dark:text-rose-300">
                <Wine className="w-3.5 h-3.5" />
                Communion (Lord&apos;s Supper)
              </div>
              <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                {formatCurrency(tithesStatement.totalsByBucket.communion.total, currency)}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                Account 5013 · {tithesStatement.totalsByBucket.communion.count}{' '}
                {tithesStatement.totalsByBucket.communion.count === 1 ? 'entry' : 'entries'}
              </div>
            </div>
            <div className="w-10 h-10 rounded-xl bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300 flex items-center justify-center shrink-0">
              <Wine className="w-5 h-5" />
            </div>
          </div>
        </div>

        {/* Itemized Tithes Expense Ledger */}
        {tithesStatement.expenseEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 dark:text-slate-400 space-y-2">
            <p>
              No posted Light Bill, Water Bill, or Communion expenses recorded for{' '}
              {tithesStatement.period.periodSummaryLabel}.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={() => openRecordExpenseModal('light_bill')}
                className="no-print inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Record a Tithes Expense now
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200/90 dark:border-slate-800">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Voucher / Ref</th>
                  <th className="py-3 px-4 whitespace-nowrap">Category</th>
                  <th className="py-3 px-4">Narration &amp; Payee</th>
                  <th className="py-3 px-4 text-right whitespace-nowrap">Amount ({currency})</th>
                  {canEdit && (
                    <th className="no-print py-3 px-4 text-right whitespace-nowrap">Actions</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {tithesStatement.expenseEntries.map((exp) => {
                  const CategoryIcon =
                    exp.bucket === 'light_bill'
                      ? Zap
                      : exp.bucket === 'water_bill'
                        ? Droplets
                        : exp.bucket === 'communion'
                          ? Wine
                          : FileText;
                  const iconBoxClass =
                    exp.bucket === 'light_bill'
                      ? 'bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300'
                      : exp.bucket === 'water_bill'
                        ? 'bg-sky-100 dark:bg-sky-500/15 text-sky-700 dark:text-sky-300'
                        : exp.bucket === 'communion'
                          ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300';

                  return (
                    <tr
                      key={exp.id}
                      className="hover:bg-slate-50/75 dark:hover:bg-slate-800/40 align-middle transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {exp.date}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                        <div className="font-semibold text-blue-700 dark:text-sky-400">
                          {exp.voucherNumber}
                        </div>
                        {exp.chequeNumber && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
                            Chq #{exp.chequeNumber}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconBoxClass}`}
                          >
                            <CategoryIcon className="w-3.5 h-3.5" />
                          </span>
                          <div>
                            <div className="text-xs font-bold text-slate-950 dark:text-slate-100">
                              {BUCKET_SHORT_LABELS[exp.bucket]}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              Acct {exp.accountCode}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 min-w-[240px]">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                          {exp.description}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          <UserCheck className="w-3 h-3 shrink-0 text-slate-400" />
                          <span>
                            Payee:{' '}
                            <span className="font-medium text-slate-700 dark:text-slate-300">
                              {exp.payeeName}
                            </span>
                          </span>
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                        {formatCurrency(exp.amount, currency)}
                      </td>
                      {canEdit && (
                        <td className="no-print py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditExpenseModal(exp)}
                              title="Edit expense"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-800 dark:text-sky-300 bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/20 border border-blue-200/70 dark:border-blue-500/25 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(exp)}
                              title="Delete expense"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 hover:bg-rose-100 dark:hover:bg-rose-500/20 border border-rose-200/70 dark:border-rose-500/25 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t-2 border-slate-300 dark:border-slate-700 bg-rose-50/60 dark:bg-rose-950/20 font-bold text-slate-950 dark:text-white">
                  <td className="py-3 px-4 text-xs uppercase tracking-wider" colSpan={4}>
                    Total Tithes Expenses ({tithesStatement.expenseEntries.length}{' '}
                    {tithesStatement.expenseEntries.length === 1 ? 'item' : 'items'})
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-base text-rose-800 dark:text-rose-300 whitespace-nowrap">
                    {formatCurrency(tithesStatement.totalTithesExpenses, currency)}
                  </td>
                  {canEdit && <td className="no-print" />}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </SectionCard>

      {/* SECTION 3: MONTHLY TITHES RECONCILIATION + MONTHLY REMITTANCE SUMMARY */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Reconciliation */}
        <div className="lg:col-span-7">
          <SectionCard
            title="Monthly Tithes Reconciliation"
            subtitle={`Gross Tithes, Expenses, 10% LDF & Net Tithes (${tithesStatement.period.periodSummaryLabel})`}
            accent="cobalt"
          >
            <div className="space-y-3 text-sm">
              {/* Step 1: Gross Monthly Tithes */}
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Gross Monthly Tithes (Weeks 1–{tithesStatement.weeklySchedules.length})
                </span>
                <span className="font-mono tabular-nums font-bold text-emerald-700 dark:text-emerald-400">
                  {formatCurrency(tithesStatement.grossMonthlyTithes, currency)}
                </span>
              </div>

              {/* Step 2: Less Tithes Expenses */}
              <div className="pt-1 space-y-2 text-xs">
                <div className="font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                  Less: Approved Tithes Expenses
                </div>
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Light Bill (Electricity)
                  </span>
                  <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                    ({formatCurrency(tithesStatement.totalsByBucket.light_bill.total, currency)})
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                    Water Bill
                  </span>
                  <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                    ({formatCurrency(tithesStatement.totalsByBucket.water_bill.total, currency)})
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                  <span className="inline-flex items-center gap-1.5">
                    <Wine className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                    Communion (Lord&apos;s Supper)
                  </span>
                  <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                    ({formatCurrency(tithesStatement.totalsByBucket.communion.total, currency)})
                  </span>
                </div>
                {tithesStatement.totalsByBucket.other.total > 0 && (
                  <div className="flex items-center justify-between text-slate-700 dark:text-slate-300">
                    <span>Other Tithes Deductions</span>
                    <span className="font-mono tabular-nums text-rose-700 dark:text-rose-400">
                      ({formatCurrency(tithesStatement.totalsByBucket.other.total, currency)})
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between py-2 border-t border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-700 dark:text-rose-300">
                <span>Total Tithes Expenses</span>
                <span className="font-mono tabular-nums">
                  ({formatCurrency(tithesStatement.totalTithesExpenses, currency)})
                </span>
              </div>

              {/* Step 3: Gross Tithes Balance */}
              <div className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-slate-100/90 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/80">
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  Gross Tithes Balance
                </span>
                <span className="font-mono tabular-nums font-bold text-slate-950 dark:text-white">
                  {formatCurrency(tithesStatement.grossTithesBalance, currency)}
                </span>
              </div>

              {/* Step 4: Less 10% LDF (Local Development Fund) */}
              <div className="flex items-center justify-between py-2 px-3 rounded-lg bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-500/25 text-xs">
                <div>
                  <div className="font-semibold text-amber-950 dark:text-amber-200">
                    Less: LDF (Local Development Fund) — 10%
                  </div>
                  <div className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                    10% of Gross Tithes Balance ({formatCurrency(tithesStatement.grossTithesBalance, currency)})
                  </div>
                </div>
                <span className="font-mono tabular-nums font-bold text-amber-800 dark:text-amber-300 shrink-0 ml-2">
                  ({formatCurrency(tithesStatement.ldfAmount, currency)})
                </span>
              </div>

              {/* Step 5: Net Tithes */}
              <div className="flex items-center justify-between py-2.5 px-3 rounded-lg bg-blue-50/85 dark:bg-blue-950/35 border border-blue-200/90 dark:border-blue-500/30">
                <div>
                  <div className="font-bold text-blue-950 dark:text-sky-200">Net Tithes</div>
                  <div className="text-[11px] text-blue-700/85 dark:text-sky-300/80">
                    Gross Tithes Balance minus 10% LDF
                  </div>
                </div>
                <span className="font-mono tabular-nums text-base font-bold text-blue-900 dark:text-sky-300">
                  {formatCurrency(tithesStatement.netTithes, currency)}
                </span>
              </div>
            </div>
          </SectionCard>
        </div>

        {/* Right 5 Cols: Official Monthly Remittance Summary (Net Tithes + Missions Offering = Total) */}
        <div className="lg:col-span-5">
          <SectionCard
            title={`Summary — ${monthLabel}`}
            subtitle="Combined Net Tithes and Missions Offering (Account 4020) total"
            accent="emerald"
          >
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <span className="font-medium text-slate-700 dark:text-slate-300">Net Tithes:</span>
                <span className="font-mono tabular-nums font-semibold text-slate-950 dark:text-white">
                  {formatCurrency(tithesStatement.netTithes, currency)}
                </span>
              </div>

              <div className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Missions Offering:
                  </span>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Account 4020 · {tithesStatement.missionsReceiptCount}{' '}
                    {tithesStatement.missionsReceiptCount === 1 ? 'receipt' : 'receipts'} in cycle
                  </div>
                </div>
                <span className="font-mono tabular-nums font-semibold text-slate-950 dark:text-white">
                  {formatCurrency(tithesStatement.monthlyMissionsOffering, currency)}
                </span>
              </div>

              <div className="rounded-xl bg-gradient-to-br from-[#0b1f44] via-[#13326b] to-[#1e40af] text-white p-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-200">
                      Total ({monthLabel})
                    </div>
                    <div className="text-[11px] text-blue-200/85 mt-0.5">
                      Net Tithes + Missions Offering
                    </div>
                  </div>
                  <div className="text-2xl font-bold font-mono tabular-nums text-white">
                    {formatCurrency(tithesStatement.summaryTotal, currency)}
                  </div>
                </div>
              </div>
            </div>
          </SectionCard>
        </div>
      </div>

      </div>

      {/* Dedicated Single-Page Colorized Official Tithes Statement (Printed on US Letter) */}
      {renderOfficialStatementSheet('printable-tithes-sheet', 'hidden print:block')}

      {/* Official Form Preview Modal */}
      <Modal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Official COP Tithes Statement — ${monthLabel}`}
        subtitle="Colorized single-page US Letter print layout with live church figures"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-950 p-3 sm:p-5 overflow-x-auto">
            <div className="min-w-[580px] rounded-lg shadow-sm bg-white p-5">
              {renderOfficialStatementSheet()}
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setPreviewOpen(false)}
              className={secondaryBtnClass}
            >
              Close
            </button>
            <button
              type="button"
              onClick={() => triggerTithesPrint()}
              className={primaryBtnClass}
            >
              <Printer className="w-4 h-4" />
              Print 1-Page Statement
            </button>
          </div>
        </div>
      </Modal>

      {/* Record / Edit Tithes Expense Modal */}
      <Modal
        open={expenseModalOpen}
        onClose={() => {
          if (!saving) {
            setExpenseModalOpen(false);
            setEditingExpense(null);
          }
        }}
        title={
          editingExpense
            ? `Edit Tithes Expense — ${editingExpense.voucherNumber}`
            : 'Record Tithes Expense'
        }
        subtitle={
          editingExpense
            ? 'Updates the posted payment voucher and linked double-entry journal atomically.'
            : `Records a Light Bill, Water Bill, or Communion disbursement for ${monthLabel} as an auditable payment voucher.`
        }
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveTithesExpense} className="space-y-4">
          {/* Expense Category Selector */}
          <div>
            <label className={labelClass}>Tithes Expense Category *</label>
            <div className="grid grid-cols-2 gap-2.5">
              {(
                [
                  { key: 'light_bill', label: 'Light Bill', code: '5011', icon: Zap, tone: 'amber' },
                  { key: 'water_bill', label: 'Water Bill', code: '5012', icon: Droplets, tone: 'sky' },
                  { key: 'communion', label: 'Communion', code: '5013', icon: Wine, tone: 'rose' },
                  { key: 'other', label: 'Other Tithes Expense', code: '4010', icon: FileText, tone: 'indigo' },
                ] as const
              ).map((opt) => {
                const Icon = opt.icon;
                const active = expenseForm.expenseKey === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => handleSelectExpenseType(opt.key)}
                    className={`flex items-center justify-between p-3 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 dark:border-blue-400 ring-1 ring-blue-500/30'
                        : 'bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-700 hover:border-slate-300'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Icon className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                      {opt.label}
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">{opt.code}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={`${labelClass} flex items-center gap-1.5`}>
                <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                <span>Expense Date *</span>
              </label>
              <DatePicker
                required
                value={expenseForm.voucherDate}
                onChange={(val) => setExpenseForm((prev) => ({ ...prev, voucherDate: val }))}
                placeholder="Select date"
              />
            </div>

            <div>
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
                value={expenseForm.amount}
                onChange={(e) => setExpenseForm((prev) => ({ ...prev, amount: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={`${labelClass} flex items-center gap-1.5`}>
                <UserCheck className="w-3.5 h-3.5 text-slate-500" />
                <span>Payee Name *</span>
              </label>
              <input
                required
                minLength={2}
                maxLength={140}
                value={expenseForm.payeeName}
                onChange={(e) => setExpenseForm((prev) => ({ ...prev, payeeName: e.target.value }))}
                placeholder="e.g., ECG, Ghana Water, Supplier"
                className={inputClass}
              />
            </div>

            <div>
              <label className={`${labelClass} flex items-center gap-1.5`}>
                <Hash className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                <span>Cheque / Receipt Ref</span>
              </label>
              <input
                maxLength={40}
                value={expenseForm.chequeNumber}
                onChange={(e) => setExpenseForm((prev) => ({ ...prev, chequeNumber: e.target.value }))}
                placeholder="Optional cheque or bill ref"
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div>
            <label className={`${labelClass} flex items-center gap-1.5`}>
              <FileText className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Description / Narration *</span>
            </label>
            <input
              required
              minLength={2}
              maxLength={240}
              value={expenseForm.description}
              onChange={(e) => setExpenseForm((prev) => ({ ...prev, description: e.target.value }))}
              placeholder="e.g., Monthly ECG prepaid light bill for auditorium"
              className={inputClass}
            />
          </div>

          <div>
            <label className={`${labelClass} flex items-center gap-1.5`}>
              <Landmark className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
              <span>Paid From (Cash / Bank Account) *</span>
            </label>
            <select
              value={expenseForm.creditAccountCode}
              onChange={(e) =>
                setExpenseForm((prev) => ({ ...prev, creditAccountCode: e.target.value }))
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

          {/* Workflow Posting Mode (Create Mode Only) */}
          {!editingExpense && (
            <div className={`grid grid-cols-1 ${isAdmin ? 'sm:grid-cols-2' : ''} gap-2.5`}>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setExpenseForm((prev) => ({ ...prev, postMode: 'post_now' }))}
                  className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                    expenseForm.postMode === 'post_now'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500 dark:border-emerald-400 ring-1 ring-emerald-500/30'
                      : 'bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                    <CheckCheck className="w-3.5 h-3.5" />
                    Post to Ledger Immediately
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    Updates Tithes Statement &amp; Cashbook right away.
                  </p>
                </button>
              )}
              <button
                type="button"
                onClick={() => setExpenseForm((prev) => ({ ...prev, postMode: 'submit' }))}
                className={`text-left rounded-xl p-3 border transition-all cursor-pointer ${
                  expenseForm.postMode === 'submit'
                    ? 'bg-blue-50 dark:bg-blue-950/40 border-blue-500 dark:border-blue-400 ring-1 ring-blue-500/30'
                    : 'bg-white dark:bg-slate-900/70 border-slate-200 dark:border-slate-700'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-blue-800 dark:text-blue-300">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Submit for Approval
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                  Queues in Payment Vouchers for signatory approval.
                </p>
              </button>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              disabled={saving}
              onClick={() => {
                setExpenseModalOpen(false);
                setEditingExpense(null);
              }}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              <CheckCircle2 className="w-4 h-4" />
              {saving
                ? 'Saving...'
                : editingExpense
                  ? 'Save Expense Changes'
                  : expenseForm.postMode === 'post_now'
                    ? 'Record & Post Expense'
                    : 'Submit Tithes Expense'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Tithes Expense Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Delete Tithes Expense"
        subtitle="Confirm permanent removal from the Tithes Statement and Finance Ledger"
        maxWidth="max-w-md"
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/75 dark:bg-rose-950/35 p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-rose-900 dark:text-rose-200">
                  {deleteTarget.bucketLabel}
                </span>
                <span className="font-mono font-bold text-rose-700 dark:text-rose-300">
                  {formatCurrency(deleteTarget.amount, currency)}
                </span>
              </div>
              <div className="text-slate-700 dark:text-slate-300">
                {deleteTarget.description} · {deleteTarget.payeeName}
              </div>
              <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {deleteTarget.date} · Voucher {deleteTarget.voucherNumber}
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {deleteTarget.voucher.items && deleteTarget.voucher.items.length > 1
                ? 'This expense is one line item on a multi-entry payment voucher. Deleting it will remove only this line item and re-balance the voucher and ledger entry automatically.'
                : 'This will permanently remove the payment voucher and its linked journal entry, and immediately recalculate Gross Tithes Balance, 10% LDF, Net Tithes, and Monthly Summary.'}
            </p>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={deleting}
                onClick={() => setDeleteTarget(null)}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteExpense}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                {deleting ? 'Deleting...' : 'Delete Expense'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
