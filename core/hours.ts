import { PRACTICE } from "./brand.ts";

/**
 * Opening hours in the practice's own time zone. Pure, unit-tested (tests/schedule.test.ts).
 */
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type Day = (typeof DAYS)[number];
export const DAY_NAME: Record<Day, string> = { mon: "Monday", tue: "Tuesday", wed: "Wednesday", thu: "Thursday", fri: "Friday", sat: "Saturday", sun: "Sunday" };
/** "08:30"–"18:00", or null for closed. */
export type OpenSpan = { open: string; close: string };
export type Hours = Record<Day, OpenSpan | null>;

export const DEFAULT_HOURS: Hours = {
  mon: { open: "08:30", close: "18:00" },
  tue: { open: "08:30", close: "18:00" },
  wed: { open: "08:30", close: "18:00" },
  thu: { open: "08:30", close: "20:00" },
  fri: { open: "08:30", close: "17:00" },
  sat: { open: "09:00", close: "13:00" },
  sun: null,
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Stored hours made safe: a missing day keeps its default, an odd one too; null means closed. */
export function normaliseHours(v: unknown, fallback: Hours = DEFAULT_HOURS): Hours {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out = {} as Hours;
  for (const day of DAYS) {
    if (!(day in o)) {
      out[day] = fallback[day];
      continue;
    }
    const h = o[day] as { open?: unknown; close?: unknown } | null;
    if (h === null) {
      out[day] = null;
      continue;
    }
    const open = String(h?.open ?? ""), close = String(h?.close ?? "");
    out[day] = HHMM.test(open) && HHMM.test(close) && open < close ? { open, close } : fallback[day];
  }
  return out;
}

/** Wall-clock parts of an instant in the practice's time zone. */
export function localParts(at: Date, timeZone: string = PRACTICE.timeZone): { day: Day; hhmm: string; date: string; hour: number } {
  const f = new Intl.DateTimeFormat("en-GB", { timeZone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(at).map((x) => [x.type, x.value]));
  return { day: String(p.weekday).toLowerCase().slice(0, 3) as Day, hhmm: `${p.hour}:${p.minute}`, date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

/** Is the practice open at this instant? */
export function isOpen(hours: Hours, at: Date): boolean {
  const { day, hhmm } = localParts(at);
  const h = hours[day];
  return !!h && hhmm >= h.open && hhmm < h.close;
}

/** Should the TV be blank right now? Only when the owner asked for it and the practice is closed. */
export function isBlank(hours: Hours | null, at: Date): boolean {
  return !!hours && !isOpen(hours, at);
}

export function greeting(at: Date): "morning" | "afternoon" | "evening" {
  const { hour } = localParts(at);
  return hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening";
}
