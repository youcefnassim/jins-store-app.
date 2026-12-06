import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { adminJson, guardAdminRequest } from '@/lib/supabase/server';
import { CACHE_TAGS } from '@/lib/supabase/serverCatalog';
import { logAdminAction } from '@/lib/supabase/audit';
import { saveSiteSetting } from '@/lib/settingsStore';
import { getClientIp } from '@/lib/rateLimit';
import { parseBoundedNumber } from '@/lib/admin/validation';

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_currency_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const usd = parseBoundedNumber(body.USD ?? body.usd, 50, 2000);
    const eur = parseBoundedNumber(body.EUR ?? body.eur, 50, 2000);

    if (usd === null || eur === null) {
      return adminJson(
        { error: 'Taux de change invalides (attendus entre 50 et 2000 DZD)' },
        400
      );
    }

    const rates = { USD: Math.round(usd * 100) / 100, EUR: Math.round(eur * 100) / 100, DZD: 1 };

    const saveRes = await saveSiteSetting('currency_rates', rates);
    if (!saveRes.success) {
      return adminJson({ error: saveRes.error || 'Échec de sauvegarde des taux' }, 500);
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'UPDATE_CURRENCY_RATES',
      targetType: 'site_settings',
      details: rates,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.settings, 'max');
    revalidatePath('/api/settings/currency');
    return adminJson({ success: true, rates });
  } catch (err: unknown) {
    console.error('Admin currency rates error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
