/**
 * Rate limits for the public demo (no accounts): fixed windows counted in Redis, or in memory for the TV and remote's
 * frequent asks (an extra Redis call each time would double their cost). Pure parts, unit-tested.
 */
export type Limit = { max: number; windowS: number };
export const LIMITS = {
  /** New rooms, per visitor (IP). */
  createRoom: { max: 12, windowS: 600 },
  /** Typed codes, per visitor: slows down anyone guessing codes. */
  pair: { max: 20, windowS: 600 },
  /** Remote presses, per room. */
  command: { max: 240, windowS: 60 },
  /** Admin saves, per room. */
  save: { max: 90, windowS: 60 },
  /** The TV's and remote's asks, per room (memory, per server instance). */
  poll: { max: 360, windowS: 60 },
} satisfies Record<string, Limit>;
export type Bucket = keyof typeof LIMITS;

export const windowKey = (bucket: Bucket, who: string, now: number) => `lobby:rl:${bucket}:${who}:${Math.floor(now / 1000 / LIMITS[bucket].windowS)}`;
/** Seconds until the current window ends: what Retry-After says. */
export const retryAfter = (bucket: Bucket, now: number) => {
  const w = LIMITS[bucket].windowS;
  return Math.max(1, w - (Math.floor(now / 1000) % w));
};

/** A counter per key that forgets old windows. */
export class MemoryCounter {
  private hits = new Map<string, { n: number; until: number }>();
  hit(key: string, windowS: number, now: number): number {
    const cur = this.hits.get(key);
    if (cur && cur.until > now) {
      cur.n += 1;
      return cur.n;
    }
    if (this.hits.size > 5000) for (const [k, v] of this.hits) if (v.until <= now) this.hits.delete(k);
    this.hits.set(key, { n: 1, until: now + windowS * 1000 });
    return 1;
  }
}
