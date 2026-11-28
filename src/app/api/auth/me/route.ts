import { NextRequest, NextResponse } from 'next/server';
import {
  AUTH_COOKIE,
  ADMIN_SESSION_COOKIE,
  REFRESH_COOKIE,
  authCookieOptions,
  getConfiguredAdminEmails,
  getSupabaseAnon,
  getSupabaseAdmin,
  hasServiceRoleKey,
  mapProfile,
  parseAdminSessionCookie,
  resolveAdminUuid,
  verifyAdminToken,
} from '@/lib/supabase/server';

export async function GET(request: NextRequest) {
  try {
    const adminEmails = getConfiguredAdminEmails();

    // 1. Check for HMAC-signed admin session cookie
    const parsedAdmin = parseAdminSessionCookie(request.cookies.get(ADMIN_SESSION_COOKIE)?.value);
    if (parsedAdmin && adminEmails.includes(parsedAdmin.email) && verifyAdminToken(parsedAdmin.token, parsedAdmin.email)) {
      const realId = await resolveAdminUuid(parsedAdmin.email);
      return NextResponse.json({
        user: { id: realId || parsedAdmin.email, email: parsedAdmin.email },
        profile: {
          id: realId || parsedAdmin.email,
          email: parsedAdmin.email,
          name: 'Administrateur',
          full_name: 'Administrateur',
          role: 'admin',
          points: 9999,
        },
      });
    }

    const token = request.cookies.get(AUTH_COOKIE)?.value;
    const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;

    if (!token && !refreshToken) {
      return NextResponse.json({ user: null, profile: null });
    }

    const supabase = getSupabaseAnon();
    let user = null;
    let newAccessToken: string | null = null;
    let newRefreshToken: string | null = null;

    if (token) {
      const { data, error } = await supabase.auth.getUser(token);
      if (!error && data?.user) {
        user = data.user;
      }
    }

    // If access token expired or missing, attempt refresh using refresh_token
    if (!user && refreshToken) {
      const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession({
        refresh_token: refreshToken,
      });

      if (!refreshError && refreshed.session?.user) {
        user = refreshed.session.user;
        newAccessToken = refreshed.session.access_token;
        newRefreshToken = refreshed.session.refresh_token;
      }
    }

    // If both failed, delete cookies and return null
    if (!user) {
      const response = NextResponse.json({ user: null, profile: null });
      response.cookies.delete(AUTH_COOKIE);
      response.cookies.delete(REFRESH_COOKIE);
      response.cookies.delete(ADMIN_SESSION_COOKIE);
      return response;
    }

    const supabaseAdmin = getSupabaseAdmin();
    let profileRow = null;

    try {
      const { data } = await supabaseAdmin
        .from('profiles')
        .select('role, points, full_name, email')
        .eq('id', user.id)
        .maybeSingle();
      profileRow = data;
    } catch {
      const { data } = await supabase
        .from('profiles')
        .select('role, points, full_name, email')
        .eq('id', user.id)
        .maybeSingle();
      profileRow = data;
    }

    let profile = mapProfile(profileRow);

    if (!profile && hasServiceRoleKey()) {
      const { data: created } = await supabaseAdmin
        .from('profiles')
        .upsert({
          id: user.id,
          email: user.email || '',
          full_name: user.user_metadata?.full_name || '',
          role: 'user',
          points: 0,
        })
        .select('role, points, full_name, email')
        .maybeSingle();
      profile = mapProfile(created);
    }

    const isConfiguredAdmin = Boolean(user.email && adminEmails.includes(user.email.toLowerCase()));

    if (isConfiguredAdmin && profile && profile.role !== 'admin') {
      profile.role = 'admin';
      if (hasServiceRoleKey()) {
        try {
          await supabaseAdmin.from('profiles').update({ role: 'admin' }).eq('id', user.id);
        } catch {}
      }
    }

    const response = NextResponse.json({
      user: { id: user.id, email: user.email },
      profile,
    });

    if (newAccessToken) {
      response.cookies.set(AUTH_COOKIE, newAccessToken, authCookieOptions());
    }
    if (newRefreshToken) {
      response.cookies.set(REFRESH_COOKIE, newRefreshToken, authCookieOptions(60 * 60 * 24 * 30));
    }

    return response;
  } catch (err: unknown) {
    console.error('Error fetching current user:', err);
    return NextResponse.json({ user: null, profile: null });
  }
}
