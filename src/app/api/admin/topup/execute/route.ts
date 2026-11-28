import { NextRequest } from 'next/server';
import {
  adminJson,
  awardPointsOnce,
  getSupabaseAdmin,
  guardAdminRequest,
} from '@/lib/supabase/server';
import { logAdminAction } from '@/lib/supabase/audit';
import { getActiveTopupProvider } from '@/lib/topup';
import { sendDiscordTopupDelivered } from '@/lib/discord/webhook';
import { getClientIp } from '@/lib/rateLimit';
import { isValidUuid } from '@/lib/admin/validation';

// In-process concurrency lock prevents duplicate MooGold dispatches on simultaneous requests
const inFlightTopups = new Set<string>();

export async function POST(request: NextRequest) {
  let lockedOrderId: string | null = null;

  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 20, windowMs: 60 * 1000, keyPrefix: 'admin_topup_exec' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const orderId = body?.orderId;
    const zoneId = typeof body?.zoneId === 'string' ? body.zoneId.trim().slice(0, 64) : undefined;

    if (!isValidUuid(orderId)) {
      return adminJson({ error: 'orderId invalide' }, 400);
    }

    if (inFlightTopups.has(orderId)) {
      return adminJson(
        { error: 'Une recharge est déjà en cours d’exécution pour cette commande.' },
        409
      );
    }

    inFlightTopups.add(orderId);
    lockedOrderId = orderId;

    const admin = getSupabaseAdmin();
    const { data: order, error: orderError } = await admin
      .from('orders')
      .select('*')
      .eq('id', orderId)
      .single();

    if (orderError || !order) {
      return adminJson({ error: 'Commande introuvable' }, 404);
    }

    if (order.status === 'completed' || order.status === 'rejected') {
      return adminJson(
        { error: 'Cette commande a déjà été complétée ou clôturée.' },
        409
      );
    }

    if (order.game === 'Cart Multiple Items') {
      return adminJson(
        { error: 'Les commandes panier multi-articles doivent être traitées manuellement.' },
        400
      );
    }

    const rawPkg = String(order.package || '').trim();
    const qtyMatch = rawPkg.match(/\(x(\d+)\)$/i);
    const quantity = qtyMatch ? Math.max(1, Math.min(10, parseInt(qtyMatch[1], 10))) : 1;
    const baseLabel = rawPkg.replace(/\s*\(x\d+\)$/i, '').trim();

    let resolvedPackageCode: string | undefined = order.package_code || undefined;
    let resolvedCategory: number | undefined;
    let resolvedGameSlug: string | undefined;

    const { data: gamesList } = await admin
      .from('games')
      .select('id, name, slug, packages:game_packages(id, label, provider_code, provider_category)');

    if (Array.isArray(gamesList)) {
      const targetGame = String(order.game || '').toLowerCase().trim();
      const matchedGame = gamesList.find(
        (g) =>
          g.slug?.toLowerCase() === targetGame ||
          g.name?.toLowerCase() === targetGame
      );

      if (matchedGame) {
        resolvedGameSlug = matchedGame.slug;
        const pkgs = Array.isArray(matchedGame.packages) ? matchedGame.packages : [];
        const matchedPkg =
          (order.package_id && pkgs.find((p) => p.id === order.package_id)) ||
          pkgs.find((p) => String(p.label || '').toLowerCase().trim() === baseLabel.toLowerCase());

        if (matchedPkg) {
          if (!resolvedPackageCode && matchedPkg.provider_code) {
            resolvedPackageCode = String(matchedPkg.provider_code);
          }
          if (typeof matchedPkg.provider_category === 'number') {
            resolvedCategory = matchedPkg.provider_category;
          }
        }
      }
    }

    const provider = getActiveTopupProvider();

    const topupResult = await provider.executeTopup({
      orderId: order.id,
      game: order.game,
      gameSlug: resolvedGameSlug,
      package: baseLabel,
      packageCode: resolvedPackageCode,
      category: resolvedCategory,
      quantity,
      playerId: order.player_id,
      zoneId: zoneId || order.zone_id || undefined,
      amount: parseFloat(order.price) || 0,
    });

    if (!topupResult.success) {
      await logAdminAction({
        adminId: guard.user.id,
        adminEmail: guard.user.email || 'admin',
        action: 'AUTO_TOPUP_FAILED',
        targetType: 'orders',
        targetId: orderId,
        details: {
          provider: topupResult.provider,
          message: topupResult.message,
        },
        ipAddress: getClientIp(request),
        userAgent: request.headers.get('user-agent'),
      });

      return adminJson(
        {
          success: false,
          error: topupResult.message || 'Échec de la recharge auprès du fournisseur',
          provider: topupResult.provider,
        },
        422
      );
    }

    const { error: updateError } = await admin
      .from('orders')
      .update({ status: 'completed' })
      .eq('id', orderId)
      .neq('status', 'completed');

    if (updateError) {
      console.error('Error updating order status after topup:', updateError);
    }

    if (order.user_id && order.points_to_award) {
      await awardPointsOnce(admin, order.id, order.user_id, order.points_to_award);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'APPROVE_ORDER',
      targetType: 'orders',
      targetId: orderId,
      details: {
        method: 'AUTO_TOPUP_API',
        provider: topupResult.provider,
        transactionId: topupResult.transactionId,
        packageCode: resolvedPackageCode || null,
        game: order.game,
        player_id: order.player_id,
        price: order.price,
      },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    sendDiscordTopupDelivered({
      orderId: order.id,
      game: order.game,
      package: order.package,
      playerId: order.player_id,
      provider: topupResult.provider,
      transactionId: topupResult.transactionId,
      status: topupResult.status,
    }).catch(console.error);

    return adminJson({
      success: true,
      topup: topupResult,
    });
  } catch (err: unknown) {
    console.error('Auto topup execution route error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  } finally {
    if (lockedOrderId) {
      inFlightTopups.delete(lockedOrderId);
    }
  }
}
