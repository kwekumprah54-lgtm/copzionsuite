import {
  assertSupabaseConfigured,
  getSecondarySupabaseClient,
  handleSupabaseError,
  isSupabaseConfigured,
  OperationType,
  supabase,
} from '../lib/supabase';
import { changeServerAdminPassword, getAdminBearerToken } from '../lib/adminAuthClient';
import {
  DEFAULT_ASSEMBLY_ID,
  DEFAULT_CHART_OF_ACCOUNTS,
  DEFAULT_MINISTRIES,
  DEFAULT_SERVICE_CATEGORIES,
  DEFAULT_SHEPHERDING_GROUPS,
  EDUCATION_LEVELS,
  isMinistryAccountCode,
  MARITAL_STATUSES,
  MEMBERSHIP_STATUSES,
  OFFICER_CLASSES,
  RECEIPT_WEEKS,
  WEEK_TYPES,
} from '../lib/constants';
import { buildRoleGrantRuleSummary, positionToRole } from '../lib/permissions';
import { getSaveIndicatorState, withSaveLoader } from '../lib/saveIndicator';
import {
  clampStr,
  formatMemberFullName,
  formatShortMemberId,
  generateOpaqueToken,
  normalizePhone,
  todayIsoDate,
} from '../lib/utils';
import type {
  AssetMaintenance,
  AttendanceRecord,
  AttendanceSession,
  BankDeposit,
  BaptismRecord,
  BudgetAllocation,
  ChartAccount,
  ChildProfile,
  ChurchAsset,
  ChurchSettings,
  ConvertFollowUp,
  CustomPermissionsMap,
  FinanceReceiptItem,
  FinanceTransaction,
  Gender,
  IncomeCategoryOption,
  JournalLine,
  Member,
  MemberPortalProfile,
  MemberStatusHistory,
  NewConvert,
  OfficerPosition,
  PaymentMethod,
  PaymentVoucher,
  PaymentVoucherItem,
  ReceiptWeek,
  SmsCampaign,
  UserProfile,
  UserRole,
  Visitor,
  VisitorFollowUp,
  WeekType,
} from '../types';

// ------------------------------------------------------------------
// Case Conversion & Local Refresh Event Bus
// ------------------------------------------------------------------
function camelToSnake(key: string): string {
  return key.replace(/[A-Z]/g, (m) => `_${m.toLowerCase()}`);
}

function snakeToCamel(key: string): string {
  return key.replace(/_([a-z])/g, (_, ch: string) => ch.toUpperCase());
}

export function toSnakeRow(obj: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[camelToSnake(k)] = v;
    }
  }
  return out;
}

export function fromSnakeRow<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (v !== null && v !== undefined) {
      out[snakeToCamel(k)] = v;
    }
  }
  return out as T;
}

export function fromSnakeRows<T>(rows: Record<string, unknown>[] | null | undefined): T[] {
  if (!rows || !Array.isArray(rows)) return [];
  return rows.map((r) => fromSnakeRow<T>(r));
}

type DataChangeListener = (tables: string[]) => void;
const dataChangeListeners = new Set<DataChangeListener>();

export function subscribeDataChanges(listener: DataChangeListener): () => void {
  dataChangeListeners.add(listener);
  return () => {
    dataChangeListeners.delete(listener);
  };
}

export function emitDataChange(...tables: string[]): void {
  if (tables.length === 0) return;
  dataChangeListeners.forEach((fn) => {
    try {
      fn(tables);
    } catch {
      // Ignore subscriber errors
    }
  });
}

export type MemberOptimisticEvent =
  | { type: 'upsert'; member: Member }
  | { type: 'delete'; memberId: string };

type MemberOptimisticListener = (event: MemberOptimisticEvent) => void;
const memberOptimisticListeners = new Set<MemberOptimisticListener>();

export function subscribeMemberOptimistic(listener: MemberOptimisticListener): () => void {
  memberOptimisticListeners.add(listener);
  return () => {
    memberOptimisticListeners.delete(listener);
  };
}

export function emitMemberOptimistic(event: MemberOptimisticEvent): void {
  memberOptimisticListeners.forEach((fn) => {
    try {
      fn(event);
    } catch {
      // Ignore subscriber errors
    }
  });
}

function nowIso(): string {
  return new Date().toISOString();
}

export function makeId(prefix: string): string {
  const rand = generateOpaqueToken(10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

let membersSeqRpcMissing = false;

export async function nextSequentialCode(counterKey: string, prefix: string): Promise<string> {
  assertSupabaseConfigured();

  const canTryRpc = !(counterKey === 'members' && membersSeqRpcMissing);
  if (canTryRpc) {
    const rpcPromise = supabase.rpc('next_sequential_code', {
      p_assembly_id: DEFAULT_ASSEMBLY_ID,
      p_counter_key: counterKey,
      p_prefix: prefix,
    });

    const rpcTimeoutMs = counterKey === 'members' ? 3500 : 12000;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const { data, error } = await Promise.race([
        rpcPromise,
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error('Sequence RPC timed out')), rpcTimeoutMs);
        }),
      ]);
      if (error) {
        const msg = (error.message || '').toLowerCase();
        if (
          counterKey === 'members' &&
          (error.code === 'PGRST202' || error.code === '42883' || msg.includes('could not find'))
        ) {
          membersSeqRpcMissing = true;
        }
        throw error;
      }
      if (typeof data === 'string' && data.length > 0) {
        return counterKey === 'members' ? formatShortMemberId(data) : data;
      }
    } catch (err) {
      if (counterKey !== 'members') {
        handleSupabaseError(err, OperationType.WRITE, `system_counters/${counterKey}`);
      }
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  if (counterKey === 'members') {
    try {
      const { data: rows } = await supabase
        .from('members')
        .select('membership_number')
        .eq('assembly_id', DEFAULT_ASSEMBLY_ID)
        .limit(2000);
      let maxSeq = 0;
      for (const row of rows || []) {
        const short = formatShortMemberId(
          typeof row.membership_number === 'string' ? row.membership_number : ''
        );
        const match = short.match(/^ZA-(\d+)$/i);
        if (match) {
          maxSeq = Math.max(maxSeq, Number.parseInt(match[1], 10) || 0);
        }
      }
      return `${prefix}-${String(maxSeq + 1).padStart(3, '0')}`;
    } catch {
      return `${prefix}-${String(Math.floor(100 + Math.random() * 900)).padStart(3, '0')}`;
    }
  }

  const year = new Date().getFullYear();
  return `${prefix}-${year}-${String(Math.floor(1000 + Math.random() * 9000))}`;
}

export async function logAuditEvent(params: {
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  module: string;
  recordId?: string;
  summary: string;
}): Promise<void> {
  const id = makeId('aud');
  try {
    const { error } = await supabase.from('audit_logs').insert(
      toSnakeRow({
        id,
        assemblyId: DEFAULT_ASSEMBLY_ID,
        actorUid: params.actorUid,
        actorEmail: clampStr(params.actorEmail, 160),
        actorRole: clampStr(params.actorRole, 40),
        action: clampStr(params.action, 60),
        module: clampStr(params.module, 60),
        recordId: params.recordId ? clampStr(params.recordId, 128) : undefined,
        summary: clampStr(params.summary, 400),
        createdAt: nowIso(),
      })
    );
    if (!error) {
      emitDataChange('audit_logs');
    } else {
      console.warn('Audit log failed:', error.message);
    }
  } catch (error) {
    console.warn('Audit log failed:', error);
  }
}

export async function ensureAssemblyBootstrap(actor: UserProfile): Promise<void> {
  if (actor.role !== 'admin') return;
  assertSupabaseConfigured();
  const { data: existing, error: fetchError } = await supabase
    .from('church_settings')
    .select('id')
    .eq('id', DEFAULT_ASSEMBLY_ID)
    .maybeSingle();

  if (fetchError) {
    handleSupabaseError(fetchError, OperationType.GET, `church_settings/${DEFAULT_ASSEMBLY_ID}`);
  }

  if (!existing) {
    const { error: insertErr } = await supabase.from('church_settings').insert(
      toSnakeRow({
        id: DEFAULT_ASSEMBLY_ID,
        assemblyId: DEFAULT_ASSEMBLY_ID,
        churchName: 'The Church of Pentecost — Zion Assembly',
        district: 'Zion Central District',
        area: 'Accra West Area',
        address: 'Plot 14 Zion Street, Accra',
        gpsAddress: 'GA-184-2290',
        phone: '+233240000000',
        email: actor.email,
        currency: 'GHS',
        serviceCategories: DEFAULT_SERVICE_CATEGORIES,
        ministries: DEFAULT_MINISTRIES,
        shepherdingGroups: DEFAULT_SHEPHERDING_GROUPS,
        smsSenderId: 'COP-ZION',
        smsCostPerUnit: 0.05,
        voucherApprovalThreshold: 500,
        updatedByUid: actor.uid,
        updatedAt: nowIso(),
      })
    );
    if (insertErr && insertErr.code !== '23505') {
      handleSupabaseError(insertErr, OperationType.CREATE, `church_settings/${DEFAULT_ASSEMBLY_ID}`);
    }
    emitDataChange('church_settings');
  }

  await syncMissingDefaultChartAccounts(actor);
}

export async function syncMissingDefaultChartAccounts(actor: UserProfile): Promise<void> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('accounts')
    .select('code')
    .eq('assembly_id', DEFAULT_ASSEMBLY_ID);

  if (error) {
    handleSupabaseError(error, OperationType.LIST, 'accounts');
  }

  const existingCodes = new Set((data || []).map((r) => String(r.code || '')));
  const missingDefaults = DEFAULT_CHART_OF_ACCOUNTS.filter((acc) => !existingCodes.has(acc.code));
  if (missingDefaults.length === 0) return;

  const ts = nowIso();
  const rows = missingDefaults.map((acc) =>
    toSnakeRow({
      id: `acc_${acc.code}`,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      code: acc.code,
      name: acc.name,
      accountType: acc.accountType,
      category: acc.category,
      ministry: acc.ministry,
      active: true,
      createdByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  const { error: upsertErr } = await supabase
    .from('accounts')
    .upsert(rows, { onConflict: 'id' });
  if (upsertErr) {
    handleSupabaseError(upsertErr, OperationType.WRITE, 'accounts');
  }
  emitDataChange('accounts');
}

export async function saveChurchSettings(
  data: Partial<ChurchSettings>,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Saving church settings...', async () => {
    assertSupabaseConfigured();
  const { error } = await supabase
    .from('church_settings')
    .update(
      toSnakeRow({
        churchName: clampStr(data.churchName, 140),
        district: clampStr(data.district, 100),
        area: clampStr(data.area, 100),
        address: clampStr(data.address, 240),
        gpsAddress: clampStr(data.gpsAddress, 40),
        phone: clampStr(data.phone, 32),
        email: clampStr(data.email, 160),
        currency: clampStr(data.currency || 'GHS', 10),
        serviceCategories: data.serviceCategories?.slice(0, 30),
        ministries: data.ministries?.slice(0, 30),
        shepherdingGroups: data.shepherdingGroups?.slice(0, 50),
        smsSenderId: clampStr(data.smsSenderId, 20),
        smsCostPerUnit: Number(data.smsCostPerUnit ?? 0.05),
        voucherApprovalThreshold: Number(data.voucherApprovalThreshold ?? 500),
        updatedByUid: actor.uid,
        updatedAt: nowIso(),
      })
    )
    .eq('id', DEFAULT_ASSEMBLY_ID);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `church_settings/${DEFAULT_ASSEMBLY_ID}`);
  }
  emitDataChange('church_settings');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_SETTINGS',
    module: 'Settings',
    recordId: DEFAULT_ASSEMBLY_ID,
    summary: `Updated church settings for ${data.churchName || 'Zion Assembly'}`,
  });
  });
}

// ------------------------------------------------------------------
// User & Role Governance (Admin Only)
// ------------------------------------------------------------------
export interface CreateOfficerUserInput {
  displayName: string;
  dateOfBirth?: string;
  phone: string;
  position: OfficerPosition | string;
  role?: UserRole;
  email: string;
  username: string;
  password: string;
  active: boolean;
  gender?: Gender;
  officerTitle?: string;
  ministry?: string;
  shepherdingGroup?: string;
  residentialAddress?: string;
  notes?: string;
  customPermissions?: CustomPermissionsMap;
}

export interface UpdateOfficerUserInput {
  displayName: string;
  dateOfBirth?: string;
  phone?: string;
  position: OfficerPosition | string;
  role: UserRole;
  username?: string;
  active: boolean;
  gender?: Gender;
  officerTitle?: string;
  ministry?: string;
  shepherdingGroup?: string;
  residentialAddress?: string;
  notes?: string;
  customPermissions?: CustomPermissionsMap;
}

function mapSupabaseAuthError(error: unknown): string {
  const msg =
    (error as { message?: string })?.message ||
    (error instanceof Error ? error.message : 'Unable to complete authentication operation.');
  const lower = msg.toLowerCase();
  if (lower.includes('already registered') || lower.includes('already exists')) {
    return 'An account with this email address already exists in Supabase Authentication. You can update their role and rules directly in the Registered Accounts table below.';
  }
  if (lower.includes('invalid email')) {
    return 'Please enter a valid email address.';
  }
  if (lower.includes('password') && (lower.includes('weak') || lower.includes('6 characters') || lower.includes('length'))) {
    return 'Password is too weak. Please enter at least 8 characters with letters and numbers.';
  }
  if (lower.includes('signup') && lower.includes('disabled')) {
    return 'AUTH_EMAIL_PROVIDER_DISABLED: Email sign-ups are currently disabled in Supabase Authentication settings. Open Supabase Dashboard -> Authentication -> Providers -> Email and enable sign-ups.';
  }
  return msg;
}

export async function createOfficerUser(
  input: CreateOfficerUserInput,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Creating officer account...', async () => {
    assertSupabaseConfigured();
  if (actor.role !== 'admin') {
    throw new Error('Only System Administrators can create new user accounts.');
  }

  const cleanName = clampStr(input.displayName, 120);
  const cleanEmail = clampStr(input.email, 160).toLowerCase();
  const cleanUsername = clampStr(input.username.replace(/^@+/, ''), 60);
  const cleanPhone = normalizePhone(input.phone) || clampStr(input.phone, 32);
  const resolvedRole: UserRole = input.role ?? positionToRole(input.position);

  if (!cleanName || cleanName.length < 2) {
    throw new Error('Please enter the officer full name.');
  }
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Please enter a valid email address.');
  }
  if (!input.password || input.password.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  // Provision officer in Supabase Auth using an isolated non-persisting client
  // so the currently signed-in System Administrator session is never interrupted.
  // Password is handled solely by Supabase Authentication and NEVER written to database tables.
  const secondary = getSecondarySupabaseClient();
  const { data: signUpData, error: signUpError } = await secondary.auth.signUp({
    email: cleanEmail,
    password: input.password,
    options: {
      data: {
        display_name: cleanName,
        position: clampStr(input.position, 80),
      },
    },
  });

  if (signUpError) {
    throw new Error(mapSupabaseAuthError(signUpError));
  }

  const newUid = signUpData.user?.id;
  if (!newUid) {
    throw new Error(
      'Unable to obtain user ID from Supabase Authentication. Check if this email already exists.'
    );
  }

  // Ensure isolated client does not hold onto any transient session
  try {
    await secondary.auth.signOut();
  } catch {
    // Ignore cleanup error
  }

  const ruleSummary = buildRoleGrantRuleSummary(resolvedRole, input.customPermissions);
  const ts = nowIso();

  const { error: userErr } = await supabase.from('users').upsert(
    toSnakeRow({
      id: newUid,
      uid: newUid,
      email: cleanEmail,
      displayName: cleanName,
      username: cleanUsername || null,
      position: clampStr(input.position, 80),
      dateOfBirth: input.dateOfBirth ? clampStr(input.dateOfBirth, 20) : null,
      gender: input.gender || null,
      role: resolvedRole,
      active: Boolean(input.active),
      assemblyId: DEFAULT_ASSEMBLY_ID,
      phone: cleanPhone || null,
      officerTitle: clampStr(input.officerTitle || input.position, 80),
      ministry: input.ministry ? clampStr(input.ministry, 80) : null,
      shepherdingGroup: input.shepherdingGroup ? clampStr(input.shepherdingGroup, 100) : null,
      residentialAddress: input.residentialAddress ? clampStr(input.residentialAddress, 240) : null,
      notes: input.notes ? clampStr(input.notes, 500) : null,
      customPermissions: ruleSummary.useCustomRules ? input.customPermissions : null,
      createdByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    }),
    { onConflict: 'uid' }
  );

  if (userErr) {
    handleSupabaseError(userErr, OperationType.CREATE, `users/${newUid}`);
  }

  const { error: grantErr } = await supabase.from('role_grants').upsert(
    toSnakeRow({
      uid: newUid,
      role: resolvedRole,
      active: Boolean(input.active),
      assemblyId: DEFAULT_ASSEMBLY_ID,
      useCustomRules: ruleSummary.useCustomRules,
      allowedModules: ruleSummary.allowedModules,
      writableModules: ruleSummary.writableModules,
      approvableModules: ruleSummary.approvableModules,
      grantedByUid: actor.uid,
      updatedAt: ts,
    }),
    { onConflict: 'uid' }
  );

  if (grantErr) {
    handleSupabaseError(grantErr, OperationType.WRITE, `role_grants/${newUid}`);
  }

  emitDataChange('users');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_USER_ACCOUNT',
    module: 'Users',
    recordId: newUid,
    summary: `Created user ${cleanName} (${cleanEmail}) as ${input.position} [active=${Boolean(input.active)}, customRules=${ruleSummary.useCustomRules}]`,
  });

  return newUid;
  });
}

