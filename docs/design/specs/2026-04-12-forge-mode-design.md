# Forge Mode — In-Game Level Authoring

**Status:** Design approved, ready for implementation plan
**Date:** 2026-04-12
**Scope:** In-game Forge authoring mode, local "My Levels" library, and file import/export
**Out of scope for this spec:** Community hosting of player levels, multiplayer lobbies using custom levels. Both get their own brainstorm + spec + plan cycles after Forge ships.

## Goal

Let players build, save, and playtest their own Got Motion levels inside the game itself, with a seamless toggle between a flycam build mode and a live play mode — inspired by Halo 3's Forge. The existing external `editor.html` stays available as a dev-facing power tool with an orbit camera and a DOM inspector; Forge becomes the player-facing authoring surface and must feel like a real tool, not a prototype.

A built Forge level uses the same `SerializedLevelDefinition` schema the external editor and the shipped campaign already use. Any Forge level can be exported to `.level.json`, dropped into `src/game/content/serialized/levels/`, and become a shipped built-in route with no format translation.

## Design

### 1. Architecture and integration

Forge is a new runtime mode inside the existing game app — not a separate entrypoint. `index.html` and `editor.html` stay as they are; Forge lives inside `index.html`'s Three.js + Rapier + HUD stack. There is no second renderer, no second physics world, no duplicate object-visual code.

A new folder `src/forge/` holds Forge-specific logic: session state, flycam controller, placement controller, palette UI, command/undo stack, library I/O, HUD overlays, and the hub screen. Anything that describes *what an object is or how it's drawn* is imported from existing modules:

- `src/game/content/serialized/schema.ts` — level format and validation
- `src/shared/objectSchema.ts` — inspector descriptors and default factories (moved from `src/editor/objectSchema.ts`)
- `src/shared/prefabs.ts` — prefab bundles (moved from `src/editor/prefabs.ts`)
- `src/render/objects/createWorldVisuals.ts` — world meshes and physics bodies

Forge is a consumer of those modules, not a fork.

Reach: the main menu in `src/ui/createCampaignOverlay.ts` gets a new top-level destination `Forge` between `Campaign` and `Customization`. Selecting it transitions the top-level `mode` state machine in `src/game/createGame.ts` into a new `"forge"` mode. The existing campaign, practice, and results flows are untouched.

The one invasive change to existing game code is `createWorldVisuals.ts` gaining a `syncLevel(nextLevel)` method that diffs the old level against the new one and adds, removes, or updates meshes and physics bodies for the delta. Campaign play keeps its existing one-shot `createWorldVisuals(level)` bootstrap path; Forge uses `createWorldVisuals` to bootstrap, then `syncLevel` on every undo-stack mutation.

### 2. Session model and the edit↔play toggle

A Forge session is one continuous game loop with two sub-states: `build` and `play`. Entering Forge creates a `ForgeSession` that owns the current in-memory `SerializedLevelDefinition`, an undo history, a dirty flag, and the current sub-state. The physics world and the marble body are created once at session start and live until the player exits; they are not torn down when flipping between build and play.

**Build sub-state.** The marble's linear and angular velocity are zeroed and its input loop is detached. The chase camera releases the marble and a `ForgeFlycam` takes over. The marble is still drawn in the world so the player can see where it is. Time-based object simulation (moving platforms, trapdoor cycles, pulse beacons, fan plumes, teleporter cooldowns) is frozen so animations hold in place and players can precisely position new objects against them. Palette, gizmo, crosshair, inspector, and Forge HUD all render.

**Play sub-state.** The flycam is parked, the chase camera re-attaches to the marble, the marble rigid body wakes up, input flows to it, and time-based objects resume from wherever their clocks were frozen. Pickups, hazards, bumpers, power-ups, fans, flow volumes, teleporters all behave as they do in campaign play — Forge's play mode is the real game against the real physics, not a preview.

**Flipping between them.** `Tab` toggles build↔play. No modal transition, no loading screen. Entering play for the first time in a session places the marble at the spawn point. After that, each play session resumes the marble from wherever it stopped the last time the player flipped to build. A dedicated `R` hotkey resets the marble to spawn and clears all run-scoped state; it works in both sub-states.

