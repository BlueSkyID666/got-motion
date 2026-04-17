# Forge Authoring Ergonomics Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add four author-facing ergonomic features to Forge (history scrubber, measure tool, align/distribute, save-as-user-prefab) per the 2026-04-17 design spec.

**Architecture:** All new code lives in `src/forge/`. The command stack is extended (not replaced) with history access + jumpTo and two new bulk commands. Four features are added as five independent commits that each land the feature behind a refresh of the shared smoke test. No schema or campaign changes.

**Tech Stack:** TypeScript + Three.js + Rapier (existing). Testing: Playwright smoke (`tests/forge-smoke.mjs`) + typecheck (`npx tsc --noEmit`). No unit test framework is introduced — pure modules are exercised end-to-end by smoke.

---

## Reference context for every task

- Spec: `docs/superpowers/specs/2026-04-17-forge-ergonomics-design.md`
- Typecheck: `npx tsc --noEmit` (expected: zero output)
- Smoke: `npm run test:smoke` (expected: `N/N steps passed`)
- Debug surface: `window.render_game_to_text()` returns a JSON blob. Under `forge.*` we extend with new fields per phase.
- Commit style: Conventional commits (`feat(forge): ...`, `refactor(forge): ...`). Co-author trailer is added automatically by the session author; leave it off here.

## File map

**New files:**
- `src/forge/history.ts`
- `src/forge/tools/types.ts`
- `src/forge/tools/measureTool.ts`
- `src/forge/tools/alignActions.ts`
- `src/forge/prefabs/userLibrary.ts`
- `src/forge/ui/historyPanel.ts`
- `src/forge/ui/measureOverlay.ts`
- `src/forge/ui/savePrefabDialog.ts`

**Extended files:**
- `src/forge/commands.ts` — `getHistory()`, `jumpTo()`, `createMoveMultipleCommand`, `createPlaceMultipleCommand`, smarter composite label.
- `src/forge/createForgeSession.ts` — active-tool state, new getters, hook tools into pointer/key dispatch, mount new UI.
- `src/forge/ui/hud.ts` — active-tool chip, align toolbar, history-panel toggle chip, measure-overlay mount point.
- `src/forge/ui/palette.ts` — `My Prefabs` category sourced from `userLibrary.ts`.
- `src/forge/ui/inspector.ts` — `Save as Prefab…` header button.
- `src/forge/style.css` — styles for all new overlays.
- `src/game/createGame.ts` — additional `forge.*` fields in `render_game_to_text`.
- `tests/forge-smoke.mjs` — four new smoke steps.

---

## Phase 1 — Command stack extension (refactor)

Goal: add the minimum stack-level primitives the other phases need. No user-visible change. One commit.

### Task 1.1: `getHistory()` + `jumpTo()` on `createCommandStack`

**Files:**
- Modify: `src/forge/commands.ts:37-93`

- [ ] **Step 1: Extend the `CommandStackHandle` interface**

In `src/forge/commands.ts` replace the current `CommandStackHandle` interface with:

```ts
export interface HistoryEntry {
  label: string;
}

export interface CommandStackHandle<L = LevelDefinition> {
  apply(command: ForgeCommand<L>): void;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  undoDepth(): number;
  redoDepth(): number;
  getLevel(): L;
  clear(): void;
  getHistory(): { undo: readonly HistoryEntry[]; redo: readonly HistoryEntry[] };
  jumpTo(offsetFromCurrent: number): void;
}
```

- [ ] **Step 2: Implement `getHistory` and `jumpTo`**

Add inside the existing `createCommandStack` body, before the `return` block:

```ts
function getHistory() {
  // `undoStack` is oldest-first; UI wants most-recent-first for "above current".
  const undo = undoStack.map((entry) => ({ label: entry.command.label })).reverse();
  // `redoStack` is next-to-redo on top; UI wants nearest-to-current first.
  const redo = redoStack.map((entry) => ({ label: entry.command.label })).reverse();
  return { undo, redo };
}

function jumpTo(offsetFromCurrent: number): void {
  if (offsetFromCurrent < 0) {
    const steps = Math.min(-offsetFromCurrent, undoStack.length);
    for (let i = 0; i < steps; i++) undo();
  } else if (offsetFromCurrent > 0) {
    const steps = Math.min(offsetFromCurrent, redoStack.length);
    for (let i = 0; i < steps; i++) redo();
  }
}
```

Then extend the returned object:

```ts
return {
  apply,
  undo,
  redo,
  canUndo: () => undoStack.length > 0,
  canRedo: () => redoStack.length > 0,
  undoDepth: () => undoStack.length,
  redoDepth: () => redoStack.length,
  getLevel: () => current,
  clear: () => {
    undoStack.length = 0;
    redoStack.length = 0;
  },
  getHistory,
  jumpTo,
};
```

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 1.2: Smarter composite label

**Files:**
- Modify: `src/forge/commands.ts:264-282` (`createCompositeCommand`)

- [ ] **Step 1: Replace the composite factory's label logic**

Replace the existing `createCompositeCommand` body with:

```ts
export function createCompositeCommand(payload: CompositePayload): ForgeCommand<any> {
  return {
    label: collapseCompositeLabel(payload),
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

function collapseCompositeLabel(payload: CompositePayload): string {
  // Caller-supplied explicit label wins.
  if (payload.label && payload.label.trim().length > 0) return payload.label;
  const subs = payload.commands;
  if (subs.length === 0) return "Empty change";
  const firstPrefix = subs[0].label.split(" ").slice(0, 2).join(" ");
  const allMatch = subs.every((c) => c.label.startsWith(firstPrefix));
  if (allMatch && subs.length > 1) return `${firstPrefix} × ${subs.length}`;
  return `${subs.length} changes`;
}
```

Note: existing call sites already pass a non-empty `label`. The fallback kicks in only when callers explicitly pass `""`.

- [ ] **Step 2: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 1.3: `createMoveMultipleCommand` and `createPlaceMultipleCommand`

**Files:**
- Modify: `src/forge/commands.ts` (append to end of file, before any default export if present)

- [ ] **Step 1: Add the two factory functions**

Append to `src/forge/commands.ts`:

```ts
// ---------------------------------------------------------------------------
// MoveMultiple command — bulk position updates (align/distribute/multi-drag)
// ---------------------------------------------------------------------------

export interface MoveMultiplePayload {
  moves: Array<{
    collection: CollectionKey;
    entryId: string;
    fromPosition: [number, number, number];
    toPosition: [number, number, number];
  }>;
  label?: string;
}

export function createMoveMultipleCommand(payload: MoveMultiplePayload): ForgeCommand<any> {
  const label = payload.label ?? `Move × ${payload.moves.length}`;
  return {
    label,
    apply(level) {
      let current = level;
      for (const move of payload.moves) {
        current = replaceEntry(current, move.collection, move.entryId, (entry) =>
          setAtPath(entry, ["position"], move.toPosition),
        );
      }
      return current;
    },
    revert(level) {
      let current = level;
      for (let i = payload.moves.length - 1; i >= 0; i--) {
        const move = payload.moves[i];
        current = replaceEntry(current, move.collection, move.entryId, (entry) =>
          setAtPath(entry, ["position"], move.fromPosition),
        );
      }
      return current;
    },
  };
}

// ---------------------------------------------------------------------------
// PlaceMultiple command — bulk add (user-prefab placement)
// ---------------------------------------------------------------------------

export interface PlaceMultiplePayload {
  entries: Array<{ collection: CollectionKey; entry: unknown }>;
  label?: string;
}

export function createPlaceMultipleCommand(payload: PlaceMultiplePayload): ForgeCommand<any> {
  const label = payload.label ?? `Place × ${payload.entries.length}`;
  // Track references so revert can find them by identity even if the level
  // has been mutated by other composites in the interim.
  const placedRefs: Array<{ collection: CollectionKey; ref: unknown }> = [];
  return {
    label,
    apply(level) {
      let current = level;
      placedRefs.length = 0;
      for (const { collection, entry } of payload.entries) {
        const arr = current[collection] as unknown[];
        const next = [...arr, entry];
        current = { ...current, [collection]: next };
        placedRefs.push({ collection, ref: entry });
      }
      return current;
    },
    revert(level) {
      let current = level;
      for (let i = placedRefs.length - 1; i >= 0; i--) {
        const { collection, ref } = placedRefs[i];
        const arr = current[collection] as unknown[];
        const idx = arr.indexOf(ref);
        if (idx === -1) continue;
        const next = [...arr];
        next.splice(idx, 1);
        current = { ...current, [collection]: next };
      }
      return current;
    },
  };
}
```

- [ ] **Step 2: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

- [ ] **Step 3: Run smoke**

Run: `npm run test:smoke`
Expected: all steps pass (behavior is unchanged).

- [ ] **Step 4: Commit**

```bash
git add src/forge/commands.ts
git commit -m "refactor(forge): extend command stack with history access + composite move

Adds getHistory() + jumpTo() to the CommandStack handle so a visible
scrubber UI can read command labels and navigate the stack. Smarter
composite-label fallback collapses homogeneous sub-commands to
'\u003cprefix\u003e × N' and mixed bags to 'N changes'. Adds
createMoveMultipleCommand + createPlaceMultipleCommand primitives that
the coming align/distribute and user-prefab features will use to emit
a single undo step per bulk mutation. No user-visible behavior change."
```

---

## Phase 2 — History scrubber

Goal: visible, clickable command history. One commit.

### Task 2.1: Debug surface — `forge.history` + `forge.objectCount`

**Files:**
- Modify: `src/forge/createForgeSession.ts` (add getters near other getters)
- Modify: `src/game/createGame.ts:2258-2278`

- [ ] **Step 1: Add getters to `ForgeSessionHandle`**

In `src/forge/createForgeSession.ts`, find the exported `ForgeSessionHandle` type and add:

```ts
getObjectCount(): number;
getHistory(): { undo: readonly { label: string }[]; redo: readonly { label: string }[] };
```

- [ ] **Step 2: Implement the getters**

In the returned handle object inside `createForgeSession`, add:

```ts
getObjectCount: () => {
  const level = commandStack.getLevel() as any;
  let n = 0;
  for (const key of [
    "platforms", "movingPlatforms", "pickups", "powerups", "timeBonuses",
    "bumpers", "trapdoors", "fans", "pulseBeacons", "teleporters",
    "boostPads", "flowVolumes", "hazards", "movingHazards", "checkpoints",
    "eggs", "magnets",
  ] as const) {
    const arr = level[key];
    if (Array.isArray(arr)) n += arr.length;
  }
  return n;
},
getHistory: () => commandStack.getHistory(),
```

