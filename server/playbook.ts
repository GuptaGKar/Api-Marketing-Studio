/**
 * Short-form marketing craft used in every script.
 *
 * Condensed and adapted from two MIT-licensed projects (see THIRD_PARTY_NOTICES.md):
 *  - sergebulaev/instagram-skills: hook shapes, caption checklist, hashtag sizing
 *  - HKUDS/ViMax: one line per shot, one clear purpose per shot, fixed character identity
 */
export const REEL_PLAYBOOK = `# How to write a reel that people finish
- The first line decides everything. Open inside a moment the viewer has lived ("Mehmaan aa gaye aur chai patti khatam!"), or break a pattern. Never open with a greeting, the shop's name or "Are you looking for".
- One idea per reel. Problem, turn, proof, what to do next.
- Every scene is one shot with one purpose and exactly one spoken line by one character. No narrator talking over a character.
- Spoken lines are 6 to 14 words, the way people really talk. Read it aloud: if you would not say it to a neighbour, rewrite it.
- When two characters appear, let them actually talk to each other: question and answer, tease and reply.
- A character keeps the same personality and way of speaking throughout.
- The words on screen are not a copy of the spoken line. They are the 2 to 5 words that land with the sound off.
- The last scene gives one clear action.`;

export const CAPTION_PLAYBOOK = `# How to write the caption
- The first 125 characters must work alone, because the rest is folded away. Lead with the feeling or the payoff, not a title.
- One idea, short lines, white space between beats. 40 to 90 words.
- One call to action with a reason ("Save kar lo, mahine ka ration list banate waqt kaam aayega"). No "comment YES", "tag 3 friends" or "double tap".
- 3 to 5 hashtags: mostly small and local, at most one broad. Never a wall of tags.
- Write like a person: no "elevate", "seamless", "unleash", no "It's not X, it's Y", no strings of dashes, at most two emojis.`;

export const HONESTY_RULES = `# Honesty (never break these)
- A price may appear only if it is in the product list below, written with digits exactly as listed.
- Never invent offers, discounts, "free" anything, delivery times, guarantees, ratings, customer counts or "No. 1" claims. Use only the facts and confirmed offers above, or what the owner said in the idea.
- Do not invent customer testimonials. Characters are friendly fictional people, not real customers.
- Do not make health or medical claims about food.`;

export const LANGUAGE_RULES: Record<'Hindi' | 'Hinglish' | 'English', string> = {
  Hindi:
    'Write everything in simple spoken Hindi in Devanagari script. Product names may stay as listed.',
  Hinglish:
    'Write on-screen text, subtitles, captions and messages in natural Hinglish using Roman letters. Write every "spoken" line in Devanagari script (the same Hinglish words, spelled in Devanagari) so the voice pronounces it correctly.',
  English:
    'Write everything in simple Indian English.',
};
