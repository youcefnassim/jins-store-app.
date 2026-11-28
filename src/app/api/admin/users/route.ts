import { NextRequest } from 'next/server';
import {
  adminJson,
  getConfiguredAdminEmails,
  getSupabaseAdmin,
  guardAdminRequest,
  mapProfile,
} from '@/lib/supabase/server';
import { logAdminAction } from '@/lib/supabase/audit';
import { getClientIp } from '@/lib/rateLimit';
import { isValidUuid } from '@/lib/admin/validation';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('profiles')
      .select('id, full_name, email, role, points, created_at')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching admin users:', error);
      return adminJson({ error: 'Impossible de charger les utilisateurs' }, 500);
    }

    const users = (data || []).map((row) => {
      const mapped = mapProfile(row)!;
      return {
        id: row.id,
        username: mapped.name,
        name: mapped.name,
        email: mapped.email,
        role: mapped.role,
        points: mapped.points,
        created_at: row.created_at,
      };
    });

    return adminJson({ users });
  } catch (err: unknown) {
    console.error('Unexpected admin users GET error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_users_patch' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const { userId, role } = body;

    if (!isValidUuid(userId) || !['user', 'admin'].includes(role)) {
      return adminJson({ error: 'Paramètres invalides' }, 400);
    }

    if (guard.user.id === userId && role !== 'admin') {
      return adminJson(
        { error: 'Action interdite : vous ne pouvez pas révoquer votre propre rôle administrateur.' },
        400
      );
    }

    const admin = getSupabaseAdmin();
    const { data: targetProfile } = await admin
      .from('profiles')
      .select('id, email, role')
      .eq('id', userId)
      .maybeSingle();

    if (!targetProfile) {
      return adminJson({ error: 'Utilisateur introuvable' }, 404);
    }

    const configuredAdmins = getConfiguredAdminEmails();
    if (
      role !== 'admin' &&
      targetProfile.email &&
      configuredAdmins.includes(targetProfile.email.toLowerCase())
    ) {
      return adminJson(
        { error: 'Impossible de révoquer un administrateur protégé par ADMIN_EMAILS.' },
        400
      );
    }

    const { error } = await admin
      .from('profiles')
      .update({ role })
      .eq('id', userId);

    if (error) {
      console.error('Error updating user role:', error);
      return adminJson({ error: 'Échec de la modification du rôle' }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'UPDATE_USER_ROLE',
      targetType: 'profiles',
      targetId: userId,
      details: { targetEmail: targetProfile.email, previousRole: targetProfile.role, newRole: role },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    return adminJson({ success: true });
  } catch (err: unknown) {
    console.error('Unexpected admin users PATCH error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
