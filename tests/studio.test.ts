import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { useTempStudio } from './helpers.ts';

useTempStudio();
fs.mkdirSync('.studio-data');
const { createDefaultBrain, getPublicContact, listSampleContacts, showsSampleContact } = await import('../server/brandBrain.ts');
const { normaliseCharacter } = await import('../server/characters.ts');
const { startProduction } = await import('../server/autopilot.ts');
const { saveStudioKey, describeStudioKeys, setOwnerPassword, checkOwnerPassword } = await import('../server/secrets.ts');
const { indiaClock } = await import('../server/weekly.ts');
const { maskPhone, normalisePhone } = await import('../server/whatsapp.ts');

const brand = { businessDescription: 'Shop', serviceableAreas: ['Sarsawa'], whatsappNumber: '+91 98290 45120', storeAddress: 'Shop 14, Main Market Road, Shastri Nagar', customerOrderingUrl: '', androidAppUrl: '' };

test('template contact details are never printed until confirmed', () => {
  const db = { brandSettings: brand, brandBrain: createDefaultBrain(brand as never) } as never as import('../server/types.ts').StudioDatabase;
  assert.equal(getPublicContact(db).phone, '');
  assert.deepEqual(listSampleContacts(db), ['WhatsApp number', 'store address']);
  assert.ok(showsSampleContact(db, 'Call 98290-45120 now'));
  assert.ok(!showsSampleContact(db, 'Call 90000-11111 now'));
  db.brandSettings.whatsappNumber = '+91 90000 11111';
  assert.equal(getPublicContact(db).phone, '+91 90000 11111');
});

test('phone numbers are understood and hidden', () => {
  for (const n of ['98765 43210', '098765-43210', '+91 98765 43210', '919876543210']) assert.equal(normalisePhone(n), '919876543210');
  assert.equal(normalisePhone('12345'), null);
  assert.equal(maskPhone('919876543210'), '+91 98*** **210');
});

test('character input from a model or the browser is made safe', () => {
  const c = normaliseCharacter({ name: 'X'.repeat(99), look: { skin: 'red"/><script>', hairStyle: 'mohawk' } as never, voiceId: 'nope', voiceSpeed: 9 });
  assert.equal(c.name.length, 40);
  assert.equal(c.look.skin, '#C98D5E');
  assert.equal(c.look.hairStyle, 'long');
  assert.equal(c.voiceId, 'kokoro:hf_alpha');
  assert.equal(c.voiceSpeed, 1.3);
});

test('money is never spent without approval of the amount', () => {
  const kit = { status: 'SCRIPT_READY', content: {}, issues: [], readiness: [], cost: { lines: [{ step: 'image', label: '5', inr: 8 }], approvedInr: 0, spentInr: 0 } } as never;
  assert.throws(() => startProduction({} as never, kit, 0), /approve that amount/);
  assert.throws(() => startProduction({} as never, kit, 7), /approve that amount/);
});

test('saved keys are described, never revealed', () => {
  saveStudioKey('OPENROUTER_API_KEY', 'sk-or-v1-secret-value-1234');
  const seen = describeStudioKeys().OPENROUTER_API_KEY;
  assert.deepEqual(seen, { set: true, hint: 'ends in 1234' });
  assert.equal(fs.statSync('.studio-data/secrets.json').mode & 0o777, 0o600);
});

test('the owner password is checked and not stored in plain text', () => {
  setOwnerPassword('correct horse');
  assert.ok(checkOwnerPassword('correct horse'));
  assert.ok(!checkOwnerPassword('wrong horse'));
  assert.doesNotMatch(fs.readFileSync('.studio-data/secrets.json', 'utf-8'), /correct horse/);
});

test('the weekly plan follows the Indian calendar', () => {
  assert.deepEqual(indiaClock(new Date('2026-12-24T20:00:00Z')), { date: '2026-12-25', day: 5, hour: 1 });
});