export async function updateOfficerUserAndRules(
  targetUser: UserProfile,
  input: UpdateOfficerUserInput,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Saving officer permissions...', async () => {
    assertSupabaseConfigured();
  if (actor.role !== 'admin') {
    throw new Error('Only System Administrators can edit user accounts and rules.');
  }

  const cleanName = clampStr(input.displayName, 120);
  const cleanUsername = clampStr((input.username || '').replace(/^@+/, ''), 60);
  const cleanPhone = input.phone ? normalizePhone(input.phone) || clampStr(input.phone, 32) : '';
  const ruleSummary = buildRoleGrantRuleSummary(input.role, input.customPermissions);
  const ts = nowIso();

  const { error: userErr } = await supabase
    .from('users')
    .update(
      toSnakeRow({
        displayName: cleanName || targetUser.displayName,
        position: clampStr(input.position, 80),
        role: input.role,
        active: Boolean(input.active),
        officerTitle: clampStr(input.officerTitle || input.position, 80),
        username: cleanUsername || null,
        dateOfBirth: input.dateOfBirth ? clampStr(input.dateOfBirth, 20) : null,
        gender: input.gender || null,
        phone: cleanPhone || null,
        ministry: input.ministry ? clampStr(input.ministry, 80) : null,
        shepherdingGroup: input.shepherdingGroup ? clampStr(input.shepherdingGroup, 100) : null,
        residentialAddress: input.residentialAddress ? clampStr(input.residentialAddress, 240) : null,
        notes: input.notes ? clampStr(input.notes, 500) : null,
        customPermissions:
          ruleSummary.useCustomRules && input.customPermissions ? input.customPermissions : null,
        updatedAt: ts,
      })
    )
    .eq('uid', targetUser.uid);

  if (userErr) {
    handleSupabaseError(userErr, OperationType.UPDATE, `users/${targetUser.uid}`);
  }

  const { error: grantErr } = await supabase.from('role_grants').upsert(
    toSnakeRow({
      uid: targetUser.uid,
      role: input.role,
      active: Boolean(input.active),
      assemblyId: DEFAULT_ASSEMBLY_ID,
      useCustomRules: ruleSummary.useCustomRules,
      allowedModules: ruleSummary.allowedModules,
      writableModules: ruleSummary.writableModules,
      approvableModules: ruleSummary.approvableModules,
      grantedByUid: actor.uid,
      updatedAt: ts,
    }),
    { onConflict: 'uid' }
  );

  if (grantErr) {
    handleSupabaseError(grantErr, OperationType.WRITE, `role_grants/${targetUser.uid}`);
  }

  emitDataChange('users');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_USER_AND_RULES',
    module: 'Users',
    recordId: targetUser.uid,
    summary: `Updated ${targetUser.email} -> ${input.position} (${input.role}, active=${Boolean(input.active)}, customRules=${ruleSummary.useCustomRules})`,
  });
  });
}

export async function setCurrentAdminPassword(
  newPassword: string,
  actor: UserProfile,
  currentPassword?: string
): Promise<'created' | 'updated'> {
  return withSaveLoader('Updating admin password...', async () => {
    if (actor.role !== 'admin') {
    throw new Error('Only System Administrators can configure Administrator credentials.');
  }
  if (!newPassword || newPassword.length < 8) {
    throw new Error('Administrator password must be at least 8 characters long.');
  }

  // Handle server-verified Administrator sessions (when Supabase is not connected or Bearer token is active)
  if (getAdminBearerToken() && !isSupabaseConfigured) {
    if (!currentPassword) {
      throw new Error('Please enter your current Administrator password to update it.');
    }
    return changeServerAdminPassword(currentPassword, newPassword);
  }

  assertSupabaseConfigured();

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !user.email) {
    throw new Error('No active authenticated Administrator session found. Please sign in again.');
  }

  const hadEmailIdentity = Boolean(
    user.identities?.some((id) => id.provider === 'email') ||
      user.app_metadata?.provider === 'email'
  );

  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) {
    throw new Error(mapSupabaseAuthError(error));
  }

  const outcome: 'created' | 'updated' = hadEmailIdentity ? 'updated' : 'created';
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: outcome === 'created' ? 'CREATE_ADMIN_PASSWORD' : 'UPDATE_ADMIN_PASSWORD',
    module: 'Users',
    recordId: actor.uid,
    summary:
      outcome === 'created'
        ? `Created Email/Password sign-in credential for Administrator ${actor.email}`
        : `Updated Email/Password sign-in credential for Administrator ${actor.email}`,
  });

  return outcome;
  });
}

export async function sendOfficerPasswordReset(
  targetEmail: string,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Sending password reset...', async () => {
    assertSupabaseConfigured();
  if (actor.role !== 'admin') {
    throw new Error('Only System Administrators can send password reset emails.');
  }
  const cleanEmail = clampStr(targetEmail, 160).toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@')) {
    throw new Error('Valid officer email address is required.');
  }

  const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
    redirectTo: window.location.origin,
  });
  if (error) {
    throw new Error(mapSupabaseAuthError(error));
  }

  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SEND_PASSWORD_RESET',
    module: 'Users',
    summary: `Sent password reset email to ${cleanEmail}`,
  });
  });
}

export async function assignUserRole(
  targetUser: UserProfile,
  newRole: UserRole,
  active: boolean,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Saving role assignment...', async () => {
    assertSupabaseConfigured();
  const ruleSummary = buildRoleGrantRuleSummary(newRole, targetUser.customPermissions);
  const ts = nowIso();

  const { error: userErr } = await supabase
    .from('users')
    .update(toSnakeRow({ role: newRole, active, updatedAt: ts }))
    .eq('uid', targetUser.uid);

  if (userErr) {
    handleSupabaseError(userErr, OperationType.UPDATE, `users/${targetUser.uid}`);
  }

  const { error: grantErr } = await supabase.from('role_grants').upsert(
    toSnakeRow({
      uid: targetUser.uid,
      role: newRole,
      active,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      useCustomRules: ruleSummary.useCustomRules,
      allowedModules: ruleSummary.allowedModules,
      writableModules: ruleSummary.writableModules,
      approvableModules: ruleSummary.approvableModules,
      grantedByUid: actor.uid,
      updatedAt: ts,
    }),
    { onConflict: 'uid' }
  );

  if (grantErr) {
    handleSupabaseError(grantErr, OperationType.WRITE, `role_grants/${targetUser.uid}`);
  }

  emitDataChange('users');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'ASSIGN_ROLE',
    module: 'Users',
    recordId: targetUser.uid,
    summary: `Assigned role "${newRole}" (active=${active}) to ${targetUser.email}`,
  });
  });
}

// ------------------------------------------------------------------
// Members Management
// ------------------------------------------------------------------
function sanitizePhotoUrl(raw?: string): string {
  const value = (raw || '').trim();
  if (!value) return '';
  const isAllowed =
    value.startsWith('data:image/') ||
    value.startsWith('https://') ||
    value.startsWith('http://');
  if (!isAllowed) {
    throw new Error('Invalid profile picture format. Please upload a valid image file.');
  }
  if (value.length > 250000) {
    throw new Error('Profile picture is too large to save. Please choose a smaller image.');
  }
  return value;
}

function sanitizeMemberPhone(raw?: string, required = false): string | undefined {
  const trimmed = clampStr(raw || '', 32);
  if (!trimmed) return required ? 'N/A' : undefined;
  const normalized = normalizePhone(trimmed);
  if (normalized.length >= 5) return clampStr(normalized, 32);
  return trimmed;
}

async function getCurrentAssemblyDisplayName(): Promise<string> {
  try {
    const { data } = await supabase
      .from('church_settings')
      .select('church_name')
      .eq('id', DEFAULT_ASSEMBLY_ID)
      .maybeSingle();
    if (data?.church_name) return String(data.church_name);
  } catch {
    // Fallback below
  }
  return DEFAULT_ASSEMBLY_DISPLAY_NAME;
}

export async function createMember(
  input: Omit<
    Member,
    'id' | 'assemblyId' | 'membershipNumber' | 'fullName' | 'createdByUid' | 'createdAt' | 'updatedAt' | 'archived'
  >,
  actor: UserProfile
): Promise<{ id: string; membershipNumber: string }> {
  return withSaveLoader('Saving member record...', async () => {
    assertSupabaseConfigured();
  const firstName = clampStr(input.firstName, 80);
  const surname = clampStr(input.surname, 80);
  if (!firstName || !surname) {
    throw new Error('First name and surname are required to register a member.');
  }

  const id = makeId('mem');
  const membershipNumber = formatShortMemberId(await nextSequentialCode('members', 'ZA'));
  const fullName = clampStr(
    [firstName, input.middleName, surname].filter(Boolean).join(' ').trim(),
    200
  );

  const safeGender = input.gender === 'Female' ? 'Female' : 'Male';
  const safeMaritalStatus =
    input.maritalStatus && MARITAL_STATUSES.includes(input.maritalStatus)
      ? input.maritalStatus
      : 'Single';
  const safeEducationLevel =
    input.educationLevel && EDUCATION_LEVELS.includes(input.educationLevel)
      ? input.educationLevel
      : 'Secondary';
  const safeOfficerClass =
    input.officerClass && OFFICER_CLASSES.includes(input.officerClass)
      ? input.officerClass
      : 'Member';
  const safeMembershipStatus =
    input.membershipStatus && MEMBERSHIP_STATUSES.includes(input.membershipStatus)
      ? input.membershipStatus
      : 'Active';

  const ts = nowIso();
  const memberObj: Member = {
    id,
    assemblyId: DEFAULT_ASSEMBLY_ID,
    membershipNumber,
    title: input.title ? clampStr(input.title, 24) : undefined,
    firstName,
    middleName: input.middleName ? clampStr(input.middleName, 80) : undefined,
    surname,
    fullName,
    dateOfBirth: input.dateOfBirth ? clampStr(input.dateOfBirth, 20) : undefined,
    gender: safeGender,
    maritalStatus: safeMaritalStatus,
    hometown: input.hometown ? clampStr(input.hometown, 100) : undefined,
    placeOfBirth: input.placeOfBirth ? clampStr(input.placeOfBirth, 100) : undefined,
    occupation: input.occupation ? clampStr(input.occupation, 120) : undefined,
    educationLevel: safeEducationLevel,
    photoUrl: input.photoUrl ? sanitizePhotoUrl(input.photoUrl) : undefined,
    primaryPhone: sanitizeMemberPhone(input.primaryPhone, true)!,
    alternativePhone: sanitizeMemberPhone(input.alternativePhone, false),
    email: input.email ? clampStr(input.email, 160) : undefined,
    gpsAddress: input.gpsAddress ? clampStr(input.gpsAddress, 40) : undefined,
    houseNumber: input.houseNumber ? clampStr(input.houseNumber, 40) : undefined,
    residentialAddress: input.residentialAddress ? clampStr(input.residentialAddress, 240) : undefined,
    suburb: input.suburb ? clampStr(input.suburb, 100) : undefined,
    streetName: input.streetName ? clampStr(input.streetName, 120) : undefined,
    emergencyContactName: input.emergencyContactName ? clampStr(input.emergencyContactName, 120) : undefined,
    emergencyContactPhone: sanitizeMemberPhone(input.emergencyContactPhone, false),
    emergencyContactRelationship: input.emergencyContactRelationship
      ? clampStr(input.emergencyContactRelationship, 60)
      : undefined,
    officerClass: safeOfficerClass,
    shepherdingGroup: input.shepherdingGroup ? clampStr(input.shepherdingGroup, 100) : undefined,
    ministry: input.ministry ? clampStr(input.ministry, 80) : undefined,
    linkedConvertId: input.linkedConvertId ? clampStr(input.linkedConvertId, 128) : undefined,
    linkedVisitorId: input.linkedVisitorId ? clampStr(input.linkedVisitorId, 128) : undefined,
    waterBaptised: Boolean(input.waterBaptised),
    waterBaptismDate: input.waterBaptismDate ? clampStr(input.waterBaptismDate, 20) : undefined,
    baptismMinister: input.baptismMinister ? clampStr(input.baptismMinister, 120) : undefined,
    baptismDistrict: input.baptismDistrict ? clampStr(input.baptismDistrict, 100) : undefined,
    holySpiritBaptised: Boolean(input.holySpiritBaptised),
    holySpiritBaptismDate: input.holySpiritBaptismDate ? clampStr(input.holySpiritBaptismDate, 20) : undefined,
    membershipStatus: safeMembershipStatus,
    isSuspended: Boolean(input.isSuspended),
    suspensionDate: input.suspensionDate ? clampStr(input.suspensionDate, 20) : undefined,
    suspensionReason: input.suspensionReason ? clampStr(input.suspensionReason, 300) : undefined,
    suspensionEndDate: input.suspensionEndDate ? clampStr(input.suspensionEndDate, 20) : undefined,
    transferDistrict: input.transferDistrict ? clampStr(input.transferDistrict, 120) : undefined,
    transferDate: input.transferDate ? clampStr(input.transferDate, 20) : undefined,
    transferReason: input.transferReason ? clampStr(input.transferReason, 300) : undefined,
    travelDate: input.travelDate ? clampStr(input.travelDate, 20) : undefined,
    travelDestination: input.travelDestination ? clampStr(input.travelDestination, 120) : undefined,
    travelReason: input.travelReason ? clampStr(input.travelReason, 300) : undefined,
    isSchooling: Boolean(input.isSchooling),
    schoolName: input.schoolName ? clampStr(input.schoolName, 140) : undefined,
    schoolProgramme: input.schoolProgramme ? clampStr(input.schoolProgramme, 140) : undefined,
    schoolStartDate: input.schoolStartDate ? clampStr(input.schoolStartDate, 20) : undefined,
    schoolExpectedGraduation: input.schoolExpectedGraduation
      ? clampStr(input.schoolExpectedGraduation, 20)
      : undefined,
    schoolNotes: input.schoolNotes ? clampStr(input.schoolNotes, 300) : undefined,
    onboardingComplete: Boolean(input.onboardingComplete),
    membershipClassCompleted: Boolean(input.membershipClassCompleted),
    notes: input.notes ? clampStr(input.notes, 1000) : undefined,
    archived: false,
    createdByUid: actor.uid,
    createdAt: ts,
    updatedAt: ts,
  };

  const { error } = await supabase
    .from('members')
    .insert(toSnakeRow(memberObj as unknown as Record<string, unknown>));

  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `members/${id}`);
  }

  emitMemberOptimistic({ type: 'upsert', member: memberObj });
  emitDataChange('members');

  // Persist secondary history, portal lookup, and audit logs asynchronously so saving finishes immediately
  void Promise.allSettled([
    (async () => {
      try {
        const histId = makeId('hist');
        await supabase.from('member_status_history').insert(
          toSnakeRow({
            id: histId,
            memberId: id,
            assemblyId: DEFAULT_ASSEMBLY_ID,
            changeType: 'Status Change',
            previousValue: 'New Registration',
            newValue: clampStr(`${safeMembershipStatus} (${safeOfficerClass})`, 120),
            reason: 'Initial membership registration',
            effectiveDate: todayIsoDate(),
            recordedByUid: actor.uid,
            recordedByName: actor.displayName ? clampStr(actor.displayName, 120) : undefined,
            createdAt: ts,
          })
        );
      } catch (histError) {
        console.warn('Initial member status history log warning:', histError);
      }
    })(),
    (async () => {
      try {
        const assemblyName = await getCurrentAssemblyDisplayName();
        await syncSingleMemberPortalProfile(memberObj, assemblyName);
      } catch (portalErr) {
        console.warn('Member portal profile sync warning:', portalErr);
      }
    })(),
    logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_MEMBER',
      module: 'Members',
      recordId: id,
      summary: `Registered member ${fullName} (${membershipNumber})`,
    }),
  ]);

  return { id, membershipNumber };
  });
}

