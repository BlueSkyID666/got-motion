# Got Motion — Community & Multiplayer Architecture Decision

**Status:** Architecture locked. Detailed specs + implementation plans are follow-up work.
**Date:** 2026-04-13
**Context:** Forge Mode shipped on main (`f4f0928 … 97a5d44`). Players can now build, save, playtest, and export their own levels. The next two deferred features — community level sharing and multiplayer lobbies — were brainstormed in the original Forge design and split into their own future specs. This document locks the architectural choices for both so subsequent spec/plan/implementation cycles start from a concrete stack.

The user explicitly delegated the architecture picks to the agent. These are pragmatic choices optimized for:
- A hobby-scale project (dozens to low hundreds of concurrent players)
- Zero fixed operational cost at hobby scale
- Standard, well-documented tooling with lots of community examples
- No vendor lock-in that prevents future migration

---

## Phase 1 — Community hosting

### Decision: Supabase

Supabase is the backend for community level sharing. Players create accounts via GitHub or Google sign-in, author levels in Forge, publish them to a shared library (capped at 2 slots per user), and browse/play other players' levels from a new Community tab in the main menu.

### Alternatives considered and rejected

| Option | Reason rejected |
|---|---|
| **Firebase** (Firestore + Firebase Auth) | Worse querying (Firestore struggles with relational quotas), harder to port off Google Cloud if we outgrow the free tier, 1 MB per-document limit is workable but awkward. Would also work — it's not wrong, just a worse fit than Supabase for this specific shape. |
| **Cloudflare Workers + R2** | Cheapest at commercial scale but overkill for hobby scale. No managed auth — we'd roll our own or pull in Clerk. More code to write, less standard patterns to reference. Better for a commercial project that will scale to millions of users. |
| **GitHub Gists as backend** | Clever hack, zero infrastructure, but can't enforce the 2-per-user quota, requires player GitHub tokens (bad UX for casual users), rate-limited, and stops working the moment the game grows past a handful of testers. |
| **Custom Node server on Fly.io** | Monthly cost ($5-20+), ops burden, no value beyond managed alternatives at this scale. |

### Reasoning for Supabase

- **Right-sized for the target scale.** Free tier (500 MB Postgres, 1 GB file storage, 50k monthly auth users) covers "hundreds of players each with 2 levels" by orders of magnitude. A Got Motion level is <100 KB of JSON — a thousand users' worth of levels fits in 200 MB.
- **Postgres is the correct tool for the quota.** "Each user can own at most 2 published levels" is trivially expressed as a row-level security policy on the `community_levels` table: `INSERT WHERE (SELECT count(*) FROM community_levels WHERE author_id = auth.uid()) < 2`. The database enforces it regardless of what the client code does. No "check in application, then fail after rogue client inserts" footguns.
- **Built-in auth is a massive scope reducer.** Supabase Auth supports GitHub, Google, Discord, email, and more out of the box. Players sign in with existing credentials, get a stable `user_id` that the database sees, and we write zero auth code. This is probably the single biggest reason to pick Supabase over any custom stack: auth is the 80% of the effort in a typical community feature, and here we get it free.
- **JS SDK is trivial.** `npm install @supabase/supabase-js`, one `createClient(url, anonKey)` call, done. Works with Vite + TypeScript with no ceremony. No build-time config, no special Vite plugins, no CORS issues on localhost development (Supabase allows any origin on free tier).
- **Open source, not locked in.** If the project grows and you want to move off Supabase's hosted service, Supabase itself is open source and self-hostable on any VPS. The data is in vanilla Postgres and can be dumped and moved. The auth integration (using JWT-based `auth.uid()` in RLS policies) is portable to any Postgres-backed stack.
- **Reusable for Phase 2.** Supabase Realtime (managed WebSocket pub/sub) is in the same free tier and will be the signaling layer for multiplayer lobbies in Phase 2. Picking Supabase for community hosting means multiplayer has zero additional infrastructure.

### What Supabase gives us and what it doesn't

**Gives us:**
- User accounts + authentication (GitHub, Google, Discord, email/password)
- Postgres database with row-level security
- File storage (for level thumbnails, if we move them off localStorage)
- Realtime WebSocket channels (for lobby discovery in Phase 2)
- Managed auto-backups on the hosted tier

**Doesn't give us:**
- Content moderation — we have to build our own flagging/report flow. For a hobby game with trusted users, a simple "flag this level" button that emails the owner is enough; full moderation is a Phase-3 concern.
- CDN caching — file storage has basic CDN but not geo-distributed. Levels are small enough that this is a non-issue.
- Push notifications — not needed for this project.