**State that persists across Build→Play→Build cycles:** level geometry, marble world position/velocity/rotation, run timer, collected pickups, held and active power-ups, checkpoints hit, autosave and undo history.

**State that resets on `R`:** marble teleports to spawn, velocity zeroed, run timer, collected pickups, power-up slots, checkpoints, armed trapdoors, pulse beacon cycles, teleporter cooldowns — all back to level-load defaults.

**Edge cases.**
- Deleting the spawn is allowed. `R` becomes a no-op with HUD warning `No spawn placed` until a new spawn is placed.
- Deleting the goal is allowed. Completing a run isn't possible until one is placed. Play still works.
- Moving a platform out from under the marble in build mode is fine. When Play resumes, the marble falls.
- The marble itself is a selectable object in build mode — clicking it arms the transform gizmo like any other object.
- Deleting objects under the marble doesn't crash; `syncLevel` removes their bodies and the marble is briefly in open air until Play resumes.

### 3. Flycam, input, and hotkeys

**`ForgeFlycam`.** A new module `src/forge/flycam.ts` owns a free-floating camera with position, yaw, pitch, velocity, and tunable move speed, sprint multiplier, mouse sensitivity, and max pitch. It does not use `OrbitControls` — orbit cameras are wrong for Forge's "fly around and look at stuff" feel. Mouse-look uses the browser's pointer-lock API; WASD drives camera-relative motion; `Space`/`Ctrl` are world-up/down; `Shift` doubles move speed. Pointer lock releases when any menu or the palette opens.

**Crosshair and object picking.** A center-screen reticle is drawn in the HUD layer. Every frame, a raycast goes from camera origin along camera forward via Three.js `Raycaster.setFromCamera`. The first hit whose userData carries a `forgeObjectId` marker becomes the hover target. Left-click selects; right-click deselects. This matches the selection pattern the external editor's `createPreviewScene.ts` already uses.

**Gizmos.** Selection attaches a `TransformControls` gizmo from `three/addons/controls/TransformControls.js` to the selected object's mesh group. The external editor's existing wrapper for this is extracted into a new shared module `src/shared/transformGizmo.ts` so both tools import from one place. `1`, `2`, `3` switch translate/rotate/scale (the Blender/Unity/Unreal convention — chosen instead of `W/E/R` so the flycam's `WASD` movement and the `R` reset-run hotkey don't collide with gizmo mode). The external editor also adopts this convention as part of the shared refactor, so both tools agree. `G` toggles grid snap. Gizmo change events commit as `MoveCommand`/`RotateCommand`/`ScaleCommand` entries on the undo stack at drag-end (not per-frame), so a single drag is one undo step.

**Palette.** `Q` opens a palette overlay: a left rail of object categories, a right grid of items, a search filter. Clicking an item arms the crosshair with a "place next" intent. The next left-click raycasts to find a hit point (scene geometry or a virtual ground plane if the ray misses), creates a fresh serialized object at that position via the schema's default factory, commits a `PlaceCommand` on the undo stack, and selects the new object so the gizmo immediately attaches. Placement stays armed for rapid chain-placement until `Esc` or a different item is picked.

**Inspector.** A right-side DOM panel shows the selected object's editable properties, rendered from `objectSchema.ts`'s descriptor system — the same descriptors the external editor uses, just rendered into Forge's HUD layer instead of the external editor's sidebar. Numeric fields are drag-scrub + typed-input, enums are dropdowns, vec3s are three scrubs side by side. Property changes commit as `SetPropertyCommand` entries at input-commit or drag-end. `I` toggles the panel.

**Hotkey table.**

