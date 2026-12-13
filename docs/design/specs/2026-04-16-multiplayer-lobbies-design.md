# Multiplayer Lobbies — Design Spec

**Status:** Draft. Ready for brainstorm refinement → implementation plan.
**Date:** 2026-04-16
**Scope:** Phase 2 of the community/multiplayer arc. Up to 4 players race the same custom level in real time, hosted peer-to-peer from one player's browser, with signaling over Supabase Realtime and state sync over WebRTC data channels. Chat, matchmaking, and ranked play are out of scope.

**Architecture is locked** by `docs/design/specs/2026-04-13-community-and-multiplayer-architecture.md`: host-authoritative P2P WebRTC, Supabase Realtime for signaling, Google STUN, no TURN, no dedicated game server. This document refines the lobby lifecycle, network protocol, reconciliation model, UX, data schema, and failure modes that sit on top of that stack.

## Goal

A Got Motion player can:

1. Click **Host Lobby** on any of their Forge library levels (private) or any community-published level.
2. Share a 6-character **lobby code** with friends, or leave the lobby listed publicly in a "Browse Lobbies" view.
3. Up to 3 other players join via code or by clicking the lobby in the list.
4. All players see a pre-race screen with the level name, host, connected roster, and a ready toggle.
5. When all players are ready, the host clicks **Start Race** — a 3-2-1 countdown fires simultaneously on every connected client.
6. All marbles run the same physics-simulated world. Each player sees their own marble and all peers' marbles, with slight interpolation for peers.
7. Finish times are collected, a shared results screen shows medal deltas and a leaderboard for that run, and players can rematch, change level, or return to lobby browser.

Multiplayer is fully optional. A player who never hosts or joins a lobby continues to use campaign, Forge, and Community exactly as they work today.

## Out of scope

- Matchmaking / skill-based pairing
- In-game chat (voice or text). Discord/Slack overlap with the target audience — they already have voice.
- Spectator mode
- Server-side replay recording or rebroadcasting
- Ranked vs. unranked distinction, ELO, seasonal resets
- Friend lists, follow system, lobby invites pushed to a user
- Cheat detection. Host can trivially modify their simulation; this is accepted.
- TURN relay. Players behind symmetric NAT who can't hole-punch via STUN are told to try a different network. Estimated <10% of home networks.
- Host migration. Host leaves → lobby ends immediately. Clean, simple, correct.
- Cross-region performance optimization (no regional lobby selection; WebRTC picks the direct path).
- Observer count / "watching" — no audience metadata.
- Rejoin after disconnect. A dropped client must click Join again from the browser.

## Architecture and integration

A new top-level mode `"multiplayer"` is added to the game state machine alongside `"title"`, `"playing"`, `"results"`, `"forge"`, `"community"`. The nav rail's existing `Multiplayer` slot (today a placeholder) becomes the entry point.

A new folder `src/multiplayer/` holds all multiplayer-specific code. Like `src/forge/` and `src/community/`, it imports from shared modules (level schema, physics, world visuals, camera rig, HUD) and is otherwise self-contained:

```
src/multiplayer/
  supabaseSignaling.ts     — Realtime channel wrapper for offer/answer/ICE exchange
  webrtcTransport.ts       — RTCPeerConnection + data channel setup and teardown
  protocol.ts              — Message shapes: InputFrame, StateSnapshot, LobbyEvent
  hostSession.ts           — Runs the authoritative simulation, broadcasts snapshots
  clientSession.ts         — Sends input to host, renders received snapshots, interpolates peers
  lobbyBrowser.ts          — Lists public lobbies, joins by code
  ui/
    browser.ts             — Lobby list + "Host New" card
    preRace.ts             — Roster, ready toggle, start button (host only)
    inRaceOverlay.ts       — Peer marble nametags, connection quality indicator
    resultsStripe.ts       — Multi-player results screen
  style.css
```

The Supabase client used by `src/community/` is reused unchanged; `src/multiplayer/` imports `supabase` from `src/community/supabase.ts`. There is no second Supabase client.

A second SQL migration `supabase/migrations/20260416_multiplayer_lobbies.sql` adds the one persistent table needed (`active_lobbies` — see schema below) and supporting policies.

### Lobby lifecycle

