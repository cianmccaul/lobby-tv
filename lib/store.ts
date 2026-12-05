/**
 * The little bit of key-value storage Lobby needs, with expiring keys. In production it's Upstash Redis
 * (lib/upstash.ts, from UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN). MemoryStore is for tests and local
 * end-to-end runs only (LOBBY_STORE=memory): it lives in one server process, so it can't work across Vercel's.
 */
export interface Store {
  kind: "redis" | "memory";
  get<T>(key: string): Promise<T | null>;
  /** Several keys in one call (one Redis command). */
  mget<T extends unknown[]>(...keys: string[]): Promise<T>;
  /** False when `nx` is set and the key already exists. */
  set(key: string, value: unknown, opts: { ex: number; nx?: boolean }): Promise<boolean>;
  expire(keys: string[], seconds: number): Promise<void>;
  /** Adds one and returns the new count, starting a window of `seconds` on the first hit. */
  incr(key: string, seconds: number): Promise<number>;
}

export class MemoryStore implements Store {
  kind = "memory" as const;
  private data = new Map<string, { v: string; until: number }>();
  private now: () => number;
  constructor(now: () => number = Date.now) {
    this.now = now;
  }
  private live(key: string) {
    const e = this.data.get(key);
    if (!e) return null;
    if (e.until <= this.now()) {
      this.data.delete(key);
      return null;
    }
    return e;
  }
  async get<T>(key: string) {
    const e = this.live(key);
    return e ? (JSON.parse(e.v) as T) : null;
  }
  async mget<T extends unknown[]>(...keys: string[]) {
    return keys.map((k) => {
      const e = this.live(k);
      return e ? JSON.parse(e.v) : null;
    }) as T;
  }
  async set(key: string, value: unknown, opts: { ex: number; nx?: boolean }) {
    if (opts.nx && this.live(key)) return false;
    this.data.set(key, { v: JSON.stringify(value), until: this.now() + opts.ex * 1000 });
    return true;
  }
  async expire(keys: string[], seconds: number) {
    for (const k of keys) {
      const e = this.live(k);
      if (e) e.until = this.now() + seconds * 1000;
    }
  }
  async incr(key: string, seconds: number) {
    const e = this.live(key);
    const n = (e ? Number(JSON.parse(e.v)) : 0) + 1;
    this.data.set(key, { v: String(n), until: e ? e.until : this.now() + seconds * 1000 });
    return n;
  }
}
