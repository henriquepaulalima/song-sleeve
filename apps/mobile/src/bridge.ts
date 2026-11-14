/**
 * The page's link to the Go core on Android (apps/desktop/mobile): the native
 * plugin starts the core and returns its loopback port and a per-launch key; every
 * call carries the key, and the core's events arrive as plugin events. Same
 * exports as the desktop bridge, which this module replaces in the Android build.
 */
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { ApiError, type ErrorCode } from '@song-sleeve/core';

export type { ShellState } from '@desktop/bridge';

interface CorePlugin {
  start(): Promise<{ port: number; key: string }>;
  /** The Song Sleeve folder (a SAF tree grant) and where it is. */
  folderStatus(): Promise<{ granted: boolean; path: string }>;
  chooseFolder(): Promise<{ granted: boolean; path: string }>;
  /** The system picker for songs (files, or a folder read recursively): content URIs. */
  pickFiles(opts: { folder: boolean }): Promise<{ paths: string[] }>;
  addListener(event: 'shell', cb: (e: { name: string; data: string }) => void): Promise<PluginListenerHandle>;
}

export const Core = registerPlugin<CorePlugin>('SongSleeveCore');

const KEY_HEADER = 'X-Song-Sleeve-Key';
let started: Promise<{ base: string; key: string }> | null = null;

function core() {
  started ??= Core.start().then(({ port, key }) => ({ base: `http://127.0.0.1:${port}`, key }));
  return started;
}

async function coreFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const { base, key } = await core();
  const headers = new Headers(init.headers);
  headers.set(KEY_HEADER, key);
  // The core holds the session; no cookies cross to it (the web client's
  // credentialed mode would need a credentialed CORS grant).
  return fetch(base + path, { ...init, headers, credentials: 'omit' });
}

export async function local<T>(method: 'GET' | 'POST' | 'PUT', path: string, body?: unknown): Promise<T> {
  // The system pickers need the activity, so Android picks here, not in the core.
  if (path === '/pick') {
    const r = await Core.pickFiles({ folder: !!(body as { folder?: boolean } | undefined)?.folder });
    return { paths: r.paths.length ? r.paths : null } as T;
  }
  const res = await coreFetch('/local' + path, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = data?.error ?? {};
    throw new ApiError((e.code ?? 'internal') as ErrorCode, e.message ?? res.statusText, res.status, data);
  }
  return data as T;
}

export function onShell(name: string, cb: (data: unknown) => void): () => void {
  let handle: PluginListenerHandle | null = null;
  let stopped = false;
  void Core.addListener('shell', (e) => {
    if (e.name !== name) return;
    let data: unknown = null;
    try {
      data = JSON.parse(e.data);
    } catch {
      /* no payload */
    }
    cb(data);
  }).then((h) => {
    if (stopped) void h.remove();
    else handle = h;
  });
  return () => {
    stopped = true;
    void handle?.remove();
  };
}

/**
 * fetch for the API client: its relative /api URLs go to the core, which answers
 * 504 + X-Song-Sleeve-Unknown when a request was sent but got no answer; the
 * client must see that as a network failure so it keeps the request ID (R-MUT-4).
 */
export const shellFetch: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.pathname + input.search : input.url;
  const res = await coreFetch(url.startsWith('http') ? new URL(url).pathname + new URL(url).search : url, init);
  if (res.headers.get('X-Song-Sleeve-Unknown')) throw new TypeError('Failed to fetch');
  return res;
};
