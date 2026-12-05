import { DEFAULT_HOURS, normaliseHours, type Hours } from "./hours.ts";
import { fakeNextFree, slotLabel } from "./nextfree.ts";
import { PHOTOS, photoById, photoSrc, photoThumb } from "./photos.ts";
import { STATION, TRACKS, clampVolume } from "./radio.ts";

/**
 * What a room's TV shows (edited on /admin), and the feed the TV reads. The feed is built field by field from a
 * whitelist (publicFeed): tests/feed.test.ts fails if any other key reaches the screen, however the content was
 * tampered with. Pure, shared by the server (shared rooms) and the browser (rooms on one computer).
 */
export const BUILT_IN = ["welcome", "next", "numbers", "review"] as const;
export type BuiltIn = (typeof BUILT_IN)[number];
export type SlideKind = BuiltIn | "photo";
export const BUILT_IN_TITLE: Record<BuiltIn, string> = { welcome: "Welcome", next: "Next free", numbers: "Our numbers", review: "Reviews" };
export const BUILT_IN_HELP: Record<BuiltIn, string> = {
  welcome: "Greeting, clock and weather",
  next: "Next free appointments and a booking QR",
  numbers: "Award and practice numbers",
  review: "Patient reviews, one each time round",
};
const isBuiltIn = (id: string): id is BuiltIn => (BUILT_IN as readonly string[]).includes(id);
export const slideKind = (id: string): SlideKind | null => (isBuiltIn(id) ? id : photoById(id) ? "photo" : null);
export const slideTitle = (id: string) => (isBuiltIn(id) ? BUILT_IN_TITLE[id] : (photoById(id)?.title ?? "Picture"));

export type SlideEntry = { id: string; on: boolean };
export type Figure = { value: string; label: string };
export type Review = { quote: string; name: string; stars: number };
export type Content = {
  /** The running order: built-in slides by kind, pictures by library id. */
  slides: SlideEntry[];
  welcomeLine: string;
  /** "Next free" rows, up to 3. */
  services: string[];
  awardLine: string;
  awardTitle: string;
  numbers: Figure[];
  reviews: Review[];
  photoSeconds: number;
  slideSeconds: number;
  hours: Hours;
  blankOutsideHours: boolean;
  /** Lobby FM: whether it starts with the slideshow, and where the volume starts. Off by default. */
  radio: { autoStart: boolean; volume: number };
};

export const LIMITS = { welcomeLine: 120, service: 40, awardLine: 70, awardTitle: 60, figureValue: 10, figureLabel: 44, quote: 150, name: 30, services: 3, numbers: 4, reviews: 8, slides: 24 } as const;

export const DEFAULT_CONTENT: Content = {
  slides: [
    { id: "welcome", on: true },
    { id: "sunset-shore", on: true },
    { id: "next", on: true },
    { id: "forest-lake", on: true },
    { id: "numbers", on: true },
    { id: "pink-tide", on: true },
    { id: "review", on: true },
    { id: "mountain-mirror", on: true },
  ],
  welcomeLine: "Take a seat and relax. We'll come and get you when we're ready.",
  services: ["Check-up and clean", "Hygienist visit", "Emergency appointment"],
  awardLine: "Harbourside Community Awards 2026",
  awardTitle: "Friendliest Practice of the Year",
  numbers: [
    { value: "12", label: "years caring for Harbourside smiles" },
    { value: "6", label: "dentists and hygienists" },
    { value: "4.9", label: "average patient rating" },
    { value: "Same day", label: "emergency appointments" },
  ],
  reviews: [
    { quote: "I used to dread the dentist. Now I actually look forward to my check-ups.", name: "Aoife M.", stars: 5 },
    { quote: "They fitted me in the same morning when I cracked a tooth. Brilliant.", name: "Daniel K.", stars: 5 },
    { quote: "My kids ask when they can go back. That says it all.", name: "Priya S.", stars: 5 },
    { quote: "Gentle, quick, and they explained everything before they started.", name: "Tom O.", stars: 5 },
  ],
  photoSeconds: 10,
  slideSeconds: 12,
  hours: DEFAULT_HOURS,
  blankOutsideHours: false,
  radio: { autoStart: false, volume: 40 },
};

const str = (v: unknown, max: number, fallback = "") => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : fallback);
const num = (v: unknown, min: number, max: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown) => (v && typeof v === "object" ? v : {}) as Record<string, unknown>;

/**
 * Anything stored or sent in, made safe: unknown slides dropped, each built-in exactly once (added at the end, off,
 * if missing), each picture at most once, every text trimmed and capped. Missing values fall back to the demo's.
 */
