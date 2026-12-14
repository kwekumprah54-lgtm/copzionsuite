import React, { useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Plus,
  Search,
  Upload,
  Download,
  Printer,
  Eye,
  Edit3,
  Archive,
  ArchiveRestore,
  Contact,
  FileSpreadsheet,
  Users,
  UserCheck,
  Shield,
  Droplets,
  LayoutGrid,
  Table2,
  Phone,
  MapPin,
  Award,
  Check,
  CheckCircle2,
  Church,
  Copy,
  GraduationCap,
  HeartHandshake,
  History,
  User,
  XCircle,
  Expand,
  Camera,
  ImagePlus,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { hasPermission } from '../lib/permissions';
import {
  DEFAULT_MINISTRIES,
  DEFAULT_SHEPHERDING_GROUPS,
  EDUCATION_LEVELS,
  MARITAL_STATUSES,
  MEMBERSHIP_STATUSES,
  OFFICER_CLASSES,
  SYSTEM_LOGO_URL,
} from '../lib/constants';
import {
  buildMemberExportRow,
  calculateAge,
  exportMembersToGoogleContactsCsv,
  exportMembersToVcf,
  exportToExcel,
  formatShortMemberId,
  normalizePhone,
  todayIsoDate,
  triggerProfilePrint,
} from '../lib/utils';
import { withSaveLoader } from '../lib/saveIndicator';
import {
  createMember,
  deleteMember,
  getMemberStatusHistory,
  logAuditEvent,
  updateMember,
} from '../services/supabaseService';
import {
  Banner,
  EmptyState,
  inputClass,
  KpiTile,
  Modal,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  StaggerGrid,
  StaggerItem,
  StatusText,
} from '../components/ui/Primitives';
import {
  MemberRegistrationModal,
  type MemberFormState,
  type MemberFormStep,
} from '../components/members/MemberRegistrationModal';
import { MemberPhotoLightbox } from '../components/members/MemberPhotoLightbox';
import type { Member, MemberStatusHistory } from '../types';

type MemberTab =
  | 'all'
  | 'active'
  | 'officers'
  | 'suspended'
  | 'schooling'
  | 'traveled'
  | 'transferred'
  | 'old_age'
  | 'inactive'
  | 'deceased'
  | 'archived';

const EMPTY_FORM: MemberFormState = {
  title: '',
  firstName: '',
  middleName: '',
  surname: '',
  dateOfBirth: '',
  gender: 'Male',
  maritalStatus: 'Single',
  hometown: '',
  placeOfBirth: '',
  occupation: '',
  educationLevel: 'Secondary',
  photoUrl: '',
  primaryPhone: '',
  alternativePhone: '',
  email: '',
  gpsAddress: '',
  houseNumber: '',
  residentialAddress: '',
  suburb: '',
  streetName: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  emergencyContactRelationship: '',
  officerClass: 'Member',
  shepherdingGroup: '',
  ministry: 'General Assembly',
  waterBaptised: false,
  waterBaptismDate: '',
  baptismMinister: '',
  baptismDistrict: '',
  holySpiritBaptised: false,
  holySpiritBaptismDate: '',
  membershipStatus: 'Active',
  isSuspended: false,
  suspensionDate: '',
  suspensionReason: '',
  suspensionEndDate: '',
  transferDistrict: '',
  transferDate: '',
  transferReason: '',
  travelDate: '',
  travelDestination: '',
  travelReason: '',
  isSchooling: false,
  schoolName: '',
  schoolProgramme: '',
  schoolStartDate: '',
  schoolExpectedGraduation: '',
  schoolNotes: '',
  onboardingComplete: true,
  membershipClassCompleted: false,
  notes: '',
  statusChangeReason: '',
};

interface ImportPreviewRow {
  rowIndex: number;
  title: string;
  firstName: string;
  middleName: string;
  surname: string;
  gender: 'Male' | 'Female';
  dateOfBirth: string;
  maritalStatus?: Member['maritalStatus'];
  hometown: string;
  placeOfBirth: string;
  occupation: string;
  educationLevel?: Member['educationLevel'];
  primaryPhone: string;
  alternativePhone: string;
  email: string;
  gpsAddress: string;
  houseNumber: string;
  streetName: string;
  suburb: string;
  residentialAddress: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  emergencyContactRelationship: string;
  officerClass: Member['officerClass'];
  shepherdingGroup: string;
  ministry: string;
  membershipClassCompleted: boolean;
  onboardingComplete: boolean;
  waterBaptised: boolean;
  waterBaptismDate: string;
  baptismMinister: string;
  baptismDistrict: string;
  holySpiritBaptised: boolean;
  holySpiritBaptismDate: string;
  membershipStatus: Member['membershipStatus'];
  isSuspended: boolean;
  suspensionDate: string;
  suspensionReason: string;
  suspensionEndDate: string;
  transferDistrict: string;
  transferDate: string;
  transferReason: string;
  travelDate: string;
  travelDestination: string;
  travelReason: string;
  isSchooling: boolean;
  schoolName: string;
  schoolProgramme: string;
  schoolStartDate: string;
  schoolExpectedGraduation: string;
  schoolNotes: string;
  notes: string;
  photoUrl: string;
  photoRef: string;
  errors: string[];
  isDuplicate: boolean;
}

function getRowCell(row: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
      return row[key];
    }
  }
  const normalizedMap = new Map<string, unknown>();
  for (const [k, v] of Object.entries(row)) {
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      normalizedMap.set(k.trim().toLowerCase(), v);
    }
  }
  for (const key of keys) {
    const found = normalizedMap.get(key.trim().toLowerCase());
    if (found !== undefined) return found;
  }
  return '';
}

function parseImportText(row: Record<string, unknown>, keys: string[]): string {
  const val = getRowCell(row, keys);
  return val === undefined || val === null ? '' : String(val).trim();
}

function parseImportBool(
  row: Record<string, unknown>,
  keys: string[],
  defaultVal = false
): boolean {
  const raw = parseImportText(row, keys).toLowerCase();
  if (!raw) return defaultVal;
  if (['yes', 'y', 'true', '1', 'completed', 'baptised', 'active'].includes(raw)) return true;
  if (['no', 'n', 'false', '0'].includes(raw)) return false;
  return defaultVal;
}

function parseImportDate(row: Record<string, unknown>, keys: string[]): string {
  const raw = getRowCell(row, keys);
  if (raw === undefined || raw === null || raw === '') return '';
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && raw > 1000 && raw < 100000) {
    const excelEpochMs = Date.UTC(1899, 11, 30);
    const utcDate = new Date(excelEpochMs + Math.floor(raw) * 86400000);
    if (!Number.isNaN(utcDate.getTime())) {
      return utcDate.toISOString().slice(0, 10);
    }
  }
  const text = String(raw).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const slashMatch = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (slashMatch) {
    const [, d, m, y] = slashMatch;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return text;
}

function matchEnumValue<T extends string>(raw: string, allowed: readonly T[]): T | undefined {
  if (!raw) return undefined;
  const norm = raw.trim().toLowerCase();
  return allowed.find((item) => item.toLowerCase() === norm);
}

function normalizePhotoMatchKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[^a-z0-9]/g, '');
}

const MAX_PHOTO_DATA_URL_LENGTH = 65000;

function compressProfileImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Please select a valid image file (JPG, PNG, or WebP).'));
      return;
    }
    if (file.size > 12 * 1024 * 1024) {
      reject(new Error('Selected image is too large (max 12 MB).'));
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported or corrupted image file.'));
      img.onload = () => {
        const attempts: Array<{ maxDim: number; quality: number }> = [
          { maxDim: 400, quality: 0.72 },
          { maxDim: 340, quality: 0.65 },
          { maxDim: 280, quality: 0.58 },
          { maxDim: 220, quality: 0.52 },
        ];

        for (const { maxDim, quality } of attempts) {
          const largestSide = Math.max(img.width, img.height, 1);
          const scale = Math.min(1, maxDim / largestSide);
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));

          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Image processing is not supported in this browser.'));
            return;
          }

          // Fill background white for transparent PNGs before JPEG encoding
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);

          const dataUrl = canvas.toDataURL('image/jpeg', quality);
          if (dataUrl.length <= MAX_PHOTO_DATA_URL_LENGTH) {
            resolve(dataUrl);
            return;
          }
        }
        reject(new Error('Could not compress image small enough to store. Try a simpler image.'));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function MembersView({ globalSearch }: { globalSearch: string }) {
  const { profile, settings } = useAuth();
  const { members } = useData();

  const canCreate = hasPermission(profile, 'members', 'create');
  const canEdit = hasPermission(profile, 'members', 'edit');
  const canExport = hasPermission(profile, 'members', 'export');

  const [tab, setTab] = useState<MemberTab>('all');
  const [search, setSearch] = useState('');
  const [groupFilter, setGroupFilter] = useState('');
  const [viewMode, setViewMode] = useState<'cards' | 'table'>('cards');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const memberStats = useMemo(() => {
    const activeRecords = members.filter((m) => !m.archived);
    const archivedRecords = members.filter((m) => Boolean(m.archived));
    return {
      total: activeRecords.length,
      active: activeRecords.filter((m) => m.membershipStatus === 'Active').length,
      officers: activeRecords.filter((m) => m.officerClass !== 'Member').length,
      waterBaptised: activeRecords.filter((m) => m.waterBaptised).length,
      archived: archivedRecords.length,
    };
  }, [members]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [formStep, setFormStep] = useState<MemberFormStep>('personal');
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const prefersReduced = useReducedMotion();
  const [viewingMember, setViewingMember] = useState<Member | null>(null);
  const [photoPreviewMember, setPhotoPreviewMember] = useState<Member | null>(null);
  const [profileTab, setProfileTab] = useState<'overview' | 'history'>('overview');
  const [copiedProfileId, setCopiedProfileId] = useState(false);
  const [historyList, setHistoryList] = useState<MemberStatusHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [deletingMember, setDeletingMember] = useState<Member | null>(null);
  const [deletingMemberLoading, setDeletingMemberLoading] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ImportPreviewRow[]>([]);
  const [importing, setImporting] = useState(false);
  const [importingPhotos, setImportingPhotos] = useState(false);
  const [importPhotoNote, setImportPhotoNote] = useState<string | null>(null);
  const batchPhotoInputRef = useRef<HTMLInputElement>(null);
  const rowPhotoInputRef = useRef<HTMLInputElement>(null);
  const pendingPhotoRowRef = useRef<number | null>(null);

  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const groups = settings?.shepherdingGroups?.length
    ? settings.shepherdingGroups
    : DEFAULT_SHEPHERDING_GROUPS;
  const ministries = settings?.ministries?.length ? settings.ministries : DEFAULT_MINISTRIES;

  const activeQuery = (search || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return members
      .filter((m) => (tab === 'archived' ? Boolean(m.archived) : !m.archived))
      .filter((m) => {
        if (tab === 'active') return m.membershipStatus === 'Active';
        if (tab === 'officers') return m.officerClass !== 'Member';
        if (tab === 'suspended') return m.isSuspended;
        if (tab === 'schooling') return m.isSchooling;
        if (tab === 'traveled') return m.membershipStatus === 'Traveled' || Boolean(m.travelDestination);
        if (tab === 'transferred')
          return m.membershipStatus === 'Transferred In' || m.membershipStatus === 'Transferred Out';
        if (tab === 'old_age') return m.membershipStatus === 'Old Age';
        if (tab === 'inactive') return m.membershipStatus === 'Inactive';
        if (tab === 'deceased') return m.membershipStatus === 'Deceased';
        return true;
      })
      .filter((m) => (!groupFilter ? true : m.shepherdingGroup === groupFilter))
      .filter((m) => {
        if (!activeQuery) return true;
        return (
          m.fullName.toLowerCase().includes(activeQuery) ||
          m.membershipNumber.toLowerCase().includes(activeQuery) ||
          formatShortMemberId(m.membershipNumber).toLowerCase().includes(activeQuery) ||
          m.primaryPhone.toLowerCase().includes(activeQuery) ||
          (m.email || '').toLowerCase().includes(activeQuery) ||
          (m.suburb || '').toLowerCase().includes(activeQuery)
        );
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [members, tab, groupFilter, activeQuery]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  const openCreate = () => {
    setEditingMember(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setPhotoError(null);
    setFormStep('personal');
    setFormOpen(true);
  };

  const openEdit = (m: Member) => {
    setEditingMember(m);
    setFormError(null);
    setPhotoError(null);
    setForm({
      title: m.title || '',
      firstName: m.firstName,
      middleName: m.middleName || '',
      surname: m.surname,
      dateOfBirth: m.dateOfBirth || '',
      gender: m.gender,
      maritalStatus: m.maritalStatus || 'Single',
      hometown: m.hometown || '',
      placeOfBirth: m.placeOfBirth || '',
      occupation: m.occupation || '',
      educationLevel: m.educationLevel || 'Secondary',
      photoUrl: m.photoUrl || '',
      primaryPhone: m.primaryPhone,
      alternativePhone: m.alternativePhone || '',
      email: m.email || '',
      gpsAddress: m.gpsAddress || '',
      houseNumber: m.houseNumber || '',
      residentialAddress: m.residentialAddress || '',
      suburb: m.suburb || '',
      streetName: m.streetName || '',
      emergencyContactName: m.emergencyContactName || '',
      emergencyContactPhone: m.emergencyContactPhone || '',
      emergencyContactRelationship: m.emergencyContactRelationship || '',
      officerClass: m.officerClass,
      shepherdingGroup: m.shepherdingGroup || '',
      ministry: m.ministry || 'General Assembly',
      waterBaptised: m.waterBaptised,
      waterBaptismDate: m.waterBaptismDate || '',
      baptismMinister: m.baptismMinister || '',
      baptismDistrict: m.baptismDistrict || '',
      holySpiritBaptised: m.holySpiritBaptised,
      holySpiritBaptismDate: m.holySpiritBaptismDate || '',
      membershipStatus: m.membershipStatus,
      isSuspended: m.isSuspended,
      suspensionDate: m.suspensionDate || '',
      suspensionReason: m.suspensionReason || '',
      suspensionEndDate: m.suspensionEndDate || '',
      transferDistrict: m.transferDistrict || '',
      transferDate: m.transferDate || '',
      transferReason: m.transferReason || '',
      travelDate: m.travelDate || '',
      travelDestination: m.travelDestination || '',
      travelReason: m.travelReason || '',
      isSchooling: m.isSchooling,
      schoolName: m.schoolName || '',
      schoolProgramme: m.schoolProgramme || '',
      schoolStartDate: m.schoolStartDate || '',
      schoolExpectedGraduation: m.schoolExpectedGraduation || '',
      schoolNotes: m.schoolNotes || '',
      onboardingComplete: Boolean(m.onboardingComplete),
      membershipClassCompleted: Boolean(m.membershipClassCompleted),
      notes: m.notes || '',
      statusChangeReason: '',
    });
    setFormStep('personal');
    setFormOpen(true);
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setProcessingPhoto(true);
    try {
      const compressed = await compressProfileImage(file);
      setForm((prev) => ({ ...prev, photoUrl: compressed }));
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : 'Unable to process image.');
    } finally {
      setProcessingPhoto(false);
    }
  };

  const openProfile = async (m: Member) => {
    setViewingMember(m);
    setProfileTab('overview');
    setCopiedProfileId(false);
    setLoadingHistory(true);
    try {
      const h = await getMemberStatusHistory(m.id);
      setHistoryList(h);
    } catch {
      setHistoryList([]);
    } finally {
      setLoadingHistory(false);
    }
  };

  const handleCopyProfileId = async (memberId: string) => {
    try {
      await navigator.clipboard.writeText(formatShortMemberId(memberId));
      setCopiedProfileId(true);
      window.setTimeout(() => setCopiedProfileId(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!form.firstName.trim() || !form.surname.trim() || form.primaryPhone.trim().length < 5) {
      const msg = 'First name, surname, and a valid primary phone number are required.';
      setFormError(msg);
      setBanner({ type: 'error', message: msg });
      return;
    }

    // Duplicate phone guard on new registration
    if (!editingMember) {
      const normalized = normalizePhone(form.primaryPhone);
      const dup = members.find(
        (m) => !m.archived && normalizePhone(m.primaryPhone) === normalized
      );
      if (dup) {
        const msg = `Duplicate member detected: ${dup.fullName} (${formatShortMemberId(dup.membershipNumber)}) already uses phone ${normalized}.`;
        setFormError(msg);
        setBanner({ type: 'error', message: msg });
        return;
      }
    }

    setSaving(true);
    setFormError(null);
    setBanner(null);
    try {
      if (editingMember) {
        await updateMember(
          editingMember.id,
          editingMember,
          form,
          profile,
          form.statusChangeReason
        );
        setBanner({
          type: 'success',
          message: `Updated ${form.firstName} ${form.surname} (${formatShortMemberId(editingMember.membershipNumber)}).`,
        });
        if (viewingMember?.id === editingMember.id) {
          setViewingMember({
            ...editingMember,
            ...form,
            fullName: [form.firstName, form.middleName, form.surname].filter(Boolean).join(' ').trim(),
          });
        }
      } else {
        const res = await createMember(form, profile);
        setBanner({
          type: 'success',
          message: `Registered ${form.firstName} ${form.surname} with Member ID ${formatShortMemberId(res.membershipNumber)}.`,
        });
      }
      setFormOpen(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save member record.';
      setFormError(msg);
      setBanner({ type: 'error', message: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (m: Member) => {
    if (!profile) return;
    try {
      await updateMember(m.id, m, { archived: true }, profile, 'Archived from active directory');
      setBanner({
        type: 'info',
        message: `Archived ${m.fullName} (${formatShortMemberId(m.membershipNumber)}). You can restore them anytime from the Archived tab.`,
      });
      if (viewingMember?.id === m.id) setViewingMember(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to archive member.',
      });
    }
  };

  const handleUnarchive = async (m: Member) => {
    if (!profile) return;
    try {
      await updateMember(
        m.id,
        m,
        { archived: false },
        profile,
        'Restored from archive to active directory'
      );
      setBanner({
        type: 'success',
        message: `Unarchived ${m.fullName} (${formatShortMemberId(m.membershipNumber)}) and restored them to the active directory.`,
      });
      if (viewingMember?.id === m.id) setViewingMember(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to unarchive member.',
      });
    }
  };

  const handleConfirmDelete = async () => {
    if (!profile || !deletingMember) return;
    setDeletingMemberLoading(true);
    setBanner(null);
    try {
      const target = deletingMember;
      await deleteMember(target, profile);
      setBanner({
        type: 'success',
        message: `Deleted ${target.fullName} (${formatShortMemberId(target.membershipNumber)}) from the member register.`,
      });
      setDeletingMember(null);
      if (viewingMember?.id === target.id) setViewingMember(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to delete member.',
      });
    } finally {
      setDeletingMemberLoading(false);
    }
  };

  const handleExportExcel = async () => {
    if (!profile) return;
    const rows = filtered.map((m) => buildMemberExportRow(m, false));
    exportToExcel(rows, `cop-zion-members-${todayIsoDate()}.xlsx`, 'Members');
    await logAuditEvent({
      actorUid: profile.uid,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'EXPORT_MEMBERS_EXCEL',
      module: 'Members',
      summary: `Exported ${rows.length} full member records to Excel`,
    });
  };

  const handleExportGoogleContacts = async () => {
    if (!profile) return;
    exportMembersToGoogleContactsCsv(filtered);
    await logAuditEvent({
      actorUid: profile.uid,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'EXPORT_GOOGLE_CONTACTS',
      module: 'Members',
      summary: `Exported ${filtered.length} member contacts to Google Contacts CSV`,
    });
  };

  const handleExportVcf = async () => {
    if (!profile) return;
    exportMembersToVcf(filtered);
    await logAuditEvent({
      actorUid: profile.uid,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'EXPORT_VCF',
      module: 'Members',
      summary: `Exported ${filtered.length} member contacts to vCard (.vcf)`,
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setImportPhotoNote(null);
    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(ev.target?.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
        const existingPhones = new Set(
          members.filter((m) => !m.archived).map((m) => normalizePhone(m.primaryPhone))
        );

        const parsed: ImportPreviewRow[] = json.slice(0, 300).map((row, idx) => {
          const title = parseImportText(row, ['Title', 'title']);
          const firstName = parseImportText(row, ['First Name', 'firstName', 'first_name', 'Given Name']);
          const middleName = parseImportText(row, ['Middle Name', 'middleName', 'middle_name', 'Other Names']);
          const surname = parseImportText(row, ['Surname', 'Last Name', 'surname', 'last_name', 'Family Name']);
          const rawGender = parseImportText(row, ['Gender', 'gender', 'Sex']) || 'Male';
          const gender: 'Male' | 'Female' =
            rawGender.toLowerCase().startsWith('f') ? 'Female' : 'Male';
          const dateOfBirth = parseImportDate(row, ['Date of Birth', 'dateOfBirth', 'date_of_birth', 'DOB', 'dob']);
          const maritalStatus = matchEnumValue(
            parseImportText(row, ['Marital Status', 'maritalStatus', 'marital_status']),
            MARITAL_STATUSES
          );
          const hometown = parseImportText(row, ['Hometown', 'hometown']);
          const placeOfBirth = parseImportText(row, ['Place of Birth', 'placeOfBirth', 'place_of_birth']);
          const occupation = parseImportText(row, ['Occupation', 'occupation', 'Profession', 'Job']);
          const educationLevel = matchEnumValue(
            parseImportText(row, ['Education Level', 'educationLevel', 'education_level', 'Education']),
            EDUCATION_LEVELS
          );

          const primaryPhone = normalizePhone(
            parseImportText(row, ['Primary Phone', 'Phone', 'primaryPhone', 'primary_phone', 'phone', 'Mobile'])
          );
          const alternativePhoneRaw = parseImportText(row, [
            'Alternative Phone',
            'Alt Phone',
            'alternativePhone',
            'alternative_phone',
          ]);
          const alternativePhone = alternativePhoneRaw ? normalizePhone(alternativePhoneRaw) : '';
          const email = parseImportText(row, ['Email', 'Email Address', 'email']);
          const gpsAddress = parseImportText(row, [
            'GPS Address',
            'GhanaPost GPS Address',
            'GhanaPost GPS',
            'gpsAddress',
            'gps_address',
          ]);
          const houseNumber = parseImportText(row, ['House Number', 'House No', 'houseNumber', 'house_number']);
          const streetName = parseImportText(row, ['Street Name', 'Street', 'streetName', 'street_name']);
          const suburb = parseImportText(row, ['Suburb', 'Suburb / Area', 'Area', 'suburb']);
          const residentialAddress = parseImportText(row, [
            'Residential Address',
            'Address',
            'residentialAddress',
            'residential_address',
          ]);

          const emergencyContactName = parseImportText(row, [
            'Emergency Contact Name',
            'Emergency Name',
            'emergencyContactName',
            'emergency_contact_name',
          ]);
          const emergencyPhoneRaw = parseImportText(row, [
            'Emergency Contact Phone',
            'Emergency Phone',
            'emergencyContactPhone',
            'emergency_contact_phone',
          ]);
          const emergencyContactPhone = emergencyPhoneRaw ? normalizePhone(emergencyPhoneRaw) : '';
          const emergencyContactRelationship = parseImportText(row, [
            'Emergency Contact Relationship',
            'Emergency Relationship',
            'emergencyContactRelationship',
            'emergency_contact_relationship',
          ]);

          const rawOfficer = parseImportText(row, ['Officer Class', 'officerClass', 'officer_class']) || 'Member';
          const officerClass = matchEnumValue(rawOfficer, OFFICER_CLASSES) || 'Member';
          const shepherdingGroup = parseImportText(row, [
            'Shepherding Group',
            'Cell Group',
            'shepherdingGroup',
            'shepherding_group',
          ]);
          const ministry =
            parseImportText(row, ['Ministry', 'Ministry Department', 'ministry']) || 'General Assembly';
          const membershipClassCompleted = parseImportBool(
            row,
            ['Membership Class Completed', 'Membership Class', 'membershipClassCompleted', 'membership_class_completed'],
            false
          );
          const onboardingComplete = parseImportBool(
            row,
            ['Onboarding Complete', 'onboardingComplete', 'onboarding_complete'],
            true
          );

          const waterBaptismDate = parseImportDate(row, [
            'Water Baptism Date',
            'waterBaptismDate',
            'water_baptism_date',
          ]);
          const baptismMinister = parseImportText(row, [
            'Baptism Minister',
            'Officiating Minister',
            'baptismMinister',
            'baptism_minister',
          ]);
          const baptismDistrict = parseImportText(row, [
            'Baptism District',
            'baptismDistrict',
            'baptism_district',
          ]);
          const waterBaptised =
            parseImportBool(row, ['Water Baptised', 'waterBaptised', 'water_baptised'], false) ||
            Boolean(waterBaptismDate || baptismMinister);

          const holySpiritBaptismDate = parseImportDate(row, [
            'Holy Spirit Baptism Date',
            'holySpiritBaptismDate',
            'holy_spirit_baptism_date',
          ]);
          const holySpiritBaptised =
            parseImportBool(
              row,
              ['Holy Spirit Baptised', 'holySpiritBaptised', 'holy_spirit_baptised'],
              false
            ) || Boolean(holySpiritBaptismDate);

          const rawStatus =
            parseImportText(row, ['Status', 'Membership Status', 'membershipStatus', 'membership_status']) ||
            'Active';
          const membershipStatus = matchEnumValue(rawStatus, MEMBERSHIP_STATUSES) || 'Active';

          const suspensionDate = parseImportDate(row, ['Suspension Date', 'suspensionDate', 'suspension_date']);
          const suspensionReason = parseImportText(row, [
            'Suspension Reason',
            'suspensionReason',
            'suspension_reason',
          ]);
          const suspensionEndDate = parseImportDate(row, [
            'Suspension End Date',
            'suspensionEndDate',
            'suspension_end_date',
          ]);
          const isSuspended =
            parseImportBool(row, ['Suspended', 'Is Suspended', 'isSuspended', 'is_suspended'], false) ||
            Boolean(suspensionDate || suspensionReason);

          const transferDistrict = parseImportText(row, [
            'Transfer District',
            'transferDistrict',
            'transfer_district',
          ]);
          const transferDate = parseImportDate(row, ['Transfer Date', 'transferDate', 'transfer_date']);
          const transferReason = parseImportText(row, ['Transfer Reason', 'transferReason', 'transfer_reason']);

          const travelDate = parseImportDate(row, ['Travel Date', 'travelDate', 'travel_date']);
          const travelDestination = parseImportText(row, [
            'Travel Destination',
            'travelDestination',
            'travel_destination',
          ]);
          const travelReason = parseImportText(row, ['Travel Reason', 'travelReason', 'travel_reason']);

          const schoolName = parseImportText(row, ['School Name', 'Institution', 'schoolName', 'school_name']);
          const schoolProgramme = parseImportText(row, [
            'School Programme',
            'Programme',
            'Course',
            'schoolProgramme',
            'school_programme',
          ]);
          const schoolStartDate = parseImportDate(row, [
            'School Start Date',
            'schoolStartDate',
            'school_start_date',
          ]);
          const schoolExpectedGraduation = parseImportDate(row, [
            'School Expected Graduation',
            'Expected Graduation',
            'schoolExpectedGraduation',
            'school_expected_graduation',
          ]);
          const schoolNotes = parseImportText(row, ['School Notes', 'schoolNotes', 'school_notes']);
          const isSchooling =
            parseImportBool(row, ['Schooling', 'Is Schooling', 'isSchooling', 'is_schooling'], false) ||
            Boolean(schoolName || schoolProgramme);

          const notes = parseImportText(row, ['Notes', 'Officer Notes', 'notes']);

          const rawPhoto = parseImportText(row, [
            'Photo URL',
            'Photo',
            'Profile Photo',
            'Profile Picture',
            'Image URL',
            'Avatar',
            'photoUrl',
            'photo_url',
          ]);

          const isDirectPhotoUrl =
            rawPhoto.startsWith('https://') ||
            rawPhoto.startsWith('http://') ||
            rawPhoto.startsWith('data:image/');

          const errors: string[] = [];
          if (!firstName) errors.push('Missing First Name');
          if (!surname) errors.push('Missing Surname');
          if (primaryPhone.length < 5) errors.push('Invalid Phone');
          if (isDirectPhotoUrl && rawPhoto.length > 250000) {
            errors.push('Photo URL too large');
          }
          const isDuplicate = Boolean(primaryPhone && existingPhones.has(primaryPhone));
          if (isDuplicate) errors.push('Duplicate Phone in Directory');

          return {
            rowIndex: idx + 2,
            title,
            firstName,
            middleName,
            surname,
            gender,
            dateOfBirth,
            maritalStatus,
            hometown,
            placeOfBirth,
            occupation,
            educationLevel,
            primaryPhone,
            alternativePhone,
            email,
            gpsAddress,
            houseNumber,
            streetName,
            suburb,
            residentialAddress,
            emergencyContactName,
            emergencyContactPhone,
            emergencyContactRelationship,
            officerClass,
            shepherdingGroup,
            ministry,
            membershipClassCompleted,
            onboardingComplete,
            waterBaptised,
            waterBaptismDate,
            baptismMinister,
            baptismDistrict,
            holySpiritBaptised,
            holySpiritBaptismDate,
            membershipStatus,
            isSuspended,
            suspensionDate,
            suspensionReason,
            suspensionEndDate,
            transferDistrict,
            transferDate,
            transferReason,
            travelDate,
            travelDestination,
            travelReason,
            isSchooling,
            schoolName,
            schoolProgramme,
            schoolStartDate,
            schoolExpectedGraduation,
            schoolNotes,
            notes,
            photoUrl: isDirectPhotoUrl && rawPhoto.length <= 250000 ? rawPhoto : '',
            photoRef: !isDirectPhotoUrl ? rawPhoto : '',
            errors,
            isDuplicate,
          };
        });
        setImportRows(parsed);
      } catch {
        setBanner({ type: 'error', message: 'Failed to parse uploaded Excel/CSV file.' });
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleDownloadImportTemplate = () => {
    exportToExcel(
      [
        {
          Title: 'Brother',
          'First Name': 'Kwame',
          'Middle Name': 'Kofi',
          Surname: 'Mensah',
          Gender: 'Male',
          'Date of Birth': '1992-05-14',
          'Marital Status': 'Married',
          Hometown: 'Kumasi',
          'Place of Birth': 'Accra',
          Occupation: 'Civil Engineer',
          'Education Level': 'Tertiary',
          'Primary Phone': '0244123456',
          'Alternative Phone': '0509876543',
          Email: 'kwame.mensah@example.com',
          'GPS Address': 'GA-123-4567',
          'House Number': 'H/No. 14',
          'Street Name': 'Zion Link',
          Suburb: 'Madina',
          'Residential Address': 'H/No. 14 Zion Link, Madina',
          'Emergency Contact Name': 'Abena Mensah',
          'Emergency Contact Phone': '0244765432',
          'Emergency Contact Relationship': 'Spouse',
          'Officer Class': 'Member',
          'Shepherding Group': groups[0] || 'Cell 1 — Zion Central',
          Ministry: ministries[0] || 'General Assembly',
          'Membership Class Completed': 'Yes',
          'Onboarding Complete': 'Yes',
          'Water Baptised': 'Yes',
          'Water Baptism Date': '2018-08-19',
          'Baptism Minister': 'Pastor Daniel Owusu',
          'Baptism District': 'Madina District',
          'Holy Spirit Baptised': 'Yes',
          'Holy Spirit Baptism Date': '2019-04-21',
          Status: 'Active',
          Suspended: 'No',
          'Suspension Date': '',
          'Suspension Reason': '',
          'Suspension End Date': '',
          'Transfer District': '',
          'Transfer Date': '',
          'Transfer Reason': '',
          'Travel Date': '',
          'Travel Destination': '',
          'Travel Reason': '',
          Schooling: 'No',
          'School Name': '',
          'School Programme': '',
          'School Start Date': '',
          'School Expected Graduation': '',
          'School Notes': '',
          Notes: 'Sample full-detail import row',
          'Photo URL': 'kwame_mensah.jpg',
        },
      ],
      'cop-zion-members-import-template.xlsx',
      'Members Template'
    );
  };

  const handleRowPhotoSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const targetRow = pendingPhotoRowRef.current;
    e.target.value = '';
    pendingPhotoRowRef.current = null;
    if (!file || targetRow === null) return;

    setImportingPhotos(true);
    setImportPhotoNote(null);
    try {
      const compressed = await compressProfileImage(file);
      setImportRows((prev) =>
        prev.map((row) => (row.rowIndex === targetRow ? { ...row, photoUrl: compressed } : row))
      );
    } catch (err) {
      setImportPhotoNote(err instanceof Error ? err.message : 'Unable to attach profile photo.');
    } finally {
      setImportingPhotos(false);
    }
  };

  const handleBatchImportPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0 || importRows.length === 0) return;

    setImportingPhotos(true);
    setImportPhotoNote(null);
    try {
      const updatesByRow = new Map<number, string>();
      let unmatched = 0;

      for (const file of files) {
        const fileKey = normalizePhotoMatchKey(file.name);
        if (!fileKey) {
          unmatched += 1;
          continue;
        }

        const matchedRows = importRows.filter((r) => {
          const refKey = r.photoRef ? normalizePhotoMatchKey(r.photoRef) : '';
          const nameKey = normalizePhotoMatchKey(`${r.firstName} ${r.surname}`);
          const phoneKey = normalizePhotoMatchKey(r.primaryPhone);
          return (
            (refKey && refKey === fileKey) ||
            (nameKey && nameKey === fileKey) ||
            (phoneKey && phoneKey === fileKey)
          );
        });

        if (matchedRows.length === 0) {
          unmatched += 1;
          continue;
        }

        const compressed = await compressProfileImage(file);
        for (const match of matchedRows) {
          updatesByRow.set(match.rowIndex, compressed);
        }
      }

      if (updatesByRow.size > 0) {
        setImportRows((prev) =>
          prev.map((row) => {
            const matchedPhoto = updatesByRow.get(row.rowIndex);
            return matchedPhoto ? { ...row, photoUrl: matchedPhoto } : row;
          })
        );
      }

      setImportPhotoNote(
        updatesByRow.size > 0
          ? `Attached ${updatesByRow.size} profile photo${updatesByRow.size === 1 ? '' : 's'} automatically${
              unmatched > 0 ? ` (${unmatched} file${unmatched === 1 ? '' : 's'} did not match a row)` : '.'
            }`
          : 'No filenames matched imported rows. Name photos by Photo column value, full name (e.g. kwame_mensah.jpg), or phone, or attach per row below.'
      );
    } catch (err) {
      setImportPhotoNote(err instanceof Error ? err.message : 'Unable to process selected photos.');
    } finally {
      setImportingPhotos(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!profile) return;
    const validRows = importRows.filter((r) => r.errors.length === 0 && !r.isDuplicate);
    if (validRows.length === 0) return;
    setImporting(true);
    try {
      const withPhotoCount = await withSaveLoader(
        `Importing ${validRows.length} member ${validRows.length === 1 ? 'record' : 'records'}...`,
        async () => {
          let photos = 0;
          for (const r of validRows) {
            if (r.photoUrl) photos += 1;
            await createMember(
              {
                title: r.title || undefined,
                firstName: r.firstName,
                middleName: r.middleName || undefined,
                surname: r.surname,
                gender: r.gender,
                dateOfBirth: r.dateOfBirth || undefined,
                maritalStatus: r.maritalStatus,
                hometown: r.hometown || undefined,
                placeOfBirth: r.placeOfBirth || undefined,
                occupation: r.occupation || undefined,
                educationLevel: r.educationLevel,
                primaryPhone: r.primaryPhone,
                alternativePhone: r.alternativePhone || undefined,
                email: r.email || undefined,
                gpsAddress: r.gpsAddress || undefined,
                houseNumber: r.houseNumber || undefined,
                streetName: r.streetName || undefined,
                suburb: r.suburb || undefined,
                residentialAddress: r.residentialAddress || undefined,
                emergencyContactName: r.emergencyContactName || undefined,
                emergencyContactPhone: r.emergencyContactPhone || undefined,
                emergencyContactRelationship: r.emergencyContactRelationship || undefined,
                officerClass: r.officerClass,
                shepherdingGroup: r.shepherdingGroup || undefined,
                ministry: r.ministry || 'General Assembly',
                membershipClassCompleted: r.membershipClassCompleted,
                onboardingComplete: r.onboardingComplete,
                waterBaptised: r.waterBaptised,
                waterBaptismDate: r.waterBaptismDate || undefined,
                baptismMinister: r.baptismMinister || undefined,
                baptismDistrict: r.baptismDistrict || undefined,
                holySpiritBaptised: r.holySpiritBaptised,
                holySpiritBaptismDate: r.holySpiritBaptismDate || undefined,
                membershipStatus: r.membershipStatus,
                isSuspended: r.isSuspended,
                suspensionDate: r.suspensionDate || undefined,
                suspensionReason: r.suspensionReason || undefined,
                suspensionEndDate: r.suspensionEndDate || undefined,
                transferDistrict: r.transferDistrict || undefined,
                transferDate: r.transferDate || undefined,
                transferReason: r.transferReason || undefined,
                travelDate: r.travelDate || undefined,
                travelDestination: r.travelDestination || undefined,
                travelReason: r.travelReason || undefined,
                isSchooling: r.isSchooling,
                schoolName: r.schoolName || undefined,
                schoolProgramme: r.schoolProgramme || undefined,
                schoolStartDate: r.schoolStartDate || undefined,
                schoolExpectedGraduation: r.schoolExpectedGraduation || undefined,
                schoolNotes: r.schoolNotes || undefined,
                notes: r.notes || undefined,
                photoUrl: r.photoUrl || undefined,
              },
              profile
            );
          }
          return photos;
        },
        { timeoutMs: Math.max(50000, validRows.length * 4000) }
      );
      setBanner({
        type: 'success',
        message: `Imported ${validRows.length} validated member records (${withPhotoCount} with profile photo). ${importRows.length - validRows.length} invalid or duplicate rows were skipped.`,
      });
      setImportRows([]);
      setImportPhotoNote(null);
      setImportOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Error committing import batch.',
      });
    } finally {
      setImporting(false);
    }
  };

  const tabs: Array<{ key: MemberTab; label: string }> = [
    { key: 'all', label: 'All' },
    { key: 'active', label: 'Active' },
    { key: 'officers', label: 'Officers' },
    { key: 'suspended', label: 'Suspended' },
    { key: 'schooling', label: 'Schooling' },
    { key: 'traveled', label: 'Traveled' },
    { key: 'transferred', label: 'Transferred' },
    { key: 'old_age', label: 'Old Age' },
    { key: 'inactive', label: 'Inactive' },
    { key: 'deceased', label: 'Deceased' },
    {
      key: 'archived',
      label: memberStats.archived > 0 ? `Archived (${memberStats.archived})` : 'Archived',
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Members Management"
        description="Unified adult membership register with separate status, suspension, transfer, travel, and schooling tracking."
        accent="cobalt"
        icon={<Users className="w-5 h-5" />}
        actions={
          <>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  setImportRows([]);
                  setImportPhotoNote(null);
                  setImportOpen(true);
                }}
                className={secondaryBtnClass}
              >
                <Upload className="w-4 h-4" />
                Import Excel
              </button>
            )}
            {canExport && (
              <>
                <button type="button" onClick={handleExportExcel} className={secondaryBtnClass}>
                  <FileSpreadsheet className="w-4 h-4" />
                  Excel
                </button>
                <button
                  type="button"
                  onClick={handleExportGoogleContacts}
                  className={secondaryBtnClass}
                >
                  <Contact className="w-4 h-4" />
                  Google Contacts
                </button>
                <button type="button" onClick={handleExportVcf} className={secondaryBtnClass}>
                  <Download className="w-4 h-4" />
                  vCard (.vcf)
                </button>
              </>
            )}
            {canCreate && (
              <button type="button" onClick={openCreate} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Register Member
              </button>
            )}
          </>
        }
      />

      {banner && (
        <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />
      )}

      {/* Summary KPI Cards */}
      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <KpiTile
            label="Total Adult Members"
            value={memberStats.total}
            tone="primary"
            icon={<Users className="w-4 h-4" />}
            subtext="Non-archived adult register"
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Active Standing"
            value={memberStats.active}
            tone="positive"
            icon={<UserCheck className="w-4 h-4" />}
            subtext={
              memberStats.total > 0
                ? `${Math.round((memberStats.active / memberStats.total) * 100)}% of register`
                : 'No records yet'
            }
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Church Officers"
            value={memberStats.officers}
            tone="violet"
            icon={<Shield className="w-4 h-4" />}
            subtext="Elders, Deacons & Deaconesses"
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Water-Baptised"
            value={memberStats.waterBaptised}
            tone="teal"
            icon={<Droplets className="w-4 h-4" />}
            subtext={
              memberStats.total > 0
                ? `${Math.round((memberStats.waterBaptised / memberStats.total) * 100)}% baptised`
                : 'Awaiting records'
            }
          />
        </StaggerItem>
      </StaggerGrid>

      {/* Filter Bar & Tabs */}
      <div className="surface-card p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-1 p-1.5 bg-slate-100/90 dark:bg-slate-900/70 rounded-lg overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setPage(1);
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all whitespace-nowrap cursor-pointer ${
                tab === t.key
                  ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-white/70 dark:hover:bg-slate-800/70'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by full name, membership number, phone, email, or suburb..."
              className={`${inputClass} pl-9`}
            />
          </div>
          <select
            value={groupFilter}
            onChange={(e) => {
              setGroupFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by shepherding group"
            className="px-3 py-2 text-sm bg-white dark:bg-[#0e172a] border border-slate-300 dark:border-slate-700 rounded-lg text-slate-800 dark:text-slate-100 sm:w-56"
          >
            <option value="">All Shepherding Groups</option>
            {groups.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-lg self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={() => setViewMode('cards')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                viewMode === 'cards'
                  ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              Cards
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-800 text-blue-700 dark:text-blue-300 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-950 dark:hover:text-white'
              }`}
            >
              <Table2 className="w-3.5 h-3.5" />
              Table
            </button>
          </div>
        </div>
      </div>

      {/* Directory Content */}
      {filtered.length === 0 ? (
        <EmptyState
          title="No members match the current filter"
          description="Register a new adult member or adjust your status tab and search criteria."
          action={
            canCreate ? (
              <button type="button" onClick={openCreate} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                Register Member
              </button>
            ) : undefined
          }
        />
      ) : viewMode === 'cards' ? (
        <div className="space-y-4">
          <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {paged.map((m) => {
              const age = calculateAge(m.dateOfBirth);
              const isOfficer = m.officerClass !== 'Member';
              const topBar =
                m.membershipStatus === 'Deceased'
                  ? 'from-rose-600 to-red-500'
                  : m.isSuspended
                    ? 'from-amber-500 to-orange-500'
                    : isOfficer
                      ? 'from-violet-600 to-indigo-500'
                      : m.membershipStatus === 'Active'
                        ? 'from-blue-600 to-cyan-500'
                        : 'from-slate-400 to-slate-500';
              const avatarTone =
                m.membershipStatus === 'Deceased'
                  ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-500/30'
                  : m.isSuspended
                    ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-500/30'
                    : isOfficer
                      ? 'bg-violet-50 dark:bg-violet-950/50 text-violet-700 dark:text-violet-300 border-violet-200/80 dark:border-violet-500/30'
                      : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-500/30';
              const initials = `${(m.firstName || m.fullName || 'M')[0] ?? 'M'}${(m.surname || '')[0] ?? ''}`.toUpperCase();

              return (
                <StaggerItem key={m.id} className="surface-card surface-card-hover overflow-hidden flex flex-col">
                  <div className={`h-1 bg-gradient-to-r ${topBar}`} />
                  <div className="p-4 flex-1 flex flex-col gap-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <button
                          type="button"
                          onClick={() => setPhotoPreviewMember(m)}
                          aria-label={`View wide photo for ${m.fullName}`}
                          title="Click to view wide photo"
                          className="group relative shrink-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-zoom-in"
                        >
                          {m.photoUrl ? (
                            <img
                              src={m.photoUrl}
                              alt={m.fullName}
                              className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shadow-xs group-hover:brightness-95 transition-all"
                            />
                          ) : (
                            <div
                              className={`w-11 h-11 rounded-lg border flex items-center justify-center text-xs font-bold transition-transform group-hover:scale-[1.03] ${avatarTone}`}
                            >
                              {initials}
                            </div>
                          )}
                        </button>
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100 truncate">
                            {m.fullName}
                          </h3>
                          <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
                            {formatShortMemberId(m.membershipNumber)}
                          </p>
                        </div>
                      </div>
                      <StatusText
                        label={m.membershipStatus}
                        tone={
                          m.membershipStatus === 'Active'
                            ? 'positive'
                            : m.membershipStatus === 'Deceased'
                              ? 'danger'
                              : 'neutral'
                        }
                      />
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium text-slate-800 dark:text-slate-100">{m.officerClass}</span>
                      <span className="text-slate-300 dark:text-slate-600">·</span>
                      <span>{m.shepherdingGroup || 'Unassigned Group'}</span>
                    </div>

                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-300">
                      <div className="flex items-center gap-2">
                        <Phone className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                        <span className="font-mono text-slate-800 dark:text-slate-200">{m.primaryPhone}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                        <span className="truncate">{m.suburb || m.gpsAddress || 'Location not set'}</span>
                      </div>
                    </div>

                    <div className="mt-auto pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2 text-xs">
                      <div className="text-slate-500 dark:text-slate-400 truncate">
                        <span>
                          {m.gender}
                          {age !== null ? ` · ${age} yrs` : ''}
                        </span>
                        <span className="text-slate-300 dark:text-slate-600 mx-1.5">·</span>
                        <span>
                          {m.waterBaptised ? 'Water ✓' : 'Water —'} /{' '}
                          {m.holySpiritBaptised ? 'Spirit ✓' : 'Spirit —'}
                        </span>
                        {(m.isSuspended || m.isSchooling) && (
                          <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400 mt-0.5">
                            {[m.isSuspended ? 'Suspended' : null, m.isSchooling ? 'Schooling' : null]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </div>
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openProfile(m)}
                          title="View Profile & History"
                          className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        {canEdit && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEdit(m)}
                              title="Edit Member"
                              className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            {m.archived ? (
                              <button
                                type="button"
                                onClick={() => handleUnarchive(m)}
                                title="Unarchive / Restore Member"
                                aria-label={`Unarchive ${m.fullName}`}
                                className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-md transition-colors cursor-pointer"
                              >
                                <ArchiveRestore className="w-4 h-4" />
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleArchive(m)}
                                title="Archive Member"
                                aria-label={`Archive ${m.fullName}`}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50 rounded-md transition-colors cursor-pointer"
                              >
                                <Archive className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeletingMember(m)}
                              title="Delete Member"
                              aria-label={`Delete ${m.fullName}`}
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </StaggerItem>
              );
            })}
          </StaggerGrid>

          <div className="surface-card px-4 py-3 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <span className="tabular-nums">
              Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of{' '}
              {filtered.length} members
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="tabular-nums font-medium text-slate-800 dark:text-slate-200">
                Page {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="surface-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/60 text-xs font-semibold text-slate-600 dark:text-slate-300">
                  <th className="py-3 px-4">Member ID</th>
                  <th className="py-3 px-4">Full Name</th>
                  <th className="py-3 px-4">Phone &amp; Suburb</th>
                  <th className="py-3 px-4">Officer / Group</th>
                  <th className="py-3 px-4">Baptism</th>
                  <th className="py-3 px-4">Status &amp; Flags</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {paged.map((m) => {
                  const age = calculateAge(m.dateOfBirth);
                  const initials = `${(m.firstName || m.fullName || 'M')[0] ?? 'M'}${(m.surname || '')[0] ?? ''}`.toUpperCase();
                  return (
                    <tr key={m.id} className="hover:bg-blue-50/35 dark:hover:bg-blue-950/25 transition-colors">
                      <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {formatShortMemberId(m.membershipNumber)}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => setPhotoPreviewMember(m)}
                            aria-label={`View wide photo for ${m.fullName}`}
                            title="Click to view wide photo"
                            className="shrink-0 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 cursor-zoom-in"
                          >
                            {m.photoUrl ? (
                              <img
                                src={m.photoUrl}
                                alt={m.fullName}
                                className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 hover:brightness-95 transition-all"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[11px] font-bold">
                                {initials}
                              </div>
                            )}
                          </button>
                          <div className="min-w-0">
                            <div className="font-medium text-slate-950 dark:text-slate-100">{m.fullName}</div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {m.gender}
                              {age !== null ? ` · ${age} yrs` : ''} · {m.maritalStatus || 'Single'}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-xs text-slate-800 dark:text-slate-200">{m.primaryPhone}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{m.suburb || m.gpsAddress || '—'}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-900 dark:text-slate-100 font-medium">{m.officerClass}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{m.shepherdingGroup || 'Unassigned'}</div>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300">
                        {m.waterBaptised ? 'Water: Yes' : 'Water: No'} ·{' '}
                        {m.holySpiritBaptised ? 'Spirit: Yes' : 'Spirit: No'}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex flex-col gap-0.5">
                          <StatusText
                            label={m.membershipStatus}
                            tone={
                              m.membershipStatus === 'Active'
                                ? 'positive'
                                : m.membershipStatus === 'Deceased'
                                  ? 'danger'
                                  : 'neutral'
                            }
                          />
                          {(m.isSuspended || m.isSchooling) && (
                            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
                              {[m.isSuspended ? 'Suspended' : null, m.isSchooling ? 'Schooling' : null]
                                .filter(Boolean)
                                .join(' · ')}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openProfile(m)}
                            title="View Profile & History"
                            className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors cursor-pointer"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(m)}
                                title="Edit Member"
                                className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-md transition-colors cursor-pointer"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              {m.archived ? (
                                <button
                                  type="button"
                                  onClick={() => handleUnarchive(m)}
                                  title="Unarchive / Restore Member"
                                  aria-label={`Unarchive ${m.fullName}`}
                                  className="p-1.5 text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 dark:hover:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 rounded-md transition-colors cursor-pointer"
                                >
                                  <ArchiveRestore className="w-4 h-4" />
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => handleArchive(m)}
                                  title="Archive Member"
                                  aria-label={`Archive ${m.fullName}`}
                                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-amber-700 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/50 rounded-md transition-colors cursor-pointer"
                                >
                                  <Archive className="w-4 h-4" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setDeletingMember(m)}
                                title="Delete Member"
                                aria-label={`Delete ${m.fullName}`}
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
            <span className="tabular-nums">
              Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of{' '}
              {filtered.length} members
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <span className="tabular-nums font-medium text-slate-800 dark:text-slate-200">
                Page {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-2.5 py-1 border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-md disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Two-Panel Registration / Edit Modal */}
      <MemberRegistrationModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        editingMember={editingMember}
        formStep={formStep}
        setFormStep={setFormStep}
        form={form}
        setForm={setForm}
        groups={groups}
        ministries={ministries}
        saving={saving}
        formError={formError}
        processingPhoto={processingPhoto}
        photoError={photoError}
        setPhotoError={setPhotoError}
        photoInputRef={photoInputRef}
        onPhotoChange={handlePhotoChange}
        onSubmit={handleSave}
      />

      {/* Member Profile & Lifecycle History Modal */}
      <Modal
        open={Boolean(viewingMember)}
        onClose={() => setViewingMember(null)}
        title={viewingMember?.fullName || 'Member Profile'}
        subtitle={
          viewingMember
            ? `Member ID ${formatShortMemberId(viewingMember.membershipNumber)} · ${viewingMember.officerClass} · ${viewingMember.membershipStatus}`
            : undefined
        }
        maxWidth="max-w-4xl"
      >
        {viewingMember && (() => {
          const shortId = formatShortMemberId(viewingMember.membershipNumber);
          const age = calculateAge(viewingMember.dateOfBirth);
          const initials = `${(viewingMember.firstName || viewingMember.fullName || 'M')[0] ?? 'M'}${(viewingMember.surname || '')[0] ?? ''}`.toUpperCase();
          const statusTone: 'positive' | 'warning' | 'danger' | 'info' | 'neutral' =
            viewingMember.membershipStatus === 'Active' || viewingMember.membershipStatus === 'Transferred In'
              ? 'positive'
              : viewingMember.membershipStatus === 'Traveled' || viewingMember.membershipStatus === 'Old Age'
                ? 'info'
                : viewingMember.membershipStatus === 'Inactive' || viewingMember.membershipStatus === 'Transferred Out'
                  ? 'warning'
                  : viewingMember.membershipStatus === 'Deceased'
                    ? 'danger'
                    : 'neutral';

          return (
            <div id="printable-profile-sheet" className="print-sheet space-y-5">
              {/* Print-only Official Document Header */}
              <div className="profile-print-header hidden print:flex items-center justify-between gap-4 pb-3 border-b-2 border-slate-800">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#0e2a5c] p-1.5 flex items-center justify-center shrink-0">
                    <img
                      src={SYSTEM_LOGO_URL}
                      alt="The Church of Pentecost logo"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-950">
                      {settings?.churchName || 'The Church of Pentecost — Zion Assembly'}
                    </div>
                    <div className="text-[11px] text-slate-600">
                      Member Profile Dossier · ID {shortId}
                    </div>
                  </div>
                </div>
                <div className="text-right text-[11px] text-slate-600">
                  <div>Printed: {todayIsoDate()}</div>
                  <div className="font-semibold text-slate-900">{viewingMember.membershipStatus}</div>
                </div>
              </div>

              {/* Executive Navy Profile Banner + 4-Column Hairline Identity Strip */}
              <div className="surface-card overflow-hidden">
                <div className="profile-print-hero bg-gradient-to-r from-[#091830] via-[#0e2650] to-[#133369] px-5 py-5 sm:px-6 text-white relative overflow-hidden">
                  <div
                    className="pointer-events-none absolute -top-20 -right-20 w-64 h-64 rounded-full bg-sky-400/15 blur-3xl no-print"
                    aria-hidden="true"
                  />
                  <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <button
                        type="button"
                        onClick={() => setPhotoPreviewMember(viewingMember)}
                        aria-label={`View wide photo for ${viewingMember.fullName}`}
                        title="Click to view wide photo"
                        className="profile-print-avatar group relative w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden ring-2 ring-white/25 hover:ring-sky-300/75 shrink-0 shadow-md transition-all cursor-zoom-in focus:outline-none focus:ring-2 focus:ring-sky-300"
                      >
                        {viewingMember.photoUrl ? (
                          <img
                            src={viewingMember.photoUrl}
                            alt={viewingMember.fullName}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                          />
                        ) : (
                          <div className="w-full h-full bg-white/12 text-white flex items-center justify-center text-xl font-bold">
                            {initials}
                          </div>
                        )}
                        <span className="absolute bottom-1 right-1 w-6 h-6 rounded-lg bg-slate-950/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity no-print">
                          <Expand className="w-3.5 h-3.5" />
                        </span>
                      </button>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-blue-200 uppercase tracking-wider">
                          <Award className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                          <span>{viewingMember.officerClass}</span>
                          <span className="text-white/35">·</span>
                          <span className="font-mono tabular-nums tracking-normal text-sky-200">
                            ID {shortId}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyProfileId(viewingMember.membershipNumber)}
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[11px] font-medium normal-case tracking-normal text-white/90 transition-colors cursor-pointer no-print"
                          >
                            {copiedProfileId ? (
                              <>
                                <Check className="w-3 h-3 text-emerald-300" />
                                <span>Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                        <h3 className="mt-1 text-xl sm:text-2xl font-bold tracking-tight text-white truncate">
                          {viewingMember.fullName}
                        </h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-blue-100/85">
                          <span className="inline-flex items-center gap-1.5">
                            <Church className="w-3.5 h-3.5 text-sky-300 shrink-0" />
                            {viewingMember.ministry || 'General Assembly'}
                          </span>
                          {viewingMember.suburb && (
                            <span className="inline-flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-blue-300 shrink-0" />
                              {viewingMember.suburb}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
                      <button
                        type="button"
                        onClick={() => triggerProfilePrint(() => setProfileTab('overview'))}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-white/12 hover:bg-white/20 text-white border border-white/20 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print Details
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              const target = viewingMember;
                              setViewingMember(null);
                              openEdit(target);
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white text-[#0e2a5c] hover:bg-blue-50 transition-colors whitespace-nowrap cursor-pointer shadow-xs"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Edit Record
                          </button>
                          {viewingMember.archived && (
                            <button
                              type="button"
                              onClick={() => handleUnarchive(viewingMember)}
                              title="Unarchive / Restore Member"
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-500/25 hover:bg-emerald-500/40 text-emerald-100 border border-emerald-300/40 transition-colors whitespace-nowrap cursor-pointer"
                            >
                              <ArchiveRestore className="w-3.5 h-3.5" />
                              Unarchive
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeletingMember(viewingMember)}
                            title="Delete Member"
                            aria-label={`Delete ${viewingMember.fullName}`}
                            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-rose-500/20 hover:bg-rose-500/35 text-rose-100 border border-rose-300/35 transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Delete
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* 4-Column Hairline Key Summary Strip */}
                <div className="profile-print-cols-4 grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800 bg-white dark:bg-[#0f172a]">
                  <div className="px-4 py-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Member ID
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-blue-700 dark:text-sky-400">
                      {shortId}
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Primary Phone
                    </div>
                    <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-950 dark:text-slate-100">
                      {viewingMember.primaryPhone || '—'}
                    </div>
                  </div>
                  <div className="px-4 py-3">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Shepherding Group
                    </div>
                    <div className="mt-0.5 text-sm font-semibold text-slate-950 dark:text-slate-100 truncate">
                      {viewingMember.shepherdingGroup || 'Unassigned'}
                    </div>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Standing
                      </div>
                      <div className="mt-0.5">
                        <StatusText label={viewingMember.membershipStatus} tone={statusTone} />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Segmented Modal Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-3 no-print">
                <div
                  role="tablist"
                  aria-label="Member profile tabs"
                  className="inline-flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={profileTab === 'overview'}
                    onClick={() => setProfileTab('overview')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      profileTab === 'overview'
                        ? 'bg-[#0e2a5c] dark:bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <User className="w-3.5 h-3.5" />
                    Profile Overview
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={profileTab === 'history'}
                    onClick={() => setProfileTab('history')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                      profileTab === 'history'
                        ? 'bg-[#0e2a5c] dark:bg-blue-600 text-white shadow-xs'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white'
                    }`}
                  >
                    <History className="w-3.5 h-3.5" />
                    Lifecycle History ({historyList.length})
                  </button>
                </div>

                {(viewingMember.isSuspended || viewingMember.isSchooling) && (
                  <div className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                    {[
                      viewingMember.isSuspended ? 'Active Suspension Flag' : null,
                      viewingMember.isSchooling ? 'Currently Schooling' : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                )}
              </div>

              <AnimatePresence mode="wait">
                {profileTab === 'overview' ? (
                  <motion.div
                    key="overview"
                    initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                    className="profile-print-grid grid grid-cols-1 md:grid-cols-2 gap-4"
                  >
                    {/* Identity & Demographics */}
                    <section className="surface-card overflow-hidden">
                      <div className="profile-print-section-head px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-2.5">
                        <User className="w-4 h-4 text-blue-700 dark:text-sky-400 shrink-0" />
                        <h4 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                          Identity &amp; Demographics
                        </h4>
                      </div>
                      <div className="profile-print-body px-4 py-1 divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Title (Optional)</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                            {viewingMember.title || '—'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Gender &amp; Age</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-right tabular-nums">
                            {viewingMember.gender}
                            {age !== null ? ` · ${age} yrs` : ''}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Date of Birth</span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {viewingMember.dateOfBirth || '—'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Marital Status</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {viewingMember.maritalStatus || '—'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Occupation &amp; Edu</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                            {[viewingMember.occupation, viewingMember.educationLevel]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Hometown</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                            {viewingMember.hometown || '—'}
                          </span>
                        </div>
                      </div>
                    </section>

                    {/* Contact & Residence */}
                    <section className="surface-card overflow-hidden">
                      <div className="profile-print-section-head px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-2.5">
                        <MapPin className="w-4 h-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <h4 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                          Contact &amp; Residence
                        </h4>
                      </div>
                      <div className="profile-print-body px-4 py-1 divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Primary Phone</span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {viewingMember.primaryPhone || '—'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Alt. Phone</span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {viewingMember.alternativePhone || '—'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Email</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-right break-all">
                            {viewingMember.email || '—'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">GhanaPost GPS</span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {viewingMember.gpsAddress || '—'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Address / Suburb</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                            {[
                              viewingMember.houseNumber,
                              viewingMember.residentialAddress,
                              viewingMember.suburb,
                            ]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </span>
                        </div>
                      </div>
                    </section>

                    {/* Church Standing & Baptism */}
                    <section className="surface-card overflow-hidden">
                      <div className="profile-print-section-head px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-2.5">
                        <Droplets className="w-4 h-4 text-indigo-700 dark:text-indigo-400 shrink-0" />
                        <h4 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                          Church &amp; Spiritual Milestones
                        </h4>
                      </div>
                      <div className="profile-print-body px-4 py-1 divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Water Baptism</span>
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                            {viewingMember.waterBaptised ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="tabular-nums">
                                  Baptised {viewingMember.waterBaptismDate ? `(${viewingMember.waterBaptismDate})` : ''}
                                </span>
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3.5 h-3.5 text-slate-400" />
                                <span>Not Recorded</span>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Holy Spirit Baptism</span>
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                            {viewingMember.holySpiritBaptised ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span className="tabular-nums">
                                  Baptised{' '}
                                  {viewingMember.holySpiritBaptismDate
                                    ? `(${viewingMember.holySpiritBaptismDate})`
                                    : ''}
                                </span>
                              </>
                            ) : (
                              <>
                                <XCircle className="w-3.5 h-3.5 text-slate-400" />
                                <span>Not Recorded</span>
                              </>
                            )}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Shepherding Group</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {viewingMember.shepherdingGroup || 'Unassigned'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Ministry</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {viewingMember.ministry || 'General Assembly'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Membership Class</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100">
                            {viewingMember.membershipClassCompleted ? 'Completed' : 'Pending'}
                          </span>
                        </div>
                      </div>
                    </section>

                    {/* Care, Schooling & Emergency */}
                    <section className="surface-card overflow-hidden">
                      <div className="profile-print-section-head px-4 py-3 border-b border-slate-200/80 dark:border-slate-800 flex items-center gap-2.5">
                        {viewingMember.isSchooling ? (
                          <GraduationCap className="w-4 h-4 text-sky-700 dark:text-sky-400 shrink-0" />
                        ) : (
                          <HeartHandshake className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                        )}
                        <h4 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                          Emergency Care &amp; Context
                        </h4>
                      </div>
                      <div className="profile-print-body px-4 py-1 divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Emergency Contact</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                            {viewingMember.emergencyContactName
                              ? `${viewingMember.emergencyContactName} (${viewingMember.emergencyContactRelationship || 'Contact'})`
                              : 'Not recorded'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Emergency Phone</span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {viewingMember.emergencyContactPhone || '—'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Schooling Status</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                            {viewingMember.isSchooling
                              ? `${viewingMember.schoolName || 'Schooling'}${
                                  viewingMember.schoolProgramme ? ` · ${viewingMember.schoolProgramme}` : ''
                                }`
                              : 'Not schooling'}
                          </span>
                        </div>
                        <div className="profile-print-row py-2.5 flex justify-between gap-3">
                          <span className="text-slate-500 dark:text-slate-400">Discipline / Travel</span>
                          <span className="font-semibold text-slate-900 dark:text-slate-100 text-right">
                            {viewingMember.isSuspended
                              ? `Suspended${viewingMember.suspensionReason ? ` (${viewingMember.suspensionReason})` : ''}`
                              : viewingMember.travelDestination
                                ? `Traveled: ${viewingMember.travelDestination}`
                                : 'Clear standing'}
                          </span>
                        </div>
                        {viewingMember.notes && (
                          <div className="py-2 print:py-1">
                            <span className="text-slate-500 dark:text-slate-400 block mb-0.5">
                              Officer Notes
                            </span>
                            <p className="text-slate-800 dark:text-slate-200 leading-snug">
                              {viewingMember.notes}
                            </p>
                          </div>
                        )}
                      </div>
                    </section>
                  </motion.div>
                ) : (
                  <motion.div
                    key="history"
                    initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReduced ? undefined : { opacity: 0, y: -4 }}
                    transition={{ duration: 0.16 }}
                    className="surface-card overflow-hidden"
                  >
                    <div className="px-5 py-3.5 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <History className="w-4 h-4 text-blue-700 dark:text-sky-400 shrink-0" />
                        <h4 className="text-sm font-bold text-slate-950 dark:text-slate-50">
                          Lifecycle &amp; Status Change History
                        </h4>
                      </div>
                      <span className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                        {historyList.length} event{historyList.length === 1 ? '' : 's'}
                      </span>
                    </div>

                    <div className="p-5">
                      {loadingHistory ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                          Loading lifecycle history...
                        </p>
                      ) : historyList.length === 0 ? (
                        <p className="text-xs text-slate-500 dark:text-slate-400 py-4">
                          No lifecycle changes logged yet for this member.
                        </p>
                      ) : (
                        <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                          {historyList.map((h) => (
                            <div
                              key={h.id}
                              className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-2 sm:gap-4"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 dark:text-slate-100">
                                  {h.changeType}
                                  <span className="font-normal text-slate-600 dark:text-slate-300 ml-1.5">
                                    {h.previousValue ? `${h.previousValue} → ` : ''}
                                    {h.newValue}
                                  </span>
                                </div>
                                {h.reason && (
                                  <div className="text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                                    {h.reason}
                                  </div>
                                )}
                              </div>
                              <div className="sm:text-right text-slate-500 dark:text-slate-400 shrink-0">
                                <div className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                                  {h.effectiveDate}
                                </div>
                                <div>{h.recordedByName || 'Officer'}</div>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })()}
      </Modal>

      {/* Validated Excel Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Excel / CSV Member Import"
        subtitle="Supports all member profile fields (Personal, Contact & GPS, Emergency Contact, Church & Baptism, Lifecycle/Schooling, Notes, and Photo URL/filename). Download the template for all column names."
        maxWidth="max-w-5xl"
      >
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFileUpload}
              className="block w-full text-sm text-slate-700 dark:text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border file:border-slate-300 dark:file:border-slate-700 file:text-xs file:font-medium file:bg-slate-50 dark:file:bg-slate-800 file:text-slate-800 dark:file:text-slate-100 hover:file:bg-slate-100 dark:hover:file:bg-slate-700 cursor-pointer"
            />
            <button
              type="button"
              onClick={handleDownloadImportTemplate}
              className={`${secondaryBtnClass} text-xs py-2 px-3 shrink-0`}
            >
              <Download className="w-3.5 h-3.5" />
              Download Full Template
            </button>
          </div>

          <input
            ref={batchPhotoInputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={handleBatchImportPhotos}
            className="hidden"
          />
          <input
            ref={rowPhotoInputRef}
            type="file"
            accept="image/*"
            onChange={handleRowPhotoSelected}
            className="hidden"
          />

          {importRows.length > 0 && (
            <>
              <div className="rounded-xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center gap-x-4 gap-y-1">
                  <span>
                    Total rows: <strong className="tabular-nums">{importRows.length}</strong>
                  </span>
                  <span className="text-emerald-700 dark:text-emerald-400">
                    Valid:{' '}
                    <strong className="tabular-nums">
                      {importRows.filter((r) => r.errors.length === 0).length}
                    </strong>
                  </span>
                  <span className="text-blue-700 dark:text-sky-400">
                    With Photo:{' '}
                    <strong className="tabular-nums">
                      {importRows.filter((r) => Boolean(r.photoUrl)).length}
                    </strong>
                  </span>
                  <span className="text-red-700 dark:text-rose-400">
                    Errors / Duplicates:{' '}
                    <strong className="tabular-nums">
                      {importRows.filter((r) => r.errors.length > 0).length}
                    </strong>
                  </span>
                </div>

                <button
                  type="button"
                  disabled={importingPhotos}
                  onClick={() => batchPhotoInputRef.current?.click()}
                  className={`${secondaryBtnClass} text-xs py-1.5 px-3 shrink-0`}
                >
                  <ImagePlus className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                  {importingPhotos ? 'Processing Photos...' : 'Batch Match Photos'}
                </button>
              </div>

              {importPhotoNote && (
                <div className="text-xs text-slate-600 dark:text-slate-300 bg-blue-50/70 dark:bg-blue-950/35 border border-blue-200/80 dark:border-blue-500/30 rounded-lg px-3.5 py-2">
                  {importPhotoNote}
                </div>
              )}

              <div className="max-h-72 overflow-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 sticky top-0 z-10">
                    <tr>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Profile Photo</th>
                      <th className="py-2 px-3">Member Details</th>
                      <th className="py-2 px-3">Phone &amp; Location</th>
                      <th className="py-2 px-3">Church &amp; Status</th>
                      <th className="py-2 px-3">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
                    {importRows.map((r) => (
                      <tr key={r.rowIndex}>
                        <td className="py-2 px-3 font-mono tabular-nums">{r.rowIndex}</td>
                        <td className="py-2 px-3">
                          <div className="flex items-center gap-2">
                            {r.photoUrl ? (
                              <>
                                <button
                                  type="button"
                                  disabled={importingPhotos}
                                  onClick={() => {
                                    pendingPhotoRowRef.current = r.rowIndex;
                                    rowPhotoInputRef.current?.click();
                                  }}
                                  title="Click to replace profile photo"
                                  className="w-8 h-8 rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 shrink-0 cursor-pointer hover:ring-2 hover:ring-blue-500 transition-all"
                                >
                                  <img
                                    src={r.photoUrl}
                                    alt={`${r.firstName} ${r.surname}`}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setImportRows((prev) =>
                                      prev.map((row) =>
                                        row.rowIndex === r.rowIndex ? { ...row, photoUrl: '' } : row
                                      )
                                    )
                                  }
                                  title="Remove photo"
                                  className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                disabled={importingPhotos}
                                onClick={() => {
                                  pendingPhotoRowRef.current = r.rowIndex;
                                  rowPhotoInputRef.current?.click();
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/50 hover:text-blue-700 dark:hover:text-sky-300 border border-slate-200 dark:border-slate-700 rounded-md transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <Camera className="w-3 h-3" />
                                Add Photo
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-semibold text-slate-950 dark:text-slate-100">
                            {[r.firstName, r.middleName, r.surname].filter(Boolean).join(' ')}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {[
                              r.title ? `Title: ${r.title}` : null,
                              r.gender,
                              r.dateOfBirth || null,
                              r.maritalStatus || null,
                              r.occupation || null,
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-mono tabular-nums">{r.primaryPhone || '—'}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                            {[r.suburb || r.gpsAddress, r.email].filter(Boolean).join(' · ') || '—'}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          <div className="font-medium">
                            {r.officerClass} · {r.membershipStatus}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-[180px]">
                            {[
                              r.shepherdingGroup || null,
                              r.waterBaptised ? 'Water ✓' : null,
                              r.holySpiritBaptised ? 'Spirit ✓' : null,
                              r.isSchooling ? 'Schooling' : null,
                              r.isSuspended ? 'Suspended' : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || r.ministry}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          {r.errors.length === 0 ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-medium">Ready to import</span>
                          ) : (
                            <span className="text-red-700 dark:text-rose-400">{r.errors.join(', ')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className={secondaryBtnClass}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={
                    importing ||
                    importingPhotos ||
                    importRows.filter((r) => r.errors.length === 0).length === 0
                  }
                  onClick={handleConfirmImport}
                  className={primaryBtnClass}
                >
                  {importing
                    ? 'Committing Valid Rows...'
                    : `Confirm & Import ${importRows.filter((r) => r.errors.length === 0).length} Valid Rows`}
                </button>
              </div>
            </>
          )}
        </div>
      </Modal>

      <MemberPhotoLightbox
        open={Boolean(photoPreviewMember)}
        onClose={() => setPhotoPreviewMember(null)}
        photoUrl={photoPreviewMember?.photoUrl}
        fullName={photoPreviewMember?.fullName || ''}
        initials={
          photoPreviewMember
            ? `${(photoPreviewMember.firstName || photoPreviewMember.fullName || 'M')[0] ?? 'M'}${(photoPreviewMember.surname || '')[0] ?? ''}`.toUpperCase()
            : 'M'
        }
        dateOfBirth={photoPreviewMember?.dateOfBirth}
        memberId={photoPreviewMember?.membershipNumber}
      />

      {/* Delete Member Confirmation Modal */}
      <Modal
        open={Boolean(deletingMember)}
        onClose={() => !deletingMemberLoading && setDeletingMember(null)}
        title="Delete Member Record"
        subtitle="Confirm permanent removal from the assembly directory"
        maxWidth="max-w-md"
      >
        {deletingMember && (
          <div className="space-y-4">
            <div className="rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/75 dark:bg-rose-950/35 p-4 flex items-center gap-3.5">
              {deletingMember.photoUrl ? (
                <img
                  src={deletingMember.photoUrl}
                  alt={deletingMember.fullName}
                  className="w-12 h-12 rounded-xl object-cover border border-rose-200 dark:border-rose-500/30 shrink-0"
                />
              ) : (
                <div className="w-12 h-12 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-700 dark:text-rose-200 flex items-center justify-center font-bold text-sm shrink-0">
                  {`${(deletingMember.firstName || deletingMember.fullName || 'M')[0] ?? 'M'}${(deletingMember.surname || '')[0] ?? ''}`.toUpperCase()}
                </div>
              )}
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-950 dark:text-slate-100 truncate">
                  {deletingMember.fullName}
                </div>
                <div className="text-xs font-mono text-rose-700 dark:text-rose-300 tabular-nums mt-0.5">
                  {formatShortMemberId(deletingMember.membershipNumber)} · {deletingMember.officerClass}
                </div>
                <div className="text-xs text-slate-600 dark:text-slate-400 truncate mt-0.5">
                  {deletingMember.primaryPhone}
                  {deletingMember.shepherdingGroup ? ` · ${deletingMember.shepherdingGroup}` : ''}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              This will permanently remove this member from the directory along with their status history and self-service portal lookup profile. If you only want to hide an inactive record, use <span className="font-semibold">Archive</span> instead.
            </p>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                disabled={deletingMemberLoading}
                onClick={() => setDeletingMember(null)}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingMemberLoading}
                onClick={handleConfirmDelete}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white shadow-xs transition-colors disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {deletingMemberLoading ? 'Deleting...' : 'Delete Permanently'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
