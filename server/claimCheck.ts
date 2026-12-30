import type { KitContent, ProductItem } from './types.ts';

/** Every piece of text a customer would see or hear, with a label the owner understands. */
export function collectCopy(content: KitContent): Array<{ where: string; text: string }> {
  return [
    ...content.scenes.flatMap((s, i) => [
      { where: `Scene ${i + 1} screen text`, text: `${s.onScreenText} ${s.subText}` },
      { where: `Scene ${i + 1} subtitle`, text: s.subtitle },
      { where: `Scene ${i + 1} voice`, text: s.spoken },
    ]),
    { where: 'Caption', text: content.caption },
    { where: 'Post', text: `${content.post.headline} ${content.post.subheadline} ${content.post.body} ${content.post.cta}` },
    { where: 'Story', text: `${content.story.headline} ${content.story.body} ${content.story.cta}` },
    { where: 'WhatsApp message', text: content.whatsappMessage },
  ].filter((c) => c.text.trim());
}

const HINDI_DIGITS = '०१२३४५६७८९';
const toAsciiDigits = (t: string) => t.replace(/[०-९]/g, (d) => String(HINDI_DIGITS.indexOf(d)));

const NUM = '(\\d[\\d,]*(?:\\.\\d+)?)';
const CURRENCY_WORD = '(?:रुपये|रुपए|रुपया|रूपये|रु\\.?|rupaye|rupaya|rupay|rupees?|rs\\.?|/-)';
const MONEY_BEFORE = new RegExp(`(?:₹|\\brs\\.?|\\binr|रु\\.?)\\s*${NUM}`, 'gi');
const MONEY_AFTER = new RegExp(`${NUM}\\s*${CURRENCY_WORD}`, 'gi');
const MONEY_IN_WORDS = /(?:सौ|हज़ार|हजार|\bsau|\bhazaa?r)\s+(?:रुपये|रुपए|rupaye|rupees?)/i;

export function findAmounts(raw: string): number[] {
  const text = toAsciiDigits(raw);
  const found = [...text.matchAll(MONEY_BEFORE), ...text.matchAll(MONEY_AFTER)].map((m) => Number(m[1].replace(/,/g, '')));
  return [...new Set(found)];
}

/** Claims that must be backed by something the owner said. */
const CLAIMS: Array<{ label: string; find: RegExp }> = [
  { label: 'a percentage discount', find: /\d+\s*(?:%|percent|प्रतिशत)/gi },
  { label: 'a delivery time', find: /\d+\s*(?:-\s*)?(?:minutes?|mins?|मिनट|hours?|घंटे|ghante|ghanta)/gi },
  { label: '"free"', find: /\bfree\b|\bmuft\b|मुफ़्त|मुफ्त|फ्री|फ़्री/gi },
  { label: 'a guarantee', find: /\bguarantee[ds]?\b|\bgarantee\b|गारंटी|गारण्टी/gi },
  { label: 'a "number one" or "cheapest" claim', find: /\bno\.?\s*1\b|\bnumber\s*(?:one|1)\b|नंबर\s*(?:वन|1)|\bcheapest\b|\bsabse sasta\b|सबसे सस्ता/gi },
];

const normalise = (t: string) => toAsciiDigits(t).toLowerCase().replace(/\s+/g, ' ');

/**
 * Finds prices that are not in the catalogue and promises the owner never made.
 * `approvedText` is everything the owner has confirmed: facts, offers and the idea itself.
 */
export function checkClaims(content: KitContent, products: ProductItem[], approvedText: string): string[] {
  const allowed = new Set<number>(findAmounts(approvedText));
  for (const p of products) {
    [p.price, p.mrp, Math.round((p.mrp - p.price) * 100) / 100, Math.round(p.mrp - p.price)].forEach((n) => allowed.add(n));
  }
  // "Dettol No.1 soap" or "4+1 Free" in a product's own name is not our claim.
  const approved = normalise(`${approvedText} ${products.map((p) => `${p.name} ${p.nameHindi}`).join(' ')}`);
  const problems = new Set<string>();

  for (const { where, text } of collectCopy(content)) {
    for (const amount of findAmounts(text)) {
      if (!allowed.has(amount)) problems.add(`${where}: ₹${amount} is not a price in your catalogue.`);
    }
    if (MONEY_IN_WORDS.test(text)) problems.add(`${where}: a price is written in words, so it cannot be checked. Write it in digits.`);
    for (const claim of CLAIMS) {
      for (const match of text.matchAll(claim.find)) {
        if (!approved.includes(normalise(match[0]))) {
          problems.add(`${where}: "${match[0].trim()}" is ${claim.label} you have not confirmed.`);
        }
      }
    }
  }
  return [...problems];
}
