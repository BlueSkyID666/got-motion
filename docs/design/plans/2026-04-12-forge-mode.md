# Forge Mode Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ship an in-game Forge authoring mode with a flycam build ↔ live play toggle, a localStorage-backed "My Levels" library with thumbnails, and file import/export, matching `docs/design/specs/2026-04-12-forge-mode-design.md`.

**Architecture:** Forge is a new runtime mode inside `index.html`'s existing Three.js + Rapier game app — not a second entrypoint. A new `src/forge/` folder owns all Forge-specific logic. Object families, inspector descriptors, and prefabs move from `src/editor/` to `src/shared/` so the external editor and Forge both import from one place. `createWorldVisuals.ts` gains a `syncLevel(nextLevel)` diff method so edit mutations reconcile the real game's render + physics state. Everything else in `src/game/`, `src/render/`, `src/physics/`, `src/ui/`, `src/audio/` stays untouched.

**Tech Stack:** TypeScript, Three.js, Rapier3D (compat), Vite, browser `localStorage`, File System Access API with `<input type="file">` fallback. No test runner — verification uses `npm run build` plus deterministic browser-harness scripts that drive the existing `window.render_game_to_text` + `window.advanceTime` hooks.

**Verification conventions.** The project has no test runner. Each task closes with:
1. `npm run build` passes (TypeScript + Vite).
2. Where behavior is runtime-observable, a small harness script in `output/forge-<task>-verify/playtest.mjs` (directory is `.gitignore`d) that boots the game in Playwright, drives input, and asserts on `window.render_game_to_text()` output plus a screenshot.
3. A manual browser smoke: `npm run game`, click through the flow, confirm expected state.

The harness scripts live outside the repo (gitignored) but the plan tells you exactly what to write and what to assert. Any pure-logic module (`commands.ts`, `library.ts` index serialization, `validation.ts`) is exercised through a temporary `window.forge_debug_*` test hook that runs inline assertions at app bootstrap — this lets us get unit-test-shaped coverage without adding a test runner.

---

## Task list

1. Shared refactor — move `objectSchema.ts` and `prefabs.ts` to `src/shared/`
2. Shared refactor — extract `src/shared/transformGizmo.ts` from `createPreviewScene.ts`
3. Gizmo hotkey migration — `W/E/R` → `1/2/3` in external editor
4. `createWorldVisuals.syncLevel` — add diff/sync method
5. New `"forge"` top-level mode in `createGame.ts` + main-menu Forge destination (stub)
6. `ForgeSession` factory + `ForgeFlycam` with pointer lock
7. Command stack + undo/redo engine
8. Placement controller + palette overlay + crosshair picking
9. Inspector panel (right side DOM overlay driven by `objectSchema.ts`)
10. Build↔play toggle + marble suspend/resume + `R` reset-run
11. Library store — localStorage index + entries + thumbnails
12. Forge hub landing screen (My Levels list + action buttons)
13. Templates — Blank, Arena, Tower, Copy from campaign
14. Autosave — rolling session snapshot with recovery prompt
15. File import/export — `.level.json` download + upload
16. Validation warnings + save/play gates
17. Unsaved-changes guard (beforeunload + navigation prompts)
18. Complexity meter + final HUD polish
19. End-to-end verification harness + docs/DEVLOG.md entry

Each task ends with a commit. Tasks are dependency-ordered so every commit leaves `main` in a runnable state.

---

## Task 1: Move `objectSchema.ts` and `prefabs.ts` to `src/shared/`

**Why first:** Both the external editor and Forge need to import the same object descriptors. Doing the move before any Forge code exists keeps diffs small and avoids the churn of re-pointing imports later. Leaves the external editor fully functional.

**Files:**
- Create: `src/shared/objectSchema.ts` (move from `src/editor/objectSchema.ts`)
- Create: `src/shared/prefabs.ts` (move from `src/editor/prefabs.ts`)
- Modify: `src/editor/main.ts` — update two import paths
- Modify: `src/editor/createPreviewScene.ts` — update one import path
- Delete: `src/editor/objectSchema.ts`, `src/editor/prefabs.ts`

- [ ] **Step 1.1: Create `src/shared/` directory**

```bash
mkdir -p src/shared
```

- [ ] **Step 1.2: Move `objectSchema.ts`**

```bash
git mv src/editor/objectSchema.ts src/shared/objectSchema.ts
```

- [ ] **Step 1.3: Move `prefabs.ts`**

```bash
git mv src/editor/prefabs.ts src/shared/prefabs.ts
```

- [ ] **Step 1.4: Update the self-reference inside `prefabs.ts`**

File: `src/shared/prefabs.ts:3`

Before:
```ts
import type { CollectionKey } from "./objectSchema";
```

After (no change — still local):
```ts
import type { CollectionKey } from "./objectSchema";
```

(Both files moved together so the relative import still resolves; no edit needed.)

- [ ] **Step 1.5: Update `src/editor/main.ts` imports**

File: `src/editor/main.ts` lines 4–21 region.

Find:
```ts
import {
  createPreviewScene,
  type PreviewTransformPayload,
} from "./createPreviewScene";
import {
  collectionOrder,
  collectionSchemas,
  createCollectionEntry,
  getCollectionEntries,
  getCollectionItemTitle,
  getRootFieldDescriptors,
  rootSelectionLabels,
  type CollectionKey,
  type EditorFieldDescriptor,
  type RootSelectionKey,
  type TransformMode,
} from "./objectSchema";
import { editorPrefabs } from "./prefabs";
```

Replace with:
```ts
import {
  createPreviewScene,
  type PreviewTransformPayload,
} from "./createPreviewScene";
import {
  collectionOrder,
  collectionSchemas,
  createCollectionEntry,
  getCollectionEntries,
  getCollectionItemTitle,
  getRootFieldDescriptors,
  rootSelectionLabels,
  type CollectionKey,
  type EditorFieldDescriptor,
  type RootSelectionKey,
  type TransformMode,
} from "../shared/objectSchema";
import { editorPrefabs } from "../shared/prefabs";
```

- [ ] **Step 1.6: Update `src/editor/createPreviewScene.ts` imports**

File: `src/editor/createPreviewScene.ts:5`

Find:
```ts
import type { CollectionKey, TransformMode } from "./objectSchema";
```

Replace with:
```ts
import type { CollectionKey, TransformMode } from "../shared/objectSchema";
```

- [ ] **Step 1.7: Verify nothing else imports the old paths**

Run: `grep -rn "editor/objectSchema\|editor/prefabs\|\./objectSchema\|\./prefabs" src/`
Expected: only matches inside `src/shared/prefabs.ts` (its self-reference to `./objectSchema`) — nothing referring to `src/editor/objectSchema.ts` or `src/editor/prefabs.ts`.

- [ ] **Step 1.8: Build**

Run: `npm run build`
Expected: passes with no TypeScript errors.

- [ ] **Step 1.9: Smoke the external editor**

Run: `npm run editor`
Open `http://127.0.0.1:5173/editor.html`, confirm the editor loads, the built-in level select populates, and a platform can be moved without errors in the console.

- [ ] **Step 1.10: Commit**

```bash
git add src/shared/ src/editor/main.ts src/editor/createPreviewScene.ts
git commit -m "refactor: move objectSchema and prefabs to src/shared/ for forge reuse"
```

---

## Task 2: Extract `transformGizmo.ts` from `createPreviewScene.ts`

**Why:** The external editor's `createPreviewScene.ts` internally wires up three.js `TransformControls`. Forge needs the same wrapper. Extracting it into `src/shared/transformGizmo.ts` lets both tools import one implementation.

**Files:**
- Read: `src/editor/createPreviewScene.ts` — identify the `TransformControls` setup block
- Create: `src/shared/transformGizmo.ts`
- Modify: `src/editor/createPreviewScene.ts` — import from the new shared module

- [ ] **Step 2.1: Locate the gizmo block**

Run: `grep -n "TransformControls\|transformControls\|transform-controls" src/editor/createPreviewScene.ts`

Note the line ranges where the wrapper is defined and where it's constructed. Expected: one import from `three/addons/controls/TransformControls.js`, one instance created inside `createPreviewScene`, and event listeners for `dragging-changed` and `objectChange`.

- [ ] **Step 2.2: Create `src/shared/transformGizmo.ts`**

```ts
import { Object3D, PerspectiveCamera } from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type { TransformMode } from "./objectSchema";

export interface TransformGizmoHandle {
  controls: TransformControls;
  setMode(mode: TransformMode): void;
  attach(target: Object3D | null): void;
  setSnap(step: number | null): void;
  setRotationSnap(radians: number | null): void;
  dispose(): void;
}

export interface TransformGizmoEvents {
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onChange?: () => void;
}

export function createTransformGizmo(
  camera: PerspectiveCamera,
  domElement: HTMLElement,
  events: TransformGizmoEvents = {},
): TransformGizmoHandle {
  const controls = new TransformControls(camera, domElement);
  controls.setMode("translate");
  controls.setSize(0.8);

  let dragging = false;

  controls.addEventListener("dragging-changed", (event) => {
    const nowDragging = Boolean((event as { value?: unknown }).value);
    if (nowDragging && !dragging) {
      dragging = true;
      events.onDragStart?.();
    } else if (!nowDragging && dragging) {
      dragging = false;
      events.onDragEnd?.();
    }
  });

  controls.addEventListener("objectChange", () => {
    events.onChange?.();
  });

  return {
    controls,
    setMode(mode) {
      controls.setMode(mode);
    },
    attach(target) {
      if (target) {
        controls.attach(target);
      } else {
        controls.detach();
      }
    },
    setSnap(step) {
      controls.setTranslationSnap(step);
    },
    setRotationSnap(radians) {
      controls.setRotationSnap(radians);
    },
    dispose() {
      controls.detach();
      controls.dispose();
    },
  };
}
```

- [ ] **Step 2.3: Replace the inline gizmo setup in `createPreviewScene.ts`**

In `src/editor/createPreviewScene.ts`, delete the existing inline `TransformControls` construction and event wiring, and replace it with a call to `createTransformGizmo(...)`. Preserve the existing behavior — the external editor's drag-start, drag-end, change-event, and mode-switch semantics must be unchanged.

Add this import near the top of the file:
```ts
import { createTransformGizmo } from "../shared/transformGizmo";
```

In the scene factory, replace the old gizmo construction with:
```ts
const gizmo = createTransformGizmo(camera, renderer.domElement, {
  onDragStart: () => {
    orbit.enabled = false;
  },
  onDragEnd: () => {
    orbit.enabled = true;
    emitTransformChange();
  },
  onChange: () => {
    emitTransformChange();
  },
});
scene.add(gizmo.controls as unknown as Object3D);
```

Replace existing direct `transformControls.setMode(...)` calls with `gizmo.setMode(...)`, `transformControls.attach(...)` with `gizmo.attach(...)`, and so on. Use the handle's `setSnap` / `setRotationSnap` for snap toggles.

The exact in-file edit depends on the current `createPreviewScene.ts` structure. Preserve every previously-observable behavior of the external editor (mode switching with buttons, snap toggle, orbit disabling during drag, change events rebuilding the inspector).

- [ ] **Step 2.4: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 2.5: Smoke the external editor**

Run: `npm run editor`
Click on a platform, confirm the gizmo appears, drag to move it, confirm orbit is disabled during drag and the inspector updates when the drag ends. Confirm rotate/scale mode buttons still switch modes.

- [ ] **Step 2.6: Commit**

```bash
git add src/shared/transformGizmo.ts src/editor/createPreviewScene.ts
git commit -m "refactor: extract shared transformGizmo for forge reuse"
```

---

## Task 3: Migrate external editor gizmo hotkeys from `W/E/R` to `1/2/3`

**Why:** The design spec requires gizmo mode hotkeys to not collide with Forge's `WASD` flycam movement or the `R` reset-run hotkey. Moving the external editor to the same `1/2/3` convention keeps both tools consistent and frees the letter keys for Forge.

**Files:**
- Modify: `src/editor/main.ts` — change the keydown handler and any on-screen hint text
- Modify: `src/editor/createPreviewScene.ts` — if it owns the hotkey listener instead, change there
- Modify: `src/editor/style.css` — if button chips display "W", "E", "R" labels, update them

- [ ] **Step 3.1: Find the existing hotkey handler**

Run: `grep -n "KeyW\|KeyE\|KeyR\|transformMode" src/editor/main.ts src/editor/createPreviewScene.ts`

Note which file owns the keydown listener for `W/E/R` → transform mode.

- [ ] **Step 3.2: Remap hotkeys**

In whichever file owns the handler, replace the three hotkey branches. Example pattern if the branch uses `event.code`:

Before:
```ts
if (event.code === "KeyW") setTransformMode("translate");
else if (event.code === "KeyE") setTransformMode("rotate");
else if (event.code === "KeyR") setTransformMode("scale");
```

After:
```ts
if (event.code === "Digit1") setTransformMode("translate");
else if (event.code === "Digit2") setTransformMode("rotate");
else if (event.code === "Digit3") setTransformMode("scale");
```

(If the existing handler uses `event.key`, use `"1"`, `"2"`, `"3"` instead of `Digit1/2/3`.)

- [ ] **Step 3.3: Update hint text in the editor shell**

In `src/editor/main.ts`, find the `editor-stage__hint` block that documents `W/E/R` and change it:

Find:
```html
Shortcuts: <code>W/E/R</code> switch transform mode, <code>F</code> frames selection,
```

Replace with:
```html
Shortcuts: <code>1/2/3</code> switch transform mode, <code>F</code> frames selection,
```

- [ ] **Step 3.4: Update button labels if any reference W/E/R**

Run: `grep -n "W/E/R\|(W)\|(E)\|(R)" src/editor/main.ts src/editor/style.css`

If any hit, update to `1/2/3` (or remove parenthetical hotkey labels from button text).

- [ ] **Step 3.5: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 3.6: Smoke the external editor**

Run: `npm run editor`
Select an object, press `1` → gizmo shows translate arrows. Press `2` → rotate rings. Press `3` → scale boxes. Press `W` → no mode change (the key is now free).

- [ ] **Step 3.7: Commit**

```bash
git add src/editor/main.ts src/editor/createPreviewScene.ts src/editor/style.css
git commit -m "refactor: move editor gizmo hotkeys to 1/2/3 for forge compatibility"
```

---

## Task 4: Add `syncLevel` to `createWorldVisuals`

**Why:** Forge needs to mutate the live level during edit (add/remove/transform objects) and have the render + physics state reconcile without tearing down the scene. The current `createWorldVisuals(level)` creates everything up-front for a static run. This task adds a diff-driven `syncLevel(nextLevel)` method that the existing campaign path does not have to use.

**Files:**
- Modify: `src/render/objects/createWorldVisuals.ts`

- [ ] **Step 4.1: Read the current visuals factory**

Run: `sed -n '1,80p' src/render/objects/createWorldVisuals.ts`

Note how the factory currently builds object pools: likely a series of functions that iterate the level's collection arrays (`platforms`, `movingPlatforms`, `pickups`, etc.) and push meshes + physics bodies into parallel maps keyed by object id. Confirm every object family has an id field in the serialized schema.

- [ ] **Step 4.2: Sketch the sync method signature**

At the bottom of the `createWorldVisuals` factory (where it returns its public handle), decide what the handle currently exposes. Typical shape:

```ts
interface WorldVisualsHandle {
  update(simState: SimulationState, deltaSeconds: number): void;
  dispose(): void;
  // ... other per-frame hooks
}
```

This task adds one new method:
```ts
syncLevel(nextLevel: LevelDefinition): void;
```

- [ ] **Step 4.3: Implement `syncLevel` as a per-collection diff**

Inside the factory, add an internal `currentLevel: LevelDefinition` variable initialized to the constructor's `level` argument, and implement:

```ts
function syncLevel(nextLevel: LevelDefinition): void {
  diffCollection("platforms", currentLevel.platforms, nextLevel.platforms, {
    create: createPlatformVisual,
    update: updatePlatformVisual,
    remove: removePlatformVisual,
  });
  diffCollection("movingPlatforms", currentLevel.movingPlatforms, nextLevel.movingPlatforms, {
    create: createMovingPlatformVisual,
    update: updateMovingPlatformVisual,
    remove: removeMovingPlatformVisual,
  });
  // ... one diffCollection call per object family in the level schema
  currentLevel = nextLevel;
}

interface DiffHandlers<T> {
  create: (item: T) => void;
  update: (previous: T, next: T) => void;
  remove: (previous: T) => void;
}

function diffCollection<T extends { id: string }>(
  _label: string,
  previous: readonly T[],
  next: readonly T[],
  handlers: DiffHandlers<T>,
): void {
  const previousById = new Map(previous.map((item) => [item.id, item]));
  const nextById = new Map(next.map((item) => [item.id, item]));

  for (const [id, prev] of previousById) {
    if (!nextById.has(id)) {
      handlers.remove(prev);
    }
  }

  for (const [id, nextItem] of nextById) {
    const prev = previousById.get(id);
    if (!prev) {
      handlers.create(nextItem);
    } else if (prev !== nextItem) {
      handlers.update(prev, nextItem);
    }
  }
}
```

