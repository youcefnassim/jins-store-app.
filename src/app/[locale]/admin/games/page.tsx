"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Coins,
  Eye,
  Gamepad2,
  GripVertical,
  Image as ImageIcon,
  Info,
  Layers,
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
import { Reorder, useDragControls } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Link } from "@/i18n/routing";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { GameEmoji, GameImage, isEmojiImageUrl } from "@/components/ui/GameImage";
import {
  resolveOrderedCategories,
  sortGamesWithCategories,
} from "@/lib/supabase/database";
import { invalidateClientCatalogCache } from "@/lib/clientCache";
import { useCurrencyStore } from "@/store/useCurrencyStore";

interface GamePackage {
  id?: string;
  _clientKey?: string;
  label: string;
  price: number;
  emoji?: string | null;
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

const EMPTY_PACKAGE: GamePackage = {
  label: "",
  price: 0,
  emoji: "",
  cost_usd: 0,
  provider_code: "",
  popular: false,
};

let pkgClientKeySeq = 0;
function createEmptyPackage(): GamePackage {
  pkgClientKeySeq += 1;
  return { ...EMPTY_PACKAGE, _clientKey: `pkg-${pkgClientKeySeq}` };
}

const EMPTY_GAME_FORM: GameFormState = {
  name: "",
  slug: "",
  emoji: "🎮",
  image_url: "",
  category: "Jeux",
  sort_order: 0,
};

async function uploadAdminImageAsset(file: File, folder: "games" | "emojis"): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp", "image/gif"].includes(file.type)) {
    throw new Error("Format non supporté (JPG, PNG, WebP ou GIF uniquement)");
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Image trop lourde (maximum 5 Mo)");
  }

  const formData = new FormData();
  formData.append("file", file);
  formData.append("folder", folder);

  const res = await fetch("/api/admin/upload", {
    method: "POST",
    body: formData,
  });
  const data = await res.json();
  if (!res.ok || !data?.url) {
    throw new Error(data?.error || "Échec de l'upload de l'image");
  }
  return data.url as string;
}

function computeMinPaidPrice(packages: GamePackage[] | undefined): number | null {
  if (!packages || packages.length === 0) return null;
  const paid = packages.map((p) => p.price).filter((price) => Number.isFinite(price) && price > 0);
  return paid.length > 0 ? Math.min(...paid) : 0;
}

interface SortablePackageCardProps {
  pkg: GamePackage;
  index: number;
  total: number;
  usdRate: number;
  isUploadingPkg: boolean;
  uploadDisabled: boolean;
  onUpdateField: (index: number, field: keyof GamePackage, value: string | number | boolean) => void;
  onMove: (index: number, action: "top" | "up" | "down") => void;
  onRemove: (index: number) => void;
  onUploadEmoji: (e: React.ChangeEvent<HTMLInputElement>, index: number) => void;
}

