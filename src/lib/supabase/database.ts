import { supabase } from './client';

// ──────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────

export type DbGame = {
  id: string;
  name: string;
  slug: string;
  emoji: string;
  image_url: string | null;
  category?: string;
  created_at: string;
};

export type DbPackage = {
  id: string;
  game_id: string;
  label: string;
  price: number;
  emoji?: string | null;
  popular?: boolean;
  created_at: string;
};

export type DbOrder = {
  id: string;
  user_id: string;
  game: string;
  package: string;
  player_id: string;
  zone_id?: string;
  phone?: string;
  payment_method?: string;
  price: string;
  points_to_award: number;
  receipt_url: string;
  promo_code?: string;
  status: 'pending' | 'processing' | 'completed' | 'rejected';
  created_at: string;
};

// ──────────────────────────────────────────────
// Games
// ──────────────────────────────────────────────

export const LOCAL_GAME_IMAGE_FALLBACKS: Record<string, string> = {
  'mobile-legends': '/images/games/mobile-legends.png',
  'free-fire': '/images/games/free-fire.png',
  'pubg-mobile': '/images/games/pubg-mobile.png',
  'valorant': '/images/games/valorant.png',
};

const BLOCKED_OR_HOTLINK_HOSTS = ['pin.it', 'pinterest.com/pin/', 'kinefelvai.com'];

export const DEFAULT_CATEGORY_ORDER = ['Jeux', 'Abonnements', 'Cartes Cadeaux', 'IPTV', 'Logiciels'];

/**
 * Computes ordered unique categories from items, honoring custom saved category order first
 * and falling back to DEFAULT_CATEGORY_ORDER before remaining categories alphabetically.
 */
export function resolveOrderedCategories<T extends { category?: string | null }>(
  items: T[],
  savedOrder?: string[] | null
): string[] {
  const present = Array.from(new Set(items.map((item) => (item.category || '').trim() || 'Jeux')));
  const priorityList =
    savedOrder && savedOrder.length > 0
      ? [...savedOrder, ...DEFAULT_CATEGORY_ORDER]
      : DEFAULT_CATEGORY_ORDER;

  const priorityIndex = new Map<string, number>();
  priorityList.forEach((cat, idx) => {
    const key = cat.trim().toLowerCase();
    if (key && !priorityIndex.has(key)) {
      priorityIndex.set(key, idx);
    }
  });

  return present.sort((a, b) => {
    const idxA = priorityIndex.get(a.toLowerCase());
    const idxB = priorityIndex.get(b.toLowerCase());
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return a.localeCompare(b, 'fr');
  });
}

/**
 * Sorts items consistently by category order first, then sort_order, then name.
 */
export function sortGamesWithCategories<
  T extends { category?: string | null; sort_order?: number | null; name?: string }
>(items: T[], savedOrder?: string[] | null): { games: T[]; categories: string[] } {
  const categories = resolveOrderedCategories(items, savedOrder);
  const catRank = new Map(categories.map((cat, idx) => [cat, idx]));

  const sorted = [...items].sort((a, b) => {
    const rankA = catRank.get((a.category || '').trim() || 'Jeux') ?? 999;
    const rankB = catRank.get((b.category || '').trim() || 'Jeux') ?? 999;
    if (rankA !== rankB) return rankA - rankB;
    const orderA = a.sort_order ?? 0;
    const orderB = b.sort_order ?? 0;
    if (orderA !== orderB) return orderA - orderB;
    return (a.name || '').localeCompare(b.name || '', 'fr');
  });

  return { games: sorted, categories };
}

/**
 * Replaces missing, Pinterest HTML, or CORP same-origin blocked links
 * with local game assets so <img> never breaks across origins.
 */
export function resolveGameImageUrl(imageUrl: string | null | undefined, slug: string): string {
  const lower = (imageUrl || '').toLowerCase();
  const isBlocked =
    !imageUrl || BLOCKED_OR_HOTLINK_HOSTS.some((host) => lower.includes(host));
  if (isBlocked) {
    return LOCAL_GAME_IMAGE_FALLBACKS[slug] || imageUrl || '/images/games/mobile-legends.png';
  }
  return imageUrl;
}

export async function getGames(): Promise<DbGame[]> {
  const { data, error } = await supabase
    .from('games')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });

  if (error) {
    console.error('getGames error:', error.message);
    return [];
  }
  return (data ?? []).map((game) => ({
    ...game,
    image_url: resolveGameImageUrl(game.image_url, game.slug),
  }));
}

export async function getGameBySlug(slug: string): Promise<DbGame | null> {
  const { data, error } = await supabase
    .from('games')
    .select('*')
    .eq('slug', slug)
    .single();

  if (error || !data) return null;
  return {
    ...data,
    image_url: resolveGameImageUrl(data.image_url, data.slug),
  };
}

// ──────────────────────────────────────────────
// Packages
// ──────────────────────────────────────────────

async function fetchPackageEmojiMap(): Promise<Record<string, string>> {
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('value')
      .eq('key', 'package_emojis')
      .maybeSingle();

    if (error || !data?.value) return {};
    if (typeof data.value === 'string') {
      const parsed = JSON.parse(data.value) as unknown;
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
    }
    return typeof data.value === 'object' ? (data.value as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function getPackagesByGame(gameSlug: string): Promise<DbPackage[]> {
  // First get the game id from slug
  const game = await getGameBySlug(gameSlug);
  if (!game) return [];

  const [{ data, error }, emojiMap] = await Promise.all([
    supabase
      .from('game_packages')
      .select('*')
      .eq('game_id', game.id)
      .order('price', { ascending: true }),
    fetchPackageEmojiMap(),
  ]);

  if (error) {
    console.error('getPackagesByGame error:', error.message);
    return [];
  }
  return (data ?? []).map((pkg) => ({
    ...pkg,
    emoji: (pkg.id && emojiMap[pkg.id]) || pkg.emoji || null,
  }));
}

export async function getPackageById(packageId: string): Promise<DbPackage | null> {
  const [{ data, error }, emojiMap] = await Promise.all([
    supabase
      .from('game_packages')
      .select('*')
      .eq('id', packageId)
      .single(),
    fetchPackageEmojiMap(),
  ]);

  if (error || !data) return null;
  return {
    ...data,
    emoji: (data.id && emojiMap[data.id]) || data.emoji || null,
  };
}

// ──────────────────────────────────────────────
// Orders (client-side read — via order ID)
// ──────────────────────────────────────────────

export async function getOrderById(orderId: string): Promise<DbOrder | null> {
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('id', orderId)
    .single();

  if (error) {
    console.error('getOrderById error:', error.message);
    return null;
  }
  return data;
}

export async function getUserOrders(userId: string): Promise<DbOrder[]> {
  const { data, error } = await supabase
    .from('orders')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });

  if (error) {
    console.error('getUserOrders error:', error.message);
    return [];
  }
  return data ?? [];
}
