import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { isOpenRouterApiKeyConfigured } from './openrouterProvider.ts';
import type {
  AuditEntry,
  CampaignRecord,
  PosterDesign,
  PosterElement,
  ProductItem,
  ReelProject,
  StudioDatabase,
  TrackingLink,
} from './types.ts';

const DATA_DIR = path.resolve(process.cwd(), '.studio-data');
const DB_FILE = path.join(DATA_DIR, 'balaji-studio-db.json');
const DB_BACKUP_FILE = `${DB_FILE}.bak`;
const BACKUP_EVERY_MS = 10 * 60_000;
let lastBackupAt = 0;
let triedBackup = false;

export function computeVersionHash(payload: unknown): string {
  const json = JSON.stringify(payload);
  return crypto.createHash('sha256').update(json).digest('hex').slice(0, 16);
}

/** Everything visible on a poster. Moving a box or changing a colour is a new version too. */
export function posterFingerprint(p: PosterDesign): string {
  return computeVersionHash([
    p.headline, p.subheadline, p.bodyText, p.offerLabel, p.priceText, p.ctaText, p.deliveryBadge, p.storePhone, p.productImages, p.templateId,
    p.artDirection, p.styleFusion, p.size, p.backgroundImageUrl, p.backgroundColor, p.secondaryColor, p.accentColor, p.textColor, p.gradientCss,
    p.fontFamily, p.showLogo, p.showPodium, p.productFrameMode, p.knockoutWhiteBg, p.elements,
  ]);
}

export function buildPosterElements(templateId: string): PosterElement[] {
  const isFestival = templateId === 'festival-shopping';
  return [
    {
      id: 'el-logo',
      type: 'logo',
      label: 'Balaji Provision Store Logo',
      x: 6,
      y: 5,
      width: 48,
      height: 10,
      visible: true,
    },
    {
      id: 'el-delivery',
      type: 'delivery',
      label: 'Delivery Badge',
      x: 60,
      y: 5,
      width: 34,
      height: 8,
      visible: true,
    },
    {
      id: 'el-headline',
      type: 'headline',
      label: 'Main Headline',
      x: 7,
      y: 17,
      width: 86,
      height: 18,
      fontSize: 42,
      color: isFestival ? '#7C2D12' : '#FFFFFF',
      align: 'left',
      visible: true,
    },
    {
      id: 'el-subheadline',
      type: 'subheadline',
      label: 'Subheadline',
      x: 7,
      y: 35,
      width: 80,
      height: 9,
      fontSize: 20,
      color: isFestival ? '#9A3412' : '#FDE68A',
      align: 'left',
      visible: true,
    },
    {
      id: 'el-offer',
      type: 'offer',
      label: 'Verified Offer Tag',
      x: 7,
      y: 45,
      width: 42,
      height: 9,
      fontSize: 18,
      bgColor: '#F97316',
      color: '#FFFFFF',
      visible: true,
    },
    {
      id: 'el-podium',
      type: 'podium',
      label: 'Orange Podium',
      x: 12,
      y: 72,
      width: 76,
      height: 14,
      bgColor: '#F97316',
      visible: true,
    },
    {
      id: 'el-product',
      type: 'product',
      label: 'Product Showcase',
      x: 24,
      y: 52,
      width: 52,
      height: 30,
      visible: true,
    },
    {
      id: 'el-price',
      type: 'price',
      label: 'Verified Price Label',
      x: 64,
      y: 55,
      width: 28,
      height: 13,
      fontSize: 24,
      bgColor: '#101114',
      color: '#FFB347',
      visible: true,
    },
    {
      id: 'el-body',
      type: 'body',
      label: 'Body Details',
      x: 7,
      y: 83,
      width: 56,
      height: 10,
      fontSize: 15,
      color: isFestival ? '#1F2937' : '#F8FAFC',
      visible: true,
    },
    {
      id: 'el-cta',
      type: 'cta',
      label: 'Order CTA Button',
      x: 64,
      y: 84,
      width: 30,
      height: 9,
      fontSize: 16,
      bgColor: '#F97316',
      color: '#FFFFFF',
      visible: true,
    },
  ];
}

