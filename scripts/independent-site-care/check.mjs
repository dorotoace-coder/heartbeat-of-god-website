/** No credentials, member data, provider URLs or response bodies enter logs. */
export async function check(fetcher = fetch) {
  try {
    const response = await fetcher('https://heartbeatofgod.ca/api/site-health', {redirect:'error',signal:AbortSignal.timeout(12000),headers:{'User-Agent':'HBGIndependentSiteCare/1.0','Cache-Control':'no-cache'}});
    if (!response.ok) return false;
    const text = await response.text();
    return text.length < 100 && JSON.parse(text).healthy === true;
  } catch { return false; }
}
export async function run(fetcher = fetch, pause = ms => new Promise(resolve => setTimeout(resolve,ms))) {
  if (await check(fetcher)) return true;
  await pause(20000);
  return check(fetcher);
}
if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  const healthy = await run();
  console.log(healthy ? 'HBG website and public database read are available.' : 'HBG website/database check failed twice. Review production status.');
  process.exitCode = healthy ? 0 : 1;
}
