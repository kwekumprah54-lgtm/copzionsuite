import React, { useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import {
  Plus,
  QrCode,
  CheckCircle2,
  AlertTriangle,
  Award,
  Edit3,
  Lock,
  Calendar,
  Users,
  Clock,
  Expand,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useData } from '../context/DataContext';
import { hasPermission } from '../lib/permissions';
import { DEFAULT_SERVICE_CATEGORIES } from '../lib/constants';
import { formatShortMemberId, todayIsoDate } from '../lib/utils';
import {
  checkInMemberToSession,
  closeAttendanceSession,
  correctAttendanceRecord,
  createAttendanceSession,
} from '../services/supabaseService';
import {
  AnimatedProgressBar,
  Banner,
  DatePicker,
  EmptyState,
  inputClass,
  KpiTile,
  labelClass,
  Modal,
  PageHeader,
  primaryBtnClass,
  secondaryBtnClass,
  SectionCard,
  StaggerGrid,
  StaggerItem,
  StatusText,
} from '../components/ui/Primitives';
import { MemberPhotoLightbox } from '../components/members/MemberPhotoLightbox';
import type { AttendanceRecord, AttendanceSession, Member } from '../types';

function getMemberInitials(member: Member): string {
  const parts = [member.firstName, member.surname].filter(Boolean);
  if (parts.length > 0) {
    return parts
      .map((p) => p[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 2);
  }
  return (member.fullName || 'M').slice(0, 2).toUpperCase();
}

function MemberAvatarButton({
  member,
  onViewLarge,
  sizeClass = 'w-11 h-11',
}: {
  member: Member;
  onViewLarge: (member: Member) => void;
  sizeClass?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onViewLarge(member)}
      title={`View large photo for ${member.fullName}`}
      aria-label={`View large photo for ${member.fullName}`}
      className={`group relative ${sizeClass} rounded-xl overflow-hidden bg-gradient-to-br from-[#0e2a5c] to-blue-700 text-white font-bold text-xs flex items-center justify-center shrink-0 ring-1 ring-slate-200/90 dark:ring-slate-700 hover:ring-blue-500 dark:hover:ring-sky-400 transition-all cursor-zoom-in shadow-2xs`}
    >
      {member.photoUrl ? (
        <img
          src={member.photoUrl}
          alt={member.fullName}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-150"
        />
      ) : (
        <span>{getMemberInitials(member)}</span>
      )}
      <span className="absolute inset-0 bg-slate-950/45 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
        <Expand className="w-3.5 h-3.5" />
      </span>
    </button>
  );
}

export function AttendanceView() {
  const { profile, settings } = useAuth();
  const { attendanceSessions, attendanceRecords, members } = useData();

  const canManage = hasPermission(profile, 'attendance', 'create');
  const canCorrect = hasPermission(profile, 'members', 'edit');

  const categories = settings?.serviceCategories?.length
    ? settings.serviceCategories
    : DEFAULT_SERVICE_CATEGORIES;

  const [subTab, setSubTab] = useState<'sessions' | 'checkin' | 'top10' | 'absences'>('sessions');
  const [selectedSessionId, setSelectedSessionId] = useState<string>('');
  const [periodDays, setPeriodDays] = useState<number>(90);

  const [createOpen, setCreateOpen] = useState(false);
  const [qrModalSession, setQrModalSession] = useState<AttendanceSession | null>(null);
  const [photoPreviewMember, setPhotoPreviewMember] = useState<Member | null>(null);
  const [correcting, setCorrecting] = useState<AttendanceRecord | null>(null);
  const [correctionStatus, setCorrectionStatus] = useState<AttendanceRecord['status']>('Excused');
  const [correctionReason, setCorrectionReason] = useState('');

  const [qrTokenInput, setQrTokenInput] = useState('');
  const [qrMemberId, setQrMemberId] = useState('');
  const [memberSearch, setMemberSearch] = useState('');

  const [sessionForm, setSessionForm] = useState({
    title: 'Sunday Morning Worship Service',
    serviceCategory: categories[0],
    sessionDate: todayIsoDate(),
    startTime: '07:30',
  });

  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null);

  const sortedSessions = useMemo(
    () =>
      [...attendanceSessions].sort((a, b) =>
        `${b.sessionDate}_${b.startTime || ''}`.localeCompare(`${a.sessionDate}_${a.startTime || ''}`)
      ),
    [attendanceSessions]
  );

  const activeSession =
    sortedSessions.find((s) => s.id === selectedSessionId) || sortedSessions[0] || null;

  const activeMembers = useMemo(
    () =>
      members
        .filter((m) => !m.archived && m.membershipStatus === 'Active')
        .sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [members]
  );

  const selectedQrMember = useMemo(
    () => activeMembers.find((m) => m.id === qrMemberId) || null,
    [activeMembers, qrMemberId]
  );

  const sessionRecords = useMemo(
    () =>
      activeSession
        ? attendanceRecords.filter((r) => r.sessionId === activeSession.id)
        : [],
    [attendanceRecords, activeSession]
  );

  const checkedInMemberIds = useMemo(
    () => new Set(sessionRecords.map((r) => r.memberId)),
    [sessionRecords]
  );

  // Top 10 Consistent Attendees ranked by Attendance Percentage (not raw totals alone)
  const top10Analytics = useMemo(() => {
    const cutoff =
      periodDays > 0
        ? new Date(Date.now() - periodDays * 86400000).toISOString().slice(0, 10)
        : '';
    const periodSessions = sortedSessions.filter((s) => !cutoff || s.sessionDate >= cutoff);
    const totalPeriodSessions = periodSessions.length;
    if (totalPeriodSessions === 0) return { totalPeriodSessions: 0, rows: [] };

    const periodSessionIds = new Set(periodSessions.map((s) => s.id));
    const uniqueAttendedByMember: Record<string, Set<string>> = {};

    attendanceRecords.forEach((r) => {
      if (!periodSessionIds.has(r.sessionId)) return;
      if (r.status !== 'Present' && r.status !== 'Late') return;
      if (!uniqueAttendedByMember[r.memberId]) {
        uniqueAttendedByMember[r.memberId] = new Set();
      }
      uniqueAttendedByMember[r.memberId].add(r.sessionId);
    });

    const rows = activeMembers
      .map((m) => {
        const attended = uniqueAttendedByMember[m.id]?.size ?? 0;
        const pct = (attended / totalPeriodSessions) * 100;
        return {
          member: m,
          attended,
          totalSessions: totalPeriodSessions,
          percentage: Number(pct.toFixed(1)),
        };
      })
      .filter((r) => r.attended > 0)
      .sort((a, b) => {
        // Primary: attendance percentage; Tie-breaker 1: total attended; Tie-breaker 2: name
        if (b.percentage !== a.percentage) return b.percentage - a.percentage;
        if (b.attended !== a.attended) return b.attended - a.attended;
        return a.member.fullName.localeCompare(b.member.fullName);
      })
      .slice(0, 10);

    return { totalPeriodSessions, rows };
  }, [sortedSessions, attendanceRecords, activeMembers, periodDays]);

  // Absence Alerts: Active members absent from the last 2 consecutive recorded sessions
  const absenceAlerts = useMemo(() => {
    const recentTwo = sortedSessions.slice(0, 2);
    if (recentTwo.length < 2) return [];
    const recentIds = new Set(recentTwo.map((s) => s.id));
    const attendedRecent = new Set(
      attendanceRecords
        .filter((r) => recentIds.has(r.sessionId) && (r.status === 'Present' || r.status === 'Late'))
        .map((r) => r.memberId)
    );
    return activeMembers.filter((m) => !attendedRecent.has(m.id));
  }, [sortedSessions, attendanceRecords, activeMembers]);

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setSaving(true);
    setBanner(null);
    try {
      const id = await createAttendanceSession(sessionForm, profile);
      setSelectedSessionId(id);
      setCreateOpen(false);
      setSubTab('checkin');
      setBanner({ type: 'success', message: `Opened attendance session "${sessionForm.title}".` });
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Unable to create session.' });
    } finally {
      setSaving(false);
    }
  };

  const handleManualCheckIn = async (memberId: string) => {
    if (!profile || !activeSession) return;
    const member = members.find((m) => m.id === memberId);
    if (!member) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await checkInMemberToSession({
        session: activeSession,
        member,
        method: 'Manual',
        actor: profile,
      });
      if (res.duplicate) {
        setBanner({ type: 'info', message: `${member.fullName} is already checked in for this session.` });
      } else {
        setBanner({
          type: 'success',
          message: `Checked in ${member.fullName} (${formatShortMemberId(member.membershipNumber)}).`,
        });
      }
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Check-in failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleQrCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !activeSession) return;
    const member = members.find((m) => m.id === qrMemberId);
    if (!member) {
      setBanner({ type: 'error', message: 'Select a member to verify QR check-in.' });
      return;
    }
    setSaving(true);
    setBanner(null);
    try {
      const res = await checkInMemberToSession({
        session: activeSession,
        member,
        method: 'QR',
        providedQrToken: qrTokenInput,
        actor: profile,
      });
      if (res.duplicate) {
        setBanner({ type: 'info', message: `Duplicate blocked: ${member.fullName} already checked in.` });
      } else {
        setBanner({ type: 'success', message: `QR Check-in verified for ${member.fullName}.` });
        setQrMemberId('');
      }
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'QR verification failed.' });
    } finally {
      setSaving(false);
    }
  };

  const handleCorrectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile || !correcting) return;
    setSaving(true);
    setBanner(null);
    try {
      await correctAttendanceRecord(correcting, correctionStatus, correctionReason, profile);
      setBanner({
        type: 'success',
        message: `Audited attendance correction saved for ${correcting.memberName}.`,
      });
      setCorrecting(null);
      setCorrectionReason('');
    } catch (err) {
      setBanner({ type: 'error', message: err instanceof Error ? err.message : 'Correction failed.' });
    } finally {
      setSaving(false);
    }
  };

  const filteredCheckInMembers = activeMembers.filter((m) => {
    if (!memberSearch.trim()) return true;
    const q = memberSearch.toLowerCase();
    return (
      m.fullName.toLowerCase().includes(q) ||
      m.membershipNumber.toLowerCase().includes(q) ||
      formatShortMemberId(m.membershipNumber).toLowerCase().includes(q) ||
      m.primaryPhone.includes(q)
    );
  });

  return (
    <div className="space-y-6">
      <PageHeader
        accent="cobalt"
        icon={<QrCode className="w-5 h-5" />}
        title="Attendance Tracking"
        description="Service sessions, opaque time-scoped QR check-in, duplicate-safe manual check-in, absence alerts, and top-ten consistency recognition."
        actions={
          canManage ? (
            <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              New Service Session
            </button>
          ) : undefined
        }
      />

      {banner && <Banner type={banner.type} message={banner.message} onDismiss={() => setBanner(null)} />}

      <StaggerGrid className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StaggerItem>
          <KpiTile
            label="Total Service Sessions"
            value={attendanceSessions.length}
            tone="primary"
            icon={<Calendar className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Open Sessions"
            value={attendanceSessions.filter((s) => s.status === 'Open').length}
            tone="positive"
            icon={<Clock className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Total Check-ins Logged"
            value={attendanceRecords.length}
            tone="violet"
            icon={<Users className="w-4 h-4" />}
          />
        </StaggerItem>
        <StaggerItem>
          <KpiTile
            label="Consecutive Absence Alerts"
            value={absenceAlerts.length}
            subtext="Missed last 2 recorded sessions"
            tone={absenceAlerts.length > 0 ? 'warning' : 'default'}
            icon={<AlertTriangle className="w-4 h-4" />}
          />
        </StaggerItem>
      </StaggerGrid>

      {/* Sub-navigation */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-white/90 dark:bg-[#111c33]/90 backdrop-blur-md border border-slate-200/90 dark:border-slate-800/90 rounded-xl shadow-2xs w-fit">
        {(
          [
            { k: 'sessions', label: 'Service Sessions' },
            { k: 'checkin', label: 'Live Check-In & QR' },
            { k: 'top10', label: 'Top 10 Consistent Attendees' },
            { k: 'absences', label: `Absence Alerts (${absenceAlerts.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setSubTab(t.k)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              subTab === t.k
                ? 'bg-blue-700 dark:bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800/70'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'sessions' && (
        sortedSessions.length === 0 ? (
          <EmptyState
            title="No attendance sessions yet"
            description="Open a Sunday service, midweek meeting, or special programme session to start tracking check-ins."
          />
        ) : (
          <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {sortedSessions.map((s) => (
              <StaggerItem key={s.id} className="surface-card surface-card-hover overflow-hidden flex flex-col justify-between">
                <div>
                  <div
                    className={`h-1 w-full bg-gradient-to-r ${
                      s.status === 'Open' ? 'from-emerald-600 to-teal-500' : 'from-slate-500 to-slate-400'
                    }`}
                  />
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="font-mono text-xs text-blue-700 dark:text-blue-300 font-semibold tabular-nums">
                          {s.sessionDate} {s.startTime || ''}
                        </div>
                        <h3 className="mt-1 text-base font-bold text-slate-950 dark:text-slate-100 truncate">{s.title}</h3>
                        <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{s.serviceCategory}</div>
                      </div>
                      <StatusText label={s.status} tone={s.status === 'Open' ? 'positive' : 'neutral'} />
                    </div>
                    <div className="mt-4 pt-3.5 border-t border-slate-100 dark:border-slate-800/80 flex items-baseline justify-between">
                      <span className="text-xs text-slate-500 dark:text-slate-400">Checked-in Present</span>
                      <span className="text-2xl font-bold font-mono tabular-nums text-blue-900 dark:text-blue-200">
                        {s.presentCount}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="px-5 py-3 bg-slate-50/80 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedSessionId(s.id);
                      setSubTab('checkin');
                    }}
                    className="text-xs font-semibold text-blue-800 dark:text-blue-300 hover:underline cursor-pointer"
                  >
                    Manage Roster
                  </button>
                  <div className="flex items-center gap-3">
                    {s.status === 'Open' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setQrModalSession(s)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:text-indigo-950 dark:hover:text-indigo-200 cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          QR
                        </button>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => profile && void closeAttendanceSession(s, profile)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700 dark:text-rose-400 hover:underline cursor-pointer"
                          >
                            <Lock className="w-3.5 h-3.5" />
                            Close
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </StaggerItem>
            ))}
          </StaggerGrid>
        )
      )}

      {subTab === 'checkin' && (
        !activeSession ? (
          <EmptyState
            title="Select or create a session"
            description="Create a service session first to perform manual or QR token check-ins."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <SectionCard
              title="Live Attendance Roster"
              subtitle="Manual check-in and audited status corrections"
              accent="cobalt"
              className="lg:col-span-2"
              action={
                <button
                  type="button"
                  onClick={() => setQrModalSession(activeSession)}
                  className={secondaryBtnClass}
                >
                  <QrCode className="w-4 h-4 text-indigo-700 dark:text-indigo-300" />
                  Show Session QR
                </button>
              }
            >
              <div className="space-y-4">
                <select
                  value={activeSession.id}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className={`${inputClass} font-semibold`}
                >
                  {sortedSessions.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.sessionDate} — {s.title} ({s.status})
                    </option>
                  ))}
                </select>

                <input
                  type="search"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Search member to check in..."
                  className={inputClass}
                />

                <div className="divide-y divide-slate-100 dark:divide-slate-800/80 max-h-[28rem] overflow-y-auto">
                  {filteredCheckInMembers.map((m) => {
                    const rec = sessionRecords.find((r) => r.memberId === m.id);
                    const isChecked = checkedInMemberIds.has(m.id);
                    return (
                      <div key={m.id} className="py-3 flex items-center justify-between gap-3 text-sm">
                        <div className="flex items-center gap-3 min-w-0">
                          <MemberAvatarButton member={m} onViewLarge={setPhotoPreviewMember} />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-950 dark:text-slate-100 truncate">
                              {m.fullName}
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              <span className="font-mono text-blue-800 dark:text-blue-300">
                                {formatShortMemberId(m.membershipNumber)}
                              </span>{' '}
                              · {m.officerClass}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPhotoPreviewMember(m)}
                            title={`View large photo for ${m.fullName}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                          >
                            <Expand className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                            <span className="hidden sm:inline">View Large</span>
                          </button>
                          {isChecked && rec ? (
                            <>
                              <StatusText label={`${rec.status} (${rec.checkInMethod})`} tone="positive" />
                              {canCorrect && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCorrecting(rec);
                                    setCorrectionStatus(rec.status);
                                    setCorrectionReason('');
                                  }}
                                  title="Audited Correction"
                                  className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-blue-800 dark:hover:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/60 rounded-lg cursor-pointer transition-colors"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </>
                          ) : (
                            canManage &&
                            activeSession.status === 'Open' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => handleManualCheckIn(m.id)}
                                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-[#0e2a5c] to-blue-700 dark:from-blue-600 dark:to-indigo-600 hover:brightness-110 active:scale-[0.98] rounded-lg shadow-2xs transition-all whitespace-nowrap cursor-pointer"
                              >
                                Check In
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </SectionCard>

            {/* Opaque QR Token Verification Panel */}
            <SectionCard
              title="QR Token Verification"
              subtitle="Zero-PII time-scoped check-in"
              accent="violet"
              className="h-fit"
            >
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-4">
                Validate an opaque time-scoped session QR token without exposing member personal data.
                Duplicate check-ins for the same member and session are automatically rejected.
              </p>
              <form onSubmit={handleQrCheckIn} className="space-y-3">
                <div>
                  <label className={labelClass}>Opaque QR Session Token</label>
                  <input
                    required
                    value={qrTokenInput}
                    onChange={(e) => setQrTokenInput(e.target.value)}
                    placeholder="ZION-..."
                    className={`${inputClass} font-mono text-xs`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Member</label>
                  <select
                    required
                    value={qrMemberId}
                    onChange={(e) => setQrMemberId(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Select member...</option>
                    {activeMembers.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.fullName} ({formatShortMemberId(m.membershipNumber)})
                      </option>
                    ))}
                  </select>
                </div>
                {selectedQrMember && (
                  <div className="p-2.5 rounded-xl border border-slate-200/80 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-900/60 flex items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <MemberAvatarButton
                        member={selectedQrMember}
                        onViewLarge={setPhotoPreviewMember}
                        sizeClass="w-10 h-10"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-slate-950 dark:text-slate-100 truncate">
                          {selectedQrMember.fullName}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {formatShortMemberId(selectedQrMember.membershipNumber)} ·{' '}
                          {selectedQrMember.officerClass}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPhotoPreviewMember(selectedQrMember)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-blue-700 dark:text-sky-300 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Expand className="w-3 h-3" />
                      View Large
                    </button>
                  </div>
                )}
                <button
                  type="submit"
                  disabled={saving || activeSession.status !== 'Open'}
                  className={`w-full ${primaryBtnClass}`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Verify &amp; Record QR Check-In
                </button>
              </form>
            </SectionCard>
          </div>
        )
      )}

      {subTab === 'top10' && (
        <SectionCard
          title="Top 10 Most Consistent Attendees"
          subtitle="Ranked by attendance percentage (unique valid sessions attended ÷ total period sessions)"
          accent="emerald"
          action={
            <select
              value={periodDays}
              onChange={(e) => setPeriodDays(Number(e.target.value))}
              className="px-3 py-1.5 text-xs font-medium bg-white dark:bg-[#0e172a] border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 rounded-lg"
            >
              <option value={30}>Last 30 Days</option>
              <option value={90}>Last 90 Days</option>
              <option value={365}>Last 12 Months</option>
              <option value={0}>All Recorded Sessions</option>
            </select>
          }
        >
          {top10Analytics.rows.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-6">
              Record attendance across service sessions to compute top-ten consistency rankings.
            </p>
          ) : (
            <StaggerGrid className="space-y-3">
              {top10Analytics.rows.map((r, i) => (
                <StaggerItem
                  key={r.member.id}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl font-mono text-xs font-bold flex items-center justify-center shrink-0 ${
                        i === 0
                          ? 'bg-amber-500 text-white'
                          : i === 1
                            ? 'bg-blue-700 dark:bg-blue-600 text-white'
                            : i === 2
                              ? 'bg-teal-600 text-white'
                              : 'bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      #{i + 1}
                    </div>
                    <MemberAvatarButton
                      member={r.member}
                      onViewLarge={setPhotoPreviewMember}
                      sizeClass="w-10 h-10"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-950 dark:text-slate-100 truncate">{r.member.fullName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        <span className="font-mono">{formatShortMemberId(r.member.membershipNumber)}</span> ·{' '}
                        {r.member.officerClass} · {r.member.shepherdingGroup || '—'}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPhotoPreviewMember(r.member)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Expand className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                      <span>View Large</span>
                    </button>
                    <div className="text-right">
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Sessions</div>
                      <div className="font-mono text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {r.attended} / {r.totalSessions}
                      </div>
                    </div>
                    <div className="w-24">
                      <div className="flex items-center justify-between text-xs font-mono font-bold text-emerald-700 dark:text-emerald-400 mb-1">
                        <Award className="w-3.5 h-3.5" />
                        <span className="tabular-nums">{r.percentage}%</span>
                      </div>
                      <AnimatedProgressBar
                        percent={r.percentage}
                        barClass="bg-gradient-to-r from-emerald-500 to-teal-400"
                      />
                    </div>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGrid>
          )}
        </SectionCard>
      )}

      {subTab === 'absences' && (
        <SectionCard
          title="Automatic Consecutive Absence Alerts"
          subtitle="Active members with no recorded attendance across the two most recent service sessions"
          accent="amber"
        >
          {absenceAlerts.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
              {sortedSessions.length < 2
                ? 'At least two recorded service sessions are required to trigger consecutive absence alerts.'
                : 'All active members attended at least one of the two most recent sessions.'}
            </p>
          ) : (
            <StaggerGrid className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {absenceAlerts.map((m) => (
                <StaggerItem
                  key={m.id}
                  className="rounded-xl border border-amber-200/80 dark:border-amber-500/30 bg-amber-50/40 dark:bg-amber-950/25 px-4 py-3 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <MemberAvatarButton
                      member={m}
                      onViewLarge={setPhotoPreviewMember}
                      sizeClass="w-10 h-10"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-950 dark:text-slate-100 truncate">{m.fullName}</div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {m.shepherdingGroup || 'Unassigned'} · {m.officerClass}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPhotoPreviewMember(m)}
                      title={`View large photo for ${m.fullName}`}
                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-700/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <Expand className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                      <span className="hidden sm:inline">View Large</span>
                    </button>
                    <span className="font-mono text-xs font-semibold text-amber-900 dark:text-amber-300 tabular-nums">
                      {m.primaryPhone}
                    </span>
                  </div>
                </StaggerItem>
              ))}
            </StaggerGrid>
          )}
        </SectionCard>
      )}

      {/* Create Session Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Open Service Attendance Session">
        <form onSubmit={handleCreateSession} className="space-y-4">
          <div>
            <label className={labelClass}>Session Title *</label>
            <input
              required
              value={sessionForm.title}
              onChange={(e) => setSessionForm({ ...sessionForm, title: e.target.value })}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Service Category</label>
              <select
                value={sessionForm.serviceCategory}
                onChange={(e) => setSessionForm({ ...sessionForm, serviceCategory: e.target.value })}
                className={inputClass}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Session Date *</label>
              <DatePicker
                required
                value={sessionForm.sessionDate}
                onChange={(val) => setSessionForm({ ...sessionForm, sessionDate: val })}
                placeholder="Select session date"
              />
            </div>
            <div>
              <label className={labelClass}>Start Time</label>
              <input
                type="time"
                value={sessionForm.startTime}
                onChange={(e) => setSessionForm({ ...sessionForm, startTime: e.target.value })}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              {saving ? 'Creating...' : 'Open Session & Generate QR'}
            </button>
          </div>
        </form>
      </Modal>

      {/* QR Code Modal */}
      <Modal
        open={Boolean(qrModalSession)}
        onClose={() => setQrModalSession(null)}
        title={qrModalSession ? `Check-In QR — ${qrModalSession.title}` : ''}
        subtitle="Encodes opaque time-scoped session token only (no personal data exposed)."
      >
        {qrModalSession && (
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="p-5 bg-white border border-slate-200 rounded-xl shadow-sm">
              <QRCodeSVG value={qrModalSession.qrToken} size={220} level="M" />
            </div>
            <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 bg-slate-100 dark:bg-slate-800/90 border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 rounded-lg">
              {qrModalSession.qrToken}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Expires: {new Date(qrModalSession.qrExpiresAt).toLocaleString()}
            </div>
          </div>
        )}
      </Modal>

      {/* Audited Attendance Correction Modal */}
      <Modal
        open={Boolean(correcting)}
        onClose={() => setCorrecting(null)}
        title="Audited Attendance Correction"
        subtitle={correcting ? `${correcting.memberName} (Current: ${correcting.status})` : undefined}
      >
        <form onSubmit={handleCorrectSubmit} className="space-y-4">
          <div>
            <label className={labelClass}>Corrected Status</label>
            <select
              value={correctionStatus}
              onChange={(e) => setCorrectionStatus(e.target.value as AttendanceRecord['status'])}
              className={inputClass}
            >
              <option value="Present">Present</option>
              <option value="Late">Late</option>
              <option value="Excused">Excused</option>
              <option value="Absent">Absent</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Mandatory Correction Reason *</label>
            <textarea
              required
              minLength={3}
              rows={2}
              value={correctionReason}
              onChange={(e) => setCorrectionReason(e.target.value)}
              placeholder="Explain why this attendance entry is being corrected..."
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
            <button type="button" onClick={() => setCorrecting(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={saving} className={primaryBtnClass}>
              Save Audited Correction
            </button>
          </div>
        </form>
      </Modal>

      <MemberPhotoLightbox
        open={Boolean(photoPreviewMember)}
        onClose={() => setPhotoPreviewMember(null)}
        photoUrl={photoPreviewMember?.photoUrl}
        fullName={photoPreviewMember?.fullName || ''}
        initials={photoPreviewMember ? getMemberInitials(photoPreviewMember) : 'M'}
        dateOfBirth={photoPreviewMember?.dateOfBirth}
        memberId={photoPreviewMember?.membershipNumber}
      />
    </div>
  );
}
