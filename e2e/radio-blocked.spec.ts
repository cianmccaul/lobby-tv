import { expect, test } from "@playwright/test";
import { newContext, openRemote, openTv } from "./helpers";

test("the remote says to press OK on the TV once; OK starts the radio", async ({ browser }) => {
  // A TV browser that refuses sound until someone presses something, as real ones do. (Headless Chromium plays
  // anything, and counts the page as already used, so the rule is copied in: play() is refused until the page has
  // had a real key press or tap.)
  const ctx = await newContext(browser, { viewport: { width: 1920, height: 1080 } });
  await ctx.addInitScript(() => {
    let used = false;
    for (const t of ["keydown", "pointerdown"]) addEventListener(t, (e) => void (used ||= e.isTrusted), true);
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      if (!used) return Promise.reject(new DOMException("play() needs a user gesture", "NotAllowedError"));
      return play.call(this);
    };
  });
  const { tv, room } = await openTv(browser, { ctx, start: false }); // nobody has pressed anything on the TV
  const { remote } = await openRemote(browser, room);
  await remote.getByTestId("radio-toggle").click();
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-radio", "blocked");
  await expect(remote.getByTestId("radio-blocked")).toContainText("Press OK on the TV's remote once");
  await tv.keyboard.press("Enter"); // OK on the TV's remote
  await expect(tv.locator("[data-testid=tv]")).toHaveAttribute("data-radio", "playing");
  await expect(remote.getByTestId("radio-blocked")).toHaveCount(0);
});
