-- Balaji AI Marketing Studio — Non-Destructive Supabase Migration
-- Safe to run on your EXISTING Balaji Provision Store Supabase project.
-- Does NOT modify, rename, or drop any existing operational tables.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Studio & Brand Configuration
CREATE TABLE IF NOT EXISTS public.marketing_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_name TEXT NOT NULL DEFAULT 'Balaji Provision Store',
  tagline TEXT DEFAULT 'Fresh Kirana & Essentials Delivered Fast',
  primary_color TEXT NOT NULL DEFAULT '#F97316',
  secondary_color TEXT NOT NULL DEFAULT '#FFB347',
  serviceable_areas JSONB NOT NULL DEFAULT '[]'::jsonb,
  customer_ordering_url TEXT,
  android_app_url TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  text_model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
  image_model TEXT NOT NULL DEFAULT 'gemini-3.1-flash-lite-image',
  max_daily_jobs INTEGER NOT NULL DEFAULT 40,
  monthly_budget_inr NUMERIC(10,2) NOT NULL DEFAULT 1500.00,
  require_owner_approval BOOLEAN NOT NULL DEFAULT true,
  enable_paid_whatsapp BOOLEAN NOT NULL DEFAULT false,
  product_mapping JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_by UUID REFERENCES auth.users(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Marketing Campaigns
CREATE TABLE IF NOT EXISTS public.marketing_campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title TEXT NOT NULL,
  objective TEXT NOT NULL,
  platform TEXT NOT NULL,
  target_platforms JSONB NOT NULL DEFAULT '[]'::jsonb,
  target_audience TEXT,
  language TEXT NOT NULL DEFAULT 'Hinglish',
  tone TEXT,
  delivery_area TEXT,
  style TEXT,
  format TEXT,
  product_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  product_price_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_offer TEXT,
  generated_content JSONB NOT NULL DEFAULT '{}'::jsonb,
  state TEXT NOT NULL DEFAULT 'DRAFT' CHECK (
    state IN ('DRAFT','GENERATED','IN_REVIEW','APPROVED','SCHEDULED','PUBLISHING','PUBLISHED','REJECTED','CHANGES_REQUESTED','FAILED','CANCELLED')
  ),
  version_hash TEXT NOT NULL,
  approved_version_hash TEXT,
  approved_by UUID REFERENCES auth.users(id),
  approved_at TIMESTAMPTZ,
  scheduled_at_utc TIMESTAMPTZ,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  tracking_slug TEXT UNIQUE,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 3. Marketing Creatives (Posters & Reels Metadata)
CREATE TABLE IF NOT EXISTS public.marketing_creatives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID REFERENCES public.marketing_campaigns(id) ON DELETE SET NULL,
  creative_type TEXT NOT NULL DEFAULT 'POSTER' CHECK (creative_type IN ('POSTER', 'REEL')),
  title TEXT NOT NULL,
  template_id TEXT,
  dimensions TEXT NOT NULL DEFAULT '1080x1080',
  design_payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  draft_storage_path TEXT,
  published_public_url TEXT,
  version_hash TEXT NOT NULL,
  is_published_asset BOOLEAN NOT NULL DEFAULT false,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Marketing Posts & Captions Snapshot
CREATE TABLE IF NOT EXISTS public.marketing_posts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE CASCADE,
  creative_id UUID REFERENCES public.marketing_creatives(id) ON DELETE SET NULL,
  platform TEXT NOT NULL,
  headline TEXT,
  caption TEXT NOT NULL,
  hashtags JSONB NOT NULL DEFAULT '[]'::jsonb,
  call_to_action TEXT,
  version_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 5. Approval Events (Immutable Review History)
CREATE TABLE IF NOT EXISTS public.marketing_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE CASCADE,
  version_hash TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('SUBMITTED','APPROVED','REJECTED','CHANGES_REQUESTED','INVALIDATED')),
  reviewer_id UUID REFERENCES auth.users(id),
  reviewer_email TEXT,
  notes TEXT,
  product_verification_snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 6. Scheduled Publishing Records
