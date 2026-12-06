"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, MessageCircle, Send, Share2 } from "lucide-react";
import { motion } from "framer-motion";
import { useTranslations } from "next-intl";
import { CACHE_KEYS, PublicPaymentsResponse, fetchPaymentSettingsClient, getCachedSync } from "@/lib/clientCache";
import { siteConfig } from "@/config/site";

interface SocialItem {
  id: string;
  name: string;
  handle: string;
  href: string;
  ctaLabel: string;
  gradientClass: string;
  iconBgClass: string;
  icon: React.ReactNode;
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
      <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.75A4 4 0 0 0 3.75 7.75v8.5a4 4 0 0 0 4 4h8.5a4 4 0 0 0 4-4v-8.5a4 4 0 0 0-4-4h-8.5Zm9.1 1.6a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.75a3.25 3.25 0 1 0 0 6.5 3.25 3.25 0 0 0 0-6.5Z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
      <path d="M13.5 22v-8.25h2.77l.41-3.22H13.5V8.48c0-.93.26-1.56 1.6-1.56h1.7V4.04A22.7 22.7 0 0 0 14.32 3.9c-2.46 0-4.14 1.5-4.14 4.26v2.37H7.4v3.22h2.78V22h3.32Z" />
    </svg>
  );
}

function TikTokIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.29 0 .58.04.86.12V9.4a6.33 6.33 0 0 0-.86-.06A6.34 6.34 0 0 0 3.14 15.7a6.34 6.34 0 0 0 10.86 4.43 6.3 6.3 0 0 0 1.82-4.44V8.81a8.26 8.26 0 0 0 4.84 1.56V6.92c-.37 0-.73-.08-1.07-.23Z" />
    </svg>
  );
}

function DiscordIcon() {
  return (
    <svg viewBox="0 0 24 24" className="w-5 h-5 fill-current" aria-hidden="true">
      <path d="M20.32 4.37a19.8 19.8 0 0 0-4.93-1.52.07.07 0 0 0-.08.04c-.21.38-.45.87-.61 1.25a18.27 18.27 0 0 0-5.4 0c-.16-.39-.41-.87-.62-1.25a.08.08 0 0 0-.08-.04 19.74 19.74 0 0 0-4.92 1.52.07.07 0 0 0-.03.03C.53 9.04-.32 13.58.1 18.06a.08.08 0 0 0 .03.06 19.9 19.9 0 0 0 6 3.03.08.08 0 0 0 .08-.03c.46-.63.87-1.3 1.23-2a.08.08 0 0 0-.04-.1 13.1 13.1 0 0 1-1.87-.9.08.08 0 0 1-.01-.12c.13-.1.25-.2.37-.3a.07.07 0 0 1 .08-.01c3.93 1.79 8.18 1.79 12.06 0a.07.07 0 0 1 .08.01c.12.1.24.2.37.3a.08.08 0 0 1-.01.12c-.6.35-1.22.65-1.87.9a.08.08 0 0 0-.04.1c.36.7.77 1.37 1.22 2a.08.08 0 0 0 .08.03 19.83 19.83 0 0 0 6.02-3.03.08.08 0 0 0 .03-.06c.5-5.17-.84-9.67-3.55-13.66a.06.06 0 0 0-.03-.03ZM8.02 15.33c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.96 2.42-2.16 2.42Zm7.97 0c-1.18 0-2.16-1.08-2.16-2.42 0-1.33.96-2.42 2.16-2.42 1.21 0 2.18 1.1 2.16 2.42 0 1.34-.95 2.42-2.16 2.42Z" />
    </svg>
  );
}

function extractHandle(url: string, fallback: string): string {
  try {
    const cleanPath = new URL(url).pathname.replace(/^\/+|\/+$/g, "");
    if (!cleanPath) return fallback;
    const part = cleanPath.split("/")[0];
    return part.startsWith("@") ? part : `@${part}`;
  } catch {
    return fallback;
  }
}

