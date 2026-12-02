import React, { useEffect } from 'react';
import {
  Printer,
  Pencil,
  Trash2,
  Calendar,
  CalendarDays,
  Sparkles,
  CreditCard,
  Landmark,
  UserCheck,
  FileText,
  Receipt,
  Building2,
} from 'lucide-react';
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  isMinistryAccountCode,
  SYSTEM_LOGO_URL,
} from '../../lib/constants';
import { formatCurrency } from '../../lib/utils';
import {
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  StatusText,
} from '../ui/Primitives';
import type {
  ChartAccount,
  ChurchSettings,
  FinanceReceiptItem,
  FinanceTransaction,
} from '../../types';

interface ReceiptDetailModalProps {
  receipt: FinanceTransaction | null;
  autoPrint?: boolean;
  onAutoPrintHandled?: () => void;
  onClose: () => void;
  onEdit?: (tx: FinanceTransaction) => void;
  onDelete?: (tx: FinanceTransaction) => void;
  canManage: boolean;
  currency: string;
  settings: ChurchSettings | null;
  accounts: ChartAccount[];
}

export function triggerReceiptPrint() {
  document.body.classList.add('printing-receipt');
  const cleanup = () => {
    document.body.classList.remove('printing-receipt');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  window.print();
  // Fallback cleanup for browsers that do not reliably fire afterprint
  setTimeout(cleanup, 1500);
}

export function ReceiptDetailModal({
  receipt,
  autoPrint = false,
  onAutoPrintHandled,
  onClose,
  onEdit,
  onDelete,
  canManage,
  currency,
  settings,
  accounts,
}: ReceiptDetailModalProps) {
  useEffect(() => {
    if (receipt && autoPrint) {
      const timer = setTimeout(() => {
        triggerReceiptPrint();
        onAutoPrintHandled?.();
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [receipt, autoPrint, onAutoPrintHandled]);

  if (!receipt) return null;

  const lineItems: FinanceReceiptItem[] =
    receipt.items && receipt.items.length > 0
      ? receipt.items
      : [
          {
            category: receipt.category,
            creditAccountCode: receipt.creditAccountCode,
            creditAccountName:
              accounts.find((a) => a.code === receipt.creditAccountCode)?.name ||
              DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === receipt.creditAccountCode)?.name ||
              receipt.category,
            ministryAccount: receipt.ministryAccount,
            amount: receipt.amount,
          },
        ];

  const debitAccountName =
    accounts.find((a) => a.code === receipt.debitAccountCode)?.name ||
    DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === receipt.debitAccountCode)?.name ||
    receipt.debitAccountCode;

  const churchName = settings?.churchName || 'The Church of Pentecost — Zion Assembly';
  const churchLocation = [settings?.district, settings?.area].filter(Boolean).join(' · ');
  const churchContact = [settings?.address, settings?.phone].filter(Boolean).join(' · ');

  return (
    <Modal
      open={Boolean(receipt)}
      onClose={onClose}
      title={`Income Receipt — ${receipt.receiptNumber}`}
      subtitle="Official assembly treasury receipt and itemized double-entry income breakdown."
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Printable Official Receipt Sheet */}
        <div
          id="printable-receipt-sheet"
          className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden shadow-sm"
        >
          {/* Official Navy Header */}
          <div className="bg-gradient-to-r from-[#0b1f44] via-[#122e62] to-[#0e4444] text-white px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 p-1.5 flex items-center justify-center shrink-0">
                <img
                  src={SYSTEM_LOGO_URL}
                  alt="COP Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-emerald-300">
                  Official Treasury Receipt
                </p>
                <h3 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  {churchName}
                </h3>
                {(churchLocation || churchContact) && (
                  <p className="text-xs text-blue-100/80 mt-0.5">
                    {churchLocation || churchContact}
                  </p>
                )}
              </div>
            </div>

            <div className="sm:text-right border-t sm:border-t-0 pt-3 sm:pt-0 border-white/15">
              <div className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-blue-200/90">
                <Receipt className="w-3.5 h-3.5 text-emerald-300" />
                Receipt No
              </div>
              <div className="font-mono text-xl font-bold tracking-tight text-white">
                {receipt.receiptNumber}
              </div>
              <div className="text-xs text-emerald-200 mt-0.5">
                Status: {receipt.status}
              </div>
            </div>
          </div>

          {/* Receipt Metadata Grid */}
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Date
                </div>
                <div className="mt-1 font-mono font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {receipt.transactionDate}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <CalendarDays className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                  Week
                </div>
                <div className="mt-1 font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {receipt.week || '—'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Week Type
                </div>
                <div className="mt-1 font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {receipt.weekType || '—'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <CreditCard className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
                  Payment Method
                </div>
                <div className="mt-1 font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {receipt.paymentMethod}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <Landmark className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  Debit Account
                </div>
                <div className="mt-1 font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                  <span className="font-mono text-xs text-blue-700 dark:text-blue-300 mr-1">
                    {receipt.debitAccountCode}
                  </span>
                  {debitAccountName}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <UserCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Payer / Batch Reference
                </div>
                <div className="mt-1 font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                  {receipt.payerName || 'Assembly Collection'}
                </div>
              </div>
            </div>

            {/* Itemized Income Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4 w-10">#</th>
                    <th className="py-2.5 px-4">Income Category</th>
                    <th className="py-2.5 px-4">Ledger Account</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lineItems.map((item, idx) => (
                    <tr key={`${item.category}-${idx}`}>
                      <td className="py-2.5 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                        {idx + 1}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-medium text-slate-950 dark:text-slate-100">
                          {item.category}
                        </div>
                        {isMinistryAccountCode(item.creditAccountCode) && item.ministryAccount && (
                          <div className="inline-flex items-center gap-1 text-xs text-indigo-700 dark:text-indigo-300 mt-0.5">
                            <Building2 className="w-3 h-3" />
                            Ministry: {item.ministryAccount}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                        <span className="font-mono font-medium text-blue-700 dark:text-blue-300 mr-1.5">
                          {item.creditAccountCode}
                        </span>
                        {item.creditAccountName}
                      </td>
                      <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {formatCurrency(item.amount, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-emerald-50/90 dark:bg-emerald-950/40 border-t-2 border-emerald-200 dark:border-emerald-700/50">
                    <td
                      colSpan={3}
                      className="py-3 px-4 text-sm font-bold text-emerald-950 dark:text-emerald-200"
                    >
                      Total Amount Received ({lineItems.length}{' '}
                      {lineItems.length === 1 ? 'item' : 'items'})
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-lg font-bold text-emerald-800 dark:text-emerald-300">
                      {formatCurrency(receipt.amount, currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {receipt.notes && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 p-3.5 text-xs">
                <div className="flex items-center gap-1.5 font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  <FileText className="w-3.5 h-3.5" />
                  Notes / Remarks
                </div>
                <p className="text-slate-700 dark:text-slate-200">{receipt.notes}</p>
              </div>
            )}

            {/* Footer Metadata & Print Signatures */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
              <div>
                Recorded by:{' '}
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {receipt.recordedByName || 'Treasury Officer'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span>Ledger Status:</span>
                <StatusText
                  label={receipt.status}
                  tone={receipt.status === 'Posted' ? 'positive' : 'danger'}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-8 pt-6 text-xs text-slate-500 dark:text-slate-400">
              <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2">
                Receiving Officer Signature
              </div>
              <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2">
                Presiding Elder / Finance Witness
              </div>
            </div>
          </div>
        </div>

        {/* Modal Action Bar (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {canManage && receipt.status === 'Posted' && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(receipt)}
                className={secondaryBtnClass}
              >
                <Pencil className="w-4 h-4" />
                Edit Receipt
              </button>
            )}
            {canManage && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(receipt)}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2 text-sm font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-900/50 border border-rose-200 dark:border-rose-500/30 rounded-lg transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                Delete
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className={secondaryBtnClass}>
              Close
            </button>
            <button
              type="button"
              onClick={() => triggerReceiptPrint()}
              className={primaryBtnClass}
            >
              <Printer className="w-4 h-4" />
              Print Receipt
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
