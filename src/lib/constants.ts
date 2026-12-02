import type { EducationLevel, MaritalStatus, MembershipStatus, OfficerClass } from '../types';

export const DEFAULT_ASSEMBLY_ID = 'cop-zion-main';
export const BOOTSTRAPPED_ADMIN_EMAIL = 'kwekumprah54@gmail.com';
export const SYSTEM_LOGO_URL = '/assets/aistudio/cop_logo_White_58d9b585.png';

export const OFFICER_CLASSES: OfficerClass[] = [
  'Member',
  'Pastor',
  "Pastor's Wife",
  'Elder',
  'Deacon',
  'Deaconess',
  'Retired Officer',
];

export const MEMBER_TITLES = [
  'Pastor',
  "Pastor's Wife",
  'Elder',
  'Deacon',
  'Deaconess',
  'Retired Officer',
  'Mr.',
  'Mrs.',
  'Dr.',
  'Brother',
  'Sister',
] as const;

export const MEMBERSHIP_STATUSES: MembershipStatus[] = [
  'Active',
  'Inactive',
  'Traveled',
  'Old Age',
  'Transferred In',
  'Transferred Out',
  'Deceased',
];

export const MARITAL_STATUSES: MaritalStatus[] = ['Single', 'Married', 'Divorced', 'Widowed'];
export const EDUCATION_LEVELS: EducationLevel[] = ['Basic', 'Secondary', 'Tertiary', 'No Education'];

export const DEFAULT_SERVICE_CATEGORIES = [
  'Sunday Worship Service',
  'Midweek Bible Study',
  'Friday Prayer Meeting',
  'Communion Service',
  'Youth & Young Adults Service',
  'Women Movement Meeting',
  'PEMEM Meeting',
  'Evangelism & Outreach',
  'Special Convention / Crusade',
];

export const DEFAULT_MINISTRIES = [
  'General Assembly',
  'Children',
  'Women',
  'PEMEM',
  'Evangelism',
  'Youth',
];

export const MINISTRY_ACCOUNTS = [
  { ministry: 'Children', code: '4131', name: 'Children Ministry Account' },
  { ministry: 'Women', code: '4132', name: 'Women Ministry Account' },
  { ministry: 'PEMEM', code: '4133', name: 'PEMEM Ministry Account' },
  { ministry: 'Evangelism', code: '4134', name: 'Evangelism Ministry Account' },
  { ministry: 'Youth', code: '4135', name: 'Youth Ministry Account' },
] as const;

export function getMinistryAccountMeta(ministryName?: string) {
  if (!ministryName) return null;
  const norm = ministryName.trim().toLowerCase();
  return (
    MINISTRY_ACCOUNTS.find(
      (m) =>
        m.ministry.toLowerCase() === norm ||
        norm.startsWith(m.ministry.toLowerCase())
    ) || null
  );
}

export function isMinistryAccountCode(code?: string): boolean {
  return Boolean(code && /^413\d$/.test(code));
}

export const DEFAULT_SHEPHERDING_GROUPS = [
  'Cell 1 — Zion Central',
  'Cell 2 — Bethel North',
  'Cell 3 — Shiloh East',
  'Cell 4 — Ebenezer South',
  'Cell 5 — Goshen West',
];

export const RECEIPT_WEEKS = [
  'Week 1',
  'Week 2',
  'Week 3',
  'Week 4',
  'Week 5',
] as const;

export const WEEK_TYPES = [
  'Local Week',
  'Welfare Week',
  "Lord's Supper",
  'Gospel Sunday',
  'Pensions Week',
  'Mckeown Missions Week',
  "Children's Week",
  "Women's Week",
  'Youth Week',
  'Pemem Week',
  'Evangelism Week',
  'GPCC/Outreach Week',
  'Pentsos Week',
  'District Week',
  'Area Week',
] as const;

export const PAYMENT_METHODS = [
  'Cash',
  'Mobile Money',
  'Bank Transfer',
  'Bank Deposit',
  'Cheque',
] as const;