The create/update/remove helpers for each object family already exist in some form — the current factory creates them during bootstrap. Refactor those inline creations into named functions that `syncLevel` can call too. Reuse as much of the existing bootstrap code as possible — this task is about exposing the same per-object creation as a reusable hook, not rewriting visuals.

- [ ] **Step 4.4: Handle physics bodies in the diff**

Every visual in the world has an associated Rapier rigid body and/or collider. The existing factory currently creates bodies up-front and stores them alongside meshes. The `remove` handler for each object family must remove the rigid body from the Rapier world via `rapierWorld.removeRigidBody(body)` and dispose the Three.js mesh via the existing disposal helpers. The `create` handler must add new bodies the same way the bootstrap path does.

The `update` handler needs to handle the common mutation cases:
- Position change → `body.setTranslation(newPos, true)` and mesh `position.copy(newPos)`
- Rotation change → `body.setRotation(newRot, true)` and mesh `quaternion.copy(newRot)`
- Scale change → recreate the collider shape (Rapier does not support in-place collider resize)
- Numeric property change (boost strength, lifetime, etc.) → write through to the existing runtime state object
- Type-specific complex changes → fall back to `remove` + `create` of the same id

For this task, implement position/rotation/scale + the numeric properties the existing campaign code already mutates at runtime. Complex shape swaps inside a single id can be handled via remove+create.

- [ ] **Step 4.5: Expose `syncLevel` from the factory's return value**

Find the existing return statement of `createWorldVisuals` and add `syncLevel` alongside the existing methods:

```ts
return {
  // ... existing methods (update, dispose, etc.)
  syncLevel,
};
```

- [ ] **Step 4.6: Add a TypeScript type export for the handle**

At the top of the file, export the handle type so other modules can import it:

```ts
export type WorldVisualsHandle = ReturnType<typeof createWorldVisuals>;
```

- [ ] **Step 4.7: Build**

Run: `npm run build`
Expected: passes. The existing campaign code path does not call `syncLevel`, so nothing breaks.

- [ ] **Step 4.8: Smoke the campaign**

Run: `npm run game`
Play a campaign route end-to-end (launch Neon Ascent, drive to the first pickup). Confirm the campaign still runs correctly and nothing visual is broken by the refactor of bootstrap code into named create-helpers.

- [ ] **Step 4.9: Expose a debug hook for `syncLevel` testing**

In `src/game/createGame.ts`, add a temporary debug hook near the existing `window.debug_*` bindings (around line 3495):

```ts
window.debug_forge_sync_test = () => {
  if (!currentRuntime || disposed) return null;
  const before = Array.from(currentRuntime.level.platforms).length;
  // Clone the level and remove one platform
  const trimmed: LevelDefinition = {
    ...currentRuntime.level,
    platforms: currentRuntime.level.platforms.slice(1),
  };
  currentRuntime.worldVisuals.syncLevel(trimmed);
  currentRuntime.level = trimmed;
  return { before, after: trimmed.platforms.length };
};
```

(Replace `worldVisuals` / `level` / `currentRuntime` with whatever the current runtime structure actually calls them — inspect the file before editing.)

Also declare the new hook on the global `Window` type at the top of the file, matching the pattern used for `render_game_to_text`.

- [ ] **Step 4.10: Verify the diff by calling the debug hook in the browser console**

Run: `npm run game`, launch any level, open the browser devtools console, run `window.debug_forge_sync_test()`. Expected: the return value shows `before` one larger than `after`, and visually one platform disappears from the scene. No console errors. The removed platform's physics body is gone — drive the marble through where it used to be, expecting to fall.

- [ ] **Step 4.11: Remove the debug hook**

Delete the `window.debug_forge_sync_test` block. We'll verify `syncLevel` via Forge itself in Task 8 onward.

- [ ] **Step 4.12: Commit**

```bash
git add src/render/objects/createWorldVisuals.ts
git commit -m "feat: add createWorldVisuals.syncLevel diff for forge edit mutations"
```

---

## Task 5: New `"forge"` top-level mode + main-menu Forge destination (stub)

**Why:** Before any Forge-specific code exists, the game needs an entry point. This task adds a `Forge` button to the main menu and a `"forge"` mode handler in `createGame.ts` that does nothing but render a placeholder overlay and let the player press `M` to return to the main menu. Every subsequent task fills in what Forge does once inside.

**Files:**
- Modify: `src/game/createGame.ts` — add `"forge"` mode to the state machine
- Modify: `src/game/simulation/types.ts` — extend the mode union if it's typed there
- Modify: `src/ui/createCampaignOverlay.ts` — add the `Forge` nav entry
- Modify: `src/game/simulation/viewState.ts` — may need a new view case for Forge (if the overlay is view-state driven)

- [ ] **Step 5.1: Find the top-level mode union**

Run: `grep -n "mode:\|Mode =\|\"title\"\|\"playing\"" src/game/simulation/types.ts src/game/createGame.ts`

Identify the union type for `mode` (likely something like `"title" | "playing" | "paused" | "results"`).

- [ ] **Step 5.2: Extend the mode type**

In whichever file defines it, add `"forge"`:

Before:
```ts
export type GameMode = "title" | "playing" | "paused" | "results";
```

After:
```ts
export type GameMode = "title" | "playing" | "paused" | "results" | "forge";
```

- [ ] **Step 5.3: Add the main-menu destination**

In `src/ui/createCampaignOverlay.ts`, find the main-menu left-rail nav list. Add a `Forge` entry between `Campaign` and `Customization`. The existing nav entries are likely an array of `{ id, label, description, badge }` or similar — add one entry following the same shape:

```ts
{
  id: "forge",
  label: "Forge",
  description: "Build and playtest your own routes.",
  badge: "New",
},
```

Handle the click the same way `Campaign` handles it — dispatching an event or calling a callback that the game listens to.

- [ ] **Step 5.4: Add the Forge click handler in `createGame.ts`**

