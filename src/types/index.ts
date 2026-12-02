import type { Timestamp } from 'firebase/firestore';

export type UserRole =
  | 'admin'
  | 'presiding_elder'
  | 'local_secretary'
  | 'finance_secretary'
  | 'ministry_leader'
  | 'viewer'
  | 'member'
  | 'pending';

export type ModuleKey =
  | 'dashboard'
  | 'members'
  | 'converts'
  | 'visitors'
  | 'children'
  | 'baptisms'
  | 'attendance'
  | 'finance'
  | 'monthly_report'
  | 'tithes_statement'
  | 'sms'
  | 'assets'
  | 'users'
  | 'reports'
  | 'settings';

export type PermissionAction =
  | 'view'
  | 'create'
  | 'edit'
  | 'archive'
  | 'approve'
  | 'export'
  | 'print'
  | 'manage_settings';

export type Gender = 'Male' | 'Female';
export type MaritalStatus = 'Single' | 'Married' | 'Divorced' | 'Widowed';
export type EducationLevel = 'Basic' | 'Secondary' | 'Tertiary' | 'No Education';
export type OfficerClass =
  | 'Member'
  | 'Pastor'
  | "Pastor's Wife"
  | 'Elder'
  | 'Deacon'
  | 'Deaconess'
  | 'Retired Officer';
export type MembershipStatus =
  | 'Active'
  | 'Inactive'
  | 'Traveled'
  | 'Old Age'
  | 'Transferred In'
  | 'Transferred Out'
  | 'Deceased';

export type OfficerPosition =
  | 'Presiding Elder'
  | 'Local Secretary'
  | 'Financial Secretary'
  | 'System Administrator'
  | 'Ministry Leader'
  | 'Read-Only Viewer';

export type CustomPermissionsMap = Partial<Record<ModuleKey, PermissionAction[]>>;

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  username?: string;
  position?: OfficerPosition | string;
  dateOfBirth?: string;
  gender?: Gender;
  role: UserRole;
  active: boolean;
  assemblyId: string;
  phone?: string;
  officerTitle?: string;
  ministry?: string;
  shepherdingGroup?: string;
  residentialAddress?: string;
  notes?: string;
  customPermissions?: CustomPermissionsMap;
  createdByUid?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
  lastLoginAt?: Timestamp;
}

export interface IncomeCategoryOption {
  label: string;
  accountCode: string;
}

export interface ChurchSettings {
  id: string;
  assemblyId: string;
  churchName: string;
  district: string;
  area: string;
  address: string;
  gpsAddress: string;
  phone: string;
  email: string;
  currency: string;
  serviceCategories: string[];
  ministries: string[];
  shepherdingGroups: string[];
  incomeCategories?: IncomeCategoryOption[];
  smsSenderId: string;
  smsCostPerUnit: number;
  voucherApprovalThreshold: number;
  updatedByUid: string;
  updatedAt?: Timestamp;
}

