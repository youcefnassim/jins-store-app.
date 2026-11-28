import { NextRequest } from 'next/server';
import {
  adminJson,
  awardPointsOnce,
  getSupabaseAdmin,
  guardAdminRequest,
} from '@/lib/supabase/server';
import { logAdminAction } from '@/lib/supabase/audit';
import { getClientIp } from '@/lib/rateLimit';
import { isValidUuid, parseBoundedInt } from '@/lib/admin/validation';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const { searchParams } = new URL(request.url);
    const limit = parseBoundedInt(searchParams.get('limit') || 100, 1, 200) ?? 100;
    const page = parseBoundedInt(searchParams.get('page') || 1, 1, 10000) ?? 1;
    const offset = (page - 1) * limit;

    const admin = getSupabaseAdmin();
    const { data, error, count } = await admin
      .from('orders')
      .select('*', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      console.error('Error fetching admin orders:', error);
      return adminJson({ error: 'Impossible de récupérer les commandes' }, 500);
    }

    const enhancedOrders = await Promise.all(
      (data || []).map(async (order) => {
        let signedReceiptUrl = order.receipt_url;

        if (order.receipt_url && !order.receipt_url.startsWith('chargily:')) {
          try {
            let storagePath = order.receipt_url;
            if (storagePath.includes('/receipts/')) {
              storagePath = storagePath.split('/receipts/').pop()?.split('?')[0] || storagePath;
            }

            if (!storagePath.startsWith('http')) {
              const { data: signedData } = await admin.storage
                .from('receipts')
                .createSignedUrl(storagePath, 3600);
              if (signedData?.signedUrl) {
                signedReceiptUrl = signedData.signedUrl;
              }
            }
          } catch {
            // Keep original fallback
          }
        }

        return {
          ...order,
          receipt_url: signedReceiptUrl,
        };
      })
    );

    return adminJson({
      orders: enhancedOrders,
      pagination: {
        page,
        limit,
        total: count ?? enhancedOrders.length,
      },
    });
  } catch (err: unknown) {
    console.error('Admin orders GET error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 60, windowMs: 60 * 1000, keyPrefix: 'admin_orders_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const orderId = body?.orderId;
    const action = body?.action;

    if (!isValidUuid(orderId) || !['approve', 'reject'].includes(action)) {
      return adminJson({ error: 'Paramètres invalides' }, 400);
    }

    const admin = getSupabaseAdmin();
    const { data: order, error: fetchError } = await admin
      .from('orders')
      .select('id, user_id, points_to_award, status, game, package, price')
      .eq('id', orderId)
      .single();

    if (fetchError || !order) {
      return adminJson({ error: 'Commande introuvable' }, 404);
    }

    if (order.status === 'completed' || order.status === 'rejected') {
      return adminJson({ error: 'Commande déjà traitée' }, 409);
    }

    const newStatus = action === 'approve' ? 'completed' : 'rejected';

    // Atomic state guard prevents TOCTOU double-approval race conditions
    const { data: updatedRows, error: updateError } = await admin
      .from('orders')
      .update({ status: newStatus })
      .eq('id', orderId)
      .neq('status', 'completed')
      .neq('status', 'rejected')
      .select('id');

    if (updateError) {
      console.error('Error updating order status:', updateError);
      return adminJson({ error: 'Échec de la mise à jour de la commande' }, 500);
    }

    if (!updatedRows || updatedRows.length === 0) {
      return adminJson({ error: 'Cette commande vient d’être traitée par une autre requête.' }, 409);
    }

    if (action === 'approve' && order.user_id) {
      await awardPointsOnce(admin, order.id, order.user_id, order.points_to_award || 0);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: action === 'approve' ? 'APPROVE_ORDER' : 'REJECT_ORDER',
      targetType: 'orders',
      targetId: orderId,
      details: {
        game: order.game,
        package: order.package,
        price: order.price,
        userId: order.user_id,
      },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    return adminJson({ success: true, status: newStatus });
  } catch (err: unknown) {
    console.error('Admin orders POST error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