Find where `createGame.ts` listens for main-menu nav events (near the overlay's `onNavigate` or similar callback). Add a branch for `"forge"`:

```ts
case "forge": {
  enterForgeMode();
  break;
}
```

- [ ] **Step 5.5: Implement `enterForgeMode` as a stub**

Near the existing mode transition functions in `createGame.ts`, add:

```ts
function enterForgeMode(): void {
  mode = "forge";
  // Placeholder: hide the campaign overlay, show a minimal Forge placeholder
  overlayView = "routes"; // temporary; real view is defined in a later task
  setOverlayNotice("info", "Forge mode stub. Press M to return.");
  updateOverlay();
}

function exitForgeMode(): void {
  mode = "title";
  openTitleMenu();
}
```

- [ ] **Step 5.6: Wire `M` to exit Forge**

Find the existing keydown handling path in `createGame.ts` (likely `processKeyboardInput` or similar) and add:

```ts
if (mode === "forge" && event.code === "KeyM") {
  exitForgeMode();
  return;
}
```

- [ ] **Step 5.7: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 5.8: Smoke**

Run: `npm run game`
Open main menu → click `Forge` → overlay shows the `Forge mode stub. Press M to return.` notice → press `M` → returns to main menu.

- [ ] **Step 5.9: Commit**

```bash
git add src/game/createGame.ts src/game/simulation/types.ts src/ui/createCampaignOverlay.ts src/game/simulation/viewState.ts
git commit -m "feat: add forge top-level mode and main-menu entry point (stub)"
```

---

## Task 6: `ForgeSession` factory + `ForgeFlycam` with pointer lock

**Why:** This task gives Forge its own object-oriented session with a free-flying camera, without yet adding palette / placement / commands. After this task, entering Forge detaches from the marble, activates pointer lock, and lets the player WASD around an empty level. The marble is frozen at spawn but still visible.

**Files:**
- Create: `src/forge/createForgeSession.ts`
- Create: `src/forge/flycam.ts`
- Create: `src/forge/ui/hud.ts`
- Create: `src/forge/style.css`
- Modify: `src/game/createGame.ts` — replace the stub `enterForgeMode` with real session wiring
- Modify: `editor.html` or `index.html` — no, neither changes; Forge lives inside `index.html`

- [ ] **Step 6.1: Create `src/forge/flycam.ts`**

```ts
import { PerspectiveCamera, Vector3, Euler } from "three";

export interface FlycamInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  sprint: boolean;
}

export interface FlycamConfig {
  moveSpeed: number;       // world units per second
  sprintMultiplier: number;
  mouseSensitivity: number;
  maxPitch: number;        // radians, clamp away from straight up/down
}

export interface FlycamHandle {
  readonly camera: PerspectiveCamera;
  enable(): void;
  disable(): void;
  update(deltaSeconds: number, input: FlycamInput): void;
  applyMouseDelta(dxPx: number, dyPx: number): void;
  teleport(position: Vector3, yaw: number, pitch: number): void;
  dispose(): void;
}

const DEFAULT_CONFIG: FlycamConfig = {
  moveSpeed: 18,
  sprintMultiplier: 3,
  mouseSensitivity: 0.0025,
  maxPitch: Math.PI / 2 - 0.05,
};

export function createFlycam(
  camera: PerspectiveCamera,
  config: Partial<FlycamConfig> = {},
): FlycamHandle {
  const cfg = { ...DEFAULT_CONFIG, ...config };

  let yaw = 0;
  let pitch = 0;
  let enabled = false;
  const euler = new Euler(0, 0, 0, "YXZ");
  const forwardVec = new Vector3();
  const rightVec = new Vector3();
  const worldUp = new Vector3(0, 1, 0);

  function applyOrientation(): void {
    euler.set(pitch, yaw, 0, "YXZ");
    camera.quaternion.setFromEuler(euler);
  }

  function update(deltaSeconds: number, input: FlycamInput): void {
    if (!enabled) return;

    camera.getWorldDirection(forwardVec);
    rightVec.copy(forwardVec).cross(worldUp).normalize();

    const speed = cfg.moveSpeed * (input.sprint ? cfg.sprintMultiplier : 1);
    const step = speed * deltaSeconds;

    if (input.forward) camera.position.addScaledVector(forwardVec, step);
    if (input.back) camera.position.addScaledVector(forwardVec, -step);
    if (input.right) camera.position.addScaledVector(rightVec, step);
    if (input.left) camera.position.addScaledVector(rightVec, -step);
    if (input.up) camera.position.addScaledVector(worldUp, step);
    if (input.down) camera.position.addScaledVector(worldUp, -step);
  }

  function applyMouseDelta(dxPx: number, dyPx: number): void {
    if (!enabled) return;
    yaw -= dxPx * cfg.mouseSensitivity;
    pitch -= dyPx * cfg.mouseSensitivity;
    if (pitch > cfg.maxPitch) pitch = cfg.maxPitch;
    if (pitch < -cfg.maxPitch) pitch = -cfg.maxPitch;
    applyOrientation();
  }

  function teleport(position: Vector3, nextYaw: number, nextPitch: number): void {
    camera.position.copy(position);
    yaw = nextYaw;
    pitch = nextPitch;
    applyOrientation();
  }

  return {
    camera,
    enable() {
      enabled = true;
      applyOrientation();
    },
    disable() {
      enabled = false;
    },
    update,
    applyMouseDelta,
    teleport,
    dispose() {
      enabled = false;
    },
  };
}
```

- [ ] **Step 6.2: Create `src/forge/ui/hud.ts`**

Minimal HUD overlay for this task — a crosshair dot and a mode label. Later tasks expand it.

```ts
export interface ForgeHudHandle {
  setSubState(subState: "build" | "play"): void;
  setMessage(message: string | null): void;
  dispose(): void;
}

export function createForgeHud(host: HTMLElement): ForgeHudHandle {
  const root = document.createElement("div");
  root.className = "forge-hud";
  root.innerHTML = `
    <div class="forge-hud__crosshair" data-forge-crosshair></div>
    <div class="forge-hud__mode" data-forge-mode>Build</div>
    <div class="forge-hud__message" data-forge-message hidden></div>
  `;
  host.appendChild(root);

  const modeEl = root.querySelector<HTMLElement>("[data-forge-mode]")!;
  const messageEl = root.querySelector<HTMLElement>("[data-forge-message]")!;

  return {
    setSubState(subState) {
      modeEl.textContent = subState === "build" ? "Build" : "Play";
      modeEl.dataset.state = subState;
    },
    setMessage(message) {
      if (message) {
        messageEl.textContent = message;
        messageEl.hidden = false;
      } else {
        messageEl.hidden = true;
      }
    },
    dispose() {
      root.remove();
    },
  };
}
```

- [ ] **Step 6.3: Create `src/forge/style.css`**

```css
.forge-hud {
  position: absolute;
  inset: 0;
  pointer-events: none;
  font-family: inherit;
  color: #fff;
  z-index: 40;
}

.forge-hud__crosshair {
  position: absolute;
  left: 50%;
  top: 50%;
  width: 6px;
  height: 6px;
  margin-left: -3px;
  margin-top: -3px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6);
}

.forge-hud__mode {
  position: absolute;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  padding: 6px 14px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.55);
  font-size: 13px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.forge-hud__mode[data-state="play"] {
  background: rgba(40, 160, 90, 0.75);
}

.forge-hud__message {
  position: absolute;
  bottom: 24px;
  left: 50%;
  transform: translateX(-50%);
  padding: 8px 16px;
  border-radius: 8px;
  background: rgba(0, 0, 0, 0.7);
  font-size: 13px;
}
```

Import it once in `src/forge/createForgeSession.ts` (see next step) so Vite picks it up.

- [ ] **Step 6.4: Create `src/forge/createForgeSession.ts`**

```ts
import "./style.css";
import { Vector3 } from "three";
import type { PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { LevelDefinition } from "../game/content/types";
import type { WorldVisualsHandle } from "../render/objects/createWorldVisuals";
import { createFlycam, type FlycamHandle, type FlycamInput } from "./flycam";
import { createForgeHud, type ForgeHudHandle } from "./ui/hud";

export type ForgeSubState = "build" | "play";

export interface ForgeSessionDeps {
  camera: PerspectiveCamera;
  scene: Scene;
  renderer: WebGLRenderer;
  hudHost: HTMLElement;
  worldVisuals: WorldVisualsHandle;
  level: LevelDefinition;
  onExit: () => void;
}

export interface ForgeSessionHandle {
  update(deltaSeconds: number): void;
  handleKeyDown(event: KeyboardEvent): boolean;
  handleKeyUp(event: KeyboardEvent): boolean;
  handleMouseMove(dxPx: number, dyPx: number): void;
  handlePointerLockChange(locked: boolean): void;
  dispose(): void;
  getSubState(): ForgeSubState;
  getFlycamPosition(): { x: number; y: number; z: number };
}

interface FlyInputState extends FlycamInput {}

export function createForgeSession(deps: ForgeSessionDeps): ForgeSessionHandle {
  const flycam = createFlycam(deps.camera);
  const hud = createForgeHud(deps.hudHost);

  let subState: ForgeSubState = "build";
  const input: FlyInputState = {
    forward: false,
    back: false,
    left: false,
    right: false,
    up: false,
    down: false,
    sprint: false,
  };

  // Start the flycam at the level spawn + a reasonable offset
  const spawn = deps.level.spawn;
  flycam.teleport(
    new Vector3(spawn.position.x, spawn.position.y + 12, spawn.position.z + 12),
    0,
    -0.4,
  );
  flycam.enable();
  hud.setSubState("build");
  hud.setMessage("Press M to return to main menu");

  function handleKeyDown(event: KeyboardEvent): boolean {
    if (subState !== "build") return false;
    switch (event.code) {
      case "KeyW": input.forward = true; return true;
      case "KeyS": input.back = true; return true;
      case "KeyA": input.left = true; return true;
      case "KeyD": input.right = true; return true;
      case "Space": input.up = true; return true;
      case "ControlLeft":
      case "ControlRight": input.down = true; return true;
      case "ShiftLeft":
      case "ShiftRight": input.sprint = true; return true;
      case "KeyM":
        deps.onExit();
        return true;
      default:
        return false;
    }
  }

  function handleKeyUp(event: KeyboardEvent): boolean {
    switch (event.code) {
      case "KeyW": input.forward = false; return true;
      case "KeyS": input.back = false; return true;
      case "KeyA": input.left = false; return true;
      case "KeyD": input.right = false; return true;
      case "Space": input.up = false; return true;
      case "ControlLeft":
      case "ControlRight": input.down = false; return true;
      case "ShiftLeft":
      case "ShiftRight": input.sprint = false; return true;
      default:
        return false;
    }
  }

  function handleMouseMove(dxPx: number, dyPx: number): void {
    if (subState !== "build") return;
    flycam.applyMouseDelta(dxPx, dyPx);
  }

  function handlePointerLockChange(locked: boolean): void {
    if (!locked) {
      // Clear held movement keys so the camera doesn't drift after tab-out
      input.forward = input.back = input.left = input.right = false;
      input.up = input.down = input.sprint = false;
    }
  }

  function update(deltaSeconds: number): void {
    if (subState === "build") {
      flycam.update(deltaSeconds, input);
    }
  }

  return {
    update,
    handleKeyDown,
    handleKeyUp,
    handleMouseMove,
    handlePointerLockChange,
    dispose() {
      flycam.dispose();
      hud.dispose();
    },
    getSubState() {
      return subState;
    },
    getFlycamPosition() {
      return {
        x: flycam.camera.position.x,
        y: flycam.camera.position.y,
        z: flycam.camera.position.z,
      };
    },
  };
}
```

- [ ] **Step 6.5: Wire pointer-lock into the renderer's canvas in `createGame.ts`**

Near the existing pointer-lock usage (if any) in `createGame.ts`, add a pointer-lock manager only active during Forge:

```ts
let forgeSession: ForgeSessionHandle | null = null;

function enterForgeMode(): void {
  mode = "forge";
  // Load a blank starter level (real templates come in Task 13)
  const emptyLevel: LevelDefinition = deserializeSerializedLevel(createEmptySerializedLevel());
  currentRuntime.worldVisuals.syncLevel(emptyLevel);
  currentRuntime.level = emptyLevel;

  forgeSession = createForgeSession({
    camera: currentRuntime.camera,
    scene: currentRuntime.scene,
    renderer: currentRuntime.renderer,
    hudHost: currentRuntime.hudRoot,
    worldVisuals: currentRuntime.worldVisuals,
    level: emptyLevel,
    onExit: () => exitForgeMode(),
  });

  // Request pointer lock on the next user gesture
  currentRuntime.renderer.domElement.addEventListener("click", requestForgePointerLock);
}

function requestForgePointerLock(): void {
  if (mode !== "forge") return;
  currentRuntime.renderer.domElement.requestPointerLock();
}

document.addEventListener("pointerlockchange", () => {
  const locked = document.pointerLockElement === currentRuntime.renderer.domElement;
  forgeSession?.handlePointerLockChange(locked);
});

document.addEventListener("mousemove", (event) => {
  if (mode !== "forge") return;
  if (document.pointerLockElement !== currentRuntime.renderer.domElement) return;
  forgeSession?.handleMouseMove(event.movementX, event.movementY);
});

function exitForgeMode(): void {
  currentRuntime.renderer.domElement.removeEventListener("click", requestForgePointerLock);
  if (document.pointerLockElement) document.exitPointerLock();
  forgeSession?.dispose();
  forgeSession = null;
  mode = "title";
  // Reload the default campaign level so the title camera has something to render
  loadLevel(selectedLevelIndex);
  openTitleMenu();
}
```

The exact wiring depends on what the current `createGame.ts` runtime structure exposes — read the file before editing and adapt the variable names. The four bullet points this block needs are: (1) a Forge session owns the input loop during `mode === "forge"`, (2) pointer lock is requested on first click inside Forge, (3) mouse movement during pointer lock goes to the session, (4) exiting Forge releases pointer lock, disposes the session, and reloads the campaign world.

- [ ] **Step 6.6: Route keyboard events through the Forge session**

In the existing top-level keydown handler in `createGame.ts`, at the very top add:

```ts
if (mode === "forge" && forgeSession?.handleKeyDown(event)) {
  event.preventDefault();
  return;
}
```

Same for `keyup`:
```ts
if (mode === "forge" && forgeSession?.handleKeyUp(event)) {
  event.preventDefault();
  return;
}
```

- [ ] **Step 6.7: Drive the session from the game's per-frame tick**

Find the existing per-frame update loop in `createGame.ts` (usually `stepFrame` or the RAF handler). Add:

```ts
if (mode === "forge" && forgeSession) {
  forgeSession.update(deltaSeconds);
}
```

- [ ] **Step 6.8: Expose `forge` telemetry in `render_game_to_text`**

Find the existing `renderGameToText` function and add a `forge` field when in Forge mode:

```ts
if (mode === "forge" && forgeSession) {
  result.forge = {
    subState: forgeSession.getSubState(),
    flycam: forgeSession.getFlycamPosition(),
  };
}
```

(Extend the `RenderGameToTextResult` type accordingly.)

- [ ] **Step 6.9: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 6.10: Smoke**

Run: `npm run game`, click `Forge` from the main menu, click inside the canvas to acquire pointer lock, then press `W` to fly forward. Confirm:
- The camera moves forward smoothly
- Mouse look rotates the view
- `Shift` sprints
- `Space` / `Ctrl` move up and down
- `M` exits back to the main menu and pointer lock releases
- Console has no errors

- [ ] **Step 6.11: Commit**

```bash
git add src/forge/ src/game/createGame.ts
git commit -m "feat: add forge session with flycam, pointer lock, and HUD stub"
```

---

## Task 7: Command stack + undo/redo engine

**Why:** Every mutation to the level — place, delete, move, rotate, scale, set-property — must go through a single command pipeline so undo/redo works uniformly. Building this before placement means Task 8 can immediately commit `PlaceCommand` entries without refactoring later.

**Files:**
- Create: `src/forge/commands.ts`
- Modify: `src/forge/createForgeSession.ts` — own the command stack and expose `applyCommand`, `undo`, `redo`

- [ ] **Step 7.1: Create `src/forge/commands.ts`**

```ts
import type { LevelDefinition } from "../game/content/types";

export interface ForgeCommand {
  readonly label: string;
  apply(level: LevelDefinition): LevelDefinition;
  revert(level: LevelDefinition): LevelDefinition;
}

export interface CommandStackHandle {
  apply(command: ForgeCommand): LevelDefinition;
  undo(): LevelDefinition | null;
  redo(): LevelDefinition | null;
  canUndo(): boolean;
  canRedo(): boolean;
  undoDepth(): number;
  redoDepth(): number;
  clear(): void;
}

export function createCommandStack(
  initialLevel: LevelDefinition,
  onChange: (level: LevelDefinition) => void,
  maxDepth = 50,
): CommandStackHandle {
  let current = initialLevel;
  const undoStack: { command: ForgeCommand; before: LevelDefinition }[] = [];
  const redoStack: { command: ForgeCommand; after: LevelDefinition }[] = [];

  function apply(command: ForgeCommand): LevelDefinition {
    const before = current;
    const after = command.apply(before);
    undoStack.push({ command, before });
    if (undoStack.length > maxDepth) undoStack.shift();
    redoStack.length = 0;
    current = after;
    onChange(after);
    return after;
  }

  function undo(): LevelDefinition | null {
    const entry = undoStack.pop();
    if (!entry) return null;
    const after = entry.command.revert(current);
    redoStack.push({ command: entry.command, after: current });
    current = after;
    onChange(after);
    return after;
  }

  function redo(): LevelDefinition | null {
    const entry = redoStack.pop();
    if (!entry) return null;
    const after = entry.command.apply(current);
    undoStack.push({ command: entry.command, before: current });
    current = after;
    onChange(after);
    return after;
  }

  return {
    apply,
    undo,
    redo,
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    undoDepth: () => undoStack.length,
    redoDepth: () => redoStack.length,
    clear() {
      undoStack.length = 0;
      redoStack.length = 0;
    },
  };
}

// -----------------------------------------------------------------------------
// Concrete commands
// -----------------------------------------------------------------------------

export interface PlaceObjectPayload {
  collection: "platforms" | "movingPlatforms" | "pickups" | "powerups" | "timeBonuses"
    | "bumpers" | "trapdoors" | "fans" | "pulseBeacons" | "teleporters"
    | "boostPads" | "flowVolumes" | "hazards" | "movingHazards" | "checkpoints" | "eggs" | "magnets";
  entry: unknown; // caller supplies a concrete typed entry; stored as-is
  index?: number; // optional insertion index; defaults to end
}

export function createPlaceCommand(payload: PlaceObjectPayload): ForgeCommand {
  const label = `Place ${payload.collection.slice(0, -1)}`;
  return {
    label,
    apply(level) {
      const collection = (level as any)[payload.collection] as unknown[];
      const next = [...collection];
      const index = payload.index ?? next.length;
      next.splice(index, 0, payload.entry);
      return { ...level, [payload.collection]: next };
    },
    revert(level) {
      const collection = (level as any)[payload.collection] as unknown[];
      const index = collection.indexOf(payload.entry);
      if (index === -1) return level;
      const next = [...collection];
      next.splice(index, 1);
      return { ...level, [payload.collection]: next };
    },
  };
}

export interface DeleteObjectPayload {
  collection: PlaceObjectPayload["collection"];
  entry: unknown;
}

export function createDeleteCommand(payload: DeleteObjectPayload): ForgeCommand {
  const label = `Delete ${payload.collection.slice(0, -1)}`;
  let capturedIndex = -1;
  return {
    label,
    apply(level) {
      const collection = (level as any)[payload.collection] as unknown[];
      const index = collection.indexOf(payload.entry);
      if (index === -1) return level;
      capturedIndex = index;
      const next = [...collection];
      next.splice(index, 1);
      return { ...level, [payload.collection]: next };
    },
    revert(level) {
      if (capturedIndex === -1) return level;
      const collection = (level as any)[payload.collection] as unknown[];
      const next = [...collection];
      next.splice(capturedIndex, 0, payload.entry);
      return { ...level, [payload.collection]: next };
    },
  };
}

export interface SetPropertyPayload {
  collection: PlaceObjectPayload["collection"];
  entryId: string;
  path: string[]; // e.g. ["position", "x"] or ["strength"]
  previousValue: unknown;
  nextValue: unknown;
}

export function createSetPropertyCommand(payload: SetPropertyPayload): ForgeCommand {
  return {
    label: `Edit ${payload.path.join(".")}`,
    apply(level) {
      return replaceEntry(level, payload.collection, payload.entryId, (entry) =>
        setAtPath(entry, payload.path, payload.nextValue),
      );
    },
    revert(level) {
      return replaceEntry(level, payload.collection, payload.entryId, (entry) =>
        setAtPath(entry, payload.path, payload.previousValue),
      );
    },
  };
}

function replaceEntry(
  level: LevelDefinition,
  collection: PlaceObjectPayload["collection"],
  entryId: string,
  updater: (entry: any) => any,
): LevelDefinition {
  const list = (level as any)[collection] as { id: string }[];
  const next = list.map((entry) => (entry.id === entryId ? updater(entry) : entry));
  return { ...level, [collection]: next };
}

function setAtPath(entry: any, path: string[], value: unknown): any {
  if (path.length === 0) return value;
  const [head, ...tail] = path;
  return { ...entry, [head]: setAtPath(entry?.[head], tail, value) };
}

export interface CompositePayload {
  label: string;
  commands: ForgeCommand[];
}

export function createCompositeCommand(payload: CompositePayload): ForgeCommand {
  return {
    label: payload.label,
    apply(level) {
      let current = level;
      for (const command of payload.commands) {
        current = command.apply(current);
      }
      return current;
    },
    revert(level) {
      let current = level;
      for (let i = payload.commands.length - 1; i >= 0; i--) {
        current = payload.commands[i].revert(current);
      }
      return current;
    },
  };
}
```

- [ ] **Step 7.2: Integrate the command stack into `ForgeSession`**

In `src/forge/createForgeSession.ts`, add imports and a command-stack field:

```ts
import { createCommandStack, type CommandStackHandle, type ForgeCommand } from "./commands";
```

Inside the factory body, create the stack:
```ts
let currentLevel = deps.level;
const commandStack = createCommandStack(currentLevel, (nextLevel) => {
  currentLevel = nextLevel;
  deps.worldVisuals.syncLevel(nextLevel);
});
```

Expose on the handle:
```ts
function applyCommand(command: ForgeCommand): void {
  commandStack.apply(command);
}

function undo(): void {
  commandStack.undo();
}

function redo(): void {
  commandStack.redo();
}
```

Return them from the session handle:
```ts
return {
  // ... existing methods
  applyCommand,
  undo,
  redo,
  getUndoDepth: () => commandStack.undoDepth(),
  getRedoDepth: () => commandStack.redoDepth(),
  getLevel: () => currentLevel,
};
```

And update the handle interface accordingly.

- [ ] **Step 7.3: Wire undo/redo hotkeys**

In `handleKeyDown` inside `createForgeSession.ts`, add:

```ts
case "KeyZ":
  if (event.ctrlKey || event.metaKey) {
    if (event.shiftKey) redo();
    else undo();
    return true;
  }
  return false;
```

- [ ] **Step 7.4: Expose command-stack telemetry in `render_game_to_text`**

Extend the `forge` telemetry block in `createGame.ts`:

```ts
result.forge = {
  subState: forgeSession.getSubState(),
  flycam: forgeSession.getFlycamPosition(),
  undoDepth: forgeSession.getUndoDepth(),
  redoDepth: forgeSession.getRedoDepth(),
};
```

- [ ] **Step 7.5: Add a temporary debug hook to exercise commands**

In `createGame.ts`, near the other `window.debug_*` hooks:

```ts
window.debug_forge_run_command_tests = () => {
  if (!forgeSession) return { error: "not in forge" };
  const initial = forgeSession.getLevel();
  // Round-trip a composite command via a no-op set-property sequence
  const results: string[] = [];
  const fakePlatform = { id: "test-plat", position: { x: 0, y: 0, z: 0 }, size: { x: 4, y: 1, z: 4 } };
  const place = createPlaceCommand({ collection: "platforms", entry: fakePlatform });
  forgeSession.applyCommand(place);
  results.push(`after-place: ${forgeSession.getLevel().platforms.length}`);
  forgeSession.undo();
  results.push(`after-undo: ${forgeSession.getLevel().platforms.length}`);
  forgeSession.redo();
  results.push(`after-redo: ${forgeSession.getLevel().platforms.length}`);
  forgeSession.undo();
  return { results, finalMatches: forgeSession.getLevel() === initial || forgeSession.getLevel().platforms.length === initial.platforms.length };
};
```

(Import `createPlaceCommand` at the top of `createGame.ts`.)

- [ ] **Step 7.6: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 7.7: Exercise the command round-trip in the browser**

Run: `npm run game`, open `Forge` from the main menu, click inside the canvas to enter pointer lock, press `Esc` to release pointer lock, then in devtools console run:
```
window.debug_forge_run_command_tests()
```
Expected return: `results` array shows the platform count goes up by 1 after place, down by 1 after undo, up by 1 after redo, and final platform count matches the initial level. No errors.

- [ ] **Step 7.8: Remove the debug hook**

Delete `window.debug_forge_run_command_tests`.

- [ ] **Step 7.9: Commit**

```bash
git add src/forge/commands.ts src/forge/createForgeSession.ts src/game/createGame.ts
git commit -m "feat: add forge command stack with undo/redo (Ctrl+Z, Ctrl+Shift+Z)"
```

---

## Task 8: Placement controller, palette overlay, and crosshair picking

**Why:** The player needs to be able to pick an object category from a palette, aim at the world with the crosshair, click to place a fresh instance, and see it appear in the live scene. This is the core authoring loop.

**Files:**
- Create: `src/forge/placement.ts`
- Create: `src/forge/ui/palette.ts`
- Modify: `src/forge/createForgeSession.ts` — own a placement controller, handle `Q`, handle left-click, wire raycast
- Modify: `src/forge/ui/hud.ts` — expose a state for "placement armed" on the crosshair
- Modify: `src/forge/style.css` — styles for the palette overlay

- [ ] **Step 8.1: Create `src/forge/placement.ts`**

```ts
import { Raycaster, Vector2, Vector3, type Camera, type Scene } from "three";
import type { CollectionKey } from "../shared/objectSchema";
import type { ForgeCommand } from "./commands";
import { createPlaceCommand } from "./commands";
import { createCollectionEntry } from "../shared/objectSchema";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";

export interface PlacementIntent {
  collection: CollectionKey;
}

export interface PlacementHandle {
  getIntent(): PlacementIntent | null;
  armPlacement(intent: PlacementIntent): void;
  cancelPlacement(): void;
  tryPlaceAtCrosshair(
    camera: Camera,
    scene: Scene,
    level: SerializedLevelDefinition,
  ): ForgeCommand | null;
}

const RAY_ORIGIN = new Vector2(0, 0); // center of viewport
const DEFAULT_FALLBACK_DISTANCE = 20;

export function createPlacement(): PlacementHandle {
  let intent: PlacementIntent | null = null;

  function armPlacement(next: PlacementIntent): void {
    intent = next;
  }

  function cancelPlacement(): void {
    intent = null;
  }

  function tryPlaceAtCrosshair(
    camera: Camera,
    scene: Scene,
    level: SerializedLevelDefinition,
  ): ForgeCommand | null {
    if (!intent) return null;

    const raycaster = new Raycaster();
    raycaster.setFromCamera(RAY_ORIGIN, camera);
    const hits = raycaster.intersectObject(scene, true);

    let position = new Vector3();
    if (hits.length > 0) {
      position.copy(hits[0].point);
    } else {
      camera.getWorldDirection(position);
      position.multiplyScalar(DEFAULT_FALLBACK_DISTANCE).add(camera.position);
    }

    // Factory from shared/objectSchema creates a default entry.
    // It mutates a level draft and returns it, but for our purposes we build
    // the entry shape here by using the level clone trick:
    const clone = structuredClone(level);
    createCollectionEntry(clone, intent.collection);
    const newCollection = (clone as any)[intent.collection] as { id: string; position?: { x: number; y: number; z: number } }[];
    const created = newCollection[newCollection.length - 1];

    // Position the new entry at the ray-hit point if it has a position field
    if (created && "position" in created && created.position) {
      created.position = { x: position.x, y: position.y, z: position.z };
    }

    return createPlaceCommand({ collection: intent.collection as any, entry: created });
  }

  return {
    getIntent: () => intent,
    armPlacement,
    cancelPlacement,
    tryPlaceAtCrosshair,
  };
}
```

- [ ] **Step 8.2: Create `src/forge/ui/palette.ts`**

```ts
import { collectionOrder, collectionSchemas, type CollectionKey } from "../../shared/objectSchema";

export interface PaletteHandle {
  open(): void;
  close(): void;
  isOpen(): boolean;
  dispose(): void;
}

export interface PaletteEvents {
  onPick: (collection: CollectionKey) => void;
}

export function createForgePalette(host: HTMLElement, events: PaletteEvents): PaletteHandle {
  const root = document.createElement("div");
  root.className = "forge-palette";
  root.hidden = true;
  root.innerHTML = `
    <div class="forge-palette__panel">
      <header class="forge-palette__header">
        <h2>Object Palette</h2>
        <p>Pick an item, then click in the world to place it. Esc cancels.</p>
      </header>
      <div class="forge-palette__grid" data-palette-grid></div>
    </div>
  `;
  host.appendChild(root);

  const grid = root.querySelector<HTMLElement>("[data-palette-grid]")!;
  for (const key of collectionOrder) {
    const schema = collectionSchemas[key];
    const tile = document.createElement("button");
    tile.type = "button";
    tile.className = "forge-palette__tile";
    tile.dataset.collection = key;
    tile.innerHTML = `<span class="forge-palette__tile-label">${schema.label}</span>`;
    tile.addEventListener("click", () => {
      events.onPick(key);
    });
    grid.appendChild(tile);
  }

  let open = false;
  function openPalette(): void {
    if (open) return;
    open = true;
    root.hidden = false;
    root.style.pointerEvents = "auto";
  }
  function closePalette(): void {
    if (!open) return;
    open = false;
    root.hidden = true;
    root.style.pointerEvents = "none";
  }

  return {
    open: openPalette,
    close: closePalette,
    isOpen: () => open,
    dispose: () => root.remove(),
  };
}
```

- [ ] **Step 8.3: Extend `src/forge/style.css`**

Append:
```css
.forge-palette {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(10, 12, 18, 0.6);
  backdrop-filter: blur(4px);
  z-index: 60;
}

.forge-palette__panel {
  width: min(720px, 90%);
  max-height: 80%;
  padding: 24px;
  background: #11141c;
  border: 1px solid #2a2f3d;
  border-radius: 16px;
  color: #e8ecf6;
  overflow-y: auto;
}

.forge-palette__header h2 {
  margin: 0 0 4px;
  font-size: 18px;
  letter-spacing: 0.04em;
}

.forge-palette__header p {
  margin: 0 0 16px;
  font-size: 12px;
  color: #9aa3bc;
}

.forge-palette__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 10px;
}

.forge-palette__tile {
  padding: 14px 10px;
  background: #1a1f2b;
  border: 1px solid #2a2f3d;
  border-radius: 10px;
  color: #e8ecf6;
  cursor: pointer;
  font: inherit;
  text-align: left;
}

.forge-palette__tile:hover {
  background: #222838;
  border-color: #4058ff;
}

.forge-palette__tile-label {
  display: block;
  font-size: 13px;
  font-weight: 500;
}

.forge-hud__crosshair[data-armed="true"] {
  background: #4ae287;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6), 0 0 14px rgba(74, 226, 135, 0.8);
}
```

- [ ] **Step 8.4: Extend `ForgeHudHandle` to expose armed-crosshair state**

In `src/forge/ui/hud.ts`, add a method:
```ts
setCrosshairArmed(armed: boolean): void;
```

Implement it:
```ts
const crosshairEl = root.querySelector<HTMLElement>("[data-forge-crosshair]")!;
// ...
setCrosshairArmed(armed) {
  crosshairEl.dataset.armed = armed ? "true" : "false";
},
```

- [ ] **Step 8.5: Wire placement + palette into the session**

In `src/forge/createForgeSession.ts`, add imports:
```ts
import { createPlacement, type PlacementHandle } from "./placement";
import { createForgePalette, type PaletteHandle } from "./ui/palette";
```

Inside the factory:
```ts
const placement = createPlacement();
const palette = createForgePalette(deps.hudHost, {
  onPick: (collection) => {
    placement.armPlacement({ collection });
    palette.close();
    hud.setCrosshairArmed(true);
    hud.setMessage(`Placement armed: ${collection}. Click to place. Esc to cancel.`);
  },
});
```

In `handleKeyDown`, add:
```ts
case "KeyQ":
  if (palette.isOpen()) palette.close();
  else palette.open();
  return true;
case "Escape":
  if (palette.isOpen()) {
    palette.close();
    return true;
  }
  if (placement.getIntent()) {
    placement.cancelPlacement();
    hud.setCrosshairArmed(false);
    hud.setMessage(null);
    return true;
  }
  return false;
```

Add a mouse click handler on the render canvas that attempts to place:

In `ForgeSessionDeps`, add `scene` and `serializedLevel: SerializedLevelDefinition`. In `createForgeSession`, add:

```ts
let currentSerialized = deps.serializedLevel;

function handleLeftClick(): void {
  if (!placement.getIntent()) return;
  const command = placement.tryPlaceAtCrosshair(deps.camera, deps.scene, currentSerialized);
  if (command) {
    applyCommand(command);
    // Keep placement armed for chain-placement
  }
}
```

Export `handleLeftClick` from the handle.

In `createGame.ts`, bind a click listener:
```ts
currentRuntime.renderer.domElement.addEventListener("click", () => {
  if (mode === "forge" && document.pointerLockElement) {
    forgeSession?.handleLeftClick();
  }
});
```

- [ ] **Step 8.6: Track the serialized level alongside the runtime level**

The command stack from Task 7 currently operates on `LevelDefinition`. For placement we need the `SerializedLevelDefinition` shape since `createCollectionEntry` from `shared/objectSchema.ts` operates on the serialized form.

Two approaches:

**(a) Run the command stack on serialized levels, deserialize for render.** Cleaner. Change `commandStack` to own `SerializedLevelDefinition`, and the `onChange` callback deserializes via `deserializeSerializedLevel(nextSerialized)` before passing to `worldVisuals.syncLevel`.

**(b) Keep both in parallel.** Messier.

Go with (a). Update `createCommandStack` to take `<LevelT>` generic, or just change the in-file type alias.

Refactor in `createForgeSession.ts`:
```ts
import { deserializeSerializedLevel, validateSerializedLevelDefinition, type SerializedLevelDefinition } from "../game/content/serialized/schema";

let currentSerialized = deps.serializedLevel;
let currentRuntime = deserializeSerializedLevel(currentSerialized);

const commandStack = createCommandStack<SerializedLevelDefinition>(currentSerialized, (nextSerialized) => {
  currentSerialized = nextSerialized;
  currentRuntime = deserializeSerializedLevel(nextSerialized);
  deps.worldVisuals.syncLevel(currentRuntime);
});
```

(Make `createCommandStack` generic: `createCommandStack<L>(initial: L, onChange: (l: L) => void)`, and update `ForgeCommand` to be generic: `ForgeCommand<L>`. The pure-function shape of `apply`/`revert` is already generic — only the type annotation needs to change.)

- [ ] **Step 8.7: Pass `scene` and `serializedLevel` into `ForgeSessionDeps`**

Update `createGame.ts` where `createForgeSession` is called:
```ts
forgeSession = createForgeSession({
  camera: currentRuntime.camera,
  scene: currentRuntime.scene,
  renderer: currentRuntime.renderer,
  hudHost: currentRuntime.hudRoot,
  worldVisuals: currentRuntime.worldVisuals,
  level: currentRuntime.level,
  serializedLevel: createEmptySerializedLevel(),
  onExit: () => exitForgeMode(),
});
```

- [ ] **Step 8.8: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 8.9: Smoke**

Run: `npm run game`, click `Forge`, press `Q` to open the palette, click `Platforms`. Palette closes, HUD says `Placement armed: platforms`. Click on the ground. A new platform appears at the click point. Press `Ctrl+Z`. Platform disappears. Press `Ctrl+Shift+Z`. Platform reappears. No console errors.

- [ ] **Step 8.10: Commit**

```bash
git add src/forge/ src/game/createGame.ts
git commit -m "feat: add forge placement, palette overlay, and crosshair picking"
```

---

## Task 9: Inspector panel (right-side DOM overlay)

**Why:** Once objects are placed, the player needs to select and tweak their properties (position, rotation, scale, color, numeric tunables). The inspector reads `objectSchema.ts` descriptors and renders an edit form for the currently selected object, routing changes through `createSetPropertyCommand` on the undo stack.

**Files:**
- Create: `src/forge/ui/inspector.ts`
- Modify: `src/forge/createForgeSession.ts` — manage selection, show inspector, commit property changes
- Modify: `src/forge/style.css` — inspector styles
- Modify: `src/forge/ui/hud.ts` — add selection indicator (optional)

- [ ] **Step 9.1: Create `src/forge/ui/inspector.ts`**

```ts
import {
  collectionSchemas,
  type CollectionKey,
  type EditorFieldDescriptor,
} from "../../shared/objectSchema";

export interface InspectorSelection {
  collection: CollectionKey;
  entry: { id: string } & Record<string, unknown>;
}

export interface InspectorHandle {
  setSelection(selection: InspectorSelection | null): void;
  open(): void;
  close(): void;
  isOpen(): boolean;
  dispose(): void;
}

export interface InspectorEvents {
  onFieldCommit: (
    collection: CollectionKey,
    entryId: string,
    path: string[],
    previousValue: unknown,
    nextValue: unknown,
  ) => void;
  onDelete: (collection: CollectionKey, entryId: string) => void;
}

export function createForgeInspector(host: HTMLElement, events: InspectorEvents): InspectorHandle {
  const root = document.createElement("aside");
  root.className = "forge-inspector";
  root.hidden = true;
  root.innerHTML = `
    <header class="forge-inspector__header">
      <h2 data-inspector-title>Inspector</h2>
      <button type="button" data-inspector-delete hidden>Delete</button>
    </header>
    <div class="forge-inspector__fields" data-inspector-fields></div>
    <p class="forge-inspector__empty" data-inspector-empty>Nothing selected</p>
  `;
  host.appendChild(root);

  const titleEl = root.querySelector<HTMLElement>("[data-inspector-title]")!;
  const fieldsEl = root.querySelector<HTMLElement>("[data-inspector-fields]")!;
  const emptyEl = root.querySelector<HTMLElement>("[data-inspector-empty]")!;
  const deleteBtn = root.querySelector<HTMLButtonElement>("[data-inspector-delete]")!;

  let selection: InspectorSelection | null = null;
  let open = false;

  function render(): void {
    if (!selection) {
      titleEl.textContent = "Inspector";
      fieldsEl.innerHTML = "";
      emptyEl.hidden = false;
      deleteBtn.hidden = true;
      return;
    }
    emptyEl.hidden = true;
    deleteBtn.hidden = false;
    const schema = collectionSchemas[selection.collection];
    titleEl.textContent = `${schema.label} — ${schema.getTitle(selection.entry, 0)}`;
    fieldsEl.innerHTML = "";
    for (const descriptor of schema.fields) {
      fieldsEl.appendChild(renderField(descriptor, selection));
    }
  }

  function renderField(descriptor: EditorFieldDescriptor, current: InspectorSelection): HTMLElement {
    const wrap = document.createElement("label");
    wrap.className = "forge-inspector__field";
    wrap.dataset.type = descriptor.type;

    const label = document.createElement("span");
    label.textContent = descriptor.label;
    wrap.appendChild(label);

    const path = descriptor.path.split(".");
    const value = readAtPath(current.entry, path);

    switch (descriptor.type) {
      case "number": {
        const input = document.createElement("input");
        input.type = "number";
        if (descriptor.step !== undefined) input.step = String(descriptor.step);
        if (descriptor.min !== undefined) input.min = String(descriptor.min);
        input.value = value == null ? "" : String(value);
        input.addEventListener("change", () => {
          const nextValue = Number(input.value);
          if (Number.isFinite(nextValue)) {
            events.onFieldCommit(current.collection, current.entry.id, path, value, nextValue);
          }
        });
        wrap.appendChild(input);
        break;
      }
      case "text":
      case "textarea": {
        const input = descriptor.type === "textarea" ? document.createElement("textarea") : document.createElement("input");
        if (input instanceof HTMLInputElement) input.type = "text";
        if (descriptor.placeholder) input.placeholder = descriptor.placeholder;
        input.value = value == null ? "" : String(value);
        input.addEventListener("change", () => {
          events.onFieldCommit(current.collection, current.entry.id, path, value, input.value);
        });
        wrap.appendChild(input);
        break;
      }
      case "color": {
        const input = document.createElement("input");
        input.type = "color";
        input.value = value == null ? "#ffffff" : String(value);
        input.addEventListener("change", () => {
          events.onFieldCommit(current.collection, current.entry.id, path, value, input.value);
        });
        wrap.appendChild(input);
        break;
      }
      case "select": {
        const select = document.createElement("select");
        for (const option of descriptor.options ?? []) {
          const opt = document.createElement("option");
          opt.value = option.value;
          opt.textContent = option.label;
          if (String(value) === option.value) opt.selected = true;
          select.appendChild(opt);
        }
        select.addEventListener("change", () => {
          events.onFieldCommit(current.collection, current.entry.id, path, value, select.value);
        });
        wrap.appendChild(select);
        break;
      }
      case "vec3": {
        const group = document.createElement("div");
        group.className = "forge-inspector__vec3";
        for (const axis of ["x", "y", "z"] as const) {
          const input = document.createElement("input");
          input.type = "number";
          input.step = "0.1";
          const axisValue = (value as { x?: number; y?: number; z?: number } | null)?.[axis];
          input.value = axisValue == null ? "0" : String(axisValue);
          input.addEventListener("change", () => {
            const nextAxisValue = Number(input.value);
            if (!Number.isFinite(nextAxisValue)) return;
            const previousVec = { ...(value as { x: number; y: number; z: number }) };
            const nextVec = { ...previousVec, [axis]: nextAxisValue };
            events.onFieldCommit(current.collection, current.entry.id, path, previousVec, nextVec);
          });
          group.appendChild(input);
        }
        wrap.appendChild(group);
        break;
      }
      case "string-list":
      case "multi-select": {
        // Simplified: render as comma-separated text input
        const input = document.createElement("input");
        input.type = "text";
        input.value = Array.isArray(value) ? value.join(", ") : "";
        input.addEventListener("change", () => {
          const nextValue = input.value.split(",").map((s) => s.trim()).filter(Boolean);
          events.onFieldCommit(current.collection, current.entry.id, path, value, nextValue);
        });
        wrap.appendChild(input);
        break;
      }
    }

    return wrap;
  }

  deleteBtn.addEventListener("click", () => {
    if (selection) events.onDelete(selection.collection, selection.entry.id);
  });

  function openInspector(): void {
    if (open) return;
    open = true;
    root.hidden = false;
  }
  function closeInspector(): void {
    if (!open) return;
    open = false;
    root.hidden = true;
  }

  return {
    setSelection(next) {
      selection = next;
      render();
    },
    open: openInspector,
    close: closeInspector,
    isOpen: () => open,
    dispose: () => root.remove(),
  };
}

function readAtPath(entry: Record<string, unknown>, path: string[]): unknown {
  let current: unknown = entry;
  for (const segment of path) {
    if (current == null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}
```

- [ ] **Step 9.2: Extend `src/forge/style.css`**

```css
.forge-inspector {
  position: absolute;
  top: 16px;
  right: 16px;
  width: 300px;
  max-height: calc(100% - 32px);
  padding: 16px;
  background: rgba(17, 20, 28, 0.92);
  border: 1px solid #2a2f3d;
  border-radius: 12px;
  color: #e8ecf6;
  overflow-y: auto;
  z-index: 50;
  pointer-events: auto;
}

.forge-inspector__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.forge-inspector__header h2 {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
}

.forge-inspector__header button {
  padding: 4px 10px;
  background: #331a1e;
  border: 1px solid #6a2a30;
  border-radius: 6px;
  color: #f8c6c8;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
}

.forge-inspector__fields {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.forge-inspector__field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: #9aa3bc;
}

.forge-inspector__field input,
.forge-inspector__field select,
.forge-inspector__field textarea {
  padding: 6px 8px;
  background: #0e1119;
  border: 1px solid #2a2f3d;
  border-radius: 6px;
  color: #e8ecf6;
  font: inherit;
  font-size: 12px;
}

.forge-inspector__vec3 {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 4px;
}

.forge-inspector__empty {
  margin: 0;
  font-size: 12px;
  color: #5a6485;
  text-align: center;
}
```

- [ ] **Step 9.3: Add object picking + selection to the session**

In `createForgeSession.ts`, add imports:
```ts
import { createForgeInspector, type InspectorHandle, type InspectorSelection } from "./ui/inspector";
import { Raycaster, Vector2 } from "three";
import { createSetPropertyCommand, createDeleteCommand } from "./commands";
import type { CollectionKey } from "../shared/objectSchema";
```

Inside the factory:
```ts
let selection: InspectorSelection | null = null;

const inspector = createForgeInspector(deps.hudHost, {
  onFieldCommit: (collection, entryId, path, previousValue, nextValue) => {
    applyCommand(createSetPropertyCommand({
      collection,
      entryId,
      path,
      previousValue,
      nextValue,
    }));
    // Refresh the selection to read the new entry
    refreshSelectionFromLevel();
  },
  onDelete: (collection, entryId) => {
    const entry = findEntry(collection, entryId);
    if (!entry) return;
    applyCommand(createDeleteCommand({ collection, entry }));
    selection = null;
    inspector.setSelection(null);
  },
});
inspector.open();

function findEntry(collection: CollectionKey, entryId: string): ({ id: string } & Record<string, unknown>) | null {
  const list = (currentSerialized as any)[collection] as ({ id: string } & Record<string, unknown>)[];
  return list.find((entry) => entry.id === entryId) ?? null;
}

function refreshSelectionFromLevel(): void {
  if (!selection) return;
  const entry = findEntry(selection.collection, selection.entry.id);
  if (!entry) {
    selection = null;
    inspector.setSelection(null);
    return;
  }
  selection = { collection: selection.collection, entry };
  inspector.setSelection(selection);
}
```

Hook selection into the `onChange` callback of the command stack so after undo/redo, the inspector reflects current state:
```ts
const commandStack = createCommandStack<SerializedLevelDefinition>(currentSerialized, (nextSerialized) => {
  currentSerialized = nextSerialized;
  currentRuntime = deserializeSerializedLevel(nextSerialized);
  deps.worldVisuals.syncLevel(currentRuntime);
  refreshSelectionFromLevel();
});
```

- [ ] **Step 9.4: Implement click-to-select on world objects**

In the existing `handleLeftClick`, before the placement attempt, first try to select an existing object:

```ts
function handleLeftClick(): void {
  // 1. If placement is armed, place.
  if (placement.getIntent()) {
    const command = placement.tryPlaceAtCrosshair(deps.camera, deps.scene, currentSerialized);
    if (command) applyCommand(command);
    return;
  }
  // 2. Otherwise, raycast for selection
  const raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(0, 0), deps.camera);
  const hits = raycaster.intersectObject(deps.scene, true);
  for (const hit of hits) {
    const forgeId = findForgeObjectId(hit.object);
    if (forgeId) {
      const entry = findEntry(forgeId.collection, forgeId.id);
      if (entry) {
        selection = { collection: forgeId.collection, entry };
        inspector.setSelection(selection);
      }
      return;
    }
  }
  // 3. Miss — deselect
  selection = null;
  inspector.setSelection(null);
}
```

- [ ] **Step 9.5: Tag rendered meshes with `forgeObjectId`**

In `src/render/objects/createWorldVisuals.ts`, every time a mesh is created for an authored object, write a userData marker. Find the existing create-helpers and add at the end of each:

```ts
mesh.userData.forgeObjectId = { collection: "platforms", id: platform.id };
```

(Repeat for each object family: movingPlatforms, pickups, powerups, etc. — every create-helper identified in Task 4.)

- [ ] **Step 9.6: Implement `findForgeObjectId` in the session**

Back in `createForgeSession.ts`:
```ts
import type { Object3D } from "three";

function findForgeObjectId(object: Object3D): { collection: CollectionKey; id: string } | null {
  let current: Object3D | null = object;
  while (current) {
    const marker = current.userData?.forgeObjectId;
    if (marker && typeof marker === "object") return marker;
    current = current.parent;
  }
  return null;
}
```

- [ ] **Step 9.7: Wire the `I` hotkey to toggle the inspector**

In `handleKeyDown`:
```ts
case "KeyI":
  if (inspector.isOpen()) inspector.close();
  else inspector.open();
  return true;
```

- [ ] **Step 9.8: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 9.9: Smoke**

Run: `npm run game`, click `Forge`, press `Q`, pick `Platforms`, click in the world to place one. Click the placed platform — the inspector on the right shows its fields. Change the `position.x` value — the platform moves. Press `Ctrl+Z` — it moves back. Press `Delete` button in the inspector — platform disappears, inspector clears. Press `Ctrl+Z` — it comes back.

- [ ] **Step 9.10: Commit**

```bash
git add src/forge/ src/render/objects/createWorldVisuals.ts
git commit -m "feat: add forge inspector panel with click-to-select and property editing"
```

---

## Task 10: Build↔play toggle + marble suspend/resume + `R` reset run

**Why:** This task is the heart of Forge. Pressing `Tab` flips between build (flycam, gizmo, palette) and play (marble physics live, chase camera re-attached). `R` resets the marble to spawn with a clean run state.

**Files:**
- Modify: `src/forge/createForgeSession.ts` — own the sub-state, suspend/resume marble input, swap camera attachment
- Modify: `src/game/createGame.ts` — expose a way to switch the game's active camera and suspend marble physics input on demand

- [ ] **Step 10.1: Inventory what "the marble" depends on**

Run: `grep -n "playerBody\|marble\|runtimeState\.runningTimer\|run\.timerMs" src/game/createGame.ts | head -40`

Identify: the marble rigid body handle, the chase-camera rig, the input loop that applies forces, the run timer, the collected-pickups set, and the power-up slot state. These are the things Forge has to be able to freeze and thaw.

- [ ] **Step 10.2: Expose a minimal suspend/resume surface on the runtime**

In `src/game/createGame.ts`, add exported helpers on the runtime handle:

```ts
interface RuntimeForgeHooks {
  freezeMarble(): void;  // zero velocity, stop input, freeze timer clocks
  thawMarble(): void;    // resume the normal per-frame input loop
  teleportMarbleToSpawn(): void;
  resetRunState(): void; // clear pickups, timer, powerups, checkpoints, etc.
  getChaseCamera(): PerspectiveCamera;
  setActiveCamera(next: PerspectiveCamera): void; // swap the renderer's active camera
}
```

Attach this to whatever runtime object `createForgeSession` already receives. The implementations wrap the existing code paths:

```ts
function freezeMarble(): void {
  // Zero marble velocity
  currentRuntime.playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  currentRuntime.playerBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
  // Flag the per-frame step to skip applying input forces
  currentRuntime.forgeSuspendMarble = true;
}

function thawMarble(): void {
  currentRuntime.forgeSuspendMarble = false;
}

function teleportMarbleToSpawn(): void {
  const spawn = currentRuntime.level.spawn.position;
  currentRuntime.playerBody.setTranslation({ x: spawn.x, y: spawn.y, z: spawn.z }, true);
  currentRuntime.playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  currentRuntime.playerBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
}

function resetRunState(): void {
  currentRuntime.collectedPickupIds.clear();
  currentRuntime.timerMs = 0;
  currentRuntime.heldPowerup = null;
  currentRuntime.activePowerup = null;
  currentRuntime.checkpointsHit.clear();
  // ... any other per-run fields the existing code uses
}

function setActiveCamera(next: PerspectiveCamera): void {
  currentRuntime.activeCamera = next; // used by renderer.render(scene, activeCamera)
}
```

In the existing per-frame marble-input path, early-return if `forgeSuspendMarble` is true. In `renderer.render` (or wherever the frame is drawn), pass `currentRuntime.activeCamera` as the second argument instead of the hard-coded chase camera.

- [ ] **Step 10.3: Implement the toggle inside the Forge session**

In `src/forge/createForgeSession.ts`, extend `ForgeSessionDeps` to receive the runtime hooks:
```ts
export interface ForgeSessionDeps {
  // ... existing fields
  runtimeHooks: RuntimeForgeHooks;
}
```

Add state + handlers:
```ts
function enterBuild(): void {
  subState = "build";
  deps.runtimeHooks.freezeMarble();
  deps.runtimeHooks.setActiveCamera(flycam.camera);
  hud.setSubState("build");
}

function enterPlay(): void {
  subState = "play";
  deps.runtimeHooks.thawMarble();
  deps.runtimeHooks.setActiveCamera(deps.runtimeHooks.getChaseCamera());
  hud.setSubState("play");
  inspector.close();
  palette.close();
  placement.cancelPlacement();
  hud.setCrosshairArmed(false);
}

function toggleSubState(): void {
  if (subState === "build") enterPlay();
  else enterBuild();
}

function resetRun(): void {
  deps.runtimeHooks.teleportMarbleToSpawn();
  deps.runtimeHooks.resetRunState();
  hud.setMessage("Run reset");
  setTimeout(() => hud.setMessage(null), 1200);
}
```

Start the session in `build`:
```ts
enterBuild();
```

Extend `handleKeyDown`:
```ts
case "Tab":
  toggleSubState();
  return true;
case "KeyR":
  resetRun();
  return true;
```

Also: in play sub-state, the flycam movement keys (`WASD`) must NOT feed the flycam. The existing top-of-handler filter `if (subState !== "build") return false` inside the movement case already handles that — confirm and adjust as needed so movement keys pass through to the normal game input code when in play sub-state.

- [ ] **Step 10.4: Route marble input through the normal game path during Forge play**

The game's existing keydown handler already drives the marble. We want that handler to fire during `mode === "forge"` AND `subState === "play"`, but NOT during `subState === "build"`. Currently Task 5 routes keydown through the Forge session first, and the Forge session only returns `true` for keys it consumed in build mode.

In `createGame.ts`, adjust the top-level keydown routing:
```ts
if (mode === "forge") {
  const consumed = forgeSession?.handleKeyDown(event) ?? false;
  if (consumed) {
    event.preventDefault();
    return;
  }
  // If not consumed AND we're in play sub-state, fall through to the normal game input
  if (forgeSession?.getSubState() !== "play") {
    return; // swallow unhandled keys in build mode
  }
}
// ... existing normal game keydown handler runs here
```

- [ ] **Step 10.5: Suppress time-based object simulation in build mode**

Find the per-frame `stepFrame` function in `createGame.ts`. Add a guard near the top of the gameplay-simulation section:

```ts
const forgeInBuild = mode === "forge" && forgeSession?.getSubState() === "build";
if (!forgeInBuild) {
  // ... existing step: physics, moving platforms, trapdoor cycles, pulse beacons, fans, teleporter cooldowns
}
```

(The flycam's own update still runs because that's driven by the Forge session from the outer frame loop — that stays outside this guard.)

- [ ] **Step 10.6: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 10.7: Smoke**

Run: `npm run game`, click `Forge`, press `Q`, place a platform, press `Q`, place a spawn near the platform, press `Tab`. Marble appears at spawn (already there from level creation), is drivable with `WASD`, falls onto the platform, can jump. Press `Tab` again — flycam returns, everything freezes. Press `R` — marble teleports back to spawn. No console errors.

- [ ] **Step 10.8: Commit**

```bash
git add src/forge/createForgeSession.ts src/game/createGame.ts
git commit -m "feat: add forge build/play toggle with marble suspend/resume and reset"
```

---

## Task 11: Library store — localStorage index + entries + thumbnails

**Why:** Players need to save what they build and come back to it later. This task implements the player-facing library with metadata and thumbnails — the data model the hub screen (Task 12) will render.

**Files:**
- Create: `src/forge/library.ts`
- Modify: `src/forge/createForgeSession.ts` — call `library.saveCurrent(...)` on `Ctrl+S`

- [ ] **Step 11.1: Create `src/forge/library.ts`**

```ts
import {
  cloneSerializedLevel,
  validateSerializedLevelDefinition,
  type SerializedLevelDefinition,
} from "../game/content/serialized/schema";

const INDEX_KEY = "got-motion-forge-library-v1:index";
const ENTRY_PREFIX = "got-motion-forge-library-v1:entry:";
const SCHEMA_VERSION = 1;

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
}

export interface ForgeLibraryEntry extends ForgeLibraryIndexEntry {
  level: SerializedLevelDefinition;
}

export interface LibraryHandle {
  listEntries(): ForgeLibraryIndexEntry[];
  loadEntry(id: string): ForgeLibraryEntry | null;
  saveEntry(input: {
    id?: string;
    name: string;
    author: string;
    level: SerializedLevelDefinition;
    thumbnailDataUrl: string | null;
    status?: "in-progress" | "finished";
    playtimeBestMs?: number | null;
  }): ForgeLibraryIndexEntry;
  renameEntry(id: string, name: string): void;
  deleteEntry(id: string): void;
  updatePlaytimeBest(id: string, playtimeMs: number): void;
}

export function createForgeLibrary(): LibraryHandle {
  function readIndex(): ForgeLibraryIndexEntry[] {
    const raw = window.localStorage.getItem(INDEX_KEY);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return [];
      return parsed.filter((item): item is ForgeLibraryIndexEntry =>
        typeof item === "object" && item && typeof (item as any).id === "string",
      );
    } catch {
      return [];
    }
  }

  function writeIndex(entries: ForgeLibraryIndexEntry[]): void {
    window.localStorage.setItem(INDEX_KEY, JSON.stringify(entries));
  }

  function generateId(): string {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
    return `forge-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  return {
    listEntries() {
      return readIndex().slice().sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    },

    loadEntry(id) {
      const raw = window.localStorage.getItem(ENTRY_PREFIX + id);
      if (!raw) return null;
      try {
        const parsed = JSON.parse(raw) as Partial<ForgeLibraryEntry>;
        if (!parsed.id || !parsed.level) return null;
        const level = validateSerializedLevelDefinition(parsed.level);
        return {
          id: parsed.id,
          name: parsed.name ?? "Untitled",
          author: parsed.author ?? "",
          createdAtMs: parsed.createdAtMs ?? Date.now(),
          updatedAtMs: parsed.updatedAtMs ?? Date.now(),
          thumbnailDataUrl: parsed.thumbnailDataUrl ?? null,
          status: parsed.status === "finished" ? "finished" : "in-progress",
          playtimeBestMs: parsed.playtimeBestMs ?? null,
          schemaVersion: parsed.schemaVersion ?? SCHEMA_VERSION,
          level,
        };
      } catch {
        return null;
      }
    },

    saveEntry(input) {
      const index = readIndex();
      const now = Date.now();
      const id = input.id ?? generateId();
      const existing = index.find((e) => e.id === id);
      const meta: ForgeLibraryIndexEntry = {
        id,
        name: input.name,
        author: input.author,
        createdAtMs: existing?.createdAtMs ?? now,
        updatedAtMs: now,
        thumbnailDataUrl: input.thumbnailDataUrl,
        status: input.status ?? existing?.status ?? "in-progress",
        playtimeBestMs: input.playtimeBestMs ?? existing?.playtimeBestMs ?? null,
        schemaVersion: SCHEMA_VERSION,
      };
      const entry: ForgeLibraryEntry = { ...meta, level: cloneSerializedLevel(input.level) };
      window.localStorage.setItem(ENTRY_PREFIX + id, JSON.stringify(entry));

      const nextIndex = existing
        ? index.map((e) => (e.id === id ? meta : e))
        : [...index, meta];
      writeIndex(nextIndex);
      return meta;
    },

    renameEntry(id, name) {
      const index = readIndex();
      const entry = this.loadEntry(id);
      if (!entry) return;
      entry.name = name;
      entry.updatedAtMs = Date.now();
      window.localStorage.setItem(ENTRY_PREFIX + id, JSON.stringify(entry));
      const nextIndex = index.map((e) => (e.id === id ? { ...e, name, updatedAtMs: entry.updatedAtMs } : e));
      writeIndex(nextIndex);
    },

    deleteEntry(id) {
      const index = readIndex();
      window.localStorage.removeItem(ENTRY_PREFIX + id);
      writeIndex(index.filter((e) => e.id !== id));
    },

    updatePlaytimeBest(id, playtimeMs) {
      const entry = this.loadEntry(id);
      if (!entry) return;
      if (entry.playtimeBestMs != null && entry.playtimeBestMs <= playtimeMs) return;
      entry.playtimeBestMs = playtimeMs;
      entry.updatedAtMs = Date.now();
      window.localStorage.setItem(ENTRY_PREFIX + id, JSON.stringify(entry));
      const index = readIndex().map((e) =>
        e.id === id ? { ...e, playtimeBestMs: entry.playtimeBestMs, updatedAtMs: entry.updatedAtMs } : e,
      );
      writeIndex(index);
    },
  };
}