export const INCOME_CATEGORIES = [
  { label: 'Tithes', accountCode: '4010' },
  { label: 'Missions Offering', accountCode: '4020' },
  { label: 'Freewill Offering', accountCode: '4030' },
  { label: 'Donations / Support', accountCode: '4040' },
  { label: 'PENTSOS', accountCode: '4050' },
  { label: 'PU Offering', accountCode: '4060' },
  { label: 'GPCC', accountCode: '4070' },
  { label: 'Outreach', accountCode: '4080' },
  { label: 'Pension', accountCode: '4090' },
  { label: 'McKeown Missions', accountCode: '4100' },
  { label: 'Area Week', accountCode: '4110' },
  { label: 'Welfare', accountCode: '4120' },
  { label: 'Ministry Account Income', accountCode: '4130' },
  { label: 'Evening Service', accountCode: '4140' },
  { label: 'Local Offering', accountCode: '4150' },
  { label: 'FundRaising', accountCode: '4150' },
];

export const ASSET_CATEGORIES = [
  'Chairs & Seating',
  'Audio & Speakers',
  'Microphones & Mixers',
  'Musical Instruments',
  'Media & Projection',
  'Office & IT Equipment',
  'Furniture & Pulpit',
  'Generators & Electrical',
  'Vehicles & Transport',
  'Building & Fixtures',
];

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

export const TITHES_EXPENSE_ACCOUNTS = [
  {
    key: 'light_bill',
    label: 'Light Bill (Electricity)',
    code: '5011',
    name: 'Light Bill — Tithes Expense',
    defaultPayee: 'Electricity Company (Light Bill)',
  },
  {
    key: 'water_bill',
    label: 'Water Bill',
    code: '5012',
    name: 'Water Bill — Tithes Expense',
    defaultPayee: 'Water Utility (Water Bill)',
  },
  {
    key: 'communion',
    label: "Communion (Lord's Supper)",
    code: '5013',
    name: 'Communion — Tithes Expense',
    defaultPayee: 'Communion Elements & Supplies',
  },
] as const;