/** Draggable and button-reorderable offer editor card inside Add/Edit Game modal. */
function SortablePackageCard({
  pkg,
  index,
  total,
  usdRate,
  isUploadingPkg,
  uploadDisabled,
  onUpdateField,
  onMove,
  onRemove,
  onUploadEmoji,
}: SortablePackageCardProps) {
  const dragControls = useDragControls();
  const costDzd = Math.round((pkg.cost_usd || 0) * usdRate);
  const profitDzd = (pkg.price || 0) - costDzd;
  const marginPct = (pkg.price || 0) > 0 ? Math.round((profitDzd / pkg.price) * 100) : 0;

  return (
    <Reorder.Item
      value={pkg}
      dragListener={false}
      dragControls={dragControls}
      className="p-4 rounded-2xl bg-[#111528] border border-white/10 hover:border-[#0097F4]/35 relative group space-y-3 shadow-sm"
    >
      {/* Position Handle + Quick Order Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-white/10">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={(e) => dragControls.start(e)}
            title="Glisser pour déplacer cette offre"
            aria-label={`Déplacer l'offre ${index + 1}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-[#0097F4]/15 border border-white/10 hover:border-[#0097F4]/40 text-slate-300 hover:text-white cursor-grab active:cursor-grabbing touch-none transition-colors"
          >
            <GripVertical className="w-3.5 h-3.5 text-[#0097F4]" />
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#0097F4]">
              #{index + 1}
            </span>
          </button>
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Glissez ou utilisez les flèches pour changer la position
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onMove(index, "top")}
            disabled={index === 0}
            title="Placer en 1re position"
            aria-label="Placer en 1re position"
            className="h-7 px-2 rounded-lg bg-white/5 hover:bg-[#0097F4]/20 text-[11px] font-bold text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center gap-1 cursor-pointer"
          >
            <ArrowUpToLine className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Top</span>
          </button>
          <button
            type="button"
            onClick={() => onMove(index, "up")}
            disabled={index === 0}
            title="Monter d'une position"
            aria-label="Monter d'une position"
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-[#0097F4]/20 text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center justify-center cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onMove(index, "down")}
            disabled={index === total - 1}
            title="Descendre d'une position"
            aria-label="Descendre d'une position"
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-[#0097F4]/20 text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center justify-center cursor-pointer"
          >
            <ArrowDown className="w-3.5 h-3.5" />
          </button>
          {total > 1 && (
            <button
              type="button"
              onClick={() => onRemove(index)}
              title="Supprimer cette offre"
              aria-label="Supprimer cette offre"
              className="w-7 h-7 ml-1 rounded-lg bg-red-500/15 hover:bg-red-500 text-red-400 hover:text-white transition-colors flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 items-end gap-3">
        <div className="sm:col-span-4">
          <label className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5 block">
            Label (ex: 86 Diamants)
          </label>
          <Input
            required
            value={pkg.label}
            onChange={(e) => onUpdateField(index, "label", e.target.value)}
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
            onChange={(e) => onUpdateField(index, "provider_code", e.target.value)}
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
            onChange={(e) => onUpdateField(index, "cost_usd", parseFloat(e.target.value) || 0)}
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
            onChange={(e) => onUpdateField(index, "price", parseInt(e.target.value, 10) || 0)}
            className="h-10 bg-black/40 border-white/10 rounded-xl text-[#27AE60] font-bold font-mono"
          />
        </div>
      </div>

      {/* Per-offer custom emoji or uploaded photo */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 pt-2 border-t border-white/5">
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className="relative w-10 h-10 rounded-xl bg-black/50 border border-white/15 flex items-center justify-center overflow-hidden p-1 shrink-0"
            title="Émoji ou photo de cette offre"
          >
            <GameEmoji
              key={pkg.emoji || `empty-${index}`}
              emoji={pkg.emoji}
              alt={pkg.label || "Offre"}
              imgClassName="w-full h-full object-contain rounded-md"
              textClassName="text-xl leading-none select-none"
              fallbackClassName="w-4 h-4 text-white/30"
            />
            {pkg.emoji && (
              <button
                type="button"
                onClick={() => onUpdateField(index, "emoji", "")}
                title="Retirer l'émoji de cette offre"
                aria-label="Retirer l'émoji de cette offre"
                className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-black/85 hover:bg-red-600 text-white flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            )}
          </div>
          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider whitespace-nowrap">
            Émoji / Photo de l&apos;offre
          </span>
        </div>

        <div className="flex-1 flex flex-wrap sm:flex-nowrap items-center gap-2 min-w-0">
          <div className="relative shrink-0">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={(e) => onUploadEmoji(e, index)}
              disabled={uploadDisabled}
              aria-label={`Uploader émoji ou photo pour ${pkg.label || `l'offre ${index + 1}`}`}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
            />
            <div
              className={`inline-flex items-center gap-1.5 border border-dashed rounded-lg px-2.5 h-8 text-xs font-semibold transition-colors ${
                isUploadingPkg
                  ? "border-[#0097F4]/60 bg-[#0097F4]/15 text-[#0097F4]"
                  : "border-white/20 bg-black/30 text-slate-300 hover:border-[#0097F4] hover:text-white hover:bg-[#0097F4]/10"
              }`}
            >
              {isUploadingPkg ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                  <span>Upload...</span>
                </>
              ) : (
                <>
                  <Upload className="w-3.5 h-3.5 text-[#0097F4] shrink-0" />
                  <span>
                    {isEmojiImageUrl(pkg.emoji) ? "Changer photo" : "Uploader émoji / photo"}
                  </span>
                </>
              )}
            </div>
          </div>

          <Input
            value={pkg.emoji || ""}
            onChange={(e) => onUpdateField(index, "emoji", e.target.value)}
            className="h-8 flex-1 min-w-[140px] bg-black/30 border-white/10 rounded-lg text-xs text-slate-200 placeholder:text-slate-600 font-mono"
            placeholder="👑 ou laisser vide"
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/5 text-xs">
        <button
          type="button"
          onClick={() => onUpdateField(index, "popular", !pkg.popular)}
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
    </Reorder.Item>
  );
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
  const [uploadingField, setUploadingField] = useState<"image_url" | "emoji" | null>(null);
  const [uploadingPkgIndex, setUploadingPkgIndex] = useState<number | null>(null);

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    folder: "games" | "emojis",
    field: "image_url" | "emoji"
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingField(field);
    try {
      const url = await uploadAdminImageAsset(file, folder);
      setGame((prev) => ({ ...prev, [field]: url }));
      toast.success(field === "emoji" ? "Émoji / icône uploadé avec succès !" : "Photo uploadée avec succès !");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de l'upload de l'image");
    } finally {
      setUploadingField(null);
    }
  };

  const handlePackageEmojiUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    pkgIndex: number
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setUploadingPkgIndex(pkgIndex);
    try {
      const url = await uploadAdminImageAsset(file, "emojis");
      setPackages((prev) =>
        prev.map((pkg, i) => (i === pkgIndex ? { ...pkg, emoji: url } : pkg))
      );
      toast.success("Émoji / photo de l'offre uploadé !");
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Erreur lors de l'upload");
    } finally {
      setUploadingPkgIndex(null);
    }
  };

  const updatePkg = (index: number, field: keyof GamePackage, value: string | number | boolean) => {
    setPackages((prev) => prev.map((pkg, i) => (i === index ? { ...pkg, [field]: value } : pkg)));
  };

  const movePkg = (index: number, action: "top" | "up" | "down") => {
    setPackages((prev) => {
      if (index < 0 || index >= prev.length) return prev;
      const next = [...prev];
      if (action === "top") {
        if (index === 0) return prev;
        const [moved] = next.splice(index, 1);
        next.unshift(moved);
      } else if (action === "up") {
        if (index === 0) return prev;
        [next[index - 1], next[index]] = [next[index], next[index - 1]];
      } else {
        if (index >= next.length - 1) return prev;
        [next[index], next[index + 1]] = [next[index + 1], next[index]];
      }
      return next;
    });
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

          <div className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-start">
              {/* Emoji / Currency Icon Uploader */}
              <div>
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 block">
                  Émoji / Icône (Upload ou texte)
                </label>
                <div className="flex items-start gap-3">
                  <div
                    className="relative w-16 h-16 rounded-xl bg-slate-950 border border-white/15 overflow-hidden flex items-center justify-center p-1.5 shrink-0"
                    title="Aperçu de l'émoji"
                  >
                    <GameEmoji
                      key={game.emoji || "default"}
                      emoji={game.emoji}
                      alt={game.name || "Émoji"}
                      imgClassName="max-w-full max-h-full object-contain rounded-lg"
                      textClassName="text-2xl leading-none"
                      fallbackClassName="w-7 h-7 text-white/40"
                    />
                    {isEmojiImageUrl(game.emoji) && (
                      <button
                        type="button"
                        onClick={() => setGame({ ...game, emoji: "🎮" })}
                        title="Revenir à l'émoji par défaut"
                        aria-label="Retirer l'icône uploadée"
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 hover:bg-red-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="relative">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => handleImageUpload(e, "emojis", "emoji")}
                        disabled={uploadingField !== null}
                        aria-label="Uploader un émoji ou icône"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
                      />
                      <div
                        className={`flex items-center justify-center gap-2 border-2 border-dashed rounded-xl px-3 py-2 text-xs transition-colors ${
                          uploadingField === "emoji"
                            ? "border-[#0097F4]/50 bg-[#0097F4]/10 text-[#0097F4]"
                            : "border-white/20 bg-white/5 text-slate-300 hover:border-[#0097F4] hover:text-white hover:bg-[#0097F4]/10"
                        }`}
                      >
                        {uploadingField === "emoji" ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span className="font-semibold truncate">Upload émoji...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5 text-[#0097F4] shrink-0" />
                            <span className="font-semibold truncate">
                              {isEmojiImageUrl(game.emoji) ? "Changer l'icône" : "Uploader émoji"}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <Input
                      required
                      value={game.emoji}
                      onChange={(e) => setGame({ ...game, emoji: e.target.value })}
                      className="h-8 bg-black/30 border-white/10 rounded-lg text-xs text-slate-200 placeholder:text-slate-600 font-mono"
                      placeholder="💎 ou URL uploadée"
                    />
                  </div>
                </div>
              </div>

              {/* Cover Image Uploader */}
              <div>
                <label className="text-xs font-semibold text-slate-300 uppercase tracking-wider mb-2 block">
                  Photo de couverture (Upload direct)
                </label>
                <div className="flex items-start gap-3">
                  <div
                    className="relative w-16 h-16 rounded-xl bg-slate-950 border border-white/15 overflow-hidden flex items-center justify-center p-1.5 shrink-0"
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
                        className="absolute top-0.5 right-0.5 w-4 h-4 rounded-full bg-black/80 hover:bg-red-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex-1 space-y-2 min-w-0">
                    <div className="relative">
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={(e) => handleImageUpload(e, "games", "image_url")}
                        disabled={uploadingField !== null}
                        aria-label="Uploader une photo de couverture"
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed z-10"
                      />
                      <div
                        className={`flex items-center justify-center gap-2 border-2 border-dashed rounded-xl px-3 py-2 text-xs transition-colors ${
                          uploadingField === "image_url"
                            ? "border-[#0097F4]/50 bg-[#0097F4]/10 text-[#0097F4]"
                            : "border-white/20 bg-white/5 text-slate-300 hover:border-[#0097F4] hover:text-white hover:bg-[#0097F4]/10"
                        }`}
                      >
                        {uploadingField === "image_url" ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                            <span className="font-semibold truncate">Upload photo...</span>
                          </>
                        ) : (
                          <>
                            <Upload className="w-3.5 h-3.5 text-[#0097F4] shrink-0" />
                            <span className="font-semibold truncate">
                              {game.image_url ? "Changer la photo" : "Uploader photo"}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                      <Input
                        value={game.image_url}
                        onChange={(e) => setGame({ ...game, image_url: e.target.value })}
                        className="h-8 bg-black/30 border-white/10 rounded-lg text-xs text-slate-300 placeholder:text-slate-600 font-mono"
                        placeholder="/images/games/... ou URL"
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
                  Glissez ou utilisez ↑ ↓ pour ordonner les offres, uploadez un émoji par offre, et activez ★ Promo.
                </p>
              </div>
              <Button
                type="button"
                onClick={() => setPackages((prev) => [...prev, createEmptyPackage()])}
                className="bg-white/5 hover:bg-white/10 text-white border border-white/10 rounded-xl h-10 px-4 shrink-0"
              >
                <Plus className="w-4 h-4 mr-1.5" /> Ajouter
              </Button>
            </div>

            <Reorder.Group
              axis="y"
              values={packages}
              onReorder={setPackages}
              className="space-y-3"
            >
              {packages.map((pkg, index) => (
                <SortablePackageCard
                  key={pkg.id || pkg._clientKey || `pkg-idx-${index}`}
                  pkg={pkg}
                  index={index}
                  total={packages.length}
                  usdRate={usdRate}
                  isUploadingPkg={uploadingPkgIndex === index}
                  uploadDisabled={uploadingField !== null || uploadingPkgIndex !== null}
                  onUpdateField={updatePkg}
                  onMove={movePkg}
                  onRemove={(removeIdx) =>
                    setPackages((prev) => prev.filter((_, i) => i !== removeIdx))
                  }
                  onUploadEmoji={handlePackageEmojiUpload}
                />
              ))}
            </Reorder.Group>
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
              disabled={submitting || uploadingField !== null || uploadingPkgIndex !== null}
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
  const [savedCategoryOrder, setSavedCategoryOrder] = useState<string[]>([]);
  const [orderedCategories, setOrderedCategories] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeCategory, setActiveCategory] = useState<string>("all");
  const [isReorderMode, setIsReorderMode] = useState(false);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [reorderBackup, setReorderBackup] = useState<{
    games: Game[];
    categories: string[];
  } | null>(null);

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
    { ...EMPTY_PACKAGE, _clientKey: "init-create-0" },
  ]);

  const [isEditOpen, setIsEditOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editGameId, setEditGameId] = useState("");
  const [editGame, setEditGame] = useState<GameFormState>(EMPTY_GAME_FORM);
  const [editPackages, setEditPackages] = useState<GamePackage[]>([
    { ...EMPTY_PACKAGE, _clientKey: "init-edit-0" },
  ]);

  const fetchGames = useCallback(async () => {
    try {
      const res = await fetch(`/api/games?t=${Date.now()}`, { cache: "no-store" });
      const data = await res.json();
      if (res.ok && Array.isArray(data.games)) {
        const orderFromApi = Array.isArray(data.categoryOrder) ? (data.categoryOrder as string[]) : [];
        const { games: sortedGames, categories } = sortGamesWithCategories(
          data.games as Game[],
          orderFromApi
        );
        setGames(sortedGames);
        setSavedCategoryOrder(categories);
        setOrderedCategories(categories);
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
            const orderFromApi = Array.isArray(gamesData.categoryOrder)
              ? (gamesData.categoryOrder as string[])
              : [];
            const { games: sortedGames, categories } = sortGamesWithCategories(
              gamesData.games as Game[],
              orderFromApi
            );
            setGames(sortedGames);
            setSavedCategoryOrder(categories);
            setOrderedCategories(categories);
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

    const prevGames = games;
    setGames((prev) => prev.filter((g) => g.id !== id));

    try {
      const res = await fetch(`/api/admin/games?id=${id}`, { method: "DELETE" });
      const data = await res.json();
      if (res.ok) {
        invalidateClientCatalogCache();
        toast.success("Jeu supprimé avec succès !");
        void fetchGames();
      } else {
        throw new Error(data.error);
      }
    } catch (err: unknown) {
      setGames(prevGames);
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
        invalidateClientCatalogCache();
        if (data.game) {
          const optimisticCreated: Game = {
            ...data.game,
            packages: newPackages,
          };
          const { games: sortedNext, categories: nextCats } = sortGamesWithCategories(
            [...games, optimisticCreated],
            savedCategoryOrder
          );
          setGames(sortedNext);
          setSavedCategoryOrder(nextCats);
          setOrderedCategories(nextCats);
        }
        if (data.schemaMigrationNeeded) {
          toast.warning("Jeu ajouté, mais exécutez supabase-migration-v3.sql dans Supabase pour sauvegarder Coût ($) et ID MooGold.");
        } else {
          toast.success("Jeu ajouté et publié sur la vitrine d'accueil !");
        }
        setIsAddOpen(false);
        setNewGame(EMPTY_GAME_FORM);
        setNewPackages([createEmptyPackage()]);
        void fetchGames();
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
    setEditPackages(
      game.packages?.length > 0
        ? game.packages.map((p, idx) => ({
            ...p,
            _clientKey: p.id || `edit-${game.id}-${idx}`,
            emoji: p.emoji || "",
          }))
        : [createEmptyPackage()]
    );
    setIsEditOpen(true);
  };

  const handleUpdateGame = async (e: React.FormEvent) => {
    e.preventDefault();
    const prevGames = games;
    const prevCategories = savedCategoryOrder;
    const payload = { id: editGameId, ...editGame, packages: editPackages };

    const optimisticList = games.map((g) =>
      g.id === editGameId
        ? {
            ...g,
            ...editGame,
            packages: editPackages.filter((p) => p.label.trim()),
          }
        : g
    );
    const { games: sortedOptimistic, categories: optimisticCats } = sortGamesWithCategories(
      optimisticList,
      savedCategoryOrder
    );

    setGames(sortedOptimistic);
    setSavedCategoryOrder(optimisticCats);
    setOrderedCategories(optimisticCats);
    setIsEditOpen(false);
    setIsEditing(true);

    try {
      const res = await fetch("/api/admin/games", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok) {
        invalidateClientCatalogCache();
        if (data.schemaMigrationNeeded) {
          toast.warning("Jeu mis à jour, mais exécutez supabase-migration-v3.sql dans Supabase pour sauvegarder Coût ($) et ID MooGold.");
        } else {
          toast.success("Jeu mis à jour et synchronisé avec l'accueil !");
        }
        void fetchGames();
      } else {
        throw new Error(data.error);
      }
    } catch (err: unknown) {
      setGames(prevGames);
      setSavedCategoryOrder(prevCategories);
      setOrderedCategories(prevCategories);
      setIsEditOpen(true);
      toast.error(err instanceof Error ? err.message : "Erreur lors de la mise à jour.");
    } finally {
      setIsEditing(false);
    }
  };

  const enterReorderMode = () => {
    const resolvedCats = resolveOrderedCategories(games, savedCategoryOrder);
    setReorderBackup({
      games: games.map((g) => ({ ...g })),
      categories: [...resolvedCats],
    });
    setOrderedCategories(resolvedCats);
    setIsReorderMode(true);
  };

  const cancelReorderMode = () => {
    if (reorderBackup) {
      setGames(reorderBackup.games);
      setOrderedCategories(reorderBackup.categories);
    }
    setReorderBackup(null);
    setIsReorderMode(false);
  };

  const moveCategory = (index: number, delta: -1 | 1) => {
    const targetIndex = index + delta;
    if (targetIndex < 0 || targetIndex >= orderedCategories.length) return;
    const next = [...orderedCategories];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setOrderedCategories(next);
  };

  const updateCategoryItems = (cat: string, nextCatItems: Game[]) => {
    setGames((prev) => {
      const others = prev.filter((g) => (g.category?.trim() || "Jeux") !== cat);
      const updated = nextCatItems.map((g, idx) => ({
        ...g,
        category: cat,
        sort_order: idx,
      }));
      return [...others, ...updated];
    });
  };

  const moveGameInCategory = (cat: string, gameId: string, action: "top" | "up" | "down") => {
    const catItems = games.filter((g) => (g.category?.trim() || "Jeux") === cat);
    const idx = catItems.findIndex((g) => g.id === gameId);
    if (idx === -1) return;

    const next = [...catItems];
    if (action === "top") {
      if (idx === 0) return;
      const [item] = next.splice(idx, 1);
      next.unshift(item);
    } else if (action === "up") {
      if (idx === 0) return;
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
    } else if (action === "down") {
      if (idx >= next.length - 1) return;
      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
    }
    updateCategoryItems(cat, next);
  };

  const moveGameToCategory = (gameId: string, targetCategory: string) => {
    const cleanTarget = targetCategory.trim() || "Jeux";
    setGames((prev) => {
      const targetCount = prev.filter((g) => (g.category?.trim() || "Jeux") === cleanTarget).length;
      return prev.map((g) =>
        g.id === gameId ? { ...g, category: cleanTarget, sort_order: targetCount } : g
      );
    });
    if (!orderedCategories.includes(cleanTarget)) {
      setOrderedCategories((prev) => [...prev, cleanTarget]);
    }
  };

  const handleSaveReorder = async () => {
    const prevSavedCats = savedCategoryOrder;
    const prevReorderBackup = reorderBackup;
    const targetCategories = [...orderedCategories];

    const orderedGames: Array<{ id: string; sort_order: number; category: string }> = [];
    targetCategories.forEach((cat) => {
      const catItems = games.filter((g) => (g.category?.trim() || "Jeux") === cat);
      catItems.forEach((game, idx) => {
        orderedGames.push({
          id: game.id,
          sort_order: idx,
          category: cat,
        });
      });
    });

    const { games: sortedOptimistic, categories: resolvedOptimisticCats } = sortGamesWithCategories(
      games,
      targetCategories
    );

    // Optimistic UI commit immediately before server persistence completes
    setGames(sortedOptimistic);
    setSavedCategoryOrder(resolvedOptimisticCats);
    setOrderedCategories(resolvedOptimisticCats);
    setReorderBackup(null);
    setIsReorderMode(false);
    setIsSavingOrder(true);

    try {
      const res = await fetch("/api/admin/games/reorder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedGames, categoryOrder: targetCategories }),
      });

      const data = await res.json();
      if (res.ok) {
        invalidateClientCatalogCache();
        toast.success("✅ Organisation des catégories et jeux enregistrée !");
        void fetchGames();
      } else {
        throw new Error(data.error);
      }
    } catch (error: unknown) {
      if (prevReorderBackup) {
        setGames(prevReorderBackup.games);
        setOrderedCategories(prevReorderBackup.categories);
      }
      setSavedCategoryOrder(prevSavedCats);
      setReorderBackup(prevReorderBackup);
      setIsReorderMode(true);
      toast.error(error instanceof Error ? error.message : "Erreur lors de la sauvegarde.");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const categories = useMemo(
    () => resolveOrderedCategories(games, savedCategoryOrder),
    [games, savedCategoryOrder]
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
            <>
              <Button
                onClick={cancelReorderMode}
                disabled={isSavingOrder}
                variant="outline"
                className="w-full sm:w-auto border-white/15 bg-white/5 text-slate-200 rounded-xl hover:bg-white/10"
              >
                <X className="w-4 h-4 mr-2" />
                Annuler
              </Button>
              <Button
                onClick={handleSaveReorder}
                disabled={isSavingOrder}
                className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-lg shadow-emerald-500/20 font-bold"
              >
                {isSavingOrder ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
                Sauvegarder l&apos;organisation
              </Button>
            </>
          ) : (
            <Button
              onClick={enterReorderMode}
              variant="outline"
              className="w-full sm:w-auto flex-1 border-white/10 bg-black/40 text-white rounded-xl hover:bg-white/10 hover:border-[#0097F4]/50"
            >
              <ListOrdered className="w-4 h-4 mr-2 text-[#0097F4]" />
              Organiser / Déplacer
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
        <div className="space-y-8">
          {/* 1. Order of Category Sections */}
          <div className="bg-[#0d1020] border border-[#0097F4]/30 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#0097F4]/15 border border-[#0097F4]/30 flex items-center justify-center text-[#0097F4]">
                  <Layers className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-lg font-bold text-white">1. Ordre des Sections (Jeux, Abonnements...)</h2>
                  <p className="text-xs text-slate-400">
                    Glissez-déposez ou utilisez les flèches pour choisir quelle catégorie s&apos;affiche en premier sur l&apos;accueil.
                  </p>
                </div>
              </div>
            </div>

            <Reorder.Group
              axis="y"
              values={orderedCategories}
              onReorder={setOrderedCategories}
              className="space-y-2.5"
            >
              {orderedCategories.map((cat, idx) => {
                const count = games.filter((g) => (g.category?.trim() || "Jeux") === cat).length;
                return (
                  <Reorder.Item
                    key={cat}
                    value={cat}
                    className="bg-black/40 border border-white/10 hover:border-[#0097F4]/50 rounded-xl px-4 py-3 flex items-center justify-between gap-3 cursor-grab active:cursor-grabbing"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="p-1.5 bg-white/5 rounded-lg text-slate-400 shrink-0">
                        <GripVertical className="w-4 h-4" />
                      </div>
                      <span className="px-2 py-0.5 rounded bg-[#0097F4]/20 text-[#0097F4] text-xs font-extrabold shrink-0">
                        Section #{idx + 1}
                      </span>
                      <span className="font-extrabold uppercase tracking-wide text-white truncate">
                        {cat}
                      </span>
                      <span className="text-xs text-slate-400 shrink-0">({count})</span>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => moveCategory(idx, -1)}
                        disabled={idx === 0}
                        title="Monter cette section"
                        aria-label={`Monter ${cat}`}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-[#0097F4]/20 text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <ArrowUp className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => moveCategory(idx, 1)}
                        disabled={idx === orderedCategories.length - 1}
                        title="Descendre cette section"
                        aria-label={`Descendre ${cat}`}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-[#0097F4]/20 text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <ArrowDown className="w-4 h-4" />
                      </button>
                    </div>
                  </Reorder.Item>
                );
              })}
            </Reorder.Group>
          </div>

          {/* 2. Per-Category Game / Subscription Ordering */}
          <div className="space-y-6">
            {orderedCategories.map((cat, catIdx) => {
              const catItems = games.filter((g) => (g.category?.trim() || "Jeux") === cat);
              const allCategoryOptions = Array.from(new Set([...orderedCategories, ...CATEGORY_PRESETS]));

              return (
                <div
                  key={cat}
                  className="bg-[#0d1020] border border-white/10 rounded-2xl p-5 sm:p-6 space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                        Section #{catIdx + 1}
                      </span>
                      <h3 className="text-xl font-extrabold uppercase tracking-wider text-[#0097F4]">
                        {cat} ({catItems.length})
                      </h3>
                    </div>
                    <span className="text-xs text-slate-400 flex items-center gap-1.5">
                      <Info className="w-3.5 h-3.5 text-[#0097F4]" />
                      Glissez-déposez ou cliquez sur ↑ / ↓ / #1
                    </span>
                  </div>

                  {catItems.length === 0 ? (
                    <p className="text-sm text-slate-500 py-4 text-center">
                      Aucun produit dans cette catégorie pour le moment.
                    </p>
                  ) : (
                    <Reorder.Group
                      axis="y"
                      values={catItems}
                      onReorder={(nextCatItems) => updateCategoryItems(cat, nextCatItems)}
                      className="space-y-2.5"
                    >
                      {catItems.map((game, index) => {
                        const minPrice = computeMinPaidPrice(game.packages);
                        return (
                          <Reorder.Item
                            key={game.id}
                            value={game}
                            className="bg-black/40 border border-white/10 hover:border-[#0097F4]/40 rounded-xl p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-grab active:cursor-grabbing transition-colors"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="p-2 bg-white/5 rounded-lg text-slate-400 shrink-0">
                                <GripVertical className="w-4 h-4" />
                              </div>
                              <span className="w-8 text-center font-mono text-xs font-extrabold text-[#0097F4] bg-[#0097F4]/10 border border-[#0097F4]/25 py-1 rounded-md shrink-0">
                                #{index + 1}
                              </span>
                              <div className="w-11 h-11 rounded-lg bg-slate-950 border border-white/10 overflow-hidden flex items-center justify-center p-1 shrink-0">
                                <GameImage
                                  src={game.image_url}
                                  slug={game.slug}
                                  alt={game.name}
                                  emoji={game.emoji}
                                  className="max-w-full max-h-full object-contain"
                                />
                              </div>
                              <div className="min-w-0">
                                <h4 className="font-bold text-white text-sm sm:text-base truncate">
                                  {game.name}
                                </h4>
                                <div className="flex items-center gap-2 text-xs text-slate-400">
                                  <span>{game.packages?.length || 0} packs</span>
                                  {minPrice !== null && (
                                    <span className="text-[#27AE60] font-bold font-mono">
                                      dès {minPrice} DA
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
                              <select
                                aria-label={`Catégorie de ${game.name}`}
                                value={game.category?.trim() || "Jeux"}
                                onChange={(e) => moveGameToCategory(game.id, e.target.value)}
                                className="h-8 rounded-lg bg-white/5 border border-white/10 text-xs text-slate-200 px-2 outline-none focus:border-[#0097F4] cursor-pointer"
                              >
                                {allCategoryOptions.map((opt) => (
                                  <option key={opt} value={opt} className="bg-slate-900 text-white">
                                    {opt}
                                  </option>
                                ))}
                              </select>

                              <button
                                type="button"
                                onClick={() => moveGameInCategory(cat, game.id, "top")}
                                disabled={index === 0}
                                title="Placer en #1"
                                aria-label={`Placer ${game.name} en premier`}
                                className="h-8 px-2 rounded-lg bg-white/5 hover:bg-[#0097F4]/20 text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center gap-1 text-[11px] font-bold cursor-pointer"
                              >
                                <ArrowUpToLine className="w-3.5 h-3.5" />
                                <span className="hidden md:inline">#1</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => moveGameInCategory(cat, game.id, "up")}
                                disabled={index === 0}
                                title="Monter"
                                aria-label={`Monter ${game.name}`}
                                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-[#0097F4]/20 text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center justify-center cursor-pointer"
                              >
                                <ArrowUp className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveGameInCategory(cat, game.id, "down")}
                                disabled={index === catItems.length - 1}
                                title="Descendre"
                                aria-label={`Descendre ${game.name}`}
                                className="w-8 h-8 rounded-lg bg-white/5 hover:bg-[#0097F4]/20 text-slate-300 hover:text-white disabled:opacity-30 disabled:pointer-events-none transition-colors flex items-center justify-center cursor-pointer"
                              >
                                <ArrowDown className="w-4 h-4" />
                              </button>
                            </div>
                          </Reorder.Item>
                        );
                      })}
                    </Reorder.Group>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <Button
              onClick={cancelReorderMode}
              disabled={isSavingOrder}
              variant="outline"
              className="border-white/15 bg-white/5 text-slate-200 rounded-xl hover:bg-white/10"
            >
              Annuler
            </Button>
            <Button
              onClick={handleSaveReorder}
              disabled={isSavingOrder}
              className="bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl shadow-lg shadow-emerald-500/20 font-bold px-6"
            >
              {isSavingOrder ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Save className="w-4 h-4 mr-2" />}
              Sauvegarder l&apos;organisation
            </Button>
          </div>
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
                              {pkg.emoji && (
                                <span className="w-5 h-5 inline-flex items-center justify-center shrink-0">
                                  <GameEmoji
                                    emoji={pkg.emoji}
                                    alt={pkg.label}
                                    imgClassName="w-5 h-5 object-contain rounded"
                                    textClassName="text-sm leading-none"
                                    fallbackClassName="w-4 h-4 text-slate-500"
                                  />
                                </span>
                              )}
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