export function captureThumbnailFromCanvas(canvas: HTMLCanvasElement): string | null {
  try {
    const offscreen = document.createElement("canvas");
    offscreen.width = 320;
    offscreen.height = 180;
    const ctx = offscreen.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(canvas, 0, 0, offscreen.width, offscreen.height);
    return offscreen.toDataURL("image/png");
  } catch {
    return null;
  }
}
```

- [ ] **Step 11.2: Wire `Ctrl+S` into the session**

In `createForgeSession.ts`, add imports:
```ts
import { createForgeLibrary, captureThumbnailFromCanvas, type LibraryHandle } from "./library";
```

Add state:
```ts
const library = createForgeLibrary();
let openEntryId: string | null = null;
let openEntryName: string | null = null;
```

Add a `saveCurrent` method:
```ts
function saveCurrent(): void {
  const name = openEntryName ?? window.prompt("Level name:", "Untitled Forge Level")?.trim();
  if (!name) return;
  const author = (window.localStorage.getItem("got-motion-forge-author") ?? "Anonymous").trim();
  const thumbnail = captureThumbnailFromCanvas(deps.renderer.domElement);
  const meta = library.saveEntry({
    id: openEntryId ?? undefined,
    name,
    author,
    level: currentSerialized,
    thumbnailDataUrl: thumbnail,
  });
  openEntryId = meta.id;
  openEntryName = meta.name;
  hud.setMessage(`Saved: ${meta.name}`);
  setTimeout(() => hud.setMessage(null), 1600);
}
```

Add the hotkey:
```ts
case "KeyS":
  if (event.ctrlKey || event.metaKey) {
    if (event.shiftKey) saveAs();
    else saveCurrent();
    return true;
  }
  return false;
