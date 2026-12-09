import React, { useEffect, useMemo, useState } from 'react';
import {
  Shield,
  ShieldCheck,
  FileSpreadsheet,
  Download,
  Contact,
  Printer,
  Save,
  History,
  FileBarChart2,
  Settings,
  UserPlus,
  User,
  Calendar,
  Phone,
  Briefcase,
  Mail,
  AtSign,
  KeyRound,
  Eye,
  EyeOff,
  CheckCircle2,
  Ban,
  Users,
  Award,
  Building2,
  HeartHandshake,
  MapPin,
  FileText,
  SlidersHorizontal,
  RotateCcw,
  Sparkles,
  Copy,
  Check,
  Pencil,
  Search,
  Lock,
  AlertTriangle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { DEFAULT_MINISTRIES, DEFAULT_SHEPHERDING_GROUPS } from '../lib/constants';
import {
  ACTION_LABELS,
  getDefaultPermissionsForRole,
  getEffectivePermissions,
  hasCustomRuleOverrides,
  hasPermission,
  MODULE_RULE_DEFINITIONS,
  PERMISSION_MATRIX,
  POSITION_OPTIONS,
  positionToRole,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  roleToPosition,
} from '../lib/permissions';
import {
  calculateAssetBookValue,
  exportMembersToGoogleContactsCsv,
  exportMembersToVcf,
  exportToCsv,
  exportToExcel,
  formatTimestamp,
  todayIsoDate,
} from '../lib/utils';
import {
  assignUserRole,
  createOfficerUser,
  logAuditEvent,
  saveChurchSettings,
  sendOfficerPasswordReset,
  setCurrentAdminPassword,
  updateOfficerUserAndRules,
} from '../services/supabaseService';
import { DatePicker } from '../components/ui/DatePicker';
import {
  Banner,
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
import type {
  CustomPermissionsMap,
  Gender,
  ModuleKey,
  PermissionAction,
  UserProfile,
  UserRole,
} from '../types';

const ASSIGNABLE_ROLES: UserRole[] = [
  'admin',
  'presiding_elder',
  'local_secretary',
  'finance_secretary',
  'ministry_leader',
  'viewer',
  'pending',
];

const PRIMARY_POSITIONS = POSITION_OPTIONS.filter((p) => p.category === 'Primary Officer');
const OTHER_POSITIONS = POSITION_OPTIONS.filter((p) => p.category === 'System & Ministry');

interface UserFormState {
  displayName: string;
  dateOfBirth: string;
  phone: string;
  position: string;
  role: UserRole;
  email: string;
  username: string;
  password: string;
  confirmPassword: string;
  currentPassword: string;
  active: boolean;
  gender: Gender | '';
  officerTitle: string;
  ministry: string;
  shepherdingGroup: string;
  residentialAddress: string;
  notes: string;
  rules: Record<ModuleKey, PermissionAction[]>;
}

function makeInitialFormState(): UserFormState {
  const defaultPosition = 'Presiding Elder';
  const defaultRole = positionToRole(defaultPosition);
  return {
    displayName: '',
    dateOfBirth: '',
    phone: '',
    position: defaultPosition,
    role: defaultRole,
    email: '',
    username: '',
    password: '',
    confirmPassword: '',
    currentPassword: '',
    active: true,
    gender: '',
    officerTitle: '',
    ministry: '',
    shepherdingGroup: '',
    residentialAddress: '',
    notes: '',
    rules: getDefaultPermissionsForRole(defaultRole),
  };
}

function suggestUsername(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s._-]/g, '')
    .trim()
    .replace(/\s+/g, '.')
    .slice(0, 32);
}

function generateStrongPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  const symbols = '!@#$%&*';
  const all = upper + lower + digits + symbols;
  const pick = (pool: string) => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return pool[buf[0] % pool.length];
  };
  const chars = [pick(upper), pick(upper), pick(lower), pick(lower), pick(digits), pick(digits), pick(symbols)];
  while (chars.length < 12) chars.push(pick(all));
  return chars.sort(() => {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return (buf[0] % 3) - 1;
  }).join('');
}

function getInitials(name?: string): string {
  if (!name) return 'U';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('');
}

