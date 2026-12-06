import { NextResponse } from 'next/server';
import { DEFAULT_MARQUEE_ITEMS, getCachedMarqueeItems } from '@/lib/supabase/serverCatalog';

export const dynamic = 'force-dynamic';

const EDGE_PUBLIC_HEADERS = {
  'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
};

export async function GET() {
  try {
    const items = await getCachedMarqueeItems();
    return NextResponse.json({ items }, { headers: EDGE_PUBLIC_HEADERS });
  } catch {
    return NextResponse.json({ items: DEFAULT_MARQUEE_ITEMS });
  }
}
