"use client";

import { useState, useEffect } from "react";
import { Package } from "@/lib/mock-data";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft, ArrowDown, ShoppingCart, Minus, Plus, ChevronUp } from "lucide-react";
import { cn } from "@/lib/utils";
import { useCartStore } from "@/store/useCartStore";
import { useCurrencyStore } from "@/store/useCurrencyStore";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { PackageCurrencyIcon } from "./PackageCurrencyIcon";
import { isEmojiImageUrl } from "@/components/ui/GameImage";
import { resolveGameImageUrl } from "@/lib/supabase/database";

interface PackageSelectorProps {
  selectedPackage?: Package;
  quantity?: number;
  onQuantityChange?: (qty: number) => void;
  onSelect: (pkg: Package) => void;
  onNext: () => void;
  onBack: () => void;
  onCollapse?: () => void;
  gameSlug?: string;
  gameName?: string;
  gameImageUrl?: string;
  gameEmoji?: string;
}

export function PackageSelector({ 
  selectedPackage, 
  quantity = 1,
  onQuantityChange,
  onSelect, 
  onNext, 
  onBack, 
  onCollapse,
  gameSlug,
  gameName = "Mobile Legends",
  gameImageUrl,
  gameEmoji,
}: PackageSelectorProps) {
  const t = useTranslations("PackageSelector");
  const [packages, setPackages] = useState<Package[]>([]);
  const [loading, setLoading] = useState(true);
  
  const { addItem, getItemCount } = useCartStore();
  const { formatPrice } = useCurrencyStore();
  const totalCartCount = getItemCount();

  const effectiveSlug =
    gameSlug ||
    (gameName ? gameName.toLowerCase().replace(/\s+/g, "-") : "mobile-legends");

  const handleDirectAddToCart = (pkg: Package, qty: number = 1) => {
    const customOfferImg = isEmojiImageUrl(pkg.emoji) ? pkg.emoji.trim() : "";
    const gameImg = customOfferImg
      ? customOfferImg
      : gameImageUrl
      ? resolveGameImageUrl(gameImageUrl, effectiveSlug)
      : gameName.toLowerCase().includes("pubg")
      ? "/images/games/pubg-mobile.png"
      : gameName.toLowerCase().includes("valorant")
      ? "/images/games/valorant.png"
      : gameName.toLowerCase().includes("free") || gameName.toLowerCase().includes("fire")
      ? "/images/games/free-fire.png"
      : "/images/games/mobile-legends.png";

    addItem({
      gameId: pkg.gameId,
      packageId: pkg.id,
      price: pkg.price,
      quantity: qty,
      name: String(pkg.amount),
      gameName: gameName,
      image: gameImg, 
    });
    const newTotal = totalCartCount + qty;
    toast.success("✅ Pack ajouté au panier !", {
      description: `${pkg.amount} (x${qty}) — Total: ${newTotal} ${newTotal > 1 ? "packs" : "pack"} au panier`,
      duration: 3000,
    });
  };

  useEffect(() => {
    let isMounted = true;

    const loadPackages = async () => {
      try {
        const slugMap: Record<string, string> = {
          "Mobile Legends": "mobile-legends",
          "Mobile Legends: Bang Bang": "mobile-legends",
          "mobile-legends": "mobile-legends",
          "MLBB": "mobile-legends",
          "mlbb": "mobile-legends",
          "Free Fire": "free-fire",
          "free-fire": "free-fire",
          "freefire": "free-fire",
          "PUBG Mobile": "pubg-mobile",
          "pubg-mobile": "pubg-mobile",
          "pubg": "pubg-mobile",
          "Valorant": "valorant",
          "valorant": "valorant",
        };
        const slug = gameSlug || slugMap[gameName] || slugMap[gameName.toLowerCase()] || (gameName ? gameName.toLowerCase().replace(/\s+/g, '-') : "mobile-legends");

        const { getPackagesByGame } = await import("@/lib/supabase/database");
        const dbPackages = await getPackagesByGame(slug);

        if (!isMounted) return;

        if (dbPackages.length > 0) {
          const mapped: Package[] = dbPackages.map((p, index) => ({
            id: p.id,
            gameId: slug,
            amount: p.label,
            price: p.price,
            currency: "DZD",
            emoji: p.emoji ?? null,
            popular: p.popular ?? (index === 2),
            active: true,
          }));
          setPackages(mapped);
        } else if (slug === "mobile-legends") {
          const { api } = await import("@/lib/api");
          const res = await api.getPackages("mobile-legends");
          if (isMounted) setPackages(res);
        } else {
          setPackages([]);
        }
      } catch (err) {
        console.error("PackageSelector load error:", err);
        setPackages([]);
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadPackages();
    return () => { isMounted = false; };
  }, [gameName, gameSlug]);

  const handlePackageClick = (pkg: Package) => {
    onSelect(pkg);
  };

  const handleProceed = () => {
    onNext();
    setTimeout(() => {
      document.getElementById("payment-selector-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
  };

  return (
    <Card id="package-selector-section" className="glass-card border-slate-200 dark:border-white/10 relative overflow-hidden">
      {/* Decorative gradient */}
      <div className="absolute top-1/2 left-0 w-64 h-64 bg-purple-500/10 rounded-full blur-3xl -z-10 -translate-x-1/2 -translate-y-1/2" />
      
      <CardHeader className="py-3.5 px-4 sm:px-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-primary/20 text-primary border border-primary/30 flex items-center justify-center text-xs font-bold shrink-0">2</span>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <CardTitle className="text-lg sm:text-xl text-slate-950 dark:text-white leading-tight font-bold">{t("select_package")}</CardTitle>
                {totalCartCount > 0 && (
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-gradient-to-r from-pink-500/15 to-primary/15 text-pink-700 dark:text-pink-300 border border-pink-500/30 flex items-center gap-1.5 shadow-sm animate-in zoom-in-75 duration-200">
                    <ShoppingCart className="w-3 h-3 text-pink-600 dark:text-pink-400" />
                    <span>{totalCartCount} {totalCartCount > 1 ? "packs" : "pack"} au panier</span>
                  </span>
                )}
              </div>
              <CardDescription className="text-xs text-slate-700 dark:text-muted-foreground mt-0.5">
                {t("choose_package")}
              </CardDescription>
            </div>
          </div>
          {onCollapse && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onCollapse}
              className="text-xs text-slate-700 dark:text-muted-foreground hover:text-slate-950 dark:hover:text-white h-7 px-2 sm:px-2.5 rounded-lg flex items-center gap-1 hover:bg-slate-200/70 dark:hover:bg-white/10"
              title="Masquer les forfaits"
            >
              <ChevronUp className="w-3.5 h-3.5" />
              <span className="text-[11px] font-medium hidden sm:inline">Masquer</span>
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0">
        {loading ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
            {[...Array(6)].map((_, i) => (
              <div 
                key={i} 
                className="relative rounded-xl border border-slate-200 dark:border-white/5 bg-slate-100 dark:bg-black/20 p-3 h-28 flex flex-col items-center justify-center gap-2 overflow-hidden"
              >
                <div className="absolute inset-0 -translate-x-full animate-[shimmer_1.5s_infinite] bg-gradient-to-r from-transparent via-white/40 dark:via-white/5 to-transparent" />
                <div className="w-10 h-10 rounded-full bg-slate-200 dark:bg-white/5" />
                <div className="w-14 h-3.5 rounded-full bg-slate-200 dark:bg-white/5" />
                <div className="w-16 h-3 rounded-full bg-slate-200 dark:bg-white/5" />
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {packages.map((pkg) => {
                const isSelected = selectedPackage?.id === pkg.id;
                return (
                  <div
                    key={pkg.id}
                    onClick={() => handlePackageClick(pkg)}
                    className={cn(
                      "relative cursor-pointer rounded-xl border p-3 sm:p-3.5 transition-all duration-200 flex flex-col items-center text-center gap-1 group overflow-hidden select-none",
                      isSelected
                        ? "border-primary bg-primary/10 dark:bg-primary/20 shadow-[0_0_20px_rgba(139,92,246,0.25)] dark:shadow-[0_0_20px_rgba(139,92,246,0.45)] ring-1 ring-primary/60 scale-[1.02]"
                        : "border-slate-200 bg-slate-50/90 hover:border-primary/40 hover:bg-white shadow-sm dark:border-white/10 dark:bg-black/40 dark:hover:border-white/30 dark:hover:bg-black/60 dark:hover:shadow-[0_0_12px_rgba(255,255,255,0.08)]"
                    )}
                  >
                    {pkg.popular && (
                      <div className="absolute -top-1.5 inset-x-0 mx-auto w-fit z-10">
                        <span className="bg-gradient-to-r from-pink-500 to-purple-600 text-white text-[9px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full shadow-md">
                          {t("popular")}
                        </span>
                      </div>
                    )}

                    {/* Add to Cart Button */}
                    <button 
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDirectAddToCart(pkg, 1);
                      }}
                      title={t("add_to_cart_title")}
                      className="absolute top-2 right-2 w-7 h-7 rounded-full bg-slate-200/80 hover:bg-primary text-slate-700 hover:text-white dark:bg-white/10 dark:text-white/70 flex items-center justify-center transition-all z-10 rtl:right-auto rtl:left-2"
                    >
                      <ShoppingCart className="w-3.5 h-3.5" />
                    </button>
                    
                    {/* Game-Specific Currency Tier Icon */}
                    <div className="relative w-full h-14 sm:h-16 flex items-center justify-center my-1 select-none">
                      <div className="absolute inset-0 bg-primary/10 rounded-full blur-lg opacity-0 group-hover:opacity-100 transition-opacity duration-300 pointer-events-none" />
                      <PackageCurrencyIcon
                        gameSlug={effectiveSlug}
                        gameName={gameName}
                        gameImageUrl={gameImageUrl}
                        gameEmoji={gameEmoji}
                        packageEmoji={pkg.emoji}
                        amount={pkg.amount}
                        index={packages.indexOf(pkg)}
                        size="md"
                      />
                    </div>
                    
                    <h3 className="font-bold text-slate-950 dark:text-white text-sm sm:text-base leading-tight">{pkg.amount}</h3>
                    
                    <div className="mt-0.5 flex items-baseline gap-1 text-primary">
                      <span className="font-bold text-xs sm:text-sm">{formatPrice(pkg.price)}</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quantity Selector Bar (Displayed when package selected) */}
            {selectedPackage && (
              <div className="p-3 sm:p-3.5 rounded-xl bg-purple-50 dark:bg-purple-950/40 border border-purple-200 dark:border-purple-500/30 flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 duration-200">
                <div className="flex items-center gap-3">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-slate-800 dark:text-white/90">{t("quantity")} :</span>
                    <div className="flex items-center bg-white dark:bg-black/60 border border-slate-300 dark:border-white/15 rounded-lg overflow-hidden shadow-inner">
                      <button
                        type="button"
                        className="h-8 w-8 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/15 active:bg-slate-200 dark:active:bg-white/25 flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        onClick={() => onQuantityChange?.(Math.max(1, quantity - 1))}
                        disabled={quantity <= 1}
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="w-10 text-center text-sm font-bold text-slate-950 dark:text-white select-none">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        className="h-8 w-8 text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/15 active:bg-slate-200 dark:active:bg-white/25 flex items-center justify-center transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
                        onClick={() => onQuantityChange?.(Math.min(99, quantity + 1))}
                        disabled={quantity >= 99}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <span className="text-xs text-slate-700 dark:text-muted-foreground hidden sm:inline">
                    ({selectedPackage.amount})
                  </span>
                </div>

                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] text-slate-700 dark:text-muted-foreground block uppercase tracking-wider">{t("total")}</span>
                    <span className="text-base sm:text-lg font-bold text-emerald-700 dark:text-emerald-400">
                      {formatPrice(selectedPackage.price * quantity)}
                    </span>
                  </div>
                </div>
              </div>
            )}

            {/* Bottom Actions with Down Arrow Flow */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-slate-200 dark:border-white/5">
              <Button type="button" variant="ghost" size="sm" onClick={onBack} className="text-slate-700 hover:text-slate-950 hover:bg-slate-100 dark:text-white/70 dark:hover:text-white dark:hover:bg-white/5 h-9 px-3">
                <ArrowLeft className="mr-1.5 w-4 h-4 rtl:rotate-180 rtl:ml-1.5 rtl:mr-0" />
                {t("back")}
              </Button>
              
              <div className="flex items-center gap-2">
                <Button 
                  type="button" 
                  variant="outline"
                  onClick={() => selectedPackage && handleDirectAddToCart(selectedPackage, quantity)}
                  disabled={!selectedPackage}
                  className="h-10 sm:h-11 px-4 rounded-xl font-semibold border-slate-300 bg-slate-100 hover:bg-slate-200 text-slate-900 dark:border-white/15 dark:bg-white/5 dark:hover:bg-white/10 dark:text-white transition-all flex items-center gap-2 disabled:opacity-50"
                  title="Ajouter directement au panier"
                >
                  <ShoppingCart className="w-4 h-4 text-primary" />
                  <span>Ajouter au panier</span>
                </Button>

                <Button 
                  type="button" 
                  onClick={handleProceed} 
                  disabled={!selectedPackage}
                  className="bg-gradient-to-r from-primary to-purple-600 hover:from-primary/90 hover:to-purple-600/90 text-white h-10 sm:h-11 px-5 sm:px-7 rounded-xl font-bold shadow-[0_0_20px_rgba(168,85,247,0.3)] transition-all flex items-center gap-2 disabled:opacity-50"
                >
                  <span>{t("buy_now")}</span>
                  <ArrowDown className="w-4 h-4 animate-bounce" />
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
