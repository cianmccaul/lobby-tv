import { expect, test } from "@playwright/test";
import { newContext, openRemote, openTv, timeUntil, tvAttr, watchErrors } from "./helpers";

/**
 * The wow moment: a TV in one page, a phone remote in another (separate browsers, as two devices would be),
 * talking through the server. Every press reaches the TV within a second.
 */
test("the TV follows Next, Back, Show, Pause / Play from the phone within a second", async ({ browser }) => {
  const errors: string[] = [];
  const { tv, room } = await openTv(browser);
  watchErrors(tv, errors, "tv");
  const { remote } = await openRemote(browser, room);
  watchErrors(remote, errors, "remote");

  // Next
  const first = (await tvAttr(tv, "slide"))!;
  const nextMs = await timeUntil(tv, "slide", (v) => v !== first, () => remote.getByRole("button", { name: "Next slide" }).click());
  expect(nextMs).toBeLessThan(1000);
  // The remote then shows what the TV is showing.
  const now = (await tvAttr(tv, "slide"))!;
  await expect(remote.locator(`.r-tile[data-slide="${now}"]`)).toHaveAttribute("aria-pressed", "true");

  // Back
  const backMs = await timeUntil(tv, "slide", (v) => v === first, () => remote.getByRole("button", { name: "Back one slide" }).click());
  expect(backMs).toBeLessThan(1000);

  // Show a slide: it jumps there and holds (paused).
  const showMs = await timeUntil(tv, "slide", (v) => v === "review", () => remote.locator('.r-tile[data-slide="review"]').click());
  expect(showMs).toBeLessThan(1000);
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-paused", "1");
  await expect(remote.getByTestId("tv-status")).toContainText("Paused");
  // Nothing drawn over the slide while paused: no progress bar, no pairing card.
  await expect(tv.locator(".stage-bar")).toHaveCount(0);
  await expect(tv.getByTestId("pairing")).toHaveCount(0);

  // Play, then Pause
  const playMs = await timeUntil(tv, "paused", (v) => v === "0", () => remote.getByTestId("play").click());
  expect(playMs).toBeLessThan(1000);
  const pauseMs = await timeUntil(tv, "paused", (v) => v === "1", () => remote.getByTestId("pause").click());
  expect(pauseMs).toBeLessThan(1000);

  // Two quick taps both count (while paused, so the slideshow's own timer can't move it).
  const ids = await tv.locator("section.slide[data-slide]").evaluateAll((els) => els.map((e) => e.getAttribute("data-slide")));
  const at = ids.indexOf(await tvAttr(tv, "slide"));
  await remote.getByRole("button", { name: "Next slide" }).click();
  await remote.getByRole("button", { name: "Next slide" }).click();
  await expect.poll(() => tvAttr(tv, "slide")).toBe(ids[(at + 2) % ids.length]);

  expect(errors).toEqual([]);
});

test("radio on, volume, radio off from the phone", async ({ browser }) => {
  const errors: string[] = [];
  const { tv, room } = await openTv(browser); // "Start full screen" was a click: the browser allows sound
  watchErrors(tv, errors, "tv");
  const { remote } = await openRemote(browser, room);
  watchErrors(remote, errors, "remote");
  await expect(remote.getByTestId("radio-state")).toHaveText("Off");

  const onMs = await timeUntil(tv, "radio", (v) => v === "loading" || v === "playing", () => remote.getByTestId("radio-toggle").click());
  expect(onMs).toBeLessThan(1000);
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-radio", "playing");
  await expect(remote.getByTestId("radio-state")).toContainText("Playing");
  await expect(remote.getByTestId("radio-state")).toContainText("Relaxation Music");

  const vol = Number(await tvAttr(tv, "volume"));
  await timeUntil(tv, "volume", (v) => Number(v) === vol + 10, () => remote.getByRole("button", { name: "Volume up" }).click());
  await timeUntil(tv, "volume", (v) => Number(v) === vol, () => remote.getByRole("button", { name: "Volume down" }).click());

  await timeUntil(tv, "radio", (v) => v === "off", () => remote.getByTestId("radio-toggle").click());
  await expect(remote.getByTestId("radio-state")).toHaveText("Off");
  expect(errors).toEqual([]);
});

test("the TV's own remote: ◀ ▶ step, OK pauses and plays", async ({ browser }) => {
  const { tv } = await openTv(browser);
  const first = await tvAttr(tv, "slide");
  await tv.keyboard.press("ArrowRight");
  await expect.poll(() => tvAttr(tv, "slide")).not.toBe(first);
  await tv.keyboard.press("ArrowLeft");
  await expect.poll(() => tvAttr(tv, "slide")).toBe(first);
  await tv.keyboard.press("Enter");
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-paused", "1");
  await tv.keyboard.press("Enter");
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-paused", "0");
});

test("pairing by typing the code; a wrong code is refused; each visitor gets their own room", async ({ browser }) => {
  const a = await openTv(browser);
  const b = await openTv(browser);
  expect(a.room).not.toBe(b.room);
  expect(a.code).not.toBe(b.code);
  const phone = await newContext(browser, { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const remote = await phone.newPage();
  await remote.goto("/remote");
  await remote.getByLabel("Code on the TV").fill("ZZZ ZZZ");
  await remote.getByRole("button", { name: "Open the remote" }).click();
  await expect(remote.locator("#code-error")).toContainText("No TV has that code");
  await remote.getByLabel("Code on the TV").fill(`${a.code.slice(0, 3).toLowerCase()}-${a.code.slice(3)}`);
  await remote.getByRole("button", { name: "Open the remote" }).click();
  await expect(remote).toHaveURL(new RegExp(`room=${a.room}`));
  await expect(remote.getByTestId("tv-status")).toContainText(/Playing|Paused/);
  // A press reaches TV a, not TV b.
  const bSlide = await tvAttr(b.tv, "slide");
  await remote.locator('.r-tile[data-slide="numbers"]').click();
  await expect.poll(() => tvAttr(a.tv, "slide")).toBe("numbers");
  expect(await tvAttr(b.tv, "slide")).toBe(bSlide);
});