export async function updateMember(
  memberId: string,
  existingMember: Member,
  updates: Partial<Member>,
  actor: UserProfile,
  statusChangeReason?: string
): Promise<void> {
  return withSaveLoader('Saving member updates...', async () => {
    assertSupabaseConfigured();

    const nextTitle =
      updates.title !== undefined ? clampStr(updates.title, 24) : clampStr(existingMember.title, 24);
    const nextFirstName = clampStr(updates.firstName ?? existingMember.firstName, 80);
    const nextMiddleName =
      updates.middleName !== undefined
        ? clampStr(updates.middleName, 80)
        : clampStr(existingMember.middleName, 80);
    const nextSurname = clampStr(updates.surname ?? existingMember.surname, 80);
    const nextFullName = clampStr(
      [nextFirstName, nextMiddleName, nextSurname].filter(Boolean).join(' ').trim(),
      200
    );
    const shortMembershipNumber = formatShortMemberId(existingMember.membershipNumber);
    const ts = nowIso();

    const patch: Record<string, unknown> = {};
    const setIfStrChanged = (
      key: keyof Member,
      nextRaw: string | undefined,
      maxLen = 200
    ) => {
      if (nextRaw === undefined) return;
      const nextVal = clampStr(nextRaw, maxLen);
      const prevVal = (existingMember[key] as string | undefined) ?? '';
      if (nextVal !== prevVal) {
        patch[key] = nextVal;
      }
    };
    const setIfBoolChanged = (key: keyof Member, nextRaw: boolean | undefined) => {
      if (nextRaw === undefined) return;
      const nextVal = Boolean(nextRaw);
      if (nextVal !== Boolean(existingMember[key])) {
        patch[key] = nextVal;
      }
    };

    if (
      shortMembershipNumber &&
      shortMembershipNumber !== '—' &&
      shortMembershipNumber !== existingMember.membershipNumber
    ) {
      patch.membershipNumber = shortMembershipNumber;
    }

    if (updates.title !== undefined && nextTitle !== (existingMember.title ?? '')) {
      patch.title = nextTitle;
    }
    if (updates.firstName !== undefined && nextFirstName !== (existingMember.firstName ?? '')) {
      patch.firstName = nextFirstName;
    }
    if (updates.middleName !== undefined && nextMiddleName !== (existingMember.middleName ?? '')) {
      patch.middleName = nextMiddleName;
    }
    if (updates.surname !== undefined && nextSurname !== (existingMember.surname ?? '')) {
      patch.surname = nextSurname;
    }
    if (nextFullName && nextFullName !== (existingMember.fullName ?? '')) {
      patch.fullName = nextFullName;
    }

    setIfStrChanged('dateOfBirth', updates.dateOfBirth, 20);
    if (updates.gender !== undefined && updates.gender !== existingMember.gender) {
      patch.gender = updates.gender;
    }
    if (
      updates.maritalStatus !== undefined &&
      updates.maritalStatus !== existingMember.maritalStatus
    ) {
      patch.maritalStatus = updates.maritalStatus;
    }
    setIfStrChanged('hometown', updates.hometown, 100);
    setIfStrChanged('placeOfBirth', updates.placeOfBirth, 100);
    setIfStrChanged('occupation', updates.occupation, 120);
    if (
      updates.educationLevel !== undefined &&
      updates.educationLevel !== existingMember.educationLevel
    ) {
      patch.educationLevel = updates.educationLevel;
    }

    const photoChanged =
      updates.photoUrl !== undefined &&
      (updates.photoUrl || '') !== (existingMember.photoUrl || '');
    if (photoChanged) {
      patch.photoUrl = sanitizePhotoUrl(updates.photoUrl);
    }

    if (updates.primaryPhone !== undefined) {
      const nextPrimary = sanitizeMemberPhone(updates.primaryPhone, true) || 'N/A';
      if (nextPrimary !== (existingMember.primaryPhone ?? '')) {
        patch.primaryPhone = nextPrimary;
      }
    }
    if (updates.alternativePhone !== undefined) {
      const nextAlt = sanitizeMemberPhone(updates.alternativePhone, false) || '';
      if (nextAlt !== (existingMember.alternativePhone ?? '')) {
        patch.alternativePhone = nextAlt;
      }
    }
    setIfStrChanged('email', updates.email, 160);
    setIfStrChanged('gpsAddress', updates.gpsAddress, 40);
    setIfStrChanged('houseNumber', updates.houseNumber, 40);
    setIfStrChanged('residentialAddress', updates.residentialAddress, 240);
    setIfStrChanged('suburb', updates.suburb, 100);
    setIfStrChanged('streetName', updates.streetName, 120);
    setIfStrChanged('emergencyContactName', updates.emergencyContactName, 120);
    if (updates.emergencyContactPhone !== undefined) {
      const nextEmergencyPhone = sanitizeMemberPhone(updates.emergencyContactPhone, false) || '';
      if (nextEmergencyPhone !== (existingMember.emergencyContactPhone ?? '')) {
        patch.emergencyContactPhone = nextEmergencyPhone;
      }
    }
    setIfStrChanged('emergencyContactRelationship', updates.emergencyContactRelationship, 60);

    if (updates.officerClass !== undefined && updates.officerClass !== existingMember.officerClass) {
      patch.officerClass = updates.officerClass;
    }
    setIfStrChanged('shepherdingGroup', updates.shepherdingGroup, 100);
    setIfStrChanged('ministry', updates.ministry, 80);

    setIfBoolChanged('waterBaptised', updates.waterBaptised);
    setIfStrChanged('waterBaptismDate', updates.waterBaptismDate, 20);
    setIfStrChanged('baptismMinister', updates.baptismMinister, 120);
    setIfStrChanged('baptismDistrict', updates.baptismDistrict, 100);
    setIfBoolChanged('holySpiritBaptised', updates.holySpiritBaptised);
    setIfStrChanged('holySpiritBaptismDate', updates.holySpiritBaptismDate, 20);

    if (
      updates.membershipStatus !== undefined &&
      updates.membershipStatus !== existingMember.membershipStatus
    ) {
      patch.membershipStatus = updates.membershipStatus;
    }
    setIfBoolChanged('isSuspended', updates.isSuspended);
    setIfStrChanged('suspensionDate', updates.suspensionDate, 20);
    setIfStrChanged('suspensionReason', updates.suspensionReason, 300);
    setIfStrChanged('suspensionEndDate', updates.suspensionEndDate, 20);
    setIfStrChanged('transferDistrict', updates.transferDistrict, 120);
    setIfStrChanged('transferDate', updates.transferDate, 20);
    setIfStrChanged('transferReason', updates.transferReason, 300);
    setIfStrChanged('travelDate', updates.travelDate, 20);
    setIfStrChanged('travelDestination', updates.travelDestination, 120);
    setIfStrChanged('travelReason', updates.travelReason, 300);
    setIfBoolChanged('isSchooling', updates.isSchooling);
    setIfStrChanged('schoolName', updates.schoolName, 140);
    setIfStrChanged('schoolProgramme', updates.schoolProgramme, 140);
    setIfStrChanged('schoolStartDate', updates.schoolStartDate, 20);
    setIfStrChanged('schoolExpectedGraduation', updates.schoolExpectedGraduation, 20);
    setIfStrChanged('schoolNotes', updates.schoolNotes, 300);
    setIfBoolChanged('onboardingComplete', updates.onboardingComplete);
    setIfBoolChanged('membershipClassCompleted', updates.membershipClassCompleted);
    setIfStrChanged('notes', updates.notes, 1000);
    setIfBoolChanged('archived', updates.archived);

    const hasColumnChanges = Object.keys(patch).length > 0;
    if (!hasColumnChanges && !statusChangeReason?.trim()) {
      return;
    }

    if (hasColumnChanges) {
      patch.updatedAt = ts;
      const sanitized = toSnakeRow(patch);
      const { error } = await supabase.from('members').update(sanitized).eq('id', memberId);
      if (error) {
        handleSupabaseError(error, OperationType.UPDATE, `members/${memberId}`);
      }
    }

    const historyEntries: Array<Omit<MemberStatusHistory, 'id' | 'createdAt'>> = [];
    if (updates.membershipStatus && updates.membershipStatus !== existingMember.membershipStatus) {
      historyEntries.push({
        memberId,
        assemblyId: DEFAULT_ASSEMBLY_ID,
        changeType: 'Status Change',
        previousValue: existingMember.membershipStatus,
        newValue: updates.membershipStatus,
        reason: statusChangeReason || 'Membership status updated',
        effectiveDate: todayIsoDate(),
        recordedByUid: actor.uid,
        recordedByName: actor.displayName,
      });
    }
    if (updates.isSuspended !== undefined && updates.isSuspended !== existingMember.isSuspended) {
      historyEntries.push({
        memberId,
        assemblyId: DEFAULT_ASSEMBLY_ID,
        changeType: 'Suspension',
        previousValue: existingMember.isSuspended ? 'Suspended' : 'Not Suspended',
        newValue: updates.isSuspended ? 'Suspended' : 'Suspension Lifted',
        reason: updates.suspensionReason || statusChangeReason || 'Suspension status updated',
        effectiveDate: updates.suspensionDate || todayIsoDate(),
        recordedByUid: actor.uid,
        recordedByName: actor.displayName,
      });
    }
    if (updates.officerClass && updates.officerClass !== existingMember.officerClass) {
      historyEntries.push({
        memberId,
        assemblyId: DEFAULT_ASSEMBLY_ID,
        changeType: 'Officer Appointment',
        previousValue: existingMember.officerClass,
        newValue: updates.officerClass,
        reason: statusChangeReason || 'Officer classification changed',
        effectiveDate: todayIsoDate(),
        recordedByUid: actor.uid,
        recordedByName: actor.displayName,
      });
    }

    const mergedMember: Member = {
      ...existingMember,
      ...updates,
      id: memberId,
      membershipNumber:
        shortMembershipNumber && shortMembershipNumber !== '—'
          ? shortMembershipNumber
          : existingMember.membershipNumber,
      title: nextTitle,
      firstName: nextFirstName,
      middleName: nextMiddleName,
      surname: nextSurname,
      fullName: nextFullName,
      updatedAt: ts,
    };

    if (hasColumnChanges) {
      emitMemberOptimistic({ type: 'upsert', member: mergedMember });
      emitDataChange('members');
    }

    void Promise.allSettled([
      historyEntries.length > 0
        ? supabase.from('member_status_history').insert(
            historyEntries.map((h) =>
              toSnakeRow({
                id: makeId('hist'),
                ...h,
                createdAt: ts,
              })
            )
          )
        : Promise.resolve(),
      hasColumnChanges
        ? (async () => {
            try {
              const assemblyName = await getCurrentAssemblyDisplayName();
              await syncSingleMemberPortalProfile(mergedMember, assemblyName, existingMember);
            } catch (portalErr) {
              console.warn('Member portal profile update sync warning:', portalErr);
            }
          })()
        : Promise.resolve(),
      logAuditEvent({
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'UPDATE_MEMBER',
        module: 'Members',
        recordId: memberId,
        summary: `Updated member profile ${nextFullName} (${shortMembershipNumber})`,
      }),
    ]);
  });
}

export async function deleteMember(
  member: Member,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Deleting member record...', async () => {
    assertSupabaseConfigured();

    const { error } = await supabase.from('members').delete().eq('id', member.id);
    if (error) {
      handleSupabaseError(error, OperationType.DELETE, `members/${member.id}`);
    }

    emitMemberOptimistic({ type: 'delete', memberId: member.id });
    emitDataChange('members');

    // Clean up portal lookup entries, status history, and audit log in background
    void Promise.allSettled([
      supabase.from('member_portal_profiles').delete().eq('member_id', member.id),
      supabase.from('member_status_history').delete().eq('member_id', member.id),
      logAuditEvent({
        actorUid: actor.uid,
        actorEmail: actor.email,
        actorRole: actor.role,
        action: 'DELETE_MEMBER',
        module: 'Members',
        recordId: member.id,
        summary: `Deleted member ${formatMemberFullName(member)} (${formatShortMemberId(member.membershipNumber)})`,
      }),
    ]);
  });
}

// ------------------------------------------------------------------
// Member Self-Service Read-Only Portal (Deterministic Hashed Lookup)
// ------------------------------------------------------------------
const DEFAULT_ASSEMBLY_DISPLAY_NAME = 'The Church of Pentecost — Zion Assembly';

const LEADING_TITLE_REGEX =
  /^(?:elder|eld|deaconess|dcns|deacon|dcn|pastor|pst|ps|rev|reverend|apostle|prophet|evangelist|evang|overseer|brother|bro|sister|sis|mr|mrs|ms|miss|dr|prof)\s+/i;

export function canonicalizeAssemblyName(raw: string): string {
  let clean = raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  clean = clean
    .replace(/^(?:the\s+church\s+of\s+pentecost|church\s+of\s+pentecost|c\s+o\s+p|cop)\s+/i, '')
    .trim();
  const withoutSuffix = clean.replace(/\s+(?:assembly|ass)$/i, '').trim();
  if (withoutSuffix.length >= 2) {
    clean = withoutSuffix;
  }
  return clean;
}

export function normalizePortalName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripLeadingTitle(normalizedName: string): string {
  let current = normalizedName;
  for (let i = 0; i < 2; i += 1) {
    const next = current.replace(LEADING_TITLE_REGEX, '').trim();
    if (next === current || next.length < 2) break;
    current = next;
  }
  return current;
}

