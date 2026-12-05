import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { newContext, openRemote, openTv, tvAttr, watchErrors } from "./helpers";

/**
 * Sizes, accessibility (axe: 0 violations), light and dark, reduced motion, no console errors, and the README's
 * screenshots (docs/screenshots).
 */
const SHOTS = "docs/screenshots";
mkdirSync(SHOTS, { recursive: true });

async function axe(page: Page, where: string) {
  const r = await new AxeBuilder({ page: page as never }).analyze();
  expect(r.violations.map((v) => `${where}: ${v.id} (${v.nodes.length}): ${v.nodes[0]?.target.join(" ")} ${v.nodes[0]?.failureSummary ?? ""}`)).toEqual([]);
}

/** Goes to the first slide of a kind with ▶ on the TV's remote, then pauses there (nothing drawn over it). */
async function showKind(tv: Page, kind: string) {
  for (let i = 0; i < 12; i++) {
    const on = await tv.locator("section.slide.on").getAttribute("class");
    if (on?.includes(`slide-${kind}`)) break;
    await tv.keyboard.press("ArrowRight");
    await tv.waitForTimeout(60);
  }
  await expect(tv.locator(`section.slide.on.slide-${kind}`)).toBeVisible();
  if ((await tvAttr(tv, "paused")) === "0") await tv.keyboard.press("Enter");
  await tv.waitForTimeout(1300); // the crossfade
}

for (const size of [
  { w: 1920, h: 1080 },
  { w: 1280, h: 720 },
]) {
  test(`TV at ${size.w}×${size.h}: every slide fits inside the safe area, no console errors`, async ({ browser }) => {
    const errors: string[] = [];
    const { tv } = await openTv(browser, { width: size.w, height: size.h, start: false });
    watchErrors(tv, errors, "tv");
    if (size.w === 1920) {
      await tv.screenshot({ path: `${SHOTS}/tv-start.png` });
      await axe(tv, "tv start");
    }
    await tv.getByRole("button", { name: "Start full screen" }).click();
    await expect(tv.locator(".tv-exit")).toHaveCount(0); // the Exit button hides once the mouse is still
    await tv.waitForTimeout(300);
    if (size.w === 1920) await tv.screenshot({ path: `${SHOTS}/tv-welcome-pairing.png` });
    for (const kind of ["welcome", "next", "numbers", "review", "photo"]) {
      await showKind(tv, kind);
      // The stage fills the window, letterboxed at 16:9.
      const box = (await tv.locator(".stage").boundingBox())!;
      expect(Math.round(box.width)).toBe(size.w);
      expect(Math.round(box.height)).toBe(size.h);
      // Text stays inside the safe area (5% in from each edge).
      if (kind !== "photo") {
        const outside = await tv.locator("section.slide.on").evaluate((el) => {
          const stage = el.closest(".stage")!.getBoundingClientRect();
          const mx = stage.width * 0.05, my = stage.height * 0.05;
          return [...el.querySelectorAll("h1, h2, p, .clock, .date, .row, .figure, .figure-label, .qr-card, .slide-logo")]
            .filter((n) => {
              const r = n.getBoundingClientRect();
              return r.width > 0 && (r.left < stage.left + mx - 1 || r.right > stage.right - mx + 1 || r.top < stage.top + my - 1 || r.bottom > stage.bottom - my + 1);
            })
            .map((n) => `${n.className || n.tagName}: ${n.textContent?.slice(0, 30)}`);
        });
        expect(outside, `${kind} stays in the safe area`).toEqual([]);
      }
      if (size.w === 1920) await tv.screenshot({ path: `${SHOTS}/tv-${kind}.png` });
    }
    expect(errors).toEqual([]);
  });
}

