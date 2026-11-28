import { NextRequest } from 'next/server';
import { timingSafeEqual } from 'crypto';
import {
  AUTH_COOKIE,
  ADMIN_SESSION_COOKIE,
  REFRESH_COOKIE,
  DEFAULT_ADMIN_SESSION_TTL_SECONDS,
  adminJson,
  authCookieOptions,
  createAdminToken,
  getConfiguredAdminEmails,
  getAdminSigningSecret,
  getSupabaseAdmin,
  getSupabaseAnon,
  hasServiceRoleKey,
  isStrongSecret,
  verifySameOrigin,
} from '@/lib/supabase/server';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { logAdminAction } from '@/lib/supabase/audit';

export const dynamic = 'force-dynamic';

function safeMatchesMasterPassword(input: string, configuredMaster: string): boolean {
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(configuredMaster, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  if (!verifySameOrigin(request)) {
    return adminJson({ error: 'Requête cross-origin refusée.' }, 403);
  }

  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return adminJson({ error: 'Content-Type application/json requis.' }, 415);
  }

  // 1. Strict IP rate limit
  const ipLimitResponse = checkRateLimit(request, {
    limit: 5,
    windowMs: 15 * 60 * 1000,
    keyPrefix: 'admin_login_ip',
  });
  if (ipLimitResponse) return ipLimitResponse;

  const clientIp = getClientIp(request);
  const userAgent = request.headers.get('user-agent');

  try {
    const body = await request.json();
    if (typeof body?.email !== 'string' || typeof body?.password !== 'string') {
      return adminJson({ error: 'Email et mot de passe valides requis' }, 400);
    }

    const cleanEmail = body.email.trim().toLowerCase();
    const rawPassword = body.password;

    if (!cleanEmail || !rawPassword || cleanEmail.length > 200 || rawPassword.length > 500) {
      return adminJson({ error: 'Email et mot de passe requis' }, 400);
    }

    // 2. Per-email rate limit (blocks distributed brute-force across IPs)
    const emailLimitResponse = checkRateLimit(request, {
      limit: 5,
      windowMs: 15 * 60 * 1000,
      keyPrefix: 'admin_login_email',
      identifier: cleanEmail,
    });
    if (emailLimitResponse) return emailLimitResponse;

    const supabaseAnon = getSupabaseAnon();
    const supabaseAdmin = getSupabaseAdmin();
    const adminEmails = getConfiguredAdminEmails();
    const isEnvAdmin = adminEmails.includes(cleanEmail);

    // A. Master Password authentication — enabled ONLY when strongly configured in env vars (zero hardcoded fallback)
    const configuredMaster = process.env.ADMIN_MASTER_PASSWORD;
    const hasSigningSecret = Boolean(getAdminSigningSecret());

    if (
      isStrongSecret(configuredMaster) &&
      hasSigningSecret &&
      isEnvAdmin &&
      safeMatchesMasterPassword(rawPassword.trim(), configuredMaster.trim())
    ) {
      const adminToken = createAdminToken(cleanEmail, DEFAULT_ADMIN_SESSION_TTL_SECONDS);
      let userId: string | null = null;

      if (hasServiceRoleKey()) {
        const { data: profile } = await supabaseAdmin
          .from('profiles')
          .select('id, role')
          .eq('email', cleanEmail)
          .maybeSingle();

        if (profile?.id) {
          userId = profile.id;
          if (profile.role !== 'admin') {
            try {
              await supabaseAdmin.from('profiles').update({ role: 'admin' }).eq('id', profile.id);
            } catch (e) {
              console.warn('Could not update profile role:', e);
            }
          }
        }
      }

      await logAdminAction({
        adminId: userId,
        adminEmail: cleanEmail,
        action: 'ADMIN_LOGIN_SUCCESS',
        targetType: 'auth',
        details: { method: 'master_password' },
        ipAddress: clientIp,
        userAgent,
      });

      const response = adminJson({
        success: true,
        user: { id: userId || cleanEmail, email: cleanEmail },
        role: 'admin',
      });

      response.cookies.set(
        ADMIN_SESSION_COOKIE,
        `${cleanEmail}:${adminToken}`,
        authCookieOptions(DEFAULT_ADMIN_SESSION_TTL_SECONDS)
      );

      return response;
    }

    // B. Standard Supabase Auth (verified password + JWT + admin role check)
    const { data: authData, error: authError } = await supabaseAnon.auth.signInWithPassword({
      email: cleanEmail,
      password: rawPassword,
    });

    if (authError || !authData.user) {
      await logAdminAction({
        adminEmail: cleanEmail,
        action: 'ADMIN_LOGIN_FAILED',
        targetType: 'auth',
        details: { reason: 'invalid_credentials' },
        ipAddress: clientIp,
        userAgent,
      });
      return adminJson({ error: 'Identifiants administrateur incorrects.' }, 401);
    }

    const user = authData.user;
    const userId = user.id;
    const userEmail = (user.email || cleanEmail).toLowerCase();
    const token = authData.session?.access_token || null;
    const refreshToken = authData.session?.refresh_token || null;

    // Verify admin privilege from DB (preferring service-role client)
    let dbRole: string | null = null;
    if (hasServiceRoleKey()) {
      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      dbRole = profile?.role ?? null;
    }

    if (isEnvAdmin && hasServiceRoleKey() && dbRole !== 'admin') {
      try {
        await supabaseAdmin.from('profiles').update({ role: 'admin' }).eq('id', user.id);
        dbRole = 'admin';
      } catch (e) {
        console.warn('Could not update profile to admin:', e);
      }
    }

    if (dbRole !== 'admin' && !isEnvAdmin) {
      await logAdminAction({
        adminId: userId,
        adminEmail: userEmail,
        action: 'ADMIN_LOGIN_DENIED',
        targetType: 'auth',
        details: { reason: 'not_admin' },
        ipAddress: clientIp,
        userAgent,
      });
      return adminJson(
        { error: "Accès refusé. Ce compte n'a pas les privilèges administrateur." },
        403
      );
    }

    await logAdminAction({
      adminId: userId,
      adminEmail: userEmail,
      action: 'ADMIN_LOGIN_SUCCESS',
      targetType: 'auth',
      details: { method: 'supabase_password' },
      ipAddress: clientIp,
      userAgent,
    });

    const response = adminJson({
      success: true,
      user: { id: userId, email: userEmail },
      role: 'admin',
    });

    if (token) {
      response.cookies.set(AUTH_COOKIE, token, authCookieOptions(60 * 60 * 12));
    }
    if (refreshToken) {
      response.cookies.set(REFRESH_COOKIE, refreshToken, authCookieOptions(60 * 60 * 24 * 7));
    }

    return response;
  } catch (err: unknown) {
    console.error('Admin login API error:', err);
    return adminJson({ error: 'Erreur lors de la connexion' }, 500);
  }
}