```
[host] Click Host Lobby on a level
       │
       ▼
Host: create row in active_lobbies (level_json embedded or community_level_id referenced)
Host: subscribe to Supabase Realtime channel "lobby:<id>"
Host: enter pre-race screen, roster contains only host
       │
       ▼
[joiner] See lobby in browser, click Join (or paste code)
Joiner: look up lobby row → get level_json + Realtime channel name
Joiner: subscribe to "lobby:<id>"
Joiner: publish "joiner:hello" message with generated peer id and WebRTC SDP offer
       │
       ▼
Host: receive "joiner:hello" → generate SDP answer → publish "host:answer:<peer>"
       │  (ICE candidates flow in parallel: "ice:<peer>:<cand>")
       ▼
Host ↔ joiner WebRTC data channel OPEN
Joiner: enters pre-race screen, sees roster
       │
       ▼
All players ready + host clicks Start Race
Host: broadcast "race:start" with T0 wall-clock + level seed
All clients: display 3-2-1 countdown anchored to T0
Host: begin authoritative Rapier step loop at 60 Hz
Host: every 3rd step, snapshot positions/velocities/states, broadcast over data channel (20 Hz)
Clients: send input frames at 60 Hz, render host snapshots with interpolation
       │
       ▼
Any player crosses finish line → host records time, broadcasts "player:finish <peer> <ms>"
When all players finished or 60s after first finish: host broadcasts "race:end" with results table
       │
       ▼
Pre-race screen re-mounted with same roster. Players can ready up for rematch.
```

### Host-authoritative model in detail

The host's browser is the single source of truth. It:

- Runs Rapier at 60 Hz against the full level (marbles + environment).
- Receives **InputFrame** messages from each client over their data channel. An InputFrame is the same shape as the local input axes: `{ moveX, moveY, jump, surge, powerup, frameId }`.
- Applies each client's inputs to **their** marble (identified by peer id) in the next simulation step.
- Every 3rd physics step, builds a **StateSnapshot** covering every marble's position, velocity, rotation, and run state (checkpoint index, powerup held, finish time if any). Broadcasts to all peers.
- Detects finish-line crossings and broadcasts `player:finish` events. The host's own finish is also broadcast to keep the code path uniform.

Clients:

- Capture input every frame, serialize into an InputFrame, send over the data channel. **They do not run physics on themselves.** They render the position the host tells them is correct.
- Receive StateSnapshots at 20 Hz, interpolate between the two most recent snapshots for every remote marble to produce smooth 60 fps rendering. Their own marble is rendered at the same interpolated snapshot — this introduces ~50 ms of perceived input lag relative to the host, which is acceptable for a casual racer and a well-understood trade-off in this netcode model.
- Send "finish intent" events to the host (`client:finish-claim <frameId>`) but the host's detection is authoritative; the client's claim is only used to reduce perceived latency on the finish animation.

### Input/state protocol shapes

All messages on the data channel are newline-delimited JSON for simplicity. A binary encoding (MessagePack, FlatBuffers) is a possible Phase 3 optimization but is overkill at this scale.

```ts
// Client → Host, 60 Hz
type InputFrame = {
  t: "input";
  frame: number;           // monotonically increasing per-client frame counter
  moveX: number;           // [-1, 1]
  moveY: number;           // [-1, 1]
  jump: boolean;           // edge-triggered; host consumes once
  surge: boolean;          // edge-triggered
  powerup: boolean;        // edge-triggered
};

// Host → Clients, 20 Hz, broadcast to all
type StateSnapshot = {
  t: "snap";
  tick: number;                         // host's physics tick counter
  wallMs: number;                       // host performance.now()
  marbles: Array<{
    peer: string;                       // peer id; matches roster entry
    x: number; y: number; z: number;    // position
    vx: number; vy: number; vz: number; // velocity (used for client-side extrapolation during packet loss)
    rx: number; ry: number; rz: number; rw: number; // rotation quaternion
    run: {
      checkpointIndex: number;
      heldPowerup: string | null;
      finishedAtMs: number | null;      // null if still running
    };
  }>;
};

// Host → Clients, event-driven
type LobbyEvent =
  | { t: "race:start"; t0WallMs: number; seed: number }
  | { t: "race:end"; results: Array<{ peer: string; timeMs: number | null }> }
  | { t: "player:finish"; peer: string; timeMs: number }
  | { t: "player:left"; peer: string; reason: string }
  | { t: "ping"; wallMs: number };

// Bidirectional over Supabase Realtime (signaling only)
type SignalingMessage =
  | { t: "joiner:hello"; peer: string; sdp: RTCSessionDescriptionInit }
  | { t: "host:answer"; peer: string; sdp: RTCSessionDescriptionInit }
  | { t: "ice"; peer: string; candidate: RTCIceCandidateInit };
```

