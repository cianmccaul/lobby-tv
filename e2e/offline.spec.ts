import { expect, test } from "@playwright/test";
import { openTv, tvAttr } from "./helpers";

/** The TV keeps its own copy: with the Wi-Fi gone it still opens, and runs. */
test("the TV opens and runs with no network", async ({ browser }) => {
  const { ctx, tv } = await openTv(browser);
  // Let the service worker take control and save the page, code, feed and pictures.
  await tv.waitForFunction(() => !!navigator.serviceWorker?.controller, null, { timeout: 15_000 });
  await tv.reload(); // now through the service worker, which keeps what this load fetches
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-version", /^[1-9]/);
  await tv.waitForTimeout(2500); // the TV fetches every picture once

  await ctx.setOffline(true);
  await tv.reload();
  await expect(tv.locator(".slide").first()).toBeAttached();
  await tv.getByRole("button", { name: "Start full screen" }).click();
  const before = await tvAttr(tv, "slide");
  await tv.keyboard.press("ArrowRight");
  await expect.poll(() => tvAttr(tv, "slide")).not.toBe(before);
  // Pictures come from the saved copy.
  const photo = tv.locator(".slide.on img.slide-photo");
  for (let i = 0; i < 9 && !(await photo.count()); i++) await tv.keyboard.press("ArrowRight");
  await expect(photo).toHaveJSProperty("complete", true);
  expect(await photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1920);
  await ctx.setOffline(false);
});