const DEFAULT_PRODUCTS: ProductItem[] = [
  {
    id: 'prod-basmati-5kg',
    sku: 'BAL-RICE-001',
    name: 'Royal Classic Basmati Rice 5kg',
    nameHindi: 'रॉयल बासमती चावल 5 किग्रा',
    category: 'Rice & Grains',
    price: 495,
    mrp: 580,
    unit: '5 kg Pack',
    stockQty: 42,
    inStock: true,
    active: true,
    offerEligible: true,
    offerText: 'Save ₹85 on 5kg Family Pack',
    imageUrl: '/src/assets/images/product_basmati_rice_1794829352590.jpg',
    syncedFromSupabase: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prod-mustard-oil-1l',
    sku: 'BAL-OIL-004',
    name: 'Kachi Ghani Mustard Oil 1L',
    nameHindi: 'कच्ची घानी सरसों तेल 1 लीटर',
    category: 'Cooking Oils',
    price: 168,
    mrp: 195,
    unit: '1 L Bottle',
    stockQty: 65,
    inStock: true,
    active: true,
    offerEligible: true,
    offerText: 'Flat ₹27 Off This Week',
    imageUrl: '/src/assets/images/product_mustard_oil_1794829352704.jpg',
    syncedFromSupabase: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prod-fresh-basket',
    sku: 'BAL-VEG-012',
    name: 'Daily Fresh Sabzi Combo Basket',
    nameHindi: 'ताज़ा सब्ज़ी कॉम्बो बास्केट',
    category: 'Fresh Produce',
    price: 149,
    mrp: 185,
    unit: '2.5 kg Combo',
    stockQty: 28,
    inStock: true,
    active: true,
    offerEligible: true,
    offerText: 'Morning Farm-Fresh Delivery',
    imageUrl: '/src/assets/images/product_fresh_produce_1794829353500.jpg',
    syncedFromSupabase: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prod-chakki-atta-10kg',
    sku: 'BAL-ATTA-002',
    name: 'MP Sharbati Chakki Atta 10kg',
    nameHindi: 'शरबती चक्की आटा 10 किग्रा',
    category: 'Atta & Flours',
    price: 425,
    mrp: 470,
    unit: '10 kg Bag',
    stockQty: 31,
    inStock: true,
    active: true,
    offerEligible: true,
    offerText: 'Free Doorstep Delivery',
    imageUrl: '/src/assets/images/product_atta_flour_1794829353861.jpg',
    syncedFromSupabase: false,
    updatedAt: new Date().toISOString(),
  },
  {
    id: 'prod-toor-dal-1kg',
    sku: 'BAL-DAL-007',
    name: 'Unpolished Arhar Toor Dal 1kg',
    nameHindi: 'बिना पॉलिश अरहर तूर दाल 1 किग्रा',
    category: 'Pulses & Dals',
    price: 174,
    mrp: 198,
    unit: '1 kg Pack',
    stockQty: 0,
    inStock: false,
    active: true,
    offerEligible: false,
    offerText: 'Currently Out of Stock',
    imageUrl: '/src/assets/images/product_basmati_rice_1794829352590.jpg',
    syncedFromSupabase: false,
    updatedAt: new Date().toISOString(),
  },
];

