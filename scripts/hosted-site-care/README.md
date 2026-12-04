# Hosted site-care rollout

Preparation only. The migration and files do not activate a schedule or send alerts.

Supabase Cron invokes the hbg-site-care Edge Function every five minutes. Four public endpoints are checked with bounded GETs. Private database state suppresses duplicate windows, requires two adjacent failures before an outage notice, records recovery and queues a daily counts-only summary after 09:00 WAT. Telegram delivery requires its separate send switch. No model calls, ministry emails, registration records or member data are involved.

## Release order

1. Review and apply the hosted_site_care migration. It creates private monitoring state and service-only RPCs, without installing extensions or jobs.
2. Provision a random 64-character scheduler secret as HBG_SITE_CARE_SECRET on the Edge Function and site_care_secret in Vault. Put the exact function URL in Vault as site_care_function_url. Never place secrets in SQL committed to Git, process arguments, logs or a browser.
3. Configure the approved alert bot and recipient using HBG_SITE_CARE_TELEGRAM_TOKEN and HBG_SITE_CARE_TELEGRAM_CHAT. Keep HBG_SITE_CARE_SEND off. The function validates its own x-site-care-secret; gateway JWT checking is intentionally off for this function only.
4. Deploy the exact reviewed function. Verify missing/wrong secrets return 401 and a correct manual call records a fresh heartbeat with alerts disabled. Repeat in the same five-minute window must be suppressed.
5. Apply prepare-schedule.sql and watchdog.sql. Both jobs are created paused. The watchdog uses separate Vault entries site_care_telegram_token and site_care_telegram_chat, plus site_care_alerts_enabled initially set to 0 and can alert even when the Edge Function has stopped. Verify its pg_net response handling before activation.
6. With explicit activation approval, verify an alert reaches the approved recipient, set HBG_SITE_CARE_SEND=1 and Vault site_care_alerts_enabled=1, run activate.sql, and observe successive cloud runs. Verify real pg_net completion, not only queued request IDs. Do not simulate a real site outage by changing production pages; use a private test environment.
7. Confirm cloud runs while the Mac/Hermes runtime is offline before claiming the requested independence. No local parallel job should duplicate this monitor.

## Bounds and limitations

The schedule produces about 288 Edge invocations/day, about 8640 per 30-day month, plus public GETs and database operations. Use the existing project's quota; verify current usage and do not upgrade a plan automatically. It introduces no paid model or new project. It cannot detect a total outage of its own Supabase provider; independent external monitoring would cover that failure mode.

A missed Edge heartbeat produces a separate watchdog alert after 15 minutes, with at most one reminder per three hours and a recovery notice. The watchdog also records sent/failed/uncertain HTTP delivery results. Ambiguous Telegram sends are not automatically retried. If alert delivery is unverified, report monitoring without claiming reliable notification coverage.

RPC state keeps runs 30 days and completed notices/delivery history 90 days. Claimed uncertain notices remain for operator investigation. Heartbeats and alerts contain counts/status only. The monitor does not edit site content, publish events, reset passwords or change access. Browser-based authenticated save checks remain a separate release check.

Rollback: run pause.sql, set HBG_SITE_CARE_SEND=0 and Vault site_care_alerts_enabled=0, and remove the deployed function if needed. Keep additive records pending review. Do not disturb other cron jobs or ministry communication workers. Future secret rotation must update both the function and Vault before resuming.

## Verification before release

Run `deno check supabase/functions/hbg-site-care/index.ts` and `deno test supabase/functions/hbg-site-care/logic.test.ts supabase/functions/hbg-site-care/handler.test.ts`. The tests have no network or environment permissions and use fictional credentials. The disposable PostgreSQL suite also exercises the watchdog with synthetic HTTP, Vault and Cron interfaces; this does not replace the later hosted activation checks.