async function sha256Hex(input: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

export async function computeMemberPortalKey(
  assemblyName: string,
  gender: Gender,
  name: string
): Promise<string> {
  const canonicalAssembly = canonicalizeAssemblyName(assemblyName);
  const normalizedGender = gender === 'Female' ? 'female' : 'male';
  const normalizedName = normalizePortalName(name);
  return sha256Hex(`cop-portal-v1|${canonicalAssembly}|${normalizedGender}|${normalizedName}`);
}

function buildMemberNameVariants(
  member: Pick<Member, 'title' | 'firstName' | 'middleName' | 'surname' | 'fullName'>
): string[] {
  const rawCandidates = [
    member.fullName,
    [member.title, member.firstName, member.middleName, member.surname].filter(Boolean).join(' '),
    [member.firstName, member.middleName, member.surname].filter(Boolean).join(' '),
    [member.firstName, member.surname].filter(Boolean).join(' '),
  ];
  const unique = new Set<string>();
  for (const candidate of rawCandidates) {
    const norm = normalizePortalName(candidate || '');
    if (norm.length >= 2) {
      unique.add(norm);
      const stripped = stripLeadingTitle(norm);
      if (stripped.length >= 2) {
        unique.add(stripped);
      }
    }
  }
  return Array.from(unique);
}

function buildMemberPortalRow(
  member: Member,
  portalKey: string,
  assemblyName: string
): Record<string, unknown> {
  const safeGender: Gender = member.gender === 'Female' ? 'Female' : 'Male';
  const safeMaritalStatus =
    member.maritalStatus && MARITAL_STATUSES.includes(member.maritalStatus)
      ? member.maritalStatus
      : undefined;
  const safeEducationLevel =
    member.educationLevel && EDUCATION_LEVELS.includes(member.educationLevel)
      ? member.educationLevel
      : undefined;
  const safeOfficerClass =
    member.officerClass && OFFICER_CLASSES.includes(member.officerClass)
      ? member.officerClass
      : 'Member';
  const safeMembershipStatus =
    member.membershipStatus && MEMBERSHIP_STATUSES.includes(member.membershipStatus)
      ? member.membershipStatus
      : 'Active';

  return toSnakeRow({
    portalKey,
    memberId: clampStr(member.id, 128),
    assemblyId: clampStr(member.assemblyId || DEFAULT_ASSEMBLY_ID, 64),
    assemblyName: clampStr(assemblyName || DEFAULT_ASSEMBLY_DISPLAY_NAME, 140),
    membershipNumber: clampStr(formatShortMemberId(member.membershipNumber), 40),
    title: member.title ? clampStr(member.title, 24) : null,
    firstName: clampStr(member.firstName, 80),
    middleName: member.middleName ? clampStr(member.middleName, 80) : null,
    surname: clampStr(member.surname, 80),
    fullName: clampStr(formatMemberFullName(member), 200),
    dateOfBirth: member.dateOfBirth ? clampStr(member.dateOfBirth, 20) : null,
    gender: safeGender,
    maritalStatus: safeMaritalStatus || null,
    hometown: member.hometown ? clampStr(member.hometown, 100) : null,
    placeOfBirth: member.placeOfBirth ? clampStr(member.placeOfBirth, 100) : null,
    occupation: member.occupation ? clampStr(member.occupation, 120) : null,
    educationLevel: safeEducationLevel || null,
    photoUrl: member.photoUrl && member.photoUrl.length <= 250000 ? member.photoUrl : null,
    primaryPhone: clampStr(member.primaryPhone || 'N/A', 32),
    alternativePhone: member.alternativePhone ? clampStr(member.alternativePhone, 32) : null,
    email: member.email ? clampStr(member.email, 160) : null,
    gpsAddress: member.gpsAddress ? clampStr(member.gpsAddress, 40) : null,
    houseNumber: member.houseNumber ? clampStr(member.houseNumber, 40) : null,
    residentialAddress: member.residentialAddress ? clampStr(member.residentialAddress, 240) : null,
    suburb: member.suburb ? clampStr(member.suburb, 100) : null,
    streetName: member.streetName ? clampStr(member.streetName, 120) : null,
    emergencyContactName: member.emergencyContactName
      ? clampStr(member.emergencyContactName, 120)
      : null,
    emergencyContactPhone: member.emergencyContactPhone
      ? clampStr(member.emergencyContactPhone, 32)
      : null,
    emergencyContactRelationship: member.emergencyContactRelationship
      ? clampStr(member.emergencyContactRelationship, 60)
      : null,
    officerClass: safeOfficerClass,
    shepherdingGroup: member.shepherdingGroup ? clampStr(member.shepherdingGroup, 100) : null,
    ministry: member.ministry ? clampStr(member.ministry, 80) : null,
    waterBaptised: Boolean(member.waterBaptised),
    waterBaptismDate: member.waterBaptismDate ? clampStr(member.waterBaptismDate, 20) : null,
    baptismMinister: member.baptismMinister ? clampStr(member.baptismMinister, 120) : null,
    baptismDistrict: member.baptismDistrict ? clampStr(member.baptismDistrict, 100) : null,
    holySpiritBaptised: Boolean(member.holySpiritBaptised),
    holySpiritBaptismDate: member.holySpiritBaptismDate
      ? clampStr(member.holySpiritBaptismDate, 20)
      : null,
    membershipStatus: safeMembershipStatus,
    isSchooling: Boolean(member.isSchooling),
    schoolName: member.schoolName ? clampStr(member.schoolName, 140) : null,
    schoolProgramme: member.schoolProgramme ? clampStr(member.schoolProgramme, 140) : null,
    schoolStartDate: member.schoolStartDate ? clampStr(member.schoolStartDate, 20) : null,
    schoolExpectedGraduation: member.schoolExpectedGraduation
      ? clampStr(member.schoolExpectedGraduation, 20)
      : null,
    onboardingComplete: Boolean(member.onboardingComplete),
    membershipClassCompleted: Boolean(member.membershipClassCompleted),
    updatedAt: nowIso(),
  });
}

export async function syncSingleMemberPortalProfile(
  member: Member,
  assemblyName = DEFAULT_ASSEMBLY_DISPLAY_NAME,
  previousMember?: Member
): Promise<void> {
  const safeGender: Gender = member.gender === 'Female' ? 'Female' : 'Male';
  const nextVariants = buildMemberNameVariants(member);
  const nextKeys = await Promise.all(
    nextVariants.map((variant) => computeMemberPortalKey(assemblyName, safeGender, variant))
  );
  const nextKeySet = new Set(nextKeys);

  if (previousMember) {
    const prevGender: Gender = previousMember.gender === 'Female' ? 'Female' : 'Male';
    const prevVariants = buildMemberNameVariants(previousMember);
    const prevKeys = await Promise.all(
      prevVariants.map((variant) => computeMemberPortalKey(assemblyName, prevGender, variant))
    );
    const staleKeys = prevKeys.filter((k) => !nextKeySet.has(k) || member.archived);
    if (staleKeys.length > 0) {
      await supabase.from('member_portal_profiles').delete().in('portal_key', staleKeys);
    }
  }

  if (member.archived) {
    if (nextKeys.length > 0) {
      await supabase.from('member_portal_profiles').delete().in('portal_key', nextKeys);
    }
    return;
  }

  const rows = nextKeys.map((key) => buildMemberPortalRow(member, key, assemblyName));
  if (rows.length > 0) {
    await supabase.from('member_portal_profiles').upsert(rows, { onConflict: 'portal_key' });
  }
}

export async function syncAllMemberPortalProfiles(
  members: Member[],
  assemblyName = DEFAULT_ASSEMBLY_DISPLAY_NAME
): Promise<void> {
  const activeMembers = members.filter((m) => !m.archived && m.firstName && m.surname);
  if (activeMembers.length === 0) return;

  const rowsByKey = new Map<string, Record<string, unknown>>();
  for (const member of activeMembers) {
    const safeGender: Gender = member.gender === 'Female' ? 'Female' : 'Male';
    const variants = buildMemberNameVariants(member);
    for (const variant of variants) {
      const key = await computeMemberPortalKey(assemblyName, safeGender, variant);
      rowsByKey.set(key, buildMemberPortalRow(member, key, assemblyName));
    }
  }

  const allRows = Array.from(rowsByKey.values());
  const CHUNK_SIZE = 5;
  for (let i = 0; i < allRows.length; i += CHUNK_SIZE) {
    // Yield if an interactive save starts so background sync never competes with user writes
    if (getSaveIndicatorState().activeCount > 0) {
      return;
    }
    const slice = allRows.slice(i, i + CHUNK_SIZE);
    const { error } = await supabase
      .from('member_portal_profiles')
      .upsert(slice, { onConflict: 'portal_key' });
    if (error) {
      console.warn('Member portal batch sync warning:', error.message);
    }
  }
}

export async function shortenStoredMemberIds(
  rawMembers: Member[],
  rawAttendance: AttendanceRecord[] = []
): Promise<{ membersUpdated: number; attendanceUpdated: number }> {
  if (!isSupabaseConfigured || getSaveIndicatorState().activeCount > 0) {
    return { membersUpdated: 0, attendanceUpdated: 0 };
  }

  const usedNumbers = new Set<string>();
  let maxSeq = 0;

  const parseSeq = (id: string): number => {
    const match = id.match(/^ZA-(\d+)$/i);
    return match ? Number.parseInt(match[1], 10) || 0 : 0;
  };

  for (const m of rawMembers) {
    const raw = (m.membershipNumber || '').trim();
    const short = formatShortMemberId(raw);
    if (short && short !== '—') {
      maxSeq = Math.max(maxSeq, parseSeq(short));
      if (raw === short) {
        usedNumbers.add(short);
      }
    }
  }

  const memberUpdates: Array<{ id: string; nextNumber: string }> = [];
  const memberIdToNextNumber = new Map<string, string>();

  for (const m of rawMembers) {
    const raw = (m.membershipNumber || '').trim();
    const candidate = formatShortMemberId(raw);
    if (raw && raw === candidate) {
      memberIdToNextNumber.set(m.id, candidate);
      continue;
    }

    let nextNumber = candidate !== '—' ? candidate : '';
    if (!nextNumber || usedNumbers.has(nextNumber)) {
      maxSeq += 1;
      while (usedNumbers.has(`ZA-${String(maxSeq).padStart(3, '0')}`)) {
        maxSeq += 1;
      }
      nextNumber = `ZA-${String(maxSeq).padStart(3, '0')}`;
    }
    usedNumbers.add(nextNumber);
    memberUpdates.push({ id: m.id, nextNumber });
    memberIdToNextNumber.set(m.id, nextNumber);
  }

  const ts = nowIso();
  const BATCH_SIZE = 5;
  for (let i = 0; i < memberUpdates.length; i += BATCH_SIZE) {
    if (getSaveIndicatorState().activeCount > 0) break;
    const batch = memberUpdates.slice(i, i + BATCH_SIZE);
    await Promise.allSettled(
      batch.map(async (item) => {
        const { error } = await supabase
          .from('members')
          .update(toSnakeRow({ membershipNumber: item.nextNumber, updatedAt: ts }))
          .eq('id', item.id);
        if (error) {
          console.warn(`Member ID shorten warning (${item.id}):`, error.message);
          return;
        }
        await Promise.allSettled([
          supabase
            .from('member_portal_profiles')
            .update(toSnakeRow({ membershipNumber: item.nextNumber, updatedAt: ts }))
            .eq('member_id', item.id),
          supabase
            .from('attendance_records')
            .update(toSnakeRow({ membershipNumber: item.nextNumber, updatedAt: ts }))
            .eq('member_id', item.id),
        ]);
      })
    );
  }

  let attendanceUpdated = 0;
  const updatedMemberIds = new Set(memberUpdates.map((u) => u.id));
  const pendingAttendanceUpdates: Array<{ id: string; preferred: string }> = [];
  for (const rec of rawAttendance) {
    if (updatedMemberIds.has(rec.memberId)) continue;
    const raw = (rec.membershipNumber || '').trim();
    const preferred =
      memberIdToNextNumber.get(rec.memberId) ||
      (raw ? formatShortMemberId(raw) : '');
    if (!preferred || preferred === '—' || raw === preferred) continue;
    pendingAttendanceUpdates.push({ id: rec.id, preferred });
  }

  for (let i = 0; i < pendingAttendanceUpdates.length; i += BATCH_SIZE) {
    if (getSaveIndicatorState().activeCount > 0) break;
    const batch = pendingAttendanceUpdates.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map((item) =>
        supabase
          .from('attendance_records')
          .update(toSnakeRow({ membershipNumber: item.preferred, updatedAt: ts }))
          .eq('id', item.id)
      )
    );
    for (const r of results) {
      if (r.status === 'fulfilled' && !r.value.error) attendanceUpdated += 1;
    }
  }

  if (memberUpdates.length > 0) {
    emitDataChange('members', 'attendance_records');
  } else if (attendanceUpdated > 0) {
    emitDataChange('attendance_records');
  }

  return { membersUpdated: memberUpdates.length, attendanceUpdated };
}

export async function lookupMemberPortalProfile(
  fullName: string,
  gender: Gender,
  assemblyName: string
): Promise<MemberPortalProfile | null> {
  assertSupabaseConfigured();
  const normalizedName = normalizePortalName(fullName);
  const canonicalAssembly = canonicalizeAssemblyName(assemblyName);
  if (normalizedName.length < 2 || canonicalAssembly.length < 2) {
    return null;
  }

  const candidateNames = [normalizedName];
  const stripped = stripLeadingTitle(normalizedName);
  if (stripped.length >= 2 && stripped !== normalizedName) {
    candidateNames.push(stripped);
  }

  for (const candidate of candidateNames) {
    const portalKey = await computeMemberPortalKey(assemblyName, gender, candidate);
    const { data, error } = await supabase.rpc('lookup_member_portal_profile', {
      p_portal_key: portalKey,
    });
    if (error) {
      handleSupabaseError(error, OperationType.GET, 'lookup_member_portal_profile');
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (row && typeof row === 'object') {
      const portalProfile = fromSnakeRow<MemberPortalProfile>(row as Record<string, unknown>);
      return {
        ...portalProfile,
        fullName: formatMemberFullName(portalProfile),
      };
    }
  }

  return null;
}

export async function getMemberStatusHistory(memberId: string): Promise<MemberStatusHistory[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('member_status_history')
    .select('*')
    .eq('member_id', memberId)
    .order('created_at', { ascending: false });

  if (error) {
    handleSupabaseError(error, OperationType.LIST, `member_status_history/${memberId}`);
  }
  return fromSnakeRows<MemberStatusHistory>(data as Record<string, unknown>[]);
}

// ------------------------------------------------------------------
// New Converts & 3-Month Follow-ups
// ------------------------------------------------------------------
export async function createConvert(
  input: Omit<NewConvert, 'id' | 'assemblyId' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Saving new convert...', async () => {
    assertSupabaseConfigured();
  const id = makeId('cnv');
  const ts = nowIso();
  const { error } = await supabase.from('converts').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      fullName: clampStr(input.fullName, 160),
      gender: input.gender,
      phone: normalizePhone(input.phone) || clampStr(input.phone, 32),
      email: input.email ? clampStr(input.email, 160) : null,
      address: input.address ? clampStr(input.address, 240) : null,
      conversionDate: clampStr(input.conversionDate, 20),
      conversionPlace: input.conversionPlace ? clampStr(input.conversionPlace, 140) : null,
      followUpLeader: input.followUpLeader ? clampStr(input.followUpLeader, 120) : null,
      shepherdingGroup: input.shepherdingGroup ? clampStr(input.shepherdingGroup, 100) : null,
      status: input.status || 'Active Follow-up',
      notes: input.notes ? clampStr(input.notes, 600) : null,
      createdByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `converts/${id}`);
  }
  emitDataChange('converts');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_CONVERT',
    module: 'New Converts',
    recordId: id,
    summary: `Registered new convert ${input.fullName}`,
  });
  return id;
  });
}

export async function addConvertFollowUp(
  convertId: string,
  input: Omit<
    ConvertFollowUp,
    'id' | 'convertId' | 'assemblyId' | 'recordedByUid' | 'recordedByName' | 'createdAt'
  >,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Saving follow-up record...', async () => {
    assertSupabaseConfigured();
  const id = makeId('cfu');
  const { error } = await supabase.from('convert_followups').insert(
    toSnakeRow({
      id,
      convertId,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      weekNumber: Math.min(12, Math.max(1, Number(input.weekNumber) || 1)),
      activityType: input.activityType,
      activityDate: clampStr(input.activityDate, 20),
      outcome: clampStr(input.outcome, 200),
      notes: input.notes ? clampStr(input.notes, 500) : null,
      recordedByUid: actor.uid,
      recordedByName: actor.displayName,
      createdAt: nowIso(),
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `convert_followups/${id}`);
  }
  });
}

export async function getConvertFollowUps(convertId: string): Promise<ConvertFollowUp[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('convert_followups')
    .select('*')
    .eq('convert_id', convertId)
    .order('week_number', { ascending: true });

  if (error) {
    handleSupabaseError(error, OperationType.LIST, `convert_followups/${convertId}`);
  }
  return fromSnakeRows<ConvertFollowUp>(data as Record<string, unknown>[]);
}

export async function convertNewConvertToMember(
  convert: NewConvert,
  actor: UserProfile
): Promise<{ memberId: string; membershipNumber: string }> {
  return withSaveLoader('Transferring convert to members...', async () => {
    const parts = convert.fullName.trim().split(/\s+/);
  const firstName = parts[0] || convert.fullName;
  const surname = parts.length > 1 ? parts.slice(1).join(' ') : 'Member';
  const { id: memberId, membershipNumber } = await createMember(
    {
      firstName,
      surname,
      gender: convert.gender,
      primaryPhone: convert.phone,
      email: convert.email,
      residentialAddress: convert.address,
      shepherdingGroup: convert.shepherdingGroup,
      linkedConvertId: convert.id,
      officerClass: 'Member',
      membershipStatus: 'Active',
      waterBaptised: false,
      holySpiritBaptised: false,
      isSuspended: false,
      isSchooling: false,
      onboardingComplete: true,
      membershipClassCompleted: true,
      notes: `Converted from New Convert record (${convert.conversionDate}). ${convert.notes || ''}`.trim(),
    },
    actor
  );

  const { error } = await supabase
    .from('converts')
    .update(
      toSnakeRow({
        status: 'Converted to Member',
        linkedMemberId: memberId,
        updatedAt: nowIso(),
      })
    )
    .eq('id', convert.id);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `converts/${convert.id}`);
  }
  emitDataChange('converts');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CONVERT_TO_MEMBER',
    module: 'New Converts',
    recordId: convert.id,
    summary: `Converted ${convert.fullName} into Member ${membershipNumber}`,
  });
  return { memberId, membershipNumber };
  });
}

// ------------------------------------------------------------------
// Visitors & Follow-ups
// ------------------------------------------------------------------
export async function createVisitor(
  input: Omit<Visitor, 'id' | 'assemblyId' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Saving visitor record...', async () => {
    assertSupabaseConfigured();
  const id = makeId('vis');
  const ts = nowIso();
  const { error } = await supabase.from('visitors').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      fullName: clampStr(input.fullName, 160),
      gender: input.gender,
      phone: normalizePhone(input.phone) || clampStr(input.phone, 32),
      email: input.email ? clampStr(input.email, 160) : null,
      address: input.address ? clampStr(input.address, 240) : null,
      firstVisitDate: clampStr(input.firstVisitDate, 20),
      lastVisitDate: clampStr(input.lastVisitDate || input.firstVisitDate, 20),
      visitCount: Math.max(1, Number(input.visitCount) || 1),
      serviceAttended: input.serviceAttended ? clampStr(input.serviceAttended, 120) : null,
      invitingMember: input.invitingMember ? clampStr(input.invitingMember, 120) : null,
      followUpLeader: input.followUpLeader ? clampStr(input.followUpLeader, 120) : null,
      followUpStatus: input.followUpStatus || 'Pending',
      notes: input.notes ? clampStr(input.notes, 600) : null,
      createdByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `visitors/${id}`);
  }
  emitDataChange('visitors');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_VISITOR',
    module: 'Visitors',
    recordId: id,
    summary: `Recorded visitor ${input.fullName}`,
  });
  return id;
  });
}

export async function addVisitorFollowUp(
  visitor: Visitor,
  input: Omit<
    VisitorFollowUp,
    'id' | 'visitorId' | 'assemblyId' | 'recordedByUid' | 'recordedByName' | 'createdAt'
  >,
  nextStatus: Visitor['followUpStatus'],
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Saving visitor follow-up...', async () => {
    assertSupabaseConfigured();
  const id = makeId('vfu');
  const ts = nowIso();
  const { error: fuErr } = await supabase.from('visitor_followups').insert(
    toSnakeRow({
      id,
      visitorId: visitor.id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      activityType: input.activityType,
      activityDate: clampStr(input.activityDate, 20),
      outcome: clampStr(input.outcome, 200),
      notes: input.notes ? clampStr(input.notes, 500) : null,
      recordedByUid: actor.uid,
      recordedByName: actor.displayName,
      createdAt: ts,
    })
  );
  if (fuErr) {
    handleSupabaseError(fuErr, OperationType.CREATE, `visitor_followups/${id}`);
  }

  const updates: Record<string, unknown> = {
    followUpStatus: nextStatus,
    updatedAt: ts,
  };
  if (input.activityType === 'Repeat Service Visit') {
    updates.visitCount = (visitor.visitCount || 1) + 1;
    updates.lastVisitDate = input.activityDate;
  }
  const { error: upErr } = await supabase
    .from('visitors')
    .update(toSnakeRow(updates))
    .eq('id', visitor.id);

  if (upErr) {
    handleSupabaseError(upErr, OperationType.UPDATE, `visitors/${visitor.id}`);
  }
  emitDataChange('visitors');
  });
}