```

Implement `saveAs` similarly but always prompts and creates a new entry:
```ts
function saveAs(): void {
  const name = window.prompt("Save As:", openEntryName ? `${openEntryName} (copy)` : "Untitled Forge Level")?.trim();
  if (!name) return;
  const author = (window.localStorage.getItem("got-motion-forge-author") ?? "Anonymous").trim();
  const thumbnail = captureThumbnailFromCanvas(deps.renderer.domElement);
  const meta = library.saveEntry({
    name,
    author,
    level: currentSerialized,
    thumbnailDataUrl: thumbnail,
  });
  openEntryId = meta.id;
  openEntryName = meta.name;
  hud.setMessage(`Saved As: ${meta.name}`);
  setTimeout(() => hud.setMessage(null), 1600);
}
```

- [ ] **Step 11.3: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 11.4: Smoke**

Run: `npm run game`, click `Forge`, press `Q`, place a platform, press `Ctrl+S`. Prompt asks for a name. Type `Test 1`. HUD confirms `Saved: Test 1`. Open devtools → Application → Local Storage → confirm `got-motion-forge-library-v1:index` contains one entry and `got-motion-forge-library-v1:entry:<id>` contains the level JSON with a thumbnail data URL.

- [ ] **Step 11.5: Commit**

```bash
git add src/forge/library.ts src/forge/createForgeSession.ts
git commit -m "feat: add forge library store with metadata and thumbnails"
```

---

## Task 12: Forge hub landing screen (My Levels + actions)

**Why:** Entering Forge from the main menu should land on a hub screen where the player can start a new level, load a saved one, or import a file. Until this task, entering Forge dropped straight into an empty level.

**Files:**
- Create: `src/forge/ui/hub.ts`
- Modify: `src/game/createGame.ts` — `enterForgeMode` now shows the hub instead of dropping into a session
- Modify: `src/forge/style.css` — hub styles

- [ ] **Step 12.1: Create `src/forge/ui/hub.ts`**

```ts
import { createForgeLibrary, type ForgeLibraryIndexEntry } from "../library";