export function normaliseContent(v: unknown): Content {
  const o = obj(v);
  const d = DEFAULT_CONTENT;
  const seen = new Set<string>();
  const slides: SlideEntry[] = [];
  for (const s of arr(o.slides)) {
    const id = str(obj(s).id, 40);
    if (!slideKind(id) || seen.has(id) || slides.length >= LIMITS.slides) continue;
    seen.add(id);
    slides.push({ id, on: obj(s).on !== false });
  }
  if (!Array.isArray(o.slides)) slides.push(...d.slides.map((s) => ({ ...s })));
  for (const b of BUILT_IN) if (!slides.some((s) => s.id === b)) slides.push({ id: b, on: false });
  const r = obj(o.radio);
  return {
    slides,
    welcomeLine: str(o.welcomeLine, LIMITS.welcomeLine) || d.welcomeLine,
    services: (Array.isArray(o.services) ? o.services : d.services).map((x) => str(x, LIMITS.service)).filter(Boolean).slice(0, LIMITS.services),
    awardLine: str(o.awardLine, LIMITS.awardLine, d.awardLine),
    awardTitle: str(o.awardTitle, LIMITS.awardTitle, d.awardTitle),
    numbers: (Array.isArray(o.numbers) ? o.numbers : d.numbers)
      .map((x) => ({ value: str(obj(x).value, LIMITS.figureValue), label: str(obj(x).label, LIMITS.figureLabel) }))
      .filter((x) => x.value && x.label)
      .slice(0, LIMITS.numbers),
    reviews: (Array.isArray(o.reviews) ? o.reviews : d.reviews)
      .map((x) => ({ quote: str(obj(x).quote, LIMITS.quote), name: str(obj(x).name, LIMITS.name), stars: num(obj(x).stars, 1, 5, 5) }))
      .filter((x) => x.quote && x.name)
      .slice(0, LIMITS.reviews),
    photoSeconds: num(o.photoSeconds, 5, 60, d.photoSeconds),
    slideSeconds: num(o.slideSeconds, 5, 60, d.slideSeconds),
    hours: normaliseHours(o.hours),
    blankOutsideHours: o.blankOutsideHours === true,
    radio: { autoStart: r.autoStart === true, volume: num(r.volume, 0, 100, d.radio.volume) },
  };
}

/** Pictures in the library that aren't in the running order yet. */
export const unusedPhotos = (c: Content) => PHOTOS.filter((p) => !c.slides.some((s) => s.id === p.id));

// ---------------------------------------------------------------- the feed the TV reads

export type FeedSlide = { id: string; kind: SlideKind; title: string; seconds: number; img: string | null; thumb: string | null };
export type Feed = {
  /** The room's content version: the TV swaps in a newer one between slides. */
  version: number;
  /** When this feed was built (ms). The TV drops weather and next-free times once it's over 2 hours old. */
  builtAt: number;
  slides: FeedSlide[];
  welcome: { line: string; weather: string | null };
  next: { label: string; when: string }[];
  award: { line: string; title: string };
  numbers: Figure[];
  reviews: Review[];
  /** Only when the owner wants the screen blank outside opening hours; the TV checks the clock itself (offline too). */
  hours: Hours | null;
  radio: { station: string; autoStart: boolean; volume: number; tracks: { src: string; title: string; artist: string }[] };
};

/** The allowed keys at every level, for the test that guards against anything else reaching the TV. */
export const FEED_KEYS = {
  feed: ["version", "builtAt", "slides", "welcome", "next", "award", "numbers", "reviews", "hours", "radio"],
  slide: ["id", "kind", "title", "seconds", "img", "thumb"],
  welcome: ["line", "weather"],
  next: ["label", "when"],
  award: ["line", "title"],
  number: ["value", "label"],
  review: ["quote", "name", "stars"],
  hours: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"],
  span: ["open", "close"],
  radio: ["station", "autoStart", "volume", "tracks"],
  track: ["src", "title", "artist"],
} as const;

/**
 * Everything the TV gets, field by field (never a spread), so nothing else can ride along. Switched-off slides are
 * left out, and so are built-in slides with nothing to show: Next free with no services, Numbers with no figures,
 * Reviews with no reviews.
 */
export function publicFeed(p: { content: Content; version: number; now: Date; weather: string | null }): Feed {
  const c = p.content;
  const next = fakeNextFree(c.services, c.hours, p.now).map((n) => ({ label: String(n.label), when: slotLabel(n.at, p.now) }));
  const has: Record<BuiltIn, boolean> = { welcome: true, next: next.length > 0, numbers: c.numbers.length > 0, review: c.reviews.length > 0 };
  const slides = c.slides.flatMap((s): FeedSlide[] => {
    const kind = slideKind(s.id);
    if (!s.on || !kind) return [];
    if (kind === "photo") return [{ id: String(s.id), kind, title: slideTitle(s.id), seconds: Number(c.photoSeconds), img: photoSrc(s.id), thumb: photoThumb(s.id) }];
    return has[kind] ? [{ id: kind, kind, title: BUILT_IN_TITLE[kind], seconds: Number(c.slideSeconds), img: null, thumb: null }] : [];
  });
  return {
    version: Number(p.version),
    builtAt: p.now.getTime(),
    slides,
    welcome: { line: String(c.welcomeLine), weather: p.weather ? String(p.weather) : null },
    next,
    award: { line: String(c.awardLine), title: String(c.awardTitle) },
    numbers: c.numbers.map((n) => ({ value: String(n.value), label: String(n.label) })),
    reviews: c.reviews.map((r) => ({ quote: String(r.quote), name: String(r.name), stars: Number(r.stars) })),
    hours: c.blankOutsideHours
      ? (Object.fromEntries(Object.entries(c.hours).map(([day, h]) => [day, h ? { open: String(h.open), close: String(h.close) } : null])) as Hours)
      : null,
    radio: {
      station: STATION,
      autoStart: c.radio.autoStart === true,
      volume: clampVolume(Number(c.radio.volume)),
      tracks: TRACKS.map((t) => ({ src: t.src, title: t.title, artist: t.artist })),
    },
  };
}

/** Once the saved feed is this old, the TV hides the live bits (weather, next free) rather than show stale ones. */
export const STALE_MS = 2 * 60 * 60_000;
export const isStale = (feed: Pick<Feed, "builtAt">, now: number) => now - feed.builtAt > STALE_MS;