export async function getVisitorFollowUps(visitorId: string): Promise<VisitorFollowUp[]> {
  assertSupabaseConfigured();
  const { data, error } = await supabase
    .from('visitor_followups')
    .select('*')
    .eq('visitor_id', visitorId)
    .order('activity_date', { ascending: false });

  if (error) {
    handleSupabaseError(error, OperationType.LIST, `visitor_followups/${visitorId}`);
  }
  return fromSnakeRows<VisitorFollowUp>(data as Record<string, unknown>[]);
}

export async function convertVisitorToMember(
  visitor: Visitor,
  actor: UserProfile
): Promise<{ memberId: string; membershipNumber: string }> {
  return withSaveLoader('Transferring visitor to members...', async () => {
    const parts = visitor.fullName.trim().split(/\s+/);
  const firstName = parts[0] || visitor.fullName;
  const surname = parts.length > 1 ? parts.slice(1).join(' ') : 'Member';
  const { id: memberId, membershipNumber } = await createMember(
    {
      firstName,
      surname,
      gender: visitor.gender,
      primaryPhone: visitor.phone,
      email: visitor.email,
      residentialAddress: visitor.address,
      linkedVisitorId: visitor.id,
      officerClass: 'Member',
      membershipStatus: 'Active',
      waterBaptised: false,
      holySpiritBaptised: false,
      isSuspended: false,
      isSchooling: false,
      onboardingComplete: true,
      notes: `Converted from Visitor (First visit: ${visitor.firstVisitDate}, Visits: ${visitor.visitCount}).`,
    },
    actor
  );

  const { error } = await supabase
    .from('visitors')
    .update(
      toSnakeRow({
        followUpStatus: 'Converted to Member',
        linkedMemberId: memberId,
        updatedAt: nowIso(),
      })
    )
    .eq('id', visitor.id);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `visitors/${visitor.id}`);
  }
  emitDataChange('visitors');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CONVERT_VISITOR_TO_MEMBER',
    module: 'Visitors',
    recordId: visitor.id,
    summary: `Converted visitor ${visitor.fullName} into Member ${membershipNumber}`,
  });
  return { memberId, membershipNumber };
  });
}

// ------------------------------------------------------------------
// Children Ministry
// ------------------------------------------------------------------
export async function createChildProfile(
  input: Omit<ChildProfile, 'id' | 'assemblyId' | 'archived' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Saving child profile...', async () => {
    assertSupabaseConfigured();
  const id = makeId('chd');
  const ts = nowIso();
  const { error } = await supabase.from('children').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      fullName: clampStr(input.fullName, 160),
      dateOfBirth: clampStr(input.dateOfBirth, 20),
      gender: input.gender,
      guardianMemberId: input.guardianMemberId ? clampStr(input.guardianMemberId, 128) : null,
      guardianName: clampStr(input.guardianName, 140),
      guardianPhone: normalizePhone(input.guardianPhone) || clampStr(input.guardianPhone, 32),
      guardianRelationship: input.guardianRelationship
        ? clampStr(input.guardianRelationship, 60)
        : null,
      classDepartment: input.classDepartment,
      dedicatedOrBaptised: Boolean(input.dedicatedOrBaptised),
      attendanceCount: Math.max(0, Number(input.attendanceCount) || 0),
      medicalOrMinistryNotes: input.medicalOrMinistryNotes
        ? clampStr(input.medicalOrMinistryNotes, 600)
        : null,
      archived: false,
      createdByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `children/${id}`);
  }
  emitDataChange('children');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_CHILD',
    module: 'Children',
    recordId: id,
    summary: `Registered child profile ${input.fullName} (${input.classDepartment})`,
  });
  return id;
  });
}

export async function incrementChildAttendance(child: ChildProfile): Promise<void> {
  return withSaveLoader('Saving child attendance...', async () => {
    assertSupabaseConfigured();
    const { error } = await supabase
      .from('children')
      .update(
        toSnakeRow({
          attendanceCount: (child.attendanceCount || 0) + 1,
          updatedAt: nowIso(),
        })
      )
      .eq('id', child.id);

    if (error) {
      handleSupabaseError(error, OperationType.UPDATE, `children/${child.id}`);
    }
    emitDataChange('children');
  });
}

// ------------------------------------------------------------------
// Water Baptism
// ------------------------------------------------------------------
export async function createBaptismRecord(
  input: Omit<
    BaptismRecord,
    'id' | 'assemblyId' | 'certificateNumber' | 'createdByUid' | 'createdAt' | 'updatedAt'
  >,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Saving baptism record...', async () => {
    assertSupabaseConfigured();
  const id = makeId('bap');
  const certificateNumber =
    input.status === 'Baptised' ? await nextSequentialCode('baptisms', 'COP-BAP') : undefined;
  const ts = nowIso();

  const { error } = await supabase.from('baptisms').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      candidateName: clampStr(input.candidateName, 160),
      memberId: input.memberId ? clampStr(input.memberId, 128) : null,
      baptismDate: clampStr(input.baptismDate, 20),
      venue: clampStr(input.venue, 160),
      officiatingMinister: clampStr(input.officiatingMinister, 140),
      district: input.district ? clampStr(input.district, 120) : null,
      status: input.status,
      certificateNumber: certificateNumber || null,
      notes: input.notes ? clampStr(input.notes, 500) : null,
      createdByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `baptisms/${id}`);
  }

  if (input.status === 'Baptised' && input.memberId) {
    await supabase
      .from('members')
      .update(
        toSnakeRow({
          waterBaptised: true,
          waterBaptismDate: clampStr(input.baptismDate, 20),
          baptismMinister: clampStr(input.officiatingMinister, 120),
          baptismDistrict: clampStr(input.district || 'Zion Central District', 100),
          updatedAt: ts,
        })
      )
      .eq('id', input.memberId);
    emitDataChange('members');
  }

  emitDataChange('baptisms');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_BAPTISM',
    module: 'Water Baptism',
    recordId: id,
    summary: `Registered baptism record for ${input.candidateName} (${input.status})`,
  });
  return id;
  });
}

export async function markBaptismCompleted(record: BaptismRecord, actor: UserProfile): Promise<void> {
  return withSaveLoader('Updating baptism certificate...', async () => {
    assertSupabaseConfigured();
  const cert = record.certificateNumber || (await nextSequentialCode('baptisms', 'COP-BAP'));
  const ts = nowIso();

  const { error } = await supabase
    .from('baptisms')
    .update(
      toSnakeRow({
        status: 'Baptised',
        certificateNumber: cert,
        updatedAt: ts,
      })
    )
    .eq('id', record.id);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `baptisms/${record.id}`);
  }

  if (record.memberId) {
    await supabase
      .from('members')
      .update(
        toSnakeRow({
          waterBaptised: true,
          waterBaptismDate: record.baptismDate,
          baptismMinister: record.officiatingMinister,
          baptismDistrict: record.district || 'Zion Central District',
          updatedAt: ts,
        })
      )
      .eq('id', record.memberId);
    emitDataChange('members');
  }

  emitDataChange('baptisms');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'COMPLETE_BAPTISM',
    module: 'Water Baptism',
    recordId: record.id,
    summary: `Issued Water Baptism Certificate ${cert} to ${record.candidateName}`,
  });
  });
}

// ------------------------------------------------------------------
// Attendance Tracking (Duplicate-Safe & Opaque QR Token)
// ------------------------------------------------------------------
export async function createAttendanceSession(
  input: { title: string; serviceCategory: string; sessionDate: string; startTime?: string },
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Opening attendance session...', async () => {
    assertSupabaseConfigured();
  const id = makeId('ses');
  const qrToken = `ZION-${generateOpaqueToken(20)}`;
  const qrExpiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
  const ts = nowIso();

  const { error } = await supabase.from('attendance_sessions').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      title: clampStr(input.title, 160),
      serviceCategory: clampStr(input.serviceCategory, 80),
      sessionDate: clampStr(input.sessionDate, 20),
      startTime: input.startTime ? clampStr(input.startTime, 20) : null,
      status: 'Open',
      qrToken,
      qrExpiresAt,
      presentCount: 0,
      createdByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `attendance_sessions/${id}`);
  }
  emitDataChange('attendance_sessions');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_SESSION',
    module: 'Attendance',
    recordId: id,
    summary: `Opened attendance session "${input.title}" (${input.sessionDate})`,
  });
  return id;
  });
}

export async function closeAttendanceSession(
  session: AttendanceSession,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Closing attendance session...', async () => {
    assertSupabaseConfigured();
  const { error } = await supabase
    .from('attendance_sessions')
    .update(toSnakeRow({ status: 'Closed', updatedAt: nowIso() }))
    .eq('id', session.id);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `attendance_sessions/${session.id}`);
  }
  emitDataChange('attendance_sessions');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CLOSE_SESSION',
    module: 'Attendance',
    recordId: session.id,
    summary: `Closed attendance session "${session.title}"`,
  });
  });
}

export async function checkInMemberToSession(params: {
  session: AttendanceSession;
  member: Member;
  method: 'Manual' | 'QR' | 'Mobile';
  providedQrToken?: string;
  actor: UserProfile;
}): Promise<{ duplicate: boolean }> {
  return withSaveLoader('Saving attendance check-in...', async () => {
    assertSupabaseConfigured();
  const { session, member, method, providedQrToken, actor } = params;
  if (session.status !== 'Open') {
    throw new Error('Attendance session is closed.');
  }
  if (method === 'QR') {
    if (!providedQrToken || providedQrToken.trim() !== session.qrToken) {
      throw new Error('Invalid QR session token.');
    }
    if (new Date(session.qrExpiresAt).getTime() < Date.now()) {
      throw new Error('QR session token has expired. Rotate the session QR token first.');
    }
  }

  const recordId = `${session.id}_${member.id}`;
  const ts = nowIso();

  const { error: insertErr } = await supabase.from('attendance_records').insert(
    toSnakeRow({
      id: recordId,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      sessionId: session.id,
      memberId: member.id,
      memberName: clampStr(member.fullName, 160),
      membershipNumber: clampStr(formatShortMemberId(member.membershipNumber), 40),
      checkInMethod: method,
      status: 'Present',
      recordedByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );

  if (insertErr) {
    if (insertErr.code === '23505') {
      return { duplicate: true };
    }
    handleSupabaseError(insertErr, OperationType.CREATE, `attendance_records/${recordId}`);
  }

  const { count } = await supabase
    .from('attendance_records')
    .select('id', { count: 'exact', head: true })
    .eq('session_id', session.id);

  await supabase
    .from('attendance_sessions')
    .update(
      toSnakeRow({
        presentCount: count ?? (session.presentCount || 0) + 1,
        updatedAt: ts,
      })
    )
    .eq('id', session.id);

  emitDataChange('attendance_records', 'attendance_sessions');
  return { duplicate: false };
  });
}

export async function correctAttendanceRecord(
  record: AttendanceRecord,
  newStatus: AttendanceRecord['status'],
  reason: string,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Saving attendance correction...', async () => {
    assertSupabaseConfigured();
  if (reason.trim().length < 3) {
    throw new Error('A correction reason (at least 3 characters) is required.');
  }
  const { error } = await supabase
    .from('attendance_records')
    .update(
      toSnakeRow({
        previousStatus: record.status,
        status: newStatus,
        correctionReason: clampStr(reason, 300),
        correctedByUid: actor.uid,
        updatedAt: nowIso(),
      })
    )
    .eq('id', record.id);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `attendance_records/${record.id}`);
  }
  emitDataChange('attendance_records');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CORRECT_ATTENDANCE',
    module: 'Attendance',
    recordId: record.id,
    summary: `Corrected ${record.memberName} from ${record.status} to ${newStatus}: ${reason}`,
  });
  });
}

// ------------------------------------------------------------------
// Finance & Double-Entry Accounting
// ------------------------------------------------------------------
function roundCurrency(val: number): number {
  return Math.round(val * 100) / 100;
}

export async function saveIncomeCategories(
  categories: IncomeCategoryOption[],
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Saving income categories...', async () => {
    assertSupabaseConfigured();
  const cleaned = categories
    .map((c) => ({
      label: clampStr(c.label.trim(), 80),
      accountCode: clampStr(c.accountCode.trim(), 24),
    }))
    .filter((c) => c.label.length >= 2 && c.accountCode.length >= 2)
    .slice(0, 40);

  if (cleaned.length === 0) {
    throw new Error('At least one income category must remain.');
  }

  const { error } = await supabase
    .from('church_settings')
    .update(
      toSnakeRow({
        incomeCategories: cleaned,
        updatedByUid: actor.uid,
        updatedAt: nowIso(),
      })
    )
    .eq('id', DEFAULT_ASSEMBLY_ID);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `church_settings/${DEFAULT_ASSEMBLY_ID}`);
  }
  emitDataChange('church_settings');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_INCOME_CATEGORIES',
    module: 'Finance',
    recordId: DEFAULT_ASSEMBLY_ID,
    summary: `Updated income categories list (${cleaned.length} active categories)`,
  });
  });
}

export interface IncomeReceiptInput {
  transactionDate: string;
  week?: ReceiptWeek;
  weekType?: WeekType;
  paymentMethod: PaymentMethod;
  payerName?: string;
  memberId?: string;
  debitAccountCode: string;
  debitAccountName: string;
  notes?: string;
  items?: FinanceReceiptItem[];
  category?: string;
  ministryAccount?: string;
  amount?: number;
  creditAccountCode?: string;
  creditAccountName?: string;
}

function normalizeReceiptPayload(input: IncomeReceiptInput) {
  const rawItems: FinanceReceiptItem[] =
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            category: input.category || 'Freewill Offering',
            creditAccountCode: input.creditAccountCode || '4030',
            creditAccountName: input.creditAccountName || input.category || 'Freewill Offering',
            ministryAccount: input.ministryAccount || 'General Assembly',
            amount: Number(input.amount || 0),
          },
        ];

  if (rawItems.length === 0 || rawItems.length > 25) {
    throw new Error('A receipt must contain between 1 and 25 income line items.');
  }

  const normalizedItems: FinanceReceiptItem[] = rawItems.map((item) => {
    const amt = roundCurrency(Number(item.amount));
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error(`Income amount for ${item.category || 'item'} must be greater than zero.`);
    }
    return {
      category: clampStr(item.category.trim(), 80),
      creditAccountCode: clampStr(item.creditAccountCode.trim(), 24),
      creditAccountName: clampStr(item.creditAccountName.trim(), 120),
      ministryAccount: clampStr(item.ministryAccount || 'General Assembly', 60),
      amount: amt,
    };
  });

  const totalAmount = roundCurrency(
    normalizedItems.reduce((sum, item) => sum + item.amount, 0)
  );
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error('Total receipt amount must be greater than zero.');
  }

  const validWeek =
    input.week && (RECEIPT_WEEKS as readonly string[]).includes(input.week)
      ? input.week
      : undefined;

  const validWeekType =
    input.weekType && (WEEK_TYPES as readonly string[]).includes(input.weekType)
      ? input.weekType
      : undefined;

  const summaryCategory =
    normalizedItems.length === 1
      ? normalizedItems[0].category
      : clampStr(`${normalizedItems[0].category} + ${normalizedItems.length - 1} more`, 80);

  const summaryCreditCode =
    normalizedItems.length === 1 ? normalizedItems[0].creditAccountCode : 'MULTI';

  const summaryMinistry =
    normalizedItems.length === 1
      ? normalizedItems[0].ministryAccount || 'General Assembly'
      : 'General Assembly';

  const contextTagParts = [validWeek, validWeekType].filter(Boolean);
  const contextSuffix = contextTagParts.length > 0 ? ` · ${contextTagParts.join(' · ')}` : '';

  const lines: JournalLine[] = [
    {
      accountCode: input.debitAccountCode,
      accountName: input.debitAccountName,
      debit: totalAmount,
      credit: 0,
      memo: clampStr(`${summaryCategory} (${input.paymentMethod}${contextSuffix})`, 200),
    },
    ...normalizedItems.map((item) => ({
      accountCode: item.creditAccountCode,
      accountName: item.creditAccountName,
      debit: 0,
      credit: item.amount,
      memo: clampStr(
        `${item.category}${isMinistryAccountCode(item.creditAccountCode) && item.ministryAccount ? ` (${item.ministryAccount})` : ''}${input.payerName ? ` — ${input.payerName}` : ''}${contextSuffix}`,
        200
      ),
    })),
  ];

  return {
    normalizedItems,
    totalAmount,
    validWeek,
    validWeekType,
    summaryCategory,
    summaryCreditCode,
    summaryMinistry,
    contextTagParts,
    lines,
  };
}

