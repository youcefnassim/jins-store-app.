import { NextResponse } from 'next/server';
import { getCachedCurrencyRates } from '@/lib/supabase/serverCatalog';

export const dynamic = 'force-dynamic';

const EDGE_PUBLIC_HEADERS = {
  'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
};

export async function GET() {
  try {
    const rates = await getCachedCurrencyRates();
    return NextResponse.json({ rates }, { headers: EDGE_PUBLIC_HEADERS });
  } catch {
    return NextResponse.json({
      rates: { DZD: 1, USD: 242, EUR: 275 },
    });
  }
}
