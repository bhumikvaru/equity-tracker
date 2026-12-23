// Tiny in-memory TTL cache so we don't hammer Yahoo / Google on every page load.
// Lives on globalThis so it survives dev hot-reloads.

type Entry = { at: number; value: Promise<unknown> };
const g = globalThis as unknown as { __ledgerCache?: Map<string, Entry> };
const store = (g.__ledgerCache ??= new Map());

export function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const hit = store.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as Promise<T>;
  const value = fn().catch((err) => {
    store.delete(key); // don't cache failures
    throw err;
  });
  store.set(key, { at: Date.now(), value });
  return value;
}

export function clearCache() {
  store.clear();
}

/** Run async tasks with limited concurrency. */
export async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx]);
    }
  });
  await Promise.all(workers);
  return out;
}

export const MIN = 60_000;
export const HOUR = 60 * MIN;