export async function postIncomeReceipt(
  input: IncomeReceiptInput,
  actor: UserProfile
): Promise<{ receiptNumber: string; entryNumber: string; transactionId: string }> {
  return withSaveLoader('Saving income receipt...', async () => {
    assertSupabaseConfigured();
  const {
    normalizedItems,
    totalAmount,
    validWeek,
    validWeekType,
    summaryCategory,
    summaryCreditCode,
    summaryMinistry,
    contextTagParts,
    lines,
  } = normalizeReceiptPayload(input);

  const receiptNumber = await nextSequentialCode('receipts', 'RCP');
  const entryNumber = await nextSequentialCode('journals', 'JE');
  const txId = makeId('tx');
  const jeId = makeId('je');
  const ts = nowIso();
  const contextParen = contextTagParts.length > 0 ? ` (${contextTagParts.join(' · ')})` : '';

  const { error: jeErr } = await supabase.from('journal_entries').insert(
    toSnakeRow({
      id: jeId,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      entryNumber,
      entryDate: clampStr(input.transactionDate, 20),
      description: clampStr(
        `Income Receipt ${receiptNumber} — ${summaryCategory}${contextParen}`,
        300
      ),
      referenceType: 'Receipt',
      referenceId: txId,
      status: 'Posted',
      totalDebit: totalAmount,
      totalCredit: totalAmount,
      lines,
      idempotencyKey: `rcp_${receiptNumber}_${jeId}`,
      postedByUid: actor.uid,
      postedByName: actor.displayName,
      createdAt: ts,
    })
  );
  if (jeErr) {
    handleSupabaseError(jeErr, OperationType.CREATE, `journal_entries/${jeId}`);
  }

  const { error: txErr } = await supabase.from('transactions').insert(
    toSnakeRow({
      id: txId,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      receiptNumber,
      transactionDate: clampStr(input.transactionDate, 20),
      week: validWeek || null,
      weekType: validWeekType || null,
      category: summaryCategory,
      ministryAccount: summaryMinistry,
      amount: totalAmount,
      items: normalizedItems,
      paymentMethod: input.paymentMethod,
      payerName: input.payerName?.trim() ? clampStr(input.payerName.trim(), 140) : null,
      memberId: input.memberId ? clampStr(input.memberId, 128) : null,
      debitAccountCode: input.debitAccountCode,
      creditAccountCode: summaryCreditCode,
      status: 'Posted',
      journalEntryId: jeId,
      notes: input.notes?.trim() ? clampStr(input.notes.trim(), 400) : null,
      recordedByUid: actor.uid,
      recordedByName: actor.displayName,
      createdAt: ts,
    })
  );
  if (txErr) {
    await supabase.from('journal_entries').delete().eq('id', jeId);
    handleSupabaseError(txErr, OperationType.CREATE, `transactions/${txId}`);
  }

  emitDataChange('transactions', 'journal_entries');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'POST_RECEIPT',
    module: 'Finance',
    recordId: txId,
    summary: `Posted ${receiptNumber} (${summaryCategory}${contextParen}) for GHS ${totalAmount.toFixed(2)} via ${entryNumber}`,
  });
  return { receiptNumber, entryNumber, transactionId: txId };
  });
}

export async function updateIncomeReceipt(
  existingTx: FinanceTransaction,
  input: IncomeReceiptInput,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Updating income receipt...', async () => {
    assertSupabaseConfigured();
  if (existingTx.status !== 'Posted') {
    throw new Error('Only Posted income receipts can be edited.');
  }

  const {
    normalizedItems,
    totalAmount,
    validWeek,
    validWeekType,
    summaryCategory,
    summaryCreditCode,
    summaryMinistry,
    contextTagParts,
    lines,
  } = normalizeReceiptPayload(input);

  const contextParen = contextTagParts.length > 0 ? ` (${contextTagParts.join(' · ')})` : '';

  const { error: txErr } = await supabase
    .from('transactions')
    .update(
      toSnakeRow({
        transactionDate: clampStr(input.transactionDate, 20),
        week: validWeek ?? null,
        weekType: validWeekType ?? null,
        category: summaryCategory,
        ministryAccount: summaryMinistry,
        amount: totalAmount,
        items: normalizedItems,
        paymentMethod: input.paymentMethod,
        payerName: input.payerName?.trim() ? clampStr(input.payerName.trim(), 140) : null,
        debitAccountCode: input.debitAccountCode,
        creditAccountCode: summaryCreditCode,
        notes: input.notes?.trim() ? clampStr(input.notes.trim(), 400) : null,
      })
    )
    .eq('id', existingTx.id);

  if (txErr) {
    handleSupabaseError(txErr, OperationType.UPDATE, `transactions/${existingTx.id}`);
  }

  if (existingTx.journalEntryId) {
    await supabase
      .from('journal_entries')
      .update(
        toSnakeRow({
          entryDate: clampStr(input.transactionDate, 20),
          description: clampStr(
            `Income Receipt ${existingTx.receiptNumber} — ${summaryCategory}${contextParen}`,
            300
          ),
          totalDebit: totalAmount,
          totalCredit: totalAmount,
          lines,
        })
      )
      .eq('id', existingTx.journalEntryId);
  }

  emitDataChange('transactions', 'journal_entries');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'EDIT_RECEIPT',
    module: 'Finance',
    recordId: existingTx.id,
    summary: `Updated ${existingTx.receiptNumber} (${summaryCategory}${contextParen}) to GHS ${totalAmount.toFixed(2)}`,
  });
  });
}

export async function deleteIncomeReceipt(
  tx: FinanceTransaction,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Removing income receipt...', async () => {
    assertSupabaseConfigured();
  const { error: txErr } = await supabase.from('transactions').delete().eq('id', tx.id);
  if (txErr) {
    handleSupabaseError(txErr, OperationType.DELETE, `transactions/${tx.id}`);
  }

  if (tx.journalEntryId) {
    await supabase.from('journal_entries').delete().eq('id', tx.journalEntryId);
  }

  emitDataChange('transactions', 'journal_entries');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DELETE_RECEIPT',
    module: 'Finance',
    recordId: tx.id,
    summary: `Deleted Income Receipt ${tx.receiptNumber} (${tx.category}) for GHS ${tx.amount.toFixed(2)}`,
  });
  });
}

export type VoucherSubmissionMode = 'post_now' | 'submit' | 'draft';

export interface PaymentVoucherInput {
  voucherDate: string;
  payeeName: string;
  chequeNumber?: string;
  creditAccountCode: string;
  ministryAccount?: string;
  postMode?: VoucherSubmissionMode;
  submitImmediately?: boolean;
  items?: PaymentVoucherItem[];
  description?: string;
  expenseAccountCode?: string;
  amount?: number;
}

function buildVoucherJournalPayload(params: {
  voucherId: string;
  voucherNumber: string;
  voucherDate: string;
  payeeName: string;
  chequeNumber?: string;
  creditAccountCode: string;
  items: PaymentVoucherItem[];
  accounts: ChartAccount[];
  actor: UserProfile;
  entryNumber: string;
  jeId: string;
}) {
  const {
    voucherId,
    voucherNumber,
    voucherDate,
    payeeName,
    chequeNumber,
    creditAccountCode,
    items,
    accounts,
    actor,
    entryNumber,
    jeId,
  } = params;

  const crAcc =
    accounts.find((a) => a.code === creditAccountCode) ||
    DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === creditAccountCode);

  const totalAmount = roundCurrency(
    items.reduce((sum, item) => sum + roundCurrency(Number(item.amount)), 0)
  );
  const chequeTag = chequeNumber ? ` · Chq #${chequeNumber}` : '';

  const lines: JournalLine[] = [
    ...items.map((item) => {
      const accName =
        accounts.find((a) => a.code === item.debitAccountCode)?.name ||
        item.debitAccountName ||
        DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === item.debitAccountCode)?.name ||
        item.debitAccountCode;
      return {
        accountCode: item.debitAccountCode,
        accountName: accName,
        debit: roundCurrency(Number(item.amount)),
        credit: 0,
        memo: clampStr(`${item.description}${chequeTag}`, 200),
      };
    }),
    {
      accountCode: creditAccountCode,
      accountName: crAcc?.name || creditAccountCode,
      debit: 0,
      credit: totalAmount,
      memo: clampStr(`Payment to ${payeeName}${chequeTag}`, 200),
    },
  ];

  return {
    totalAmount,
    chequeTag,
    journalDoc: {
      id: jeId,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      entryNumber,
      entryDate: voucherDate,
      description: clampStr(
        `Payment Voucher ${voucherNumber} — ${payeeName}${chequeTag}`,
        300
      ),
      referenceType: 'Voucher' as const,
      referenceId: voucherId,
      status: 'Posted' as const,
      totalDebit: totalAmount,
      totalCredit: totalAmount,
      lines,
      idempotencyKey: `pv_${voucherNumber}_${jeId}`,
      postedByUid: actor.uid,
      postedByName: actor.displayName,
      createdAt: nowIso(),
    },
  };
}

function normalizeVoucherPayload(input: PaymentVoucherInput) {
  const payeeName = clampStr((input.payeeName || '').trim(), 140);
  if (payeeName.length < 2) {
    throw new Error('Payee name must be at least 2 characters.');
  }

  const rawItems: PaymentVoucherItem[] =
    input.items && input.items.length > 0
      ? input.items
      : [
          {
            description: (input.description || '').trim(),
            debitAccountCode: input.expenseAccountCode || '5010',
            debitAccountName: input.expenseAccountCode || '5010',
            amount: Number(input.amount || 0),
          },
        ];

  if (rawItems.length === 0 || rawItems.length > 25) {
    throw new Error('A payment voucher must contain between 1 and 25 line entries.');
  }

  const normalizedItems: PaymentVoucherItem[] = rawItems.map((item, idx) => {
    const desc = clampStr((item.description || '').trim(), 240);
    if (desc.length < 2) {
      throw new Error(
        `Item description / narration for line #${idx + 1} must be at least 2 characters.`
      );
    }
    const amt = roundCurrency(Number(item.amount));
    if (!Number.isFinite(amt) || amt <= 0) {
      throw new Error(`Amount for line #${idx + 1} must be greater than zero.`);
    }
    const code = clampStr((item.debitAccountCode || '').trim(), 24);
    if (code.length < 2) {
      throw new Error(`Select a valid debit account for line #${idx + 1}.`);
    }
    const defaultMeta = DEFAULT_CHART_OF_ACCOUNTS.find((a) => a.code === code);
    const name = clampStr((item.debitAccountName || defaultMeta?.name || code).trim(), 120);
    return {
      description: desc,
      debitAccountCode: code,
      debitAccountName: name,
      amount: amt,
    };
  });

  const totalAmount = roundCurrency(
    normalizedItems.reduce((sum, item) => sum + item.amount, 0)
  );
  if (!Number.isFinite(totalAmount) || totalAmount <= 0) {
    throw new Error('Total voucher amount must be greater than zero.');
  }

  const summaryDescription =
    normalizedItems.length === 1
      ? clampStr(normalizedItems[0].description, 400)
      : clampStr(
          `${normalizedItems[0].description} (+${normalizedItems.length - 1} more ${normalizedItems.length - 1 === 1 ? 'entry' : 'entries'})`,
          400
        );

  const uniqueDebitCodes = new Set(normalizedItems.map((i) => i.debitAccountCode));
  const summaryDebitCode =
    uniqueDebitCodes.size === 1 ? normalizedItems[0].debitAccountCode : 'MULTI';

  const chequeNumber = input.chequeNumber?.trim()
    ? clampStr(input.chequeNumber.trim(), 40)
    : undefined;

  return {
    payeeName,
    chequeNumber,
    normalizedItems,
    totalAmount,
    summaryDescription,
    summaryDebitCode,
  };
}

function resolveVoucherMode(input: PaymentVoucherInput, actor: UserProfile): VoucherSubmissionMode {
  const requested: VoucherSubmissionMode =
    input.postMode ?? (input.submitImmediately ? 'submit' : 'draft');
  if (requested === 'post_now' && actor.role !== 'admin') {
    return 'submit';
  }
  return requested;
}

export async function createPaymentVoucher(
  input: PaymentVoucherInput,
  actor: UserProfile,
  accounts: ChartAccount[] = []
): Promise<{
  id: string;
  voucherNumber: string;
  entryNumber?: string;
  status: 'draft' | 'submitted' | 'posted';
}> {
  return withSaveLoader('Saving payment voucher...', async () => {
    assertSupabaseConfigured();
  const {
    payeeName,
    chequeNumber,
    normalizedItems,
    totalAmount,
    summaryDescription,
    summaryDebitCode,
  } = normalizeVoucherPayload(input);

  const mode = resolveVoucherMode(input, actor);
  const voucherNumber = await nextSequentialCode('vouchers', 'PV');
  const id = makeId('pv');
  const voucherDate = clampStr(input.voucherDate, 20);
  const creditAccountCode = clampStr(input.creditAccountCode, 24);
  const ministryAccount = clampStr(input.ministryAccount || 'General Assembly', 60);
  const ts = nowIso();

  if (mode === 'post_now') {
    const entryNumber = await nextSequentialCode('journals', 'JE');
    const jeId = makeId('je');
    const { journalDoc, chequeTag } = buildVoucherJournalPayload({
      voucherId: id,
      voucherNumber,
      voucherDate,
      payeeName,
      chequeNumber,
      creditAccountCode,
      items: normalizedItems,
      accounts,
      actor,
      entryNumber,
      jeId,
    });

    const { error: jeErr } = await supabase
      .from('journal_entries')
      .insert(toSnakeRow(journalDoc as unknown as Record<string, unknown>));
    if (jeErr) {
      handleSupabaseError(jeErr, OperationType.CREATE, `journal_entries/${jeId}`);
    }

    const { error: pvErr } = await supabase.from('payment_vouchers').insert(
      toSnakeRow({
        id,
        assemblyId: DEFAULT_ASSEMBLY_ID,
        voucherNumber,
        voucherDate,
        payeeName,
        chequeNumber: chequeNumber || null,
        description: summaryDescription,
        expenseAccountCode: summaryDebitCode,
        creditAccountCode,
        ministryAccount,
        items: normalizedItems,
        amount: totalAmount,
        status: 'posted',
        submittedByUid: actor.uid,
        submittedByName: actor.displayName,
        firstApproverUid: actor.uid,
        firstApproverName: actor.displayName,
        journalEntryId: jeId,
        createdAt: ts,
        updatedAt: ts,
      })
    );
    if (pvErr) {
      await supabase.from('journal_entries').delete().eq('id', jeId);
      handleSupabaseError(pvErr, OperationType.CREATE, `payment_vouchers/${id}`);
    }

    emitDataChange('payment_vouchers', 'journal_entries');
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CREATE_AND_POST_VOUCHER',
      module: 'Finance',
      recordId: id,
      summary: `Created & posted payment voucher ${voucherNumber} (${normalizedItems.length} ${normalizedItems.length === 1 ? 'entry' : 'entries'}) for ${payeeName}${chequeTag} (GHS ${totalAmount.toFixed(2)}) via ${entryNumber}`,
    });
    return { id, voucherNumber, entryNumber, status: 'posted' };
  }

  const status = mode === 'submit' ? 'submitted' : 'draft';
  const { error } = await supabase.from('payment_vouchers').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      voucherNumber,
      voucherDate,
      payeeName,
      chequeNumber: chequeNumber || null,
      description: summaryDescription,
      expenseAccountCode: summaryDebitCode,
      creditAccountCode,
      ministryAccount,
      items: normalizedItems,
      amount: totalAmount,
      status,
      submittedByUid: actor.uid,
      submittedByName: actor.displayName,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `payment_vouchers/${id}`);
  }
  emitDataChange('payment_vouchers');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_VOUCHER',
    module: 'Finance',
    recordId: id,
    summary: `Created ${status} payment voucher ${voucherNumber} (${normalizedItems.length} ${normalizedItems.length === 1 ? 'entry' : 'entries'}) for ${payeeName}${chequeNumber ? ` · Chq #${chequeNumber}` : ''} (GHS ${totalAmount.toFixed(2)})`,
  });
  return { id, voucherNumber, status };
  });
}

