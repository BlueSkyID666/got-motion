# Forge Authoring Ergonomics — Design Spec

**Status:** Approved, ready for implementation plan
**Date:** 2026-04-17
**Scope:** Four author-facing ergonomic features added to the existing Forge in-game editor: a visible command history scrubber, a measure tool, align + distribute actions for multi-select, and "save selection as prefab" persisted to a user prefab library.
**Out of scope:** Any change to the serialized level schema, the campaign, Community, or multiplayer. No edits to the external `editor.html` tool. No changes to `src/shared/prefabs.ts` (authored prefabs stay as-is; user prefabs are a distinct source).

## Goal

Forge has the primitives a builder needs — place, select, transform, undo, save. The next uplift is efficiency: seeing the history you've built, measuring what you're building, aligning repeat content, and turning your own work into reusable chunks. Together these take Forge from "viable" to "a tool someone would choose to spend an evening in."

## Design

### 1. Architecture and integration

All four features live in `src/forge/`. No changes to `src/shared/`, the level schema, or the campaign simulation. The session file (`createForgeSession.ts`) gains a small amount of new state — active tool id and prefab-palette-source integration — but the new surface area is pushed into dedicated modules.

**New files:**

```
src/forge/
  history.ts                    Wraps CommandStack, exposes command labels + jumpTo(offset).
  tools/
    types.ts                    Tool interface: onEnter/onExit/onPointerMove/onClick/onKey/render.
    measureTool.ts              Two-click ruler, HUD readout, world-space line visuals.
    alignActions.ts             Pure functions that compute composite commands for align/distribute.
  prefabs/
    userLibrary.ts              localStorage-backed user prefab store + index.
  ui/
    historyPanel.ts             Scrubber overlay.
    measureOverlay.ts           Distance + dx/dy/dz HUD strip.
    savePrefabDialog.ts         Name / category / description prompt.
```

**Extended files:**

- `src/forge/commands.ts` — add `createMoveMultipleCommand(moves)` and `createPlaceMultipleCommand(entries)`. Both are composite commands that produce a single undo step for bulk mutations. `createCommandStack` gains `getHistory(): {undo: Entry[]; redo: Entry[]}` and `jumpTo(offsetFromCurrent: number)`.
- `src/forge/createForgeSession.ts` — new `activeToolId: "none" | "measure"`, tool dispatch in the pointer/key handlers, "save as prefab" method wired into the inspector.
- `src/forge/ui/hud.ts` — active-tool chip, align/distribute quick-action row (visible only when multi-select ≥ 2), measure-overlay mount point.
- `src/forge/ui/palette.ts` — "My Prefabs" category sourced from `prefabs/userLibrary.ts`. Placing a user prefab uses the new `PlaceMultipleCommand`.
- `src/forge/ui/inspector.ts` — "Save as Prefab" button in the header when selection count ≥ 1.
- `src/forge/style.css` — styles for history panel, measure overlay, align toolbar, save-prefab dialog.

### 2. Command history scrubber

**Data model.** `createCommandStack` today exposes undo/redo depth but not the command list. Extended API:

```ts
interface HistoryEntry {
  label: string;      // "Place platform", "Move 3 objects", "Set color"
}

interface CommandStackHandle<L> {
  // ...existing...
  getHistory(): { undo: readonly HistoryEntry[]; redo: readonly HistoryEntry[] };
  jumpTo(offsetFromCurrent: number): void;   // positive = redo N; negative = undo |N|
}
```

`jumpTo` is implemented as a loop that calls the existing internal `undo()`/`redo()` until the offset is consumed; each step emits the `onChange` callback so every intermediate syncLevel runs. This is simple and correct; if intermediate reconciles become expensive we can add a batched `jumpTo` mode later.

**Composite labels.** `createCompositeCommand` today concatenates sub-command labels. Replace with a smarter label: if all sub-commands share a label prefix, emit `"{prefix} × {count}"`; otherwise emit a count-only label like `"{count} changes"`. Examples: 3 `MoveCommand`s collapse to `"Move × 3"`, mixed bag becomes `"3 changes"`.

**UI.** A new `forge-history` overlay, rendered into the Forge HUD host and toggled by a chip on the HUD and the `H` hotkey. Collapsible; collapse state persists in `localStorage` under `got-motion-forge-history-open-v1`. When open, renders as a fixed panel on the right edge of the screen, vertical list:

