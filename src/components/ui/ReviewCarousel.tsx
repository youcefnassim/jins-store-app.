"use client";

import { Card, CardContent } from "@/components/ui/card";
import { Star, Quote } from "lucide-react";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import {
  CACHE_KEYS,
  fetchReviewsClient,
  seedClientCache,
} from "@/lib/clientCache";
import type { StorefrontReview } from "@/lib/supabase/serverCatalog";

interface Review {
  id: string;
  name: string;
  game: string;
  rating: number;
  comment: string;
}

const DEFAULT_REVIEWS: Review[] = [
  { id: '1', name: 'Karim B.', game: 'Mobile Legends', rating: 5, comment: 'Recharge instantanée reçue en 2 minutes par BaridiMob ! Top service.' },
  { id: '2', name: 'Sofiane M.', game: 'Free Fire', rating: 5, comment: 'Très rapide et prix imbattables en Dinars algériens.' },
  { id: '3', name: 'Yacine K.', game: 'PUBG Mobile', rating: 5, comment: 'Service client très réactif sur WhatsApp. Je recommande à 100%.' },
];

export function ReviewCarousel({ initialReviews }: { initialReviews?: StorefrontReview[] }) {
  const hasServerReviews = Boolean(initialReviews && initialReviews.length > 0);
  const [reviews, setReviews] = useState<Review[]>(() =>
    hasServerReviews ? (initialReviews as Review[]) : DEFAULT_REVIEWS
  );
  const [currentIndex, setCurrentIndex] = useState(0);

  useEffect(() => {
    if (hasServerReviews && initialReviews) {
      seedClientCache(CACHE_KEYS.reviews, initialReviews);
      return;
    }

    let cancelled = false;
    fetchReviewsClient()
      .then((list) => {
        if (!cancelled && list.length > 0) {
          setReviews(list);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [hasServerReviews, initialReviews]);

  useEffect(() => {
    if (reviews.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIndex((prevIndex) => (prevIndex + 1) % reviews.length);
    }, 5000);
    return () => clearInterval(timer);
  }, [reviews.length]);

  if (reviews.length === 0) return null;

  return (
    <div className="relative w-full max-w-5xl mx-auto px-4 py-12 overflow-hidden">
      <div className="text-center mb-12">
        <h2 className="text-3xl font-bold text-slate-950 dark:text-white mb-4">What Our Gamers Say</h2>
        <div className="flex justify-center gap-1 text-amber-500 dark:text-amber-400 mb-2">
          {[1, 2, 3, 4, 5].map((star) => (
            <Star key={star} className="w-5 h-5 fill-amber-500 dark:fill-amber-400" />
          ))}
        </div>
        <p className="text-slate-700 dark:text-muted-foreground">Trusted by thousands of players across Algeria</p>
      </div>

      <div className="relative h-[250px] md:h-[200px]">
        {reviews.map((review, index) => {
          // Calculate relative position for the carousel effect
          const offset = index - currentIndex;
          const isVisible = Math.abs(offset) <= 1 || (index === 0 && currentIndex === reviews.length - 1) || (index === reviews.length - 1 && currentIndex === 0);
          
          let x = 0;
          let opacity = 0;
          let scale = 0.8;
          let zIndex = 0;

          if (offset === 0) {
            x = 0;
            opacity = 1;
            scale = 1;
            zIndex = 20;
          } else if (offset === 1 || (currentIndex === reviews.length - 1 && index === 0)) {
            x = 100; // Right
            opacity = 0.4;
            zIndex = 10;
          } else if (offset === -1 || (currentIndex === 0 && index === reviews.length - 1)) {
            x = -100; // Left
            opacity = 0.4;
            zIndex = 10;
          }

          if (!isVisible) return null;

          return (
            <motion.div
              key={review.id}
              initial={false}
              animate={{ 
                x: `${x}%`, 
                opacity, 
                scale,
                zIndex 
              }}
              transition={{ type: "spring", stiffness: 300, damping: 30 }}
              className="absolute top-0 left-0 right-0 mx-auto w-full max-w-lg origin-center"
            >
              <Card className="glass-card border-slate-200 dark:border-white/10 bg-white/95 dark:bg-black/40 backdrop-blur-xl">
                <CardContent className="p-8">
                  <Quote className="w-10 h-10 text-primary/20 absolute top-4 right-4" />
                  
                  <div className="flex items-center gap-1 mb-4">
                    {[...Array(review.rating)].map((_, i) => (
                      <Star key={i} className="w-4 h-4 fill-amber-500 text-amber-500 dark:fill-amber-400 dark:text-amber-400" />
                    ))}
                  </div>
                  
                  <p className="text-slate-800 dark:text-white/90 text-lg mb-6 line-clamp-3 relative z-10">
                    &quot;{review.comment}&quot;
                  </p>
                  
                  <div className="flex items-center gap-4 border-t border-slate-200 dark:border-white/5 pt-4">
                    <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-primary to-pink-500 flex items-center justify-center text-white font-bold text-sm">
                      {review.name.charAt(0)}
                    </div>
                    <div>
                      <h4 className="text-slate-950 dark:text-white font-bold text-sm">{review.name}</h4>
                      <p className="text-xs text-primary">{review.game}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      <div className="flex justify-center gap-2 mt-8">
        {reviews.map((_, index) => (
          <button
            key={index}
            onClick={() => setCurrentIndex(index)}
            className={`h-2 rounded-full transition-all duration-300 ${
              index === currentIndex ? "w-8 bg-primary" : "w-2 bg-slate-300 hover:bg-slate-400 dark:bg-white/20 dark:hover:bg-white/40"
            }`}
            aria-label={`Go to slide ${index + 1}`}
          />
        ))}
      </div>
    </div>
  );
}