Extract the collections array to a module-scope const and export it — reused by the prefab-placement code in Phase 5:

```ts
export const FORGE_COLLECTION_KEYS = [
  "platforms", "movingPlatforms", "pickups", "powerups", "timeBonuses",
  "bumpers", "trapdoors", "fans", "pulseBeacons", "teleporters",
  "boostPads", "flowVolumes", "hazards", "movingHazards", "checkpoints",
  "eggs", "magnets",
] as const;
export type ForgeCollectionKey = typeof FORGE_COLLECTION_KEYS[number];
```

Then `getObjectCount` iterates over `FORGE_COLLECTION_KEYS` instead of an inline array literal.

- [ ] **Step 3: Extend `render_game_to_text` forge block**

In `src/game/createGame.ts:2261-2277`, change the returned `forge` object to also include:

```ts
objectCount: forgeSession.getObjectCount(),
history: forgeSession.getHistory(),
```

- [ ] **Step 4: Run typecheck + smoke**

Run: `npx tsc --noEmit && npm run test:smoke`
Expected: typecheck clean, all smoke steps pass. Fields are additive.

### Task 2.2: Smoke step for history scrubber (failing, used to drive implementation)

**Files:**
- Modify: `tests/forge-smoke.mjs` (add new step between "Tab toggles play → build" and "Forge writes an autosave snapshot after edits")

- [ ] **Step 1: Add the smoke step body**

After the existing `"Tab toggles play → build"` step, insert:

```js
await step("History scrubber jumps to earlier and later states", async () => {
  // Ensure build mode. If we're in play (from the previous step), Tab back.
  const mode = await page.evaluate(
    () => JSON.parse(window.render_game_to_text()).forge.subState,
  );
  if (mode === "play") await page.keyboard.press("Tab");
  await page.waitForFunction(
    () => JSON.parse(window.render_game_to_text()).forge.subState === "build",
    null,
    { timeout: 3000 },
  );

  const before = await page.evaluate(
    () => JSON.parse(window.render_game_to_text()).forge.objectCount,
  );

  // Place three platforms via the palette's Enter-picks-first flow.
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("KeyQ");
    await page.waitForSelector(".forge-palette:not([hidden])", { timeout: 2000 });
    await page.keyboard.type("platform");
    await page.keyboard.press("Enter");
    // Ghost preview arms; a canvas click places the object.
    const canvas = await page.$("canvas");
    const box = await canvas.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    // Small wait for the command to flush.
    await page.waitForTimeout(80);
  }

  const afterPlace = await page.evaluate(
    () => JSON.parse(window.render_game_to_text()).forge.objectCount,
  );
  if (afterPlace !== before + 3) {
    throw new Error(`expected ${before + 3} after placing 3 platforms, got ${afterPlace}`);
  }

  // Open the scrubber with H.
  await page.keyboard.press("KeyH");
  await page.waitForSelector(".forge-history", { timeout: 2000 });

  // Click the row for the first placement (undo=3 back from current).
  await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll(".forge-history__row"));
    // Rows above the current cursor represent undoable entries.
    // The oldest (original placement) is the last row in the undo block.
    const undoRows = rows.filter((r) => r.dataset.side === "undo");
    const oldest = undoRows[undoRows.length - 1];
    oldest.click();
  });

  await page.waitForFunction(
    (expected) => JSON.parse(window.render_game_to_text()).forge.objectCount === expected,
    before,
    { timeout: 2000 },
  );

  // Click the tail redo row — restore all three.
  await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll(".forge-history__row"));
    const redoRows = rows.filter((r) => r.dataset.side === "redo");
    const newest = redoRows[redoRows.length - 1];
    newest.click();
  });

  await page.waitForFunction(
    (expected) => JSON.parse(window.render_game_to_text()).forge.objectCount === expected,
    before + 3,
    { timeout: 2000 },
  );

  // Close the scrubber.
  await page.keyboard.press("KeyH");
});
```

- [ ] **Step 2: Run smoke — expect this step to FAIL**

Run: `npm run test:smoke`
Expected: the new step fails (`.forge-history` selector times out — no UI exists yet). Earlier steps still pass.

### Task 2.3: `src/forge/history.ts` — cursor state & jump helper

**Files:**
- Create: `src/forge/history.ts`

- [ ] **Step 1: Write the module**

```ts
import type { CommandStackHandle, HistoryEntry } from "./commands";

// Thin adapter around the CommandStack that emits change events each time
// the effective cursor moves. The panel UI subscribes via `onChange`.

export interface HistoryView {
  undo: readonly HistoryEntry[];
  redo: readonly HistoryEntry[];
}

export interface HistoryControllerHandle {
  getView(): HistoryView;
  jumpBy(offset: number): void;
  onChange(listener: (view: HistoryView) => void): () => void;
  emit(): void;
  dispose(): void;
}

export function createHistoryController(stack: CommandStackHandle): HistoryControllerHandle {
  const listeners = new Set<(view: HistoryView) => void>();

  function getView(): HistoryView {
    return stack.getHistory();
  }

  function emit(): void {
    const view = getView();
    for (const l of listeners) l(view);
  }

  return {
    getView,
    jumpBy(offset) {
      stack.jumpTo(offset);
      emit();
    },
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit,
    dispose() {
      listeners.clear();
    },
  };
}
```

- [ ] **Step 2: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 2.4: `src/forge/ui/historyPanel.ts` — collapsible scrubber

**Files:**
- Create: `src/forge/ui/historyPanel.ts`

- [ ] **Step 1: Write the panel module**

```ts
import type { HistoryControllerHandle, HistoryView } from "../history";

const OPEN_STORAGE_KEY = "got-motion-forge-history-open-v1";

export interface HistoryPanelHandle {
  setOpen(open: boolean): void;
  toggle(): void;
  isOpen(): boolean;
  dispose(): void;
}

export function createHistoryPanel(
  host: HTMLElement,
  controller: HistoryControllerHandle,
): HistoryPanelHandle {
  const root = document.createElement("aside");
  root.className = "forge-history";
  root.hidden = !loadOpen();
  root.innerHTML = `
    <header class="forge-history__header">
      <h2>History</h2>
      <button type="button" class="forge-history__close" aria-label="Close history">\u00d7</button>
    </header>
    <div class="forge-history__rows" data-history-rows></div>
    <footer class="forge-history__footer">
      <span><kbd>H</kbd> toggle</span>
      <span><kbd>\u2191 \u2193</kbd> step</span>
    </footer>
  `;
  host.appendChild(root);

  const rowsEl = root.querySelector<HTMLElement>("[data-history-rows]")!;
  const closeBtn = root.querySelector<HTMLButtonElement>(".forge-history__close")!;
  closeBtn.addEventListener("click", () => setOpen(false));

  function render(view: HistoryView): void {
    const rows: string[] = [];
    // Undo stack (above current). Render oldest-first so the scrubber reads
    // top-to-bottom like a timeline.
    const undoList = [...view.undo].reverse();
    for (let i = 0; i < undoList.length; i++) {
      const offset = -(undoList.length - i);
      rows.push(
        `<button type="button" class="forge-history__row" data-side="undo" data-offset="${offset}">${escape(undoList[i].label)}</button>`,
      );
    }
    rows.push(`<div class="forge-history__current">\u2014 current \u2014</div>`);
    // Redo stack — nearest-to-current first in view.redo, flip for visual order.
    const redoList = [...view.redo].reverse();
    for (let i = 0; i < redoList.length; i++) {
      const offset = i + 1;
      rows.push(
        `<button type="button" class="forge-history__row" data-side="redo" data-offset="${offset}">${escape(redoList[i].label)}</button>`,
      );
    }
    rowsEl.innerHTML = rows.join("");
  }

  rowsEl.addEventListener("click", (event) => {
    const btn = (event.target as HTMLElement | null)?.closest<HTMLElement>(".forge-history__row");
    if (!btn) return;
    const offset = Number(btn.dataset.offset);
    if (Number.isFinite(offset) && offset !== 0) controller.jumpBy(offset);
  });

  const unsubscribe = controller.onChange(render);
  render(controller.getView());

  function loadOpen(): boolean {
    try { return window.localStorage.getItem(OPEN_STORAGE_KEY) === "1"; } catch { return false; }
  }
  function saveOpen(open: boolean): void {
    try { window.localStorage.setItem(OPEN_STORAGE_KEY, open ? "1" : "0"); } catch { /* ignore */ }
  }

  function setOpen(open: boolean): void {
    root.hidden = !open;
    saveOpen(open);
  }

  return {
    setOpen,
    toggle: () => setOpen(root.hidden),
    isOpen: () => !root.hidden,
    dispose: () => {
      unsubscribe();
      root.remove();
    },
  };
}

function escape(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}
```

- [ ] **Step 2: Add styles to `src/forge/style.css`**

Append:

