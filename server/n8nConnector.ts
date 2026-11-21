import crypto from 'node:crypto';
import type { N8nIntegrationState } from './types.ts';

export function signN8nPayload(payloadJson: string, secret: string): string {
  return crypto.createHmac('sha256', secret).update(payloadJson).digest('hex');
}

export function verifyN8nInboundSignature(payloadJson: string, signatureHeader?: string): boolean {
  const secret = process.env.N8N_WEBHOOK_SECRET;
  if (!secret) {
    return false;
  }
  if (!signatureHeader) {
    return false;
  }
  const cleanSig = signatureHeader.replace(/^sha256=/, '').trim();
  const expected = signN8nPayload(payloadJson, secret);
  try {
    return crypto.timingSafeEqual(Buffer.from(cleanSig), Buffer.from(expected));
  } catch {
    return false;
  }
}

export async function triggerN8nWorkflow(
  n8nState: N8nIntegrationState,
  workflowKey: N8nIntegrationState['workflows'][number]['key'],
  payload: Record<string, unknown>
): Promise<{ ok: boolean; jobId?: string; message: string }> {
  const baseUrl = (n8nState.webhookBaseUrl || process.env.N8N_WEBHOOK_BASE_URL || '').replace(/\/$/, '');
  const workflow = n8nState.workflows.find((w) => w.key === workflowKey);

  if (!baseUrl) {
    if (workflow) {
      workflow.lastStatus = 'NOT_CONFIGURED';
      workflow.lastMessage = 'Set N8N Webhook Base URL in Integrations to dispatch live webhook jobs.';
    }
    return {
      ok: false,
      message: 'n8n Webhook Base URL is not configured. Configure it in Integrations or Automation Workflows.',
    };
  }

  const idempotencyKey = `balaji-${workflowKey}-${crypto.randomUUID().slice(0, 12)}`;
  const bodyObj = {
    workflowKey,
    idempotencyKey,
    triggeredAt: new Date().toISOString(),
    payload,
  };
  const bodyJson = JSON.stringify(bodyObj);
  const secret = process.env.N8N_WEBHOOK_SECRET || '';
  const signature = secret ? `sha256=${signN8nPayload(bodyJson, secret)}` : '';

  try {
    const endpoint = `${baseUrl}/balaji/${workflowKey.replace(/_/g, '-')}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Idempotency-Key': idempotencyKey,
        ...(signature ? { 'X-Balaji-Signature': signature } : {}),
      },
      body: bodyJson,
    });

    if (!res.ok) {
      const errText = await res.text();
      if (workflow) {
        workflow.lastStatus = 'ERROR';
        workflow.lastTriggeredAt = new Date().toISOString();
        workflow.lastMessage = `HTTP ${res.status}: ${errText.slice(0, 140)}`;
      }
      return { ok: false, message: `n8n returned HTTP ${res.status}: ${errText.slice(0, 140)}` };
    }

    if (workflow) {
      workflow.lastStatus = 'SUCCESS';
      workflow.lastTriggeredAt = new Date().toISOString();
      workflow.lastJobId = idempotencyKey;
      workflow.lastMessage = 'Dispatched to n8n webhook.';
    }
    return { ok: true, jobId: idempotencyKey, message: `Triggered "${workflow?.name || workflowKey}" (${idempotencyKey}).` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Network error calling n8n webhook.';
    if (workflow) {
      workflow.lastStatus = 'ERROR';
      workflow.lastTriggeredAt = new Date().toISOString();
      workflow.lastMessage = msg;
    }
    return { ok: false, message: msg };
  }
}
