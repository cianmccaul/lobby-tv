import { isOpen, localParts, type Hours } from "./hours.ts";
import { PRACTICE } from "./brand.ts";

/**
 * "Next free appointments" for the demo: made-up times that look real. Each service gets a slot a little way ahead,
 * on a quarter hour, inside opening hours (rolling on to the next open day), and stable for the rest of the day so
 * the TV doesn't flicker between feeds. A real practice would read these from its booking system instead.
 */
const STEP = 15 * 60_000;
/** How far ahead each service's first free slot is, before the day's own wobble. */
const LEAD_MIN = [35, 80, 20];
const MAX_DAYS = 8;

function wobble(date: string, i: number): number {
  let h = 2166136261;
  for (const c of `${date}#${i}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 0) % 4; // 0–3 quarter hours
}

/** The first quarter-hour at or after `from` when the practice is open for the next 30 minutes. */
export function firstOpenSlot(hours: Hours, from: Date): Date | null {
  let t = Math.ceil(from.getTime() / STEP) * STEP;
  const end = from.getTime() + MAX_DAYS * 86_400_000;
  for (; t < end; t += STEP) {
    if (isOpen(hours, new Date(t)) && isOpen(hours, new Date(t + 30 * 60_000 - 1))) return new Date(t);
  }
  return null;
}

export function fakeNextFree(services: string[], hours: Hours, now: Date): { label: string; at: Date }[] {
  const date = localParts(now).date;
  return services.flatMap((label, i) => {
    const lead = (LEAD_MIN[i] ?? 45 + 30 * i) + wobble(date, i) * 15;
    const at = firstOpenSlot(hours, new Date(now.getTime() + lead * 60_000));
    return at ? [{ label, at }] : [];
  });
}

/** "Today · 14:30", "Tomorrow · 09:15" or "Mon 7 Dec · 10:30", in the practice's time zone. */
export function slotLabel(at: Date, now: Date): string {
  const tz = PRACTICE.timeZone;
  const time = at.toLocaleTimeString("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const d = localParts(at).date;
  if (d === localParts(now).date) return `Today · ${time}`;
  if (d === localParts(new Date(now.getTime() + 86_400_000)).date) return `Tomorrow · ${time}`;
  const day = at.toLocaleDateString("en-IE", { timeZone: tz, weekday: "short", day: "numeric", month: "short" }).replace(",", "");
  return `${day} · ${time}`;
}
