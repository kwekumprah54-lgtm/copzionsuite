import React, { useEffect } from 'react';
import {
  Printer,
  Pencil,
  Trash2,
  Calendar,
  Hash,
  UserCheck,
  Landmark,
  ShieldCheck,
  FileCheck2,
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
import { triggerReceiptPrint } from './ReceiptDetailModal';
import type {
  ChartAccount,
  ChurchSettings,
  PaymentVoucher,
  PaymentVoucherItem,
} from '../../types';

interface VoucherDetailModalProps {
  voucher: PaymentVoucher | null;
  autoPrint?: boolean;
  onAutoPrintHandled?: () => void;
  onClose: () => void;
  onEdit?: (v: PaymentVoucher) => void;
  onDelete?: (v: PaymentVoucher) => void;
  canManage: boolean;
  currency: string;
  settings: ChurchSettings | null;
  accounts: ChartAccount[];
}

export function VoucherDetailModal({
  voucher,
  autoPrint = false,
  onAutoPrintHandled,
  onClose,
  onEdit,
  onDelete,
  canManage,
  currency,
  settings,
  accounts,
}: VoucherDetailModalProps) {
  useEffect(() => {
    if (voucher && autoPrint) {
      const timer = setTimeout(() => {
        triggerReceiptPrint();
        onAutoPrintHandled?.();
      }, 220);
      return () => clearTimeout(timer);
    }
  }, [voucher, autoPrint, onAutoPrintHandled]);

  if (!voucher) return null;

  const lineItems: PaymentVoucherItem[] =
    voucher.items && voucher.items.length > 0
      ? voucher.items
      : [
          {
            description: voucher.description,
            debitAccountCode: voucher.expenseAccountCode,
            debitAccountName:
              accounts.find((a) => a.code === voucher.expenseAccountCode)?.name ||
              DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === voucher.expenseAccountCode)?.name ||
              voucher.expenseAccountCode,
            amount: voucher.amount,
          },
        ];

  const creditAccountName =
    accounts.find((a) => a.code === voucher.creditAccountCode)?.name ||
    DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === voucher.creditAccountCode)?.name ||
    voucher.creditAccountCode;

  const churchName = settings?.churchName || 'The Church of Pentecost — Zion Assembly';
  const churchLocation = [settings?.district, settings?.area].filter(Boolean).join(' · ');
  const churchContact = [settings?.address, settings?.phone].filter(Boolean).join(' · ');

  const statusTone =
    voucher.status === 'posted'
      ? 'positive'
      : voucher.status === 'approved'
        ? 'info'
        : voucher.status === 'rejected' || voucher.status === 'reversed'
          ? 'danger'
          : 'warning';

  const canDeleteVoucher =
    canManage && (voucher.status === 'draft' || voucher.status === 'rejected');

  return (
    <Modal
      open={Boolean(voucher)}
      onClose={onClose}
      title={`Payment Voucher — ${voucher.voucherNumber}`}
      subtitle="Official assembly disbursement voucher and itemized double-entry debit schedule."
      maxWidth="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Printable Official Payment Voucher Sheet */}
        <div
          id="printable-receipt-sheet"
          className="rounded-2xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900 overflow-hidden shadow-sm"
        >
          {/* Official Header */}
          <div className="bg-gradient-to-r from-[#0b1f44] via-[#1c2b59] to-[#4c1d2e] text-white px-6 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-white/10 border border-white/20 p-1.5 flex items-center justify-center shrink-0">
                <img
                  src={SYSTEM_LOGO_URL}
                  alt="COP Logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">
                  Official Payment Voucher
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
              <div className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-amber-200/90">
                <FileCheck2 className="w-3.5 h-3.5 text-amber-300" />
                Voucher No
              </div>
              <div className="font-mono text-xl font-bold tracking-tight text-white">
                {voucher.voucherNumber}
              </div>
              <div className="text-xs text-rose-200 mt-0.5 uppercase">
                Status: {voucher.status}
              </div>
            </div>
          </div>

          {/* Metadata Grid */}
          <div className="p-6 space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 text-xs">
              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  Voucher Date
                </div>
                <div className="mt-1 font-mono font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {voucher.voucherDate}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <Hash className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                  Cheque Number
                </div>
                <div className="mt-1 font-mono font-semibold text-sm text-slate-900 dark:text-slate-100">
                  {voucher.chequeNumber || '— (Cash / Transfer)'}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <UserCheck className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                  Payee Name
                </div>
                <div className="mt-1 font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                  {voucher.payeeName}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3 sm:col-span-2">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <Landmark className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                  Credit Cash / Bank Account
                </div>
                <div className="mt-1 font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                  <span className="font-mono text-xs text-blue-700 dark:text-blue-300 mr-1.5">
                    {voucher.creditAccountCode}
                  </span>
                  {creditAccountName}
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 p-3">
                <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 font-medium">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  Workflow Status
                </div>
                <div className="mt-1">
                  <StatusText label={voucher.status.toUpperCase()} tone={statusTone} />
                </div>
              </div>
            </div>

            {/* Itemized Disbursement Table */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 overflow-hidden">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-2.5 px-4 w-10">#</th>
                    <th className="py-2.5 px-4">Item Description / Narration</th>
                    <th className="py-2.5 px-4">Debit Account</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {lineItems.map((item, idx) => {
                    const isReceiptFund = item.debitAccountCode.startsWith('4');
                    const isMinistry = isMinistryAccountCode(item.debitAccountCode);
                    const accName =
                      item.debitAccountName ||
                      accounts.find((a) => a.code === item.debitAccountCode)?.name ||
                      DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === item.debitAccountCode)?.name ||
                      item.debitAccountCode;
                    return (
                      <tr key={`${item.debitAccountCode}-${idx}`}>
                        <td className="py-2.5 px-4 font-mono text-xs text-slate-500 dark:text-slate-400">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-4 font-medium text-slate-950 dark:text-slate-100">
                          {item.description}
                        </td>
                        <td className="py-2.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                          <div>
                            <span className="font-mono font-semibold text-blue-700 dark:text-blue-300 mr-1.5">
                              {item.debitAccountCode}
                            </span>
                            {accName}
                          </div>
                          {isReceiptFund && (
                            <div className="inline-flex items-center gap-1 text-[11px] text-indigo-700 dark:text-indigo-300 mt-0.5">
                              <Building2 className="w-3 h-3" />
                              {isMinistry ? 'Linked Ministry Receipt Account' : 'Linked Receipt Account'}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                          {formatCurrency(item.amount, currency)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-rose-50/90 dark:bg-rose-950/35 border-t-2 border-rose-200 dark:border-rose-700/50">
                    <td
                      colSpan={3}
                      className="py-3 px-4 text-sm font-bold text-rose-950 dark:text-rose-200"
                    >
                      Total Payment Voucher Amount ({lineItems.length}{' '}
                      {lineItems.length === 1 ? 'entry' : 'entries'})
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-lg font-bold text-rose-800 dark:text-rose-300">
                      {formatCurrency(voucher.amount, currency)}
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>

            {voucher.rejectionReason && (
              <div className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 p-3.5 text-xs text-rose-900 dark:text-rose-200">
                <strong>Rejection Reason:</strong> {voucher.rejectionReason}
              </div>
            )}

            {/* Officers & Print Signatures */}
            <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500 dark:text-slate-400">
              <div>
                Prepared by:{' '}
                <span className="font-semibold text-slate-800 dark:text-slate-200">
                  {voucher.submittedByName || 'Treasury Officer'}
                </span>
              </div>
              {voucher.firstApproverName && (
                <div>
                  Approved by:{' '}
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                    {voucher.firstApproverName}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-6 pt-6 text-xs text-slate-500 dark:text-slate-400">
              <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2">
                Prepared By (Finance Sec.)
              </div>
              <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2">
                Approved By (Presiding Elder)
              </div>
              <div className="border-t border-dashed border-slate-300 dark:border-slate-700 pt-2">
                Received By (Payee Signature)
              </div>
            </div>
          </div>
        </div>

        {/* Action Bar */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            {canManage && voucher.status === 'draft' && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(voucher)}
                className={secondaryBtnClass}
              >
                <Pencil className="w-4 h-4" />
                Edit Draft
              </button>
            )}
            {canDeleteVoucher && onDelete && (
              <button
                type="button"
                onClick={() => onDelete(voucher)}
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
              Print Voucher
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
