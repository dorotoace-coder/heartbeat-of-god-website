# Pulse motion review

This branch changes presentation only. No migration, production writes, merge, deployment, email, payment, meeting activation or new monitoring is included. The official HBG logo and existing permissions remain intact.

## Free resources

Components were installed through the free [Magic UI registry](https://magicui.design/) (MIT, retained in `src/components/magicui/LICENSE.md`). No Pro components. `components.json` routes registry components into `src/components/magicui`, and its utils alias uses the existing `src/lib/cn.ts`. Existing `Button.tsx` and `framer-motion` remain; `motion` is installed separately for the registry components.

The local heart is [Lordicon FREE System Outline Heart, ID 20](https://lordicon.com/icons/system/outline/20-heart), obtained from the author's public [UI components assets](https://github.com/lordicondev/ui-components/tree/main/shared/public/icons). The [free licence](https://lordicon.com/docs/license/free) attribution appears in `src/components/Footer.tsx`. JSON/SVG and source credit are in `public/icons/lordicon/`. The React player follows [Lordicon's React documentation](https://lordicon.com/docs/react); no icon CDN or Pro asset is used at runtime.

## Upgrade and page review notes

| # | Upgrade and files | Page review / limits |
|---|---|---|
| 1 | Light rays + aurora text: `src/components/home/Hero.tsx`, `src/app/page.tsx` | The Psalm is actually the homepage closing Scripture, so its location and wording are preserved. Violet-sky/gold light complements the existing scene. HeroStage and HeroEmbers remain unchanged. Removed the redundant closing fade wrapper so Scripture is never hidden. |
| 2 | Text reveal: `src/components/magicui/text-reveal.tsx`, `src/app/daily-word/page.tsx`, `src/app/daily-word/[slug]/page.tsx` | Real stored verse text reveals by word, without the upstream demo's oversized sticky panel. One full accessible reading; reduced-motion renders plain text. |
| 3 | Animated list: `src/app/prayer-wall/page.tsx`, `src/components/magicui/animated-list.tsx` | Every request remains present and in its original order. Newly inserted children can slide in. Existing approval/refresh behavior is unchanged; this does not add a realtime subscription. |
| 4 | Heart player: `src/components/prayer-wall/PrayedButton.tsx`, `PrayerHeart.tsx`, footer | One play on an eligible tap, existing RPC/count behavior retained. Repeated/busy taps blocked. Static local SVG for reduced motion. |
| 5 | Number ticker: `src/components/give/GiveClient.tsx` | The app has no public aggregate gift total. Ticker therefore displays only the actual selected gift, explicitly labelled, with a stable accessible amount. **Confetti skipped**: the success URL and Paystack browser callback do not provide server-verified receipt evidence. No confetti on URL flags or pending transfers. |
| 6 | Circular pledge progress: installed `src/components/magicui/animated-circular-progress-bar.tsx` | **UI skipped**: the page has no comparable goal/received pair in the same currency and period. A pledge is not a payment or goal. No sample percentage shown. |
| 7 | Featured video dialog: `src/components/media/MediaLibrary.tsx`, `src/components/magicui/hero-video-dialog.tsx` | Uses a real published YouTube recording from the existing filtered library. Native modal, Escape, close button, focus return, iframe removed on close. No autoplay or automatic feed. Withdrawn recordings stay excluded. |
| 8 | Dotted map: installed `src/components/magicui/dotted-map.tsx` | **UI skipped**: no verified aggregate attendee nation/city coordinates exist. Venue and speaker origins are not attendance data. No demo markers or private registration locations exposed. |
| 9 | Bento tiles + beams: `src/app/admin/page.tsx`, `src/components/admin/PastorOverview.tsx`, `OperationsFlow.tsx` | Existing permission-filtered queue counts retain their real sources and fallbacks. Diagram labels mailer, inbox, site care as related operations, explicitly not live status or a serial delivery pipeline. Remains inside the authorized overview, not public. |

## Verification

- `npm run lint`: zero errors, 12 non-blocking warnings.
- `npm run build`: production build passes. Browser fixture build uses the same source with a localhost-only synthetic backend, never hosted credentials.
- Standalone Node tests under `tests/`: 17 pass, including marriage model/questionnaire/repository assertions. Journey Python tests: 8 pass.
- Disposable database tests: pilot/training/workspace access, journey, event lifecycle, hosted monitoring/watchdog/resources, media delete/withdrawal, service/calendar and live welcome; program-directory matching/permissions/invitations; inquiry status; member-profile security; partnership security/reversals. Fixtures are destroyed after runs.
- Additional pure scripts: partnership, member profiles, training, Pulse help, site health, person links, program directory, follow-up board, media requests and staff invitations pass. Updated the existing member-profile test's stale login mocks; CommonJS tests use a narrow ESLint override.
- `tests/marriages/auth-api.cjs` is a separate integration runner requiring private disposable local Auth/users fixture paths (`HM_TEST_AUTH_ENV` / `HM_TEST_USERS`). It is not run against production or substituted with fake passing assertions; those private fixture inputs were not available for this visual branch.
- `scripts/test-pulse-motion-browser.mjs`: home, Daily Word archive/detail, Prayer Wall, Give, Partnership, Media, ILPC and Admin at 390px and 1280px, both normal and reduced motion. Checks include overflow, final verse visibility, one prayer save, no URL-triggered confetti, modal Escape/focus/teardown, gift amount changes and motion-preference switches, and the Treasury boundary. Screenshots are local review artifacts; per-page notes above describe the result without publishing private data.
- Public-safe scan runs before every commit. No generated caches or Supabase temporary files are included.

### Reproduce the local browser fixture

Start `node tests/motion/serve-fixture.cjs` on 127.0.0.1:3241. In another terminal, build and start with `NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:3241 NEXT_PUBLIC_SUPABASE_ANON_KEY=local-fictional-fixture`; use `npm run build` then `npm run start -- --hostname 127.0.0.1 --port 3240`. Run `scripts/test-pulse-motion-browser.mjs` with `PLAYWRIGHT_MODULE` set to an installed Playwright test module and optional `CHROME_PATH`. All outbound browser requests except the local app/fixture are blocked. Screenshots default to `/tmp/hbg-motion-screenshots`.
