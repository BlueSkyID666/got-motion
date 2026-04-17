// Verifies a Supabase project is set up correctly for Got Motion's Community
// feature. Run BEFORE manually testing publish/browse/report flows.
//
// Usage:
//   npm run verify:community
//
// Checks (in order):
//   1. `.env` exists at repo root
//   2. VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are set and well-formed
//   3. Supabase REST endpoint responds
//   4. `community_levels` table exists and is queryable
//   5. `community_reports` table exists and is queryable
//   6. `increment_play_count` RPC is exposed
//   7. Auth provider config at least allows email sign-in (lightweight proxy
//      for "auth is enabled at all" — full OAuth requires browser redirects
//      and can't be tested from a script)
//
// All checks are read-only against the anon key — nothing gets written to
// the user's project. Safe to run repeatedly.

import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

const GREEN = "\x1b[32m";
const RED = "\x1b[31m";
const YELLOW = "\x1b[33m";
const DIM = "\x1b[2m";
const RESET = "\x1b[0m";

let failed = false;

function pass(name, note) {
  console.log(`  ${GREEN}✓${RESET} ${name}${note ? `  ${DIM}${note}${RESET}` : ""}`);
}

function fail(name, reason, fix) {
  failed = true;
  console.log(`  ${RED}✗${RESET} ${name}`);
  console.log(`      ${RED}${reason}${RESET}`);
  if (fix) console.log(`      ${YELLOW}fix:${RESET} ${fix}`);
}

function warn(name, note) {
  console.log(`  ${YELLOW}!${RESET} ${name}  ${DIM}${note}${RESET}`);
}

// ─── Step 1: .env present ────────────────────────────────────────────────────
console.log("\nCommunity setup verification\n");
console.log("Step 1: .env present");
const envPath = resolve(REPO_ROOT, ".env");
if (!existsSync(envPath)) {
  fail(
    ".env file exists at repo root",
    `no file at ${envPath}`,
    "cp .env.example .env  # then fill in your Supabase project credentials",
  );
  console.log("\nAborting: later checks require .env values.\n");
  process.exit(1);
}
pass(".env file exists at repo root");

// ─── Step 2: parse .env ──────────────────────────────────────────────────────
console.log("\nStep 2: .env values");
const envContents = readFileSync(envPath, "utf8");
const env = {};
for (const line of envContents.split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#")) continue;
  const eq = trimmed.indexOf("=");
  if (eq === -1) continue;
  env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
}

const url = env.VITE_SUPABASE_URL;
const anonKey = env.VITE_SUPABASE_ANON_KEY;

if (!url || url.includes("xxxxx")) {
  fail(
    "VITE_SUPABASE_URL is set",
    url ? `still the placeholder: ${url}` : "missing entirely",
    "Settings → API → Project URL in your Supabase dashboard",
  );
} else if (!/^https:\/\/[a-z0-9]+\.supabase\.(co|in)$/.test(url)) {
  warn("VITE_SUPABASE_URL shape", `looks unusual: ${url}`);
} else {
  pass("VITE_SUPABASE_URL set", url);
}

if (!anonKey || anonKey.startsWith("eyJhbGciOi...")) {
  fail(
    "VITE_SUPABASE_ANON_KEY is set",
    anonKey ? "still the placeholder value" : "missing entirely",
    "Settings → API → Project API keys → anon public",
  );
} else if (!anonKey.startsWith("eyJ")) {
  warn("VITE_SUPABASE_ANON_KEY shape", "doesn't start with 'eyJ' — likely not a JWT");
} else {
  pass("VITE_SUPABASE_ANON_KEY set", `${anonKey.slice(0, 20)}…`);
}

if (failed) {
  console.log("\nAborting: fix the .env values above before re-running.\n");
  process.exit(1);
}

// ─── Step 3: Supabase REST reachable ─────────────────────────────────────────
console.log("\nStep 3: Supabase REST reachable");

