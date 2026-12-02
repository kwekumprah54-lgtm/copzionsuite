import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  ShieldCheck,
  LogOut,
  Clock,
  Lock,
  Landmark,
  Users,
  ClipboardCheck,
  Sun,
  Moon,
  Mail,
  KeyRound,
  Eye,
  EyeOff,
  LogIn,
  Ban,
  User,
  Building2,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { SYSTEM_LOGO_URL } from '../lib/constants';
import { MemberProfilePortal } from '../modules/MemberProfilePortal';
import { Banner, inputClass, primaryBtnClass, secondaryBtnClass } from './ui/Primitives';
import type { Gender } from '../types';

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    firebaseUser,
    profile,
    memberSession,
    loading,
    authError,
    clearAuthError,
    signInWithGoogle,
    signInWithEmail,
    signInAsMember,
    signOutMember,
    signOut,
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const prefersReduced = useReducedMotion();

  const [authTab, setAuthTab] = useState<'officer' | 'member'>('officer');

  // Officer credentials state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submittingEmail, setSubmittingEmail] = useState(false);

  // Member self-service state
  const [memberFullName, setMemberFullName] = useState('');
  const [memberGender, setMemberGender] = useState<Gender>('Male');
  const [memberAssemblyName, setMemberAssemblyName] = useState('');
  const [submittingMember, setSubmittingMember] = useState(false);

  const switchTab = (next: 'officer' | 'member') => {
    setAuthTab(next);
    clearAuthError();
  };

  const handleEmailSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingEmail(true);
    try {
      await signInWithEmail(email, password);
    } finally {
      setSubmittingEmail(false);
    }
  };

  const handleMemberSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmittingMember(true);
    try {
      await signInAsMember(memberFullName, memberGender, memberAssemblyName);
    } finally {
      setSubmittingMember(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#eef2f7] dark:bg-[#070d19] flex items-center justify-center p-6">
        <div className="surface-card px-8 py-7 text-center">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-[#0b1f44] via-blue-800 to-indigo-700 p-2 mx-auto mb-4 shadow-md ring-1 ring-blue-400/30 flex items-center justify-center">
            <img
              src={SYSTEM_LOGO_URL}
              alt="The Church of Pentecost logo"
              className="w-full h-full object-contain"
            />
          </div>
          <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="mt-4 text-sm text-slate-700 dark:text-slate-200 font-medium">
            Verifying credentials and assembly access...
          </p>
        </div>
      </div>
    );
  }

  // Strictly isolated Read-Only Member Profile Portal (NO Dashboard, NO Search, NO Add/Edit/Delete)
  if (!firebaseUser && memberSession) {
    return <MemberProfilePortal member={memberSession} onSignOut={signOutMember} />;
  }

  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#eef2f7] dark:bg-[#070d19] flex flex-col lg:flex-row relative">
        <button
          type="button"
          onClick={toggleTheme}
          aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
          className="fixed top-4 right-4 z-30 p-2.5 rounded-xl surface-glass border text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
        >
          {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-indigo-600" />}
        </button>

        {/* Left Brand Panel */}
        <div className="lg:w-[54%] bg-gradient-to-br from-[#091830] via-[#0e2650] to-[#071122] text-white p-10 lg:p-16 flex flex-col justify-between relative overflow-hidden">
          <div
            className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-blue-500/18 blur-3xl"
            aria-hidden="true"
          />
          <div
            className="pointer-events-none absolute -bottom-24 -left-24 w-80 h-80 rounded-full bg-emerald-500/12 blur-3xl"
            aria-hidden="true"
          />

          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="relative z-10"
          >
            <div className="inline-flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-blue-600/30 via-[#0e2650] to-indigo-800/50 p-1.5 flex items-center justify-center shadow-md ring-1 ring-white/25 backdrop-blur-md">
                <img
                  src={SYSTEM_LOGO_URL}
                  alt="The Church of Pentecost logo"
                  className="w-full h-full object-contain"
                />
              </div>
              <div>
                <div className="text-sm font-bold tracking-tight text-white">
                  COP Zion Ass. Management Suite
                </div>
                <div className="text-xs text-blue-200/80">
                  The Church of Pentecost — Zion Assembly
                </div>
              </div>
            </div>

            <div className="mt-14 max-w-xl">
              <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight">
                Centralized church administration, stewardship, and governance.
              </h1>
              <p className="mt-4 text-sm text-blue-100/80 leading-relaxed">
                Manage adult and children membership, three-month new convert follow-up, visitor care,
                water baptism registers, QR attendance, balanced double-entry accounting, monthly
                reports, tithes statements, bulk SMS, church assets, and role-governed user accounts.
              </p>
            </div>
          </motion.div>

          <div className="relative z-10 mt-12 grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              {
                icon: Users,
                iconClass: 'bg-blue-500/20 text-blue-300',
                title: 'Congregation & Care',
                desc: 'Members, officers, converts, visitors, children, and water baptism',
              },
              {
                icon: Landmark,
                iconClass: 'bg-emerald-500/20 text-emerald-300',
                title: 'Double-Entry Ledger',
                desc: 'Receipts, payment vouchers, cashbook, monthly & tithes statements',
              },
              {
                icon: ClipboardCheck,
                iconClass: 'bg-amber-500/20 text-amber-300',
                title: 'Audited Governance',
                desc: 'Officer role rules & read-only member self-service profile portal',
              },
            ].map((card, i) => {
              const Icon = card.icon;
              return (
                <motion.div
                  key={card.title}
                  initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: prefersReduced ? 0 : 0.08 + i * 0.05, ease: EASE_OUT }}
                  className="rounded-xl bg-white/8 border border-white/12 p-4 backdrop-blur-md"
                >
                  <div className={`w-8 h-8 rounded-lg flex items-center justify-center mb-3 ${card.iconClass}`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="text-xs font-semibold text-white">{card.title}</div>
                  <div className="mt-1 text-xs text-blue-200/75 leading-relaxed">{card.desc}</div>
                </motion.div>
              );
            })}
          </div>
        </div>

        {/* Right Sign-in Panel */}
        <div className="lg:w-[46%] flex items-center justify-center p-8 lg:p-14">
          <motion.div
            initial={prefersReduced ? false : { opacity: 0, scale: 0.98, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: 0.22, ease: EASE_OUT }}
            className="w-full max-w-md surface-card overflow-hidden"
          >
            <div className="h-1.5 w-full bg-gradient-to-r from-[#0b1f44] via-blue-600 to-emerald-500 dark:from-blue-500 dark:via-indigo-500 dark:to-emerald-400" />
            <div className="p-8">
              {/* Role Mode Switcher: Officer Sign In vs Member Sign In */}
              <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 mb-6">
                <button
                  type="button"
                  onClick={() => switchTab('officer')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    authTab === 'officer'
                      ? 'bg-white dark:bg-slate-800 text-blue-900 dark:text-sky-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Officer Sign In</span>
                </button>
                <button
                  type="button"
                  onClick={() => switchTab('member')}
                  className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    authTab === 'member'
                      ? 'bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Member Sign In</span>
                </button>
              </div>

              {authTab === 'officer' ? (
                <>
                  <div className="inline-flex items-center gap-2 text-blue-700 dark:text-sky-400 mb-2 text-xs font-semibold">
                    <Lock className="w-4 h-4" />
                    <span>Authorized Officer Access</span>
                  </div>
                  <h2 className="text-2xl font-bold text-slate-950 dark:text-slate-50">
                    Sign in to Zion Assembly
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Presiding Elder, Local Secretary, Financial Secretary, and System Administrator
                    sign in with assigned credentials or Google.
                  </p>

                  {authError && (
                    <div className="mt-5">
                      <Banner type="error" message={authError} />
                    </div>
                  )}

                  <form onSubmit={handleEmailSignIn} className="mt-6 space-y-4">
                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                        <Mail className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                        Email Address
                      </label>
                      <input
                        type="email"
                        required
                        autoComplete="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="officer@copzion.org"
                        className={inputClass}
                      />
                    </div>
                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        Password
                      </label>
                      <div className="relative">
                        <input
                          type={showPassword ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className={`${inputClass} pr-10`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submittingEmail}
                      className={`w-full py-2.5 ${primaryBtnClass}`}
                    >
                      <LogIn className="w-4 h-4" />
                      {submittingEmail ? 'Signing In...' : 'Sign In with Email & Password'}
                    </button>
                  </form>

                  <div className="my-5 flex items-center gap-3">
                    <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      or
                    </span>
                    <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                  </div>

                  <button
                    type="button"
                    onClick={signInWithGoogle}
                    className={`w-full py-2.5 ${secondaryBtnClass}`}
                  >
                    <ShieldCheck className="w-4 h-4 text-blue-600 dark:text-sky-400" />
                    Continue with Google Account
                  </button>

                  <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Protected by Firebase Authentication and default-deny Cloud Firestore Security Rules.
                    New non-administrator accounts require System Administrator activation.
                  </div>
                </>
              ) : (
                <>
                  <div className="inline-flex items-center gap-2 text-emerald-700 dark:text-emerald-400 mb-2 text-xs font-semibold">
                    <UserCheck className="w-4 h-4" />
                    <span>Member Profile Portal · Read-Only</span>
                  </div>
                  <h2 className="text-2xl font-bold text-slate-950 dark:text-slate-50">
                    View Your Member Profile
                  </h2>
                  <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    Registered church members can sign in with their Full Name, Gender, and Assembly
                    Name to view their personal membership profile.
                  </p>

                  {authError && (
                    <div className="mt-5">
                      <Banner type="error" message={authError} />
                    </div>
                  )}

                  <form onSubmit={handleMemberSignIn} className="mt-6 space-y-4">
                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                        <User className="w-3.5 h-3.5 text-blue-600 dark:text-sky-400" />
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        autoComplete="name"
                        value={memberFullName}
                        onChange={(e) => setMemberFullName(e.target.value)}
                        placeholder="e.g. Samuel Kwame Mensah"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                        <Users className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        Gender
                      </label>
                      <select
                        required
                        value={memberGender}
                        onChange={(e) => setMemberGender(e.target.value as Gender)}
                        className={inputClass}
                      >
                        <option value="Male">Male</option>
                        <option value="Female">Female</option>
                      </select>
                    </div>

                    <div>
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                        <Building2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                        Assembly Name
                      </label>
                      <input
                        type="text"
                        required
                        value={memberAssemblyName}
                        onChange={(e) => setMemberAssemblyName(e.target.value)}
                        placeholder="e.g. Zion Assembly or COP Zion Assembly"
                        className={inputClass}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={submittingMember}
                      className={`w-full py-2.5 ${primaryBtnClass}`}
                    >
                      <LogIn className="w-4 h-4" />
                      {submittingMember ? 'Verifying Profile...' : 'View My Profile'}
                    </button>
                  </form>

                  <div className="mt-6 pt-5 border-t border-slate-200/80 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Member access is strictly view-only for your own profile — no dashboard, no
                    directory search, and no add, edit, or delete permissions.
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </div>
      </div>
    );
  }

  if (!profile || !profile.active || profile.role === 'pending') {
    const isDeactivated = Boolean(profile && !profile.active && profile.role !== 'pending');
    return (
      <div className="min-h-screen bg-[#eef2f7] dark:bg-[#070d19] flex items-center justify-center p-6">
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="max-w-lg w-full surface-card overflow-hidden"
        >
          <div
            className={`h-1.5 w-full bg-gradient-to-r ${
              isDeactivated ? 'from-rose-500 to-red-600' : 'from-amber-500 to-orange-500'
            }`}
          />
          <div className="p-8">
            <div
              className={`flex items-center gap-3 mb-4 ${
                isDeactivated
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  isDeactivated
                    ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400'
                    : 'bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400'
                }`}
              >
                {isDeactivated ? <Ban className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
              </div>
              <h1 className="text-xl font-bold text-slate-950 dark:text-slate-50">
                {isDeactivated ? 'Account Currently Inactive' : 'Account Awaiting Role Approval'}
              </h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              {isDeactivated ? (
                <>
                  Your officer account (
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {firebaseUser.email}
                  </span>
                  ) is currently set to{' '}
                  <span className="font-semibold text-rose-700 dark:text-rose-400">Inactive</span>.
                  Please contact your System Administrator to reactivate your access.
                </>
              ) : (
                <>
                  Your account (
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {firebaseUser.email}
                  </span>
                  ) has been registered securely with{' '}
                  <span className="font-semibold text-amber-800 dark:text-amber-400">Pending</span>{' '}
                  status. Only an authorized System Administrator can activate your account and
                  assign your Position and access rules.
                </>
              )}
            </p>
            <div className="mt-6 flex items-center justify-between pt-5 border-t border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                UID: {firebaseUser.uid.slice(0, 14)}...
              </span>
              <button type="button" onClick={signOut} className={secondaryBtnClass}>
                <LogOut className="w-4 h-4" />
                Sign Out
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  return <>{children}</>;
}
