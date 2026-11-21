import { GoogleGenAI } from '@google/genai';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

const ASSETS_DIR = path.resolve(process.cwd(), '.studio-data/assets');
export const WALKTHROUGH_MP4_PATH = path.join(ASSETS_DIR, 'balaji-studio-complete-guide.mp4');
export const WALKTHROUGH_MANIFEST_PATH = path.join(ASSETS_DIR, 'walkthrough-manifest.json');

export interface WalkthroughChapterSpec {
  id: string;
  number: number;
  title: string;
  navPath: string;
  tagline: string;
  narration: string;
  steps: string[];
  tinyDetails: string[];
  accentHex: string;
  diagramType:
    | 'auth'
    | 'setup-shell'
    | 'overview'
    | 'generator'
    | 'poster-styles'
    | 'poster-canvas'
    | 'reel-studio'
    | 'gallery-calendar'
    | 'approvals'
    | 'publish-analytics'
    | 'catalog-integrations'
    | 'automations-settings';
}

export interface WalkthroughChapterManifest extends WalkthroughChapterSpec {
  startSec: number;
  endSec: number;
  durationSec: number;
  ttsUsed: boolean;
}

export interface WalkthroughManifest {
  generatedAt: string;
  totalDurationSec: number;
  fileSizeBytes: number;
  resolution: string;
  chapters: WalkthroughChapterManifest[];
}

