# Pilot foundations release

Apply the access migration before the shared-service migration, then deploy the app. Both migrations preserve existing operational records. The access migration creates an explicit pastoral approval registry seeded from the existing pastoral office. Inspect that seed before release.

Administrators retain operational access. Curriculum publication and pastoral readiness reviews use explicit Lead Pastor approval. Teaching edits and routine learner review continue through their existing assignments.

Workers with multiple assignments can choose a department. The server checks the complete assignment list before accepting a choice and rechecks it on every access lookup. A revoked assignment cannot be restored by a saved preference. The selection is account-wide, so another open tab may need refreshing after a switch.

All service pickers use shared real service identifiers. The shared picker materialises eligible published weekly occurrences from the last eight weeks. An initial mapping selects the existing Sunday and Wednesday events. A Lead Pastor may change that mapping through the protected configure_service_event function. Existing service occurrences remain available after an event is disabled, preserving historical financial and attendance references. Calendar opening can create schedule occurrences but creates no attendance, check-in or money records.

## Separate church installations

Use a separate Supabase project, private storage and deployment per pilot church. The present app still has HBG public-site content and a Nigeria-specific service model. Complete a public-content review and provision independent credentials before onboarding another church.

The workspace supports these public build-time identity settings.
- NEXT_PUBLIC_PULSE_NAME sets the workspace title.
- NEXT_PUBLIC_PULSE_LOCATION sets the service location label.
- NEXT_PUBLIC_PULSE_LOGO selects a local public logo asset.
- NEXT_PUBLIC_PULSE_CURRENCY selects NGN by default or CAD.

These labels do not partition records. Each pilot needs its own database. Keep Africa/Lagos and WAT for the Nigeria pilot. Service scheduling and attendance remain whole-minute operations.

## Verification

Run TypeScript, targeted lint, the training and help checks, the event timezone tests and the production build. The Pulse quality workflow runs app checks and the synthetic database suite.

Run the database and restore suite against a disposable local PostgreSQL container.
- Set PULSE_TEST_POSTGRES_CONTAINER to the container name.
- Run bash scripts/test-pilot-database.sh.
- The script creates uniquely named synthetic databases, verifies role denials and service consistency, dumps and restores the fixture, compares curriculum fingerprints and removes only those databases.

This proves the migration and restoration mechanics on fixtures. Establish an encrypted production backup, storage backup and a timed restoration rehearsal before promising a recovery service level.

Run scripts/test-pilot-foundations-browser.mjs against a locally built preview with the placeholder Supabase configuration. The browser intercepts remote data requests and uses fictional people. It verifies two-department navigation, unavailable Treasury access and retained original payloads after an interrupted person save. scripts/test-workspace-help-browser.mjs covers headcount validation, interrupted-save recovery and H help.

## Release and rollback

Record the prior deployment and take an approved database backup before production migration. Verify the explicit pastoral approval registry, department lists and configured service events after migration. A worker must complete a genuine task under their own account to validate adoption.

An app-only rollback can use the prior deployment, but its older workspace routing cannot switch between departments. Retain the approval registry and private records. Do not reinstate the older broad approval helper to resolve an interface error. Fix forward if the restored interface exposes unavailable approval buttons.
