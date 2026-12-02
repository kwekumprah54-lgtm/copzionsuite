import React, { useState } from 'react';
import { Trash2, PlusCircle, RotateCcw, Tag, Hash } from 'lucide-react';
import { INCOME_CATEGORIES } from '../../lib/constants';
import {
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives';
import type { IncomeCategoryOption } from '../../types';

interface IncomeCategoriesModalProps {
  open: boolean;
  onClose: () => void;
  categories: IncomeCategoryOption[];
  saving: boolean;
  onSave: (updated: IncomeCategoryOption[]) => Promise<void>;
}

export function IncomeCategoriesModal({
  open,
  onClose,
  categories,
  saving,
  onSave,
}: IncomeCategoriesModalProps) {
  const [newLabel, setNewLabel] = useState('');
  const [newCode, setNewCode] = useState('4150');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleDelete = async (labelToDelete: string) => {
    setLocalError(null);
    if (categories.length <= 1) {
      setLocalError('At least one income category must remain.');
      return;
    }
    const next = categories.filter((c) => c.label !== labelToDelete);
    await onSave(next);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const trimmedLabel = newLabel.trim();
    const trimmedCode = newCode.trim();
    if (trimmedLabel.length < 2) {
      setLocalError('Category name must be at least 2 characters.');
      return;
    }
    if (trimmedCode.length < 2) {
      setLocalError('Account code must be at least 2 characters.');
      return;
    }
    if (categories.some((c) => c.label.toLowerCase() === trimmedLabel.toLowerCase())) {
      setLocalError('An income category with that name already exists.');
      return;
    }
    await onSave([...categories, { label: trimmedLabel, accountCode: trimmedCode }]);
    setNewLabel('');
  };

  const handleRestoreDefaults = async () => {
    setLocalError(null);
    await onSave([...INCOME_CATEGORIES]);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Manage Income Categories"
      subtitle="Delete unused income categories, add new ones, or restore default assembly categories."
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        {localError && (
          <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-500/30 px-3.5 py-2.5 text-xs font-medium text-rose-800 dark:text-rose-200">
            {localError}
          </div>
        )}

        {/* Quick Add New Category */}
        <form
          onSubmit={handleAdd}
          className="rounded-xl bg-slate-50/90 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700/70 p-3.5 space-y-3"
        >
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
            <div className="sm:col-span-6">
              <label className={`${labelClass} flex items-center gap-1.5`}>
                <Tag className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>New Category Name</span>
              </label>
              <input
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="e.g., Harvest Offering"
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-3">
              <label className={`${labelClass} flex items-center gap-1.5`}>
                <Hash className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                <span>Account Code</span>
              </label>
              <input
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                placeholder="4150"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="sm:col-span-3">
              <button
                type="submit"
                disabled={saving}
                className={`${primaryBtnClass} w-full`}
              >
                <PlusCircle className="w-4 h-4" />
                Add
              </button>
            </div>
          </div>
        </form>

        {/* Active Categories List with Delete Action */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-700/80 divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto bg-white dark:bg-slate-900">
          {categories.map((cat) => (
            <div
              key={`${cat.label}-${cat.accountCode}`}
              className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
            >
              <div className="min-w-0">
                <span className="font-medium text-sm text-slate-900 dark:text-slate-100">
                  {cat.label}
                </span>
                <span className="ml-2 font-mono text-xs text-blue-700 dark:text-sky-400">
                  ({cat.accountCode})
                </span>
              </div>
              <button
                type="button"
                disabled={saving || categories.length <= 1}
                onClick={() => void handleDelete(cat.label)}
                title={
                  categories.length <= 1
                    ? 'At least one income category is required'
                    : `Delete ${cat.label}`
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-900/40 border border-rose-200/80 dark:border-rose-500/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleRestoreDefaults()}
            className={secondaryBtnClass}
          >
            <RotateCcw className="w-4 h-4" />
            Restore Defaults
          </button>
          <button type="button" onClick={onClose} className={primaryBtnClass}>
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
}