export interface HubActions {
  onStartNew(template: "blank" | "arena" | "tower" | "copy-campaign"): void;
  onOpenEntry(entryId: string): void;
  onPlayEntry(entryId: string): void;
  onDeleteEntry(entryId: string): void;
  onImportFile(file: File): void;
  onCancel(): void;
}

export interface HubHandle {
  mount(host: HTMLElement): void;
  dispose(): void;
  refresh(): void;
}

export function createForgeHub(actions: HubActions): HubHandle {
  const library = createForgeLibrary();
  let root: HTMLElement | null = null;

  function render(): void {
    if (!root) return;
    const entries = library.listEntries();
    root.innerHTML = `
      <div class="forge-hub__panel">
        <header class="forge-hub__header">
          <h1>Forge</h1>
          <p>Build, save, and playtest your own Got Motion routes.</p>
          <button type="button" data-hub-cancel class="forge-hub__ghost">Back to Main Menu</button>
        </header>

        <section class="forge-hub__section">
          <h2>Start New</h2>
          <div class="forge-hub__templates">
            <button type="button" data-hub-template="blank">Blank</button>
            <button type="button" data-hub-template="arena">Arena Floor</button>
            <button type="button" data-hub-template="tower">Tower</button>
            <button type="button" data-hub-template="copy-campaign">Copy Campaign Route</button>
          </div>
        </section>

        <section class="forge-hub__section">
          <h2>My Levels (${entries.length})</h2>
          <div class="forge-hub__entries">
            ${entries.length === 0 ? `<p class="forge-hub__empty">No saved levels yet.</p>` : ""}
            ${entries.map(renderEntry).join("")}
          </div>
        </section>

        <section class="forge-hub__section">
          <h2>Import</h2>
          <input type="file" accept=".json,.level.json,application/json" data-hub-import />
        </section>
      </div>
    `;

    root.querySelector("[data-hub-cancel]")!.addEventListener("click", () => actions.onCancel());
    root.querySelectorAll<HTMLElement>("[data-hub-template]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const template = btn.dataset.hubTemplate as "blank" | "arena" | "tower" | "copy-campaign";
        actions.onStartNew(template);
      });
    });
    root.querySelectorAll<HTMLElement>("[data-hub-entry]").forEach((card) => {
      const id = card.dataset.hubEntry!;
      card.querySelector("[data-hub-open]")?.addEventListener("click", () => actions.onOpenEntry(id));
      card.querySelector("[data-hub-play]")?.addEventListener("click", () => actions.onPlayEntry(id));
      card.querySelector("[data-hub-delete]")?.addEventListener("click", () => {
        if (window.confirm(`Delete "${entries.find((e) => e.id === id)?.name}"?`)) {
          actions.onDeleteEntry(id);
        }
      });
    });
    const importEl = root.querySelector<HTMLInputElement>("[data-hub-import]");
    importEl?.addEventListener("change", () => {
      const file = importEl.files?.[0];
      if (file) actions.onImportFile(file);
    });
  }

  function renderEntry(entry: ForgeLibraryIndexEntry): string {
    const date = new Date(entry.updatedAtMs).toLocaleString();
    const thumb = entry.thumbnailDataUrl
      ? `<img src="${entry.thumbnailDataUrl}" alt="${entry.name} thumbnail" />`
      : `<div class="forge-hub__thumb-placeholder">No preview</div>`;
    return `
      <article class="forge-hub__entry" data-hub-entry="${entry.id}">
        <div class="forge-hub__thumb">${thumb}</div>
        <div class="forge-hub__entry-body">
          <h3>${escapeHtml(entry.name)}</h3>
          <p class="forge-hub__meta">${escapeHtml(entry.author || "Anonymous")} · ${date}</p>
          <p class="forge-hub__meta">${entry.status === "finished" ? "Finished" : "In progress"}${entry.playtimeBestMs != null ? ` · best ${(entry.playtimeBestMs / 1000).toFixed(2)}s` : ""}</p>
          <div class="forge-hub__entry-actions">
            <button type="button" data-hub-open>Open</button>
            <button type="button" data-hub-play>Play</button>
            <button type="button" data-hub-delete class="forge-hub__danger">Delete</button>
          </div>
        </div>
      </article>
    `;
  }

  return {
    mount(host) {
      root = document.createElement("div");
      root.className = "forge-hub";
      host.appendChild(root);
      render();
    },
    dispose() {
      root?.remove();
      root = null;
    },
    refresh() {
      render();
    },
  };
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}
```

- [ ] **Step 12.2: Extend `src/forge/style.css`**

```css
.forge-hub {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 48px 24px;
  background: rgba(8, 10, 16, 0.9);
  overflow-y: auto;
  z-index: 70;
  pointer-events: auto;
}

.forge-hub__panel {
  width: min(960px, 100%);
  color: #e8ecf6;
  font-family: inherit;
}

