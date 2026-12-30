import React, { useState } from 'react';
import { Lock, ShieldCheck } from 'lucide-react';
import { apiFetch, setStoredToken } from '../lib/api';
import type { StudioSessionInfo } from '../types/studio';

interface AuthGateProps {
  supabaseAuthConfigured: boolean;
  needsPasswordSetup: boolean;
  needsSetupCode: boolean;
  onAuthenticated: (session: StudioSessionInfo) => void;
}

export function AuthGate({
  supabaseAuthConfigured,
  needsPasswordSetup,
  needsSetupCode,
  onAuthenticated,
}: AuthGateProps) {
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('Balaji Store Owner');
  const [supabaseAccessToken, setSupabaseAccessToken] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLocalLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ session: StudioSessionInfo; token: string }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password, name, code }),
      });
      setStoredToken(res.token);
      onAuthenticated(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSupabaseLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ session: StudioSessionInfo; token: string }>('/api/auth/supabase-login', {
        method: 'POST',
        body: JSON.stringify({ accessToken: supabaseAccessToken }),
      });
      setStoredToken(res.token);
      onAuthenticated(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Supabase JWT verification failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F8FAFC] px-4 py-12 dark:bg-[#101114]">
      <div className="w-full max-w-md studio-card p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EA580C] text-lg font-bold text-white">
            B
          </div>
          <div>
            <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Balaji AI Marketing Studio
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Private Store Operations Console · Admin Access Only
            </p>
          </div>
        </div>

        <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-orange-500" />
          <span>
            {needsPasswordSetup
              ? 'First time here: choose the owner password you will use from now on (at least 10 characters).'
              : 'Sign in with the owner password.'}
          </span>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            {error}
          </div>
        )}

        <form onSubmit={handleLocalLogin} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Operator Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {needsPasswordSetup ? 'Create Owner Password' : 'Owner Password'}
            </label>
            <input
              type="password"
              required
              autoComplete={needsPasswordSetup ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
          </div>
          {needsPasswordSetup && needsSetupCode && (
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Setup code (first time only)
              </label>
              <input
                type="text"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus:border-orange-500 focus:outline-none dark:border-white/15 dark:bg-[#101114] dark:text-white"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[#EA580C] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#C2410C] disabled:opacity-50"
          >
            <Lock className="h-4 w-4" />
            {loading ? 'Signing in...' : 'Open Marketing Studio'}
          </button>
        </form>

        {supabaseAuthConfigured && (
          <form onSubmit={handleSupabaseLogin} className="mt-6 space-y-3 border-t border-slate-200 pt-5 dark:border-white/10">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Or Verify Existing Supabase Auth JWT
            </label>
            <input
              type="password"
              placeholder="Paste Supabase session access_token"
              value={supabaseAccessToken}
              onChange={(e) => setSupabaseAccessToken(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 focus:border-orange-500 focus:outline-none dark:border-white/15 dark:bg-[#101114] dark:text-white"
            />
            <button
              type="submit"
              disabled={loading || !supabaseAccessToken}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-white/15 dark:text-slate-200 dark:hover:bg-white/5"
            >
              Verify Supabase Session
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
