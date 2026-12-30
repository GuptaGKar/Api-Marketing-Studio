import fs from 'node:fs';
import { GRAPH, graph, postJson, type GraphError } from './metaConnector.ts';
import type { StudioDatabase, WhatsAppOptInContact } from './types.ts';

/**
 * Official WhatsApp Cloud API. It can message customers who agreed to receive
 * messages, using a template Meta has approved. It has no way to post a Status,
 * so the studio offers a ready-to-share file for that instead.
 */
export function getWhatsAppStatus(db: StudioDatabase) {
  const configured = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN);
  return {
    configured,
    template: process.env.WHATSAPP_TEMPLATE_NAME || '',
    enabled: Boolean(db.brandSettings.enablePaidWhatsAppMessaging),
    ready: configured && Boolean(process.env.WHATSAPP_TEMPLATE_NAME) && Boolean(db.brandSettings.enablePaidWhatsAppMessaging),
    recipients: getRecipients(db).length,
  };
}

/** Accepts Indian mobile numbers in any common form and full international numbers. */
export function normalisePhone(raw: string): string | null {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (/^[6-9]\d{9}$/.test(digits)) return `91${digits}`;
  if (/^0[6-9]\d{9}$/.test(digits)) return `91${digits.slice(1)}`;
  if (/^91[6-9]\d{9}$/.test(digits)) return digits;
  return trimmed.startsWith('+') && digits.length >= 8 && digits.length <= 15 ? digits : null;
}

export const maskPhone = (e164: string) => `+${e164.slice(0, 2)} ${e164.slice(2, 4)}*** **${e164.slice(-3)}`;

export function getRecipients(db: StudioDatabase): WhatsAppOptInContact[] {
  return db.whatsappContacts.filter((c) => c.optedIn && c.phoneE164);
}

/** Contacts as the browser may see them: never the full number. */
export const publicContacts = (db: StudioDatabase): WhatsAppOptInContact[] =>
  db.whatsappContacts.map(({ phoneE164, ...rest }) => ({ ...rest, canReceive: Boolean(phoneE164 && rest.optedIn) }));

/** Template text may not contain line breaks, tabs or long runs of spaces. */
export const templateText = (message: string) => message.replace(/\s+/g, ' ').trim().slice(0, 1000);

/** Numbers already served are passed in, so continuing after a failure never messages anyone twice. */
export async function sendWhatsAppCampaign(
  db: StudioDatabase, file: string, message: string, alreadySent: Set<string>, onSent: (contactId: string) => void
): Promise<{ sent: number; failed: number; firstError?: string }> {
  const status = getWhatsAppStatus(db);
  if (!status.configured) throw new Error('WhatsApp is not connected.');
  if (!status.template) throw new Error('Enter the name of your approved WhatsApp template in Connections.');
  if (!status.enabled) throw new Error('Paid WhatsApp messages are switched off. Turn them on in Connections first.');
  const auth = { Authorization: `Bearer ${process.env.WHATSAPP_ACCESS_TOKEN}` };
  const from = `${GRAPH}/${process.env.WHATSAPP_PHONE_NUMBER_ID}`;

  const form = new FormData();
  form.set('messaging_product', 'whatsapp');
  form.set('file', new Blob([fs.readFileSync(file)], { type: 'image/jpeg' }), 'post.jpg');
  const media = await graph<{ id: string }>(`${from}/media`, { method: 'POST', headers: auth, body: form }, 120_000);

  let sent = 0;
  let failed = 0;
  let firstError: string | undefined;
  for (const contact of getRecipients(db)) {
    if (alreadySent.has(contact.id)) continue;
    try {
      await graph(`${from}/messages`, postJson({
        messaging_product: 'whatsapp',
        to: contact.phoneE164,
        type: 'template',
        template: {
          name: status.template,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'hi' },
          components: [
            { type: 'header', parameters: [{ type: 'image', image: { id: media.id } }] },
            { type: 'body', parameters: [{ type: 'text', text: templateText(message) }] },
          ],
        },
      }, auth));
      sent += 1;
      onSent(contact.id);
    } catch (err) {
      failed += 1;
      firstError ??= err instanceof Error ? err.message : 'Sending failed.';
      // No answer means it may have arrived. Counting it as served avoids a double message.
      if ((err as GraphError).noAnswer) onSent(contact.id);
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  return { sent, failed, firstError };
}
