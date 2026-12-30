import assert from 'node:assert/strict';
import { test } from 'node:test';
import { content, useTempStudio } from './helpers.ts';

/* Every job has its own model, and realistic people stay realistic. */

useTempStudio();
const { loadDatabase } = await import('../server/store.ts');
const { MODEL_TASKS, choiceForTask, choicesFor } = await import('../server/modelCatalog.ts');
const { canGuide, getCharacters, needsPicture, normaliseCharacter } = await import('../server/characters.ts');
const { describeCharacter, forgeImagePrompt } = await import('../server/promptForge.ts');
const { forgeSheetPrompt, sheetLayout } = await import('../server/storyboard.ts');
const { normaliseContent } = await import('../server/kitScript.ts');
const { renderFingerprint, switchModels } = await import('../server/autopilot.ts');

const gpt = { provider: 'openrouter' as const, model: 'openai/some-writer' };

test('a job uses its own model, and the default writer when it has none', () => {
  const db = loadDatabase();
  db.modelsByTask = { story: gpt };
  assert.deepEqual(choiceForTask(db, 'story'), gpt);
  assert.deepEqual(choiceForTask(db, 'script'), { provider: 'openrouter', model: 'google/gemini-helium' });
  db.modelsByTask.script = { provider: 'gemini', model: 'x' };
  assert.equal(choicesFor(db, 'cartoon-3d', '3d-animated').script.provider, 'gemini', 'new films start with the writer picked for scripts');
  assert.equal(new Set(MODEL_TASKS.map((t) => t.id)).size, MODEL_TASKS.length);
  db.modelsByTask = {};
});

test('a drawing never stands in for a realistic person', () => {
  const meera = getCharacters(loadDatabase()).find((c) => c.id === 'char-meera')!;
  const real = normaliseCharacter({ ...meera, kind: 'realistic', appearance: 'Oval face, long wavy black hair, lavender cotton shirt.' });
  assert.ok(needsPicture(real) && !needsPicture(meera));
  assert.ok(!canGuide(real, 'real-photo') && !canGuide(real, '3d-animated') && !canGuide(meera, 'real-photo'));
  assert.ok(canGuide(meera, '3d-animated') && canGuide({ ...real, artType: 'image' }, 'real-photo'));
  assert.match(describeCharacter(real), /woman.*lavender cotton shirt/);
  assert.doesNotMatch(describeCharacter(real), /saree/, 'the drawing settings are not mixed in');
  assert.equal(normaliseCharacter({ name: 'New name' }, real).appearance, real.appearance, 'kept when something else is edited');
});

test('the prompt speaks of a reference picture only when one is sent', () => {
  const db = loadDatabase();
  const meera = getCharacters(db).find((c) => c.id === 'char-meera')!;
  const rohan = { ...getCharacters(db).find((c) => c.id === 'char-rohan')!, artType: 'image' as const };
  const made = normaliseContent({ ...content(), scenes: [meera, rohan].map((c) => ({ ...content().scenes[0], productId: undefined, characterId: c.id })) } as never, [], [meera, rohan]);
  const model = { maxReferences: 4, model: 'm' } as never;
  const one = (c: typeof meera, sceneIndex: number) => forgeImagePrompt({ db, kit: { visualStyle: 'real-photo', language: 'Hinglish' }, content: made, sceneIndex, character: c, model });
  assert.doesNotMatch(one(meera, 0), /reference image is this exact person/);
  assert.match(one(rohan, 0), /first reference image is this exact person/);
  assert.match(one(meera, 1), /The first reference image shows this place and this same person/, 'the first picture keeps the face the same');
  assert.match(one({ ...meera, id: 'char-other' }, 1), /shows this place\. Match .* ignore the person/);
  const sheet = forgeSheetPrompt({ db, kit: { visualStyle: 'real-photo' }, content: made, characters: [meera, rohan], products: [], models: { image: model } } as never, sheetLayout(2));
  assert.match(sheet, /Person B is .*The first reference image shows exactly this person/, 'the only picture sent is the first one');
  assert.equal(sheet.match(/reference image/g)!.length, 1);
});

test('another writer does not undo a finished film', async () => {
  const db = loadDatabase();
  const kit = { id: 'kit-cccc0001', idea: 'A small test film', language: 'Hinglish', formats: ['reel'], characterIds: ['char-meera'], productIds: [], visualMode: 'cartoon-3d', visualStyle: '3d-animated', status: 'AWAITING_APPROVAL', prompts: [], readiness: [], cost: { lines: [], approvedInr: 0, spentInr: 0 }, issues: [], notes: [], assets: { scenes: [] }, models: choicesFor(db, 'cartoon-3d', '3d-animated'), deliveries: [], feedback: [], content: normaliseContent(content() as never, [], getCharacters(db).filter((c) => c.id === 'char-meera'), 'cartoon-3d') } as unknown as Parameters<typeof switchModels>[1];
  db.kits = [kit];
  await switchModels(db, kit, {}).catch(() => undefined);
  kit.assets.renderKey = renderFingerprint(kit);
  kit.contentHash = 'sealed';
  kit.status = 'AWAITING_APPROVAL';
  await switchModels(db, kit, { script: gpt });
  assert.equal(kit.models.script.model, gpt.model);
  assert.equal(kit.contentHash, 'sealed');
  await switchModels(db, kit, { voice: { provider: 'openrouter', model: 'some/voice' } });
  assert.notEqual(kit.contentHash, 'sealed', 'another voice is heard, so the film must be made again');
});