export interface Member {
  id: string;
  assemblyId: string;
  membershipNumber: string;
  title?: string;
  firstName: string;
  middleName?: string;
  surname: string;
  fullName: string;
  dateOfBirth?: string;
  gender: Gender;
  maritalStatus?: MaritalStatus;
  hometown?: string;
  placeOfBirth?: string;
  occupation?: string;
  educationLevel?: EducationLevel;
  photoUrl?: string;
  primaryPhone: string;
  alternativePhone?: string;
  email?: string;
  gpsAddress?: string;
  houseNumber?: string;
  residentialAddress?: string;
  suburb?: string;
  streetName?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  officerClass: OfficerClass;
  shepherdingGroup?: string;
  ministry?: string;
  linkedConvertId?: string;
  linkedVisitorId?: string;
  waterBaptised: boolean;
  waterBaptismDate?: string;
  baptismMinister?: string;
  baptismDistrict?: string;
  holySpiritBaptised: boolean;
  holySpiritBaptismDate?: string;
  membershipStatus: MembershipStatus;
  isSuspended: boolean;
  suspensionDate?: string;
  suspensionReason?: string;
  suspensionEndDate?: string;
  transferDistrict?: string;
  transferDate?: string;
  transferReason?: string;
  travelDate?: string;
  travelDestination?: string;
  travelReason?: string;
  isSchooling: boolean;
  schoolName?: string;
  schoolProgramme?: string;
  schoolStartDate?: string;
  schoolExpectedGraduation?: string;
  schoolNotes?: string;
  onboardingComplete?: boolean;
  membershipClassCompleted?: boolean;
  notes?: string;
  archived: boolean;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MemberPortalProfile {
  portalKey: string;
  memberId: string;
  assemblyId: string;
  assemblyName: string;
  membershipNumber: string;
  title?: string;
  firstName: string;
  middleName?: string;
  surname: string;
  fullName: string;
  dateOfBirth?: string;
  gender: Gender;
  maritalStatus?: MaritalStatus;
  hometown?: string;
  placeOfBirth?: string;
  occupation?: string;
  educationLevel?: EducationLevel;
  photoUrl?: string;
  primaryPhone: string;
  alternativePhone?: string;
  email?: string;
  gpsAddress?: string;
  houseNumber?: string;
  residentialAddress?: string;
  suburb?: string;
  streetName?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  officerClass: OfficerClass;
  shepherdingGroup?: string;
  ministry?: string;
  waterBaptised: boolean;
  waterBaptismDate?: string;
  baptismMinister?: string;
  baptismDistrict?: string;
  holySpiritBaptised: boolean;
  holySpiritBaptismDate?: string;
  membershipStatus: MembershipStatus;
  isSchooling: boolean;
  schoolName?: string;
  schoolProgramme?: string;
  schoolStartDate?: string;
  schoolExpectedGraduation?: string;
  onboardingComplete?: boolean;
  membershipClassCompleted?: boolean;
  updatedAt?: Timestamp;
}

export interface MemberStatusHistory {
  id: string;
  memberId: string;
  assemblyId: string;
  changeType:
    | 'Status Change'
    | 'Suspension'
    | 'Transfer'
    | 'Travel'
    | 'Schooling'
    | 'Officer Appointment'
    | 'Review';
  previousValue?: string;
  newValue: string;
  reason?: string;
  effectiveDate: string;
  recordedByUid: string;
  recordedByName?: string;
  createdAt?: Timestamp;
}

export interface NewConvert {
  id: string;
  assemblyId: string;
  fullName: string;
  gender: Gender;
  phone: string;
  email?: string;
  address?: string;
  conversionDate: string;
  conversionPlace?: string;
  followUpLeader?: string;
  shepherdingGroup?: string;
  status: 'Active Follow-up' | 'Completed' | 'Converted to Member' | 'Inactive';
  linkedMemberId?: string;
  notes?: string;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ConvertFollowUp {
  id: string;
  convertId: string;
  assemblyId: string;
  weekNumber: number;
  activityType: 'Phone Call' | 'Home Visit' | 'Church Attendance' | 'Discipleship Class' | 'Message';
  activityDate: string;
  outcome: string;
  notes?: string;
  recordedByUid: string;
  recordedByName?: string;
  createdAt?: Timestamp;
}

export interface Visitor {
  id: string;
  assemblyId: string;
  fullName: string;
  gender: Gender;
  phone: string;
  email?: string;
  address?: string;
  firstVisitDate: string;
  lastVisitDate: string;
  visitCount: number;
  serviceAttended?: string;
  invitingMember?: string;
  followUpLeader?: string;
  followUpStatus: 'Pending' | 'Contacted' | 'Visited' | 'Converted to Member' | 'Closed';
  linkedMemberId?: string;
  notes?: string;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface VisitorFollowUp {
  id: string;
  visitorId: string;
  assemblyId: string;
  activityType: 'Phone Call' | 'Home Visit' | 'Repeat Service Visit' | 'Message';
  activityDate: string;
  outcome: string;
  notes?: string;
  recordedByUid: string;
  recordedByName?: string;
  createdAt?: Timestamp;
}

export interface ChildProfile {
  id: string;
  assemblyId: string;
  fullName: string;
  dateOfBirth: string;
  gender: Gender;
  guardianMemberId?: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelationship?: string;
  classDepartment: 'Nursery (0-6)' | 'Beginners (7-9)' | 'Juniors (10-12)';
  dedicatedOrBaptised: boolean;
  attendanceCount: number;
  medicalOrMinistryNotes?: string;
  archived: boolean;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BaptismRecord {
  id: string;
  assemblyId: string;
  candidateName: string;
  memberId?: string;
  baptismDate: string;
  venue: string;
  officiatingMinister: string;
  district?: string;
  status: 'Candidate' | 'Scheduled' | 'Baptised' | 'Deferred';
  certificateNumber?: string;
  notes?: string;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceSession {
  id: string;
  assemblyId: string;
  title: string;
  serviceCategory: string;
  sessionDate: string;
  startTime?: string;
  status: 'Open' | 'Closed';
  qrToken: string;
  qrExpiresAt: string;
  presentCount: number;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AttendanceRecord {
  id: string;
  assemblyId: string;
  sessionId: string;
  memberId: string;
  memberName: string;
  membershipNumber?: string;
  checkInMethod: 'Manual' | 'QR' | 'Mobile';
  status: 'Present' | 'Late' | 'Excused' | 'Absent';
  recordedByUid: string;
  correctionReason?: string;
  previousStatus?: string;
  correctedByUid?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChartAccount {
  id: string;
  assemblyId: string;
  code: string;
  name: string;
  accountType: 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';
  category?: string;
  ministry?: string;
  active: boolean;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface JournalLine {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
  memo?: string;
}

export interface JournalEntry {
  id: string;
  assemblyId: string;
  entryNumber: string;
  entryDate: string;
  description: string;
  referenceType: 'Receipt' | 'Voucher' | 'Deposit' | 'Adjustment' | 'Reversal';
  referenceId?: string;
  status: 'Posted' | 'Reversed';
  reversedByEntryId?: string;
  reversesEntryId?: string;
  totalDebit: number;
  totalCredit: number;
  lines: JournalLine[];
  idempotencyKey: string;
  postedByUid: string;
  postedByName?: string;
  createdAt?: Timestamp;
}

export type ReceiptWeek = 'Week 1' | 'Week 2' | 'Week 3' | 'Week 4' | 'Week 5';

export type WeekType =
  | 'Local Week'
  | 'Welfare Week'
  | "Lord's Supper"
  | 'Gospel Sunday'
  | 'Pensions Week'
  | 'Mckeown Missions Week'
  | "Children's Week"
  | "Women's Week"
  | 'Youth Week'
  | 'Pemem Week'
  | 'Evangelism Week'
  | 'GPCC/Outreach Week'
  | 'Pentsos Week'
  | 'District Week'
  | 'Area Week';

export type PaymentMethod =
  | 'Cash'
  | 'Mobile Money'
  | 'Bank Transfer'
  | 'Bank Deposit'
  | 'Cheque';

export interface FinanceReceiptItem {
  category: string;
  creditAccountCode: string;
  creditAccountName: string;
  ministryAccount?: string;
  amount: number;
}

export interface FinanceTransaction {
  id: string;
  assemblyId: string;
  receiptNumber: string;
  transactionDate: string;
  week?: ReceiptWeek;
  weekType?: WeekType;
  category: string;
  ministryAccount?: string;
  amount: number;
  items?: FinanceReceiptItem[];
  paymentMethod: PaymentMethod;
  payerName?: string;
  memberId?: string;
  debitAccountCode: string;
  creditAccountCode: string;
  status: 'Posted' | 'Reversed';
  journalEntryId: string;
  notes?: string;
  recordedByUid: string;
  recordedByName?: string;
  createdAt?: Timestamp;
}

export interface PaymentVoucherItem {
  description: string;
  debitAccountCode: string;
  debitAccountName: string;
  amount: number;
}

export interface PaymentVoucher {
  id: string;
  assemblyId: string;
  voucherNumber: string;
  voucherDate: string;
  payeeName: string;
  chequeNumber?: string;
  description: string;
  expenseAccountCode: string;
  creditAccountCode: string;
  ministryAccount?: string;
  items?: PaymentVoucherItem[];
  amount: number;
  status: 'draft' | 'submitted' | 'approved' | 'rejected' | 'posted' | 'reversed';
  submittedByUid: string;
  submittedByName?: string;
  firstApproverUid?: string;
  firstApproverName?: string;
  secondApproverUid?: string;
  secondApproverName?: string;
  rejectionReason?: string;
  journalEntryId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BankDeposit {
  id: string;
  assemblyId: string;
  depositDate: string;
  bankName: string;
  accountNumber?: string;
  slipReference: string;
  amount: number;
  reconciled: boolean;
  reconciledDate?: string;
  notes?: string;
  recordedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface BudgetAllocation {
  id: string;
  assemblyId: string;
  fiscalYear: number;
  period: 'Annual' | 'Q1' | 'Q2' | 'Q3' | 'Q4';
  accountCode: string;
  accountName: string;
  ministryAccount?: string;
  allocatedAmount: number;
  notes?: string;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ChurchAsset {
  id: string;
  assemblyId: string;
  assetCode: string;
  name: string;
  category: string;
  description?: string;
  purchaseDate: string;
  purchaseValue: number;
  usefulLifeYears: number;
  salvageValue: number;
  location: string;
  condition: 'Excellent' | 'Good' | 'Fair' | 'Needs Repair' | 'Disposed';
  responsibleOfficer?: string;
  warrantyExpiry?: string;
  documentRef?: string;
  archived: boolean;
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AssetMaintenance {
  id: string;
  assemblyId: string;
  assetId: string;
  assetCode?: string;
  assetName?: string;
  maintenanceDate: string;
  maintenanceType: 'Routine Service' | 'Repair' | 'Inspection' | 'Upgrade';
  vendorOrTechnician?: string;
  cost: number;
  status: 'Scheduled' | 'In Progress' | 'Completed';
  notes?: string;
  recordedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface SmsCampaign {
  id: string;
  assemblyId: string;
  title: string;
  templateType: 'Birthday' | 'Service Reminder' | 'Announcement' | 'Event' | 'Follow-up' | 'Custom';
  audienceType: 'All Members' | 'Officers' | 'Shepherding Group' | 'Visitors' | 'New Converts' | 'Individual';
  audienceFilter?: string;
  messageBody: string;
  recipientCount: number;
  deliveredCount: number;
  failedCount: number;
  estimatedCost: number;
  status: 'Draft' | 'Scheduled' | 'Sent' | 'Failed';
  scheduledFor?: string;
  providerRef?: string;
  createdByUid: string;
  createdByName?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface NotificationItem {
  id: string;
  assemblyId: string;
  targetUid: string;
  title: string;
  body: string;
  category: 'Finance' | 'Membership' | 'Attendance' | 'SMS' | 'Security' | 'System';
  read: boolean;
  createdAt?: Timestamp;
}

export interface AuditLog {
  id: string;
  assemblyId: string;
  actorUid: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  module: string;
  recordId?: string;
  summary: string;
  createdAt?: Timestamp;
}
