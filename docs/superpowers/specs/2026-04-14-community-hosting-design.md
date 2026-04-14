# Community Hosting — Design Spec

**Status:** Brainstorm complete, ready for implementation plan.
**Date:** 2026-04-14
**Scope:** Phase 1 of the community/multiplayer arc. Players sign in, publish up to 2 of their Forge levels to a shared community library, browse and play other players' levels, and report problematic content. Multiplayer lobbies (Phase 2) are out of scope.

**Architecture is locked** by `docs/superpowers/specs/2026-04-13-community-and-multiplayer-architecture.md`: Supabase backend (Postgres + Auth + Realtime), free-tier hosted, $0/month for hobby scale. This document refines the UX, data model, and code organization that sit on top of that stack.

## Goal

Ship a player-facing community feature that lets a Got Motion player:

1. Sign in with GitHub, Google, or Discord (OAuth, no passwords).
2. Publish up to 2 of their Forge library levels to a shared community library.
3. Browse other players' published levels, sorted and searchable.
4. Play any community level instantly (drops straight into a marble run).
5. Optionally save a community level to their own Forge library to keep a copy.
6. Report problematic levels for moderation.
7. Unpublish or update their own published levels at will.

The community feature is fully optional. A player who never signs in continues to use Forge exactly as it works today, can browse community levels anonymously without signing in, and only hits an auth gate when they try to publish, report, or save-to-library.

## Out of scope

- Multiplayer lobbies (Phase 2, separate spec)
- Player profile pages (no follow system, no per-author public listing)
- Tags, categories, ratings, comments
- AI moderation, keyword filters, automated content scanning beyond the report-threshold trigger
- Search by tags or metadata other than name and author
- Server-side search (everything is client-side filtering on a fetched page)
- Pagination beyond a simple "Load More" button
- Mobile / touch UI considerations
- Email notifications
- Social features (friends, following, etc.)
- A second community for chat / forums

## Architecture and integration

A new top-level mode `"community"` is added to the game's state machine alongside `"title"`, `"playing"`, `"results"`, `"forge"`. A new `Community` destination appears in the main-menu nav rail between `Forge` and `Customization`. Selecting it transitions to `mode === "community"` and mounts a `CommunitySession` similar to how `enterForgeMode` mounts the Forge hub.

A new folder `src/community/` holds all community-specific code. Like `src/forge/`, it imports from existing shared modules (level schema, world visuals, Forge session for play-back) but is otherwise self-contained.

The Supabase client lives in `src/community/supabase.ts` as a single shared instance, configured from Vite environment variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`). Nothing outside this file imports from `@supabase/supabase-js` directly.

A SQL migration committed at `supabase/migrations/20260414_community_levels.sql` defines the database schema and row-level security policies. The user runs this once via the Supabase dashboard's SQL Editor at setup time. The migration file is the canonical schema and lives in git.

## UX decisions

These were resolved during brainstorming with the user delegating each call:

| Open question | Decision | Reasoning |
|---|---|---|
| Auth providers | GitHub + Google + Discord | OAuth-only — no password reset flows. Three providers cover devs, general public, and gaming audience. |
| Publish model | Private by default, explicit "Publish" button | Avoids accidentally sharing half-finished work. Matches "save locally vs publish publicly" mental model. |
| Forge hub vs Community tab | Separate Community tab in main menu | Forge is the player's private workspace. Community is its own destination. Cleaner conceptual separation. |
| Thumbnail storage | Inline data URLs in the level row | Same shape as Forge already uses. ~100 KB thumbnails fit fine in a JSON column. Avoids a second storage system. Move to Supabase Storage later only if it becomes a problem. |
| Moderation | Per-level Report button + admin review via Supabase dashboard | Anyone can report. After 3 reports a database trigger auto-hides the level until manually reviewed. No AI, no keyword filters. Cheap and minimum-viable for hobby scale. |
| Anonymous browse | Yes — sign-in only required to publish, report, or save to library | Browsing and playing community levels is free for everyone. Sign-in is a friction point only when the player wants to *contribute*. |
| Profile pages | None in v1 | Author display name is just the OAuth-provided name. No follow system. |
| Update flow | Re-publish overwrites in place | Edit your local copy, click Publish again, the same community row is UPDATEd with new JSON + timestamp. |
| Un-publish | Allowed, deletes the row | A player can pull their level from Community at will. Already-loaded copies on other players' screens keep playing until the player navigates away. |
| Search/filter | Client-side filter on a fetched page | Server-side search is overkill at hobby scale. Sort: Newest / Most Played / Random. Filter: text match on name or author. |
| Pagination | 30 entries per page, "Load More" button | Simple, no virtual scrolling. |
| Play-from-community | Loads as in-memory session, drops straight into Play sub-state | No auto-save to local library. Optional "Save to my library" button is available. |
| Quota display | Community tab landing screen + Forge hub "Published" badge | Two visibility surfaces: "Your published levels: 1/2" on the Community tab, plus a badge on each Forge library entry that's published. |

## Subsystem 1 — Auth

`src/community/auth.ts` exposes a small reactive store and helpers:

```ts
type CurrentUser = {
  id: string;
  displayName: string;
  provider: "github" | "google" | "discord";
} | null;