function createDefaultDatabase(): StudioDatabase {
  const now = new Date();
  const plusDays = (days: number, hourIst = 10) => {
    const d = new Date(now.getTime() + days * 86400_000);
    d.setUTCHours(hourIst - 5, 30, 0, 0);
    return d.toISOString();
  };

  const samplePoster1: PosterDesign = {
    id: 'poster-demo-1',
    campaignId: 'camp-demo-1',
    title: 'Home Delivery 30-Min Express (Demo)',
    templateId: 'home-delivery',
    size: '1080x1080',
    backgroundColor: '#101114',
    secondaryColor: '#1F2937',
    accentColor: '#F97316',
    textColor: '#FFFFFF',
    fontFamily: 'Plus Jakarta Sans',
    headline: 'घर बैठे मंगाएं ताज़ा राशन — सिर्फ 30 मिनट में!',
    subheadline: 'Balaji Provision Store · Shastri Nagar & Nearby',
    bodyText: 'ताज़ा सब्ज़ियां, चक्की आटा, बासमती चावल और रोज़मर्रा का सामान सीधे आपके दरवाज़े पर।',
    offerLabel: 'FREE DELIVERY ABOVE ₹299',
    priceText: '₹149 से शुरू',
    ctaText: 'Order on App',
    deliveryBadge: '30-MIN DELIVERY',
    storePhone: '+91 98290 45120',
    showPodium: true,
    showLogo: true,
    productImages: [
      {
        productId: 'prod-fresh-basket',
        name: 'Daily Fresh Sabzi Combo Basket',
        imageUrl: '/src/assets/images/product_fresh_produce_1794829353500.jpg',
        price: 149,
        unit: '2.5 kg Combo',
      },
    ],
    elements: buildPosterElements('home-delivery'),
    versionHash: 'demo-hash-001',
    isPublishedAsset: false,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const samplePoster2: PosterDesign = {
    id: 'poster-demo-2',
    campaignId: 'camp-demo-2',
    title: 'Festive Kitchen Essentials (Demo)',
    templateId: 'festival-shopping',
    size: '1080x1350',
    backgroundColor: '#FFF7ED',
    secondaryColor: '#FFEDD5',
    accentColor: '#F97316',
    textColor: '#7C2D12',
    fontFamily: 'Noto Sans Devanagari',
    backgroundImageUrl: '/src/assets/images/poster_bg_festival_1794829354709.jpg',
    headline: 'त्योहारों की पूरी तैयारी, बालाजी के संग!',
    subheadline: 'शुद्ध सरसों तेल, बासमती चावल और देसी मसाले',
    bodyText: 'ऑर्डर करें Balaji Customer App या WhatsApp पर और पाएं तेज़ होम डिलीवरी।',
    offerLabel: 'SAVE ₹85 ON 5KG PACK',
    priceText: '₹495 / 5kg',
    ctaText: 'Order Now',
    deliveryBadge: 'SAME-DAY DELIVERY',
    storePhone: '+91 98290 45120',
    showPodium: true,
    showLogo: true,
    productImages: [
      {
        productId: 'prod-basmati-5kg',
        name: 'Royal Classic Basmati Rice 5kg',
        imageUrl: '/src/assets/images/product_basmati_rice_1794829352590.jpg',
        price: 495,
        unit: '5 kg Pack',
      },
    ],
    elements: buildPosterElements('festival-shopping'),
    versionHash: 'demo-hash-002',
    isPublishedAsset: false,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const sampleCampaign1: CampaignRecord = {
    id: 'camp-demo-1',
    title: '30-Min Hyperlocal Home Delivery Drive (Sample)',
    objective: 'Home delivery awareness',
    platform: 'instagram',
    targetPlatforms: ['instagram', 'facebook', 'whatsapp'],
    targetAudience: 'Nearby families & homemakers within 3 km',
    language: 'Hinglish',
    tone: 'Warm, trustworthy, neighborhood friendly',
    deliveryArea: 'Shastri Nagar, Vidyadhar Nagar & Sector 4',
    style: 'Quick-commerce clean bold',
    format: 'Instagram feed post',
    productIds: ['prod-fresh-basket', 'prod-chakki-atta-10kg'],
    productPriceSnapshot: { 'prod-fresh-basket': 149, 'prod-chakki-atta-10kg': 425 },
    verifiedOffer: 'Free delivery on orders above ₹299',
    generatedContent: {
      headline: 'घर बैठे मंगाएं ताज़ा राशन — सिर्फ 30 मिनट में!',
      caption:
        'Aaj ki sabzi aur mahine ka rashan ab bina bheed ke seedhe ghar par! Balaji Provision Store se order karein taaza sabziyan, Chakki Atta aur daily kirana — 30 minute superfast home delivery ke saath.',
      hashtags: ['#BalajiProvisionStore', '#JaipurGrocery', '#HomeDelivery', '#TaazaSabzi', '#KiranaOnline'],
      callToAction: 'Balaji App ya WhatsApp par abhi order karein!',
      creativeDescription: 'Dark slate quick-commerce poster with vibrant orange podium highlighting the fresh vegetable basket.',
      visualLayoutRecommendation: 'Top store wordmark, bold Devanagari headline, orange podium centerpiece, verified price badge.',
      imageGenerationPrompt: 'Clean warm Indian kitchen countertop with fresh vegetables, soft morning sunlight, space at top for text.',
      suggestedSchedule: 'Today 6:30 PM IST (evening grocery planning window)',
      alternatives: [
        {
          versionName: 'Family Value Angle',
          headline: 'सुबह की ताज़ा सब्ज़ी और पूरा राशन अब 30 मिनट में घर पर',
          caption: 'Har roz taza saman, sahi daam aur bharosemand service — Balaji Provision Store ke saath.',
          callToAction: 'Order Today',
        },
      ],
    },
    posterId: 'poster-demo-1',
    state: 'SCHEDULED',
    versionHash: 'demo-hash-001',
    approvedVersionHash: 'demo-hash-001',
    approvedBy: 'Store Owner (Demo)',
    approvedAt: now.toISOString(),
    scheduledAtUtc: plusDays(1, 18),
    timezone: 'Asia/Kolkata',
    trackingSlug: 'balaji-delivery-30m',
    isDemo: true,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    auditTrail: [
      {
        id: 'aud-demo-1',
        timestamp: now.toISOString(),
        actor: 'Store Owner (Demo)',
        role: 'owner',
        action: 'APPROVED_AND_SCHEDULED',
        details: 'Sample demo campaign pre-approved for UI exploration.',
        versionHash: 'demo-hash-001',
      },
    ],
  };

  const sampleCampaign2: CampaignRecord = {
    id: 'camp-demo-2',
    title: 'Weekend Rice & Mustard Oil Saver (Sample)',
    objective: 'Weekend special offers',
    platform: 'facebook',
    targetPlatforms: ['facebook', 'instagram'],
    targetAudience: 'Local households stocking monthly staples',
    language: 'Hindi',
    tone: 'Festive & value-focused',
    deliveryArea: 'All serviceable wards (5 km radius)',
    style: 'Warm festive retail',
    format: 'Festival promotion',
    productIds: ['prod-basmati-5kg', 'prod-mustard-oil-1l'],
    productPriceSnapshot: { 'prod-basmati-5kg': 495, 'prod-mustard-oil-1l': 168 },
    verifiedOffer: 'Save ₹85 on 5kg Basmati Rice',
    generatedContent: {
      headline: 'त्योहारों की पूरी तैयारी, बालाजी के संग!',
      caption:
        'इस वीकेंड अपने किचन का स्टॉक भरें शुद्ध सरसों तेल और रॉयल बासमती चावल के साथ। असली क्वालिटी, सही दाम और फ्री होम डिलीवरी!',
      hashtags: ['#BalajiProvision', '#WeekendOffer', '#BasmatiRice', '#KachiGhani'],
      callToAction: 'अभी ऐप खोलें और ऑर्डर बुक करें',
      creativeDescription: 'Warm marigold festive backdrop with saffron typography and orange podium.',
      visualLayoutRecommendation: 'Portrait 4:5 layout with marigold top framing and centered product hero.',
      imageGenerationPrompt: 'Marigold flower garland border on warm cream plaster wall, soft diya glow.',
      suggestedSchedule: 'Saturday 10:00 AM IST',
      alternatives: [],
    },
    posterId: 'poster-demo-2',
    state: 'IN_REVIEW',
    versionHash: 'demo-hash-002',
    scheduledAtUtc: plusDays(2, 10),
    timezone: 'Asia/Kolkata',
    trackingSlug: 'balaji-weekend-rice',
    isDemo: true,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    auditTrail: [
      {
        id: 'aud-demo-2',
        timestamp: now.toISOString(),
        actor: 'Studio Generator',
        role: 'editor',
        action: 'SUBMITTED_FOR_REVIEW',
        details: 'Sample campaign awaiting owner review in Demo Mode.',
        versionHash: 'demo-hash-002',
      },
    ],
  };

  const sampleReel: ReelProject = {
    id: 'reel-demo-1',
    campaignId: 'camp-demo-1',
    title: '30-Minute Kitchen Express Reel (9:16)',
    language: 'Hinglish',
    aspectRatio: '9:16',
    resolution: '1080x1920',
    audioTrackName: 'Warm Upbeat Acoustic (Royalty-Free Chime)',
    includeEndCard: true,
    endCardHeadline: 'Balaji Provision Store',
    endCardCta: 'Order via App · Free Delivery ₹299+',
    scenes: [
      {
        id: 'sc-1',
        order: 1,
        title: 'Hook: Empty Kitchen Fridge?',
        overlayText: 'Subah ki sabzi khatam ho gayi?',
        subText: 'No worries — Balaji Express Delivery hai na!',
        durationSec: 3,
        transition: 'fade',
        bgColor: '#101114',
        accentColor: '#F97316',
        mediaUrl: '/src/assets/images/product_fresh_produce_1794829353500.jpg',
        productId: 'prod-fresh-basket',
      },
      {
        id: 'sc-2',
        order: 2,
        title: 'Daily Staples Spotlight',
        overlayText: 'Royal Basmati 5kg · ₹495',
        subText: 'Save ₹85 · Pure Aged Grains',
        durationSec: 4,
        transition: 'slide',
        bgColor: '#1E293B',
        accentColor: '#FFB347',
        mediaUrl: '/src/assets/images/product_basmati_rice_1794829352590.jpg',
        productId: 'prod-basmati-5kg',
      },
      {
        id: 'sc-3',
        order: 3,
        title: 'Chakki Atta & Mustard Oil',
        overlayText: 'Fresh Atta ₹425 · Mustard Oil ₹168',
        subText: '100% Genuine Kirana Essentials',
        durationSec: 4,
        transition: 'zoom',
        bgColor: '#7C2D12',
        accentColor: '#F97316',
        mediaUrl: '/src/assets/images/product_atta_flour_1794829353861.jpg',
        productId: 'prod-chakki-atta-10kg',
      },
    ],
    renderStatus: 'DRAFT',
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  const sampleLinks: TrackingLink[] = [
    {
      id: 'trk-demo-1',
      slug: 'balaji-delivery-30m',
      campaignId: 'camp-demo-1',
      platform: 'instagram',
      creativeId: 'poster-demo-1',
      destinationUrl: 'https://order.balajiprovision.in',
      utmSource: 'instagram',
      utmMedium: 'social_post',
      utmCampaign: 'home_delivery_30m',
      clicks: 142,
      verifiedOrders: 19,
      attributedRevenueInr: 11840,
      createdAt: now.toISOString(),
    },
    {
      id: 'trk-demo-2',
      slug: 'balaji-weekend-rice',
      campaignId: 'camp-demo-2',
      platform: 'facebook',
      creativeId: 'poster-demo-2',
      destinationUrl: 'https://order.balajiprovision.in',
      utmSource: 'facebook',
      utmMedium: 'social_post',
      utmCampaign: 'weekend_rice_saver',
      clicks: 68,
      verifiedOrders: 7,
      attributedRevenueInr: 4620,
      createdAt: now.toISOString(),
    },
  ];

  return {
    demoMode: false,
    brandSettings: {
      storeName: 'Balaji Provision Store',
      tagline: 'Fresh Kirana & Home Essentials · 30-Min Local Delivery',
      businessDescription:
        'Hyperlocal neighborhood grocery and provision store serving nearby families, homemakers, students, and working professionals via Android app, PWA, and WhatsApp.',
      logoText: 'BALAJI',
      primaryColor: '#F97316',
      secondaryColor: '#FFB347',
      darkBgColor: '#101114',
      lightBgColor: '#F8FAFC',
      serviceableAreas: ['Shastri Nagar', 'Vidyadhar Nagar', 'Sector 4', 'Subhash Colony'],
      customerOrderingUrl: 'https://order.balajiprovision.in',
      androidAppUrl: 'https://play.google.com/store/apps/details?id=in.balajiprovision.customer',
      whatsappNumber: '+91 98290 45120',
      storeAddress: 'Shop 14, Main Market Road, Shastri Nagar',
      timezone: 'Asia/Kolkata',
      textModel: 'gemini-4-hydrogen',
      imageModel: 'gemini-3.1-flash-lite-image',
      preferredImageProvider: 'auto',
      openRouterModel: 'qwen/qwen-image-2.1-turbo',
      openRouterVideoModel: 'x-ai/grok-imagine-video-1.5-lite',
      openRouterPricePerImageUsd: 0.0184,
      qwenModel: 'qwen-image-2.1-turbo',
      dashscopeRegion: 'intl',
      dashscopeCustomBaseUrl: '',
      qwenPricePerImageUsd: 0.0184,
      usdToInrRate: 85,
      defaultImageSourceMode: 'auto',
      generationQuality: 'cost-saving',
      maxDailyJobs: 40,
      dailyBudgetInr: 250,
      monthlyBudgetInr: 1500,
      maxCostPerAdInr: 50,
      maxCostPerSceneInr: 15,
      maxImagesPerGeneration: 1,
      maxApiRetries: 0,
      maxPaidRetries: 0,
      allowAutoPremiumEscalation: false,
      allowAutoMultiVariation: false,
      costWarningThresholdPct: 80,
      publishingFrequency: '4 posts/week',
      requireOwnerApproval: true,
      enablePaidImageGen: false,
      enablePaidVideoGen: false,
      enablePaidWhatsAppMessaging: false,
      setupCompleted: false,
    },
    supabaseConfig: {
      url: process.env.SUPABASE_URL || '',
      anonKey: process.env.SUPABASE_ANON_KEY || '',
      hasServiceRoleKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY),
      productTable: 'products',
      idColumn: 'id',
      nameColumn: 'name',
      nameHindiColumn: 'name_hi',
      categoryColumn: 'category',
      priceColumn: 'selling_price',
      mrpColumn: 'mrp',
      unitColumn: 'unit',
      stockColumn: 'stock_qty',
      activeColumn: 'is_active',
      imageColumn: 'image_url',
      productImagesBucket: 'products',
      productImagesFolder: '',
      ordersTable: 'orders',
      deliveryZonesTable: 'delivery_zones',
      connectionStatus: process.env.SUPABASE_URL ? 'CONNECTED' : 'NOT_CONFIGURED',
    },
    metaIntegration: {
      connected: false,
      scopes: [],
    },
    n8nIntegration: {
      configured: Boolean(process.env.N8N_WEBHOOK_BASE_URL),
      webhookBaseUrl: process.env.N8N_WEBHOOK_BASE_URL || '',
      hasSecret: Boolean(process.env.N8N_WEBHOOK_SECRET),
      workflows: [
        {
          key: 'daily_planning',
          name: 'A. Daily Content Planning',
          description: 'Scheduled trigger fetches verified catalog items, drafts captions & posters, and requests owner review.',
          enabled: true,
          lastStatus: process.env.N8N_WEBHOOK_BASE_URL ? 'IDLE' : 'NOT_CONFIGURED',
        },
        {
          key: 'approved_scheduling',
          name: 'B. Approved Campaign Scheduling',
          description: 'Detects newly approved campaigns, verifies version hash, and registers scheduled publishing jobs.',
          enabled: true,
          lastStatus: process.env.N8N_WEBHOOK_BASE_URL ? 'IDLE' : 'NOT_CONFIGURED',
        },
        {
          key: 'scheduled_publishing',
          name: 'C. Scheduled Publishing',
          description: 'Rechecks stock/prices at scheduled time, verifies exact-version approval, and publishes via Meta Graph API.',
          enabled: true,
          lastStatus: process.env.N8N_WEBHOOK_BASE_URL ? 'IDLE' : 'NOT_CONFIGURED',
        },
        {
          key: 'analytics_sync',
          name: 'D. Analytics Synchronization',
          description: 'Pulls real Meta Insights and Supabase order attributions back into dashboard charts.',
          enabled: true,
          lastStatus: process.env.N8N_WEBHOOK_BASE_URL ? 'IDLE' : 'NOT_CONFIGURED',
        },
        {
          key: 'weekly_report',
          name: 'E. Weekly Performance Report',
          description: 'Aggregates weekly campaign metrics and generates next-week hyperlocal content suggestions.',
          enabled: true,
          lastStatus: process.env.N8N_WEBHOOK_BASE_URL ? 'IDLE' : 'NOT_CONFIGURED',
        },
        {
          key: 'failed_recovery',
          name: 'F. Failed Publishing Recovery',
          description: 'Categorizes Meta API failures, retries transient errors with bounded backoff, and escalates permanent errors.',
          enabled: true,
          lastStatus: process.env.N8N_WEBHOOK_BASE_URL ? 'IDLE' : 'NOT_CONFIGURED',
        },
      ],
    },
    products: DEFAULT_PRODUCTS,
    campaigns: [sampleCampaign1, sampleCampaign2],
    posters: [samplePoster1, samplePoster2],
    reels: [sampleReel],
    stylePresets: [
      {
        id: 'preset-balaji-minimal',
        name: 'Balaji Clean Minimalist',
        primaryStyle: 'minimalism',
        secondaryStyles: [],
        imageSourceMode: 'hybrid',
        preferredProvider: 'auto',
        notes: 'Signature warm cream minimalism for everyday grocery staples.',
        createdAt: now.toISOString(),
      },
      {
        id: 'preset-balaji-festive',
        name: 'Marigold Maximalist Fusion',
        primaryStyle: 'maximalism',
        secondaryStyles: ['victorian-style'],
        imageSourceMode: 'hybrid',
        preferredProvider: 'qwen',
        notes: 'Celebratory layered festival look paired with brass filigree borders.',
        createdAt: now.toISOString(),
      },
    ],
    savedVideoBriefs: [],
    providerStats: {
      openrouter: { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0, lastStatus: 'UNCONFIGURED' },
      qwen: { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0, lastStatus: 'UNCONFIGURED' },
      gemini: { successCount: 0, failureCount: 0, totalEstimatedCostInr: 0, lastStatus: 'UNCONFIGURED' },
    },
    publishingJobs: [],
    trackingLinks: sampleLinks,
    trackingEvents: [],
    aiUsage: [],
    whatsappContacts: [
      {
        id: 'wa-1',
        name: 'Sunita Sharma',
        phoneMasked: '+91 98*** **410',
        area: 'Shastri Nagar',
        optedIn: true,
        consentSource: 'PWA Checkout Opt-In',
        consentedAt: now.toISOString(),
      },
      {
        id: 'wa-2',
        name: 'Rajesh Agarwal',
        phoneMasked: '+91 94*** **289',
        area: 'Vidyadhar Nagar',
        optedIn: true,
        consentSource: 'Android App Settings',
        consentedAt: now.toISOString(),
      },
      {
        id: 'wa-3',
        name: 'Meena Verma',
        phoneMasked: '+91 97*** **801',
        area: 'Sector 4',
        optedIn: false,
        consentSource: 'Opted Out',
        consentedAt: now.toISOString(),
      },
    ],
    auditLogs: [
      {
        id: 'aud-init',
        timestamp: now.toISOString(),
        actor: 'System',
        role: 'system',
        action: 'STUDIO_INITIALIZED',
        details: 'Balaji AI Marketing Studio initialized with local persistent store.',
      },
    ],
    cachedBackgrounds: [],
  };
}

let memoryDb: StudioDatabase | null = null;

export function loadDatabase(): StudioDatabase {
  if (memoryDb) {
    return memoryDb;
  }
  try {
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as StudioDatabase;
      parsed.brandSettings.enablePaidImageGen = parsed.brandSettings.enablePaidImageGen ?? false;
      parsed.brandSettings.preferredImageProvider = parsed.brandSettings.preferredImageProvider ?? 'auto';
      parsed.brandSettings.openRouterModel = parsed.brandSettings.openRouterModel || 'qwen/qwen-image-2.1-turbo';
      parsed.brandSettings.openRouterVideoModel = parsed.brandSettings.openRouterVideoModel || 'x-ai/grok-imagine-video-1.5-lite';
      parsed.brandSettings.openRouterPricePerImageUsd = Number(parsed.brandSettings.openRouterPricePerImageUsd) || 0.0184;
      parsed.brandSettings.qwenModel = parsed.brandSettings.qwenModel || 'qwen-image-2.1-turbo';
      parsed.brandSettings.dashscopeRegion = parsed.brandSettings.dashscopeRegion || 'intl';
      parsed.brandSettings.qwenPricePerImageUsd = Number(parsed.brandSettings.qwenPricePerImageUsd) || 0.0184;
      parsed.brandSettings.usdToInrRate = Number(parsed.brandSettings.usdToInrRate) || 85;
      parsed.brandSettings.defaultImageSourceMode = parsed.brandSettings.defaultImageSourceMode || 'auto';
      parsed.brandSettings.maxImagesPerGeneration = Number(parsed.brandSettings.maxImagesPerGeneration) || 1;
      parsed.brandSettings.dailyBudgetInr = Number(parsed.brandSettings.dailyBudgetInr) || 250;
      parsed.brandSettings.maxCostPerAdInr = Number(parsed.brandSettings.maxCostPerAdInr) || 50;
      parsed.brandSettings.maxCostPerSceneInr = Number(parsed.brandSettings.maxCostPerSceneInr) || 15;
      parsed.brandSettings.maxPaidRetries = parsed.brandSettings.maxPaidRetries ?? 0;
      parsed.brandSettings.maxApiRetries = parsed.brandSettings.maxPaidRetries;
      parsed.brandSettings.allowAutoPremiumEscalation = parsed.brandSettings.allowAutoPremiumEscalation ?? false;
      parsed.brandSettings.allowAutoMultiVariation = parsed.brandSettings.allowAutoMultiVariation ?? false;
      parsed.brandSettings.costWarningThresholdPct = Number(parsed.brandSettings.costWarningThresholdPct) || 80;
      parsed.cachedBackgrounds = parsed.cachedBackgrounds ?? [];
      parsed.stylePresets = parsed.stylePresets ?? [
        {
          id: 'preset-balaji-minimal',
          name: 'Balaji Clean Minimalist',
          primaryStyle: 'minimalism',
          secondaryStyles: [],
          imageSourceMode: 'hybrid',
          preferredProvider: 'auto',
          notes: 'Signature warm cream minimalism for everyday grocery staples.',
          createdAt: new Date().toISOString(),
        },
        {
          id: 'preset-balaji-festive',
          name: 'Marigold Maximalist Fusion',
          primaryStyle: 'maximalism',
          secondaryStyles: ['victorian-style'],
          imageSourceMode: 'hybrid',
          preferredProvider: 'qwen',
          notes: 'Celebratory layered festival look paired with brass filigree borders.',
          createdAt: new Date().toISOString(),
        },
      ];
      parsed.savedVideoBriefs = parsed.savedVideoBriefs ?? [];
      parsed.providerStats = parsed.providerStats ?? {};
      parsed.providerStats.openrouter = parsed.providerStats.openrouter ?? {
        successCount: 0,
        failureCount: 0,
        totalEstimatedCostInr: 0,
        lastStatus: 'UNCONFIGURED',
      };
      if (!isOpenRouterApiKeyConfigured() && parsed.providerStats.openrouter.lastStatus === 'ERROR') {
        parsed.providerStats.openrouter.lastStatus = 'UNCONFIGURED';
        parsed.providerStats.openrouter.lastMessage =
          'No valid sk-or-v1-... OpenRouter key active. Add a new OpenRouter key in OPENROUTER_NEW_API_KEY or OPENROUTER_API_KEY.';
      }
      delete parsed.providerStats.openai;
      parsed.providerStats.qwen = parsed.providerStats.qwen ?? {
        successCount: 0,
        failureCount: 0,
        totalEstimatedCostInr: 0,
        lastStatus: 'UNCONFIGURED',
      };
      parsed.providerStats.gemini = parsed.providerStats.gemini ?? {
        successCount: 0,
        failureCount: 0,
        totalEstimatedCostInr: 0,
        lastStatus: 'UNCONFIGURED',
      };
      memoryDb = parsed;
      return memoryDb;
    }
  } catch (err) {
    // Never fall through to demo data here: the next save would overwrite the real file.
    const kept = `${DB_FILE}.damaged-${Date.now()}`;
    fs.copyFileSync(DB_FILE, kept);
    if (!triedBackup && fs.existsSync(DB_BACKUP_FILE)) {
      console.error(`Studio database is damaged (copy kept at ${kept}). Restoring the last good backup.`, err);
      fs.copyFileSync(DB_BACKUP_FILE, DB_FILE);
      triedBackup = true;
      return loadDatabase();
    }
    throw new Error(
      `The studio database could not be read and no usable backup exists. Nothing was overwritten. ` +
        `Damaged copy: ${kept}. Reason: ${err instanceof Error ? err.message : String(err)}`
    );
  }
  memoryDb = createDefaultDatabase();
  saveDatabase(memoryDb);
  return memoryDb;
}

/** Writes to a temporary file first, so a crash mid-save cannot leave a half-written database. */
export function saveDatabase(db: StudioDatabase): void {
  memoryDb = db;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf-8');
    if (fs.existsSync(DB_FILE) && Date.now() - lastBackupAt > BACKUP_EVERY_MS) {
      fs.copyFileSync(DB_FILE, DB_BACKUP_FILE);
      lastBackupAt = Date.now();
    }
    fs.renameSync(tmp, DB_FILE);
  } catch (err) {
    console.error('Failed to persist studio database:', err);
  }
}

