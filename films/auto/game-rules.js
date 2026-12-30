// The rules of the "video game" look, without any drawing: what costs a heart, what wins it back, and which words fit the pixel font.
export const LIVES = 5;
const BAD = new Set(['shock', 'worry', 'angry', 'deadpan']);
/** The pixel font knows Roman letters only. */
export const plain = (t) => String(t || '').normalize('NFKD').replace(/[“”"]/g, '').replace(/[’‘]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').trim();
export const readable = (t) => /^[\x20-\x7e]*$/.test(plain(t));


/** Decides from the story alone where hearts are lost and won. */
export function planGame(scenes) {
  const app = scenes.findIndex((s) => s.app), end = app < 0 ? scenes.length : app; let lives = LIVES, level = 0;
  /** The small line above a title never repeats the title. */
  const small = (s, word, instead) => (plain(s.title).toLowerCase().includes(word.toLowerCase()) ? instead : word);
  return scenes.map((s, i) => {
    const over = /game over/i.test(s.title || '');
    if (i === app) return { kind: 'cheat', kicker: small(s, 'CHEAT CODE', 'SECRET FOUND'), from: lives, to: lives };
    if (i > end) { const from = lives; lives = LIVES; return i === scenes.length - 1 ? { kind: 'win', kicker: 'YOU WIN', from, to: LIVES } : { kind: 'power', kicker: small(s, 'POWER UP', 'BONUS'), from, to: LIVES }; }
    if (over) { const from = lives; lives = 0; return { kind: 'over', kicker: 'CONTINUE?', from, to: 0 }; }
    if (i === 0) return { kind: 'start', kicker: 'NEW GAME', from: lives, to: lives };
    if (!BAD.has(s.mood)) return { kind: 'calm', kicker: 'SAVE POINT', from: lives, to: lives };
    level++; const next = scenes[i + 1], boss = !next || i + 1 >= end || /game over/i.test(next.title || ''), cost = Math.min(Math.max(0, lives - 1), boss || s.mood === 'worry' ? 2 : 1), from = lives; lives -= cost;
    return { kind: 'hit', kicker: boss && level > 1 ? 'BOSS LEVEL' : `LEVEL ${level}`, from, to: lives, points: cost * 20 + (boss ? 5 : 0) };
  });
}