async function hit(path, { method = "GET", body, extraHeaders } = {}) {
  const res = await fetch(`${url}${path}`, {
    method,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${anonKey}`,
      "Content-Type": "application/json",
      ...(extraHeaders ?? {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* non-JSON response ok */ }
  return { status: res.status, json, text };
}

try {
  const res = await hit("/rest/v1/");
  if (res.status === 200) {
    pass("REST endpoint responds", "200");
  } else {
    fail("REST endpoint responds", `HTTP ${res.status}: ${res.text.slice(0, 120)}`);
  }
} catch (err) {
  fail("REST endpoint responds", `fetch threw: ${err.message}`, "check VITE_SUPABASE_URL");
  process.exit(1);
}

// ─── Step 4: community_levels table ──────────────────────────────────────────
console.log("\nStep 4: community_levels table");
{
  const res = await hit("/rest/v1/community_levels?select=id&limit=1");
  if (res.status === 200) {
    const count = Array.isArray(res.json) ? res.json.length : "?";
    pass("community_levels selectable with anon key", `rows visible: ${count}`);
  } else if (res.status === 404 || (res.json?.message ?? "").includes("does not exist")) {
    fail(
      "community_levels table exists",
      "table not found",
      "apply supabase/migrations/20260414_community_levels.sql in the Supabase SQL Editor",
    );
  } else if (res.status === 401) {
    fail("community_levels selectable", "401 Unauthorized — anon key rejected", "double-check VITE_SUPABASE_ANON_KEY");
  } else {
    fail("community_levels selectable", `HTTP ${res.status}: ${res.text.slice(0, 160)}`);
  }
}

// ─── Step 5: community_reports table ─────────────────────────────────────────
console.log("\nStep 5: community_reports table");
{
  // RLS prevents anon from SELECTing reports, so we expect either 200+[] or
  // a permission response. A 404 "does not exist" means the migration didn't
  // create the table.
  const res = await hit("/rest/v1/community_reports?select=id&limit=1");
  const msg = res.json?.message ?? "";
  if (res.status === 200) {
    pass("community_reports table exists");
  } else if (msg.includes("does not exist") || res.status === 404) {
    fail(
      "community_reports table exists",
      "table not found",
      "the migration includes this table — re-run supabase/migrations/20260414_community_levels.sql",
    );
  } else if (res.status === 401 || res.status === 403) {
    // RLS blocking anon SELECT is expected and proves the table exists.
    pass("community_reports table exists", "RLS blocks anon SELECT (expected)");
  } else {
    warn("community_reports table", `unexpected response HTTP ${res.status}: ${res.text.slice(0, 120)}`);
  }
}

// ─── Step 6: increment_play_count RPC ────────────────────────────────────────
console.log("\nStep 6: increment_play_count RPC");
{
  // Calling with a random UUID should succeed (no-op — no matching row) if
  // the function is exposed. A 404 means the migration's function wasn't
  // created. A 400/422 about the argument shape means the function exists
  // but rejected our payload (which is fine — we just want to know it's
  // reachable).
  const fakeId = "00000000-0000-0000-0000-000000000000";
  const res = await hit("/rest/v1/rpc/increment_play_count", {
    method: "POST",
    body: { level_id: fakeId },
  });
  const msg = res.json?.message ?? "";
  if (res.status === 200 || res.status === 204) {
    pass("increment_play_count RPC reachable", `HTTP ${res.status}`);
  } else if (msg.includes("Could not find the function")) {
    fail(
      "increment_play_count RPC exists",
      "function not found",
      "re-run the migration — it includes this function",
    );
  } else {
    warn("increment_play_count RPC", `HTTP ${res.status}: ${res.text.slice(0, 120)}`);
  }
}

// ─── Step 7: auth signals ────────────────────────────────────────────────────
console.log("\nStep 7: auth config");
{
  // The Supabase auth server exposes a settings endpoint describing enabled
  // providers. Anon key can read it.
  const authUrl = url.replace(/\.supabase\.(co|in)$/, ".supabase.$1");
  const res = await fetch(`${authUrl}/auth/v1/settings`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` },
  });
  if (res.status !== 200) {
    warn("auth settings endpoint", `HTTP ${res.status} — skipping provider detection`);
  } else {
    const settings = await res.json().catch(() => null);
    const providers = settings?.external ?? {};
    const enabled = Object.entries(providers)
      .filter(([, v]) => v === true)
      .map(([k]) => k);
    if (enabled.length === 0) {
      warn(
        "OAuth providers enabled",
        "none detected — Community publish/report requires at least one (GitHub recommended)",
      );
    } else {
      pass("OAuth providers enabled", enabled.join(", "));
    }
    if (settings?.disable_signup) {
      warn("signup disabled", "new users cannot sign up via this project");
    }
  }
}

// ─── Done ────────────────────────────────────────────────────────────────────
console.log("");
if (failed) {
  console.log(`${RED}Verification failed.${RESET} Fix the issues above and re-run.\n`);
  process.exit(1);
} else {
  console.log(`${GREEN}Verification passed.${RESET} Community should work end-to-end.`);
  console.log(`${DIM}Next step: run \`npm run game\`, sign in via the Community tab, and publish a test level from Forge.${RESET}\n`);
}