### Bandwidth estimate

- InputFrame: ~80 bytes JSON × 60 Hz = 4.8 KB/s per client → **~15 KB/s inbound to host for 4-player lobby**
- StateSnapshot: ~100 bytes per marble × 4 marbles × 20 Hz = **~8 KB/s broadcast to each client**
- Total per client: ~12 KB/s up+down. Well under any residential connection.
- Host bandwidth in a 4-player lobby: ~24 KB/s up (broadcast), ~15 KB/s down. Also fine.

These are sustained during a race only. Lobby idle bandwidth is near zero (one ping per 5 s).

### Reconciliation and packet loss

- WebRTC data channels default to **reliable + ordered** (SCTP-over-DTLS). Packets don't arrive out of order and aren't silently dropped. This is the right choice here — state snapshots arriving late is fine, but arriving out-of-order would cause visible position jitter.
- If a snapshot arrives late (e.g. host's renderer hitch), the client renders at the most recent known position until the next snapshot arrives. Extrapolation from the last snapshot's velocity is used for up to 100 ms before the marble freezes; beyond that, velocity extrapolation accumulates too much error.
- If an input frame arrives late to the host, it's applied in the host's next physics step. The client doesn't know or care — its next snapshot will show the correct state.
- If ping exceeds 200 ms for more than 3 s, the client shows a "connection unstable" banner. At 500 ms sustained, the client auto-disconnects with a "connection lost" message. The host sees the peer drop out of the roster.

### Disconnection handling

- **Client disconnects during pre-race:** host removes them from roster, broadcasts updated roster to remaining clients.
- **Client disconnects during race:** host broadcasts `player:left`, continues race with remaining players. The dropped client's marble freezes in place visually for remaining players and is excluded from final results.
- **Host disconnects at any time:** all clients detect data channel close within 3 s, exit to `lobbyBrowser` with a "Host disconnected — rejoin another lobby" toast. The `active_lobbies` row is deleted by a Postgres trigger when the host's Realtime presence ends.
- **Client browser tab backgrounded:** browsers throttle JS on backgrounded tabs. Treat as equivalent to a lag spike — if input frames stop arriving for >1 s, the host keeps simulating their marble with the last input (no movement, no jump). When the client returns, it resumes sending input and catches up to the current snapshot.

## UX decisions

Each decision below is open for brainstorm refinement before implementation starts. Preferred defaults are called out.

1. **Lobby visibility:** default public (listed in browser). A host can toggle private on lobby creation; private lobbies are join-by-code only.
2. **Lobby code format:** 6 uppercase characters, `A-Z` and `2-9` (excluding `I`, `O`, `0`, `1` for legibility). ~1.4 billion possible codes; collisions are handled by retry at create time.
3. **Lobby size:** 2–4 players total. 4 is the cap because UI screenreal-estate (roster, peer marbles, results) gets crowded fast and bandwidth grows quadratically with lobby size.
4. **Ready gating:** everyone must click Ready before the host can click Start. Prevents the common "host starts while client is still loading" footgun.
5. **Level sync:** the lobby row embeds the full `level_json` (same format Forge saves). Joining peers get the level inline with the lobby metadata — no separate fetch step. This bloats the row (~50 KB per lobby) but keeps the join flow single-roundtrip.
6. **Host on community level:** if the host launches from a community-published level (by community level id), the lobby row stores `community_level_id` only. Peers fetch the level from the `community_levels` table on join. This keeps `active_lobbies` small for the common case.
7. **During race UI:** peer marbles rendered in the player's own marble skin, with a subtle 2-pixel outline in a peer-specific tint. Nametag above each peer (host peer gets a "★" prefix). Connection quality indicator in the top-right: green <60 ms, yellow 60–150 ms, red >150 ms.
8. **Results screen:** multi-player results stripe replaces the single-player results overlay. Shows finish order, times, delta from leader, and medal color each player earned (medals are per-player based on their own time, not comparative).
9. **Rematch:** clicking Rematch returns to pre-race with the same roster. Host keeps hosting. If the level was swapped mid-rematch, the new level_json is broadcast via a `lobby:level-change` event.
10. **Abandonment:** hosts can leave mid-race via the Menu button → "Leave lobby". Triggers the same "Host disconnected" flow for remaining clients.

## Database schema

Additive migration `supabase/migrations/20260416_multiplayer_lobbies.sql`:

```sql
create table public.active_lobbies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (length(code) = 6 and code ~ '^[A-Z2-9]+$'),
  host_id uuid not null references auth.users(id) on delete cascade,
  host_name text not null,
  level_json jsonb,                      -- inline when hosting a private level
  community_level_id uuid references public.community_levels(id) on delete set null,
  max_players integer not null default 4 check (max_players between 2 and 4),
  is_public boolean not null default true,
  created_at timestamptz default now(),
  last_heartbeat_at timestamptz default now(),
  -- Exactly one of level_json / community_level_id must be set
  constraint level_source_check check (
    (level_json is not null and community_level_id is null)
    or (level_json is null and community_level_id is not null)
  )
);

-- Row-level security
alter table public.active_lobbies enable row level security;

create policy "Anyone can see public lobbies"
  on public.active_lobbies for select using (is_public or auth.uid() = host_id);

create policy "Host can create their own lobby"
  on public.active_lobbies for insert
  with check (auth.uid() = host_id);

create policy "Host can update their own lobby"
  on public.active_lobbies for update using (auth.uid() = host_id);

create policy "Host can delete their own lobby"
  on public.active_lobbies for delete using (auth.uid() = host_id);

-- Heartbeat-based stale-lobby cleanup. The host updates `last_heartbeat_at`
-- every 10 s from the client. A scheduled function (see below) deletes rows
-- whose heartbeat is older than 60 s.
create index active_lobbies_heartbeat_idx on public.active_lobbies (last_heartbeat_at);

-- Lookup by code is the hot path for the Join-by-Code UI.
create unique index active_lobbies_code_idx on public.active_lobbies (code);

-- Index on (is_public, created_at desc) for the browser list.
create index active_lobbies_browse_idx on public.active_lobbies (is_public, created_at desc)
  where is_public;

-- Scheduled deletion of stale lobbies (runs every minute).
-- Supabase supports pg_cron on hobby plan.
create extension if not exists pg_cron with schema extensions;
select cron.schedule(
  'prune-stale-lobbies',
  '* * * * *',
  $$ delete from public.active_lobbies where last_heartbeat_at < now() - interval '60 seconds'; $$
);
```

A Postgres trigger to clean up when the host's Realtime presence ends is **not** added — we rely on the heartbeat instead. The host's JS ticks `last_heartbeat_at` via `update active_lobbies set last_heartbeat_at = now() where id = ?` every 10 s. If the host crashes or closes the tab, the row ages out within 60 s.

## Verification

### Automated smoke test

A new `tests/multiplayer-smoke.mjs` harness, following the pattern of `tests/forge-smoke.mjs` and `tests/community-anonymous-smoke.mjs`:

1. Launch two headless Chromium contexts (host + joiner) sharing a Supabase Realtime channel.
2. Host creates a lobby (blank template level).
3. Joiner browses lobby list, sees lobby, clicks Join.
4. WebRTC data channel opens within 5 s.
5. Both clients ready up; host starts race.
6. Host observes 3-2-1 countdown + starts simulation.
7. Both clients send synthetic input (drive forward); joiner's marble moves in host's simulation.
8. Host broadcasts snapshots; joiner's render reflects the moving host marble.
9. Host crosses finish; host broadcasts `player:finish`; joiner's results stripe updates.
10. No console errors on either side.

Target: 10/10 steps pass headless in under 30 s.

### Manual testing

Manual tests require two real browser tabs (or two devices). Document a checklist in `docs/DEVLOG.md` at ship time covering:

- Host + join on same machine (LAN loopback via STUN)
- Host + join across machines (WAN, STUN hole-punching)
- Joiner closes browser mid-race → host sees `player:left` within 5 s
- Host closes tab mid-race → joiner returns to browser with "Host disconnected" toast within 5 s
- 4-player lobby sustained for a full race, bandwidth under 30 KB/s per client
- Pre-race ready gating — host's Start button disabled until all ready

## Operational dependencies

- Supabase hosted free tier (shared with Phase 1, no new project).
- `active_lobbies` migration applied via SQL editor once.
- `pg_cron` extension enabled (one-click in Supabase dashboard under Database → Extensions).
- Google public STUN servers (`stun.l.google.com:19302`). Free, no account.
- **Monthly fixed cost: $0.**

## Open questions for brainstorm

None blocking — a brainstorm session can refine the UX defaults above and catch anything missed. Known open questions worth resolving there:

1. **Should community-level hosts auto-populate their lobby from the level's community metadata (name, author, etc.), or should the host pick a lobby display name separately?** Default: auto-populate; lobby name = level name.
2. **Should non-authenticated players be able to join lobbies, or is sign-in required?** Default: sign-in required. We need a stable peer id, and auth-less flows add complexity (guest user rows, abandoned-account cleanup). Any future "play with a friend without sign-in" flow is Phase 3.
3. **What's the marble skin conflict resolution when two players pick the same skin?** Default: allow duplicates; differentiate by peer-tinted outline (see UX decision #7).
4. **Do we version the protocol shape?** Default: include `protocolVersion: 1` in the `race:start` event; a mismatch disconnects the client with "Host is running a newer version — update your game."
5. **Should host migration ever happen?** Default: no. Host leaves → lobby ends. Keeps implementation ~40% smaller.
6. **Peer-to-peer voice or text chat?** Default: no. Out of scope. Deferred to Phase 3 if demand shows up.

## Phase ordering inside Phase 2

The implementation plan should land in this order so each step is independently demo-able:

1. **Signaling layer.** `src/multiplayer/supabaseSignaling.ts` with a smoke that opens a channel, sends a test message, receives it back.
2. **WebRTC transport.** `src/multiplayer/webrtcTransport.ts` with a smoke that opens a data channel between two browser contexts and echoes a message. At this point, no game logic yet.
3. **Lobby persistence.** `active_lobbies` table + CRUD + host heartbeat. A one-off UI "Create test lobby" button can validate the whole stack end-to-end before any gameplay code.
4. **Host session.** Authoritative loop, snapshots, input ingestion. Tested by connecting a dumb client that drives sine-wave input and verifies the host's simulation.
5. **Client session.** Interpolation, render, input send. Tested against step 4's host.
6. **Pre-race UI.** Roster, ready toggle, start button. Multiplayer browsable end-to-end from here.
7. **In-race overlay.** Peer marble rendering, nametags, ping indicator.
8. **Results stripe + rematch.**
9. **Smoke test harness.**
10. **Manual QA pass + docs/DEVLOG.md entry.**

Each step is a separate commit following the existing subagent-driven-development pattern.

## Risks and mitigations

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Symmetric NAT prevents connection | Medium (~10% of networks) | High (user can't play) | Clear error message, doc that suggests mobile hotspot or different network. TURN relay added in Phase 3 only if demand. |
| Host's browser throttles on tab background | Medium | High (race stalls) | Detect via `document.visibilityState`; host auto-pauses race and broadcasts `race:paused` if backgrounded. All clients show pause overlay. Race resumes when host returns. |
| Rapier nondeterminism between browsers | Low (we don't rely on determinism) | N/A | Host is authoritative; clients don't simulate. Determinism is a non-goal in this model. |
| Supabase Realtime rate limits | Low | Medium | Free tier allows 200 concurrent connections per project. A single lobby uses 4 (host + 3 joiners). This lets us support 50 concurrent lobbies on free tier. For larger scale, Supabase Pro ($25/mo) lifts the cap. |
| Lobby code collision on create | Very low | Low | Retry with a new code on unique-constraint violation. ~1 in 1.4 billion odds per code; negligible. |
| Stale `active_lobbies` rows after host crashes | Certain | Low | `pg_cron` prunes rows with stale heartbeats every minute. |

## Summary

Phase 2 is additive. It reuses Supabase (already paid-zero and configured in Phase 1), adds one migration, one new top-level game mode, and a focused `src/multiplayer/` module. Netcode is host-authoritative WebRTC — simple to implement, correct for casual racing, and costs nothing to run. The 10-step implementation order lets each commit ship something demonstrable. Out-of-scope features (chat, matchmaking, ranked, spectator, TURN, host migration) are explicit deferrals — each represents a Phase 3+ arc when and if demand surfaces.

The architecture decision document from 2026-04-13 still holds. This spec is its concrete implementation blueprint.