export const WALKTHROUGH_CHAPTERS: WalkthroughChapterSpec[] = [
  {
    id: 'ch01-auth-roles',
    number: 1,
    title: 'Sign-In, Security & Role-Based Access',
    navPath: 'Entry Screen -> AuthGate',
    tagline: 'Private store access with strict role separation',
    accentHex: '#F97316',
    diagramType: 'auth',
    narration:
      'Welcome to Balaji AI Marketing Studio. This workspace is locked against public sign-ups. Sign in with your name, store email, and role, or use Supabase Auth when configured. Owners control approvals, publishing, and settings. Reviewers verify campaigns, while Editors draft copy and visuals safely.',
    steps: [
      '1. Enter Operator Name, Store Email, and select Access Role',
      '2. Optional: Sign in via Supabase Auth JWT email and password',
      '3. Footer badge shows current Name, Role, Provider & Sign Out',
    ],
    tinyDetails: [
      'owner role: full approval, publishing, settings & API permissions',
      'reviewer role: inspect & approve/reject in Approval Center',
      'editor role: create copy/posters only; publish routes blocked (403)',
    ],
  },
  {
    id: 'ch02-setup-shell',
    number: 2,
    title: 'Setup Wizard, Navigation & Workspace Modes',
    navPath: 'First Run Modal & Global Header Bar',
    tagline: '4-step onboarding, collapsible nav & live/demo isolation',
    accentHex: '#F97316',
    diagramType: 'setup-shell',
    narration:
      'On first launch, the four-step Setup Wizard configures your store name, delivery zones, Supabase table test, and Gemini check. Use the collapsible sidebar grouped under Create, Manage, and Operations. Notice the Demo Mode toggle in the top header: turn it off anytime to isolate real store records, and switch dark or light themes.',
    steps: [
      '1. Setup Wizard: Store Identity -> Supabase Test -> AI -> Mode',
      '2. Sidebar groups: Create (5), Manage (4), Operations (5)',
      '3. Header tools: Demo Mode toggle, Dark/Light theme, Video Guide',
    ],
    tinyDetails: [
      'Approval Center shows live orange counter for IN_REVIEW queues',
      'Demo Mode shows amber top banner so sample clicks stay separate',
      'Theme preference saves automatically in localStorage',
    ],
  },
  {
    id: 'ch03-overview',
    number: 3,
    title: 'Studio Overview Dashboard',
    navPath: 'Sidebar -> Create -> Overview',
    tagline: 'Real-time KPIs, link attribution & 7-day IST calendar',
    accentHex: '#10B981',
    diagramType: 'overview',
    narration:
      'The Overview Dashboard gives your daily store snapshot at a glance. Track nine key metrics from monthly generated campaigns and awaiting approvals to real link clicks, verified checkout orders, revenue, and AI spend against your fifteen hundred rupee monthly cap. Click any schedule item or KPI card to jump directly into action.',
    steps: [
      '1. Click KPI cards to jump to Approvals, Calendar, or Publishing',
      '2. Inspect Link Traffic chart vs verified /go/:slug orders',
      '3. Check Connected Systems tiles (AI, Supabase, Meta, FFmpeg)',
    ],
    tinyDetails: [
      '7-Day Schedule renders strictly in Asia/Kolkata (IST) timezone',
      'Orders & Revenue display Not Connected until Supabase mapped',
      'Hero strip provides 1-click Create Campaign & Open Poster Studio',
    ],
  },
  {
    id: 'ch04-generator',
    number: 4,
    title: 'AI Content Generator & Element Controls',
    navPath: 'Sidebar -> Create -> AI Content Generator',
    tagline: 'Multi-language grounded copy without overwriting work',
    accentHex: '#F97316',
    diagramType: 'generator',
    narration:
      'In AI Content Generator, enter your brief, pick an objective like Home Delivery or Festival Shopping, and select from twelve design styles or Auto match. Choose Hindi, Hinglish, or English, target Instagram, Facebook, or WhatsApp, and check verified in-stock products. Best of all, regenerate any single element like the headline or hashtags without losing the rest.',
    steps: [
      '1. Pick Objective, Language, Content Format & Canvas Size',
      '2. Select Image Source Mode & verified in-stock SKUs (hidden in AI-only)',
      '3. Click Generate for caption, WhatsApp/FB copy, Reel script & poster',
    ],
    tinyDetails: [
      'Per-field Regenerate buttons keep all other copy untouched',
      'Alternatives panel lets you swap A/B copy variations in 1 click',
      'Out-of-stock products are automatically filtered out of the picker',
    ],
  },
  {
    id: 'ch05-poster-styles',
    number: 5,
    title: 'Poster Studio: 12 Universal Styles & Fusion',
    navPath: 'Sidebar -> Create -> Poster Studio (Top Strip)',
    tagline: 'Agency art direction, Style Fusion & paid cost consent',
    accentHex: '#8B5CF6',
    diagramType: 'poster-styles',
    narration:
      'Poster Studio opens with an agency Creative Director bar supporting twelve curated styles from Minimalism, Maximalism, and Swiss Grid to Pop Art, Clay Style, Pixel Art, and Victorian. Enable Fuse Styles to blend two or three styles, click Explore Styles to compare four live layouts side by side, or save Brand Presets. Paid AI backdrops require confirmation and check your local cache first for zero cost.',
    steps: [
      '1. Pick from 12 Universal Styles or check Fuse Styles (up to 3)',
      '2. Click Explore Styles for a 4-card side-by-side layout preview',
      '3. Save custom presets or enable 3 Variations batch comparison',
    ],
    tinyDetails: [
      '01 Minimalism..12 Victorian each set colors, fonts & podium rules',
      'Engine toggle: ₹0 Design Architecture vs Paid/Cached AI Backdrop',
      'Paid image consent modal previews exact INR cost before spending',
    ],
  },
  {
    id: 'ch06-poster-canvas',
    number: 6,
    title: 'Poster Studio: Layer Editor, QC & Exports',
    navPath: 'Sidebar -> Create -> Poster Studio (Canvas)',
    tagline: 'Drag-and-drop layers, Devanagari fonts, 10-point QC & formats',
    accentHex: '#F97316',
    diagramType: 'poster-canvas',
    narration:
      'Inside the Poster Canvas, drag headlines, badges, prices, or product cards directly, or dial exact percentages in the Element Inspector with twenty-four step Undo and Redo using Control-Z and Control-Y. Pair eleven fonts including Noto Devanagari and Kalam, toggle 3D Podiums, Blend White Background, and Carousel slides. Run Check Quality to auto-repair alignment issues, then export PNG, WhatsApp JPG under 500 KB, or editable Project JSON.',
    steps: [
      '1. Switch 5 canvas dimensions & Desktop vs Mobile ad frame preview',
      '2. Edit layers via drag or right-panel X%, Y%, Width% & Font sliders',
      '3. Run Check Quality, save Revision Snapshots & export PNG/JPG/JSON',
    ],
    tinyDetails: [
      'Ctrl+Z / Ctrl+Y undo-redo stack tracks up to 24 discrete edits',
      'JPG <500KB loops compression automatically for fast WhatsApp sends',
      'Import/Export JSON saves editable posters; Revisions restore old states',
    ],
  },
  {
    id: 'ch07-reel-studio',
    number: 7,
    title: 'Reel Studio: Storyboards, Gemini TTS & MP4',
    navPath: 'Sidebar -> Create -> Reel Studio',
    tagline: '30 FPS H.264/AAC vertical videos rendered at ₹0 server cost',
    accentHex: '#EC4899',
    diagramType: 'reel-studio',
    narration:
      'Reel Studio turns product campaigns into 9-by-16 vertical videos for Instagram Reels and WhatsApp Status. Set duration from fifteen to twenty-four seconds, resolution up to 1080 by 1920, and enable Gemini Text-to-Speech narration with Kore, Puck, or Zephyr voices. Customize every scene transition, 3D podium, particles, custom audio tracks with automatic music ducking, and render real H.264 MP4 videos using server FFmpeg.',
    steps: [
      '1. Enter Reel Brief, Style, Duration (15-24s) & TTS Voice -> Generate',
      '2. Tweak Scene Cards: motion, transitions, badges & Supabase SKUs',
      '3. Preview Motion Stage or Rendered MP4, then Download & Approve',
    ],
    tinyDetails: [
      'Audio mixer applies FFmpeg sidechain ducking when narrator speaks',
      'Supports up to 2 extra SKUs per showcase scene + 3s Brand End Card',
      'Renders locally via FFmpeg at 30 FPS with burned-in timed subtitles',
    ],
  },
  {
    id: 'ch08-gallery-calendar',
    number: 8,
    title: 'Creative Gallery & IST Content Calendar',
    navPath: 'Sidebar -> Gallery & Manage -> Content Calendar',
    tagline: 'Asset library, JSON backups & drag-and-drop IST scheduling',
    accentHex: '#0EA5E9',
    diagramType: 'gallery-calendar',
    narration:
      'Creative Gallery organizes every saved poster and rendered Reel MP4. Filter posters by art style, dimension, or keyword, download assets, export editable JSON files, or watch Reels inline. In Content Calendar, view Month, Week, or Day slots in India Standard Time. Simply drag any unscheduled or queued campaign card onto a day cell to schedule it automatically at 10:30 AM IST, or duplicate past winners.',
    steps: [
      '1. Gallery: Filter by 12 Styles & 5 Sizes; Download PNG, JSON or MP4',
      '2. Calendar: Switch 28-day Month, 7-day Week, or Day view (IST)',
      '3. Drag cards across day columns to reschedule cleanly in UTC',
    ],
    tinyDetails: [
      'Dropping a card onto any day sets slot to 10:30 AM Asia/Kolkata',
      'Quick-schedule form lets you pick exact date & minute timestamp',
      'Duplicate clones approved copy into a fresh DRAFT with new link slug',
    ],
  },
  {
    id: 'ch09-approvals',
    number: 9,
    title: 'Campaign Manager & Hash-Locked Approvals',
    navPath: 'Sidebar -> Manage -> Campaign Manager & Approval Center',
    tagline: '11 lifecycle states, version hashes & inventory integrity guards',
    accentHex: '#22C55E',
    diagramType: 'approvals',
    narration:
      'Every campaign progresses safely across eleven states in Campaign Manager. Before going live, the Approval Center enforces strict safeguards: it computes a cryptographic version hash of copy, posters, and prices, and checks live product inventory. If an item goes out of stock or price changes, approval is blocked. Reviewers can Approve the exact hash, Request Changes with notes, or Reject, with every action logged in an immutable audit trail.',
    steps: [
      '1. Filter campaigns across 11 states from DRAFT to PUBLISHED',
      '2. Check live Stock & Price Match checklist in Approval Center',
      '3. Owner/Reviewer enters notes & locks exact versionHash approval',
    ],
    tinyDetails: [
      'Any post-approval edit mutates versionHash and invalidates approval',
      'Immutable Audit Log tracks reviewer name, timestamp & action hash',
      'Out-of-stock SKUs or price mismatches trigger hard pre-approval block',
    ],
  },
  {
    id: 'ch10-publishing-analytics',
    number: 10,
    title: 'Publishing Center & Marketing Analytics',
    navPath: 'Sidebar -> Manage -> Publishing & Operations -> Analytics',
    tagline: 'Idempotent Meta Graph posting & verified revenue attribution',
    accentHex: '#F97316',
    diagramType: 'publish-analytics',
    narration:
      'Only hash-verified approved campaigns appear in Publishing Center. Post to Meta Graph API using built-in idempotency keys that prevent accidental double uploads, or click Copy WhatsApp Status Caption with your tracked go-link and Download PNG Pack. In Marketing Analytics, metrics strictly separate real measured clicks and verified checkout orders from estimated AI cost, with full CSV export.',
    steps: [
      '1. Pick an approved hash-matched campaign in Publishing Center',
      '2. Publish via Meta Graph OAuth or use WhatsApp Caption + PNG Pack',
      '3. Track /go/:slug clicks, attributed orders & export CSV Analytics',
    ],
    tinyDetails: [
      'idempotencyKey prevents duplicate social posts on network retries',
      'Analytics labels every KPI: Measured, Attributed, Est, Unavailable',
      'Record Verified Order Attribution links checkout balaji_ref to ROI',
    ],
  },
  {
    id: 'ch11-catalog-integrations',
    number: 11,
    title: 'Product Catalog & Store Integrations',
    navPath: 'Sidebar -> Operations -> Product Catalog & Integrations',
    tagline: 'Live Supabase 2-way sync, SQL migrations & Meta/WhatsApp compliance',
    accentHex: '#3B82F6',
    diagramType: 'catalog-integrations',
    narration:
      'Product Catalog keeps promotions truthful. Sync live items directly from Supabase, search in Hindi or English, bulk-select items to launch a campaign, attach Storage photos, or toggle Out of Stock to automatically protect queued campaigns. Under Integrations, map custom Supabase tables and inspect non-destructive SQL migrations, link your Meta Business Page via OAuth popup, and manage explicit WhatsApp opt-in consent.',
    steps: [
      '1. Catalog: Search SKUs, Bulk Select -> Create Campaign, Toggle Stock',
      '2. Integrations: Configure Supabase tables/buckets & view SQL scripts',
      '3. Connect Meta Business OAuth v21.0 & log WhatsApp opt-in users',
    ],
    tinyDetails: [
      'Out-of-stock toggle revokes unsafe approvals on linked campaigns',
      'SQL Modal bundles 001_base.sql & 002_universal_qwen.sql safely',
      'Personal IG unsupported by Meta API; must link IG Business to FB Page',
    ],
  },
  {
    id: 'ch12-automations-settings',
    number: 12,
    title: 'n8n Automations, AI Providers & Cost Caps',
    navPath: 'Sidebar -> Operations -> Automations & Brand Settings',
    tagline: 'HMAC webhooks, OpenRouter Qwen keys & ₹1500 budget guardrails',
    accentHex: '#F97316',
    diagramType: 'automations-settings',
    narration:
      'Finally, connect Automation Workflows to n8n for six scheduled pipelines secured by HMAC signatures and idempotency headers. In Brand Settings, configure store branding, test OpenRouter Qwen image models, reset key status badges, inspect live pricing, and set DashScope fallback. Keep costs safe using your fifteen hundred rupee monthly budget cap, daily image limit, and default-off paid consent switches. Thanks for using Balaji AI Marketing Studio.',
    steps: [
      '1. Automations: Save n8n Webhook URL & Test 6 HMAC-signed triggers',
      '2. Settings: Test OpenRouter Qwen, Reset Status & Generate Test Image',
      '3. Configure ₹1500 Budget Cap, 40/day Image Limit & Safety Guardrails',
    ],
    tinyDetails: [
      'OpenRouter checks OPENROUTER_NEW_API_KEY first, requiring sk-or- prefix',
      'n8n calls sign payloads with X-Balaji-Signature & X-Idempotency-Key',
      'All paid features (AI Image, Video, WhatsApp) default to OFF safely',
    ],
  },
];

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapLines(text: string, maxChars: number): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if (!cur) {
      cur = w;
    } else if ((cur + ' ' + w).length <= maxChars) {
      cur += ' ' + w;
    } else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function buildDiagramSvg(ch: WalkthroughChapterSpec): string {
  const ac = ch.accentHex;
  const rx = 682;
  const ry = 104;
  const rw = 538;
  const rh = 492;

  const frameHeader = (title: string, badge: string) => `
    <rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="18" fill="#141821" stroke="rgba(255,255,255,0.12)" stroke-width="1.5"/>
    <rect x="${rx}" y="${ry}" width="${rw}" height="46" rx="18" fill="#1C222E"/>
    <rect x="${rx}" y="${ry + 30}" width="${rw}" height="16" fill="#1C222E"/>
    <circle cx="${rx + 24}" cy="${ry + 23}" r="5" fill="#EF4444"/>
    <circle cx="${rx + 42}" cy="${ry + 23}" r="5" fill="#F59E0B"/>
    <circle cx="${rx + 60}" cy="${ry + 23}" r="5" fill="#10B981"/>
    <text x="${rx + 84}" y="${ry + 28}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="14" font-weight="bold">${escapeXml(title)}</text>
    <rect x="${rx + rw - 134}" y="${ry + 11}" width="118" height="24" rx="6" fill="${ac}" fill-opacity="0.2" stroke="${ac}" stroke-opacity="0.6"/>
    <text x="${rx + rw - 75}" y="${ry + 27}" text-anchor="middle" fill="#FFF7ED" font-family="DejaVu Sans Mono" font-size="11" font-weight="bold">${escapeXml(badge)}</text>
  `;

  switch (ch.diagramType) {
    case 'auth':
      return `
        ${frameHeader('Studio Sign-In & Role Matrix', 'NO SIGNUP')}
        <rect x="${rx + 36}" y="${ry + 72}" width="${rw - 72}" height="190" rx="12" fill="#0E1117" stroke="rgba(255,255,255,0.1)"/>
        <text x="${rx + 56}" y="${ry + 102}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="16" font-weight="bold">Operator Authentication</text>
        <rect x="${rx + 56}" y="${ry + 120}" width="210" height="32" rx="7" fill="#1A202C" stroke="rgba(255,255,255,0.15)"/>
        <text x="${rx + 68}" y="${ry + 141}" fill="#94A3B8" font-family="DejaVu Sans" font-size="12">Name: Rajesh Sharma</text>
        <rect x="${rx + 280}" y="${ry + 120}" width="204" height="32" rx="7" fill="#1A202C" stroke="rgba(255,255,255,0.15)"/>
        <text x="${rx + 292}" y="${ry + 141}" fill="#94A3B8" font-family="DejaVu Sans" font-size="12">store@balaji.in</text>
        <rect x="${rx + 56}" y="${ry + 166}" width="280" height="34" rx="7" fill="#1A202C" stroke="${ac}"/>
        <text x="${rx + 68}" y="${ry + 188}" fill="#FDBA74" font-family="DejaVu Sans" font-size="12" font-weight="bold">Role: Store Owner (Full Access)</text>
        <rect x="${rx + 348}" y="${ry + 166}" width="136" height="34" rx="7" fill="${ac}"/>
        <text x="${rx + 416}" y="${ry + 188}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Enter Studio</text>
        <text x="${rx + 56}" y="${ry + 234}" fill="#64748B" font-family="DejaVu Sans" font-size="11">+ Optional Supabase Auth JWT Verification (/api/auth/session)</text>

        <text x="${rx + 36}" y="${ry + 295}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="13" font-weight="bold">3 Enforced Permission Roles:</text>
        ${[
          { r: 'OWNER / ADMIN', p: 'Draft + Approve + Schedule + Publish + Brand Settings', c: '#F97316', y: ry + 312 },
          { r: 'REVIEWER', p: 'Approval Center: Verify Stock, Approve Hash, Reject', c: '#10B981', y: ry + 368 },
          { r: 'EDITOR', p: 'Generator, Poster Studio, Reel Studio (403 on Publish)', c: '#38BDF8', y: ry + 424 },
        ]
          .map(
            (row) => `
          <rect x="${rx + 36}" y="${row.y}" width="${rw - 72}" height="46" rx="9" fill="#0E1117" stroke="${row.c}" stroke-opacity="0.5"/>
          <rect x="${rx + 46}" y="${row.y + 11}" width="118" height="24" rx="5" fill="${row.c}" fill-opacity="0.18"/>
          <text x="${rx + 105}" y="${row.y + 27}" text-anchor="middle" fill="${row.c}" font-family="DejaVu Sans Mono" font-size="11" font-weight="bold">${row.r}</text>
          <text x="${rx + 178}" y="${row.y + 27}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="12">${escapeXml(row.p)}</text>
        `
          )
          .join('')}
      `;

    case 'setup-shell':
      return `
        ${frameHeader('4-Step Setup & App Shell Architecture', '14 SCREENS')}
        <text x="${rx + 28}" y="${ry + 74}" fill="#94A3B8" font-family="DejaVu Sans" font-size="12" font-weight="bold">FIRST-RUN ONBOARDING WIZARD</text>
        ${['1 Brand', '2 Supabase Test', '3 Gemini AI', '4 Demo / Live']
          .map((label, idx) => {
            const x = rx + 28 + idx * 124;
            return `
              <rect x="${x}" y="${ry + 86}" width="114" height="36" rx="8" fill="${idx === 0 ? ac : '#0E1117'}" stroke="${idx === 0 ? ac : 'rgba(255,255,255,0.16)'}"/>
              <text x="${x + 57}" y="${ry + 109}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11" font-weight="bold">${label}</text>
            `;
          })
          .join('')}

        <rect x="${rx + 28}" y="${ry + 140}" width="180" height="328" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 44}" y="${ry + 164}" fill="#F97316" font-family="DejaVu Sans Mono" font-size="10" font-weight="bold">CREATE (5)</text>
        <text x="${rx + 44}" y="${ry + 184}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Overview</text>
        <text x="${rx + 44}" y="${ry + 202}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• AI Generator</text>
        <text x="${rx + 44}" y="${ry + 220}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Poster Studio</text>
        <text x="${rx + 44}" y="${ry + 238}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Reel Studio</text>
        <text x="${rx + 44}" y="${ry + 256}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Creative Gallery</text>
        <text x="${rx + 44}" y="${ry + 284}" fill="#10B981" font-family="DejaVu Sans Mono" font-size="10" font-weight="bold">MANAGE (4)</text>
        <text x="${rx + 44}" y="${ry + 304}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Content Calendar</text>
        <text x="${rx + 44}" y="${ry + 322}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Campaign Manager</text>
        <text x="${rx + 44}" y="${ry + 340}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Approval Center [N]</text>
        <text x="${rx + 44}" y="${ry + 358}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Publishing Center</text>
        <text x="${rx + 44}" y="${ry + 386}" fill="#38BDF8" font-family="DejaVu Sans Mono" font-size="10" font-weight="bold">OPERATIONS (5)</text>
        <text x="${rx + 44}" y="${ry + 406}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Catalog &amp; Analytics</text>
        <text x="${rx + 44}" y="${ry + 424}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Automations &amp; Links</text>
        <text x="${rx + 44}" y="${ry + 442}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">• Brand Settings</text>

        <rect x="${rx + 222}" y="${ry + 140}" width="288" height="44" rx="9" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 236}" y="${ry + 166}" fill="#FBBF24" font-family="DejaVu Sans" font-size="11" font-weight="bold">Demo Mode: On/Off</text>
        <text x="${rx + 368}" y="${ry + 166}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">Theme</text>
        <rect x="${rx + 414}" y="${ry + 149}" width="86" height="26" rx="6" fill="${ac}"/>
        <text x="${rx + 457}" y="${ry + 166}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11" font-weight="bold">+ Create</text>

        <rect x="${rx + 222}" y="${ry + 196}" width="288" height="72" rx="9" fill="#451A03" stroke="#F59E0B" stroke-opacity="0.7"/>
        <text x="${rx + 236}" y="${ry + 219}" fill="#FDE68A" font-family="DejaVu Sans" font-size="12" font-weight="bold">Demo Warning Banner</text>
        <text x="${rx + 236}" y="${ry + 239}" fill="#FCD34D" font-family="DejaVu Sans" font-size="11">Isolates sample records from live</text>
        <text x="${rx + 236}" y="${ry + 255}" fill="#FCD34D" font-family="DejaVu Sans" font-size="11">Supabase catalog &amp; live metrics.</text>

        <rect x="${rx + 222}" y="${ry + 282}" width="288" height="186" rx="9" fill="#0E1117" stroke="rgba(255,255,255,0.1)"/>
        <text x="${rx + 236}" y="${ry + 308}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">UI Controls &amp; Shortcuts</text>
        <text x="${rx + 236}" y="${ry + 334}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="12">• Sidebar collapses 260px &lt;-&gt; 72px</text>
        <text x="${rx + 236}" y="${ry + 358}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="12">• Dark/Light persists across reloads</text>
        <text x="${rx + 236}" y="${ry + 382}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="12">• Mobile responsive slide-over drawer</text>
        <text x="${rx + 236}" y="${ry + 406}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="12">• Quick Video Guide accessible anytime</text>
        <text x="${rx + 236}" y="${ry + 434}" fill="#10B981" font-family="DejaVu Sans Mono" font-size="11">Timezone locked: Asia/Kolkata (IST)</text>
      `;

    case 'overview':
      return `
        ${frameHeader('Overview KPI & Systems Telemetry', '9 KPI TILES')}
        ${[
          { k: 'Generated', v: '12', s: 'This month', x: rx + 26, y: ry + 66 },
          { k: 'Awaiting Appr', v: '3', s: 'Queue -> Click', x: rx + 190, y: ry + 66 },
          { k: 'Scheduled', v: '5', s: 'Asia/Kolkata', x: rx + 354, y: ry + 66 },
          { k: 'Link Clicks', v: '248', s: '/go/:slug', x: rx + 26, y: ry + 148 },
          { k: 'Orders Attr.', v: '19', s: 'Verified ref', x: rx + 190, y: ry + 148 },
          { k: 'AI Spend', v: '₹42.80', s: 'Cap ₹1500/mo', x: rx + 354, y: ry + 148 },
        ]
          .map(
            (card) => `
          <rect x="${card.x}" y="${card.y}" width="154" height="72" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
          <text x="${card.x + 12}" y="${card.y + 20}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">${card.k}</text>
          <text x="${card.x + 12}" y="${card.y + 44}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="20" font-weight="bold">${card.v}</text>
          <text x="${card.x + 12}" y="${card.y + 62}" fill="${ac}" font-family="DejaVu Sans Mono" font-size="10">${card.s}</text>
        `
          )
          .join('')}

        <rect x="${rx + 26}" y="${ry + 234}" width="246" height="148" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 40}" y="${ry + 258}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="12" font-weight="bold">Link Traffic Bars</text>
        ${[
          { lbl: 'balaji-diwali', w: 180, y: ry + 276 },
          { lbl: 'atta-offer', w: 145, y: ry + 306 },
          { lbl: 'sunday-fresh', w: 112, y: ry + 336 },
        ]
          .map(
            (b) => `
          <text x="${rx + 40}" y="${b.y + 10}" fill="#94A3B8" font-family="DejaVu Sans Mono" font-size="10">${b.lbl}</text>
          <rect x="${rx + 40}" y="${b.y + 15}" width="210" height="8" rx="4" fill="#1E293B"/>
          <rect x="${rx + 40}" y="${b.y + 15}" width="${b.w}" height="8" rx="4" fill="#F97316"/>
        `
          )
          .join('')}

        <rect x="${rx + 286}" y="${ry + 234}" width="222" height="148" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 300}" y="${ry + 258}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="12" font-weight="bold">7-Day Schedule (IST)</text>
        <text x="${rx + 300}" y="${ry + 284}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">Mon: Home Delivery · APPR</text>
        <text x="${rx + 300}" y="${ry + 308}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">Tue: Atta Offer · SCHED</text>
        <text x="${rx + 300}" y="${ry + 332}" fill="#64748B" font-family="DejaVu Sans" font-size="11">Wed: No posts scheduled</text>
        <text x="${rx + 300}" y="${ry + 356}" fill="#F97316" font-family="DejaVu Sans" font-size="11" font-weight="bold">Click post -&gt; Opens Poster</text>

        <rect x="${rx + 26}" y="${ry + 394}" width="482" height="80" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 40}" y="${ry + 416}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11" font-weight="bold">Connected Store Systems:</text>
        <text x="${rx + 40}" y="${ry + 438}" fill="#10B981" font-family="DejaVu Sans Mono" font-size="11">[OK] Dual AI Engine</text>
        <text x="${rx + 205}" y="${ry + 438}" fill="#10B981" font-family="DejaVu Sans Mono" font-size="11">[OK] Supabase (89 SKUs)</text>
        <text x="${rx + 40}" y="${ry + 458}" fill="#F59E0B" font-family="DejaVu Sans Mono" font-size="11">[!] Meta API / Export Ready</text>
        <text x="${rx + 255}" y="${ry + 458}" fill="#10B981" font-family="DejaVu Sans Mono" font-size="11">[OK] FFmpeg MP4 Ready</text>
      `;

    case 'generator':
      return `
        ${frameHeader('AI Campaign Brief & Modular Regen', 'SINGLE-ELEMENT')}
        <rect x="${rx + 26}" y="${ry + 66}" width="234" height="408" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 40}" y="${ry + 90}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Left Brief Form</text>
        <text x="${rx + 40}" y="${ry + 114}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">• 6 Grocery Objectives</text>
        <text x="${rx + 40}" y="${ry + 134}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">• 12 Design Styles + Fusion</text>
        <text x="${rx + 40}" y="${ry + 154}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">• 4 Source Modes:</text>
        <text x="${rx + 52}" y="${ry + 172}" fill="#FDBA74" font-family="DejaVu Sans Mono" font-size="10">auto / hybrid / catalog / ai</text>
        <text x="${rx + 40}" y="${ry + 194}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">• Hindi | Hinglish | English</text>
        <text x="${rx + 40}" y="${ry + 214}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">• 12 Formats &amp; 5 Sizes</text>
        <text x="${rx + 40}" y="${ry + 234}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">• IG / FB / WA / Google Biz</text>
        <text x="${rx + 40}" y="${ry + 254}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">• Verified Offer + Area + Tone</text>
        <rect x="${rx + 40}" y="${ry + 272}" width="206" height="122" rx="8" fill="#171B24" stroke="#10B981" stroke-opacity="0.4"/>
        <text x="${rx + 52}" y="${ry + 294}" fill="#10B981" font-family="DejaVu Sans" font-size="11" font-weight="bold">Verified In-Stock SKUs</text>
        <text x="${rx + 52}" y="${ry + 314}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">[x] Basmati Rice ₹145</text>
        <text x="${rx + 52}" y="${ry + 334}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">[x] Chakki Atta ₹225</text>
        <text x="${rx + 52}" y="${ry + 356}" fill="#64748B" font-family="DejaVu Sans" font-size="10">Out-of-stock hidden automatically</text>
        <text x="${rx + 52}" y="${ry + 376}" fill="#64748B" font-family="DejaVu Sans" font-size="10">(Skipped in Pure AI mode)</text>
        <rect x="${rx + 40}" y="${ry + 412}" width="206" height="42" rx="8" fill="${ac}"/>
        <text x="${rx + 143}" y="${ry + 438}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="12" font-weight="bold">Generate Campaign &amp; Poster</text>

        <rect x="${rx + 274}" y="${ry + 66}" width="236" height="408" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 288}" y="${ry + 90}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Generated Output</text>
        ${['Headline', 'Caption', 'Call to Action', 'Hashtags', 'Clean Image Prompt', 'Reel Script + VO']
          .map((f, i) => {
            const fy = ry + 108 + i * 44;
            return `
              <rect x="${rx + 288}" y="${fy}" width="208" height="36" rx="7" fill="#171B24" stroke="rgba(255,255,255,0.1)"/>
              <text x="${rx + 298}" y="${fy + 22}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">${f}</text>
              <text x="${rx + 486}" y="${fy + 22}" text-anchor="end" fill="#F97316" font-family="DejaVu Sans" font-size="10" font-weight="bold">Regen</text>
            `;
          })
          .join('')}
        <rect x="${rx + 288}" y="${ry + 378}" width="208" height="36" rx="7" fill="#1E293B"/>
        <text x="${rx + 392}" y="${ry + 400}" text-anchor="middle" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">A/B Alternatives -&gt; 1-Click Swap</text>
        <rect x="${rx + 288}" y="${ry + 422}" width="100" height="34" rx="7" fill="#F97316"/>
        <text x="${rx + 338}" y="${ry + 443}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11" font-weight="bold">Poster Studio</text>
        <rect x="${rx + 396}" y="${ry + 422}" width="100" height="34" rx="7" fill="#10B981"/>
        <text x="${rx + 446}" y="${ry + 443}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11" font-weight="bold">Send Review</text>
      `;

    case 'poster-styles': {
      const styles = [
        '01 Minimalism',
        '02 Maximalism',
        '03 Surrealism',
        '04 Swiss Design',
        '05 Editorial',
        '06 Pixel Art',
        '07 Clay Style',
        '08 Pop Art',
        '09 Retro Design',
        '10 Vector Art',
        '11 Handwritten',
        '12 Victorian',
      ];
      return `
        ${frameHeader('12 Universal Design Styles & Fusion', '12 STYLES')}
        <text x="${rx + 26}" y="${ry + 72}" fill="#94A3B8" font-family="DejaVu Sans" font-size="12" font-weight="bold">UNIVERSAL DESIGN CONSTITUTION (01–12)</text>
        ${styles
          .map((st, idx) => {
            const col = idx % 3;
            const row = Math.floor(idx / 3);
            const sx = rx + 26 + col * 165;
            const sy = ry + 86 + row * 48;
            return `
              <rect x="${sx}" y="${sy}" width="154" height="38" rx="8" fill="#0E1117" stroke="${idx === 0 || idx === 7 ? ac : 'rgba(255,255,255,0.14)'}"/>
              <text x="${sx + 12}" y="${sy + 23}" fill="#F1F5F9" font-family="DejaVu Sans" font-size="11" font-weight="bold">${st}</text>
            `;
          })
          .join('')}

        <rect x="${rx + 26}" y="${ry + 286}" width="234" height="90" rx="10" fill="#0E1117" stroke="#8B5CF6" stroke-opacity="0.6"/>
        <text x="${rx + 40}" y="${ry + 310}" fill="#DDD6FE" font-family="DejaVu Sans" font-size="12" font-weight="bold">Style Fusion &amp; Explore</text>
        <text x="${rx + 40}" y="${ry + 332}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">• Primary + 2nd + 3rd blend</text>
        <text x="${rx + 40}" y="${ry + 350}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">• Explore Styles: 4-up preview</text>
        <text x="${rx + 40}" y="${ry + 368}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">• 3 Variations toggle switch</text>

        <rect x="${rx + 274}" y="${ry + 286}" width="236" height="90" rx="10" fill="#0E1117" stroke="#10B981" stroke-opacity="0.6"/>
        <text x="${rx + 288}" y="${ry + 310}" fill="#A7F3D0" font-family="DejaVu Sans" font-size="12" font-weight="bold">Cost &amp; Presets Engine</text>
        <text x="${rx + 288}" y="${ry + 332}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">• ₹0 Design Engine default</text>
        <text x="${rx + 288}" y="${ry + 350}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">• Paid AI Backdrop (Cached ₹0)</text>
        <text x="${rx + 288}" y="${ry + 368}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">• Save/Apply Brand Presets</text>

        <rect x="${rx + 26}" y="${ry + 388}" width="484" height="84" rx="10" fill="#451A03" stroke="#F59E0B" stroke-opacity="0.6"/>
        <text x="${rx + 42}" y="${ry + 412}" fill="#FDE68A" font-family="DejaVu Sans" font-size="12" font-weight="bold">Paid Image Consent Modal Guard</text>
        <text x="${rx + 42}" y="${ry + 433}" fill="#FCD34D" font-family="DejaVu Sans" font-size="11">Always displays exact model &amp; estimated ₹ cost (~₹1.56)</text>
        <text x="${rx + 42}" y="${ry + 452}" fill="#FCD34D" font-family="DejaVu Sans" font-size="11">before calling OpenRouter Qwen, DashScope, or Gemini Image.</text>
      `;
    }

    case 'poster-canvas':
      return `
        ${frameHeader('3-Column Poster Canvas, QC & Exports', '24-STEP UNDO')}
        <rect x="${rx + 22}" y="${ry + 62}" width="154" height="412" rx="9" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 32}" y="${ry + 84}" fill="#F97316" font-family="DejaVu Sans" font-size="11" font-weight="bold">LEFT PANEL</text>
        <text x="${rx + 32}" y="${ry + 106}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Headline / Subhead</text>
        <text x="${rx + 32}" y="${ry + 124}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Body / Offer / Price</text>
        <text x="${rx + 32}" y="${ry + 142}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• CTA &amp; Badge Inputs</text>
        <text x="${rx + 32}" y="${ry + 168}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• 3 Color Pickers</text>
        <text x="${rx + 32}" y="${ry + 186}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• 11 Fonts (Hindi/EN)</text>
        <text x="${rx + 32}" y="${ry + 204}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Rec: Auto Font Hint</text>
        <text x="${rx + 32}" y="${ry + 228}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• 4 Product Frames</text>
        <text x="${rx + 32}" y="${ry + 246}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• 3D Podium / Logo</text>
        <text x="${rx + 32}" y="${ry + 264}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Blend White BG</text>
        <text x="${rx + 32}" y="${ry + 288}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Up to 3 SKUs / Upload</text>
        <text x="${rx + 32}" y="${ry + 306}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• AI Backdrop Prompt</text>

        <rect x="${rx + 186}" y="${ry + 62}" width="174" height="412" rx="9" fill="#0B0D12" stroke="${ac}" stroke-opacity="0.7"/>
        <text x="${rx + 273}" y="${ry + 84}" text-anchor="middle" fill="#94A3B8" font-family="DejaVu Sans Mono" font-size="10">1080x1080 | Desktop/Mobile</text>
        <rect x="${rx + 202}" y="${ry + 98}" width="142" height="172" rx="8" fill="#1F2430" stroke="#F97316"/>
        <text x="${rx + 273}" y="${ry + 132}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="12" font-weight="bold">DRAGGABLE</text>
        <text x="${rx + 273}" y="${ry + 150}" text-anchor="middle" fill="#FDBA74" font-family="DejaVu Sans" font-size="11">LAYERS + SLIDES</text>
        <rect x="${rx + 224}" y="${ry + 174}" width="98" height="48" rx="6" fill="#F97316" fill-opacity="0.22" stroke="#F97316"/>
        <text x="${rx + 273}" y="${ry + 202}" text-anchor="middle" fill="#FFF7ED" font-family="DejaVu Sans" font-size="10">Product Podium</text>
        <text x="${rx + 273}" y="${ry + 296}" text-anchor="middle" fill="#10B981" font-family="DejaVu Sans" font-size="11" font-weight="bold">10-Point Quality Check</text>
        <text x="${rx + 273}" y="${ry + 314}" text-anchor="middle" fill="#94A3B8" font-family="DejaVu Sans" font-size="10">Auto-Repairs Overlap &amp; Contrast</text>
        <rect x="${rx + 200}" y="${ry + 334}" width="146" height="124" rx="7" fill="#141821" stroke="rgba(255,255,255,0.1)"/>
        <text x="${rx + 273}" y="${ry + 356}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11" font-weight="bold">5 Export Formats</text>
        <text x="${rx + 273}" y="${ry + 378}" text-anchor="middle" fill="#CBD5E1" font-family="DejaVu Sans Mono" font-size="10">High-Res PNG</text>
        <text x="${rx + 273}" y="${ry + 396}" text-anchor="middle" fill="#CBD5E1" font-family="DejaVu Sans Mono" font-size="10">JPG HQ (94%)</text>
        <text x="${rx + 273}" y="${ry + 414}" text-anchor="middle" fill="#FDBA74" font-family="DejaVu Sans Mono" font-size="10">JPG &lt;500KB (WhatsApp)</text>
        <text x="${rx + 273}" y="${ry + 432}" text-anchor="middle" fill="#38BDF8" font-family="DejaVu Sans Mono" font-size="10">Project JSON Export/Import</text>

        <rect x="${rx + 370}" y="${ry + 62}" width="144" height="412" rx="9" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 382}" y="${ry + 84}" fill="#F97316" font-family="DejaVu Sans" font-size="11" font-weight="bold">INSPECTOR</text>
        <text x="${rx + 382}" y="${ry + 110}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Select Layer Pills</text>
        <text x="${rx + 382}" y="${ry + 132}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Visible Checkbox</text>
        <text x="${rx + 382}" y="${ry + 154}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• X Pos (0–85%)</text>
        <text x="${rx + 382}" y="${ry + 176}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Y Pos (0–90%)</text>
        <text x="${rx + 382}" y="${ry + 198}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Width (15–94%)</text>
        <text x="${rx + 382}" y="${ry + 220}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="10">• Font (12–64px)</text>
        <text x="${rx + 382}" y="${ry + 258}" fill="#10B981" font-family="DejaVu Sans" font-size="11" font-weight="bold">REVISIONS</text>
        <text x="${rx + 382}" y="${ry + 280}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="10">• Save Revision</text>
        <text x="${rx + 382}" y="${ry + 300}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="10">• 1-Click Restore</text>
        <text x="${rx + 382}" y="${ry + 340}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="10">Shortcuts:</text>
        <text x="${rx + 382}" y="${ry + 360}" fill="#FDBA74" font-family="DejaVu Sans Mono" font-size="10">Ctrl+Z Undo</text>
        <text x="${rx + 382}" y="${ry + 378}" fill="#FDBA74" font-family="DejaVu Sans Mono" font-size="10">Ctrl+Y Redo</text>
      `;

    case 'reel-studio':
      return `
        ${frameHeader('FFmpeg 30 FPS Reel Pipeline & Gemini TTS', '9:16 H.264')}
        <rect x="${rx + 26}" y="${ry + 64}" width="308" height="410" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 40}" y="${ry + 88}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="12" font-weight="bold">Storyboard + Audio Mixing Studio</text>
        <text x="${rx + 40}" y="${ry + 112}" fill="#F472B6" font-family="DejaVu Sans Mono" font-size="10">15s/18s/20s/24s | 1080x1920 | Kore/Puck/Zephyr</text>
        <rect x="${rx + 40}" y="${ry + 124}" width="280" height="62" rx="8" fill="#171B24" stroke="#EC4899" stroke-opacity="0.5"/>
        <text x="${rx + 52}" y="${ry + 145}" fill="#FBCFE8" font-family="DejaVu Sans" font-size="11" font-weight="bold">Gemini 3.8 TTS + Music Ducking</text>
        <text x="${rx + 52}" y="${ry + 165}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="10">24kHz WAV + Custom Audio + Transition SFX</text>
        ${['Scene 1 · Hook (2.5s) · Zoom Burst', 'Scene 2 · Showcase (+2 SKUs) · 3D Podium', 'Scene 3 · Convenience · Parallax Pan', 'Scene 4 · 3s Brand End Card · Radial']
          .map((sc, idx) => {
            const sy = ry + 198 + idx * 46;
            return `
              <rect x="${rx + 40}" y="${sy}" width="280" height="38" rx="7" fill="#141821" stroke="rgba(255,255,255,0.1)"/>
              <text x="${rx + 52}" y="${sy + 23}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">${sc}</text>
            `;
          })
          .join('')}
        <text x="${rx + 40}" y="${ry + 406}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">Per-scene: Particles, 8 Transitions, Badge,</text>
        <text x="${rx + 40}" y="${ry + 424}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">Timed Subtitle, Supabase Photo &amp; AI Backdrop.</text>
        <rect x="${rx + 40}" y="${ry + 436}" width="280" height="28" rx="6" fill="#EC4899"/>
        <text x="${rx + 180}" y="${ry + 455}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11" font-weight="bold">Render 30 FPS H.264 + AAC MP4 (₹0)</text>

        <rect x="${rx + 348}" y="${ry + 64}" width="166" height="410" rx="22" fill="#050608" stroke="#475569" stroke-width="3"/>
        <rect x="${rx + 360}" y="${ry + 86}" width="142" height="260" rx="10" fill="#1E1B4B"/>
        <text x="${rx + 431}" y="${ry + 124}" text-anchor="middle" fill="#F97316" font-family="DejaVu Sans" font-size="12" font-weight="bold">9:16 STAGE</text>
        <rect x="${rx + 382}" y="${ry + 148}" width="98" height="90" rx="10" fill="#312E81" stroke="#F472B6"/>
        <text x="${rx + 431}" y="${ry + 196}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11">Animated SKU</text>
        <rect x="${rx + 370}" y="${ry + 298}" width="122" height="32" rx="6" fill="#000000" fill-opacity="0.7"/>
        <text x="${rx + 431}" y="${ry + 318}" text-anchor="middle" fill="#FDE047" font-family="DejaVu Sans" font-size="10">Timed Subtitles</text>
        <rect x="${rx + 362}" y="${ry + 362}" width="138" height="32" rx="7" fill="#10B981"/>
        <text x="${rx + 431}" y="${ry + 382}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11" font-weight="bold">Download MP4</text>
        <rect x="${rx + 362}" y="${ry + 404}" width="138" height="28" rx="7" fill="#1E293B"/>
        <text x="${rx + 431}" y="${ry + 422}" text-anchor="middle" fill="#CBD5E1" font-family="DejaVu Sans" font-size="10">Approve + Copy URL</text>
      `;

    case 'gallery-calendar':
      return `
        ${frameHeader('Creative Gallery & Drag-and-Drop IST Calendar', 'ASIA/KOLKATA')}
        <rect x="${rx + 26}" y="${ry + 64}" width="486" height="162" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 42}" y="${ry + 88}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Creative Gallery Filters &amp; Exports</text>
        <text x="${rx + 42}" y="${ry + 110}" fill="#38BDF8" font-family="DejaVu Sans Mono" font-size="10">Search | 12 Styles Filter | 5 Dimensions Filter</text>
        ${['Poster Card 1', 'Poster Card 2', 'Reel MP4 Card']
          .map((t, i) => {
            const cx = rx + 42 + i * 154;
            return `
              <rect x="${cx}" y="${ry + 124}" width="142" height="86" rx="8" fill="#171B24" stroke="rgba(255,255,255,0.1)"/>
              <text x="${cx + 12}" y="${ry + 148}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11" font-weight="bold">${t}</text>
              <text x="${cx + 12}" y="${ry + 168}" fill="#94A3B8" font-family="DejaVu Sans" font-size="10">${i < 2 ? 'Edit | PNG | JSON' : 'Play Inline | MP4'}</text>
              <text x="${cx + 12}" y="${ry + 190}" fill="#F97316" font-family="DejaVu Sans" font-size="10">Linked Campaign</text>
            `;
          })
          .join('')}

        <rect x="${rx + 26}" y="${ry + 240}" width="486" height="236" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 42}" y="${ry + 266}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Content Calendar (Month 28d / Week 7d / Day 1d)</text>
        <text x="${rx + 42}" y="${ry + 286}" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">Filter IG / FB / WhatsApp · Quick Schedule (datetime-local) · Duplicate</text>
        ${['Mon', 'Tue', 'Wed', 'Thu']
          .map((d, i) => {
            const dx = rx + 42 + i * 116;
            return `
              <rect x="${dx}" y="${ry + 302}" width="106" height="156" rx="8" fill="#141821" stroke="${i === 2 ? '#0EA5E9' : 'rgba(255,255,255,0.1)'}" stroke-dasharray="${i === 2 ? '4 2' : 'none'}"/>
              <text x="${dx + 10}" y="${ry + 324}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11" font-weight="bold">${d}</text>
              ${
                i === 0 || i === 2
                  ? `<rect x="${dx + 8}" y="${ry + 338}" width="90" height="58" rx="6" fill="#0EA5E9" fill-opacity="0.18" stroke="#0EA5E9"/><text x="${dx + 14}" y="${ry + 360}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="10" font-weight="bold">${i === 0 ? 'Atta Post' : 'Drop Here!'}</text><text x="${dx + 14}" y="${ry + 378}" fill="#7DD3FC" font-family="DejaVu Sans Mono" font-size="9">10:30 AM IST</text>`
                  : `<text x="${dx + 12}" y="${ry + 370}" fill="#475569" font-family="DejaVu Sans" font-size="10">Drop card</text>`
              }
            `;
          })
          .join('')}
      `;

    case 'approvals':
      return `
        ${frameHeader('11 States & Hash-Locked Approval Center', 'INTEGRITY GUARD')}
        <rect x="${rx + 26}" y="${ry + 64}" width="486" height="96" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 42}" y="${ry + 88}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="12" font-weight="bold">11 Campaign Lifecycle States:</text>
        <text x="${rx + 42}" y="${ry + 112}" fill="#94A3B8" font-family="DejaVu Sans Mono" font-size="10">DRAFT -&gt; GENERATED -&gt; IN_REVIEW -&gt; APPROVED -&gt; SCHEDULED -&gt; PUBLISHING</text>
        <text x="${rx + 42}" y="${ry + 132}" fill="#22C55E" font-family="DejaVu Sans Mono" font-size="10">-&gt; PUBLISHED | CHANGES_REQUESTED | REJECTED | FAILED | CANCELLED</text>

        <rect x="${rx + 26}" y="${ry + 174}" width="242" height="174" rx="10" fill="#0E1117" stroke="#22C55E" stroke-opacity="0.6"/>
        <text x="${rx + 40}" y="${ry + 200}" fill="#86EFAC" font-family="DejaVu Sans" font-size="12" font-weight="bold">Pre-Approval Integrity</text>
        <text x="${rx + 40}" y="${ry + 226}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">[PASS] Stock Qty &gt; 0 Check</text>
        <text x="${rx + 40}" y="${ry + 248}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">[PASS] Live Price == Snapshot</text>
        <text x="${rx + 40}" y="${ry + 270}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">[PASS] Linked Poster Verified</text>
        <text x="${rx + 40}" y="${ry + 296}" fill="#FDBA74" font-family="DejaVu Sans Mono" font-size="10">v:7f91a2c3 (Hash Match Lock)</text>
        <text x="${rx + 40}" y="${ry + 320}" fill="#FCA5A5" font-family="DejaVu Sans" font-size="10">Any edit invalidates approval!</text>

        <rect x="${rx + 282}" y="${ry + 174}" width="230" height="174" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 296}" y="${ry + 200}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="12" font-weight="bold">Reviewer Actions</text>
        <rect x="${rx + 296}" y="${ry + 216}" width="202" height="32" rx="7" fill="#22C55E"/>
        <text x="${rx + 397}" y="${ry + 236}" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="11" font-weight="bold">Approve Exact Version</text>
        <rect x="${rx + 296}" y="${ry + 256}" width="96" height="30" rx="7" fill="#F59E0B" fill-opacity="0.2" stroke="#F59E0B"/>
        <text x="${rx + 344}" y="${ry + 275}" text-anchor="middle" fill="#FDE68A" font-family="DejaVu Sans" font-size="10" font-weight="bold">Req Changes</text>
        <rect x="${rx + 402}" y="${ry + 256}" width="96" height="30" rx="7" fill="#EF4444" fill-opacity="0.2" stroke="#EF4444"/>
        <text x="${rx + 450}" y="${ry + 275}" text-anchor="middle" fill="#FCA5A5" font-family="DejaVu Sans" font-size="10" font-weight="bold">Reject</text>
        <text x="${rx + 296}" y="${ry + 314}" fill="#94A3B8" font-family="DejaVu Sans" font-size="10">Requires Reviewer Notes +</text>
        <text x="${rx + 296}" y="${ry + 330}" fill="#94A3B8" font-family="DejaVu Sans" font-size="10">Direct IST Scheduling</text>

        <rect x="${rx + 26}" y="${ry + 362}" width="486" height="114" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 42}" y="${ry + 386}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="12" font-weight="bold">Immutable Audit &amp; Version History</text>
        <text x="${rx + 42}" y="${ry + 412}" fill="#CBD5E1" font-family="DejaVu Sans Mono" font-size="10">10:15 AM | SUBMITTED | Rajesh (editor) | v:7f91a2c3</text>
        <text x="${rx + 42}" y="${ry + 434}" fill="#22C55E" font-family="DejaVu Sans Mono" font-size="10">10:18 AM | APPROVED  | Owner (owner)   | v:7f91a2c3 [LOCKED]</text>
        <text x="${rx + 42}" y="${ry + 456}" fill="#94A3B8" font-family="DejaVu Sans" font-size="10">Revision conflict (409) protects against stale edits</text>
      `;

    case 'publish-analytics':
      return `
        ${frameHeader('Idempotent Publishing & Telemetry Rigor', 'ZERO GUESSING')}
        <rect x="${rx + 26}" y="${ry + 64}" width="486" height="180" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 42}" y="${ry + 90}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Publishing Center (Approved Hash Match Only)</text>
        <text x="${rx + 42}" y="${ry + 114}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">1. Meta Graph API v21.0 (Facebook Page + IG Business)</text>
        <text x="${rx + 42}" y="${ry + 136}" fill="#FDBA74" font-family="DejaVu Sans Mono" font-size="10">   idempotencyKey: pub_camp01_7f91a2c3 (No Double Posts!)</text>
        <text x="${rx + 42}" y="${ry + 162}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">2. Manual Pack: Copy WhatsApp Status Caption (with /go/:slug)</text>
        <text x="${rx + 42}" y="${ry + 184}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">   + 1-Click Download High-Res PNG Pack</text>
        <rect x="${rx + 42}" y="${ry + 198}" width="454" height="32" rx="6" fill="#171B24"/>
        <text x="${rx + 54}" y="${ry + 219}" fill="#10B981" font-family="DejaVu Sans Mono" font-size="10">Job Log: PUBLISHED | platformPostId | Retries | lastError</text>

        <rect x="${rx + 26}" y="${ry + 258}" width="486" height="218" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 42}" y="${ry + 284}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Marketing Analytics Data Classification</text>
        ${[
          { tag: 'MEASURED', desc: 'Real /go/:slug server HTTP redirects', c: '#10B981', y: ry + 300 },
          { tag: 'ATTRIBUTED', desc: 'Verified checkout orders matching balaji_ref', c: '#38BDF8', y: ry + 338 },
          { tag: 'ESTIMATED', desc: 'Model AI cost per order vs ₹1500 monthly cap', c: '#F59E0B', y: ry + 376 },
          { tag: 'UNAVAILABLE', desc: 'Meta Reach/Impressions until Meta OAuth active', c: '#64748B', y: ry + 414 },
        ]
          .map(
            (r) => `
          <rect x="${rx + 42}" y="${r.y}" width="102" height="26" rx="5" fill="${r.c}" fill-opacity="0.18" stroke="${r.c}"/>
          <text x="${rx + 93}" y="${r.y + 17}" text-anchor="middle" fill="${r.c}" font-family="DejaVu Sans Mono" font-size="10" font-weight="bold">${r.tag}</text>
          <text x="${rx + 156}" y="${r.y + 17}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">${r.desc}</text>
        `
          )
          .join('')}
        <text x="${rx + 42}" y="${ry + 462}" fill="#F97316" font-family="DejaVu Sans" font-size="11" font-weight="bold">+ Download CSV Report &amp; Record Order Attribution Form</text>
      `;

    case 'catalog-integrations':
      return `
        ${frameHeader('Live Supabase Catalog & OAuth Compliance', '2-WAY SYNC')}
        <rect x="${rx + 26}" y="${ry + 64}" width="486" height="190" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 42}" y="${ry + 88}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Product Catalog (Hindi / English Search + Bulk Select)</text>
        <text x="${rx + 42}" y="${ry + 110}" fill="#38BDF8" font-family="DejaVu Sans Mono" font-size="10">Sync Supabase | Fetch Images | Quick Add SKU | Pagination (12/pg)</text>
        <rect x="${rx + 42}" y="${ry + 124}" width="454" height="38" rx="7" fill="#171B24"/>
        <text x="${rx + 54}" y="${ry + 148}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">[x] Toor Dal 1kg · ₹158 · Stock 24</text>
        <text x="${rx + 324}" y="${ry + 148}" fill="#10B981" font-family="DejaVu Sans" font-size="10">Photo | Toggle Stock</text>
        <rect x="${rx + 42}" y="${ry + 170}" width="454" height="38" rx="7" fill="#171B24" stroke="#EF4444" stroke-opacity="0.5"/>
        <text x="${rx + 54}" y="${ry + 194}" fill="#FCA5A5" font-family="DejaVu Sans" font-size="11">[!] Marked Out of Stock -&gt; Auto-blocks unsafe campaigns!</text>
        <text x="${rx + 42}" y="${ry + 234}" fill="#F97316" font-family="DejaVu Sans" font-size="11" font-weight="bold">Select multiple SKUs -&gt; Click &quot;Create Campaign (N)&quot;</text>

        <rect x="${rx + 26}" y="${ry + 268}" width="486" height="208" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 42}" y="${ry + 294}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Store Integrations Hub</text>
        <text x="${rx + 42}" y="${ry + 320}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">1. Supabase: URL, Anon Key, Table/Bucket Map, Non-Destructive</text>
        <text x="${rx + 42}" y="${ry + 338}" fill="#94A3B8" font-family="DejaVu Sans Mono" font-size="10">   SQL Modal (001_base.sql + 002_universal_qwen.sql)</text>
        <text x="${rx + 42}" y="${ry + 366}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">2. Meta OAuth v21.0: Connect FB Page &amp; IG Professional</text>
        <text x="${rx + 42}" y="${ry + 394}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">3. WhatsApp Policy Guard: Explicit Opt-In Consent Ledger</text>
        <text x="${rx + 42}" y="${ry + 414}" fill="#10B981" font-family="DejaVu Sans Mono" font-size="10">   +91 98*** **123 | Paid Messaging OFF by default</text>
        <text x="${rx + 42}" y="${ry + 448}" fill="#94A3B8" font-family="DejaVu Sans" font-size="10">Supabase Service Role Key stays strictly server-side in Secrets</text>
      `;

    case 'automations-settings':
      return `
        ${frameHeader('n8n HMAC Automations & AI Budget Caps', '₹1500 GUARD')}
        <rect x="${rx + 26}" y="${ry + 64}" width="486" height="172" rx="10" fill="#0E1117" stroke="rgba(255,255,255,0.12)"/>
        <text x="${rx + 42}" y="${ry + 88}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">6 n8n Automation Workflows (Webhook Contract)</text>
        <text x="${rx + 42}" y="${ry + 112}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">A. Daily Planning   B. Scheduling    C. Scheduled Publish</text>
        <text x="${rx + 42}" y="${ry + 132}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">D. Analytics Sync   E. Weekly Report F. Failed Recovery</text>
        <rect x="${rx + 42}" y="${ry + 148}" width="454" height="44" rx="7" fill="#171B24"/>
        <text x="${rx + 54}" y="${ry + 168}" fill="#FDBA74" font-family="DejaVu Sans Mono" font-size="10">Headers: X-Idempotency-Key + X-Balaji-Signature (HMAC)</text>
        <text x="${rx + 54}" y="${ry + 184}" fill="#94A3B8" font-family="DejaVu Sans" font-size="10">Secret stored server-side in N8N_WEBHOOK_SECRET</text>
        <text x="${rx + 42}" y="${ry + 216}" fill="#10B981" font-family="DejaVu Sans" font-size="11">Each workflow has 1-Click &quot;Test Trigger&quot; verification</text>

        <rect x="${rx + 26}" y="${ry + 250}" width="486" height="226" rx="10" fill="#0E1117" stroke="${ac}" stroke-opacity="0.7"/>
        <text x="${rx + 42}" y="${ry + 276}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="13" font-weight="bold">Brand Settings, OpenRouter Qwen &amp; Guardrails</text>
        <text x="${rx + 42}" y="${ry + 302}" fill="#FDBA74" font-family="DejaVu Sans Mono" font-size="10">OpenRouter Key Priority: OPENROUTER_NEW_API_KEY -&gt; OPENROUTER_API_KEY</text>
        <text x="${rx + 42}" y="${ry + 324}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">• Qwen 2.1/3 Image selector + Test Conn + Reset + Test Image</text>
        <text x="${rx + 42}" y="${ry + 346}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">• Gemini Text/Backup + DashScope Direct Fallback (Intl / CN)</text>
        <text x="${rx + 42}" y="${ry + 368}" fill="#CBD5E1" font-family="DejaVu Sans" font-size="11">• Caps: ₹1500/mo | 40 Imgs/day | Max 3/req | 2 Retries | 80% Warn</text>
        <rect x="${rx + 42}" y="${ry + 388}" width="454" height="68" rx="8" fill="#171B24" stroke="#10B981" stroke-opacity="0.4"/>
        <text x="${rx + 54}" y="${ry + 410}" fill="#10B981" font-family="DejaVu Sans" font-size="11" font-weight="bold">4 Safety Checkboxes:</text>
        <text x="${rx + 54}" y="${ry + 430}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">[x] Require Owner Approval   [ ] Paid Image Gen (OFF default)</text>
        <text x="${rx + 54}" y="${ry + 446}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="11">[ ] Paid Video Gen (OFF)     [ ] Paid WhatsApp Msg (OFF)</text>
      `;
  }
}

