# Pulse OS Help

Sign-in help is built into the app. The H helper answers locally using the task guides readable by the signed-in user. Questions stay in memory. H cannot change records, approve access or send messages.

Keep department guides, videos, captions, posters and combined teaching packs in the private authoring directory outside this public checkout. Its source file is named `guides-source.ts`; exports use `guides.json` and `assets/`. Each guide has a stable ID with a matching database access rule. Unrecognised guide IDs are denied.

## Prepare and verify

1. Update the guide for the actual screen, confirmation and recovery steps. Use fictional data for demonstrations.
2. Run `node scripts/export-pulse-help.mjs PRIVATE_PACK`. Render PDFs with `python3 scripts/export-pulse-help-pdf.py --data PRIVATE_PACK/guides.json --output PRIVATE_PACK/assets --poster PRIVATE_PACK/assets/pulse-os-overview.png`.
3. Run `node scripts/import-pulse-help.mjs PRIVATE_PACK` to validate the 25 guides, eight captioned clips and four teaching downloads locally.
4. On an approved release, apply the two migrations first. Import the private pack with `node scripts/import-pulse-help.mjs PRIVATE_PACK --apply PROJECT_URL` using approved server-side credentials in the environment. The import checks the target and bucket privacy, uploads files before guide metadata and supports retry.
5. Deploy the app. Check a worker, an unassigned member and a reviewer. Verify the old public file URLs are unavailable on all active aliases. Older public copies, Git history and previously downloaded files require separate handling.

Keep the scoped database policies active during rollback. Reverting to a build with public tutorial files would expose those older copies again.
