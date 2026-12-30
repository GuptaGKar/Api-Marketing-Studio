import { getKits } from './autopilot.ts';
import { describeBrand } from './brandBrain.ts';
import { getCharacters } from './characters.ts';
import { cleanLength, scenesFor } from './filmLength.ts';
import { choiceForTask } from './modelCatalog.ts';
import { HONESTY_RULES } from './playbook.ts';
import { hasRealPhoto } from './readiness.ts';
import { writeJson } from './textEngine.ts';
import type { StudioDatabase } from './types.ts';

export interface Storyline {
  title: string;
  /** Two or three sentences, ready to be used as the idea. */
  idea: string;
  characterIds: string[];
  productIds: string[];
}

export interface StoryRequest {
  /** Whose model is used: the owner can give the weekly plan its own. */
  task?: 'story' | 'week';
  count: number;
  /** What the owner has typed so far, or the themes they like. */
  hint?: string;
  /** Limits the cast. Empty means any character. */
  characterIds?: string[];
}

/** Date in India, whatever the computer's own time zone is. */
const today = () => new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);

/** Thinks of short stories for the shop, each with the characters and products that belong in it. */
export async function suggestStories(db: StudioDatabase, request: StoryRequest): Promise<Storyline[]> {
  const inStock = db.products.filter((p) => p.active && p.inStock && p.stockQty > 0 && hasRealPhoto(p)).slice(0, 40);
  const cast = getCharacters(db).filter((c) => !request.characterIds?.length || request.characterIds.includes(c.id)).slice(0, 12);
  const recent = getKits(db).slice(0, 12).map((k) => `- ${k.idea.slice(0, 140)}`).join('\n') || '- none yet';
  const ids = { type: 'array', items: { type: 'string' } };
  const story = {
    title: { type: 'string', description: 'Up to 5 words' },
    idea: { type: 'string', description: '2 or 3 sentences: who, what goes wrong or right, the funny or warm turn, and what we want people to do' },
    characterIds: ids, productIds: ids,
  };
  const { data } = await writeJson<{ stories: Storyline[] }>(db, choiceForTask(db, request.task || 'story'), {
    system: `You plan the social media of a small local shop. You suggest fresh, specific little stories that people in the area recognise from their own life and want to send to someone.\n\n${describeBrand(db)}`,
    prompt: `Today in India: ${today()}. Think of the season and any festival close to this date, and only mention a festival if you are sure of its date.

${request.hint?.trim() ? `What the owner has in mind: ${request.hint.trim().slice(0, 1500)}` : 'The owner has no theme yet. Think of everyday kitchen moments, the monthly ration and easy ordering from the app.'}

Recent ideas, do not repeat them:
${recent}

Characters:
${cast.map((c) => `- id ${c.id}: ${c.name}, ${c.role}. ${c.personality}`).join('\n') || '- none'}

Products with photos that are in stock:
${inStock.map((p) => `- id ${p.id}: ${p.name.trim()}, ₹${p.price}`).join('\n') || '- none'}

Suggest ${request.count === 1 ? 'one story' : `${request.count} stories that are clearly different from each other, one of them funny and one of them touching. Do not write which is which`}. Choose 1 to 3 characters and 0 to 2 products for each, by id. Write the title and idea in simple English or Hinglish, whichever the owner used.`,
    schema: {
      type: 'object',
      properties: { stories: { type: 'array', items: { type: 'object', properties: story, required: Object.keys(story), additionalProperties: false } } },
      required: ['stories'], additionalProperties: false,
    },
  });
  return (data.stories || []).slice(0, request.count).map((s) => ({
    title: String(s.title || '').slice(0, 80),
    idea: String(s.idea || '').replace(/^\s*(funny|touching|emotional|heartwarming)\s*:\s*/i, '').slice(0, 1200),
    characterIds: (s.characterIds || []).filter((id) => cast.some((c) => c.id === id)).slice(0, 3),
    productIds: (s.productIds || []).filter((id) => inStock.some((p) => p.id === id)).slice(0, 2),
  })).filter((s) => s.idea);
}

/** Turns a rough idea, typed or spoken, into a full little story the owner can still change before the script is written. */
export async function writeStory(db: StudioDatabase, request: { idea: string; characterIds?: string[]; productIds?: string[]; lengthSec?: number }): Promise<{ title: string; story: string }> {
  const cast = getCharacters(db).filter((c) => request.characterIds?.includes(c.id));
  const products = db.products.filter((p) => request.productIds?.includes(p.id));
  const seconds = cleanLength(request.lengthSec) || 30;
  const { data } = await writeJson<{ title: string; story: string }>(db, choiceForTask(db, 'story'), {
    system: `You write very short film stories for a small local shop. People should want to watch to the end and send it to someone.\n\n${describeBrand(db)}\n\n${HONESTY_RULES}`,
    prompt: `# What the owner said, perhaps by voice, so there may be small mistakes
${request.idea.trim().slice(0, 2500)}

# People in the film
${cast.map((c) => `- ${c.name}, ${c.role}. ${c.personality}`).join('\n') || '- not chosen; use few people'}

# Products to show
${products.map((p) => `- ${p.name.trim()}, ₹${p.price}`).join('\n') || '- none'}

Write the story of a film of ${seconds} seconds, about ${scenesFor(seconds, 'ai-video')} small moments. Keep the owner's idea and names. Give it a hook in the first moment, one clear problem, a turn, and a warm or funny last moment that brings the shop in naturally.
Tell it as a story in ${Math.max(4, Math.round(seconds / 6))} to ${Math.max(6, Math.round(seconds / 4))} plain sentences, in the language the owner used (Hinglish in Roman letters if they mixed). No scene numbers, camera words or dialogue lists.`,
    schema: { type: 'object', properties: { title: { type: 'string', description: 'Up to 5 words' }, story: { type: 'string' } }, required: ['title', 'story'], additionalProperties: false },
  });
  const story = String(data.story || '').trim().slice(0, 2900);
  if (story.length < 20) throw new Error('No story came back. Please try again.');
  return { title: String(data.title || '').slice(0, 80), story };
}
