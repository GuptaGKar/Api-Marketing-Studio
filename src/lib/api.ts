const TOKEN_KEY = 'balaji_studio_token';

export class ApiError extends Error {
  status: number;
  code?: string;
  hint?: string;

  constructor(message: string, status: number, code?: string, hint?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.hint = hint;
  }
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) {
      localStorage.setItem(TOKEN_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const away = 'The studio cannot be reached right now. Check that the computer is on and the studio is open, then try again.';
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers,
  }).catch((err) => {
    throw options.signal?.aborted ? err : new ApiError(away, 0);
  });

  const text = await res.text();
  let data: unknown = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    // A page instead of an answer comes from something in between, such as a link that has closed.
    data = { error: /^\s*</.test(text) ? away : text };
  }

  if (!res.ok) {
    const errObj = data as { error?: string; hint?: string; code?: string };
    const baseMsg = errObj.error || `Request failed (${res.status})`;
    const message = errObj.hint ? `${baseMsg} (${errObj.hint})` : baseMsg;
    throw new ApiError(message, res.status, errObj.code, errObj.hint);
  }

  return data as T;
}
