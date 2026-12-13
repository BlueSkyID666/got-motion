# Community Hosting Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship Phase 1 community level hosting on Supabase: players sign in via GitHub/Google/Discord, publish up to 2 of their Forge levels to a shared library, browse and play other players' levels, and report problematic content.

**Architecture:** A new `src/community/` folder owns all community-specific code, talking to Supabase via a single shared client. A new `"community"` top-level mode in `createGame.ts` mounts a Community tab as a peer of the existing Forge hub. The Forge hub gains a Publish button per library entry; clicking it routes through the community module's publish flow which validates, checks quota, and inserts into Postgres. Browse is anonymous-friendly — sign-in is only required to publish, report, or save-to-library. The 2-level quota is enforced both client-side and via row-level security so bypassing the client doesn't bypass the rule.

**Tech Stack:** TypeScript + Vite (existing), `@supabase/supabase-js` (new dependency), Supabase free-tier hosted (Postgres + Auth + RLS), no test runner — verification via `npm run build` + the existing `tests/forge-smoke.mjs` Playwright harness extended with a community-anonymous variant.

---

## Verification conventions

The project has no test runner. Each task closes with:

1. `npm run build` passes (TypeScript + Vite).
2. `npm run test:smoke` passes (the existing Forge headless smoke; we'll add `npm run test:smoke:community` for the community-anonymous variant after Task 13).
3. Where behavior is runtime-observable, the implementer notes any manual verification needed (e.g. "click Forge → Publish → see toast"). The user runs these manually because they require a live Supabase connection.

**Tasks involving Supabase queries cannot be fully verified without the user's Supabase project being configured.** The build-and-smoke gate confirms the code compiles and doesn't crash on load; live verification of publish/browse/report flows is a final user-facing checkpoint after all code tasks ship.

---

## Prerequisites — User does this once before code work begins

This is **not a code task**. The user (you) does this in a browser before the implementer subagent starts Task 2. Most code tasks can land before you complete this; only the final manual smoke checkpoint requires it. But doing it early is recommended.

- [ ] **Step P.1: Create a free Supabase account**

Visit https://supabase.com and sign up. No credit card required.

- [ ] **Step P.2: Create a new project**

Name suggestion: `got-motion`. Pick a region close to you. Set a database password (save it somewhere — you won't need it for development but you'll want it for emergencies). Wait ~2 minutes for the project to provision.

- [ ] **Step P.3: Copy the project URL and anon key**

In the Supabase dashboard, go to **Settings → API**. Copy:
- **Project URL** (looks like `https://xxxxx.supabase.co`)
- **Project API keys → anon public** (a long JWT starting with `eyJ...`)

- [ ] **Step P.4: Create `.env` in the repo root**

```bash
cd /Users/jph/got-motion
cat > .env <<EOF
VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJ... (paste the full key)
EOF
```

`.env` is gitignored by Vite's defaults — it will not be committed.

- [ ] **Step P.5: Apply the database migration**

This step happens after Task 2 lands the migration file.

In the Supabase dashboard, go to **SQL Editor → New query**. Open `supabase/migrations/20260414_community_levels.sql` from the repo, copy its entire contents, paste into the Supabase SQL Editor, and click **Run**. You should see "Success. No rows returned." Refresh the **Database → Tables** view; you should see `community_levels` and `community_reports` listed.

- [ ] **Step P.6: Configure auth providers**

In the Supabase dashboard, go to **Authentication → Providers**. For each of GitHub, Google, and Discord:

**GitHub:**
1. At https://github.com/settings/developers click **New OAuth App**
2. Application name: `Got Motion (dev)`
3. Homepage URL: `http://localhost:5173`
4. Authorization callback URL: copy from Supabase's GitHub provider page (looks like `https://xxxxx.supabase.co/auth/v1/callback`)
5. Click **Register application**
6. Copy **Client ID** and click **Generate a new client secret**, copy that too
7. In Supabase, paste them into the GitHub provider, toggle **Enabled**, click **Save**

**Google:**
1. At https://console.cloud.google.com create a new project (any name)
2. APIs & Services → OAuth consent screen → External → fill required fields → Save
3. APIs & Services → Credentials → Create Credentials → OAuth client ID → Web application
4. Authorized redirect URIs: paste the Supabase callback URL
5. Copy Client ID and Client Secret into Supabase's Google provider, enable, save

**Discord:**
1. At https://discord.com/developers/applications click **New Application**
2. Name it, save
3. OAuth2 → Add Redirect: paste the Supabase callback URL
4. Copy Client ID and Client Secret into Supabase's Discord provider, enable, save

- [ ] **Step P.7: Set the redirect URLs**

In Supabase: **Authentication → URL Configuration**. Add to **Redirect URLs**:
- `http://localhost:5173/**`
- `http://127.0.0.1:5173/**`
- (Production URL when one exists — skip for now)

Save.

You're done with operational setup. The implementer can now work through Tasks 1–15.

---

## Task list

1. Add `@supabase/supabase-js` dependency, `.env.example`, and the Supabase client factory
2. Commit the database migration SQL
3. Build the auth subsystem (`src/community/auth.ts` + `signInModal.ts`)
4. Build the library API (`src/community/library.ts`)
5. Add `"community"` top-level mode + main-menu nav entry (stub)
6. Build the Community tab landing screen with browse + sort + filter
7. Build the community level card render
8. Add the quota badge + "Your published levels" surface
9. Add `borrowedFromCommunity` flag to `createForgeSession`
10. Wire the play-from-community click → starts a borrowed Forge session
11. Add `publishedAs` field to Forge library entries + `publishStatus.ts`
12. Inject the Publish/Unpublish button into the Forge hub
13. Implement publish, update, and unpublish flows
14. Implement the report flow (button on community cards + INSERT)
15. Add the "Save to my library" button on borrowed sessions
16. Anonymous community smoke test
17. README setup section + docs/DEVLOG.md ship entry

Each task ends with a commit. Tasks are dependency-ordered so every commit leaves `main` in a runnable state.

---

## Task 1: Add `@supabase/supabase-js` dependency, `.env.example`, and the Supabase client factory

**Why first:** Every subsequent task references the Supabase client. Landing the dependency + the shared client factory is the foundation.

**Files:**
- Modify: `package.json` (add `@supabase/supabase-js` to dependencies)
- Create: `.env.example`
- Create: `src/community/supabase.ts`

- [ ] **Step 1.1: Install `@supabase/supabase-js`**

```bash
cd /Users/jph/got-motion
npm install @supabase/supabase-js
```

This adds the dependency to `package.json` and updates `package-lock.json`.

- [ ] **Step 1.2: Create `.env.example`**

```bash
cat > .env.example <<'EOF'
# Supabase project credentials for community hosting.
# Copy this file to .env and fill in the values from your Supabase
# project's Settings → API page.
#
# .env is gitignored by Vite — never commit it.

VITE_SUPABASE_URL=https://xxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
EOF
```

- [ ] **Step 1.3: Create `src/community/supabase.ts`**

```ts
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Vite exposes env vars prefixed with VITE_ on import.meta.env at build time.
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL ?? "").trim();
const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? "").trim();

export const isCommunityConfigured =
  SUPABASE_URL.length > 0 && SUPABASE_ANON_KEY.length > 0;

let cachedClient: SupabaseClient | null = null;

/**
 * Returns the shared Supabase client. Throws if community hosting is not
 * configured (i.e. .env is missing or incomplete). Callers should check
 * isCommunityConfigured first when they want to render an "offline" UI
 * instead of crashing.
 */
export function getSupabaseClient(): SupabaseClient {
  if (!isCommunityConfigured) {
    throw new Error(
      "Community hosting is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.",
    );
  }
  if (!cachedClient) {
    cachedClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return cachedClient;
}
```

- [ ] **Step 1.4: Build**

```bash
npm run build
```

Expected: passes. The new `src/community/supabase.ts` file is type-checked and bundled, but nothing imports it yet so no runtime code paths exercise it.

- [ ] **Step 1.5: Commit**

```bash
git add package.json package-lock.json .env.example src/community/supabase.ts
git commit -m "feat: add supabase client factory and community env scaffolding"
```

---

## Task 2: Commit the database migration SQL

**Why:** The user runs this once via the Supabase dashboard. Committing it to the repo is the canonical schema record.

**Files:**
- Create: `supabase/migrations/20260414_community_levels.sql`

- [ ] **Step 2.1: Create the migrations directory**

```bash
mkdir -p supabase/migrations
```

- [ ] **Step 2.2: Write the migration**

Create `supabase/migrations/20260414_community_levels.sql` with this exact content:

```sql
-- Community Hosting Phase 1 — Initial schema
-- Apply via Supabase dashboard → SQL Editor → New query → paste → Run.

-- Community levels: published levels with metadata
create table public.community_levels (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  author_display_name text not null,
  name text not null,
  level_json jsonb not null,
  thumbnail_data_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  play_count integer not null default 0,
  hidden boolean not null default false,
  hidden_reason text
);

create index community_levels_created_at_idx on public.community_levels (created_at desc);
create index community_levels_play_count_idx on public.community_levels (play_count desc);
create index community_levels_author_idx on public.community_levels (author_id);

-- Reports: per-level flagging
create table public.community_reports (
  id uuid primary key default gen_random_uuid(),
  level_id uuid not null references public.community_levels(id) on delete cascade,
  reporter_id uuid not null references auth.users(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  unique (level_id, reporter_id)
);

create index community_reports_level_idx on public.community_reports (level_id);

-- Auto-hide a level once it has 3+ reports
create or replace function check_report_threshold() returns trigger language plpgsql as $$
begin
  update public.community_levels
  set hidden = true,
      hidden_reason = 'auto_hidden_3_reports'
  where id = new.level_id
    and (select count(*) from public.community_reports where level_id = new.level_id) >= 3;
  return new;
end;
$$;

create trigger community_reports_threshold
  after insert on public.community_reports
  for each row execute function check_report_threshold();

-- RLS: anyone can read non-hidden levels (or hidden ones owned by themselves)
alter table public.community_levels enable row level security;

create policy "Anyone can read visible community levels"
  on public.community_levels for select
  using (hidden = false or auth.uid() = author_id);

create policy "Users can publish their own levels (max 2)"
  on public.community_levels for insert
  with check (
    auth.uid() = author_id
    and (select count(*) from public.community_levels where author_id = auth.uid()) < 2
  );

create policy "Users can update their own levels"
  on public.community_levels for update
  using (auth.uid() = author_id)
  with check (auth.uid() = author_id);

create policy "Users can delete their own levels"
  on public.community_levels for delete
  using (auth.uid() = author_id);

-- Reports: insert-only by signed-in users; readable only by the reporter
alter table public.community_reports enable row level security;

create policy "Signed-in users can report"
  on public.community_reports for insert
  with check (auth.uid() = reporter_id);

create policy "Users can read their own reports"
  on public.community_reports for select
  using (auth.uid() = reporter_id);

-- Public RPC for incrementing play count (callable without auth)
create or replace function increment_play_count(level_id uuid)
returns void language plpgsql security definer as $$
begin
  update public.community_levels
  set play_count = play_count + 1
  where id = level_id and hidden = false;
end;
$$;

grant execute on function increment_play_count to anon, authenticated;
```

- [ ] **Step 2.3: Verify the file is well-formed SQL syntactically**

The SQL is not actually executed during the build. It's just a text file at this point. Visually re-read the file to confirm there are no obvious typos.

- [ ] **Step 2.4: Commit**

```bash
git add supabase/migrations/20260414_community_levels.sql
git commit -m "feat: add community hosting database migration"
```

---

## Task 3: Build the auth subsystem

**Why:** Almost every community feature gates on whether the user is signed in. Auth must exist before publish, report, or quota-display tasks.

**Files:**
- Create: `src/community/auth.ts`
- Create: `src/community/ui/signInModal.ts`
- Create: `src/community/style.css` (initial — sign-in modal styles)

- [ ] **Step 3.1: Create `src/community/auth.ts`**

```ts
import { getSupabaseClient, isCommunityConfigured } from "./supabase";

export interface CommunityUser {
  id: string;
  displayName: string;
  provider: string;
}

type Listener = (user: CommunityUser | null) => void;

const listeners = new Set<Listener>();
let currentUser: CommunityUser | null = null;
let initialized = false;

function userFromSession(session: { user: { id: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown>; email?: string | null } } | null): CommunityUser | null {
  if (!session) return null;
  const meta = session.user.user_metadata ?? {};
  const appMeta = session.user.app_metadata ?? {};
  const displayName =
    (meta.user_name as string | undefined)
    ?? (meta.full_name as string | undefined)
    ?? (meta.name as string | undefined)
    ?? (session.user.email as string | undefined)
    ?? "Anonymous";
  const provider = (appMeta.provider as string | undefined) ?? "unknown";
  return { id: session.user.id, displayName, provider };
}

function emit(): void {
  for (const listener of listeners) {
    listener(currentUser);
  }
}

async function ensureInitialized(): Promise<void> {
  if (initialized || !isCommunityConfigured) {
    initialized = true;
    return;
  }
  initialized = true;
  const supabase = getSupabaseClient();
  const { data } = await supabase.auth.getSession();
  currentUser = userFromSession(data.session);
  supabase.auth.onAuthStateChange((_event, session) => {
    currentUser = userFromSession(session);
    emit();
  });
  emit();
}

// Kick off initialization at module load. We don't await this — callers that
// need the latest state subscribe via subscribeAuthChanges and get notified
// once the initial session restore completes.
void ensureInitialized();

export function getCurrentUser(): CommunityUser | null {
  return currentUser;
}

export function subscribeAuthChanges(listener: Listener): () => void {
  listeners.add(listener);
  // Fire once with the current value so the listener doesn't have to query.
  listener(currentUser);
  return () => listeners.delete(listener);
}

export async function signInWith(provider: "github" | "google" | "discord"): Promise<void> {
  if (!isCommunityConfigured) {
    throw new Error("Community hosting is not configured.");
  }
  const supabase = getSupabaseClient();
  await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo: window.location.origin + window.location.pathname,
    },
  });
  // The user is now redirected to the OAuth provider. The page will reload
  // when they return. The reload triggers ensureInitialized which restores
  // the session and emits the new user.
}

export async function signOut(): Promise<void> {
  if (!isCommunityConfigured) return;
  const supabase = getSupabaseClient();
  await supabase.auth.signOut();
  currentUser = null;
  emit();
}
```

- [ ] **Step 3.2: Create `src/community/ui/signInModal.ts`**

```ts
import { signInWith } from "../auth";

export interface SignInModalHandle {
  dispose(): void;
}

/**
 * Shows a modal with three OAuth provider buttons and an explanatory reason.
 * The user clicks a provider; signInWith redirects to the OAuth flow. When the
 * page reloads, the auth store picks up the new session.
 */
export function showSignInModal(reason: string): SignInModalHandle {
  const root = document.createElement("div");
  root.className = "community-sign-in-modal";
  root.innerHTML = `
    <div class="community-sign-in-modal__panel">
      <h2>Sign In</h2>
      <p class="community-sign-in-modal__reason"></p>
      <div class="community-sign-in-modal__providers">
        <button type="button" data-provider="github">Sign in with GitHub</button>
        <button type="button" data-provider="google">Sign in with Google</button>
        <button type="button" data-provider="discord">Sign in with Discord</button>
      </div>
      <button type="button" class="community-sign-in-modal__cancel">Cancel</button>
    </div>
  `;
  root.querySelector<HTMLElement>(".community-sign-in-modal__reason")!.textContent = reason;
  document.body.appendChild(root);

  const handlers: Array<() => void> = [];

  for (const button of root.querySelectorAll<HTMLButtonElement>("[data-provider]")) {
    const handler = () => {
      const provider = button.dataset.provider as "github" | "google" | "discord";
      void signInWith(provider).catch((error) => {
        window.alert(`Sign-in failed: ${(error as Error).message}`);
      });
    };
    button.addEventListener("click", handler);
    handlers.push(() => button.removeEventListener("click", handler));
  }

  const cancelButton = root.querySelector<HTMLButtonElement>(".community-sign-in-modal__cancel")!;
  const cancelHandler = () => dispose();
  cancelButton.addEventListener("click", cancelHandler);
  handlers.push(() => cancelButton.removeEventListener("click", cancelHandler));

  function dispose(): void {
    for (const off of handlers) off();
    root.remove();
  }

  return { dispose };
}
```

- [ ] **Step 3.3: Create `src/community/style.css`**

```css
/* ===== Sign-in modal ===== */
.community-sign-in-modal {
  position: fixed;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(8, 10, 16, 0.78);
  backdrop-filter: blur(6px);
  z-index: 90;
  pointer-events: auto;
  font-family: inherit;
  color: #e8ecf6;
}

.community-sign-in-modal__panel {
  width: min(420px, 90%);
  padding: 28px 32px 24px;
  background: #11141c;
  border: 1px solid #2a2f3d;
  border-radius: 14px;
}

.community-sign-in-modal__panel h2 {
  margin: 0 0 8px;
  font-size: 20px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.community-sign-in-modal__reason {
  margin: 0 0 20px;
  font-size: 13px;
  color: #9aa3bc;
}

.community-sign-in-modal__providers {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.community-sign-in-modal__providers button {
  padding: 12px 16px;
  background: #1a1f2b;
  border: 1px solid #2a2f3d;
  border-radius: 10px;
  color: #e8ecf6;
  cursor: pointer;
  font: inherit;
  font-size: 14px;
  font-weight: 500;
  text-align: center;
}

.community-sign-in-modal__providers button:hover {
  background: #222838;
  border-color: #4058ff;
}

.community-sign-in-modal__cancel {
  margin-top: 16px;
  padding: 8px 14px;
  background: transparent;
  border: 1px solid #3a4056;
  border-radius: 8px;
  color: #9aa3bc;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
  width: 100%;
}
```

- [ ] **Step 3.4: Build**

```bash
npm run build
```

Expected: passes. Nothing imports `auth.ts` yet, but it's type-checked.

- [ ] **Step 3.5: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8 passes (no community code paths are touched, but the build pipeline now bundles community files).

- [ ] **Step 3.6: Commit**

```bash
git add src/community/auth.ts src/community/ui/signInModal.ts src/community/style.css
git commit -m "feat: add community auth module and sign-in modal"
```

---

## Task 4: Build the library API

**Why:** Pure CRUD layer that the rest of the community module talks through. Wraps every Supabase call so the upper layers don't import `@supabase/supabase-js` directly.

**Files:**
- Create: `src/community/library.ts`

- [ ] **Step 4.1: Create `src/community/library.ts`**

```ts
import { getSupabaseClient, isCommunityConfigured } from "./supabase";
import { getCurrentUser } from "./auth";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";

export type CommunitySortMode = "newest" | "popular" | "random";

export interface CommunityLevelMeta {
  id: string;
  authorId: string;
  authorDisplayName: string;
  name: string;
  thumbnailDataUrl: string | null;
  createdAt: string;
  updatedAt: string;
  playCount: number;
}

export interface CommunityLevelFull extends CommunityLevelMeta {
  level: SerializedLevelDefinition;
}

export interface PublishInput {
  name: string;
  level: SerializedLevelDefinition;
  thumbnailDataUrl: string | null;
}

export interface UpdateInput extends PublishInput {
  id: string;
}

const META_COLUMNS =
  "id, author_id, author_display_name, name, thumbnail_data_url, created_at, updated_at, play_count";

function rowToMeta(row: any): CommunityLevelMeta {
  return {
    id: row.id,
    authorId: row.author_id,
    authorDisplayName: row.author_display_name,
    name: row.name,
    thumbnailDataUrl: row.thumbnail_data_url,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    playCount: row.play_count ?? 0,
  };
}

function rowToFull(row: any): CommunityLevelFull {
  return {
    ...rowToMeta(row),
    level: row.level_json,
  };
}

export async function listCommunityLevels(opts: {
  sort: CommunitySortMode;
  offset: number;
  limit: number;
}): Promise<CommunityLevelMeta[]> {
  if (!isCommunityConfigured) return [];
  const supabase = getSupabaseClient();
  const orderColumn =
    opts.sort === "popular" ? "play_count"
    : opts.sort === "random" ? "id"
    : "created_at";
  const { data, error } = await supabase
    .from("community_levels")
    .select(META_COLUMNS)
    .eq("hidden", false)
    .order(orderColumn, { ascending: false })
    .range(opts.offset, opts.offset + opts.limit - 1);
  if (error) throw error;
  let metas = (data ?? []).map(rowToMeta);
  if (opts.sort === "random") {
    // Client-side shuffle of the fetched page; only meaningful on the first
    // page, falls back to id-ordered on subsequent pages.
    metas = metas.sort(() => Math.random() - 0.5);
  }
  return metas;
}

export async function fetchCommunityLevel(id: string): Promise<CommunityLevelFull | null> {
  if (!isCommunityConfigured) return null;
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("community_levels")
    .select("*")
    .eq("id", id)
    .single();
  if (error) {
    if (error.code === "PGRST116") return null; // Row not found
    throw error;
  }
  return rowToFull(data);
}

export async function getMyPublishedLevels(): Promise<CommunityLevelMeta[]> {
  if (!isCommunityConfigured) return [];
  const user = getCurrentUser();
  if (!user) return [];
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("community_levels")
    .select(META_COLUMNS)
    .eq("author_id", user.id)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(rowToMeta);
}

export async function getMyPublishedCount(): Promise<number> {
  if (!isCommunityConfigured) return 0;
  const user = getCurrentUser();
  if (!user) return 0;
  const supabase = getSupabaseClient();
  const { count, error } = await supabase
    .from("community_levels")
    .select("id", { count: "exact", head: true })
    .eq("author_id", user.id);
  if (error) throw error;
  return count ?? 0;
}

export async function publishCommunityLevel(input: PublishInput): Promise<{ id: string }> {
  if (!isCommunityConfigured) throw new Error("Community hosting is not configured.");
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in to publish.");
  const supabase = getSupabaseClient();
  const { data, error } = await supabase
    .from("community_levels")
    .insert({
      author_id: user.id,
      author_display_name: user.displayName,
      name: input.name,
      level_json: input.level as unknown as Record<string, unknown>,
      thumbnail_data_url: input.thumbnailDataUrl,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id };
}

export async function updateCommunityLevel(input: UpdateInput): Promise<void> {
  if (!isCommunityConfigured) throw new Error("Community hosting is not configured.");
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in to update.");
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("community_levels")
    .update({
      name: input.name,
      level_json: input.level as unknown as Record<string, unknown>,
      thumbnail_data_url: input.thumbnailDataUrl,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.id)
    .eq("author_id", user.id);
  if (error) throw error;
}

export async function deleteCommunityLevel(id: string): Promise<void> {
  if (!isCommunityConfigured) throw new Error("Community hosting is not configured.");
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in to delete.");
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("community_levels")
    .delete()
    .eq("id", id)
    .eq("author_id", user.id);
  if (error) throw error;
}

export async function reportLevel(input: { levelId: string; reason: string | null }): Promise<void> {
  if (!isCommunityConfigured) throw new Error("Community hosting is not configured.");
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in to report.");
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .from("community_reports")
    .insert({
      level_id: input.levelId,
      reporter_id: user.id,
      reason: input.reason,
    });
  if (error) {
    // Duplicate report from the same user is silent — treat as success.
    if (error.code === "23505") return;
    throw error;
  }
}

export async function incrementPlayCount(id: string): Promise<void> {
  if (!isCommunityConfigured) return;
  const supabase = getSupabaseClient();
  // Best-effort fire-and-forget. Any error is swallowed.
  await supabase.rpc("increment_play_count", { level_id: id }).catch(() => {});
}
```

- [ ] **Step 4.2: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 4.3: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8.

- [ ] **Step 4.4: Commit**

```bash
git add src/community/library.ts
git commit -m "feat: add community library CRUD api over supabase"
```

---

## Task 5: Add `"community"` top-level mode + main-menu nav entry (stub)

**Why:** Before any UI exists, wire the entry point. Clicking Forge in the main menu currently transitions to `mode === "forge"`; we add the same pattern for `mode === "community"` with a placeholder body.

**Files:**
- Modify: `src/game/createGame.ts`
- Modify: `src/game/simulation/types.ts`
- Modify: `src/game/simulation/viewState.ts`
- Modify: `src/game/simulation/runtimePresentation.ts`

- [ ] **Step 5.1: Extend `GameMode` and related unions**

In `src/game/simulation/types.ts`, find `OverlayActionId`, `MainMenuSection`, and `MainMenuEntryState.action` (Task 5 of the original Forge plan extended these for `"forge"` — extend them again for `"community"`).

For each of those unions, add `| "community"`. Example:

```ts
export type OverlayActionId = "campaign" | "forge" | "community" | /* existing values */;
```

(Replace the `/* existing values */` comment with whatever the actual union currently contains. Don't drop existing values.)

In `src/game/simulation/runtimePresentation.ts`, find `RuntimeGameMode` and add `| "community"`.

In `src/game/createGame.ts`, find `GameMode` (around line 139, where Task 5 of the Forge plan added `"forge"`). Add `| "community"`:

```ts
export type GameMode = "title" | "pause" | "playing" | "results" | "forge" | "community";
```

- [ ] **Step 5.2: Add the Community nav entry**

In `src/game/simulation/viewState.ts`, find `buildMainMenuState` (Task 5 of the Forge plan added a Forge entry between Campaign and Multiplayer). Add a Community entry between Forge and Multiplayer. Match the exact shape of the existing entries.

```ts
{
  section: "community",
  label: "Community",
  description: "Browse and publish player-made levels.",
  action: "community",
  badge: "New",
},
```

- [ ] **Step 5.3: Add Community-mode handling in `createGame.ts`**

Find the existing forge mode handling block. Add parallel code for community.

Add new state variables near `forgeSession`:
```ts
let communitySession: { dispose(): void } | null = null;
```

Add new functions near `enterForgeMode`/`exitForgeMode`:

```ts
function enterCommunityMode(): void {
  if (communitySession) communitySession.dispose();
  // Stub: a placeholder div until Task 6 mounts the real Community tab.
  const placeholder = document.createElement("div");
  placeholder.className = "community-stub";
  placeholder.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(8,10,16,0.92);color:#e8ecf6;font:600 16px/1.4 inherit;z-index:60;pointer-events:auto;";
  placeholder.textContent = "Community tab stub. Press M to return.";
  hudRoot.appendChild(placeholder);
  communitySession = {
    dispose() {
      placeholder.remove();
    },
  };
  mode = "community";
  cameraRig.setEnabled(false);
}

function exitCommunityMode(): void {
  if (communitySession) {
    communitySession.dispose();
    communitySession = null;
  }
  mode = "title";
  openTitleMenu();
}
```

(Adjust variable names — `hudRoot` may be called something else in the actual codebase. Use whatever the forge wiring uses.)

Find where the main-menu nav action is dispatched (Task 5 of Forge added a `case "forge"` branch). Add a parallel branch:

```ts
case "community": {
  enterCommunityMode();
  break;
}
```

Find the `M`-key handling. The `consumeMenu` path returns to the main menu from various modes. Add a branch for community:

```ts
} else if (mode === "community") {
  exitCommunityMode();
}
```

Or add the check wherever the `else if (mode === "forge")` branch lives.

- [ ] **Step 5.4: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 5.5: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8.

- [ ] **Step 5.6: Commit**

```bash
git add src/game/createGame.ts src/game/simulation/types.ts src/game/simulation/viewState.ts src/game/simulation/runtimePresentation.ts
git commit -m "feat: add community top-level mode and main-menu nav entry (stub)"
```

---

## Task 6: Build the Community tab landing screen with browse + sort + filter

**Why:** The first real Community UI. Replaces the stub with a browse-only view that anyone can use without signing in.

**Files:**
- Create: `src/community/ui/tab.ts`
- Create: `src/community/ui/card.ts`
- Modify: `src/community/style.css` (append browse styles)
- Modify: `src/game/createGame.ts` (replace stub with the real createCommunityTab call)

- [ ] **Step 6.1: Create `src/community/ui/card.ts`**

This is a pure render function for one community card. Only rendering — click handlers are wired by the parent.

```ts
import type { CommunityLevelMeta } from "../library";

export interface CardActions {
  onPlay: (entryId: string) => void;
  onReport: (entryId: string) => void;
  onSaveToLibrary?: (entryId: string) => void;
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const now = Date.now();
  const seconds = Math.max(0, Math.floor((now - then) / 1000));
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

export function renderCommunityCard(entry: CommunityLevelMeta, actions: CardActions, options: { canSave: boolean } = { canSave: false }): HTMLElement {
  const card = document.createElement("article");
  card.className = "community-card";
  card.dataset.cardId = entry.id;
  const thumb = entry.thumbnailDataUrl
    ? `<img src="${entry.thumbnailDataUrl}" alt="${escapeHtml(entry.name)} thumbnail" />`
    : `<div class="community-card__thumb-placeholder">No preview</div>`;
  card.innerHTML = `
    <div class="community-card__thumb">${thumb}</div>
    <div class="community-card__body">
      <h3>${escapeHtml(entry.name)}</h3>
      <p class="community-card__meta">${escapeHtml(entry.authorDisplayName)} · ${relativeTime(entry.createdAt)}</p>
      <p class="community-card__meta">${entry.playCount} plays</p>
      <div class="community-card__actions">
        <button type="button" data-card-action="play">Play</button>
        ${options.canSave ? `<button type="button" data-card-action="save">Save</button>` : ""}
        <button type="button" data-card-action="report" class="community-card__report" title="Report this level">⚑</button>
      </div>
    </div>
  `;

  card.querySelector<HTMLButtonElement>("[data-card-action='play']")!.addEventListener("click", () => actions.onPlay(entry.id));
  card.querySelector<HTMLButtonElement>("[data-card-action='report']")!.addEventListener("click", () => actions.onReport(entry.id));
  const saveBtn = card.querySelector<HTMLButtonElement>("[data-card-action='save']");
  if (saveBtn && actions.onSaveToLibrary) {
    saveBtn.addEventListener("click", () => actions.onSaveToLibrary!(entry.id));
  }

  return card;
}
```

- [ ] **Step 6.2: Create `src/community/ui/tab.ts`**

```ts
import { isCommunityConfigured } from "../supabase";
import { getCurrentUser, signOut, subscribeAuthChanges, type CommunityUser } from "../auth";
import { listCommunityLevels, type CommunityLevelMeta, type CommunitySortMode } from "../library";
import { showSignInModal } from "./signInModal";
import { renderCommunityCard, type CardActions } from "./card";

export interface CommunityTabActions {
  onPlayLevel: (id: string) => void;
  onReportLevel: (id: string) => void;
  onSaveToLibrary: (id: string) => void;
  onCancel: () => void;
}

export interface CommunityTabHandle {
  dispose(): void;
  refresh(): void;
}

const PAGE_SIZE = 30;

export function createCommunityTab(host: HTMLElement, actions: CommunityTabActions): CommunityTabHandle {
  const root = document.createElement("div");
  root.className = "community-tab";
  host.appendChild(root);

  let unsubscribeAuth: (() => void) | null = null;
  let cards: CommunityLevelMeta[] = [];
  let currentSort: CommunitySortMode = "newest";
  let currentFilter = "";
  let currentOffset = 0;

  function render(): void {
    const user = getCurrentUser();
    const offlineBanner = isCommunityConfigured ? "" : `
      <div class="community-tab__offline">
        Community hosting is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env to enable.
      </div>
    `;
    const authPill = user
      ? `<span class="community-tab__user">Signed in as ${user.displayName} <button type="button" data-action="sign-out">Sign Out</button></span>`
      : `<button type="button" data-action="sign-in">Sign In</button>`;

    root.innerHTML = `
      <div class="community-tab__panel">
        <header class="community-tab__header">
          <h1>Community Levels</h1>
          ${authPill}
          <button type="button" data-action="cancel" class="community-tab__cancel">Back</button>
        </header>
        ${offlineBanner}
        <section class="community-tab__browse">
          <div class="community-tab__controls">
            <input type="search" placeholder="Search by name or author" data-control="search" value="${currentFilter}" />
            <select data-control="sort">
              <option value="newest" ${currentSort === "newest" ? "selected" : ""}>Newest</option>
              <option value="popular" ${currentSort === "popular" ? "selected" : ""}>Most Played</option>
              <option value="random" ${currentSort === "random" ? "selected" : ""}>Random</option>
            </select>
          </div>
          <div class="community-tab__cards" data-cards></div>
          <button type="button" data-action="load-more" class="community-tab__load-more">Load More</button>
        </section>
      </div>
    `;

    const cardsHost = root.querySelector<HTMLElement>("[data-cards]")!;
    const filtered = cards.filter((card) => {
      if (!currentFilter) return true;
      const needle = currentFilter.toLowerCase();
      return (
        card.name.toLowerCase().includes(needle)
        || card.authorDisplayName.toLowerCase().includes(needle)
      );
    });
    if (filtered.length === 0) {
      cardsHost.innerHTML = `<p class="community-tab__empty">${cards.length === 0 ? "No community levels yet." : "No matches for your search."}</p>`;
    } else {
      const cardActions: CardActions = {
        onPlay: actions.onPlayLevel,
        onReport: actions.onReportLevel,
        onSaveToLibrary: user ? actions.onSaveToLibrary : undefined,
      };
      for (const meta of filtered) {
        cardsHost.appendChild(renderCommunityCard(meta, cardActions, { canSave: !!user }));
      }
    }

    root.querySelector("[data-action='cancel']")?.addEventListener("click", () => actions.onCancel());
    root.querySelector("[data-action='sign-in']")?.addEventListener("click", () => {
      showSignInModal("Sign in to publish your levels and report problems.");
    });
    root.querySelector("[data-action='sign-out']")?.addEventListener("click", () => {
      void signOut();
    });
    root.querySelector("[data-action='load-more']")?.addEventListener("click", () => {
      void loadMore();
    });
    root.querySelector<HTMLInputElement>("[data-control='search']")?.addEventListener("input", (e) => {
      currentFilter = (e.target as HTMLInputElement).value;
      renderCards();
    });
    root.querySelector<HTMLSelectElement>("[data-control='sort']")?.addEventListener("change", (e) => {
      currentSort = (e.target as HTMLSelectElement).value as CommunitySortMode;
      currentOffset = 0;
      cards = [];
      void loadMore();
    });
  }

  function renderCards(): void {
    // Re-render only the cards section without rebuilding the entire panel.
    // Simplest implementation: full re-render. Performance is fine for hobby
    // scale (≤30 cards per page).
    render();
  }

  async function loadMore(): Promise<void> {
    if (!isCommunityConfigured) return;
    try {
      const next = await listCommunityLevels({
        sort: currentSort,
        offset: currentOffset,
        limit: PAGE_SIZE,
      });
      cards.push(...next);
      currentOffset += next.length;
      renderCards();
    } catch (error) {
      console.error("Community fetch failed:", error);
      const cardsHost = root.querySelector<HTMLElement>("[data-cards]");
      if (cardsHost) {
        cardsHost.innerHTML = `<p class="community-tab__error">Couldn't reach community: ${(error as Error).message}</p>`;
      }
    }
  }

  unsubscribeAuth = subscribeAuthChanges(() => render());
  void loadMore();

  return {
    dispose() {
      if (unsubscribeAuth) unsubscribeAuth();
      root.remove();
    },
    refresh() {
      currentOffset = 0;
      cards = [];
      void loadMore();
    },
  };
}
```

- [ ] **Step 6.3: Append browse styles to `src/community/style.css`**

Append (do not replace) to the existing file:

```css
/* ===== Community tab ===== */
.community-tab {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 48px 24px;
  background: rgba(8, 10, 16, 0.92);
  overflow-y: auto;
  z-index: 70;
  pointer-events: auto;
  font-family: inherit;
  color: #e8ecf6;
}

