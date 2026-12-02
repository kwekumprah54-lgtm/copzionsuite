import type {
  CustomPermissionsMap,
  ModuleKey,
  OfficerPosition,
  PermissionAction,
  UserProfile,
  UserRole,
} from '../types';

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'System Administrator',
  presiding_elder: 'Presiding Elder',
  local_secretary: 'Local Secretary',
  finance_secretary: 'Financial Secretary',
  ministry_leader: 'Ministry / Shepherding Leader',
  viewer: 'Read-Only Viewer',
  member: 'Church Member (Self-Profile Only)',
  pending: 'Pending Approval',
};

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: 'Full administrative governance, role management, settings, audit logs, and all church operations.',
  presiding_elder: 'Assembly oversight, member governance, multi-signatory financial approvals, children & audit access.',
  local_secretary: 'Membership directory, baptisms, converts, visitors, children, attendance, communications, and assets.',
  finance_secretary: 'Double-entry ledger, offerings, receipts, payment vouchers, monthly report, cashbook, tithes statement, and assets.',
  ministry_leader: 'New converts follow-up, visitors care, children ministry, and attendance session operations.',
  viewer: 'Read-only overview of assembly dashboard, non-restricted directories, and attendance reports.',
  member: 'Self-service sign-in with Full Name, Gender, and Assembly Name to view own profile only. No dashboard, search, add, edit, or delete permissions.',
  pending: 'Account awaiting role assignment and activation by an authorized System Administrator.',
};

export interface PositionOption {
  position: OfficerPosition;
  role: UserRole;
  category: 'Primary Officer' | 'System & Ministry';
  description: string;
}

export const POSITION_OPTIONS: PositionOption[] = [
  {
    position: 'Presiding Elder',
    role: 'presiding_elder',
    category: 'Primary Officer',
    description: 'Assembly oversight, member governance, financial approvals, children & audit access.',
  },
  {
    position: 'Local Secretary',
    role: 'local_secretary',
    category: 'Primary Officer',
    description: 'Membership directory, baptisms, converts, visitors, children, attendance, SMS, and assets.',
  },
  {
    position: 'Financial Secretary',
    role: 'finance_secretary',
    category: 'Primary Officer',
    description: 'Receipts, payment vouchers, ledger, monthly report, cashbook, tithes statement, and assets.',
  },
  {
    position: 'System Administrator',
    role: 'admin',
    category: 'System & Ministry',
    description: 'Full administrative access, user accounts, rules management, settings, and audit logs.',
  },
  {
    position: 'Ministry Leader',
    role: 'ministry_leader',
    category: 'System & Ministry',
    description: 'New converts follow-up, visitors care, children ministry, and attendance tracking.',
  },
  {
    position: 'Read-Only Viewer',
    role: 'viewer',
    category: 'System & Ministry',
    description: 'Read-only overview of assembly dashboard and non-restricted directories.',
  },
];

export function positionToRole(position: string): UserRole {
  const found = POSITION_OPTIONS.find((opt) => opt.position === position);
  return found?.role ?? 'local_secretary';
}

export function roleToPosition(role: UserRole): OfficerPosition {
  const found = POSITION_OPTIONS.find((opt) => opt.role === role);
  return found?.position ?? 'Local Secretary';
}

export interface ModuleRuleDefinition {
  key: ModuleKey;
  label: string;
  section: 'Overview' | 'Congregation' | 'Operations' | 'Governance';
  availableActions: PermissionAction[];
}

export const MODULE_RULE_DEFINITIONS: ModuleRuleDefinition[] = [
  { key: 'dashboard', label: 'Dashboard', section: 'Overview', availableActions: ['view', 'export', 'print'] },
  { key: 'members', label: 'Members Directory', section: 'Congregation', availableActions: ['view', 'create', 'edit', 'approve', 'archive', 'export', 'print'] },
  { key: 'converts', label: 'New Converts', section: 'Congregation', availableActions: ['view', 'create', 'edit', 'export', 'print'] },
  { key: 'visitors', label: 'Visitors', section: 'Congregation', availableActions: ['view', 'create', 'edit', 'export', 'print'] },
  { key: 'children', label: 'Children Ministry', section: 'Congregation', availableActions: ['view', 'create', 'edit', 'archive', 'export', 'print'] },
  { key: 'baptisms', label: 'Water Baptism', section: 'Congregation', availableActions: ['view', 'create', 'edit', 'approve', 'export', 'print'] },
  { key: 'attendance', label: 'Attendance', section: 'Operations', availableActions: ['view', 'create', 'edit', 'approve', 'export', 'print'] },
  { key: 'finance', label: 'Finance & Ledger', section: 'Operations', availableActions: ['view', 'create', 'edit', 'approve', 'export', 'print'] },
  { key: 'monthly_report', label: 'Monthly Report & Cashbook', section: 'Operations', availableActions: ['view', 'export', 'print'] },
  { key: 'tithes_statement', label: 'Tithes Statement', section: 'Operations', availableActions: ['view', 'create', 'edit', 'approve', 'export', 'print'] },
  { key: 'sms', label: 'Bulk SMS & Comms', section: 'Operations', availableActions: ['view', 'create', 'edit', 'approve'] },
  { key: 'assets', label: 'Assets & Equipment', section: 'Operations', availableActions: ['view', 'create', 'edit', 'export', 'print'] },
  { key: 'reports', label: 'Reports & Exports', section: 'Governance', availableActions: ['view', 'export', 'print'] },
  { key: 'users', label: 'Roles & Users', section: 'Governance', availableActions: ['view', 'create', 'edit', 'approve'] },
  { key: 'settings', label: 'Settings & Audit', section: 'Governance', availableActions: ['view', 'edit', 'manage_settings'] },
];

