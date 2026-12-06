import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { adminJson, getSupabaseAdmin, guardAdminRequest } from '@/lib/supabase/server';
import { CACHE_TAGS } from '@/lib/supabase/serverCatalog';
import { saveSiteSetting } from '@/lib/settingsStore';
import { logAdminAction } from '@/lib/supabase/audit';
import { getClientIp } from '@/lib/rateLimit';
import { isValidUuid, parseBoundedInt } from '@/lib/admin/validation';

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_games_reorder' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const orderedGames = body.orderedGames;
    const rawCategoryOrder = body.categoryOrder;

    if (!orderedGames || !Array.isArray(orderedGames) || orderedGames.length > 200) {
      return adminJson({ error: 'Format invalide.' }, 400);
    }

    const admin = getSupabaseAdmin();
    let updatedCount = 0;
    for (const game of orderedGames) {
      const sortOrder = parseBoundedInt(game?.sort_order, -100, 10000);
      if (!isValidUuid(game?.id) || sortOrder === null) continue;

      const updateFields: { sort_order: number; category?: string } = { sort_order: sortOrder };
      if (typeof game?.category === 'string' && game.category.trim()) {
        updateFields.category = game.category.trim().slice(0, 50);
      }

      const { error } = await admin
        .from('games')
        .update(updateFields)
        .eq('id', game.id);

      if (error) {
        console.error('Error updating game sort_order:', error);
      } else {
        updatedCount += 1;
      }
    }

    let sanitizedCategories: string[] | undefined;
    if (Array.isArray(rawCategoryOrder)) {
      sanitizedCategories = Array.from(
        new Set(
          rawCategoryOrder
            .filter((c): c is string => typeof c === 'string')
            .map((c) => c.trim().slice(0, 50))
            .filter(Boolean)
        )
      ).slice(0, 50);

      await saveSiteSetting('category_order', sanitizedCategories);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'REORDER_GAMES',
      targetType: 'games',
      details: { count: updatedCount, categoryOrder: sanitizedCategories },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.catalog, 'max');
    revalidateTag(CACHE_TAGS.settings, 'max');
    revalidatePath('/api/games');
    revalidatePath('/fr');
    revalidatePath('/en');
    revalidatePath('/ar');
    return adminJson({ success: true, updatedCount, categoryOrder: sanitizedCategories });
  } catch (err: unknown) {
    console.error('Unexpected games reorder error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
