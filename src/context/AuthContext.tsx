import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { User as SupabaseUser } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_ASSEMBLY_ID,
  DEFAULT_MINISTRIES,
  DEFAULT_SERVICE_CATEGORIES,
  DEFAULT_SHEPHERDING_GROUPS,
} from '../lib/constants';
import {
  type AdminAuthStatus,
  clearAdminBearerToken,
  fetchAdminAuthStatus,
  loginWithAdminCredentials,
  logoutServerAdmin,
  setupAdminCredentials,
} from '../lib/adminAuthClient';
import {
  ensureAssemblyBootstrap,
  fromSnakeRow,
  logAuditEvent,
  lookupMemberPortalProfile,
  subscribeDataChanges,
  toSnakeRow,
} from '../services/supabaseService';
import type { ChurchSettings, Gender, MemberPortalProfile, UserProfile } from '../types';

const MEMBER_SESSION_STORAGE_KEY = 'cop_zion_member_portal_session_v1';

const DEFAULT_LOCAL_CHURCH_SETTINGS: ChurchSettings = {
  id: DEFAULT_ASSEMBLY_ID,
  assemblyId: DEFAULT_ASSEMBLY_ID,
  churchName: 'The Church of Pentecost — Zion Assembly',
  district: 'Zion Central District',
  area: 'Accra West Area',
  address: 'Plot 14 Zion Street, Accra',
  gpsAddress: 'GA-184-2290',
  phone: '+233240000000',
  email: BOOTSTRAPPED_ADMIN_EMAIL,
  currency: 'GHS',
  smsSenderId: 'COP-ZION',
  smsCostPerUnit: 0.05,
  voucherApprovalThreshold: 500,
  serviceCategories: [...DEFAULT_SERVICE_CATEGORIES],
  ministries: [...DEFAULT_MINISTRIES],
  shepherdingGroups: [...DEFAULT_SHEPHERDING_GROUPS],
  updatedByUid: 'system_admin',
};

function buildServerAdminAuthUser(profile: UserProfile): SupabaseUser {
  const now = new Date().toISOString();
  return {
    id: profile.uid,
    aud: 'authenticated',
    role: 'authenticated',
    email: profile.email,
    email_confirmed_at: now,
    phone: '',
    confirmed_at: now,
    last_sign_in_at: now,
    app_metadata: {
      provider: 'email',
      providers: ['email'],
    },
    user_metadata: {
      display_name: profile.displayName,
      full_name: profile.displayName,
    },
    identities: [
      {
        id: profile.uid,
        identity_id: profile.uid,
        user_id: profile.uid,
        identity_data: { email: profile.email },
        provider: 'email',
        last_sign_in_at: now,
        created_at: now,
        updated_at: now,
      },
    ],
    created_at: profile.createdAt || now,
    updated_at: now,
  } as SupabaseUser;
}

