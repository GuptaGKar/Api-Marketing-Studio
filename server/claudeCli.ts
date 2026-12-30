import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CLAUDE_BIN = process.env.CLAUDE_CLI_PATH || 'claude';
/** Neutral folder, so Claude Code never picks up this project's files or settings. */
function neutralDir(): string {
  const dir = path.join(os.tmpdir(), 'marketing-studio-writer');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function claudeEnv(useApiKey: boolean): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    // Drop session variables of a surrounding Claude Code run and every studio secret Claude does not need.
    if (/^(CLAUDE|ANTHROPIC|META_|SUPABASE|WHATSAPP|N8N|STUDIO_|OPENROUTER|DASHSCOPE|GEMINI)/.test(k)) continue;
    env[k] = v;
  }
  if (process.env.CLAUDE_CONFIG_DIR) env.CLAUDE_CONFIG_DIR = process.env.CLAUDE_CONFIG_DIR;
  if (useApiKey) env.ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;
  return env;
}

export function runClaude(args: string[], stdin: string, useApiKey: boolean, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(CLAUDE_BIN, args, { cwd: neutralDir(), env: claudeEnv(useApiKey), timeout: timeoutMs });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', (e) =>
      reject((e as NodeJS.ErrnoException).code === 'ENOENT' ? new Error('Claude Code is not installed on this computer.') : e)
    );
    child.on('close', (code, signal) => {
      if (signal) reject(new Error('Claude took too long to answer. Please try again.'));
      else if (out.trim()) resolve(out);
      else reject(new Error(err.trim().split('\n').pop() || `Claude stopped with code ${code}.`));
    });
    child.stdin.on('error', () => undefined);
    child.stdin.end(stdin);
  });
}

let loginCache: { at: number; loggedIn: boolean } | null = null;

export async function isClaudeSubscriptionReady(): Promise<boolean> {
  if (loginCache && Date.now() - loginCache.at < 5 * 60_000) return loginCache.loggedIn;
  let loggedIn = false;
  try {
    const status = JSON.parse(await runClaude(['auth', 'status'], '', false, 15_000)) as {
      loggedIn?: boolean;
      authMethod?: string;
    };
    loggedIn = Boolean(status.loggedIn && status.authMethod === 'claude.ai');
  } catch {
    loggedIn = false;
  }
  loginCache = { at: Date.now(), loggedIn };
  return loggedIn;
}

/** Forget the cached sign-in state after a failed call. */
export function resetClaudeLogin(): void {
  loginCache = null;
}
