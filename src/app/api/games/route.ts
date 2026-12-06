import { NextResponse } from 'next/server';
import { getSupabaseAnon } from '@/lib/supabase/server';
import { getSiteSetting } from '@/lib/settingsStore';
import { resolveGameImageUrl, sortGamesWithCategories } from '@/lib/supabase/database';

export const dynamic = 'force-dynamic';

// GET all games and their packages ordered by saved category order + sort_order
export async function GET() {
  try {
    const supabase = getSupabaseAnon();
    const [{ data: games, error: gamesError }, savedCategoryOrder] = await Promise.all([
      supabase.from('games').select('*, packages:game_packages(*)'),
      getSiteSetting<string[]>('category_order', []),
    ]);

    if (gamesError) {
      console.error('Games fetch error:', gamesError);
      return NextResponse.json({ error: 'Impossible de charger les jeux' }, { status: 400 });
    }

    const mapped = (games || []).map((game) => ({
      ...game,
      image_url: resolveGameImageUrl(game.image_url, game.slug),
      category: (game.category || '').trim() || 'Jeux',
      sort_order: game.sort_order ?? 0,
      packages: (game.packages || []).sort(
        (a: { price?: number }, b: { price?: number }) => (a.price || 0) - (b.price || 0)
      ),
    }));

    const { games: formattedGames, categories: categoryOrder } = sortGamesWithCategories(
      mapped,
      savedCategoryOrder
    );

    return NextResponse.json({ games: formattedGames, categoryOrder });
  } catch (err: unknown) {
    console.error('Unexpected games API error:', err);
    return NextResponse.json({ error: 'Erreur interne du serveur' }, { status: 500 });
  }
}
