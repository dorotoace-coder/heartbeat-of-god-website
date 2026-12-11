// Fictional people and accounts only; every remote request is intercepted and this script refuses external app targets.
// Usage: start a local build with placeholder Supabase settings, then
//   TEST_BASE_URL=http://127.0.0.1:3251 PLAYWRIGHT_MODULE=playwright node scripts/test-newcomer-followup-browser.mjs
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || '@playwright/test');
const base = process.env.TEST_BASE_URL || 'http://127.0.0.1:3251';
assert.equal(new URL(base).hostname, '127.0.0.1');
const out = process.env.SCREENSHOT_DIR || '/tmp/hbg-newcomer-followup-screenshots';
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH });
const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const lead = id(1), owner = id(2), intakeWorker = id(3);
const hours = h => new Date(Date.now() + h * 3_600_000).toISOString();
// Visit: 23:59 Lagos time (UTC+1) seven ministry days after registration.
const visitDue = registered => { const l = new Date(Date.parse(registered) + 3_600_000); return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth(), l.getUTCDate() + 7, 22, 59)).toISOString(); };
const checkpoints = (offset, done = []) => [
  { step: 'welcome', due_at: hours(offset + 24), completed_at: done.includes('welcome') ? hours(offset + 2) : null, attempts: done.includes('welcome') ? 0 : 1 },
  { step: 'call', due_at: hours(offset + 36), completed_at: null, attempts: 0 },
  { step: 'visit', due_at: visitDue(hours(offset)), completed_at: null, attempts: 0 },
];
const plans = () => [
  { id: id(11), full_name: 'Ada Example', phone: '+234 800 000 0000', kind: 'first_timer', status: 'open', review_state: null, owner_id: owner, // public-safe-ok: fictional
    registered_at: hours(-26), closed_at: null, version: 2, checkpoints: checkpoints(-26), call_attempts: 0, first_call_attempt: null, linked_registrations: 1 },
  { id: id(12), full_name: 'Bayo Sample', phone: null, kind: 'new_convert', status: 'open', review_state: null, owner_id: owner,
    registered_at: hours(-20), closed_at: null, version: 3, checkpoints: checkpoints(-20, ['welcome']), call_attempts: 0, first_call_attempt: null, linked_registrations: 0 },
  { id: id(13), full_name: 'Chika Placeholder', phone: null, kind: 'first_timer', status: 'no_response', review_state: 'awaiting', owner_id: owner,
    registered_at: hours(-100), closed_at: hours(-1), version: 6, checkpoints: checkpoints(-100, ['welcome']), call_attempts: 3, first_call_attempt: hours(-75), linked_registrations: 0 },
  { id: id(14), full_name: 'Dami Fiction', phone: null, kind: 'first_timer', status: 'open', review_state: null, owner_id: null,
    registered_at: hours(-1), closed_at: null, version: 1, checkpoints: checkpoints(-1), call_attempts: 0, first_call_attempt: null, linked_registrations: 0 },
];
const attention = () => [
  { followup_id: id(11), full_name: 'Ada Example', reason: 'overdue_welcome', due_at: hours(-2), owner_id: owner },
  { followup_id: id(13), full_name: 'Chika Placeholder', reason: 'no_response_review', due_at: hours(-1), owner_id: owner },
];

async function open(user, workspace, path, calls, { isLead = false } = {}, width) {
  const context = await browser.newContext({ viewport: { width, height: 1100 }, reducedMotion: 'reduce' });
  const account = { id: user, email: 'worker@example.test', aud: 'authenticated', role: 'authenticated', user_metadata: { full_name: 'Fictional Worker' } };
  const token = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ sub: user, role: 'authenticated', exp: Date.now() / 1000 + 3600 })).toString('base64url'), 'fixture'].join('.');
  await context.addInitScript(({ account, token, base }) => { if (location.origin === base) localStorage.setItem('sb-placeholder-auth-token', JSON.stringify({ user: account, access_token: token, refresh_token: 'fixture', token_type: 'bearer', expires_at: Date.now() / 1000 + 3600 })); }, { account, token, base });
  const page = await context.newPage(); page.setDefaultTimeout(15000);
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', async route => {
    const req = route.request(), url = new URL(req.url()), endpoint = url.pathname.split('/').at(-1);
    if (url.origin === base) return route.continue();
    if (url.hostname !== 'placeholder.supabase.co') return route.abort();
    const reply = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.pathname === '/auth/v1/user') return reply(account);
    if (endpoint === 'staff_workspace') return reply(workspace);
    if (endpoint === 'staff_workspaces') return reply([workspace]);
    if (endpoint === 'learning_journey_state') return reply({ welcomed_at: '2026-12-03', courses: [] });
    if (endpoint === 'preparation_state') return reply({ actor: user, lead: false, finance: false, churches: [], expense_options: [], services: [], tasks: [] });
    if (endpoint === 'outreach_workers') return reply([{ user_id: lead, full_name: 'Fictional Lead' }, { user_id: owner, full_name: 'Fictional Follow-up Person' }]);
    if (endpoint === 'newcomer_followup_board') return reply(isLead ? plans() : plans().filter(p => p.owner_id === user));
    if (endpoint === 'newcomer_access') return reply({ lead: isLead, pastoral: false });
    if (endpoint === 'newcomer_attention') return isLead ? reply(attention()) : reply({ code: '42501', message: 'denied' }, 403);
    if (endpoint === 'newcomer_followup_summary') return reply({ open: 3, overdue: 1, unassigned: 1, awaiting_review: 1, no_permission: 0 });
    if (endpoint === 'newcomer_followup_events') return reply([
      { id: id(31), entry: 'attempt', step: 'welcome', outcome: 'message_sent', note: 'Fictional welcome text sent.', owner_id: null, actor_id: owner, occurred_at: hours(-3) },
      { id: id(30), entry: 'assigned', step: null, outcome: null, note: null, owner_id: owner, actor_id: lead, occurred_at: hours(-20) },
    ]);
    if (['newcomer_record', 'newcomer_intake', 'newcomer_assign'].includes(endpoint)) {
      calls.push({ endpoint, body: req.postDataJSON() });
      return reply(endpoint === 'newcomer_intake' ? { person_id: id(40), outcome: 'duplicate', status: 'open', registered_on: '2026-12-06' } : null);
    }
    if (req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { 'content-range': '*/0' }, body: '' });
    return reply([]);
  });
  await page.goto(base + path);
  return { page, close: async () => { assert.deepEqual(errors, []); assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'no sideways scroll'); await context.close(); } };
}