```css
.forge-history {
  position: absolute;
  top: 80px;
  right: 16px;
  width: 260px;
  max-height: calc(100vh - 160px);
  background: rgba(18, 21, 29, 0.92);
  border: 1px solid #2a2f3d;
  border-radius: 10px;
  color: #e8ecf6;
  font-size: 12px;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  z-index: 70;
  backdrop-filter: blur(4px);
}
.forge-history[hidden] { display: none; }
.forge-history__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 12px;
  border-bottom: 1px solid #22252f;
}
.forge-history__header h2 {
  margin: 0;
  font-size: 12px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: #9ac1ff;
}
.forge-history__close {
  background: none;
  border: none;
  color: #7a8098;
  cursor: pointer;
  font-size: 16px;
}
.forge-history__rows {
  display: flex;
  flex-direction: column;
  overflow-y: auto;
  padding: 4px 0;
}
.forge-history__row {
  background: transparent;
  border: none;
  color: #c0c7da;
  text-align: left;
  padding: 6px 12px;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.forge-history__row[data-side="redo"] { color: #7a8098; }
.forge-history__row:hover { background: rgba(64, 88, 255, 0.15); color: #e8ecf6; }
.forge-history__current {
  padding: 4px 12px;
  font-size: 10px;
  letter-spacing: 0.08em;
  color: #4058ff;
  text-align: center;
  border-top: 1px dashed #2a2f3d;
  border-bottom: 1px dashed #2a2f3d;
  margin: 2px 0;
}
.forge-history__footer {
  display: flex;
  justify-content: space-between;
  padding: 6px 12px;
  border-top: 1px solid #22252f;
  font-size: 10px;
  color: #7a8098;
}
.forge-history__footer kbd {
  background: #1a1e29;
  border: 1px solid #2a2f3d;
  border-radius: 3px;
  padding: 1px 4px;
}
```

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output (module isn't mounted yet, but compiles).

### Task 2.5: Wire the scrubber into the session

**Files:**
- Modify: `src/forge/createForgeSession.ts`

- [ ] **Step 1: Import the new modules**

Near the other `src/forge/` imports in `createForgeSession.ts`:

```ts
import { createHistoryController, type HistoryControllerHandle } from "./history";
import { createHistoryPanel, type HistoryPanelHandle } from "./ui/historyPanel";
```

- [ ] **Step 2: Create the controller + panel at session init**

In the session-setup block, after `commandStack` is created, add:

```ts
const historyController: HistoryControllerHandle = createHistoryController(commandStack);
const historyPanel: HistoryPanelHandle = createHistoryPanel(hudHost, historyController);
```

And anywhere the code currently calls `commandStack.apply/undo/redo` (search the file for those three symbols and identify the 5–10 call sites), follow the call with `historyController.emit();` so the panel re-renders on any stack change. The existing `updateHud` function is a good single place to hook it — if `updateHud` already runs after every mutation, call `historyController.emit()` at the top of it.

- [ ] **Step 3: Add the `H` hotkey**

Inside the session's keydown handler (search for the existing `event.code === "KeyQ"` or `"KeyR"` branch), add an `"KeyH"` branch that calls `historyPanel.toggle()` when the menu mode is closed and the palette is not open. Copy the guard pattern of an existing hotkey to keep conflict-avoidance consistent.

- [ ] **Step 4: Dispose on session teardown**

In the `dispose()` method of the session handle, add:

```ts
historyPanel.dispose();
historyController.dispose();
```

- [ ] **Step 5: Add the HUD chip**

In `src/forge/ui/hud.ts`, extend the inner `innerHTML` to include a new chip after `[data-forge-undo]`:

```html
<button type="button" class="forge-hud__history-chip" data-forge-history-chip>History</button>
```

Extend `ForgeHudHandle` with:

```ts
onHistoryChipClick(handler: () => void): void;
```

And implement it inside `createForgeHud`:

```ts
const historyChip = root.querySelector<HTMLButtonElement>("[data-forge-history-chip]")!;
let historyClick: (() => void) | null = null;
historyChip.addEventListener("click", () => historyClick?.());
// ...in the returned object:
onHistoryChipClick(handler) { historyClick = handler; },
```

In `createForgeSession.ts`, during session init, call `hud.onHistoryChipClick(() => historyPanel.toggle())`.

- [ ] **Step 6: Style the chip**

Append to `src/forge/style.css`:

```css
.forge-hud__history-chip {
  background: rgba(18, 21, 29, 0.8);
  border: 1px solid #2a2f3d;
  border-radius: 6px;
  color: #9ac1ff;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  padding: 4px 10px;
}
.forge-hud__history-chip:hover { border-color: #4058ff; color: #e8ecf6; }
```

- [ ] **Step 7: Run typecheck + smoke**

Run: `npx tsc --noEmit && npm run test:smoke`
Expected: typecheck clean; history smoke step passes; all other steps still pass.

- [ ] **Step 8: Commit**

```bash
git add src/forge/commands.ts src/forge/history.ts src/forge/ui/historyPanel.ts src/forge/ui/hud.ts src/forge/createForgeSession.ts src/forge/style.css src/game/createGame.ts tests/forge-smoke.mjs
git commit -m "feat(forge): command history scrubber

Visible, clickable command history. Press H or the HUD chip to open a
collapsible panel that lists recent commands with labels. Clicking any
row jumps the stack to that point; Ctrl+Z/Shift+Ctrl+Z still work as
single-step. render_game_to_text gains forge.history and
forge.objectCount for test access. Smoke covers place-3 → jump back →
jump forward."
```

---

## Phase 3 — Measure tool

Goal: two-click ruler with a world-space line and a HUD readout. One commit.

### Task 3.1: Debug fields — `forge.activeTool` + `forge.measure`

**Files:**
- Modify: `src/forge/createForgeSession.ts`
- Modify: `src/game/createGame.ts:2258-2278`

- [ ] **Step 1: Add session state**

In `createForgeSession`, near other `let` state, add:

```ts
let activeToolId: "none" | "measure" = "none";
let measureState:
  | { a: [number, number, number]; b: [number, number, number]; distance: number }
  | null = null;
```

Extend `ForgeSessionHandle` with:

```ts
getActiveTool(): "none" | "measure";
setActiveTool(id: "none" | "measure"): void;
getMeasure(): { a: [number, number, number]; b: [number, number, number]; distance: number } | null;
```

- [ ] **Step 2: Implement the getters/setter (stubs for now)**

```ts
getActiveTool: () => activeToolId,
setActiveTool: (id) => { activeToolId = id; /* full impl in Task 3.4 */ },
getMeasure: () => measureState,
```

- [ ] **Step 3: Extend `render_game_to_text` forge block**

Add to the returned forge object in `src/game/createGame.ts`:

```ts
activeTool: forgeSession.getActiveTool(),
measure: forgeSession.getMeasure(),
```

- [ ] **Step 4: Run typecheck + smoke**

Run: `npx tsc --noEmit && npm run test:smoke`
Expected: all existing steps still pass (fields are null/none for now).

### Task 3.2: Smoke step for measure tool (failing)

**Files:**
- Modify: `tests/forge-smoke.mjs`

- [ ] **Step 1: Insert the step after the history scrubber step**

```js
await step("Measure tool reports distance between two canvas clicks", async () => {
  // Click the Measure HUD chip to arm the tool.
  await page.waitForSelector("[data-forge-measure-chip]", { timeout: 2000 });
  await page.click("[data-forge-measure-chip]");
  await page.waitForFunction(
    () => JSON.parse(window.render_game_to_text()).forge.activeTool === "measure",
    null,
    { timeout: 2000 },
  );

  const canvas = await page.$("canvas");
  const box = await canvas.boundingBox();
  // Click two points roughly on the ground plane, offset horizontally.
  const y = box.y + box.height * 0.65;
  await page.mouse.click(box.x + box.width * 0.40, y);
  await page.waitForTimeout(80);
  await page.mouse.click(box.x + box.width * 0.60, y);
  await page.waitForTimeout(80);

  const measure = await page.evaluate(
    () => JSON.parse(window.render_game_to_text()).forge.measure,
  );
  if (!measure || typeof measure.distance !== "number" || measure.distance <= 0) {
    throw new Error(`expected a positive distance, got ${JSON.stringify(measure)}`);
  }
  // Overlay DOM shows the distance.
  const overlayText = await page.textContent(".forge-measure-overlay");
  if (!overlayText || !/Δ\s+\d+\.\d+/.test(overlayText)) {
    throw new Error(`expected measure overlay text, got '${overlayText}'`);
  }
  // Disarm.
  await page.click("[data-forge-measure-chip]");
  await page.waitForFunction(
    () => JSON.parse(window.render_game_to_text()).forge.activeTool === "none",
    null,
    { timeout: 2000 },
  );
});
```

- [ ] **Step 2: Run smoke — expect this step to FAIL**

Run: `npm run test:smoke`
Expected: the new step fails (no chip exists yet, `activeTool` stays `"none"`).

### Task 3.3: `src/forge/tools/types.ts` — tool interface

**Files:**
- Create: `src/forge/tools/types.ts`

- [ ] **Step 1: Write the interface**

```ts
import type { Vector3 } from "three";

export interface ToolContext {
  // Raycast the cursor against scene meshes, return world-space hit point.
  // Falls back to `camera.position + camera.forward * 20` projected along a
  // ground-facing plane if no mesh is hit.
  raycast(pointerX: number, pointerY: number): Vector3;
  // Apply grid snap to a world-space point if the session has snap enabled.
  snap(point: Vector3): Vector3;
}

export interface ForgeTool {
  id: "measure";
  onEnter(ctx: ToolContext): void;
  onExit(): void;
  onPointerMove(ctx: ToolContext, pointerX: number, pointerY: number): void;
  onPointerDown(ctx: ToolContext, pointerX: number, pointerY: number): void;
  onKeyDown(event: KeyboardEvent): boolean; // return true if consumed
  dispose(): void;
}
```

- [ ] **Step 2: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 3.4: `src/forge/tools/measureTool.ts` — the tool implementation

**Files:**
- Create: `src/forge/tools/measureTool.ts`

- [ ] **Step 1: Write the module**

```ts
import { BufferGeometry, Float32BufferAttribute, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, Scene, SphereGeometry, Vector3 } from "three";
import type { ForgeTool, ToolContext } from "./types";

export interface MeasureState {
  a: [number, number, number];
  b: [number, number, number];
  distance: number;
}

export interface MeasureToolHandle extends ForgeTool {
  getState(): MeasureState | null;
  onChange(listener: (state: MeasureState | null) => void): () => void;
}

export function createMeasureTool(scene: Scene): MeasureToolHandle {
  const group = new Group();
  group.name = "forge-measure";
  scene.add(group);

  const lineMaterial = new LineBasicMaterial({ color: 0x9ac1ff, depthTest: false, transparent: true, opacity: 0.9 });
  const lineGeometry = new BufferGeometry();
  lineGeometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(6), 3));
  const line = new Line(lineGeometry, lineMaterial);
  line.renderOrder = 999;
  line.visible = false;
  group.add(line);

  const anchorGeometry = new SphereGeometry(0.18, 12, 8);
  const anchorMaterial = new MeshBasicMaterial({ color: 0x4058ff, depthTest: false });
  const anchorA = new Mesh(anchorGeometry, anchorMaterial);
  const anchorB = new Mesh(anchorGeometry, anchorMaterial);
  anchorA.visible = false;
  anchorB.visible = false;
  anchorA.renderOrder = 999;
  anchorB.renderOrder = 999;
  group.add(anchorA, anchorB);

  let a: Vector3 | null = null;
  let b: Vector3 | null = null;
  const listeners = new Set<(state: MeasureState | null) => void>();

  function emit(): void {
    const state = getState();
    for (const l of listeners) l(state);
  }

  function getState(): MeasureState | null {
    if (!a || !b) return null;
    return {
      a: [a.x, a.y, a.z],
      b: [b.x, b.y, b.z],
      distance: a.distanceTo(b),
    };
  }

  function setLine(from: Vector3 | null, to: Vector3 | null, ghost: boolean): void {
    if (!from || !to) {
      line.visible = false;
      return;
    }
    const positions = line.geometry.getAttribute("position") as Float32BufferAttribute;
    positions.setXYZ(0, from.x, from.y, from.z);
    positions.setXYZ(1, to.x, to.y, to.z);
    positions.needsUpdate = true;
    lineMaterial.opacity = ghost ? 0.4 : 0.9;
    line.visible = true;
  }

  function clearAll(): void {
    a = null;
    b = null;
    setLine(null, null, false);
    anchorA.visible = false;
    anchorB.visible = false;
  }

  return {
    id: "measure",
    onEnter() { /* state preserved across enter/exit if not cleared */ },
    onExit() { /* don't auto-clear; caller decides */ },
    onPointerMove(ctx: ToolContext, x: number, y: number) {
      if (a && !b) {
        const ghost = ctx.snap(ctx.raycast(x, y));
        setLine(a, ghost, true);
      }
    },
    onPointerDown(ctx: ToolContext, x: number, y: number) {
      const point = ctx.snap(ctx.raycast(x, y));
      if (!a) {
        a = point.clone();
        anchorA.position.copy(a);
        anchorA.visible = true;
        emit();
      } else if (!b) {
        b = point.clone();
        anchorB.position.copy(b);
        anchorB.visible = true;
        setLine(a, b, false);
        emit();
      } else {
        // Third click: start a fresh measurement anchored here.
        a = point.clone();
        b = null;
        anchorA.position.copy(a);
        anchorB.visible = false;
        setLine(null, null, false);
        emit();
      }
    },
    onKeyDown(event: KeyboardEvent): boolean {
      if (event.key === "Escape") {
        clearAll();
        emit();
        return true;
      }
      return false;
    },
    getState,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      listeners.clear();
      scene.remove(group);
      lineGeometry.dispose();
      lineMaterial.dispose();
      anchorGeometry.dispose();
      anchorMaterial.dispose();
    },
  };
}
```

- [ ] **Step 2: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 3.5: `src/forge/ui/measureOverlay.ts` — HUD readout

**Files:**
- Create: `src/forge/ui/measureOverlay.ts`

- [ ] **Step 1: Write the module**

```ts
import type { MeasureState } from "../tools/measureTool";

export interface MeasureOverlayHandle {
  setState(state: MeasureState | null): void;
  dispose(): void;
}

export function createMeasureOverlay(host: HTMLElement): MeasureOverlayHandle {
  const root = document.createElement("div");
  root.className = "forge-measure-overlay";
  root.hidden = true;
  host.appendChild(root);

  return {
    setState(state) {
      if (!state) {
        root.hidden = true;
        root.textContent = "";
        return;
      }
      const dx = state.b[0] - state.a[0];
      const dy = state.b[1] - state.a[1];
      const dz = state.b[2] - state.a[2];
      root.innerHTML = `
        <div class="forge-measure-overlay__primary">Δ ${state.distance.toFixed(2)} m</div>
        <div class="forge-measure-overlay__axes">
          <span>dx ${dx.toFixed(2)}</span>
          <span>dy ${dy.toFixed(2)}</span>
          <span>dz ${dz.toFixed(2)}</span>
        </div>
      `;
      root.hidden = false;
    },
    dispose() { root.remove(); },
  };
}
```

- [ ] **Step 2: Append styles to `src/forge/style.css`**

```css
.forge-measure-overlay {
  position: absolute;
  top: 80px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(18, 21, 29, 0.9);
  border: 1px solid #2a2f3d;
  border-radius: 8px;
  padding: 8px 14px;
  color: #e8ecf6;
  font-size: 13px;
  z-index: 70;
  backdrop-filter: blur(4px);
  pointer-events: none;
}
.forge-measure-overlay__primary {
  font-size: 15px;
  font-weight: 600;
  color: #9ac1ff;
}
.forge-measure-overlay__axes {
  display: flex;
  gap: 10px;
  font-size: 11px;
  color: #c0c7da;
  margin-top: 2px;
  font-variant-numeric: tabular-nums;
}
```

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 3.6: Wire the measure tool + overlay into the session

**Files:**
- Modify: `src/forge/createForgeSession.ts`
- Modify: `src/forge/ui/hud.ts`
- Modify: `src/forge/style.css`

- [ ] **Step 1: Add Measure chip to the HUD**

In `src/forge/ui/hud.ts`, extend the innerHTML to add a chip next to the History chip:

```html
<button type="button" class="forge-hud__measure-chip" data-forge-measure-chip>Measure</button>
```

Extend the handle with:

```ts
onMeasureChipClick(handler: () => void): void;
setMeasureChipActive(active: boolean): void;
```

Implement inside `createForgeHud`:

```ts
const measureChip = root.querySelector<HTMLButtonElement>("[data-forge-measure-chip]")!;
let measureClick: (() => void) | null = null;
measureChip.addEventListener("click", () => measureClick?.());

// …in the returned object:
onMeasureChipClick(handler) { measureClick = handler; },
setMeasureChipActive(active) {
  measureChip.dataset.active = active ? "true" : "false";
},
```

CSS selector `.forge-hud__measure-chip[data-active="true"]` (added in the next step) paints the chip blue when the tool is armed.

- [ ] **Step 2: CSS for the chip's armed state**

Append to `src/forge/style.css`:

```css
.forge-hud__measure-chip {
  background: rgba(18, 21, 29, 0.8);
  border: 1px solid #2a2f3d;
  border-radius: 6px;
  color: #9ac1ff;
  cursor: pointer;
  font: inherit;
  font-size: 11px;
  padding: 4px 10px;
}
.forge-hud__measure-chip:hover { border-color: #4058ff; color: #e8ecf6; }
.forge-hud__measure-chip[data-active="true"] {
  background: #4058ff;
  color: #fff;
  border-color: #4058ff;
}
```

- [ ] **Step 3: Create the tool + overlay at session init**

In `createForgeSession.ts`, after the HUD is created, add:

```ts
import { createMeasureTool, type MeasureToolHandle } from "./tools/measureTool";
import { createMeasureOverlay, type MeasureOverlayHandle } from "./ui/measureOverlay";

const measureTool: MeasureToolHandle = createMeasureTool(scene);
const measureOverlay: MeasureOverlayHandle = createMeasureOverlay(hudHost);
const unsubscribeMeasure = measureTool.onChange((state) => {
  measureState = state;
  measureOverlay.setState(state);
});
```

- [ ] **Step 4: Implement `setActiveTool`**

Replace the stub from Task 3.1 with:

```ts
setActiveTool: (id) => {
  if (activeToolId === id) return;
  activeToolId = id;
  hud.setMeasureChipActive(id === "measure");
  if (id === "none") {
    // Keep the last measurement visible until the tool is re-armed.
  }
},
```

- [ ] **Step 5: Dispatch pointer events to the active tool**

Find the existing `canvas.addEventListener("pointerdown", ...)` and `"pointermove"` handlers in the session. Inside each, before the existing placement/selection logic, add:

```ts
if (activeToolId === "measure") {
  const ctx: ToolContext = {
    raycast: (x, y) => raycastHit(x, y),          // existing helper; rename if needed
    snap: (p) => (snapEnabled ? snapPoint(p) : p), // existing helper
  };
  if (event.type === "pointerdown") {
    measureTool.onPointerDown(ctx, event.clientX, event.clientY);
  } else {
    measureTool.onPointerMove(ctx, event.clientX, event.clientY);
  }
  return; // swallow — don't fall through to selection/placement
}
```

Wire `onKeyDown` the same way in the keydown handler — if `activeToolId === "measure"` and `measureTool.onKeyDown(event)` returns `true`, `return` from the handler.

- [ ] **Step 6: Wire the chip click**

In the session init, after the HUD is created:

```ts
hud.onMeasureChipClick(() => {
  setActiveTool(activeToolId === "measure" ? "none" : "measure");
});
```

where `setActiveTool` is the local function mirroring the handle method (or just call the handle).

- [ ] **Step 7: Dispose on session teardown**

In the session `dispose()`:

```ts
unsubscribeMeasure();
measureOverlay.dispose();
measureTool.dispose();
```

- [ ] **Step 8: Run typecheck + smoke**

Run: `npx tsc --noEmit && npm run test:smoke`
Expected: typecheck clean; measure smoke step passes; all other steps still pass.

- [ ] **Step 9: Commit**

```bash
git add src/forge/tools/types.ts src/forge/tools/measureTool.ts src/forge/ui/measureOverlay.ts src/forge/createForgeSession.ts src/forge/ui/hud.ts src/forge/style.css src/game/createGame.ts tests/forge-smoke.mjs
git commit -m "feat(forge): measure tool with HUD chip and world-space overlay

Arms via a 'Measure' chip in the HUD. First click anchors point A,
pointer-move renders a live ghost line, second click commits both
endpoints and shows 'Δ 12.35 m / dx dy dz' in a centered overlay.
Esc cancels. Click again to start a new measurement. Renders via a
dedicated scene group so disposal is clean. render_game_to_text gains
forge.activeTool and forge.measure."
```

---

## Phase 4 — Align / distribute

Goal: align and distribute actions for multi-select. One commit.

### Task 4.1: Debug field — `forge.selectedEntries`

**Files:**
- Modify: `src/forge/createForgeSession.ts`
- Modify: `src/game/createGame.ts`

- [ ] **Step 1: Add session getters**

Extend `ForgeSessionHandle`:

```ts
getSelectedIds(): Array<{ collection: string; id: string }>;
getSelectedEntries(): Array<{
  collection: string;
  id: string;
  position: [number, number, number];
  size?: [number, number, number];
}>;
```

Implement in the session (inside `createForgeSession`). Draw on the existing `selection` (primary) and `secondarySelections` (array) state:

```ts
function collectSelectedIds(): Array<{ collection: string; id: string }> {
  const out: Array<{ collection: string; id: string }> = [];
  if (selection) out.push({ collection: selection.collection, id: selection.entry.id });
  for (const s of secondarySelections) {
    out.push({ collection: s.collection, id: s.entry.id });
  }
  return out;
}

// …then in the returned handle:
getSelectedIds: () => collectSelectedIds(),
getSelectedEntries: () => {
  const level = commandStack.getLevel() as any;
  const out: Array<{
    collection: string;
    id: string;
    position: [number, number, number];
    size?: [number, number, number];
  }> = [];
  for (const { collection, id } of collectSelectedIds()) {
    const entry = (level[collection] as any[]).find((e) => e.id === id);
    if (!entry) continue;
    out.push({
      collection,
      id,
      position: [entry.position[0], entry.position[1], entry.position[2]],
      size: Array.isArray(entry.size)
        ? [entry.size[0], entry.size[1], entry.size[2]]
        : undefined,
    });
  }
  return out;
},
```

(Inline the body of `getSelectedIds` into `getSelectedEntries` — the pseudo `this_getSelectedIds` is a placeholder reminder; don't use `this.`)

- [ ] **Step 2: Extend `render_game_to_text` forge block**

```ts
selectedIds: forgeSession.getSelectedIds(),
selectedEntries: forgeSession.getSelectedEntries(),
```

- [ ] **Step 3: Run typecheck + smoke**

Run: `npx tsc --noEmit && npm run test:smoke`
Expected: clean typecheck; all steps pass.

### Task 4.2: Smoke step for align (failing)

**Files:**
- Modify: `tests/forge-smoke.mjs`

- [ ] **Step 1: Insert after the measure step**

```js
await step("Align Y Center pulls secondary selections to primary's Y", async () => {
  // This test expects an in-scene helper that places three platforms at
  // varied Y and returns their {collection, id} so the test can shift-select
  // them deterministically. Expose it from the forge session for test use.
  const ids = await page.evaluate(() => window.__forgeTestPlaceAlignFixtures?.());
  if (!ids || ids.length !== 3) {
    throw new Error(`expected 3 test fixtures, got ${JSON.stringify(ids)}`);
  }
  // Use the same helper to shift-select all three, then fire Alt+Y.
  await page.evaluate((picks) => window.__forgeTestSelect?.(picks), ids);
  await page.waitForFunction(
    (expected) => JSON.parse(window.render_game_to_text()).forge.selectedIds.length === expected,
    3,
    { timeout: 2000 },
  );
  await page.keyboard.press("Alt+KeyY");
  const entries = await page.evaluate(
    () => JSON.parse(window.render_game_to_text()).forge.selectedEntries,
  );
  if (entries.length !== 3) throw new Error(`expected 3 entries, got ${entries.length}`);
  const primaryY = entries[0].position[1];
  for (const e of entries) {
    if (Math.abs(e.position[1] - primaryY) > 0.001) {
      throw new Error(`expected Y ${primaryY}, got ${e.position[1]} for ${e.id}`);
    }
  }
});
```

(`__forgeTestPlaceAlignFixtures` and `__forgeTestSelect` are new globals the session exposes for test use — defined in Task 4.6.)

- [ ] **Step 2: Run smoke — expect this step to FAIL**

Run: `npm run test:smoke`
Expected: the new step fails (`window.__forgeTestPlaceAlignFixtures` is undefined).

### Task 4.3: `src/forge/tools/alignActions.ts` — pure logic

**Files:**
- Create: `src/forge/tools/alignActions.ts`

- [ ] **Step 1: Write the module**

```ts
import type { MoveMultiplePayload } from "../commands";

type Vec3 = [number, number, number];
type Axis = 0 | 1 | 2;
type AlignMode = "min" | "center" | "max";

export interface AlignTarget {
  collection: string;
  id: string;
  position: Vec3;
  size?: Vec3;
}

function bounds(entry: AlignTarget, axis: Axis): { min: number; center: number; max: number } {
  const half = (entry.size?.[axis] ?? 0) / 2;
  const c = entry.position[axis];
  return { min: c - half, center: c, max: c + half };
}

export function computeAlign(
  primary: AlignTarget,
  secondaries: AlignTarget[],
  axis: Axis,
  mode: AlignMode,
): MoveMultiplePayload {
  const pBounds = bounds(primary, axis);
  const target = mode === "min" ? pBounds.min : mode === "max" ? pBounds.max : pBounds.center;

  const moves: MoveMultiplePayload["moves"] = [];
  for (const s of secondaries) {
    const sBounds = bounds(s, axis);
    const currentEdge = mode === "min" ? sBounds.min : mode === "max" ? sBounds.max : sBounds.center;
    const delta = target - currentEdge;
    if (Math.abs(delta) < 1e-6) continue;
    const to: Vec3 = [s.position[0], s.position[1], s.position[2]];
    to[axis] = s.position[axis] + delta;
    moves.push({
      collection: s.collection as any,
      entryId: s.id,
      fromPosition: [...s.position],
      toPosition: to,
    });
  }

  return { moves, label: `Align ${["X", "Y", "Z"][axis]} ${mode} × ${moves.length}` };
}

export function computeDistribute(
  all: AlignTarget[],
  axis: Axis,
): MoveMultiplePayload {
  if (all.length < 3) return { moves: [], label: "Distribute (no-op)" };
  // Sort by current center on axis.
  const sorted = [...all].sort((a, b) => a.position[axis] - b.position[axis]);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const span = last.position[axis] - first.position[axis];
  const step = span / (sorted.length - 1);
  const moves: MoveMultiplePayload["moves"] = [];
  for (let i = 1; i < sorted.length - 1; i++) {
    const target = first.position[axis] + step * i;
    if (Math.abs(target - sorted[i].position[axis]) < 1e-6) continue;
    const to: Vec3 = [sorted[i].position[0], sorted[i].position[1], sorted[i].position[2]];
    to[axis] = target;
    moves.push({
      collection: sorted[i].collection as any,
      entryId: sorted[i].id,
      fromPosition: [...sorted[i].position],
      toPosition: to,
    });
  }
  return { moves, label: `Distribute ${["X", "Y", "Z"][axis]} × ${moves.length}` };
}
```

- [ ] **Step 2: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 4.4: HUD align toolbar row

**Files:**
- Modify: `src/forge/ui/hud.ts`
- Modify: `src/forge/style.css`

- [ ] **Step 1: Add the toolbar skeleton**

In `createForgeHud`'s innerHTML, append below the existing meters block:

```html
<div class="forge-hud__align" data-forge-align hidden>
  <div class="forge-hud__align-row">
    <span class="forge-hud__align-label">Align</span>
    <button data-align="x,min">X Min</button>
    <button data-align="x,center">X C</button>
    <button data-align="x,max">X Max</button>
    <button data-align="y,min">Y Min</button>
    <button data-align="y,center">Y C</button>
    <button data-align="y,max">Y Max</button>
    <button data-align="z,min">Z Min</button>
    <button data-align="z,center">Z C</button>
    <button data-align="z,max">Z Max</button>
  </div>
  <div class="forge-hud__align-row">
    <span class="forge-hud__align-label">Distribute</span>
    <button data-distribute="x">X</button>
    <button data-distribute="y">Y</button>
    <button data-distribute="z">Z</button>
  </div>
</div>
```

Extend `ForgeHudHandle`:

```ts
onAlignClick(handler: (axis: 0 | 1 | 2, mode: "min" | "center" | "max") => void): void;
onDistributeClick(handler: (axis: 0 | 1 | 2) => void): void;
setAlignToolbarVisible(visible: boolean): void;
```

Implement: event-delegate on the `[data-forge-align]` element, parse the `data-align="axis,mode"` and `data-distribute="axis"` attributes, call the handlers. `setAlignToolbarVisible(v)` sets `.hidden = !v`.

- [ ] **Step 2: Append CSS**

```css
.forge-hud__align {
  position: absolute;
  bottom: 16px;
  left: 50%;
  transform: translateX(-50%);
  background: rgba(18, 21, 29, 0.9);
  border: 1px solid #2a2f3d;
  border-radius: 8px;
  padding: 6px 10px;
  color: #e8ecf6;
  font-size: 11px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  z-index: 65;
}
.forge-hud__align[hidden] { display: none; }
.forge-hud__align-row { display: flex; gap: 4px; align-items: center; }
.forge-hud__align-label {
  min-width: 64px;
  letter-spacing: 0.05em;
  text-transform: uppercase;
  color: #9ac1ff;
  font-size: 10px;
}
.forge-hud__align button {
  background: #1a1e29;
  border: 1px solid #2a2f3d;
  border-radius: 4px;
  color: #c0c7da;
  cursor: pointer;
  font: inherit;
  font-size: 10px;
  padding: 3px 6px;
}
.forge-hud__align button:hover {
  border-color: #4058ff;
  color: #e8ecf6;
}
```

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 4.5: Wire align actions + hotkeys into the session

**Files:**
- Modify: `src/forge/createForgeSession.ts`

- [ ] **Step 1: Add the action helper**

Near the top of `createForgeSession`'s body, import the align helpers:

```ts
import { computeAlign, computeDistribute, type AlignTarget } from "./tools/alignActions";
import { createMoveMultipleCommand } from "./commands";
```

Add a local helper that gathers the current selection as `AlignTarget[]` and commits:

```ts
function gatherAlignTargets(): { primary: AlignTarget | null; all: AlignTarget[] } {
  const level = commandStack.getLevel() as any;
  function toTarget(sel: { collection: string; entry: { id: string } }): AlignTarget | null {
    const arr = level[sel.collection] as any[];
    const entry = arr.find((e) => e.id === sel.entry.id);
    if (!entry) return null;
    return {
      collection: sel.collection,
      id: sel.entry.id,
      position: [entry.position[0], entry.position[1], entry.position[2]],
      size: Array.isArray(entry.size)
        ? [entry.size[0], entry.size[1], entry.size[2]]
        : undefined,
    };
  }
  const primary = selection ? toTarget(selection) : null;
  const all: AlignTarget[] = primary ? [primary] : [];
  for (const s of secondarySelections) {
    const t = toTarget(s);
    if (t) all.push(t);
  }
  return { primary, all };
}

function runAlign(axis: 0 | 1 | 2, mode: "min" | "center" | "max"): void {
  const { primary, all } = gatherAlignTargets();
  if (!primary || all.length < 2) return;
  const secondaries = all.slice(1);
  const payload = computeAlign(primary, secondaries, axis, mode);
  if (payload.moves.length === 0) return;
  commandStack.apply(createMoveMultipleCommand(payload));
  // syncLevel + update handlers fire via existing onChange pipeline.
}

function runDistribute(axis: 0 | 1 | 2): void {
  const { all } = gatherAlignTargets();
  if (all.length < 3) return;
  const payload = computeDistribute(all, axis);
  if (payload.moves.length === 0) return;
  commandStack.apply(createMoveMultipleCommand(payload));
}
```

- [ ] **Step 2: Wire the HUD callbacks**

At session init, after HUD creation:

```ts
hud.onAlignClick(runAlign);
hud.onDistributeClick(runDistribute);
```

Wherever selection changes (`selection = ...` / `secondarySelections = ...`), call `hud.setAlignToolbarVisible((selection ? 1 : 0) + secondarySelections.length >= 2);` — place a helper `updateAlignVisibility()` next to the existing `updateHud()` call and invoke it in the same spots.

- [ ] **Step 3: Add the hotkey bindings**

In the session keydown handler, before the palette-toggle branch:

```ts
if (event.altKey && !event.shiftKey) {
  const map: Record<string, 0 | 1 | 2 | undefined> = {
    KeyX: 0, KeyY: 1, KeyZ: 2,
  };
  const axis = map[event.code];
  if (axis !== undefined) {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      runDistribute(axis);
    } else {
      runAlign(axis, "center");
    }
    return;
  }
}
```

- [ ] **Step 4: Expose test fixtures on `window`**

At the end of session setup, if `typeof window !== "undefined"` and `process.env.NODE_ENV !== "production"` — actually this guard doesn't exist in the app, so gate on `import.meta.env.MODE !== "production"`:

```ts
if (typeof window !== "undefined" && import.meta.env.MODE !== "production") {
  (window as any).__forgeTestPlaceAlignFixtures = () => {
    // Place three platforms at varied Y via direct command apply.
    const level = commandStack.getLevel() as any;
    const n = level.platforms.length;
    const cmds = [];
    for (let i = 0; i < 3; i++) {
      cmds.push(
        createPlaceCommand({
          collection: "platforms",
          entry: {
            id: `test-align-${n + i}`,
            position: [i * 4, 2 + i * 1.5, 0],
            size: [2, 0.5, 2],
            color: "#6680ff",
          },
        }),
      );
    }
    for (const c of cmds) commandStack.apply(c);
    return cmds.map((_, i) => ({ collection: "platforms", id: `test-align-${n + i}` }));
  };
  (window as any).__forgeTestSelect = (picks: Array<{ collection: string; id: string }>) => {
    if (picks.length === 0) return;
    // Route through the session's internal select function if it exists,
    // else set the state directly and call updateHud + setSelection.
    // (Use whatever selection helper is in this file; fall back to direct assignment.)
    const [first, ...rest] = picks;
    const firstEntry = ((commandStack.getLevel() as any)[first.collection] as any[]).find((e) => e.id === first.id);
    if (!firstEntry) return;
    selection = { collection: first.collection as any, entry: firstEntry };
    secondarySelections = rest
      .map((p) => {
        const e = ((commandStack.getLevel() as any)[p.collection] as any[]).find((x) => x.id === p.id);
        return e ? { collection: p.collection as any, entry: e } : null;
      })
      .filter(Boolean) as typeof secondarySelections;
    updateHud();
    updateAlignVisibility();
    inspector.setSelection(selection);
  };
}
```

(Adapt variable names to what the file actually uses — the test fixtures must call the real selection-mutation path so downstream state stays coherent.)

- [ ] **Step 5: Run typecheck + smoke**

Run: `npx tsc --noEmit && npm run test:smoke`
Expected: typecheck clean; align smoke step passes; all prior steps still pass.

- [ ] **Step 6: Commit**

```bash
git add src/forge/tools/alignActions.ts src/forge/createForgeSession.ts src/forge/ui/hud.ts src/forge/style.css src/game/createGame.ts tests/forge-smoke.mjs
git commit -m "feat(forge): align + distribute actions for multi-select

A quick-action toolbar appears at the bottom of the HUD when a
multi-selection of ≥2 objects exists. Nine align buttons (X/Y/Z ×
Min/Center/Max) use the primary selection as the anchor; three
distribute buttons evenly space ≥3 objects by center along an axis.
Alt+X/Y/Z align-center on that axis; Ctrl+Alt+X/Y/Z distribute.
Bulk movement lands as a single createMoveMultipleCommand — one
undo step per user action. render_game_to_text gains
forge.selectedIds and forge.selectedEntries."
```

---

## Phase 5 — Save selection as user prefab

Goal: save the current selection as a named user prefab; place it from the palette's `My Prefabs` category. One commit.

### Task 5.1: Debug field — `forge.userPrefabs`

**Files:**
- Modify: `src/forge/createForgeSession.ts`
- Modify: `src/game/createGame.ts`

- [ ] **Step 1: Add a getter (to be wired to the library in Task 5.3)**

For now, stub:

```ts
getUserPrefabs: (): Array<{ id: string; name: string; subCategory: string; entryCount: number }> => [],
```

Extend `ForgeSessionHandle` accordingly.

- [ ] **Step 2: Extend `render_game_to_text`**

```ts
userPrefabs: forgeSession.getUserPrefabs(),
```

- [ ] **Step 3: Run typecheck + smoke**

Expected: clean typecheck; all steps pass.

### Task 5.2: Smoke step for prefab save + place (failing)

**Files:**
- Modify: `tests/forge-smoke.mjs`

- [ ] **Step 1: Insert after the align step**

```js
await step("Save selection as user prefab, then place it from the palette", async () => {
  // Use the existing align fixtures if still around; otherwise place two fresh.
  const ids = await page.evaluate(() =>
    window.__forgeTestPlaceAlignFixtures?.().slice(0, 2),
  );
  if (!ids || ids.length !== 2) throw new Error("need 2 fixtures for prefab test");
  await page.evaluate((picks) => window.__forgeTestSelect?.(picks), ids);

  // Stub the prompt so the dialog captures a deterministic name.
  await page.evaluate(() => {
    window.prompt = () => "smoke-L-pair";
  });

  // Open the Save-as-Prefab dialog via the inspector button.
  await page.waitForSelector("[data-inspector-save-prefab]", { timeout: 2000 });
  await page.click("[data-inspector-save-prefab]");

  // Dialog mounts; type name + submit.
  await page.waitForSelector(".forge-save-prefab-dialog", { timeout: 2000 });
  await page.fill(".forge-save-prefab-dialog input[name='name']", "smoke-L-pair");
  await page.click(".forge-save-prefab-dialog [data-save-prefab-submit]");

  await page.waitForFunction(
    () => JSON.parse(window.render_game_to_text()).forge.userPrefabs.length === 1,
    null,
    { timeout: 2000 },
  );

  // Open palette, click My Prefabs → the prefab row.
  const beforeCount = await page.evaluate(
    () => JSON.parse(window.render_game_to_text()).forge.objectCount,
  );
  await page.keyboard.press("KeyQ");
  await page.waitForSelector(".forge-palette:not([hidden])", { timeout: 2000 });
  await page.fill(".forge-palette__search", "smoke-L-pair");
  await page.keyboard.press("Enter");
  const canvas = await page.$("canvas");
  const box = await canvas.boundingBox();
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(120);

  const afterCount = await page.evaluate(
    () => JSON.parse(window.render_game_to_text()).forge.objectCount,
  );
  if (afterCount !== beforeCount + 2) {
    throw new Error(`expected placement of 2 prefab entries, count went ${beforeCount} → ${afterCount}`);
  }
});
```

- [ ] **Step 2: Run smoke — expect this step to FAIL**

Run: `npm run test:smoke`
Expected: the new step fails (`[data-inspector-save-prefab]` selector doesn't exist yet).

### Task 5.3: `src/forge/prefabs/userLibrary.ts`

**Files:**
- Create: `src/forge/prefabs/userLibrary.ts`

- [ ] **Step 1: Write the module**

```ts
import type { CollectionKey } from "../commands";

const INDEX_KEY = "got-motion-forge-prefabs-v1:index";
const ENTRY_PREFIX = "got-motion-forge-prefabs-v1:";

type Vec3 = [number, number, number];

export interface UserPrefabIndexEntry {
  id: string;
  name: string;
  subCategory: string;
  description: string;
  createdAtMs: number;
  entryCount: number;
}

export interface UserPrefabPayloadEntry {
  collection: CollectionKey;
  offsetPosition: Vec3;
  template: Record<string, unknown>;
}

export interface UserPrefab {
  id: string;
  name: string;
  subCategory: string;
  description: string;
  createdAtMs: number;
  entries: UserPrefabPayloadEntry[];
}

export interface UserPrefabLibraryHandle {
  listIndex(): UserPrefabIndexEntry[];
  load(id: string): UserPrefab | null;
  save(prefab: UserPrefab): void;
  delete(id: string): void;
}

export function createUserPrefabLibrary(): UserPrefabLibraryHandle {
  function readIndex(): UserPrefabIndexEntry[] {
    try {
      const raw = window.localStorage.getItem(INDEX_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  }
  function writeIndex(idx: UserPrefabIndexEntry[]): void {
    try { window.localStorage.setItem(INDEX_KEY, JSON.stringify(idx)); } catch { /* ignore */ }
  }
  return {
    listIndex: readIndex,
    load(id) {
      try {
        const raw = window.localStorage.getItem(ENTRY_PREFIX + id);
        if (!raw) return null;
        return JSON.parse(raw) as UserPrefab;
      } catch { return null; }
    },
    save(prefab) {
      try {
        window.localStorage.setItem(ENTRY_PREFIX + prefab.id, JSON.stringify(prefab));
        const idx = readIndex().filter((e) => e.id !== prefab.id);
        idx.push({
          id: prefab.id,
          name: prefab.name,
          subCategory: prefab.subCategory,
          description: prefab.description,
          createdAtMs: prefab.createdAtMs,
          entryCount: prefab.entries.length,
        });
        writeIndex(idx);
      } catch { /* quota / private mode — swallow */ }
    },
    delete(id) {
      try {
        window.localStorage.removeItem(ENTRY_PREFIX + id);
        writeIndex(readIndex().filter((e) => e.id !== id));
      } catch { /* ignore */ }
    },
  };
}

// Convert a selection into a prefab payload with centroid-relative offsets
// and cross-entry id rewriting (teleporter pairs, checkpoint sequences).
export interface SelectionSlice {
  collection: CollectionKey;
  entry: Record<string, unknown>;
}

export function buildPrefabFromSelection(
  slices: SelectionSlice[],
  meta: { id: string; name: string; subCategory: string; description: string },
): { prefab: UserPrefab; droppedTeleporterLinks: number } {
  const positions = slices
    .map((s) => s.entry.position as Vec3 | undefined)
    .filter((p): p is Vec3 => Array.isArray(p));
  const centroid: Vec3 = positions.length > 0
    ? [
        positions.reduce((a, p) => a + p[0], 0) / positions.length,
        positions.reduce((a, p) => a + p[1], 0) / positions.length,
        positions.reduce((a, p) => a + p[2], 0) / positions.length,
      ]
    : [0, 0, 0];

  // Map old id → prefab-local placeholder id so cross-refs survive cloning.
  const idMap = new Map<string, string>();
  for (let i = 0; i < slices.length; i++) {
    idMap.set(String(slices[i].entry.id), `__prefab__:${i}`);
  }

  // Teleporter pair rewriting: if both ends are in the selection, rewrite pairId
  // to a fresh prefab-local pair id; if only one end is, drop pairId and count.
  let droppedTeleporterLinks = 0;
  const teleporterSlices = slices.filter((s) => s.collection === "teleporters");
  const teleIdsInSelection = new Set(teleporterSlices.map((s) => String(s.entry.id)));
  const pairGroups = new Map<string, number>(); // old pairId → new prefab-local pair id
  for (const ts of teleporterSlices) {
    const pairId = ts.entry.pairId as string | undefined;
    if (!pairId) continue;
    const partner = teleporterSlices.find(
      (o) => o !== ts && (o.entry.pairId as string | undefined) === pairId,
    );
    if (partner) {
      if (!pairGroups.has(pairId)) pairGroups.set(pairId, pairGroups.size);
    }
  }

  const entries: UserPrefabPayloadEntry[] = slices.map((s) => {
    const position = (s.entry.position as Vec3 | undefined) ?? [0, 0, 0];
    const template: Record<string, unknown> = { ...s.entry };
    delete template.id;
    delete template.position;

    // Teleporter pair rewriting or drop.
    if (s.collection === "teleporters") {
      const oldPairId = template.pairId as string | undefined;
      if (oldPairId) {
        if (pairGroups.has(oldPairId)) {
          template.pairId = `__prefab__:pair:${pairGroups.get(oldPairId)}`;
        } else {
          delete template.pairId;
          droppedTeleporterLinks += 1;
        }
      }
    }
    // Checkpoint sequence renumber (0..N-1 within the prefab, stable by slice order).
    if (s.collection === "checkpoints") {
      const myIndex = slices
        .filter((x) => x.collection === "checkpoints")
        .findIndex((x) => x.entry.id === s.entry.id);
      template.sequenceIndex = myIndex;
    }

    return {
      collection: s.collection,
      offsetPosition: [
        position[0] - centroid[0],
        position[1] - centroid[1],
        position[2] - centroid[2],
      ],
      template,
    };
  });

  return {
    prefab: {
      id: meta.id,
      name: meta.name,
      subCategory: meta.subCategory,
      description: meta.description,
      createdAtMs: Date.now(),
      entries,
    },
    droppedTeleporterLinks,
  };
}

// Instantiate a prefab into concrete serialized entries at a placement anchor,
// allocating fresh ids and resolving prefab-local cross-refs.
export interface InstantiateResult {
  entries: Array<{ collection: CollectionKey; entry: Record<string, unknown> }>;
}

export function instantiatePrefab(
  prefab: UserPrefab,
  anchor: Vec3,
  currentCollectionLengths: Record<CollectionKey, number>,
): InstantiateResult {
  // First pass: assign fresh ids. Keep per-collection running counters so
  // within-prefab references stay unique across collections.
  const freshIds = new Map<number, string>(); // prefab entry index → new id
  const perCollectionCounter = { ...currentCollectionLengths };
  prefab.entries.forEach((pe, i) => {
    const collection = pe.collection;
    const n = perCollectionCounter[collection] ?? 0;
    const id = `${collection.slice(0, -1)}-${n + 1}`;
    perCollectionCounter[collection] = n + 1;
    freshIds.set(i, id);
  });

  // Second pass: materialize entries, rewriting teleporter pairIds.
  // Map prefab-local pair id (__prefab__:pair:N) → fresh pair id.
  const pairIdMap = new Map<string, string>();
  const entries: InstantiateResult["entries"] = prefab.entries.map((pe, i) => {
    const position: Vec3 = [
      anchor[0] + pe.offsetPosition[0],
      anchor[1] + pe.offsetPosition[1],
      anchor[2] + pe.offsetPosition[2],
    ];
    const entry: Record<string, unknown> = { ...pe.template, id: freshIds.get(i)!, position };
    if (pe.collection === "teleporters") {
      const oldPairId = entry.pairId as string | undefined;
      if (oldPairId && oldPairId.startsWith("__prefab__:pair:")) {
        if (!pairIdMap.has(oldPairId)) {
          pairIdMap.set(oldPairId, `pair-${Date.now().toString(36)}-${pairIdMap.size}`);
        }
        entry.pairId = pairIdMap.get(oldPairId);
      }
    }
    return { collection: pe.collection, entry };
  });
  return { entries };
}
```


- [ ] **Step 2: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 5.4: `src/forge/ui/savePrefabDialog.ts`

**Files:**
- Create: `src/forge/ui/savePrefabDialog.ts`

- [ ] **Step 1: Write the module**

```ts
export interface SavePrefabDialogResult {
  name: string;
  subCategory: string;
  description: string;
}

export interface SavePrefabDialogHandle {
  dispose(): void;
}

export function showSavePrefabDialog(
  host: HTMLElement,
  options: {
    defaultName: string;
    entryCount: number;
    droppedTeleporterLinks: number;
    onSubmit: (result: SavePrefabDialogResult) => void;
    onCancel: () => void;
  },
): SavePrefabDialogHandle {
  const root = document.createElement("div");
  root.className = "forge-save-prefab-dialog";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.innerHTML = `
    <div class="forge-save-prefab-dialog__card">
      <h2>Save as Prefab</h2>
      <label>Name
        <input name="name" type="text" maxlength="40" value="${escape(options.defaultName)}" required>
      </label>
      <label>Sub-category (optional)
        <input name="subCategory" type="text" maxlength="30" value="">
      </label>
      <label>Description (optional)
        <textarea name="description" maxlength="140" rows="2"></textarea>
      </label>
      <p class="forge-save-prefab-dialog__meta">
        ${options.entryCount} object${options.entryCount === 1 ? "" : "s"} selected
        ${options.droppedTeleporterLinks > 0
          ? `<span class="forge-save-prefab-dialog__warn">· ${options.droppedTeleporterLinks} teleporter will lose its pair link</span>`
          : ""}
      </p>
      <div class="forge-save-prefab-dialog__actions">
        <button type="button" data-save-prefab-cancel class="forge-save-prefab-dialog__ghost">Cancel</button>
        <button type="button" data-save-prefab-submit class="forge-save-prefab-dialog__primary">Save</button>
      </div>
    </div>
  `;
  host.appendChild(root);

  const nameInput = root.querySelector<HTMLInputElement>("input[name='name']")!;
  const subInput = root.querySelector<HTMLInputElement>("input[name='subCategory']")!;
  const descInput = root.querySelector<HTMLTextAreaElement>("textarea[name='description']")!;

  root.querySelector("[data-save-prefab-cancel]")!.addEventListener("click", () => {
    options.onCancel();
    root.remove();
  });
  root.querySelector("[data-save-prefab-submit]")!.addEventListener("click", () => {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }
    options.onSubmit({
      name,
      subCategory: subInput.value.trim(),
      description: descInput.value.trim(),
    });
    root.remove();
  });
  nameInput.focus();
  nameInput.select();

  return { dispose: () => root.remove() };
}

function escape(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "\"" ? "&quot;" : "&#39;",
  );
}
```

- [ ] **Step 2: Append styles to `src/forge/style.css`**

```css
.forge-save-prefab-dialog {
  position: absolute;
  inset: 0;
  background: rgba(4, 6, 10, 0.78);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 95;
  backdrop-filter: blur(4px);
}
.forge-save-prefab-dialog__card {
  width: min(420px, calc(100% - 48px));
  background: #12151d;
  border: 1px solid #2a2f3d;
  border-radius: 12px;
  padding: 20px;
  color: #e8ecf6;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.forge-save-prefab-dialog__card h2 {
  margin: 0 0 4px;
  font-size: 15px;
  letter-spacing: 0.05em;
}
.forge-save-prefab-dialog__card label {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
  color: #9ac1ff;
}
.forge-save-prefab-dialog__card input,
.forge-save-prefab-dialog__card textarea {
  background: #1a1e29;
  border: 1px solid #2a2f3d;
  border-radius: 5px;
  color: #e8ecf6;
  font: inherit;
  font-size: 13px;
  padding: 6px 8px;
  resize: vertical;
}
.forge-save-prefab-dialog__meta {
  font-size: 11px;
  color: #c0c7da;
  margin: 0;
}
.forge-save-prefab-dialog__warn { color: #ffb347; }
.forge-save-prefab-dialog__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.forge-save-prefab-dialog__ghost {
  background: transparent;
  border: 1px solid #2a2f3d;
  color: #7a8098;
  border-radius: 5px;
  padding: 6px 12px;
  cursor: pointer;
}
.forge-save-prefab-dialog__primary {
  background: #4058ff;
  border: 1px solid #4058ff;
  color: #fff;
  border-radius: 5px;
  padding: 6px 14px;
  cursor: pointer;
  font-weight: 600;
}
```

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 5.5: Inspector `Save as Prefab` button + session wiring

**Files:**
- Modify: `src/forge/ui/inspector.ts`
- Modify: `src/forge/createForgeSession.ts`

- [ ] **Step 1: Add the button to inspector HTML**

In `src/forge/ui/inspector.ts`, inside the `innerHTML` block, change:

```html
<header class="forge-inspector__header">
  <h2 data-inspector-title>Inspector</h2>
  <button type="button" data-inspector-delete hidden>Delete</button>
</header>
```

to:

```html
<header class="forge-inspector__header">
  <h2 data-inspector-title>Inspector</h2>
  <button type="button" data-inspector-save-prefab hidden>Save as Prefab…</button>
  <button type="button" data-inspector-delete hidden>Delete</button>
</header>
```

Extend `InspectorEvents` with:

```ts
onSavePrefab: () => void;
```

And in the button-wiring block near the bottom of `createForgeInspector`:

```ts
const savePrefabBtn = root.querySelector<HTMLButtonElement>("[data-inspector-save-prefab]")!;
savePrefabBtn.addEventListener("click", () => events.onSavePrefab());
```

In the `setSelection(next)` path, show/hide the button:

```ts
savePrefabBtn.hidden = next === null;
```

- [ ] **Step 2: Session → dialog → library pipeline**

In `createForgeSession.ts`:

```ts
import { createUserPrefabLibrary, buildPrefabFromSelection, instantiatePrefab } from "./prefabs/userLibrary";
import { showSavePrefabDialog } from "./ui/savePrefabDialog";
import { createPlaceMultipleCommand } from "./commands";

const userPrefabLibrary = createUserPrefabLibrary();
```

Extend `getUserPrefabs`:

```ts
getUserPrefabs: () => userPrefabLibrary.listIndex(),
```

Wire the inspector event:

```ts
// When creating the inspector:
inspector = createForgeInspector(hudHost, {
  onFieldCommit: /* existing */ ,
  onDelete: /* existing */ ,
  onSavePrefab: () => openSavePrefabDialog(),
});

function openSavePrefabDialog(): void {
  const slices: Array<{ collection: CollectionKey; entry: Record<string, unknown> }> = [];
  if (selection) slices.push({ collection: selection.collection, entry: selection.entry });
  for (const s of secondarySelections) {
    slices.push({ collection: s.collection, entry: s.entry });
  }
  if (slices.length === 0) return;

  // Build a dry-run first to count dropped teleporter links for the dialog message.
  const preview = buildPrefabFromSelection(slices, {
    id: "__preview__", name: "__preview__", subCategory: "", description: "",
  });

  showSavePrefabDialog(hudHost, {
    defaultName: `Prefab ${userPrefabLibrary.listIndex().length + 1}`,
    entryCount: slices.length,
    droppedTeleporterLinks: preview.droppedTeleporterLinks,
    onCancel: () => { /* no-op */ },
    onSubmit: ({ name, subCategory, description }) => {
      const { prefab } = buildPrefabFromSelection(slices, {
        id: `pfb-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        subCategory,
        description,
      });
      userPrefabLibrary.save(prefab);
      palette.refreshUserPrefabs();
    },
  });
}
```

`palette.refreshUserPrefabs()` is defined in Task 5.6.

- [ ] **Step 3: Run typecheck**

Run: `npx tsc --noEmit`
Expected: zero output.

### Task 5.6: Palette integration — `My Prefabs` category

**Files:**
- Modify: `src/forge/ui/palette.ts`

- [ ] **Step 1: Extend the palette with a user-prefab data source**

Change the palette handle + events to pass in a prefab-aware API:

```ts
export interface PaletteEvents {
  onPickCollection: (collection: CollectionKey) => void;
  onPickUserPrefab: (id: string) => void;
}

