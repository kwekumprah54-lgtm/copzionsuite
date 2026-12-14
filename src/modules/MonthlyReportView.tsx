import React, { useMemo, useState } from 'react';
import {
  BookText,
  Printer,
  FileSpreadsheet,
  ChevronLeft,
  ChevronRight,
  Calendar,
  TrendingUp,
  TrendingDown,
  Wallet,
  Scale,
  Building2,
  Coins,
  Layers,
  AlertCircle,
  SlidersHorizontal,
  Eye,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  isMinistryAccountCode,
  MONTH_NAMES,
  SYSTEM_LOGO_URL,
} from '../lib/constants';
import { exportToExcel, formatCurrency, todayIsoDate, triggerCashbookPrint } from '../lib/utils';
import { logAuditEvent } from '../services/supabaseService';
import {
  CashBookAnalysisSheet,
  type CashBookAnalysisRow,
} from '../components/finance/CashBookAnalysisSheet';
import {
  AnimatedProgressBar,
  Banner,
  EmptyState,
  inputClass,
  KpiTile,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  SectionCard,
  StaggerGrid,
  StaggerItem,
} from '../components/ui/Primitives';

type ReportSectionTab = 'full' | 'analysis' | 'summary' | 'cashbook';

interface CashbookRow {
  id: string;
  date: string;
  ref: string;
  chequeNumber?: string;
  type: 'Receipt' | 'Payment';
  particulars: string;
  subParticulars?: string;
  accountSummary: string;
  cashAccountCode: string;
  debit: number;
  credit: number;
  runningBalance: number;
}

interface AccountMonthlyRow {
  code: string;
  name: string;
  group: 'Tithes' | 'Local Fund' | 'Ministry Account' | 'Other Income';
  receipts: number;
  disbursements: number;
  net: number;
  txCount: number;
}

function getMonthPrefix(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
}

function getInitialYearMonth(): { year: number; month: number } {
  const now = new Date();
  return { year: now.getFullYear(), month: now.getMonth() };
}

function formatAnalysisDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const year = parts[0];
  const monthIdx = Number(parts[1]) - 1;
  const day = Number(parts[2]);
  const shortMonth = (MONTH_NAMES[monthIdx] || '').slice(0, 3);
  if (!shortMonth || !Number.isFinite(day)) return isoDate;
  return `${day}-${shortMonth}-${year}`;
}

function buildAssemblyCode(churchName?: string): string {
  const cleaned = (churchName || 'ZION').trim();
  const stripped = cleaned
    .replace(/^(?:the\s+)?church\s+of\s+pentecost[\s—–\-|:,]*/i, '')
    .replace(/^cop[\s—–\-|:,]*/i, '')
    .replace(/[\s—–\-|:,]*assembly$/i, '')
    .trim();
  return (stripped || 'ZION').toUpperCase();
}

const SAMPLE_NOVEMBER_2026_ROWS: CashBookAnalysisRow[] = [
  {
    id: 'sample-1',
    dateDisplay: '8-Nov-2026',
    particulars: 'Tithes',
    receiptNumber: '',
    total: 1604.2,
    cash: 0,
    savings: 1604.2,
    tithes: 1604.2,
    missionsOffering: 0,
    youth: 0,
    women: 0,
    children: 0,
    evangelism: 0,
    pemem: 0,
    freewillOffering: 0,
    localOffering: 0,
  },
  {
    id: 'sample-2',
    dateDisplay: '15-Nov-2026',
    particulars: 'Tithes, Local Offering, Children, Youth',
    receiptNumber: '',
    total: 2903.0,
    cash: 0,
    savings: 2903.0,
    tithes: 1824.0,
    missionsOffering: 0,
    youth: 28.5,
    women: 0,
    children: 50.5,
    evangelism: 0,
    pemem: 0,
    freewillOffering: 0,
    localOffering: 1000.0,
  },
  {
    id: 'sample-3',
    dateDisplay: '22-Nov-2026',
    particulars: 'Tithes, Free Will Offering, Local Offering, Children',
    receiptNumber: '',
    total: 2612.0,
    cash: 0,
    savings: 2612.0,
    tithes: 1009.0,
    missionsOffering: 0,
    youth: 20.0,
    women: 0,
    children: 50.0,
    evangelism: 0,
    pemem: 0,
    freewillOffering: 331.5,
    localOffering: 1201.5,
  },
  {
    id: 'sample-4',
    dateDisplay: '29-Nov-2026',
    particulars: 'Tithes, Free Will Offering, Local Offering, Children, Youth',
    receiptNumber: '',
    total: 2753.7,
    cash: 0,
    savings: 2753.7,
    tithes: 1031.0,
    missionsOffering: 0,
    youth: 0,
    women: 0,
    children: 67.7,
    evangelism: 0,
    pemem: 0,
    freewillOffering: 351.0,
    localOffering: 1304.0,
  },
];