### Operational setup required

Before Phase 1 implementation starts, the user will need to:

1. Create a free Supabase account at supabase.com
2. Create a new project (name: `got-motion` or similar)
3. Copy the project URL and the anonymous key into a local `.env` file
4. Apply an initial database schema (will be part of the Phase 1 implementation plan — we'll commit a SQL migration script)
5. Configure auth providers (enable GitHub OAuth, and optionally Google)

No credit card is required for the free tier. Total time to set up: ~15 minutes once the SQL migration is ready.

### Database schema sketch (to be finalized in Phase 1 spec)

```sql
create table public.community_levels (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text,
  level_json jsonb not null,
  thumbnail_url text,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  play_count integer default 0,
  -- Enforces the 2-level-per-user quota
  constraint author_id_idx unique (author_id, id)
);

-- Row level security: users see all levels but can only modify their own
alter table public.community_levels enable row level security;

create policy "Anyone can read community levels"
  on public.community_levels for select using (true);

create policy "Users can publish their own levels (max 2)"
  on public.community_levels for insert
  with check (
    auth.uid() = author_id
    and (select count(*) from public.community_levels where author_id = auth.uid()) < 2
  );

create policy "Users can update their own levels"
  on public.community_levels for update using (auth.uid() = author_id);

create policy "Users can delete their own levels"
  on public.community_levels for delete using (auth.uid() = author_id);
```

This is a sketch — the final schema will be refined during the Phase 1 spec brainstorm.

---

## Phase 2 — Multiplayer lobbies

### Decision: P2P WebRTC with host-authoritative simulation, signaling over Supabase Realtime

One player hosts a lobby by clicking "Host Lobby" on one of their Forge levels (either a private library level or a published community level). Their browser becomes the "authoritative simulation" — Rapier runs client-side in the host's browser and computes the canonical game state. Other players join the lobby via WebRTC data channels, send their input to the host, and render the state snapshots the host sends back. Connection setup (offer/answer SDP exchange) happens through a Supabase Realtime channel, reusing the infrastructure already chosen for Phase 1.

### Alternatives considered and rejected

| Option | Reason rejected |
|---|---|
| **Authoritative server** (Node + Rapier on Fly.io / Render) | Monthly cost ($5-20+ minimum), ops burden, and the cheating resistance it provides doesn't matter in a casual marble racer. The server would have to run the same Rapier physics the browser already runs — pure duplication. |
| **Full rollback netcode P2P** | Genuinely hard. Deterministic Rapier in the browser is possible but rollback requires serializing and restoring full physics state (positions, velocities, rotations, every rigid body) on every input correction. Weeks of debugging. The payoff (imperceptible input latency) matters more in 1v1 fighting games than in a marble racer where your input latency to yourself is already zero. |
| **Lockstep over WebRTC** | Simplest P2P netcode but any player's ping becomes everyone's ping. A 200ms player drops everyone to 200ms-paced simulation updates. Unusable beyond 2-3 players in the same room. |
| **Per-lobby dedicated server on Fly.io / Render** | Pay-per-lobby-minute architecture. Got Motion's target scale doesn't justify it. Fly.io has free machine hours but they're limited and expire. |

### Reasoning for host-authoritative P2P

- **Zero fixed infrastructure.** No game server to run. The only "backend" is Supabase Realtime for signaling, which is already in the Phase 1 stack.
- **Correct-ish cheating model.** A dishonest host could modify their client to cheat, but so what? This is a casual marble racer with shared custom levels. Anti-cheat isn't a design goal at hobby scale. If competitive play becomes a thing later, authoritative server can be added in a Phase 3 refactor — the client-host protocol doesn't change, only where the host runs.
- **Host has zero input-to-display latency to themselves.** Slight competitive advantage, but invisible in casual play. Marble Blast players aren't going to be minmaxing millisecond-level input timing in a peer-to-peer lobby with friends.
- **Rapier is already deterministic in the browser.** Host simulates, sends snapshots (positions/velocities) to clients at ~20 Hz, clients interpolate to 60 fps for smooth rendering. This pattern is well-understood and widely used.
- **Clean lobby lifecycle.** Host leaves → lobby ends → clients see "Host disconnected, rejoin a new lobby." No host-migration complexity. Simple, correct.
- **Existing smoke-test harness applies.** Headless Playwright can spin up two browser contexts and test the host-client protocol end-to-end.

### The signaling synergy with Phase 1

WebRTC needs a signaling channel to negotiate the initial connection between peers (exchange SDP offers/answers and ICE candidates). Traditionally this requires a dedicated signaling server. **Supabase Realtime is a managed pub/sub WebSocket broker in the free tier** — it's perfect for signaling. Concretely:

1. Host creates a Supabase Realtime channel named after the lobby (e.g. `lobby:abc123`).
2. Host subscribes to `joiner` messages on the channel.
3. Joiner opens the same channel, publishes a `joiner:offer` message with its WebRTC SDP offer.
4. Host receives the offer, generates an answer, publishes `host:answer:<joiner-id>`.
5. ICE candidates flow through the same channel as `ice:<peer-id>` messages.
6. Once the WebRTC data channel is established, all further traffic goes peer-to-peer directly; Supabase Realtime is only used for the initial handshake.

This means:
- **No new infrastructure** for Phase 2. Zero additional services, zero additional cost.
- **Lobby discovery is natural.** A `active_lobbies` table in Postgres (or a `presence` channel on Supabase Realtime) lists currently-hosted lobbies. Players pick one from a list, click Join, and get connected.
- **STUN** (for NAT traversal during ICE) is free via Google's public STUN servers (`stun.l.google.com:19302`). If a player's network is behind symmetric NAT and STUN fails, they can't join — this is a known WebRTC limitation, affects <10% of real-world home networks, and is acceptable for a hobby game. TURN relays (which handle the hard cases) cost money; we skip them.

### What Phase 2 does NOT attempt

- No matchmaking (players pick lobbies from a list, no skill-based pairing)
- No chat (maybe Phase 3)
- No spectator mode
- No server-side replay recording
- No ranked/unranked distinction
- No friend lists (players join by lobby code or by browsing the list)
- No cheat detection

These are deferrable. Multiplayer shipping at all is the win.

### Operational cost summary

| Item | Phase 1 | Phase 2 | Notes |
|---|---|---|---|
| Supabase hosted free tier | ✓ | ✓ | Same project for both phases |
| Google public STUN | — | ✓ | Free, no account needed |
| Game server hosting | — | — | Not needed |
| CDN | — | — | Not needed |
| Auth provider (GitHub OAuth) | ✓ | ✓ | Free, no rate limit for hobby scale |
| **Monthly fixed cost** | **$0** | **$0** | |

---

## Implementation order

**Phase 1: Community hosting** ships first. It's the foundation — Supabase is set up, auth flow works, players have accounts, levels can be uploaded and browsed. Every piece is independently useful (a player can publish a level even if nobody else plays it yet).

**Phase 2: Multiplayer lobbies** ships after Phase 1. It reuses the Supabase auth + Realtime from Phase 1 and only adds the WebRTC data-channel layer on top.

Each phase has its own brainstorm → spec → implementation-plan → execution cycle. This architecture decision document only locks the technology choices; the detailed designs are written when each phase starts.

---

## Open questions for the user

None blocking. The architecture is lockable today. When Phase 1 implementation starts, the first brainstorming session will refine:

- Which auth providers to enable (GitHub-only, or also Google / Discord / email-password?)
- Whether Community levels show up in the regular Forge hub's "My Levels" list or only in a dedicated "Community" tab
- Whether levels are private by default and require explicit publish, or auto-published on save
- The moderation / flag-reporting UX
- Whether to store level thumbnails in Supabase storage or keep them inline in the JSON blob

These are UX details, not architectural blockers. They'll be answered during Phase 1 brainstorming.

---

## Next steps

1. **User reviews this document.** If anything here feels wrong — wrong backend, wrong netcode model, wrong phasing — push back now, before specs are written. It's much cheaper to change the decision here than after 3000 lines of implementation code have been written against it.

2. **User creates Supabase project.** Only needed when Phase 1 implementation starts. Can be done later.

3. **Next session: Phase 1 spec brainstorming.** A brainstorm session using the `superpowers:brainstorming` skill produces `docs/superpowers/specs/<date>-community-hosting-design.md` with all the UX details (auth flow, publish UX, browse UI, quota display, etc.) resolved.

4. **After spec approval: Phase 1 implementation plan.** `superpowers:writing-plans` produces `docs/superpowers/plans/<date>-community-hosting.md` with bite-sized tasks each landing as its own commit.

5. **After Phase 1 ships: Phase 2 brainstorming + spec + plan + implementation.** Separate arc, separate sessions.

This doc stays in-repo as the canonical record of why the stack is Supabase + P2P WebRTC and not something else. Any future session (human or agent) can read it to understand the architectural constraints without re-deriving the trade-offs.