export interface PaletteHandle {
  open(): void;
  close(): void;
  isOpen(): boolean;
  containsElement(target: EventTarget | null): boolean;
  refreshUserPrefabs(): void;
  dispose(): void;
}

export function createForgePalette(
  host: HTMLElement,
  events: PaletteEvents,
  getUserPrefabs: () => Array<{ id: string; name: string; subCategory: string }>,
): PaletteHandle {
  /* …existing body with these changes:
     - rename the old `onPick` to `onPickCollection`
     - add a getter that returns user prefabs, passed in from the session
     - in the render body, append a `My Prefabs` group after the existing groups
     - on row click for a user-prefab row (data-user-prefab-id), call events.onPickUserPrefab
     - expose `refreshUserPrefabs()` that re-renders with current search
  */
}
```

The concrete changes inside `renderList`:

```ts
// After the existing category group HTML is pushed, append:
const userPrefabs = getUserPrefabs().filter((p) =>
  trimmed === "" || p.name.toLowerCase().includes(trimmed),
);
if (userPrefabs.length > 0) {
  html.push(
    `<section class="forge-palette__group">`,
    `<h3 class="forge-palette__group-label">My Prefabs</h3>`,
    `<ul class="forge-palette__items">`,
    ...userPrefabs.map(
      (p) =>
        `<li><button type="button" class="forge-palette__item" data-user-prefab-id="${p.id}">${escapeHtml(p.name)}${p.subCategory ? ` <span class='forge-palette__sub'>${escapeHtml(p.subCategory)}</span>` : ""}</button></li>`,
    ),
    `</ul>`,
    `</section>`,
  );
} else if (/* query had no results at all and index is empty */ allItems.filter((x) => x.label.toLowerCase().includes(trimmed)).length === 0) {
  html.push(
    `<section class="forge-palette__group"><p class="forge-palette__empty">No saved prefabs yet — select objects and use 'Save as Prefab…' in the inspector.</p></section>`,
  );
}
```

Extend the existing `click` delegate:

```ts
listEl.addEventListener("click", (event) => {
  const target = event.target as HTMLElement | null;
  const collectionBtn = target?.closest<HTMLElement>("[data-collection]");
  if (collectionBtn) {
    events.onPickCollection(collectionBtn.dataset.collection as CollectionKey);
    return;
  }
  const prefabBtn = target?.closest<HTMLElement>("[data-user-prefab-id]");
  if (prefabBtn) {
    events.onPickUserPrefab(prefabBtn.dataset.userPrefabId!);
  }
});
```

Implement `refreshUserPrefabs` by re-rendering the current search query:

```ts
function refreshUserPrefabs() {
  renderList(searchEl.value);
}
```

- [ ] **Step 2: Wire palette events in the session**

In `createForgeSession.ts`, update the palette creation:

```ts
const palette = createForgePalette(
  hudHost,
  {
    onPickCollection: (collection) => { /* existing onPick body */ },
    onPickUserPrefab: (id) => armUserPrefabPlacement(id),
  },
  () => userPrefabLibrary.listIndex(),
);
```

Add the prefab-placement arming helper:

```ts
let armedUserPrefabId: string | null = null;

