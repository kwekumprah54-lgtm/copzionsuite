import React, { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  Plus,
  Search,
  Upload,
  Download,
  Printer,
  Eye,
  Edit3,
  Archive,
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
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { hasPermission } from '../lib/permissions';
import {
  DEFAULT_MINISTRIES,
  DEFAULT_SHEPHERDING_GROUPS,
  OFFICER_CLASSES,
} from '../lib/constants';
import {
  calculateAge,
  exportMembersToGoogleContactsCsv,
  exportMembersToVcf,
  exportToExcel,
  normalizePhone,
  todayIsoDate,
} from '../lib/utils';
import {
  createMember,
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
  | 'deceased';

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
  firstName: string;
  surname: string;
  gender: 'Male' | 'Female';
  primaryPhone: string;
  email: string;
  officerClass: Member['officerClass'];
  shepherdingGroup: string;
  dateOfBirth: string;
  errors: string[];
  isDuplicate: boolean;
}

const MAX_PHOTO_DATA_URL_LENGTH = 105000;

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
        const attempts: Array<{ size: number; quality: number }> = [
          { size: 320, quality: 0.82 },
          { size: 280, quality: 0.74 },
          { size: 240, quality: 0.66 },
          { size: 200, quality: 0.56 },
        ];

        for (const { size, quality } of attempts) {
          const canvas = document.createElement('canvas');
          canvas.width = size;
          canvas.height = size;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            reject(new Error('Image processing is not supported in this browser.'));
            return;
          }

          // Fill background white for transparent PNGs before JPEG encoding
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, size, size);

          // Center-crop to square portrait
          const minSide = Math.min(img.width, img.height);
          const sx = (img.width - minSide) / 2;
          const sy = (img.height - minSide) / 2;
          ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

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
    return {
      total: activeRecords.length,
      active: activeRecords.filter((m) => m.membershipStatus === 'Active').length,
      officers: activeRecords.filter((m) => m.officerClass !== 'Member').length,
      waterBaptised: activeRecords.filter((m) => m.waterBaptised).length,
    };
  }, [members]);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [formStep, setFormStep] = useState<MemberFormStep>('personal');
  const [form, setForm] = useState<MemberFormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [processingPhoto, setProcessingPhoto] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const [viewingMember, setViewingMember] = useState<Member | null>(null);
  const [historyList, setHistoryList] = useState<MemberStatusHistory[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importRows, setImportRows] = useState<ImportPreviewRow[]>([]);
  const [importing, setImporting] = useState(false);

  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const groups = settings?.shepherdingGroups?.length
    ? settings.shepherdingGroups
    : DEFAULT_SHEPHERDING_GROUPS;
  const ministries = settings?.ministries?.length ? settings.ministries : DEFAULT_MINISTRIES;

  const activeQuery = (search || globalSearch).trim().toLowerCase();

  const filtered = useMemo(() => {
    return members
      .filter((m) => !m.archived)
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
    setPhotoError(null);
    setFormStep('personal');
    setFormOpen(true);
  };

  const openEdit = (m: Member) => {
    setEditingMember(m);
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

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    if (!form.firstName.trim() || !form.surname.trim() || form.primaryPhone.trim().length < 5) {
      setBanner({
        type: 'error',
        message: 'First name, surname, and a valid primary phone number are required.',
      });
      return;
    }

    // Duplicate phone guard on new registration
    if (!editingMember) {
      const normalized = normalizePhone(form.primaryPhone);
      const dup = members.find(
        (m) => !m.archived && normalizePhone(m.primaryPhone) === normalized
      );
      if (dup) {
        setBanner({
          type: 'error',
          message: `Duplicate member detected: ${dup.fullName} (${dup.membershipNumber}) already uses phone ${normalized}.`,
        });
        return;
      }
    }

    setSaving(true);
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
          message: `Updated ${form.firstName} ${form.surname} (${editingMember.membershipNumber}).`,
        });
      } else {
        const res = await createMember(form, profile);
        setBanner({
          type: 'success',
          message: `Registered ${form.firstName} ${form.surname} with Membership No. ${res.membershipNumber}.`,
        });
      }
      setFormOpen(false);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save member record.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleArchive = async (m: Member) => {
    if (!profile) return;
    try {
      await updateMember(m.id, m, { archived: true }, profile, 'Archived from active directory');
      setBanner({ type: 'info', message: `Archived ${m.fullName} (${m.membershipNumber}).` });
      if (viewingMember?.id === m.id) setViewingMember(null);
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to archive member.',
      });
    }
  };

  const handleExportExcel = async () => {
    if (!profile) return;
    const rows = filtered.map((m) => ({
      'Membership No': m.membershipNumber,
      Title: m.title || '',
      'First Name': m.firstName,
      'Middle Name': m.middleName || '',
      Surname: m.surname,
      Gender: m.gender,
      'Date of Birth': m.dateOfBirth || '',
      'Marital Status': m.maritalStatus || '',
      Phone: m.primaryPhone,
      Email: m.email || '',
      'GPS Address': m.gpsAddress || '',
      Suburb: m.suburb || '',
      'Officer Class': m.officerClass,
      'Shepherding Group': m.shepherdingGroup || '',
      Ministry: m.ministry || '',
      Status: m.membershipStatus,
      Suspended: m.isSuspended ? 'Yes' : 'No',
      Schooling: m.isSchooling ? 'Yes' : 'No',
      'Water Baptised': m.waterBaptised ? 'Yes' : 'No',
      'Holy Spirit Baptised': m.holySpiritBaptised ? 'Yes' : 'No',
    }));
    exportToExcel(rows, `cop-zion-members-${todayIsoDate()}.xlsx`, 'Members');
    await logAuditEvent({
      actorUid: profile.uid,
      actorEmail: profile.email,
      actorRole: profile.role,
      action: 'EXPORT_MEMBERS_EXCEL',
      module: 'Members',
      summary: `Exported ${rows.length} member records to Excel`,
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
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const wb = XLSX.read(ev.target?.result, { type: 'binary' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws);
        const existingPhones = new Set(
          members.filter((m) => !m.archived).map((m) => normalizePhone(m.primaryPhone))
        );

        const parsed: ImportPreviewRow[] = json.slice(0, 150).map((row, idx) => {
          const firstName = String(
            row['First Name'] ?? row['firstName'] ?? row['first_name'] ?? ''
          ).trim();
          const surname = String(
            row['Surname'] ?? row['Last Name'] ?? row['surname'] ?? row['last_name'] ?? ''
          ).trim();
          const rawGender = String(row['Gender'] ?? row['gender'] ?? 'Male').trim();
          const gender: 'Male' | 'Female' =
            rawGender.toLowerCase().startsWith('f') ? 'Female' : 'Male';
          const primaryPhone = normalizePhone(
            String(row['Phone'] ?? row['Primary Phone'] ?? row['phone'] ?? '')
          );
          const email = String(row['Email'] ?? row['email'] ?? '').trim();
          const rawOfficer = String(row['Officer Class'] ?? row['officerClass'] ?? 'Member').trim();
          const officerClass = OFFICER_CLASSES.includes(rawOfficer as Member['officerClass'])
            ? (rawOfficer as Member['officerClass'])
            : 'Member';
          const shepherdingGroup = String(
            row['Shepherding Group'] ?? row['shepherdingGroup'] ?? ''
          ).trim();
          const dateOfBirth = String(row['Date of Birth'] ?? row['dateOfBirth'] ?? '').trim();

          const errors: string[] = [];
          if (!firstName) errors.push('Missing First Name');
          if (!surname) errors.push('Missing Surname');
          if (primaryPhone.length < 5) errors.push('Invalid Phone');
          const isDuplicate = Boolean(primaryPhone && existingPhones.has(primaryPhone));
          if (isDuplicate) errors.push('Duplicate Phone in Directory');

          return {
            rowIndex: idx + 2,
            firstName,
            surname,
            gender,
            primaryPhone,
            email,
            officerClass,
            shepherdingGroup,
            dateOfBirth,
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

  const handleConfirmImport = async () => {
    if (!profile) return;
    const validRows = importRows.filter((r) => r.errors.length === 0 && !r.isDuplicate);
    if (validRows.length === 0) return;
    setImporting(true);
    try {
      for (const r of validRows) {
        await createMember(
          {
            firstName: r.firstName,
            surname: r.surname,
            gender: r.gender,
            primaryPhone: r.primaryPhone,
            email: r.email || undefined,
            officerClass: r.officerClass,
            shepherdingGroup: r.shepherdingGroup || undefined,
            dateOfBirth: r.dateOfBirth || undefined,
            membershipStatus: 'Active',
            waterBaptised: false,
            holySpiritBaptised: false,
            isSuspended: false,
            isSchooling: false,
          },
          profile
        );
      }
      setBanner({
        type: 'success',
        message: `Imported ${validRows.length} validated member records into the database. ${importRows.length - validRows.length} invalid or duplicate rows were skipped.`,
      });
      setImportRows([]);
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
                        {m.photoUrl ? (
                          <img
                            src={m.photoUrl}
                            alt={m.fullName}
                            className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0 shadow-xs"
                          />
                        ) : (
                          <div
                            className={`w-11 h-11 rounded-lg border flex items-center justify-center text-xs font-bold shrink-0 ${avatarTone}`}
                          >
                            {initials}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100 truncate">
                            {m.fullName}
                          </h3>
                          <p className="text-xs font-mono text-slate-500 dark:text-slate-400 truncate">
                            {m.membershipNumber}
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
                            <button
                              type="button"
                              onClick={() => handleArchive(m)}
                              title="Archive Member"
                              className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/50 rounded-md transition-colors cursor-pointer"
                            >
                              <Archive className="w-4 h-4" />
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
                      <td className="py-3 px-4 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {m.membershipNumber}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2.5">
                          {m.photoUrl ? (
                            <img
                              src={m.photoUrl}
                              alt={m.fullName}
                              className="w-8 h-8 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                            />
                          ) : (
                            <div className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center text-[11px] font-bold shrink-0">
                              {initials}
                            </div>
                          )}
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
                              <button
                                type="button"
                                onClick={() => handleArchive(m)}
                                title="Archive Member"
                                className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-red-700 dark:hover:text-rose-400 hover:bg-red-50 dark:hover:bg-rose-950/50 rounded-md transition-colors cursor-pointer"
                              >
                                <Archive className="w-4 h-4" />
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
            ? `${viewingMember.membershipNumber} · ${viewingMember.officerClass} · ${viewingMember.membershipStatus}`
            : undefined
        }
        maxWidth="max-w-3xl"
      >
        {viewingMember && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-4 min-w-0">
                {viewingMember.photoUrl ? (
                  <img
                    src={viewingMember.photoUrl}
                    alt={viewingMember.fullName}
                    className="w-20 h-20 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shadow-xs shrink-0"
                  />
                ) : (
                  <div className="w-20 h-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 flex items-center justify-center text-xl font-bold shrink-0">
                    {`${(viewingMember.firstName || viewingMember.fullName || 'M')[0] ?? 'M'}${(viewingMember.surname || '')[0] ?? ''}`.toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <div className="text-base font-semibold text-slate-950 dark:text-slate-100 truncate">
                    {viewingMember.fullName}
                  </div>
                  <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                    {viewingMember.membershipNumber}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                    {viewingMember.officerClass} · {viewingMember.membershipStatus}
                  </div>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 no-print shrink-0">
                <button type="button" onClick={() => window.print()} className={secondaryBtnClass}>
                  <Printer className="w-4 h-4" />
                  Print Profile
                </button>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingMember;
                      setViewingMember(null);
                      openEdit(target);
                    }}
                    className={primaryBtnClass}
                  >
                    Edit Record
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3 text-sm">
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Gender &amp; DOB</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {viewingMember.gender} · {viewingMember.dateOfBirth || 'Not recorded'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Marital &amp; Education</span>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {viewingMember.maritalStatus || '—'} · {viewingMember.educationLevel || '—'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Primary Phone / Email</span>
                <span className="font-mono text-slate-900 dark:text-slate-100">{viewingMember.primaryPhone}</span>
                {viewingMember.email && (
                  <span className="text-slate-600 dark:text-slate-300 block text-xs">{viewingMember.email}</span>
                )}
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Address &amp; GPS</span>
                <span className="text-slate-900 dark:text-slate-100">
                  {[viewingMember.residentialAddress, viewingMember.suburb, viewingMember.gpsAddress]
                    .filter(Boolean)
                    .join(' · ') || '—'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Shepherding Group / Ministry</span>
                <span className="text-slate-900 dark:text-slate-100">
                  {viewingMember.shepherdingGroup || 'Unassigned'} ·{' '}
                  {viewingMember.ministry || 'General Assembly'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Emergency Contact</span>
                <span className="text-slate-900 dark:text-slate-100">
                  {viewingMember.emergencyContactName
                    ? `${viewingMember.emergencyContactName} (${viewingMember.emergencyContactRelationship || 'Contact'}) — ${viewingMember.emergencyContactPhone || ''}`
                    : 'Not recorded'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Water &amp; Holy Spirit Baptism</span>
                <span className="text-slate-900 dark:text-slate-100">
                  Water: {viewingMember.waterBaptised ? `Yes (${viewingMember.waterBaptismDate || 'date n/a'})` : 'No'} ·
                  Holy Spirit: {viewingMember.holySpiritBaptised ? 'Yes' : 'No'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 dark:text-slate-400 block">Contextual Flags</span>
                <span className="text-slate-900 dark:text-slate-100">
                  Suspended: {viewingMember.isSuspended ? 'Yes' : 'No'} · Schooling:{' '}
                  {viewingMember.isSchooling
                    ? `Yes (${viewingMember.schoolName || 'School'})`
                    : 'No'}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-950 dark:text-slate-100 mb-3">
                Lifecycle &amp; Status Change History
              </h3>
              {loadingHistory ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">Loading history...</p>
              ) : historyList.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No lifecycle changes logged yet.</p>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
                  {historyList.map((h) => (
                    <div key={h.id} className="py-2 flex items-start justify-between gap-4">
                      <div>
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{h.changeType}:</span>{' '}
                        <span className="text-slate-700 dark:text-slate-300">
                          {h.previousValue ? `${h.previousValue} → ` : ''}
                          {h.newValue}
                        </span>
                        {h.reason && <div className="text-slate-500 dark:text-slate-400 mt-0.5">{h.reason}</div>}
                      </div>
                      <div className="text-right text-slate-500 dark:text-slate-400 shrink-0">
                        <div>{h.effectiveDate}</div>
                        <div>{h.recordedByName || 'Officer'}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Validated Excel Import Modal */}
      <Modal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Excel / CSV Member Import"
        subtitle="Expected columns: First Name, Surname, Gender, Phone, Email, Officer Class, Shepherding Group, Date of Birth"
        maxWidth="max-w-3xl"
      >
        <div className="space-y-4">
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileUpload}
            className="block w-full text-sm text-slate-700 dark:text-slate-300 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border file:border-slate-300 dark:file:border-slate-700 file:text-xs file:font-medium file:bg-slate-50 dark:file:bg-slate-800 file:text-slate-800 dark:file:text-slate-100 hover:file:bg-slate-100 dark:hover:file:bg-slate-700"
          />

          {importRows.length > 0 && (
            <>
              <div className="text-xs text-slate-700 dark:text-slate-300 flex items-center gap-4">
                <span>
                  Total rows: <strong className="tabular-nums">{importRows.length}</strong>
                </span>
                <span className="text-emerald-700 dark:text-emerald-400">
                  Valid:{' '}
                  <strong className="tabular-nums">
                    {importRows.filter((r) => r.errors.length === 0).length}
                  </strong>
                </span>
                <span className="text-red-700 dark:text-rose-400">
                  Errors / Duplicates:{' '}
                  <strong className="tabular-nums">
                    {importRows.filter((r) => r.errors.length > 0).length}
                  </strong>
                </span>
              </div>

              <div className="max-h-64 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2 px-3">Row</th>
                      <th className="py-2 px-3">Name</th>
                      <th className="py-2 px-3">Phone</th>
                      <th className="py-2 px-3">Validation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-slate-800 dark:text-slate-200">
                    {importRows.map((r) => (
                      <tr key={r.rowIndex}>
                        <td className="py-2 px-3 font-mono">{r.rowIndex}</td>
                        <td className="py-2 px-3">
                          {r.firstName} {r.surname}
                        </td>
                        <td className="py-2 px-3 font-mono">{r.primaryPhone || '—'}</td>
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
                    importing || importRows.filter((r) => r.errors.length === 0).length === 0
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
    </div>
  );
}