export function MonthlyReportView() {
  const { profile, settings } = useAuth();
  const { accounts, transactions, paymentVouchers, users } = useData();
  const currency = settings?.currency || 'GHS';

  const initial = getInitialYearMonth();
  const [selectedYear, setSelectedYear] = useState<number>(initial.year);
  const [selectedMonth, setSelectedMonth] = useState<number>(initial.month);
  const [viewTab, setViewTab] = useState<ReportSectionTab>('full');
  const [cashAccountFilter, setCashAccountFilter] = useState<string>('ALL');
  const [banner, setBanner] = useState<{ type: 'success' | 'info' | 'error'; message: string } | null>(null);

  // Cash Book Analysis Sheet Settings
  const defaultAssembly = buildAssemblyCode(settings?.churchName);
  const defaultFinanceSec = useMemo(
    () =>
      users.find((u) => u.active && (u.role === 'finance_secretary' || u.position === 'Financial Secretary'))
        ?.displayName || '',
    [users]
  );
  const defaultPresidingElder = useMemo(
    () =>
      users.find((u) => u.active && (u.role === 'presiding_elder' || u.position === 'Presiding Elder'))
        ?.displayName || '',
    [users]
  );

  const [analysisAssembly, setAnalysisAssembly] = useState<string>(defaultAssembly);
  const [analysisBankName, setAnalysisBankName] = useState<string>('LOWER PRA COMMUNITY BANK PLC.');
  const [analysisBankAccountLabel, setAnalysisBankAccountLabel] = useState<string>('SAVINGS');
  const [analysisSerialOverride, setAnalysisSerialOverride] = useState<string>('');
  const [analysisItemsMonthMode, setAnalysisItemsMonthMode] = useState<'previous' | 'current'>('previous');
  const [analysisGroupMode, setAnalysisGroupMode] = useState<'by_date' | 'by_receipt'>('by_date');
  const [analysisChannelMode, setAnalysisChannelMode] = useState<'auto' | 'all_savings'>('auto');
  const [analysisBfMode, setAnalysisBfMode] = useState<'zero' | 'auto'>('zero');
  const [analysisCurrency, setAnalysisCurrency] = useState<string>('GHC');
  const [analysisFinSecName, setAnalysisFinSecName] = useState<string>('');
  const [analysisPresidingElderName, setAnalysisPresidingElderName] = useState<string>('');
  const [previewSample, setPreviewSample] = useState<boolean>(false);
  const [showSheetOptions, setShowSheetOptions] = useState<boolean>(false);

  const monthPrefix = getMonthPrefix(selectedYear, selectedMonth);
  const monthStartDate = `${monthPrefix}-01`;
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

  const mergedAccounts = useMemo(() => {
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
    accounts.forEach((a) => {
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
    () => mergedAccounts.filter((a) => a.accountType === 'Asset'),
    [mergedAccounts]
  );

  const accountNameByCode = useMemo(() => {
    const map = new Map<string, string>();
    mergedAccounts.forEach((a) => map.set(a.code, a.name));
    return map;
  }, [mergedAccounts]);

  // Monthly Account Summary & Local Week Totals
  const monthlySummary = useMemo(() => {
    const postedReceipts = transactions.filter(
      (t) => t.status === 'Posted' && t.transactionDate.startsWith(monthPrefix)
    );
    const postedVouchers = paymentVouchers.filter(
      (v) => v.status === 'posted' && v.voucherDate.startsWith(monthPrefix)
    );
    const unpostedVouchers = paymentVouchers.filter(
      (v) =>
        (v.status === 'draft' || v.status === 'submitted' || v.status === 'approved') &&
        v.voucherDate.startsWith(monthPrefix)
    );

    const accountMap = new Map<string, AccountMonthlyRow>();
    const ensureAccountRow = (code: string, fallbackName?: string): AccountMonthlyRow => {
      const existing = accountMap.get(code);
      if (existing) return existing;
      const resolvedName = accountNameByCode.get(code) || fallbackName || code;
      const group: AccountMonthlyRow['group'] =
        code === '4010'
          ? 'Tithes'
          : code === '4150'
            ? 'Local Fund'
            : isMinistryAccountCode(code)
              ? 'Ministry Account'
              : 'Other Income';
      const row: AccountMonthlyRow = {
        code,
        name: resolvedName,
        group,
        receipts: 0,
        disbursements: 0,
        net: 0,
        txCount: 0,
      };
      accountMap.set(code, row);
      return row;
    };

    // Pre-seed all standard income & ministry accounts so totals are transparent even when 0
    mergedAccounts
      .filter((a) => a.accountType === 'Income' && a.code !== '4130')
      .forEach((a) => ensureAccountRow(a.code, a.name));

    let totalMonthlyIncome = 0;
    let totalTithesIncome = 0;
    let localWeekServicesIncome = 0;
    let localWeekTithes = 0;
    let localWeekNonTithes = 0;
    let localWeekReceiptCount = 0;
    let localOfferingFundraisingTotal = 0;

    const weekTypeMap = new Map<
      string,
      { weekType: string; receiptCount: number; tithes: number; otherOfferings: number; total: number }
    >();

    postedReceipts.forEach((tx) => {
      const wt = tx.weekType || 'Local Week';
      if (!weekTypeMap.has(wt)) {
        weekTypeMap.set(wt, {
          weekType: wt,
          receiptCount: 0,
          tithes: 0,
          otherOfferings: 0,
          total: 0,
        });
      }
      const wtRow = weekTypeMap.get(wt)!;
      wtRow.receiptCount += 1;

      const items =
        tx.items && tx.items.length > 0
          ? tx.items
          : [
              {
                category: tx.category,
                creditAccountCode: tx.creditAccountCode,
                creditAccountName: accountNameByCode.get(tx.creditAccountCode) || tx.category,
                ministryAccount: tx.ministryAccount,
                amount: Number(tx.amount) || 0,
              },
            ];

      let txTithes = 0;
      let txOther = 0;

      items.forEach((item) => {
        const amt = Number(item.amount) || 0;
        totalMonthlyIncome += amt;
        const code = item.creditAccountCode;
        const accRow = ensureAccountRow(code, item.creditAccountName);
        accRow.receipts += amt;
        accRow.txCount += 1;

        const isTithe = code === '4010' || item.category.trim().toLowerCase() === 'tithes';
        if (isTithe) {
          totalTithesIncome += amt;
          txTithes += amt;
        } else {
          txOther += amt;
        }
        if (code === '4150') {
          localOfferingFundraisingTotal += amt;
        }
      });

      wtRow.tithes += txTithes;
      wtRow.otherOfferings += txOther;
      wtRow.total += txTithes + txOther;

      if (wt === 'Local Week') {
        localWeekReceiptCount += 1;
        localWeekTithes += txTithes;
        localWeekNonTithes += txOther;
        localWeekServicesIncome += txTithes + txOther;
      }
    });

    // Track vouchers debited to linked income/ministry accounts AND general expense totals
    let totalMonthlyExpenditure = 0;
    const expenseByCode = new Map<string, { code: string; name: string; amount: number; count: number }>();

    postedVouchers.forEach((v) => {
      const items =
        v.items && v.items.length > 0
          ? v.items
          : [
              {
                description: v.description,
                debitAccountCode: v.expenseAccountCode,
                debitAccountName: accountNameByCode.get(v.expenseAccountCode) || v.expenseAccountCode,
                amount: Number(v.amount) || 0,
              },
            ];

      items.forEach((item) => {
        const amt = Number(item.amount) || 0;
        totalMonthlyExpenditure += amt;
        const code = item.debitAccountCode;
        if (accountMap.has(code)) {
          const row = accountMap.get(code)!;
          row.disbursements += amt;
        } else if (code.startsWith('4')) {
          const row = ensureAccountRow(code, item.debitAccountName);
          row.disbursements += amt;
        }
        const existingExp = expenseByCode.get(code) || {
          code,
          name: accountNameByCode.get(code) || item.debitAccountName || code,
          amount: 0,
          count: 0,
        };
        existingExp.amount += amt;
        existingExp.count += 1;
        expenseByCode.set(code, existingExp);
      });
    });

    const accountRows = Array.from(accountMap.values())
      .map((r) => ({ ...r, net: r.receipts - r.disbursements }))
      .sort((a, b) => {
        // Put Tithes (4010) and Local Offering (4150) first, then active accounts by code
        const rank = (code: string) =>
          code === '4010' ? 0 : code === '4150' ? 1 : code.startsWith('413') ? 3 : 2;
        const rDiff = rank(a.code) - rank(b.code);
        return rDiff !== 0 ? rDiff : a.code.localeCompare(b.code);
      });

    const otherAccountsIncome = Math.max(
      0,
      totalMonthlyIncome - totalTithesIncome - localOfferingFundraisingTotal
    );

    const ministryAccountsTotal = accountRows
      .filter((r) => r.group === 'Ministry Account')
      .reduce((s, r) => s + r.receipts, 0);

    const weekTypeRows = Array.from(weekTypeMap.values()).sort((a, b) => {
      if (a.weekType === 'Local Week') return -1;
      if (b.weekType === 'Local Week') return 1;
      return b.total - a.total;
    });

    const expenseSummaryRows = Array.from(expenseByCode.values()).sort(
      (a, b) => b.amount - a.amount
    );

    return {
      postedReceiptsCount: postedReceipts.length,
      postedVouchersCount: postedVouchers.length,
      unpostedVouchersCount: unpostedVouchers.length,
      unpostedVouchersAmount: unpostedVouchers.reduce((s, v) => s + (Number(v.amount) || 0), 0),
      totalMonthlyIncome,
      totalMonthlyExpenditure,
      netMonthlySurplus: totalMonthlyIncome - totalMonthlyExpenditure,
      totalTithesIncome,
      localWeekServicesIncome,
      localWeekTithes,
      localWeekNonTithes,
      localWeekReceiptCount,
      localOfferingFundraisingTotal,
      otherAccountsIncome,
      ministryAccountsTotal,
      accountRows,
      weekTypeRows,
      expenseSummaryRows,
    };
  }, [transactions, paymentVouchers, monthPrefix, accountNameByCode, mergedAccounts]);

  // Monthly Cashbook (Workflow Debit & Credit with Opening B/F and Running Balance)
  const cashbookData = useMemo(() => {
    const matchesCashFilter = (code: string) =>
      cashAccountFilter === 'ALL' || code === cashAccountFilter;

    // Opening Balance B/F = cumulative posted inflows - cumulative posted outflows strictly before YYYY-MM-01
    let openingBalance = 0;
    transactions.forEach((t) => {
      if (
        t.status === 'Posted' &&
        t.transactionDate < monthStartDate &&
        matchesCashFilter(t.debitAccountCode)
      ) {
        openingBalance += Number(t.amount) || 0;
      }
    });
    paymentVouchers.forEach((v) => {
      if (
        v.status === 'posted' &&
        v.voucherDate < monthStartDate &&
        matchesCashFilter(v.creditAccountCode)
      ) {
        openingBalance -= Number(v.amount) || 0;
      }
    });

    const rawEntries: Array<Omit<CashbookRow, 'runningBalance'>> = [];

    transactions
      .filter(
        (t) =>
          t.status === 'Posted' &&
          t.transactionDate.startsWith(monthPrefix) &&
          matchesCashFilter(t.debitAccountCode)
      )
      .forEach((t) => {
        const items = t.items && t.items.length > 0 ? t.items : null;
        const creditCodes = items
          ? Array.from(new Set(items.map((i) => i.creditAccountCode)))
          : [t.creditAccountCode];
        const summaryTitle =
          items && items.length > 1
            ? `${items[0].category} (+${items.length - 1} more)`
            : t.category;
        const weekMeta = [t.week, t.weekType].filter(Boolean).join(' · ');
        const subParts = [
          weekMeta,
          t.payerName ? `From: ${t.payerName}` : '',
          t.paymentMethod,
        ].filter(Boolean);

        rawEntries.push({
          id: `rcp_${t.id}`,
          date: t.transactionDate,
          ref: t.receiptNumber,
          type: 'Receipt',
          particulars: summaryTitle,
          subParticulars: subParts.join(' · '),
          accountSummary: `Dr ${t.debitAccountCode} / Cr ${creditCodes.join(', ')}`,
          cashAccountCode: t.debitAccountCode,
          debit: Number(t.amount) || 0,
          credit: 0,
        });
      });

    paymentVouchers
      .filter(
        (v) =>
          v.status === 'posted' &&
          v.voucherDate.startsWith(monthPrefix) &&
          matchesCashFilter(v.creditAccountCode)
      )
      .forEach((v) => {
        const items = v.items && v.items.length > 0 ? v.items : null;
        const debitCodes = items
          ? Array.from(new Set(items.map((i) => i.debitAccountCode)))
          : [v.expenseAccountCode];
        const narration =
          items && items.length > 1
            ? `${items[0].description} (+${items.length - 1} more)`
            : v.description;

        rawEntries.push({
          id: `pv_${v.id}`,
          date: v.voucherDate,
          ref: v.voucherNumber,
          chequeNumber: v.chequeNumber,
          type: 'Payment',
          particulars: v.payeeName,
          subParticulars: narration,
          accountSummary: `Dr ${debitCodes.join(', ')} / Cr ${v.creditAccountCode}`,
          cashAccountCode: v.creditAccountCode,
          debit: 0,
          credit: Number(v.amount) || 0,
        });
      });

    rawEntries.sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      if (a.type !== b.type) return a.type === 'Receipt' ? -1 : 1;
      return a.ref.localeCompare(b.ref);
    });

    let running = openingBalance;
    let totalDebit = 0;
    let totalCredit = 0;

    const rows: CashbookRow[] = rawEntries.map((entry) => {
      running = running + entry.debit - entry.credit;
      totalDebit += entry.debit;
      totalCredit += entry.credit;
      return { ...entry, runningBalance: running };
    });

    return {
      openingBalance,
      totalDebit,
      totalCredit,
      netMovement: totalDebit - totalCredit,
      closingBalance: running,
      rows,
    };
  }, [transactions, paymentVouchers, monthPrefix, monthStartDate, cashAccountFilter]);

  // Cash Book Analysis Sheet Aggregation (15-column Church of Pentecost format)
  const cashBookAnalysisData = useMemo(() => {
    const activeMonthIdx = previewSample ? 10 : selectedMonth; // November = 10
    const activeYear = previewSample ? 2026 : selectedYear;
    const activeMonthUpper = MONTH_NAMES[activeMonthIdx].toUpperCase();
    const prevMonthIdx = (activeMonthIdx + 11) % 12;
    const itemsMonthLabel =
      previewSample || analysisItemsMonthMode === 'previous'
        ? MONTH_NAMES[prevMonthIdx].toUpperCase()
        : activeMonthUpper;

    const cleanAssembly = buildAssemblyCode(analysisAssembly || defaultAssembly || 'ZION');
    const defaultSerial = `COP/${cleanAssembly}/CA/${String(activeMonthIdx + 1).padStart(4, '0')}-${String(activeYear).slice(-2)}`;
    const serialNo = analysisSerialOverride.trim() || defaultSerial;

    const openingDateDisplay = formatAnalysisDate(
      `${activeYear}-${String(activeMonthIdx + 1).padStart(2, '0')}-01`
    );

    if (previewSample) {
      return {
        assemblyName: 'ZION',
        monthUpper: 'NOVEMBER',
        year: 2026,
        serialNo: analysisSerialOverride.trim() || `COP/ZION/CA/${String(11).padStart(4, '0')}-26`,
        bankName: analysisBankName.trim() || 'LOWER PRA COMMUNITY BANK PLC.',
        bankAccountLabel: analysisBankAccountLabel.trim() || 'SAVINGS',
        itemsMonthLabel,
        currency: 'GHC',
        openingDateDisplay: '1-Nov-2026',
        openingCash: 0,
        openingSavings: 0,
        rows: SAMPLE_NOVEMBER_2026_ROWS,
      };
    }

    let openingCash = 0;
    let openingSavings = 0;
    if (analysisBfMode === 'auto') {
      transactions.forEach((t) => {
        if (t.status === 'Posted' && t.transactionDate < monthStartDate) {
          const amt = Number(t.amount) || 0;
          if (analysisChannelMode === 'all_savings') {
            openingSavings += amt;
          } else if (t.debitAccountCode === '1010' || (!t.debitAccountCode && t.paymentMethod === 'Cash')) {
            openingCash += amt;
          } else {
            openingSavings += amt;
          }
        }
      });
      paymentVouchers.forEach((v) => {
        if (v.status === 'posted' && v.voucherDate < monthStartDate) {
          const amt = Number(v.amount) || 0;
          if (analysisChannelMode === 'all_savings') {
            openingSavings -= amt;
          } else if (v.creditAccountCode === '1010') {
            openingCash -= amt;
          } else {
            openingSavings -= amt;
          }
        }
      });
    }

    const postedReceipts = transactions
      .filter((t) => t.status === 'Posted' && t.transactionDate.startsWith(monthPrefix))
      .sort((a, b) => {
        const d = a.transactionDate.localeCompare(b.transactionDate);
        return d !== 0 ? d : a.receiptNumber.localeCompare(b.receiptNumber);
      });

    type Bucket = Omit<CashBookAnalysisRow, 'particulars'> & {
      receiptSet: Set<string>;
    };

    const buckets = new Map<string, Bucket>();

    const classifyColumn = (
      code: string,
      category: string,
      ministry: string,
      accName: string
    ): keyof Pick<
      CashBookAnalysisRow,
      | 'tithes'
      | 'missionsOffering'
      | 'youth'
      | 'women'
      | 'children'
      | 'evangelism'
      | 'pemem'
      | 'freewillOffering'
      | 'localOffering'
    > => {
      const c = code.trim();
      const cat = category.trim().toLowerCase();
      const min = ministry.trim().toLowerCase();
      const acc = accName.trim().toLowerCase();

      if (c === '4010' || /\btithe/i.test(cat) || /\btithe/i.test(acc)) return 'tithes';
      if (c === '4020' || c === '4100' || /mission/i.test(cat) || /mission/i.test(acc)) {
        return 'missionsOffering';
      }
      if (c === '4135' || (c === '4130' && min.includes('youth')) || /\byouth\b/i.test(cat) || /\byouth\b/i.test(min)) {
        return 'youth';
      }
      if (c === '4132' || (c === '4130' && min.includes('women')) || /\bwomen\b/i.test(cat) || /\bwomen\b/i.test(min)) {
        return 'women';
      }
      if (c === '4131' || (c === '4130' && min.includes('child')) || /\bchild/i.test(cat) || /\bchild/i.test(min)) {
        return 'children';
      }
      if (
        c === '4134' ||
        c === '4080' ||
        (c === '4130' && (min.includes('evang') || min.includes('outreach'))) ||
        /evang|outreach/i.test(cat) ||
        /evang/i.test(min)
      ) {
        return 'evangelism';
      }
      if (c === '4133' || (c === '4130' && min.includes('pemem')) || /\bpemem\b/i.test(cat) || /\bpemem\b/i.test(min)) {
        return 'pemem';
      }
      if (c === '4030' || /free\s*will/i.test(cat) || /free\s*will/i.test(acc)) {
        return 'freewillOffering';
      }
      return 'localOffering';
    };

    postedReceipts.forEach((tx) => {
      const key = analysisGroupMode === 'by_date' ? tx.transactionDate : tx.id;
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = {
          id: key,
          dateDisplay: formatAnalysisDate(tx.transactionDate),
          receiptNumber: '',
          receiptSet: new Set<string>(),
          total: 0,
          cash: 0,
          savings: 0,
          tithes: 0,
          missionsOffering: 0,
          youth: 0,
          women: 0,
          children: 0,
          evangelism: 0,
          pemem: 0,
          freewillOffering: 0,
          localOffering: 0,
        };
        buckets.set(key, bucket);
      }
      if (tx.receiptNumber) {
        bucket.receiptSet.add(tx.receiptNumber);
      }

      const items =
        tx.items && tx.items.length > 0
          ? tx.items
          : [
              {
                category: tx.category,
                creditAccountCode: tx.creditAccountCode,
                creditAccountName: accountNameByCode.get(tx.creditAccountCode) || tx.category,
                ministryAccount: tx.ministryAccount,
                amount: Number(tx.amount) || 0,
              },
            ];

      let txSum = 0;
      items.forEach((item) => {
        const amt = Number(item.amount) || 0;
        if (amt <= 0) return;
        txSum += amt;
        const colKey = classifyColumn(
          item.creditAccountCode || '',
          item.category || '',
          item.ministryAccount || tx.ministryAccount || '',
          item.creditAccountName || ''
        );
        bucket![colKey] += amt;
      });

      bucket.total += txSum;
      const isCashChannel =
        analysisChannelMode === 'auto' &&
        (tx.debitAccountCode === '1010' || (!tx.debitAccountCode && tx.paymentMethod === 'Cash'));
      if (isCashChannel) {
        bucket.cash += txSum;
      } else {
        bucket.savings += txSum;
      }
    });

    const rows: CashBookAnalysisRow[] = Array.from(buckets.values()).map((b) => {
      const labels: string[] = [];
      if (b.tithes > 0) labels.push('Tithes');
      if (b.missionsOffering > 0) labels.push('M.O');
      if (b.freewillOffering > 0) labels.push('Free Will Offering');
      if (b.localOffering > 0) labels.push('Local Offering');
      if (b.children > 0) labels.push('Children');
      if (b.youth > 0) labels.push('Youth');
      if (b.women > 0) labels.push('Women');
      if (b.evangelism > 0) labels.push('Evangelism');
      if (b.pemem > 0) labels.push('PEMEM');

      const receipts = Array.from(b.receiptSet);
      const receiptDisplay =
        receipts.length <= 2 ? receipts.join(', ') : `${receipts[0]} (+${receipts.length - 1})`;

      return {
        id: b.id,
        dateDisplay: b.dateDisplay,
        particulars: labels.join(', ') || 'Income Receipt',
        receiptNumber: receiptDisplay,
        total: b.total,
        cash: b.cash,
        savings: b.savings,
        tithes: b.tithes,
        missionsOffering: b.missionsOffering,
        youth: b.youth,
        women: b.women,
        children: b.children,
        evangelism: b.evangelism,
        pemem: b.pemem,
        freewillOffering: b.freewillOffering,
        localOffering: b.localOffering,
      };
    });

    return {
      assemblyName: cleanAssembly,
      monthUpper: activeMonthUpper,
      year: activeYear,
      serialNo,
      bankName: analysisBankName.trim() || 'LOWER PRA COMMUNITY BANK PLC.',
      bankAccountLabel: analysisBankAccountLabel.trim() || 'SAVINGS',
      itemsMonthLabel,
      currency: analysisCurrency.trim() || 'GHC',
      openingDateDisplay,
      openingCash,
      openingSavings,
      rows,
    };
  }, [
    previewSample,
    selectedMonth,
    selectedYear,
    monthPrefix,
    monthStartDate,
    analysisItemsMonthMode,
    analysisAssembly,
    defaultAssembly,
    analysisSerialOverride,
    analysisBankName,
    analysisBankAccountLabel,
    analysisBfMode,
    analysisChannelMode,
    analysisGroupMode,
    analysisCurrency,
    transactions,
    paymentVouchers,
    accountNameByCode,
  ]);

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

  const handleExportCashBookAnalysisExcel = async () => {
    const XLSX = await import('xlsx');
    const d = cashBookAnalysisData;
    const fmt = (n: number) => (Math.abs(n) < 0.005 ? '' : Number(n.toFixed(2)));
    const openingTotal = d.openingCash + d.openingSavings;

    const totals = d.rows.reduce(
      (acc, r) => ({
        total: acc.total + r.total,
        cash: acc.cash + r.cash,
        savings: acc.savings + r.savings,
        tithes: acc.tithes + r.tithes,
        missionsOffering: acc.missionsOffering + r.missionsOffering,
        youth: acc.youth + r.youth,
        women: acc.women + r.women,
        children: acc.children + r.children,
        evangelism: acc.evangelism + r.evangelism,
        pemem: acc.pemem + r.pemem,
        freewillOffering: acc.freewillOffering + r.freewillOffering,
        localOffering: acc.localOffering + r.localOffering,
      }),
      {
        total: openingTotal,
        cash: d.openingCash,
        savings: d.openingSavings,
        tithes: 0,
        missionsOffering: 0,
        youth: 0,
        women: 0,
        children: 0,
        evangelism: 0,
        pemem: 0,
        freewillOffering: 0,
        localOffering: 0,
      }
    );

    const aoa: (string | number)[][] = [
      ['', '', '', '', '', '', 'THE CHURCH OF PENTECOST'],
      ['', '', '', '', '', '', 'CASH BOOK ANALYSIS'],
      [`Assembly: ${d.assemblyName}`, '', '', d.monthUpper, d.year, 'INCOME', '', '', '', '', '', '', `SERIAL NO: ${d.serialNo}`],
      ['DATE', 'PARTICULARS', 'RECEIPT NUMBER', 'TOTAL', 'CASH', d.bankName, 'ITEMS', '', '', '', '', '', '', '', ''],
      ['', '', '', '', '', '', 'TITHES', 'M.O', 'MINISTRY FUND', '', '', '', '', 'FREEWILL OFFERING', 'LOCAL OFFERING'],
      ['', '', '', '', '', d.bankAccountLabel, d.itemsMonthLabel, d.itemsMonthLabel, 'YOUTH', 'WOMEN', 'CHILDREN', 'EVANGELISM', 'PEMEM', '', ''],
      ['', 'B / F', '', '', '', '', '', '', '', '', '', '', '', '', ''],
      [d.openingDateDisplay, '', '', fmt(openingTotal) || 0, fmt(d.openingCash), fmt(d.openingSavings) || 0, '', '', '', '', '', '', '', '', ''],
      ...d.rows.map((r) => [
        r.dateDisplay,
        r.particulars,
        r.receiptNumber,
        fmt(r.total),
        fmt(r.cash),
        fmt(r.savings),
        fmt(r.tithes),
        fmt(r.missionsOffering),
        fmt(r.youth),
        fmt(r.women),
        fmt(r.children),
        fmt(r.evangelism),
        fmt(r.pemem),
        fmt(r.freewillOffering),
        fmt(r.localOffering),
      ]),
      [
        '',
        '',
        'TOTAL',
        Number(totals.total.toFixed(2)),
        Number(totals.cash.toFixed(2)),
        Number(totals.savings.toFixed(2)),
        Number(totals.tithes.toFixed(2)),
        Number(totals.missionsOffering.toFixed(2)),
        Number(totals.youth.toFixed(2)),
        Number(totals.women.toFixed(2)),
        Number(totals.children.toFixed(2)),
        Number(totals.evangelism.toFixed(2)),
        Number(totals.pemem.toFixed(2)),
        Number(totals.freewillOffering.toFixed(2)),
        Number(totals.localOffering.toFixed(2)),
      ],
    ];

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [
      { s: { r: 3, c: 0 }, e: { r: 5, c: 0 } },
      { s: { r: 3, c: 1 }, e: { r: 5, c: 1 } },
      { s: { r: 3, c: 2 }, e: { r: 5, c: 2 } },
      { s: { r: 3, c: 3 }, e: { r: 5, c: 3 } },
      { s: { r: 3, c: 4 }, e: { r: 5, c: 4 } },
      { s: { r: 3, c: 5 }, e: { r: 4, c: 5 } },
      { s: { r: 3, c: 6 }, e: { r: 3, c: 14 } },
      { s: { r: 4, c: 8 }, e: { r: 4, c: 12 } },
      { s: { r: 4, c: 13 }, e: { r: 5, c: 13 } },
      { s: { r: 4, c: 14 }, e: { r: 5, c: 14 } },
    ];
    ws['!cols'] = [
      { wch: 13 },
      { wch: 36 },
      { wch: 15 },
      { wch: 14 },
      { wch: 12 },
      { wch: 16 },
      { wch: 14 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
      { wch: 13 },
      { wch: 12 },
      { wch: 15 },
      { wch: 15 },
    ];
    ws['!pageSetup'] = { orientation: 'landscape', paperSize: 9 };

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Cash Book Analysis');
    XLSX.writeFile(wb, `cop-zion-cash-book-analysis-${d.monthUpper.toLowerCase()}-${d.year}.xlsx`);

    if (profile) {
      await logAuditEvent({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: 'EXPORT_CASH_BOOK_ANALYSIS',
        module: 'Finance',
        summary: `Exported Cash Book Analysis for ${d.monthUpper} ${d.year} (${d.rows.length} rows)`,
      });
    }
    setBanner({
      type: 'success',
      message: `Exported Cash Book Analysis (${d.monthUpper} ${d.year}) in landscape Excel format.`,
    });
  };

  const handleExportExcel = async () => {
    if (viewTab === 'analysis') {
      await handleExportCashBookAnalysisExcel();
      return;
    }

    const rows = [
      {
        Section: 'CASHBOOK',
        Date: monthStartDate,
        Reference: 'OPENING B/F',
        ChequeNo: '',
        Particulars: `Opening Balance Brought Forward before ${monthLabel}`,
        Accounts: cashAccountFilter === 'ALL' ? 'All Cash & Bank' : cashAccountFilter,
        'Debit (Receipts / In)': '',
        'Credit (Payments / Out)': '',
        Balance: Number(cashbookData.openingBalance.toFixed(2)),
      },
      ...cashbookData.rows.map((r) => ({
        Section: r.type.toUpperCase(),
        Date: r.date,
        Reference: r.ref,
        ChequeNo: r.chequeNumber || '',
        Particulars: `${r.particulars}${r.subParticulars ? ` — ${r.subParticulars}` : ''}`,
        Accounts: r.accountSummary,
        'Debit (Receipts / In)': r.debit > 0 ? Number(r.debit.toFixed(2)) : '',
        'Credit (Payments / Out)': r.credit > 0 ? Number(r.credit.toFixed(2)) : '',
        Balance: Number(r.runningBalance.toFixed(2)),
      })),
      {
        Section: 'TOTALS',
        Date: monthPrefix,
        Reference: 'CLOSING C/D',
        ChequeNo: '',
        Particulars: `Monthly Cashbook Totals & Closing Balance (${monthLabel})`,
        Accounts: '',
        'Debit (Receipts / In)': Number(cashbookData.totalDebit.toFixed(2)),
        'Credit (Payments / Out)': Number(cashbookData.totalCredit.toFixed(2)),
        Balance: Number(cashbookData.closingBalance.toFixed(2)),
      },
      {
        Section: '',
        Date: '',
        Reference: '',
        ChequeNo: '',
        Particulars: '',
        Accounts: '',
        'Debit (Receipts / In)': '',
        'Credit (Payments / Out)': '',
        Balance: '' as unknown as number,
      },
      ...monthlySummary.accountRows
        .filter((a) => a.receipts > 0 || a.disbursements > 0)
        .map((a) => ({
          Section: 'ACCOUNT SUMMARY',
          Date: monthPrefix,
          Reference: a.code,
          ChequeNo: a.group,
          Particulars: a.name,
          Accounts: `${a.txCount} entries`,
          'Debit (Receipts / In)': Number(a.receipts.toFixed(2)),
          'Credit (Payments / Out)': Number(a.disbursements.toFixed(2)),
          Balance: Number(a.net.toFixed(2)),
        })),
    ];

    exportToExcel(rows, `cop-zion-monthly-report-cashbook-${monthPrefix}.xlsx`, 'Monthly Cashbook');
    if (profile) {
      await logAuditEvent({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: 'EXPORT_MONTHLY_CASHBOOK',
        module: 'Finance',
        summary: `Exported Monthly Report & Cashbook for ${monthLabel} (${cashbookData.rows.length} cashbook entries)`,
      });
    }
    setBanner({
      type: 'success',
      message: `Exported Monthly Report & Cashbook for ${monthLabel} to Excel.`,
    });
  };

  const handlePrint = () => {
    if (viewTab === 'analysis') {
      triggerCashbookPrint();
      return;
    }
    window.print();
  };

  const showSummary = viewTab === 'full' || viewTab === 'summary';
  const showCashbook = viewTab === 'full' || viewTab === 'cashbook';
  const showAnalysis = viewTab === 'analysis';

  return (
    <div className="space-y-6 print-sheet">
      {/* Screen Header */}
      <div className="no-print">
        <PageHeader
          title="Monthly Report & Cashbook"
          description="Monthly Cash Book Analysis sheet (15-column landscape), workflow cashbook (Dr/Cr), Local Week income totals, and assembly account balances."
          accent="teal"
          icon={<BookText className="w-5 h-5" />}
          actions={
            <>
              <button type="button" onClick={handleExportExcel} className={`${secondaryBtnClass} whitespace-nowrap shrink-0`}>
                <FileSpreadsheet className="w-4 h-4" />
                Export Excel
              </button>
              <button type="button" onClick={handlePrint} className={`${primaryBtnClass} whitespace-nowrap shrink-0`}>
                <Printer className="w-4 h-4" />
                {showAnalysis ? 'Print Landscape Sheet' : 'Print Monthly Report'}
              </button>
            </>
          }
        />
      </div>

      {/* Official Print Letterhead (Visible Only When Printing Portrait Reports) */}
      {!showAnalysis && (
        <div className="hidden print:block border-b-2 border-slate-900 pb-4 mb-5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-14 h-14 rounded-full bg-[#0b1f44] p-1.5 flex items-center justify-center shrink-0">
                <img
                  src={SYSTEM_LOGO_URL}
                  alt="The Church of Pentecost logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <div className="text-xs font-bold uppercase tracking-widest text-slate-600">
                  The Church of Pentecost
                </div>
                <h1 className="text-xl font-bold text-slate-950 leading-tight">
                  {settings?.churchName || 'COP Zion Assembly'}
                </h1>
                <div className="text-xs text-slate-600">
                  {settings?.district || 'Zion Central District'} · {settings?.area || 'Accra West Area'}
                </div>
              </div>
            </div>
            <div className="text-right">
              <div className="text-sm font-bold uppercase tracking-wide text-slate-950">
                {viewTab === 'cashbook'
                  ? 'Monthly Cashbook (Dr / Cr)'
                  : viewTab === 'summary'
                    ? 'Monthly Accounts Summary'
                    : 'Monthly Financial Report & Cashbook'}
              </div>
              <div className="text-base font-bold font-mono text-slate-900 mt-0.5">{monthLabel}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Printed on {todayIsoDate()} · Currency: {currency}
              </div>
            </div>
          </div>
        </div>
      )}

      {banner && (
        <div className="no-print">
          <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />
        </div>
      )}

      {/* Month & View Controls Bar */}
      <div className="no-print surface-card p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 mr-1">
            <Calendar className="w-4 h-4 text-teal-600 dark:text-teal-400" />
            Reporting Month:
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
              const now = new Date();
              setSelectedYear(now.getFullYear());
              setSelectedMonth(now.getMonth());
            }}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-teal-700 dark:text-teal-300 bg-teal-50 dark:bg-teal-950/40 border border-teal-200/80 dark:border-teal-500/30 hover:bg-teal-100 dark:hover:bg-teal-900/40 transition-colors cursor-pointer"
          >
            This Month
          </button>
        </div>

        {/* View Section Switcher */}
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100/90 dark:bg-slate-900/80 rounded-xl border border-slate-200/80 dark:border-slate-800 w-fit">
          {(
            [
              { k: 'full', label: 'Full Monthly Report' },
              { k: 'analysis', label: 'Cash Book Analysis' },
              { k: 'summary', label: 'Local Week & Accounts' },
              { k: 'cashbook', label: 'Cashbook (Dr / Cr)' },
            ] as const
          ).map((t) => (
            <button
              key={t.k}
              type="button"
              onClick={() => setViewTab(t.k)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                viewTab === t.k
                  ? 'bg-teal-700 dark:bg-teal-600 text-white shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Unposted Vouchers Notice */}
      {monthlySummary.unpostedVouchersCount > 0 && (
        <div className="no-print rounded-xl bg-amber-50/90 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-500/30 px-4 py-3 text-xs text-amber-950 dark:text-amber-100 flex items-center gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
          <span>
            <strong>{monthlySummary.unpostedVouchersCount}</strong> payment{' '}
            {monthlySummary.unpostedVouchersCount === 1 ? 'voucher' : 'vouchers'} in {monthLabel}{' '}
            totaling{' '}
            <strong className="font-mono tabular-nums">
              {formatCurrency(monthlySummary.unpostedVouchersAmount, currency)}
            </strong>{' '}
            {monthlySummary.unpostedVouchersCount === 1 ? 'is' : 'are'} not yet posted and{' '}
            {monthlySummary.unpostedVouchersCount === 1 ? 'is' : 'are'} excluded from this posted
            cashbook until approved and posted in Finance &amp; Ledger.
          </span>
        </div>
      )}

      {/* Top 4 Monthly KPI Cards */}
      <StaggerGrid className={`grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 ${showAnalysis ? 'no-print' : ''}`}>
        <StaggerItem>
          <KpiTile
            label={`Local Week Income (${MONTH_NAMES[selectedMonth]})`}
            value={formatCurrency(monthlySummary.localWeekServicesIncome, currency)}
            tone="teal"
            icon={<Layers className="w-4 h-4" />}
            subtext={`Local Offering & FundRaising (4150): ${formatCurrency(monthlySummary.localOfferingFundraisingTotal, currency)}`}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Monthly Tithes (4010)"
            value={formatCurrency(monthlySummary.totalTithesIncome, currency)}
            tone="primary"
            icon={<Coins className="w-4 h-4" />}
            subtext={
              monthlySummary.totalMonthlyIncome > 0
                ? `${Math.round((monthlySummary.totalTithesIncome / monthlySummary.totalMonthlyIncome) * 100)}% of total monthly income`
                : 'No posted tithes in month'
            }
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Other Accounts Income"
            value={formatCurrency(monthlySummary.otherAccountsIncome, currency)}
            tone="positive"
            icon={<TrendingUp className="w-4 h-4" />}
            subtext={`Ministries (4131–4135): ${formatCurrency(monthlySummary.ministryAccountsTotal, currency)}`}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Closing Cashbook Balance"
            value={formatCurrency(cashbookData.closingBalance, currency)}
            tone={cashbookData.closingBalance >= 0 ? 'positive' : 'danger'}
            icon={<Scale className="w-4 h-4" />}
            subtext={`Opening B/F: ${formatCurrency(cashbookData.openingBalance, currency)} · Out: ${formatCurrency(cashbookData.totalCredit, currency)}`}
          />
        </StaggerItem>
      </StaggerGrid>

      {/* PART 1: LOCAL WEEK INCOME, TITHES & ALL ACCOUNTS SUMMARY */}
      {showSummary && (
        <div className="space-y-6">
          {/* 3-Pillar Monthly Income Composition Cards */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="surface-card p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-teal-700 dark:text-teal-400">
                  Local Week Services
                </span>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {monthlySummary.localWeekReceiptCount}{' '}
                  {monthlySummary.localWeekReceiptCount === 1 ? 'receipt' : 'receipts'}
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                {formatCurrency(monthlySummary.localWeekServicesIncome, currency)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>Tithes: {formatCurrency(monthlySummary.localWeekTithes, currency)}</span>
                <span>Other: {formatCurrency(monthlySummary.localWeekNonTithes, currency)}</span>
              </div>
            </div>

            <div className="surface-card p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-sky-400">
                  Total Monthly Tithes
                </span>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">Acct 4010</span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                {formatCurrency(monthlySummary.totalTithesIncome, currency)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>All Week Types Combined</span>
                <span className="font-mono font-semibold text-blue-700 dark:text-sky-400">
                  {monthlySummary.totalMonthlyIncome > 0
                    ? `${Math.round((monthlySummary.totalTithesIncome / monthlySummary.totalMonthlyIncome) * 100)}%`
                    : '0%'}
                </span>
              </div>
            </div>

            <div className="surface-card p-5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Total Monthly Receipts
                </span>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                  {monthlySummary.postedReceiptsCount} posted
                </span>
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                {formatCurrency(monthlySummary.totalMonthlyIncome, currency)}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                <span>Expenditure: {formatCurrency(monthlySummary.totalMonthlyExpenditure, currency)}</span>
                <span
                  className={`font-mono font-semibold ${
                    monthlySummary.netMonthlySurplus >= 0
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-rose-700 dark:text-rose-400'
                  }`}
                >
                  Net: {formatCurrency(monthlySummary.netMonthlySurplus, currency)}
                </span>
              </div>
            </div>
          </div>

          {/* Income by Week Type (Local Week vs Special Weeks) */}
          <SectionCard
            title={`Income Breakdown by Week Type — ${monthLabel}`}
            subtitle="Totals grouped by service week type (Local Week, Welfare Week, Lord's Supper, Ministry Weeks, District/Area Weeks)"
            accent="teal"
          >
            {monthlySummary.weekTypeRows.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No posted income receipts recorded for {monthLabel}.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-2.5 px-4">Week Type</th>
                      <th className="py-2.5 px-4 text-right">Receipts</th>
                      <th className="py-2.5 px-4 text-right">Tithes (4010)</th>
                      <th className="py-2.5 px-4 text-right">Other Offerings &amp; Accounts</th>
                      <th className="py-2.5 px-4 text-right">Total Income</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {monthlySummary.weekTypeRows.map((row) => (
                      <tr
                        key={row.weekType}
                        className={
                          row.weekType === 'Local Week'
                            ? 'bg-teal-50/50 dark:bg-teal-950/20 font-medium'
                            : 'hover:bg-slate-50/70 dark:hover:bg-slate-800/40'
                        }
                      >
                        <td className="py-3 px-4 font-semibold text-slate-950 dark:text-slate-100">
                          {row.weekType}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-300">
                          {row.receiptCount}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-700 dark:text-sky-400">
                          {formatCurrency(row.tithes, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          {formatCurrency(row.otherOfferings, currency)}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-slate-950 dark:text-white">
                          {formatCurrency(row.total, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 font-bold text-slate-950 dark:text-white">
                      <td className="py-3 px-4">Total ({monthLabel})</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {monthlySummary.postedReceiptsCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-blue-800 dark:text-sky-300">
                        {formatCurrency(monthlySummary.totalTithesIncome, currency)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(
                          monthlySummary.totalMonthlyIncome - monthlySummary.totalTithesIncome,
                          currency
                        )}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {formatCurrency(monthlySummary.totalMonthlyIncome, currency)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </SectionCard>

          {/* Complete Account-by-Account Monthly Totals (Tithes, Local Offering & All Other Accounts) */}
          <SectionCard
            title={`Tithes, Local Fund & Other Accounts Totals — ${monthLabel}`}
            subtitle="Complete monthly inflow, linked disbursements, and net balance for every assembly and ministry account"
            accent="emerald"
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className="py-2.5 px-4 whitespace-nowrap">Code</th>
                    <th className="py-2.5 px-4">Account Name</th>
                    <th className="py-2.5 px-4">Group</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Receipts (In)</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Disbursed (Out)</th>
                    <th className="py-2.5 px-4 text-right whitespace-nowrap">Net Balance</th>
                    <th className="py-2.5 px-4 w-32 no-print">Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {monthlySummary.accountRows.map((acc) => {
                    const sharePct =
                      monthlySummary.totalMonthlyIncome > 0
                        ? Math.round((acc.receipts / monthlySummary.totalMonthlyIncome) * 100)
                        : 0;
                    const isHighlighted = acc.code === '4010' || acc.code === '4150';
                    const isActive = acc.receipts > 0 || acc.disbursements > 0;
                    return (
                      <tr
                        key={acc.code}
                        className={`${
                          isHighlighted
                            ? 'bg-blue-50/45 dark:bg-blue-950/20'
                            : isActive
                              ? 'hover:bg-slate-50/80 dark:hover:bg-slate-800/40'
                              : 'opacity-65 hover:opacity-100'
                        } transition-colors`}
                      >
                        <td className="py-2.5 px-4 font-mono text-xs font-semibold text-blue-700 dark:text-sky-400 whitespace-nowrap">
                          {acc.code}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-950 dark:text-slate-100">
                          {acc.name}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                          {acc.group}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {formatCurrency(acc.receipts, currency)}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums text-rose-700 dark:text-rose-400 whitespace-nowrap">
                          {acc.disbursements > 0
                            ? formatCurrency(acc.disbursements, currency)
                            : '—'}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-bold text-slate-950 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(acc.net, currency)}
                        </td>
                        <td className="py-2.5 px-4 no-print">
                          <div className="flex items-center gap-2">
                            <div className="flex-1">
                              <AnimatedProgressBar
                                percent={sharePct}
                                barClass={
                                  acc.code === '4010'
                                    ? 'bg-blue-600 dark:bg-sky-500'
                                    : acc.code === '4150'
                                      ? 'bg-teal-600 dark:bg-teal-500'
                                      : 'bg-emerald-600 dark:bg-emerald-500'
                                }
                              />
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 w-8 text-right">
                              {sharePct}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/70 font-bold text-slate-950 dark:text-white">
                    <td className="py-3 px-4 font-mono text-xs" colSpan={3}>
                      TOTAL INCOME ACCOUNTS ({monthLabel})
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                      {formatCurrency(monthlySummary.totalMonthlyIncome, currency)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-rose-800 dark:text-rose-300">
                      {formatCurrency(
                        monthlySummary.accountRows.reduce((s, r) => s + r.disbursements, 0),
                        currency
                      )}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums">
                      {formatCurrency(
                        monthlySummary.accountRows.reduce((s, r) => s + r.net, 0),
                        currency
                      )}
                    </td>
                    <td className="py-3 px-4 no-print" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </SectionCard>
        </div>
      )}

      {/* PART 2: MONTHLY WORKFLOW CASHBOOK (DEBIT & CREDIT) */}
      {showCashbook && (
        <div className={viewTab === 'full' ? 'print-break-before' : ''}>
          <SectionCard
            title={`Monthly Workflow Cashbook (Debit & Credit) — ${monthLabel}`}
            subtitle="Chronological double-entry cash & bank register with Opening Balance B/F, Receipts (Debit), Payments (Credit), and Running Balance"
            accent="cobalt"
            action={
              <div className="no-print flex items-center gap-2">
                <Building2 className="w-3.5 h-3.5 text-slate-400" />
                <select
                  aria-label="Filter cashbook by cash or bank account"
                  value={cashAccountFilter}
                  onChange={(e) => setCashAccountFilter(e.target.value)}
                  className={`${inputClass} w-auto py-1.5 text-xs`}
                >
                  <option value="ALL">All Cash &amp; Bank Accounts</option>
                  {assetAccounts.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} — {a.name}
                    </option>
                  ))}
                </select>
              </div>
            }
          >
            {/* Cashbook Summary Strip */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-4">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <Wallet className="w-3.5 h-3.5 text-slate-500" />
                  Opening Balance (B/F)
                </div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-slate-950 dark:text-white">
                  {formatCurrency(cashbookData.openingBalance, currency)}
                </div>
              </div>
              <div className="rounded-xl bg-emerald-50/70 dark:bg-emerald-950/25 border border-emerald-200/80 dark:border-emerald-500/25 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <TrendingUp className="w-3.5 h-3.5" />
                  Total Debit (Receipts)
                </div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                  {formatCurrency(cashbookData.totalDebit, currency)}
                </div>
              </div>
              <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/25 border border-rose-200/80 dark:border-rose-500/25 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
                  <TrendingDown className="w-3.5 h-3.5" />
                  Total Credit (Payments)
                </div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-rose-800 dark:text-rose-300">
                  {formatCurrency(cashbookData.totalCredit, currency)}
                </div>
              </div>
              <div className="rounded-xl bg-blue-50/70 dark:bg-blue-950/25 border border-blue-200/80 dark:border-blue-500/25 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-blue-700 dark:text-sky-400 flex items-center gap-1.5">
                  <Scale className="w-3.5 h-3.5" />
                  Closing Balance (C/D)
                </div>
                <div className="mt-1 text-base font-bold font-mono tabular-nums text-blue-900 dark:text-sky-300">
                  {formatCurrency(cashbookData.closingBalance, currency)}
                </div>
              </div>
            </div>

            {cashbookData.rows.length === 0 && cashbookData.openingBalance === 0 ? (
              <EmptyState
                title={`No cashbook entries for ${monthLabel}`}
                description="Posted income receipts (Debit) and posted payment vouchers (Credit) for this month will appear here automatically."
              />
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200/90 dark:border-slate-800">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/70 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      <th className="py-3 px-3.5 whitespace-nowrap">Date</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">Ref / Chq</th>
                      <th className="py-3 px-3.5 min-w-[220px]">Particulars / Narration</th>
                      <th className="py-3 px-3.5 whitespace-nowrap">Accounts</th>
                      <th className="py-3 px-3.5 text-right whitespace-nowrap text-emerald-700 dark:text-emerald-400">
                        Debit (In)
                      </th>
                      <th className="py-3 px-3.5 text-right whitespace-nowrap text-rose-700 dark:text-rose-400">
                        Credit (Out)
                      </th>
                      <th className="py-3 px-3.5 text-right whitespace-nowrap">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {/* Opening Balance Brought Forward Row */}
                    <tr className="bg-slate-50/90 dark:bg-slate-900/50 font-medium text-slate-700 dark:text-slate-200">
                      <td className="py-2.5 px-3.5 font-mono text-xs whitespace-nowrap">
                        {monthStartDate}
                      </td>
                      <td className="py-2.5 px-3.5 font-mono text-xs font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        B/F
                      </td>
                      <td className="py-2.5 px-3.5 text-xs font-semibold">
                        Opening Balance Brought Forward (Prior to {monthLabel})
                      </td>
                      <td className="py-2.5 px-3.5 font-mono text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {cashAccountFilter === 'ALL' ? 'All Cash/Bank' : cashAccountFilter}
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-400">
                        —
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums text-slate-400">
                        —
                      </td>
                      <td className="py-2.5 px-3.5 text-right font-mono tabular-nums font-bold text-slate-950 dark:text-white whitespace-nowrap">
                        {formatCurrency(cashbookData.openingBalance, currency)}
                      </td>
                    </tr>

                    {cashbookData.rows.map((row) => (
                      <tr
                        key={row.id}
                        className="hover:bg-slate-50/75 dark:hover:bg-slate-800/40 transition-colors align-top"
                      >
                        <td className="py-3 px-3.5 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {row.date}
                        </td>
                        <td className="py-3 px-3.5 font-mono text-xs whitespace-nowrap">
                          <div
                            className={`font-semibold ${
                              row.type === 'Receipt'
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {row.ref}
                          </div>
                          {row.chequeNumber && (
                            <div className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
                              Chq #{row.chequeNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3.5">
                          <div className="font-semibold text-slate-950 dark:text-slate-100 leading-snug">
                            {row.particulars}
                          </div>
                          {row.subParticulars && (
                            <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {row.subParticulars}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3.5 font-mono text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {row.accountSummary}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                          {row.debit > 0 ? formatCurrency(row.debit, currency) : '—'}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums font-semibold text-rose-700 dark:text-rose-400 whitespace-nowrap">
                          {row.credit > 0 ? formatCurrency(row.credit, currency) : '—'}
                        </td>
                        <td className="py-3 px-3.5 text-right font-mono tabular-nums font-bold text-slate-950 dark:text-slate-100 whitespace-nowrap">
                          {formatCurrency(row.runningBalance, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-slate-300 dark:border-slate-700 bg-slate-100/80 dark:bg-slate-900/80 font-bold text-slate-950 dark:text-white">
                      <td className="py-3 px-3.5 text-xs uppercase tracking-wider" colSpan={4}>
                        Monthly Totals &amp; Closing Balance Carried Down (C/D) — {monthLabel}
                      </td>
                      <td className="py-3 px-3.5 text-right font-mono tabular-nums text-emerald-800 dark:text-emerald-300 whitespace-nowrap">
                        {formatCurrency(cashbookData.totalDebit, currency)}
                      </td>
                      <td className="py-3 px-3.5 text-right font-mono tabular-nums text-rose-800 dark:text-rose-300 whitespace-nowrap">
                        {formatCurrency(cashbookData.totalCredit, currency)}
                      </td>
                      <td className="py-3 px-3.5 text-right font-mono tabular-nums text-blue-900 dark:text-sky-300 whitespace-nowrap">
                        {formatCurrency(cashbookData.closingBalance, currency)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </SectionCard>
        </div>
      )}

      {/* PART 3: EXACT 15-COLUMN LANDSCAPE CASH BOOK ANALYSIS */}
      {showAnalysis && (
        <div className="space-y-4">
          {/* Sheet Controls Bar (Screen Only) */}
          <div className="no-print surface-card p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowSheetOptions((prev) => !prev)}
                  className={`${secondaryBtnClass} py-1.5 px-3 text-xs whitespace-nowrap`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {showSheetOptions ? 'Hide Sheet Settings' : 'Sheet Settings'}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewSample((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                    previewSample
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-500/40 text-amber-900 dark:text-amber-200'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  {previewSample ? 'Showing Sample (Nov 2026) — Switch to Live Data' : 'Sample Preview (Nov 2026)'}
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportCashBookAnalysisExcel}
                  className={`${secondaryBtnClass} py-1.5 px-3 text-xs whitespace-nowrap`}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  Export Landscape Excel
                </button>
                <button
                  type="button"
                  onClick={() => triggerCashbookPrint()}
                  className={`${primaryBtnClass} py-1.5 px-3.5 text-xs whitespace-nowrap`}
                >
                  <Printer className="w-3.5 h-3.5" />
                  Print Cash Book (Landscape)
                </button>
              </div>
            </div>

            {showSheetOptions && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-slate-200/80 dark:border-slate-800">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Assembly Name
                  </label>
                  <input
                    type="text"
                    value={analysisAssembly}
                    onChange={(e) => setAnalysisAssembly(e.target.value)}
                    placeholder="ZION"
                    className={`${inputClass} py-1.5 text-xs uppercase`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Serial No. (Blank = Auto)
                  </label>
                  <input
                    type="text"
                    value={analysisSerialOverride}
                    onChange={(e) => setAnalysisSerialOverride(e.target.value)}
                    placeholder={cashBookAnalysisData.serialNo}
                    className={`${inputClass} py-1.5 text-xs font-mono`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Bank Name Header
                  </label>
                  <input
                    type="text"
                    value={analysisBankName}
                    onChange={(e) => setAnalysisBankName(e.target.value)}
                    className={`${inputClass} py-1.5 text-xs uppercase`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Bank Account Sub-Label
                  </label>
                  <input
                    type="text"
                    value={analysisBankAccountLabel}
                    onChange={(e) => setAnalysisBankAccountLabel(e.target.value)}
                    placeholder="SAVINGS"
                    className={`${inputClass} py-1.5 text-xs uppercase`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Tithes &amp; M.O Sub-Month
                  </label>
                  <select
                    value={analysisItemsMonthMode}
                    onChange={(e) => setAnalysisItemsMonthMode(e.target.value as 'previous' | 'current')}
                    className={`${inputClass} py-1.5 text-xs`}
                  >
                    <option value="previous">Previous Month (e.g. OCTOBER for Nov)</option>
                    <option value="current">Selected Month ({MONTH_NAMES[selectedMonth].toUpperCase()})</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Row Grouping
                  </label>
                  <select
                    value={analysisGroupMode}
                    onChange={(e) => setAnalysisGroupMode(e.target.value as 'by_date' | 'by_receipt')}
                    className={`${inputClass} py-1.5 text-xs`}
                  >
                    <option value="by_date">Combine by Date (Sample Style)</option>
                    <option value="by_receipt">Individual Posted Receipts</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Cash vs Savings Column
                  </label>
                  <select
                    value={analysisChannelMode}
                    onChange={(e) => setAnalysisChannelMode(e.target.value as 'auto' | 'all_savings')}
                    className={`${inputClass} py-1.5 text-xs`}
                  >
                    <option value="auto">Auto (Cash 1010 → CASH, Bank/MoMo → SAVINGS)</option>
                    <option value="all_savings">All Receipts to SAVINGS (Sample Style)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Opening B/F &amp; Currency
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={analysisBfMode}
                      onChange={(e) => setAnalysisBfMode(e.target.value as 'zero' | 'auto')}
                      className={`${inputClass} py-1.5 text-xs flex-1`}
                    >
                      <option value="zero">B/F: GHC - (Zero)</option>
                      <option value="auto">B/F: Prior Cumulative</option>
                    </select>
                    <select
                      value={analysisCurrency}
                      onChange={(e) => setAnalysisCurrency(e.target.value)}
                      className={`${inputClass} py-1.5 text-xs w-20`}
                    >
                      <option value="GHC">GHC</option>
                      <option value="GHS">GHS</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Financial Secretary Name
                  </label>
                  <input
                    type="text"
                    value={analysisFinSecName}
                    onChange={(e) => setAnalysisFinSecName(e.target.value)}
                    placeholder={defaultFinanceSec || 'Leave blank for handwritten'}
                    className={`${inputClass} py-1.5 text-xs`}
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                    Presiding Elder Name
                  </label>
                  <input
                    type="text"
                    value={analysisPresidingElderName}
                    onChange={(e) => setAnalysisPresidingElderName(e.target.value)}
                    placeholder={defaultPresidingElder || 'Leave blank for handwritten'}
                    className={`${inputClass} py-1.5 text-xs`}
                  />
                </div>
              </div>
            )}
          </div>

          <CashBookAnalysisSheet
            assemblyName={cashBookAnalysisData.assemblyName}
            monthLabel={cashBookAnalysisData.monthUpper}
            year={cashBookAnalysisData.year}
            reportTitle="INCOME"
            serialNo={cashBookAnalysisData.serialNo}
            bankName={cashBookAnalysisData.bankName}
            bankAccountLabel={cashBookAnalysisData.bankAccountLabel}
            itemsMonthLabel={cashBookAnalysisData.itemsMonthLabel}
            currency={cashBookAnalysisData.currency}
            openingDateDisplay={cashBookAnalysisData.openingDateDisplay}
            openingCash={cashBookAnalysisData.openingCash}
            openingSavings={cashBookAnalysisData.openingSavings}
            rows={cashBookAnalysisData.rows}
            financialSecretaryName={
              previewSample ? '' : analysisFinSecName.trim() || defaultFinanceSec
            }
            presidingElderName={
              previewSample ? '' : analysisPresidingElderName.trim() || defaultPresidingElder
            }
            minBodyRows={9}
          />
        </div>
      )}

      {/* Official Print Signature Footer (Portrait Reports Only) */}
      {!showAnalysis && (
        <div className="hidden print:grid grid-cols-3 gap-8 pt-10 mt-8 border-t border-slate-300 text-xs text-slate-700">
          <div>
            <div className="h-10 border-b border-slate-400" />
            <div className="font-bold text-slate-950 mt-1.5">Finance Secretary</div>
            <div className="text-[11px] text-slate-500">Prepared By · Signature &amp; Date</div>
          </div>
          <div>
            <div className="h-10 border-b border-slate-400" />
            <div className="font-bold text-slate-950 mt-1.5">Local Treasurer / Elder</div>
            <div className="text-[11px] text-slate-500">Verified By · Signature &amp; Date</div>
          </div>
          <div>
            <div className="h-10 border-b border-slate-400" />
            <div className="font-bold text-slate-950 mt-1.5">Presiding Elder / Pastor</div>
            <div className="text-[11px] text-slate-500">Approved By · Signature &amp; Date</div>
          </div>
        </div>
      )}
    </div>
  );
}
