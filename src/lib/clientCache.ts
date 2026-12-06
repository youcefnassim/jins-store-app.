"use client";

import type {
  MarqueeItem,
  StorefrontBanner,
  StorefrontGame,
  StorefrontReview,
} from "@/lib/supabase/serverCatalog";
import type { PaymentAccountsSettings } from "@/lib/payment-settings";

interface CacheEntry<T> {
  data: T;
  ts: number;
}

const SESSION_PREFIX = "jins_swr_v1:";
const memoryCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

const DEFAULT_MEMORY_TTL_MS = 45_000;
const DEFAULT_SESSION_TTL_MS = 180_000;

function readSessionEntry<T>(key: string, maxAgeMs: number): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(`${SESSION_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.ts !== "number") return null;
    if (Date.now() - parsed.ts > maxAgeMs) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

function writeSessionEntry<T>(key: string, data: T): void {
  if (typeof window === "undefined") return;
  try {
    const entry: CacheEntry<T> = { data, ts: Date.now() };
    window.sessionStorage.setItem(`${SESSION_PREFIX}${key}`, JSON.stringify(entry));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function clearSessionEntry(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(`${SESSION_PREFIX}${key}`);
  } catch {
    // ignore
  }
}

/** Synchronously reads fresh cached data from in-memory SPA cache (SSR-hydration safe). */
export function getCachedSync<T>(key: string, maxAgeMs = DEFAULT_SESSION_TTL_MS): T | null {
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem && Date.now() - mem.ts <= maxAgeMs) {
    return mem.data;
  }
  return null;
}

/** Seeds memory + session cache from SSR props so sibling components avoid redundant fetches. */
export function seedClientCache<T>(key: string, data: T): void {
  memoryCache.set(key, { data, ts: Date.now() });
  writeSessionEntry(key, data);
}

export async function fetchWithClientCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  options?: { force?: boolean; ttlMs?: number; persistSession?: boolean }
): Promise<T> {
  const ttlMs = options?.ttlMs ?? DEFAULT_MEMORY_TTL_MS;
  const persistSession = options?.persistSession ?? true;

  if (!options?.force) {
    const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
    if (mem && Date.now() - mem.ts <= ttlMs) {
      return mem.data;
    }
    if (persistSession) {
      const sessionHit = readSessionEntry<T>(key, ttlMs);
      if (sessionHit !== null) {
        memoryCache.set(key, { data: sessionHit, ts: Date.now() });
        return sessionHit;
      }
    }
  }

  const existing = inFlightRequests.get(key) as Promise<T> | undefined;
  if (existing && !options?.force) {
    return existing;
  }

  const requestPromise = fetcher()
    .then((data) => {
      memoryCache.set(key, { data, ts: Date.now() });
      if (persistSession) {
        writeSessionEntry(key, data);
      }
      return data;
    })
    .finally(() => {
      if (inFlightRequests.get(key) === requestPromise) {
        inFlightRequests.delete(key);
      }
    });

  inFlightRequests.set(key, requestPromise);
  return requestPromise;
}

export const CACHE_KEYS = {
  catalog: "catalog",
  payments: "settings:payments",
  marquee: "marquee",
  banners: "banners",
  reviews: "reviews",
} as const;

export interface CatalogResponse {
  games: StorefrontGame[];
  categoryOrder: string[];
}

export interface PublicPaymentsResponse {
  settings: Pick<PaymentAccountsSettings, "baridimob" | "ccp" | "redotpay" | "flexy" | "whatsapp">;
  chargilyMode?: string;
  whatsapp?: string;
  flexy?: PaymentAccountsSettings["flexy"];
}

export async function fetchCatalogClient(options?: { force?: boolean }): Promise<CatalogResponse> {
  return fetchWithClientCache<CatalogResponse>(
    CACHE_KEYS.catalog,
    async () => {
      const res = await fetch("/api/games");
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to fetch games");
      return {
        games: Array.isArray(data.games) ? (data.games as StorefrontGame[]) : [],
        categoryOrder: Array.isArray(data.categoryOrder) ? (data.categoryOrder as string[]) : [],
      };
    },
    options
  );
}

export async function fetchPaymentSettingsClient(options?: {
  force?: boolean;
}): Promise<PublicPaymentsResponse> {
  return fetchWithClientCache<PublicPaymentsResponse>(
    CACHE_KEYS.payments,
    async () => {
      const res = await fetch("/api/settings/payments");
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to fetch payment settings");
      return data as PublicPaymentsResponse;
    },
    { ttlMs: 60_000, ...options }
  );
}

export async function fetchMarqueeClient(options?: { force?: boolean }): Promise<MarqueeItem[]> {
  return fetchWithClientCache<MarqueeItem[]>(
    CACHE_KEYS.marquee,
    async () => {
      const res = await fetch("/api/marquee");
      const data = await res.json();
      return Array.isArray(data.items) ? (data.items as MarqueeItem[]) : [];
    },
    { ttlMs: 60_000, ...options }
  );
}

export async function fetchBannersClient(options?: { force?: boolean }): Promise<StorefrontBanner[]> {
  return fetchWithClientCache<StorefrontBanner[]>(
    CACHE_KEYS.banners,
    async () => {
      const res = await fetch("/api/banners");
      const data = await res.json();
      return Array.isArray(data.banners) ? (data.banners as StorefrontBanner[]) : [];
    },
    { ttlMs: 60_000, ...options }
  );
}

export async function fetchReviewsClient(options?: { force?: boolean }): Promise<StorefrontReview[]> {
  return fetchWithClientCache<StorefrontReview[]>(
    CACHE_KEYS.reviews,
    async () => {
      const res = await fetch("/api/reviews");
      const data = await res.json();
      return Array.isArray(data.reviews) ? (data.reviews as StorefrontReview[]) : [];
    },
    { ttlMs: 60_000, ...options }
  );
}

export function invalidateClientCatalogCache(): void {
  memoryCache.delete(CACHE_KEYS.catalog);
  inFlightRequests.delete(CACHE_KEYS.catalog);
  clearSessionEntry(CACHE_KEYS.catalog);
}

export function invalidateClientCacheKey(key: string): void {
  memoryCache.delete(key);
  inFlightRequests.delete(key);
  clearSessionEntry(key);
}

