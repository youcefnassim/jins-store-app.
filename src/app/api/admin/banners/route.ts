import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { adminJson, getSupabaseAdmin, guardAdminRequest } from '@/lib/supabase/server';
import { CACHE_TAGS } from '@/lib/supabase/serverCatalog';
import { logAdminAction } from '@/lib/supabase/audit';
import { getClientIp } from '@/lib/rateLimit';
import {
  isValidUuid,
  parseBoundedInt,
  sanitizeSafeImageUrl,
  sanitizeSafeLink,
} from '@/lib/admin/validation';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const admin = getSupabaseAdmin();
    const { data: banners, error } = await admin
      .from('banners')
      .select('*')
      .order('sort_order', { ascending: true });

    if (error) {
      if (
        error.code === '42P01' ||
        (error.message && error.message.toLowerCase().includes('schema cache'))
      ) {
        return adminJson({ banners: [], table_missing: true });
      }
      console.error('Admin banners fetch error:', error);
      return adminJson({ error: 'Impossible de charger les bannières' }, 500);
    }

    return adminJson({ banners: banners || [], table_missing: false });
  } catch (err: unknown) {
    console.error('Unexpected admin banners GET error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 40, windowMs: 60 * 1000, keyPrefix: 'admin_banners_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 150) : '';
    const description = typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';
    const image = sanitizeSafeImageUrl(body.image);
    const link = sanitizeSafeLink(body.link);
    const color = typeof body.color === 'string' ? body.color.trim().slice(0, 60) : '';
    const sort_order = parseBoundedInt(body.sort_order, -100, 1000) ?? 0;

    if (!title || !image) {
      return adminJson({ error: 'Titre et image HTTPS ou locale valides requis' }, 400);
    }

    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('banners')
      .insert([{ title, description, image, link, color, sort_order }])
      .select()
      .single();

    if (error) {
      console.error('Banner insert error:', error);
      return adminJson({ error: 'Échec de création de la bannière' }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'CREATE_BANNER',
      targetType: 'banners',
      targetId: data?.id,
      details: { title },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.banners, 'max');
    revalidatePath('/api/banners');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    return adminJson({ banner: data });
  } catch (err: unknown) {
    console.error('Unexpected banner POST error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 40, windowMs: 60 * 1000, keyPrefix: 'admin_banners_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const id = body.id;
    if (!isValidUuid(id)) return adminJson({ error: 'ID invalide' }, 400);

    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 150) : '';
    const description = typeof body.description === 'string' ? body.description.trim().slice(0, 500) : '';
    const image = sanitizeSafeImageUrl(body.image);
    const link = sanitizeSafeLink(body.link);
    const color = typeof body.color === 'string' ? body.color.trim().slice(0, 60) : '';
    const sort_order = parseBoundedInt(body.sort_order, -100, 1000) ?? 0;

    if (!title || !image) {
      return adminJson({ error: 'Titre et image HTTPS ou locale valides requis' }, 400);
    }

    const admin = getSupabaseAdmin();
    const { data, error } = await admin
      .from('banners')
      .update({ title, description, image, link, color, sort_order })
      .eq('id', id)
      .select()
      .single();

    if (error) {
      console.error('Banner update error:', error);
      return adminJson({ error: 'Échec de modification de la bannière' }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'UPDATE_BANNER',
      targetType: 'banners',
      targetId: id,
      details: { title },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.banners, 'max');
    revalidatePath('/api/banners');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    return adminJson({ banner: data });
  } catch (err: unknown) {
    console.error('Unexpected banner PUT error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      rateLimit: { limit: 40, windowMs: 60 * 1000, keyPrefix: 'admin_banners_mut' },
    });
    if (guard.response) return guard.response;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!isValidUuid(id)) return adminJson({ error: 'ID invalide' }, 400);

    const admin = getSupabaseAdmin();
    const { error } = await admin.from('banners').delete().eq('id', id);
    if (error) {
      console.error('Banner delete error:', error);
      return adminJson({ error: 'Échec de suppression de la bannière' }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'DELETE_BANNER',
      targetType: 'banners',
      targetId: id,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.banners, 'max');
    revalidatePath('/api/banners');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    return adminJson({ success: true });
  } catch (err: unknown) {
    console.error('Unexpected banner DELETE error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
