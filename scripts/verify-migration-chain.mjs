import { readdir } from "node:fs/promises";
import { join } from "node:path";

const migrationsDir = join(process.cwd(), "supabase", "migrations");
const files = (await readdir(migrationsDir)).filter((name) => name.endsWith(".sql")).sort();

const required = [
  "20261206203207_eschool_schema_boundary.sql",
  "20261207085537_eschool_server_access_boundary.sql",
  "20261207101337_eschool_server_schema_access.sql",
  "20261207133000_security_event_rate_limit.sql"
];

const missing = required.filter((name) => !files.includes(name));
if (missing.length) {
  throw new Error(`Missing required migration files: ${missing.join(", ")}`);
}

const legacyPublicMigrations = files.filter((name) => name.startsWith("20260827_") || name.startsWith("20260828_"));
if (legacyPublicMigrations.length) {
  throw new Error(`Legacy public-schema migrations must stay outside the active chain: ${legacyPublicMigrations.join(", ")}`);
}

const versions = files.map((name) => name.split("_")[0]);
if (new Set(versions).size !== versions.length) {
  throw new Error("Duplicate migration version prefixes detected.");
}

console.log(`Verified ${files.length} active migration files and required E-School ordering.`);