export function appendAuditLog(
  db: StudioDatabase,
  entry: Omit<AuditEntry, 'id' | 'timestamp'>,
  campaign?: CampaignRecord
): AuditEntry {
  const fullEntry: AuditEntry = {
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    ...entry,
  };
  db.auditLogs.unshift(fullEntry);
  if (db.auditLogs.length > 300) {
    db.auditLogs = db.auditLogs.slice(0, 300);
  }
  if (campaign) {
    campaign.auditTrail.unshift(fullEntry);
  }
  return fullEntry;
}

export function verifyCampaignProducts(
  db: StudioDatabase,
  campaign: CampaignRecord
): { ok: boolean; errors: string[]; priceChanged: boolean } {
  const errors: string[] = [];
  let priceChanged = false;

  for (const pid of campaign.productIds) {
    const product = db.products.find((p) => p.id === pid);
    if (!product) {
      errors.push(`Selected product (${pid}) no longer exists in catalog.`);
      continue;
    }
    if (!product.active) {
      errors.push(`Product "${product.name}" is inactive.`);
    }
    if (!product.inStock || product.stockQty <= 0) {
      errors.push(`Product "${product.name}" is out of stock and cannot be promoted.`);
    }
    const snapPrice = campaign.productPriceSnapshot?.[pid];
    if (typeof snapPrice === 'number' && snapPrice !== product.price) {
      priceChanged = true;
      errors.push(
        `Price changed for "${product.name}" (was ₹${snapPrice}, now ₹${product.price}). Re-approval required.`
      );
    }
  }

  return { ok: errors.length === 0, errors, priceChanged };
}