export async function updatePaymentVoucher(
  existingVoucher: PaymentVoucher,
  input: PaymentVoucherInput,
  actor: UserProfile,
  accounts: ChartAccount[] = []
): Promise<{ entryNumber?: string; status: 'draft' | 'submitted' | 'posted' }> {
  return withSaveLoader('Updating payment voucher...', async () => {
    assertSupabaseConfigured();
  if (existingVoucher.status !== 'draft') {
    throw new Error('Only Draft payment vouchers can be edited.');
  }

  const {
    payeeName,
    chequeNumber,
    normalizedItems,
    totalAmount,
    summaryDescription,
    summaryDebitCode,
  } = normalizeVoucherPayload(input);

  const mode = resolveVoucherMode(input, actor);
  const voucherDate = clampStr(input.voucherDate, 20);
  const creditAccountCode = clampStr(input.creditAccountCode, 24);
  const ministryAccount = clampStr(input.ministryAccount || 'General Assembly', 60);
  const ts = nowIso();

  if (mode === 'post_now') {
    const entryNumber = await nextSequentialCode('journals', 'JE');
    const jeId = makeId('je');
    const { journalDoc, chequeTag } = buildVoucherJournalPayload({
      voucherId: existingVoucher.id,
      voucherNumber: existingVoucher.voucherNumber,
      voucherDate,
      payeeName,
      chequeNumber,
      creditAccountCode,
      items: normalizedItems,
      accounts,
      actor,
      entryNumber,
      jeId,
    });

    const { error: jeErr } = await supabase
      .from('journal_entries')
      .insert(toSnakeRow(journalDoc as unknown as Record<string, unknown>));
    if (jeErr) {
      handleSupabaseError(jeErr, OperationType.CREATE, `journal_entries/${jeId}`);
    }

    const { error: pvErr } = await supabase
      .from('payment_vouchers')
      .update(
        toSnakeRow({
          voucherDate,
          payeeName,
          chequeNumber: chequeNumber ?? null,
          description: summaryDescription,
          expenseAccountCode: summaryDebitCode,
          creditAccountCode,
          ministryAccount,
          items: normalizedItems,
          amount: totalAmount,
          status: 'posted',
          firstApproverUid: actor.uid,
          firstApproverName: actor.displayName,
          journalEntryId: jeId,
          updatedAt: ts,
        })
      )
      .eq('id', existingVoucher.id);

    if (pvErr) {
      handleSupabaseError(pvErr, OperationType.UPDATE, `payment_vouchers/${existingVoucher.id}`);
    }

    emitDataChange('payment_vouchers', 'journal_entries');
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_AND_POST_VOUCHER',
      module: 'Finance',
      recordId: existingVoucher.id,
      summary: `Updated & posted draft voucher ${existingVoucher.voucherNumber} (${normalizedItems.length} entries${chequeTag}, GHS ${totalAmount.toFixed(2)}) via ${entryNumber}`,
    });
    return { entryNumber, status: 'posted' };
  }

  const status = mode === 'submit' ? 'submitted' : 'draft';
  const { error } = await supabase
    .from('payment_vouchers')
    .update(
      toSnakeRow({
        voucherDate,
        payeeName,
        chequeNumber: chequeNumber ?? null,
        description: summaryDescription,
        expenseAccountCode: summaryDebitCode,
        creditAccountCode,
        ministryAccount,
        items: normalizedItems,
        amount: totalAmount,
        status,
        updatedAt: ts,
      })
    )
    .eq('id', existingVoucher.id);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `payment_vouchers/${existingVoucher.id}`);
  }
  emitDataChange('payment_vouchers');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'UPDATE_VOUCHER',
    module: 'Finance',
    recordId: existingVoucher.id,
    summary: `Updated draft voucher ${existingVoucher.voucherNumber} (${normalizedItems.length} entries, GHS ${totalAmount.toFixed(2)})`,
  });
  return { status };
  });
}

export async function updatePostedPaymentVoucher(
  existingVoucher: PaymentVoucher,
  input: PaymentVoucherInput,
  actor: UserProfile,
  accounts: ChartAccount[] = []
): Promise<void> {
  return withSaveLoader('Updating posted voucher...', async () => {
    assertSupabaseConfigured();
  if (existingVoucher.status !== 'posted') {
    throw new Error('Only Posted payment vouchers can be updated with this operation.');
  }

  const {
    payeeName,
    chequeNumber,
    normalizedItems,
    totalAmount,
    summaryDescription,
    summaryDebitCode,
  } = normalizeVoucherPayload(input);

  const voucherDate = clampStr(input.voucherDate, 20);
  const creditAccountCode = clampStr(input.creditAccountCode, 24);
  const ministryAccount = clampStr(
    input.ministryAccount || existingVoucher.ministryAccount || 'General Assembly',
    60
  );

  const { error: pvErr } = await supabase
    .from('payment_vouchers')
    .update(
      toSnakeRow({
        voucherDate,
        payeeName,
        chequeNumber: chequeNumber ?? null,
        description: summaryDescription,
        expenseAccountCode: summaryDebitCode,
        creditAccountCode,
        ministryAccount,
        items: normalizedItems,
        amount: totalAmount,
        updatedAt: nowIso(),
      })
    )
    .eq('id', existingVoucher.id);

  if (pvErr) {
    handleSupabaseError(pvErr, OperationType.UPDATE, `payment_vouchers/${existingVoucher.id}`);
  }

  if (existingVoucher.journalEntryId) {
    const { journalDoc } = buildVoucherJournalPayload({
      voucherId: existingVoucher.id,
      voucherNumber: existingVoucher.voucherNumber,
      voucherDate,
      payeeName,
      chequeNumber,
      creditAccountCode,
      items: normalizedItems,
      accounts,
      actor,
      entryNumber: 'SYNC',
      jeId: existingVoucher.journalEntryId,
    });
    await supabase
      .from('journal_entries')
      .update(
        toSnakeRow({
          entryDate: journalDoc.entryDate,
          description: journalDoc.description,
          totalDebit: journalDoc.totalDebit,
          totalCredit: journalDoc.totalCredit,
          lines: journalDoc.lines,
        })
      )
      .eq('id', existingVoucher.journalEntryId);
  }

  emitDataChange('payment_vouchers', 'journal_entries');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'EDIT_POSTED_VOUCHER',
    module: 'Finance',
    recordId: existingVoucher.id,
    summary: `Edited posted voucher ${existingVoucher.voucherNumber} (${payeeName}, GHS ${totalAmount.toFixed(2)})`,
  });
  });
}

export async function deletePaymentVoucher(
  voucher: PaymentVoucher,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Deleting payment voucher...', async () => {
    assertSupabaseConfigured();
  if (voucher.status === 'reversed') {
    throw new Error('Reversed payment vouchers cannot be deleted.');
  }
  const { error } = await supabase.from('payment_vouchers').delete().eq('id', voucher.id);
  if (error) {
    handleSupabaseError(error, OperationType.DELETE, `payment_vouchers/${voucher.id}`);
  }
  if (voucher.journalEntryId) {
    await supabase.from('journal_entries').delete().eq('id', voucher.journalEntryId);
  }
  emitDataChange('payment_vouchers', 'journal_entries');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'DELETE_VOUCHER',
    module: 'Finance',
    recordId: voucher.id,
    summary: `Deleted ${voucher.status} payment voucher ${voucher.voucherNumber} (${voucher.payeeName}, GHS ${voucher.amount.toFixed(2)})`,
  });
  });
}

export async function deleteTithesExpenseItem(
  voucher: PaymentVoucher,
  itemIndex: number,
  actor: UserProfile,
  accounts: ChartAccount[] = []
): Promise<void> {
  return withSaveLoader('Removing tithes expense...', async () => {
    const existingItems: PaymentVoucherItem[] =
    voucher.items && voucher.items.length > 0
      ? voucher.items
      : [
          {
            description: voucher.description,
            debitAccountCode: voucher.expenseAccountCode,
            debitAccountName: voucher.expenseAccountCode,
            amount: Number(voucher.amount) || 0,
          },
        ];

  if (existingItems.length <= 1) {
    await deletePaymentVoucher(voucher, actor);
    return;
  }

  const remainingItems = existingItems.filter((_, idx) => idx !== itemIndex);
  if (remainingItems.length === 0) {
    await deletePaymentVoucher(voucher, actor);
    return;
  }

  await updatePostedPaymentVoucher(
    voucher,
    {
      voucherDate: voucher.voucherDate,
      payeeName: voucher.payeeName,
      chequeNumber: voucher.chequeNumber,
      creditAccountCode: voucher.creditAccountCode,
      ministryAccount: voucher.ministryAccount,
      items: remainingItems,
    },
    actor,
    accounts
  );
  });
}

export async function submitPaymentVoucher(
  voucher: PaymentVoucher,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Submitting voucher...', async () => {
    assertSupabaseConfigured();
  const { error } = await supabase
    .from('payment_vouchers')
    .update(toSnakeRow({ status: 'submitted', updatedAt: nowIso() }))
    .eq('id', voucher.id);
  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `payment_vouchers/${voucher.id}`);
  }
  emitDataChange('payment_vouchers');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'SUBMIT_VOUCHER',
    module: 'Finance',
    recordId: voucher.id,
    summary: `Submitted ${voucher.voucherNumber} for approval`,
  });
  });
}

export async function approvePaymentVoucher(
  voucher: PaymentVoucher,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Approving payment voucher...', async () => {
    assertSupabaseConfigured();
  if (voucher.submittedByUid === actor.uid && actor.role !== 'admin') {
    throw new Error(
      'Separation of duties violation: A second authorized officer must approve this voucher.'
    );
  }
  const { error } = await supabase
    .from('payment_vouchers')
    .update(
      toSnakeRow({
        status: 'approved',
        firstApproverUid: actor.uid,
        firstApproverName: actor.displayName,
        updatedAt: nowIso(),
      })
    )
    .eq('id', voucher.id);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `payment_vouchers/${voucher.id}`);
  }
  emitDataChange('payment_vouchers');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'APPROVE_VOUCHER',
    module: 'Finance',
    recordId: voucher.id,
    summary: `Approved payment voucher ${voucher.voucherNumber} for GHS ${voucher.amount.toFixed(2)}`,
  });
  });
}

export async function approveAndPostPaymentVoucher(
  voucher: PaymentVoucher,
  accounts: ChartAccount[],
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Posting payment voucher...', async () => {
    assertSupabaseConfigured();
  if (voucher.status !== 'submitted') {
    throw new Error('Only submitted payment vouchers can be approved and posted.');
  }
  if (voucher.submittedByUid === actor.uid && actor.role !== 'admin') {
    throw new Error(
      'Separation of duties violation: A second authorized officer must approve this voucher.'
    );
  }

  const voucherItems: PaymentVoucherItem[] =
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
            amount: roundCurrency(Number(voucher.amount)),
          },
        ];

  const entryNumber = await nextSequentialCode('journals', 'JE');
  const jeId = makeId('je');
  const { journalDoc, chequeTag } = buildVoucherJournalPayload({
    voucherId: voucher.id,
    voucherNumber: voucher.voucherNumber,
    voucherDate: voucher.voucherDate,
    payeeName: voucher.payeeName,
    chequeNumber: voucher.chequeNumber,
    creditAccountCode: voucher.creditAccountCode,
    items: voucherItems,
    accounts,
    actor,
    entryNumber,
    jeId,
  });

  const { error: jeErr } = await supabase
    .from('journal_entries')
    .insert(toSnakeRow(journalDoc as unknown as Record<string, unknown>));
  if (jeErr) {
    handleSupabaseError(jeErr, OperationType.CREATE, `journal_entries/${jeId}`);
  }

  const { error: pvErr } = await supabase
    .from('payment_vouchers')
    .update(
      toSnakeRow({
        status: 'posted',
        firstApproverUid: actor.uid,
        firstApproverName: actor.displayName,
        journalEntryId: jeId,
        updatedAt: nowIso(),
      })
    )
    .eq('id', voucher.id);

  if (pvErr) {
    handleSupabaseError(pvErr, OperationType.UPDATE, `payment_vouchers/${voucher.id}`);
  }

  emitDataChange('payment_vouchers', 'journal_entries');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'APPROVE_AND_POST_VOUCHER',
    module: 'Finance',
    recordId: voucher.id,
    summary: `Approved & posted ${voucher.voucherNumber} (${voucherItems.length} debit ${voucherItems.length === 1 ? 'line' : 'lines'}${chequeTag}) to ledger via ${entryNumber}`,
  });
  return entryNumber;
  });
}

export async function rejectPaymentVoucher(
  voucher: PaymentVoucher,
  reason: string,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Updating voucher status...', async () => {
    assertSupabaseConfigured();
  if (reason.trim().length < 3) {
    throw new Error('Rejection reason must be at least 3 characters.');
  }
  const { error } = await supabase
    .from('payment_vouchers')
    .update(
      toSnakeRow({
        status: 'rejected',
        rejectionReason: clampStr(reason, 300),
        updatedAt: nowIso(),
      })
    )
    .eq('id', voucher.id);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `payment_vouchers/${voucher.id}`);
  }
  emitDataChange('payment_vouchers');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'REJECT_VOUCHER',
    module: 'Finance',
    recordId: voucher.id,
    summary: `Rejected ${voucher.voucherNumber}: ${reason}`,
  });
  });
}

export async function postApprovedVoucherToJournal(
  voucher: PaymentVoucher,
  accounts: ChartAccount[],
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Posting voucher to ledger...', async () => {
    assertSupabaseConfigured();
  if (voucher.status !== 'approved') {
    throw new Error('Only approved payment vouchers can be posted to the double-entry ledger.');
  }

  const voucherItems: PaymentVoucherItem[] =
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
            amount: roundCurrency(Number(voucher.amount)),
          },
        ];

  const entryNumber = await nextSequentialCode('journals', 'JE');
  const jeId = makeId('je');
  const { journalDoc, chequeTag } = buildVoucherJournalPayload({
    voucherId: voucher.id,
    voucherNumber: voucher.voucherNumber,
    voucherDate: voucher.voucherDate,
    payeeName: voucher.payeeName,
    chequeNumber: voucher.chequeNumber,
    creditAccountCode: voucher.creditAccountCode,
    items: voucherItems,
    accounts,
    actor,
    entryNumber,
    jeId,
  });

  const { error: jeErr } = await supabase
    .from('journal_entries')
    .insert(toSnakeRow(journalDoc as unknown as Record<string, unknown>));
  if (jeErr) {
    handleSupabaseError(jeErr, OperationType.CREATE, `journal_entries/${jeId}`);
  }

  const { error: pvErr } = await supabase
    .from('payment_vouchers')
    .update(
      toSnakeRow({
        status: 'posted',
        journalEntryId: jeId,
        updatedAt: nowIso(),
      })
    )
    .eq('id', voucher.id);

  if (pvErr) {
    handleSupabaseError(pvErr, OperationType.UPDATE, `payment_vouchers/${voucher.id}`);
  }

  emitDataChange('payment_vouchers', 'journal_entries');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'POST_VOUCHER',
    module: 'Finance',
    recordId: voucher.id,
    summary: `Posted ${voucher.voucherNumber} (${voucherItems.length} debit ${voucherItems.length === 1 ? 'line' : 'lines'}${chequeTag}) to ledger via ${entryNumber}`,
  });
  return entryNumber;
  });
}

export async function reverseJournalEntry(
  originalEntryId: string,
  originalEntry: {
    entryNumber: string;
    description: string;
    totalDebit: number;
    totalCredit: number;
    lines: JournalLine[];
    referenceType: string;
    referenceId?: string;
  },
  reason: string,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Reversing journal entry...', async () => {
    assertSupabaseConfigured();
  const revNumber = await nextSequentialCode('journals', 'REV');
  const revId = makeId('rev');
  const ts = nowIso();
  const flippedLines: JournalLine[] = originalEntry.lines.map((line) => ({
    accountCode: line.accountCode,
    accountName: line.accountName,
    debit: line.credit,
    credit: line.debit,
    memo: `Reversal of ${originalEntry.entryNumber}: ${reason}`,
  }));

  const { error: revErr } = await supabase.from('journal_entries').insert(
    toSnakeRow({
      id: revId,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      entryNumber: revNumber,
      entryDate: todayIsoDate(),
      description: clampStr(`REVERSAL of ${originalEntry.entryNumber} — ${reason}`, 300),
      referenceType: 'Reversal',
      referenceId: originalEntryId,
      status: 'Posted',
      reversesEntryId: originalEntryId,
      totalDebit: originalEntry.totalDebit,
      totalCredit: originalEntry.totalCredit,
      lines: flippedLines,
      idempotencyKey: `rev_${originalEntryId}_${revId}`,
      postedByUid: actor.uid,
      postedByName: actor.displayName,
      createdAt: ts,
    })
  );
  if (revErr) {
    handleSupabaseError(revErr, OperationType.CREATE, `journal_entries/${revId}`);
  }

  const { error: origErr } = await supabase
    .from('journal_entries')
    .update(toSnakeRow({ status: 'Reversed', reversedByEntryId: revId }))
    .eq('id', originalEntryId);
  if (origErr) {
    handleSupabaseError(origErr, OperationType.UPDATE, `journal_entries/${originalEntryId}`);
  }

  if (originalEntry.referenceType === 'Receipt' && originalEntry.referenceId) {
    await supabase
      .from('transactions')
      .update(toSnakeRow({ status: 'Reversed' }))
      .eq('id', originalEntry.referenceId);
  }
  if (originalEntry.referenceType === 'Voucher' && originalEntry.referenceId) {
    await supabase
      .from('payment_vouchers')
      .update(toSnakeRow({ status: 'reversed', updatedAt: ts }))
      .eq('id', originalEntry.referenceId);
  }

  emitDataChange('journal_entries', 'transactions', 'payment_vouchers');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'REVERSE_JOURNAL',
    module: 'Finance',
    recordId: originalEntryId,
    summary: `Reversed ${originalEntry.entryNumber} via ${revNumber}: ${reason}`,
  });
  return revNumber;
  });
}

