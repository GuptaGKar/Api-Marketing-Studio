import crypto from 'node:crypto';
import { resetClaudeLogin, runClaude } from './claudeCli.ts';
import { checkBudgetAndLimits, getClient, recordUsage, resolveTextModel } from './geminiService.ts';
import { buildOpenRouterHeaders, fetchWithTimeout, getOpenRouterApiKey, resolveOpenRouterBaseUrl } from './openrouterProvider.ts';
import { writerFor } from './modelCatalog.ts';
import type { AiUsageRecord, ModelChoice, StudioDatabase } from './types.ts';
import { vaayaText } from './vaaya.ts';

const TIMEOUT_MS = 4 * 60_000;

export interface WriteRequest {
  system: string;
  prompt: string;
  /** Every property required and additionalProperties false, so strict mode works on every provider. */
  schema: Record<string, unknown>;
}

export interface WriteResult<T> {
  data: T;
  model: string;
  costInr: number;
}

function logUsage(
  db: StudioDatabase, provider: AiUsageRecord['provider'], model: string, usd: number, input: number, output: number
): number {
  const costInr = Number((usd * (Number(db.brandSettings.usdToInrRate) || 85)).toFixed(4));
  db.aiUsage.unshift({
    id: `aiu-${crypto.randomUUID().slice(0, 8)}`,
    timestamp: new Date().toISOString(),
    provider,
    model,
    operation: 'kit_script',
    status: 'SUCCESS',
    inputTokens: input,
    outputTokens: output,
    estimatedCostUsd: usd,
    estimatedCostInr: costInr,
  });
  return costInr;
}

async function viaClaude<T>(db: StudioDatabase, req: WriteRequest, useApiKey: boolean, wanted: string): Promise<WriteResult<T>> {
  const args = [
    '-p',
    '--output-format', 'json',
    '--json-schema', JSON.stringify(req.schema),
    '--system-prompt', req.system,
    '--tools', '',
    '--strict-mcp-config',
    '--setting-sources', '',
    '--no-session-persistence',
    '--disable-slash-commands',
    // --bare only accepts an API key, never the subscription login.
    ...(useApiKey ? ['--bare'] : []),
    ...(wanted ? ['--model', wanted] : []),
  ];
  const res = JSON.parse(await runClaude(args, req.prompt, useApiKey, TIMEOUT_MS)) as {
    is_error?: boolean;
    result?: string;
    structured_output?: unknown;
    total_cost_usd?: number;
    usage?: { input_tokens?: number; output_tokens?: number };
    modelUsage?: Record<string, unknown>;
  };
  if (res.is_error) {
    resetClaudeLogin();
    throw new Error(`Claude: ${res.result || 'the request failed.'}`);
  }
  if (!res.structured_output) throw new Error('Claude did not return a usable script. Please try again.');
  const model = Object.keys(res.modelUsage || {})[0] || 'claude';
  // A subscription call costs nothing extra; an API call is billed to the key owner.
  const usd = useApiKey ? Number(res.total_cost_usd) || 0 : 0;
  const costInr = logUsage(db, 'claude', model, usd, res.usage?.input_tokens || 0, res.usage?.output_tokens || 0);
  return { data: res.structured_output as T, model, costInr };
}

async function viaGemini<T>(db: StudioDatabase, req: WriteRequest, wanted: string): Promise<WriteResult<T>> {
  const model = resolveTextModel(wanted || db.brandSettings.textModel);
  const res = await getClient().models.generateContent({
    model,
    contents: req.prompt,
    config: { systemInstruction: req.system, responseMimeType: 'application/json', responseJsonSchema: req.schema },
  });
  const usage = recordUsage(db, model, 'kit_script', res.usageMetadata?.promptTokenCount || 0, res.usageMetadata?.candidatesTokenCount || 0);
  return { data: parseJson<T>(res.text || ''), model, costInr: usage.estimatedCostInr };
}

function parseJson<T>(text: string): T {
  const body = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(body) as T;
  } catch {
    throw new Error('The model returned a broken answer. Try again, or pick another script model.');
  }
}

async function viaOpenRouter<T>(db: StudioDatabase, req: WriteRequest, model: string): Promise<WriteResult<T>> {
  if (!model) throw new Error('Choose which OpenRouter model should write the script.');
  const res = await fetchWithTimeout(
    `${resolveOpenRouterBaseUrl()}/chat/completions`,
    {
      method: 'POST',
      headers: buildOpenRouterHeaders(getOpenRouterApiKey()),
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.prompt },
        ],
        max_tokens: 12_000,
        response_format: { type: 'json_schema', json_schema: { name: 'result', strict: true, schema: req.schema } },
        provider: { require_parameters: true },
      }),
    },
    TIMEOUT_MS
  );
  const json = (await res.json().catch(() => ({}))) as {
    model?: string;
    choices?: Array<{ message?: { content?: string }; finish_reason?: string }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number; cost?: number };
    error?: { message?: string };
  };
  if (!res.ok || json.error) throw new Error(`OpenRouter: ${json.error?.message || `request failed (HTTP ${res.status}).`}`);
  // Log before parsing: a broken answer has still been paid for.
  const costInr = logUsage(
    db, 'openrouter', json.model || model, Number(json.usage?.cost) || 0, json.usage?.prompt_tokens || 0, json.usage?.completion_tokens || 0
  );
  if (json.choices?.[0]?.finish_reason === 'length') throw new Error('The model ran out of room before finishing. Pick another script model.');
  return { data: parseJson<T>(json.choices?.[0]?.message?.content || ''), model: json.model || model, costInr };
}

/** Asks the owner's chosen script model for JSON that matches the schema. */
export async function writeJson<T>(db: StudioDatabase, choice: ModelChoice, req: WriteRequest): Promise<WriteResult<T>> {
  const guard = checkBudgetAndLimits(db);
  if (!guard.allowed) throw new Error(guard.reason || 'Daily limit reached.');
  choice = writerFor(db, choice);
  switch (choice.provider) {
    case 'vaaya': {
      const { text, costInr } = await vaayaText(db, choice.model, req.system, req.prompt, req.schema);
      return { data: parseJson<T>(text), model: choice.model, costInr };
    }
    case 'claude-subscription':
      return viaClaude<T>(db, req, false, choice.model);
    case 'claude-api':
      return viaClaude<T>(db, req, true, choice.model);
    case 'gemini':
      return viaGemini<T>(db, req, choice.model);
    case 'openrouter':
      return viaOpenRouter<T>(db, req, choice.model);
    default:
      throw new Error('That provider cannot write scripts. Choose another script model.');
  }
}
