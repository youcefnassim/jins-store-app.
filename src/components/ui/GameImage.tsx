"use client";

import { useState } from "react";
import { Gamepad2 } from "lucide-react";
import { LOCAL_GAME_IMAGE_FALLBACKS, resolveGameImageUrl } from "@/lib/supabase/database";

export function isEmojiImageUrl(value?: string | null): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  return trimmed.startsWith("https://") || (trimmed.startsWith("/") && !trimmed.startsWith("//"));
}

interface GameEmojiProps {
  emoji?: string | null;
  alt: string;
  imgClassName?: string;
  textClassName?: string;
  fallbackClassName?: string;
}

/**
 * Renders either an uploaded custom emoji/icon image or a Unicode emoji string,
 * safely falling back to a Gamepad icon if an image fails to load.
 */
export function GameEmoji({
  emoji,
  alt,
  imgClassName = "w-full h-full object-contain",
  textClassName = "text-2xl leading-none select-none",
  fallbackClassName = "w-6 h-6 text-white/40",
}: GameEmojiProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (isEmojiImageUrl(emoji) && !imgFailed) {
    return (
      <img
        src={emoji.trim()}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="lazy"
        decoding="async"
        onError={() => setImgFailed(true)}
        className={imgClassName}
      />
    );
  }

  if (emoji && !isEmojiImageUrl(emoji)) {
    return <span className={textClassName}>{emoji}</span>;
  }

  return <Gamepad2 className={fallbackClassName} />;
}

interface GameImageProps {
  src?: string | null;
  slug: string;
  alt: string;
  emoji?: string | null;
  className?: string;
  priority?: boolean;
}

/**
 * Renders a game cover artwork with no-referrer hotlink safety
 * and automatic fallback to local assets or styled icon if an external host fails.
 */
export function GameImage({
  src,
  slug,
  alt,
  emoji,
  className = "",
  priority = false,
}: GameImageProps) {
  const initialSrc = resolveGameImageUrl(src, slug);
  const localFallback = LOCAL_GAME_IMAGE_FALLBACKS[slug];
  const [failedPrimary, setFailedPrimary] = useState(false);
  const [failedFallback, setFailedFallback] = useState(false);

  const activeSrc = failedPrimary ? localFallback : initialSrc;

  if (!activeSrc || failedFallback) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-indigo-950 p-3">
        <GameEmoji
          key={emoji || "none"}
          emoji={emoji}
          alt={alt}
          imgClassName="max-w-[75%] max-h-[75%] object-contain"
          textClassName="text-6xl"
          fallbackClassName="w-16 h-16 text-white/30"
        />
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      loading={priority ? "eager" : "lazy"}
      decoding="async"
      fetchPriority={priority ? "high" : "auto"}
      onError={() => {
        if (!failedPrimary && localFallback && activeSrc !== localFallback) {
          setFailedPrimary(true);
        } else {
          setFailedFallback(true);
        }
      }}
      className={className}
    />
  );
}
