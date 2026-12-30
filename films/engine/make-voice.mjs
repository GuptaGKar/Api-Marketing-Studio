// Records every line with the free local voices and stores its loudness per film frame, for lip-sync.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { speakLocally } from '../../server/voiceLocal.ts';
const here = path.resolve('films', process.argv[2]);
const lines = JSON.parse(fs.readFileSync(path.join(here, 'lines.json'), 'utf-8'));
await speakLocally(lines.map((l) => ({ text: l.spoken, voiceId: l.voiceId, speed: l.speed, out: path.join(here, 'voice', `${l.id}.wav`) })), 'hi');
const FPS = 30;
const out = lines.map((l) => {
  const pcm = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', path.join(here, 'voice', `${l.id}.wav`), '-f', 's16le', '-ac', '1', '-ar', '24000', '-'], { maxBuffer: 1 << 28 });
  const n = pcm.length / 2, step = 24000 / FPS, env = [];
  for (let f = 0; f * step < n; f++) { let s = 0, c = 0; for (let i = Math.floor(f * step); i < Math.min(n, (f + 1) * step); i++, c++) s += pcm.readInt16LE(i * 2) ** 2; env.push(Math.sqrt(s / Math.max(1, c))); }
  const top = Math.max(...env);
  return { ...l, dur: n / 24000, env: env.map((e) => Number(Math.min(1, e / top).toFixed(2))) };
});
fs.writeFileSync(path.join(here, 'voice.json'), JSON.stringify(out));
console.log(out.map((o) => `${o.id} ${o.dur.toFixed(2)}`).join('  '), 'total', out.reduce((a, b) => a + b.dur, 0).toFixed(1));
