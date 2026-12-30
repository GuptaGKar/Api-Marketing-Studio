import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Each test file runs in its own empty folder, so your real studio data is never touched. */
export function useTempStudio(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-test-'));
  process.chdir(dir);
  for (const key of ['APP_URL', 'META_APP_ID', 'META_APP_SECRET', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_ACCESS_TOKEN', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY']) delete process.env[key];
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export const content = (over: Record<string, unknown> = {}) => ({
  title: 'Test', hook: 'Atta khatam!', world: 'A small kitchen in the morning',
  scenes: [{
    characterId: 'char-meera', productId: 'p1', onScreenText: 'Atta khatam!', subText: '', subtitle: 'Atta khatam ho gaya!', spoken: 'आटा खत्म हो गया!',
    direction: { action: 'A woman looks into an empty steel container', shot: 'medium', camera: 'locked', emotion: 'surprised', delivery: 'quick' },
  }],
  caption: 'Aashirvaad Atta 10 kg ₹475', hashtags: ['#Balaji'],
  post: { headline: 'Atta ₹475', subheadline: '', body: '', cta: 'Order karo', productId: 'p1' },
  story: { headline: 'Atta?', body: '', cta: 'Order karo' }, whatsappMessage: 'Namaste! Atta ₹475',
  ...over,
});

export const product = (over: Record<string, unknown> = {}) => ({
  id: 'p1', sku: 's', name: 'Aashirvaad Atta 10 kg', nameHindi: '', category: 'Groceries', price: 475, mrp: 495, unit: '10 kg', stockQty: 5,
  inStock: true, active: true, offerEligible: true, offerText: '', imageUrl: '', syncedFromSupabase: false, updatedAt: '', ...over,
});
