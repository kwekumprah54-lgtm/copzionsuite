import type { UserProfile } from '../types';

export type AdminAuthMode = 'env' | 'claimed' | 'unclaimed';

export interface AdminAuthStatus {
  mode: AdminAuthMode;
  adminEmail: string;
  adminName: string;
}

export interface AdminAuthResult {
  token: string;
  profile: UserProfile;
  mode: AdminAuthMode;
}

// Held strictly in JS module memory — never persisted to localStorage or sessionStorage.
let inMemoryBearerToken: string | null = null;

export function getAdminBearerToken(): string | null {
  return inMemoryBearerToken;
}

export function clearAdminBearerToken(): void {
  inMemoryBearerToken = null;
}

async function parseJsonSafe<T>(res: Response): Promise<(T & { error?: string }) | null> {
  const ct = res.headers.get('content-type') || '';
  if (!ct.toLowerCase().includes('application/json')) {
    return null;
  }
  try {
    return (await res.json()) as T & { error?: string };
  } catch {
    return null;
  }
}

export async function fetchAdminAuthStatus(): Promise<AdminAuthStatus | null> {
  try {
    const res = await fetch('/api/admin-auth/status', {
      method: 'GET',
      cache: 'no-store',
    });
    if (!res.ok) return null;
    const data = await parseJsonSafe<AdminAuthStatus>(res);
    if (!data || !data.mode || !data.adminEmail) return null;
    return {
      mode: data.mode,
      adminEmail: data.adminEmail,
      adminName: data.adminName || 'System Administrator',
    };
  } catch {
    return null;
  }
}

export async function setupAdminCredentials(
  displayName: string,
  email: string,
  password: string
): Promise<AdminAuthResult> {
  const res = await fetch('/api/admin-auth/setup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ displayName, email, password }),
  });
  const data = await parseJsonSafe<AdminAuthResult>(res);
  if (!data) {
    throw new Error(
      'Supabase is not configured for this deployment yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel Project Settings -> Environment Variables, redeploy, and run supabase/schema.sql.'
    );
  }
  if (!res.ok || !data.token || !data.profile) {
    throw new Error(data.error || 'Unable to set up administrator credentials.');
  }
  inMemoryBearerToken = data.token;
  return data;
}

export async function loginWithAdminCredentials(
  email: string,
  password: string
): Promise<AdminAuthResult> {
  const res = await fetch('/api/admin-auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ email, password }),
  });
  const data = await parseJsonSafe<AdminAuthResult>(res);
  if (!data) {
    throw new Error(
      'Supabase is not configured for this deployment yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Vercel Project Settings -> Environment Variables, redeploy, and run supabase/schema.sql.'
    );
  }
  if (!res.ok || !data.token || !data.profile) {
    throw new Error(data.error || 'Invalid administrator email or password.');
  }
  inMemoryBearerToken = data.token;
  return data;
}

export async function changeServerAdminPassword(
  currentPassword: string,
  newPassword: string
): Promise<'updated'> {
  if (!inMemoryBearerToken) {
    throw new Error('No active server administrator session found. Please sign in again.');
  }
  const res = await fetch('/api/admin-auth/change-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${inMemoryBearerToken}`,
    },
    cache: 'no-store',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await parseJsonSafe<{ outcome?: 'updated' }>(res);
  if (!res.ok) {
    throw new Error(data?.error || 'Unable to update administrator password.');
  }
  return 'updated';
}

export async function logoutServerAdmin(): Promise<void> {
  const token = inMemoryBearerToken;
  inMemoryBearerToken = null;
  if (!token) return;
  try {
    await fetch('/api/admin-auth/logout', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
    });
  } catch {
    // Ignore network failures on logout
  }
}
