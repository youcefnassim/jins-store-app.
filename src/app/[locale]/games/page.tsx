"use client";

import { useState, useEffect, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Link } from "@/i18n/routing";
import { Gamepad2, Search, Loader2, ArrowUpDown } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import Tilt from "react-parallax-tilt";
import { useTranslations } from "next-intl";
import { GameEmoji, GameImage } from "@/components/ui/GameImage";
import { resolveOrderedCategories, sortGamesWithCategories } from "@/lib/supabase/database";
import { CACHE_KEYS, CatalogResponse, fetchCatalogClient, getCachedSync } from "@/lib/clientCache";

interface Game {
  id: string; // We'll use slug for the link
  name: string;
  currencyName: string;
  isAvailable: boolean;
  image_url: string | null;
  emoji: string | null;
  category: string;
  sortOrder: number;
  minPrice: number;
}

type ApiGameItem = {
  slug: string;
  name: string;
  image_url: string | null;
  emoji?: string | null;
  category?: string;
  sort_order?: number;
  packages?: Array<{ label: string; price: number }>;
};

function mapCatalogToGamesPage(
  apiGames: ApiGameItem[],
  orderFromApi: string[]
): { games: Game[]; categories: string[] } {
  const formattedGames: Game[] = apiGames.map((g) => {
    let currencyName = "Credits";
    if (g.packages && g.packages.length > 0) {
      const labelParts = g.packages[0].label.split(" ");
      if (labelParts.length > 1) {
        currencyName = labelParts.slice(1).join(" ");
      }
    }
    const paidPrices = (g.packages || []).map((p) => p.price).filter((p) => p > 0);
    const minPrice = paidPrices.length > 0 ? Math.min(...paidPrices) : 0;

    return {
      id: g.slug,
      name: g.name,
      currencyName,
      isAvailable: Boolean(g.packages && g.packages.length > 0),
      image_url: g.image_url,
      emoji: g.emoji ?? null,
      category: g.category?.trim() || "Jeux",
      sortOrder: g.sort_order ?? 0,
      minPrice,
    };
  });

  return sortGamesWithCategories(
    formattedGames.map((g) => ({ ...g, sort_order: g.sortOrder })),
    orderFromApi
  );
}

