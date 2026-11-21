-- Balaji AI Marketing Studio — Non-Destructive Upgrade Migration 002
-- Adds Universal 12-Style Design System, Style Fusion, Carousel, and Alibaba Cloud Qwen Image metadata
-- Safe to run on your EXISTING Balaji Provision Store Supabase project.

ALTER TABLE IF EXISTS public.marketing_settings
  ADD COLUMN IF NOT EXISTS preferred_image_provider TEXT NOT NULL DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS qwen_model TEXT NOT NULL DEFAULT 'qwen-image-2.1-turbo',
  ADD COLUMN IF NOT EXISTS dashscope_region TEXT NOT NULL DEFAULT 'intl',
  ADD COLUMN IF NOT EXISTS qwen_price_per_image_usd NUMERIC(8,4) NOT NULL DEFAULT 0.025,
  ADD COLUMN IF NOT EXISTS default_image_source_mode TEXT NOT NULL DEFAULT 'auto';

ALTER TABLE IF EXISTS public.marketing_creatives
  ADD COLUMN IF NOT EXISTS art_style TEXT,
  ADD COLUMN IF NOT EXISTS style_fusion JSONB DEFAULT NULL,
  ADD COLUMN IF NOT EXISTS format_type TEXT DEFAULT 'poster',
  ADD COLUMN IF NOT EXISTS image_source_mode TEXT DEFAULT 'auto',
  ADD COLUMN IF NOT EXISTS ai_provider TEXT DEFAULT 'local',
  ADD COLUMN IF NOT EXISTS model_id TEXT,
  ADD COLUMN IF NOT EXISTS image_prompt TEXT,
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS final_poster_url TEXT,
  ADD COLUMN IF NOT EXISTS headline TEXT,
  ADD COLUMN IF NOT EXISTS caption TEXT,
  ADD COLUMN IF NOT EXISTS estimated_cost_inr NUMERIC(10,4) DEFAULT 0,
  ADD COLUMN IF NOT EXISTS generation_status TEXT DEFAULT 'COMPLETED',
  ADD COLUMN IF NOT EXISTS approval_status TEXT DEFAULT 'PENDING',
  ADD COLUMN IF NOT EXISTS publication_status TEXT DEFAULT 'NOT_PUBLISHED';

CREATE TABLE IF NOT EXISTS public.marketing_brand_style_presets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  primary_style TEXT NOT NULL,
  secondary_styles JSONB NOT NULL DEFAULT '[]'::jsonb,
  image_source_mode TEXT NOT NULL DEFAULT 'auto',
  preferred_provider TEXT NOT NULL DEFAULT 'auto',
  primary_color TEXT,
  accent_color TEXT,
  font_family TEXT,
  notes TEXT,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.marketing_brand_style_presets ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'marketing_brand_style_presets'
  ) THEN
    CREATE POLICY "Admins manage marketing_brand_style_presets"
      ON public.marketing_brand_style_presets
      FOR ALL USING (public.is_marketing_admin()) WITH CHECK (public.is_marketing_admin());
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_marketing_creatives_art_style ON public.marketing_creatives(art_style);
CREATE INDEX IF NOT EXISTS idx_marketing_creatives_provider ON public.marketing_creatives(ai_provider);