| Key             | Action                                                |
|-----------------|-------------------------------------------------------|
| `Tab`           | Toggle build ↔ play                                    |
| `W A S D`       | Flycam strafe (build) / marble drive (play)            |
| `Space` / `Ctrl`| Flycam up/down (build) / jump + ground check (play)    |
| `Shift`         | Flycam sprint (build) / surge (play)                   |
| `Q`             | Open/close palette                                     |
| `I`             | Toggle inspector panel                                 |
| `Esc`           | Cancel placement or close menus                        |
| `1` / `2` / `3` | Gizmo translate / rotate / scale (build, with selection) |
| `G`             | Toggle grid snap                                       |
| `F`             | Frame selection in flycam                              |
| `Ctrl+Z` / `Ctrl+Shift+Z` | Undo / redo                                 |
| `Ctrl+D`        | Duplicate selection                                    |
| `Delete`        | Delete selection                                       |
| `R`             | Reset run (works in both sub-states)                   |
| `Ctrl+S`        | Save to library (in-place update of open entry)        |
| `Ctrl+Shift+S`  | Save As… (new library entry)                           |
| `M`             | Return to main menu (prompts if dirty)                 |

`WASD` is always flycam movement in build and always marble drive in play — never gizmo mode. Gizmo mode lives on `1/2/3` (translate/rotate/scale) to avoid colliding with flycam movement or the `R` reset hotkey. The external editor's current `W/E/R` gizmo binding migrates to `1/2/3` as part of the shared refactor so both tools use the same convention. `R` always means `Reset Run` in either sub-state. `F` always means `Frame selection in flycam` and does not collide with any movement key.

### 4. Object palette and placement details

The palette is driven by the existing `objectSchema.ts` descriptors. When a new object family ships, both tools pick it up automatically.

**Categories as grouped in the palette UI:**

- **Scene essentials** — spawn, goal
- **Geometry** — static platforms, moving platforms
- **Flow** — boost pads, flow volumes, fans, pulse beacons, teleporters, bumpers
- **Items** — pickups (flow cores), checkpoints, time-travel clocks
- **Power-ups** — super jump, gyrocopter, super speed, mega marble
- **Hazards** — hazard volumes, trapdoors
- **Prefabs** — the authored bundles from `src/shared/prefabs.ts`, shown by bundle name. Placing a prefab drops every object in the bundle as a single `PlacePrefabCommand` so undo collapses the whole bundle.

**Placement flow.** Player picks an item, palette closes, crosshair color changes. The next left-click:

1. Raycasts from camera through the crosshair.
2. If the ray hits a scene mesh, the placement position is the hit point, offset along the hit normal by half the new object's bounding radius so the object rests on the surface instead of intersecting.
3. If the ray misses everything, the placement position is `camera.position + camera.forward * 20`, projected onto the world-y plane the camera is looking at.
4. A fresh serialized object is created via the schema's default factory, positioned, committed through the undo stack, and selected.
5. Placement stays armed for chain-placement until `Esc` or a different palette item.

**Grid snap.** `G` toggles snapping. Snap step is exposed as presets `0.25 / 0.5 / 1 / 2 / 5 / 10` near the palette button. Rotations snap to 15°. Scale does not snap. Matches the external editor's current defaults.

**Duplicate (`Ctrl+D`)** copies the selected object or prefab bundle, places the copy at a small offset, selects it, and pushes a `DuplicateCommand`.

**Delete.** Removes the selected object or prefab and pushes a `DeleteCommand`. The revert restores the object with all properties intact at its original index in the serialized level's collection arrays — order-preserving, which matters for object families that reference each other by id (teleporter pairs, checkpoint sequence).

**Inspector rendering.** Every object has an existing inspector descriptor in `objectSchema.ts` with labeled fields. Forge renders those descriptors to a DOM overlay on the right side of the screen. Numeric fields support drag-scrub and typed-input. Enum fields are dropdowns. Vec3 fields are three scrubs side by side. String ids are plain text inputs with schema-driven uniqueness validation.

**Validation while editing.** A background validator runs `validateSerializedLevelDefinition` every time the undo stack changes. Errors surface as a small warning pill near the crosshair (`Missing spawn`, `Two teleporters sharing pair-id "a"`, etc.). Warnings are advisory during editing — the player can save and play with warnings active — but Save to Library prompts for confirmation if schema-invalid, and the library hub's Play button is disabled until a level parses.

