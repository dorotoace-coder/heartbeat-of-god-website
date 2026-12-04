import { authorized, checkPublicPages, shouldSend } from "./logic.ts";

const reply = (status: number, body: unknown) =>
  Response.json(body, { status });
export function createHandler(
  env: (name: string) => string | undefined,
  fetcher: typeof fetch = fetch,
) {
  return async (request: Request) => {
    if (request.method !== "POST") {
      return reply(405, { error: "method_not_allowed" });
    }
    if (
      !await authorized(
        request.headers.get("x-site-care-secret"),
        env("HBG_SITE_CARE_SECRET") || "",
      )
    ) return reply(401, { error: "unauthorized" });
    const origin = env("SUPABASE_URL") || "";
    const key = env("SUPABASE_SERVICE_ROLE_KEY") || "";
    if (!origin.startsWith("https://") || !key) {
      return reply(503, { error: "configuration_required" });
    }
    const rpc = async (name: string, body: unknown = {}) => {
      const response = await fetcher(origin + "/rest/v1/rpc/" + name, {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error("database_operation_failed");
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    };
    try {
      const run = await rpc("site_care_begin");
      if (run.duplicate) return reply(200, { duplicate: true });
      const checks = await checkPublicPages(fetcher);
      const state = await rpc("site_care_complete", {
        p_slot: run.slot,
        p_claim: run.claim,
        p_checks: checks,
      });
      let sent = 0, failed = 0;
      if (shouldSend(env("HBG_SITE_CARE_SEND"))) {
        const token = env("HBG_SITE_CARE_TELEGRAM_TOKEN") || "";
        const chat = env("HBG_SITE_CARE_TELEGRAM_CHAT") || "";
        if (!/^\d+:[A-Za-z0-9_-]+$/.test(token) || !/^-?\d+$/.test(chat)) {
          return reply(503, {
            error: "alert_configuration_required",
            checks_saved: true,
          });
        }
        for (let i = 0; i < 3; i++) {
          const notice = await rpc("site_care_claim_notice");
          if (!notice) break;
          let outcome = "failed";
          try {
            const response = await fetcher(
              "https://api.telegram.org/bot" + token + "/sendMessage",
              {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  chat_id: chat,
                  text: notice.message,
                  disable_web_page_preview: true,
                }),
                redirect: "error",
                signal: AbortSignal.timeout(10000),
              },
            );
            const result = await response.json();
            if (response.ok && result.ok === true) outcome = "sent";
          } catch {
            /* Delivery may have succeeded before a timeout; never retry this claim automatically. */
          }
          await rpc("site_care_finish_notice", {
            p_id: notice.id,
            p_claim: notice.claim,
            p_status: outcome,
          });
          if (outcome === "sent") {
            sent++;
          } else failed++;
        }
      }
      return reply(200, {
        healthy: state.healthy,
        sent,
        failed,
        alerts_enabled: shouldSend(env("HBG_SITE_CARE_SEND")),
      });
    } catch {
      return reply(503, { error: "check_failed" });
    }
  };
}
