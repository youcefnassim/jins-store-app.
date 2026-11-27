export function syncLocaleToBrowser(newLocale: string) {
  if (typeof document === "undefined") return;
  document.cookie = `NEXT_LOCALE=${newLocale}; path=/; max-age=31536000; SameSite=Lax`;
  document.documentElement.dir = newLocale === "ar" ? "rtl" : "ltr";
  document.documentElement.lang = newLocale;
}

