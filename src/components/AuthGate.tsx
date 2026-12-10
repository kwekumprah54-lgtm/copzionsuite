import React, { Suspense, lazy, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  ShieldCheck,
  LogOut,
  Clock,
  Lock,
  Users,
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
  UserPlus,
  Database,
  ShieldAlert,
  RefreshCw,
  Copy,
  Check,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { BOOTSTRAPPED_ADMIN_EMAIL, SYSTEM_LOGO_URL } from '../lib/constants';
import { isSupabaseConfigured } from '../lib/supabase';
import { Banner, inputClass, primaryBtnClass, secondaryBtnClass } from './ui/Primitives';
import { BrandLogoLoader } from './GlobalSaveOverlay';
import type { Gender } from '../types';

const MemberProfilePortal = lazy(() =>
  import('../modules/MemberProfilePortal').then((m) => ({ default: m.MemberProfilePortal }))
);

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

function CenteredAnimatedCrest({
  size = 'lg',
  prefersReduced,
}: {
  size?: 'lg' | 'md';
  prefersReduced: boolean | null;
}) {
  const isLarge = size === 'lg';
  const outerDim = isLarge ? 'w-28 h-28' : 'w-20 h-20';
  const innerDim = isLarge ? 'w-20 h-20' : 'w-14 h-14';
  const ringInset = isLarge ? '-inset-2' : '-inset-1.5';

  return (
    <motion.div
      initial={prefersReduced ? false : { opacity: 0, scale: 0.86, y: -10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ duration: 0.45, ease: EASE_OUT }}
      className={`relative mx-auto flex items-center justify-center ${outerDim}`}
    >
      {/* Subtle ambient breathing glow (compositor-only opacity + scale) */}
      <motion.div
        aria-hidden="true"
        animate={
          prefersReduced
            ? undefined
            : {
                scale: [1, 1.08, 1],
                opacity: [0.35, 0.65, 0.35],
              }
        }
        transition={{
          duration: 4.2,
          repeat: Infinity,
          ease: 'easeInOut',
        }}
        className="pointer-events-none absolute inset-1 rounded-full bg-gradient-to-tr from-blue-600/35 via-indigo-500/25 to-amber-400/30 blur-xl"
      />

      {/* Outer slow-rotating architectural hairline ring */}
      <motion.div
        aria-hidden="true"
        animate={prefersReduced ? undefined : { rotate: 360 }}
        transition={{
          duration: 32,
          repeat: Infinity,
          ease: 'linear',
        }}
        className={`pointer-events-none absolute ${ringInset} rounded-full border border-dashed border-blue-500/35 dark:border-sky-400/30`}
      />

      {/* Counter-rotating accent arc */}
      <motion.div
        aria-hidden="true"
        animate={prefersReduced ? undefined : { rotate: -360 }}
        transition={{
          duration: 20,
          repeat: Infinity,
          ease: 'linear',
        }}
        className="pointer-events-none absolute inset-0 rounded-full border-2 border-transparent border-t-blue-600/70 border-r-indigo-500/30 dark:border-t-sky-400/80 dark:border-r-blue-400/30"
      />

      {/* Elevated circular emblem housing the official COP logo */}
      <motion.div
        whileHover={prefersReduced ? undefined : { scale: 1.04 }}
        transition={{ duration: 0.2, ease: EASE_OUT }}
        className={`relative z-10 ${innerDim} rounded-2xl bg-gradient-to-br from-[#081a38] via-[#102c5c] to-[#193d7a] p-2.5 shadow-lg ring-1 ring-white/25 dark:ring-sky-300/25 flex items-center justify-center`}
      >
        <img
          src={SYSTEM_LOGO_URL}
          alt="The Church of Pentecost logo"
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain drop-shadow-sm"
        />
      </motion.div>
    </motion.div>
  );
}

function AuthBackdrop({
  isDark,
  toggleTheme,
  children,
}: {
  isDark: boolean;
  toggleTheme: () => void;
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen relative flex flex-col items-center justify-center px-4 py-10 sm:px-6 lg:px-8 overflow-hidden bg-gradient-to-b from-[#f3f6fb] via-[#e8eff8] to-[#f6f8fc] dark:from-[#060b16] dark:via-[#0b152a] dark:to-[#070d19] transition-colors duration-200">
      {/* Subtle architectural grid backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.45] dark:opacity-[0.18]"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(100, 116, 139, 0.22) 1px, transparent 0)',
          backgroundSize: '28px 28px',
        }}
      />

      {/* Measured ambient light pools */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-40 left-1/2 -translate-x-1/2 w-[780px] h-[420px] rounded-full bg-blue-500/12 dark:bg-blue-500/16 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-44 left-1/2 -translate-x-1/2 w-[640px] h-[340px] rounded-full bg-indigo-500/10 dark:bg-emerald-500/10 blur-3xl"
      />

      <button
        type="button"
        onClick={toggleTheme}
        aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
        className="fixed top-4 right-4 z-30 p-2.5 rounded-xl surface-glass border text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
      >
        {isDark ? (
          <Sun className="w-4 h-4 text-amber-400" />
        ) : (
          <Moon className="w-4 h-4 text-indigo-600" />
        )}
      </button>

      <div className="relative z-10 w-full max-w-[460px] flex flex-col items-center">
        {children}
      </div>
    </div>
  );
}

export function AuthGate({ children }: { children: React.ReactNode }) {
  const {
    authUser,
    profile,
    memberSession,
    adminAuthStatus,
    loading,
    authError,
    authNotice,
    unconfirmedEmail,
    verificationIssue,
    isPasswordRecovery,
    clearAuthError,
    retryProfileSync,
    setupServerAdmin,
    signInServerAdmin,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resendConfirmationEmail,
    verifyEmailOtp,
    sendPasswordReset,
    completePasswordRecovery,
    signInAsMember,
    signOutMember,
    signOut,
  } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const prefersReduced = useReducedMotion();

  const [authTab, setAuthTab] = useState<'officer' | 'member'>('officer');
  const [officerMode, setOfficerMode] = useState<'signin' | 'signup' | 'reset'>('signin');

  // Officer / Administrator credentials state
  const [fullName, setFullName] = useState('System Administrator');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [submittingEmail, setSubmittingEmail] = useState(false);

  // Email verification recovery & password recovery state
  const [otpCode, setOtpCode] = useState('');
  const [resendingEmail, setResendingEmail] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [copiedOrigin, setCopiedOrigin] = useState(false);
  const [newRecoveryPassword, setNewRecoveryPassword] = useState('');
  const [confirmRecoveryPassword, setConfirmRecoveryPassword] = useState('');
  const [savingRecovery, setSavingRecovery] = useState(false);

  // Member self-service state
  const [memberFullName, setMemberFullName] = useState('');
  const [memberGender, setMemberGender] = useState<Gender>('Male');
  const [memberAssemblyName, setMemberAssemblyName] = useState('');
  const [submittingMember, setSubmittingMember] = useState(false);

  const hasServerAdminBackend = !isSupabaseConfigured && adminAuthStatus !== null;
  const isFirstRunAdminSetup = !isSupabaseConfigured && adminAuthStatus?.mode === 'unclaimed';
  const isServerAdminLogin = !isSupabaseConfigured && !isFirstRunAdminSetup && hasServerAdminBackend;

  // Pre-fill the designated System Administrator email when using server Admin credentials
  useEffect(() => {
    if (!isSupabaseConfigured && !email) {
      setEmail(adminAuthStatus?.adminEmail || BOOTSTRAPPED_ADMIN_EMAIL);
    }
  }, [adminAuthStatus?.adminEmail, email]);

  const switchTab = (next: 'officer' | 'member') => {
    setAuthTab(next);
    setLocalError(null);
    clearAuthError();
  };

  const switchOfficerMode = (next: 'signin' | 'signup' | 'reset') => {
    setOfficerMode(next);
    setLocalError(null);
    clearAuthError();
  };

  const handleOfficerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    if (isFirstRunAdminSetup) {
      if (password.length < 8) {
        setLocalError('Administrator password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Password and Confirm Password do not match.');
        return;
      }
      setSubmittingEmail(true);
      try {
        await setupServerAdmin(fullName, email, password);
      } finally {
        setSubmittingEmail(false);
      }
      return;
    }

    if (isServerAdminLogin) {
      setSubmittingEmail(true);
      try {
        await signInServerAdmin(email, password);
      } finally {
        setSubmittingEmail(false);
      }
      return;
    }

    if (officerMode === 'signup') {
      if (password !== confirmPassword) {
        setLocalError('Password and Confirm Password do not match.');
        return;
      }
      setSubmittingEmail(true);
      try {
        await signUpWithEmail(fullName, email, password);
      } finally {
        setSubmittingEmail(false);
      }
      return;
    }

    if (officerMode === 'reset') {
      setSubmittingEmail(true);
      try {
        await sendPasswordReset(email);
      } finally {
        setSubmittingEmail(false);
      }
      return;
    }

    setSubmittingEmail(true);
    try {
      await signInWithEmail(email, password);
    } finally {
      setSubmittingEmail(false);
    }
  };

  const handleMemberSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSubmittingMember(true);
    try {
      await signInAsMember(memberFullName, memberGender, memberAssemblyName);
    } finally {
      setSubmittingMember(false);
    }
  };

  const handleResendConfirmation = async () => {
    setLocalError(null);
    const targetEmail = (email || unconfirmedEmail || BOOTSTRAPPED_ADMIN_EMAIL).trim();
    setResendingEmail(true);
    try {
      await resendConfirmationEmail(targetEmail);
    } finally {
      setResendingEmail(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const targetEmail = (email || unconfirmedEmail || BOOTSTRAPPED_ADMIN_EMAIL).trim();
    setVerifyingOtp(true);
    try {
      await verifyEmailOtp(targetEmail, otpCode);
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleCopyOrigin = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedOrigin(true);
      setTimeout(() => setCopiedOrigin(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  const handleCompleteRecovery = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (newRecoveryPassword.length < 8) {
      setLocalError('New password must be at least 8 characters long.');
      return;
    }
    if (newRecoveryPassword !== confirmRecoveryPassword) {
      setLocalError('New Password and Confirm Password do not match.');
      return;
    }
    setSavingRecovery(true);
    try {
      await completePasswordRecovery(newRecoveryPassword);
      setNewRecoveryPassword('');
      setConfirmRecoveryPassword('');
    } finally {
      setSavingRecovery(false);
    }
  };

  if (loading) {
    return (
      <AuthBackdrop isDark={isDark} toggleTheme={toggleTheme}>
        <div className="surface-card w-full px-8 py-9 text-center">
          <BrandLogoLoader
            size="lg"
            label="Verifying Assembly Access..."
            subtitle="Checking credentials & COP Zion workspace"
          />
        </div>
      </AuthBackdrop>
    );
  }

  // Strictly isolated Read-Only Member Profile Portal (NO Dashboard, NO Search, NO Add/Edit/Delete)
  if (!authUser && memberSession) {
    return (
      <Suspense
        fallback={
          <AuthBackdrop isDark={isDark} toggleTheme={toggleTheme}>
            <div className="surface-card w-full px-8 py-9 text-center">
              <BrandLogoLoader size="lg" label="Loading Member Portal..." />
            </div>
          </AuthBackdrop>
        }
      >
        <MemberProfilePortal member={memberSession} onSignOut={signOutMember} />
      </Suspense>
    );
  }

  // Handle password reset recovery link session
  if (authUser && isPasswordRecovery) {
    const recoveryError = localError || authError;
    return (
      <AuthBackdrop isDark={isDark} toggleTheme={toggleTheme}>
        <div className="mb-6 text-center">
          <CenteredAnimatedCrest size="md" prefersReduced={prefersReduced} />
          <h1 className="mt-4 text-xl font-bold tracking-tight text-slate-950 dark:text-slate-50">
            COP Zion Ass. Management Suite
          </h1>
        </div>
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: EASE_OUT }}
          className="w-full surface-card overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-[#0b1f44] via-blue-600 to-emerald-500" />
          <div className="p-7 sm:p-8">
            <div className="inline-flex items-center gap-2 text-blue-700 dark:text-sky-400 mb-2 text-xs font-semibold">
              <KeyRound className="w-4 h-4" />
              <span>Password Recovery</span>
            </div>
            <h2 className="text-xl font-bold text-slate-950 dark:text-slate-50">
              Set a New Password
            </h2>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
              Enter a new password for <span className="font-semibold">{authUser.email}</span>.
            </p>
            {recoveryError && (
              <div className="mt-4">
                <Banner type="error" message={recoveryError} />
              </div>
            )}
            <form onSubmit={handleCompleteRecovery} className="mt-5 space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5 block">
                  New Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={newRecoveryPassword}
                  onChange={(e) => setNewRecoveryPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className={inputClass}
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5 block">
                  Confirm New Password
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmRecoveryPassword}
                  onChange={(e) => setConfirmRecoveryPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className={inputClass}
                />
              </div>
              <button
                type="submit"
                disabled={savingRecovery}
                className={`w-full py-2.5 ${primaryBtnClass}`}
              >
                <ShieldCheck className="w-4 h-4" />
                {savingRecovery ? 'Updating Password...' : 'Save New Password & Continue'}
              </button>
            </form>
          </div>
        </motion.div>
      </AuthBackdrop>
    );
  }

  if (!authUser) {
    const activeError = localError || authError;
    const viewKey = `${authTab}-${isFirstRunAdminSetup ? 'setup' : isServerAdminLogin ? 'server' : officerMode}`;

    return (
      <AuthBackdrop isDark={isDark} toggleTheme={toggleTheme}>
        {/* Centered Brand Emblem & Title */}
        <div className="text-center mb-7">
          <CenteredAnimatedCrest size="lg" prefersReduced={prefersReduced} />

          <motion.div
            initial={prefersReduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, delay: prefersReduced ? 0 : 0.08, ease: EASE_OUT }}
            className="mt-5"
          >
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-950 dark:text-white">
              COP Zion Ass. Management Suite
            </h1>
            <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              <span>The Church of Pentecost</span>
              <span aria-hidden="true" className="mx-2 text-slate-400 dark:text-slate-500">
                ·
              </span>
              <span>Zion Assembly</span>
            </p>
          </motion.div>
        </div>

        {/* Centered Single-Elevation Auth Card */}
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 12, scale: 0.985 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.28, delay: prefersReduced ? 0 : 0.14, ease: EASE_OUT }}
          className="w-full surface-card overflow-hidden"
        >
          <div className="h-1 w-full bg-gradient-to-r from-[#0b1f44] via-blue-600 to-emerald-500 dark:from-blue-500 dark:via-indigo-500 dark:to-emerald-400" />
          <div className="p-6 sm:p-8">
            {/* Segmented Mode Switcher: Officer/Admin Sign In vs Member Sign In */}
            <div className="grid grid-cols-2 p-1 rounded-xl bg-slate-100/90 dark:bg-slate-900/90 border border-slate-200/80 dark:border-slate-800 mb-6">
              <button
                type="button"
                onClick={() => switchTab('officer')}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  authTab === 'officer'
                    ? 'bg-white dark:bg-slate-800 text-blue-900 dark:text-sky-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Lock className="w-3.5 h-3.5 shrink-0" />
                <span>{isSupabaseConfigured ? 'Officer Sign In' : 'Admin Sign In'}</span>
              </button>
              <button
                type="button"
                onClick={() => switchTab('member')}
                className={`flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                  authTab === 'member'
                    ? 'bg-white dark:bg-slate-800 text-emerald-800 dark:text-emerald-300 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Member Sign In</span>
              </button>
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={viewKey}
                initial={prefersReduced ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReduced ? undefined : { opacity: 0, y: -6 }}
                transition={{ duration: 0.16, ease: EASE_OUT }}
              >
                {authTab === 'officer' ? (
                  <>
                    <div className="text-center mb-5">
                      <div className="inline-flex items-center justify-center gap-1.5 text-blue-700 dark:text-sky-400 mb-1.5 text-xs font-semibold">
                        {isFirstRunAdminSetup ? (
                          <>
                            <ShieldAlert className="w-3.5 h-3.5" />
                            <span>First-Run Administrator Setup</span>
                          </>
                        ) : (
                          <>
                            <Lock className="w-3.5 h-3.5" />
                            <span>
                              {isSupabaseConfigured
                                ? 'Authorized Officer Access'
                                : 'System Administrator Access'}
                            </span>
                          </>
                        )}
                      </div>

                      <h2 className="text-xl font-bold text-slate-950 dark:text-slate-50">
                        {isFirstRunAdminSetup
                          ? 'Set Administrator Credentials'
                          : isServerAdminLogin
                            ? 'Administrator Sign In'
                            : officerMode === 'signup'
                              ? 'Create Officer Account'
                              : officerMode === 'reset'
                                ? 'Reset Your Password'
                                : 'Sign in to Your Account'}
                      </h2>

                      <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                        {isFirstRunAdminSetup
                          ? 'Create your System Administrator password once to lock and activate admin access.'
                          : isServerAdminLogin
                            ? 'Enter your System Administrator email and password to continue.'
                            : officerMode === 'signup'
                              ? 'Register your officer credentials. Non-administrator accounts require System Administrator approval.'
                              : officerMode === 'reset'
                                ? 'Enter your registered email address to receive a password reset link.'
                                : 'Sign in with your Supabase officer email, password, or Google account.'}
                      </p>
                    </div>

                    {activeError && (
                      <div className="mb-4">
                        <Banner type="error" message={activeError} />
                      </div>
                    )}

                    {authNotice && (
                      <div className="mb-4">
                        <Banner type="success" message={authNotice} />
                      </div>
                    )}

                    {isSupabaseConfigured && (verificationIssue || unconfirmedEmail) && (
                      <div className="mb-4 rounded-xl border border-blue-200/90 dark:border-sky-500/35 bg-blue-50/80 dark:bg-sky-950/30 p-4 space-y-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-blue-950 dark:text-sky-200">
                            Email Confirmation Recovery
                          </span>
                          <button
                            type="button"
                            onClick={handleResendConfirmation}
                            disabled={resendingEmail}
                            className="inline-flex items-center gap-1.5 font-semibold text-blue-700 dark:text-sky-300 hover:underline disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${resendingEmail ? 'animate-spin' : ''}`}
                            />
                            {resendingEmail ? 'Sending...' : 'Resend Link'}
                          </button>
                        </div>

                        <form onSubmit={handleVerifyOtp} className="flex items-center gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value)}
                            placeholder="Enter 6-digit email code"
                            className={`${inputClass} py-1.5 text-xs font-mono`}
                          />
                          <button
                            type="submit"
                            disabled={verifyingOtp || otpCode.trim().length < 6}
                            className={`${secondaryBtnClass} py-1.5 px-3 text-xs shrink-0`}
                          >
                            {verifyingOtp ? 'Verifying...' : 'Verify'}
                          </button>
                        </form>

                        <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed space-y-1.5 pt-1 border-t border-blue-200/70 dark:border-sky-500/20">
                          <p>
                            <strong className="text-slate-800 dark:text-slate-100">
                              Fastest fix:
                            </strong>{' '}
                            In Supabase Dashboard &rarr; <strong>Authentication &rarr; Users</strong>,
                            confirm{' '}
                            <code className="font-mono font-semibold">
                              {unconfirmedEmail || email || BOOTSTRAPPED_ADMIN_EMAIL}
                            </code>{' '}
                            (or disable <strong>Confirm email</strong> under{' '}
                            <strong>Authentication &rarr; Providers &rarr; Email</strong>).
                          </p>
                          <div className="flex items-center justify-between gap-2 rounded-lg bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-700/80 px-2.5 py-1.5">
                            <span className="truncate font-mono text-[10px] text-slate-700 dark:text-slate-300">
                              Site URL: {typeof window !== 'undefined' ? window.location.origin : ''}
                            </span>
                            <button
                              type="button"
                              onClick={handleCopyOrigin}
                              className="inline-flex items-center gap-1 text-[10px] font-semibold text-blue-700 dark:text-sky-400 hover:underline shrink-0 cursor-pointer"
                            >
                              {copiedOrigin ? (
                                <>
                                  <Check className="w-3 h-3 text-emerald-500" />
                                  Copied
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" />
                                  Copy URL
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    <form onSubmit={handleOfficerSubmit} className="space-y-4">
                      {(isFirstRunAdminSetup ||
                        (isSupabaseConfigured && officerMode === 'signup')) && (
                        <div>
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                            <User className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                            Full Name
                          </label>
                          <input
                            type="text"
                            required
                            autoComplete="name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Elder Samuel Mensah"
                            className={inputClass}
                          />
                        </div>
                      )}

                      <div>
                        <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                          <Mail className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
                          {isSupabaseConfigured ? 'Email Address' : 'Administrator Email'}
                        </label>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="example@gmail.com"
                          className={inputClass}
                        />
                      </div>

                      {(isFirstRunAdminSetup || isServerAdminLogin || officerMode !== 'reset') && (
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                              <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                              {isFirstRunAdminSetup ? 'Create Administrator Password' : 'Password'}
                            </label>
                            {isSupabaseConfigured && officerMode === 'signin' && (
                              <button
                                type="button"
                                onClick={() => switchOfficerMode('reset')}
                                className="text-xs font-medium text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                              >
                                Forgot password?
                              </button>
                            )}
                          </div>
                          <div className="relative">
                            <input
                              type={showPassword ? 'text' : 'password'}
                              required
                              minLength={
                                isFirstRunAdminSetup || officerMode === 'signup' ? 8 : undefined
                              }
                              autoComplete={
                                isFirstRunAdminSetup || officerMode === 'signup'
                                  ? 'new-password'
                                  : 'current-password'
                              }
                              value={password}
                              onChange={(e) => setPassword(e.target.value)}
                              placeholder={
                                isFirstRunAdminSetup || officerMode === 'signup'
                                  ? 'Minimum 8 characters'
                                  : 'Enter your password'
                              }
                              className={`${inputClass} pr-10`}
                            />
                            <button
                              type="button"
                              onClick={() => setShowPassword((v) => !v)}
                              aria-label={showPassword ? 'Hide password' : 'Show password'}
                              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
                            >
                              {showPassword ? (
                                <EyeOff className="w-4 h-4" />
                              ) : (
                                <Eye className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </div>
                      )}

                      {(isFirstRunAdminSetup ||
                        (isSupabaseConfigured && officerMode === 'signup')) && (
                        <div>
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1.5">
                            <KeyRound className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                            Confirm Password
                          </label>
                          <input
                            type={showPassword ? 'text' : 'password'}
                            required
                            minLength={8}
                            autoComplete="new-password"
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Re-enter your password"
                            className={inputClass}
                          />
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={submittingEmail}
                        className={`w-full py-2.5 ${primaryBtnClass}`}
                      >
                        {isFirstRunAdminSetup ? (
                          <ShieldCheck className="w-4 h-4" />
                        ) : officerMode === 'signup' ? (
                          <UserPlus className="w-4 h-4" />
                        ) : (
                          <LogIn className="w-4 h-4" />
                        )}
                        {submittingEmail
                          ? isFirstRunAdminSetup
                            ? 'Saving Administrator Credentials...'
                            : officerMode === 'signup'
                              ? 'Creating Account...'
                              : officerMode === 'reset'
                                ? 'Sending Reset Link...'
                                : 'Signing In...'
                          : isFirstRunAdminSetup
                            ? 'Set Administrator Credentials & Sign In'
                            : isServerAdminLogin
                              ? 'Sign In as System Administrator'
                              : officerMode === 'signup'
                                ? 'Create Officer Account'
                                : officerMode === 'reset'
                                  ? 'Send Password Reset Link'
                                  : 'Sign In'}
                      </button>
                    </form>

                    {isSupabaseConfigured && (
                      <>
                        <div className="mt-4 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                          {officerMode === 'signin' ? (
                            <>
                              <span>Need an officer account?</span>
                              <button
                                type="button"
                                onClick={() => switchOfficerMode('signup')}
                                className="font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                              >
                                Register Account
                              </button>
                            </>
                          ) : (
                            <>
                              <span>Already have an account?</span>
                              <button
                                type="button"
                                onClick={() => switchOfficerMode('signin')}
                                className="font-semibold text-blue-700 dark:text-sky-400 hover:underline cursor-pointer"
                              >
                                Back to Sign In
                              </button>
                            </>
                          )}
                        </div>

                        {officerMode === 'signin' && (
                          <>
                            <div className="my-5 flex items-center gap-3">
                              <div className="h-px flex-1 bg-slate-200 dark:bg-slate-800" />
                              <span className="text-xs font-medium text-slate-400">or</span>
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
                          </>
                        )}
                      </>
                    )}

                    {!isSupabaseConfigured && (
                      <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed space-y-2">
                        {hasServerAdminBackend ? (
                          <p>
                            {adminAuthStatus?.mode === 'env'
                              ? 'Administrator credentials are verified on the server using your configured ADMIN_PASSWORD secret.'
                              : 'Passwords are hashed and verified on the server. Set ADMIN_PASSWORD in Settings -> Secrets before sharing.'}
                          </p>
                        ) : (
                          <p className="font-medium text-amber-700 dark:text-amber-300">
                            Supabase connection required: add environment variables in Vercel and trigger a new Redeploy so Vite bundles them.
                          </p>
                        )}
                        <div className="flex items-start gap-1.5">
                          <Database className="w-3.5 h-3.5 shrink-0 mt-0.5 text-blue-600 dark:text-sky-400" />
                          <span>
                            Add{' '}
                            <code className="font-mono font-semibold">VITE_SUPABASE_URL</code> and{' '}
                            <code className="font-mono font-semibold">VITE_SUPABASE_ANON_KEY</code>{' '}
                            (or Vercel&apos;s{' '}
                            <code className="font-mono font-semibold">NEXT_PUBLIC_SUPABASE_*</code> /{' '}
                            <code className="font-mono font-semibold">SUPABASE_*</code> variables) in{' '}
                            <strong>Vercel &rarr; Settings &rarr; Environment Variables</strong> (then{' '}
                            <strong>Redeploy</strong>) or <strong>Settings &rarr; Secrets</strong>, and run{' '}
                            <code className="font-mono font-semibold">supabase/schema.sql</code>.
                          </span>
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div className="text-center mb-5">
                      <div className="inline-flex items-center justify-center gap-1.5 text-emerald-700 dark:text-emerald-400 mb-1.5 text-xs font-semibold">
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Member Profile Portal · Read-Only</span>
                      </div>
                      <h2 className="text-xl font-bold text-slate-950 dark:text-slate-50">
                        View Your Member Profile
                      </h2>
                      <p className="mt-1.5 text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                        Sign in with your Full Name, Gender, and Assembly Name to view your
                        personal membership profile.
                      </p>
                    </div>

                    {activeError && (
                      <div className="mb-4">
                        <Banner type="error" message={activeError} />
                      </div>
                    )}

                    <form onSubmit={handleMemberSignIn} className="space-y-4">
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

                    <div className="mt-5 pt-4 border-t border-slate-200/80 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed text-center">
                      View-only access for your own profile · No add, edit, or delete permissions
                    </div>
                  </>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </motion.div>

        <p className="mt-6 text-xs text-slate-500 dark:text-slate-400 text-center">
          <span>COP Zion Assembly</span>
          <span aria-hidden="true" className="mx-2">
            ·
          </span>
          <span>Role-Governed Portal</span>
        </p>
      </AuthBackdrop>
    );
  }

  if (!profile || !profile.active || profile.role === 'pending') {
    const hasProfileSyncError = Boolean(!profile && authError);
    const isDeactivated = Boolean(profile && !profile.active && profile.role !== 'pending');
    return (
      <AuthBackdrop isDark={isDark} toggleTheme={toggleTheme}>
        <div className="mb-6 text-center">
          <CenteredAnimatedCrest size="md" prefersReduced={prefersReduced} />
        </div>
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, scale: 0.98, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.2, ease: EASE_OUT }}
          className="w-full surface-card overflow-hidden"
        >
          <div
            className={`h-1 w-full bg-gradient-to-r ${
              hasProfileSyncError || isDeactivated
                ? 'from-rose-500 to-red-600'
                : 'from-amber-500 to-orange-500'
            }`}
          />
          <div className="p-7 sm:p-8">
            <div
              className={`flex items-center gap-3 mb-4 ${
                hasProfileSyncError || isDeactivated
                  ? 'text-rose-700 dark:text-rose-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                  hasProfileSyncError || isDeactivated
                    ? 'bg-rose-100 dark:bg-rose-500/15 text-rose-700 dark:text-rose-400'
                    : 'bg-amber-100 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400'
                }`}
              >
                {hasProfileSyncError ? (
                  <Database className="w-5 h-5" />
                ) : isDeactivated ? (
                  <Ban className="w-5 h-5" />
                ) : (
                  <Clock className="w-5 h-5" />
                )}
              </div>
              <h1 className="text-xl font-bold text-slate-950 dark:text-slate-50">
                {hasProfileSyncError
                  ? 'Database Profile Sync Error'
                  : isDeactivated
                    ? 'Account Currently Inactive'
                    : 'Account Awaiting Role Approval'}
              </h1>
            </div>

            {hasProfileSyncError ? (
              <div className="space-y-4">
                <Banner type="error" message={authError!} />
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  Signed in as{' '}
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {authUser.email}
                  </span>
                  . Run the updated{' '}
                  <code className="font-mono font-semibold">supabase/schema.sql</code> in your
                  Supabase SQL Editor, then click <strong>Retry Connection</strong>.
                </p>
              </div>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {isDeactivated ? (
                  <>
                    Your officer account (
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {authUser.email}
                    </span>
                    ) is currently set to{' '}
                    <span className="font-semibold text-rose-700 dark:text-rose-400">Inactive</span>
                    . Please contact your System Administrator to reactivate your access.
                  </>
                ) : (
                  <>
                    Your account (
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      {authUser.email}
                    </span>
                    ) has been registered securely with{' '}
                    <span className="font-semibold text-amber-800 dark:text-amber-400">
                      Pending
                    </span>{' '}
                    status. Only an authorized System Administrator can activate your account and
                    assign your Position and access rules.
                  </>
                )}
              </p>
            )}

            <div className="mt-6 flex items-center justify-between gap-3 pt-5 border-t border-slate-200 dark:border-slate-800">
              <span className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                UID: {authUser.id.slice(0, 14)}...
              </span>
              <div className="flex items-center gap-2">
                {hasProfileSyncError && (
                  <button
                    type="button"
                    onClick={() => void retryProfileSync()}
                    className={primaryBtnClass}
                  >
                    <RefreshCw className="w-4 h-4" />
                    Retry Connection
                  </button>
                )}
                <button type="button" onClick={signOut} className={secondaryBtnClass}>
                  <LogOut className="w-4 h-4" />
                  Sign Out
                </button>
              </div>
            </div>
          </div>
        </motion.div>
      </AuthBackdrop>
    );
  }

  return <>{children}</>;
}
