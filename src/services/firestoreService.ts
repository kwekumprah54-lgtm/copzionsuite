import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  limit,
} from 'firebase/firestore';
import {
  createUserWithEmailAndPassword,
  signOut as firebaseAuthSignOut,
  updateProfile as firebaseUpdateProfile,
} from 'firebase/auth';
import { auth, db, getSecondaryAuth, handleFirestoreError, OperationType } from '../lib/firebase';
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
import { clampStr, generateOpaqueToken, normalizePhone, todayIsoDate } from '../lib/utils';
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

function stripUndefined<T extends Record<string, unknown>>(obj: T): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      out[k] = v;
    }
  }
  return out;
}

export function makeId(prefix: string): string {
  const rand = generateOpaqueToken(10);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '');
}

export async function nextSequentialCode(counterKey: string, prefix: string): Promise<string> {
  const counterId = `${DEFAULT_ASSEMBLY_ID}_${counterKey}`;
  const ref = doc(db, 'systemCounters', counterId);
  const year = new Date().getFullYear();
  try {
    const seq = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        tx.set(ref, {
          assemblyId: DEFAULT_ASSEMBLY_ID,
          prefix,
          currentValue: 1,
          updatedAt: serverTimestamp(),
        });
        return 1;
      }
      const nextVal = Number(snap.data().currentValue || 0) + 1;
      tx.update(ref, {
        currentValue: nextVal,
        updatedAt: serverTimestamp(),
      });
      return nextVal;
    });
    return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `systemCounters/${counterId}`);
  }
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
  const path = `auditLogs/${id}`;
  try {
    await setDoc(
      doc(db, 'auditLogs', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        actorUid: params.actorUid,
        actorEmail: clampStr(params.actorEmail, 160),
        actorRole: clampStr(params.actorRole, 40),
        action: clampStr(params.action, 60),
        module: clampStr(params.module, 60),
        recordId: params.recordId ? clampStr(params.recordId, 128) : undefined,
        summary: clampStr(params.summary, 400),
        createdAt: serverTimestamp(),
      })
    );
  } catch (error) {
    console.warn('Audit log failed:', error);
  }
}

