// Local sign-in fixture. Never request a real reset email.
import assert from "node:assert/strict";
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3326";
assert.equal(new URL(base).hostname, "127.0.0.1");
const { chromium, expect } = await import(
  process.env.PLAYWRIGHT_MODULE || "@playwright/test"
);
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
});
try {
  for (const width of [360, 1280]) {
    const page = await browser.newPage({
      viewport: { width, height: 800 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(7000);
    await page.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin === base) return r.continue();
      if (u.pathname.endsWith("/recover")) return r.fulfill({ json: {} });
      if (u.pathname.endsWith("/token"))
        return r.fulfill({
          status: 400,
          json: {
            error_code: "invalid_credentials",
            code: "invalid_credentials",
            message: "test",
          },
        });
      return r.abort();
    });
    await page.goto(base + "/login");
    await expect(page.getByRole("heading", { name: "Heartbeat of God" })).toBeVisible();
    await expect(page.getByText("A Reason to Live", { exact: true })).toBeVisible();
    await expect(page.getByAltText("HBG Pulse OS")).toBeVisible();
    for (const selector of ['meta[property="og:image"]', 'meta[name="twitter:image"]']) {
      await expect(page.locator(selector)).toHaveAttribute("content", /\/login\/share-image$/);
    }
    await page.getByLabel("Email address").fill("worker@example.test");
    await page
      .getByLabel("Password", { exact: true })
      .fill("fictional-test-password");
    await page.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(page.getByRole("alert").first()).toContainText(
      "Check your email",
    );
    await page.getByRole("button", { name: "Forgot password?" }).click();
    await page
      .getByLabel("Email for the reset link")
      .fill("worker@example.test");
    await page.getByRole("button", { name: "Email me a reset link" }).click();
    await expect(page.getByText(/If an account exists/)).toBeVisible();
    await page.getByRole("button", { name: "Cancel", exact: true }).click();
    await page.getByRole("button", { name: "Create an account" }).click();
    await expect(page.getByLabel("Full name")).toBeVisible();
    await expect(page.getByText(/Then fill in your profile/)).toBeVisible();
    console.log("PASS sign in error, recovery and new account form", width);
    await page.close();
  }
} finally {
  await browser.close();
}
