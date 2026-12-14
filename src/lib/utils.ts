import type { ChurchAsset, Member } from '../types';

export function clampStr(val: string | undefined | null, maxLen: number): string {
  if (!val) return '';
  return val.trim().slice(0, maxLen);
}

export function formatMemberFullName(
  member: Pick<Member, 'firstName' | 'middleName' | 'surname' | 'fullName'>
): string {
  const composed = [member.firstName, member.middleName, member.surname]
    .filter(Boolean)
    .join(' ')
    .trim();
  return composed || member.fullName || '';
}

/**
 * Normalizes and shortens legacy or year-prefixed member numbers
 * (e.g. "COP-ZION-2026-0001", "ZA-2026-0001", "ZA-0001") into the compact
 * assembly format "ZA-001" while preserving already-short IDs.
 */
export function formatShortMemberId(memberId?: string | null): string {
  const raw = (memberId || '').trim();
  if (!raw) return '—';
  const prefixedMatch = raw.match(
    /^(?:COP[\s_-]*ZION|ZION|COP|MEM|ZA)[\s_-]*(?:\d{4}[\s_-]+)?0*(\d+)$/i
  );
  if (prefixedMatch) {
    const seq = Number.parseInt(prefixedMatch[1], 10);
    if (Number.isFinite(seq) && seq >= 0) {
      return `ZA-${String(seq).padStart(3, '0')}`;
    }
  }
  const numericMatch = raw.match(/^0*(\d+)$/);
  if (numericMatch) {
    const seq = Number.parseInt(numericMatch[1], 10);
    if (Number.isFinite(seq) && seq >= 0) {
      return `ZA-${String(seq).padStart(3, '0')}`;
    }
  }
  return raw;
}

export function normalizePhone(raw: string): string {
  const cleaned = raw.replace(/[^\d+]/g, '').trim();
  if (!cleaned) return '';
  if (cleaned.startsWith('+')) return cleaned.slice(0, 20);
  if (cleaned.startsWith('0') && cleaned.length === 10) {
    return `+233${cleaned.slice(1)}`;
  }
  if (cleaned.startsWith('233') && cleaned.length >= 12) {
    return `+${cleaned}`.slice(0, 20);
  }
  return cleaned.slice(0, 20);
}

export function calculateAge(dob?: string): number | null {
  if (!dob) return null;
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return null;
  const today = new Date();
  let age = today.getFullYear() - parsed.getFullYear();
  const m = today.getMonth() - parsed.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < parsed.getDate())) {
    age--;
  }
  return age >= 0 ? age : null;
}

export function isBirthdayToday(dob?: string): boolean {
  if (!dob) return false;
  const parsed = new Date(dob);
  if (Number.isNaN(parsed.getTime())) return false;
  const today = new Date();
  return parsed.getMonth() === today.getMonth() && parsed.getDate() === today.getDate();
}