### 5. Library, persistence, undo stack

**Library store.** `src/forge/library.ts` owns the "My Levels" store. It lives in `localStorage` under a versioned prefix `got-motion-forge-library-v1:<entryId>` with a separate index key `got-motion-forge-library-v1:index` holding the ordered list of entry ids plus lightweight metadata (name, author, createdAt, updatedAt, thumbnail data-URL, playtime best, in-progress flag, schema version). The index loads once at hub load; each entry's full level JSON is loaded lazily when opened. The hub stays snappy even at hundreds of entries.

**Entry data model:**

```ts
interface ForgeLibraryEntry {
  id: string;                         // uuid
  name: string;                       // player-supplied
  author: string;                     // from local profile setting, editable
  createdAtMs: number;
  updatedAtMs: number;
  thumbnailDataUrl: string | null;    // 320x180 png
  status: "in-progress" | "finished";
  playtimeBestMs: number | null;      // best clear in Forge's play mode
  schemaVersion: number;
  level: SerializedLevelDefinition;   // loaded lazily
}
```

**Thumbnails.** On save, the renderer grabs a frame from the flycam camera, downsizes to 320x180 via an offscreen canvas, and stores as a data URL. Cheap, no server, and the library gets a real level-select feel.

**Save flows.**
- `Ctrl+S` — saves into the currently-open entry (updates `updatedAtMs` + thumbnail). If the session has no open entry (e.g. `New Level` from the hub), prompts for a name and creates a new entry.
- `Ctrl+Shift+S` — prompts for a name and creates a second entry.
- Hub `Save As…` — same as `Ctrl+Shift+S`.
- `Delete` on a hub entry — confirmation prompt, then removes. Undoable via a 5-second `Restore` toast.

**Autosave.** Same pattern as the external editor: a separate `got-motion-forge-autosave-v1:<sessionKey>` key, written 1.4 seconds after the last edit command, surviving reloads. If Forge opens and finds an autosave newer than the last manual save, it offers `Restore Autosave / Discard` before loading anything. Per-session; doesn't polish over the library.

**Import / export.** The hub has `Import File` and each entry has a `Download` action. Import reads `.level.json` via the File System Access API (or a hidden `<input type="file">` fallback), validates the schema, creates a new library entry. Export writes the current level to a `.level.json` download. Closes the cross-machine-transfer loop and sets up the future community tab (which becomes "upload one of these entries" later).

**Hub screen.** A new `src/forge/ui/hub.ts` module renders the landing page. Three top-level actions:

- `New Level` — opens a template picker: `Blank`, `Arena` (flat 40x40 floor plane with spawn and goal), `Tower` (vertical cylinder with spawn at base and goal at top), and `Copy from campaign` (clone any built-in route via the existing `serializedLevelLibrary` registry). Selecting a template creates an unsaved in-memory level and drops into Forge.
- `Load Level` — the "My Levels" list with thumbnails, names, timestamps, status flags, and per-entry actions (`Open`, `Play`, `Download`, `Rename`, `Delete`).
- `Import File` — file picker → validate → new library entry → drop into Forge.

**Undo/redo stack.** A command-pattern stack in `src/forge/commands.ts`. Every mutation — place, delete, move, rotate, scale, set-property, duplicate, place-prefab — is a command object with `apply(session)` and `revert(session)` that mutate the current `SerializedLevelDefinition`. Stack cap 50; older entries drop. After apply/revert, the session emits `level-changed`, `createWorldVisuals.syncLevel` reconciles meshes and bodies, autosave rearms, validator re-runs.

Transform-gizmo drags and inspector scrubs commit one composite command at drag-end / input-commit. Prefab placement commits one composite command so undo collapses the bundle.

**Schema consistency.** Everything in the library uses `SerializedLevelDefinition`. Forge never invents a new on-disk format. Any Forge level can be exported to `.level.json`, dropped into `src/game/content/serialized/levels/`, committed, and shipped as a built-in campaign route. Any existing built-in level can be loaded into Forge as a template via the `Copy from campaign` flow with one registry call.

