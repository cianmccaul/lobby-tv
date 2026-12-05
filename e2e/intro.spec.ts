import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { newContext, openTv, tvAttr, watchErrors } from "./helpers";

/** The intro (/tv before it starts): the slideshow playing in a frame, Start, and ways back out. */
const SHOTS = "docs/screenshots";

test("laptop: the TV plays in a frame, Start fills the screen, Esc and Exit come back", async ({ browser }) => {
  const errors: string[] = [];
  const ctx = await newContext(browser, { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const { tv } = await openTv(browser, { ctx, start: false });
  watchErrors(tv, errors, "tv");
  const root = tv.locator("[data-testid=tv]");

  // Already running in the frame: the progress bar is going, and ▶ steps it.
  await expect(tv.locator(".ti-bezel .stage-bar")).toBeVisible();
  const first = await tvAttr(tv, "slide");
  await tv.keyboard.press("ArrowRight");
  await expect(root).not.toHaveAttribute("data-slide", first!);
  await expect(tv.getByTestId("auto-start")).toContainText(/Starts by itself in \d+ s/);
  await expect(tv.getByRole("link", { name: "Lobby" })).toHaveAttribute("href", "/");
  await tv.waitForTimeout(1300);
  const r = await new AxeBuilder({ page: tv as never }).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes[0]?.target.join(" ")}`)).toEqual([]);
  await tv.screenshot({ path: `${SHOTS}/tv-intro-laptop.png` });

  // Start: the stage fills the window.
  await tv.getByRole("button", { name: "Start full screen" }).click();
  await expect(root).toHaveAttribute("data-started", "1");
  const box = (await tv.locator(".stage").boundingBox())!;
  expect(Math.round(box.width)).toBe(1440);

  // Esc: back to the intro, which now waits two minutes before starting again.
  await tv.keyboard.press("Escape");
  await expect(root).toHaveAttribute("data-started", "0");
  await expect(tv.getByTestId("auto-start")).toContainText(/Starts by itself in 1:5\d/);

  // The Exit button: shows when the mouse moves, and goes back too.
  await tv.getByRole("button", { name: "Start full screen" }).click();
  await expect(root).toHaveAttribute("data-started", "1");
  await tv.mouse.move(700, 400);
  await tv.mouse.move(720, 420);
  await tv.getByRole("button", { name: "Exit" }).click();
  await expect(root).toHaveAttribute("data-started", "0");
  expect(errors).toEqual([]);
});

test("iPhone: a small TV with Start under it, then the whole screen with a hint to turn sideways", async ({ browser }) => {
  const errors: string[] = [];
  const ctx = await newContext(browser, { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  // iPhones have no full-screen for pages (and can't be turned by code): the TV fills the window instead.
  await ctx.addInitScript(() => {
    delete (Element.prototype as { requestFullscreen?: unknown }).requestFullscreen;
    delete (Element.prototype as { webkitRequestFullscreen?: unknown }).webkitRequestFullscreen;
  });
  const { tv } = await openTv(browser, { ctx, start: false });
  watchErrors(tv, errors, "tv");
  const root = tv.locator("[data-testid=tv]");
  expect(await tv.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  const start = tv.getByRole("button", { name: "Start full screen" });
  const b = (await start.boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual(844); // Start is on screen without scrolling
  await expect(tv.getByText("On a phone? Turn it sideways")).toBeVisible();
  await tv.waitForTimeout(1300);
  await tv.screenshot({ path: `${SHOTS}/tv-intro-phone.png` });

  await start.tap();
  await expect(root).toHaveAttribute("data-started", "1");
  await expect(tv.getByText("Turn your phone sideways for the full picture")).toBeVisible();
  await tv.setViewportSize({ width: 844, height: 390 }); // turned sideways
  await expect(tv.getByText("Turn your phone sideways for the full picture")).toHaveCount(0);
  const box = (await tv.locator(".stage").boundingBox())!;
  expect(Math.round(box.height)).toBe(390);
  await tv.screenshot({ path: `${SHOTS}/tv-phone-landscape.png` });

  // A tap shows Exit; it goes back to the intro.
  await tv.touchscreen.tap(420, 200);
  await tv.getByRole("button", { name: "Exit" }).tap();
  await expect(root).toHaveAttribute("data-started", "0");
  expect(errors).toEqual([]);
});