export async function createBankDeposit(
  input: Omit<BankDeposit, 'id' | 'assemblyId' | 'recordedByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Saving bank deposit...', async () => {
    assertSupabaseConfigured();
  const id = makeId('dep');
  const ts = nowIso();
  const { error } = await supabase.from('bank_deposits').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      depositDate: clampStr(input.depositDate, 20),
      bankName: clampStr(input.bankName, 120),
      accountNumber: input.accountNumber ? clampStr(input.accountNumber, 40) : null,
      slipReference: clampStr(input.slipReference, 60),
      amount: Number(input.amount),
      reconciled: Boolean(input.reconciled),
      reconciledDate: input.reconciled ? todayIsoDate() : null,
      notes: input.notes ? clampStr(input.notes, 400) : null,
      recordedByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `bank_deposits/${id}`);
  }
  emitDataChange('bank_deposits');
  return id;
  });
}

export async function toggleDepositReconciled(
  deposit: BankDeposit,
  actor: UserProfile
): Promise<void> {
  return withSaveLoader('Updating deposit reconciliation...', async () => {
    assertSupabaseConfigured();
  const next = !deposit.reconciled;
  const { error } = await supabase
    .from('bank_deposits')
    .update(
      toSnakeRow({
        reconciled: next,
        reconciledDate: next ? todayIsoDate() : null,
        updatedAt: nowIso(),
      })
    )
    .eq('id', deposit.id);

  if (error) {
    handleSupabaseError(error, OperationType.UPDATE, `bank_deposits/${deposit.id}`);
  }
  emitDataChange('bank_deposits');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'RECONCILE_DEPOSIT',
    module: 'Finance',
    recordId: deposit.id,
    summary: `Marked deposit ${deposit.slipReference} as ${next ? 'Reconciled' : 'Unreconciled'}`,
  });
  });
}

export async function createBudgetAllocation(
  input: Omit<BudgetAllocation, 'id' | 'assemblyId' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Saving budget allocation...', async () => {
    assertSupabaseConfigured();
  const id = makeId('bdg');
  const ts = nowIso();
  const { error } = await supabase.from('budgets').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      fiscalYear: Number(input.fiscalYear),
      period: input.period,
      accountCode: clampStr(input.accountCode, 24),
      accountName: clampStr(input.accountName, 120),
      ministryAccount: input.ministryAccount ? clampStr(input.ministryAccount, 60) : null,
      allocatedAmount: Number(input.allocatedAmount),
      notes: input.notes ? clampStr(input.notes, 300) : null,
      createdByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `budgets/${id}`);
  }
  emitDataChange('budgets');
  return id;
  });
}

// ------------------------------------------------------------------
// Assets & Maintenance
// ------------------------------------------------------------------
export async function createAsset(
  input: Omit<
    ChurchAsset,
    'id' | 'assemblyId' | 'assetCode' | 'archived' | 'createdByUid' | 'createdAt' | 'updatedAt'
  >,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Saving church asset...', async () => {
    assertSupabaseConfigured();
  const id = makeId('ast');
  const assetCode = await nextSequentialCode('assets', 'AST-ZION');
  const ts = nowIso();
  const { error } = await supabase.from('assets').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      assetCode,
      name: clampStr(input.name, 140),
      category: clampStr(input.category, 80),
      description: input.description ? clampStr(input.description, 500) : null,
      purchaseDate: clampStr(input.purchaseDate, 20),
      purchaseValue: Math.max(0, Number(input.purchaseValue) || 0),
      usefulLifeYears: Math.max(1, Number(input.usefulLifeYears) || 5),
      salvageValue: Math.max(0, Number(input.salvageValue) || 0),
      location: clampStr(input.location, 120),
      condition: input.condition,
      responsibleOfficer: input.responsibleOfficer ? clampStr(input.responsibleOfficer, 120) : null,
      warrantyExpiry: input.warrantyExpiry ? clampStr(input.warrantyExpiry, 20) : null,
      documentRef: input.documentRef ? clampStr(input.documentRef, 240) : null,
      archived: false,
      createdByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `assets/${id}`);
  }
  emitDataChange('assets');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_ASSET',
    module: 'Assets',
    recordId: id,
    summary: `Registered asset ${assetCode} (${input.name})`,
  });
  return id;
  });
}

export async function addAssetMaintenance(
  asset: ChurchAsset,
  input: Omit<
    AssetMaintenance,
    'id' | 'assemblyId' | 'assetId' | 'assetCode' | 'assetName' | 'recordedByUid' | 'createdAt' | 'updatedAt'
  >,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Saving maintenance record...', async () => {
    assertSupabaseConfigured();
  const id = makeId('mnt');
  const ts = nowIso();
  const { error } = await supabase.from('asset_maintenance').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      assetId: asset.id,
      assetCode: asset.assetCode,
      assetName: asset.name,
      maintenanceDate: clampStr(input.maintenanceDate, 20),
      maintenanceType: input.maintenanceType,
      vendorOrTechnician: input.vendorOrTechnician ? clampStr(input.vendorOrTechnician, 120) : null,
      cost: Math.max(0, Number(input.cost) || 0),
      status: input.status,
      notes: input.notes ? clampStr(input.notes, 500) : null,
      recordedByUid: actor.uid,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `asset_maintenance/${id}`);
  }
  emitDataChange('asset_maintenance');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'LOG_MAINTENANCE',
    module: 'Assets',
    recordId: asset.id,
    summary: `Logged ${input.maintenanceType} for ${asset.assetCode} (GHS ${Number(input.cost).toFixed(2)})`,
  });
  return id;
  });
}

// ------------------------------------------------------------------
// Bulk SMS Campaigns
// ------------------------------------------------------------------
export async function createSmsCampaign(
  input: Omit<
    SmsCampaign,
    'id' | 'assemblyId' | 'createdByUid' | 'createdByName' | 'createdAt' | 'updatedAt'
  >,
  actor: UserProfile
): Promise<string> {
  return withSaveLoader('Sending & saving SMS campaign...', async () => {
    assertSupabaseConfigured();
  const id = makeId('sms');
  const ts = nowIso();
  const { error } = await supabase.from('sms_campaigns').insert(
    toSnakeRow({
      id,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      title: clampStr(input.title, 140),
      templateType: input.templateType,
      audienceType: input.audienceType,
      audienceFilter: input.audienceFilter ? clampStr(input.audienceFilter, 140) : null,
      messageBody: clampStr(input.messageBody, 640),
      recipientCount: Math.max(0, Number(input.recipientCount) || 0),
      deliveredCount: Math.max(0, Number(input.deliveredCount) || 0),
      failedCount: Math.max(0, Number(input.failedCount) || 0),
      estimatedCost: Math.max(0, Number(input.estimatedCost) || 0),
      status: input.status,
      scheduledFor: input.scheduledFor ? clampStr(input.scheduledFor, 40) : null,
      providerRef: input.providerRef ? clampStr(input.providerRef, 120) : null,
      createdByUid: actor.uid,
      createdByName: actor.displayName,
      createdAt: ts,
      updatedAt: ts,
    })
  );
  if (error) {
    handleSupabaseError(error, OperationType.CREATE, `sms_campaigns/${id}`);
  }
  emitDataChange('sms_campaigns');
  await logAuditEvent({
    actorUid: actor.uid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_SMS_CAMPAIGN',
    module: 'Communications',
    recordId: id,
    summary: `Created SMS campaign "${input.title}" for ${input.recipientCount} recipients (${input.status})`,
  });
  return id;
  });
}

export async function seedSampleAssemblyData(actor: UserProfile): Promise<void> {
  return withSaveLoader('Loading sample assembly data...', async () => {
    if (actor.role !== 'admin') {
      throw new Error('Only Administrators can seed initial assembly records.');
    }

  const sampleMembers: Array<
    Omit<
      Member,
      'id' | 'assemblyId' | 'membershipNumber' | 'fullName' | 'createdByUid' | 'createdAt' | 'updatedAt' | 'archived'
    >
  > = [
    {
      title: 'Elder',
      firstName: 'Samuel',
      middleName: 'Kwame',
      surname: 'Mensah',
      dateOfBirth: '1974-05-14',
      gender: 'Male',
      maritalStatus: 'Married',
      hometown: 'Kumasi',
      placeOfBirth: 'Accra',
      occupation: 'Civil Engineer',
      educationLevel: 'Tertiary',
      primaryPhone: '+233244112233',
      email: 's.mensah@copzion.org',
      gpsAddress: 'GA-184-9011',
      residentialAddress: '12 Redemption Close, Dansoman',
      suburb: 'Dansoman',
      officerClass: 'Elder',
      shepherdingGroup: 'Cell 1 — Zion Central',
      ministry: 'PEMEM',
      waterBaptised: true,
      waterBaptismDate: '1998-04-12',
      baptismMinister: 'Ps. Emmanuel Owusu',
      baptismDistrict: 'Zion Central District',
      holySpiritBaptised: true,
      holySpiritBaptismDate: '1999-06-20',
      membershipStatus: 'Active',
      isSuspended: false,
      isSchooling: false,
      onboardingComplete: true,
      membershipClassCompleted: true,
    },
    {
      title: 'Deaconess',
      firstName: 'Abena',
      surname: 'Osei-Tutu',
      dateOfBirth: '1982-11-28',
      gender: 'Female',
      maritalStatus: 'Married',
      hometown: 'Koforidua',
      placeOfBirth: 'Tema',
      occupation: 'Senior Midwife',
      educationLevel: 'Tertiary',
      primaryPhone: '+233208991144',
      email: 'abena.osei@copzion.org',
      gpsAddress: 'GA-210-3341',
      residentialAddress: '44 Grace Avenue, Mataheko',
      suburb: 'Mataheko',
      officerClass: 'Deaconess',
      shepherdingGroup: 'Cell 2 — Bethel North',
      ministry: 'Women',
      waterBaptised: true,
      waterBaptismDate: '2004-08-15',
      baptismMinister: 'Ps. Emmanuel Owusu',
      baptismDistrict: 'Zion Central District',
      holySpiritBaptised: true,
      holySpiritBaptismDate: '2005-01-09',
      membershipStatus: 'Active',
      isSuspended: false,
      isSchooling: false,
      onboardingComplete: true,
      membershipClassCompleted: true,
    },
    {
      title: 'Deacon',
      firstName: 'Daniel',
      surname: 'Boateng',
      dateOfBirth: '1994-03-22',
      gender: 'Male',
      maritalStatus: 'Single',
      hometown: 'Cape Coast',
      placeOfBirth: 'Accra',
      occupation: 'Chartered Accountant',
      educationLevel: 'Tertiary',
      primaryPhone: '+233554778899',
      email: 'd.boateng@copzion.org',
      gpsAddress: 'GA-142-5520',
      residentialAddress: '8 Palm Street, Odorkor',
      suburb: 'Odorkor',
      officerClass: 'Deacon',
      shepherdingGroup: 'Cell 3 — Shiloh East',
      ministry: 'Youth',
      waterBaptised: true,
      waterBaptismDate: '2014-12-21',
      baptismMinister: 'Ps. Joseph Addo',
      baptismDistrict: 'Zion Central District',
      holySpiritBaptised: true,
      membershipStatus: 'Active',
      isSuspended: false,
      isSchooling: false,
      onboardingComplete: true,
      membershipClassCompleted: true,
    },
    {
      title: 'Sis.',
      firstName: 'Mercy',
      surname: 'Appiah',
      dateOfBirth: '2008-07-04',
      gender: 'Female',
      maritalStatus: 'Single',
      hometown: 'Sunyani',
      placeOfBirth: 'Accra',
      occupation: 'Student',
      educationLevel: 'Secondary',
      primaryPhone: '+233277445566',
      suburb: 'Dansoman',
      officerClass: 'Member',
      shepherdingGroup: 'Cell 1 — Zion Central',
      ministry: 'Youth',
      waterBaptised: true,
      waterBaptismDate: '2024-04-07',
      baptismMinister: 'Ps. Joseph Addo',
      baptismDistrict: 'Zion Central District',
      holySpiritBaptised: false,
      membershipStatus: 'Active',
      isSuspended: false,
      isSchooling: true,
      schoolName: 'Wesley Girls High School',
      schoolProgramme: 'General Science',
      schoolStartDate: '2023-09-01',
      schoolExpectedGraduation: '2026-07-30',
      onboardingComplete: true,
      membershipClassCompleted: true,
    },
    {
      title: 'Elder',
      firstName: 'Joseph',
      surname: 'Nkrumah',
      dateOfBirth: '1954-02-11',
      gender: 'Male',
      maritalStatus: 'Married',
      hometown: 'Takoradi',
      occupation: 'Retired Educationist',
      educationLevel: 'Tertiary',
      primaryPhone: '+233243667788',
      suburb: 'Lartebiokorshie',
      officerClass: 'Retired Officer',
      shepherdingGroup: 'Cell 4 — Ebenezer South',
      ministry: 'PEMEM',
      waterBaptised: true,
      waterBaptismDate: '1980-06-15',
      holySpiritBaptised: true,
      membershipStatus: 'Old Age',
      isSuspended: false,
      isSchooling: false,
      onboardingComplete: true,
      membershipClassCompleted: true,
    },
  ];

  const createdMembers: Array<{ id: string; name: string }> = [];
  for (const m of sampleMembers) {
    const res = await createMember(m, actor);
    createdMembers.push({ id: res.id, name: `${m.firstName} ${m.surname}` });
  }

  await createChildProfile(
    {
      fullName: 'Caleb Mensah',
      dateOfBirth: '2018-09-12',
      gender: 'Male',
      guardianMemberId: createdMembers[0]?.id,
      guardianName: 'Elder Samuel Kwame Mensah',
      guardianPhone: '+233244112233',
      guardianRelationship: 'Father',
      classDepartment: 'Beginners (7-9)',
      dedicatedOrBaptised: true,
      attendanceCount: 14,
    },
    actor
  );

  await createChildProfile(
    {
      fullName: 'Naomi Osei-Tutu',
      dateOfBirth: '2022-03-19',
      gender: 'Female',
      guardianMemberId: createdMembers[1]?.id,
      guardianName: 'Deaconess Abena Osei-Tutu',
      guardianPhone: '+233208991144',
      guardianRelationship: 'Mother',
      classDepartment: 'Nursery (0-6)',
      dedicatedOrBaptised: true,
      attendanceCount: 11,
    },
    actor
  );

  await createConvert(
    {
      fullName: 'Emmanuel Tetteh',
      gender: 'Male',
      phone: '+233541223344',
      address: 'Dansoman Last Stop',
      conversionDate: todayIsoDate(),
      conversionPlace: 'Sunday Morning Worship Service',
      followUpLeader: 'Deacon Daniel Boateng',
      shepherdingGroup: 'Cell 3 — Shiloh East',
      status: 'Active Follow-up',
      notes: 'Responded to altar call and requested Bible study materials.',
    },
    actor
  );

  await createVisitor(
    {
      fullName: 'Grace Adjei',
      gender: 'Female',
      phone: '+233267889900',
      address: 'Mamprobi',
      firstVisitDate: todayIsoDate(),
      lastVisitDate: todayIsoDate(),
      visitCount: 1,
      serviceAttended: 'Sunday Worship Service',
      invitingMember: 'Deaconess Abena Osei-Tutu',
      followUpLeader: 'Deaconess Abena Osei-Tutu',
      followUpStatus: 'Pending',
    },
    actor
  );

  await createBaptismRecord(
    {
      candidateName: 'Mercy Appiah',
      memberId: createdMembers[3]?.id,
      baptismDate: '2024-04-07',
      venue: 'Zion Central Baptismal Pool',
      officiatingMinister: 'Ps. Joseph Addo',
      district: 'Zion Central District',
      status: 'Baptised',
    },
    actor
  );

  await postIncomeReceipt(
    {
      transactionDate: todayIsoDate(),
      category: 'Tithes',
      ministryAccount: 'General Assembly',
      amount: 4850,
      paymentMethod: 'Cash',
      payerName: 'Sunday Assembly Tithes Batch',
      debitAccountCode: '1010',
      debitAccountName: 'Cash on Hand — Local Treasury',
      creditAccountCode: '4010',
      creditAccountName: 'Tithes Income',
      notes: 'First Service tithe collection',
    },
    actor
  );

  await postIncomeReceipt(
    {
      transactionDate: todayIsoDate(),
      category: 'Missions Offering',
      ministryAccount: 'Evangelism',
      amount: 1620,
      paymentMethod: 'Mobile Money',
      payerName: 'Assembly Missions Support',
      debitAccountCode: '1030',
      debitAccountName: 'Mobile Money Collection Wallet',
      creditAccountCode: '4020',
      creditAccountName: 'Missions Offering',
    },
    actor
  );

  await createAsset(
    {
      name: 'Yamaha MG16XU 16-Channel Mixing Console',
      category: 'Microphones & Mixers',
      description: 'Main sanctuary audio mixing console with built-in FX',
      purchaseDate: '2024-06-15',
      purchaseValue: 8500,
      usefulLifeYears: 7,
      salvageValue: 1000,
      location: 'Main Sanctuary Sound Booth',
      condition: 'Excellent',
      responsibleOfficer: 'Deacon Daniel Boateng',
      warrantyExpiry: '2027-06-15',
    },
    actor
  );
  });
}
