import { NextRequest } from 'next/server';
import { adminJson, getSupabaseAdmin, guardAdminRequest } from '@/lib/supabase/server';
import { logAdminAction } from '@/lib/supabase/audit';
import { getClientIp } from '@/lib/rateLimit';
import { isValidUuid, parseBoundedInt } from '@/lib/admin/validation';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const admin = getSupabaseAdmin();
    const { data: promos, error } = await admin
      .from('promo_codes')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Admin promo GET error:', error);
      return adminJson({ error: 'Impossible de charger les codes promo' }, 500);
    }
    return adminJson({ promos: promos || [] });
  } catch (err: unknown) {
    console.error('Unexpected admin promo GET error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_promo_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const code = typeof body.code === 'string' ? body.code.toUpperCase().trim() : '';
    const discount = parseBoundedInt(body.discount_percentage, 1, 100);
    const maxUses = parseBoundedInt(body.max_uses, 1, 1_000_000);

    if (!code || !/^[A-Z0-9_-]{2,30}$/.test(code)) {
      return adminJson({ error: 'Code promo invalide (2 à 30 caractères alphanumériques)' }, 400);
    }
    if (discount === null) {
      return adminJson({ error: 'Pourcentage de réduction invalide (entre 1% et 100%)' }, 400);
    }
    if (maxUses === null) {
      return adminJson({ error: "Nombre d'utilisations maximum invalide" }, 400);
    }

    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('promo_codes')
      .insert([
        {
          code,
          discount_percentage: discount,
          max_uses: maxUses,
          current_uses: 0,
          active: true,
        },
      ])
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        return adminJson({ error: 'Ce code promo existe déjà' }, 400);
      }
      console.error('Promo insert error:', error);
      return adminJson({ error: 'Échec de la création du code promo' }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'CREATE_PROMO',
      targetType: 'promo_codes',
      targetId: data?.id,
      details: { code, discount, maxUses },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    return adminJson({ success: true, promo: data });
  } catch (err: unknown) {
    console.error('Unexpected promo POST error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_promo_mut' },
    });
    if (guard.response) return guard.response;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!isValidUuid(id)) return adminJson({ error: 'ID invalide' }, 400);

    const admin = getSupabaseAdmin();
    const { error } = await admin.from('promo_codes').delete().eq('id', id);
    if (error) {
      console.error('Promo delete error:', error);
      return adminJson({ error: 'Échec de la suppression' }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'DELETE_PROMO',
      targetType: 'promo_codes',
      targetId: id,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    return adminJson({ success: true });
  } catch (err: unknown) {
    console.error('Unexpected promo DELETE error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_promo_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const { id, active } = body;
    if (!isValidUuid(id) || typeof active !== 'boolean') {
      return adminJson({ error: 'Paramètres invalides' }, 400);
    }

    const admin = getSupabaseAdmin();
    const { error } = await admin.from('promo_codes').update({ active }).eq('id', id);
    if (error) {
      console.error('Promo patch error:', error);
      return adminJson({ error: 'Échec de la mise à jour' }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: active ? 'ACTIVATE_PROMO' : 'DEACTIVATE_PROMO',
      targetType: 'promo_codes',
      targetId: id,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    return adminJson({ success: true });
  } catch (err: unknown) {
    console.error('Unexpected promo PATCH error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
