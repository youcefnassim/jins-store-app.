import { NextRequest } from 'next/server';
import { revalidatePath } from 'next/cache';
import { adminJson, getSupabaseAdmin, guardAdminRequest } from '@/lib/supabase/server';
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
    if (!orderedGames || !Array.isArray(orderedGames) || orderedGames.length > 200) {
      return adminJson({ error: 'Format invalide.' }, 400);
    }

    const admin = getSupabaseAdmin();
    let updatedCount = 0;
    for (const game of orderedGames) {
      const sortOrder = parseBoundedInt(game?.sort_order, -100, 10000);
      if (!isValidUuid(game?.id) || sortOrder === null) continue;
      const { error } = await admin
        .from('games')
        .update({ sort_order: sortOrder })
        .eq('id', game.id);

      if (error) {
        console.error('Error updating game sort_order:', error);
      } else {
        updatedCount += 1;
      }
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'REORDER_GAMES',
      targetType: 'games',
      details: { count: updatedCount },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidatePath('/api/games');
    return adminJson({ success: true });
  } catch (err: unknown) {
    console.error('Unexpected games reorder error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
