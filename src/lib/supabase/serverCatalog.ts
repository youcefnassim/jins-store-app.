import { unstable_cache } from 'next/cache';
import { getSiteSetting } from '@/lib/settingsStore';
import { resolveGameImageUrl, sortGamesWithCategories, sortPackagesByOrder } from '@/lib/supabase/database';
import { getSupabaseAnon, mapReview } from '@/lib/supabase/server';
import { DEFAULT_PAYMENT_SETTINGS, PaymentAccountsSettings } from '@/lib/payment-settings';

export const CACHE_TAGS = {
  catalog: 'catalog',
  banners: 'banners',
  reviews: 'reviews',
  settings: 'site-settings',
} as const;

export interface StorefrontPackage {
  id?: string;
  game_id?: string;
  label: string;
  price: number;
  emoji?: string | null;
  popular?: boolean;
  active?: boolean;
  cost_usd?: number | null;
  provider_code?: string | null;
}

export interface StorefrontGame {
  id: string;
  name: string;
  slug: string;
  emoji?: string | null;
  image_url: string;
  category: string;
  sort_order: number;
  created_at?: string;
  packages: StorefrontPackage[];
}

export interface StorefrontBanner {
  id: string;
  title: string;
  description?: string;
  image?: string;
  image_url?: string;
  link?: string;
  link_url?: string;
  color?: string;
  sort_order?: number;
}

export interface StorefrontReview {
  id: string;
  name: string;
  author_name?: string;
  game: string;
  rating: number;
  comment: string;
}

export interface MarqueeItem {
  id: string;
  text: string;
  type: string;
}

export const DEFAULT_MARQUEE_ITEMS: MarqueeItem[] = [
  { id: '1', text: "OFFRE SPECIALE : +10% de diamants bonus sur PUBG Mobile jusqu'à minuit !", type: 'flame' },
  { id: '2', text: 'Paiement Edahabia & CIB bientôt disponible', type: 'shield' },
  { id: '3', text: 'Support client 24/7 sur WhatsApp', type: 'support' },
];

export const getCachedStorefrontCatalog = unstable_cache(
  async (): Promise<{ games: StorefrontGame[]; categoryOrder: string[] }> => {
    try {
      const supabase = getSupabaseAnon();
      const [{ data: games, error: gamesError }, savedCategoryOrder, packageEmojis, packageOrder] = await Promise.all([
        supabase.from('games').select('*, packages:game_packages(*)'),
        getSiteSetting<string[]>('category_order', []),
        getSiteSetting<Record<string, string>>('package_emojis', {}),
        getSiteSetting<Record<string, number>>('package_order', {}),
      ]);

      if (gamesError) {
        console.error('Cached catalog games fetch error:', gamesError);
        return { games: [], categoryOrder: [] };
      }

      const mapped: StorefrontGame[] = (games || []).map((game) => ({
        ...game,
        image_url: resolveGameImageUrl(game.image_url, game.slug),
        category: (game.category || '').trim() || 'Jeux',
        sort_order: game.sort_order ?? 0,
        packages: sortPackagesByOrder(
          ((game.packages || []) as StorefrontPackage[]).map((pkg) => ({
            ...pkg,
            emoji: (pkg.id && packageEmojis[pkg.id]) || pkg.emoji || null,
          })),
          packageOrder
        ),
      }));

      const { games: formattedGames, categories: categoryOrder } = sortGamesWithCategories(
        mapped,
        savedCategoryOrder
      );

      return { games: formattedGames, categoryOrder };
    } catch (err) {
      console.error('Unexpected cached catalog error:', err);
      return { games: [], categoryOrder: [] };
    }
  },
  ['storefront-catalog-v1'],
  { revalidate: 60, tags: [CACHE_TAGS.catalog, CACHE_TAGS.settings] }
);

