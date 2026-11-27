import { NextResponse } from 'next/server';
import { getSiteSetting } from '@/lib/settingsStore';
import { DEFAULT_PAYMENT_SETTINGS } from '@/lib/payment-settings';

const DEFAULT_FLEXY_PHONE = DEFAULT_PAYMENT_SETTINGS.flexy.phone;

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  try {
    const flexyPhone = await getSiteSetting<string>('flexy_phone', DEFAULT_FLEXY_PHONE);
    return NextResponse.json({ flexyPhone });
  } catch {
    return NextResponse.json({ flexyPhone: DEFAULT_FLEXY_PHONE });
  }
}


