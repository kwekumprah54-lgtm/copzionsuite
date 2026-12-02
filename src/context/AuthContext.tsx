import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import { BOOTSTRAPPED_ADMIN_EMAIL, DEFAULT_ASSEMBLY_ID } from '../lib/constants';
import {
  ensureAssemblyBootstrap,
  logAuditEvent,
  lookupMemberPortalProfile,
} from '../services/firestoreService';
import type { ChurchSettings, Gender, MemberPortalProfile, UserProfile } from '../types';

const MEMBER_SESSION_STORAGE_KEY = 'cop_zion_member_portal_session_v1';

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
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  settings: ChurchSettings | null;
  memberSession: MemberPortalProfile | null;
  loading: boolean;
  authError: string | null;
  clearAuthError: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signInAsMember: (fullName: string, gender: Gender, assemblyName: string) => Promise<void>;
  signOutMember: () => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<ChurchSettings | null>(null);
  const [memberSession, setMemberSession] = useState<MemberPortalProfile | null>(() =>
    readStoredMemberSession()
  );
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    let unsubProfile: (() => void) | null = null;
    let unsubSettings: (() => void) | null = null;

    const unsubAuth = onAuthStateChanged(auth, async (user) => {
      if (unsubProfile) {
        unsubProfile();
        unsubProfile = null;
      }
      if (unsubSettings) {
        unsubSettings();
        unsubSettings = null;
      }

      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setProfile(null);
        setSettings(null);
        setLoading(false);
        return;
      }

      // Clear any active member self-service session when an officer authenticates
      setMemberSession(null);
      writeStoredMemberSession(null);

      setLoading(true);
      const isBootstrapAdmin =
        user.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL && user.emailVerified;

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);

        if (!snap.exists()) {
          const initialRole = isBootstrapAdmin ? 'admin' : 'pending';
          const initialActive = isBootstrapAdmin;
          await setDoc(userRef, {
            uid: user.uid,
            email: user.email || '',
            displayName: user.displayName || user.email?.split('@')[0] || 'Church Officer',
            role: initialRole,
            active: initialActive,
            assemblyId: DEFAULT_ASSEMBLY_ID,
            officerTitle: isBootstrapAdmin ? 'System Administrator' : 'Pending Verification',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
            lastLoginAt: serverTimestamp(),
          });

          if (isBootstrapAdmin) {
            await setDoc(doc(db, 'admins', user.uid), {
              uid: user.uid,
              email: user.email || BOOTSTRAPPED_ADMIN_EMAIL,
              grantedByUid: user.uid,
              createdAt: serverTimestamp(),
            });
            await setDoc(doc(db, 'roleGrants', user.uid), {
              uid: user.uid,
              role: 'admin',
              active: true,
              assemblyId: DEFAULT_ASSEMBLY_ID,
              grantedByUid: user.uid,
              updatedAt: serverTimestamp(),
            });
          }

          await logAuditEvent({
            actorUid: user.uid,
            actorEmail: user.email || 'unknown',
            actorRole: initialRole,
            action: 'FIRST_SIGN_IN',
            module: 'Auth',
            recordId: user.uid,
            summary: `User ${user.email} signed in and initialized profile (${initialRole})`,
          });
        } else {
          await updateDoc(userRef, {
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          if (isBootstrapAdmin) {
            const grantSnap = await getDoc(doc(db, 'roleGrants', user.uid));
            if (!grantSnap.exists()) {
              await setDoc(doc(db, 'roleGrants', user.uid), {
                uid: user.uid,
                role: 'admin',
                active: true,
                assemblyId: DEFAULT_ASSEMBLY_ID,
                grantedByUid: user.uid,
                updatedAt: serverTimestamp(),
              });
            }
          }
        }

        unsubProfile = onSnapshot(
          userRef,
          (docSnap) => {
            if (docSnap.exists()) {
              const p = { id: docSnap.id, ...(docSnap.data() as Omit<UserProfile, 'id'>) };
              setProfile(p);
              if (p.active && p.role === 'admin') {
                void ensureAssemblyBootstrap(p);
              }
              if (p.active && p.role !== 'pending' && p.role !== 'member' && !unsubSettings) {
                unsubSettings = onSnapshot(
                  doc(db, 'settings', DEFAULT_ASSEMBLY_ID),
                  (sSnap) => {
                    if (sSnap.exists()) {
                      setSettings({
                        id: sSnap.id,
                        ...(sSnap.data() as Omit<ChurchSettings, 'id'>),
                      });
                    }
                  },
                  (err) => {
                    console.warn('Settings listener warning:', err);
                  }
                );
              }
            }
            setLoading(false);
          },
          (err) => {
            setAuthError(err.message);
            setLoading(false);
            handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
          }
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setAuthError(msg);
        setLoading(false);
      }
    });

    return () => {
      unsubAuth();
      if (unsubProfile) unsubProfile();
      if (unsubSettings) unsubSettings();
    };
  }, []);

  const clearAuthError = () => setAuthError(null);

  const signInWithGoogle = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to complete Google sign-in.';
      setAuthError(msg);
    }
  };

  const signInWithEmail = async (email: string, password: string) => {
    setAuthError(null);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !password) {
      setAuthError('Please enter both your email address and password.');
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, cleanEmail, password);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setAuthError('Invalid email address or password. Please verify your credentials.');
      } else if (code === 'auth/operation-not-allowed') {
        setAuthError(
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication -> Sign-in method -> Email/Password).'
        );
      } else if (code === 'auth/too-many-requests') {
        setAuthError('Too many failed sign-in attempts. Please wait a moment and try again.');
      } else {
        setAuthError(err instanceof Error ? err.message : 'Unable to sign in with email and password.');
      }
    }
  };

  const signInAsMember = async (fullName: string, gender: Gender, assemblyName: string) => {
    setAuthError(null);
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
  };

  const signOut = async () => {
    await firebaseSignOut(auth);
    setProfile(null);
    setSettings(null);
    setMemberSession(null);
    writeStoredMemberSession(null);
  };

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        settings,
        memberSession,
        loading,
        authError,
        clearAuthError,
        signInWithGoogle,
        signInWithEmail,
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