function readStoredMemberSession(): MemberPortalProfile | null {
  try {
    const raw = sessionStorage.getItem(MEMBER_SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MemberPortalProfile;
    if (parsed && typeof parsed.portalKey === 'string' && typeof parsed.fullName === 'string') {
      return parsed;
    }
  } catch {
    // Ignore storage read errors
  }
  return null;
}

function writeStoredMemberSession(member: MemberPortalProfile | null): void {
  try {
    if (!member) {
      sessionStorage.removeItem(MEMBER_SESSION_STORAGE_KEY);
    } else {
      sessionStorage.setItem(MEMBER_SESSION_STORAGE_KEY, JSON.stringify(member));
    }
  } catch {
    // Ignore storage write errors
  }
}

interface AuthContextValue {
  authUser: SupabaseUser | null;
  profile: UserProfile | null;
  settings: ChurchSettings | null;
  memberSession: MemberPortalProfile | null;
  authMode: 'supabase' | 'server_admin' | null;
  adminAuthStatus: AdminAuthStatus | null;
  loading: boolean;
  authError: string | null;
  authNotice: string | null;
  unconfirmedEmail: string | null;
  verificationIssue: boolean;
  isPasswordRecovery: boolean;
  clearAuthError: () => void;
  retryProfileSync: () => Promise<void>;
  refreshAdminAuthStatus: () => Promise<void>;
  setupServerAdmin: (displayName: string, email: string, password: string) => Promise<void>;
  signInServerAdmin: (email: string, password: string) => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  resendConfirmationEmail: (email: string) => Promise<void>;
  verifyEmailOtp: (email: string, token: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  completePasswordRecovery: (newPassword: string) => Promise<void>;
  signInAsMember: (fullName: string, gender: Gender, assemblyName: string) => Promise<void>;
  signOutMember: () => void;
  signOut: () => Promise<void>;
}

function parseSupabaseRedirectError(): {
  code: string;
  description: string;
} | null {
  try {
    const hashRaw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hashRaw);
    const searchParams = new URLSearchParams(window.location.search);

    const error = hashParams.get('error') || searchParams.get('error');
    const errorCode = hashParams.get('error_code') || searchParams.get('error_code') || '';
    const errorDescription =
      hashParams.get('error_description') || searchParams.get('error_description') || '';

    if (!error && !errorCode) return null;

    // Clean stale error params from URL so refreshing does not replay the expired link error
    if (window.history && typeof window.history.replaceState === 'function') {
      window.history.replaceState(null, '', window.location.pathname);
    }

    return {
      code: errorCode || error || 'auth_error',
      description: errorDescription.replace(/\+/g, ' ').trim(),
    };
  } catch {
    return null;
  }
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authUser, setAuthUser] = useState<SupabaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<ChurchSettings | null>(null);
  const [authMode, setAuthMode] = useState<'supabase' | 'server_admin' | null>(null);
  const [adminAuthStatus, setAdminAuthStatus] = useState<AdminAuthStatus | null>(null);
  const [memberSession, setMemberSession] = useState<MemberPortalProfile | null>(() =>
    readStoredMemberSession()
  );
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [verificationIssue, setVerificationIssue] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(false);
  const bootstrapInFlightRef = useRef<Promise<void> | null>(null);
  const bootstrapUidRef = useRef<string | null>(null);
  const loadedUidRef = useRef<string | null>(null);

  const refreshAdminAuthStatus = useCallback(async () => {
    const status = await fetchAdminAuthStatus();
    if (status) {
      setAdminAuthStatus(status);
    }
  }, []);

  const loadSettings = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    const { data, error } = await supabase
      .from('church_settings')
      .select('*')
      .eq('id', DEFAULT_ASSEMBLY_ID)
      .maybeSingle();
    if (!error && data) {
      setSettings(fromSnakeRow<ChurchSettings>(data as Record<string, unknown>));
    }
  }, []);

  const loadOrBootstrapProfile = useCallback(
    async (user: SupabaseUser) => {
      if (!isSupabaseConfigured) {
        setLoading(false);
        return;
      }

      // Prevent duplicate concurrent profile bootstraps for the same user (INITIAL_SESSION + getSession race)
      if (bootstrapInFlightRef.current && bootstrapUidRef.current === user.id) {
        return bootstrapInFlightRef.current;
      }

      const run = (async () => {
        const email = (user.email || '').toLowerCase();
        const isBootstrapAdmin = email === BOOTSTRAPPED_ADMIN_EMAIL;
        const now = new Date().toISOString();

        try {
          const displayName =
            (user.user_metadata?.display_name as string | undefined) ||
            (user.user_metadata?.full_name as string | undefined) ||
            email.split('@')[0] ||
            (isBootstrapAdmin ? 'System Administrator' : 'Church Officer');

          let resolvedProfile: UserProfile | null = null;

          // 1. Prefer SECURITY DEFINER RPC bootstrap_my_profile (idempotent, race-safe, bypasses RLS insert quirks)
          const { data: rpcRows, error: rpcErr } = await supabase.rpc('bootstrap_my_profile', {
            p_display_name: displayName,
          });

          if (!rpcErr && Array.isArray(rpcRows) && rpcRows.length > 0) {
            resolvedProfile = fromSnakeRow<UserProfile>(rpcRows[0] as Record<string, unknown>);
          } else {
            // 2. Fallback to direct table lookup + upsert if RPC is not installed yet
            const { data: existingRow, error: fetchErr } = await supabase
              .from('users')
              .select('*')
              .eq('uid', user.id)
              .maybeSingle();

            if (fetchErr) {
              throw fetchErr;
            }

            if (!existingRow) {
              const initialRole = isBootstrapAdmin ? 'admin' : 'pending';
              const initialActive = isBootstrapAdmin;
              const newProfileRow = toSnakeRow({
                id: user.id,
                uid: user.id,
                email,
                displayName,
                position: isBootstrapAdmin ? 'System Administrator' : undefined,
                role: initialRole,
                active: initialActive,
                assemblyId: DEFAULT_ASSEMBLY_ID,
                officerTitle: isBootstrapAdmin ? 'System Administrator' : 'Pending Verification',
                createdAt: now,
                updatedAt: now,
                lastLoginAt: now,
              });

              const { data: inserted, error: insertErr } = await supabase
                .from('users')
                .upsert(newProfileRow, { onConflict: 'uid' })
                .select('*')
                .single();

              if (insertErr) {
                throw insertErr;
              }

              if (isBootstrapAdmin) {
                const { error: grantErr } = await supabase.from('role_grants').upsert(
                  toSnakeRow({
                    uid: user.id,
                    role: 'admin',
                    active: true,
                    assemblyId: DEFAULT_ASSEMBLY_ID,
                    useCustomRules: false,
                    allowedModules: [],
                    writableModules: [],
                    approvableModules: [],
                    grantedByUid: user.id,
                    updatedAt: now,
                  }),
                  { onConflict: 'uid' }
                );
                if (grantErr) {
                  console.warn('Admin role_grants upsert warning:', grantErr.message);
                }
              }

              resolvedProfile = fromSnakeRow<UserProfile>(inserted as Record<string, unknown>);

              await logAuditEvent({
                actorUid: user.id,
                actorEmail: email || 'unknown',
                actorRole: initialRole,
                action: 'FIRST_SIGN_IN',
                module: 'Auth',
                recordId: user.id,
                summary: `User ${email} signed in and initialized profile (${initialRole})`,
              });
            } else {
              resolvedProfile = fromSnakeRow<UserProfile>(existingRow as Record<string, unknown>);

              if (isBootstrapAdmin && (resolvedProfile.role !== 'admin' || !resolvedProfile.active)) {
                const { data: promoted, error: promoteErr } = await supabase
                  .from('users')
                  .update(
                    toSnakeRow({
                      role: 'admin',
                      active: true,
                      position: 'System Administrator',
                      officerTitle: 'System Administrator',
                      lastLoginAt: now,
                      updatedAt: now,
                    })
                  )
                  .eq('uid', user.id)
                  .select('*')
                  .single();

                if (!promoteErr && promoted) {
                  resolvedProfile = fromSnakeRow<UserProfile>(promoted as Record<string, unknown>);
                } else if (promoteErr) {
                  console.warn('Admin self-promotion warning:', promoteErr.message);
                }

                const { error: grantErr } = await supabase.from('role_grants').upsert(
                  toSnakeRow({
                    uid: user.id,
                    role: 'admin',
                    active: true,
                    assemblyId: DEFAULT_ASSEMBLY_ID,
                    useCustomRules: false,
                    allowedModules: [],
                    writableModules: [],
                    approvableModules: [],
                    grantedByUid: user.id,
                    updatedAt: now,
                  }),
                  { onConflict: 'uid' }
                );
                if (grantErr) {
                  console.warn('Admin role_grants upsert warning:', grantErr.message);
                }
              } else {
                const { error: touchErr } = await supabase
                  .from('users')
                  .update(toSnakeRow({ lastLoginAt: now, updatedAt: now }))
                  .eq('uid', user.id);
                if (touchErr) {
                  console.warn('Last login timestamp update warning:', touchErr.message);
                }
              }
            }
          }

          setProfile(resolvedProfile);
          setAuthMode('supabase');
          setAuthError(null);
          loadedUidRef.current = resolvedProfile.uid;

          const isActiveOfficer =
            resolvedProfile.active &&
            resolvedProfile.role !== 'pending' &&
            resolvedProfile.role !== 'member';

          // Unblock the workspace immediately; load settings and once-per-session bootstrap in background
          setLoading(false);

          if (isActiveOfficer) {
            void loadSettings();
            if (resolvedProfile.role === 'admin') {
              const bootKey = `cop_zion_boot_v1_${resolvedProfile.uid}`;
              const alreadyBootstrapped = (() => {
                try {
                  return sessionStorage.getItem(bootKey) === '1';
                } catch {
                  return false;
                }
              })();
              if (!alreadyBootstrapped) {
                void ensureAssemblyBootstrap(resolvedProfile)
                  .then(() => {
                    try {
                      sessionStorage.setItem(bootKey, '1');
                    } catch {
                      // Ignore storage errors
                    }
                  })
                  .catch((bootstrapErr) => {
                    console.warn('Assembly bootstrap warning:', bootstrapErr);
                  });
              }
            }
          } else {
            setSettings(null);
          }
        } catch (err) {
          const errObj = err as { code?: string; message?: string; details?: string } | null;
          const rawMsg =
            errObj?.message || (err instanceof Error ? err.message : String(err));
          const errCode = errObj?.code ? `[${errObj.code}] ` : '';
          const lower = rawMsg.toLowerCase();
          if (lower.includes('does not exist') || errObj?.code === '42P01') {
            setAuthError(
              `Signed into Supabase as ${email}, but the database tables were not found (${errCode}${rawMsg}). Copy the updated supabase/schema.sql into Supabase SQL Editor and click Run, then click Retry Connection.`
            );
          } else if (lower.includes('infinite recursion') || errObj?.code === '42P17') {
            setAuthError(
              `Signed into Supabase as ${email}, but your database RLS policies need updating (${errCode}${rawMsg}). Re-run the updated supabase/schema.sql in Supabase SQL Editor, then click Retry Connection.`
            );
          } else {
            setAuthError(`${errCode}${rawMsg}` || 'Unable to load your officer profile from Supabase.');
          }
        } finally {
          setLoading(false);
          bootstrapInFlightRef.current = null;
          bootstrapUidRef.current = null;
        }
      })();

      bootstrapUidRef.current = user.id;
      bootstrapInFlightRef.current = run;
      return run;
    },
    [loadSettings]
  );

  const retryProfileSync = useCallback(async () => {
    if (!authUser || !isSupabaseConfigured) return;
    setAuthError(null);
    setLoading(true);
    await loadOrBootstrapProfile(authUser);
  }, [authUser, loadOrBootstrapProfile]);

  useEffect(() => {
    let isMounted = true;

    const init = async () => {
      const redirectErr = parseSupabaseRedirectError();
      if (isMounted && redirectErr) {
        const isExpired =
          redirectErr.code === 'otp_expired' ||
          redirectErr.description.toLowerCase().includes('expired') ||
          redirectErr.description.toLowerCase().includes('invalid');
        setVerificationIssue(isExpired);
        setAuthError(
          isExpired
            ? 'Your email confirmation link is invalid or has expired (links expire quickly or can be pre-scanned by email providers). Request a fresh link below, verify with a 6-digit code, or confirm the user in Supabase Dashboard.'
            : redirectErr.description || `Authentication link failed (${redirectErr.code}).`
        );
      }

      if (!isSupabaseConfigured) {
        const status = await fetchAdminAuthStatus();
        if (isMounted && status) {
          setAdminAuthStatus(status);
        }
        if (isMounted) setLoading(false);
        return;
      }

      const { data } = await supabase.auth.getSession();
      if (!isMounted) return;

      const user = data.session?.user ?? null;
      setAuthUser(user);
      if (!redirectErr) {
        setAuthError(null);
      }
      if (!user) {
        loadedUidRef.current = null;
        setProfile(null);
        setSettings(null);
        setAuthMode(null);
        setLoading(false);
      } else {
        setUnconfirmedEmail(null);
        setVerificationIssue(false);
        setMemberSession(null);
        writeStoredMemberSession(null);
        setLoading(true);
        await loadOrBootstrapProfile(user);
      }
    };

    void init();

    if (!isSupabaseConfigured) {
      return () => {
        isMounted = false;
      };
    }

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMounted) return;
      if (event === 'INITIAL_SESSION') return;
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      const user = session?.user ?? null;
      if (!user) {
        setAuthMode((prev) => {
          if (prev === 'server_admin') return prev;
          loadedUidRef.current = null;
          setAuthUser(null);
          setProfile(null);
          setSettings(null);
          setIsPasswordRecovery(false);
          setLoading(false);
          return null;
        });
        return;
      }

      clearAdminBearerToken();
      setAuthUser(user);
      setAuthError(null);
      setUnconfirmedEmail(null);
      setVerificationIssue(false);
      setMemberSession(null);
      writeStoredMemberSession(null);

      // Avoid tearing down the workspace when Supabase refreshes tokens or re-emits SIGNED_IN for the same active user
      if (event === 'TOKEN_REFRESHED' || loadedUidRef.current === user.id) {
        return;
      }
      setLoading(true);
      void loadOrBootstrapProfile(user);
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, [loadOrBootstrapProfile]);

  // Keep current user's profile and church settings synchronized on Supabase updates
  useEffect(() => {
    if (!isSupabaseConfigured || !authUser || authMode !== 'supabase') return;

    const reloadSelf = async () => {
      const { data } = await supabase
        .from('users')
        .select('*')
        .eq('uid', authUser.id)
        .maybeSingle();
      if (data) {
        setProfile(fromSnakeRow<UserProfile>(data as Record<string, unknown>));
      }
    };

    const unsubLocal = subscribeDataChanges((tables) => {
      if (tables.includes('users')) void reloadSelf();
      if (tables.includes('church_settings')) void loadSettings();
    });

    const channel = supabase
      .channel(`auth_sync_${authUser.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'users', filter: `uid=eq.${authUser.id}` },
        () => {
          void reloadSelf();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'church_settings' },
        () => {
          void loadSettings();
        }
      )
      .subscribe();

    return () => {
      unsubLocal();
      void supabase.removeChannel(channel);
    };
  }, [authUser, authMode, loadSettings]);

  const clearAuthError = () => {
    setAuthError(null);
    setAuthNotice(null);
  };

  const applyServerAdminSession = (adminProfile: UserProfile, mode: 'env' | 'claimed' | 'unclaimed') => {
    setMemberSession(null);
    writeStoredMemberSession(null);
    setAuthUser(buildServerAdminAuthUser(adminProfile));
    setProfile(adminProfile);
    setSettings({ ...DEFAULT_LOCAL_CHURCH_SETTINGS, email: adminProfile.email });
    setAuthMode('server_admin');
    setAdminAuthStatus({
      mode,
      adminEmail: adminProfile.email,
      adminName: adminProfile.displayName,
    });
  };

  const setupServerAdmin = async (displayName: string, email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = displayName.trim() || 'System Administrator';
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Please enter a valid administrator email address.');
      return;
    }
    if (password.length < 8) {
      setAuthError('Administrator password must be at least 8 characters long.');
      return;
    }
    try {
      const result = await setupAdminCredentials(cleanName, cleanEmail, password);
      applyServerAdminSession(result.profile, result.mode);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Unable to set up administrator credentials.');
      await refreshAdminAuthStatus();
    }
  };

  const signInServerAdmin = async (email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setAuthError('Please enter both your administrator email address and password.');
      return;
    }
    try {
      const result = await loginWithAdminCredentials(cleanEmail, password);
      applyServerAdminSession(result.profile, result.mode);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid administrator email or password.');
      await refreshAdminAuthStatus();
    }
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    setAuthNotice(null);
    if (!isSupabaseConfigured) {
      setAuthError(
        'Google Sign-In requires Supabase configuration. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Settings -> Secrets, or sign in using Administrator Credentials above.'
      );
      return;
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
      },
    });
    if (error) {
      setAuthError(error.message || 'Unable to start Google sign-in via Supabase.');
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    if (!isSupabaseConfigured) {
      await signInServerAdmin(email, password);
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setAuthError('Please enter both your email address and password.');
      return;
    }

    const { error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes('invalid login credentials')) {
        setAuthError(
          `Invalid email or password for ${cleanEmail}. Verify the user exists and is confirmed in Supabase Dashboard -> Authentication -> Users, or click "Register Account" / "Forgot password?" below.`
        );
      } else if (msg.includes('email not confirmed')) {
        setUnconfirmedEmail(cleanEmail);
        setVerificationIssue(true);
        setAuthError(
          'Your email address is not confirmed in Supabase yet. Click "Resend Confirmation Email" below, enter a 6-digit code, or confirm the user in Supabase Dashboard.'
        );
      } else {
        setAuthError(error.message);
      }
    }
  };

  const signUpWithEmail = async (fullName: string, email: string, password: string) => {
    setAuthError(null);
    setAuthNotice(null);
    if (!isSupabaseConfigured) {
      setAuthError(
        'Multi-officer registration activates once Supabase is connected (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY). Use Administrator Credentials to access the app now.'
      );
      return;
    }
    const cleanName = fullName.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (cleanName.length < 2) {
      setAuthError('Please enter your full name.');
      return;
    }
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Please enter a valid email address.');
      return;
    }
    if (password.length < 8) {
      setAuthError('Password must be at least 8 characters long.');
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        emailRedirectTo: window.location.origin,
        data: {
          display_name: cleanName,
          full_name: cleanName,
        },
      },
    });
    if (error) {
      setAuthError(error.message);
      return;
    }
    if (!data.session) {
      setUnconfirmedEmail(cleanEmail);
      setVerificationIssue(true);
      setAuthNotice(
        `Account created for ${cleanEmail}. Check your inbox to confirm your email—or confirm directly in Supabase Dashboard if links redirect to localhost:3000.`
      );
    }
  };

  const resendConfirmationEmail = async (email: string) => {
    setAuthError(null);
    setAuthNotice(null);
    if (!isSupabaseConfigured) {
      setAuthError('Supabase is not configured yet.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Please enter your email address first so we can resend the confirmation email.');
      return;
    }
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email: cleanEmail,
      options: {
        emailRedirectTo: window.location.origin,
      },
    });
    if (error) {
      setAuthError(error.message);
      return;
    }
    setUnconfirmedEmail(cleanEmail);
    setAuthNotice(
      `A fresh confirmation email has been sent to ${cleanEmail}. Make sure your Supabase Site URL is set to ${window.location.origin} so the link opens this app.`
    );
  };

  const verifyEmailOtp = async (email: string, token: string) => {
    setAuthError(null);
    setAuthNotice(null);
    if (!isSupabaseConfigured) {
      setAuthError('Supabase is not configured yet.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    const cleanToken = token.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Please enter the email address you registered with.');
      return;
    }
    if (cleanToken.length < 6) {
      setAuthError('Please enter the verification code from your email.');
      return;
    }

    const firstAttempt = await supabase.auth.verifyOtp({
      email: cleanEmail,
      token: cleanToken,
      type: 'signup',
    });

    if (firstAttempt.error) {
      const secondAttempt = await supabase.auth.verifyOtp({
        email: cleanEmail,
        token: cleanToken,
        type: 'email',
      });
      if (secondAttempt.error) {
        setAuthError(
          secondAttempt.error.message ||
            'Invalid or expired verification code. Request a fresh confirmation email or confirm the user in Supabase Dashboard.'
        );
        return;
      }
    }

    setUnconfirmedEmail(null);
    setVerificationIssue(false);
    setAuthNotice('Email confirmed! Signing you in...');
  };

  const sendPasswordReset = async (email: string) => {
    setAuthError(null);
    setAuthNotice(null);
    if (!isSupabaseConfigured) {
      setAuthError('Password reset emails require Supabase configuration.');
      return;
    }
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setAuthError('Please enter your registered email address first.');
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: window.location.origin,
    });
    if (error) {
      setAuthError(error.message);
      return;
    }
    setAuthNotice(`Password reset instructions have been sent to ${cleanEmail}.`);
  };

  const completePasswordRecovery = async (newPassword: string) => {
    setAuthError(null);
    setAuthNotice(null);
    if (newPassword.length < 8) {
      setAuthError('New password must be at least 8 characters long.');
      return;
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) {
      setAuthError(error.message);
      return;
    }
    setIsPasswordRecovery(false);
    setAuthNotice('Your password has been updated successfully.');
  };

  const signInAsMember = async (fullName: string, gender: Gender, assemblyName: string) => {
    setAuthError(null);
    setAuthNotice(null);
    const cleanName = fullName.trim();
    const cleanAssembly = assemblyName.trim();
    if (cleanName.length < 2) {
      setAuthError('Please enter your registered Full Name.');
      return;
    }
    if (cleanAssembly.length < 2) {
      setAuthError('Please enter your Assembly Name (e.g., Zion Assembly).');
      return;
    }

    try {
      const found = await lookupMemberPortalProfile(cleanName, gender, cleanAssembly);
      if (!found) {
        setAuthError(
          'No active member record matched that Full Name, Gender, and Assembly Name. Please verify your spelling or contact the Local Secretary.'
        );
        return;
      }
      setMemberSession(found);
      writeStoredMemberSession(found);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to verify your member profile right now. Please try again.';
      setAuthError(msg);
    }
  };

  const signOutMember = () => {
    setMemberSession(null);
    writeStoredMemberSession(null);
    setAuthError(null);
    setAuthNotice(null);
  };

  const signOut = async () => {
    if (authMode === 'server_admin') {
      await logoutServerAdmin();
    } else if (isSupabaseConfigured) {
      await supabase.auth.signOut();
    }
    clearAdminBearerToken();
    loadedUidRef.current = null;
    setAuthMode(null);
    setAuthUser(null);
    setProfile(null);
    setSettings(null);
    setMemberSession(null);
    writeStoredMemberSession(null);
    setAuthError(null);
    setAuthNotice(null);
  };

  return (
    <AuthContext.Provider
      value={{
        authUser,
        profile,
        settings,
        memberSession,
        authMode,
        adminAuthStatus,
        loading,
        authError,
        authNotice,
        unconfirmedEmail,
        verificationIssue,
        isPasswordRecovery,
        clearAuthError,
        retryProfileSync,
        refreshAdminAuthStatus,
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
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
