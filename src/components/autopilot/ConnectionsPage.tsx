import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import type { StudioKey } from '../../../server/secrets.ts';
import type { MetaIntegrationState, WhatsAppOptInContact } from '../../../server/types.ts';
import { apiFetch } from '../../lib/api';
import { Button, Card, Field, Note, Tag, errorText, inputClass, type Toast } from './ui';

interface Connections {
  keys: Record<StudioKey, { set: boolean; hint: string }>;
  meta: MetaIntegrationState;
  metaAppReady: boolean;
  redirectUri: string;
  baseUrl: string;
  pictures: 'supabase' | 'address' | null;
  whatsapp: { configured: boolean; template: string; enabled: boolean; ready: boolean; recipients: number };
  contacts: WhatsAppOptInContact[];
}

function KeyRow({ name, label, hint, state, onSaved, onToast, secret = true }: {
  name: StudioKey; label: string; hint: string; state: { set: boolean; hint: string }; onSaved: () => Promise<void>; onToast: Toast; secret?: boolean;
}) {
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (next: string) => {
    setBusy(true);
    try {
      await apiFetch('/api/connections/keys', { method: 'PUT', body: JSON.stringify({ name, value: next }) });
      setValue('');
      await onSaved();
      onToast(next ? `${label} saved.` : `${label} removed.`);
    } catch (err) {
      onToast(errorText(err), 'error');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="py-3">
      <div className="mb-1 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-slate-900 dark:text-white">{label}</span>
        {state.set ? <Tag tone="good">{state.hint || 'Saved'}</Tag> : <Tag>Not set</Tag>}
        {state.set && <button type="button" className="text-xs font-semibold text-slate-500 underline underline-offset-2 hover:text-red-600" onClick={() => save('')}>Remove</button>}
      </div>
      <p className="mb-2 text-sm text-slate-500 dark:text-slate-400">{hint}</p>
      <div className="flex gap-2">
        <input aria-label={label} type={secret ? 'password' : 'text'} autoComplete="off" className={inputClass} placeholder={state.set ? 'Enter a new value to replace it' : 'Paste it here'} value={value} onChange={(e) => setValue(e.target.value)} />
        <Button busy={busy} disabled={!value.trim()} onClick={() => save(value.trim())}>Save</Button>
      </div>
    </div>
  );
}

export function ConnectionsPage({ onChanged, onToast }: { onChanged: () => Promise<void>; onToast: Toast }) {
  const [data, setData] = useState<Connections | null>(null);
  const [error, setError] = useState('');
  const [contact, setContact] = useState({ name: '', phone: '', area: '', agreed: false });
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<Connections>('/api/connections'));
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  const reload = useCallback(async () => {
    await Promise.all([load(), onChanged()]);
  }, [load, onChanged]);
  useEffect(() => void load(), [load]);

  useEffect(() => {
    const listen = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'META_OAUTH_SUCCESS') {
        onToast('Facebook and Instagram are connected.');
        void reload();
      }
      if (e.data?.type === 'META_OAUTH_ERROR') onToast(String(e.data.error), 'error');
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, [onToast, reload]);

  if (error) return <Note tone="bad">{error}</Note>;
  if (!data) return <p className="text-sm text-slate-500">Checking your connections...</p>;

  const act = async (work: () => Promise<unknown>, done?: string) => {
    try {
      await work();
      await reload();
      if (done) onToast(done);
    } catch (err) {
      onToast(errorText(err), 'error');
    }
  };
  const connectMeta = async () => {
    // Opened before waiting, otherwise the browser blocks the window.
    const popup = window.open('', 'meta_oauth', 'width=640,height=740');
    try {
      const { url } = await apiFetch<{ url: string }>('/api/connections/meta-link');
      if (popup) popup.location.href = url;
      else window.location.href = url;
    } catch (err) {
      popup?.close();
      onToast(errorText(err), 'error');
    }
  };
  const key = (name: StudioKey, label: string, hint: string, secret = true) => (
    <KeyRow name={name} label={label} hint={hint} secret={secret} state={data.keys[name]} onSaved={reload} onToast={onToast} />
  );

  return (
    <div className="space-y-5">
      <Card title="AI providers" hint="One of the first two is enough for text, pictures, video and voice. Keys stay on this computer and are never shown again.">
        <div className="divide-y divide-slate-100 dark:divide-white/10">
          {key('OPENROUTER_API_KEY', 'OpenRouter', 'The biggest choice of text, picture, video and voice models. Paid in dollars, with a card that works abroad. Create a key at openrouter.ai/keys.')}
          {key('VAAYA_API_KEY', 'Vaaya, paid in rupees', 'An Indian service. Recharge from ₹99 by UPI, no international card needed. Text models of OpenRouter, a smaller choice of picture and video models, and Hindi voices. Create a key at vaaya.ai/media-api/key.')}
          {key('GEMINI_API_KEY', 'Google Gemini', 'Only if you want to use Google directly. Create a key at aistudio.google.com.')}
          {key('ANTHROPIC_API_KEY', 'Anthropic', 'Only if other people will use this studio, or you want API billing. It connects straight to Anthropic.')}
          {key('DASHSCOPE_API_KEY', 'Alibaba Model Studio', 'Only if you want to use Qwen directly.')}
        </div>
      </Card>

      <Card
        title="Facebook and Instagram"
        hint="Posts go out through Meta's official service."
        action={data.meta.connected ? <Tag tone="good">Connected</Tag> : <Tag>Not connected</Tag>}
      >
        {data.meta.connected ? (
          <div className="space-y-3">
            <Field label="Page that posts">
              <select className={inputClass} value={data.meta.pageId} onChange={(e) => act(() => apiFetch('/api/connections/meta-page', { method: 'POST', body: JSON.stringify({ pageId: e.target.value }) }), 'Page changed.')}>
                {data.meta.availablePages?.map((p) => <option key={p.id} value={p.id}>{p.name}{p.instagramUsername ? ` + Instagram @${p.instagramUsername}` : ' (no Instagram linked)'}</option>)}
              </select>
            </Field>
            {!data.meta.instagramAccountId && <Note tone="warn">This Page has no Instagram professional account. In the Instagram app, switch to a Business account and link it to this Page, then connect again.</Note>}
            <div className="flex flex-wrap gap-2">
              <Button onClick={connectMeta}>Connect again</Button>
              <Button kind="danger" onClick={() => act(() => apiFetch('/api/meta/disconnect', { method: 'POST' }), 'Disconnected.')}>Disconnect</Button>
            </div>
          </div>
        ) : (
          <ol className="list-decimal space-y-3 pl-5 text-sm text-slate-700 marker:font-semibold dark:text-slate-300">
            <li>At developers.facebook.com, create a Business app. Add "Facebook Login for Business" and the Instagram API.</li>
            <li>
              In its login settings, add this redirect address:
              <span className="mt-1.5 flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-slate-100 px-2 py-1 text-xs dark:bg-white/10">{data.redirectUri}</code>
                <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-[#C2410C] dark:text-orange-300" onClick={() => void navigator.clipboard.writeText(data.redirectUri).then(() => setCopied(true))}>
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? 'Copied' : 'Copy'}
                </button>
              </span>
            </li>
            <li>
              Copy the App ID and App Secret here.
              {key('META_APP_ID', 'App ID', 'A number, shown at the top of your Meta app.', false)}
              {key('META_APP_SECRET', 'App Secret', 'Under App settings, Basic.')}
            </li>
            <li>Switch the app to Live, so people other than you can see the posts.</li>
            <li><Button kind="primary" disabled={!data.metaAppReady} onClick={connectMeta}>Connect Facebook and Instagram</Button></li>
          </ol>
        )}
      </Card>

      <Card
        title="Picture link for Instagram"
        hint="Instagram collects pictures from a web address. Reels do not need this."
        action={data.pictures ? <Tag tone="good">Ready</Tag> : <Tag tone="warn">Needed for posts and stories</Tag>}
      >
        {data.pictures === 'supabase' && <p className="text-sm text-slate-600 dark:text-slate-300">Pictures are placed in the public "marketing-published" folder of your Supabase project just before posting.</p>}
        {data.pictures === 'address' && <p className="text-sm text-slate-600 dark:text-slate-300">Instagram collects each picture from {data.baseUrl} with a private link that works for one hour.</p>}
        <div className="divide-y divide-slate-100 dark:divide-white/10">
          {key('SUPABASE_SERVICE_ROLE_KEY', 'Supabase service key', 'The simplest way if your shop already uses Supabase. Run the setup SQL from Settings first. This key has full access to your project, so keep it private.')}
          {key('APP_URL', 'Public address of this studio', 'Only if the studio runs online with its own https address.', false)}
        </div>
      </Card>

      <Card
        title="WhatsApp"
        hint="There is no official way to post a WhatsApp Status automatically, so each piece has a share button for that. This section is for sending messages to customers who agreed."
        action={data.whatsapp.ready ? <Tag tone="good">Ready</Tag> : <Tag>{data.whatsapp.configured ? 'Almost ready' : 'Not connected'}</Tag>}
      >
        <div className="divide-y divide-slate-100 dark:divide-white/10">
          {key('WHATSAPP_PHONE_NUMBER_ID', 'Phone number ID', 'From the WhatsApp page of your Meta app. It is not your phone number.', false)}
          {key('WHATSAPP_ACCESS_TOKEN', 'Access token', 'A permanent token of a system user with WhatsApp permission.')}
          {key('WHATSAPP_TEMPLATE_NAME', 'Approved template name', 'Create a Marketing template with an image header and a body that contains {{1}}. The message text goes there.', false)}
          {key('WHATSAPP_TEMPLATE_LANGUAGE', 'Template language code', 'Leave empty for hi (Hindi). For example en or en_US.', false)}
        </div>
        <label className="mt-3 flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#EA580C]" checked={data.whatsapp.enabled} onChange={(e) => act(() => apiFetch('/api/connections/whatsapp', { method: 'PUT', body: JSON.stringify({ enabled: e.target.checked }) }))} />
          <span>Allow paid messages. Meta charges for every marketing message it delivers. You still approve each send.</span>
        </label>

        <h3 className="mt-6 text-sm font-bold text-slate-900 dark:text-white">Customers who agreed to messages ({data.whatsapp.recipients})</h3>
        <div className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_1fr_auto]">
          <input aria-label="Customer name" className={inputClass} placeholder="Name" value={contact.name} onChange={(e) => setContact({ ...contact, name: e.target.value })} />
          <input aria-label="Mobile number" className={inputClass} placeholder="Mobile number" inputMode="tel" value={contact.phone} onChange={(e) => setContact({ ...contact, phone: e.target.value })} />
          <input aria-label="Area" className={inputClass} placeholder="Area" value={contact.area} onChange={(e) => setContact({ ...contact, area: e.target.value })} />
          <Button disabled={!contact.name || !contact.phone || !contact.agreed} onClick={() => act(async () => {
            await apiFetch('/api/contacts', { method: 'POST', body: JSON.stringify(contact) });
            setContact({ name: '', phone: '', area: '', agreed: false });
          }, 'Customer added.')}>Add</Button>
        </div>
        <label className="mt-2 flex items-start gap-2.5 text-sm text-slate-700 dark:text-slate-300">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-[#EA580C]" checked={contact.agreed} onChange={(e) => setContact({ ...contact, agreed: e.target.checked })} />
          <span>This customer agreed to receive offers on WhatsApp.</span>
        </label>
        <ul className="mt-3 divide-y divide-slate-100 dark:divide-white/10">
          {data.contacts.map((c) => (
            <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
              <span className="min-w-0 flex-1 truncate text-slate-800 dark:text-slate-200">{c.name} <span className="text-slate-500">{c.phoneMasked}{c.area ? `, ${c.area}` : ''}</span></span>
              <Tag tone={c.canReceive ? 'good' : 'info'}>{c.canReceive ? 'Will receive' : c.optedIn ? 'No full number' : 'Opted out'}</Tag>
              <button type="button" aria-label={`Remove ${c.name}`} className="rounded p-1.5 text-slate-400 hover:text-red-600" onClick={() => act(() => apiFetch(`/api/contacts/${c.id}`, { method: 'DELETE' }))}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
