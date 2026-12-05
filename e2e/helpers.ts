import { expect, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "@playwright/test";

/**
 * A new browser, as a separate visitor: its own (made-up) IP address, so the per-visitor rate limits treat each
 * test's devices the way they'd treat real people's. (On Vercel the platform sets x-forwarded-for itself.)
 */
export function newContext(browser: Browser, opts: BrowserContextOptions = {}) {
  const ip = `10.${rand()}.${rand()}.${rand()}`;
  return browser.newContext({ ...opts, extraHTTPHeaders: { ...opts.extraHTTPHeaders, "x-forwarded-for": ip } });
}
const rand = () => Math.floor(Math.random() * 254) + 1;

/** Every console error and uncaught exception on a page, for the "no console errors" checks. */
export function watchErrors(page: Page, into: string[], name: string) {
  page.on("console", (m) => {
    if (m.type() === "error") into.push(`${name}: ${m.text()}`);
  });
  page.on("pageerror", (e) => into.push(`${name}: ${e.message}`));
}

export const tvAttr = (tv: Page, a: string) => tv.getAttribute("[data-testid=tv]", `data-${a}`);

/** A TV page at 1920×1080 (or the given size), started, with its room made. */
export async function openTv(browser: Browser, opts: { width?: number; height?: number; start?: boolean; ctx?: BrowserContext } = {}) {
  const ctx = opts.ctx ?? (await newContext(browser, { viewport: { width: opts.width ?? 1920, height: opts.height ?? 1080 } }));
  const tv = await ctx.newPage();
  await tv.goto("/tv");
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-code", /^[A-Z2-9]{6}$/);
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-version", /^[1-9]/);
  if (opts.start !== false) {
    await tv.getByRole("button", { name: "Start full screen" }).click();
    await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-started", "1");
  }
  return { ctx, tv, room: (await tvAttr(tv, "room"))!, code: (await tvAttr(tv, "code"))! };
}

/** A phone (390×844) with the remote open for a room. */
export async function openRemote(browser: Browser, room: string, opts: { colorScheme?: "light" | "dark"; ctx?: BrowserContext } = {}) {
  const ctx = opts.ctx ?? (await newContext(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: opts.colorScheme ?? "light" }));
  const remote = await ctx.newPage();
  await remote.goto(`/remote?room=${room}`);
  await expect(remote.getByTestId("tv-status")).toContainText(/Playing|Paused/, { timeout: 15_000 });
  return { ctx, remote };
}

/** Waits until the TV's attribute satisfies `ok`, and returns how long that took (ms). */
export async function timeUntil(tv: Page, attr: string, ok: (v: string) => boolean, act: () => Promise<unknown>) {
  const t0 = Date.now();
  await act();
  await expect.poll(async () => ok((await tvAttr(tv, attr)) ?? ""), { timeout: 5000, intervals: [50] }).toBe(true);
  return Date.now() - t0;
}
