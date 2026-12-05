import { expect, test } from "@playwright/test";
import { newContext, tvAttr, watchErrors } from "./helpers";

/**
 * No Redis on this server: the room lives in the browser and the remote works in another tab, over a
 * BroadcastChannel. The UI says so.
 */
test("without Redis, the remote works between tabs on one computer, and says so", async ({ browser }) => {
  const errors: string[] = [];
  const ctx = await newContext(browser, { viewport: { width: 1280, height: 720 } });
  const tv = await ctx.newPage();
  watchErrors(tv, errors, "tv");
  await tv.goto("/tv");
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-mode", "local");
  await expect(tv.getByTestId("pairing")).toContainText("Phone remote isn't set up on this server");
  await tv.getByRole("button", { name: "Start full screen" }).click();
  const room = (await tvAttr(tv, "room"))!;

  const remote = await ctx.newPage();
  watchErrors(remote, errors, "remote");
  await remote.goto(`/remote?room=${room}`);
  await expect(remote.getByTestId("local-note")).toContainText("One computer only");
  await expect(remote.getByTestId("tv-status")).toContainText(/Playing|Paused/);

  const first = await tvAttr(tv, "slide");
  const t0 = Date.now();
  await remote.getByRole("button", { name: "Next slide" }).click();
  await expect.poll(() => tvAttr(tv, "slide"), { intervals: [50] }).not.toBe(first);
  expect(Date.now() - t0).toBeLessThan(1000);
  await remote.locator('.r-tile[data-slide="review"]').click();
  await expect.poll(() => tvAttr(tv, "slide")).toBe("review");
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-paused", "1");
  await remote.getByTestId("radio-toggle").click();
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-radio", "playing");

  // Typing the code works in this browser.
  const code = (await tvAttr(tv, "code"))!;
  const join = await ctx.newPage();
  await join.goto("/remote");
  await join.getByLabel("Code on the TV").fill(code);
  await join.getByRole("button", { name: "Open the remote" }).click();
  await expect(join).toHaveURL(new RegExp(`room=${room}`));

  // The admin page saves into this browser, and the TV picks it up.
  const admin = await ctx.newPage();
  watchErrors(admin, errors, "admin");
  await admin.goto(`/admin?room=${room}`);
  await admin.getByLabel("Welcome line").fill("Hello from one computer");
  await expect(admin.getByTestId("save-state")).toHaveText("Saved");
  await remote.locator('.r-tile[data-slide="welcome"]').click();
  await expect(tv.locator(".slide.on .welcome-line")).toHaveText("Hello from one computer");
  expect(errors).toEqual([]);
});
