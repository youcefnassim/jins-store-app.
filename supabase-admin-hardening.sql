-- ============================================================
-- UNIFIED SECURITY HARDENING SCRIPT — JIN'S STORE ADMIN & DB
-- Idempotent: safe to run once (or re-run) in Supabase SQL Editor.
-- ============================================================

-- 1) Missing catalog / order / profile columns
ALTER TABLE IF EXISTS public.games ADD COLUMN IF NOT EXISTS category TEXT DEFAULT 'Jeux';
ALTER TABLE IF EXISTS public.games ADD COLUMN IF NOT EXISTS sort_order INTEGER DEFAULT 0;

ALTER TABLE IF EXISTS public.game_packages ADD COLUMN IF NOT EXISTS cost_usd NUMERIC DEFAULT 0;
ALTER TABLE IF EXISTS public.game_packages ADD COLUMN IF NOT EXISTS provider_code TEXT;
ALTER TABLE IF EXISTS public.game_packages ADD COLUMN IF NOT EXISTS provider_category INTEGER;
ALTER TABLE IF EXISTS public.game_packages ADD COLUMN IF NOT EXISTS active BOOLEAN DEFAULT true;
ALTER TABLE IF EXISTS public.game_packages ADD COLUMN IF NOT EXISTS popular BOOLEAN DEFAULT false;

ALTER TABLE IF EXISTS public.orders ADD COLUMN IF NOT EXISTS zone_id TEXT;
ALTER TABLE IF EXISTS public.orders ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE IF EXISTS public.orders ADD COLUMN IF NOT EXISTS payment_method TEXT;
ALTER TABLE IF EXISTS public.orders ADD COLUMN IF NOT EXISTS promo_code TEXT;
ALTER TABLE IF EXISTS public.orders ADD COLUMN IF NOT EXISTS points_awarded BOOLEAN DEFAULT false;

ALTER TABLE IF EXISTS public.profiles ADD COLUMN IF NOT EXISTS full_name TEXT;
ALTER TABLE IF EXISTS public.reviews ADD COLUMN IF NOT EXISTS author_name TEXT;
ALTER TABLE IF EXISTS public.reviews ADD COLUMN IF NOT EXISTS game TEXT;

-- 2) Site settings (service_role only — served publicly through sanitized Next.js APIs)
CREATE TABLE IF NOT EXISTS public.site_settings (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc', now())
);

ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Allow read site_settings" ON public.site_settings;
DROP POLICY IF EXISTS "Public read site_settings" ON public.site_settings;
DROP POLICY IF EXISTS "Allow write site_settings" ON public.site_settings;
DROP POLICY IF EXISTS "Allow all site_settings" ON public.site_settings;
DROP POLICY IF EXISTS "site_settings_all" ON public.site_settings;
DROP POLICY IF EXISTS "Service role write site_settings" ON public.site_settings;
DROP POLICY IF EXISTS "Service role manage site_settings" ON public.site_settings;

CREATE POLICY "Service role manage site_settings"
  ON public.site_settings
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON public.site_settings FROM anon, authenticated;
GRANT ALL ON public.site_settings TO service_role;

-- 3) Promo codes (service_role only — public check uses rate-limited /api/promo/validate)
ALTER TABLE public.promo_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public read promos" ON public.promo_codes;
DROP POLICY IF EXISTS "Service role manage promo_codes" ON public.promo_codes;

CREATE POLICY "Service role manage promo_codes"
  ON public.promo_codes
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON public.promo_codes FROM anon, authenticated;
GRANT ALL ON public.promo_codes TO service_role;

-- 4) Orders (drop public table read — public tracking uses UUID via /api/orders/track)
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Public order tracking" ON public.orders;
DROP POLICY IF EXISTS "Allow public order tracking by id" ON public.orders;
DROP POLICY IF EXISTS "Users read own orders" ON public.orders;
DROP POLICY IF EXISTS "Users create orders" ON public.orders;

CREATE POLICY "Users read own orders"
  ON public.orders FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- 5) Profiles (lock role and loyalty points against client-side privilege escalation)
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.protect_profile_sensitive_fields()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF coalesce(auth.role(), '') = 'service_role' THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    NEW.role := OLD.role;
    NEW.points := OLD.points;
  END IF;

  IF TG_OP = 'INSERT' THEN
    NEW.role := 'user';
    NEW.points := 0;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS protect_profile_sensitive_fields ON public.profiles;
CREATE TRIGGER protect_profile_sensitive_fields
  BEFORE INSERT OR UPDATE ON public.profiles
  FOR EACH ROW EXECUTE PROCEDURE public.protect_profile_sensitive_fields();

-- 6) Audit logs (append-only via service_role; SELECT limited to verified admins)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  admin_id     UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  admin_email  TEXT NOT NULL DEFAULT '',
  action       TEXT NOT NULL,
  target_type  TEXT,
  target_id    TEXT,
  details      JSONB DEFAULT '{}'::jsonb,
  ip_address   TEXT,
  user_agent   TEXT
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at  ON public.audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_admin_id    ON public.audit_logs (admin_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action      ON public.audit_logs (action);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target_type ON public.audit_logs (target_type);

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Service role insert audit_logs" ON public.audit_logs;
DROP POLICY IF EXISTS "Admins read audit_logs" ON public.audit_logs;

CREATE POLICY "Service role insert audit_logs"
  ON public.audit_logs FOR INSERT
  TO service_role
  WITH CHECK (true);

CREATE POLICY "Admins read audit_logs"
  ON public.audit_logs FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid()
        AND profiles.role = 'admin'
    )
  );

REVOKE ALL ON public.audit_logs FROM anon;
REVOKE INSERT, UPDATE, DELETE ON public.audit_logs FROM authenticated;
GRANT ALL ON public.audit_logs TO service_role;
GRANT SELECT ON public.audit_logs TO authenticated;

-- 7) Storage buckets: private receipts (served via admin Signed URLs), public read banners
UPDATE storage.buckets SET public = false WHERE id = 'receipts';

DROP POLICY IF EXISTS "Anyone can upload receipts" ON storage.objects;
DROP POLICY IF EXISTS "Public can view receipts" ON storage.objects;
DROP POLICY IF EXISTS "Authenticated upload receipts" ON storage.objects;

CREATE POLICY "Authenticated upload receipts"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (
    bucket_id = 'receipts'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

INSERT INTO storage.buckets (id, name, public)
VALUES ('banners', 'banners', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read banner images" ON storage.objects;
CREATE POLICY "Public read banner images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'banners');

