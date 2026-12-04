import { authorized, checkPublicPages, shouldSend } from "./logic.ts";
function assert(value: unknown, message = "Assertion failed"): asserts value {
  if (!value) throw new Error(message);
}
Deno.test("shared secret must match and have sufficient entropy", async () => {
  const secret = "a".repeat(64);
  assert(await authorized(secret, secret));
  assert(!await authorized("b".repeat(64), secret));
  assert(!await authorized(null, secret));
  assert(!await authorized("short", "short"));
});
Deno.test("healthy public shells and an empty event feed pass", async () => {
  const fetcher = (async (input: RequestInfo | URL) =>
    new Response(
      String(input).endsWith("/api/public-events")
        ? "[]"
        : "Heartbeat Programs Opening sign in",
    )) as typeof fetch;
  const result = await checkPublicPages(fetcher);
  assert(Object.values(result).every(Boolean));
});
Deno.test("failure, wrong body, malformed API and expired promotions stay unhealthy", async () => {
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.endsWith("/login")) return new Response("wrong body");
    if (url.endsWith("/programs")) throw Error("offline");
    if (url.endsWith("/api/public-events")) {
      return Response.json([{
        id: "fictional",
        event_date: "2000-01-01T00:00:00Z",
      }]);
    }
    return new Response("unavailable", { status: 503 });
  }) as typeof fetch;
  const result = await checkPublicPages(fetcher);
  assert(!Object.values(result).some(Boolean));
});
Deno.test("oversized page body is rejected", async () => {
  const result = await checkPublicPages(
    (async () => new Response("x".repeat(2_000_001))) as typeof fetch,
  );
  assert(!Object.values(result).some(Boolean));
});
Deno.test("fetches use fixed paths, deadlines and reject redirects", async () => {
  const calls: string[] = [];
  await checkPublicPages(
    (async (input: RequestInfo | URL, options?: RequestInit) => {
      calls.push(String(input));
      assert(options?.redirect === "error");
      assert(options?.signal);
      return new Response("[]");
    }) as typeof fetch,
  );
  assert(calls.length === 4);
  assert(calls.every((url) => url.startsWith("https://heartbeatofgod.ca/")));
});
Deno.test("alert delivery is off by default", () => {
  assert(!shouldSend(undefined));
  assert(!shouldSend("true"));
  assert(shouldSend("1"));
});