export async function ensureAssemblyBootstrap(actor: UserProfile): Promise<void> {
  if (actor.role !== 'admin') return;
  const settingsRef = doc(db, 'settings', DEFAULT_ASSEMBLY_ID);
  try {
    const snap = await getDoc(settingsRef);
    if (!snap.exists()) {
      await setDoc(settingsRef, {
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
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `settings/${DEFAULT_ASSEMBLY_ID}`);
  }

  await syncMissingDefaultChartAccounts(actor);
}

export async function syncMissingDefaultChartAccounts(actor: UserProfile): Promise<void> {
  // Ensure all default Chart of Accounts exist (including individual ministry accounts 4131-4135)
  try {
    const accQ = query(
      collection(db, 'accounts'),
      where('assemblyId', '==', DEFAULT_ASSEMBLY_ID)
    );
    const accSnap = await getDocs(accQ);
    const existingCodes = new Set(
      accSnap.docs.map((d) => String((d.data() as { code?: string }).code || ''))
    );
    const missingDefaults = DEFAULT_CHART_OF_ACCOUNTS.filter(
      (acc) => !existingCodes.has(acc.code)
    );
    if (missingDefaults.length > 0) {
      const batch = writeBatch(db);
      for (const acc of missingDefaults) {
        const id = `acc_${acc.code}`;
        batch.set(doc(db, 'accounts', id), {
          assemblyId: DEFAULT_ASSEMBLY_ID,
          code: acc.code,
          name: acc.name,
          accountType: acc.accountType,
          category: acc.category,
          ministry: acc.ministry,
          active: true,
          createdByUid: actor.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'accounts');
  }
}

export async function saveChurchSettings(
  data: Partial<ChurchSettings>,
  actor: UserProfile
): Promise<void> {
  const ref = doc(db, 'settings', DEFAULT_ASSEMBLY_ID);
  try {
    await updateDoc(
      ref,
      stripUndefined({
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
        updatedAt: serverTimestamp(),
      })
    );
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_SETTINGS',
      module: 'Settings',
      recordId: DEFAULT_ASSEMBLY_ID,
      summary: `Updated church settings for ${data.churchName || 'Zion Assembly'}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `settings/${DEFAULT_ASSEMBLY_ID}`);
  }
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

function mapFirebaseAuthCreationError(error: unknown): string {
  const code = (error as { code?: string })?.code || '';
  if (code === 'auth/operation-not-allowed') {
    return 'AUTH_EMAIL_PROVIDER_DISABLED: Email/Password sign-in is not yet enabled in your Firebase project. Open Firebase Console -> Authentication -> Sign-in method -> Email/Password -> Enable, then submit again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email address already exists in Firebase Authentication. You can update their role and rules directly in the Registered Accounts table below.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak. Please enter at least 8 characters with letters and numbers.';
  }
  return error instanceof Error ? error.message : 'Unable to create user account.';
}

export async function createOfficerUser(
  input: CreateOfficerUserInput,
  actor: UserProfile
): Promise<string> {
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

  // Provision account in Firebase Auth via isolated secondary app instance
  // so the currently signed-in Admin session is never interrupted.
  // Password is handled solely by Firebase Authentication and NEVER written to Firestore.
  const secondaryAuth = getSecondaryAuth();
  let newUid = '';
  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, cleanEmail, input.password);
    newUid = cred.user.uid;
    try {
      await firebaseUpdateProfile(cred.user, { displayName: cleanName });
    } catch {
      // Non-blocking: Firestore profile stores authoritative displayName
    }
  } catch (error) {
    throw new Error(mapFirebaseAuthCreationError(error));
  } finally {
    try {
      await firebaseAuthSignOut(secondaryAuth);
    } catch {
      // Ignore cleanup sign-out error
    }
  }

  const ruleSummary = buildRoleGrantRuleSummary(resolvedRole, input.customPermissions);

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'users', newUid),
      stripUndefined({
        uid: newUid,
        email: cleanEmail,
        displayName: cleanName,
        username: cleanUsername || undefined,
        position: clampStr(input.position, 80),
        dateOfBirth: input.dateOfBirth ? clampStr(input.dateOfBirth, 20) : undefined,
        gender: input.gender || undefined,
        role: resolvedRole,
        active: Boolean(input.active),
        assemblyId: DEFAULT_ASSEMBLY_ID,
        phone: cleanPhone || undefined,
        officerTitle: clampStr(input.officerTitle || input.position, 80),
        ministry: input.ministry ? clampStr(input.ministry, 80) : undefined,
        shepherdingGroup: input.shepherdingGroup ? clampStr(input.shepherdingGroup, 100) : undefined,
        residentialAddress: input.residentialAddress ? clampStr(input.residentialAddress, 240) : undefined,
        notes: input.notes ? clampStr(input.notes, 500) : undefined,
        customPermissions: ruleSummary.useCustomRules ? input.customPermissions : undefined,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    batch.set(doc(db, 'roleGrants', newUid), {
      uid: newUid,
      role: resolvedRole,
      active: Boolean(input.active),
      assemblyId: DEFAULT_ASSEMBLY_ID,
      useCustomRules: ruleSummary.useCustomRules,
      allowedModules: ruleSummary.allowedModules,
      writableModules: ruleSummary.writableModules,
      approvableModules: ruleSummary.approvableModules,
      grantedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });

    if (resolvedRole === 'admin' && input.active) {
      batch.set(doc(db, 'admins', newUid), {
        uid: newUid,
        email: cleanEmail,
        grantedByUid: actor.uid,
        createdAt: serverTimestamp(),
      });
    }

    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${newUid}`);
  }
}

export async function updateOfficerUserAndRules(
  targetUser: UserProfile,
  input: UpdateOfficerUserInput,
  actor: UserProfile
): Promise<void> {
  if (actor.role !== 'admin') {
    throw new Error('Only System Administrators can edit user accounts and rules.');
  }

  const cleanName = clampStr(input.displayName, 120);
  const cleanUsername = clampStr((input.username || '').replace(/^@+/, ''), 60);
  const cleanPhone = input.phone ? normalizePhone(input.phone) || clampStr(input.phone, 32) : '';
  const ruleSummary = buildRoleGrantRuleSummary(input.role, input.customPermissions);

  try {
    const batch = writeBatch(db);
    const updatePayload: Record<string, unknown> = {
      displayName: cleanName || targetUser.displayName,
      position: clampStr(input.position, 80),
      role: input.role,
      active: Boolean(input.active),
      officerTitle: clampStr(input.officerTitle || input.position, 80),
      username: cleanUsername || deleteField(),
      dateOfBirth: input.dateOfBirth ? clampStr(input.dateOfBirth, 20) : deleteField(),
      gender: input.gender ? input.gender : deleteField(),
      phone: cleanPhone || deleteField(),
      ministry: input.ministry ? clampStr(input.ministry, 80) : deleteField(),
      shepherdingGroup: input.shepherdingGroup ? clampStr(input.shepherdingGroup, 100) : deleteField(),
      residentialAddress: input.residentialAddress ? clampStr(input.residentialAddress, 240) : deleteField(),
      notes: input.notes ? clampStr(input.notes, 500) : deleteField(),
      customPermissions: ruleSummary.useCustomRules && input.customPermissions
        ? input.customPermissions
        : deleteField(),
      updatedAt: serverTimestamp(),
    };

    batch.update(doc(db, 'users', targetUser.uid), updatePayload);

    batch.set(doc(db, 'roleGrants', targetUser.uid), {
      uid: targetUser.uid,
      role: input.role,
      active: Boolean(input.active),
      assemblyId: DEFAULT_ASSEMBLY_ID,
      useCustomRules: ruleSummary.useCustomRules,
      allowedModules: ruleSummary.allowedModules,
      writableModules: ruleSummary.writableModules,
      approvableModules: ruleSummary.approvableModules,
      grantedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });

    if (input.role === 'admin' && input.active) {
      batch.set(doc(db, 'admins', targetUser.uid), {
        uid: targetUser.uid,
        email: targetUser.email,
        grantedByUid: actor.uid,
        createdAt: serverTimestamp(),
      });
    } else if (targetUser.uid !== actor.uid) {
      batch.delete(doc(db, 'admins', targetUser.uid));
    }

    await batch.commit();
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_USER_AND_RULES',
      module: 'Users',
      recordId: targetUser.uid,
      summary: `Updated ${targetUser.email} -> ${input.position} (${input.role}, active=${Boolean(input.active)}, customRules=${ruleSummary.useCustomRules})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
}

export async function assignUserRole(
  targetUser: UserProfile,
  newRole: UserRole,
  active: boolean,
  actor: UserProfile
): Promise<void> {
  const ruleSummary = buildRoleGrantRuleSummary(newRole, targetUser.customPermissions);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUser.uid), {
      role: newRole,
      active,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'roleGrants', targetUser.uid), {
      uid: targetUser.uid,
      role: newRole,
      active,
      assemblyId: DEFAULT_ASSEMBLY_ID,
      useCustomRules: ruleSummary.useCustomRules,
      allowedModules: ruleSummary.allowedModules,
      writableModules: ruleSummary.writableModules,
      approvableModules: ruleSummary.approvableModules,
      grantedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });
    if (newRole === 'admin' && active) {
      batch.set(doc(db, 'admins', targetUser.uid), {
        uid: targetUser.uid,
        email: targetUser.email,
        grantedByUid: actor.uid,
        createdAt: serverTimestamp(),
      });
    } else if (targetUser.uid !== actor.uid) {
      batch.delete(doc(db, 'admins', targetUser.uid));
    }
    await batch.commit();
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'ASSIGN_ROLE',
      module: 'Users',
      recordId: targetUser.uid,
      summary: `Assigned role "${newRole}" (active=${active}) to ${targetUser.email}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${targetUser.uid}`);
  }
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
  if (value.length > 120000) {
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

export async function createMember(
  input: Omit<Member, 'id' | 'assemblyId' | 'membershipNumber' | 'fullName' | 'createdByUid' | 'createdAt' | 'updatedAt' | 'archived'>,
  actor: UserProfile
): Promise<{ id: string; membershipNumber: string }> {
  const actorUid = auth.currentUser?.uid || actor.uid;
  const firstName = clampStr(input.firstName, 80);
  const surname = clampStr(input.surname, 80);
  if (!firstName || !surname) {
    throw new Error('First name and surname are required to register a member.');
  }

  const id = makeId('mem');
  const membershipNumber = await nextSequentialCode('members', 'COP-ZION');
  const fullName = clampStr(
    [input.title, firstName, input.middleName, surname].filter(Boolean).join(' ').trim(),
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

  const payload = stripUndefined({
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
    emergencyContactRelationship: input.emergencyContactRelationship ? clampStr(input.emergencyContactRelationship, 60) : undefined,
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
    schoolExpectedGraduation: input.schoolExpectedGraduation ? clampStr(input.schoolExpectedGraduation, 20) : undefined,
    schoolNotes: input.schoolNotes ? clampStr(input.schoolNotes, 300) : undefined,
    onboardingComplete: Boolean(input.onboardingComplete),
    membershipClassCompleted: Boolean(input.membershipClassCompleted),
    notes: input.notes ? clampStr(input.notes, 1000) : undefined,
    archived: false,
    createdByUid: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await setDoc(doc(db, 'members', id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `members/${id}`);
  }

  try {
    const histId = makeId('hist');
    await setDoc(
      doc(db, 'members', id, 'statusHistory', histId),
      stripUndefined({
        memberId: id,
        assemblyId: DEFAULT_ASSEMBLY_ID,
        changeType: 'Status Change',
        previousValue: 'New Registration',
        newValue: clampStr(`${safeMembershipStatus} (${safeOfficerClass})`, 120),
        reason: 'Initial membership registration',
        effectiveDate: todayIsoDate(),
        recordedByUid: actorUid,
        recordedByName: actor.displayName ? clampStr(actor.displayName, 120) : undefined,
        createdAt: serverTimestamp(),
      })
    );
  } catch (histError) {
    console.warn('Initial member status history log warning:', histError);
  }

  try {
    const settingsSnap = await getDoc(doc(db, 'settings', DEFAULT_ASSEMBLY_ID));
    const assemblyName = settingsSnap.exists()
      ? String((settingsSnap.data() as { churchName?: string }).churchName || DEFAULT_ASSEMBLY_DISPLAY_NAME)
      : DEFAULT_ASSEMBLY_DISPLAY_NAME;
    const createdMember: Member = {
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
      emergencyContactRelationship: input.emergencyContactRelationship ? clampStr(input.emergencyContactRelationship, 60) : undefined,
      officerClass: safeOfficerClass,
      shepherdingGroup: input.shepherdingGroup ? clampStr(input.shepherdingGroup, 100) : undefined,
      ministry: input.ministry ? clampStr(input.ministry, 80) : undefined,
      waterBaptised: Boolean(input.waterBaptised),
      waterBaptismDate: input.waterBaptismDate ? clampStr(input.waterBaptismDate, 20) : undefined,
      baptismMinister: input.baptismMinister ? clampStr(input.baptismMinister, 120) : undefined,
      baptismDistrict: input.baptismDistrict ? clampStr(input.baptismDistrict, 100) : undefined,
      holySpiritBaptised: Boolean(input.holySpiritBaptised),
      holySpiritBaptismDate: input.holySpiritBaptismDate ? clampStr(input.holySpiritBaptismDate, 20) : undefined,
      membershipStatus: safeMembershipStatus,
      isSuspended: Boolean(input.isSuspended),
      isSchooling: Boolean(input.isSchooling),
      schoolName: input.schoolName ? clampStr(input.schoolName, 140) : undefined,
      schoolProgramme: input.schoolProgramme ? clampStr(input.schoolProgramme, 140) : undefined,
      schoolStartDate: input.schoolStartDate ? clampStr(input.schoolStartDate, 20) : undefined,
      schoolExpectedGraduation: input.schoolExpectedGraduation ? clampStr(input.schoolExpectedGraduation, 20) : undefined,
      onboardingComplete: Boolean(input.onboardingComplete),
      membershipClassCompleted: Boolean(input.membershipClassCompleted),
      archived: false,
      createdByUid: actorUid,
    };
    await syncSingleMemberPortalProfile(createdMember, assemblyName);
  } catch (portalErr) {
    console.warn('Member portal profile sync warning:', portalErr);
  }

  await logAuditEvent({
    actorUid,
    actorEmail: actor.email,
    actorRole: actor.role,
    action: 'CREATE_MEMBER',
    module: 'Members',
    recordId: id,
    summary: `Registered member ${fullName} (${membershipNumber})`,
  });

  return { id, membershipNumber };
}

export async function updateMember(
  memberId: string,
  existingMember: Member,
  updates: Partial<Member>,
  actor: UserProfile,
  statusChangeReason?: string
): Promise<void> {
  const firstName = updates.firstName ?? existingMember.firstName;
  const middleName = updates.middleName ?? existingMember.middleName;
  const surname = updates.surname ?? existingMember.surname;
  const title = updates.title ?? existingMember.title;
  const fullName = [title, firstName, middleName, surname].filter(Boolean).join(' ').trim();

  const sanitized = stripUndefined({
    title: title ? clampStr(title, 24) : '',
    firstName: clampStr(firstName, 80),
    middleName: middleName ? clampStr(middleName, 80) : '',
    surname: clampStr(surname, 80),
    fullName: clampStr(fullName, 200),
    dateOfBirth: updates.dateOfBirth !== undefined ? clampStr(updates.dateOfBirth, 20) : undefined,
    gender: updates.gender,
    maritalStatus: updates.maritalStatus,
    hometown: updates.hometown !== undefined ? clampStr(updates.hometown, 100) : undefined,
    placeOfBirth: updates.placeOfBirth !== undefined ? clampStr(updates.placeOfBirth, 100) : undefined,
    occupation: updates.occupation !== undefined ? clampStr(updates.occupation, 120) : undefined,
    educationLevel: updates.educationLevel,
    photoUrl: updates.photoUrl !== undefined ? sanitizePhotoUrl(updates.photoUrl) : undefined,
    primaryPhone: updates.primaryPhone ? sanitizeMemberPhone(updates.primaryPhone, true) : undefined,
    alternativePhone: updates.alternativePhone !== undefined ? (sanitizeMemberPhone(updates.alternativePhone, false) || '') : undefined,
    email: updates.email !== undefined ? clampStr(updates.email, 160) : undefined,
    gpsAddress: updates.gpsAddress !== undefined ? clampStr(updates.gpsAddress, 40) : undefined,
    houseNumber: updates.houseNumber !== undefined ? clampStr(updates.houseNumber, 40) : undefined,
    residentialAddress: updates.residentialAddress !== undefined ? clampStr(updates.residentialAddress, 240) : undefined,
    suburb: updates.suburb !== undefined ? clampStr(updates.suburb, 100) : undefined,
    streetName: updates.streetName !== undefined ? clampStr(updates.streetName, 120) : undefined,
    emergencyContactName: updates.emergencyContactName !== undefined ? clampStr(updates.emergencyContactName, 120) : undefined,
    emergencyContactPhone: updates.emergencyContactPhone !== undefined ? (sanitizeMemberPhone(updates.emergencyContactPhone, false) || '') : undefined,
    emergencyContactRelationship: updates.emergencyContactRelationship !== undefined ? clampStr(updates.emergencyContactRelationship, 60) : undefined,
    officerClass: updates.officerClass,
    shepherdingGroup: updates.shepherdingGroup !== undefined ? clampStr(updates.shepherdingGroup, 100) : undefined,
    ministry: updates.ministry !== undefined ? clampStr(updates.ministry, 80) : undefined,
    waterBaptised: updates.waterBaptised,
    waterBaptismDate: updates.waterBaptismDate !== undefined ? clampStr(updates.waterBaptismDate, 20) : undefined,
    baptismMinister: updates.baptismMinister !== undefined ? clampStr(updates.baptismMinister, 120) : undefined,
    baptismDistrict: updates.baptismDistrict !== undefined ? clampStr(updates.baptismDistrict, 100) : undefined,
    holySpiritBaptised: updates.holySpiritBaptised,
    holySpiritBaptismDate: updates.holySpiritBaptismDate !== undefined ? clampStr(updates.holySpiritBaptismDate, 20) : undefined,
    membershipStatus: updates.membershipStatus,
    isSuspended: updates.isSuspended,
    suspensionDate: updates.suspensionDate !== undefined ? clampStr(updates.suspensionDate, 20) : undefined,
    suspensionReason: updates.suspensionReason !== undefined ? clampStr(updates.suspensionReason, 300) : undefined,
    suspensionEndDate: updates.suspensionEndDate !== undefined ? clampStr(updates.suspensionEndDate, 20) : undefined,
    transferDistrict: updates.transferDistrict !== undefined ? clampStr(updates.transferDistrict, 120) : undefined,
    transferDate: updates.transferDate !== undefined ? clampStr(updates.transferDate, 20) : undefined,
    transferReason: updates.transferReason !== undefined ? clampStr(updates.transferReason, 300) : undefined,
    travelDate: updates.travelDate !== undefined ? clampStr(updates.travelDate, 20) : undefined,
    travelDestination: updates.travelDestination !== undefined ? clampStr(updates.travelDestination, 120) : undefined,
    travelReason: updates.travelReason !== undefined ? clampStr(updates.travelReason, 300) : undefined,
    isSchooling: updates.isSchooling,
    schoolName: updates.schoolName !== undefined ? clampStr(updates.schoolName, 140) : undefined,
    schoolProgramme: updates.schoolProgramme !== undefined ? clampStr(updates.schoolProgramme, 140) : undefined,
    schoolStartDate: updates.schoolStartDate !== undefined ? clampStr(updates.schoolStartDate, 20) : undefined,
    schoolExpectedGraduation: updates.schoolExpectedGraduation !== undefined ? clampStr(updates.schoolExpectedGraduation, 20) : undefined,
    schoolNotes: updates.schoolNotes !== undefined ? clampStr(updates.schoolNotes, 300) : undefined,
    onboardingComplete: updates.onboardingComplete,
    membershipClassCompleted: updates.membershipClassCompleted,
    notes: updates.notes !== undefined ? clampStr(updates.notes, 1000) : undefined,
    archived: updates.archived,
    updatedAt: serverTimestamp(),
  });

  try {
    await updateDoc(doc(db, 'members', memberId), sanitized);

    // Record lifecycle status history when key statuses change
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

    for (const h of historyEntries) {
      const hid = makeId('hist');
      await setDoc(doc(db, 'members', memberId, 'statusHistory', hid), {
        ...h,
        createdAt: serverTimestamp(),
      });
    }

    try {
      const settingsSnap = await getDoc(doc(db, 'settings', DEFAULT_ASSEMBLY_ID));
      const assemblyName = settingsSnap.exists()
        ? String((settingsSnap.data() as { churchName?: string }).churchName || DEFAULT_ASSEMBLY_DISPLAY_NAME)
        : DEFAULT_ASSEMBLY_DISPLAY_NAME;
      const mergedMember: Member = {
        ...existingMember,
        ...updates,
        id: memberId,
        title: title ? clampStr(title, 24) : '',
        firstName: clampStr(firstName, 80),
        middleName: middleName ? clampStr(middleName, 80) : '',
        surname: clampStr(surname, 80),
        fullName: clampStr(fullName, 200),
      };
      await syncSingleMemberPortalProfile(mergedMember, assemblyName, existingMember);
    } catch (portalErr) {
      console.warn('Member portal profile update sync warning:', portalErr);
    }

    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_MEMBER',
      module: 'Members',
      recordId: memberId,
      summary: `Updated member profile ${fullName} (${existingMember.membershipNumber})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `members/${memberId}`);
  }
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
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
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

function buildMemberPortalPayload(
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

  return stripUndefined({
    portalKey,
    memberId: clampStr(member.id, 128),
    assemblyId: clampStr(member.assemblyId || DEFAULT_ASSEMBLY_ID, 64),
    assemblyName: clampStr(assemblyName || DEFAULT_ASSEMBLY_DISPLAY_NAME, 140),
    membershipNumber: clampStr(member.membershipNumber, 40),
    title: member.title ? clampStr(member.title, 24) : undefined,
    firstName: clampStr(member.firstName, 80),
    middleName: member.middleName ? clampStr(member.middleName, 80) : undefined,
    surname: clampStr(member.surname, 80),
    fullName: clampStr(member.fullName, 200),
    dateOfBirth: member.dateOfBirth ? clampStr(member.dateOfBirth, 20) : undefined,
    gender: safeGender,
    maritalStatus: safeMaritalStatus,
    hometown: member.hometown ? clampStr(member.hometown, 100) : undefined,
    placeOfBirth: member.placeOfBirth ? clampStr(member.placeOfBirth, 100) : undefined,
    occupation: member.occupation ? clampStr(member.occupation, 120) : undefined,
    educationLevel: safeEducationLevel,
    photoUrl:
      member.photoUrl && member.photoUrl.length <= 250000 ? member.photoUrl : undefined,
    primaryPhone: clampStr(member.primaryPhone || 'N/A', 32),
    alternativePhone: member.alternativePhone ? clampStr(member.alternativePhone, 32) : undefined,
    email: member.email ? clampStr(member.email, 160) : undefined,
    gpsAddress: member.gpsAddress ? clampStr(member.gpsAddress, 40) : undefined,
    houseNumber: member.houseNumber ? clampStr(member.houseNumber, 40) : undefined,
    residentialAddress: member.residentialAddress
      ? clampStr(member.residentialAddress, 240)
      : undefined,
    suburb: member.suburb ? clampStr(member.suburb, 100) : undefined,
    streetName: member.streetName ? clampStr(member.streetName, 120) : undefined,
    emergencyContactName: member.emergencyContactName
      ? clampStr(member.emergencyContactName, 120)
      : undefined,
    emergencyContactPhone: member.emergencyContactPhone
      ? clampStr(member.emergencyContactPhone, 32)
      : undefined,
    emergencyContactRelationship: member.emergencyContactRelationship
      ? clampStr(member.emergencyContactRelationship, 60)
      : undefined,
    officerClass: safeOfficerClass,
    shepherdingGroup: member.shepherdingGroup ? clampStr(member.shepherdingGroup, 100) : undefined,
    ministry: member.ministry ? clampStr(member.ministry, 80) : undefined,
    waterBaptised: Boolean(member.waterBaptised),
    waterBaptismDate: member.waterBaptismDate ? clampStr(member.waterBaptismDate, 20) : undefined,
    baptismMinister: member.baptismMinister ? clampStr(member.baptismMinister, 120) : undefined,
    baptismDistrict: member.baptismDistrict ? clampStr(member.baptismDistrict, 100) : undefined,
    holySpiritBaptised: Boolean(member.holySpiritBaptised),
    holySpiritBaptismDate: member.holySpiritBaptismDate
      ? clampStr(member.holySpiritBaptismDate, 20)
      : undefined,
    membershipStatus: safeMembershipStatus,
    isSchooling: Boolean(member.isSchooling),
    schoolName: member.schoolName ? clampStr(member.schoolName, 140) : undefined,
    schoolProgramme: member.schoolProgramme ? clampStr(member.schoolProgramme, 140) : undefined,
    schoolStartDate: member.schoolStartDate ? clampStr(member.schoolStartDate, 20) : undefined,
    schoolExpectedGraduation: member.schoolExpectedGraduation
      ? clampStr(member.schoolExpectedGraduation, 20)
      : undefined,
    onboardingComplete: Boolean(member.onboardingComplete),
    membershipClassCompleted: Boolean(member.membershipClassCompleted),
    updatedAt: serverTimestamp(),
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

  // Clean up stale keys if name or gender changed on update
  if (previousMember) {
    const prevGender: Gender = previousMember.gender === 'Female' ? 'Female' : 'Male';
    const prevVariants = buildMemberNameVariants(previousMember);
    const prevKeys = await Promise.all(
      prevVariants.map((variant) => computeMemberPortalKey(assemblyName, prevGender, variant))
    );
    for (const oldKey of prevKeys) {
      if (!nextKeySet.has(oldKey) || member.archived) {
        try {
          await deleteDoc(doc(db, 'memberPortalProfiles', oldKey));
        } catch {
          // Ignore if already absent
        }
      }
    }
  }

  if (member.archived) {
    for (const key of nextKeys) {
      try {
        await deleteDoc(doc(db, 'memberPortalProfiles', key));
      } catch {
        // Ignore if already absent
      }
    }
    return;
  }

  for (const key of nextKeys) {
    const payload = buildMemberPortalPayload(member, key, assemblyName);
    await setDoc(doc(db, 'memberPortalProfiles', key), payload);
  }
}

export async function syncAllMemberPortalProfiles(
  members: Member[],
  assemblyName = DEFAULT_ASSEMBLY_DISPLAY_NAME
): Promise<void> {
  const activeMembers = members.filter((m) => !m.archived && m.firstName && m.surname);
  if (activeMembers.length === 0) return;

  const writes: Array<{ key: string; payload: Record<string, unknown> }> = [];
  for (const member of activeMembers) {
    const safeGender: Gender = member.gender === 'Female' ? 'Female' : 'Male';
    const variants = buildMemberNameVariants(member);
    for (const variant of variants) {
      const key = await computeMemberPortalKey(assemblyName, safeGender, variant);
      writes.push({ key, payload: buildMemberPortalPayload(member, key, assemblyName) });
    }
  }

  // Commit in chunks of 200 to stay well within Firestore's 500-op batch limit
  const CHUNK_SIZE = 200;
  for (let i = 0; i < writes.length; i += CHUNK_SIZE) {
    const slice = writes.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const item of slice) {
      batch.set(doc(db, 'memberPortalProfiles', item.key), item.payload);
    }
    try {
      await batch.commit();
    } catch (err) {
      console.warn('Member portal batch sync warning:', err);
    }
  }
}

export async function lookupMemberPortalProfile(
  fullName: string,
  gender: Gender,
  assemblyName: string
): Promise<MemberPortalProfile | null> {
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
    const snap = await getDoc(doc(db, 'memberPortalProfiles', portalKey));
    if (snap.exists()) {
      return snap.data() as MemberPortalProfile;
    }
  }

  return null;
}

export async function getMemberStatusHistory(memberId: string): Promise<MemberStatusHistory[]> {
  try {
    const q = query(
      collection(db, 'members', memberId, 'statusHistory'),
      where('memberId', '==', memberId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<MemberStatusHistory, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `members/${memberId}/statusHistory`);
  }
}

// ------------------------------------------------------------------
// New Converts & 3-Month Follow-ups
// ------------------------------------------------------------------
export async function createConvert(
  input: Omit<NewConvert, 'id' | 'assemblyId' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = makeId('cnv');
  try {
    await setDoc(
      doc(db, 'converts', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        fullName: clampStr(input.fullName, 160),
        gender: input.gender,
        phone: normalizePhone(input.phone) || clampStr(input.phone, 32),
        email: input.email ? clampStr(input.email, 160) : undefined,
        address: input.address ? clampStr(input.address, 240) : undefined,
        conversionDate: clampStr(input.conversionDate, 20),
        conversionPlace: input.conversionPlace ? clampStr(input.conversionPlace, 140) : undefined,
        followUpLeader: input.followUpLeader ? clampStr(input.followUpLeader, 120) : undefined,
        shepherdingGroup: input.shepherdingGroup ? clampStr(input.shepherdingGroup, 100) : undefined,
        status: input.status || 'Active Follow-up',
        notes: input.notes ? clampStr(input.notes, 600) : undefined,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `converts/${id}`);
  }
}

export async function addConvertFollowUp(
  convertId: string,
  input: Omit<ConvertFollowUp, 'id' | 'convertId' | 'assemblyId' | 'recordedByUid' | 'recordedByName' | 'createdAt'>,
  actor: UserProfile
): Promise<void> {
  const id = makeId('cfu');
  try {
    await setDoc(
      doc(db, 'converts', convertId, 'followups', id),
      stripUndefined({
        convertId,
        assemblyId: DEFAULT_ASSEMBLY_ID,
        weekNumber: Math.min(12, Math.max(1, Number(input.weekNumber) || 1)),
        activityType: input.activityType,
        activityDate: clampStr(input.activityDate, 20),
        outcome: clampStr(input.outcome, 200),
        notes: input.notes ? clampStr(input.notes, 500) : undefined,
        recordedByUid: actor.uid,
        recordedByName: actor.displayName,
        createdAt: serverTimestamp(),
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `converts/${convertId}/followups/${id}`);
  }
}

export async function getConvertFollowUps(convertId: string): Promise<ConvertFollowUp[]> {
  try {
    const q = query(
      collection(db, 'converts', convertId, 'followups'),
      where('convertId', '==', convertId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ConvertFollowUp, 'id'>) }))
      .sort((a, b) => a.weekNumber - b.weekNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `converts/${convertId}/followups`);
  }
}

export async function convertNewConvertToMember(
  convert: NewConvert,
  actor: UserProfile
): Promise<{ memberId: string; membershipNumber: string }> {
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

  try {
    await updateDoc(doc(db, 'converts', convert.id), {
      status: 'Converted to Member',
      linkedMemberId: memberId,
      updatedAt: serverTimestamp(),
    });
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `converts/${convert.id}`);
  }
}

// ------------------------------------------------------------------
// Visitors & Follow-ups
// ------------------------------------------------------------------
export async function createVisitor(
  input: Omit<Visitor, 'id' | 'assemblyId' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = makeId('vis');
  try {
    await setDoc(
      doc(db, 'visitors', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        fullName: clampStr(input.fullName, 160),
        gender: input.gender,
        phone: normalizePhone(input.phone) || clampStr(input.phone, 32),
        email: input.email ? clampStr(input.email, 160) : undefined,
        address: input.address ? clampStr(input.address, 240) : undefined,
        firstVisitDate: clampStr(input.firstVisitDate, 20),
        lastVisitDate: clampStr(input.lastVisitDate || input.firstVisitDate, 20),
        visitCount: Math.max(1, Number(input.visitCount) || 1),
        serviceAttended: input.serviceAttended ? clampStr(input.serviceAttended, 120) : undefined,
        invitingMember: input.invitingMember ? clampStr(input.invitingMember, 120) : undefined,
        followUpLeader: input.followUpLeader ? clampStr(input.followUpLeader, 120) : undefined,
        followUpStatus: input.followUpStatus || 'Pending',
        notes: input.notes ? clampStr(input.notes, 600) : undefined,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `visitors/${id}`);
  }
}

export async function addVisitorFollowUp(
  visitor: Visitor,
  input: Omit<VisitorFollowUp, 'id' | 'visitorId' | 'assemblyId' | 'recordedByUid' | 'recordedByName' | 'createdAt'>,
  nextStatus: Visitor['followUpStatus'],
  actor: UserProfile
): Promise<void> {
  const id = makeId('vfu');
  try {
    await setDoc(
      doc(db, 'visitors', visitor.id, 'followups', id),
      stripUndefined({
        visitorId: visitor.id,
        assemblyId: DEFAULT_ASSEMBLY_ID,
        activityType: input.activityType,
        activityDate: clampStr(input.activityDate, 20),
        outcome: clampStr(input.outcome, 200),
        notes: input.notes ? clampStr(input.notes, 500) : undefined,
        recordedByUid: actor.uid,
        recordedByName: actor.displayName,
        createdAt: serverTimestamp(),
      })
    );
    const updates: Record<string, unknown> = {
      followUpStatus: nextStatus,
      updatedAt: serverTimestamp(),
    };
    if (input.activityType === 'Repeat Service Visit') {
      updates.visitCount = (visitor.visitCount || 1) + 1;
      updates.lastVisitDate = input.activityDate;
    }
    await updateDoc(doc(db, 'visitors', visitor.id), updates);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `visitors/${visitor.id}/followups/${id}`);
  }
}

export async function getVisitorFollowUps(visitorId: string): Promise<VisitorFollowUp[]> {
  try {
    const q = query(
      collection(db, 'visitors', visitorId, 'followups'),
      where('visitorId', '==', visitorId)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<VisitorFollowUp, 'id'>) }))
      .sort((a, b) => (b.activityDate || '').localeCompare(a.activityDate || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `visitors/${visitorId}/followups`);
  }
}

export async function convertVisitorToMember(
  visitor: Visitor,
  actor: UserProfile
): Promise<{ memberId: string; membershipNumber: string }> {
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

  try {
    await updateDoc(doc(db, 'visitors', visitor.id), {
      followUpStatus: 'Converted to Member',
      linkedMemberId: memberId,
      updatedAt: serverTimestamp(),
    });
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `visitors/${visitor.id}`);
  }
}

// ------------------------------------------------------------------
// Children Ministry
// ------------------------------------------------------------------
export async function createChildProfile(
  input: Omit<ChildProfile, 'id' | 'assemblyId' | 'archived' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = makeId('chd');
  try {
    await setDoc(
      doc(db, 'children', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        fullName: clampStr(input.fullName, 160),
        dateOfBirth: clampStr(input.dateOfBirth, 20),
        gender: input.gender,
        guardianMemberId: input.guardianMemberId ? clampStr(input.guardianMemberId, 128) : undefined,
        guardianName: clampStr(input.guardianName, 140),
        guardianPhone: normalizePhone(input.guardianPhone) || clampStr(input.guardianPhone, 32),
        guardianRelationship: input.guardianRelationship ? clampStr(input.guardianRelationship, 60) : undefined,
        classDepartment: input.classDepartment,
        dedicatedOrBaptised: Boolean(input.dedicatedOrBaptised),
        attendanceCount: Math.max(0, Number(input.attendanceCount) || 0),
        medicalOrMinistryNotes: input.medicalOrMinistryNotes ? clampStr(input.medicalOrMinistryNotes, 600) : undefined,
        archived: false,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `children/${id}`);
  }
}

export async function incrementChildAttendance(child: ChildProfile): Promise<void> {
  try {
    await updateDoc(doc(db, 'children', child.id), {
      attendanceCount: (child.attendanceCount || 0) + 1,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `children/${child.id}`);
  }
}

// ------------------------------------------------------------------
// Water Baptism
// ------------------------------------------------------------------
export async function createBaptismRecord(
  input: Omit<BaptismRecord, 'id' | 'assemblyId' | 'certificateNumber' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = makeId('bap');
  const certificateNumber =
    input.status === 'Baptised' ? await nextSequentialCode('baptisms', 'COP-BAP') : undefined;
  try {
    await setDoc(
      doc(db, 'baptisms', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        candidateName: clampStr(input.candidateName, 160),
        memberId: input.memberId ? clampStr(input.memberId, 128) : undefined,
        baptismDate: clampStr(input.baptismDate, 20),
        venue: clampStr(input.venue, 160),
        officiatingMinister: clampStr(input.officiatingMinister, 140),
        district: input.district ? clampStr(input.district, 120) : undefined,
        status: input.status,
        certificateNumber,
        notes: input.notes ? clampStr(input.notes, 500) : undefined,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    if (input.status === 'Baptised' && input.memberId) {
      await updateDoc(doc(db, 'members', input.memberId), {
        waterBaptised: true,
        waterBaptismDate: clampStr(input.baptismDate, 20),
        baptismMinister: clampStr(input.officiatingMinister, 120),
        baptismDistrict: clampStr(input.district || 'Zion Central District', 100),
        updatedAt: serverTimestamp(),
      });
    }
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `baptisms/${id}`);
  }
}

export async function markBaptismCompleted(record: BaptismRecord, actor: UserProfile): Promise<void> {
  const cert = record.certificateNumber || (await nextSequentialCode('baptisms', 'COP-BAP'));
  try {
    await updateDoc(doc(db, 'baptisms', record.id), {
      status: 'Baptised',
      certificateNumber: cert,
      updatedAt: serverTimestamp(),
    });
    if (record.memberId) {
      await updateDoc(doc(db, 'members', record.memberId), {
        waterBaptised: true,
        waterBaptismDate: record.baptismDate,
        baptismMinister: record.officiatingMinister,
        baptismDistrict: record.district || 'Zion Central District',
        updatedAt: serverTimestamp(),
      });
    }
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'COMPLETE_BAPTISM',
      module: 'Water Baptism',
      recordId: record.id,
      summary: `Issued Water Baptism Certificate ${cert} to ${record.candidateName}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `baptisms/${record.id}`);
  }
}

// ------------------------------------------------------------------
// Attendance Tracking (Duplicate-Safe & Opaque QR Token)
// ------------------------------------------------------------------
export async function createAttendanceSession(
  input: { title: string; serviceCategory: string; sessionDate: string; startTime?: string },
  actor: UserProfile
): Promise<string> {
  const id = makeId('ses');
  const qrToken = `ZION-${generateOpaqueToken(20)}`;
  const qrExpiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
  try {
    await setDoc(
      doc(db, 'attendanceSessions', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        title: clampStr(input.title, 160),
        serviceCategory: clampStr(input.serviceCategory, 80),
        sessionDate: clampStr(input.sessionDate, 20),
        startTime: input.startTime ? clampStr(input.startTime, 20) : undefined,
        status: 'Open',
        qrToken,
        qrExpiresAt,
        presentCount: 0,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `attendanceSessions/${id}`);
  }
}

export async function closeAttendanceSession(session: AttendanceSession, actor: UserProfile): Promise<void> {
  try {
    await updateDoc(doc(db, 'attendanceSessions', session.id), {
      status: 'Closed',
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CLOSE_SESSION',
      module: 'Attendance',
      recordId: session.id,
      summary: `Closed attendance session "${session.title}"`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `attendanceSessions/${session.id}`);
  }
}

export async function checkInMemberToSession(params: {
  session: AttendanceSession;
  member: Member;
  method: 'Manual' | 'QR' | 'Mobile';
  providedQrToken?: string;
  actor: UserProfile;
}): Promise<{ duplicate: boolean }> {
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
  const recRef = doc(db, 'attendanceRecords', recordId);
  const sesRef = doc(db, 'attendanceSessions', session.id);

  try {
    const result = await runTransaction(db, async (tx) => {
      const existingRec = await tx.get(recRef);
      if (existingRec.exists()) {
        return { duplicate: true };
      }
      const sesSnap = await tx.get(sesRef);
      const currentCount = Number(sesSnap.data()?.presentCount || 0);
      tx.set(recRef, {
        assemblyId: DEFAULT_ASSEMBLY_ID,
        sessionId: session.id,
        memberId: member.id,
        memberName: clampStr(member.fullName, 160),
        membershipNumber: clampStr(member.membershipNumber, 40),
        checkInMethod: method,
        status: 'Present',
        recordedByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      tx.update(sesRef, {
        presentCount: currentCount + 1,
        updatedAt: serverTimestamp(),
      });
      return { duplicate: false };
    });
    return result;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `attendanceRecords/${recordId}`);
  }
}

export async function correctAttendanceRecord(
  record: AttendanceRecord,
  newStatus: AttendanceRecord['status'],
  reason: string,
  actor: UserProfile
): Promise<void> {
  if (reason.trim().length < 3) {
    throw new Error('A correction reason (at least 3 characters) is required.');
  }
  try {
    await updateDoc(doc(db, 'attendanceRecords', record.id), {
      previousStatus: record.status,
      status: newStatus,
      correctionReason: clampStr(reason, 300),
      correctedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'CORRECT_ATTENDANCE',
      module: 'Attendance',
      recordId: record.id,
      summary: `Corrected ${record.memberName} from ${record.status} to ${newStatus}: ${reason}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `attendanceRecords/${record.id}`);
  }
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

  const ref = doc(db, 'settings', DEFAULT_ASSEMBLY_ID);
  try {
    await updateDoc(ref, {
      incomeCategories: cleaned,
      updatedByUid: actor.uid,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'UPDATE_INCOME_CATEGORIES',
      module: 'Finance',
      recordId: DEFAULT_ASSEMBLY_ID,
      summary: `Updated income categories list (${cleaned.length} active categories)`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `settings/${DEFAULT_ASSEMBLY_ID}`);
  }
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
  // Multi-income items (single unique receipt number)
  items?: FinanceReceiptItem[];
  // Legacy single-item fields (for backward compatibility)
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
      : clampStr(
          `${normalizedItems[0].category} + ${normalizedItems.length - 1} more`,
          80
        );

  const summaryCreditCode =
    normalizedItems.length === 1
      ? normalizedItems[0].creditAccountCode
      : 'MULTI';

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
      memo: clampStr(
        `${summaryCategory} (${input.paymentMethod}${contextSuffix})`,
        200
      ),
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
  const contextParen = contextTagParts.length > 0 ? ` (${contextTagParts.join(' · ')})` : '';

  try {
    const batch = writeBatch(db);
    batch.set(
      doc(db, 'journalEntries', jeId),
      stripUndefined({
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
        createdAt: serverTimestamp(),
      })
    );
    batch.set(
      doc(db, 'transactions', txId),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        receiptNumber,
        transactionDate: clampStr(input.transactionDate, 20),
        week: validWeek,
        weekType: validWeekType,
        category: summaryCategory,
        ministryAccount: summaryMinistry,
        amount: totalAmount,
        items: normalizedItems,
        paymentMethod: input.paymentMethod,
        payerName: input.payerName?.trim() ? clampStr(input.payerName.trim(), 140) : undefined,
        memberId: input.memberId ? clampStr(input.memberId, 128) : undefined,
        debitAccountCode: input.debitAccountCode,
        creditAccountCode: summaryCreditCode,
        status: 'Posted',
        journalEntryId: jeId,
        notes: input.notes?.trim() ? clampStr(input.notes.trim(), 400) : undefined,
        recordedByUid: actor.uid,
        recordedByName: actor.displayName,
        createdAt: serverTimestamp(),
      })
    );
    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `transactions/${txId}`);
  }
}

export async function updateIncomeReceipt(
  existingTx: FinanceTransaction,
  input: IncomeReceiptInput,
  actor: UserProfile
): Promise<void> {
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
  const txRef = doc(db, 'transactions', existingTx.id);
  const jeRef = doc(db, 'journalEntries', existingTx.journalEntryId);

  try {
    const jeSnap = await getDoc(jeRef);
    const batch = writeBatch(db);

    const txUpdate: Record<string, unknown> = {
      transactionDate: clampStr(input.transactionDate, 20),
      week: validWeek ?? deleteField(),
      weekType: validWeekType ?? deleteField(),
      category: summaryCategory,
      ministryAccount: summaryMinistry,
      amount: totalAmount,
      items: normalizedItems,
      paymentMethod: input.paymentMethod,
      payerName: input.payerName?.trim()
        ? clampStr(input.payerName.trim(), 140)
        : deleteField(),
      debitAccountCode: input.debitAccountCode,
      creditAccountCode: summaryCreditCode,
      notes: input.notes?.trim()
        ? clampStr(input.notes.trim(), 400)
        : deleteField(),
    };

    batch.update(txRef, txUpdate);

    if (jeSnap.exists()) {
      batch.update(jeRef, {
        entryDate: clampStr(input.transactionDate, 20),
        description: clampStr(
          `Income Receipt ${existingTx.receiptNumber} — ${summaryCategory}${contextParen}`,
          300
        ),
        totalDebit: totalAmount,
        totalCredit: totalAmount,
        lines,
      });
    }

    await batch.commit();
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'EDIT_RECEIPT',
      module: 'Finance',
      recordId: existingTx.id,
      summary: `Updated ${existingTx.receiptNumber} (${summaryCategory}${contextParen}) to GHS ${totalAmount.toFixed(2)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transactions/${existingTx.id}`);
  }
}

export async function deleteIncomeReceipt(
  tx: FinanceTransaction,
  actor: UserProfile
): Promise<void> {
  const txRef = doc(db, 'transactions', tx.id);
  const jeRef = tx.journalEntryId ? doc(db, 'journalEntries', tx.journalEntryId) : null;

  try {
    const batch = writeBatch(db);
    batch.delete(txRef);
    if (jeRef) {
      const jeSnap = await getDoc(jeRef);
      if (jeSnap.exists()) {
        batch.delete(jeRef);
      }
    }
    await batch.commit();
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_RECEIPT',
      module: 'Finance',
      recordId: tx.id,
      summary: `Deleted Income Receipt ${tx.receiptNumber} (${tx.category}) for GHS ${tx.amount.toFixed(2)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `transactions/${tx.id}`);
  }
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
  // Multi-entry voucher line items (one unique PV number)
  items?: PaymentVoucherItem[];
  // Legacy single-item fallback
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
      createdAt: serverTimestamp(),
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
      throw new Error(`Item description / narration for line #${idx + 1} must be at least 2 characters.`);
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
): Promise<{ id: string; voucherNumber: string; entryNumber?: string; status: 'draft' | 'submitted' | 'posted' }> {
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

  try {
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

      const batch = writeBatch(db);
      batch.set(doc(db, 'journalEntries', jeId), journalDoc);
      batch.set(
        doc(db, 'paymentVouchers', id),
        stripUndefined({
          assemblyId: DEFAULT_ASSEMBLY_ID,
          voucherNumber,
          voucherDate,
          payeeName,
          chequeNumber,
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
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await batch.commit();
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
    await setDoc(
      doc(db, 'paymentVouchers', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        voucherNumber,
        voucherDate,
        payeeName,
        chequeNumber,
        description: summaryDescription,
        expenseAccountCode: summaryDebitCode,
        creditAccountCode,
        ministryAccount,
        items: normalizedItems,
        amount: totalAmount,
        status,
        submittedByUid: actor.uid,
        submittedByName: actor.displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `paymentVouchers/${id}`);
  }
}

export async function updatePaymentVoucher(
  existingVoucher: PaymentVoucher,
  input: PaymentVoucherInput,
  actor: UserProfile,
  accounts: ChartAccount[] = []
): Promise<{ entryNumber?: string; status: 'draft' | 'submitted' | 'posted' }> {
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

  try {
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

      const batch = writeBatch(db);
      batch.set(doc(db, 'journalEntries', jeId), journalDoc);
      batch.update(doc(db, 'paymentVouchers', existingVoucher.id), {
        voucherDate,
        payeeName,
        chequeNumber: chequeNumber ?? deleteField(),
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
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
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
    await updateDoc(doc(db, 'paymentVouchers', existingVoucher.id), {
      voucherDate,
      payeeName,
      chequeNumber: chequeNumber ?? deleteField(),
      description: summaryDescription,
      expenseAccountCode: summaryDebitCode,
      creditAccountCode,
      ministryAccount,
      items: normalizedItems,
      amount: totalAmount,
      status,
      updatedAt: serverTimestamp(),
    });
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
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `paymentVouchers/${existingVoucher.id}`);
  }
}

export async function updatePostedPaymentVoucher(
  existingVoucher: PaymentVoucher,
  input: PaymentVoucherInput,
  actor: UserProfile,
  accounts: ChartAccount[] = []
): Promise<void> {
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

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'paymentVouchers', existingVoucher.id), {
      voucherDate,
      payeeName,
      chequeNumber: chequeNumber ?? deleteField(),
      description: summaryDescription,
      expenseAccountCode: summaryDebitCode,
      creditAccountCode,
      ministryAccount,
      items: normalizedItems,
      amount: totalAmount,
      updatedAt: serverTimestamp(),
    });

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
      batch.update(doc(db, 'journalEntries', existingVoucher.journalEntryId), {
        entryDate: journalDoc.entryDate,
        description: journalDoc.description,
        totalDebit: journalDoc.totalDebit,
        totalCredit: journalDoc.totalCredit,
        lines: journalDoc.lines,
      });
    }

    await batch.commit();
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'EDIT_POSTED_VOUCHER',
      module: 'Finance',
      recordId: existingVoucher.id,
      summary: `Edited posted voucher ${existingVoucher.voucherNumber} (${payeeName}, GHS ${totalAmount.toFixed(2)})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `paymentVouchers/${existingVoucher.id}`);
  }
}

export async function deletePaymentVoucher(
  voucher: PaymentVoucher,
  actor: UserProfile
): Promise<void> {
  if (voucher.status === 'reversed') {
    throw new Error('Reversed payment vouchers cannot be deleted.');
  }
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'paymentVouchers', voucher.id));
    if (voucher.journalEntryId) {
      batch.delete(doc(db, 'journalEntries', voucher.journalEntryId));
    }
    await batch.commit();
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'DELETE_VOUCHER',
      module: 'Finance',
      recordId: voucher.id,
      summary: `Deleted ${voucher.status} payment voucher ${voucher.voucherNumber} (${voucher.payeeName}, GHS ${voucher.amount.toFixed(2)})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `paymentVouchers/${voucher.id}`);
  }
}

export async function deleteTithesExpenseItem(
  voucher: PaymentVoucher,
  itemIndex: number,
  actor: UserProfile,
  accounts: ChartAccount[] = []
): Promise<void> {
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

  // If this is the only line item on the voucher, delete the whole voucher & linked journal entry
  if (existingItems.length <= 1) {
    await deletePaymentVoucher(voucher, actor);
    return;
  }

  // Otherwise remove only the selected tithes expense item and re-balance the voucher & ledger entry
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
}

export async function submitPaymentVoucher(voucher: PaymentVoucher, actor: UserProfile): Promise<void> {
  try {
    await updateDoc(doc(db, 'paymentVouchers', voucher.id), {
      status: 'submitted',
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'SUBMIT_VOUCHER',
      module: 'Finance',
      recordId: voucher.id,
      summary: `Submitted ${voucher.voucherNumber} for approval`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `paymentVouchers/${voucher.id}`);
  }
}

export async function approvePaymentVoucher(voucher: PaymentVoucher, actor: UserProfile): Promise<void> {
  if (voucher.submittedByUid === actor.uid && actor.role !== 'admin') {
    throw new Error('Separation of duties violation: A second authorized officer must approve this voucher.');
  }
  try {
    await updateDoc(doc(db, 'paymentVouchers', voucher.id), {
      status: 'approved',
      firstApproverUid: actor.uid,
      firstApproverName: actor.displayName,
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'APPROVE_VOUCHER',
      module: 'Finance',
      recordId: voucher.id,
      summary: `Approved payment voucher ${voucher.voucherNumber} for GHS ${voucher.amount.toFixed(2)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `paymentVouchers/${voucher.id}`);
  }
}

export async function approveAndPostPaymentVoucher(
  voucher: PaymentVoucher,
  accounts: ChartAccount[],
  actor: UserProfile
): Promise<string> {
  if (voucher.status !== 'submitted') {
    throw new Error('Only submitted payment vouchers can be approved and posted.');
  }
  if (voucher.submittedByUid === actor.uid && actor.role !== 'admin') {
    throw new Error('Separation of duties violation: A second authorized officer must approve this voucher.');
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

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'journalEntries', jeId), journalDoc);
    batch.update(doc(db, 'paymentVouchers', voucher.id), {
      status: 'posted',
      firstApproverUid: actor.uid,
      firstApproverName: actor.displayName,
      journalEntryId: jeId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `paymentVouchers/${voucher.id}`);
  }
}

export async function rejectPaymentVoucher(
  voucher: PaymentVoucher,
  reason: string,
  actor: UserProfile
): Promise<void> {
  if (reason.trim().length < 3) {
    throw new Error('Rejection reason must be at least 3 characters.');
  }
  try {
    await updateDoc(doc(db, 'paymentVouchers', voucher.id), {
      status: 'rejected',
      rejectionReason: clampStr(reason, 300),
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'REJECT_VOUCHER',
      module: 'Finance',
      recordId: voucher.id,
      summary: `Rejected ${voucher.voucherNumber}: ${reason}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `paymentVouchers/${voucher.id}`);
  }
}

export async function postApprovedVoucherToJournal(
  voucher: PaymentVoucher,
  accounts: ChartAccount[],
  actor: UserProfile
): Promise<string> {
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

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'journalEntries', jeId), journalDoc);
    batch.update(doc(db, 'paymentVouchers', voucher.id), {
      status: 'posted',
      journalEntryId: jeId,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `paymentVouchers/${voucher.id}`);
  }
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
  const revNumber = await nextSequentialCode('journals', 'REV');
  const revId = makeId('rev');
  const flippedLines: JournalLine[] = originalEntry.lines.map((line) => ({
    accountCode: line.accountCode,
    accountName: line.accountName,
    debit: line.credit,
    credit: line.debit,
    memo: `Reversal of ${originalEntry.entryNumber}: ${reason}`,
  }));

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'journalEntries', revId), {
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
      createdAt: serverTimestamp(),
    });
    batch.update(doc(db, 'journalEntries', originalEntryId), {
      status: 'Reversed',
      reversedByEntryId: revId,
    });
    if (originalEntry.referenceType === 'Receipt' && originalEntry.referenceId) {
      batch.update(doc(db, 'transactions', originalEntry.referenceId), {
        status: 'Reversed',
      });
    }
    if (originalEntry.referenceType === 'Voucher' && originalEntry.referenceId) {
      batch.update(doc(db, 'paymentVouchers', originalEntry.referenceId), {
        status: 'reversed',
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `journalEntries/${originalEntryId}`);
  }
}

export async function createBankDeposit(
  input: Omit<BankDeposit, 'id' | 'assemblyId' | 'recordedByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = makeId('dep');
  try {
    await setDoc(
      doc(db, 'bankDeposits', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        depositDate: clampStr(input.depositDate, 20),
        bankName: clampStr(input.bankName, 120),
        accountNumber: input.accountNumber ? clampStr(input.accountNumber, 40) : undefined,
        slipReference: clampStr(input.slipReference, 60),
        amount: Number(input.amount),
        reconciled: Boolean(input.reconciled),
        reconciledDate: input.reconciled ? todayIsoDate() : undefined,
        notes: input.notes ? clampStr(input.notes, 400) : undefined,
        recordedByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `bankDeposits/${id}`);
  }
}

export async function toggleDepositReconciled(deposit: BankDeposit, actor: UserProfile): Promise<void> {
  const next = !deposit.reconciled;
  try {
    await updateDoc(doc(db, 'bankDeposits', deposit.id), {
      reconciled: next,
      reconciledDate: next ? todayIsoDate() : '',
      updatedAt: serverTimestamp(),
    });
    await logAuditEvent({
      actorUid: actor.uid,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: 'RECONCILE_DEPOSIT',
      module: 'Finance',
      recordId: deposit.id,
      summary: `Marked deposit ${deposit.slipReference} as ${next ? 'Reconciled' : 'Unreconciled'}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bankDeposits/${deposit.id}`);
  }
}

export async function createBudgetAllocation(
  input: Omit<BudgetAllocation, 'id' | 'assemblyId' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = makeId('bdg');
  try {
    await setDoc(
      doc(db, 'budgets', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        fiscalYear: Number(input.fiscalYear),
        period: input.period,
        accountCode: clampStr(input.accountCode, 24),
        accountName: clampStr(input.accountName, 120),
        ministryAccount: input.ministryAccount ? clampStr(input.ministryAccount, 60) : undefined,
        allocatedAmount: Number(input.allocatedAmount),
        notes: input.notes ? clampStr(input.notes, 300) : undefined,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `budgets/${id}`);
  }
}

// ------------------------------------------------------------------
// Assets & Maintenance
// ------------------------------------------------------------------
export async function createAsset(
  input: Omit<ChurchAsset, 'id' | 'assemblyId' | 'assetCode' | 'archived' | 'createdByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = makeId('ast');
  const assetCode = await nextSequentialCode('assets', 'AST-ZION');
  try {
    await setDoc(
      doc(db, 'assets', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        assetCode,
        name: clampStr(input.name, 140),
        category: clampStr(input.category, 80),
        description: input.description ? clampStr(input.description, 500) : undefined,
        purchaseDate: clampStr(input.purchaseDate, 20),
        purchaseValue: Math.max(0, Number(input.purchaseValue) || 0),
        usefulLifeYears: Math.max(1, Number(input.usefulLifeYears) || 5),
        salvageValue: Math.max(0, Number(input.salvageValue) || 0),
        location: clampStr(input.location, 120),
        condition: input.condition,
        responsibleOfficer: input.responsibleOfficer ? clampStr(input.responsibleOfficer, 120) : undefined,
        warrantyExpiry: input.warrantyExpiry ? clampStr(input.warrantyExpiry, 20) : undefined,
        documentRef: input.documentRef ? clampStr(input.documentRef, 240) : undefined,
        archived: false,
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `assets/${id}`);
  }
}

export async function addAssetMaintenance(
  asset: ChurchAsset,
  input: Omit<AssetMaintenance, 'id' | 'assemblyId' | 'assetId' | 'assetCode' | 'assetName' | 'recordedByUid' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = makeId('mnt');
  try {
    await setDoc(
      doc(db, 'assetMaintenance', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        assetId: asset.id,
        assetCode: asset.assetCode,
        assetName: asset.name,
        maintenanceDate: clampStr(input.maintenanceDate, 20),
        maintenanceType: input.maintenanceType,
        vendorOrTechnician: input.vendorOrTechnician ? clampStr(input.vendorOrTechnician, 120) : undefined,
        cost: Math.max(0, Number(input.cost) || 0),
        status: input.status,
        notes: input.notes ? clampStr(input.notes, 500) : undefined,
        recordedByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `assetMaintenance/${id}`);
  }
}

// ------------------------------------------------------------------
// Bulk SMS Campaigns
// ------------------------------------------------------------------
export async function createSmsCampaign(
  input: Omit<SmsCampaign, 'id' | 'assemblyId' | 'createdByUid' | 'createdByName' | 'createdAt' | 'updatedAt'>,
  actor: UserProfile
): Promise<string> {
  const id = makeId('sms');
  try {
    await setDoc(
      doc(db, 'smsCampaigns', id),
      stripUndefined({
        assemblyId: DEFAULT_ASSEMBLY_ID,
        title: clampStr(input.title, 140),
        templateType: input.templateType,
        audienceType: input.audienceType,
        audienceFilter: input.audienceFilter ? clampStr(input.audienceFilter, 140) : undefined,
        messageBody: clampStr(input.messageBody, 640),
        recipientCount: Math.max(0, Number(input.recipientCount) || 0),
        deliveredCount: Math.max(0, Number(input.deliveredCount) || 0),
        failedCount: Math.max(0, Number(input.failedCount) || 0),
        estimatedCost: Math.max(0, Number(input.estimatedCost) || 0),
        status: input.status,
        scheduledFor: input.scheduledFor ? clampStr(input.scheduledFor, 40) : undefined,
        providerRef: input.providerRef ? clampStr(input.providerRef, 120) : undefined,
        createdByUid: actor.uid,
        createdByName: actor.displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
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
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `smsCampaigns/${id}`);
  }
}

export async function seedSampleAssemblyData(actor: UserProfile): Promise<void> {
  if (actor.role !== 'admin') throw new Error('Only Administrators can seed initial assembly records.');

  const sampleMembers: Array<Omit<Member, 'id' | 'assemblyId' | 'membershipNumber' | 'fullName' | 'createdByUid' | 'createdAt' | 'updatedAt' | 'archived'>> = [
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
}