for (const scheme of ["light", "dark"] as const) {
  test(`remote on a phone (390×844), ${scheme}: axe clean, no console errors`, async ({ browser }) => {
    const errors: string[] = [];
    const { tv, room } = await openTv(browser);
    const phone = await newContext(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, colorScheme: scheme });
    const { remote } = await openRemote(browser, room, { ctx: phone });
    watchErrors(remote, errors, "remote");
    await remote.getByTestId("radio-toggle").click();
    await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-radio", "playing");
    await expect(remote.getByTestId("radio-state")).toContainText("Playing");
    await remote.locator('.r-tile[data-slide="sunset-shore"]').click();
    await expect(remote.getByTestId("tv-status")).toContainText("Paused");
    await remote.waitForTimeout(400);
    // No sideways scrolling on a phone.
    expect(await remote.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await axe(remote, `remote ${scheme}`);
    await remote.screenshot({ path: `${SHOTS}/remote-${scheme}.png`, fullPage: true });
    await remote.goto("/remote");
    await axe(remote, `remote join ${scheme}`);
    expect(errors).toEqual([]);
  });

  test(`admin, ${scheme}: axe clean, no console errors`, async ({ browser }) => {
    const errors: string[] = [];
    const { room } = await openTv(browser);
    const ctx = await newContext(browser, { viewport: { width: 1280, height: 900 }, colorScheme: scheme });
    const admin = await ctx.newPage();
    watchErrors(admin, errors, "admin");
    await admin.goto(`/admin?room=${room}`);
    await expect(admin.getByText("TV connected")).toBeVisible({ timeout: 15_000 });
    await admin.getByRole("button", { name: "❚❚ Pause" }).click();
    await admin.waitForTimeout(1300);
    await axe(admin, `admin ${scheme}`);
    await admin.screenshot({ path: `${SHOTS}/admin-${scheme}.png` });
    const phone = await (await newContext(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, colorScheme: scheme })).newPage();
    await phone.goto(`/admin?room=${room}`);
    await expect(phone.getByRole("heading", { name: "Slides for Brightside Dental" })).toBeVisible();
    expect(await phone.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await axe(phone, `admin phone ${scheme}`);
    expect(errors).toEqual([]);
  });

  test(`landing, credits and book pages, ${scheme}: axe clean, no console errors`, async ({ browser }) => {
    const errors: string[] = [];
    const ctx = await newContext(browser, { viewport: { width: 1280, height: 800 }, colorScheme: scheme });
    const page = await ctx.newPage();
    watchErrors(page, errors, "landing");
    await page.goto("/");
    await expect(page.getByRole("link", { name: "Back to portfolio" })).toHaveAttribute("href", "https://cianmccaul.vercel.app");
    await expect(page.getByRole("link", { name: "Cian McCaul" })).toHaveAttribute("href", "https://cianmccaul.vercel.app");
    await expect(page.getByText("Spun out of a waiting-room TV I built for a real clinic")).toBeVisible();
    await expect(page.locator(".l-tv .slide.on")).toBeVisible();
    await page.waitForTimeout(1300);
    await axe(page, `landing ${scheme}`);
    await page.screenshot({ path: `${SHOTS}/landing-${scheme}.png` });
    for (const path of ["/credits", "/book"]) {
      await page.goto(path);
      await axe(page, `${path} ${scheme}`);
    }
    expect(errors).toEqual([]);
  });
}

test("reduced motion: cuts instead of fades, no progress bar, the landing preview starts paused", async ({ browser }) => {
  const ctx = await newContext(browser, { viewport: { width: 1280, height: 720 }, reducedMotion: "reduce" });
  const { tv } = await openTv(browser, { ctx });
  expect(await tv.locator("section.slide").first().evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
  await expect(tv.locator(".stage-bar")).toBeHidden();
  const page = await ctx.newPage();
  await page.goto("/");
  await expect(page.getByRole("button", { name: "▶ Play preview" })).toBeVisible();
  const first = await page.locator(".l-tv .slide.on").getAttribute("data-slide");
  await page.waitForTimeout(5000);
  expect(await page.locator(".l-tv .slide.on").getAttribute("data-slide")).toBe(first);
});
