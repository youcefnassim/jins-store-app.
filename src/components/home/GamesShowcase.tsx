"use client";

import { useEffect, useMemo, useState } from "react";
import { Link } from "@/i18n/routing";
import { motion, AnimatePresence } from "framer-motion";
import { useTranslations, useLocale } from "next-intl";
import { useCurrencyStore } from "@/store/useCurrencyStore";
import {
  ArrowRight,
  ArrowUpDown,
  Eye,
  Gamepad2,
  Star,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { GameEmoji, GameImage, isEmojiImageUrl } from "@/components/ui/GameImage";
import { PackageCurrencyIcon } from "@/components/recharge/PackageCurrencyIcon";
import {
  LOCAL_GAME_IMAGE_FALLBACKS,
  resolveGameImageUrl,
  resolveOrderedCategories,
  sortGamesWithCategories,
} from "@/lib/supabase/database";
import {
  CACHE_KEYS,
  CatalogResponse,
  fetchCatalogClient,
  seedClientCache,
} from "@/lib/clientCache";
import type { StorefrontGame } from "@/lib/supabase/serverCatalog";

interface ShowcasePackage {
  id?: string;
  label: string;
  price: number;
  popular?: boolean;
}

interface GameCardData {
  id: string;
  slug: string;
  name: string;
  emoji?: string | null;
  category: string;
  currencyName: string;
  image: string;
  minPrice: number;
  tag: string;
  hasPromo: boolean;
  link: string;
  sortOrder?: number;
  packages: ShowcasePackage[];
}

interface ApiShowcaseGame {
  id?: string;
  slug: string;
  name: string;
  emoji?: string | null;
  category?: string | null;
  sort_order?: number | null;
  image_url?: string | null;
  packages?: ShowcasePackage[];
}

const DEFAULT_GAMES_METADATA: Record<string, Partial<GameCardData>> = {
  "mobile-legends": {
    name: "Mobile Legends: Bang Bang",
    emoji: "💎",
    category: "Jeux",
    currencyName: "Diamants MLBB",
    image: "/images/games/mobile-legends.png",
    minPrice: 190,
    tag: "tag_moba",
    hasPromo: true,
    link: "/recharge?game=mobile-legends",
  },
  "free-fire": {
    name: "Free Fire",
    emoji: "🔥",
    category: "Jeux",
    currencyName: "Diamants Free Fire",
    image: "/images/games/free-fire.png",
    minPrice: 200,
    tag: "tag_br",
    hasPromo: true,
    link: "/games/free-fire",
  },
  "pubg-mobile": {
    name: "PUBG Mobile",
    emoji: "🪖",
    category: "Jeux",
    currencyName: "Unknown Cash (UC)",
    image: "/images/games/pubg-mobile.png",
    minPrice: 120,
    tag: "tag_survival",
    hasPromo: true,
    link: "/games/pubg-mobile",
  },
  "valorant": {
    name: "Valorant",
    emoji: "🎯",
    category: "Jeux",
    currencyName: "Valorant Points (VP)",
    image: "/images/games/valorant.png",
    minPrice: 450,
    tag: "tag_fps",
    hasPromo: false,
    link: "/games/valorant",
  },
  "e-football-": {
    name: "E football",
    emoji: "⚽",
    category: "Jeux",
    currencyName: "eFootball Coins",
    image: "",
    minPrice: 300,
    tag: "tag_sports",
    hasPromo: false,
    link: "/games/e-football-",
  },
};

const INITIAL_GAMES: GameCardData[] = [
  {
    id: "mobile-legends",
    slug: "mobile-legends",
    name: "Mobile Legends: Bang Bang",
    emoji: "💎",
    category: "Jeux",
    currencyName: "Diamants MLBB",
    image: "/images/games/mobile-legends.png",
    minPrice: 190,
    tag: "tag_moba",
    hasPromo: true,
    link: "/recharge?game=mobile-legends",
    packages: [],
  },
  {
    id: "free-fire",
    slug: "free-fire",
    name: "Free Fire",
    emoji: "🔥",
    category: "Jeux",
    currencyName: "Diamants Free Fire",
    image: "/images/games/free-fire.png",
    minPrice: 200,
    tag: "tag_br",
    hasPromo: true,
    link: "/games/free-fire",
    packages: [],
  },
  {
    id: "pubg-mobile",
    slug: "pubg-mobile",
    name: "PUBG Mobile",
    emoji: "🪖",
    category: "Jeux",
    currencyName: "Unknown Cash (UC)",
    image: "/images/games/pubg-mobile.png",
    minPrice: 120,
    tag: "tag_survival",
    hasPromo: true,
    link: "/games/pubg-mobile",
    packages: [],
  },
  {
    id: "valorant",
    slug: "valorant",
    name: "Valorant",
    emoji: "🎯",
    category: "Jeux",
    currencyName: "Valorant Points (VP)",
    image: "/images/games/valorant.png",
    minPrice: 450,
    tag: "tag_fps",
    hasPromo: false,
    link: "/games/valorant",
    packages: [],
  },
];

function computeMinPaidPrice(packages: ShowcasePackage[] | undefined, fallback: number): number {
  if (!packages || packages.length === 0) return fallback;
  const paidPrices = packages.map((p) => p.price).filter((price) => Number.isFinite(price) && price > 0);
  if (paidPrices.length > 0) return Math.min(...paidPrices);
  return fallback;
}

function mapApiGamesToShowcase(
  apiGames: ApiShowcaseGame[],
  orderFromApi: string[]
): { games: GameCardData[]; categories: string[] } {
  const mapped: GameCardData[] = apiGames.map((g) => {
    const normalizedKey =
      g.slug.includes("efootball") || g.slug.includes("e-football") ? "e-football-" : g.slug;
    const meta = DEFAULT_GAMES_METADATA[normalizedKey] || {};
    const packages = g.packages || [];
    const minPrice = computeMinPaidPrice(packages, meta.minPrice || 150);

    let currName = meta.currencyName || "Crédits";
    if (packages.length > 0) {
      const parts = packages[0].label.split(" ");
      if (parts.length > 1) {
        currName = parts.slice(1).join(" ");
      }
    }

    const resolved = resolveGameImageUrl(g.image_url, g.slug);
    const fallbackImg = meta.image || LOCAL_GAME_IMAGE_FALLBACKS[g.slug] || "";

    return {
      id: g.id || g.slug,
      slug: g.slug,
      name: g.name,
      emoji: g.emoji ?? meta.emoji ?? null,
      category: g.category?.trim() || meta.category || "Jeux",
      currencyName: currName,
      image: resolved || fallbackImg,
      minPrice,
      tag: meta.tag || "tag_catalog",
      hasPromo: packages.some((p) => p.popular) || Boolean(meta.hasPromo),
      link: g.slug === "mobile-legends" ? "/recharge?game=mobile-legends" : `/games/${g.slug}`,
      sortOrder: g.sort_order ?? 0,
      packages,
    };
  });

  const normalizedForSort = mapped.map((item) => ({
    ...item,
    sort_order: item.sortOrder ?? 0,
  }));
  return sortGamesWithCategories(normalizedForSort, orderFromApi);
}

interface GamesShowcaseProps {
  initialGames?: StorefrontGame[];
  initialCategoryOrder?: string[];
}

export function GamesShowcase({ initialGames, initialCategoryOrder }: GamesShowcaseProps) {
  const t = useTranslations("GamesShowcase");
  const locale = useLocale();
  const isAr = locale === "ar";
  const { formatPrice } = useCurrencyStore();

  const hasServerGames = Boolean(initialGames && initialGames.length > 0);
  const initialMapped = useMemo(() => {
    if (!hasServerGames || !initialGames) return null;
    return mapApiGamesToShowcase(initialGames, initialCategoryOrder || []);
  }, [hasServerGames, initialGames, initialCategoryOrder]);

  const [games, setGames] = useState<GameCardData[]>(() =>
    initialMapped?.games.length ? initialMapped.games : INITIAL_GAMES
  );
  const [categoryOrder, setCategoryOrder] = useState<string[]>(() =>
    initialMapped?.categories || initialCategoryOrder || []
  );
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [sortBy, setSortBy] = useState<"recommended" | "price_asc" | "price_desc">("recommended");
  const [quickViewGame, setQuickViewGame] = useState<GameCardData | null>(null);

  useEffect(() => {
    if (hasServerGames && initialGames) {
      seedClientCache<CatalogResponse>(CACHE_KEYS.catalog, {
        games: initialGames,
        categoryOrder: initialCategoryOrder || initialMapped?.categories || [],
      });
      return;
    }

    let cancelled = false;
    fetchCatalogClient()
      .then((data) => {
        if (cancelled || !Array.isArray(data.games) || data.games.length === 0) return;
        const { games: sortedMapped, categories: orderedCats } = mapApiGamesToShowcase(
          data.games,
          data.categoryOrder
        );
        if (sortedMapped.length > 0) {
          setGames(sortedMapped);
          setCategoryOrder(orderedCats);
        }
      })
      .catch(() => {
        // Fallback already initialized
      });

    return () => {
      cancelled = true;
    };
  }, [hasServerGames, initialGames, initialCategoryOrder, initialMapped]);

  useEffect(() => {
    if (!quickViewGame) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setQuickViewGame(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [quickViewGame]);

  const categories = useMemo(
    () => resolveOrderedCategories(games, categoryOrder),
    [games, categoryOrder]
  );

  const sections = useMemo(() => {
    const visibleCategories = selectedCategory === "all"
      ? categories
      : categories.filter((c) => c === selectedCategory);
    return visibleCategories.map((cat) => {
      const catItems = games.filter((g) => (g.category || "Jeux") === cat);
      const sortedItems = sortBy === "recommended"
        ? catItems
        : [...catItems].sort((a, b) =>
            sortBy === "price_asc" ? a.minPrice - b.minPrice : b.minPrice - a.minPrice
          );
      return {
        category: cat,
        items: sortedItems,
      };
    });
  }, [categories, games, selectedCategory, sortBy]);

  return (
    <section id="offers" className="py-10 sm:py-14 md:py-16 relative overflow-hidden">
      <div className="container mx-auto px-3 sm:px-6 max-w-7xl relative z-10">
        {/* Top Quick Category Bar & Visitor Sort Control */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 mb-8 sm:mb-10">
          {categories.length > 1 ? (
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 sm:gap-2.5">
              <button
                type="button"
                onClick={() => setSelectedCategory("all")}
                className={`px-4 py-2 rounded-md text-xs sm:text-sm font-bold uppercase tracking-wide transition-all cursor-pointer ${selectedCategory === "all"
                  ? "bg-[#0097F4] text-white shadow-md shadow-sky-500/25"
                  : "bg-white/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[#0097F4]/50"
                  }`}
              >
                {t("filter_all")}
              </button>
              {categories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-4 py-2 rounded-md text-xs sm:text-sm font-bold uppercase tracking-wide transition-all cursor-pointer ${selectedCategory === cat
                    ? "bg-[#0097F4] text-white shadow-md shadow-sky-500/25"
                    : "bg-white/80 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-slate-300 hover:border-[#0097F4]/50"
                    }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#0097F4]" />
              {t("sort_label")}
            </span>
            <select
              aria-label={t("sort_label")}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "recommended" | "price_asc" | "price_desc")}
              className="h-9 rounded-md bg-white/90 dark:bg-[#0d1222] border border-slate-200 dark:border-white/15 px-3 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:border-[#0097F4] cursor-pointer"
            >
              <option value="recommended">{t("sort_recommended")}</option>
              <option value="price_asc">{t("sort_price_asc")}</option>
              <option value="price_desc">{t("sort_price_desc")}</option>
            </select>
          </div>
        </div>

        {/* Categorized Sections with Centered Bold Heading + Solid Accent Rule (tkstoredz.com layout) */}
        <div className="space-y-12 sm:space-y-16">
          {sections.map((section, sectionIdx) => {
            const headingLabel = categories.length === 1 && section.category === "Jeux"
              ? t("section_heading")
              : section.category;

            return (
              <div key={section.category}>
                <div className="mb-6 sm:mb-8">
                  <h2
                    className="text-center text-2xl sm:text-3xl md:text-4xl font-extrabold uppercase tracking-[0.08em] text-[#0097F4] mb-3"
                  >
                    {headingLabel}
                  </h2>
                  <div className="w-full h-[3px] sm:h-[4px] bg-[#0097F4] rounded-full" />
                </div>

                {/* 4-Column Desktop / 3-Column Tablet / 2-Column Mobile Grid */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-6">
                  {section.items.map((game, idx) => (
                    <article
                      key={game.slug}
                      className="group h-full flex flex-col rounded-xl bg-white/95 dark:bg-[#0d1222]/95 backdrop-blur-md border border-slate-200 dark:border-white/10 overflow-hidden shadow-sm hover:shadow-xl hover:border-[#0097F4]/50 transition-all duration-300"
                    >
                      {/* Clean Boxed Poster Artwork Zone */}
                      <div className="relative aspect-[4/4.2] w-full overflow-hidden bg-slate-950 rounded-t-[10px]">
                        <Link
                          href={game.link}
                          className="block w-full h-full relative"
                          aria-label={game.name}
                        >
                          {game.image ? (
                            <div
                              className="absolute inset-0 bg-cover bg-center opacity-30 blur-md scale-110 pointer-events-none"
                              style={{ backgroundImage: `url(${game.image})` }}
                            />
                          ) : null}
                          <div className="relative z-10 w-full h-full flex items-center justify-center p-3 sm:p-4">
                            <GameImage
                              src={game.image}
                              slug={game.slug}
                              alt={game.name}
                              emoji={game.emoji}
                              priority={sectionIdx === 0 && idx < 4}
                              className="max-h-full max-w-full object-contain rounded-lg drop-shadow-[0_10px_18px_rgba(0,0,0,0.6)] group-hover:scale-105 transition-transform duration-300 ease-out"
                            />
                          </div>
                        </Link>

                        {/* Top-Left Square PROMO Badge */}
                        {game.hasPromo && (
                          <span className="pointer-events-none absolute top-2.5 left-2.5 rtl:left-auto rtl:right-2.5 z-20 px-2 py-0.5 rounded-[3px] bg-rose-600 text-white text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider shadow">
                            {t("promo_badge")}
                          </span>
                        )}

                        {/* Top-Right Compact Instant Pill */}
                        <span className="pointer-events-none absolute top-2.5 right-2.5 rtl:right-auto rtl:left-2.5 z-20 inline-flex items-center gap-1 px-2 py-0.5 rounded-[3px] bg-black/70 border border-white/15 text-[9px] sm:text-[10px] font-semibold text-amber-300 backdrop-blur-sm">
                          <Zap className="w-2.5 h-2.5 fill-amber-300 text-amber-300" />
                          <span>1-5 min</span>
                        </span>

                        {/* Desktop Hover Mask Action Bar */}
                        {game.packages.length > 0 && (
                          <div className="hidden sm:flex items-center justify-between gap-2 absolute inset-x-0 bottom-0 z-20 px-3 py-2 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-t border-slate-200 dark:border-white/10 translate-y-full group-hover:translate-y-0 transition-transform duration-200">
                            <Link
                              href={game.link}
                              className="text-xs font-bold text-slate-900 dark:text-white hover:text-[#0097F4] truncate"
                            >
                              {t("recharge_btn")}
                            </Link>
                            <button
                              type="button"
                              onClick={() => setQuickViewGame(game)}
                              title={t("quick_view")}
                              aria-label={`${t("quick_view")} - ${game.name}`}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 dark:bg-white/10 hover:bg-[#0097F4] hover:text-white text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors shrink-0 cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{t("quick_view")}</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Structured Info Stack Below Image */}
                      <div className="flex-1 flex flex-col items-center text-center px-2.5 pt-2.5 pb-3 sm:px-4 sm:pt-3.5 sm:pb-4">
                        {/* Category Label */}
                        <span className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-0.5 truncate max-w-full">
                          {t(game.tag as Parameters<typeof t>[0])}
                        </span>

                        {/* Bold Uppercase Title */}
                        <h3 className="w-full mb-1">
                          <Link
                            href={game.link}
                            className="inline-flex items-center justify-center gap-1.5 max-w-full font-extrabold uppercase tracking-tight text-xs sm:text-base md:text-[17px] text-slate-900 dark:text-white group-hover:text-[#0097F4] transition-colors"
                          >
                            {isEmojiImageUrl(game.emoji) && (
                              <span className="w-4 h-4 sm:w-5 sm:h-5 shrink-0 inline-flex items-center justify-center">
                                <GameEmoji emoji={game.emoji} alt={game.name} imgClassName="w-full h-full object-contain rounded-sm" />
                              </span>
                            )}
                            <span className="truncate">{game.name}</span>
                          </Link>
                        </h3>

                        {/* 5-Star Rating Row */}
                        <div
                          className="flex items-center justify-center gap-0.5 mb-1.5"
                          aria-label="5 / 5"
                        >
                          {Array.from({ length: 5 }).map((_, starIdx) => (
                            <Star
                              key={starIdx}
                              className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-amber-400 fill-amber-400"
                            />
                          ))}
                        </div>

                        {/* Bold Emerald Green Price (#27AE60) */}
                        <div className="mb-2.5 sm:mb-3">
                          <span className="block text-[9px] sm:text-[10px] font-medium text-slate-500 dark:text-slate-400">
                            {t("from_price")}
                          </span>
                          <span className="text-sm sm:text-lg md:text-xl font-extrabold text-[#16a34a] dark:text-[#27AE60] tracking-tight tabular-nums">
                            {formatPrice(game.minPrice)}
                          </span>
                        </div>

                        {/* Full-Width Solid Primary CTA Pinned to Bottom */}
                        <div className="w-full mt-auto">
                          <Link
                            href={game.link}
                            className="w-full h-9 sm:h-10 px-3 rounded-[4px] bg-[#0097F4] hover:bg-[#0072F4] text-white text-[11px] sm:text-[13px] font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-sm hover:shadow-md hover:shadow-sky-500/25 transition-all duration-200"
                          >
                            <span className="truncate">{t("recharge_btn")}</span>
                            <ArrowRight
                              className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:translate-x-0.5 ${isAr ? "rtl:rotate-180 rtl:group-hover:-translate-x-0.5" : ""
                                }`}
                            />
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Bottom CTA to Full Catalog */}
        <div className="mt-8 sm:mt-12 text-center">
          <Button
            asChild
            variant="outline"
            size="lg"
            className="rounded-full px-6 sm:px-8 py-4 sm:py-5 h-auto text-xs sm:text-sm font-bold uppercase tracking-wider bg-white/80 dark:bg-white/5 hover:bg-slate-100 dark:hover:bg-white/10 border-slate-300 dark:border-white/15 text-slate-900 dark:text-white shadow-sm transition-all gap-2"
          >
            <Link href="/games">
              <Gamepad2 className="w-4 h-4 text-[#0097F4]" />
              <span>{t("view_all_games")}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#0097F4] rtl:rotate-180" />
            </Link>
          </Button>
        </div>
      </div>

      {/* Quick View Packages Modal */}
      <AnimatePresence>
        {quickViewGame && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setQuickViewGame(null)}
            className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label={quickViewGame.name}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg rounded-2xl bg-white dark:bg-[#0f1629] border border-slate-200 dark:border-white/15 shadow-2xl overflow-hidden"
            >
              <div className="flex items-center justify-between gap-3 p-4 border-b border-slate-200 dark:border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-lg overflow-hidden bg-slate-950 shrink-0 flex items-center justify-center p-1">
                    <GameImage
                      src={quickViewGame.image}
                      slug={quickViewGame.slug}
                      alt={quickViewGame.name}
                      emoji={quickViewGame.emoji}
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-extrabold uppercase text-base text-slate-900 dark:text-white truncate">
                      {quickViewGame.name}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {t("available_packs")} • 1-5 min
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setQuickViewGame(null)}
                  aria-label={t("close")}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/10 transition-colors cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-4 max-h-[55vh] overflow-y-auto space-y-2">
                {quickViewGame.packages.map((pkg, idx) => (
                  <Link
                    key={pkg.id || `${pkg.label}-${idx}`}
                    href={quickViewGame.link}
                    onClick={() => setQuickViewGame(null)}
                    className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/5 hover:border-[#0097F4]/60 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PackageCurrencyIcon
                        gameSlug={quickViewGame.slug}
                        gameName={quickViewGame.name}
                        gameImageUrl={quickViewGame.image}
                        gameEmoji={quickViewGame.emoji}
                        amount={pkg.label}
                        index={idx}
                        size="sm"
                      />
                      <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                        {pkg.label}
                      </span>
                      {pkg.popular && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 text-[10px] font-bold uppercase shrink-0">
                          {t("popular")}
                        </span>
                      )}
                    </div>
                    <span className="font-extrabold text-sm text-[#16a34a] dark:text-[#27AE60] shrink-0 tabular-nums">
                      {pkg.price > 0 ? formatPrice(pkg.price) : t("popular")}
                    </span>
                  </Link>
                ))}
              </div>

              <div className="p-4 border-t border-slate-200 dark:border-white/10">
                <Link
                  href={quickViewGame.link}
                  onClick={() => setQuickViewGame(null)}
                  className="w-full h-10 rounded-[6px] bg-[#0097F4] hover:bg-[#0072F4] text-white text-sm font-bold uppercase tracking-wider flex items-center justify-center gap-2 transition-colors"
                >
                  <span>{t("recharge_btn")}</span>
                  <ArrowRight className={`w-4 h-4 ${isAr ? "rtl:rotate-180" : ""}`} />
                </Link>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