.community-tab__panel {
  width: min(1024px, 100%);
}

.community-tab__header {
  display: flex;
  align-items: center;
  gap: 16px;
  margin-bottom: 16px;
}

.community-tab__header h1 {
  margin: 0;
  flex: 1;
  font-size: 24px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.community-tab__user {
  font-size: 12px;
  color: #9aa3bc;
  display: flex;
  align-items: center;
  gap: 8px;
}

.community-tab__user button,
.community-tab__header button[data-action='sign-in'],
.community-tab__cancel {
  padding: 6px 12px;
  background: #1a1f2b;
  border: 1px solid #2a2f3d;
  border-radius: 6px;
  color: #e8ecf6;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}

.community-tab__offline {
  margin: 12px 0;
  padding: 12px 16px;
  background: #2a1f1a;
  border: 1px solid #6a3a2a;
  border-radius: 8px;
  color: #f8d6c2;
  font-size: 12px;
}

.community-tab__controls {
  display: flex;
  gap: 10px;
  margin-bottom: 16px;
}

.community-tab__controls input,
.community-tab__controls select {
  padding: 8px 12px;
  background: #0e1119;
  border: 1px solid #2a2f3d;
  border-radius: 8px;
  color: #e8ecf6;
  font: inherit;
  font-size: 13px;
}

.community-tab__controls input {
  flex: 1;
}

.community-tab__cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
}

.community-tab__empty,
.community-tab__error {
  margin: 24px 0;
  text-align: center;
  font-size: 13px;
  color: #5a6485;
}

.community-tab__error {
  color: #f8c6c8;
}

.community-tab__load-more {
  display: block;
  margin: 20px auto 0;
  padding: 10px 24px;
  background: #1a1f2b;
  border: 1px solid #2a2f3d;
  border-radius: 8px;
  color: #e8ecf6;
  cursor: pointer;
  font: inherit;
  font-size: 13px;
}

/* ===== Community card ===== */
.community-card {
  display: flex;
  flex-direction: column;
  background: #11141c;
  border: 1px solid #2a2f3d;
  border-radius: 10px;
  overflow: hidden;
}

.community-card__thumb {
  aspect-ratio: 16 / 9;
  background: #070a12;
  display: flex;
  align-items: center;
  justify-content: center;
}

.community-card__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.community-card__thumb-placeholder {
  color: #5a6485;
  font-size: 12px;
}

.community-card__body {
  padding: 12px;
}

.community-card__body h3 {
  margin: 0 0 4px;
  font-size: 15px;
}

.community-card__meta {
  margin: 0;
  font-size: 11px;
  color: #9aa3bc;
}

.community-card__actions {
  display: flex;
  gap: 6px;
  margin-top: 10px;
}

.community-card__actions button {
  flex: 1;
  padding: 6px 8px;
  background: #1a1f2b;
  border: 1px solid #2a2f3d;
  border-radius: 6px;
  color: #e8ecf6;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
}

.community-card__actions button:hover {
  background: #222838;
}

.community-card__report {
  flex: 0 0 auto !important;
  width: 30px;
  color: #f8c6c8 !important;
}
```

- [ ] **Step 6.4: Replace the stub in `enterCommunityMode`**

In `src/game/createGame.ts`, find `enterCommunityMode` (added in Task 5). Replace the stub `placeholder` div with a real call to `createCommunityTab`.

Add an import at the top of the file:
```ts
import { createCommunityTab, type CommunityTabHandle } from "../community/ui/tab";
import "../community/style.css";
```

Update the state variable and function:
```ts
let communityTab: CommunityTabHandle | null = null;

function enterCommunityMode(): void {
  if (communityTab) communityTab.dispose();
  communityTab = createCommunityTab(hudRoot, {
    onPlayLevel: (_id) => {
      // Wired in Task 10
      console.warn("Play not yet wired");
    },
    onReportLevel: (_id) => {
      // Wired in Task 14
      console.warn("Report not yet wired");
    },
    onSaveToLibrary: (_id) => {
      // Wired in Task 15
      console.warn("Save-to-library not yet wired");
    },
    onCancel: () => exitCommunityMode(),
  });
  mode = "community";
  cameraRig.setEnabled(false);
}

function exitCommunityMode(): void {
  if (communityTab) {
    communityTab.dispose();
    communityTab = null;
  }
  mode = "title";
  openTitleMenu();
}
```

(Use the actual variable names from the existing forge wiring — `hudRoot`, `cameraRig`, `openTitleMenu` may have different names in the real file.)

- [ ] **Step 6.5: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 6.6: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8 (the existing forge smoke is unaffected).

- [ ] **Step 6.7: Commit**

```bash
git add src/community/ui/tab.ts src/community/ui/card.ts src/community/style.css src/game/createGame.ts
git commit -m "feat: add community tab with browse, sort, search, load more"
```

---

## Task 7: Add the quota badge + "Your published levels" surface

**Why:** Signed-in users need to see their current quota and manage their published levels.

**Files:**
- Create: `src/community/ui/quotaBadge.ts`
- Modify: `src/community/ui/tab.ts` (insert the "Your published levels" section between header and browse)

- [ ] **Step 7.1: Create `src/community/ui/quotaBadge.ts`**

```ts
export function renderQuotaBadge(used: number, max: number): HTMLElement {
  const el = document.createElement("div");
  el.className = "community-quota-badge";
  el.dataset.full = used >= max ? "true" : "false";
  el.textContent = `Your published levels: ${used}/${max}`;
  return el;
}
```

Append to `src/community/style.css`:

```css
/* ===== Quota badge + my published section ===== */
.community-quota-badge {
  display: inline-block;
  padding: 4px 10px;
  background: rgba(40, 160, 90, 0.18);
  border: 1px solid rgba(40, 160, 90, 0.5);
  border-radius: 999px;
  color: #c8f4d8;
  font-size: 11px;
  font-weight: 500;
  margin-bottom: 8px;
}

.community-quota-badge[data-full="true"] {
  background: rgba(180, 140, 20, 0.18);
  border-color: rgba(180, 140, 20, 0.5);
  color: #ffe1a8;
}

.community-tab__my-levels {
  margin: 12px 0 24px;
}

.community-tab__my-levels h2 {
  margin: 0 0 10px;
  font-size: 13px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #9aa3bc;
}

.community-tab__my-levels-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
}
```

- [ ] **Step 7.2: Update `tab.ts` to render the my-levels section**

Add imports:
```ts
import { getMyPublishedLevels } from "../library";
import { renderQuotaBadge } from "./quotaBadge";
```

Add state:
```ts
let myLevels: CommunityLevelMeta[] = [];
const MAX_PUBLISHED = 2;
```

Add a function to fetch my levels:
```ts
async function loadMyLevels(): Promise<void> {
  const user = getCurrentUser();
  if (!user || !isCommunityConfigured) {
    myLevels = [];
    return;
  }
  try {
    myLevels = await getMyPublishedLevels();
  } catch (error) {
    console.error("Failed to load my published levels:", error);
    myLevels = [];
  }
}
```

In the `render` function, insert a new section between the header and the browse section. The section is only rendered when the user is signed in:

```ts
const myLevelsSection = user && isCommunityConfigured
  ? `
    <section class="community-tab__my-levels">
      <h2>Your Published Levels</h2>
      <div class="community-tab__quota" data-quota></div>
      <div class="community-tab__my-levels-grid" data-my-levels></div>
    </section>
  `
  : "";
