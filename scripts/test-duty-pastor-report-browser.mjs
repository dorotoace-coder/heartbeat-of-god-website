import assert from "node:assert/strict";
const { chromium, expect } = await import(process.env.PLAYWRIGHT_MODULE || "@playwright/test");
const base = process.env.TEST_BASE_URL || "http://127.0.0.1:3242";
assert.equal(new URL(base).hostname, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });

try {
  for (const width of [390, 1280]) {
    const service = {
      id: "fictional-service", title: "Fictional Sunday service", date: "2027-01-10", time: "09:00:00",
      status: null, version: 0, pastor_id: null, pastor_name: null, content: null, review_note: null,
      facts: { headcount: { men: 4, women: 5, children: 2, total: 11, first_timers: 1 }, offering_recorded: true, workers: [] },
    };
    let absence = null;
    const departmentCatalog = [{ id: "media", name: "Media & Creative", check: "Did the stream run successfully?", count: "Live views", notes: "Equipment notes" }];
    let departmentReport = null;
    let recurringReporter = null;
    async function open(lead, path, reporter = false) {
      const context = await browser.newContext({ viewport: { width, height: 950 }, reducedMotion: "reduce" });
      const user = { id: lead ? "fictional-lead" : reporter ? "fictional-reporter" : "fictional-pastor", email: "fictional@example.test", role: "authenticated" };
      const expires_at = Math.floor(Date.now() / 1000) + 3600;
      const access_token = ["eyJhbGciOiJIUzI1NiJ9", Buffer.from(JSON.stringify({ sub: user.id, exp: expires_at })).toString("base64url"), "fixture"].join(".");
      await context.addInitScript(({ base, user, access_token, expires_at }) => {
        if (location.origin === base) localStorage.setItem("sb-placeholder-auth-token", JSON.stringify({ user, access_token, expires_at, refresh_token: "fixture", token_type: "bearer" }));
      }, { base, user, access_token, expires_at });
      const page = await context.newPage();
      await page.route("**/*", route => {
        const url = new URL(route.request().url());
        if (url.origin === base) return route.continue();
        if (url.hostname !== "placeholder.supabase.co") return route.abort();
        const reply = data => route.fulfill({ json: data });
        if (url.pathname === "/auth/v1/user") return reply(user);
        switch (url.pathname.split("/").at(-1)) {
          case "staff_workspace": return reply(lead ? "pastor" : null);
          case "staff_workspaces": return reply(lead ? ["pastor"] : []);
          case "pastorate_assignments": return reply([{ user_id: user.id }]);
          case "pastorate_is_lead": return reply(lead);
          case "profiles": return reply({ full_name: "Fictional pastor", role: lead ? "owner" : "member" });
          case "learning_journey_state": return reply({ welcomed_at: "2026-12-03", courses: [] });
          case "member_absence_flags": return reply(lead && absence ? [{ id: "member", name: "Fictional member", latest: "2027-01-10", previous: "2027-01-03" }] : []);
          case "member_absences": return reply({
            available: true, members: absence ? [] : [{ id: "member", name: "Fictional member" }],
            workers: [{ id: "worker", name: "Fictional follow-up worker" }], entries: absence ? [absence] : [],
          });
          case "save_member_absence": {
            const args = route.request().postDataJSON();
            assert.deepEqual([args.p_service, args.p_person, args.p_worker, args.p_permission], [service.id, "member", "worker", true]);
            absence = { id: "member", name: "Fictional member", reason: null, followup: "task", worker: "Fictional follow-up worker", due: "2027-01-13" };
            return reply(null);
          }
          case "department_service_reports": return reply({ lead, catalog: departmentCatalog, reports: departmentReport ? [departmentReport] : [] });
          case "department_report_schedule": return reply(lead ? { events: [{ id: "weekly", name: "Fictional weekly service" }],
            catalog: departmentCatalog, rules: recurringReporter ? [recurringReporter] : [] } : null);
          case "save_department_report_rule": {
            const args = route.request().postDataJSON();
            assert.deepEqual([args.p_event, args.p_department, args.p_email], ["weekly", "media", "reporter@example.test"]);
            recurringReporter = { event: "weekly", name: "Fictional weekly service", department: "media", reporter: "Fictional reporter", active: true };
            return reply(null);
          }
          case "save_department_service_report": {
            const args = route.request().postDataJSON();
            if (args.p_action === "assign") {
              assert.equal(lead, true);
              assert.equal(args.p_email, "reporter@example.test");
              departmentReport = { service: service.id, title: service.title, date: service.date, time: service.time,
                department: args.p_department, reporter: "Fictional reporter", available: true, submitted: null, answers: null };
            } else {
              assert.equal(reporter, true);
              assert.deepEqual(args.p_answers, { check: false, count: 0 });
              departmentReport = { ...departmentReport, submitted: "2027-01-10T12:00:00Z", answers: args.p_answers };
            }
            return reply(null);
          }
          case "duty_absences": return reply({ lead, services: [], notices: [] });
          case "duty_reports": return reply({
            lead, candidates: [{ id: "fictional-pastor", name: "Fictional duty pastor" }],
            services: lead || service.pastor_id === user.id ? [{ ...service, can_edit: service.pastor_id === user.id }] : [],
          });
          case "duty_report_save": {
            const args = route.request().postDataJSON();
            assert.equal(args.p_version, service.version);
            if (args.p_action === "assign") {
              service.pastor_id = args.p_pastor;
              service.pastor_name = "Fictional duty pastor";
              service.status = "draft";
            }
            if (args.p_action === "submit") {
              service.content = args.p_content;
              service.status = "submitted";
            }
            if (args.p_action === "review") service.status = "reviewed";
            return reply(++service.version);
          }
          default: return reply([]);
        }
      });
      await page.goto(base + path);
      return { context, page };
    }

    let session = await open(true, "/admin?view=pastor");
    await session.page.getByRole("link", { name: "Open service reports" }).click();
    await session.page.locator("select").filter({ has: session.page.locator("option[value=fictional-service]") }).selectOption(service.id);
    await session.page.locator("select").filter({ has: session.page.locator("option[value=fictional-pastor]") }).selectOption("fictional-pastor");
    await session.page.getByRole("button", { name: "Save duty pastor" }).click();
    await expect(session.page.getByText("Duty pastor saved.", { exact: true })).toBeVisible();
    await session.page.getByText("Set an expected department and reporter").click();
    await session.page.locator('select[name="department"]').selectOption("media");
    await session.page.getByLabel("Reporter’s Pulse OS login email").fill("reporter@example.test");
    await session.page.getByRole("button", { name: "Save reporter" }).click();
    await expect(session.page.getByText("0 submitted · 1 outstanding")).toBeVisible();
    await session.context.close();

    session = await open(false, "/admin?view=department-reports", true);
    await session.page.locator('select[name="check"]').selectOption("no");
    await session.page.getByLabel("Live views").fill("0");
    await session.page.getByRole("button", { name: "Submit report" }).click();
    await expect(session.page.getByText("Department report submitted.")).toBeVisible();
    await session.context.close();

    session = await open(false, "/admin?view=service-reports");
    await session.page.locator("select").filter({ has: session.page.locator("option[value=fictional-service]") }).selectOption(service.id);
    await expect(session.page.getByText("Offering recorded: Yes")).toBeVisible();
    await expect(session.page.getByText("1 submitted · 0 outstanding")).toBeVisible();
    await session.page.locator('select[name="member"]').selectOption('member');
    await session.page.locator('select').filter({ has: session.page.locator('option[value=worker]') }).selectOption('worker');
    await session.page.getByRole('checkbox', { name: /permission to be contacted/i }).check();
    await session.page.getByRole('button', { name: 'Save absence' }).click();
    await expect(session.page.getByText('Absence saved and follow-up assigned.')).toBeVisible();
    await expect(session.page.getByText('Fictional member', { exact: true })).toBeVisible();
    await session.page.getByLabel("Topic", { exact: true }).fill("Fictional service topic");
    await session.page.getByRole("button", { name: "Submit for review" }).click();
    await expect(session.page.getByText("Report submitted for review.")).toBeVisible();
    await session.context.close();

    session = await open(true, "/admin?view=service-reports");
    await session.page.locator("select").filter({ has: session.page.locator("option[value=fictional-service]") }).selectOption(service.id);
    await expect(session.page.getByText("Fictional service topic", { exact: true })).toBeVisible();
    await session.page.getByRole("button", { name: "Mark reviewed" }).click();
    await expect(session.page.getByText("Report marked reviewed.")).toBeVisible();
    assert.equal(await session.page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    await session.context.close();
    session = await open(true, "/admin?view=department-reports");
    await session.page.getByText("Set up recurring department reports", { exact: true }).click();
    await session.page.locator('select[name="event"]').selectOption("weekly");
    await session.page.locator('select[name="department"]').selectOption("media");
    await session.page.getByLabel("Reporter’s Pulse OS login email").fill("reporter@example.test");
    await session.page.getByRole("button", { name: "Save recurring reporter" }).click();
    await expect(session.page.getByText("Fictional weekly service · Media & Creative · Fictional reporter")).toBeVisible();
    await session.context.close();

    session = await open(true, "/admin?view=pastor");
    await expect(session.page.getByText("Two missed Sundays in a row")).toBeVisible();
    await expect(session.page.getByRole("link", { name: "Open absentee follow-up" })).toHaveAttribute("href", "/admin?view=followup&source=absentee");
    await session.context.close();
    console.log(`PASS member absence assignment and Pastor flag at ${width}px`);
    console.log(`PASS assignment from Pastor overview, worker submission and Pastor review at ${width}px`);
  }
} finally {
  await browser.close();
}
