import { NextRequest } from 'next/server';
import { adminJson, getSupabaseAdmin, guardAdminRequest } from '@/lib/supabase/server';
import { getRecentAuditLogs } from '@/lib/supabase/audit';

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const logs = await getRecentAuditLogs(50);

    // Server-side authenticated order log synthesis (removes unauthenticated client-side Supabase queries)
    let recentOrders: Array<{
      id: string;
      game?: string | null;
      status: string;
      created_at: string;
      customerLabel: string;
    }> = [];

    try {
      const admin = getSupabaseAdmin();
      const { data: ordersData } = await admin
        .from('orders')
        .select('id, game, status, created_at, profiles(email, full_name)')
        .order('created_at', { ascending: false })
        .limit(30);

      if (Array.isArray(ordersData)) {
        type Row = {
          id: string;
          game?: string | null;
          status: string;
          created_at: string;
          profiles?:
            | { email?: string | null; full_name?: string | null }
            | Array<{ email?: string | null; full_name?: string | null }>
            | null;
        };
        recentOrders = (ordersData as Row[]).map((o) => {
          const prof = Array.isArray(o.profiles) ? o.profiles[0] : o.profiles;
          const label =
            prof?.full_name ||
            prof?.email?.split('@')[0] ||
            'Un client';
          return {
            id: o.id,
            game: o.game,
            status: o.status,
            created_at: o.created_at,
            customerLabel: label,
          };
        });
      }
    } catch {
      recentOrders = [];
    }

    return adminJson({ logs, recentOrders });
  } catch (err: unknown) {
    console.error('Error fetching admin logs:', err);
    return adminJson({ error: 'Impossible de récupérer les journaux' }, 500);
  }
}