```

Insert the `${myLevelsSection}` placeholder into the panel HTML between `${offlineBanner}` and the browse section opening.

After setting `root.innerHTML`, populate the my-levels section:

```ts
if (user && isCommunityConfigured) {
  const quotaHost = root.querySelector<HTMLElement>("[data-quota]");
  if (quotaHost) {
    quotaHost.appendChild(renderQuotaBadge(myLevels.length, MAX_PUBLISHED));
  }
  const myLevelsHost = root.querySelector<HTMLElement>("[data-my-levels]");
  if (myLevelsHost) {
    if (myLevels.length === 0) {
      myLevelsHost.innerHTML = `<p class="community-tab__empty">You haven't published any levels yet. Open Forge to author one.</p>`;
    } else {
      const cardActions: CardActions = {
        onPlay: actions.onPlayLevel,
        onReport: () => {},
        onSaveToLibrary: undefined,
      };
      for (const meta of myLevels) {
        myLevelsHost.appendChild(renderCommunityCard(meta, cardActions, { canSave: false }));
      }
    }
  }
}
```

Update the auth-change subscriber to also reload the my-levels list when the user signs in or out:

```ts
unsubscribeAuth = subscribeAuthChanges(async () => {
  await loadMyLevels();
  render();
});
```

And inside `loadMore`'s success path, call `loadMyLevels()` once at the start:

```ts
async function loadMore(): Promise<void> {
  if (!isCommunityConfigured) return;
  if (currentOffset === 0) {
    await loadMyLevels();
  }
  // ... existing fetch logic
}
```

- [ ] **Step 7.3: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 7.4: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8.

- [ ] **Step 7.5: Commit**

```bash
git add src/community/ui/quotaBadge.ts src/community/ui/tab.ts src/community/style.css
git commit -m "feat: add community quota badge and your-published-levels section"
```

---

## Task 8: Add `borrowedFromCommunity` flag to `createForgeSession`

**Why:** When a player plays a community level, it loads as a Forge session in Play sub-state — but autosave / Ctrl+S / "exit to Forge hub" all need to behave differently because the level isn't theirs.

**Files:**
- Modify: `src/forge/createForgeSession.ts`

- [ ] **Step 8.1: Add the flag to `ForgeSessionDeps`**

Find `ForgeSessionDeps` (around the top of `src/forge/createForgeSession.ts`). Add an optional field:

```ts
export interface ForgeSessionDeps {
  // ... existing fields
  borrowedFromCommunity?: boolean;
}
```

- [ ] **Step 8.2: Use the flag inside the factory**

Inside `createForgeSession`, after `deps` is destructured:

```ts
const isBorrowed = deps.borrowedFromCommunity === true;
```

Update `rearmAutosave`:
```ts
function rearmAutosave(): void {
  if (isBorrowed) return; // borrowed sessions never autosave
  if (autosaveTimer !== null) {
    window.clearTimeout(autosaveTimer);
  }
  autosaveTimer = window.setTimeout(() => {
    // ... existing
  }, AUTOSAVE_DELAY_MS);
}
```

Update `saveCurrent` and `saveAs` to fail with a HUD message if borrowed:
```ts
function saveCurrent(): void {
  if (isBorrowed) {
    hud.setMessage("This level is borrowed from Community. Use Save to my library to keep a copy.");
    window.setTimeout(() => hud.setMessage(null), 2000);
    return;
  }
  // ... existing logic
}
```

Same guard at the top of `saveAs`.

In `enterBuild`, if `isBorrowed`, override the HUD message:
```ts
function enterBuild(): void {
  // ... existing
  if (isBorrowed) {
    hud.setMessage("Borrowed from Community. Press Tab to play. Press M to return.");
  }
}
```

- [ ] **Step 8.3: Expose `isBorrowed` on the session handle**

Add to `ForgeSessionHandle`:
```ts
isBorrowedFromCommunity(): boolean;
```

And in the return:
```ts
isBorrowedFromCommunity: () => isBorrowed,
```

- [ ] **Step 8.4: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 8.5: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8 (existing flows don't pass the flag, so behavior is unchanged).

- [ ] **Step 8.6: Commit**

```bash
git add src/forge/createForgeSession.ts
git commit -m "feat: add borrowedFromCommunity flag to forge session"
```

---

## Task 9: Wire the play-from-community click → starts a borrowed Forge session

**Why:** Connects the Community tab's Play button to the actual game. Clicking a community card loads the level via the library API and mounts a Forge session that drops straight into Play sub-state.

**Files:**
- Modify: `src/game/createGame.ts`

- [ ] **Step 9.1: Implement `playCommunityLevel` in `createGame.ts`**

Add a new helper near `enterCommunityMode`:

```ts
import { fetchCommunityLevel, incrementPlayCount } from "../community/library";

