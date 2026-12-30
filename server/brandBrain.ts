import type { BrandBrain, BrandSettings, StudioDatabase } from './types.ts';

/** Placeholder contact details that shipped with the template. They belong to nobody we can vouch for. */
const SAMPLE_VALUES = new Set([
  '+91 98290 45120',
  'Shop 14, Main Market Road, Shastri Nagar',
  'https://order.balajiprovision.in',
  'https://play.google.com/store/apps/details?id=in.balajiprovision.customer',
]);

export function createDefaultBrain(brand: BrandSettings): BrandBrain {
  const areas = brand.serviceableAreas.join(', ');
  return {
    about: brand.businessDescription,
    audience: areas ? `Families, homemakers, students and working people living in ${areas}` : 'Local families',
    tone: 'Warm, honest and neighbourly, like a trusted local shopkeeper. Simple everyday words.',
    language: 'Hinglish',
    sellingPoints: areas ? [`Grocery delivered to homes in ${areas}`] : [],
    appFeatures: ['Order groceries from the Balaji app'],
    offers: [],
    always: ['Name the store: Balaji Provision Store'],
    never: ['Do not speak badly of other shops', 'Do not promise a delivery time'],
    hashtags: ['#BalajiProvisionStore', ...brand.serviceableAreas.slice(0, 2).map((a) => `#${a.replace(/\s+/g, '')}`)],
    preferences: [],
    contactsConfirmed: false,
    updatedAt: '',
  };
}

export function getBrain(db: StudioDatabase): BrandBrain {
  db.brandBrain ??= createDefaultBrain(db.brandSettings);
  return db.brandBrain;
}

function usable(value: string | undefined, confirmed: boolean): string {
  const v = (value || '').trim();
  return v && (confirmed || !SAMPLE_VALUES.has(v)) ? v : '';
}

/** Contact details that are safe to print. Unconfirmed template samples come back empty. */
export function getPublicContact(db: StudioDatabase) {
  const { brandSettings: b } = db;
  const ok = getBrain(db).contactsConfirmed;
  return {
    phone: usable(b.whatsappNumber, ok),
    address: usable(b.storeAddress, ok),
    orderUrl: usable(b.customerOrderingUrl, ok),
    appUrl: usable(b.androidAppUrl, ok),
  };
}

/** True when text that would be published still carries a sample phone number, address or link. */
export function showsSampleContact(db: StudioDatabase, text: string): boolean {
  if (getBrain(db).contactsConfirmed) return false;
  const digits = text.replace(/\D/g, '');
  return [...SAMPLE_VALUES].some((v) => text.includes(v) || (v.startsWith('+') && digits.includes(v.replace(/\D/g, '').slice(-10))));
}

export function listSampleContacts(db: StudioDatabase): string[] {
  if (getBrain(db).contactsConfirmed) return [];
  const { brandSettings: b } = db;
  return [
    ['WhatsApp number', b.whatsappNumber],
    ['store address', b.storeAddress],
    ['ordering link', b.customerOrderingUrl],
    ['app link', b.androidAppUrl],
  ]
    .filter(([, v]) => SAMPLE_VALUES.has((v || '').trim()))
    .map(([label]) => label);
}

/** The settings handed to the image and video renderers, with unconfirmed contacts removed. */
export function getPrintableBrand(db: StudioDatabase): BrandSettings {
  const c = getPublicContact(db);
  return {
    ...db.brandSettings,
    whatsappNumber: c.phone,
    storeAddress: c.address,
    customerOrderingUrl: c.orderUrl,
    androidAppUrl: c.appUrl,
  };
}

const bullets = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join('\n') : '- (none given)');

export function describeBrand(db: StudioDatabase): string {
  const brain = getBrain(db);
  const { brandSettings: b } = db;
  return `# The business
Name: ${b.storeName}
What it is: ${brain.about}
Areas served: ${b.serviceableAreas.join(', ') || 'not given'}
Who we talk to: ${brain.audience}
How we sound: ${brain.tone}

# Facts you may state
${bullets([...brain.sellingPoints, ...brain.appFeatures])}

# Offers the owner has confirmed
${bullets(brain.offers)}

# Always
${bullets(brain.always)}

# Never
${bullets(brain.never)}

# What the owner has taught us so far (follow these)
${bullets(brain.preferences.map((p) => p.text))}

# House hashtags
${brain.hashtags.join(' ') || '(none)'}`;
}
