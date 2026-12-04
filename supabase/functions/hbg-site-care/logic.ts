export type Checks = Record<
  "home" | "login" | "programs" | "events_api",
  boolean
>;
export async function authorized(
  provided: string | null,
  expected: string,
): Promise<boolean> {
  if (!provided || expected.length < 32 || provided.length > 256) return false;
  const encode = new TextEncoder();
  const [a, b] = await Promise.all(
    [provided, expected].map((value) =>
      crypto.subtle.digest("SHA-256", encode.encode(value))
    ),
  );
  const left = new Uint8Array(a), right = new Uint8Array(b);
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left[i] ^ right[i];
  return difference === 0;
}
/** Four fixed destinations; never fetch a URL supplied by a caller or redirect. */
export async function checkPublicPages(
  fetcher: typeof fetch = fetch,
): Promise<Checks> {
  const targets = [
    ["home", "/", "Heartbeat"],
    ["login", "/login", "Opening sign in"],
    ["programs", "/programs", "Programs"],
    ["events_api", "/api/public-events", null],
  ] as const;
  const rows = await Promise.all(targets.map(async ([key, path, marker]) => {
    try {
      const response = await fetcher("https://heartbeatofgod.ca" + path, {
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: { "User-Agent": "HBGHostedSiteCare/1.0" },
      });
      if (!response.ok) return [key, false] as const;
      const reader = response.body?.getReader();
      if (!reader) return [key, false] as const;
      let size = 0;
      const chunks: Uint8Array[] = [];
      while (true) {
        const result = await reader.read();
        if (result.done) break;
        size += result.value.byteLength;
        if (size > 2_000_000) {
          await reader.cancel();
          return [key, false] as const;
        }
        chunks.push(result.value);
      }
      const bytes = new Uint8Array(size);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.length;
      }
      const text = new TextDecoder().decode(bytes);
      if (marker) {
        return [
          key,
          text.toLowerCase().includes(marker.toLowerCase()),
        ] as const;
      }
      const events: unknown = JSON.parse(text);
      return [
        key,
        Array.isArray(events) &&
        events.every((event) =>
          event && typeof event.id === "string" &&
          Number.isFinite(
            Date.parse(event.event_ends_at || event.event_date),
          ) && Date.parse(event.event_ends_at || event.event_date) > Date.now()
        ),
      ] as const;
    } catch {
      return [key, false] as const;
    }
  }));
  return Object.fromEntries(rows) as Checks;
}
export function shouldSend(value: string | undefined): boolean {
  return value === "1";
}
