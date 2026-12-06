import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import {
  adminJson,
  getSupabaseAdmin,
  guardAdminRequest,
  mapReview,
} from '@/lib/supabase/server';
import { CACHE_TAGS } from '@/lib/supabase/serverCatalog';
import { logAdminAction } from '@/lib/supabase/audit';
import { getClientIp } from '@/lib/rateLimit';
import { isValidUuid } from '@/lib/admin/validation';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const admin = getSupabaseAdmin();
    const { data: reviews, error } = await admin
      .from('reviews')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Admin reviews GET error:', error);
      return adminJson({ error: 'Impossible de charger les avis' }, 500);
    }

    return adminJson({
      reviews: (reviews || []).map((r) => mapReview(r)),
    });
  } catch (err: unknown) {
    console.error('Unexpected admin reviews GET error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 40, windowMs: 60 * 1000, keyPrefix: 'admin_reviews_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const { id, approved } = body;

    if (!isValidUuid(id) || typeof approved !== 'boolean') {
      return adminJson({ error: 'Paramètres invalides' }, 400);
    }

    const admin = getSupabaseAdmin();
    const { error } = await admin.from('reviews').update({ approved }).eq('id', id);

    if (error) {
      console.error('Admin review PATCH error:', error);
      return adminJson({ error: 'Échec de la modification du statut' }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: approved ? 'APPROVE_REVIEW' : 'UNAPPROVE_REVIEW',
      targetType: 'reviews',
      targetId: id,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.reviews, 'max');
    revalidatePath('/api/reviews');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    return adminJson({ success: true });
  } catch (err: unknown) {
    console.error('Unexpected admin review PATCH error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      rateLimit: { limit: 40, windowMs: 60 * 1000, keyPrefix: 'admin_reviews_mut' },
    });
    if (guard.response) return guard.response;

    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!isValidUuid(id)) {
      return adminJson({ error: "ID de l'avis invalide." }, 400);
    }

    const admin = getSupabaseAdmin();
    const { error } = await admin.from('reviews').delete().eq('id', id);

    if (error) {
      console.error('Admin review DELETE error:', error);
      return adminJson({ error: "Échec de suppression de l'avis" }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'DELETE_REVIEW',
      targetType: 'reviews',
      targetId: id,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.reviews, 'max');
    revalidatePath('/api/reviews');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    return adminJson({ success: true });
  } catch (err: unknown) {
    console.error('Unexpected admin review DELETE error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
