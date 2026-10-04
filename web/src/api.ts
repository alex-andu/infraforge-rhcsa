/** Thin JSON client for the InfraForge API. Session cookie only; the browser never holds infrastructure secrets. */
import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) { super(message); this.status = status; }
}

export async function api<T>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const init: RequestInit = { method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'), credentials: 'same-origin', headers: {} };
  if (opts.body !== undefined) { init.body = JSON.stringify(opts.body); (init.headers as Record<string, string>)['content-type'] = 'application/json'; }
  else if (init.method === 'POST') { init.body = '{}'; (init.headers as Record<string, string>)['content-type'] = 'application/json'; }
  let res: Response;
  try { res = await fetch(path, init); } catch { throw new ApiError('Serverul InfraForge nu poate fi contactat.', 0); }
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { error: text.slice(0, 200) }; }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/')) window.dispatchEvent(new Event('ifr:unauthorized'));
    throw new ApiError((data as { error?: string })?.error ?? `HTTP ${res.status}`, res.status);
  }
  return data as T;
}

export const post = <T = { ok: true }>(path: string, body?: unknown) => api<T>(path, { method: 'POST', body: body ?? {} });

export interface Loaded<T> { data: T | undefined; error: string | null; loading: boolean; reload: () => Promise<void>; setData: (d: T) => void }

/** Fetches `path` (null = skip) and re-fetches when it changes. Optional polling interval in ms. */
export function useApi<T>(path: string | null, pollMs?: number | ((d: T | undefined) => number | null)): Loaded<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(!!path);
  const current = useRef(path);
  current.current = path;
  const dataRef = useRef<T | undefined>(undefined);

  const reload = useCallback(async () => {
    if (!path) return;
    try {
      const d = await api<T>(path);
      if (current.current !== path) return;
      dataRef.current = d;
      setData(d);
      setError(null);
    } catch (e) {
      if (current.current === path) setError((e as Error).message);
    } finally {
      if (current.current === path) setLoading(false);
    }
  }, [path]);

  useEffect(() => {
    setLoading(!!path);
    setData(undefined);
    dataRef.current = undefined;
    setError(null);
    void reload();
  }, [reload, path]);

  useEffect(() => {
    if (!pollMs || !path) return;
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const ms = typeof pollMs === 'function' ? pollMs(dataRef.current) : pollMs;
      if (ms === null || stop) { timer = setTimeout(tick, 5000); return; }
      timer = setTimeout(async () => { if (!stop && document.visibilityState === 'visible') await reload(); if (!stop) tick(); }, ms);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [pollMs, path, reload]);

  return { data, error, loading, reload, setData: (d: T) => { dataRef.current = d; setData(d); } };
}