### 6. Validation, safety, edge cases

**Two validity tiers.**
- **Schema-valid** — parses through `validateSerializedLevelDefinition`. Catches malformed objects, missing required fields, invalid enums, duplicate ids where uniqueness is required, teleporter pair mismatches. Background validator runs after every undo-stack mutation.
- **Playable** — schema-valid plus a spawn, a goal, and at least one pickup of any required class. Gates the hub's `Play` button.

The player can always edit and play schema-broken levels in-session. Warnings are advisory during authoring so a player mid-thought isn't blocked from `Tab`-testing a half-built section. The only gates are: Save to Library prompts for confirmation on schema-invalid, and the hub's `Play` button is disabled until a level is at least schema-valid. The player can still Open an invalid entry in Forge to fix it.

**Spawn/goal behavior.** No spawn → `R` is a no-op with HUD warning `No spawn placed`, play still runs with the marble wherever it is. No goal → completing a run isn't possible, play still runs, timer ticks, pickups collect. Multiple spawns or goals — schema forbids; validator surfaces conflict immediately after the second one is placed.

**Marble under deleted object.** `syncLevel` removes the physics body; the marble is briefly in open air; Rapier's next step applies gravity. No special code.

**Time-based objects during build.** Moving platforms, trapdoor cycles, pulse beacons, fans, teleporter cooldowns all freeze their simulation clocks in build mode. Visuals render at the frozen pose. Schema stores phase/cadence values, not live state, so spatial moves don't corrupt rhythm. Play resumes the clocks from the frozen point.

**Teleporter pair integrity.** Deleting one half of a pair leaves the other with a dangling `pairId`. Validator flags it; player can delete the orphan or place a new matching half. In play mode, an orphaned teleporter is a no-op — contact does nothing, no crash.

**Undo + autosave + library + I/O interactions.**
- Undo stack is in-memory only. Does not survive a page reload. Autosave captures current state, not history — a reload brings back the state, not the ability to undo past it.
- Save to library does not clear history.
- Switching library entries clears the undo stack.

**Unsaved-changes guard.** Any action that would destroy the current session — opening a different library entry, `Return to Main Menu` (`M`), closing the tab (`beforeunload`) — prompts if there are unsaved edits relative to the last library save, with `Save / Discard / Cancel`.

**Performance ceilings.** Existing campaign routes run ~100 rendered objects at 60fps. Forge levels may go bigger. A soft warning at 300 placed objects (`Complexity: heavy`) and a stronger warning at 600 (`Complexity: extreme — framerate may drop`) appear in the HUD. No hard cap — players get to trade frames for ambition. Thumbnails and autosave keep working at any count.

**Exit and re-entry.** Exiting Forge tears down the session, the flycam, palette, inspector, undo stack, and in-session marble transform. Library persists. Re-entering creates a fresh session via `New Level` (with template choice) or by opening a library entry. Autosave recovery runs at entry time.

**Campaign isolation.** Forge sessions never write to campaign progression. Finishing a level in Forge's play mode shows a light `Cleared in 0:42.18` pill and updates `playtimeBestMs` on the library entry. No medal awards, no route unlocks, no ghost persistence, no skin unlocks. Forge is a distinct progression surface.

### 7. Code organization, reuse, and testing

**New files:**

```
src/forge/
  createForgeSession.ts   // top-level session factory: owns level, undo stack,
                          //   subState, flycam, marble handle, palette state
  flycam.ts               // pointer-locked free camera
  placement.ts            // crosshair raycast + armed placement intent
  commands.ts             // command objects + stack
  library.ts              // localStorage-backed named entries + thumbnails
  autosave.ts             // rolling session autosave
  validation.ts           // thin wrapper classifying "schema" vs "playable"
  ui/
    hub.ts                // "My Levels" landing screen + templates
    palette.ts            // object palette overlay
    inspector.ts          // right-side property editor
    hud.ts                // build/play indicator, warnings, timer, crosshair,
                          //   complexity meter
  style.css
```

**Shared files.** The following move from `src/editor/` to `src/shared/` so both Forge and the external editor import from the same place:

