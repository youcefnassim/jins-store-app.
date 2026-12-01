"use client";

import {
  Coins,
  Eye,
  Gamepad2,
  GripVertical,
  Image as ImageIcon,
  Info,
  ListOrdered,
  Loader2,
  Pencil,
  Plus,
  Save,
  Star,
  Trash2,
  TrendingUp,
  Upload,
  X,
} from "lucide-react";
import { Reorder } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GameImage } from "@/components/ui/GameImage";
import { useCurrencyStore } from "@/store/useCurrencyStore";

interface GamePackage {
  id?: string;
  label: string;
  price: number;
  cost_usd?: number;
  provider_code?: string;
  popular?: boolean;
}

interface Game {
  id: string;
  name: string;
  slug: string;
  emoji: string;
  image_url?: string;
  category?: string;
  sort_order?: number;
  packages: GamePackage[];
}

interface GameFormState {
  name: string;
  slug: string;
  emoji: string;
  image_url: string;
  category: string;
  sort_order: number;
}

const CATEGORY_PRESETS = ["Jeux", "Abonnements", "Cartes Cadeaux", "IPTV", "Logiciels"];

const EMPTY_GAME_FORM: GameFormState = {
  name: "",
  slug: "",
  emoji: "🎮",
  image_url: "",
  category: "Jeux",
  sort_order: 0,
};

function computeMinPaidPrice(packages: GamePackage[] | undefined): number | null {
  if (!packages || packages.length === 0) return null;
  const paid = packages.map((p) => p.price).filter((price) => Number.isFinite(price) && price > 0);
  return paid.length > 0 ? Math.min(...paid) : 0;
}

interface GameFormModalProps {
  mode: "create" | "edit";
  open: boolean;
  onOpenChange: (open: boolean) => void;
  game: GameFormState;
  setGame: React.Dispatch<React.SetStateAction<GameFormState>>;
  packages: GamePackage[];
  setPackages: React.Dispatch<React.SetStateAction<GamePackage[]>>;
  usdRate: number;
  submitting: boolean;
  onSubmit: (e: React.FormEvent) => void;
}

