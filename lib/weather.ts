import { weatherLine } from "../core/weather.ts";

/**
 * "9° · light rain" for the Welcome slide, from Open-Meteo (free, no key), at most every 30 minutes per server
 * instance. Null whenever it can't be had: the slide simply leaves the weather out. The practice is fictional; the
 * weather is Dublin's (its time zone).
 */
const WHERE = { lat: 53.35, lon: -6.26 };
const FRESH_MS = 30 * 60_000;
let cache: { at: number; line: string | null } | null = null;

export async function currentWeather(now = Date.now()): Promise<string | null> {
  if (cache && now - cache.at < (cache.line ? FRESH_MS : 5 * 60_000)) return cache.line;
  let line: string | null = null;
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${WHERE.lat}&longitude=${WHERE.lon}&current=temperature_2m,weather_code&timezone=Europe%2FDublin`;
    const r = await fetch(url, { signal: AbortSignal.timeout(3000) });
    if (r.ok) line = weatherLine(await r.json());
  } catch {
    line = null;
  }
  cache = { at: now, line: line ?? cache?.line ?? null };
  return cache.line;
}