export function recomputeCampaignHash(db: StudioDatabase, campaign: CampaignRecord): string {
  const poster = campaign.posterId ? db.posters.find((p) => p.id === campaign.posterId) : undefined;
  const newHash = computeVersionHash({
    title: campaign.title,
    objective: campaign.objective,
    targetPlatforms: campaign.targetPlatforms,
    productIds: campaign.productIds,
    productPriceSnapshot: campaign.productPriceSnapshot,
    verifiedOffer: campaign.verifiedOffer,
    headline: campaign.generatedContent.headline,
    caption: campaign.generatedContent.caption,
    callToAction: campaign.generatedContent.callToAction,
    hashtags: campaign.generatedContent.hashtags,
    posterHash: poster?.versionHash || '',
    reelId: campaign.reelId || '',
  });
  const changed = campaign.versionHash !== newHash;
  campaign.versionHash = newHash;

  if (
    changed &&
    campaign.approvedVersionHash &&
    campaign.approvedVersionHash !== newHash &&
    (campaign.state === 'APPROVED' || campaign.state === 'SCHEDULED')
  ) {
    campaign.state = 'CHANGES_REQUESTED';
    campaign.approvedVersionHash = undefined;
    campaign.approvedAt = undefined;
    campaign.reviewerNotes = 'Creative, caption, offer, or product details changed after approval. Re-approval required.';
    appendAuditLog(
      db,
      {
        actor: 'Integrity Guard',
        role: 'system',
        action: 'APPROVAL_INVALIDATED',
        details: 'Content modified after approval; version hash mismatch triggered automatic re-review.',
        versionHash: newHash,
      },
      campaign
    );
  }
  return newHash;
}