export const getCachedBanners = unstable_cache(
  async (): Promise<StorefrontBanner[]> => {
    try {
      const supabase = getSupabaseAnon();
      const { data: banners, error } = await supabase
        .from('banners')
        .select('*')
        .order('sort_order', { ascending: true });

      if (error) {
        if (
          error.code !== '42P01' &&
          !(error.message && error.message.toLowerCase().includes('schema cache'))
        ) {
          console.error('Cached banners fetch error:', error);
        }
        return [];
      }

      return (banners || []) as StorefrontBanner[];
    } catch (err) {
      console.error('Unexpected cached banners error:', err);
      return [];
    }
  },
  ['storefront-banners-v1'],
  { revalidate: 60, tags: [CACHE_TAGS.banners] }
);

export const getCachedApprovedReviews = unstable_cache(
  async (): Promise<StorefrontReview[]> => {
    try {
      const supabase = getSupabaseAnon();
      const { data: reviews, error } = await supabase
        .from('reviews')
        .select('*')
        .eq('approved', true)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Cached reviews fetch error:', error);
        return [];
      }

      return (reviews || []).map((r) => mapReview(r)) as unknown as StorefrontReview[];
    } catch (err) {
      console.error('Unexpected cached reviews error:', err);
      return [];
    }
  },
  ['storefront-reviews-v1'],
  { revalidate: 60, tags: [CACHE_TAGS.reviews] }
);

export const getCachedCurrencyRates = unstable_cache(
  async (): Promise<{ DZD: number; USD: number; EUR: number }> => {
    try {
      const val = await getSiteSetting<{ USD?: number; EUR?: number } | null>('currency_rates', null);
      if (val) {
        return {
          DZD: 1,
          USD: Number(val.USD) || 242,
          EUR: Number(val.EUR) || 275,
        };
      }
    } catch {
      // Fallback below
    }
    return { DZD: 1, USD: 242, EUR: 275 };
  },
  ['storefront-currency-rates-v1'],
  { revalidate: 60, tags: [CACHE_TAGS.settings] }
);

export const getCachedPublicPaymentSettings = unstable_cache(
  async () => {
    const fallback = {
      baridimob: DEFAULT_PAYMENT_SETTINGS.baridimob,
      ccp: DEFAULT_PAYMENT_SETTINGS.ccp,
      redotpay: DEFAULT_PAYMENT_SETTINGS.redotpay,
      flexy: DEFAULT_PAYMENT_SETTINGS.flexy,
      whatsapp: DEFAULT_PAYMENT_SETTINGS.whatsapp,
    };
    const chargilyMode = process.env.CHARGILY_MODE === 'live' ? 'live' : 'test';

    try {
      const [paySaved, flexyPhone, whatsapp] = await Promise.all([
        getSiteSetting<PaymentAccountsSettings | null>('payment_accounts', null),
        getSiteSetting<string | null>('flexy_phone', null),
        getSiteSetting<string | null>('whatsapp', null),
      ]);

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

      const publicSettings = {
        baridimob: parsed.baridimob,
        ccp: parsed.ccp,
        redotpay: parsed.redotpay,
        flexy: parsed.flexy,
        whatsapp: parsed.whatsapp,
      };

      return { settings: publicSettings, chargilyMode };
    } catch (err) {
      console.error('Cached payment settings error:', err);
      return { settings: fallback, chargilyMode };
    }
  },
  ['storefront-payment-settings-v1'],
  { revalidate: 60, tags: [CACHE_TAGS.settings] }
);

export const getCachedMarqueeItems = unstable_cache(
  async (): Promise<MarqueeItem[]> => {
    try {
      const items = await getSiteSetting('marquee', DEFAULT_MARQUEE_ITEMS);
      return Array.isArray(items) && items.length > 0 ? (items as MarqueeItem[]) : DEFAULT_MARQUEE_ITEMS;
    } catch {
      return DEFAULT_MARQUEE_ITEMS;
    }
  },
  ['storefront-marquee-v1'],
  { revalidate: 60, tags: [CACHE_TAGS.settings] }
);