export function SocialMediaBanner() {
  const t = useTranslations("SocialBanner");
  const [whatsappPhone, setWhatsappPhone] = useState(() => {
    const cached = getCachedSync<PublicPaymentsResponse>(CACHE_KEYS.payments);
    return cached?.settings?.whatsapp?.trim() || siteConfig.supportWhatsApp;
  });

  useEffect(() => {
    let cancelled = false;
    fetchPaymentSettingsClient()
      .then((data) => {
        if (!cancelled && typeof data?.settings?.whatsapp === "string" && data.settings.whatsapp.trim()) {
          setWhatsappPhone(data.settings.whatsapp.trim());
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, []);

  const normalizedWa = whatsappPhone.replace(/[^0-9]/g, "");

  const socials: SocialItem[] = [
    ...(siteConfig.socialLinks.instagram
      ? [
          {
            id: "instagram",
            name: "Instagram",
            handle: extractHandle(siteConfig.socialLinks.instagram, "@rechargedz"),
            href: siteConfig.socialLinks.instagram,
            ctaLabel: t("follow"),
            gradientClass:
              "from-pink-500/15 via-rose-500/10 to-amber-500/15 hover:border-pink-500/50",
            iconBgClass: "bg-gradient-to-br from-fuchsia-600 via-pink-500 to-amber-400 text-white",
            icon: <InstagramIcon />,
          },
        ]
      : []),
    ...(siteConfig.socialLinks.tiktok
      ? [
          {
            id: "tiktok",
            name: "TikTok",
            handle: extractHandle(siteConfig.socialLinks.tiktok, "@rechargedz"),
            href: siteConfig.socialLinks.tiktok,
            ctaLabel: t("follow"),
            gradientClass:
              "from-cyan-500/15 via-slate-500/10 to-rose-500/15 hover:border-cyan-500/50",
            iconBgClass: "bg-slate-950 dark:bg-black text-white border border-white/15",
            icon: <TikTokIcon />,
          },
        ]
      : []),
    ...(siteConfig.socialLinks.facebook
      ? [
          {
            id: "facebook",
            name: "Facebook",
            handle: extractHandle(siteConfig.socialLinks.facebook, "@rechargedz"),
            href: siteConfig.socialLinks.facebook,
            ctaLabel: t("follow"),
            gradientClass:
              "from-blue-600/15 via-blue-500/10 to-indigo-500/15 hover:border-blue-500/50",
            iconBgClass: "bg-[#1877F2] text-white",
            icon: <FacebookIcon />,
          },
        ]
      : []),
    ...(normalizedWa
      ? [
          {
            id: "whatsapp",
            name: "WhatsApp",
            handle: whatsappPhone,
            href: `https://wa.me/${normalizedWa}`,
            ctaLabel: t("chat"),
            gradientClass:
              "from-emerald-500/15 via-green-500/10 to-teal-500/15 hover:border-emerald-500/50",
            iconBgClass: "bg-[#25D366] text-white",
            icon: <MessageCircle className="w-5 h-5" />,
          },
        ]
      : []),
    ...(siteConfig.socialLinks.discord
      ? [
          {
            id: "discord",
            name: "Discord",
            handle: t("join"),
            href: siteConfig.socialLinks.discord,
            ctaLabel: t("join"),
            gradientClass:
              "from-indigo-500/15 via-violet-500/10 to-purple-500/15 hover:border-indigo-500/50",
            iconBgClass: "bg-[#5865F2] text-white",
            icon: <DiscordIcon />,
          },
        ]
      : []),
    ...(siteConfig.socialLinks.telegram
      ? [
          {
            id: "telegram",
            name: "Telegram",
            handle: extractHandle(siteConfig.socialLinks.telegram, t("join")),
            href: siteConfig.socialLinks.telegram,
            ctaLabel: t("join"),
            gradientClass:
              "from-sky-500/15 via-cyan-500/10 to-blue-500/15 hover:border-sky-500/50",
            iconBgClass: "bg-[#229ED9] text-white",
            icon: <Send className="w-5 h-5" />,
          },
        ]
      : []),
  ];

  if (socials.length === 0) return null;

  return (
    <section className="py-10 sm:py-12 overflow-hidden">
      <div className="container mx-auto px-4 md:px-6">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true }}
          transition={{ duration: 0.45, ease: "easeOut" }}
          className="relative rounded-3xl overflow-hidden border border-slate-300/80 dark:border-white/10 bg-white/90 dark:bg-[#0c1020]/85 backdrop-blur-2xl shadow-[0_12px_36px_rgba(15,23,42,0.08)] dark:shadow-[0_12px_40px_rgba(0,0,0,0.5)] p-6 sm:p-8 lg:p-10"
        >
          {/* Ambient Decorative Glows */}
          <div className="absolute -top-24 -left-24 w-72 h-72 rounded-full bg-purple-500/15 dark:bg-purple-600/20 blur-3xl pointer-events-none" />
          <div className="absolute -bottom-24 -right-24 w-72 h-72 rounded-full bg-pink-500/15 dark:bg-pink-600/20 blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-7 lg:gap-10">
            {/* Heading & Copy */}
            <div className="max-w-xl text-center lg:text-left lg:rtl:text-right mx-auto lg:mx-0">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary/10 dark:bg-primary/20 border border-primary/25 text-primary dark:text-purple-300 text-xs font-bold uppercase tracking-wider mb-3.5">
                <Share2 className="w-3.5 h-3.5" />
                <span>{t("badge")}</span>
              </div>

              <h2 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold tracking-tight text-slate-950 dark:text-white mb-2.5">
                {t("title")}
              </h2>

              <p className="text-slate-700 dark:text-slate-300 text-sm sm:text-base leading-relaxed">
                {t("description")}
              </p>
            </div>

            {/* Social Cards Grid (balanced 2x2 on sm+ & lg+) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-3.5 w-full lg:w-[460px] xl:w-[520px] shrink-0">
              {socials.map((item) => (
                <a
                  key={item.id}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`${item.ctaLabel} ${item.name} (${item.handle})`}
                  className={`group relative flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-white/10 bg-gradient-to-br ${item.gradientClass} bg-white/80 dark:bg-white/[0.04] p-3.5 transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 shadow-md transition-transform duration-300 group-hover:scale-105 ${item.iconBgClass}`}
                    >
                      {item.icon}
                    </div>
                    <div className="min-w-0 text-left rtl:text-right">
                      <div className="text-sm font-bold text-slate-950 dark:text-white leading-tight truncate">
                        {item.name}
                      </div>
                      <div className="text-[11px] font-medium text-slate-600 dark:text-slate-400 truncate mt-0.5">
                        {item.handle}
                      </div>
                    </div>
                  </div>
                  <ArrowUpRight className="w-4 h-4 shrink-0 text-slate-500 dark:text-slate-400 group-hover:text-slate-950 dark:group-hover:text-white transition-transform duration-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 rtl:-scale-x-100" />
                </a>
              ))}
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
