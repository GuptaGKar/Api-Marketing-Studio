import fs from 'node:fs';
import path from 'node:path';

/**
 * Makes the bundled Hindi + English fonts available to ffmpeg (SVG and
 * subtitles) without installing anything on the computer.
 */
export function useBundledFonts(): void {
  if (process.env.FONTCONFIG_FILE) return;
  const dataDir = path.resolve(process.cwd(), '.studio-data');
  const confPath = path.join(dataDir, 'fonts.conf');
  const esc = (p: string) => p.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(
    confPath,
    `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
  <dir>${esc(path.resolve(process.cwd(), 'assets/fonts'))}</dir>
  <cachedir>${esc(path.join(dataDir, 'font-cache'))}</cachedir>
</fontconfig>
`,
    'utf-8'
  );
  process.env.FONTCONFIG_FILE = confPath;
}
