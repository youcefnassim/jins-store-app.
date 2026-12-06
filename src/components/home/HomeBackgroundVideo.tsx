"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Full-viewport ambient background video for the home page.
 * Attaches and plays the ambient video only after initial paint/idle so
 * first contentful paint and LCP images are never competing with /mlb.mp4.
 */
export function HomeBackgroundVideo() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [shouldLoadVideo, setShouldLoadVideo] = useState(false);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const navConnection = (
      navigator as Navigator & { connection?: { saveData?: boolean } }
    ).connection;

    if (prefersReducedMotion || navConnection?.saveData) {
      return;
    }

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };

    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(() => setShouldLoadVideo(true), {
        timeout: 1200,
      });
      return () => win.cancelIdleCallback?.(idleId);
    }

    const timeoutId = setTimeout(() => setShouldLoadVideo(true), 600);
    return () => clearTimeout(timeoutId);
  }, []);

  useEffect(() => {
    if (!shouldLoadVideo) return;
    const video = videoRef.current;
    if (!video) return;

    video.defaultMuted = true;
    video.muted = true;
    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Ignore browser power-saving or autoplay policy rejections cleanly
      });
    }
  }, [shouldLoadVideo]);

  return (
    <div className="fixed inset-0 z-[-18] w-full h-full overflow-hidden pointer-events-none">
      {shouldLoadVideo && (
        <video
          ref={videoRef}
          autoPlay
          loop
          muted
          playsInline
          preload="none"
          aria-hidden="true"
          className="w-full h-full object-cover opacity-35 dark:opacity-45"
        >
          <source src="/mlb.mp4" type="video/mp4" />
        </video>
      )}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-100/35 dark:from-indigo-900/25 via-background/65 to-background/90" />
    </div>
  );
}
