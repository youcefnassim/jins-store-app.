import { NextResponse } from 'next/server';
import { PaymentAccountsSettings, DEFAULT_PAYMENT_SETTINGS } from '@/lib/payment-settings';
import { getCachedPublicPaymentSettings } from '@/lib/supabase/serverCatalog';

export type { PaymentAccountsSettings };
export { DEFAULT_PAYMENT_SETTINGS };

export const dynamic = 'force-dynamic';

const EDGE_PUBLIC_HEADERS = {
  'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
};

export async function GET() {
  try {
    const { settings, chargilyMode } = await getCachedPublicPaymentSettings();
    return NextResponse.json(
      {
        settings,
        chargilyMode,
        ...settings,
      },
      { headers: EDGE_PUBLIC_HEADERS }
    );
  } catch (err: unknown) {
    console.error('Failed to load payment settings:', err);
    const fallback = {
      baridimob: DEFAULT_PAYMENT_SETTINGS.baridimob,
      ccp: DEFAULT_PAYMENT_SETTINGS.ccp,
      redotpay: DEFAULT_PAYMENT_SETTINGS.redotpay,
      flexy: DEFAULT_PAYMENT_SETTINGS.flexy,
      whatsapp: DEFAULT_PAYMENT_SETTINGS.whatsapp,
    };
    return NextResponse.json({
      settings: fallback,
      chargilyMode: process.env.CHARGILY_MODE === 'live' ? 'live' : 'test',
      ...fallback,
    });
  }
}
