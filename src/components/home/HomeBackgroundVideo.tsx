"use client";

import { useEffect, useRef } from "react";

/**
 * Full-viewport ambient background video for the home page.
 * Positioned above the root base background (-z-20) and below particles (z-[-15])
 * and triggers muted autoplay cleanly across SSR hydration and client navigation.
 */
export function HomeBackgroundVideo() {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // React 19/browser autoplay safety: ensure muted DOM property is set before play()
    video.defaultMuted = true;
    video.muted = true;
    const playPromise = video.play();
    if (playPromise !== undefined) {
      playPromise.catch(() => {
        // Ignore browser power-saving or autoplay policy rejections cleanly
      });
    }
  }, []);

  return (
    <div className="fixed inset-0 z-[-18] w-full h-full overflow-hidden pointer-events-none">
      <video
        ref={videoRef}
        autoPlay
        loop
        muted
        playsInline
        preload="auto"
        aria-hidden="true"
        className="w-full h-full object-cover opacity-35 dark:opacity-45"
      >
        <source src="/mlb.mp4" type="video/mp4" />
      </video>
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-100/35 dark:from-indigo-900/25 via-background/65 to-background/90" />
    </div>
  );
}