export function getCurrentUser(): CurrentUser;
export function subscribeAuthChanges(listener: (user: CurrentUser) => void): () => void;
export async function signInWith(provider: "github" | "google" | "discord"): Promise<void>;
export async function signOut(): Promise<void>;
export async function ensureSignedIn(reason: string): Promise<CurrentUser>;
```

`ensureSignedIn(reason)` is the workhorse: it returns the current user if signed in, otherwise opens the sign-in modal with the reason as the explanation ("Sign in to publish your levels", "Sign in to report this level", etc.) and resolves once the user has authenticated.

On page load, `auth.ts` calls `supabase.auth.getSession()` to restore an existing session from localStorage. The Supabase JS SDK handles token refresh automatically.

Auth state surfaces in two places in the UI:
- A small "Signed in as Jeff (GitHub) · Sign Out" pill in the Community tab header, only visible when signed in.
- An auth modal (`src/community/ui/signInModal.ts`) with three OAuth buttons, a one-line explanation, and a Cancel button. Used by `ensureSignedIn`.

The OAuth callback URL handling is automatic — Supabase JS picks up tokens from the URL fragment after the redirect. Configured redirect URLs (set in the Supabase dashboard once): `http://localhost:5173/`, `http://127.0.0.1:5173/`, and the production URL when one exists.

## Subsystem 2 — Publish flow

In the Forge hub (`src/forge/ui/hub.ts`), each library entry card gains one new button: **Publish** (or **Unpublish** if the entry is already published). The button color and label switch based on the entry's local `publishedAs?: string` field.

### Publish (entry not yet published)

1. Click Publish.
2. `await ensureSignedIn("Sign in to publish your levels")` — opens modal if needed.
3. Run `validateForgeLevel(entry.level)` from the existing Forge validation. If not playable, show toast "Level needs a spawn and goal before publishing" and abort.
4. Query the user's published count via `supabase.from('community_levels').select('id', { count: 'exact', head: true }).eq('author_id', user.id)`. If count >= 2, show modal: "You have 2 published levels. Unpublish one or update an existing level instead."
5. Otherwise insert a new row:

   ```ts
   await supabase.from('community_levels').insert({
     author_id: user.id,
     author_display_name: user.displayName,
     name: entry.name,
     level_json: entry.level,
     thumbnail_data_url: entry.thumbnailDataUrl,
   });
   ```

6. On success, update the local Forge library entry to record `publishedAs: <new community level id>`.
7. Show toast: "Published! View it in Community →". Toast click jumps to the Community tab.

