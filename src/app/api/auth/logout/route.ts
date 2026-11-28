import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE, ADMIN_SESSION_COOKIE, REFRESH_COOKIE, checkAdminAuth } from '@/lib/supabase/server';
import { logAdminAction } from '@/lib/supabase/audit';
import { getClientIp } from '@/lib/rateLimit';

export async function POST(request: NextRequest) {
  try {
    const auth = await checkAdminAuth(request);
    if (auth.user) {
      await logAdminAction({
        adminId: auth.user.id,
        adminEmail: auth.user.email || 'admin',
        action: 'ADMIN_LOGOUT',
        targetType: 'auth',
        ipAddress: getClientIp(request),
        userAgent: request.headers.get('user-agent'),
      });
    }
  } catch {
    // Non-blocking audit log on logout
  }

  const response = NextResponse.json({ success: true });
  const clearOptions = {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax' as const,
    maxAge: 0,
    path: '/',
  };
  response.cookies.set(AUTH_COOKIE, '', clearOptions);
  response.cookies.set(ADMIN_SESSION_COOKIE, '', clearOptions);
  response.cookies.set(REFRESH_COOKIE, '', clearOptions);
  return response;
}
