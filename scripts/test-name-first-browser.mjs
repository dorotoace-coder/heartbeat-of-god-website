// Run against a local production build with synthetic sign-ins and intercepted requests.
import assert from "node:assert/strict";
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || "playwright"
);
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3287";
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
});

async function exercise(width, role) {
  const lead = role === "lead" || role === "empty";
  const workspace = role === "worker" ? "media" : "pastor";
  const context = await browser.newContext({
    viewport: { width, height: 840 },
    hasTouch: width === 360,
    reducedMotion: "reduce",
  });
  const user = { id: role, role: "authenticated" };
  const expires = Math.floor(Date.now() / 1000) + 3600;
  const token =
    [{ alg: "HS256" }, { sub: role, exp: expires }]
      .map((v) => Buffer.from(JSON.stringify(v)).toString("base64url"))
      .join(".") + ".fixture";
  await context.addInitScript(
    ({ base, user, token, expires }) => {
      if (location.origin === base)
        localStorage.setItem(
          "sb-placeholder-auth-token",
          JSON.stringify({
            user,
            access_token: token,
            refresh_token: "fixture",
            token_type: "bearer",
            expires_at: expires,
          }),
        );
    },
    { base, user, token, expires },
  );
  const page = await context.newPage();
  page.setDefaultTimeout(7000);
  const errors = [],
    writes = [];
  const accounts = ["media", "attendance"].map((department, i) => ({
    full_name: "Fixture Twin",
    user_id: department,
    department,
    email: department + "@example.test",
    designation: i ? "minister" : "steward",
    person_id: i ? null : "linked",
  }));
  page.on("pageerror", (err) => errors.push(err.message));
  await page.route("**/*", (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.origin === base) return route.continue();
    if (url.hostname !== "placeholder.supabase.co") return route.abort();
    const reply = (json) => route.fulfill({ json });
    if (url.pathname === "/auth/v1/user") return reply(user);
    switch (url.pathname.split("/").at(-1)) {
      case "staff_workspace":
        return reply(workspace);
      case "staff_workspaces":
        return reply([workspace]);
      case "profiles":
        return reply({ full_name: "Fixture", role: "owner" });
      case "pastorate_is_lead":
        return reply(lead);
      case "learning_journey_state":
        return reply({ welcomed_at: "2026-01-01", courses: [] });
      case "pulse_people_index":
        assert.ok(lead);
        return reply(accounts);
      case "congregation_people":
        return reply([{ id: "linked", full_name: "Fixture Twin" }]);
      case "member_profile_intake":
        return reply(
          url.searchParams.has("person_id")
            ? [
                {
                  person_id: "linked",
                  member_type: "member",
                  reviewed_at: "fixture",
                },
              ]
            : [],
        );
      case "program_directory_current":
        return reply([
          {
            import_key: "one",
            display_name: "Fixture Twin",
            programs: ["ILPC"],
          },
          {
            import_key: "two",
            display_name: "Fixture Twin",
            programs: ["MTA"],
          },
        ]);
      case "person_source_links":
        return reply([{ source_key: "one", person_id: "linked" }]);
      case "foundation_students":
        return reply([{ person_id: "linked", graduated_on: "fixture" }]);
      case "staff-invite":
        writes.push(req.postDataJSON());
        return reply({ status: "sent" });
      default:
        return reply([]);
    }
  });
  await page.goto(base + "/admin?view=members");
  if (!lead) {
    await page.getByText(/belongs to another department/).waitFor();
    assert.equal(await page.getByLabel("Find a person").count(), 0);
  } else {
    const filter = page.getByRole("combobox", { name: "Show", exact: true });
    const summaries = page
      .locator("summary")
      .filter({ hasText: "Fixture Twin" });
    await page.getByText("3 records", { exact: true }).waitFor();
    assert.equal(await summaries.count(), 3);
    for (const [group, count] of [
      ["Members", 1],
      ["Programme contacts", 2],
      ["Graduates", 1],
      ["Workers", 2],
    ]) {
      await filter.selectOption(group);
      assert.equal(await summaries.count(), count);
    }
    await page.getByLabel("Find a person").fill("steward");
    assert.equal(await summaries.count(), 1);
    assert.match(await summaries.first().innerText(), /ILPC/);
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
    await page.goto(base + "/admin?view=overview");
    const panel = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Staff invitations" }) })
      .last();
    const search = panel.getByLabel("Search recipient by name");
    await search.fill("twin");
    const hint = panel.getByRole("button", {
      name: "Help with Recipient search",
    });
    if (width === 360) await hint.tap();
    else await hint.hover();
    await page.getByRole("dialog", { name: "Recipient search" }).waitFor();
    await page.keyboard.press("Escape");
    await page
      .getByRole("dialog", { name: "Recipient search" })
      .waitFor({ state: "hidden" });
    await search.press("Enter");
    assert.equal(writes.length, 0);
    const select = panel.getByRole("button", { name: /Fixture Twin/ });
    assert.equal(await select.count(), 2);
    await select.first().click();
    await panel.getByRole("button", { name: "Change", exact: true }).click();
    await search.fill("minister");
    await select.first().press("Enter");
    await panel.getByRole("combobox", { name: "Role" }).selectOption("media");
    assert.equal(writes.length, 0);
    await panel.getByRole("button", { name: "Send invitation" }).click();
    await search.waitFor();
    assert.equal(writes.length, 1);
    assert.equal(writes[0].email, accounts[1].email);
    assert.equal(writes[0].name, accounts[1].full_name);
    assert.equal(await search.inputValue(), "");
    assert.equal(await panel.locator('input[name="email"]').count(), 0);
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
    );
  }
  assert.deepEqual(errors, []);
  await context.close();
  console.log("PASS", width, role);
}
try {
  for (const width of [360, 1280])
    for (const role of ["lead", "worker"]) await exercise(width, role);
} finally {
  await browser.close();
}
