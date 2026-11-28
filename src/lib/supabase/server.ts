import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import { createHmac, timingSafeEqual } from 'crypto';
import { checkRateLimit, type RateLimitOptions } from '@/lib/rateLimit';

let warnedMissingServiceKey = false;
let warnedWeakAdminConfig = false;

const COMPROMISED_DEFAULTS = new Set(['JinStore2026!', 'admin', 'password', '123456']);
const MIN_SECRET_LENGTH = 16;
const MAX_ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 24; // Hard cap: 24h
export const DEFAULT_ADMIN_SESSION_TTL_SECONDS = 60 * 60 * 12; // 12h

function requirePublicEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anonKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY');
  }
  return { url, anonKey };
}

/** Anon client — respects RLS. Prefer for public reads. */
export function getSupabaseAnon(): SupabaseClient {
  const { url, anonKey } = requirePublicEnv();
  return createClient(url, anonKey);
}

/** Returns true if SUPABASE_SERVICE_ROLE_KEY is configured in the environment. */
export function hasServiceRoleKey(): boolean {
  return Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

/**
 * Service-role client — bypasses RLS.
 * Required for admin writes, webhooks, and trusted server inserts.
 */
export function getSupabaseAdmin(): SupabaseClient {
  const { url, anonKey } = requirePublicEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceKey) {
    if (!warnedMissingServiceKey) {
      warnedMissingServiceKey = true;
      console.warn('[Supabase] SUPABASE_SERVICE_ROLE_KEY is missing — admin operations fall back to anon key and may fail under strict RLS.');
    }
    return createClient(url, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

/** @deprecated Prefer getSupabaseAnon() / getSupabaseAdmin() explicitly */
export const supabaseServer = new Proxy({} as SupabaseClient, {
  get(_target, prop, receiver) {
    const client = getSupabaseAnon();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === 'function' ? value.bind(client) : value;
  },
});

export const AUTH_COOKIE = 'sb-access-token';
export const ADMIN_SESSION_COOKIE = 'sb-admin-session';
export const REFRESH_COOKIE = 'sb-refresh-token';

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function isStrongSecret(secret?: string | null): secret is string {
  if (!secret) return false;
  const trimmed = secret.trim();
  if (trimmed.length < MIN_SECRET_LENGTH) return false;
  if (COMPROMISED_DEFAULTS.has(trimmed)) return false;
  return true;
}

/**
 * Configured admin allow-list from environment variables (`ADMIN_EMAILS` / `ADMIN_EMAIL`).
 * Never uses hardcoded personal/default emails in code.
 */
export function getConfiguredAdminEmails(): string[] {
  const raw = process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || '';
  return raw
    .toLowerCase()
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
}

/**
 * Derives an isolated HMAC signing secret from environment configuration.
 * Returns null (fail-closed) when no strong secret is configured.
 */
export function getAdminSigningSecret(): string | null {
  const explicitSecret = process.env.ADMIN_SESSION_SECRET;
  if (isStrongSecret(explicitSecret)) {
    return explicitSecret.trim();
  }

  const master = process.env.ADMIN_MASTER_PASSWORD;
  if (isStrongSecret(master)) {
    // Cryptographic domain separation when only ADMIN_MASTER_PASSWORD is provided
    return createHmac('sha256', 'jins-admin-session-key-v2').update(master.trim()).digest('hex');
  }

  if (!warnedWeakAdminConfig && process.env.NODE_ENV === 'production') {
    warnedWeakAdminConfig = true;
    console.warn('[Security] Strong ADMIN_SESSION_SECRET is missing — HMAC admin session cookies are disabled (use Supabase admin account).');
  }
  return null;
}

/**
 * Verify HMAC-signed admin session token (`<expiresAt>.<hmac>`).
 * Legacy unexpiring tokens and missing secrets are rejected (fail-closed).
 */
export function verifyAdminToken(token: string, email: string): boolean {
  const secret = getAdminSigningSecret();
  if (!secret || !token || !email) return false;

  const cleanEmail = email.trim().toLowerCase();
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return false;

  const expStr = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  if (!sig || !/^\d+$/.test(expStr)) return false;

  const exp = Number(expStr);
  const now = Date.now();
  if (!Number.isFinite(exp) || exp <= now || exp > now + MAX_ADMIN_SESSION_TTL_MS) {
    return false;
  }

  const expected = createHmac('sha256', secret).update(`${cleanEmail}:${expStr}`).digest('hex');
  return safeCompareStrings(sig, expected);
}

/** Create a time-bounded HMAC-signed admin session token (12h default TTL). */
export function createAdminToken(
  email: string,
  ttlSeconds = DEFAULT_ADMIN_SESSION_TTL_SECONDS
): string {
  const secret = getAdminSigningSecret();
  if (!secret) {
    throw new Error('Cannot issue admin token without strong ADMIN_SESSION_SECRET');
  }
  const cleanEmail = email.trim().toLowerCase();
  const safeTtlMs = Math.min(ttlSeconds * 1000, MAX_ADMIN_SESSION_TTL_MS);
  const expiresAt = String(Date.now() + safeTtlMs);
  const sig = createHmac('sha256', secret).update(`${cleanEmail}:${expiresAt}`).digest('hex');
  return `${expiresAt}.${sig}`;
}

export function parseAdminSessionCookie(rawCookie?: string | null): { email: string; token: string } | null {
  if (!rawCookie) return null;
  const colonIdx = rawCookie.indexOf(':');
  if (colonIdx <= 0) return null;
  const email = rawCookie.slice(0, colonIdx).trim().toLowerCase();
  const token = rawCookie.slice(colonIdx + 1).trim();
  if (!email || !token || !email.includes('@')) return null;
  return { email, token };
}

export function authCookieOptions(maxAgeSeconds = 60 * 60 * 24 * 7) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: maxAgeSeconds,
    path: '/',
  };
}

export async function resolveAdminUuid(email: string): Promise<string | null> {
  const cleanEmail = email.toLowerCase().trim();
  try {
    const admin = getSupabaseAdmin();
    const { data } = await admin
      .from('profiles')
      .select('id')
      .eq('email', cleanEmail)
      .maybeSingle();
    if (data?.id) return data.id;
  } catch {
    // Ignore DB lookup errors
  }
  return null;
}

export async function getRequestUser(request: NextRequest): Promise<User | null> {
  const adminEmails = getConfiguredAdminEmails();

  // Check for HMAC-signed admin session cookie first
  const parsed = parseAdminSessionCookie(request.cookies.get(ADMIN_SESSION_COOKIE)?.value);
  if (parsed && adminEmails.includes(parsed.email) && verifyAdminToken(parsed.token, parsed.email)) {
    const realId = await resolveAdminUuid(parsed.email);
    return {
      id: realId || parsed.email,
      email: parsed.email,
      app_metadata: { role: 'admin' },
      user_metadata: { full_name: 'Administrateur' },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
    } as unknown as User;
  }

  const token = request.cookies.get(AUTH_COOKIE)?.value;
  if (!token) return null;

  const { data: { user }, error } = await getSupabaseAnon().auth.getUser(token);
  if (error || !user) return null;
  return user;
}

export async function checkAdminAuth(
  request: NextRequest
): Promise<{ user?: User; error?: string; status?: 401 | 403 }> {
  const adminEmails = getConfiguredAdminEmails();

  // 1. Check HMAC-signed admin session cookie
  const parsed = parseAdminSessionCookie(request.cookies.get(ADMIN_SESSION_COOKIE)?.value);
  if (parsed) {
    if (adminEmails.includes(parsed.email) && verifyAdminToken(parsed.token, parsed.email)) {
      const realId = await resolveAdminUuid(parsed.email);
      return {
        user: {
          id: realId || parsed.email,
          email: parsed.email,
          app_metadata: { role: 'admin' },
          user_metadata: { full_name: 'Administrateur' },
          aud: 'authenticated',
          created_at: new Date().toISOString(),
        } as unknown as User,
      };
    }
  }

  // 2. Check standard Supabase JWT cookie
  const token = request.cookies.get(AUTH_COOKIE)?.value;
  if (!token) {
    return { error: 'Non autorisé. Authentification requise.', status: 401 };
  }

  const anon = getSupabaseAnon();
  const { data: { user }, error } = await anon.auth.getUser(token);
  if (error || !user) {
    return { error: 'Non autorisé. Session invalide ou expirée.', status: 401 };
  }

  let profile: { role: string } | null = null;
  if (hasServiceRoleKey()) {
    const admin = getSupabaseAdmin();
    const { data } = await admin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    profile = data;
  } else {
    // User-scoped query when service role key is unavailable
    const { data } = await createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { global: { headers: { Authorization: `Bearer ${token}` } } }
    )
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    profile = data;
  }

  const isConfiguredAdmin = Boolean(user.email && adminEmails.includes(user.email.toLowerCase()));

  if (profile?.role !== 'admin' && !isConfiguredAdmin) {
    return { error: "Accès refusé. Vous n'êtes pas administrateur.", status: 403 };
  }

  return { user };
}

