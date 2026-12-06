"use client";

import { useId } from "react";
import { getDiamondTierImage } from "@/lib/diamond-tiers";
import { resolveGameImageUrl } from "@/lib/supabase/database";
import { isEmojiImageUrl } from "@/components/ui/GameImage";

export interface PackageCurrencyIconProps {
  gameSlug?: string | null;
  gameName?: string | null;
  gameImageUrl?: string | null;
  gameEmoji?: string | null;
  packageEmoji?: string | null;
  amount: string | number;
  index?: number;
  size?: "sm" | "md" | "lg";
}

type CurrencyTheme =
  | "mlbb"
  | "freefire"
  | "pubg"
  | "valorant"
  | "efootball"
  | "roblox"
  | "brawlstars"
  | "genshin"
  | "codm"
  | "hok"
  | "generic";

function resolveCurrencyTheme(
  slug?: string | null,
  name?: string | null,
  label?: string | number
): CurrencyTheme {
  const haystack = `${slug || ""} ${name || ""} ${label || ""}`.toLowerCase();

  if (haystack.includes("mobile-legends") || haystack.includes("mobile legends") || /\bmlbb\b/.test(haystack)) {
    return "mlbb";
  }
  if (haystack.includes("free-fire") || haystack.includes("free fire") || haystack.includes("freefire") || haystack.includes("booyah")) {
    return "freefire";
  }
  if (haystack.includes("pubg") || /\buc\b/.test(haystack) || haystack.includes("royale pass")) {
    return "pubg";
  }
  if (haystack.includes("valorant") || /\bvp\b/.test(haystack)) {
    return "valorant";
  }
  if (haystack.includes("football") || haystack.includes("pes") || haystack.includes("fc-mobile") || haystack.includes("fc mobile")) {
    return "efootball";
  }
  if (haystack.includes("roblox") || haystack.includes("robux")) {
    return "roblox";
  }
  if (haystack.includes("brawl") || haystack.includes("clash")) {
    return "brawlstars";
  }
  if (haystack.includes("genshin") || haystack.includes("honkai") || haystack.includes("welkin")) {
    return "genshin";
  }
  if (haystack.includes("call of duty") || haystack.includes("cod") || haystack.includes("delta") || /\bcp\b/.test(haystack)) {
    return "codm";
  }
  if (haystack.includes("honor of kings") || haystack.includes("hok")) {
    return "hok";
  }

  return "generic";
}

function getTierLevel(amount: string | number, fallbackIndex: number): 1 | 2 | 3 | 4 {
  const raw = String(amount).toLowerCase();
  const digits = raw.replace(/[^\d]/g, "");
  const num = digits ? parseInt(digits, 10) : null;

  if (num !== null && num > 0) {
    if (num <= 150) return 1;
    if (num <= 450) return 2;
    if (num <= 1100) return 3;
    return 4;
  }

  const mod = (fallbackIndex % 4) + 1;
  return mod as 1 | 2 | 3 | 4;
}

function isMembershipOrPass(amount: string | number): boolean {
  const str = String(amount).toLowerCase();
  return (
    str.includes("pass") ||
    str.includes("membership") ||
    str.includes("booyah") ||
    str.includes("starlight") ||
    str.includes("welkin") ||
    str.includes("weekly") ||
    str.includes("monthly") ||
    str.includes("card") ||
    str.includes("semaine")
  );
}

/**
 * Renders an authentic game-specific currency icon matched to the game and package tier.
 * Mobile Legends keeps the existing glowing 3D diamond spritesheet; other games get bespoke multi-tier SVGs.
 */
