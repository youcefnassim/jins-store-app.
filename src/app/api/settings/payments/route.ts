import { NextResponse } from 'next/server';
import { getSiteSetting } from '@/lib/settingsStore';
import { PaymentAccountsSettings, DEFAULT_PAYMENT_SETTINGS } from '@/lib/payment-settings';

export type { PaymentAccountsSettings };
export { DEFAULT_PAYMENT_SETTINGS };

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function toPublicPaymentSettings(settings: PaymentAccountsSettings) {
  return {
    baridimob: settings.baridimob,
    ccp: settings.ccp,
    redotpay: settings.redotpay,
    flexy: settings.flexy,
    whatsapp: settings.whatsapp,
  };
}

export async function GET() {
  try {
    const paySaved = await getSiteSetting<PaymentAccountsSettings | null>('payment_accounts', null);
    const flexyPhone = await getSiteSetting<string | null>('flexy_phone', null);
    const whatsapp = await getSiteSetting<string | null>('whatsapp', null);

    const parsed: PaymentAccountsSettings = {
      ...DEFAULT_PAYMENT_SETTINGS,
      ...(paySaved || {}),
      baridimob: { ...DEFAULT_PAYMENT_SETTINGS.baridimob, ...(paySaved?.baridimob || {}) },
      ccp: { ...DEFAULT_PAYMENT_SETTINGS.ccp, ...(paySaved?.ccp || {}) },
      redotpay: { ...DEFAULT_PAYMENT_SETTINGS.redotpay, ...(paySaved?.redotpay || {}) },
      flexy: { ...DEFAULT_PAYMENT_SETTINGS.flexy, ...(paySaved?.flexy || {}) },
      whatsapp: whatsapp || paySaved?.whatsapp || DEFAULT_PAYMENT_SETTINGS.whatsapp,
    };

    if (flexyPhone) {
      parsed.flexy.phone = flexyPhone;
    }

    const publicSettings = toPublicPaymentSettings(parsed);
    const chargilyMode = process.env.CHARGILY_MODE === 'live' ? 'live' : 'test';

    return NextResponse.json({
      settings: publicSettings,
      chargilyMode,
      ...publicSettings,
    });
  } catch (err: unknown) {
    console.error('Failed to load payment settings:', err);
    const publicFallback = toPublicPaymentSettings(DEFAULT_PAYMENT_SETTINGS);
    return NextResponse.json({
      settings: publicFallback,
      chargilyMode: process.env.CHARGILY_MODE === 'live' ? 'live' : 'test',
      ...publicFallback,
    });
  }
}