export const ACTION_LABELS: Record<PermissionAction, string> = {
  view: 'View',
  create: 'Create',
  edit: 'Edit',
  approve: 'Approve',
  archive: 'Archive',
  export: 'Export',
  print: 'Print',
  manage_settings: 'Settings',
};

type RoleMatrix = Record<ModuleKey, PermissionAction[]>;

const ALL_ACTIONS: PermissionAction[] = [
  'view',
  'create',
  'edit',
  'archive',
  'approve',
  'export',
  'print',
  'manage_settings',
];

export const PERMISSION_MATRIX: Record<UserRole, RoleMatrix> = {
  admin: {
    dashboard: ['view', 'export', 'print'],
    members: ALL_ACTIONS,
    converts: ALL_ACTIONS,
    visitors: ALL_ACTIONS,
    children: ALL_ACTIONS,
    baptisms: ALL_ACTIONS,
    attendance: ALL_ACTIONS,
    finance: ALL_ACTIONS,
    monthly_report: ALL_ACTIONS,
    tithes_statement: ALL_ACTIONS,
    sms: ALL_ACTIONS,
    assets: ALL_ACTIONS,
    users: ALL_ACTIONS,
    reports: ['view', 'export', 'print'],
    settings: ALL_ACTIONS,
  },
  presiding_elder: {
    dashboard: ['view', 'export', 'print'],
    members: ['view', 'create', 'edit', 'archive', 'approve', 'export', 'print'],
    converts: ['view', 'create', 'edit', 'export', 'print'],
    visitors: ['view', 'create', 'edit', 'export', 'print'],
    children: ['view', 'create', 'edit', 'archive', 'export', 'print'],
    baptisms: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    attendance: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    finance: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    monthly_report: ['view', 'export', 'print'],
    tithes_statement: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    sms: ['view', 'create', 'edit', 'approve'],
    assets: ['view', 'create', 'edit', 'export', 'print'],
    users: ['view'],
    reports: ['view', 'export', 'print'],
    settings: ['view'],
  },
  local_secretary: {
    dashboard: ['view', 'print'],
    members: ['view', 'create', 'edit', 'archive', 'export', 'print'],
    converts: ['view', 'create', 'edit', 'export', 'print'],
    visitors: ['view', 'create', 'edit', 'export', 'print'],
    children: ['view', 'create', 'edit', 'archive', 'print'],
    baptisms: ['view', 'create', 'edit', 'export', 'print'],
    attendance: ['view', 'create', 'edit', 'export', 'print'],
    finance: [],
    monthly_report: [],
    tithes_statement: [],
    sms: ['view', 'create', 'edit'],
    assets: ['view', 'create', 'edit', 'export', 'print'],
    users: [],
    reports: ['view', 'export', 'print'],
    settings: ['view'],
  },
  finance_secretary: {
    dashboard: ['view', 'print'],
    members: ['view'],
    converts: ['view'],
    visitors: ['view'],
    children: [],
    baptisms: ['view'],
    attendance: ['view'],
    finance: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    monthly_report: ['view', 'export', 'print'],
    tithes_statement: ['view', 'create', 'edit', 'approve', 'export', 'print'],
    sms: ['view'],
    assets: ['view', 'create', 'edit', 'export', 'print'],
    users: [],
    reports: ['view', 'export', 'print'],
    settings: ['view'],
  },
  ministry_leader: {
    dashboard: ['view'],
    members: ['view'],
    converts: ['view', 'create', 'edit'],
    visitors: ['view', 'create', 'edit'],
    children: ['view', 'create', 'edit'],
    baptisms: ['view'],
    attendance: ['view', 'create', 'edit'],
    finance: [],
    monthly_report: [],
    tithes_statement: [],
    sms: ['view'],
    assets: ['view'],
    users: [],
    reports: ['view'],
    settings: [],
  },
  viewer: {
    dashboard: ['view'],
    members: ['view'],
    converts: ['view'],
    visitors: ['view'],
    children: [],
    baptisms: ['view'],
    attendance: ['view'],
    finance: [],
    monthly_report: [],
    tithes_statement: [],
    sms: ['view'],
    assets: ['view'],
    users: [],
    reports: ['view'],
    settings: [],
  },
  member: {
    dashboard: [],
    members: [],
    converts: [],
    visitors: [],
    children: [],
    baptisms: [],
    attendance: [],
    finance: [],
    monthly_report: [],
    tithes_statement: [],
    sms: [],
    assets: [],
    users: [],
    reports: [],
    settings: [],
  },
  pending: {
    dashboard: [],
    members: [],
    converts: [],
    visitors: [],
    children: [],
    baptisms: [],
    attendance: [],
    finance: [],
    monthly_report: [],
    tithes_statement: [],
    sms: [],
    assets: [],
    users: [],
    reports: [],
    settings: [],
  },
};

