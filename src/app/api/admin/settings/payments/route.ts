import { NextRequest } from 'next/server';
import { revalidatePath, revalidateTag } from 'next/cache';
import { adminJson, guardAdminRequest } from '@/lib/supabase/server';
import { CACHE_TAGS } from '@/lib/supabase/serverCatalog';
import { logAdminAction } from '@/lib/supabase/audit';
import { DEFAULT_PAYMENT_SETTINGS, PaymentAccountsSettings } from '@/lib/payment-settings';
import { getSiteSetting, getSiteSettingWithStatus, saveSiteSetting } from '@/lib/settingsStore';
import { getClientIp } from '@/lib/rateLimit';
import { parseBoundedNumber } from '@/lib/admin/validation';

async function loadPaymentSettings(): Promise<{ settings: PaymentAccountsSettings; tableMissing?: boolean }> {
  const paySaved = await getSiteSettingWithStatus<PaymentAccountsSettings | null>('payment_accounts', null);
  const flexyPhone = await getSiteSetting<string | null>('flexy_phone', null);
  const whatsapp = await getSiteSetting<string | null>('whatsapp', null);

  const parsed: PaymentAccountsSettings = {
    ...DEFAULT_PAYMENT_SETTINGS,
    ...(paySaved.value || {}),
    baridimob: { ...DEFAULT_PAYMENT_SETTINGS.baridimob, ...(paySaved.value?.baridimob || {}) },
    ccp: { ...DEFAULT_PAYMENT_SETTINGS.ccp, ...(paySaved.value?.ccp || {}) },
    redotpay: { ...DEFAULT_PAYMENT_SETTINGS.redotpay, ...(paySaved.value?.redotpay || {}) },
    flexy: { ...DEFAULT_PAYMENT_SETTINGS.flexy, ...(paySaved.value?.flexy || {}) },
    whatsapp: whatsapp || paySaved.value?.whatsapp || DEFAULT_PAYMENT_SETTINGS.whatsapp,
  };

  if (flexyPhone) {
    parsed.flexy.phone = flexyPhone;
  }

  return { settings: parsed, tableMissing: paySaved.tableMissing };
}

export async function GET(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request);
    if (guard.response) return guard.response;

    const { settings, tableMissing } = await loadPaymentSettings();
    return adminJson({ settings, tableMissing });
  } catch (err: unknown) {
    console.error('Admin get payment settings error:', err);
    return adminJson({ settings: DEFAULT_PAYMENT_SETTINGS });
  }
}

export async function POST(request: NextRequest) {
  try {
    const guard = await guardAdminRequest(request, {
      requireJson: true,
      rateLimit: { limit: 25, windowMs: 60 * 1000, keyPrefix: 'admin_payments_mut' },
    });
    if (guard.response) return guard.response;

    const body = await request.json();

    const feePercent = parseBoundedNumber(
      body.flexy?.feePercent ?? DEFAULT_PAYMENT_SETTINGS.flexy.feePercent,
      0,
      100
    );
    const defaultMarginPercent = parseBoundedNumber(
      body.defaultMarginPercent ?? DEFAULT_PAYMENT_SETTINGS.defaultMarginPercent,
      1,
      100
    );

    if (feePercent === null || defaultMarginPercent === null) {
      return adminJson(
        { error: 'Pourcentages invalides (frais Flexy 0-100%, marge 1-100%)' },
        400
      );
    }

    const cleanField = (val: unknown, fallback: string, maxLen = 64) => {
      if (typeof val !== 'string') return fallback;
      const trimmed = val.trim().slice(0, maxLen);
      return trimmed || fallback;
    };

    const settingsPayload: PaymentAccountsSettings = {
      baridimob: {
        rip: cleanField(body.baridimob?.rip, DEFAULT_PAYMENT_SETTINGS.baridimob.rip, 40),
        holder: cleanField(body.baridimob?.holder, DEFAULT_PAYMENT_SETTINGS.baridimob.holder, 80),
      },
      ccp: {
        account: cleanField(body.ccp?.account, DEFAULT_PAYMENT_SETTINGS.ccp.account, 30),
        cle: cleanField(body.ccp?.cle, DEFAULT_PAYMENT_SETTINGS.ccp.cle, 10),
        holder: cleanField(body.ccp?.holder, DEFAULT_PAYMENT_SETTINGS.ccp.holder, 80),
      },
      redotpay: {
        id: cleanField(body.redotpay?.id, DEFAULT_PAYMENT_SETTINGS.redotpay.id, 40),
      },
      flexy: {
        phone: cleanField(body.flexy?.phone, DEFAULT_PAYMENT_SETTINGS.flexy.phone, 25),
        feePercent,
      },
      whatsapp: cleanField(body.whatsapp, DEFAULT_PAYMENT_SETTINGS.whatsapp || '+213550000000', 25),
      defaultMarginPercent,
    };

    const saveRes = await saveSiteSetting('payment_accounts', settingsPayload);
    await saveSiteSetting('flexy_phone', settingsPayload.flexy.phone);
    if (settingsPayload.whatsapp) {
      await saveSiteSetting('whatsapp', settingsPayload.whatsapp);
    }

    if (!saveRes.success) {
      const isMissing =
        saveRes.code === 'PGRST205' ||
        saveRes.code === '42P01' ||
        saveRes.error?.includes('does not exist');
      const isRlsDenied = saveRes.code === '42501';
      return adminJson(
        {
          success: false,
          error: isMissing
            ? "Attention : La table 'site_settings' n'est pas encore créée dans Supabase. Vos modifications ne persisteront pas tant que la migration SQL n'est pas exécutée."
            : isRlsDenied
            ? "Accès refusé par Supabase (RLS) : assurez-vous que SUPABASE_SERVICE_ROLE_KEY est configurée."
            : saveRes.error || "Erreur d'écriture dans la base de données",
          tableMissing: isMissing,
          settings: settingsPayload,
        },
        400
      );
    }

    await logAdminAction({
      adminId: guard.user.id,
      adminEmail: guard.user.email || 'admin',
      action: 'UPDATE_PAYMENT_SETTINGS',
      targetType: 'site_settings',
      details: settingsPayload as unknown as Record<string, unknown>,
      ipAddress: getClientIp(request),
      userAgent: request.headers.get('user-agent'),
    });

    revalidateTag(CACHE_TAGS.settings, 'max');
    revalidatePath('/api/settings/payments');
    return adminJson({ success: true, settings: settingsPayload });
  } catch (err: unknown) {
    console.error('Admin save payment settings error:', err);
    return adminJson({ error: 'Erreur interne du serveur' }, 500);
  }
}
