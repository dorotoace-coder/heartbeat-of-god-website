import assert from "node:assert/strict";
const { chromium, expect } = await import(
  process.env.PLAYWRIGHT_MODULE || "@playwright/test"
);
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3272";
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch({
  headless: true,
  executablePath:
    process.env.CHROME_PATH ||
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
});
try {
  for (const [width, height, reducedMotion] of [
    [390, 844, "no-preference"],
    [1280, 850, "reduce"],
    [320, 680, "reduce"],
  ]) {
    const context = await browser.newContext({
      viewport: { width, height },
      reducedMotion,
      hasTouch: width < 600,
    });
    const page = await context.newPage();
    let videoRequests = 0;
    await page.route("**/*", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/wordie/welcome.mp4") videoRequests++;
      return url.origin === base ? route.continue() : route.abort();
    });
    const shot = async (name) => {
      if (process.env.WORDIE_SHOTS)
        await page.screenshot({
          path: process.env.WORDIE_SHOTS + "/" + width + name + ".png",
        });
    };
    const button = (name) => page.getByRole("button", { name, exact: true });
    const meet = button("Meet Wordie");
    const panel = page.locator('dialog[aria-labelledby="wordie-heading"]');
    const check = async () =>
      assert.ok(
        await panel.evaluate((d) => d.scrollWidth <= d.clientWidth + 1),
      );
    await page.goto(base);
    await expect(meet).toContainText("Hi, I’m Wordie!");
    if (reducedMotion === "reduce")
      await expect(meet.locator("span").first()).toHaveCSS(
        "animation-name",
        "none",
      );
    await shot("hello");
    if (width < 600) await meet.tap();
    else await meet.press("Enter");
    await expect(panel).toBeVisible();
    await check();
    await shot("intro");
    await expect(panel.locator('a[href^="/daily-word"]')).toBeVisible();
    await expect(
      panel.locator('a[href^="/connect?type=First-Timer"]'),
    ).toBeVisible();
    assert.equal(videoRequests, 0);
    await panel.getByText("Watch my welcome", { exact: false }).click();
    const video = panel.locator("video");
    await expect
      .poll(() => video.evaluate((v) => v.currentTime))
      .toBeGreaterThan(0);
    await expect
      .poll(() => video.evaluate((v) => v.textTracks[0]?.cues?.length))
      .toBeGreaterThan(0);
    await check();
    await shot("video");
    await page.keyboard.press("Escape");
    await expect(video).toHaveCount(0);
    await expect(meet).toBeFocused();
    await meet.click();
    await button("Show me around").click();
    for (const [target, path] of [
      ["service-times", "/watch"],
      ["daily-reading", "/daily-word"],
      ["pathways-title", "/departments"],
    ]) {
      const section = page.locator("#" + target);
      await expect(section).toHaveCSS("outline-style", "solid");
      await expect
        .poll(() =>
          section.evaluate((s) =>
            Math.abs(s.getBoundingClientRect().top - 116),
          ),
        )
        .toBeLessThan(32);
      await expect(panel.locator('a[href^="' + path + '"]')).toBeVisible();
      await check();
      await expect(section.locator("..")).toHaveCSS("opacity", "1");
      await shot(target);
      if (target === "pathways-title") {
        await button("Back").click();
        await expect(panel).toContainText("Come, Listen, Take Heed");
        await button("Next").click();
        await button("Finish").click();
      } else await button("Next").click();
    }
    await expect(panel).toBeHidden();
    await meet.click();
    await button("Hide Wordie on this device").click();
    await page.reload();
    await button("Discover CLT with Wordie").click();
    await expect(panel).toBeVisible();
    await button("Close Wordie").click();
    await expect(meet).toHaveCount(0);
    await context.close();
    console.log("PASS", width, reducedMotion);
  }
} finally {
  await browser.close();
}