export function getDefaultPermissionsForRole(role: UserRole): Record<ModuleKey, PermissionAction[]> {
  const base = PERMISSION_MATRIX[role] ?? PERMISSION_MATRIX.pending;
  const copy = {} as Record<ModuleKey, PermissionAction[]>;
  for (const mod of MODULE_RULE_DEFINITIONS) {
    copy[mod.key] = [...(base[mod.key] ?? [])].filter((a) => mod.availableActions.includes(a));
  }
  return copy;
}

export function getEffectivePermissions(profile: UserProfile | null | undefined): Record<ModuleKey, PermissionAction[]> {
  if (!profile) return getDefaultPermissionsForRole('pending');
  const defaults = getDefaultPermissionsForRole(profile.role);
  if (!profile.customPermissions) return defaults;
  const merged = { ...defaults };
  for (const mod of MODULE_RULE_DEFINITIONS) {
    if (Object.prototype.hasOwnProperty.call(profile.customPermissions, mod.key)) {
      merged[mod.key] = [...(profile.customPermissions[mod.key] ?? [])];
    }
  }
  return merged;
}

export function hasCustomRuleOverrides(
  role: UserRole,
  rules: CustomPermissionsMap | undefined
): boolean {
  if (!rules) return false;
  const defaults = getDefaultPermissionsForRole(role);
  for (const mod of MODULE_RULE_DEFINITIONS) {
    if (!Object.prototype.hasOwnProperty.call(rules, mod.key)) continue;
    const defSet = new Set(defaults[mod.key] ?? []);
    const curArr = rules[mod.key] ?? [];
    if (curArr.length !== defSet.size) return true;
    for (const a of curArr) {
      if (!defSet.has(a)) return true;
    }
  }
  return false;
}

export function buildRoleGrantRuleSummary(
  role: UserRole,
  customPermissions?: CustomPermissionsMap
): {
  useCustomRules: boolean;
  allowedModules: ModuleKey[];
  writableModules: ModuleKey[];
  approvableModules: ModuleKey[];
} {
  const useCustom = hasCustomRuleOverrides(role, customPermissions);
  const effective: Record<ModuleKey, PermissionAction[]> = getDefaultPermissionsForRole(role);
  if (customPermissions) {
    for (const mod of MODULE_RULE_DEFINITIONS) {
      if (Object.prototype.hasOwnProperty.call(customPermissions, mod.key)) {
        effective[mod.key] = [...(customPermissions[mod.key] ?? [])];
      }
    }
  }
  const allowedModules: ModuleKey[] = [];
  const writableModules: ModuleKey[] = [];
  const approvableModules: ModuleKey[] = [];

  for (const mod of MODULE_RULE_DEFINITIONS) {
    const acts = effective[mod.key] ?? [];
    if (acts.includes('view')) allowedModules.push(mod.key);
    if (acts.includes('create') || acts.includes('edit') || acts.includes('archive') || acts.includes('manage_settings')) {
      writableModules.push(mod.key);
    }
    if (acts.includes('approve')) approvableModules.push(mod.key);
  }

  return {
    useCustomRules: useCustom,
    allowedModules,
    writableModules,
    approvableModules,
  };
}

export function hasPermission(
  roleOrProfile: UserRole | UserProfile | undefined | null,
  module: ModuleKey,
  action: PermissionAction
): boolean {
  if (!roleOrProfile) return false;
  if (typeof roleOrProfile === 'string') {
    return PERMISSION_MATRIX[roleOrProfile]?.[module]?.includes(action) ?? false;
  }
  if (!roleOrProfile.active && roleOrProfile.role !== 'admin') return false;
  if (
    roleOrProfile.customPermissions &&
    Object.prototype.hasOwnProperty.call(roleOrProfile.customPermissions, module)
  ) {
    return roleOrProfile.customPermissions[module]?.includes(action) ?? false;
  }
  return PERMISSION_MATRIX[roleOrProfile.role]?.[module]?.includes(action) ?? false;
}