function buildChapterSlideSvg(ch: WalkthroughChapterSpec, totalChapters: number): string {
  const ac = ch.accentHex;
  const titleLines = wrapLines(ch.title, 28);

  // Timeline progress bar segments at bottom
  const barX = 48;
  const barY = 636;
  const barW = 1184;
  const segGap = 6;
  const segW = (barW - segGap * (totalChapters - 1)) / totalChapters;
  const segments = Array.from({ length: totalChapters }, (_, i) => {
    const sx = barX + i * (segW + segGap);
    const active = i + 1 === ch.number;
    const past = i + 1 < ch.number;
    const fill = active ? ac : past ? '#10B981' : '#1E2533';
    return `<rect x="${sx.toFixed(1)}" y="${barY}" width="${segW.toFixed(1)}" height="8" rx="4" fill="${fill}"/>`;
  }).join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720" viewBox="0 0 1280 720">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#0B0D12"/>
      <stop offset="55%" stop-color="#11151E"/>
      <stop offset="100%" stop-color="#171923"/>
    </linearGradient>
    <radialGradient id="glow" cx="0.82" cy="0.25" r="0.55">
      <stop offset="0%" stop-color="${ac}" stop-opacity="0.18"/>
      <stop offset="100%" stop-color="${ac}" stop-opacity="0"/>
    </radialGradient>
  </defs>

  <rect width="1280" height="720" fill="url(#bg)"/>
  <rect width="1280" height="720" fill="url(#glow)"/>

  <!-- Header Strip -->
  <rect x="48" y="34" width="32" height="32" rx="8" fill="#F97316"/>
  <text x="64" y="56" text-anchor="middle" fill="#FFFFFF" font-family="DejaVu Sans" font-size="18" font-weight="bold">B</text>
  <text x="92" y="48" fill="#FFFFFF" font-family="DejaVu Sans" font-size="15" font-weight="bold">Balaji AI Marketing Studio</text>
  <text x="92" y="65" fill="#94A3B8" font-family="DejaVu Sans" font-size="11">Complete Video Walkthrough · Every Feature &amp; Detail</text>

  <rect x="460" y="36" width="390" height="28" rx="7" fill="#171C26" stroke="rgba(255,255,255,0.12)"/>
  <text x="474" y="54" fill="${ac}" font-family="DejaVu Sans Mono" font-size="11" font-weight="bold">${escapeXml(ch.navPath)}</text>

  <rect x="1080" y="35" width="152" height="30" rx="8" fill="${ac}" fill-opacity="0.18" stroke="${ac}"/>
  <text x="1156" y="54" text-anchor="middle" fill="#FFF7ED" font-family="DejaVu Sans Mono" font-size="12" font-weight="bold">CHAPTER ${String(ch.number).padStart(2, '0')} / ${totalChapters}</text>

  <line x1="48" y1="84" x2="1232" y2="84" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>

  <!-- Left Column: Title, Tagline, Steps, Tiny Details -->
  ${titleLines
    .slice(0, 2)
    .map(
      (line, idx) =>
        `<text x="48" y="${132 + idx * 42}" fill="#FFFFFF" font-family="DejaVu Sans" font-size="33" font-weight="bold">${escapeXml(line)}</text>`
    )
    .join('')}
  <text x="48" y="${132 + titleLines.slice(0, 2).length * 42 - 12}" fill="${ac}" font-family="DejaVu Sans" font-size="15" font-weight="bold">${escapeXml(ch.tagline)}</text>

  <!-- Step Cards -->
  <rect x="48" y="232" width="598" height="172" rx="14" fill="#141821" stroke="rgba(255,255,255,0.1)"/>
  <text x="68" y="258" fill="#94A3B8" font-family="DejaVu Sans Mono" font-size="11" font-weight="bold">HOW IT WORKS (STEP-BY-STEP)</text>
  ${ch.steps
    .map((st, idx) => {
      const sy = 286 + idx * 38;
      return `
        <circle cx="76" cy="${sy - 4}" r="4" fill="${ac}"/>
        <text x="90" y="${sy}" fill="#F1F5F9" font-family="DejaVu Sans" font-size="14">${escapeXml(st)}</text>
      `;
    })
    .join('')}

  <!-- Tiny Details Box -->
  <rect x="48" y="420" width="598" height="176" rx="14" fill="#121A24" stroke="${ac}" stroke-opacity="0.45"/>
  <text x="68" y="446" fill="${ac}" font-family="DejaVu Sans Mono" font-size="11" font-weight="bold">TINY DETAILS, GUARDS &amp; HIDDEN CONTROLS</text>
  ${ch.tinyDetails
    .map((dt, idx) => {
      const dy = 476 + idx * 38;
      return `
        <rect x="68" y="${dy - 12}" width="16" height="16" rx="4" fill="${ac}" fill-opacity="0.22"/>
        <text x="76" y="${dy}" text-anchor="middle" fill="${ac}" font-family="DejaVu Sans Mono" font-size="11" font-weight="bold">!</text>
        <text x="94" y="${dy}" fill="#E2E8F0" font-family="DejaVu Sans" font-size="13">${escapeXml(dt)}</text>
      `;
    })
    .join('')}

  <!-- Right Column UI Blueprint -->
  ${buildDiagramSvg(ch)}

  <!-- Bottom Timeline Progress Bar -->
  ${segments}
  <text x="48" y="672" fill="#CBD5E1" font-family="DejaVu Sans" font-size="12" font-weight="bold">Now Explaining: Ch ${ch.number} — ${escapeXml(ch.title)}</text>
  <text x="1232" y="672" text-anchor="end" fill="#64748B" font-family="DejaVu Sans Mono" font-size="11">Balaji Provision Store · Asia/Kolkata (IST)</text>
</svg>`;
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function ensureWavBuffer(rawBuf: Buffer, mimeType?: string): Buffer {
  if (rawBuf.length >= 12 && rawBuf.subarray(0, 4).toString('ascii') === 'RIFF') {
    return rawBuf;
  }
  // Gemini 2.5 TTS returns raw 24kHz 16-bit mono PCM (audio/L16) without RIFF header
  const rateMatch = mimeType?.match(/rate=(\d+)/i);
  const sampleRate = rateMatch ? Number(rateMatch[1]) : 24000;
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + rawBuf.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // AudioFormat PCM = 1
  header.writeUInt16LE(1, 22); // Mono = 1
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28); // ByteRate = sampleRate * 1 * 16/8
  header.writeUInt16LE(2, 32); // BlockAlign
  header.writeUInt16LE(16, 34); // BitsPerSample
  header.write('data', 36);
  header.writeUInt32LE(rawBuf.length, 40);
  return Buffer.concat([header, rawBuf]);
}

async function probeAudioDuration(filePath: string): Promise<number> {
  const { stdout } = await execFileAsync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'csv=p=0',
    filePath,
  ]);
  const dur = Number.parseFloat(stdout.trim());
  return Number.isFinite(dur) && dur > 0 ? dur : 10;
}

async function generateChapterAudioWav(
  ai: GoogleGenAI | null,
  narration: string,
  wavOutPath: string
): Promise<{ durationSec: number; ttsUsed: boolean }> {
  const ttsModels = ['gemini-3.8-flash-lite-tts', 'gemini-2.5-flash-preview-tts'];
  if (ai) {
    for (const modelName of ttsModels) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [
            {
              role: 'user',
              parts: [{ text: narration.slice(0, 740) }],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
            },
          },
        });

        const part = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
        const base64Audio = part?.data;
        if (base64Audio) {
          const rawBuf = Buffer.from(base64Audio, 'base64');
          if (rawBuf.length > 64) {
            const wavBuffer = ensureWavBuffer(rawBuf, part?.mimeType);
            const rawPath = wavOutPath.replace('.wav', '-raw.wav');
            fs.writeFileSync(rawPath, wavBuffer);
            await execFileAsync('ffmpeg', [
              '-y',
              '-i',
              rawPath,
              '-af',
              'aformat=sample_rates=44100:channel_layouts=stereo,adelay=350|350,apad=pad_dur=0.55',
              wavOutPath,
            ]);
            fs.rmSync(rawPath, { force: true });
            const dur = await probeAudioDuration(wavOutPath);
            return {
              durationSec: Number(dur.toFixed(2)),
              ttsUsed: true,
            };
          }
        }
      } catch (err) {
        console.warn(`[walkthrough] ${modelName} unavailable, trying next:`, err instanceof Error ? err.message : err);
      }
    }
  }

  // Built-in FFmpeg libflite offline neural/formant speech synthesis (guaranteed spoken narration!)
  const txtPath = wavOutPath.replace('.wav', '-speech.txt');
  const rawFlitePath = wavOutPath.replace('.wav', '-flite.wav');
  const cleanText = narration
    .replace(/₹/g, 'rupees ')
    .replace(/:/g, ' ')
    .replace(/\//g, ' slash ');
  fs.writeFileSync(txtPath, cleanText, 'utf-8');
  try {
    await execFileAsync('ffmpeg', [
      '-y',
      '-f',
      'lavfi',
      '-i',
      `flite=textfile=${txtPath.replace(/:/g, '\\:')}:voice=slt`,
      '-af',
      'highpass=f=90,lowpass=f=6800,aformat=sample_rates=44100:channel_layouts=stereo,adelay=350|350,apad=pad_dur=0.55',
      rawFlitePath,
    ]);
    fs.renameSync(rawFlitePath, wavOutPath);
    const dur = await probeAudioDuration(wavOutPath);
    return { durationSec: Number(dur.toFixed(2)), ttsUsed: false };
  } finally {
    fs.rmSync(txtPath, { force: true });
  }
}

export function getWalkthroughManifest(): WalkthroughManifest | null {
  if (!fs.existsSync(WALKTHROUGH_MP4_PATH) || !fs.existsSync(WALKTHROUGH_MANIFEST_PATH)) {
    return null;
  }
  try {
    return JSON.parse(fs.readFileSync(WALKTHROUGH_MANIFEST_PATH, 'utf-8')) as WalkthroughManifest;
  } catch {
    return null;
  }
}

let inFlightGeneration: Promise<WalkthroughManifest> | null = null;

export async function generateCompleteWalkthroughVideo(forceRebuild = false): Promise<WalkthroughManifest> {
  if (!forceRebuild) {
    const existing = getWalkthroughManifest();
    if (existing && fs.existsSync(WALKTHROUGH_MP4_PATH)) {
      return existing;
    }
  }
  if (inFlightGeneration) {
    return inFlightGeneration;
  }

  inFlightGeneration = (async () => {
    if (!fs.existsSync(ASSETS_DIR)) {
      fs.mkdirSync(ASSETS_DIR, { recursive: true });
    }

    const workDir = path.join(ASSETS_DIR, `work-walkthrough-${Date.now()}`);
    fs.mkdirSync(workDir, { recursive: true });

    try {
      const ai = getGeminiClient();
      const chapterManifests: WalkthroughChapterManifest[] = [];
      const segmentPaths: string[] = [];
      let cursorSec = 0;

      for (let i = 0; i < WALKTHROUGH_CHAPTERS.length; i++) {
        const ch = WALKTHROUGH_CHAPTERS[i];
        const svgPath = path.join(workDir, `ch-${i + 1}.svg`);
        const pngPath = path.join(workDir, `ch-${i + 1}.png`);
        const wavPath = path.join(workDir, `ch-${i + 1}.wav`);
        const segMp4Path = path.join(workDir, `seg-${i + 1}.mp4`);

        // 1. Write crisp 1280x720 SVG slide and rasterize to PNG via FFmpeg librsvg
        fs.writeFileSync(svgPath, buildChapterSlideSvg(ch, WALKTHROUGH_CHAPTERS.length), 'utf-8');
        await execFileAsync('ffmpeg', ['-y', '-i', svgPath, pngPath]);

        // 2. Generate exact narrated WAV chapter audio using Gemini TTS
        const { durationSec, ttsUsed } = await generateChapterAudioWav(ai, ch.narration, wavPath);
        const fadeOutStart = Math.max(0.5, Number((durationSec - 0.25).toFixed(2)));

        // 3. Encode chapter clip locked cleanly to exact WAV length with smooth fade in/out
        await execFileAsync('ffmpeg', [
          '-y',
          '-loop',
          '1',
          '-i',
          pngPath,
          '-i',
          wavPath,
          '-t',
          durationSec.toFixed(2),
          '-vf',
          `fps=24,format=yuv420p,fade=t=in:st=0:d=0.25,fade=t=out:st=${fadeOutStart}:d=0.25`,
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '21',
          '-c:a',
          'aac',
          '-b:a',
          '160k',
          '-ar',
          '44100',
          '-ac',
          '2',
          '-shortest',
          segMp4Path,
        ]);

        segmentPaths.push(segMp4Path);
        const startSec = Number(cursorSec.toFixed(2));
        const endSec = Number((cursorSec + durationSec).toFixed(2));
        cursorSec = endSec;

        chapterManifests.push({
          ...ch,
          startSec,
          endSec,
          durationSec,
          ttsUsed,
        });

        // Tiny breather so TTS API stays comfortable across 12 calls
        if (ai && i < WALKTHROUGH_CHAPTERS.length - 1) {
          await new Promise((r) => setTimeout(r, 250));
        }
      }

      const totalDur = Number(cursorSec.toFixed(2));

      // 4. Concatenate all chapter MP4 segments losslessly with concat demuxer
      const concatListPath = path.join(workDir, 'concat.txt');
      fs.writeFileSync(
        concatListPath,
        segmentPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'),
        'utf-8'
      );

      const rawCombinedPath = path.join(workDir, 'combined.mp4');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        concatListPath,
        '-c',
        'copy',
        rawCombinedPath,
      ]);

      // 5. Generate subtle warm ambient chord bed & mix quietly beneath voiceover with sidechain ducking
      const ambientPath = path.join(workDir, 'ambient.wav');
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'lavfi',
        '-i',
        `aevalsrc='0.025*sin(2*PI*220*t)+0.018*sin(2*PI*277.18*t)+0.015*sin(2*PI*329.63*t)':s=44100:d=${totalDur.toFixed(2)}`,
        '-af',
        `lowpass=f=650,afade=t=in:st=0:d=1.5,afade=t=out:st=${Math.max(1, totalDur - 2).toFixed(2)}:d=2`,
        ambientPath,
      ]);

      const tmpFinalMp4 = path.join(workDir, 'final.mp4');
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        rawCombinedPath,
        '-i',
        ambientPath,
        '-filter_complex',
        '[0:a]volume=1.18,asplit=2[vo_sc][vo_mix];[1:a]aformat=sample_rates=44100:channel_layouts=stereo[amb];[amb][vo_sc]sidechaincompress=threshold=0.02:ratio=5:attack=40:release=350[ducked];[ducked][vo_mix]amix=inputs=2:duration=first:normalize=0[aout]',
        '-map',
        '0:v',
        '-map',
        '[aout]',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        tmpFinalMp4,
      ]);

      fs.copyFileSync(tmpFinalMp4, WALKTHROUGH_MP4_PATH);
      const stat = fs.statSync(WALKTHROUGH_MP4_PATH);

      const manifest: WalkthroughManifest = {
        generatedAt: new Date().toISOString(),
        totalDurationSec: totalDur,
        fileSizeBytes: stat.size,
        resolution: '1280x720',
        chapters: chapterManifests,
      };
      fs.writeFileSync(WALKTHROUGH_MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf-8');
      return manifest;
    } finally {
      try {
        fs.rmSync(workDir, { recursive: true, force: true });
      } catch {
        // ignore cleanup error
      }
    }
  })();

  try {
    return await inFlightGeneration;
  } finally {
    inFlightGeneration = null;
  }
}
