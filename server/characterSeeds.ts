import type { StudioCharacter } from './types.ts';

type Seed = Omit<StudioCharacter, 'createdAt' | 'updatedAt' | 'artVersion' | 'artType'>;

const SEEDS: Seed[] = [
  {
    id: 'char-bhaiya',
    name: 'Balaji Bhaiya',
    role: 'Shopkeeper',
    personality: 'Warm, honest and a little witty. Knows every family in the area by name.',
    gender: 'male',
    ageGroup: 'adult',
    look: { skin: '#C98D5E', hair: '#231815', hairStyle: 'short', outfit: '#FFF3DF', outfitStyle: 'apron', accent: '#F97316', moustache: true },
    voiceId: 'kokoro:hm_omega',
    voiceSpeed: 1,
  },
  {
    id: 'char-meera',
    name: 'Meera Didi',
    role: 'Homemaker and customer',
    personality: 'Practical and caring. Plans the monthly ration carefully and hates wasting time.',
    gender: 'female',
    ageGroup: 'adult',
    look: { skin: '#D9A070', hair: '#1F1512', hairStyle: 'bun', outfit: '#0F766E', outfitStyle: 'saree', accent: '#FBBF24', bindi: true },
    voiceId: 'kokoro:hf_alpha',
    voiceSpeed: 1,
  },
  {
    id: 'char-rohan',
    name: 'Rohan',
    role: 'Delivery partner',
    personality: 'Energetic, polite and always on the move.',
    gender: 'male',
    ageGroup: 'young',
    look: { skin: '#B97A4E', hair: '#1A1210', hairStyle: 'short', outfit: '#1F2937', outfitStyle: 'delivery', accent: '#F97316', cap: true },
    voiceId: 'kokoro:hm_psi',
    voiceSpeed: 1.05,
  },
  {
    id: 'char-dadi',
    name: 'Dadi',
    role: 'Grandmother',
    personality: 'Loving, strict about quality, full of old sayings.',
    gender: 'female',
    ageGroup: 'senior',
    look: { skin: '#CF9A6D', hair: '#D9D6D2', hairStyle: 'dupatta', outfit: '#F5E9DC', outfitStyle: 'kurta', accent: '#9F1239', glasses: true, bindi: true },
    voiceId: 'kokoro:hf_beta:senior',
    voiceSpeed: 0.95,
  },
  {
    id: 'char-chintu',
    name: 'Chintu',
    role: 'Schoolboy',
    personality: 'Cheeky, hungry and curious. Asks the question everyone is thinking.',
    gender: 'male',
    ageGroup: 'child',
    look: { skin: '#CB8F61', hair: '#241814', hairStyle: 'curly', outfit: '#2563EB', outfitStyle: 'tshirt', accent: '#F97316' },
    voiceId: 'kokoro:hf_beta:child',
    voiceSpeed: 1.05,
  },
];

export function createSeedCharacters(): StudioCharacter[] {
  const now = new Date().toISOString();
  return SEEDS.map((s) => ({ ...s, artType: 'illustrated', artVersion: 1, createdAt: now, updatedAt: now }));
}
