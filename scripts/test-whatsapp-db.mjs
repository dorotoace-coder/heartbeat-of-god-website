// Use a disposable PGlite installation. No hosted database credentials needed.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
const db = new PGlite();
try {
  await db.exec("create role authenticated; create role anon; create role service_role;");
  for (const path of [
    "tests/preparation/bootstrap.sql",
    "supabase/migrations/20261206125048_service_preparation.sql",
    "tests/whatsapp/setup.sql",
    "supabase/migrations-pending/whatsapp_drafts.sql",
    "tests/whatsapp/checks.sql",
  ]) await db.exec(readFileSync(path, "utf8"));
  console.log("WhatsApp consent and draft queue tests passed.");
} finally {
  await db.close();
}
