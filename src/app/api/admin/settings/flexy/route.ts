import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { adminJson, guardAdminRequest } from '@/lib/supabase/server';
import { CACHE_TAGS } from '@/lib/supabase/serverCatalog';
import { logAdminAction } from '@/lib/supabase/audit';
import { getSiteSetting, saveSiteSetting } from '@/lib/settingsStore';
import { DEFAULT_PAYMENT_SETTINGS } from '@/lib/payment-settings';
import { getClientIp } from '@/lib/rateLimit';

const DEFAULT_FLEXY_PHONE = DEFAULT_PAYMENT_SETTINGS.flexy.phone;
const PHONE_REGEX = /^[0-9+\s()-]{8,25}$/;

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const flexyPhone = await getSiteSetting<string>('flexy_phone', DEFAULT_FLEXY_PHONE);
    return adminJson({ flexyPhone });
  } catch {
    return adminJson({ flexyPhone: DEFAULT_FLEXY_PHONE });
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 30, windowMs: 60 * 1000, keyPrefix: 'admin_flexy_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();
    const flexyPhone = typeof body.flexyPhone === 'string' ? body.flexyPhone.trim() : '';

    if (!PHONE_REGEX.test(flexyPhone)) {
      return adminJson({ error: 'Numéro Flexy invalide (8 à 25 chiffres)' }, 400);
    }

    await saveSiteSetting('flexy_phone', flexyPhone);

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'UPDATE_FLEXY_PHONE',
      targetType: 'site_settings',
      details: { flexyPhone },
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.settings, 'max');
    revalidatePath('/api/settings/payments');
    return adminJson({ success: true, flexyPhone });
  } catch (err: unknown) {
    console.error('Admin flexy settings error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