.forge-hub__header h1 {
  margin: 0 0 4px;
  font-size: 28px;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.forge-hub__header p {
  margin: 0 0 12px;
  color: #9aa3bc;
}

.forge-hub__ghost {
  padding: 6px 12px;
  background: transparent;
  border: 1px solid #3a4056;
  border-radius: 6px;
  color: #e8ecf6;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}

.forge-hub__section {
  margin-top: 32px;
}

.forge-hub__section h2 {
  margin: 0 0 12px;
  font-size: 14px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: #9aa3bc;
}

.forge-hub__templates {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}

.forge-hub__templates button {
  padding: 18px 12px;
  background: #11141c;
  border: 1px solid #2a2f3d;
  border-radius: 10px;
  color: #e8ecf6;
  cursor: pointer;
  font: inherit;
  font-weight: 500;
}

.forge-hub__templates button:hover {
  border-color: #4058ff;
}

.forge-hub__entries {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 14px;
}

.forge-hub__entry {
  display: flex;
  flex-direction: column;
  background: #11141c;
  border: 1px solid #2a2f3d;
  border-radius: 10px;
  overflow: hidden;
}

.forge-hub__thumb {
  aspect-ratio: 16 / 9;
  background: #070a12;
  display: flex;
  align-items: center;
  justify-content: center;
}

.forge-hub__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.forge-hub__thumb-placeholder {
  color: #5a6485;
  font-size: 12px;
}

.forge-hub__entry-body {
  padding: 12px;
}

.forge-hub__entry-body h3 {
  margin: 0 0 4px;
  font-size: 15px;
}

.forge-hub__meta {
  margin: 0;
  font-size: 11px;
  color: #9aa3bc;
}

.forge-hub__entry-actions {
  display: flex;
  gap: 6px;
  margin-top: 10px;
}

.forge-hub__entry-actions button {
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

.forge-hub__entry-actions button:hover {
  background: #222838;
}

.forge-hub__danger {
  background: #331a1e !important;
  border-color: #6a2a30 !important;
  color: #f8c6c8 !important;
}

.forge-hub__empty {
  color: #5a6485;
  font-size: 12px;
}
```

- [ ] **Step 12.3: Refactor `enterForgeMode` to show the hub first**

In `createGame.ts`:

```ts
let forgeHub: HubHandle | null = null;

function enterForgeMode(): void {
  mode = "forge";
  forgeHub = createForgeHub({
    onStartNew: (template) => {
      forgeHub?.dispose();
      forgeHub = null;
      startForgeSession(createSerializedLevelFromTemplate(template));
    },
    onOpenEntry: (id) => {
      const entry = createForgeLibrary().loadEntry(id);
      if (!entry) return;
      forgeHub?.dispose();
      forgeHub = null;
      startForgeSession(entry.level, { openEntryId: entry.id, openEntryName: entry.name });
    },
    onPlayEntry: (id) => {
      const entry = createForgeLibrary().loadEntry(id);
      if (!entry) return;
      forgeHub?.dispose();
      forgeHub = null;
      startForgeSession(entry.level, { openEntryId: entry.id, openEntryName: entry.name, immediatePlay: true });
    },
    onDeleteEntry: (id) => {
      createForgeLibrary().deleteEntry(id);
      forgeHub?.refresh();
    },
    onImportFile: async (file) => {
      const text = await file.text();
      try {
        const level = validateSerializedLevelDefinition(JSON.parse(text));
        const meta = createForgeLibrary().saveEntry({
          name: file.name.replace(/\.(level\.)?json$/i, ""),
          author: "Imported",
          level,
          thumbnailDataUrl: null,
        });
        forgeHub?.refresh();
      } catch (error) {
        window.alert(`Failed to import: ${(error as Error).message}`);
      }
    },
    onCancel: () => {
      forgeHub?.dispose();
      forgeHub = null;
      exitForgeMode();
    },
  });
  forgeHub.mount(currentRuntime.hudRoot);
}

function startForgeSession(level: SerializedLevelDefinition, options: { openEntryId?: string; openEntryName?: string; immediatePlay?: boolean } = {}): void {
  const runtimeLevel = deserializeSerializedLevel(level);
  currentRuntime.worldVisuals.syncLevel(runtimeLevel);
  currentRuntime.level = runtimeLevel;

  forgeSession = createForgeSession({
    camera: currentRuntime.camera,
    scene: currentRuntime.scene,
    renderer: currentRuntime.renderer,
    hudHost: currentRuntime.hudRoot,
    worldVisuals: currentRuntime.worldVisuals,
    level: runtimeLevel,
    serializedLevel: level,
    runtimeHooks: buildForgeRuntimeHooks(),
    openEntryId: options.openEntryId,
    openEntryName: options.openEntryName,
    onExit: () => {
      forgeSession?.dispose();
      forgeSession = null;
      enterForgeMode(); // back to hub
    },
  });

  if (options.immediatePlay) {
    forgeSession.enterPlaySubState();
  }

  currentRuntime.renderer.domElement.addEventListener("click", requestForgePointerLock);
}
```

Extend `ForgeSessionDeps` to accept `openEntryId?`, `openEntryName?`, and expose `enterPlaySubState()` on the handle.

Also: `exitForgeMode` now fully exits Forge (all the way out to the main menu) — differentiate from `onExit` in the session which should return to the hub.

- [ ] **Step 12.4: Add a placeholder `createSerializedLevelFromTemplate`**

For this task, all four templates return the empty level. Task 13 fills in Arena / Tower / Copy from campaign.

```ts
function createSerializedLevelFromTemplate(_template: "blank" | "arena" | "tower" | "copy-campaign"): SerializedLevelDefinition {
  return createEmptySerializedLevel();
}
```

- [ ] **Step 12.5: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 12.6: Smoke**

Run: `npm run game`, click `Forge`. Hub screen shows with `Start New` / `My Levels` / `Import` sections. Click `Blank`. Drops into Forge session with an empty level. Press `M` — returns to hub (not main menu). Click `Back to Main Menu` — returns to title. Re-enter Forge, click on a saved level from Task 11, click `Open`. Session loads that level. Click `Delete` on a saved level — gone.

- [ ] **Step 12.7: Commit**

```bash
git add src/forge/ui/hub.ts src/forge/style.css src/game/createGame.ts src/forge/createForgeSession.ts
git commit -m "feat: add forge hub landing screen with my-levels browser"
```

---

## Task 13: Templates — Blank, Arena, Tower, Copy from campaign

**Why:** Starting from a blank canvas is often the worst way to begin creative work. Templates give players a running start and the "copy a campaign route" template is the single most-requested feature for anyone who wants to remix existing content.

**Files:**
- Create: `src/forge/templates.ts`
- Modify: `src/game/createGame.ts` — `createSerializedLevelFromTemplate` routes to `templates.ts`
- Modify: `src/forge/ui/hub.ts` — `Copy Campaign Route` template prompts for which route

- [ ] **Step 13.1: Create `src/forge/templates.ts`**

```ts
import {
  createEmptySerializedLevel,
  cloneSerializedLevel,
  type SerializedLevelDefinition,
} from "../game/content/serialized/schema";
import { serializedLevelLibrary } from "../game/content/serialized/registry";

export type ForgeTemplateKey = "blank" | "arena" | "tower";

export function createBlankTemplate(): SerializedLevelDefinition {
  return createEmptySerializedLevel();
}

export function createArenaTemplate(): SerializedLevelDefinition {
  const level = createEmptySerializedLevel();
  level.id = "forge-arena-start";
  level.name = "Arena";
  level.platforms.push({
    id: "arena-floor",
    position: { x: 0, y: 0, z: 0 },
    size: { x: 40, y: 1, z: 40 },
    color: "#2a3040",
  } as any);
  level.spawn.position = { x: 0, y: 2, z: -15 };
  level.goal.position = { x: 0, y: 2, z: 15 };
  level.goal.radius = 2;
  return level;
}

export function createTowerTemplate(): SerializedLevelDefinition {
  const level = createEmptySerializedLevel();
  level.id = "forge-tower-start";
  level.name = "Tower";
  for (let i = 0; i < 8; i++) {
    level.platforms.push({
      id: `tower-ring-${i}`,
      position: { x: Math.cos(i * 0.8) * 6, y: i * 3, z: Math.sin(i * 0.8) * 6 },
      size: { x: 4, y: 0.5, z: 4 },
      color: "#1f2a3b",
    } as any);
  }
  level.spawn.position = { x: 6, y: 2, z: 0 };
  level.goal.position = { x: Math.cos(7 * 0.8) * 6, y: 7 * 3 + 2, z: Math.sin(7 * 0.8) * 6 };
  return level;
}

export function listCampaignTemplates(): { id: string; name: string }[] {
  return serializedLevelLibrary.map((item) => ({ id: item.id, name: item.name }));
}

export function createCampaignCopyTemplate(sourceId: string): SerializedLevelDefinition | null {
  const source = serializedLevelLibrary.find((item) => item.id === sourceId);
  if (!source) return null;
  const clone = cloneSerializedLevel(source.serialized);
  clone.id = `${source.id}-forge-copy`;
  clone.name = `${source.name} (Forge copy)`;
  return clone;
}
```

(The `as any` casts on platform objects match the shape used by the existing level schema; adjust to the real `PlatformConfig` type when implementing. Check the schema to confirm the exact shape.)

- [ ] **Step 13.2: Wire templates into `createGame.ts`**

Replace the placeholder `createSerializedLevelFromTemplate`:

```ts
import {
  createBlankTemplate,
  createArenaTemplate,
  createTowerTemplate,
  createCampaignCopyTemplate,
  listCampaignTemplates,
} from "./forge/templates";

function createSerializedLevelFromTemplate(template: "blank" | "arena" | "tower" | "copy-campaign"): SerializedLevelDefinition | null {
  switch (template) {
    case "blank": return createBlankTemplate();
    case "arena": return createArenaTemplate();
    case "tower": return createTowerTemplate();
    case "copy-campaign": {
      const options = listCampaignTemplates();
      const labels = options.map((o, i) => `${i + 1}. ${o.name}`).join("\n");
      const choice = window.prompt(`Copy which route?\n${labels}\n\nEnter number:`, "1");
      if (!choice) return null;
      const index = parseInt(choice, 10) - 1;
      if (!Number.isFinite(index) || index < 0 || index >= options.length) return null;
      return createCampaignCopyTemplate(options[index].id);
    }
  }
}
```

Adjust the hub `onStartNew` handler to handle `null` returns (user cancelled):

```ts
onStartNew: (template) => {
  const level = createSerializedLevelFromTemplate(template);
  if (!level) return;
  forgeHub?.dispose();
  forgeHub = null;
  startForgeSession(level);
},
```

- [ ] **Step 13.3: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 13.4: Smoke**

Run: `npm run game`, click `Forge`, click `Arena Floor`. Session loads with a 40x40 floor, a spawn at one edge, and a goal at the other. Press `Tab` — marble falls onto the floor and can roll to the goal. Return to hub, click `Copy Campaign Route`, type `1`. Session loads the first built-in route.

- [ ] **Step 13.5: Commit**

```bash
git add src/forge/templates.ts src/game/createGame.ts
git commit -m "feat: add forge templates (blank, arena, tower, copy from campaign)"
```

---

## Task 14: Autosave — rolling session snapshot with recovery prompt

**Why:** If the player's browser crashes or they close the tab, they shouldn't lose their in-progress work. Autosave writes the current level to a dedicated `localStorage` key 1.4 seconds after every edit. On re-entering Forge, a recovery prompt offers restore.

**Files:**
- Create: `src/forge/autosave.ts`
- Modify: `src/forge/createForgeSession.ts` — rearm autosave on every `level-changed` event
- Modify: `src/forge/ui/hub.ts` — show recovery banner at top if autosave exists

- [ ] **Step 14.1: Create `src/forge/autosave.ts`**

```ts
import {
  validateSerializedLevelDefinition,
  type SerializedLevelDefinition,
} from "../game/content/serialized/schema";

const AUTOSAVE_KEY = "got-motion-forge-autosave-v1:session";

export interface ForgeAutosaveSnapshot {
  savedAtMs: number;
  openEntryId: string | null;
  openEntryName: string | null;
  level: SerializedLevelDefinition;
}

export function saveForgeAutosave(snapshot: ForgeAutosaveSnapshot): void {
  try {
    window.localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(snapshot));
  } catch {
    // Quota — drop silently; UI can surface a warning in a later task
  }
}

export function loadForgeAutosave(): ForgeAutosaveSnapshot | null {
  const raw = window.localStorage.getItem(AUTOSAVE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<ForgeAutosaveSnapshot>;
    if (typeof parsed.savedAtMs !== "number" || !parsed.level) return null;
    return {
      savedAtMs: parsed.savedAtMs,
      openEntryId: parsed.openEntryId ?? null,
      openEntryName: parsed.openEntryName ?? null,
      level: validateSerializedLevelDefinition(parsed.level),
    };
  } catch {
    return null;
  }
}

export function clearForgeAutosave(): void {
  window.localStorage.removeItem(AUTOSAVE_KEY);
}
```

- [ ] **Step 14.2: Rearm autosave in the session**

In `createForgeSession.ts`, import the helpers and add an autosave timer:

```ts
import { saveForgeAutosave, clearForgeAutosave } from "./autosave";

const AUTOSAVE_DELAY_MS = 1400;
let autosaveTimer: number | null = null;

function rearmAutosave(): void {
  if (autosaveTimer !== null) window.clearTimeout(autosaveTimer);
  autosaveTimer = window.setTimeout(() => {
    saveForgeAutosave({
      savedAtMs: Date.now(),
      openEntryId,
      openEntryName,
      level: currentSerialized,
    });
  }, AUTOSAVE_DELAY_MS);
}
```

Extend the command stack's `onChange` callback to call `rearmAutosave()`:

```ts
const commandStack = createCommandStack<SerializedLevelDefinition>(currentSerialized, (nextSerialized) => {
  currentSerialized = nextSerialized;
  currentRuntime = deserializeSerializedLevel(nextSerialized);
  deps.worldVisuals.syncLevel(currentRuntime);
  refreshSelectionFromLevel();
  rearmAutosave();
});
```

Clear autosave on session dispose:
```ts
function dispose(): void {
  if (autosaveTimer !== null) window.clearTimeout(autosaveTimer);
  flycam.dispose();
  hud.dispose();
  inspector.dispose();
  palette.dispose();
}
```

Also clear autosave after a successful manual save (same as the external editor does):
```ts
function saveCurrent(): void {
  // ... existing save logic
  clearForgeAutosave();
}
```

- [ ] **Step 14.3: Show recovery banner on the hub**

In `src/forge/ui/hub.ts`, at the top of `render`:

```ts
import { loadForgeAutosave, clearForgeAutosave } from "../autosave";

// ...

const autosave = loadForgeAutosave();
const banner = autosave
  ? `
    <div class="forge-hub__banner">
      <p>Autosave from ${new Date(autosave.savedAtMs).toLocaleString()} found.</p>
      <button type="button" data-hub-recover>Restore</button>
      <button type="button" data-hub-discard>Discard</button>
    </div>
  `
  : "";
```

Insert `${banner}` into the hub panel HTML after the header.

Wire the buttons:
```ts
if (autosave) {
  root.querySelector("[data-hub-recover]")?.addEventListener("click", () => {
    clearForgeAutosave();
    actions.onRecoverAutosave(autosave);
  });
  root.querySelector("[data-hub-discard]")?.addEventListener("click", () => {
    clearForgeAutosave();
    render();
  });
}
```

Extend `HubActions` with `onRecoverAutosave(snapshot: ForgeAutosaveSnapshot): void`.

Handle it in `createGame.ts`:
```ts
onRecoverAutosave: (snapshot) => {
  forgeHub?.dispose();
  forgeHub = null;
  startForgeSession(snapshot.level, {
    openEntryId: snapshot.openEntryId ?? undefined,
    openEntryName: snapshot.openEntryName ?? undefined,
  });
},
```

- [ ] **Step 14.4: Add banner styles**

Append to `src/forge/style.css`:
```css
.forge-hub__banner {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 16px;
  padding: 12px 16px;
  background: #1e2a18;
  border: 1px solid #4a6a2a;
  border-radius: 8px;
  color: #d2f2a8;
  font-size: 12px;
}

.forge-hub__banner button {
  padding: 4px 10px;
  background: #2a3a1a;
  border: 1px solid #4a6a2a;
  border-radius: 6px;
  color: #d2f2a8;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
}
```

- [ ] **Step 14.5: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 14.6: Smoke**

Run: `npm run game`, enter Forge, place a few platforms, wait 2 seconds, then refresh the page (don't use `Ctrl+S`). Re-enter Forge. Recovery banner shows `Autosave from <time> found`. Click `Restore`. The platforms are back exactly as placed.

- [ ] **Step 14.7: Commit**

```bash
git add src/forge/autosave.ts src/forge/createForgeSession.ts src/forge/ui/hub.ts src/forge/style.css src/game/createGame.ts
git commit -m "feat: add forge session autosave with hub recovery banner"
```

---

## Task 15: File import/export — `.level.json` download + upload

**Why:** Players need to move creations between machines (one house → laptop), share via Discord/email, and drop Forge levels into `src/game/content/serialized/levels/` to ship them as built-in routes.

**Files:**
- Modify: `src/forge/createForgeSession.ts` — `Ctrl+E` downloads current level, `Ctrl+O` opens a file picker to replace current
- Modify: `src/forge/ui/hub.ts` — per-entry `Download` button (import is already done in Task 12)

- [ ] **Step 15.1: Add download helper**

In `createForgeSession.ts`:
```ts
function downloadCurrentLevel(): void {
  const name = openEntryName ?? currentSerialized.id ?? "untitled-forge-level";
  const blob = new Blob([JSON.stringify(currentSerialized, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name}.level.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  hud.setMessage(`Exported: ${link.download}`);
  setTimeout(() => hud.setMessage(null), 1800);
}
```

Bind `Ctrl+E` in `handleKeyDown`:
```ts
case "KeyE":
  if (event.ctrlKey || event.metaKey) {
    downloadCurrentLevel();
    return true;
  }
  return false;
```

- [ ] **Step 15.2: Add upload helper**

```ts
function openFileReplace(): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".json,.level.json,application/json";
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const validated = validateSerializedLevelDefinition(parsed);
      currentSerialized = cloneSerializedLevel(validated);
      currentRuntime = deserializeSerializedLevel(currentSerialized);
      deps.worldVisuals.syncLevel(currentRuntime);
      commandStack.clear();
      selection = null;
      inspector.setSelection(null);
      openEntryId = null;
      openEntryName = file.name.replace(/\.(level\.)?json$/i, "");
      hud.setMessage(`Loaded: ${file.name}`);
      setTimeout(() => hud.setMessage(null), 1800);
    } catch (error) {
      window.alert(`Failed to open file: ${(error as Error).message}`);
    }
  });
  input.click();
}
```

Bind `Ctrl+O`:
```ts
case "KeyO":
  if (event.ctrlKey || event.metaKey) {
    openFileReplace();
    return true;
  }
  return false;