### Update (entry already published)

A "Re-publish" mode triggered when `publishedAs` is set and the player clicks Publish again on the same entry:

1. UPDATE the existing row in place: `level_json`, `thumbnail_data_url`, `name`, `updated_at = now()`. The row id stays the same so other players' bookmarks keep working.
2. Toast: "Updated published version."

### Unpublish

1. Confirmation modal: "Remove from Community? Players currently playing this level can finish their session, but it won't appear in browses anymore."
2. DELETE the row.
3. Clear `publishedAs` from the local Forge library entry.
4. Toast: "Unpublished."

### Quota enforcement

Two layers:

- **Client-side**: Pre-publish count check + friendly error message.
- **Database-side**: RLS policy on INSERT verifies `count(*) < 2`. Bypassing the client doesn't bypass the policy.

## Subsystem 3 — Browse and play

The Community tab (`src/community/ui/tab.ts`) renders three sections on mount:

### Header strip

- Title: "Community Levels"
- Right-aligned: signed-in pill ("Signed in as Jeff · Sign Out") OR a "Sign In" button that opens the auth modal.

### Your published levels (only visible if signed in)

A small grid of the current user's own published levels. Each card shows thumbnail, name, "Published 3 days ago", play count, and three buttons: **Edit** (jumps to the Forge hub with that entry highlighted), **Update** (re-publishes from the local library copy), **Unpublish** (with confirmation).

A small "Your published levels: 1/2" header above the grid. If the user is at the cap, a subtle "Quota full — unpublish or update an existing level to publish another" line appears.

### Browse

- Search input (placeholder: "Search by name or author")
- Sort dropdown: Newest / Most Played / Random
- Grid of community level cards
- "Load More" button at the bottom

Each card (`src/community/ui/card.ts`) shows:
- 320×180 thumbnail
- Level name
- Author display name
- "Published 3 days ago" relative timestamp
- Play count icon + count
- Play button (primary action)
- Report button (small flag icon)
- "Save to my library" icon (only visible if signed in)

Sort/filter is client-side. The fetch:

```ts
const { data } = await supabase
  .from('community_levels')
  .select('id, author_display_name, name, thumbnail_data_url, created_at, updated_at, play_count')
  .eq('hidden', false)
  .order(sortColumn, { ascending: false })
  .range(offset, offset + 29);
```

Note: the browse fetch deliberately excludes `level_json` to keep the page payload small. The full level JSON is only fetched when the player clicks Play on a specific card.

The search input filters the fetched page in JavaScript: a simple substring match on `name.toLowerCase()` and `author_display_name.toLowerCase()`. Server-side search is intentionally not implemented.

"Random" sort fetches with `.order('id')` and shuffles the page client-side, then drops down to Newest if the user scrolls past the first page (random pagination is meaningless).

### Play flow

When the player clicks Play on a community card:

1. Fetch the full row including `level_json`:
   ```ts
   const { data } = await supabase.from('community_levels').select('*').eq('id', levelId).single();
   ```
2. Fire-and-forget the play count increment:
   ```ts
   supabase.rpc('increment_play_count', { level_id: levelId });
   ```
