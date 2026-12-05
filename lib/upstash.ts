import { Redis } from "@upstash/redis";
import { MemoryStore, type Store } from "./store.ts";

/**
 * The store this deployment uses: Upstash Redis when its address and token are set (the cross-device remote works),
 * an in-process store only when LOBBY_STORE=memory (tests), else none (rooms live in the browser, and the remote works
 * between tabs on one computer).
 */
function redisStore(url: string, token: string): Store {
  const r = new Redis({ url, token, automaticDeserialization: true });
  return {
    kind: "redis",
    get: (k) => r.get(k),
    mget: <T extends unknown[]>(...keys: string[]) => r.mget(...keys) as Promise<T>,
    set: async (k, v, o) => (o.nx ? (await r.set(k, v, { ex: o.ex, nx: true })) !== null : (await r.set(k, v, { ex: o.ex }), true)),
    expire: async (keys, s) => {
      if (!keys.length) return;
      const p = r.pipeline();
      for (const k of keys) p.expire(k, s);
      await p.exec();
    },
    incr: async (k, s) => {
      const n = await r.incr(k);
      if (n === 1) await r.expire(k, s);
      return n;
    },
  };
}

const g = globalThis as unknown as { lobbyStore?: Store | null };

export function getStore(): Store | null {
  if (g.lobbyStore !== undefined) return g.lobbyStore;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  g.lobbyStore = url && token ? redisStore(url, token) : process.env.LOBBY_STORE === "memory" ? new MemoryStore() : null;
  return g.lobbyStore;
}
