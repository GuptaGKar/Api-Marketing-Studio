/**
 * Makes one cartoon film from start to finish: pictures, music, sound, video file.
 *
 *   npm run film -- razai            full film, saved as samples/film-razai.mp4
 *   npm run film -- razai --stills   20 small test pictures only, in under a minute
 *
 * Finished pictures are kept in .studio-data/films/<name>, so a stopped run continues where it left off.
 * They are drawn again when the film's code changes.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs, { globSync } from 'node:fs';
import path from 'node:path';
import { filmServer, openPage } from './tools.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2), name = args.find((a) => !a.startsWith('--')), stills = args.includes('--stills');
const films = fs.readdirSync(path.join(ROOT, 'films')).filter((f) => fs.existsSync(path.join(ROOT, 'films', f, 'film.js')));
if (!films.includes(name)) { console.error(`Choose a film: ${films.join(', ')}`); process.exit(1); }

const run = (cmd, list) => { const r = spawnSync(cmd, list, { cwd: ROOT, stdio: 'inherit' }); if (r.status !== 0) throw new Error(`${path.basename(cmd)} stopped with an error.`); };

/** Changes whenever anything that affects the pictures changes. */
const codeStamp = () => {
  const h = createHash('sha256');
  for (const f of globSync(['films/engine/**/*.js', `films/${name}/*.{js,html}`, `films/${name}/voice.json`, 'films/app-screens/*.png'], { cwd: ROOT }).sort()) h.update(f).update(fs.readFileSync(path.join(ROOT, f)));
  return h.digest('hex').slice(0, 16);
};

const out = path.join(ROOT, '.studio-data/films', name + (stills ? '-stills' : '')), [w, h] = stills ? [540, 960] : [1080, 1920];
const stamp = codeStamp(), stampFile = path.join(out, 'stamp.txt');
if (fs.existsSync(out) && (stills || !fs.existsSync(stampFile) || fs.readFileSync(stampFile, 'utf8') !== stamp)) fs.rmSync(out, { recursive: true });
fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(stampFile, stamp);

const server = await filmServer();
const { browser, page } = await openPage(`${server.url}/${name}/index.html?w=${w}&h=${h}`);
let info;
try {
  info = await page.evaluate(() => window.info); fs.writeFileSync(path.join(out, 'events.json'), JSON.stringify(info));
  const list = stills ? info.events.shots.flatMap((s) => [0.35, 0.8].map((k) => Math.round((s.a + (s.b - s.a) * k) * info.fps))) : Array.from({ length: info.frames }, (_, i) => i);
  let drawn = 0; const started = Date.now();
  for (const [k, frame] of list.entries()) {
    const file = path.join(out, `${String(stills ? k : frame).padStart(5, '0')}.jpg`); if (fs.existsSync(file)) continue;
    const shot = await page.evaluate((i) => window.shot(i), frame); fs.writeFileSync(`${file}.part`, Buffer.from(shot.data, 'base64')); fs.renameSync(`${file}.part`, file);
    if (++drawn % 100 === 0) console.log(`${k + 1} of ${list.length} pictures, about ${Math.ceil(((Date.now() - started) / drawn) * (list.length - k - 1) / 60000)} min left`);
  }
} finally { await browser.close(); server.close(); }

if (stills) { console.log(`Test pictures: ${out}`); process.exit(0); }

const python = path.join(ROOT, '.studio-data/tools/voice/venv/bin/python'), wav = path.join(out, 'mix.wav'), video = path.join(ROOT, 'samples', `film-${name}.mp4`);
if (!fs.existsSync(python)) throw new Error('Run "npm run setup:voice" once first. The music and sound need it.');
run(python, [`films/${name}/score.py`, path.join(out, 'events.json'), wav]);
fs.mkdirSync(path.dirname(video), { recursive: true }); console.log('Joining picture and sound (about 2 minutes)');
run('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(info.fps), '-i', path.join(out, '%05d.jpg'), '-i', wav, '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-threads', '4', '-pix_fmt', 'yuv420p',
  '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-vf', 'scale=out_color_matrix=bt709:out_range=tv', '-af', 'loudnorm=I=-14:TP=-1.2:LRA=9', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', video]);
console.log(`Film ready: ${video}`);