- `objectSchema.ts` — inspector descriptors and default factories
- `prefabs.ts` — authored prefab bundles
- `transformGizmo.ts` — extracted from `createPreviewScene.ts`'s `TransformControls` wrapper

The external editor updates its imports to `src/shared/...`; its behavior is otherwise untouched.

**Files mutated in existing game runtime:**

- `src/render/objects/createWorldVisuals.ts` — new `syncLevel(nextLevel)` method performing a diff against the currently-rendered level and adding/removing/updating meshes and physics bodies. Campaign play keeps its existing one-shot bootstrap; Forge uses both. This is the only invasive change to existing game code.
- `src/game/createGame.ts` — new `"forge"` top-level mode alongside `"title"`/`"playing"`/`"results"`. Entering creates a `ForgeSession`; exiting tears it down. Existing mode handlers untouched.
- `src/ui/createCampaignOverlay.ts` — adds `Forge` destination to the main-menu navigation rail. Small addition.

**Files left alone:** everything in `src/physics/`, `src/audio/`, `src/game/simulation/`, `src/game/input/`, `src/render/app/`, and the external `src/editor/main.ts` except for the shared-import path updates. Campaign progression, skin unlocks, ghost racing, leaderboards — untouched.

**Testing strategy.** Reuse the existing deterministic `window.render_game_to_text` + `window.advanceTime` harness.

- `render_game_to_text` gains a `forge` field when in Forge mode: `subState` (`"build" | "play"`), flycam position/yaw/pitch, selected object id, palette open state, inspector open state, undo/redo depth, validator warnings, library entry id + name, complexity count, autosave timestamp.
- **Harness script A — core loop:** enter Forge from main menu → pick `Arena` template → place a platform → place a pickup → place a goal → `Tab` to play → `W` to drive into the pickup → verify pickup collected → `Tab` to build → `Ctrl+Z` to undo the pickup → `Tab` to play → verify pickup gone → `Ctrl+S` to save → `M` to exit → re-enter from hub → verify entry is listed with thumbnail and the platform is still there.
- **Harness script B — I/O:** import file, export file, autosave recovery (write an autosave key and re-enter Forge), delete entry, rename entry.
- **Harness script C — stress:** place and delete 200 objects in a tight loop, check no Rapier bodies leak and no meshes are orphaned.
- **Command round-trip tests** for `commands.ts`: every command type round-trips apply/revert with no state drift, and the stack cap evicts oldest entries correctly.

Each implementation-plan step closes with a deterministic `render_game_to_text`-based check written to `output/forge-<step>/summary.json` plus a screenshot — the same pattern every existing entry in `docs/DEVLOG.md` uses.

**Shipping order inside the implementation plan.** Every step leaves the game in a runnable state:

1. Shared refactor — move `objectSchema.ts` + `prefabs.ts` to `src/shared/`, extract `transformGizmo.ts`. Game and external editor both still work.
2. `createWorldVisuals.syncLevel` added and tested via the existing campaign path plus a new diff test.
3. `ForgeSession` skeleton — enter/exit Forge, blank level, flycam, no palette, no save.
4. Placement + palette + inspector + undo.
5. Build↔play toggle + marble suspend/resume.
6. Library + hub + templates + thumbnails + save/load.
7. Autosave + import/export + validator warnings + unsaved-changes guard.
8. Complexity meter, HUD polish, final verification.

Each step is independently landable with its own verification capture.

## Non-goals for this spec

- **Community hosting** (uploading levels to a shared backend so other players can browse and play them). Separate future spec.
- **Multiplayer lobbies with custom levels** (networked marble play on Forge creations). Separate future spec, with its own netcode design.
- **Moderation / reporting / curation tooling** — tied to community hosting, not this spec.
- **Mobile or gamepad input.** Forge ships with keyboard + mouse first. Gamepad support can come later.
- **Recording and replaying build actions** as a tutorial format.
- **Multi-author collaborative editing.** Single-player authoring only.
- **Per-object scripting / visual programming.** Object behavior is whatever the existing object families provide.
