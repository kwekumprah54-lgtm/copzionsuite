import { createClient, type SupabaseClient } from '@supabase/supabase-js';

declare const __APP_SUPABASE_URL__: string | undefined;
declare const __APP_SUPABASE_ANON_KEY__: string | undefined;

function cleanPublicEnv(val?: string): string {
  return (val || '').trim().replace(/^['"]|['"]$/g, '').trim();
}

const rawUrl =
  cleanPublicEnv(import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  cleanPublicEnv(typeof __APP_SUPABASE_URL__ !== 'undefined' ? __APP_SUPABASE_URL__ : '');

const rawAnonKey =
  cleanPublicEnv(import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  cleanPublicEnv(typeof __APP_SUPABASE_ANON_KEY__ !== 'undefined' ? __APP_SUPABASE_ANON_KEY__ : '');

function isValidHttpUrl(val: string): boolean {
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const isSupabaseConfigured =
  isValidHttpUrl(rawUrl) && rawAnonKey.length > 20;

const FALLBACK_URL = 'https://placeholder.supabase.co';
const FALLBACK_KEY = 'placeholder-anon-key';

const FETCH_TIMEOUT_MS = 40000;

function fetchWithTimeout(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  if (init?.signal) {
    return fetch(input, init);
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => {
    const timeoutErr = new Error(
      'Request timed out while contacting the database. Please check your internet connection and try again.'
    );
    timeoutErr.name = 'TimeoutError';
    try {
      controller.abort(timeoutErr);
    } catch {
      controller.abort();
    }
  }, FETCH_TIMEOUT_MS);
  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    globalThis.clearTimeout(timer);
  });
}

export const supabase: SupabaseClient = createClient(
  isSupabaseConfigured ? rawUrl : FALLBACK_URL,
  isSupabaseConfigured ? rawAnonKey : FALLBACK_KEY,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
    global: {
      fetch: fetchWithTimeout,
    },
  }
);

/**
 * Isolated non-persisting Supabase client used exclusively by System Administrators
 * to register new officer accounts via Email/Password without replacing the active
 * Administrator's own session.
 */
export function getSecondarySupabaseClient(): SupabaseClient {
  return createClient(
    isSupabaseConfigured ? rawUrl : FALLBACK_URL,
    isSupabaseConfigured ? rawAnonKey : FALLBACK_KEY,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  );
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export function assertSupabaseConfigured(): void {
  if (!isSupabaseConfigured) {
    throw new Error(
      'Supabase is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in your host Environment Variables (e.g. Vercel Project Settings -> Environment Variables, then Redeploy, or AI Studio Settings -> Secrets) and run supabase/schema.sql in your Supabase SQL Editor.'
    );
  }
}

export function handleSupabaseError(
  error: unknown,
  operationType: OperationType,
  path: string
): never {
  const errObj = error as { message?: string; code?: string; details?: string; hint?: string } | null;
  const rawMessage =
    errObj?.message || (error instanceof Error ? error.message : String(error));
  const code = errObj?.code || '';

  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('aborterror') ||
    lower.includes('signal is aborted') ||
    lower.includes('timeouterror') ||
    lower.includes('timed out')
  ) {
    throw new Error(
      'Saving took too long due to a slow or interrupted network connection. Please check your connection and try again.'
    );
  }

  if (lower.includes('failed to fetch') || lower.includes('networkerror')) {
    throw new Error(
      'Unable to reach the database right now. Please check your internet connection and try again.'
    );
  }

  if (
    code === '42501' ||
    lower.includes('row-level security') ||
    lower.includes('permission denied')
  ) {
    throw new Error(
      `Missing or insufficient permissions for ${operationType.toUpperCase()} on ${path}. Please verify your assigned role and Supabase Row Level Security policies.`
    );
  }

  if (code === '42P01' || lower.includes('does not exist')) {
    throw new Error(
      `Database table or function for "${path}" was not found. Please run supabase/schema.sql in your Supabase SQL Editor.`
    );
  }

  throw new Error(rawMessage || `Database ${operationType} failed on ${path}.`);
}