function armUserPrefabPlacement(id: string): void {
  armedUserPrefabId = id;
  // Use the existing ghost-preview arming if it handles prefabs; else skip the
  // preview and just set a state the next canvas click consumes.
  palette.close();
  hud.setMessage("Click in the world to place prefab");
}
```

Inside the canvas click handler, before the placement-arm logic that already exists, add:

```ts
if (armedUserPrefabId) {
  const prefab = userPrefabLibrary.load(armedUserPrefabId);
  if (!prefab) { armedUserPrefabId = null; return; }
  const hit = raycastHit(event.clientX, event.clientY); // existing helper
  const anchor: [number, number, number] = [hit.x, hit.y, hit.z];
  const level = commandStack.getLevel() as any;
  const lengths: Record<CollectionKey, number> = {} as any;
  for (const k of FORGE_COLLECTION_KEYS) lengths[k] = (level[k] as unknown[]).length;
  const { entries } = instantiatePrefab(prefab, anchor, lengths);
  commandStack.apply(
    createPlaceMultipleCommand({
      label: `Place prefab ${prefab.name}`,
      entries,
    }),
  );
  armedUserPrefabId = null;
  hud.setMessage(null);
  return;
}
```

Use `FORGE_COLLECTION_KEYS` from Task 2.1. If it wasn't extracted there, extract it now.

- [ ] **Step 3: Run typecheck + smoke**

Run: `npx tsc --noEmit && npm run test:smoke`
Expected: typecheck clean; prefab smoke step passes; all prior steps still pass.

- [ ] **Step 4: Commit**

```bash
git add src/forge/prefabs/userLibrary.ts src/forge/ui/savePrefabDialog.ts src/forge/ui/inspector.ts src/forge/ui/palette.ts src/forge/createForgeSession.ts src/forge/style.css src/game/createGame.ts tests/forge-smoke.mjs
git commit -m "feat(forge): save selection as user prefab + palette category

