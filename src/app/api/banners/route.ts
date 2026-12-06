import { NextResponse } from 'next/server';
import { getCachedBanners } from '@/lib/supabase/serverCatalog';

export const dynamic = 'force-dynamic';

const EDGE_PUBLIC_HEADERS = {
  'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=300',
};

export async function GET() {
  try {
    const banners = await getCachedBanners();
    return NextResponse.json({ banners }, { headers: EDGE_PUBLIC_HEADERS });
  } catch (err: unknown) {
    console.error('Unexpected banners error:', err);
    return NextResponse.json({ banners: [] });
  }
}
