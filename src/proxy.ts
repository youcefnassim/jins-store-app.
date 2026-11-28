import createMiddleware from 'next-intl/middleware';
import { NextRequest, NextResponse } from 'next/server';
import { routing } from './i18n/routing';

const intlMiddleware = createMiddleware(routing);

const AUTH_COOKIE = 'sb-access-token';
const ADMIN_SESSION_COOKIE = 'sb-admin-session';
const REFRESH_COOKIE = 'sb-refresh-token';

const COMPROMISED_DEFAULTS = new Set(['JinStore2026!', 'admin', 'password', '123456']);
const MAX_ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 24;

function isStrongSecretEdge(secret?: string | null): secret is string {
  if (!secret) return false;
  const trimmed = secret.trim();
  return trimmed.length >= 16 && !COMPROMISED_DEFAULTS.has(trimmed);
}

function getConfiguredAdminEmailsEdge(): string[] {
  const raw = process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || '';
  return raw
    .toLowerCase()
    .split(',')
    .map((e) => e.trim())
    .filter(Boolean);
}

function timingSafeHexEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function hmacSha256Hex(keyText: string, dataText: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await globalThis.crypto.subtle.importKey(
    'raw',
    enc.encode(keyText),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await globalThis.crypto.subtle.sign('HMAC', key, enc.encode(dataText));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function getAdminSigningSecretEdge(): Promise<string | null> {
  const explicitSecret = process.env.ADMIN_SESSION_SECRET;
  if (isStrongSecretEdge(explicitSecret)) {
    return explicitSecret.trim();
  }
  const master = process.env.ADMIN_MASTER_PASSWORD;
  if (isStrongSecretEdge(master)) {
    return hmacSha256Hex('jins-admin-session-key-v2', master.trim());
  }
  return null;
}

async function verifyAdminSessionCookieEdge(rawCookie?: string): Promise<boolean> {
  if (!rawCookie) return false;
  const colonIdx = rawCookie.indexOf(':');
  if (colonIdx <= 0) return false;

  const email = rawCookie.slice(0, colonIdx).trim().toLowerCase();
  const token = rawCookie.slice(colonIdx + 1).trim();
  if (!email || !token || !email.includes('@')) return false;

  const adminEmails = getConfiguredAdminEmailsEdge();
  if (!adminEmails.includes(email)) return false;

  const secret = await getAdminSigningSecretEdge();
  if (!secret) return false;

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

  const expected = await hmacSha256Hex(secret, `${email}:${expStr}`);
  return timingSafeHexEqual(sig.toLowerCase(), expected.toLowerCase());
}

async function verifySupabaseAdminEdge(request: NextRequest): Promise<{
  isAdmin: boolean;
  refreshedTokens?: { access_token: string; refresh_token?: string };
}> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) return { isAdmin: false };

  let accessToken = request.cookies.get(AUTH_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!accessToken && !refreshToken) return { isAdmin: false };

  let user: { id?: string; email?: string } | null = null;
  let refreshedTokens: { access_token: string; refresh_token?: string } | undefined;

  if (accessToken) {
    try {
      const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
        headers: {
          apikey: anonKey,
          Authorization: `Bearer ${accessToken}`,
        },
        cache: 'no-store',
      });
      if (userRes.ok) {
        user = (await userRes.json()) as { id?: string; email?: string };
      }
    } catch {
      user = null;
    }
  }

  if (!user && refreshToken) {
    try {
      const refreshRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          apikey: anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh_token: refreshToken }),
        cache: 'no-store',
      });
      if (refreshRes.ok) {
        const refreshed = (await refreshRes.json()) as {
          access_token?: string;
          refresh_token?: string;
          user?: { id?: string; email?: string };
        };
        if (refreshed.access_token && refreshed.user?.id) {
          accessToken = refreshed.access_token;
          user = refreshed.user;
          refreshedTokens = {
            access_token: refreshed.access_token,
            refresh_token: refreshed.refresh_token,
          };
        }
      }
    } catch {
      user = null;
    }
  }

  if (!user?.id || !accessToken) return { isAdmin: false };

  const adminEmails = getConfiguredAdminEmailsEdge();
  if (user.email && adminEmails.includes(user.email.toLowerCase())) {
    return { isAdmin: true, refreshedTokens };
  }

  try {
    const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const profRes = await fetch(
      `${supabaseUrl}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=role`,
      {
        headers: {
          apikey: serviceKey || anonKey,
          Authorization: `Bearer ${serviceKey || accessToken}`,
        },
        cache: 'no-store',
      }
    );
    if (profRes.ok) {
      const rows = (await profRes.json()) as Array<{ role?: string }>;
      if (rows?.[0]?.role === 'admin') {
        return { isAdmin: true, refreshedTokens };
      }
    }
  } catch {
    return { isAdmin: false };
  }

  return { isAdmin: false };
}

function applyAdminSecurityHeaders(response: NextResponse) {
  response.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('Content-Security-Policy', "frame-ancestors 'none'");
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'no-referrer');
}

export default async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const adminMatch = pathname.match(/^\/(?:(fr|ar|en)\/)?admin(?:\/(.*))?$/);

  if (adminMatch) {
    const locale = adminMatch[1] || routing.defaultLocale;
    const subPath = adminMatch[2] || '';
    const isLoginRoute = subPath === 'login' || subPath === 'login/';

    if (!isLoginRoute) {
      const hasValidAdminCookie = await verifyAdminSessionCookieEdge(
        request.cookies.get(ADMIN_SESSION_COOKIE)?.value
      );

      let isAuthorized = hasValidAdminCookie;
      let refreshedTokens: { access_token: string; refresh_token?: string } | undefined;

      if (!isAuthorized) {
        const supaCheck = await verifySupabaseAdminEdge(request);
        isAuthorized = supaCheck.isAdmin;
        refreshedTokens = supaCheck.refreshedTokens;
      }

      if (!isAuthorized) {
        const loginUrl = new URL(`/${locale}/admin/login`, request.url);
        const redirectRes = NextResponse.redirect(loginUrl, { status: 307 });
        redirectRes.cookies.delete(ADMIN_SESSION_COOKIE);
        applyAdminSecurityHeaders(redirectRes);
        return redirectRes;
      }

      const response = intlMiddleware(request);
      if (refreshedTokens?.access_token) {
        response.cookies.set(AUTH_COOKIE, refreshedTokens.access_token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: 60 * 60 * 12,
          path: '/',
        });
      }
      if (refreshedTokens?.refresh_token) {
        response.cookies.set(REFRESH_COOKIE, refreshedTokens.refresh_token, {
          httpOnly: true,
          secure: process.env.NODE_ENV === 'production',
          sameSite: 'lax',
          maxAge: 60 * 60 * 24 * 7,
          path: '/',
        });
      }
      applyAdminSecurityHeaders(response);
      return response;
    }

    const loginResponse = intlMiddleware(request);
    applyAdminSecurityHeaders(loginResponse);
    return loginResponse;
  }

  return intlMiddleware(request);
}

export const config = {
  // Match all pathnames except for
  // - … if they start with `/api`, `/_next` or `/_vercel`
  // - … the ones containing a dot (e.g. `favicon.ico`)
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