export default function GamesPage() {
  const t = useTranslations("Games");
  const tShowcase = useTranslations("GamesShowcase");
  const [searchQuery, setSearchQuery] = useState("");
  const initialCached = useMemo(() => {
    const cached = getCachedSync<CatalogResponse>(CACHE_KEYS.catalog);
    if (!cached?.games?.length) return null;
    return mapCatalogToGamesPage(cached.games, cached.categoryOrder);
  }, []);
  const [allGames, setAllGames] = useState<Game[]>(() => initialCached?.games || []);
  const [categoryOrder, setCategoryOrder] = useState<string[]>(() => initialCached?.categories || []);
  const [sortBy, setSortBy] = useState<"recommended" | "price_asc" | "price_desc">("recommended");
  const [isLoading, setIsLoading] = useState(() => !initialCached);

  useEffect(() => {
    let cancelled = false;
    fetchCatalogClient()
      .then((data) => {
        if (!cancelled && Array.isArray(data.games)) {
          const { games: sorted, categories } = mapCatalogToGamesPage(
            data.games,
            data.categoryOrder || []
          );
          setAllGames(sorted);
          setCategoryOrder(categories);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch games", error);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const [activeCategory, setActiveCategory] = useState<string>("all");

  const orderedCategoryList = useMemo(
    () => resolveOrderedCategories(allGames, categoryOrder),
    [allGames, categoryOrder]
  );

  const categories = useMemo(
    () => ["all", ...orderedCategoryList],
    [orderedCategoryList]
  );

  const filteredGames = useMemo(() => {
    const matching = allGames.filter(game => {
      const matchesSearch = game.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            game.currencyName.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCategory = activeCategory === "all" || (game.category || "Jeux") === activeCategory;
      return matchesSearch && matchesCategory;
    });
    if (sortBy === "recommended") return matching;
    return [...matching].sort((a, b) =>
      sortBy === "price_asc" ? a.minPrice - b.minPrice : b.minPrice - a.minPrice
    );
  }, [allGames, activeCategory, searchQuery, sortBy]);

  const sections = useMemo(() => {
    const visibleCategories = activeCategory === "all"
      ? orderedCategoryList
      : orderedCategoryList.filter((cat) => cat === activeCategory);
    return visibleCategories
      .map((cat) => ({
        category: cat,
        items: filteredGames.filter((g) => (g.category || "Jeux") === cat),
      }))
      .filter((sec) => sec.items.length > 0);
  }, [activeCategory, filteredGames, orderedCategoryList]);

  return (
    <div className="container mx-auto px-4 md:px-6 py-24 min-h-screen">
      <div className="text-center max-w-3xl mx-auto mb-12">
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4 text-slate-900 dark:text-white">
          {t("title")}
        </h1>
        <p className="text-muted-foreground text-lg mb-8 max-w-2xl mx-auto">
          {t("description")}
        </p>
        
        {/* Search Bar */}
        <div className="relative max-w-md mx-auto mb-8">
          <div className="absolute inset-y-0 left-0 rtl:left-auto rtl:right-0 pl-3 rtl:pl-0 rtl:pr-3 flex items-center pointer-events-none">
            <Search className="h-5 w-5 text-muted-foreground" />
          </div>
          <Input
            id="games-search-input"
            type="text"
            aria-label={t("search")}
            placeholder={t("search")}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10 rtl:pl-4 rtl:pr-10 h-14 bg-black/5 dark:bg-black/40 border-black/10 dark:border-white/10 text-slate-900 dark:text-white rounded-full focus-visible:ring-primary shadow-sm dark:shadow-[0_0_20px_rgba(0,0,0,0.5)]"
          />
        </div>

        {/* Category Filters & Visitor Sort */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          {categories.length > 1 && (
            <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-2.5">
              {categories.map(cat => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
                  className={`px-4 py-2 rounded-full text-sm font-bold transition-all shadow-sm cursor-pointer ${
                    activeCategory === cat 
                      ? "bg-[#0097F4] text-white scale-105 shadow-sky-500/25" 
                      : "bg-white/5 border border-black/10 dark:border-white/10 text-slate-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10 hover:scale-105"
                  }`}
                >
                  {cat === "all" ? t("all") : cat}
                </button>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <ArrowUpDown className="w-3.5 h-3.5 text-[#0097F4]" />
              {tShowcase("sort_label")}
            </span>
            <select
              aria-label={tShowcase("sort_label")}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "recommended" | "price_asc" | "price_desc")}
              className="h-9 rounded-full bg-white/80 dark:bg-black/40 border border-black/10 dark:border-white/15 px-3 text-xs font-bold text-slate-800 dark:text-slate-200 outline-none focus:border-[#0097F4] cursor-pointer"
            >
              <option value="recommended">{tShowcase("sort_recommended")}</option>
              <option value="price_asc">{tShowcase("sort_price_asc")}</option>
              <option value="price_desc">{tShowcase("sort_price_desc")}</option>
            </select>
          </div>
        </div>
      </div>

      <div className="space-y-14">
        {isLoading ? (
          <div className="py-20 flex justify-center">
            <Loader2 className="w-10 h-10 animate-spin text-primary" />
          </div>
        ) : (
          <AnimatePresence>
            {sections.map((section) => (
              <div key={section.category} className="space-y-6">
                <div>
                  <h2 className="text-2xl sm:text-3xl font-extrabold uppercase tracking-wider text-[#0097F4] mb-2">
                    {section.category}
                  </h2>
                  <div className="w-full h-[3px] bg-[#0097F4] rounded-full" />
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                  {section.items.map((game, index) => (
                    <motion.div
                      key={game.id}
                      initial={{ opacity: 0, y: 20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.9 }}
                      transition={{ delay: index * 0.04 }}
                    >
                      <Tilt
                        tiltMaxAngleX={10}
                        tiltMaxAngleY={10}
                        scale={1.05}
                        transitionSpeed={2000}
                        glareEnable={true}
                        glareMaxOpacity={0.2}
                        glareColor="#ffffff"
                        glarePosition="all"
                        className="h-full"
                        tiltEnable={game.isAvailable}
                      >
                        <Link href={game.isAvailable ? (game.id === "mobile-legends" ? `/recharge` : `/games/${game.id}`) : "#"} className="block h-full group">
                          <div className={`relative aspect-square rounded-3xl p-[2px] overflow-hidden transition-all duration-300 ${!game.isAvailable ? 'opacity-50 grayscale cursor-not-allowed' : 'cursor-pointer'}`}>
                            {/* Animated Gradient Border on Hover */}
                            <div className="absolute inset-0 bg-gradient-to-br from-white/10 to-white/5 group-hover:from-primary group-hover:via-purple-500 group-hover:to-blue-500 transition-colors duration-500 opacity-50 group-hover:opacity-100" />
                            
                            {/* Inner Image Container */}
                            <div className="absolute inset-[2px] bg-[#0d1020] rounded-[22px] overflow-hidden z-10 flex flex-col items-center justify-center">
                              {game.image_url ? (
                                <>
                                  <div 
                                    className="absolute inset-0 bg-cover bg-center blur-lg opacity-35 scale-125"
                                    style={{ backgroundImage: `url(${game.image_url})` }}
                                  />
                                  <GameImage
                                    src={game.image_url}
                                    slug={game.id}
                                    alt={game.name}
                                    emoji={game.emoji}
                                    className="relative z-10 max-h-[80%] max-w-[85%] object-contain group-hover:scale-110 transition-transform duration-700 drop-shadow-md"
                                  />
                                </>
                              ) : (
                                <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-indigo-950 p-3">
                                  <GameEmoji
                                    emoji={game.emoji}
                                    alt={game.name}
                                    imgClassName="max-w-[75%] max-h-[75%] object-contain"
                                    textClassName="text-6xl"
                                    fallbackClassName="w-16 h-16 text-white/20"
                                  />
                                </div>
                              )}

                              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/60 to-transparent p-3 pt-12 flex flex-col justify-end translate-y-1 group-hover:translate-y-0 transition-transform">
                                <h3 className="text-white font-bold text-center text-sm sm:text-base leading-tight drop-shadow-md line-clamp-2 px-1">{game.name}</h3>
                                <p className="text-[10px] sm:text-xs text-primary font-medium text-center opacity-0 group-hover:opacity-100 transition-opacity mt-0.5">{game.currencyName}</p>
                              </div>
                              
                              {!game.isAvailable && (
                                <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm z-20">
                                  <span className="bg-black/80 text-white px-3 py-1.5 rounded-full text-[10px] sm:text-xs font-bold tracking-widest uppercase border border-white/20">
                                    {t("coming_soon")}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </Link>
                      </Tilt>
                    </motion.div>
                  ))}
                </div>
              </div>
            ))}
            
            {filteredGames.length === 0 && (
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                className="col-span-full py-20 text-center"
              >
                <Gamepad2 className="w-16 h-16 text-slate-200 dark:text-white/20 mx-auto mb-4" />
                <h3 className="text-xl font-bold text-slate-900 dark:text-white mb-2">{t("no_games")}</h3>
                <p className="text-muted-foreground">{t("no_games_desc", { searchQuery })}</p>
              </motion.div>
            )}
          </AnimatePresence>
        )}
      </div>
    </div>
  );
}
