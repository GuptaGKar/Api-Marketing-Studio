/**
 * Draws one cartoon from a job folder: node films/render-job.mjs <folder> <out.mp4> [--stills | --poster | --frames]
 * The folder holds job.json and the recorded lines. poster.jpg, a picture without words, is always written there too. Progress is printed as "progress <0-100> <text>".
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { filmServer, openPage } from './tools.mjs';

const ROOT = path.resolve(import.meta.dirname, '..'), [dir, out] = process.argv.slice(2).map((p) => path.resolve(p)), stills = process.argv.includes('--stills'), posterOnly = process.argv.includes('--poster'), framesOnly = process.argv.includes('--frames');
const say = (pct, text) => console.log(`progress ${Math.round(pct)} ${text}`), [w, h] = stills || framesOnly ? [540, 960] : [1080, 1920];
const server = await filmServer(dir); say(1, 'Building the set...');
const { browser, page } = await openPage(`${server.url}/auto/index.html?w=${w}&h=${h}`);
try {
  const info = await page.evaluate(() => window.info); fs.writeFileSync(path.join(dir, 'events.json'), JSON.stringify(info));
  const shot = async (i) => Buffer.from((await page.evaluate((k) => window.shot(k), i)).data, 'base64');
  if (!framesOnly) fs.writeFileSync(path.join(dir, 'poster.jpg'), await shot('poster'));
  if (framesOnly) { // one picture per scene, named after it, to check the story before the film is drawn
    const wanted = info.events.places.map((p) => p.id); for (const s of info.events.shots.filter((x) => wanted.includes(x.id))) fs.writeFileSync(path.join(dir, `frame-${s.id}.jpg`), await shot(Math.round((s.a + (s.b - s.a) * 0.6) * info.fps))); say(100, 'Done');
  } else if (posterOnly) say(100, 'Done'); else if (stills) { let n = 0; for (const s of info.events.shots) for (const k of [0.4, 0.8]) fs.writeFileSync(path.join(dir, `still-${String(n++).padStart(2, '0')}.jpg`), await shot(Math.round((s.a + (s.b - s.a) * k) * info.fps))); console.log('stills', n); } else {
    say(4, 'Making the music and sounds...');
    const python = [path.join(ROOT, '.studio-data/tools/voice/venv/bin/python'), path.resolve('.studio-data/tools/voice/venv/bin/python')].find((p) => fs.existsSync(p)) || 'python3', mix = path.join(dir, 'mix.wav');
    const music = spawnSync(python, [path.join(ROOT, 'films/auto/score.py'), dir, mix], { encoding: 'utf8' }); if (music.status !== 0) throw new Error(`The music could not be made: ${(music.stderr || '').trim().split('\n').pop()}`);
    // Drawing one frame uses only part of the computer, so the film is drawn in up to three pieces at once and then joined.
    const cores = os.availableParallelism(), room = process.availableMemory() / 1e9, lanes = info.frames < 240 ? 1 : cores >= 4 && room > 2.6 ? 3 : cores >= 2 && room > 1.6 ? 2 : 1;
    const COLOUR = ['-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709'], studio = process.ppid, encoders = new Set(); let drawn = 0, stopped = false;
    const piece = async (n) => {
      const from = Math.floor((info.frames * n) / lanes), to = Math.floor((info.frames * (n + 1)) / lanes), own = n ? await openPage(`${server.url}/auto/index.html?w=${w}&h=${h}`) : null, look = own?.page || page, file = path.join(dir, `piece-${n}.mp4`);
      try {
        const draw = async (i) => Buffer.from((await look.evaluate((k) => window.shot(k), i)).data, 'base64');
        const enc = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(info.fps), '-i', '-', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-threads', lanes > 1 ? '2' : '3', '-pix_fmt', 'yuv420p', ...COLOUR, '-vf', 'scale=out_color_matrix=bt709:out_range=tv', file], { stdio: ['pipe', 'inherit', 'inherit'] }); encoders.add(enc);
        const done = new Promise((ok, no) => { enc.on('error', no); enc.on('close', (code) => (code === 0 ? ok() : no(new Error('ffmpeg could not finish the video.')))); }); done.catch(() => {}); enc.stdin.on('error', () => {});
        for (let i = from; i < to; i++) {
          if (stopped) return file;
          if (i % 15 === 0 && process.ppid !== studio) throw new Error('The studio was closed.'); // Then the drawing stops too, instead of going on unseen.
          const jpg = await draw(i); if (!enc.stdin.write(jpg)) await new Promise((ok) => enc.stdin.once('drain', ok));
          if (++drawn % 15 === 0) say(6 + (drawn / info.frames) * 90, `Drawing the cartoon: ${Math.round((drawn / info.frames) * 100)}%`);
        }
        enc.stdin.end(); await done; return file;
      } catch (err) { stopped = true; encoders.forEach((e) => e.kill()); throw err; } finally { await own?.browser.close(); }
    };
    const pieces = await Promise.all(Array.from({ length: lanes }, (_, n) => piece(n))), list = path.join(dir, 'pieces.txt'), part = `${out}.part.mp4`; say(97, 'Putting the film together...');
    fs.writeFileSync(list, pieces.map((f) => `file '${f.replaceAll("'", "'\\''")}'\n`).join(''));
    const joined = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-i', mix, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...COLOUR, '-af', 'loudnorm=I=-14:TP=-1.2:LRA=9', '-ar', '48000', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', '-shortest', part], { encoding: 'utf8' });
    if (joined.status !== 0) throw new Error(`The film could not be put together: ${(joined.stderr || '').trim().split('\n').pop()}`);
    [...pieces, list].forEach((f) => fs.rmSync(f, { force: true })); fs.renameSync(part, out); say(100, 'Done');
  }
} finally { await browser.close(); server.close(); }
