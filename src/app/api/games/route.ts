import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAnon } from '@/lib/supabase/server';
import { getSiteSetting } from '@/lib/settingsStore';
import { resolveGameImageUrl, sortGamesWithCategories } from '@/lib/supabase/database';
import { getCachedStorefrontCatalog } from '@/lib/supabase/serverCatalog';

export const dynamic = 'force-dynamic';

const EDGE_PUBLIC_HEADERS = {
  'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=300',
};

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

// GET all games and their packages ordered by saved category order + sort_order
export async function GET(request: NextRequest) {
  try {
    const bypassCache = new URL(request.url).searchParams.has('t');

    if (!bypassCache) {
      const { games, categoryOrder } = await getCachedStorefrontCatalog();
      return NextResponse.json(
        { games, categoryOrder },
        { headers: EDGE_PUBLIC_HEADERS }
      );
    }

    const supabase = getSupabaseAnon();
    const [{ data: games, error: gamesError }, savedCategoryOrder, packageEmojis] = await Promise.all([
      supabase.from('games').select('*, packages:game_packages(*)'),
      getSiteSetting<string[]>('category_order', []),
      getSiteSetting<Record<string, string>>('package_emojis', {}),
    ]);

    if (gamesError) {
      console.error('Games fetch error:', gamesError);
      return NextResponse.json(
        { error: 'Impossible de charger les jeux' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    const mapped = (games || []).map((game) => ({
      ...game,
      image_url: resolveGameImageUrl(game.image_url, game.slug),
      category: (game.category || '').trim() || 'Jeux',
      sort_order: game.sort_order ?? 0,
      packages: ((game.packages || []) as Array<{ id?: string; price?: number; emoji?: string | null }>)
        .map((pkg) => ({
          ...pkg,
          emoji: (pkg.id && packageEmojis[pkg.id]) || pkg.emoji || null,
        }))
        .sort((a, b) => (a.price || 0) - (b.price || 0)),
    }));

    const { games: formattedGames, categories: categoryOrder } = sortGamesWithCategories(
      mapped,
      savedCategoryOrder
    );

    return NextResponse.json(
      { games: formattedGames, categoryOrder },
      { headers: NO_STORE_HEADERS }
    );
  } catch (err: unknown) {
    console.error('Unexpected games API error:', err);
    return NextResponse.json({ error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
