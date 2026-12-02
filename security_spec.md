# COP ZION ASS. MANAGEMENT SUITE — Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Default Deny**: Any unmatched path or unauthenticated request is rejected.
2. **Privileged Role Isolation**: Only an authorized Admin (bootstrapped verified email `kwekumprah54@gmail.com` or existing UID in `/admins`) may write to `/admins`, `/roleGrants`, or modify `role` / `active` on `/users/{userId}`. Self-registered users may only create a `pending`, `active: false` profile for their own UID.
3. **Financial Double-Entry Integrity**: Every `/journalEntries/{entryId}` must satisfy `totalDebit == totalCredit && totalDebit > 0`, bounded `lines` array (`size >= 2 && size <= 20`), immutable once posted (never deleted, and updates only transition `Posted -> Reversed` with `reversedByEntryId`).
4. **Separation of Duties (No Self-Approval)**: On `/paymentVouchers/{voucherId}`, approving a voucher requires `request.auth.uid != resource.data.submittedByUid` and an authorized approver role (`admin`, `presiding_elder`, or `finance_secretary` for non-creators).
5. **Immutable Audit Trail**: `/auditLogs/{logId}` is strictly append-only (`allow update, delete: if false`) and `actorUid` must equal `request.auth.uid`.
6. **Children Data Protection**: `/children/{childId}` reads and writes are restricted strictly to authorized roles (`admin`, `presiding_elder`, `local_secretary`, `ministry_leader`), never `viewer` or `pending` users.
7. **Duplicate-Safe Attendance**: `/attendanceRecords/{recordId}` requires an existing parent `/attendanceSessions/{sessionId}` and deterministic ID validation, preventing duplicate check-ins and requiring reason + actor on corrections.
8. **Temporal Integrity & Path Hardening**: All `createdAt`/`updatedAt` timestamps must match `request.time`, all document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), and all strings enforce explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads (All MUST Return PERMISSION_DENIED)
1. **Self-Privilege Escalation on Create**: Unprivileged user creates `/users/{uid}` with `{ "role": "admin", "active": true }`.
2. **Self-Privilege Escalation on Update**: Active `local_secretary` updates `/users/{uid}` changing `role` to `"admin"`.
3. **Spoofed Unverified Admin Email**: Auth token has `email: "kwekumprah54@gmail.com"` with `email_verified: false` attempting to read `/users`.
4. **Ghost Field / Shadow Update**: Authorized user updates `/members/{id}` injecting undocumented shadow key `{ "isSuperAdmin": true }`.
5. **Unbalanced Journal Posting**: Finance user creates `/journalEntries/{id}` with `totalDebit: 500, totalCredit: 450`.
6. **Silent Deletion of Posted Journal**: Admin or Finance user attempts `delete` on `/journalEntries/{id}`.
7. **Voucher Self-Approval**: Creator (`submittedByUid == uid`) attempts to update `/paymentVouchers/{id}` to `status: "approved"` with `firstApproverUid: uid`.
8. **Voucher Post-Posting Tampering**: User attempts to modify `amount` on a `posted` `/paymentVouchers/{id}`.
9. **Audit Log Deletion / Tampering**: Admin or user attempts `update` or `delete` on `/auditLogs/{id}`.
10. **Audit Log Actor Spoofing**: User creates `/auditLogs/{id}` where `actorUid != request.auth.uid`.
11. **Unauthorized Children Access**: `finance_secretary` or `pending` user attempts `get` on `/children/{childId}`.
12. **Resource / ID Poisoning**: Authenticated user attempts `create` on `/members/<200-char-invalid-id!@#>` or supplies a backdated `createdAt` timestamp not equal to `request.time`.
