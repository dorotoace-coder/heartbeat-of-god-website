import { createHandler } from "./handler.ts";
function assert(v: unknown): asserts v {
  if (!v) throw Error("Assertion failed");
}
const secret = "a".repeat(64);
const base = {
  HBG_SITE_CARE_SECRET: secret,
  SUPABASE_URL: "https://example.test",
  SUPABASE_SERVICE_ROLE_KEY: "fictional-key",
};
const request = () =>
  new Request("https://example.test/worker", {
    method: "POST",
    headers: { "x-site-care-secret": secret },
  });
Deno.test("unauthorized invocation cannot perform checks or database writes", async () => {
  let called = false;
  const handler = createHandler(
    (n) => base[n as keyof typeof base],
    (async () => {
      called = true;
      throw Error();
    }) as typeof fetch,
  );
  const response = await handler(
    new Request("https://example.test/worker", { method: "POST" }),
  );
  assert(response.status === 401);
  assert(!called);
});
Deno.test("duplicate schedule window performs no repeated work", async () => {
  let calls = 0;
  const handler = createHandler(
    (n) => base[n as keyof typeof base],
    (async () => {
      calls++;
      return Response.json({ duplicate: true });
    }) as typeof fetch,
  );
  assert((await handler(request())).status === 200);
  assert(calls === 1);
});
Deno.test("default dry alerts record health but never call Telegram", async () => {
  const calls: string[] = [];
  const handler = createHandler(
    (n) => base[n as keyof typeof base],
    (async (input: RequestInfo | URL) => {
      const url = String(input);
      calls.push(url);
      if (url.endsWith("/site_care_begin")) {
        return Response.json({
          slot: 1,
          claim: "fictional",
        });
      }
      if (url.endsWith("/site_care_complete")) {
        return Response.json({
          healthy: true,
        });
      }
      return new Response(
        url.endsWith("/api/public-events")
          ? "[]"
          : "Heartbeat Programs Opening sign in",
      );
    }) as typeof fetch,
  );
  const response = await handler(request());
  const result = await response.json();
  assert(result.healthy);
  assert(!result.alerts_enabled);
  assert(!calls.some((url) => url.includes("telegram")));
});
Deno.test("uncertain alert send is marked failed once without automatic resend", async () => {
  const config = {
    ...base,
    HBG_SITE_CARE_SEND: "1",
    HBG_SITE_CARE_TELEGRAM_TOKEN: "123:fictional",
    HBG_SITE_CARE_TELEGRAM_CHAT: "123",
  };
  let claims = 0, sends = 0;
  let outcome = "";
  const handler = createHandler(
    (n) => config[n as keyof typeof config],
    (async (input: RequestInfo | URL, options?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/site_care_begin")) {
        return Response.json({
          slot: 1,
          claim: "fictional",
        });
      }
      if (url.endsWith("/site_care_complete")) {
        return Response.json({
          healthy: true,
        });
      }
      if (url.endsWith("/site_care_claim_notice")) {
        return Response.json(
          claims++ === 0
            ? {
              id: "fictional",
              claim: "fictional",
              message: "Fictional alert",
            }
            : null,
        );
      }
      if (url.includes("api.telegram.org")) {
        sends++;
        throw Error("ambiguous timeout");
      }
      if (url.endsWith("/site_care_finish_notice")) {
        outcome = JSON.parse(String(options?.body)).p_status;
        return new Response("null");
      }
      return new Response(
        url.endsWith("/api/public-events")
          ? "[]"
          : "Heartbeat Programs Opening sign in",
      );
    }) as typeof fetch,
  );
  const response = await handler(request());
  assert((await response.json()).failed === 1);
  assert(sends === 1);
  assert(outcome === "failed");
});
