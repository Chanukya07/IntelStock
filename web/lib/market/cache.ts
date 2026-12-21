// Tiny per-instance cache for market data. Many visitors share one upstream
// fetch per key: fresh values are reused for a TTL, concurrent misses share one
// in-flight promise, and a failure is remembered for a minute so a struggling
// upstream isn't hammered. The last good value is kept as a fallback.

export const FAILURE_MEMORY_MS = 60_000;

export interface CacheEntry<V> { at: number; value: V }

export interface CacheResult<V> {
  /** The fresh value, or the last good one when the refresh failed. */
  value: V | null;
  /** When `value` was fetched (unix ms), or null when there is none. */
  at: number | null;
  /** true when `value` came from a successful fetch within the TTL (or just now). */
  fresh: boolean;
}

export class SharedCache<V> {
  private entries = new Map<string, CacheEntry<V>>();
  private inflight = new Map<string, Promise<void>>();
  private failedAt = new Map<string, number>();

  constructor(private readonly maxEntries = 1_000) {}

  peek(key: string): CacheEntry<V> | undefined {
    return this.entries.get(key);
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
    this.failedAt.clear();
  }

  private result(key: string, ttlMs: number): CacheResult<V> {
    const e = this.entries.get(key);
    if (!e) return { value: null, at: null, fresh: false };
    return { value: e.value, at: e.at, fresh: Date.now() - e.at < ttlMs };
  }

  /**
   * fetcher returns null (or throws) when the upstream has nothing; that counts as a failure.
   * The returned promise never rejects.
   */
  async get(key: string, ttlMs: number, fetcher: () => Promise<V | null>): Promise<CacheResult<V>> {
    const hit = this.entries.get(key);
    if (hit && Date.now() - hit.at < ttlMs) return { value: hit.value, at: hit.at, fresh: true };
    const failed = this.failedAt.get(key);
    if (failed != null && Date.now() - failed < FAILURE_MEMORY_MS) return this.result(key, ttlMs);

    let p = this.inflight.get(key);
    if (!p) {
      p = (async () => {
        try {
          const value = await fetcher();
          if (value == null) throw new Error("empty");
          this.failedAt.delete(key);
          this.entries.delete(key); // re-insert so the oldest entries are dropped first
          this.entries.set(key, { at: Date.now(), value });
          if (this.entries.size > this.maxEntries) {
            const oldest = this.entries.keys().next().value;
            if (oldest !== undefined) this.entries.delete(oldest);
          }
        } catch {
          this.failedAt.set(key, Date.now());
        } finally {
          this.inflight.delete(key);
        }
      })();
      this.inflight.set(key, p);
    }
    await p;
    const after = this.entries.get(key);
    // A value written by this (or the shared) fetch counts as fresh even with a tiny TTL.
    if (after && !this.failedAt.has(key)) return { value: after.value, at: after.at, fresh: true };
    return this.result(key, ttlMs);
  }
}
