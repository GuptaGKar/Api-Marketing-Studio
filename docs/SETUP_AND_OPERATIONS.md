# Balaji AI Marketing Studio — Integration & Operations Guide

## 1. Existing Supabase Integration (Non-Destructive)
1. Open your existing Balaji Provision Store Supabase dashboard → **SQL Editor**.
2. Paste and run `/supabase/migrations/001_balaji_marketing_studio.sql`.
   - Creates `marketing_*` tables only (`marketing_settings`, `marketing_campaigns`, `marketing_creatives`, `marketing_posts`, `marketing_approvals`, `marketing_schedules`, `marketing_publications`, `marketing_tracking_links`, `marketing_events`, `marketing_ai_usage`, `marketing_audit_logs`).
   - Does **not** alter, rename, or delete any existing store tables.
   - Configures private `marketing-drafts` bucket and public-read `marketing-published` bucket.
   - Enables Row Level Security restricting studio operations to JWTs with `app_metadata.role IN ('owner', 'admin', 'marketing_manager')`.
3. In the Studio → **Integrations**, enter your `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and map your existing product/order table & column names (`products`, `selling_price`, `stock_qty`, etc.). Set `SUPABASE_SERVICE_ROLE_KEY` strictly in server environment secrets.

## 2. Official Meta Graph API Setup (Facebook Page & Instagram Professional)
1. In **Meta for Developers**, create a Business App and add **Facebook Login for Business** + **Instagram Graph API**.
2. Add these exact Valid OAuth Redirect URIs:
   - Development: `https://ais-dev-ndqxeher3neoshabvzvwai-993467481474.asia-east1.run.app/auth/meta/callback`
   - Shared/Production: `https://ais-pre-ndqxeher3neoshabvzvwai-993467481474.asia-east1.run.app/auth/meta/callback`
3. Set `META_APP_ID` and `META_APP_SECRET` in server secrets.
4. Ensure your Instagram account is a **Business** or **Creator** Professional account linked to your Balaji Provision Store Facebook Page (personal Instagram accounts are blocked by Meta API).
5. Request permissions: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`.

## 3. n8n Webhook Contract
- **Base URL**: Configured via `N8N_WEBHOOK_BASE_URL` or Integrations page.
- **Outbound Endpoints**:
  - `POST {base}/balaji/daily-planning`
  - `POST {base}/balaji/approved-scheduling`
  - `POST {base}/balaji/scheduled-publishing`
  - `POST {base}/balaji/analytics-sync`
  - `POST {base}/balaji/weekly-report`
  - `POST {base}/balaji/failed-recovery`
- **Security Headers**:
  - `X-Idempotency-Key`: Unique per dispatch.
  - `X-Balaji-Signature`: `sha256=<HMAC_SHA256(body, N8N_WEBHOOK_SECRET)>`
- **Inbound Callback**: `POST /api/webhooks/n8n/:workflow` (validated against `X-Balaji-Signature`).

## 4. Deployment & Operational Checklist
- Build: `npm run build`
- Start server: `npm run start` (runs `node server.ts` on port `3000`)
- Verify FFmpeg is installed on host for 9:16 1080×1920 H.264 MP4 rendering (`ffmpeg -version`).
- Verify `GEMINI_API_KEY` is configured in server environment secrets.
- Confirm `requireOwnerApproval: true` and `enablePaidWhatsAppMessaging: false` in Brand Settings before onboarding staff editors.
