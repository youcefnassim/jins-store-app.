import { setRequestLocale } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { HeroCarousel } from "@/components/home/HeroCarousel";
import { HomeBackgroundVideo } from "@/components/home/HomeBackgroundVideo";
import { GamesShowcase } from "@/components/home/GamesShowcase";
import { PaymentMethods } from "@/components/home/PaymentMethods";
import { PromoBanner } from "@/components/home/PromoBanner";
import { HowItWorks } from "@/components/home/HowItWorks";
import { WhyChooseUs } from "@/components/home/WhyChooseUs";
import { SocialMediaBanner } from "@/components/home/SocialMediaBanner";
import { TrackOrderCTA } from "@/components/home/TrackOrderCTA";
import { FAQPreview } from "@/components/home/FAQPreview";
import { ContactCTA } from "@/components/home/ContactCTA";
import { ReviewCarousel } from "@/components/ui/ReviewCarousel";
import { ScrollReveal } from "@/components/ui/ScrollReveal";
import {
  getCachedApprovedReviews,
  getCachedBanners,
  getCachedStorefrontCatalog,
} from "@/lib/supabase/serverCatalog";

export const revalidate = 60;

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function Home({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const [catalog, banners, reviews] = await Promise.all([
    getCachedStorefrontCatalog(),
    getCachedBanners(),
    getCachedApprovedReviews(),
  ]);

  return (
    <div className="flex flex-col relative">
      <HomeBackgroundVideo />

      <HeroCarousel initialBanners={banners} />
      <GamesShowcase
        initialGames={catalog.games}
        initialCategoryOrder={catalog.categoryOrder}
      />
      <ScrollReveal delay={0.05}><PaymentMethods /></ScrollReveal>
      <ScrollReveal delay={0.05}><PromoBanner /></ScrollReveal>
      <ScrollReveal delay={0.05}><HowItWorks /></ScrollReveal>
      <ScrollReveal delay={0.05}><WhyChooseUs /></ScrollReveal>
      <ScrollReveal delay={0.05}><ReviewCarousel initialReviews={reviews} /></ScrollReveal>
      <ScrollReveal delay={0.05}><SocialMediaBanner /></ScrollReveal>
      <ScrollReveal delay={0.05}><TrackOrderCTA /></ScrollReveal>
      <ScrollReveal delay={0.05}><FAQPreview /></ScrollReveal>
      <ScrollReveal delay={0.05}><ContactCTA /></ScrollReveal>
    </div>
  );
}
