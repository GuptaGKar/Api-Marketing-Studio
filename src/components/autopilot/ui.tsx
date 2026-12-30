import React from 'react';
import { Loader2 } from 'lucide-react';

export type Toast = (msg: string, type?: 'success' | 'error') => void;

export const inputClass =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition-shadow placeholder:text-slate-400 focus:border-orange-500 focus:outline-none focus:ring-4 focus:ring-orange-500/10 dark:border-white/15 dark:bg-[#101114] dark:text-white dark:placeholder:text-slate-500';

export function Card({ title, hint, action, children, className = '' }: {
  title?: string; hint?: string; action?: React.ReactNode; children: React.ReactNode; className?: string;
}) {
  return (
    <section className={`studio-card p-4 sm:p-6 ${className}`}>
      {(title || action) && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            {title && <h2 className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white">{title}</h2>}
            {hint && <p className="mt-0.5 max-w-2xl text-sm text-slate-500 dark:text-slate-400">{hint}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Button({ kind = 'secondary', busy, children, className = '', ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  kind?: 'primary' | 'secondary' | 'quiet' | 'danger'; busy?: boolean;
}) {
  const look = {
    primary: 'bg-[#EA580C] text-white shadow-sm shadow-orange-900/20 hover:bg-[#C2410C]',
    secondary: 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-white/20 dark:bg-transparent dark:text-slate-100 dark:hover:bg-white/10',
    quiet: 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10',
    danger: 'text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-500/10',
  }[kind];
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || busy}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:cursor-not-allowed disabled:opacity-50 ${look} ${className}`}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-semibold text-slate-800 dark:text-slate-200">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500 dark:text-slate-400">{hint}</span>}
    </label>
  );
}

export function Choice({ on, onClick, children, disabled }: { on: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-10 rounded-xl border px-3.5 py-2 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 disabled:opacity-50 ${
        on
          ? 'border-[#EA580C] bg-orange-50 text-[#9A3412] dark:bg-orange-500/15 dark:text-orange-300'
          : 'border-slate-200 text-slate-700 hover:border-slate-300 dark:border-white/15 dark:text-slate-300'
      }`}
    >
      {children}
    </button>
  );
}

const TONES = {
  good: 'bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-300',
  warn: 'bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-200',
  bad: 'bg-red-50 text-red-800 dark:bg-red-500/15 dark:text-red-300',
  info: 'bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-slate-300',
};

export function Tag({ tone = 'info', children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${TONES[tone]}`}>{children}</span>;
}

export function Note({ tone = 'info', children }: { tone?: keyof typeof TONES; children: React.ReactNode }) {
  return <div className={`rounded-xl px-4 py-3 text-sm ${TONES[tone]}`}>{children}</div>;
}

export const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Something went wrong.');
export const rupees = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: n < 10 ? 2 : 0 })}`;

/** A price for one unit, such as a second or a picture. It keeps its paise, because it is multiplied. */
export const unitPrice = (n: number) => `₹${n.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

/** A text box that edits a list, one item per line. */
export function LinesField({ label, hint, value, onChange, rows = 3 }: {
  label: string; hint?: string; value: string[]; onChange: (v: string[]) => void; rows?: number;
}) {
  return (
    <Field label={label} hint={hint}>
      <textarea className={inputClass} rows={rows} value={value.join('\n')} onChange={(e) => onChange(e.target.value.split('\n'))} />
    </Field>
  );
}
