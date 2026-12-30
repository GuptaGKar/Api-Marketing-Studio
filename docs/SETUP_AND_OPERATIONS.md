# Balaji AI Marketing Studio — Integration & Operations Guide

## 1. Existing Supabase Integration (Non-Destructive)
1. Open your existing Balaji Provision Store Supabase dashboard → **SQL Editor**.
2. Paste and run `/supabase/migrations/001_balaji_marketing_studio.sql`.
   - Creates `marketing_*` tables only (`marketing_settings`, `marketing_campaigns`, `marketing_creatives`, `marketing_posts`, `marketing_approvals`, `marketing_schedules`, `marketing_publications`, `marketing_tracking_links`, `marketing_events`, `marketing_ai_usage`, `marketing_audit_logs`).
   - Does **not** alter, rename, or delete any existing store tables.
   - Configures private `marketing-drafts` bucket and public-read `marketing-published` bucket.
   - Enables Row Level Security restricting studio operations to JWTs with `app_metadata.role IN ('owner', 'admin', 'marketing_manager')`.
3. In the Studio → **Integrations**, enter your `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and map your existing product/order table & column names (`products`, `selling_price`, `stock_qty`, etc.). Set `SUPABASE_SERVICE_ROLE_KEY` strictly in server environment secrets.

## 2. Meta (Facebook Page and Instagram professional account)
1. At **Meta for Developers**, create a Business app with **Facebook Login for Business** and the **Instagram API**.
2. Add the redirect address shown in the studio under **Connections**. It is `<your address>/auth/meta/callback`, for example `http://localhost:3100/auth/meta/callback`. An online studio needs `APP_URL` set to its own https address.
3. Enter the App ID and App Secret under **Connections**, switch the app to **Live**, then press **Connect Facebook and Instagram**.
4. The Instagram account must be a **Business** or **Creator** account linked to your Facebook Page.
5. Permissions used: `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`.
6. Instagram collects pictures from a public link. Add the Supabase service key (section 1), or run the studio on a public https address. Reels are uploaded directly and do not need this.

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

## 4. Running it
- `npm run build`, then `npm start`. Set `PORT` in `.env` if 3000 is taken.
- FFmpeg with librsvg, libass and libx264 is required (`ffmpeg -version`).
- The first owner password can be created on this computer. From another device, enter the setup code printed in the server log. `STUDIO_OWNER_PASSWORD` in the environment overrides it.
- Staff can sign in with Supabase only if `app_metadata.role` is set to `owner`, `admin`, `reviewer` or `editor`.
- `.studio-data` holds the database (with an automatic backup copy), keys and media. A host that erases its disk on restart, such as a plain Cloud Run container, will lose it. Use a computer or server with permanent storage.
