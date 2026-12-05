import { expect, test } from "@playwright/test";
import { newContext, openTv, tvAttr, watchErrors } from "./helpers";

/** The admin page: changes save to the room and reach the TV between slides. */
test("edit the welcome line, reorder, switch off and add a picture: the TV picks it all up", async ({ browser }) => {
  const errors: string[] = [];
  const { tv, room } = await openTv(browser);
  watchErrors(tv, errors, "tv");
  const ctx = await newContext(browser, { viewport: { width: 1280, height: 900 } });
  const admin = await ctx.newPage();
  watchErrors(admin, errors, "admin");
  await admin.goto(`/admin?room=${room}`);
  await expect(admin.getByRole("heading", { name: "Slides for Brightside Dental" })).toBeVisible();
  await expect(admin.getByText("TV connected")).toBeVisible({ timeout: 15_000 });

  // Text: the preview shows it at once; the TV after the next slide change.
  const v0 = Number(await tvAttr(tv, "version"));
  await admin.getByLabel("Welcome line").fill("Welcome! The kettle's on.");
  await expect(admin.locator(".a-stage .welcome-line")).toHaveText("Welcome! The kettle's on.");
  await expect.poll(async () => Number(await tvAttr(tv, "version"))).toBeGreaterThan(v0); // saved, and the TV has it
  await expect(tv.locator(".welcome-line")).not.toHaveText("Welcome! The kettle's on."); // …but holds it for now
  await tv.keyboard.press("ArrowRight"); // between slides
  await expect(tv.locator(".welcome-line")).toHaveText("Welcome! The kettle's on.", { timeout: 10_000 });

  // Drag "Reviews" to the top.
  const list = admin.getByTestId("slide-list");
  // (By hand, a step at a time, the way a person drags: Playwright's one-jump dragTo skips the drag-overs.)
  await list.evaluate((el) => el.scrollIntoView({ block: "center" }));
  const from = (await list.locator('li[data-slide="review"]').boundingBox())!;
  const to = (await list.locator('li[data-slide="welcome"]').boundingBox())!;
  await admin.mouse.move(from.x + 20, from.y + from.height / 2);
  await admin.mouse.down();
  await admin.mouse.move(to.x + 20, to.y + to.height / 2, { steps: 12 });
  await admin.mouse.up();
  await expect(list.locator("li").first()).toHaveAttribute("data-slide", "review");
  await expect(admin.getByTestId("save-state")).toHaveText("Saved");

  // Arrows work too (keyboard and touch): move Welcome back up.
  await admin.getByRole("button", { name: "Move Welcome up" }).click();
  await expect(list.locator("li").first()).toHaveAttribute("data-slide", "welcome");

  // Switch "Our numbers" off; add "Night sky" from the library.
  await list.locator('li[data-slide="numbers"]').getByRole("checkbox").uncheck();
  await admin.getByRole("button", { name: "Add Night sky" }).click();
  await expect(list.locator("li").last()).toHaveAttribute("data-slide", "night-sky");
  await expect(admin.getByTestId("save-state")).toHaveText("Saved");

  // Saved; the TV fetches it within a poll or two and holds it until the slide changes, so step it until it shows.
  await expect
    .poll(
      async () => {
        await tv.keyboard.press("ArrowRight");
        return tv.locator("section.slide[data-slide]").evaluateAll((els) => els.map((e) => e.getAttribute("data-slide")));
      },
      { timeout: 10_000, intervals: [500] }
    )
    .toEqual(["welcome", "review", "sunset-shore", "next", "forest-lake", "pink-tide", "mountain-mirror", "night-sky"]);

  // Preview controls under the preview.
  const pos = await admin.getByTestId("preview-pos").textContent();
  await admin.getByRole("button", { name: "Next slide in the preview" }).click();
  await expect(admin.getByTestId("preview-pos")).not.toHaveText(pos!);
  await admin.getByRole("button", { name: "❚❚ Pause" }).click();
  await expect(admin.getByRole("button", { name: "▶ Play" })).toBeVisible();

  // The settings survive a reload (they're in the room, not the page).
  await admin.reload();
  await expect(admin.getByLabel("Welcome line")).toHaveValue("Welcome! The kettle's on.");
  expect(await tvAttr(tv, "room")).toBe(room);
  expect(errors).toEqual([]);
});

test("blank outside opening hours: the TV goes black when the practice is closed", async ({ browser }) => {
  const { tv, room } = await openTv(browser);
  const admin = await (await newContext(browser, )).newPage();
  await admin.goto(`/admin?room=${room}`);
  // Close every day, then ask for a blank screen.
  for (const day of ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]) await admin.getByRole("group", { name: day }).getByRole("checkbox").uncheck();
  await admin.getByLabel("Blank the screen outside opening hours").check();
  await expect(admin.getByTestId("save-state")).toHaveText("Saved");
  await tv.keyboard.press("ArrowRight");
  await expect(tv.getByTestId("tv-blank")).toBeVisible({ timeout: 10_000 });
  await admin.getByLabel("Blank the screen outside opening hours").uncheck();
  await tv.keyboard.press("ArrowRight");
  await expect(tv.getByTestId("tv-blank")).toHaveCount(0, { timeout: 10_000 });
});
