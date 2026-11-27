import { NextResponse } from 'next/server';
import { getSiteSetting } from '@/lib/settingsStore';
import { PaymentAccountsSettings, DEFAULT_PAYMENT_SETTINGS } from '@/lib/payment-settings';

export type { PaymentAccountsSettings };
export { DEFAULT_PAYMENT_SETTINGS };

export const dynamic = 'force-dynamic';
export const revalidate = 0;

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

    const chargilyMode = process.env.CHARGILY_MODE === 'live' ? 'live' : 'test';

    return NextResponse.json({
      settings: parsed,
      chargilyMode,
      ...parsed,
    });
  } catch (err: unknown) {
    console.error('Failed to load payment settings:', err);
    return NextResponse.json({
      settings: DEFAULT_PAYMENT_SETTINGS,
      chargilyMode: process.env.CHARGILY_MODE === 'live' ? 'live' : 'test',
      ...DEFAULT_PAYMENT_SETTINGS,
    });
  }
}