3. Dispose the Community tab DOM.
4. Mount a Forge session via the existing `startForgeSession(serializedLevel, options)` from `createGame.ts` with `options.immediatePlay: true` and a marker that this session is "borrowed" from Community (so save/autosave behave appropriately).
5. The session starts in Play sub-state — the player drops directly into the marble run.
6. The session's HUD message area shows: "Press M to return to Community. Click Save to add to your library."
7. M returns to the Community tab.
8. The "Save to my library" button copies the current serialized level into the local Forge library (counts against the local library, doesn't affect Community).

The "borrowed session" marker is a flag passed to `startForgeSession`: `borrowedFromCommunity: true`. When set:
- Autosave is disabled (so the player's autosave slot isn't overwritten by someone else's level).
- The HUD shows "Borrowed from Community" instead of the usual entry name.
- Ctrl+S is disabled or routed through the Save to Library action.
- Exit via M returns to Community, not the Forge hub.

### Report flow

Clicking the Report button on any community card:

1. `await ensureSignedIn("Sign in to report this level")`.
2. Modal: "Report this level? Optional reason: [text input]"
3. INSERT into `community_reports` with the level id, reporter id, and optional reason.
4. The unique constraint `(level_id, reporter_id)` prevents the same user from reporting twice.
5. After insert, the database trigger `check_report_threshold` checks the report count. If 3+, it sets `hidden = true` and `hidden_reason = 'auto_hidden_3_reports'` on the level row.
6. Toast: "Thanks, we'll review it."

The reporting user can still see their own reports via `select * from community_reports where reporter_id = auth.uid()` (used by a future "My Reports" admin view, not in v1).

## Subsystem 4 — Database schema

Committed to `supabase/migrations/20260414_community_levels.sql`:

```sql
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

## Subsystem 5 — Code organization

```
src/community/
  supabase.ts                 // shared client; reads VITE_SUPABASE_URL/ANON_KEY
  auth.ts                     // current-user store + signInWith / signOut / ensureSignedIn
  library.ts                  // publish / list / fetch / update / delete / report API
  publishStatus.ts            // sync between Forge library entries and community publish state
  ui/
    tab.ts                    // main Community tab landing screen
    card.ts                   // per-entry card render
    signInModal.ts            // OAuth provider buttons modal
    publishButton.ts          // injected into Forge hub entries
    quotaBadge.ts             // "1/2 published" surface
  style.css                   // community-specific overlay styles

supabase/
  migrations/
    20260414_community_levels.sql  // canonical schema migration

src/game/createGame.ts        // adds "community" mode + enterCommunityMode/exitCommunityMode
src/game/simulation/types.ts  // mode union + nav action union extended
src/game/simulation/viewState.ts // Community nav entry between Forge and Customization
src/forge/ui/hub.ts           // injects Publish/Unpublish button per entry
src/forge/library.ts          // ForgeLibraryIndexEntry gains optional publishedAs: string
src/forge/createForgeSession.ts // accepts optional borrowedFromCommunity: boolean dep
.env.example                  // documents VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
README.md                     // adds a "Community Setup" section
```

### File responsibilities

- `supabase.ts` — One-line factory that returns the configured client. The only file that imports `@supabase/supabase-js`.
- `auth.ts` — Reactive auth state. `getCurrentUser`, `subscribeAuthChanges`, `signInWith`, `signOut`, `ensureSignedIn(reason)`. No DOM.
- `library.ts` — Pure CRUD over the community_levels and community_reports tables. Functions: `listCommunityLevels(opts)`, `fetchCommunityLevel(id)`, `publishCommunityLevel(input)`, `updateCommunityLevel(input)`, `deleteCommunityLevel(id)`, `getMyPublishedCount()`, `reportLevel(input)`, `incrementPlayCount(id)`.
- `publishStatus.ts` — Glue between Forge library entries and the community publish state. Tracks which local entries are published as which community ids. Used by the Forge hub's Publish button to know whether to insert or update.
- `ui/tab.ts` — Top-level Community view. Mounts a DOM root, renders header / your-published / browse sections, owns sort/filter state, fetches via `library.ts`.
- `ui/card.ts` — Pure render function for one community card.
- `ui/signInModal.ts` — Modal with three OAuth buttons. Used by `ensureSignedIn`.
- `ui/publishButton.ts` — A small render helper that produces the Publish/Unpublish button for the Forge hub. Imported by `src/forge/ui/hub.ts` only when the publish-status helper is available.
- `ui/quotaBadge.ts` — "1/2 published" element used in the Community tab.
- `style.css` — Community-specific overlay styles. Imports from `../../forge/style.css` patterns where shape is shared.

## Subsystem 6 — Game integration

### `createGame.ts` additions

- New `community` value in the `GameMode` union.
- `let communitySession: CommunitySessionHandle | null = null` state.
- `enterCommunityMode()` — mounts the Community tab via `createCommunityTab(...)` and stores the handle.
- `exitCommunityMode()` — disposes the tab and returns to title.
- The main-menu nav handler routes `action === "community"` to `enterCommunityMode()`.
- The existing `startForgeSession` helper accepts a new optional flag `borrowedFromCommunity?: boolean` that:
  - Disables autosave for the session
  - Disables Ctrl+S (or routes it through "Save to local library" instead)
  - Sets a HUD label "Borrowed from Community"
  - On exit (M), returns to Community instead of the Forge hub
- `renderGameToText` gains a `community` block when `mode === "community"`:

  ```ts
  community: {
    signedIn: boolean,
    userId: string | null,
    displayName: string | null,
    publishedCount: number,
    browseEntryCount: number,
  }
  ```

### `viewState.ts` additions

- `MainMenuSection` and `MainMenuEntryState.action` unions extended with `"community"`.
- `OverlayActionId` extended with `"community"`.
- `buildMainMenuState` adds the Community entry between Forge and Customization with label `"Community"`, description `"Browse and publish player-made levels."`, badge `"New"`.

### `runtimePresentation.ts`

- `RuntimeGameMode` extended with `"community"`.

### `forge/library.ts`

- `ForgeLibraryIndexEntry` and `ForgeLibraryEntry` gain an optional `publishedAs?: string` field.
- The save/load functions preserve it.
- A new helper `markEntryPublished(localId, communityId)` and `markEntryUnpublished(localId)` updates the local entry's `publishedAs` field.

### `forge/ui/hub.ts`

- Each library entry card renders a Publish or Unpublish button (depending on `entry.publishedAs`).
- The button click handler calls into `src/community/publishStatus.ts` which orchestrates the publish/update/unpublish flow.
- Publish is disabled (with a tooltip) if the entry is not playable per `validateForgeLevel`.

## Subsystem 7 — Error handling

Every Supabase call has a finite, well-defined failure mode:

| Failure | UX |
|---|---|
| Network error during fetch | Toast: "Couldn't reach community. Try again." |
| Auth token expired | Refreshed automatically by Supabase JS. If refresh fails, show sign-in modal again. |
| Quota exceeded on publish (caught client-side or by RLS) | Modal: "You have 2 published levels. Unpublish one first or update an existing one." |
| Quota race condition (RLS rejects after client-side check passed) | Toast: "Couldn't publish — quota reached. Refresh and try again." |
| Validation failure on publish | Toast: "Level needs a spawn and goal before publishing" + entry stays unpublished. |
| Schema validation failure on download (corrupted level_json) | Toast: "This community level couldn't be loaded." Card stays in the browse but Play is disabled. |
| Duplicate report attempt | Silent no-op (caught by the unique constraint, treated as success from the user's perspective). |
| Hidden level fetched | Browse list excludes hidden levels via the RLS policy. If a player has a direct link to a now-hidden level, the fetch returns nothing and shows "This level isn't available." |
| Supabase free-tier paused | Won't happen on the new free tier (Supabase removed pause-on-inactivity in 2023). If it ever does, browse shows "Community offline. Try again later." |

No retries on failed writes. The user clicks again if they want.

## Subsystem 8 — Testing

The existing smoke test pattern (`tests/forge-smoke.mjs`) extends to community:

### Anonymous browse smoke (no Supabase required)

`tests/community-anonymous-smoke.mjs` — boots the preview server, navigates to the Community tab without signing in, asserts:
- The tab mounts without errors
- The "Sign in to publish" message is visible
- The browse fetch attempts (and either succeeds or fails gracefully if Supabase isn't configured)
- No console errors

This test does NOT require Supabase credentials. If `VITE_SUPABASE_URL` is unset, the community module falls back to a "community offline" view and the smoke test asserts that view appears cleanly.

### Integration smoke (Supabase required)

`tests/community-integration-smoke.mjs` — exercises publish → browse → play → report → unpublish against a real Supabase test project. Skipped in CI by default unless `SUPABASE_TEST_URL` and `SUPABASE_TEST_ANON_KEY` are set in the environment.

This test creates a temporary user via Supabase Auth (anonymous + email/password test fixture), publishes a level, verifies it appears in browse, plays it, reports it from a second test user, verifies the report count, deletes the level, and cleans up.

### Unit-style tests for pure modules

`library.ts`, `publishStatus.ts`, and `auth.ts`'s reactive store can be exercised by small standalone harness scripts that mock the Supabase client. Pattern: `tests/community-library-test.mjs` constructs a fake `SupabaseClient` and asserts that `publishCommunityLevel` calls the right table with the right arguments.

### `render_game_to_text` extension

The community telemetry block (see Game Integration) makes the Community tab inspectable via the existing harness. Smoke tests that walk the UI via Playwright can read `community.signedIn`, `community.publishedCount`, `community.browseEntryCount`, etc.

## Operational setup the user must do once

Before Phase 1 implementation can be fully tested, the user does the following one-time setup:

1. **Create a Supabase project** at https://supabase.com (free tier, no credit card).
2. **Copy the project URL and anon key** from Settings → API into a new `.env` file in the repo root:
   ```
   VITE_SUPABASE_URL=https://xxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
   ```
3. **Run the migration**: open Supabase dashboard → SQL Editor → New Query → paste contents of `supabase/migrations/20260414_community_levels.sql` → Run.
4. **Configure auth providers**: Supabase dashboard → Authentication → Providers
   - Enable GitHub: requires creating a GitHub OAuth App at https://github.com/settings/developers, copy Client ID + Client Secret into Supabase
   - Enable Google: requires creating a Google Cloud OAuth credential, copy Client ID + Client Secret
   - Enable Discord: requires creating a Discord application at https://discord.com/developers, copy Client ID + Client Secret
   - For each provider, set the redirect URL to the value Supabase shows in the dashboard (Supabase generates one per project)
5. **Set the redirect URLs**: Supabase dashboard → Authentication → URL Configuration. Add `http://localhost:5173`, `http://127.0.0.1:5173`, and any production URL.

A short README section will document this setup process in plain language. Total time: ~20 minutes once for someone who has done OAuth setup before, ~45 minutes for someone who hasn't.

The implementation plan will include a "before you start" task that walks through this setup with concrete clickthrough steps.

## Open questions

None. All five questions flagged in the architecture decision doc are resolved above. Any remaining uncertainty (e.g. exact CSS values, exact toast wording) is implementation-level detail and gets handled in the implementation plan.

## Non-goals reiterated

- This spec is for **Phase 1 only**. Multiplayer lobbies are Phase 2, separate spec, separate implementation cycle.
- No commercial or paid features are part of v1. Everything stays on the Supabase free tier.
- No CI integration is added. Tests run locally on demand.
- No production deployment is part of v1. The game continues to be a local-dev project. When the user wants to deploy publicly, they'll need to set up production redirect URLs and a hosting target — that's a future decision.

## Next steps

1. **User reviews this spec** (the spec self-review pass has already run).
2. If approved → invoke `superpowers:writing-plans` to produce the bite-sized implementation plan at `docs/superpowers/plans/<date>-community-hosting.md`.
3. The implementation plan will start with a "Before you begin: set up Supabase" task that walks the user through operational setup, then proceeds with code tasks each landing as their own commit, just like the original Forge implementation.
4. Phase 2 (multiplayer lobbies) is started after Phase 1 ships. Separate spec, separate plan, separate execution.
