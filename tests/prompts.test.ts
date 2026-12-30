import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, product, useTempStudio } from './helpers.ts';

useTempStudio();
const { createSeedCharacters } = await import('../server/characterSeeds.ts');
const { colourName, describeCharacter, forgeImagePrompt, forgeVideoPrompt, genericProduct, pickClipSeconds } = await import('../server/promptForge.ts');
const { computeSceneStarts } = await import('../server/reelRenderer.ts');

const [, meera] = createSeedCharacters();
const context = (over: Record<string, unknown> = {}) => ({
  db: { brandSettings: { serviceableAreas: ['Sarsawa'] }, promptLessons: [] },
  kit: { visualStyle: 'real-photo', language: 'Hinglish' }, content: content(), sceneIndex: 0, character: { ...meera, artType: 'image' as const }, product: product(),
  model: { model: 'x/y', maxReferences: 4 }, ...over,
}) as never;

test('a character is described with the same words every time', () => {
  assert.equal(describeCharacter(meera), describeCharacter(structuredClone(meera)));
  assert.match(describeCharacter(meera), /Indian woman, about 38 years old, warm wheatish skin, black hair tied in a bun.*teal cotton saree/);
  assert.equal(colourName('#F97316'), 'orange');
});

test('picture prompts never leak brands, prices or names to the model', () => {
  const prompt = forgeImagePrompt(context());
  assert.doesNotMatch(prompt, /Aashirvaad|475|₹|Meera|Balaji/);
  assert.match(prompt, /No text, letters, numbers/);
  assert.match(prompt, /first reference image is this exact person/);
  assert.match(prompt, /plain unprinted cloth sack of flour/);
});

test('models that cannot see a reference are not told about one', () => {
  assert.doesNotMatch(forgeImagePrompt(context({ model: { model: 'x/y', maxReferences: 0 } })), /reference image/);
});

test('later scenes explain the picture of the place, and only when it is sent', () => {
  const two = content({ scenes: [content().scenes[0], content().scenes[0]] });
  assert.match(forgeImagePrompt(context({ content: two, sceneIndex: 1 })), /second reference image shows this place/);
  assert.match(forgeImagePrompt(context({ content: two, sceneIndex: 1, character: undefined })), /first reference image shows this place/);
  assert.doesNotMatch(forgeImagePrompt(context({ content: two, sceneIndex: 1, model: { model: 'x/y', maxReferences: 1 } })), /shows this place/);
  assert.doesNotMatch(forgeImagePrompt(context()), /shows this place/);
});

test('lessons reach the right model only', () => {
  const db = { brandSettings: { serviceableAreas: [] }, promptLessons: [
    { id: '1', step: 'image', model: 'x/y', verdict: 'avoid', text: 'rich marble kitchens', createdAt: '' },
    { id: '2', step: 'image', model: 'other/model', verdict: 'avoid', text: 'blue light', createdAt: '' },
    { id: '3', step: 'video', model: '', verdict: 'keep', text: 'slow movement', createdAt: '' },
  ] };
  assert.match(forgeImagePrompt(context({ db })), /avoid rich marble kitchens/);
  assert.doesNotMatch(forgeImagePrompt(context({ db })), /blue light|slow movement/);
  assert.match(forgeVideoPrompt(context({ db }), 5), /keep slow movement/);
});

test('buys the shortest clip that fits the voice', () => {
  const model = { video: { supportedDurations: [4, 6, 8] } } as never;
  assert.equal(pickClipSeconds(model, 3.2), 4);
  assert.equal(pickClipSeconds(model, 4.4), 6);
  assert.equal(pickClipSeconds(model, 11), 8);
});

test('unknown products still get blank packaging', () => {
  assert.match(genericProduct(product({ name: 'Mystery thing' }) as never), /blank and unprinted/);
});

test('scene starts match the encoder, so voices do not drift', () => {
  const scenes = [{ durationSec: 4, transition: 'fade' }, { durationSec: 4, transition: 'wipe-left' }, { durationSec: 4, transition: 'slide' }];
  assert.deepEqual(computeSceneStarts(scenes as never), [0, 3.64, 7.28]);
});

test('an AI model is never asked to draw the app', () => {
  const holding = content(); holding.scenes[0].direction.action = 'She taps her phone and smiles';
  for (const prompt of [forgeImagePrompt(context({ content: holding })), forgeVideoPrompt(context({ content: holding }), 5)]) assert.match(prompt, /its screen is never visible/);
  assert.doesNotMatch(forgeImagePrompt(context()), /phone/i);
});

test('the phone in a reel shows a real screenshot of the app', async () => {
  const { buildScenePropSvg } = await import('../server/reelMotionEngine.ts');
  const svg = buildScenePropSvg(1080, 1920, { sceneType: 'easy-ordering' } as never, { storeName: 'Balaji Provision Store' } as never, []) || '';
  assert.match(svg, /<image[^>]+data:image\/png;base64,/);
  assert.doesNotMatch(svg, /<text/);
});
