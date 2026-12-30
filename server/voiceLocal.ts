import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const TOOL_DIR = path.resolve(process.cwd(), '.studio-data/tools/voice');
const PYTHON = path.join(TOOL_DIR, 'venv/bin/python');
const MODEL = path.join(TOOL_DIR, 'kokoro.int8.onnx');
const VOICES = path.join(TOOL_DIR, 'voices.bin');
const SAY_SCRIPT = path.resolve(process.cwd(), 'tools/voice/say.py');

/** Four base voices; pitch variants give a child and an older speaker without another model. */
export const LOCAL_VOICES = [
  { id: 'kokoro:hf_alpha', label: 'Female, clear' },
  { id: 'kokoro:hf_beta', label: 'Female, soft' },
  { id: 'kokoro:hf_beta:senior', label: 'Older woman' },
  { id: 'kokoro:hf_beta:child', label: 'Child' },
  { id: 'kokoro:hm_omega', label: 'Male, steady' },
  { id: 'kokoro:hm_psi', label: 'Male, lively' },
  { id: 'kokoro:hm_omega:senior', label: 'Older man' },
];

const PITCH: Record<string, number> = { senior: 0.9, child: 1.2 };

export function isLocalVoiceReady(): boolean {
  return [PYTHON, MODEL, VOICES, SAY_SCRIPT].every((p) => fs.existsSync(p));
}

function runSay(job: unknown): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(PYTHON, [SAY_SCRIPT], { stdio: ['pipe', 'ignore', 'pipe'], timeout: 5 * 60_000 });
    let stderr = '';
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', reject);
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(`The voice engine failed: ${stderr.trim().split('\n').pop() || `code ${code}`}`))
    );
    child.stdin.end(JSON.stringify(job));
  });
}

/** Trims silence at both ends and evens out loudness, so every voice sits at the same level. */
export async function polishVoice(input: string, output: string, pitch = 1): Promise<void> {
  const trim = 'silenceremove=start_periods=1:start_threshold=-45dB';
  const shift = pitch === 1 ? '' : `asetrate=${Math.round(24000 * pitch)},aresample=24000,atempo=${(1 / pitch).toFixed(4)},`;
  await execFileAsync('ffmpeg', [
    '-y', '-i', input,
    '-af', `aresample=24000,${shift}${trim},areverse,${trim},areverse,loudnorm=I=-16:TP=-1.5:LRA=11`,
    '-ar', '24000', '-ac', '1', output,
  ]);
}

export async function speakLocally(
  lines: Array<{ text: string; voiceId: string; speed: number; out: string }>, defaultLang: 'hi' | 'en-us'
): Promise<void> {
  const jobs = lines.map((l) => {
    const [, base, variant] = l.voiceId.split(':');
    return { ...l, base: base || 'hf_alpha', pitch: PITCH[variant] || 1, raw: l.out.replace(/\.wav$/, '.raw.wav') };
  });
  await runSay({
    model: MODEL,
    voices: VOICES,
    lines: jobs.map((j) => ({
      text: j.text,
      voice: j.base,
      speed: j.speed,
      lang: /[\u0900-\u097F]/.test(j.text) ? 'hi' : defaultLang,
      out: j.raw,
    })),
  });
  for (const j of jobs) {
    await polishVoice(j.raw, j.out, j.pitch);
    fs.rmSync(j.raw, { force: true });
  }
}