/**
 * Verifies same-origin request headers (CSRF defense-in-depth alongside SameSite=Lax).
 * Works cleanly on Vercel, Octenium (Apache/Nginx/Node), and localhost.
 */
export function verifySameOrigin(request: NextRequest): boolean {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return true;
  }

  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite === 'cross-site') {
    return false;
  }

  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const origin = request.headers.get('origin');
  const referer = request.headers.get('referer');

  const allowedHosts = new Set<string>();
  if (host) allowedHosts.add(host.toLowerCase());
  const appUrl = process.env.NEXT_PUBLIC_APP_URL;
  if (appUrl) {
    try {
      allowedHosts.add(new URL(appUrl).host.toLowerCase());
    } catch {}
  }

  if (origin) {
    try {
      return allowedHosts.has(new URL(origin).host.toLowerCase());
    } catch {
      return false;
    }
  }

  if (referer) {
    try {
      return allowedHosts.has(new URL(referer).host.toLowerCase());
    } catch {
      return false;
    }
  }

  // Allow non-browser server calls only if same-origin check had no Origin/Referer
  return true;
}

export function adminJson<T>(payload: T, status = 200): NextResponse<T> {
  return NextResponse.json(payload, {
    status,
    headers: {
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export interface AdminGuardOptions {
  requireJson?: boolean;
  rateLimit?: RateLimitOptions;
}

/**
 * Unified admin security guard:
 * 1. CSRF / Same-Origin check on mutating requests
 * 2. Optional strict Content-Type: application/json verification
 * 3. Optional route-level rate limiting
 * 4. Admin authentication & authorization (401 vs 403)
 */
export async function guardAdminRequest(
  request: NextRequest,
  options: AdminGuardOptions = {}
): Promise<{ user: User; response?: undefined } | { user?: undefined; response: NextResponse }> {
  if (!verifySameOrigin(request)) {
    return {
      response: adminJson({ error: 'Requête cross-origin refusée (protection CSRF).' }, 403),
    };
  }

  const method = request.method.toUpperCase();
  if (options.requireJson && method !== 'GET' && method !== 'DELETE') {
    const contentType = request.headers.get('content-type') || '';
    if (!contentType.toLowerCase().includes('application/json')) {
      return {
        response: adminJson({ error: 'Content-Type application/json requis.' }, 415),
      };
    }
  }

  if (options.rateLimit) {
    const limited = checkRateLimit(request, options.rateLimit);
    if (limited) return { response: limited };
  }

  const auth = await checkAdminAuth(request);
  if (auth.error || !auth.user) {
    return {
      response: adminJson({ error: auth.error || 'Non autorisé' }, auth.status || 401),
    };
  }

  return { user: auth.user };
}

/** Normalize profile row for the frontend (expects `name`). */
export function mapProfile(row: Record<string, unknown> | null) {
  if (!row) return null;
  const name =
    (row.full_name as string) ||
    (row.name as string) ||
    (row.username as string) ||
    '';
  return {
    ...row,
    name,
    full_name: (row.full_name as string) || name,
    role: (row.role as string) || 'user',
    points: (row.points as number) || 0,
    email: (row.email as string) || '',
  };
}

/** Normalize review row for the frontend (expects `name`). */
export function mapReview(row: Record<string, unknown>) {
  return {
    ...row,
    name: (row.author_name as string) || (row.name as string) || 'Anonyme',
    author_name: (row.author_name as string) || (row.name as string) || 'Anonyme',
  };
}

export async function awardPointsOnce(
  admin: SupabaseClient,
  orderId: string,
  userId: string,
  points: number
) {
  if (!userId || points <= 0) return;

  try {
    const { data: updatedOrders, error: updateOrderErr } = await admin
      .from('orders')
      .update({ points_awarded: true })
      .eq('id', orderId)
      .eq('points_awarded', false)
      .select('id');

    if (updateOrderErr) {
      const { data: profile } = await admin
        .from('profiles')
        .select('points')
        .eq('id', userId)
        .single();

      if (profile) {
        await admin
          .from('profiles')
          .update({ points: (profile.points || 0) + points })
          .eq('id', userId);
      }
      return;
    }

    if (!updatedOrders || updatedOrders.length === 0) {
      return;
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('points')
      .eq('id', userId)
      .single();

    if (!profile) return;

    await admin
      .from('profiles')
      .update({ points: (profile.points || 0) + points })
      .eq('id', userId);
  } catch (e) {
    console.warn('awardPointsOnce notice:', e);
  }
}
