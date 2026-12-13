# Got Motion Architecture

This folder is split by runtime responsibility so gameplay systems can evolve without coupling render and UI code.

## Core Runtime

- `game/createGame.ts` orchestrates mode transitions, simulation stepping, input processing, and cross-system coordination.
- `game/simulation/` holds persistence and pure state builders:
  - `campaign.ts` medal + progression persistence.
  - `ghosts.ts` ghost recording/playback persistence.
  - `skins.ts` sphere skin unlock/equip progression.
  - `viewState.ts` pure overlay view-model builder.
  - `types.ts` shared HUD/overlay state contracts.
- `game/content/level.ts` defines authored campaign data and route object placement.
- `game/content/serialized/` holds the JSON-backed level pipeline:
  - `schema.ts` validates and converts serialized `.level.json` files into runtime `LevelDefinition` objects.
  - `registry.ts` auto-loads JSON routes in `game/content/serialized/levels/`.
  - `draft.ts` stores editor drafts in localStorage and exposes the draft-preview query flow used by the external editor.

## Physics + World

- `physics/createPhysicsWorld.ts` owns Rapier world setup, player body behavior, and grounding checks.
- `render/objects/createWorldVisuals.ts` maps simulation state to world-space visuals and animated object feedback.

## App Rendering

- `render/app/` contains app-level rendering infrastructure:
  - `createScene.ts` atmosphere and global scene setup.
  - `createRenderer.ts` WebGL renderer + resize handling.
  - `createCameraRig.ts` camera follow + look controls.
  - `disposeScene.ts` scene cleanup.

## UI Layer

- `ui/createHud.ts` renders and updates in-run HUD surfaces.
- `ui/createCampaignOverlay.ts` renders tabbed menu/garage/settings/result overlays.

## External Tools

- `editor.html` is the standalone level editor entrypoint served by Vite alongside the main game.
- `editor/` contains the developer-only authoring app:
  - `main.ts` manages editor UI state, validation, direct file open/save when available, export, and playtest launch.
  - `createPreviewScene.ts` renders a live Three.js preview of the serialized level, including transform handles, snapping, and framing tools.

## Shared Authoring Code

- `shared/` is used by both the standalone editor and in-game Forge:
  - `objectSchema.ts` defines inspector metadata and default object factories.
  - `prefabs.ts` defines reusable authored layout bundles for fast route blockout.
  - `transformGizmo.ts` provides the move/rotate/scale handles.

## Forge (In-Game Editor)

- `forge/createForgeSession.ts` runs a Forge session: fly-cam build mode, live play mode, and the bridge between them.
- `forge/commands.ts` and `forge/history.ts` implement the undoable command stack and the history scrubber.
- `forge/placement.ts` and `forge/ghostPreview.ts` handle palette-armed placement with a ghost preview.
- `forge/tools/` holds the measure tool and align/distribute actions.
- `forge/library.ts`, `forge/autosave.ts`, and `forge/prefabs/userLibrary.ts` persist levels, autosaves, and user prefabs in localStorage.
- `forge/validation.ts` checks levels for playability before play-testing or publishing.
- `forge/ui/` contains the hub, palette, inspector, HUD, tutorial, and history panel.

## Community

- `community/` is the optional Supabase-backed level sharing layer (auth, browsing, publishing, quotas).
- When `VITE_SUPABASE_URL` / `VITE_SUPABASE_ANON_KEY` are not set, the Community tab shows an offline banner and the rest of the game is unaffected.
- The database schema and row-level security policies live in `supabase/migrations/`.

## Input

- `game/input/createInput.ts` maps keyboard, mouse, and gamepad input into a single per-frame input state.
- `game/input/createHaptics.ts` drives gamepad rumble.

## Audio

- `audio/createArcadeAudio.ts` synthesizes gameplay cues and manages runtime audio state.
