-- ============================================================
-- MIGRATION V3 : Mapping Fournisseur MooGold + Coût USD
-- Exécutez ce script dans Supabase > SQL Editor > Run
-- ============================================================

-- 1) Ajouter coût fournisseur ($), code produit fournisseur (product-id / variation_id) et catégorie sur game_packages
ALTER TABLE public.game_packages
  ADD COLUMN IF NOT EXISTS cost_usd NUMERIC(10, 4) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provider_code TEXT,
  ADD COLUMN IF NOT EXISTS provider_category INTEGER DEFAULT 1;

-- 2) Ajouter référence optionnelle du forfait sur orders pour faciliter le dispatch API
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS package_id UUID REFERENCES public.game_packages(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS package_code TEXT;

