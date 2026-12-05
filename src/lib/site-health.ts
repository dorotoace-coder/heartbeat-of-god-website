/** Counts/status only: never return recording IDs, errors or provider details. */
export async function checkSiteHealth(probe: (signal: AbortSignal) => PromiseLike<{ error: unknown }>, timeoutMs = 8000) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      Promise.resolve().then(() => probe(controller.signal)),
      new Promise<never>((_, reject) => { timer = setTimeout(() => { controller.abort(); reject(new Error("timeout")); }, timeoutMs); }),
    ]);
    return !result.error;
  } catch { return false; }
  finally { if (timer) clearTimeout(timer); }
}