```

Add imports at the top of the file:
```ts
import { cloneSerializedLevel, validateSerializedLevelDefinition } from "../game/content/serialized/schema";
```

- [ ] **Step 15.3: Add per-entry `Download` button in the hub**

In `src/forge/ui/hub.ts`, extend `HubActions`:
```ts
onDownloadEntry(entryId: string): void;
```

In `renderEntry`, add a `Download` button to the actions row:
```html
<button type="button" data-hub-download>Download</button>
```

Wire it:
```ts
card.querySelector("[data-hub-download]")?.addEventListener("click", () => actions.onDownloadEntry(id));
```

Handle it in `createGame.ts`:
```ts
onDownloadEntry: (id) => {
  const entry = createForgeLibrary().loadEntry(id);
  if (!entry) return;
  const blob = new Blob([JSON.stringify(entry.level, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${entry.name.replace(/\s+/g, "-")}.level.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
},
```

- [ ] **Step 15.4: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 15.5: Smoke**

Run: `npm run game`, enter Forge, create a level with a few platforms, press `Ctrl+E`. A `.level.json` file downloads. Open it in a text editor — it contains the serialized level. Return to the hub, click `Import`, pick the downloaded file — a new library entry appears with the same content. In Forge session, press `Ctrl+O`, pick the same file — the level replaces the current one.

- [ ] **Step 15.6: Commit**

```bash
git add src/forge/createForgeSession.ts src/forge/ui/hub.ts src/game/createGame.ts
git commit -m "feat: add forge file import/export via .level.json"
```

---

## Task 16: Validation warnings + save/play gates

**Why:** The player can build things that don't round-trip through the serialized schema — missing spawn, orphaned teleporter pair, duplicate ids. They need a clear warning pill surfaced in the HUD, the save flow needs to prompt for confirmation, and the hub's `Play` button needs to disable for invalid entries.

**Files:**
- Create: `src/forge/validation.ts`
- Modify: `src/forge/createForgeSession.ts` — run validator after every command, show warnings in HUD
- Modify: `src/forge/ui/hud.ts` — warning pill element
- Modify: `src/forge/ui/hub.ts` — disable `Play` button on invalid entries
- Modify: `src/forge/style.css` — warning pill styles

- [ ] **Step 16.1: Create `src/forge/validation.ts`**

```ts
import {
  validateSerializedLevelDefinition,
  type SerializedLevelDefinition,
} from "../game/content/serialized/schema";

export interface ForgeValidationResult {
  schemaValid: boolean;
  playable: boolean;
  messages: string[];
}

export function validateForgeLevel(level: SerializedLevelDefinition): ForgeValidationResult {
  const messages: string[] = [];
  let schemaValid = true;

  try {
    validateSerializedLevelDefinition(level);
  } catch (error) {
    schemaValid = false;
    messages.push(`Schema: ${(error as Error).message}`);
  }

  // Playability checks — only meaningful if schema-valid
  if (schemaValid) {
    if (!level.spawn?.position) messages.push("No spawn placed.");
    if (!level.goal?.position) messages.push("No goal placed.");
  }

  const playable = schemaValid && messages.length === 0;
  return { schemaValid, playable, messages };
}
```

- [ ] **Step 16.2: Run the validator after every level change**

In `createForgeSession.ts`, add a call inside the `onChange` callback:
```ts
import { validateForgeLevel, type ForgeValidationResult } from "./validation";

// ...
let lastValidation: ForgeValidationResult = validateForgeLevel(currentSerialized);

const commandStack = createCommandStack<SerializedLevelDefinition>(currentSerialized, (nextSerialized) => {
  currentSerialized = nextSerialized;
  currentRuntime = deserializeSerializedLevel(nextSerialized);
  deps.worldVisuals.syncLevel(currentRuntime);
  refreshSelectionFromLevel();
  rearmAutosave();
  lastValidation = validateForgeLevel(nextSerialized);
  hud.setValidation(lastValidation);
});
```

Expose validation on the session handle for the hub to read when deciding play-button state:
```ts
getValidation: () => lastValidation,
```

- [ ] **Step 16.3: Add warning pill to the HUD**

In `src/forge/ui/hud.ts`, append HTML:
```html
<div class="forge-hud__warning" data-forge-warning hidden></div>
```

Expose `setValidation`:
```ts
const warningEl = root.querySelector<HTMLElement>("[data-forge-warning]")!;

// ...
setValidation(result: ForgeValidationResult) {
  if (result.messages.length === 0) {
    warningEl.hidden = true;
    return;
  }
  warningEl.hidden = false;
  warningEl.dataset.tone = result.schemaValid ? "warn" : "error";
  warningEl.textContent = result.messages[0];
},
```

(Add the import for `ForgeValidationResult` at the top of `hud.ts` and include the method in `ForgeHudHandle`.)

- [ ] **Step 16.4: Gate Save to Library on schema-invalid levels**

In `createForgeSession.ts`:
```ts
function saveCurrent(): void {
  if (!lastValidation.schemaValid) {
    if (!window.confirm(`Level has schema errors:\n\n${lastValidation.messages.join("\n")}\n\nSave anyway?`)) {
      return;
    }
  }
  // ... existing save logic
}
```

Same for `saveAs`.

- [ ] **Step 16.5: Disable `Play` on invalid hub entries**

In `src/forge/ui/hub.ts`, when rendering entries, validate each entry's level and disable the Play button if not playable. This requires `loadEntry` per card — acceptable for small libraries.

```ts
import { validateForgeLevel } from "../validation";

// inside renderEntry — before the action row, compute:
const fullEntry = createForgeLibrary().loadEntry(entry.id);
const validation = fullEntry ? validateForgeLevel(fullEntry.level) : null;
const playDisabled = !validation?.playable;
```

Render conditional disabled state:
```html
<button type="button" data-hub-play ${playDisabled ? "disabled" : ""}>Play</button>
```

- [ ] **Step 16.6: Style the warning pill**

Append to `src/forge/style.css`:
```css
.forge-hud__warning {
  position: absolute;
  top: 50%;
  left: 50%;
  margin-top: 24px;
  transform: translate(-50%, 0);
  padding: 6px 14px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 500;
}

.forge-hud__warning[data-tone="warn"] {
  background: rgba(180, 140, 20, 0.85);
  color: #fff7d2;
}

.forge-hud__warning[data-tone="error"] {
  background: rgba(200, 40, 50, 0.9);
  color: #fff0f1;
}

.forge-hub__entry-actions button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
```

- [ ] **Step 16.7: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 16.8: Smoke**

Run: `npm run game`, enter Forge, start a `Blank` template. HUD warning pill shows `No spawn placed.` (or similar). Place a spawn — warning updates to the next issue or clears. Place a goal — warning clears. Press `Ctrl+S` to save. Return to hub, the saved entry has an enabled `Play` button. Create another blank level, press `Ctrl+S` without placing anything — confirm prompt fires with the schema messages.

- [ ] **Step 16.9: Commit**

```bash
git add src/forge/validation.ts src/forge/createForgeSession.ts src/forge/ui/hud.ts src/forge/ui/hub.ts src/forge/style.css
git commit -m "feat: add forge validation warnings and save/play gates"
```

---

## Task 17: Unsaved-changes guard (beforeunload + navigation prompts)

**Why:** Players lose work when they forget to save and accidentally close the tab, hit the main-menu button, or open a different library entry. This task adds the standard "unsaved changes" prompts.

**Files:**
- Modify: `src/forge/createForgeSession.ts` — track a `dirty` flag, add a `beforeunload` listener, expose `hasUnsavedChanges`
- Modify: `src/game/createGame.ts` — check the flag before transitioning out of Forge

- [ ] **Step 17.1: Track dirty state in the session**

In `createForgeSession.ts`:
```ts
let dirty = false;
```

In the command stack `onChange` callback, set `dirty = true`:
```ts
const commandStack = createCommandStack<SerializedLevelDefinition>(currentSerialized, (nextSerialized) => {
  // ... existing handling
  dirty = true;
});
```

In `saveCurrent` and `saveAs`, after a successful save:
```ts
dirty = false;
```

Expose on the handle:
```ts
hasUnsavedChanges: () => dirty,
```

- [ ] **Step 17.2: Add `beforeunload` listener**

At the top of `createForgeSession` factory:
```ts
const beforeUnloadHandler = (event: BeforeUnloadEvent): string | void => {
  if (dirty) {
    event.preventDefault();
    event.returnValue = "You have unsaved Forge changes.";
    return "You have unsaved Forge changes.";
  }
};
window.addEventListener("beforeunload", beforeUnloadHandler);
```

In `dispose`:
```ts
window.removeEventListener("beforeunload", beforeUnloadHandler);
```

- [ ] **Step 17.3: Prompt on exit to hub or main menu**

In `createGame.ts`, wrap the `exitForgeMode` path and the session `onExit` callback with a check:

```ts
function confirmDiscardIfDirty(): boolean {
  if (!forgeSession?.hasUnsavedChanges()) return true;
  return window.confirm("You have unsaved Forge changes. Leave anyway?");
}

function exitForgeMode(): void {
  if (!confirmDiscardIfDirty()) return;
  // ... existing cleanup
}
```

In the session `onExit` handler (returning to hub):
```ts
onExit: () => {
  if (!confirmDiscardIfDirty()) return;
  forgeSession?.dispose();
  forgeSession = null;
  enterForgeMode();
},
```

- [ ] **Step 17.4: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 17.5: Smoke**

Run: `npm run game`, enter Forge, place a platform (don't save), press `M`. Browser confirm prompt fires. Cancel — session stays. Click `Save As` via `Ctrl+Shift+S`, save. Press `M` — no prompt, clean exit to hub. Reopen the entry, place another platform, close the tab. Browser shows `Leave site?` native prompt.

- [ ] **Step 17.6: Commit**

```bash
git add src/forge/createForgeSession.ts src/game/createGame.ts
git commit -m "feat: add forge unsaved-changes guard for tab close and navigation"
```

---

## Task 18: Complexity meter + final HUD polish

**Why:** Heavy Forge levels can tank framerate. Players deserve a visible signal so they understand trade-offs. Also: final HUD polish (undo/redo counter, selection count, save hint when dirty).

**Files:**
- Modify: `src/forge/ui/hud.ts` — add complexity counter, undo/redo indicators, dirty indicator
- Modify: `src/forge/createForgeSession.ts` — push counts into the HUD on every level change
- Modify: `src/forge/style.css` — new HUD sections

- [ ] **Step 18.1: Extend the HUD**

In `src/forge/ui/hud.ts`, add to the HTML:
```html
<div class="forge-hud__meters">
  <div class="forge-hud__meter" data-forge-complexity>0 objects</div>
  <div class="forge-hud__meter" data-forge-undo>Undo: 0</div>
  <div class="forge-hud__meter" data-forge-dirty hidden>Unsaved</div>
</div>
```

Expose setters:
```ts
setComplexity(count: number) {
  const el = root.querySelector<HTMLElement>("[data-forge-complexity]")!;
  el.textContent = `${count} objects`;
  el.dataset.load = count > 600 ? "extreme" : count > 300 ? "heavy" : "ok";
},
setUndoDepth(undo: number, redo: number) {
  root.querySelector<HTMLElement>("[data-forge-undo]")!.textContent = `Undo ${undo} · Redo ${redo}`;
},
setDirty(dirty: boolean) {
  (root.querySelector<HTMLElement>("[data-forge-dirty]")!).hidden = !dirty;
},
```

- [ ] **Step 18.2: Push counts from the session**

In `createForgeSession.ts`, compute complexity on level change:

```ts
function computeComplexity(level: SerializedLevelDefinition): number {
  return (
    level.platforms.length +
    level.movingPlatforms.length +
    level.pickups.length +
    level.powerups.length +
    level.timeBonuses.length +
    level.bumpers.length +
    level.trapdoors.length +
    level.fans.length +
    level.pulseBeacons.length +
    level.teleporters.length +
    level.boostPads.length +
    level.flowVolumes.length +
    level.hazards.length +
    level.movingHazards.length +
    level.checkpoints.length +
    (level.eggs?.length ?? 0) +
    (level.magnets?.length ?? 0)
  );
}

// In the onChange callback:
hud.setComplexity(computeComplexity(nextSerialized));
hud.setUndoDepth(commandStack.undoDepth(), commandStack.redoDepth());
hud.setDirty(dirty);
```

Also call these once on initial session setup so the HUD has correct values before the first edit.

- [ ] **Step 18.3: Style the meters**

Append to `src/forge/style.css`:
```css
.forge-hud__meters {
  position: absolute;
  top: 16px;
  left: 16px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.forge-hud__meter {
  padding: 4px 10px;
  background: rgba(0, 0, 0, 0.55);
  border-radius: 6px;
  font-size: 11px;
  color: #e8ecf6;
}

.forge-hud__meter[data-load="heavy"] {
  background: rgba(180, 140, 20, 0.85);
  color: #fff7d2;
}

.forge-hud__meter[data-load="extreme"] {
  background: rgba(200, 40, 50, 0.9);
  color: #fff0f1;
}

[data-forge-dirty] {
  background: rgba(180, 90, 20, 0.85) !important;
  color: #ffe1c2 !important;
}
```

- [ ] **Step 18.4: Build**

Run: `npm run build`
Expected: passes.

- [ ] **Step 18.5: Smoke**

Run: `npm run game`, enter Forge, place 5 platforms. HUD top-left shows `5 objects · Undo 5 · Redo 0 · Unsaved`. Press `Ctrl+Z` twice — shows `3 objects · Undo 3 · Redo 2`. Save. The `Unsaved` pill hides.

- [ ] **Step 18.6: Commit**

```bash
git add src/forge/ui/hud.ts src/forge/createForgeSession.ts src/forge/style.css
git commit -m "feat: add forge complexity meter and HUD undo/dirty indicators"
```

---

## Task 19: End-to-end verification harness and docs/DEVLOG.md entry

**Why:** The spec calls for deterministic browser verification following the project's existing conventions. This task builds a harness script that drives the core Forge loop end-to-end and writes a summary to `output/forge-e2e-verify/`, plus adds a `docs/DEVLOG.md` entry documenting the ship.

**Files:**
- Create: `output/forge-e2e-verify/playtest.mjs` (gitignored — local only)
- Modify: `docs/DEVLOG.md` — add a `2026-04-12 - Forge Mode Ship` entry
- Modify: `src/game/createGame.ts` — ensure `render_game_to_text` exposes the Forge telemetry the harness needs

- [ ] **Step 19.1: Confirm telemetry shape**

Verify that `render_game_to_text()` returns a `forge` object with at minimum:
```ts
forge: {
  subState: "build" | "play",
  flycam: { x: number; y: number; z: number },
  undoDepth: number,
  redoDepth: number,
  complexity: number,
  dirty: boolean,
  openEntryName: string | null,
  validation: { schemaValid: boolean; playable: boolean; messages: string[] },
  library: { entryCount: number },
}
```

Extend the `RenderGameToTextResult` type and the implementation to include any fields not yet exposed (validation, library.entryCount, complexity). Reuse existing session accessors.

- [ ] **Step 19.2: Create the harness**

Create `output/forge-e2e-verify/playtest.mjs`:

```js
import { chromium } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
mkdirSync(__dirname, { recursive: true });

const PORT = process.env.FORGE_PORT || "4173";
const URL = `http://127.0.0.1:${PORT}/`;

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const page = await context.newPage();

const steps = [];
async function step(name, fn) {
  try {
    const result = await fn();
    steps.push({ name, ok: true, result });
  } catch (error) {
    steps.push({ name, ok: false, error: String(error) });
    throw error;
  }
}

await page.goto(URL);
await page.waitForSelector("canvas");
await page.waitForFunction(() => window.render_game_to_text !== undefined);

// Open Forge from main menu
await step("open-forge", async () => {
  await page.evaluate(() => {
    const forge = document.querySelector("[data-nav='forge']");
    if (forge) forge.click();
    else throw new Error("forge nav not found");
  });
  return await page.evaluate(() => window.render_game_to_text());
});

// Start blank template
await step("start-blank", async () => {
  await page.click("[data-hub-template='blank']");
  await page.waitForFunction(() => window.render_game_to_text().forge?.subState === "build");
  return await page.evaluate(() => window.render_game_to_text());
});

// Place a platform via palette
await step("place-platform", async () => {
  await page.keyboard.press("q");
  await page.click("[data-collection='platforms']");
  await page.click("canvas", { position: { x: 640, y: 500 } });
  await page.waitForFunction(() => window.render_game_to_text().forge?.complexity >= 1);
  return await page.evaluate(() => window.render_game_to_text());
});

// Undo + redo
await step("undo-redo", async () => {
  await page.keyboard.press("Control+z");
  const afterUndo = await page.evaluate(() => window.render_game_to_text().forge);
  await page.keyboard.press("Control+Shift+z");
  const afterRedo = await page.evaluate(() => window.render_game_to_text().forge);
  return { afterUndo, afterRedo };
});

// Toggle to play
await step("enter-play", async () => {
  await page.keyboard.press("Tab");
  await page.waitForFunction(() => window.render_game_to_text().forge?.subState === "play");
  return await page.evaluate(() => window.render_game_to_text());
});

// Drive forward briefly
await step("drive-forward", async () => {
  await page.keyboard.down("w");
  await page.evaluate(() => window.advanceTime(1000));
  await page.keyboard.up("w");
  return await page.evaluate(() => window.render_game_to_text());
});

// Back to build and save
await step("save", async () => {
  await page.keyboard.press("Tab");
  page.once("dialog", async (dialog) => { await dialog.accept("E2E Test Level"); });
  await page.keyboard.press("Control+s");
  await page.waitForFunction(() => window.render_game_to_text().forge?.openEntryName === "E2E Test Level");
  return await page.evaluate(() => window.render_game_to_text());
});

// Exit forge
await step("exit", async () => {
  await page.keyboard.press("m");
  // Dirty flag should now be clean, no confirm
  await page.waitForFunction(() => window.render_game_to_text().mode !== "forge");
  return await page.evaluate(() => window.render_game_to_text());
});

await page.screenshot({ path: join(__dirname, "final.png") });
writeFileSync(join(__dirname, "summary.json"), JSON.stringify({ steps }, null, 2));

await browser.close();
console.log(steps.map((s) => `${s.ok ? "PASS" : "FAIL"} ${s.name}`).join("\n"));
```

Note: the click coordinates `640, 500` target the visible floor of the arena template; adjust if the blank template's raycast misses (no scene geometry would land placement at the default 20-unit fallback, which the harness still accepts).

- [ ] **Step 19.3: Expose `data-nav` and `data-collection` attributes in the DOM**

For the harness selectors above to work, make sure:
- The main-menu nav entries in `createCampaignOverlay.ts` each set `data-nav="<id>"` — add if missing.
- The palette tiles in `src/forge/ui/palette.ts` each set `data-collection="<key>"` — add if missing.

Tiny changes, one attribute each.

- [ ] **Step 19.4: Run the harness**

Install Playwright if it isn't already: `npm install -D playwright` then `npx playwright install chromium`.

Start the preview server:
```bash
npm run build && npm run preview:game -- --port 4173 &
```

Run:
```bash
node output/forge-e2e-verify/playtest.mjs
```

Expected: all steps print `PASS`. `output/forge-e2e-verify/summary.json` contains step-by-step telemetry, `final.png` shows the hub screen after exiting Forge.

- [ ] **Step 19.5: Add a `docs/DEVLOG.md` entry**

Append to `docs/DEVLOG.md`:

```markdown
## 2026-04-12 - Forge Mode Ship (single-player authoring)

- Scope:
  - built the in-game Forge authoring mode described in `docs/design/specs/2026-04-12-forge-mode-design.md`
  - followed the bite-sized task plan in `docs/design/plans/2026-04-12-forge-mode.md`
  - deferred community hosting and multiplayer lobbies to their own future specs
- Major changes:
  - new `src/forge/` folder with flycam, placement, palette, inspector, command stack, library, autosave, validation, hub, hud
  - `objectSchema.ts` and `prefabs.ts` moved to `src/shared/` so the external editor and Forge share one source of truth
  - extracted `src/shared/transformGizmo.ts`
  - external editor gizmo hotkeys migrated `W/E/R` → `1/2/3`
  - `createWorldVisuals.syncLevel` added so edit mutations reconcile the real game's meshes and physics bodies
  - new `"forge"` top-level mode in `createGame.ts` with a main-menu Forge destination
- Verification:
  - `npm run build` passes
  - `output/forge-e2e-verify/playtest.mjs` exercises the full loop: open hub → blank template → place platform → undo/redo → Tab to play → drive → Tab to build → save → exit
  - results captured in `output/forge-e2e-verify/summary.json` and `output/forge-e2e-verify/final.png`
- Notes / next:
  - ready for community hosting spec (upload a library entry to a backend of choice, 2 slots per user, browse/play others)
  - ready for multiplayer lobby spec (netcode design + lobby host brings their local level)
```

- [ ] **Step 19.6: Commit**

```bash
git add docs/DEVLOG.md src/game/createGame.ts src/ui/createCampaignOverlay.ts src/forge/ui/palette.ts
git commit -m "chore: document forge mode ship with e2e verification"
```

---

## Self-review and spec coverage

Running the plan against each section of `docs/design/specs/2026-04-12-forge-mode-design.md`:

| Spec section | Covered by |
|---|---|
| 1. Architecture and integration | Tasks 1, 2, 4, 5 |
| 2. Session model (edit↔play toggle) | Tasks 6, 10 |
| 3. Flycam, input, and hotkeys | Tasks 6, 8, 9, 10, 15 |
| 4. Object palette and placement | Tasks 8, 9 |
| 5. Library, persistence, undo stack | Tasks 7, 11, 12, 13, 14, 15 |
| 6. Validation, safety, edge cases | Tasks 16, 17 |
| 7. Code organization, reuse, testing | Tasks 1–3 (shared), 18 (HUD polish), 19 (verification) |

Every spec section has at least one implementing task. The seven main design sections map onto the nineteen bite-sized implementation tasks without gaps.

**Placeholder scan:** no `TBD`, no `implement later`, no `add appropriate error handling`, no `similar to Task N`. Every step that changes code shows the code.

**Type consistency:** The method names in the session handle (`applyCommand`, `undo`, `redo`, `getUndoDepth`, `getRedoDepth`, `getLevel`, `getSubState`, `getFlycamPosition`, `enterPlaySubState`, `hasUnsavedChanges`, `getValidation`, `handleLeftClick`, `handleKeyDown`, `handleKeyUp`, `handleMouseMove`, `handlePointerLockChange`, `update`, `dispose`) are used consistently across tasks 6, 7, 8, 9, 10, 11, 14, 16, 17. The HUD handle's methods (`setSubState`, `setMessage`, `setCrosshairArmed`, `setValidation`, `setComplexity`, `setUndoDepth`, `setDirty`, `dispose`) are likewise consistent. Command stack methods (`apply`, `undo`, `redo`, `canUndo`, `canRedo`, `undoDepth`, `redoDepth`, `clear`) and library methods (`listEntries`, `loadEntry`, `saveEntry`, `renameEntry`, `deleteEntry`, `updatePlaytimeBest`) are defined in one place and used from there.

**Scope check:** single subsystem (in-game Forge + local library + file I/O). Community hosting and multiplayer are explicitly excluded per the spec's "Non-goals" section and get future specs.

Plan is ready for execution.