/** Shared modal form for creating or updating a storefront game and its pricing packages. */
function GameFormModal({
  mode,
  open,
  onOpenChange,
  game,
  setGame,
  packages,
  setPackages,
  usdRate,
  submitting,
  onSubmit,
}: GameFormModalProps) {
  const isEdit = mode === "edit";
  const [isUploading, setIsUploading] = useState(false);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
      toast.error("Format non supporté (JPG, PNG, WebP ou GIF uniquement)");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Image trop lourde (maximum 5 Mo)");
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("folder", "games");

      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data?.url) {
        throw new Error(data?.error || "Échec de l'upload de la photo");
      }

      setGame((prev) => ({ ...prev, image_url: data.url }));
      toast.success("Photo uploadée avec succès !");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de l'upload de la photo");
    } finally {
      setIsUploading(false);
    }
  };

  const updatePkg = (index: number, field: keyof GamePackage, value: string | number | boolean) => {
    setPackages((prev) => prev.map((pkg, i) => (i === index ? { ...pkg, [field]: value } : pkg)));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-[#0a0c14] border border-white/10 shadow-[0_0_50px_rgba(0,0,0,0.5)] text-white sm:max-w-[740px] sm:rounded-3xl p-6 sm:p-8 max-h-[90vh] overflow-y-auto overflow-x-hidden">
        <DialogHeader className="mb-6">
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shadow-lg mb-4 ${
              isEdit
                ? "bg-gradient-to-br from-[#0097F4] to-cyan-600 shadow-sky-500/30"
                : "bg-gradient-to-br from-primary to-purple-600 shadow-primary/30"
            }`}
          >
            <Gamepad2 className="w-6 h-6 text-white" />
          </div>
          <DialogTitle className="text-2xl font-bold tracking-tight">
            {isEdit ? "Modifier le jeu" : "Nouveau Jeu"}
          </DialogTitle>
          <p className="text-sm text-slate-400">
            {isEdit
              ? "Modifiez la fiche, la catégorie d'accueil, l'image et les packs promotionnels."
              : "Ajoutez un produit et organisez sa catégorie et ses packs sur l'accueil."}
          </p>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 block">
                Nom du produit / jeu
              </label>
              <Input
                required
                value={game.name}
                onChange={(e) => setGame({ ...game, name: e.target.value })}
                className="h-11 bg-black/40 border-white/10 rounded-xl text-white placeholder:text-slate-600"
                placeholder="ex: Mobile Legends"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 block">
                Slug (URL)
              </label>
              <Input
                required
                value={game.slug}
                onChange={(e) =>
                  setGame({ ...game, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })
                }
                className="h-11 bg-black/40 border-white/10 rounded-xl text-white placeholder:text-slate-600"
                placeholder="ex: mobile-legends"
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
              <div className="sm:col-span-3">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 block">
                  Émoji
                </label>
                <Input
                  required
                  value={game.emoji}
                  onChange={(e) => setGame({ ...game, emoji: e.target.value })}
                  className="h-11 bg-black/40 border-white/10 rounded-xl text-white text-center text-lg"
                  placeholder="💎"
                />
              </div>

              <div className="sm:col-span-9">
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 block">
                  Photo de couverture (Upload direct)
                </label>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3.5">
                  <div
                    className="relative w-20 h-20 rounded-xl bg-slate-950 border border-white/15 overflow-hidden flex items-center justify-center p-1.5 shrink-0"
                    title="Aperçu de la photo"
                  >
                    <GameImage
                      key={`${game.slug}-${game.image_url}`}
                      src={game.image_url}
                      slug={game.slug || "preview"}
                      alt={game.name || "Aperçu"}
                      emoji={game.emoji}
                      className="max-w-full max-h-full object-contain rounded-lg"
                    />
                    {game.image_url && (
                      <button
                        type="button"
                        onClick={() => setGame({ ...game, image_url: "" })}
                        title="Retirer l'image"
                        aria-label="Retirer l'image"
                        className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/80 hover:bg-red-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </div>

                  <div className="flex-1 space-y-2">
                    <div className="relative">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={handlePhotoUpload}
                        disabled={isUploading}
                        aria-label="Uploader une photo de couverture"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
                      />
                      <div
                        className={`flex items-center justify-center gap-2.5 border-2 border-dashed rounded-xl px-4 py-3 text-sm transition-colors ${
                          isUploading
                            ? "border-[#0097F4]/50 bg-[#0097F4]/10 text-[#0097F4]"
                            : "border-white/20 bg-white/5 text-slate-300 hover:border-[#0097F4] hover:text-white hover:bg-[#0097F4]/10"
                        }`}
                      >
                        {isUploading ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                            <span className="font-semibold">Upload de la photo en cours...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-4 h-4 text-[#0097F4] shrink-0" />
                            <span className="font-semibold">
                              {game.image_url ? "Changer la photo (Upload)" : "Uploader une photo"}
                            </span>
                            <span className="text-[11px] text-slate-400 hidden sm:inline">(PNG, JPG, WebP)</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <ImageIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <Input
                        value={game.image_url}
                        onChange={(e) => setGame({ ...game, image_url: e.target.value })}
                        className="h-8 bg-black/30 border-white/10 rounded-lg text-xs text-slate-300 placeholder:text-slate-600 font-mono"
                        placeholder="Ou coller une URL / chemin (/images/games/...)"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 block">
                Catégorie (Section sur l&apos;Accueil)
              </label>
              <Input
                required
                value={game.category}
                onChange={(e) => setGame({ ...game, category: e.target.value })}
                className="h-11 bg-black/40 border-white/10 rounded-xl text-white placeholder:text-slate-600"
                placeholder="ex: Jeux, Abonnements, Cartes Cadeaux..."
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {CATEGORY_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setGame({ ...game, category: preset })}
                    className={`px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer ${
                      game.category === preset
                        ? "bg-[#0097F4]/20 text-[#0097F4] border-[#0097F4]/40"
                        : "bg-white/5 text-slate-400 border-white/10 hover:text-white"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 block">
                Ordre d&apos;affichage (0, 1, 2...)
              </label>
              <Input
                required
                type="number"
                value={Number.isNaN(game.sort_order) ? 0 : game.sort_order}
                onChange={(e) => setGame({ ...game, sort_order: parseInt(e.target.value, 10) || 0 })}
                className="h-11 bg-black/40 border-white/10 rounded-xl text-white"
                placeholder="0"
              />
            </div>
          </div>

          <div className="pt-5 border-t border-white/10 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-semibold text-lg text-white">Packs de prix</h3>
                <p className="text-xs text-slate-400">
                  Activez ★ Promo/Populaire sur un pack pour afficher le badge PROMO sur la carte d&apos;accueil.
                </p>
              </div>
              <Button
                type="button"
                onClick={() =>
                  setPackages((prev) => [...prev, { label: "", price: 0, cost_usd: 0, provider_code: "", popular: false }])
                }
                className="bg-white/5 hover:bg-white/10 text-white border border-white/10 rounded-xl h-10 px-4 shrink-0"
              >
                <Plus className="w-4 h-4 mr-1.5" /> Ajouter
              </Button>
            </div>

            <div className="space-y-3">
              {packages.map((pkg, index) => {
                const costDzd = Math.round((pkg.cost_usd || 0) * usdRate);
                const profitDzd = (pkg.price || 0) - costDzd;
                const marginPct = (pkg.price || 0) > 0 ? Math.round((profitDzd / pkg.price) * 100) : 0;

                return (
                  <div
                    key={pkg.id || index}
                    className="p-4 rounded-2xl bg-white/5 border border-white/10 relative group space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 items-end gap-3">
                      <div className="sm:col-span-4">
                        <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">
                          Label (ex: 86 Diamants)
                        </label>
                        <Input
                          required
                          value={pkg.label}
                          onChange={(e) => updatePkg(index, "label", e.target.value)}
                          className="h-10 bg-black/40 border-white/10 rounded-xl text-white text-sm"
                          placeholder="Nom du pack"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="text-[11px] font-semibold text-amber-300/90 uppercase tracking-wider mb-1.5 block">
                          ID MooGold
                        </label>
                        <Input
                          placeholder="ex: 215570"
                          value={pkg.provider_code || ""}
                          onChange={(e) => updatePkg(index, "provider_code", e.target.value)}
                          className="h-10 bg-black/40 border-amber-500/20 rounded-xl text-amber-300 font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">
                          Coût ($)
                        </label>
                        <Input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0.90"
                          value={pkg.cost_usd || ""}
                          onChange={(e) => updatePkg(index, "cost_usd", parseFloat(e.target.value) || 0)}
                          className="h-10 bg-black/40 border-white/10 rounded-xl text-white font-mono text-xs"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">
                          Vente (DA)
                        </label>
                        <Input
                          required
                          type="number"
                          min="0"
                          value={pkg.price}
                          onChange={(e) => updatePkg(index, "price", parseInt(e.target.value, 10) || 0)}
                          className="h-10 bg-black/40 border-white/10 rounded-xl text-[#27AE60] font-bold font-mono"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5 text-xs">
                      <button
                        type="button"
                        onClick={() => updatePkg(index, "popular", !pkg.popular)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-bold transition-colors cursor-pointer ${
                          pkg.popular
                            ? "bg-amber-500/20 border-amber-400/50 text-amber-300"
                            : "bg-black/30 border-white/10 text-slate-400 hover:text-white"
                        }`}
                      >
                        <Star className={`w-3.5 h-3.5 ${pkg.popular ? "fill-amber-400 text-amber-400" : ""}`} />
                        <span>{pkg.popular ? "Pack Promo / Populaire activé" : "Marquer Promo / Populaire"}</span>
                      </button>

                      {Boolean(pkg.cost_usd && pkg.cost_usd > 0) && (
                        <div className="flex items-center gap-2">
                          <span className="text-slate-400">
                            Coût: <strong className="text-white font-mono">{costDzd} DA</strong>
                          </span>
                          <span className="text-slate-600">•</span>
                          <span
                            className={`font-bold flex items-center gap-1 ${
                              profitDzd >= 0 ? "text-emerald-400" : "text-red-400"
                            }`}
                          >
                            <TrendingUp className="w-3.5 h-3.5" />
                            {profitDzd >= 0 ? `+${profitDzd}` : profitDzd} DA ({marginPct}%)
                          </span>
                        </div>
                      )}
                    </div>

                    {packages.length > 1 && (
                      <Button
                        type="button"
                        variant="ghost"
                        onClick={() => setPackages((prev) => prev.filter((_, i) => i !== index))}
                        aria-label="Supprimer ce pack"
                        className="absolute -top-2.5 -right-2.5 w-7 h-7 rounded-full bg-red-500 text-white shadow-lg opacity-100 md:opacity-0 md:group-hover:opacity-100 transition-all p-0 flex items-center justify-center hover:bg-red-600"
                      >
                        <X className="w-4 h-4" />
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-4 pt-5 border-t border-white/10">
            <Button
              type="button"
              variant="ghost"
              onClick={() => onOpenChange(false)}
              className="text-slate-400 hover:text-white hover:bg-white/5 rounded-xl px-6 h-11"
            >
              Annuler
            </Button>
            <Button
              type="submit"
              disabled={submitting || isUploading}
              className={`rounded-xl px-8 h-11 font-bold text-white shadow-lg ${
                isEdit
                  ? "bg-[#0097F4] hover:bg-[#0072F4] shadow-sky-500/25"
                  : "bg-gradient-to-r from-primary to-purple-600 hover:from-primary/90 hover:to-purple-600/90 shadow-primary/25"
              }`}
            >
              {submitting ? (
                <Loader2 className="w-5 h-5 mr-2 animate-spin" />
              ) : isEdit ? (
                "Enregistrer"
              ) : (
                "Sauvegarder le jeu"
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminGamesPage() {
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [isSavingOrder, setIsSavingOrder] = useState(false);

  // Currency Store & Rates (Saved in Supabase site_settings)
  const { rates, setRate } = useCurrencyStore();
  const [usdRate, setUsdRate] = useState(rates.USD || 242);
  const [eurRate, setEurRate] = useState(rates.EUR || 275);
  const [isSavingRates, setIsSavingRates] = useState(false);

  // Add & Edit Modal States
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [newGame, setNewGame] = useState<GameFormState>(EMPTY_GAME_FORM);
  const [newPackages, setNewPackages] = useState<GamePackage[]>([
    { label: "", price: 0, cost_usd: 0, provider_code: "", popular: false },
  ]);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editGameId, setEditGameId] = useState("");
  const [editGame, setEditGame] = useState<GameFormState>(EMPTY_GAME_FORM);
  const [editPackages, setEditPackages] = useState<GamePackage[]>([{ label: "", price: 0, popular: false }]);

  const fetchGames = useCallback(async () => {
    try {
      const res = await fetch(`/api/games?t=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok && Array.isArray(data.games)) {
        const sortedGames = (data.games as Game[]).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
        setGames(sortedGames);
      } else {
        throw new Error(data.error);
      }
    } catch {
      toast.error("Erreur lors du chargement des jeux");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadInitial = async () => {
      try {
        const [gamesRes, ratesRes] = await Promise.all([
          fetch(`/api/games?t=${Date.now()}`, { cache: "no-store" }),
          fetch("/api/settings/currency"),
        ]);
        const [gamesData, ratesData] = await Promise.all([
          gamesRes.json(),
          ratesRes.json().catch(() => ({})),
        ]);
        if (!cancelled) {
          if (gamesRes.ok && Array.isArray(gamesData.games)) {
            const sortedGames = (gamesData.games as Game[]).sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0));
            setGames(sortedGames);
          } else {
            toast.error("Erreur lors du chargement des jeux");
          }
          if (ratesData?.rates) {
            if (ratesData.rates.USD) {
              setUsdRate(ratesData.rates.USD);
              setRate("USD", ratesData.rates.USD);
            }
            if (ratesData.rates.EUR) {
              setEurRate(ratesData.rates.EUR);
              setRate("EUR", ratesData.rates.EUR);
            }
          }
        }
      } catch {
        if (!cancelled) toast.error("Erreur lors du chargement des jeux");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadInitial();
    return () => {
      cancelled = true;
    };
  }, [setRate]);

  const handleSaveRates = async () => {
    setIsSavingRates(true);
    try {
      const res = await fetch("/api/admin/settings/currency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ USD: usdRate, EUR: eurRate }),
      });
      const data = await res.json();
      if (res.ok) {
        setRate("USD", usdRate);
        setRate("EUR", eurRate);
        toast.success("✅ Taux de change enregistrés dans la base de données !");
      } else {
        toast.error(data.error || "Erreur lors de l'enregistrement des taux");
      }
    } catch {
      toast.error("Erreur de connexion au serveur");
    } finally {
      setIsSavingRates(false);
    }
  };

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Voulez-vous vraiment supprimer le jeu ${name} ?`)) return;

    try {
      const res = await fetch(`/api/admin/games?id=${id}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        toast.success("Jeu supprimé avec succès !");
        await fetchGames();
      } else {
        throw new Error(data.error);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de la suppression.");
    }
  };

  const handleCreateGame = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsAdding(true);
    try {
      const res = await fetch("/api/admin/games", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...newGame, packages: newPackages }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.schemaMigrationNeeded) {
          toast.warning("Jeu ajouté, mais exécutez supabase-migration-v3.sql dans Supabase pour sauvegarder Coût ($) et ID MooGold.");
        } else {
          toast.success("Jeu ajouté et publié sur la vitrine d'accueil !");
        }
        setIsAddOpen(false);
        setNewGame(EMPTY_GAME_FORM);
        setNewPackages([{ label: "", price: 0, cost_usd: 0, provider_code: "", popular: false }]);
        await fetchGames();
      } else {
        throw new Error(data.error);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de l'ajout.");
    } finally {
      setIsAdding(false);
    }
  };

  const openEditModal = (game: Game) => {
    setEditGameId(game.id);
    setEditGame({
      name: game.name,
      slug: game.slug,
      emoji: game.emoji || "🎮",
      image_url: game.image_url || "",
      category: game.category || "Jeux",
      sort_order: game.sort_order || 0,
    });
    setEditPackages(game.packages?.length > 0 ? [...game.packages] : [{ label: "", price: 0, popular: false }]);
    setIsEditOpen(true);
  };

  const handleUpdateGame = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsEditing(true);
    try {
      const res = await fetch("/api/admin/games", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: editGameId, ...editGame, packages: editPackages }),
      });
      const data = await res.json();
      if (res.ok) {
        if (data.schemaMigrationNeeded) {
          toast.warning("Jeu mis à jour, mais exécutez supabase-migration-v3.sql dans Supabase pour sauvegarder Coût ($) et ID MooGold.");
        } else {
          toast.success("Jeu mis à jour et synchronisé avec l'accueil !");
        }
        setIsEditOpen(false);
        await fetchGames();
      } else {
        throw new Error(data.error);
      }
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de la mise à jour.");
    } finally {
      setIsEditing(false);
    }
  };

  const handleSaveReorder = async () => {
    setIsSavingOrder(true);
    try {
      const orderedGames = games.map((game, index) => ({
        id: game.id,
        sort_order: index,
      }));

      const res = await fetch("/api/admin/games/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedGames }),
      });

      const data = await res.json();
      if (res.ok) {
        toast.success("Ordre sauvegardé avec succès !");
        setIsReorderMode(false);
        await fetchGames();
      } else {
        throw new Error(data.error);
      }
    } catch (error: unknown) {
      toast.error(error instanceof Error ? error.message : "Erreur lors de la sauvegarde.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const categories = useMemo(
    () => Array.from(new Set(games.map((g) => g.category?.trim() || "Jeux"))),
    [games]
  );

  const groupedSections = useMemo(() => {
    const visibleCategories = activeCategory === "all"
      ? categories
      : categories.filter((c) => c === activeCategory);
    return visibleCategories.map((cat) => ({
      category: cat,
      items: games.filter((g) => (g.category?.trim() || "Jeux") === cat),
    }));
  }, [activeCategory, categories, games]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Jeux &amp; Packs</h1>
          <p className="text-slate-400 text-sm mt-1">
            Catalogue dynamique synchronisé avec la vitrine d&apos;accueil
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Button
            asChild
            variant="outline"
            className="w-full sm:w-auto border-[#0097F4]/30 bg-[#0097F4]/10 text-[#0097F4] rounded-xl hover:bg-[#0097F4]/20"
          >
            <Link href="/#offers" target="_blank">
              <Eye className="w-4 h-4 mr-2" />
              Voir la vitrine
            </Link>
          </Button>
          {isReorderMode ? (
            <Button
              onClick={handleSaveReorder}
              disabled={isSavingOrder}
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-lg shadow-emerald-500/20"
            >
              {isSavingOrder ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Sauvegarder l&apos;ordre
            </Button>
          ) : (
            <Button
              onClick={() => setIsReorderMode(true)}
              variant="outline"
              className="w-full sm:w-auto flex-1 border-white/10 bg-black/40 text-white rounded-xl hover:bg-white/10"
            >
              <ListOrdered className="w-4 h-4 mr-2" />
              Réorganiser
            </Button>
          )}
          <Button
            onClick={() => setIsAddOpen(true)}
            className="w-full sm:w-auto flex-1 bg-primary hover:bg-primary/90 text-white rounded-xl shadow-lg shadow-primary/20"
          >
            <Plus className="w-4 h-4 mr-2" />
            Ajouter un jeu
          </Button>
        </div>
      </div>

      {/* Exchange Rates & Currency Widget */}
      <div className="bg-[#0e1326] border border-white/10 rounded-2xl p-4 sm:p-5 shadow-xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 shrink-0">
              <Coins className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-white text-sm flex items-center gap-2">
                Taux de Change &amp; Calculateur de Marges
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  Système Actif
                </span>
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Fixez vos taux d&apos;achat du Dollar ($) et de l&apos;Euro (€) pour calculer automatiquement vos gains nets
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-3 py-1.5">
              <span className="text-sm">🇺🇸 1 USD =</span>
              <input
                type="number"
                value={usdRate}
                onChange={(e) => setUsdRate(Number(e.target.value))}
                className="w-16 bg-black/40 border border-white/20 rounded-lg px-2 py-1 text-xs text-white font-mono font-bold text-center"
              />
              <span className="text-xs text-slate-400 font-semibold">DZD</span>
            </div>

            <div className="flex items-center gap-2 bg-white/5 border border-white/10 rounded-xl px-3 py-1.5">
              <span className="text-sm">🇪🇺 1 EUR =</span>
              <input
                type="number"
                value={eurRate}
                onChange={(e) => setEurRate(Number(e.target.value))}
                className="w-16 bg-black/40 border-white/20 rounded-lg px-2 py-1 text-xs text-white font-mono font-bold text-center"
              />
              <span className="text-xs text-slate-400 font-semibold">DZD</span>
            </div>

            <Button
              type="button"
              onClick={handleSaveRates}
              disabled={isSavingRates}
              size="sm"
              className="bg-primary hover:bg-primary/90 text-white rounded-xl text-xs h-9 px-4 shadow-lg shadow-primary/20"
            >
              {isSavingRates ? <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" /> : <Save className="w-3.5 h-3.5 mr-1.5" />}
              Sauvegarder
            </Button>
          </div>
        </div>
      </div>

      <div className="bg-sky-500/10 border border-sky-500/20 rounded-xl p-4 flex gap-3 text-sm text-sky-300">
        <Info className="w-4 h-4 flex-shrink-0 mt-0.5 text-[#0097F4]" />
        <div>
          <strong>Vitrine d&apos;Accueil Synchronisée :</strong> Les catégories, images, badges{" "}
          <span className="px-1.5 py-0.5 rounded bg-rose-600/80 text-white text-[10px] font-bold">PROMO</span>{" "}
          et prix minimum affichés sur la page d&apos;accueil proviennent directement de cette configuration Supabase.
        </div>
      </div>

      {/* Category Filter Pills when multiple categories exist */}
      {!loading && !isReorderMode && categories.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory("all")}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide border transition-colors cursor-pointer ${
              activeCategory === "all"
                ? "bg-[#0097F4] text-white border-[#0097F4]"
                : "bg-white/5 text-slate-300 border-white/10 hover:border-[#0097F4]/50"
            }`}
          >
            Toutes ({games.length})
          </button>
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setActiveCategory(cat)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide border transition-colors cursor-pointer ${
                activeCategory === cat
                  ? "bg-[#0097F4] text-white border-[#0097F4]"
                  : "bg-white/5 text-slate-300 border-white/10 hover:border-[#0097F4]/50"
              }`}
            >
              {cat} ({games.filter((g) => (g.category?.trim() || "Jeux") === cat).length})
            </button>
          ))}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-8 h-8 text-primary animate-spin" />
        </div>
      ) : games.length === 0 ? (
        <div className="text-center py-12 text-slate-400">
          <Gamepad2 className="w-12 h-12 mx-auto mb-4 opacity-50" />
          <p>Aucun jeu trouvé dans la base de données.</p>
          <p className="text-sm">Ajoutez un premier jeu pour l&apos;afficher sur la boutique.</p>
        </div>
      ) : isReorderMode ? (
        <div className="bg-[#0d1020] border border-white/5 rounded-2xl p-6">
          <p className="text-sm text-slate-400 mb-6 flex items-center gap-2">
            <Info className="w-4 h-4" />
            Glissez-déposez les jeux pour les réorganiser. N&apos;oubliez pas de sauvegarder une fois terminé.
          </p>
          <Reorder.Group axis="y" values={games} onReorder={setGames} className="space-y-3">
            {games.map((game, index) => (
              <Reorder.Item
                key={game.id}
                value={game}
                className="bg-black/40 border border-white/10 rounded-xl p-4 flex items-center justify-between cursor-grab active:cursor-grabbing hover:bg-white/5 transition-colors"
              >
                <div className="flex items-center gap-4">
                  <div className="p-2 bg-white/5 rounded-lg text-slate-400">
                    <GripVertical className="w-5 h-5" />
                  </div>
                  <div className="w-10 h-10 rounded-lg bg-slate-950 border border-white/10 overflow-hidden flex items-center justify-center p-1">
                    <GameImage
                      src={game.image_url}
                      slug={game.slug}
                      alt={game.name}
                      emoji={game.emoji}
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>
                  <div>
                    <h3 className="font-bold text-white text-lg">{game.name}</h3>
                    <p className="text-xs text-[#0097F4]">{game.category || "Jeux"}</p>
                  </div>
                </div>
                <div className="text-sm font-bold text-slate-500">#{index + 1}</div>
              </Reorder.Item>
            ))}
          </Reorder.Group>
        </div>
      ) : (
        <div className="space-y-10">
          {groupedSections.map(({ category, items }) => (
            <div key={category} className="space-y-5">
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold uppercase tracking-wider text-[#0097F4] mb-2">
                  {category}
                </h2>
                <div className="w-full h-[3px] bg-[#0097F4]/80 rounded-full" />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {items.map((game) => {
                  const minPrice = computeMinPaidPrice(game.packages);
                  const hasPopular = Boolean(game.packages?.some((p) => p.popular));
                  const zeroPriceCount = (game.packages || []).filter((p) => !p.price || p.price <= 0).length;

                  return (
                    <div
                      key={game.id}
                      className="bg-[#0d1020] border border-white/10 hover:border-[#0097F4]/50 rounded-2xl overflow-hidden flex flex-col transition-all shadow-lg group"
                    >
                      {/* Storefront-Aligned Card Header with Cover Preview */}
                      <div className="p-4 border-b border-white/10 flex items-center justify-between gap-3 bg-white/[0.02]">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative w-16 h-16 rounded-xl bg-slate-950 border border-white/10 overflow-hidden flex items-center justify-center p-1.5 shrink-0">
                            <GameImage
                              src={game.image_url}
                              slug={game.slug}
                              alt={game.name}
                              emoji={game.emoji}
                              className="max-w-full max-h-full object-contain"
                            />
                            {hasPopular && (
                              <span className="absolute top-1 left-1 px-1 py-0.2 rounded bg-rose-600 text-white text-[8px] font-extrabold uppercase">
                                PROMO
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <h3 className="font-extrabold uppercase tracking-tight text-white text-sm sm:text-base truncate">
                              {game.name}
                            </h3>
                            <div className="flex flex-wrap items-center gap-1.5 mt-1">
                              <span className="text-[10px] bg-white/10 px-2 py-0.5 rounded text-slate-300">
                                Ordre: {game.sort_order || 0}
                              </span>
                              <span className="text-[10px] bg-white/10 px-2 py-0.5 rounded text-slate-300">
                                {game.packages?.length || 0} packs
                              </span>
                              {minPrice !== null && (
                                <span className="text-[11px] font-extrabold text-[#27AE60] font-mono">
                                  dès {minPrice} DA
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="flex gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => openEditModal(game)}
                            className="p-2 text-[#0097F4] hover:bg-[#0097F4]/15 rounded-lg transition-colors cursor-pointer"
                            title="Modifier ce jeu"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(game.id, game.name)}
                            className="p-2 text-red-500 hover:bg-red-500/15 rounded-lg transition-colors cursor-pointer"
                            title="Supprimer ce jeu"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {zeroPriceCount > 0 && (
                        <div className="px-4 py-1.5 bg-amber-500/10 border-b border-amber-500/20 text-[11px] text-amber-300">
                          ⚠️ {zeroPriceCount} pack(s) à 0 DA (masqués du prix min vitrine)
                        </div>
                      )}

                      {/* Packages List */}
                      <div className="p-3.5 space-y-1.5 flex-1">
                        {game.packages?.map((pkg) => (
                          <div
                            key={pkg.id || pkg.label}
                            className="flex items-center justify-between px-3 py-2 bg-white/[0.03] hover:bg-white/[0.06] rounded-xl transition-colors gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="text-xs sm:text-sm text-slate-200 truncate">{pkg.label}</span>
                              {pkg.popular && (
                                <span className="inline-flex items-center gap-0.5 text-[9px] font-bold bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded shrink-0">
                                  <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                                  PROMO
                                </span>
                              )}
                              {pkg.provider_code && (
                                <span className="text-[10px] font-mono bg-amber-500/10 text-amber-300 border border-amber-500/20 px-1.5 py-0.5 rounded shrink-0">
                                  ID: {pkg.provider_code}
                                </span>
                              )}
                            </div>
                            <span
                              className={`text-xs sm:text-sm font-extrabold font-mono shrink-0 ${
                                pkg.price > 0 ? "text-[#27AE60]" : "text-amber-400"
                              }`}
                            >
                              {pkg.price} DA
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="px-3.5 pb-3.5 pt-1">
                        <button
                          type="button"
                          onClick={() => openEditModal(game)}
                          className="w-full h-9 rounded-[4px] bg-[#0097F4] hover:bg-[#0072F4] text-white text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer"
                        >
                          Modifier les packs &amp; promos
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      <GameFormModal
        mode="edit"
        open={isEditOpen}
        onOpenChange={setIsEditOpen}
        game={editGame}
        setGame={setEditGame}
        packages={editPackages}
        setPackages={setEditPackages}
        usdRate={usdRate}
        submitting={isEditing}
        onSubmit={handleUpdateGame}
      />

      <GameFormModal
        mode="create"
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        game={newGame}
        setGame={setNewGame}
        packages={newPackages}
        setPackages={setNewPackages}
        usdRate={usdRate}
        submitting={isAdding}
        onSubmit={handleCreateGame}
      />
    </div>
  );
}