let borrowedCommunityLevelId: string | null = null;

async function playCommunityLevel(levelId: string): Promise<void> {
  let entry;
  try {
    entry = await fetchCommunityLevel(levelId);
  } catch (error) {
    window.alert(`Couldn't load this level: ${(error as Error).message}`);
    return;
  }
  if (!entry) {
    window.alert("This level isn't available.");
    return;
  }
  // Best-effort play count increment
  void incrementPlayCount(levelId);

  // Tear down the Community tab and start a Forge session in borrowed mode.
  if (communityTab) {
    communityTab.dispose();
    communityTab = null;
  }
  borrowedCommunityLevelId = levelId;

  // Reuse the existing startForgeSession helper from the Forge wiring,
  // passing the borrowedFromCommunity flag and immediatePlay so the marble
  // drops straight into Play sub-state.
  startForgeSession(entry.level, {
    openEntryName: entry.name,
    immediatePlay: true,
    borrowedFromCommunity: true,
  });
}
```

(Adjust `startForgeSession`'s call signature to match the actual implementation. Task 12 of the original Forge plan added it in `createGame.ts`. The `options` argument should already accept `openEntryName?` and `immediatePlay?`. Add the `borrowedFromCommunity?: boolean` field.)

- [ ] **Step 9.2: Pass the flag through to the session**

Find `startForgeSession` in `createGame.ts`. Wherever it constructs the `ForgeSessionDeps`, add:

```ts
borrowedFromCommunity: options.borrowedFromCommunity ?? false,
```

Update its `options` type:
```ts
function startForgeSession(level: SerializedLevelDefinition, options: { openEntryId?: string; openEntryName?: string; immediatePlay?: boolean; borrowedFromCommunity?: boolean } = {}): void {
```

- [ ] **Step 9.3: Wire `playCommunityLevel` into the Community tab actions**

In `enterCommunityMode`, change `onPlayLevel`:

```ts
onPlayLevel: (id) => { void playCommunityLevel(id); },
```

- [ ] **Step 9.4: Make borrowed-session exit return to Community, not the Forge hub**

The session's M-key handler currently exits via `consumeMenu` → `exitForgeMode`. `exitForgeMode` checks if a session is active and returns to the hub if so. Borrowed sessions should instead return to the Community tab.

In `exitForgeMode`, check if the session was borrowed and route accordingly:

```ts
function exitForgeMode(): void {
  if (forgeSession?.hasUnsavedChanges() && !forgeSession.isBorrowedFromCommunity()) {
    if (!window.confirm("You have unsaved Forge changes. Leave anyway?")) return;
  }
  if (forgeSession) {
    const wasBorrowed = forgeSession.isBorrowedFromCommunity();
    // Existing dispose path
    forgeSession.dispose();
    forgeSession = null;
    // Existing pointer-lock cleanup, etc.
    if (wasBorrowed) {
      borrowedCommunityLevelId = null;
      enterCommunityMode();
      return;
    }
    enterForgeMode(); // back to the Forge hub
    return;
  }
  // Existing fall-through to fullExitForgeMode
}
```

(The exact structure depends on the current `exitForgeMode` shape. The intent is: if the session was borrowed, return to Community instead of to the Forge hub.)

- [ ] **Step 9.4: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 9.5: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8.

- [ ] **Step 9.6: Commit**

```bash
git add src/game/createGame.ts
git commit -m "feat: wire community play into borrowed forge sessions"
```

---

## Task 10: Add `publishedAs` field to Forge library entries + `publishStatus.ts`

**Why:** A Forge library entry needs to remember whether it has been published to Community, and which community row id it's associated with, so re-publishing updates the existing row instead of creating a new one.

**Files:**
- Modify: `src/forge/library.ts` (add field to interface + persist it)
- Create: `src/community/publishStatus.ts`

- [ ] **Step 10.1: Add `publishedAs` to the library interface**

In `src/forge/library.ts`, find `ForgeLibraryIndexEntry`:

```ts
export interface ForgeLibraryIndexEntry {
  id: string;
  name: string;
  author: string;
  createdAtMs: number;
  updatedAtMs: number;
  thumbnailDataUrl: string | null;
  status: "in-progress" | "finished";
  playtimeBestMs: number | null;
  schemaVersion: number;
  publishedAs?: string;  // NEW: Community level id if published
}
```

In `loadEntry`, add the field to the parsed return:
```ts
publishedAs: typeof parsed.publishedAs === "string" ? parsed.publishedAs : undefined,
```

In `saveEntry`, ensure it's preserved on existing entries:
```ts
const meta: ForgeLibraryIndexEntry = {
  // ... existing
  publishedAs: input.publishedAs ?? existing?.publishedAs,
};
```

Update the `saveEntry` input type to accept `publishedAs?: string`.

Add two helper functions for updating just the publish state:

```ts
export function markEntryPublished(libraryHandle: LibraryHandle, entryId: string, communityId: string): void {
  const entry = libraryHandle.loadEntry(entryId);
  if (!entry) return;
  libraryHandle.saveEntry({
    id: entry.id,
    name: entry.name,
    author: entry.author,
    level: entry.level,
    thumbnailDataUrl: entry.thumbnailDataUrl,
    status: entry.status,
    playtimeBestMs: entry.playtimeBestMs,
    publishedAs: communityId,
  });
}

export function markEntryUnpublished(libraryHandle: LibraryHandle, entryId: string): void {
  const entry = libraryHandle.loadEntry(entryId);
  if (!entry) return;
  libraryHandle.saveEntry({
    id: entry.id,
    name: entry.name,
    author: entry.author,
    level: entry.level,
    thumbnailDataUrl: entry.thumbnailDataUrl,
    status: entry.status,
    playtimeBestMs: entry.playtimeBestMs,
    publishedAs: undefined,
  });
}
```

(Note: the saveEntry method currently takes `id?: string` and treats absence as "create new." We want presence to preserve the existing entry. Confirm in the actual file.)

- [ ] **Step 10.2: Create `src/community/publishStatus.ts`**

```ts
import { getCurrentUser } from "./auth";
import { publishCommunityLevel, updateCommunityLevel, deleteCommunityLevel, getMyPublishedCount } from "./library";
import { showSignInModal } from "./ui/signInModal";
import type { ForgeLibraryEntry, LibraryHandle } from "../forge/library";
import { markEntryPublished, markEntryUnpublished } from "../forge/library";
import { validateForgeLevel } from "../forge/validation";

const MAX_PUBLISHED = 2;

export type PublishOutcome =
  | { kind: "published"; communityId: string }
  | { kind: "updated"; communityId: string }
  | { kind: "unpublished" }
  | { kind: "cancelled" }
  | { kind: "error"; message: string };

/**
 * Top-level publish flow: validates the entry, ensures the user is signed in,
 * checks quota, inserts or updates the community row, and writes the
 * publishedAs id back to the local library entry.
 */
export async function publishOrUpdateForgeEntry(
  libraryHandle: LibraryHandle,
  entry: ForgeLibraryEntry,
): Promise<PublishOutcome> {
  // 1. Validate
  const validation = validateForgeLevel(entry.level);
  if (!validation.playable) {
    return { kind: "error", message: validation.messages[0] ?? "Level is not playable yet." };
  }

  // 2. Sign in
  if (!getCurrentUser()) {
    showSignInModal("Sign in to publish your levels.");
    return { kind: "cancelled" };
  }

  try {
    // 3. Update path: if the entry is already published, UPDATE in place
    if (entry.publishedAs) {
      await updateCommunityLevel({
        id: entry.publishedAs,
        name: entry.name,
        level: entry.level,
        thumbnailDataUrl: entry.thumbnailDataUrl,
      });
      return { kind: "updated", communityId: entry.publishedAs };
    }

    // 4. Insert path: check quota first
    const count = await getMyPublishedCount();
    if (count >= MAX_PUBLISHED) {
      return {
        kind: "error",
        message: `You have ${MAX_PUBLISHED} published levels. Unpublish one or update an existing level instead.`,
      };
    }

    // 5. Insert
    const result = await publishCommunityLevel({
      name: entry.name,
      level: entry.level,
      thumbnailDataUrl: entry.thumbnailDataUrl,
    });

    // 6. Write the community id back to the local library entry
    markEntryPublished(libraryHandle, entry.id, result.id);

    return { kind: "published", communityId: result.id };
  } catch (error) {
    return { kind: "error", message: (error as Error).message };
  }
}

export async function unpublishForgeEntry(
  libraryHandle: LibraryHandle,
  entry: ForgeLibraryEntry,
): Promise<PublishOutcome> {
  if (!entry.publishedAs) {
    return { kind: "error", message: "This level isn't published." };
  }
  if (!getCurrentUser()) {
    showSignInModal("Sign in to unpublish.");
    return { kind: "cancelled" };
  }
  if (!window.confirm("Remove from Community? Players currently playing this level can finish their session, but it won't appear in browses anymore.")) {
    return { kind: "cancelled" };
  }
  try {
    await deleteCommunityLevel(entry.publishedAs);
    markEntryUnpublished(libraryHandle, entry.id);
    return { kind: "unpublished" };
  } catch (error) {
    return { kind: "error", message: (error as Error).message };
  }
}
```

- [ ] **Step 10.3: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 10.4: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8.

- [ ] **Step 10.5: Commit**

```bash
git add src/forge/library.ts src/community/publishStatus.ts
git commit -m "feat: add publishedAs field to forge library and publish-status orchestrator"
```

---

## Task 11: Inject the Publish/Unpublish button into the Forge hub

**Why:** Players need a clickable surface to publish or unpublish a library entry from the Forge hub.

**Files:**
- Create: `src/community/ui/publishButton.ts`
- Modify: `src/forge/ui/hub.ts` (inject the button into each entry card's actions row)

- [ ] **Step 11.1: Create `src/community/ui/publishButton.ts`**

```ts
import { isCommunityConfigured } from "../supabase";
import { publishOrUpdateForgeEntry, unpublishForgeEntry, type PublishOutcome } from "../publishStatus";
import type { ForgeLibraryEntry, LibraryHandle } from "../../forge/library";

export interface PublishButtonOptions {
  libraryHandle: LibraryHandle;
  entry: ForgeLibraryEntry;
  onChange: () => void;
}

export function renderPublishButton(opts: PublishButtonOptions): HTMLElement | null {
  if (!isCommunityConfigured) return null;

  const { libraryHandle, entry, onChange } = opts;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "forge-hub__publish-button";
  const isPublished = !!entry.publishedAs;
  button.textContent = isPublished ? "Unpublish" : "Publish";
  button.dataset.published = isPublished ? "true" : "false";

  button.addEventListener("click", async () => {
    button.disabled = true;
    let outcome: PublishOutcome;
    if (isPublished) {
      outcome = await unpublishForgeEntry(libraryHandle, entry);
    } else {
      outcome = await publishOrUpdateForgeEntry(libraryHandle, entry);
    }
    button.disabled = false;
    handleOutcome(outcome);
    onChange();
  });

  return button;
}

function handleOutcome(outcome: PublishOutcome): void {
  switch (outcome.kind) {
    case "published":
      window.alert("Published! View it in the Community tab.");
      return;
    case "updated":
      window.alert("Updated published version.");
      return;
    case "unpublished":
      window.alert("Unpublished.");
      return;
    case "cancelled":
      return;
    case "error":
      window.alert(`Couldn't publish: ${outcome.message}`);
      return;
  }
}
```

- [ ] **Step 11.2: Inject into the Forge hub entry card actions row**

In `src/forge/ui/hub.ts`, find the entry card render. Each card has an actions row with Open/Play/Delete/Download buttons. Add a Publish button at the start of the row.

The hub already has access to a `libraryHandle` via the closure. After rendering each card and wiring its existing buttons, append the publish button:

```ts
import { renderPublishButton } from "../../community/ui/publishButton";

// Inside the entry forEach, AFTER existing button wiring:
const fullEntry = library.loadEntry(entry.id);
if (fullEntry) {
  const publishBtn = renderPublishButton({
    libraryHandle: library,
    entry: fullEntry,
    onChange: () => render(),
  });
  if (publishBtn) {
    card.querySelector(".forge-hub__entry-actions")?.prepend(publishBtn);
  }
}
```

(Adjust selectors to match the actual hub HTML structure.)

- [ ] **Step 11.3: Style the publish button**

Append to `src/community/style.css`:

```css
/* ===== Publish button (injected into Forge hub) ===== */
.forge-hub__publish-button {
  flex: 1;
  padding: 6px 8px;
  background: #1a2b3a;
  border: 1px solid #2a4a6a;
  border-radius: 6px;
  color: #c2e0f8;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
}

.forge-hub__publish-button:hover {
  background: #223850;
}

.forge-hub__publish-button[data-published="true"] {
  background: #2a3a1a;
  border-color: #4a6a2a;
  color: #d2f2a8;
}

.forge-hub__publish-button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
```

- [ ] **Step 11.4: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 11.5: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8.

- [ ] **Step 11.6: Commit**

```bash
git add src/community/ui/publishButton.ts src/forge/ui/hub.ts src/community/style.css
git commit -m "feat: inject publish button into forge hub entries"
```

---

## Task 12: Implement the report flow (button on community cards + INSERT)

**Why:** The report button is already rendered on community cards (Task 6). The handler currently console-warns. Wire it to actually insert into `community_reports` after a sign-in check.

**Files:**
- Modify: `src/game/createGame.ts` (replace the placeholder `onReportLevel` handler)

- [ ] **Step 12.1: Implement `reportCommunityLevel`**

Add to `src/game/createGame.ts`:

```ts
import { reportLevel } from "../community/library";
import { getCurrentUser } from "../community/auth";
import { showSignInModal } from "../community/ui/signInModal";

async function reportCommunityLevel(levelId: string): Promise<void> {
  if (!getCurrentUser()) {
    showSignInModal("Sign in to report this level.");
    return;
  }
  const reason = window.prompt("Why are you reporting this level? (optional)", "");
  if (reason === null) return; // Cancelled
  try {
    await reportLevel({ levelId, reason: reason.trim() || null });
    window.alert("Thanks, we'll review it.");
  } catch (error) {
    window.alert(`Couldn't report: ${(error as Error).message}`);
  }
}
```

In `enterCommunityMode`, replace the placeholder:

```ts
onReportLevel: (id) => { void reportCommunityLevel(id); },
```

- [ ] **Step 12.2: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 12.3: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8.

- [ ] **Step 12.4: Commit**

```bash
git add src/game/createGame.ts
git commit -m "feat: wire community report button to library api"
```

---

## Task 13: Add the "Save to my library" button on borrowed sessions

**Why:** A player playing a borrowed community level should be able to save a copy to their own Forge library.

**Files:**
- Modify: `src/forge/createForgeSession.ts` (add `saveBorrowedToLibrary` method)
- Modify: `src/game/createGame.ts` (`onSaveToLibrary` handler)

- [ ] **Step 13.1: Add `saveBorrowedToLibrary` to the session handle**

In `src/forge/createForgeSession.ts`, add a new method:

```ts
function saveBorrowedToLibrary(): void {
  if (!isBorrowed) return;
  const name = window.prompt("Save this level to your library as:", currentSerialized.name ?? "Borrowed Level")?.trim();
  if (!name) return;
  const author = (window.localStorage.getItem("got-motion-forge-author") ?? "Anonymous").trim();
  const thumbnail = captureThumbnailFromCanvas(deps.renderer.domElement);
  library.saveEntry({
    name,
    author,
    level: currentSerialized,
    thumbnailDataUrl: thumbnail,
  });
  hud.setMessage(`Saved "${name}" to your library.`);
  window.setTimeout(() => hud.setMessage(null), 1800);
}
```

Add to the handle interface and return:
```ts
saveBorrowedToLibrary(): void;
// ... in return:
saveBorrowedToLibrary,
```

- [ ] **Step 13.2: Wire the action**

In `createGame.ts`'s `enterCommunityMode`, replace the placeholder:

```ts
onSaveToLibrary: (id) => { void playCommunityLevelAndSave(id); },
```

Actually, the "save to library" button on community CARDS is for browsing — it saves a community level to the user's library WITHOUT playing it. Different from the in-session save. Let me clarify:

- The in-session "Save my borrowed copy" → calls `forgeSession.saveBorrowedToLibrary()`
- The community card "Save" button → fetches the level and saves it directly to the user's library

For the card flow:

```ts
async function saveBorrowedLevelToLibrary(communityLevelId: string): Promise<void> {
  if (!getCurrentUser()) {
    showSignInModal("Sign in to save levels to your library.");
    return;
  }
  try {
    const entry = await fetchCommunityLevel(communityLevelId);
    if (!entry) return;
    const library = createForgeLibrary();
    const author = (window.localStorage.getItem("got-motion-forge-author") ?? "Anonymous").trim();
    library.saveEntry({
      name: `${entry.name} (community)`,
      author,
      level: entry.level,
      thumbnailDataUrl: entry.thumbnailDataUrl,
    });
    window.alert(`Saved "${entry.name}" to your library.`);
  } catch (error) {
    window.alert(`Couldn't save: ${(error as Error).message}`);
  }
}
```

In `enterCommunityMode`:
```ts
onSaveToLibrary: (id) => { void saveBorrowedLevelToLibrary(id); },
```

For the in-session save during a borrowed playthrough, expose a button in the borrowed session HUD message that the user clicks. Simplest: add a key binding `Ctrl+Shift+S` that triggers `saveBorrowedToLibrary` when the session is borrowed.

In `createForgeSession.ts`'s `handleKeyDown`, find the `case "KeyS":` branch (which handles `Ctrl+S` save). Add a borrowed branch:

```ts
case "KeyS":
  if (event.ctrlKey || event.metaKey) {
    if (isBorrowed) {
      saveBorrowedToLibrary();
      return true;
    }
    if (event.shiftKey) saveAs();
    else saveCurrent();
    return true;
  }
  return false;
```

- [ ] **Step 13.3: Build**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 13.4: Smoke**

```bash
npm run test:smoke
```

Expected: 8/8.

- [ ] **Step 13.5: Commit**

```bash
git add src/forge/createForgeSession.ts src/game/createGame.ts
git commit -m "feat: add save-to-library for community cards and borrowed sessions"
```

---

## Task 14: Anonymous community smoke test

**Why:** Catches regressions where the Community tab crashes on load or the auth/library code throws when Supabase is unconfigured.

**Files:**
- Create: `tests/community-anonymous-smoke.mjs`
- Modify: `package.json` (add `test:smoke:community` script)

- [ ] **Step 14.1: Create the smoke test**

```js
// Headless smoke test for the Community tab WITHOUT Supabase configured.
// Verifies the tab loads, shows the offline banner, and doesn't throw any
// console errors. Run with `npm run test:smoke:community`.

import { chromium } from "playwright";
import { spawn } from "node:child_process";

const PORT = process.env.SMOKE_PORT ? Number(process.env.SMOKE_PORT) : 4186;
const URL = `http://127.0.0.1:${PORT}/`;

function startPreviewServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn(
      "npx",
      ["vite", "preview", "--port", String(PORT), "--host", "127.0.0.1", "--strictPort"],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    let resolved = false;
    let buf = "";
    const timeout = setTimeout(() => {
      if (resolved) return;
      resolved = true;
      proc.kill();
      reject(new Error(`preview server didn't become ready within 15s. Last output:\n${buf}`));
    }, 15000);
    const onData = (chunk) => {
      buf += String(chunk);
      if (resolved) return;
      if (buf.includes("Local:") || buf.includes("ready in")) {
        resolved = true;
        clearTimeout(timeout);
        resolve(proc);
      }
    };
    proc.stdout.on("data", onData);
    proc.stderr.on("data", onData);
    proc.on("exit", (code) => {
      if (resolved) return;
      resolved = true;
      clearTimeout(timeout);
      reject(new Error(`preview server exited early with code ${code}. Output:\n${buf}`));
    });
  });
}