export function PackageCurrencyIcon({
  gameSlug,
  gameName,
  gameImageUrl,
  gameEmoji,
  packageEmoji,
  amount,
  index = 0,
  size = "md",
}: PackageCurrencyIconProps) {
  const uid = useId().replace(/:/g, "");
  const theme = resolveCurrencyTheme(gameSlug, gameName, amount);
  const tier = getTierLevel(amount, index);
  const isPass = isMembershipOrPass(amount);

  const sizeClass =
    size === "sm"
      ? "w-10 h-10"
      : size === "lg"
      ? "w-16 h-16"
      : "w-14 h-12 sm:w-16 sm:h-14";

  // 0a. Per-offer / package custom uploaded photo or emoji overrides game defaults
  const normalizedPkgEmoji = typeof packageEmoji === "string" ? packageEmoji.trim() : "";
  if (normalizedPkgEmoji && isEmojiImageUrl(normalizedPkgEmoji)) {
    const dim = size === "sm" ? 40 : size === "lg" ? 64 : 52;
    return (
      <img
        src={normalizedPkgEmoji}
        alt={String(amount)}
        width={dim}
        height={dim}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-xl object-contain drop-shadow-[0_4px_14px_rgba(14,165,233,0.45)] group-hover:scale-110 transition-transform duration-300`}
        loading="lazy"
        decoding="async"
      />
    );
  }

  if (normalizedPkgEmoji) {
    const textSize =
      size === "sm" ? "text-2xl" : size === "lg" ? "text-4xl" : "text-3xl sm:text-4xl";
    return (
      <span
        className={`${sizeClass} inline-flex items-center justify-center ${textSize} leading-none select-none drop-shadow-[0_4px_12px_rgba(0,0,0,0.35)] group-hover:scale-110 transition-transform duration-300`}
        aria-hidden="true"
      >
        {normalizedPkgEmoji}
      </span>
    );
  }

  // 0b. Custom uploaded game-level icon/emoji from Admin overrides package graphic seamlessly
  if (isEmojiImageUrl(gameEmoji)) {
    const dim = size === "sm" ? 40 : size === "lg" ? 64 : 52;
    return (
      <img
        src={gameEmoji.trim()}
        alt={gameName || String(amount)}
        width={dim}
        height={dim}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-xl object-contain drop-shadow-[0_4px_14px_rgba(14,165,233,0.45)] group-hover:scale-110 transition-transform duration-300`}
        loading="lazy"
      />
    );
  }

  // 1. Mobile Legends keeps its dedicated 3D diamond spritesheet
  if (theme === "mlbb") {
    const dim = size === "sm" ? 44 : size === "lg" ? 95 : 85;
    const height = size === "sm" ? 44 : 56;
    return (
      <img
        src={getDiamondTierImage(amount, index)}
        alt={String(amount)}
        width={dim}
        height={height}
        className="w-auto h-auto max-h-12 sm:max-h-14 max-w-[85px] object-contain drop-shadow-[0_4px_16px_rgba(59,130,246,0.55)] group-hover:scale-110 group-hover:drop-shadow-[0_6px_22px_rgba(59,130,246,0.85)] transition-all duration-300"
        loading="lazy"
      />
    );
  }

  // 2. Free Fire (Cyan/Aqua Faceted Diamonds + Gold Flame Booyah Pass)
  if (theme === "freefire") {
    if (isPass) {
      return (
        <svg viewBox="0 0 80 64" className={`${sizeClass} drop-shadow-[0_6px_14px_rgba(249,115,22,0.5)] group-hover:scale-110 transition-transform duration-300`} aria-hidden="true">
          <defs>
            <linearGradient id={`${uid}-ffpass`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="50%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#be123c" />
            </linearGradient>
            <linearGradient id={`${uid}-ffgem`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#a5f3fc" />
              <stop offset="100%" stopColor="#0891b2" />
            </linearGradient>
          </defs>
          <rect x="10" y="10" width="60" height="44" rx="9" fill={`url(#${uid}-ffpass)`} stroke="#fde68a" strokeWidth="2.5" />
          <path d="M10 22h60" stroke="#fef3c7" strokeOpacity="0.45" strokeWidth="1.5" />
          <polygon points="40,18 52,28 40,46 28,28" fill={`url(#${uid}-ffgem)`} stroke="#ffffff" strokeWidth="1.5" />
          <polygon points="40,18 46,28 40,46 34,28" fill="#ffffff" fillOpacity="0.28" />
          <circle cx="20" cy="44" r="3" fill="#fef08a" />
          <circle cx="60" cy="20" r="2.5" fill="#fef08a" />
        </svg>
      );
    }

    return (
      <svg viewBox="0 0 80 64" className={`${sizeClass} drop-shadow-[0_5px_14px_rgba(6,182,212,0.55)] group-hover:scale-110 transition-transform duration-300`} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-ffa`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#cffafe" />
            <stop offset="45%" stopColor="#22d3ee" />
            <stop offset="100%" stopColor="#0284c7" />
          </linearGradient>
          <linearGradient id={`${uid}-ffb`} x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#0369a1" />
            <stop offset="100%" stopColor="#67e8f9" />
          </linearGradient>
        </defs>
        {tier >= 3 && (
          <g transform="translate(-15, 6) scale(0.72)">
            <polygon points="40,8 62,24 40,56 18,24" fill={`url(#${uid}-ffb)`} stroke="#bae6fd" strokeWidth="2" />
            <polygon points="27,24 53,24 40,8" fill="#e0f2fe" fillOpacity="0.5" />
          </g>
        )}
        {tier >= 2 && (
          <g transform="translate(17, 6) scale(0.72)">
            <polygon points="40,8 62,24 40,56 18,24" fill={`url(#${uid}-ffb)`} stroke="#bae6fd" strokeWidth="2" />
            <polygon points="27,24 53,24 40,8" fill="#e0f2fe" fillOpacity="0.5" />
          </g>
        )}
        <g transform={tier === 1 ? "translate(0, 0)" : "translate(0, 2) scale(0.92)"}>
          <polygon points="40,6 65,24 40,58 15,24" fill={`url(#${uid}-ffa)`} stroke="#e0f2fe" strokeWidth="2.2" />
          <polygon points="26,24 54,24 40,6" fill="#ffffff" fillOpacity="0.55" />
          <polygon points="26,24 54,24 40,58" fill="#0ea5e9" fillOpacity="0.35" />
          <line x1="15" y1="24" x2="65" y2="24" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.5" />
        </g>
        {tier === 4 && (
          <>
            <circle cx="14" cy="14" r="2.2" fill="#fde047" />
            <circle cx="67" cy="15" r="2.5" fill="#fde047" />
            <circle cx="40" cy="59" r="2" fill="#67e8f9" />
          </>
        )}
      </svg>
    );
  }

  // 3. PUBG Mobile (Metallic Gold UC Coins)
  if (theme === "pubg") {
    const renderUcCoin = (cx: number, cy: number, r: number, showText = true) => (
      <g>
        <circle cx={cx} cy={cy + 2.5} r={r} fill="#78350f" />
        <circle cx={cx} cy={cy} r={r} fill={`url(#${uid}-ucgold)`} stroke="#fef08a" strokeWidth="2" />
        <circle cx={cx} cy={cy} r={r - 4} fill="none" stroke="#b45309" strokeOpacity="0.6" strokeWidth="1.5" />
        {showText && (
          <text
            x={cx}
            y={cy + 4.5}
            textAnchor="middle"
            fontSize={r * 0.72}
            fontWeight="900"
            fontFamily="system-ui, sans-serif"
            fill="#451a03"
          >
            UC
          </text>
        )}
      </g>
    );

    return (
      <svg viewBox="0 0 80 64" className={`${sizeClass} drop-shadow-[0_5px_14px_rgba(245,158,11,0.55)] group-hover:scale-110 transition-transform duration-300`} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-ucgold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef9c3" />
            <stop offset="40%" stopColor="#fbbf24" />
            <stop offset="100%" stopColor="#b45309" />
          </linearGradient>
        </defs>
        {isPass ? (
          <>
            <polygon points="40,6 68,20 62,54 40,60 18,54 12,20" fill={`url(#${uid}-ucgold)`} stroke="#fef08a" strokeWidth="2.5" />
            <text x="40" y="38" textAnchor="middle" fontSize="15" fontWeight="900" fill="#451a03">RP</text>
          </>
        ) : (
          <>
            {tier >= 3 && renderUcCoin(22, 34, 15, false)}
            {tier >= 2 && renderUcCoin(57, 34, 15, false)}
            {tier === 4 && renderUcCoin(40, 22, 16, false)}
            {renderUcCoin(40, tier === 4 ? 36 : 32, tier === 1 ? 21 : 18, true)}
          </>
        )}
      </svg>
    );
  }

  // 4. Valorant (Crimson Ruby & Obsidian VP Emblem)
  if (theme === "valorant") {
    return (
      <svg viewBox="0 0 80 64" className={`${sizeClass} drop-shadow-[0_5px_14px_rgba(244,63,94,0.55)] group-hover:scale-110 transition-transform duration-300`} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-val`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fb7185" />
            <stop offset="50%" stopColor="#e11d48" />
            <stop offset="100%" stopColor="#881337" />
          </linearGradient>
        </defs>
        {tier >= 3 && (
          <polygon points="18,16 26,32 18,48 10,32" fill="#be123c" fillOpacity="0.85" stroke="#fda4af" strokeWidth="1.5" />
        )}
        {tier >= 2 && (
          <polygon points="62,16 70,32 62,48 54,32" fill="#be123c" fillOpacity="0.85" stroke="#fda4af" strokeWidth="1.5" />
        )}
        <polygon points="40,6 64,22 56,54 24,54 16,22" fill={`url(#${uid}-val)`} stroke="#fecdd3" strokeWidth="2.2" />
        {/* Stylized Valorant V spark */}
        <path d="M27 22l11 20h4l11-20h-6l-7 13-7-13h-6z" fill="#ffffff" />
        {tier === 4 && <circle cx="40" cy="14" r="2.2" fill="#fef08a" />}
      </svg>
    );
  }

  // 5. eFootball / PES / FC Coins (Royal Blue & Electric Yellow Gold Football Coin)
  if (theme === "efootball") {
    const renderEFootballCoin = (cx: number, cy: number, r: number, primary = true) => (
      <g>
        <circle cx={cx} cy={cy + 2} r={r} fill="#1e3a8a" />
        <circle cx={cx} cy={cy} r={r} fill={`url(#${uid}-efgold)`} stroke="#fef08a" strokeWidth="2" />
        <circle cx={cx} cy={cy} r={r - 4.5} fill={`url(#${uid}-efblue)`} />
        {primary && (
          <text
            x={cx}
            y={cy + 5}
            textAnchor="middle"
            fontSize={r * 0.78}
            fontWeight="900"
            fontStyle="italic"
            fontFamily="system-ui, sans-serif"
            fill="#facc15"
          >
            e
          </text>
        )}
      </g>
    );

    return (
      <svg viewBox="0 0 80 64" className={`${sizeClass} drop-shadow-[0_5px_14px_rgba(37,99,235,0.55)] group-hover:scale-110 transition-transform duration-300`} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-efgold`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="50%" stopColor="#eab308" />
            <stop offset="100%" stopColor="#a16207" />
          </linearGradient>
          <linearGradient id={`${uid}-efblue`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#2563eb" />
            <stop offset="100%" stopColor="#1e1b4b" />
          </linearGradient>
        </defs>
        {tier >= 3 && renderEFootballCoin(22, 34, 14, false)}
        {tier >= 2 && renderEFootballCoin(58, 34, 14, false)}
        {tier === 4 && renderEFootballCoin(40, 19, 15, false)}
        {renderEFootballCoin(40, tier === 4 ? 36 : 32, tier === 1 ? 21 : 18, true)}
      </svg>
    );
  }

  // 6. Roblox / Brawl Stars / Genshin / CODM / HoK crisp emblems
  if (theme === "roblox" || theme === "brawlstars" || theme === "genshin" || theme === "codm" || theme === "hok") {
    const palette: Record<string, { c1: string; c2: string; label: string }> = {
      roblox: { c1: "#fde047", c2: "#ca8a04", label: "R$" },
      brawlstars: { c1: "#6ee7b7", c2: "#059669", label: "★" },
      genshin: { c1: "#c4b5fd", c2: "#0ea5e9", label: "✦" },
      codm: { c1: "#fcd34d", c2: "#b45309", label: "CP" },
      hok: { c1: "#5eead4", c2: "#0f766e", label: "◈" },
    };
    const cfg = palette[theme];
    return (
      <svg viewBox="0 0 80 64" className={`${sizeClass} drop-shadow-[0_5px_14px_rgba(139,92,246,0.45)] group-hover:scale-110 transition-transform duration-300`} aria-hidden="true">
        <defs>
          <linearGradient id={`${uid}-misc`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={cfg.c1} />
            <stop offset="100%" stopColor={cfg.c2} />
          </linearGradient>
        </defs>
        <polygon points="40,7 64,20 64,44 40,57 16,44 16,20" fill={`url(#${uid}-misc)`} stroke="#ffffff" strokeOpacity="0.85" strokeWidth="2.2" />
        <text x="40" y="38" textAnchor="middle" fontSize="16" fontWeight="900" fill="#0f172a">
          {cfg.label}
        </text>
      </svg>
    );
  }

  // 7. Generic Fallback for ANY future/custom game: displays the game's own cover medallion + gold coin badge
  if (gameImageUrl) {
    const resolved = resolveGameImageUrl(gameImageUrl, gameSlug || "mobile-legends");
    return (
      <div className="relative flex items-center justify-center">
        <img
          src={resolved}
          alt={gameName || String(amount)}
          width={48}
          height={48}
          className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl object-cover border-2 border-primary/40 shadow-lg group-hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />
        <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-amber-400 border-2 border-white dark:border-slate-900 text-[10px] font-black text-amber-950 flex items-center justify-center shadow">
          ★
        </span>
      </div>
    );
  }

  return (
    <svg viewBox="0 0 80 64" className={`${sizeClass} drop-shadow-[0_5px_12px_rgba(245,158,11,0.45)] group-hover:scale-110 transition-transform duration-300`} aria-hidden="true">
      <defs>
        <linearGradient id={`${uid}-gen`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <circle cx="40" cy="32" r="21" fill={`url(#${uid}-gen)`} stroke="#fef3c7" strokeWidth="2.5" />
      <circle cx="40" cy="32" r="15" fill="none" stroke="#92400e" strokeOpacity="0.45" strokeWidth="1.5" />
      <text x="40" y="38" textAnchor="middle" fontSize="16" fontWeight="900" fill="#451a03">
        ★
      </text>
    </svg>
  );
}

