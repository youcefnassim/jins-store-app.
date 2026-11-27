import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { AUTH_COOKIE, ADMIN_SESSION_COOKIE, authCookieOptions, createAdminToken, getSupabaseAnon, getSupabaseAdmin } from '@/lib/supabase/server';
import { checkRateLimit } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const MASTER_PASSWORD = process.env.ADMIN_MASTER_PASSWORD || 'JinStore2026!';

function safeMatchesMasterPassword(input: string): boolean {
  const a = Buffer.from(input, 'utf8');
  const b = Buffer.from(MASTER_PASSWORD, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: NextRequest) {
  const rateLimitResponse = checkRateLimit(request, {
    limit: 5,
    windowMs: 15 * 60 * 1000,
    keyPrefix: 'admin_login',
  });
  if (rateLimitResponse) return rateLimitResponse;

  if (!process.env.ADMIN_MASTER_PASSWORD && process.env.NODE_ENV === 'production') {
    console.warn('[Security] ADMIN_MASTER_PASSWORD is using the default fallback in production. Set ADMIN_MASTER_PASSWORD in environment variables.');
  }

  try {
    const { email, password } = await request.json();

    if (!email || !password) {
      return NextResponse.json({ error: 'Email et mot de passe requis' }, { status: 400 });
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const cleanPassword = String(password).trim();
    const supabaseAnon = getSupabaseAnon();
    const supabaseAdmin = getSupabaseAdmin();

    const adminEmails = (process.env.ADMIN_EMAILS || process.env.ADMIN_EMAIL || 'ramziotaku1@gmail.com,youcefnassim60@gmail.com,admin@jins-store.com')
      .toLowerCase()
      .split(',')
      .map((e) => e.trim())
      .filter(Boolean);

    const isEnvAdmin = adminEmails.includes(cleanEmail);

    // A. Check if Master Password is used for a configured admin
    if (safeMatchesMasterPassword(cleanPassword) && isEnvAdmin) {
      const adminToken = createAdminToken(cleanEmail);
      let userId: string = cleanEmail;

      const { data: profile } = await supabaseAdmin
        .from('profiles')
        .select('id, role')
        .eq('email', cleanEmail)
        .single();

      if (profile) {
        userId = profile.id;
        if (profile.role !== 'admin') {
          try {
            await supabaseAdmin.from('profiles').update({ role: 'admin' }).eq('id', profile.id);
          } catch (e) {
            console.warn('Could not update role:', e);
          }
        }
      }

      const response = NextResponse.json({
        success: true,
        user: { id: userId, email: cleanEmail },
        role: 'admin',
      });

      // Set HMAC-signed admin session cookie (email:signature)
      response.cookies.set(
        ADMIN_SESSION_COOKIE,
        `${cleanEmail}:${adminToken}`,
        authCookieOptions()
      );

      return response;
    }

    // B. Authenticate user via standard Supabase Auth
    const { data: authData, error: authError } = await supabaseAnon.auth.signInWithPassword({
      email: cleanEmail,
      password: cleanPassword,
    });

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: 'Identifiants administrateur incorrects.' },
        { status: 401 }
      );
    }

    const user = authData.user;
    const userId = user.id;
    const userEmail = user.email || cleanEmail;
    const token = authData.session?.access_token || null;

    // Check admin role
    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (isEnvAdmin && profile?.role !== 'admin') {
      try {
        await supabaseAdmin.from('profiles').update({ role: 'admin' }).eq('id', user.id);
      } catch (e) {
        console.warn('Could not update profile to admin:', e);
      }
    }

    if (profile?.role !== 'admin' && !isEnvAdmin) {
      return NextResponse.json(
        { error: "Accès refusé. Ce compte n'a pas les privilèges administrateur." },
        { status: 403 }
      );
    }

    // Set secure auth cookie for regular Supabase auth
    const response = NextResponse.json({
      success: true,
      user: { id: userId, email: userEmail },
      role: 'admin',
    });

    if (token) {
      response.cookies.set(AUTH_COOKIE, token, authCookieOptions());
    }

    return response;
  } catch (err: unknown) {
    console.error('Admin login API error:', err);
    return NextResponse.json({ error: 'Erreur lors de la connexion' }, { status: 500 });
  }
}
