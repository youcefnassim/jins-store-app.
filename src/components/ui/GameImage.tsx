"use client";

import { useState } from "react";
import { Gamepad2 } from "lucide-react";
import { LOCAL_GAME_IMAGE_FALLBACKS, resolveGameImageUrl } from "@/lib/supabase/database";

interface GameImageProps {
  src?: string | null;
  slug: string;
  alt: string;
  emoji?: string | null;
  className?: string;
}

/**
 * Renders a game cover artwork with no-referrer hotlink safety
 * and automatic fallback to local assets or styled icon if an external host fails.
 */
export function GameImage({ src, slug, alt, emoji, className = "" }: GameImageProps) {
  const initialSrc = resolveGameImageUrl(src, slug);
  const localFallback = LOCAL_GAME_IMAGE_FALLBACKS[slug];
  const [failedPrimary, setFailedPrimary] = useState(false);
  const [failedFallback, setFailedFallback] = useState(false);

  const activeSrc = failedPrimary ? localFallback : initialSrc;

  if (!activeSrc || failedFallback) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 to-indigo-950">
        {emoji ? (
          <span className="text-6xl">{emoji}</span>
        ) : (
          <Gamepad2 className="w-16 h-16 text-white/30" />
        )}
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      referrerPolicy="no-referrer"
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