const results = [];
async function step(name, fn) {
  process.stdout.write(`  → ${name} ... `);
  try {
    const result = await fn();
    results.push({ name, ok: true });
    console.log("PASS");
    return result;
  } catch (error) {
    results.push({ name, ok: false, error: String(error?.message ?? error) });
    console.log(`FAIL\n      ${error?.message ?? error}`);
    throw error;
  }
}

let server;
let browser;
let exitCode = 0;
try {
  console.log("Starting preview server...");
  server = await startPreviewServer();
  console.log(`  preview ready at ${URL}`);

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();

  const consoleErrors = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));

  console.log("\nRunning community smoke steps:");

  await step("page loads", async () => {
    await page.goto(URL, { waitUntil: "domcontentloaded" });
    await page.waitForSelector("canvas", { timeout: 15000 });
    await page.waitForFunction(
      () => typeof window.render_game_to_text === "function",
      null,
      { timeout: 30000 },
    );
  });

  await step("Community nav button clickable", async () => {
    await page.waitForSelector("[data-action='community']", { timeout: 5000 });
    await page.click("[data-action='community']");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).mode === "community",
      null,
      { timeout: 5000 },
    );
  });

  await step("Community tab mounted", async () => {
    await page.waitForSelector(".community-tab", { timeout: 3000 });
  });

  await step("offline banner visible (Supabase not configured)", async () => {
    // If .env is unset during the build, the offline banner should show.
    // If credentials ARE configured, this step is skipped (and the browse
    // section should populate instead).
    const offlineVisible = await page.evaluate(() => {
      return document.querySelector(".community-tab__offline") !== null;
    });
    const browseVisible = await page.evaluate(() => {
      return document.querySelector(".community-tab__cards") !== null;
    });
    if (!offlineVisible && !browseVisible) {
      throw new Error("Neither offline banner nor browse section is visible");
    }
  });

  await step("M key returns to title", async () => {
    await page.keyboard.press("m");
    await page.waitForFunction(
      () => JSON.parse(window.render_game_to_text()).mode === "title",
      null,
      { timeout: 3000 },
    );
  });

  await step("no console errors", async () => {
    if (consoleErrors.length > 0) {
      throw new Error(`${consoleErrors.length} console error(s):\n  ${consoleErrors.join("\n  ")}`);
    }
  });
} catch (error) {
  exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server) {
    server.kill();
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

console.log(`\n${results.filter((r) => r.ok).length}/${results.length} steps passed`);
process.exit(exitCode);
```

- [ ] **Step 14.2: Add the script to `package.json`**

In `package.json`, add to `scripts`:
```json
"test:smoke:community": "node tests/community-anonymous-smoke.mjs",
```

- [ ] **Step 14.3: Build first**

```bash
npm run build
```

Expected: passes.

- [ ] **Step 14.4: Run the new smoke test**

```bash
npm run test:smoke:community
```

Expected: 6/6 PASS.

If it fails, debug the actual failure message. Common causes:
- The Community nav button selector is wrong → check Task 5's data-action attribute
- The offline banner / browse section condition is too strict → loosen it
- Console errors during page load → investigate, fix, re-run

- [ ] **Step 14.5: Run the existing forge smoke test**

```bash
npm run test:smoke
```

Expected: 8/8 PASS (no regression).

- [ ] **Step 14.6: Commit**

```bash
git add tests/community-anonymous-smoke.mjs package.json
git commit -m "test: add headless smoke for community tab anonymous browse"
```

---

## Task 15: README setup section + docs/DEVLOG.md ship entry

**Why:** Document the operational setup (so Codex or you in a future session knows how to re-set-up Supabase) and capture the ship in docs/DEVLOG.md following project convention.

**Files:**
- Modify: `README.md`
- Modify: `docs/DEVLOG.md`

- [ ] **Step 15.1: Append a Community Setup section to README**

At the bottom of `README.md`, add:

```markdown

## Community Hosting Setup

Got Motion's Community feature uses [Supabase](https://supabase.com) for the backend. To enable it locally:

1. Create a free Supabase account at https://supabase.com (no credit card required).
2. Create a new project (any region).
3. In the Supabase dashboard, go to **Settings → API**. Copy the **Project URL** and the **anon public** key.
4. Create a `.env` file at the repo root by copying `.env.example`:
   ```bash
   cp .env.example .env
   ```
   Paste your Project URL and anon key into the `.env` file.
5. Apply the database migration: in the Supabase dashboard, go to **SQL Editor → New query**, paste the contents of `supabase/migrations/20260414_community_levels.sql`, click **Run**.
6. Configure auth providers: **Authentication → Providers**. Enable GitHub, Google, and Discord. For each:
   - Create an OAuth app at the provider's developer console (GitHub: https://github.com/settings/developers; Google: https://console.cloud.google.com; Discord: https://discord.com/developers)
   - Use the callback URL Supabase gives you on each provider's setup page
   - Paste the resulting Client ID and Client Secret into Supabase
7. **Authentication → URL Configuration**: add `http://localhost:5173/**` and `http://127.0.0.1:5173/**` to the redirect URLs.

Restart `npm run game` and the Community tab should now show real published levels.

If Community is not configured, the tab still loads but shows an "offline" banner instead of crashing. The rest of the game works normally without Supabase.
```

- [ ] **Step 15.2: Append a ship entry to docs/DEVLOG.md**

At the end of `docs/DEVLOG.md`, append:

```markdown

## 2026-04-14 - Community Hosting Phase 1 Ship

- Scope:
  - Phase 1 of the community/multiplayer arc described in `docs/design/specs/2026-04-13-community-and-multiplayer-architecture.md` and `docs/design/specs/2026-04-14-community-hosting-design.md`
  - Multiplayer lobbies (Phase 2) deferred to a separate spec/plan cycle
- Major changes:
  - new `src/community/` folder containing `supabase.ts`, `auth.ts`, `library.ts`, `publishStatus.ts`, plus `ui/` submodules (`tab.ts`, `card.ts`, `signInModal.ts`, `publishButton.ts`, `quotaBadge.ts`)
  - new `supabase/migrations/20260414_community_levels.sql` (canonical schema, RLS policies, auto-hide trigger, increment_play_count RPC)
  - new top-level `"community"` mode in `createGame.ts`, parallel to `"forge"`
  - new `Community` destination in the main-menu nav rail between `Forge` and `Customization`
  - `src/forge/library.ts` gained `publishedAs?: string` per entry to track community publication state
  - `src/forge/createForgeSession.ts` gained a `borrowedFromCommunity` flag that disables autosave and routes M-key exit back to the Community tab
  - `src/forge/ui/hub.ts` injects a Publish/Unpublish button per library entry
- Community feature summary:
  - browse anonymous (no sign-in required) — sort by Newest / Most Played / Random, search by name or author, Load More pagination at 30 per page
  - sign-in via GitHub, Google, or Discord OAuth (Supabase Auth)
  - publish from the Forge hub via per-entry Publish button (validates playability + checks 2-level quota client-side AND via RLS policy)
  - re-publish overwrites the existing community row in place
  - unpublish deletes the community row with confirmation
  - report a level via flag icon on every community card (3+ reports auto-hides via DB trigger)
  - play a community level → loads as a borrowed in-memory Forge session in Play sub-state
  - "Save to my library" copies a community level into the local Forge library (button on cards + Ctrl+S in borrowed sessions)
  - Community tab shows "Your published levels: 1/2" badge for signed-in users
- Verification:
  - `npm run build` passes
  - `npm run test:smoke` (existing Forge harness) still 8/8
  - `npm run test:smoke:community` (new anonymous browse harness) 6/6
  - Live verification of publish/browse/play/report flows requires Supabase to be configured per `README.md` Community Hosting Setup section
- Operational dependencies:
  - free-tier Supabase account + project (zero monthly cost)
  - GitHub / Google / Discord OAuth apps configured with the Supabase callback URL
  - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` set in `.env`
- Out of scope for this pass:
  - multiplayer lobbies — separate spec, Phase 2 of the community/multiplayer arc
  - player profile pages, follow system, ratings, comments, tags
  - automated content moderation beyond the 3-strike auto-hide trigger
  - mobile / touch UI considerations
  - production deployment hosting
- Next useful pass:
  - smoke-test publish/browse/play/report flows manually once Supabase is configured
  - start the Phase 2 spec (multiplayer lobbies on the same Supabase + WebRTC stack)
```

- [ ] **Step 15.3: Build**

```bash
npm run build
```

Expected: passes (no source code changed, but smoke-checking the doc commits).

- [ ] **Step 15.4: Commit**

```bash
git add README.md docs/DEVLOG.md
git commit -m "docs: document community hosting setup and ship entry"
```

---

## Self-review

Running the plan against each section of `docs/design/specs/2026-04-14-community-hosting-design.md`:

| Spec section | Covered by |
|---|---|
| Goal / Architecture | Tasks 1, 2, 5 |
| UX decisions table | Distributed across all tasks |
| Subsystem 1 — Auth | Task 3 |
| Subsystem 2 — Publish flow | Tasks 10, 11, plus parts of Task 13 |
| Subsystem 3 — Browse + play | Tasks 6, 7, 8, 9 |
| Subsystem 4 — Database schema | Task 2 |
| Subsystem 5 — Code organization | Distributed across all tasks per the file layout |
| Subsystem 6 — Game integration | Tasks 5, 9 |
| Subsystem 7 — Error handling | Distributed across all relevant tasks (each library API call has try/catch with surfaced error messages) |
| Subsystem 8 — Testing | Task 14 |
| Operational setup | Prerequisites section |
| README + docs/DEVLOG.md | Task 15 |

Every spec section has at least one implementing task. Task 12 covers reporting (which is part of Subsystem 3 — listed but not separately enumerated). Task 13 covers save-to-library which is also Subsystem 3.

**Placeholder scan:** No "TBD", no "implement later", no vague "add error handling" without code. Every step that changes code shows the code or specifies the exact edit pattern.

**Type consistency:** The function signatures `getCurrentUser()`, `subscribeAuthChanges`, `signInWith`, `listCommunityLevels`, `publishCommunityLevel`, `updateCommunityLevel`, `deleteCommunityLevel`, `reportLevel`, `incrementPlayCount`, `markEntryPublished`, `markEntryUnpublished`, `publishOrUpdateForgeEntry`, `unpublishForgeEntry`, `renderCommunityCard`, `renderQuotaBadge`, `renderPublishButton`, `createCommunityTab`, `playCommunityLevel`, `reportCommunityLevel`, `saveBorrowedLevelToLibrary`, `saveBorrowedToLibrary` are used consistently across tasks. The types `CommunityUser`, `CommunityLevelMeta`, `CommunityLevelFull`, `PublishOutcome`, `CommunityTabHandle`, `CommunityTabActions`, `CardActions`, `CommunitySortMode`, `PublishInput`, `UpdateInput`, `PublishButtonOptions` are defined where they're first used and referenced consistently downstream.

**Scope check:** Single subsystem (community hosting Phase 1). Multiplayer lobbies are explicitly excluded per the spec's Out-of-scope section and get their own future spec.

Plan is ready for execution.