Inspector header now shows 'Save as Prefab…' whenever a selection
exists. The dialog captures name + optional sub-category + description
and persists to localStorage under got-motion-forge-prefabs-v1:*.
Cross-entry references survive cloning: teleporter pairs where both
ends are in the selection keep their link (rewritten to a fresh pair
id at placement time), orphan ends drop the link with a warning in
the save dialog; checkpoint sequence indices are renumbered 0..N-1.
The palette gains a 'My Prefabs' category. Placement emits one
createPlaceMultipleCommand so undo collapses the whole bundle.
render_game_to_text gains forge.userPrefabs."
```

---

## Post-plan verification

- [ ] **Final step: full regression sweep**

Run: `npx tsc --noEmit && npm run test:smoke`
Expected: typecheck clean; all smoke steps pass (original 17 + 4 new = 21 steps).

- [ ] **Optional: direct deterministic verification**

Author `tests/forge-ergonomics-direct-verify.mjs` mirroring the existing `output/<pass>-verify/` pattern: launch preview, use `window.render_game_to_text`-driven assertions to record before/after screenshots for history, measure, align, and prefab. Land artifacts under `output/forge-ergonomics-verify/`. Optional because the smoke covers the regression surface; the direct probe is nice-to-have documentation, matching your recent-pass convention.

## Self-review findings (author notes)

Reviewed against the spec:

- **Spec §2 history scrubber** — covered by Phase 2 (tasks 2.1–2.5) including `H` toggle, `jumpTo`, visible panel, localStorage open-state. Smoke step 1 asserts place-3 → jump back → jump forward.
- **Spec §3 measure tool** — covered by Phase 3. Smoke step 2 arms via chip, clicks twice, asserts `Δ N.NN` pattern in overlay. Tick marks mentioned in spec §3 are not implemented in the plan's `measureTool.ts` draft; the plan keeps the line primitive minimal and lets ticks be added as a follow-up if authors want them. This is a deliberate YAGNI trim — **flagged here so it's a conscious decision at execution time.**
- **Spec §4 align/distribute** — covered by Phase 4. Min/Max semantics match the `bounds(entry, axis)` formulation from the spec update.
- **Spec §5 save-as-prefab** — covered by Phase 5 including id rewriting for teleporter pairs and checkpoint sequences. Deletion of saved prefabs is supported by `userLibrary.delete`; the UI to trigger delete from the palette is **not** part of this plan — it's listed in Spec §10 as a deferral and the plan honors that.
- **Spec §7 tests** — 4 smoke steps added + the optional direct probe.
- **Spec §8 commit plan** — matches: 5 commits in phases 1–5.

Ambiguities flagged for execution time:

- Task 4.5 step 4 contains a `import.meta.env.MODE !== "production"` guard for the test fixtures. If the existing codebase gates test-only globals differently (e.g. a `__DEV__` symbol), mirror that convention instead.
- Every `// existing helper` comment in the wiring tasks refers to a raycast or snap function already present in `createForgeSession.ts`. If those helpers aren't exactly named `raycastHit` / `snapPoint` when you land in the file, use whichever names they have — the semantic is what matters.
- Task 4.5 step 4 uses `import.meta.env.MODE !== "production"` to gate test-only globals. If the repo uses a different dev-gate convention when you get there, mirror that instead.
