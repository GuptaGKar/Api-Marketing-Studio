// Shared by make-film.mjs (the finished films) and render-job.mjs (cartoons made from the studio).
import fs, { globSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(import.meta.dirname, '..');
const TYPES = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.ttf': 'font/ttf', '.wav': 'audio/wav', '.png': 'image/png', '.jpg': 'image/jpeg' };

/** Serves only the film code, the fonts, three.js and (when given) one job folder, and only to this computer. */
export async function filmServer(jobDir) {
  const folders = { ...(jobDir ? { '/job/': jobDir } : {}), '/nm/three/': path.join(ROOT, 'node_modules/three'), '/lib/pixelfx/': path.join(ROOT, 'library/pixelfx/src'), '/assets/fonts/': path.join(ROOT, 'assets/fonts'), '/': path.join(ROOT, 'films') };
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(new URL(req.url, 'http://localhost').pathname), key = Object.keys(folders).find((k) => url.startsWith(k));
    const base = path.resolve(folders[key]), file = path.join(base, url.slice(key.length));
    if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(file).pipe(res);
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  return { url: `http://localhost:${server.address().port}`, close: () => server.close() };
}

/** Chrome or Chromium on this computer, or null. */
export function findBrowser() {
  const home = process.env.HOME || '', cached = globSync(`${home}/.cache/ms-playwright/chromium_headless_shell-*/**/{headless_shell,chrome-headless-shell}`);
  return [process.env.CHROME_PATH, ...cached, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => p && fs.existsSync(p)) || null;
}

const GRAPHICS = [['--use-angle=vulkan', '--enable-features=Vulkan', '--ignore-gpu-blocklist'], ['--ignore-gpu-blocklist'], ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']];

/** Opens a film page. Tries the graphics card first and falls back to the slower built-in drawing. */
export async function openPage(address) {
  const executablePath = findBrowser(); if (!executablePath) throw new Error('No Chrome or Chromium found. Install Google Chrome, or set CHROME_PATH to its program file.');
  let last;
  for (const flags of GRAPHICS) {
    let browser;
    try {
      browser = await puppeteer.launch({ executablePath, protocolTimeout: 300000, args: ['--no-sandbox', '--disable-dev-shm-usage', ...flags] }); const page = await browser.newPage();
      await page.goto(address); await page.waitForFunction(() => document.title !== '', { timeout: 90000 });
      if ((await page.title()) === 'failed') throw new Error(await page.evaluate(() => window.err)); return { browser, page };
    } catch (err) { last = err; await browser?.close().catch(() => {}); if (!/WebGL|context|launch|Target closed/i.test(String(err?.message))) break; }
  }
  throw last;
}