export function UsersRolesView() {
  const { authUser, profile, settings } = useAuth();
  const { users } = useData();
  const isAdmin = profile?.role === 'admin';

  const ministries = settings?.ministries?.length ? settings.ministries : DEFAULT_MINISTRIES;
  const shepherdingGroups = settings?.shepherdingGroups?.length
    ? settings.shepherdingGroups
    : DEFAULT_SHEPHERDING_GROUPS;

  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  // Add / Edit User & Rules Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserProfile | null>(null);
  const [modalTab, setModalTab] = useState<'profile' | 'rules'>('profile');
  const [form, setForm] = useState<UserFormState>(makeInitialFormState);
  const [usernameTouched, setUsernameTouched] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [copiedPassword, setCopiedPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [savingPasswordOnly, setSavingPasswordOnly] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const hasEmailIdentity = Boolean(
    authUser?.identities?.some((id) => id.provider === 'email') ||
      authUser?.app_metadata?.provider === 'email'
  );
  const [adminHasPassword, setAdminHasPassword] = useState<boolean>(hasEmailIdentity);
  const [modalError, setModalError] = useState<string | null>(null);

  useEffect(() => {
    setAdminHasPassword(
      Boolean(
        authUser?.identities?.some((id) => id.provider === 'email') ||
          authUser?.app_metadata?.provider === 'email'
      )
    );
  }, [authUser]);

  const adminHasGoogle = Boolean(
    authUser?.identities?.some((id) => id.provider === 'google')
  );

  const openCreateModal = () => {
    setEditingUser(null);
    setForm(makeInitialFormState());
    setUsernameTouched(false);
    setShowPassword(false);
    setCopiedPassword(false);
    setModalError(null);
    setPasswordNotice(null);
    setModalTab('profile');
    setModalOpen(true);
  };

  const openEditModal = (target: UserProfile, initialTab: 'profile' | 'rules' = 'profile') => {
    setEditingUser(target);
    const effective = getEffectivePermissions(target);
    setForm({
      displayName: target.displayName || '',
      dateOfBirth: target.dateOfBirth || '',
      phone: target.phone || '',
      position: target.position || roleToPosition(target.role),
      role: target.role,
      email: target.email || '',
      username: target.username || '',
      password: '',
      confirmPassword: '',
      currentPassword: '',
      active: Boolean(target.active),
      gender: target.gender || '',
      officerTitle: target.officerTitle || '',
      ministry: target.ministry || '',
      shepherdingGroup: target.shepherdingGroup || '',
      residentialAddress: target.residentialAddress || '',
      notes: target.notes || '',
      rules: effective,
    });
    setUsernameTouched(true);
    setShowPassword(false);
    setCopiedPassword(false);
    setModalError(null);
    setPasswordNotice(null);
    setModalTab(initialTab);
    setModalOpen(true);
  };

  const handlePositionChange = (nextPosition: string) => {
    const nextRole = positionToRole(nextPosition);
    setForm((prev) => ({
      ...prev,
      position: nextPosition,
      role: nextRole,
      rules: editingUser ? prev.rules : getDefaultPermissionsForRole(nextRole),
    }));
  };

  const toggleRuleAction = (modKey: ModuleKey, action: PermissionAction) => {
    setForm((prev) => {
      const current = prev.rules[modKey] ?? [];
      const exists = current.includes(action);
      let nextActions: PermissionAction[];
      if (action === 'view' && exists) {
        // Removing 'view' clears all actions on this module to avoid orphaned permissions
        nextActions = [];
      } else if (exists) {
        nextActions = current.filter((a) => a !== action);
      } else {
        nextActions = Array.from(new Set([...current, 'view', action])) as PermissionAction[];
      }
      return {
        ...prev,
        rules: {
          ...prev.rules,
          [modKey]: nextActions,
        },
      };
    });
  };

  const toggleAllModuleActions = (modKey: ModuleKey, available: PermissionAction[]) => {
    setForm((prev) => {
      const current = prev.rules[modKey] ?? [];
      const allSelected = available.every((a) => current.includes(a));
      return {
        ...prev,
        rules: {
          ...prev.rules,
          [modKey]: allSelected ? [] : [...available],
        },
      };
    });
  };

  const applyPresetRules = (mode: 'defaults' | 'full' | 'view_only' | 'clear') => {
    setForm((prev) => {
      if (mode === 'defaults') {
        return { ...prev, rules: getDefaultPermissionsForRole(prev.role) };
      }
      const next = {} as Record<ModuleKey, PermissionAction[]>;
      for (const mod of MODULE_RULE_DEFINITIONS) {
        if (mode === 'full') next[mod.key] = [...mod.availableActions];
        else if (mode === 'view_only') next[mod.key] = ['view'];
        else next[mod.key] = [];
      }
      return { ...prev, rules: next };
    });
  };

  const handleSaveAdminPasswordOnly = async () => {
    if (!profile || !isAdmin) return;
    setModalError(null);
    setPasswordNotice(null);
    if (!form.password || form.password.length < 8) {
      setModalError('Administrator password must be at least 8 characters long.');
      return;
    }
    if (form.password !== form.confirmPassword) {
      setModalError('New Password and Confirm Password do not match.');
      return;
    }
    setSavingPasswordOnly(true);
    try {
      const outcome = await setCurrentAdminPassword(
        form.password,
        profile,
        form.currentPassword || undefined
      );
      setAdminHasPassword(true);
      setForm((prev) => ({ ...prev, password: '', confirmPassword: '', currentPassword: '' }));
      setPasswordNotice(
        outcome === 'created'
          ? 'Administrator password created! You can now sign in with Email & Password as well as Google.'
          : 'Administrator password updated successfully.'
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to save Administrator password.');
    } finally {
      setSavingPasswordOnly(false);
    }
  };

  const handleSendOfficerReset = async (targetEmail: string) => {
    if (!profile || !isAdmin) return;
    setModalError(null);
    setPasswordNotice(null);
    setSendingReset(true);
    try {
      await sendOfficerPasswordReset(targetEmail, profile);
      setPasswordNotice(`Password reset link sent to ${targetEmail}.`);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to send password reset email.');
    } finally {
      setSendingReset(false);
    }
  };

  const handleSubmitModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isAdmin) return;
    setModalError(null);
    setPasswordNotice(null);

    const isEditingSelf = Boolean(editingUser && editingUser.uid === profile.uid);
    if (isEditingSelf && (form.password || form.confirmPassword)) {
      if (form.password.length < 8) {
        setModalError('Administrator password must be at least 8 characters long.');
        return;
      }
      if (form.password !== form.confirmPassword) {
        setModalError('New Password and Confirm Password do not match.');
        return;
      }
    }

    setSubmitting(true);

    try {
      const customPermissions: CustomPermissionsMap = { ...form.rules };
      if (editingUser) {
        let passwordOutcome: 'created' | 'updated' | null = null;
        if (isEditingSelf && form.password) {
          passwordOutcome = await setCurrentAdminPassword(
            form.password,
            profile,
            form.currentPassword || undefined
          );
          setAdminHasPassword(true);
        }

        await updateOfficerUserAndRules(
          editingUser,
          {
            displayName: form.displayName,
            dateOfBirth: form.dateOfBirth || undefined,
            phone: form.phone || undefined,
            position: form.position,
            role: form.role,
            username: form.username || undefined,
            active: form.active,
            gender: form.gender || undefined,
            officerTitle: form.officerTitle || form.position,
            ministry: form.ministry || undefined,
            shepherdingGroup: form.shepherdingGroup || undefined,
            residentialAddress: form.residentialAddress || undefined,
            notes: form.notes || undefined,
            customPermissions,
          },
          profile
        );
        setBanner({
          type: 'success',
          message: passwordOutcome
            ? `Updated ${form.displayName} and ${passwordOutcome === 'created' ? 'created' : 'updated'} Administrator password.`
            : `Updated ${form.displayName} (${form.position}) and applied user access rules.`,
        });
        setModalOpen(false);
      } else {
        await createOfficerUser(
          {
            displayName: form.displayName,
            dateOfBirth: form.dateOfBirth || undefined,
            phone: form.phone,
            position: form.position,
            role: form.role,
            email: form.email,
            username: form.username || suggestUsername(form.displayName),
            password: form.password,
            active: form.active,
            gender: form.gender || undefined,
            officerTitle: form.officerTitle || form.position,
            ministry: form.ministry || undefined,
            shepherdingGroup: form.shepherdingGroup || undefined,
            residentialAddress: form.residentialAddress || undefined,
            notes: form.notes || undefined,
            customPermissions,
          },
          profile
        );
        setBanner({
          type: 'success',
          message: `Created user account for ${form.displayName} (${form.position}) with assigned rules.`,
        });
        setModalOpen(false);
      }
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to save user account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (target: UserProfile, role: UserRole, active: boolean) => {
    if (!profile || !isAdmin) return;
    setSavingUid(target.uid);
    setBanner(null);
    try {
      await assignUserRole(target, role, active, profile);
      setBanner({
        type: 'success',
        message: `Updated ${target.email} -> ${ROLE_LABELS[role]} (${active ? 'Active' : 'Inactive'}).`,
      });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Role update failed.' });
    } finally {
      setSavingUid(null);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      if (statusFilter === 'active' && !u.active) return false;
      if (statusFilter === 'inactive' && u.active) return false;
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        (u.username || '').toLowerCase().includes(q) ||
        (u.position || '').toLowerCase().includes(q) ||
        (u.phone || '').toLowerCase().includes(q) ||
        ROLE_LABELS[u.role].toLowerCase().includes(q)
      );
    });
  }, [users, searchTerm, statusFilter]);

  const activeCount = users.filter((u) => u.active).length;
  const inactiveCount = users.filter((u) => !u.active).length;
  const customRulesCount = users.filter((u) => hasCustomRuleOverrides(u.role, u.customPermissions)).length;

  const currentFormHasCustomRules = hasCustomRuleOverrides(form.role, form.rules);
  const currentEnabledModuleCount = MODULE_RULE_DEFINITIONS.filter(
    (m) => (form.rules[m.key] ?? []).includes('view')
  ).length;

  const isEmailProviderError = Boolean(modalError?.includes('AUTH_EMAIL_PROVIDER_DISABLED'));
  const cleanModalError = modalError?.replace('AUTH_EMAIL_PROVIDER_DISABLED: ', '') ?? null;

  const ruleSections: Array<'Overview' | 'Congregation' | 'Operations' | 'Governance'> = [
    'Overview',
    'Congregation',
    'Operations',
    'Governance',
  ];

  const handleCopyPassword = async () => {
    if (!form.password) return;
    try {
      await navigator.clipboard.writeText(form.password);
      setCopiedPassword(true);
      setTimeout(() => setCopiedPassword(false), 1800);
    } catch {
      // Clipboard blocked in iframe; ignore silently
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        accent="rose"
        icon={<Shield className="w-5 h-5" />}
        title="Roles & Users Governance"
        description="Provision church officer accounts, manage Presiding Elder, Local Secretary, and Financial Secretary positions, and assign custom module access rules per user."
        actions={
          isAdmin ? (
            <div className="flex flex-wrap items-center gap-2.5">
              {profile && (
                <button
                  type="button"
                  onClick={() => openEditModal(profile, 'profile')}
                  className={secondaryBtnClass}
                >
                  <KeyRound className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                  {adminHasPassword ? 'Update Admin Password' : 'Create Admin Password'}
                </button>
              )}
              <button type="button" onClick={openCreateModal} className={primaryBtnClass}>
                <UserPlus className="w-4 h-4" />
                Add New User
              </button>
            </div>
          ) : undefined
        }
      />

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      {/* KPI Strip */}
      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <KpiTile
            label="Total Officer Accounts"
            value={users.length}
            subtext="Registered assembly users"
            tone="primary"
            icon={<Users className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Active Officers"
            value={activeCount}
            subtext="Authorized to access suite"
            tone="positive"
            icon={<CheckCircle2 className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Inactive / Pending"
            value={inactiveCount}
            subtext="Suspended or awaiting activation"
            tone="warning"
            icon={<Ban className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Custom Rule Profiles"
            value={customRulesCount}
            subtext="Tailored module permissions"
            tone="violet"
            icon={<SlidersHorizontal className="w-4 h-4" />}
          />
        </StaggerItem>
      </StaggerGrid>

      <div className="bg-blue-50 dark:bg-blue-950/35 border border-blue-200/90 dark:border-blue-500/30 rounded-xl px-4 py-3 text-xs text-blue-950 dark:text-blue-100 flex items-center gap-2.5 shadow-2xs">
        <ShieldCheck className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" />
        <span>
          Enforced across both UI and Supabase PostgreSQL Row Level Security: passwords are managed
          solely by Supabase Authentication (never stored in database tables), and per-user access
          rules are synced to admin-only{' '}
          <code className="mx-1 font-mono text-blue-800 dark:text-blue-300">role_grants</code>{' '}
          records.
        </span>
      </div>

      {/* Staff Accounts Table */}
      <SectionCard
        title="Registered Staff & Officer Accounts"
        subtitle="Manage officer profiles, Active/Inactive status, and per-user module rules"
        accent="rose"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search name, username, position..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-[#0e172a] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 w-52 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
              aria-label="Filter by account status"
              className="px-2.5 py-1.5 text-xs bg-white dark:bg-[#0e172a] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active Only</option>
              <option value="inactive">Inactive / Pending</option>
            </select>
          </div>
        }
        noPadding
      >
        {filteredUsers.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            {isAdmin
              ? users.length === 0
                ? 'No staff accounts loaded yet. Click "Add New User" to create your first officer account.'
                : 'No officer accounts match your current search or filter.'
              : 'Only System Administrators can view and manage the complete user directory.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Officer & Credentials</th>
                  <th className="py-3 px-4">Position & Role</th>
                  <th className="py-3 px-4">Contact & DOB</th>
                  <th className="py-3 px-4">Assigned Rules</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Governance Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filteredUsers.map((u) => {
                  const isSelf = u.uid === profile?.uid;
                  const effective = getEffectivePermissions(u);
                  const viewCount = MODULE_RULE_DEFINITIONS.filter((m) =>
                    (effective[m.key] ?? []).includes('view')
                  ).length;
                  const isCustom = hasCustomRuleOverrides(u.role, u.customPermissions);

                  return (
                    <tr key={u.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#0b1f44] to-blue-700 text-white text-xs font-bold flex items-center justify-center shrink-0 shadow-2xs">
                            {getInitials(u.displayName)}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-950 dark:text-slate-100 flex items-center gap-1.5">
                              <span className="truncate">{u.displayName}</span>
                              {isSelf && (
                                <span className="text-[10px] font-semibold text-blue-700 dark:text-sky-400">
                                  (You)
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                              {u.username ? (
                                <span className="font-mono text-indigo-700 dark:text-indigo-300 mr-1.5">
                                  @{u.username}
                                </span>
                              ) : null}
                              {u.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                          {u.position || ROLE_LABELS[u.role]}
                        </div>
                        {isAdmin && !isSelf ? (
                          <select
                            disabled={savingUid === u.uid}
                            value={u.role}
                            onChange={(e) =>
                              handleRoleChange(
                                u,
                                e.target.value as UserRole,
                                e.target.value !== 'pending' ? u.active || true : false
                              )
                            }
                            className="mt-1 px-2 py-1 text-[11px] bg-white dark:bg-[#0e172a] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 rounded-md"
                          >
                            {ASSIGNABLE_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {ROLE_LABELS[u.role]}
                            {u.ministry ? ` · ${u.ministry}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        <div className="text-slate-800 dark:text-slate-200 font-medium">
                          {u.phone || '—'}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {u.dateOfBirth ? `DOB: ${u.dateOfBirth}` : `Login: ${formatTimestamp(u.lastLoginAt)}`}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                          {viewCount} / {MODULE_RULE_DEFINITIONS.length} Modules
                        </div>
                        <div
                          className={`text-[11px] font-medium mt-0.5 ${
                            isCustom
                              ? 'text-violet-700 dark:text-violet-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {isCustom ? 'Custom Rules Assigned' : 'Position Default Rules'}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusText
                          label={
                            u.active
                              ? 'Active'
                              : u.role === 'pending'
                                ? 'Pending'
                                : 'Inactive'
                          }
                          tone={u.active ? 'positive' : u.role === 'pending' ? 'warning' : 'danger'}
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isAdmin && (
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => openEditModal(u, 'profile')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-blue-800 dark:text-sky-300 bg-blue-50 dark:bg-blue-500/10 hover:bg-blue-100 dark:hover:bg-blue-500/20 border border-blue-200/70 dark:border-blue-500/25 transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(u, 'rules')}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-violet-800 dark:text-violet-300 bg-violet-50 dark:bg-violet-500/10 hover:bg-violet-100 dark:hover:bg-violet-500/20 border border-violet-200/70 dark:border-violet-500/25 transition-colors cursor-pointer"
                            >
                              <SlidersHorizontal className="w-3.5 h-3.5" />
                              Rules
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                disabled={savingUid === u.uid}
                                onClick={() => handleRoleChange(u, u.role, !u.active)}
                                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                  u.active
                                    ? 'text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15'
                                    : 'text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-500/15'
                                }`}
                              >
                                {u.active ? 'Deactivate' : 'Activate'}
                              </button>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {/* Default Role Permission Matrix Reference */}
      <SectionCard
        title="Default Position & Role Permission Matrix"
        subtitle="Baseline permissions automatically pre-loaded for each Position (customizable per user via Rules)"
        accent="navy"
        noPadding
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 font-semibold text-slate-600 dark:text-slate-300">
                <th className="py-3 px-4">Module</th>
                {(['admin', 'presiding_elder', 'local_secretary', 'finance_secretary', 'ministry_leader', 'viewer'] as UserRole[]).map((r) => (
                  <th key={r} className="py-3 px-3">
                    {ROLE_LABELS[r]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {MODULE_RULE_DEFINITIONS.map((mod) => (
                <tr key={mod.key} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                  <td className="py-2.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                    {mod.label}
                  </td>
                  {(['admin', 'presiding_elder', 'local_secretary', 'finance_secretary', 'ministry_leader', 'viewer'] as UserRole[]).map((r) => {
                    const actions = PERMISSION_MATRIX[r][mod.key] ?? [];
                    return (
                      <td key={r} className="py-2.5 px-3 text-slate-600 dark:text-slate-300">
                        {actions.length === 0 ? '—' : actions.map((a) => ACTION_LABELS[a]).join(', ')}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {/* Role Reference Cards */}
      <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {(['presiding_elder', 'local_secretary', 'finance_secretary', 'admin', 'ministry_leader', 'viewer', 'member'] as UserRole[]).map((r, idx) => {
          const bars = [
            'from-blue-700 to-indigo-500',
            'from-teal-600 to-cyan-500',
            'from-emerald-600 to-teal-500',
            'from-rose-600 to-red-500',
            'from-violet-600 to-indigo-500',
            'from-slate-600 to-slate-400',
            'from-amber-500 to-orange-500',
          ];
          return (
            <StaggerItem key={r} className="surface-card surface-card-hover overflow-hidden">
              <div className={`h-1 w-full bg-gradient-to-r ${bars[idx % bars.length]}`} />
              <div className="p-5">
                <div className="text-sm font-bold text-slate-950 dark:text-slate-100">{ROLE_LABELS[r]}</div>
                <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{ROLE_DESCRIPTIONS[r]}</p>
              </div>
            </StaggerItem>
          );
        })}
      </StaggerGrid>

      {/* Add New User / Edit User & Assign Rules Modal */}
      <Modal
        open={modalOpen}
        onClose={() => !submitting && setModalOpen(false)}
        title={editingUser ? `Edit Officer & User Rules — ${editingUser.displayName}` : 'Add New User & Assign Rules'}
        subtitle={
          editingUser
            ? 'Update officer profile, position, Active/Inactive status, and individual module rules'
            : 'Create an authorized church officer account with credentials, position, and per-user rules'
        }
        maxWidth="max-w-5xl"
        noPadding
      >
        <form onSubmit={handleSubmitModal} className="flex flex-col">
          {/* Top Navigation Tabs inside Modal */}
          <div className="px-6 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl p-1 bg-slate-200/75 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700/70">
              <button
                type="button"
                onClick={() => setModalTab('profile')}
                className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  modalTab === 'profile'
                    ? 'bg-white dark:bg-slate-900 text-blue-900 dark:text-sky-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <User className="w-3.5 h-3.5" />
                1. User Information & Credentials
              </button>
              <button
                type="button"
                onClick={() => setModalTab('rules')}
                className={`inline-flex items-center gap-2 px-4 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  modalTab === 'rules'
                    ? 'bg-white dark:bg-slate-900 text-violet-900 dark:text-violet-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                2. Assign User Rules ({currentEnabledModuleCount}/{MODULE_RULE_DEFINITIONS.length})
              </button>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                Position: <span className="text-blue-800 dark:text-sky-300">{form.position}</span>
              </span>
              <span className="text-slate-300 dark:text-slate-700">|</span>
              <span
                className={`font-semibold ${
                  form.active
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {form.active ? 'Active' : 'Inactive'}
              </span>
            </div>
          </div>

          <div className="p-6 space-y-6">
            {cleanModalError && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-500/35 bg-rose-50 dark:bg-rose-950/45 p-4 text-xs text-rose-950 dark:text-rose-100 space-y-2">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                  <div className="font-medium leading-relaxed">{cleanModalError}</div>
                </div>
                {isEmailProviderError && (
                  <div className="pl-6 text-[11px] text-rose-800 dark:text-rose-200/90 space-y-1">
                    <div className="font-semibold">Quick Supabase Auth Setup (1 minute):</div>
                    <div>1. Open your project in Supabase Dashboard &rarr; Authentication &rarr; Providers.</div>
                    <div>2. Click &ldquo;Email&rdquo;, ensure Email Provider &amp; Sign-ups are enabled, and Save.</div>
                    <div>3. Return here and click &ldquo;Create Officer Account&rdquo; again.</div>
                  </div>
                )}
              </div>
            )}

            {modalTab === 'profile' ? (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Left Column: User Information */}
                <div className="lg:col-span-7 space-y-5">
                  <div className="rounded-2xl border border-blue-200/80 dark:border-blue-500/25 bg-gradient-to-br from-blue-50/60 via-white to-white dark:from-blue-950/30 dark:via-slate-900/90 dark:to-slate-900/80 p-5 space-y-4">
                    <div className="flex items-center gap-2.5 pb-3 border-b border-blue-100 dark:border-blue-900/50">
                      <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center shadow-2xs">
                        <User className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                          User Information
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Personal details and assembly leadership position
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="sm:col-span-2">
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <User className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          Full Name <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={form.displayName}
                          onChange={(e) => {
                            const val = e.target.value;
                            setForm((prev) => ({
                              ...prev,
                              displayName: val,
                              username: usernameTouched ? prev.username : suggestUsername(val),
                            }));
                          }}
                          placeholder="e.g., Elder Samuel Kwame Mensah"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          Date of Birth
                        </label>
                        <DatePicker
                          value={form.dateOfBirth}
                          onChange={(val) => setForm((prev) => ({ ...prev, dateOfBirth: val }))}
                          placeholder="Select date of birth"
                        />
                      </div>

                      <div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                          Phone Number <span className="text-rose-500">*</span>
                        </label>
                        <input
                          type="tel"
                          required
                          value={form.phone}
                          onChange={(e) => setForm((prev) => ({ ...prev, phone: e.target.value }))}
                          placeholder="+233 24 000 0000"
                          className={inputClass}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <Briefcase className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          Position <span className="text-rose-500">*</span>
                        </label>
                        <select
                          required
                          value={form.position}
                          onChange={(e) => handlePositionChange(e.target.value)}
                          className={inputClass}
                        >
                          <optgroup label="Primary Assembly Positions">
                            {PRIMARY_POSITIONS.map((opt) => (
                              <option key={opt.position} value={opt.position}>
                                {opt.position}
                              </option>
                            ))}
                          </optgroup>
                          <optgroup label="Other Governance & Ministry Roles">
                            {OTHER_POSITIONS.map((opt) => (
                              <option key={opt.position} value={opt.position}>
                                {opt.position}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                          {POSITION_OPTIONS.find((p) => p.position === form.position)?.description}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Additional Officer Information */}
                  <div className="rounded-2xl border border-teal-200/80 dark:border-teal-500/25 bg-gradient-to-br from-teal-50/50 via-white to-white dark:from-teal-950/25 dark:via-slate-900/90 dark:to-slate-900/80 p-5 space-y-4">
                    <div className="flex items-center gap-2.5 pb-3 border-b border-teal-100 dark:border-teal-900/50">
                      <div className="w-8 h-8 rounded-lg bg-teal-600 text-white flex items-center justify-center shadow-2xs">
                        <Award className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                          Additional Officer Information
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Ministry assignment, shepherding cell, gender, and contact address
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <Users className="w-3.5 h-3.5 text-teal-600 dark:text-teal-400" />
                          Gender
                        </label>
                        <select
                          value={form.gender}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, gender: e.target.value as Gender | '' }))
                          }
                          className={inputClass}
                        >
                          <option value="">Select gender</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                        </select>
                      </div>

                      <div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <Award className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          Officer Title / Rank
                        </label>
                        <input
                          type="text"
                          value={form.officerTitle}
                          onChange={(e) => setForm((prev) => ({ ...prev, officerTitle: e.target.value }))}
                          placeholder="e.g., Elder, Deacon, Deaconess"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <Building2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          Ministry / Department
                        </label>
                        <select
                          value={form.ministry}
                          onChange={(e) => setForm((prev) => ({ ...prev, ministry: e.target.value }))}
                          className={inputClass}
                        >
                          <option value="">General Assembly</option>
                          {ministries.map((m) => (
                            <option key={m} value={m}>
                              {m}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <HeartHandshake className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                          Shepherding Group
                        </label>
                        <select
                          value={form.shepherdingGroup}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, shepherdingGroup: e.target.value }))
                          }
                          className={inputClass}
                        >
                          <option value="">Not assigned</option>
                          {shepherdingGroups.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="sm:col-span-2">
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <MapPin className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
                          Residential Address
                        </label>
                        <input
                          type="text"
                          value={form.residentialAddress}
                          onChange={(e) =>
                            setForm((prev) => ({ ...prev, residentialAddress: e.target.value }))
                          }
                          placeholder="House No., Street Name, Suburb"
                          className={inputClass}
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <FileText className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
                          Administrative Notes
                        </label>
                        <textarea
                          rows={2}
                          value={form.notes}
                          onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
                          placeholder="Optional remarks about appointment term, duties, or handover..."
                          className={inputClass}
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Right Column: Login Credentials, Status & Rules Preview */}
                <div className="lg:col-span-5 space-y-5">
                  <div className="rounded-2xl border border-indigo-200/80 dark:border-indigo-500/25 bg-gradient-to-br from-indigo-50/65 via-white to-white dark:from-indigo-950/35 dark:via-slate-900/90 dark:to-slate-900/80 p-5 space-y-4">
                    <div className="flex items-center gap-2.5 pb-3 border-b border-indigo-100 dark:border-indigo-900/50">
                      <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shadow-2xs">
                        <Lock className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                          Account Credentials & Status
                        </h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          Sign-in identity and activation controls
                        </p>
                      </div>
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                        <Mail className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        Email Address <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="email"
                        required
                        disabled={Boolean(editingUser)}
                        value={form.email}
                        onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                        placeholder="officer@copzion.org"
                        className={`${inputClass} ${editingUser ? 'opacity-70 cursor-not-allowed' : ''}`}
                      />
                      {editingUser && (
                        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                          Login email is tied to Supabase Authentication and cannot be changed here.
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                        <AtSign className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        User Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={form.username}
                        onChange={(e) => {
                          setUsernameTouched(true);
                          setForm((prev) => ({ ...prev, username: e.target.value }));
                        }}
                        placeholder="e.g., elder.mensah"
                        className={inputClass}
                      />
                    </div>

                    {!editingUser ? (
                      <div>
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                            <KeyRound className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                            Password <span className="text-rose-500">*</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              setForm((prev) => ({ ...prev, password: generateStrongPassword() }));
                              setShowPassword(true);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            Generate Strong
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={form.password}
                            onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                            placeholder="Minimum 8 characters"
                            className={`${inputClass} pr-16 font-mono text-xs`}
                          />
                          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                            {form.password && (
                              <button
                                type="button"
                                onClick={handleCopyPassword}
                                title="Copy password"
                                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              >
                                {copiedPassword ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                            </button>
                          </div>
                        </div>
                        <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          Stored securely by Supabase Authentication only — never saved in database tables.
                        </p>
                      </div>
                    ) : editingUser.uid === profile?.uid ? (
                      <div className="rounded-xl border border-indigo-200/90 dark:border-indigo-500/30 bg-white/90 dark:bg-slate-900/75 p-4 space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
                            <KeyRound className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                            <span>
                              {adminHasPassword
                                ? 'Update Administrator Password'
                                : 'Create Administrator Password'}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const pwd = generateStrongPassword();
                              setForm((prev) => ({ ...prev, password: pwd, confirmPassword: pwd }));
                              setShowPassword(true);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:underline cursor-pointer"
                          >
                            <Sparkles className="w-3 h-3" />
                            Generate Strong
                          </button>
                        </div>

                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          {adminHasPassword
                            ? 'Email & Password sign-in is active for your Administrator account. Enter a new password below to update it.'
                            : 'Create a password for your Administrator account so you can sign in with Email & Password in addition to Google.'}
                        </p>

                        {passwordNotice && (
                          <div className="rounded-lg border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{passwordNotice}</span>
                          </div>
                        )}

                        {adminHasPassword && !adminHasGoogle && (
                          <div>
                            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                              Current Password
                            </label>
                            <input
                              type={showPassword ? 'text' : 'password'}
                              autoComplete="current-password"
                              value={form.currentPassword}
                              onChange={(e) =>
                                setForm((prev) => ({ ...prev, currentPassword: e.target.value }))
                              }
                              placeholder="Enter current password"
                              className={`${inputClass} font-mono text-xs`}
                            />
                          </div>
                        )}

                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                            {adminHasPassword ? 'New Password' : 'Create Password'}
                          </label>
                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              minLength={8}
                              autoComplete="new-password"
                              value={form.password}
                              onChange={(e) => setForm((prev) => ({ ...prev, password: e.target.value }))}
                              placeholder="Minimum 8 characters"
                              className={`${inputClass} pr-16 font-mono text-xs`}
                            />
                            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                              {form.password && (
                                <button
                                  type="button"
                                  onClick={handleCopyPassword}
                                  title="Copy password"
                                  className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                                >
                                  {copiedPassword ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setShowPassword((v) => !v)}
                                aria-label={showPassword ? 'Hide password' : 'Show password'}
                                className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                              >
                                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                              </button>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1 block">
                            Confirm Password
                          </label>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            minLength={8}
                            autoComplete="new-password"
                            value={form.confirmPassword}
                            onChange={(e) =>
                              setForm((prev) => ({ ...prev, confirmPassword: e.target.value }))
                            }
                            placeholder="Re-enter password"
                            className={`${inputClass} font-mono text-xs`}
                          />
                        </div>

                        <button
                          type="button"
                          disabled={savingPasswordOnly || !form.password || !form.confirmPassword}
                          onClick={handleSaveAdminPasswordOnly}
                          className={`w-full py-2 ${secondaryBtnClass} justify-center text-indigo-800 dark:text-indigo-200 border-indigo-200 dark:border-indigo-500/40`}
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                          {savingPasswordOnly
                            ? 'Saving Password...'
                            : adminHasPassword
                              ? 'Update Administrator Password'
                              : 'Create Administrator Password'}
                        </button>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-white/80 dark:bg-slate-900/60 p-3.5 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-100">
                          <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                          <span>Password Reset</span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                          Send a secure Supabase password setup / reset email directly to{' '}
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {editingUser.email}
                          </span>
                          .
                        </p>
                        {passwordNotice && (
                          <div className="rounded-lg border border-emerald-200 dark:border-emerald-500/35 bg-emerald-50 dark:bg-emerald-950/40 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            <span>{passwordNotice}</span>
                          </div>
                        )}
                        <button
                          type="button"
                          disabled={sendingReset}
                          onClick={() => handleSendOfficerReset(editingUser.email)}
                          className={`w-full py-2 ${secondaryBtnClass} justify-center`}
                        >
                          <Mail className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                          {sendingReset ? 'Sending Reset Email...' : 'Send Password Reset Email'}
                        </button>
                      </div>
                    )}

                    {/* Active / Inactive Toggle */}
                    <div className="pt-2">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-2">
                        <Shield className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Account Status
                      </label>
                      <div className="grid grid-cols-2 gap-2.5">
                        <button
                          type="button"
                          onClick={() => setForm((prev) => ({ ...prev, active: true }))}
                          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                            form.active
                              ? 'bg-emerald-50 dark:bg-emerald-500/20 border-emerald-400 dark:border-emerald-500/60 text-emerald-800 dark:text-emerald-300 shadow-2xs'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          Active
                        </button>
                        <button
                          type="button"
                          disabled={editingUser?.uid === profile?.uid}
                          onClick={() => setForm((prev) => ({ ...prev, active: false }))}
                          className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            !form.active
                              ? 'bg-rose-50 dark:bg-rose-500/20 border-rose-400 dark:border-rose-500/60 text-rose-800 dark:text-rose-300 shadow-2xs'
                              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          <Ban className="w-4 h-4" />
                          Inactive
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Quick Summary Card linking directly to User Rules Tab */}
                  <div className="rounded-2xl border border-violet-200/80 dark:border-violet-500/25 bg-gradient-to-br from-violet-50/65 via-white to-white dark:from-violet-950/30 dark:via-slate-900/90 dark:to-slate-900/80 p-5 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-violet-600 text-white flex items-center justify-center shadow-2xs">
                          <SlidersHorizontal className="w-4 h-4" />
                        </div>
                        <div>
                          <div className="text-sm font-bold text-slate-950 dark:text-slate-50">
                            Assigned User Rules
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {currentFormHasCustomRules ? 'Customized per-user rules' : `Default ${form.position} rules`}
                          </div>
                        </div>
                      </div>
                      <span className="text-xs font-bold tabular-nums text-violet-800 dark:text-violet-300">
                        {currentEnabledModuleCount} / {MODULE_RULE_DEFINITIONS.length}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Fine-tune exactly which modules and actions (View, Create, Edit, Approve, Export, Print) this officer can perform.
                    </p>
                    <button
                      type="button"
                      onClick={() => setModalTab('rules')}
                      className="w-full inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white transition-colors cursor-pointer shadow-xs"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Configure Per-User Rules Matrix
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Tab 2: Assign User Rules Matrix */
              <div className="space-y-4">
                <div className="rounded-2xl border border-violet-200/80 dark:border-violet-500/25 bg-violet-50/55 dark:bg-violet-950/25 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <SlidersHorizontal className="w-4 h-4 text-violet-700 dark:text-violet-400" />
                      <h3 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                        Per-User Access Rules — {form.displayName || 'New Officer'} ({form.position})
                      </h3>
                    </div>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                      {currentEnabledModuleCount} of {MODULE_RULE_DEFINITIONS.length} modules enabled ·{' '}
                      <span className="font-semibold text-violet-800 dark:text-violet-300">
                        {currentFormHasCustomRules ? 'Custom Rules Active' : 'Matching Position Defaults'}
                      </span>
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => applyPresetRules('defaults')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Position Defaults
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetRules('view_only')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      View Only All
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetRules('full')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-violet-600 hover:bg-violet-700 text-white cursor-pointer"
                    >
                      Grant All
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPresetRules('clear')}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/15 cursor-pointer"
                    >
                      Clear All
                    </button>
                  </div>
                </div>

                <div className="space-y-4">
                  {ruleSections.map((sectionName) => {
                    const sectionMods = MODULE_RULE_DEFINITIONS.filter((m) => m.section === sectionName);
                    return (
                      <div
                        key={sectionName}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-white dark:bg-slate-900/70"
                      >
                        <div className="px-4 py-2 bg-slate-100/90 dark:bg-slate-800/80 border-b border-slate-200 dark:border-slate-700/80 text-[11px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                          {sectionName} Modules
                        </div>
                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80">
                          {sectionMods.map((mod) => {
                            const selected = form.rules[mod.key] ?? [];
                            const allChecked = mod.availableActions.every((a) => selected.includes(a));
                            return (
                              <div
                                key={mod.key}
                                className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/35"
                              >
                                <div className="flex items-center gap-3 min-w-[210px]">
                                  <button
                                    type="button"
                                    onClick={() => toggleAllModuleActions(mod.key, mod.availableActions)}
                                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-md border transition-colors cursor-pointer ${
                                      allChecked
                                        ? 'bg-blue-600 text-white border-blue-600'
                                        : selected.length > 0
                                          ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-sky-300 border-blue-300 dark:border-blue-500/40'
                                          : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                    }`}
                                  >
                                    {allChecked ? 'All' : selected.length > 0 ? `${selected.length}` : 'Off'}
                                  </button>
                                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {mod.label}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {mod.availableActions.map((act) => {
                                    const activeAct = selected.includes(act);
                                    return (
                                      <button
                                        key={act}
                                        type="button"
                                        onClick={() => toggleRuleAction(mod.key, act)}
                                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                                          activeAct
                                            ? act === 'approve'
                                              ? 'bg-amber-100 dark:bg-amber-500/20 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-500/40'
                                              : act === 'view'
                                                ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-900 dark:text-emerald-300 border-emerald-300 dark:border-emerald-500/40'
                                                : 'bg-blue-100 dark:bg-blue-500/20 text-blue-900 dark:text-sky-300 border-blue-300 dark:border-blue-500/40'
                                            : 'bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                                        }`}
                                      >
                                        <span
                                          className={`w-3 h-3 rounded-xs flex items-center justify-center border ${
                                            activeAct
                                              ? 'bg-current border-current'
                                              : 'border-slate-300 dark:border-slate-600'
                                          }`}
                                        >
                                          {activeAct && <Check className="w-2.5 h-2.5 text-white dark:text-slate-950 stroke-[3]" />}
                                        </span>
                                        {ACTION_LABELS[act]}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Sticky Modal Footer */}
          <div className="px-6 py-4 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-slate-500 dark:text-slate-400">
              {modalTab === 'profile' ? (
                <button
                  type="button"
                  onClick={() => setModalTab('rules')}
                  className="font-semibold text-violet-700 dark:text-violet-400 hover:underline cursor-pointer"
                >
                  Next: Review & customize user rules &rarr;
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setModalTab('profile')}
                  className="font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  &larr; Back to User Information
                </button>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
              <button type="submit" disabled={submitting} className={primaryBtnClass}>
                {editingUser ? <Save className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
                {submitting
                  ? editingUser
                    ? 'Saving Changes...'
                    : 'Creating Account...'
                  : editingUser
                    ? 'Save User & Rules'
                    : 'Create Officer Account'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ReportsView() {
  const { profile } = useAuth();
  const {
    members,
    converts,
    visitors,
    childrenList,
    baptisms,
    attendanceSessions,
    transactions,
    paymentVouchers,
    assets,
  } = useData();
  const [banner, setBanner] = useState<string | null>(null);

  const canFinance = hasPermission(profile, 'finance', 'view');
  const canChildren = hasPermission(profile, 'children', 'view');

  const logAndNotify = async (reportName: string, count: number) => {
    if (profile) {
      await logAuditEvent({
        actorUid: profile.uid,
        actorEmail: profile.email,
        actorRole: profile.role,
        action: 'EXPORT_REPORT',
        module: 'Reports',
        summary: `Exported ${reportName} (${count} rows)`,
      });
    }
    setBanner(`Exported ${reportName} (${count} records) and recorded event in audit logs.`);
  };

  const reportCards = [
    {
      title: 'Membership & Leadership Directory',
      desc: `${members.filter((m) => !m.archived).length} adult records including officer classifications, baptism, and status flags.`,
      onExcel: async () => {
        const rows = members.filter((m) => !m.archived).map((m) => ({
          MembershipNo: m.membershipNumber,
          FullName: m.fullName,
          Gender: m.gender,
          DOB: m.dateOfBirth || '',
          Phone: m.primaryPhone,
          OfficerClass: m.officerClass,
          ShepherdingGroup: m.shepherdingGroup || '',
          Status: m.membershipStatus,
          Suspended: m.isSuspended ? 'Yes' : 'No',
          WaterBaptised: m.waterBaptised ? 'Yes' : 'No',
        }));
        exportToExcel(rows, `cop-zion-membership-report-${todayIsoDate()}.xlsx`, 'Membership');
        await logAndNotify('Membership Excel Report', rows.length);
      },
      onCsv: async () => {
        const rows = members.filter((m) => !m.archived).map((m) => ({
          MembershipNo: m.membershipNumber,
          FullName: m.fullName,
          Phone: m.primaryPhone,
          OfficerClass: m.officerClass,
          Status: m.membershipStatus,
        }));
        exportToCsv(rows, `cop-zion-membership-report-${todayIsoDate()}.csv`);
        await logAndNotify('Membership CSV Report', rows.length);
      },
    },
    {
      title: 'Attendance Sessions Report',
      desc: `${attendanceSessions.length} service sessions across Sunday, midweek, and special programmes.`,
      onExcel: async () => {
        const rows = attendanceSessions.map((s) => ({
          Date: s.sessionDate,
          Title: s.title,
          Category: s.serviceCategory,
          PresentCount: s.presentCount,
          Status: s.status,
        }));
        exportToExcel(rows, `cop-zion-attendance-report-${todayIsoDate()}.xlsx`, 'Attendance');
        await logAndNotify('Attendance Report', rows.length);
      },
      onCsv: async () => {
        const rows = attendanceSessions.map((s) => ({
          Date: s.sessionDate,
          Title: s.title,
          Category: s.serviceCategory,
          PresentCount: s.presentCount,
        }));
        exportToCsv(rows, `cop-zion-attendance-report-${todayIsoDate()}.csv`);
        await logAndNotify('Attendance CSV Report', rows.length);
      },
    },
    {
      title: 'New Converts & Visitors Follow-up',
      desc: `${converts.length} new converts and ${visitors.length} visitors with conversion linkage status.`,
      onExcel: async () => {
        const rows = [
          ...converts.map((c) => ({
            Type: 'New Convert',
            Name: c.fullName,
            Phone: c.phone,
            Date: c.conversionDate,
            Leader: c.followUpLeader || '',
            Status: c.status,
          })),
          ...visitors.map((v) => ({
            Type: 'Visitor',
            Name: v.fullName,
            Phone: v.phone,
            Date: v.firstVisitDate,
            Leader: v.followUpLeader || '',
            Status: v.followUpStatus,
          })),
        ];
        exportToExcel(rows, `cop-zion-evangelism-report-${todayIsoDate()}.xlsx`, 'Converts & Visitors');
        await logAndNotify('Converts & Visitors Report', rows.length);
      },
      onCsv: async () => {
        const rows = converts.map((c) => ({
          Name: c.fullName,
          Phone: c.phone,
          ConversionDate: c.conversionDate,
          Status: c.status,
        }));
        exportToCsv(rows, `cop-zion-converts-${todayIsoDate()}.csv`);
        await logAndNotify('New Converts CSV', rows.length);
      },
    },
    {
      title: 'Water Baptism Register',
      desc: `${baptisms.length} baptism candidates and certified baptised members.`,
      onExcel: async () => {
        const rows = baptisms.map((b) => ({
          CertificateNo: b.certificateNumber || 'Pending',
          Candidate: b.candidateName,
          Date: b.baptismDate,
          Venue: b.venue,
          Minister: b.officiatingMinister,
          Status: b.status,
        }));
        exportToExcel(rows, `cop-zion-baptisms-${todayIsoDate()}.xlsx`, 'Water Baptism');
        await logAndNotify('Water Baptism Register', rows.length);
      },
      onCsv: async () => {
        const rows = baptisms.map((b) => ({
          CertificateNo: b.certificateNumber || '',
          Candidate: b.candidateName,
          Date: b.baptismDate,
          Status: b.status,
        }));
        exportToCsv(rows, `cop-zion-baptisms-${todayIsoDate()}.csv`);
        await logAndNotify('Water Baptism CSV', rows.length);
      },
    },
    ...(canChildren
      ? [
          {
            title: 'Children Ministry Register (Restricted)',
            desc: `${childrenList.filter((c) => !c.archived).length} child profiles across Nursery, Beginners, and Juniors.`,
            onExcel: async () => {
              const rows = childrenList.filter((c) => !c.archived).map((c) => ({
                ChildName: c.fullName,
                DOB: c.dateOfBirth,
                Gender: c.gender,
                Department: c.classDepartment,
                Guardian: c.guardianName,
                GuardianPhone: c.guardianPhone,
                AttendanceCount: c.attendanceCount,
              }));
              exportToExcel(rows, `cop-zion-children-${todayIsoDate()}.xlsx`, 'Children');
              await logAndNotify('Children Ministry Report', rows.length);
            },
            onCsv: async () => {
              const rows = childrenList.filter((c) => !c.archived).map((c) => ({
                ChildName: c.fullName,
                Department: c.classDepartment,
                Guardian: c.guardianName,
                GuardianPhone: c.guardianPhone,
              }));
              exportToCsv(rows, `cop-zion-children-${todayIsoDate()}.csv`);
              await logAndNotify('Children CSV Report', rows.length);
            },
          },
        ]
      : []),
    ...(canFinance
      ? [
          {
            title: 'Financial Income & Expenditure Report',
            desc: `${transactions.length} receipts and ${paymentVouchers.length} payment vouchers reconciled to the double-entry ledger.`,
            onExcel: async () => {
              const rows = [
                ...transactions.map((t) => ({
                  Type: 'Income Receipt',
                  Ref: t.receiptNumber,
                  Date: t.transactionDate,
                  Category: t.category,
                  Amount: t.amount,
                  Status: t.status,
                })),
                ...paymentVouchers.map((v) => ({
                  Type: 'Payment Voucher',
                  Ref: v.voucherNumber,
                  Date: v.voucherDate,
                  Category: v.payeeName,
                  Amount: -v.amount,
                  Status: v.status,
                })),
              ];
              exportToExcel(rows, `cop-zion-finance-report-${todayIsoDate()}.xlsx`, 'Finance');
              await logAndNotify('Financial Report', rows.length);
            },
            onCsv: async () => {
              const rows = transactions.map((t) => ({
                Receipt: t.receiptNumber,
                Date: t.transactionDate,
                Category: t.category,
                Amount: t.amount,
                Status: t.status,
              }));
              exportToCsv(rows, `cop-zion-income-${todayIsoDate()}.csv`);
              await logAndNotify('Income CSV Report', rows.length);
            },
          },
        ]
      : []),
    {
      title: 'Assets & Equipment Valuation Register',
      desc: `${assets.filter((a) => !a.archived).length} church assets with purchase cost and depreciated book value.`,
      onExcel: async () => {
        const rows = assets.filter((a) => !a.archived).map((a) => ({
          AssetCode: a.assetCode,
          Name: a.name,
          Category: a.category,
          PurchaseDate: a.purchaseDate,
          PurchaseValue: a.purchaseValue,
          CurrentBookValue: calculateAssetBookValue(a).bookValue,
          Location: a.location,
          Condition: a.condition,
        }));
        exportToExcel(rows, `cop-zion-assets-${todayIsoDate()}.xlsx`, 'Assets');
        await logAndNotify('Asset Valuation Register', rows.length);
      },
      onCsv: async () => {
        const rows = assets.filter((a) => !a.archived).map((a) => ({
          AssetCode: a.assetCode,
          Name: a.name,
          Location: a.location,
          Condition: a.condition,
        }));
        exportToCsv(rows, `cop-zion-assets-${todayIsoDate()}.csv`);
        await logAndNotify('Assets CSV', rows.length);
      },
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        accent="cobalt"
        icon={<FileBarChart2 className="w-5 h-5" />}
        title="Reports & Audited Exports"
        description="Permission-aware assembly exports in Excel, CSV, Google Contacts, vCard (.vcf), and print-ready PDF."
        actions={
          <>
            <button
              type="button"
              onClick={async () => {
                const active = members.filter((m) => !m.archived);
                exportMembersToGoogleContactsCsv(active);
                await logAndNotify('Google Contacts Export', active.length);
              }}
              className={secondaryBtnClass}
            >
              <Contact className="w-4 h-4 text-blue-700 dark:text-blue-400" />
              Google Contacts CSV
            </button>
            <button
              type="button"
              onClick={async () => {
                const active = members.filter((m) => !m.archived);
                exportMembersToVcf(active);
                await logAndNotify('vCard (.vcf) Contacts Export', active.length);
              }}
              className={secondaryBtnClass}
            >
              <Download className="w-4 h-4 text-teal-700 dark:text-teal-400" />
              vCard (.vcf)
            </button>
            <button type="button" onClick={() => window.print()} className={primaryBtnClass}>
              <Printer className="w-4 h-4" />
              Print / Save PDF
            </button>
          </>
        }
      />

      {banner && <Banner type="success" message={banner} onDismiss={() => setBanner(null)} />}

      <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {reportCards.map((card, idx) => {
          const bars = [
            'from-blue-700 to-indigo-500',
            'from-indigo-600 to-violet-500',
            'from-teal-600 to-cyan-500',
            'from-sky-600 to-blue-500',
            'from-violet-600 to-purple-500',
            'from-emerald-600 to-teal-500',
            'from-amber-600 to-orange-500',
          ];
          return (
            <StaggerItem
              key={card.title}
              className="surface-card surface-card-hover overflow-hidden flex flex-col justify-between"
            >
              <div>
                <div className={`h-1 w-full bg-gradient-to-r ${bars[idx % bars.length]}`} />
                <div className="p-5">
                  <h2 className="text-base font-bold text-slate-950 dark:text-slate-100">{card.title}</h2>
                  <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{card.desc}</p>
                </div>
              </div>
              <div className="px-5 py-3.5 bg-slate-50/80 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800 flex items-center gap-2.5">
                <button type="button" onClick={card.onExcel} className={secondaryBtnClass}>
                  <FileSpreadsheet className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  Excel (.xlsx)
                </button>
                <button type="button" onClick={card.onCsv} className={secondaryBtnClass}>
                  <Download className="w-4 h-4 text-blue-700 dark:text-blue-400" />
                  CSV
                </button>
              </div>
            </StaggerItem>
          );
        })}
      </StaggerGrid>
    </div>
  );
}

export function SettingsAuditView() {
  const { profile, settings } = useAuth();
  const { auditLogs } = useData();
  const isAdmin = profile?.role === 'admin';
  const canViewAudit = profile?.role === 'admin' || profile?.role === 'presiding_elder';

  const [tab, setTab] = useState<'profile' | 'audit'>('profile');
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [form, setForm] = useState({
    churchName: settings?.churchName || 'The Church of Pentecost — Zion Assembly',
    district: settings?.district || 'Zion Central District',
    area: settings?.area || 'Accra West Area',
    address: settings?.address || '',
    gpsAddress: settings?.gpsAddress || '',
    phone: settings?.phone || '',
    email: settings?.email || '',
    currency: settings?.currency || 'GHS',
    smsSenderId: settings?.smsSenderId || 'COP-ZION',
    smsCostPerUnit: String(settings?.smsCostPerUnit ?? 0.05),
    voucherApprovalThreshold: String(settings?.voucherApprovalThreshold ?? 500),
    shepherdingGroupsText: (settings?.shepherdingGroups || []).join('\n'),
    ministriesText: (settings?.ministries || []).join('\n'),
    serviceCategoriesText: (settings?.serviceCategories || []).join('\n'),
  });

  useEffect(() => {
    if (!settings) return;
    setForm({
      churchName: settings.churchName || '',
      district: settings.district || '',
      area: settings.area || '',
      address: settings.address || '',
      gpsAddress: settings.gpsAddress || '',
      phone: settings.phone || '',
      email: settings.email || '',
      currency: settings.currency || 'GHS',
      smsSenderId: settings.smsSenderId || 'COP-ZION',
      smsCostPerUnit: String(settings.smsCostPerUnit ?? 0.05),
      voucherApprovalThreshold: String(settings.voucherApprovalThreshold ?? 500),
      shepherdingGroupsText: (settings.shepherdingGroups || []).join('\n'),
      ministriesText: (settings.ministries || []).join('\n'),
      serviceCategoriesText: (settings.serviceCategories || []).join('\n'),
    });
  }, [settings]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !isAdmin) return;
    setSaving(true);
    setBanner(null);
    try {
      await saveChurchSettings(
        {
          churchName: form.churchName,
          district: form.district,
          area: form.area,
          address: form.address,
          gpsAddress: form.gpsAddress,
          phone: form.phone,
          email: form.email,
          currency: form.currency,
          smsSenderId: form.smsSenderId,
          smsCostPerUnit: Number(form.smsCostPerUnit) || 0.05,
          voucherApprovalThreshold: Number(form.voucherApprovalThreshold) || 500,
          shepherdingGroups: form.shepherdingGroupsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          ministries: form.ministriesText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          serviceCategories: form.serviceCategoriesText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        },
        profile
      );
      setBanner({ type: 'success', message: 'Church assembly settings saved successfully.' });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Unable to update settings.' });
    } finally {
      setSaving(false);
    }
  };

  const sortedAudit = [...auditLogs].sort(
    (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
  );

  return (
    <div className="space-y-6">
      <PageHeader
        accent="navy"
        icon={<Settings className="w-5 h-5" />}
        title="Settings & Immutable Audit Logs"
        description="Assembly identity, district structure, shepherding groups, and tamper-resistant activity audit history."
      />

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      <div className="flex items-center gap-1 p-1 bg-white/90 dark:bg-[#111c33]/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 rounded-xl shadow-2xs w-fit">
        <button
          type="button"
          onClick={() => setTab('profile')}
          className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
            tab === 'profile'
              ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
          }`}
        >
          Church Configuration
        </button>
        {canViewAudit && (
          <button
            type="button"
            onClick={() => setTab('audit')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              tab === 'audit'
                ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
            }`}
          >
            Audit Trail ({auditLogs.length})
          </button>
        )}
      </div>

      {tab === 'profile' && (
        <form
          onSubmit={handleSaveSettings}
          className="surface-card p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Assembly / Church Name</label>
              <input
                disabled={!isAdmin}
                value={form.churchName}
                onChange={(e) => setForm({ ...form, churchName: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Currency</label>
              <input
                disabled={!isAdmin}
                value={form.currency}
                onChange={(e) => setForm({ ...form, currency: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>District</label>
              <input
                disabled={!isAdmin}
                value={form.district}
                onChange={(e) => setForm({ ...form, district: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Area</label>
              <input
                disabled={!isAdmin}
                value={form.area}
                onChange={(e) => setForm({ ...form, area: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>GPS Address</label>
              <input
                disabled={!isAdmin}
                value={form.gpsAddress}
                onChange={(e) => setForm({ ...form, gpsAddress: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Official Phone</label>
              <input
                disabled={!isAdmin}
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Official Email</label>
              <input
                disabled={!isAdmin}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>SMS Sender ID</label>
              <input
                disabled={!isAdmin}
                value={form.smsSenderId}
                onChange={(e) => setForm({ ...form, smsSenderId: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>SMS Unit Cost</label>
              <input
                type="number"
                step="0.01"
                disabled={!isAdmin}
                value={form.smsCostPerUnit}
                onChange={(e) => setForm({ ...form, smsCostPerUnit: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Multi-Signatory Threshold</label>
              <input
                type="number"
                disabled={!isAdmin}
                value={form.voucherApprovalThreshold}
                onChange={(e) => setForm({ ...form, voucherApprovalThreshold: e.target.value })}
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Street Address</label>
              <input
                disabled={!isAdmin}
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              <label className={labelClass}>Shepherding Groups (one per line)</label>
              <textarea
                rows={5}
                disabled={!isAdmin}
                value={form.shepherdingGroupsText}
                onChange={(e) => setForm({ ...form, shepherdingGroupsText: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Ministries / Accounts (one per line)</label>
              <textarea
                rows={5}
                disabled={!isAdmin}
                value={form.ministriesText}
                onChange={(e) => setForm({ ...form, ministriesText: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Service Categories (one per line)</label>
              <textarea
                rows={5}
                disabled={!isAdmin}
                value={form.serviceCategoriesText}
                onChange={(e) => setForm({ ...form, serviceCategoriesText: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>

          {isAdmin && (
            <div className="flex justify-end pt-4 border-t border-slate-200 dark:border-slate-800">
              <button type="submit" disabled={saving} className={primaryBtnClass}>
                <Save className="w-4 h-4" />
                {saving ? 'Saving...' : 'Save Configuration'}
              </button>
            </div>
          )}
        </form>
      )}

      {tab === 'audit' && canViewAudit && (
        sortedAudit.length === 0 ? (
          <EmptyState
            title="No audit entries recorded yet"
            description="All creates, edits, approvals, role assignments, financial reversals, and exports are logged here."
          />
        ) : (
          <SectionCard
            title="Append-Only Security & Activity Log"
            subtitle="Immutable via Supabase Row Level Security (update and delete denied)"
            accent="navy"
            noPadding
            action={
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-800 dark:text-blue-300">
                <History className="w-3.5 h-3.5" />
                {sortedAudit.length} events
              </span>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 font-semibold text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4">Timestamp</th>
                    <th className="py-3 px-4">Actor</th>
                    <th className="py-3 px-4">Module / Action</th>
                    <th className="py-3 px-4">Summary</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                  {sortedAudit.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors">
                      <td className="py-2.5 px-4 font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {formatTimestamp(log.createdAt)}
                      </td>
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{log.actorEmail}</div>
                        <div className="text-slate-500 dark:text-slate-400">{log.actorRole}</div>
                      </td>
                      <td className="py-2.5 px-4 whitespace-nowrap">
                        <span className="font-semibold text-blue-800 dark:text-blue-300">{log.module}</span> ·{' '}
                        <span className="font-mono text-slate-700 dark:text-slate-300">{log.action}</span>
                      </td>
                      <td className="py-2.5 px-4 text-slate-700 dark:text-slate-300">{log.summary}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </SectionCard>
        )
      )}
    </div>
  );
}