export const DEFAULT_CHART_OF_ACCOUNTS: Array<{
  code: string;
  name: string;
  accountType: 'Asset' | 'Liability' | 'Equity' | 'Income' | 'Expense';
  category: string;
  ministry: string;
}> = [
  { code: '1010', name: 'Cash on Hand — Local Treasury', accountType: 'Asset', category: 'Cash & Bank', ministry: 'General Assembly' },
  { code: '1020', name: 'Main Assembly Bank Account', accountType: 'Asset', category: 'Cash & Bank', ministry: 'General Assembly' },
  { code: '1030', name: 'Mobile Money Collection Wallet', accountType: 'Asset', category: 'Cash & Bank', ministry: 'General Assembly' },
  { code: '1040', name: 'Welfare Fund Bank Account', accountType: 'Asset', category: 'Cash & Bank', ministry: 'General Assembly' },
  { code: '2010', name: 'District / HQ Remittance Payable', accountType: 'Liability', category: 'Remittances', ministry: 'General Assembly' },
  { code: '3010', name: 'General Assembly Accumulated Fund', accountType: 'Equity', category: 'Fund Balances', ministry: 'General Assembly' },
  { code: '4010', name: 'Tithes Income', accountType: 'Income', category: 'Tithes', ministry: 'General Assembly' },
  { code: '4020', name: 'Missions Offering', accountType: 'Income', category: 'Missions Offering', ministry: 'General Assembly' },
  { code: '4030', name: 'Freewill Offering', accountType: 'Income', category: 'Freewill Offering', ministry: 'General Assembly' },
  { code: '4040', name: 'Donations & Support', accountType: 'Income', category: 'Donations / Support', ministry: 'General Assembly' },
  { code: '4050', name: 'PENTSOS Offering', accountType: 'Income', category: 'PENTSOS', ministry: 'General Assembly' },
  { code: '4060', name: 'PU Offering', accountType: 'Income', category: 'PU Offering', ministry: 'General Assembly' },
  { code: '4070', name: 'GPCC Contribution', accountType: 'Income', category: 'GPCC', ministry: 'General Assembly' },
  { code: '4080', name: 'Outreach Offering', accountType: 'Income', category: 'Outreach', ministry: 'Evangelism' },
  { code: '4090', name: 'Pension Contribution', accountType: 'Income', category: 'Pension', ministry: 'General Assembly' },
  { code: '4100', name: 'McKeown Missions Offering', accountType: 'Income', category: 'McKeown Missions', ministry: 'General Assembly' },
  { code: '4110', name: 'Area Week Offering', accountType: 'Income', category: 'Area Week', ministry: 'General Assembly' },
  { code: '4120', name: 'Welfare Dues & Support', accountType: 'Income', category: 'Welfare', ministry: 'General Assembly' },
  { code: '4130', name: 'Ministry Accounts Income', accountType: 'Income', category: 'Ministry Account Income', ministry: 'General Assembly' },
  { code: '4131', name: 'Children Ministry Account', accountType: 'Income', category: 'Ministry Account Income', ministry: 'Children' },
  { code: '4132', name: 'Women Ministry Account', accountType: 'Income', category: 'Ministry Account Income', ministry: 'Women' },
  { code: '4133', name: 'PEMEM Ministry Account', accountType: 'Income', category: 'Ministry Account Income', ministry: 'PEMEM' },
  { code: '4134', name: 'Evangelism Ministry Account', accountType: 'Income', category: 'Ministry Account Income', ministry: 'Evangelism' },
  { code: '4135', name: 'Youth Ministry Account', accountType: 'Income', category: 'Ministry Account Income', ministry: 'Youth' },
  { code: '4140', name: 'Evening Service Offering', accountType: 'Income', category: 'Evening Service', ministry: 'General Assembly' },
  { code: '4150', name: 'Local Offering & FundRaising', accountType: 'Income', category: 'Local Offering & FundRaising', ministry: 'General Assembly' },
  { code: '5010', name: 'Utilities, Electricity & Water', accountType: 'Expense', category: 'Operations', ministry: 'General Assembly' },
  { code: '5011', name: 'Light Bill — Tithes Expense', accountType: 'Expense', category: 'Tithes Expense', ministry: 'Tithes' },
  { code: '5012', name: 'Water Bill — Tithes Expense', accountType: 'Expense', category: 'Tithes Expense', ministry: 'Tithes' },
  { code: '5013', name: 'Communion — Tithes Expense', accountType: 'Expense', category: 'Tithes Expense', ministry: 'Tithes' },
  { code: '5020', name: 'Welfare & Benevolence Disbursements', accountType: 'Expense', category: 'Welfare', ministry: 'General Assembly' },
  { code: '5030', name: 'Evangelism & Missions Expense', accountType: 'Expense', category: 'Ministry', ministry: 'Evangelism' },
  { code: '5040', name: 'Equipment Maintenance & Repairs', accountType: 'Expense', category: 'Assets', ministry: 'General Assembly' },
  { code: '5050', name: 'Ministry Programme Expenses', accountType: 'Expense', category: 'Ministry', ministry: 'Youth' },
  { code: '5060', name: 'Administration, Stationery & SMS', accountType: 'Expense', category: 'Operations', ministry: 'General Assembly' },
  { code: '5070', name: 'HQ & District Remittances', accountType: 'Expense', category: 'Remittances', ministry: 'General Assembly' },
];

export const SMS_TEMPLATES: Record<string, string> = {
  Birthday: 'Happy Birthday {name}! The Leadership and entire COP Zion Assembly celebrate God\'s faithfulness in your life today. May His grace abound unto you.',
  'Service Reminder': 'Beloved {name}, remember our worship service at COP Zion Assembly tomorrow at 7:30 AM. Come expectant for a mighty encounter!',
  Announcement: 'Notice from COP Zion Assembly: Dear {name}, please take note of this important assembly update. Contact the Local Secretary for details.',
  Event: 'Special Programme Alert! Join COP Zion Assembly for our upcoming convention. Invite family and friends.',
  'Follow-up': 'Greetings {name}, we missed seeing you at COP Zion Assembly and are praying with you. Reach out to your shepherding leader anytime.',
  Custom: '',
};