try {
  for (const width of [390, 1280]) {
    // My next action on the calm home: the follow-up person's soonest checkpoint.
    let calls = [];
    let view = await open(owner, 'evangelism', '/admin?view=next-action', calls, {}, width);
    await view.page.getByRole('heading', { name: 'Welcome message for Ada Example' }).waitFor();
    assert.ok(await view.page.getByText('1 more newcomer assigned to you.').isVisible());
    assert.equal(await view.page.getByRole('link', { name: 'Open my follow-ups' }).getAttribute('href'), '/admin?view=followup&assigned=mine');
    await view.page.screenshot({ path: `${out}/my-next-action-${width}.png`, fullPage: true });
    await view.close();

    // Board for a Follow-Up Lead, opened from My next action on "Assigned to me".
    calls = [];
    view = await open(lead, 'evangelism', '/admin?view=followup', calls, { isLead: true }, width);
    const page = view.page;
    await page.getByRole('heading', { name: 'Newcomer follow-up' }).waitFor();
    const card = page.getByRole('article', { name: 'Newcomer Ada Example' });
    await card.waitFor();
    assert.ok(await card.getByText('Follow-up person: Fictional Follow-up Person').isVisible());
    assert.ok(await page.getByRole('article', { name: 'Newcomer Chika Placeholder' }).getByText('Needs your review').isVisible());
    await page.screenshot({ path: `${out}/followup-board-${width}.png`, fullPage: true });
    await card.getByText('Log an attempt or contact').click();
    await card.getByLabel('Message sent').check();
    assert.equal(await card.getByLabel('Reply received').count(), 1, 'welcome accepts a reply as contact');
    await card.getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Ada Example: Message sent saved as an attempt.').waitFor();
    await card.waitFor();
    assert.equal(calls.at(-1).endpoint, 'newcomer_record');
    assert.equal(calls.at(-1).body.p_outcome, 'message_sent');
    assert.equal(calls.at(-1).body.p_step, 'welcome');
    await card.getByText('Log an attempt or contact').click();
    await card.getByRole('combobox', { name: /^Checkpoint/ }).selectOption('call');
    assert.equal(await card.getByLabel('Reply received').count(), 0, 'a reply does not complete the phone call');
    await card.getByText('No response?').click();
    assert.ok(await card.getByText('0 of 3 call attempts recorded.').isVisible());
    assert.ok(await card.getByRole('button', { name: 'Close as No response' }).isDisabled());
    await card.getByRole('button', { name: 'View follow-up history' }).click();
    await card.getByText('Welcome message: Message sent (attempt)').waitFor();
    await card.screenshot({ path: `${out}/newcomer-card-${width}.png` });
    await page.getByLabel('Assignment').selectOption('mine');
    assert.equal(await page.getByRole('article', { name: 'Newcomer Dami Fiction' }).count(), 0);
    await view.close();

    // Intake: newcomer type and permission appear only when needed; a second registration is linked.
    calls = [];
    view = await open(intakeWorker, 'attendance', '/admin?view=attendance', calls, {}, width);
    await view.page.getByText('Record a member or first-time visitor', { exact: true }).click();
    assert.equal(await view.page.getByText('They agreed to be contacted for follow-up').count(), 0);
    await view.page.getByLabel('Full name', { exact: true }).fill('Ada Example');
    await view.page.getByLabel('Who is this?').selectOption('first_timer');
    await view.page.getByText('They agreed to be contacted for follow-up').click();
    await view.page.getByRole('button', { name: 'Save person', exact: true }).click();
    await view.page.getByText(/already registered on 2026-12-06/).waitFor();
    assert.equal(calls[0].body.p_kind, 'first_timer');
    assert.equal(calls[0].body.p_permission, true);
    await view.page.screenshot({ path: `${out}/intake-duplicate-${width}.png`, fullPage: true });
    await view.close();
    console.log(`PASS newcomer follow-up at ${width}px: next action, board, attempt logging, call contacts, no-response gate, history, mine filter, intake duplicate`);
  }
} finally { await browser.close(); }
