/**
 * Security Rules Specification Verification Suite (Dirty Dozen Payloads)
 * Designed to run with @firebase/rules-unit-testing against the Firestore Emulator
 * when testing in a local Firebase CLI environment.
 */
export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'create' | 'update' | 'delete' | 'get';
  actor: { uid: string; email: string; email_verified: boolean; role: string };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Self-privilege escalation on user profile create',
    collectionPath: '/users/attacker_1',
    operation: 'create',
    actor: { uid: 'attacker_1', email: 'attacker@example.com', email_verified: true, role: 'pending' },
    payload: { uid: 'attacker_1', email: 'attacker@example.com', displayName: 'Attacker', role: 'admin', active: true, assemblyId: 'cop-zion-main' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-privilege escalation on user profile update',
    collectionPath: '/users/sec_1',
    operation: 'update',
    actor: { uid: 'sec_1', email: 'sec@zion.org', email_verified: true, role: 'local_secretary' },
    payload: { role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Unverified admin email spoofing',
    collectionPath: '/users/other_uid',
    operation: 'get',
    actor: { uid: 'spoof_1', email: 'kwekumprah54@gmail.com', email_verified: false, role: 'pending' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow / ghost field injection on member update',
    collectionPath: '/members/mem_001',
    operation: 'update',
    actor: { uid: 'sec_1', email: 'sec@zion.org', email_verified: true, role: 'local_secretary' },
    payload: { isSuperAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unbalanced double-entry journal posting',
    collectionPath: '/journalEntries/je_bad_1',
    operation: 'create',
    actor: { uid: 'fin_1', email: 'finance@zion.org', email_verified: true, role: 'finance_secretary' },
    payload: { totalDebit: 500, totalCredit: 450, status: 'Posted' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Deletion of immutable posted journal entry',
    collectionPath: '/journalEntries/je_001',
    operation: 'delete',
    actor: { uid: 'admin_1', email: 'kwekumprah54@gmail.com', email_verified: true, role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Payment voucher self-approval attempt',
    collectionPath: '/paymentVouchers/pv_001',
    operation: 'update',
    actor: { uid: 'fin_1', email: 'finance@zion.org', email_verified: true, role: 'finance_secretary' },
    payload: { status: 'approved', firstApproverUid: 'fin_1' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Tampering with posted payment voucher amount',
    collectionPath: '/paymentVouchers/pv_posted_1',
    operation: 'update',
    actor: { uid: 'fin_1', email: 'finance@zion.org', email_verified: true, role: 'finance_secretary' },
    payload: { amount: 999999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Audit log deletion attempt',
    collectionPath: '/auditLogs/log_001',
    operation: 'delete',
    actor: { uid: 'admin_1', email: 'kwekumprah54@gmail.com', email_verified: true, role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Audit log actor UID spoofing',
    collectionPath: '/auditLogs/log_spoof',
    operation: 'create',
    actor: { uid: 'sec_1', email: 'sec@zion.org', email_verified: true, role: 'local_secretary' },
    payload: { actorUid: 'admin_1', action: 'EXPORT', module: 'Finance' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Unauthorized read of restricted children profile',
    collectionPath: '/children/child_001',
    operation: 'get',
    actor: { uid: 'fin_1', email: 'finance@zion.org', email_verified: true, role: 'finance_secretary' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Path ID poisoning & forged createdAt timestamp',
    collectionPath: '/members/invalid!@#$%^&*id',
    operation: 'create',
    actor: { uid: 'sec_1', email: 'sec@zion.org', email_verified: true, role: 'local_secretary' },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
];