```
  ─ (current) ─
  Place platform
  Move × 3
  Set color
  …
  Place pickup
  ─ oldest ─
```

Items above the current cursor are "done but undoable" (undo stack, most-recent on top). Items below are "future / redoable". Clicking any row jumps there. Mouse-wheel scrolls; arrow keys move the cursor by one step; Ctrl+Z / Ctrl+Shift+Z still operate globally and update the scrubber cursor.

**Interaction with in-progress drags.** If the user starts a gizmo drag, the pending drag commits (or aborts if value didn't change) before `jumpTo` runs. Opening the history panel during a drag is allowed — the click in the panel commits the drag first.

**Capacity.** Stack cap is 50 entries (matches today). Older entries fall off the bottom of the panel; no change to behavior.

### 3. Measure tool

**Activation.** A chip in the HUD labeled `Measure`. Clicking arms the tool: crosshair changes color, a status line reads `Click to anchor first point`. No keybinding — measurement is infrequent and discoverable UI is preferred over keymap load.

**Flow.**

1. First click raycasts (scene mesh first, camera-forward plane at 20 units fallback — same raycast policy as placement). Anchors point A. Status line updates to `Click to anchor second point`.
2. Pointer-move while between-clicks: render a live ghost line from A to the current ray hit and update the HUD readout in real time.
3. Second click anchors point B. Line is committed.
4. HUD overlay shows:
   - `Δ 12.35 m` (straight-line distance)
   - `dx 4.00   dy 8.00   dz 9.00` (axis-aligned components)
   - subtle 1 m axis-colored tick marks along the line
5. Pressing `Esc` cancels the current measurement and disarms the tool. Clicking `Measure` again (or clicking the HUD chip a second time) also disarms.
6. Clicking in the world after a committed measurement starts a new A/B pair and replaces the old measurement. One measurement at a time.

**World-space rendering.** A dedicated `THREE.Group` (named `forge-measure`) is added to the Forge scene at session start. The measure tool adds/updates a `THREE.Line` and a small `THREE.Sprite`/`THREE.Mesh` at each endpoint inside this group. On session dispose the group is removed. The measurement is overlay-only — it is never written to the level or the autosave.

**Snap.** If grid snap (`G`) is active, both endpoints snap to the grid. Otherwise they land exactly where the ray hits.

### 4. Align / distribute

**Trigger.** The HUD renders an "Align / Distribute" quick-action row only when the selection count (primary + secondary) is ≥ 2. Buttons:

- Align X / Y / Z with Min / Center / Max — 9 buttons total.
- Distribute X / Y / Z — 3 buttons. Disabled when selection count < 3.

**Hotkeys** (per the Q&A decision):
- `Alt+X` / `Alt+Y` / `Alt+Z` → Align on that axis to **primary selection's center**.
- `Ctrl+Alt+X` / `Ctrl+Alt+Y` / `Ctrl+Alt+Z` → Distribute on that axis.

Min / Max variants are toolbar-only to keep the keymap shallow.

**Semantics.** Let `bounds(entry, axis) = { min, center, max }` on the chosen axis.

- **Align Center on axis A**: every selected entry is translated so `bounds(entry, A).center === bounds(primary, A).center`. Axes orthogonal to A are unchanged. Primary doesn't move.
- **Align Min on axis A**: every selected entry is translated so `bounds(entry, A).min === bounds(primary, A).min`. Secondary entries with different shape sizes snap their bounding-box min to the primary's bounding-box min — the classic "align left edge" behavior.
- **Align Max on axis A**: mirror of Align Min — secondary entries snap their bounding-box max to the primary's bounding-box max.
- **Distribute on axis A**: requires ≥ 3 selected. The two entries with the smallest and largest `bounds(entry, A).center` are fixed. Intermediate entries are sorted by their current center on A, then repositioned so their centers are evenly spaced between the two fixed endpoints. Primary doesn't get special treatment in distribute — symmetry is the point.

**Bounding box.** The simulation stores `size: [x,y,z]` for platforms and derives bounds for other collections from their shape + scale. A helper `getEntryBounds(entry, collection): { min: Vec3, max: Vec3, center: Vec3 }` lives next to `alignActions.ts` and centralizes the logic.

**Command shape.** Each action emits a single `MoveMultipleCommand` containing a list of `{collection, entryId, fromPosition, toPosition}`. One undo step per user action.

### 5. Save selection as user prefab

**Trigger.** A button labeled `Save as Prefab…` appears in the inspector header when the primary selection is non-null. Opens a modal dialog:

- **Name** (required, trimmed, non-empty, 1–40 chars)
- **Sub-category** (optional; free-form 1–30 chars; used to sub-group inside the top-level `My Prefabs` palette section. Empty = appears ungrouped at the top of that section.)
- **Description** (optional, up to 140 chars)

**Storage.**

```
localStorage:
  got-motion-forge-prefabs-v1:index   JSON array of { id, name, category, description, createdAtMs, entryCount }
  got-motion-forge-prefabs-v1:<id>    JSON blob: { id, name, category, description, createdAtMs, entries: PrefabEntry[] }

PrefabEntry: {
  collection: CollectionKey;
  offsetPosition: Vec3;    // relative to the prefab centroid
  template: Record<string, unknown>;  // deep-cloned entry minus id + position
}
```

**Save flow.**

1. Gather selected entries (primary + secondary), keeping their original insertion order.
2. Compute the centroid of their positions.
3. For each entry: deep-clone, strip `id` and `position`, record `offsetPosition = entry.position - centroid`.
4. Rewrite cross-entry id references:
   - Teleporter `pairId` → a fresh pair id if both ends are in the selection (shared within the prefab); dropped if only one end is included (and the user sees a non-blocking warning in the save dialog: `"1 teleporter will lose its pair link"`).
   - Checkpoint `sequenceIndex` → renumbered 0..N-1 within the prefab.
5. Serialize and write to `localStorage`.

**Placement flow.**

1. Palette's `My Prefabs` category lists saved prefabs grouped by the user's category field. Clicking one arms placement.
2. Left-click in the world anchors. For each `PrefabEntry`:
   - Allocate a fresh id as `<collection>-<N+i>` using the level's current collection length as N.
   - Instantiate `{ ...template, id, position: anchor + offsetPosition }`.
   - If the template referenced another entry by id (teleporter pair, checkpoint sequence), the reference is rewritten to the fresh id of the other entry in the same placement.
3. Emit one `PlaceMultipleCommand` so undo collapses the bundle.

**Delete.** Right-click a `My Prefabs` palette row (or a small trash icon) shows a `Delete prefab?` confirmation. No undo. This is a library-level action, not a level-level one.

**Palette layout.** Existing categories (Scene, Geometry, Flow, Items, Power-ups, Hazards, Authored Prefabs) are joined by a new top-level `My Prefabs` category. Within that category, rows are grouped by the author's `sub-category` field (alphabetical), with un-sub-categorized prefabs at the top. Empty state reads `No saved prefabs yet — select objects and use 'Save as Prefab…' in the inspector.`

### 6. Validation, edge cases, and risks

- **Jumping with a dirty drag:** `CommandStack.jumpTo` is called after the session finalizes any in-progress drag or inspector scrub. The session's pointer/input handlers are told to commit pending edits before any history navigation.
- **Empty align with primary deselected:** not possible — align buttons only render when primary + secondary ≥ 2, and primary can't be null while secondaries exist (the session's selection model promotes a secondary to primary on primary-delete).
- **Save-as-prefab with no selection:** the button is hidden when selection is null. Defense-in-depth: the save handler short-circuits on empty selection.
- **Prefab with orphan teleporter:** allowed; warning shown in the save dialog, placement produces a no-op orphan teleporter (same as the existing spec's teleporter-orphan handling).
- **Prefab placement collision with existing ids:** fresh-id allocation uses `<collection>-<N+i>` where N is the current collection length. This matches the existing placement convention and avoids collisions.
- **Large prefab performance:** prefabs hold templates, not meshes. Placing a 50-object prefab runs `syncLevel` once after the composite command applies — the same code path as loading a 50-object level template. No new hot path.
- **Measure tool during play sub-state:** the chip is hidden in play. The ghost line, if any, is cleared on Tab → Play.
- **History scrubber + autosave:** autosave triggers on every `onChange`. `jumpTo` emits N onChange events; autosave's existing 1.4 s debounce collapses them into a single write. No new risk.
- **User prefabs across browser profiles:** `localStorage` per origin. No sync. Out of scope — same as the existing library.
- **User prefabs importing/exporting to file:** out of scope for this pass. Future follow-up.

### 7. Testing

Smoke test additions live in `tests/forge-smoke.mjs`. Four new steps wrap the existing flow:

1. **History scrubber** — place 3 platforms via palette, toggle `H`, click the row for the first placement, assert `render_game_to_text().forge.objectCount === startCount + 1`, click the tail row, assert `objectCount === startCount + 3`.
2. **Measure** — click the `Measure` HUD chip, click a point at ground level, move the cursor ~10 units away on X, click again, assert the measure overlay DOM contains `Δ 10.00` (tolerating last-decimal formatting).
3. **Align** — place 3 platforms with varied Y via a new deterministic helper, shift-select all three, press `Alt+Y`, assert all three share Y center with the primary within 0.001 (use `render_game_to_text().forge.selectedIds` + a new `forge.selectedEntries` snapshot that echoes `{collection, id, position, size}` for each selection).
4. **Save prefab** — select 2 objects, click `Save as Prefab…`, fill the name `L-pair`, confirm, assert `localStorage.getItem("got-motion-forge-prefabs-v1:index")` parses to an array of length 1. Open the palette, type `L-pair`, press Enter, click the ground plane, assert 2 new objects appear in the level. Before assertions the test records the level's starting object count.

A direct deterministic verification probe lands artifacts under `output/forge-ergonomics-verify/`:
- `history-before.png`, `history-after.png`, `history-state.json`
- `measure.png`, `measure-state.json`
- `align.png`, `align-state.json`
- `prefab-saved.png`, `prefab-placed.png`, `prefab-state.json`

`render_game_to_text()` additions (new under `forge.*`):
- `forge.objectCount` — total entries across all collections
- `forge.selectedIds` — array of `{collection, id}` for primary + secondary
- `forge.selectedEntries` — array of `{collection, id, position, size}` echoing the same selections (for assertion-friendly test access)
- `forge.history.undo` / `forge.history.redo` — arrays of `{label}`
- `forge.activeTool` — `"none" | "measure"`
- `forge.measure` — `{ a: Vec3, b: Vec3, distance: number } | null`
- `forge.userPrefabs` — array of `{id, name, subCategory, entryCount}`

These debug fields are additive; existing tests aren't affected.

### 8. Code organization and commit plan

Five commits, each independently smoke-tested:

1. **`refactor(forge): extend command stack with history access + composite move`** — `commands.ts` additions (`getHistory`, `jumpTo`, `createMoveMultipleCommand`, `createPlaceMultipleCommand`, smarter composite labels). No user-visible behavior; unlocks the rest.
2. **`feat(forge): command history scrubber`** — `history.ts`, `ui/historyPanel.ts`, HUD chip, hotkey, `H` toggle, localStorage open-state, smoke step 1.
3. **`feat(forge): measure tool with HUD chip and world-space overlay`** — `tools/measureTool.ts`, `ui/measureOverlay.ts`, forge-scene Group, active-tool dispatch, smoke step 2.
4. **`feat(forge): align + distribute actions for multi-select`** — `tools/alignActions.ts`, HUD toolbar row, `Alt+X/Y/Z` and `Ctrl+Alt+X/Y/Z` hotkeys, smoke step 3.
5. **`feat(forge): save selection as user prefab + palette category`** — `prefabs/userLibrary.ts`, `ui/savePrefabDialog.ts`, inspector button, palette integration, smoke step 4.

Each commit keeps the tree green (typecheck + smoke). If per-commit work grows beyond one sitting, we can land behind a visible-in-HUD but disabled-by-default state — but the four features are small enough individually that this shouldn't be needed.

### 9. Performance

None of the four features adds per-frame work in the hot path:

- History scrubber: only runs on user action (toggle, click, hotkey).
- Measure tool: cheap raycast on click + pointer move while armed. Line is 2 vertices plus O(distance) meter-tick sprites (capped at 50).
- Align/distribute: fires once per user action.
- User prefabs: read once at palette open (index only); individual prefab blobs loaded lazily on placement.

No increase to the steady-state Forge frame budget.

### 10. Non-goals / explicit deferrals

- Folders/tags for user prefabs — future "hub & library UX" pass.
- Import/export user prefabs to files — future.
- Prefab previews (thumbnails) — future; palette initially shows name + entry count.
- Align to world axis ignoring primary — only primary-anchored align lands; world-axis align is a follow-up.
- Snap during drag to align with other objects — separate feature class (smart guides); not in scope.
- Edit existing user prefab — delete + re-save for now. Rename comes with folders/tags later.
- Sync across devices — out of scope; consistent with existing library.