CREATE TABLE IF NOT EXISTS public.marketing_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE CASCADE,
  creative_id UUID REFERENCES public.marketing_creatives(id) ON DELETE SET NULL,
  platforms JSONB NOT NULL DEFAULT '[]'::jsonb,
  scheduled_at_utc TIMESTAMPTZ NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  approved_version_hash TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (status IN ('SCHEDULED','PROCESSING','COMPLETED','CANCELLED','FAILED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. Platform Publications (Idempotent Platform Publishing Log)
CREATE TABLE IF NOT EXISTS public.marketing_publications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  campaign_id UUID NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE CASCADE,
  creative_id UUID REFERENCES public.marketing_creatives(id) ON DELETE SET NULL,
  platform TEXT NOT NULL,
  approved_version_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('QUEUED','PUBLISHING','PUBLISHED','FAILED','MANUAL_EXPORT')),
  platform_post_id TEXT,
  permalink TEXT,
  attempts INTEGER NOT NULL DEFAULT 1,
  error_category TEXT,
  last_error TEXT,
  published_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 8. Campaign Tracking Links
CREATE TABLE IF NOT EXISTS public.marketing_tracking_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT NOT NULL UNIQUE,
  campaign_id UUID NOT NULL REFERENCES public.marketing_campaigns(id) ON DELETE CASCADE,
  creative_id UUID REFERENCES public.marketing_creatives(id) ON DELETE SET NULL,
  platform TEXT NOT NULL,
  destination_url TEXT NOT NULL,
  utm_source TEXT NOT NULL,
  utm_medium TEXT NOT NULL,
  utm_campaign TEXT NOT NULL,
  clicks_count INTEGER NOT NULL DEFAULT 0,
  verified_orders_count INTEGER NOT NULL DEFAULT 0,
  attributed_revenue_inr NUMERIC(12,2) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 9. Tracking Click & Attribution Events
CREATE TABLE IF NOT EXISTS public.marketing_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tracking_link_id UUID REFERENCES public.marketing_tracking_links(id) ON DELETE CASCADE,
  campaign_id UUID REFERENCES public.marketing_campaigns(id) ON DELETE CASCADE,
  platform TEXT NOT NULL,
  event_type TEXT NOT NULL CHECK (event_type IN ('CLICK','VERIFIED_ORDER')),
  order_reference TEXT,
  order_amount_inr NUMERIC(12,2),
  landing_page TEXT,
  user_agent TEXT,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 10. AI Usage & Cost Ledger
CREATE TABLE IF NOT EXISTS public.marketing_ai_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id UUID REFERENCES public.marketing_campaigns(id) ON DELETE SET NULL,
  model TEXT NOT NULL,
  operation TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(10,6) NOT NULL DEFAULT 0,
  estimated_cost_inr NUMERIC(10,4) NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 11. Security & Operational Audit Logs
CREATE TABLE IF NOT EXISTS public.marketing_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID REFERENCES auth.users(id),
  actor_label TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  version_hash TEXT,
  details TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for fast studio queries
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_state ON public.marketing_campaigns(state);
CREATE INDEX IF NOT EXISTS idx_marketing_campaigns_scheduled ON public.marketing_campaigns(scheduled_at_utc);
CREATE INDEX IF NOT EXISTS idx_marketing_publications_campaign ON public.marketing_publications(campaign_id);
CREATE INDEX IF NOT EXISTS idx_marketing_events_campaign ON public.marketing_events(campaign_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_marketing_ai_usage_created ON public.marketing_ai_usage(created_at DESC);

-- Enable Row Level Security on all marketing_* tables
ALTER TABLE public.marketing_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_creatives ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_publications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_tracking_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_ai_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketing_audit_logs ENABLE ROW LEVEL SECURITY;

-- Admin / Studio role helper (checks JWT app_metadata.role IN ('owner', 'admin', 'marketing_manager'))
CREATE OR REPLACE FUNCTION public.is_marketing_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    (auth.jwt() -> 'app_metadata' ->> 'role') IN ('owner', 'admin', 'marketing_manager')
    OR (auth.jwt() ->> 'role') = 'service_role',
    false
  );
$$;

-- RLS Policies: Restrict studio access to authorized store owners/admins only
CREATE POLICY "Admins manage marketing_settings" ON public.marketing_settings
  FOR ALL USING (public.is_marketing_admin()) WITH CHECK (public.is_marketing_admin());

CREATE POLICY "Admins manage marketing_campaigns" ON public.marketing_campaigns
  FOR ALL USING (public.is_marketing_admin()) WITH CHECK (public.is_marketing_admin());

CREATE POLICY "Admins manage marketing_creatives" ON public.marketing_creatives
  FOR ALL USING (public.is_marketing_admin()) WITH CHECK (public.is_marketing_admin());

CREATE POLICY "Admins manage marketing_posts" ON public.marketing_posts
  FOR ALL USING (public.is_marketing_admin()) WITH CHECK (public.is_marketing_admin());

CREATE POLICY "Admins manage marketing_approvals" ON public.marketing_approvals
  FOR ALL USING (public.is_marketing_admin()) WITH CHECK (public.is_marketing_admin());

CREATE POLICY "Admins manage marketing_schedules" ON public.marketing_schedules
  FOR ALL USING (public.is_marketing_admin()) WITH CHECK (public.is_marketing_admin());

CREATE POLICY "Admins manage marketing_publications" ON public.marketing_publications
  FOR ALL USING (public.is_marketing_admin()) WITH CHECK (public.is_marketing_admin());

CREATE POLICY "Admins manage marketing_tracking_links" ON public.marketing_tracking_links
  FOR ALL USING (public.is_marketing_admin()) WITH CHECK (public.is_marketing_admin());

CREATE POLICY "Admins read marketing_events" ON public.marketing_events
  FOR SELECT USING (public.is_marketing_admin());

CREATE POLICY "Admins read marketing_ai_usage" ON public.marketing_ai_usage
  FOR SELECT USING (public.is_marketing_admin());

CREATE POLICY "Admins read marketing_audit_logs" ON public.marketing_audit_logs
  FOR SELECT USING (public.is_marketing_admin());

-- Storage Buckets: Separate private drafts vs public published media (required by Meta Graph API)
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('marketing-drafts', 'marketing-drafts', false),
  ('marketing-published', 'marketing-published', true)
ON CONFLICT (id) DO NOTHING;

CREATE POLICY "Admins access marketing drafts" ON storage.objects
  FOR ALL USING (bucket_id = 'marketing-drafts' AND public.is_marketing_admin())
  WITH CHECK (bucket_id = 'marketing-drafts' AND public.is_marketing_admin());

CREATE POLICY "Public read marketing published" ON storage.objects
  FOR SELECT USING (bucket_id = 'marketing-published');

CREATE POLICY "Admins upload marketing published" ON storage.objects
  FOR INSERT WITH CHECK (bucket_id = 'marketing-published' AND public.is_marketing_admin());