export function formatCurrency(amount: number, currency = 'GHS'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return `${currency} ${safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function todayIsoDate(): string {
  return new Date().toISOString().slice(0, 10);
}

export function calculateAssetBookValue(asset: ChurchAsset): {
  annualDepreciation: number;
  accumulatedDepreciation: number;
  bookValue: number;
} {
  const cost = Math.max(0, asset.purchaseValue || 0);
  const salvage = Math.min(cost, Math.max(0, asset.salvageValue || 0));
  const life = Math.max(1, asset.usefulLifeYears || 5);
  const annualDepreciation = (cost - salvage) / life;

  const purchase = new Date(asset.purchaseDate);
  if (Number.isNaN(purchase.getTime())) {
    return { annualDepreciation, accumulatedDepreciation: 0, bookValue: cost };
  }
  const yearsElapsed = Math.max(
    0,
    (Date.now() - purchase.getTime()) / (1000 * 60 * 60 * 24 * 365.25)
  );
  const accumulatedDepreciation = Math.min(cost - salvage, annualDepreciation * yearsElapsed);
  const bookValue = Math.max(salvage, cost - accumulatedDepreciation);
  return {
    annualDepreciation: Number(annualDepreciation.toFixed(2)),
    accumulatedDepreciation: Number(accumulatedDepreciation.toFixed(2)),
    bookValue: Number(bookValue.toFixed(2)),
  };
}

export async function exportToExcel(
  rows: Record<string, unknown>[],
  filename: string,
  sheetName = 'Report'
) {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  XLSX.writeFile(wb, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportToCsv(rows: Record<string, unknown>[], filename: string) {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: unknown) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const csv = [
    headers.join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ].join('\n');
  downloadBlob(csv, filename.endsWith('.csv') ? filename : `${filename}.csv`, 'text/csv;charset=utf-8;');
}

export function buildMemberExportRow(m: Member, includeFullDataUrl = false): Record<string, unknown> {
  const shortId = formatShortMemberId(m.membershipNumber);
  const age = calculateAge(m.dateOfBirth);
  const safePhotoValue = !m.photoUrl
    ? ''
    : includeFullDataUrl || m.photoUrl.length <= 32000
      ? m.photoUrl
      : `${shortId}.jpg`;

  return {
    'Member ID': shortId,
    Title: m.title || '',
    'First Name': m.firstName,
    'Middle Name': m.middleName || '',
    Surname: m.surname,
    'Full Name': formatMemberFullName(m),
    Gender: m.gender,
    'Date of Birth': m.dateOfBirth || '',
    Age: age ?? '',
    'Marital Status': m.maritalStatus || '',
    Hometown: m.hometown || '',
    'Place of Birth': m.placeOfBirth || '',
    Occupation: m.occupation || '',
    'Education Level': m.educationLevel || '',
    'Primary Phone': m.primaryPhone,
    'Alternative Phone': m.alternativePhone || '',
    Email: m.email || '',
    'GPS Address': m.gpsAddress || '',
    'House Number': m.houseNumber || '',
    'Street Name': m.streetName || '',
    Suburb: m.suburb || '',
    'Residential Address': m.residentialAddress || '',
    'Emergency Contact Name': m.emergencyContactName || '',
    'Emergency Contact Phone': m.emergencyContactPhone || '',
    'Emergency Contact Relationship': m.emergencyContactRelationship || '',
    'Officer Class': m.officerClass,
    'Shepherding Group': m.shepherdingGroup || '',
    Ministry: m.ministry || '',
    'Membership Class Completed': m.membershipClassCompleted ? 'Yes' : 'No',
    'Onboarding Complete': m.onboardingComplete ? 'Yes' : 'No',
    'Water Baptised': m.waterBaptised ? 'Yes' : 'No',
    'Water Baptism Date': m.waterBaptismDate || '',
    'Baptism Minister': m.baptismMinister || '',
    'Baptism District': m.baptismDistrict || '',
    'Holy Spirit Baptised': m.holySpiritBaptised ? 'Yes' : 'No',
    'Holy Spirit Baptism Date': m.holySpiritBaptismDate || '',
    Status: m.membershipStatus,
    Suspended: m.isSuspended ? 'Yes' : 'No',
    'Suspension Date': m.suspensionDate || '',
    'Suspension Reason': m.suspensionReason || '',
    'Suspension End Date': m.suspensionEndDate || '',
    'Transfer District': m.transferDistrict || '',
    'Transfer Date': m.transferDate || '',
    'Transfer Reason': m.transferReason || '',
    'Travel Date': m.travelDate || '',
    'Travel Destination': m.travelDestination || '',
    'Travel Reason': m.travelReason || '',
    Schooling: m.isSchooling ? 'Yes' : 'No',
    'School Name': m.schoolName || '',
    'School Programme': m.schoolProgramme || '',
    'School Start Date': m.schoolStartDate || '',
    'School Expected Graduation': m.schoolExpectedGraduation || '',
    'School Notes': m.schoolNotes || '',
    Notes: m.notes || '',
    'Has Profile Photo': m.photoUrl ? 'Yes' : 'No',
    'Photo URL': safePhotoValue,
  };
}

export function exportMembersToGoogleContactsCsv(members: Member[]) {
  const rows = members.map((m) => ({
    Name: formatMemberFullName(m),
    'Given Name': m.firstName,
    'Additional Name': m.middleName || '',
    'Family Name': m.surname,
    Birthday: m.dateOfBirth || '',
    Occupation: m.occupation || '',
    'Group Membership': `COP Zion Assembly ::: ${m.shepherdingGroup || 'General'}`,
    'E-mail 1 - Type': 'Home',
    'E-mail 1 - Value': m.email || '',
    'Phone 1 - Type': 'Mobile',
    'Phone 1 - Value': m.primaryPhone,
    'Phone 2 - Type': 'Other',
    'Phone 2 - Value': m.alternativePhone || '',
    'Address 1 - Formatted': [m.houseNumber, m.streetName, m.suburb, m.residentialAddress, m.gpsAddress]
      .filter(Boolean)
      .join(', '),
    Notes: `Member ID: ${formatShortMemberId(m.membershipNumber)} | Officer: ${m.officerClass} | Status: ${m.membershipStatus}`,
  }));
  exportToCsv(rows, `cop-zion-google-contacts-${todayIsoDate()}.csv`);
}

export function exportMembersToVcf(members: Member[]) {
  const cards = members.map((m) => {
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `N:${m.surname};${m.firstName};${m.middleName || ''};${m.title || ''};`,
      `FN:${formatMemberFullName(m)}`,
      `ORG:The Church of Pentecost - Zion Assembly;${m.ministry || 'General'}`,
      `TITLE:${m.officerClass}`,
      `TEL;TYPE=CELL:${m.primaryPhone}`,
    ];
    if (m.alternativePhone) lines.push(`TEL;TYPE=VOICE:${m.alternativePhone}`);
    if (m.email) lines.push(`EMAIL:${m.email}`);
    if (m.dateOfBirth) lines.push(`BDAY:${m.dateOfBirth}`);
    if (m.occupation) lines.push(`ROLE:${m.occupation}`);
    if (m.residentialAddress || m.suburb) {
      lines.push(`ADR;TYPE=HOME:;;${m.residentialAddress || ''};${m.suburb || ''};;;`);
    }
    lines.push(`NOTE:Member ID ${formatShortMemberId(m.membershipNumber)}`);
    lines.push('END:VCARD');
    return lines.join('\r\n');
  });
  downloadBlob(cards.join('\r\n'), `cop-zion-contacts-${todayIsoDate()}.vcf`, 'text/vcard;charset=utf-8;');
}

function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function triggerProfilePrint(onBeforePrint?: () => void) {
  onBeforePrint?.();
  document.body.classList.add('printing-profile');
  const cleanup = () => {
    document.body.classList.remove('printing-profile');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.print();
      window.setTimeout(cleanup, 1500);
    });
  });
}

export function triggerTithesPrint(onBeforePrint?: () => void) {
  onBeforePrint?.();
  document.body.classList.add('printing-tithes');
  const cleanup = () => {
    document.body.classList.remove('printing-tithes');
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.print();
      window.setTimeout(cleanup, 1500);
    });
  });
}

export function triggerCashbookPrint(onBeforePrint?: () => void) {
  onBeforePrint?.();
  const styleId = 'cashbook-landscape-print-style';
  let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = styleId;
    styleEl.media = 'print';
    styleEl.textContent =
      '@page { size: landscape; margin: 0.25in; } @page cashbook-landscape { size: landscape; margin: 0.25in; }';
    document.head.appendChild(styleEl);
  }
  document.body.classList.add('printing-cashbook');
  const cleanup = () => {
    document.body.classList.remove('printing-cashbook');
    const existing = document.getElementById(styleId);
    if (existing) existing.remove();
    window.removeEventListener('afterprint', cleanup);
  };
  window.addEventListener('afterprint', cleanup);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      window.print();
      window.setTimeout(cleanup, 1500);
    });
  });
}

export function generateOpaqueToken(length = 24): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

export function formatTimestamp(
  ts?: string | Date | { toDate?: () => Date } | null
): string {
  if (!ts) return '—';
  let d: Date;
  if (typeof ts === 'string') {
    d = new Date(ts);
  } else if (ts instanceof Date) {
    d = ts;
  } else if (typeof ts.toDate === 'function') {
    d = ts.toDate();
  } else {
    return '—';
  }
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-GB', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}
