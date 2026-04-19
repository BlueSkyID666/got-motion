import "./style.css";
import { Raycaster, Vector2, Vector3 } from "three";
import { createTransformGizmo, type TransformGizmoHandle } from "../shared/transformGizmo";
import type { TransformMode } from "../shared/objectSchema";
import type { Object3D, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { LevelDefinition } from "../game/content/types";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";
import { deserializeSerializedLevel, cloneSerializedLevel, validateSerializedLevelDefinition } from "../game/content/serialized/schema";
import type { WorldVisuals } from "../render/objects/createWorldVisuals";
import { createFlycam, type FlycamInput } from "./flycam";
import { createForgeHud } from "./ui/hud";
import { createCommandStack, type CommandStackHandle, type ForgeCommand, createSetPropertyCommand, createDeleteCommand, createPlaceCommand, createCompositeCommand, createMoveMultipleCommand, createPlaceMultipleCommand } from "./commands";
import { computeAlign, computeDistribute, type AlignTarget } from "./tools/alignActions";
import { createPlacement } from "./placement";
import { createGhostPreview } from "./ghostPreview";
import { createForgePalette } from "./ui/palette";
import { createForgeInspector, type InspectorHandle, type InspectorSelection } from "./ui/inspector";
import type { CollectionKey } from "../shared/objectSchema";
import { createForgeLibrary, captureThumbnailFromCanvas } from "./library";
import { saveForgeAutosave, clearForgeAutosave } from "./autosave";
import { validateForgeLevel, type ForgeValidationResult } from "./validation";
import { createHistoryController } from "./history";
import { createHistoryPanel } from "./ui/historyPanel";
import { createMeasureTool, type MeasureToolHandle } from "./tools/measureTool";
import { createMeasureOverlay, type MeasureOverlayHandle } from "./ui/measureOverlay";
import type { ToolContext } from "./tools/types";
import {
  createUserPrefabLibrary,
  buildPrefabFromSelection,
  instantiatePrefab,
  type SelectionSlice,
} from "./prefabs/userLibrary";
import { showSavePrefabDialog } from "./ui/savePrefabDialog";

export type ForgeSubState = "build" | "play";

export interface RuntimeForgeHooks {
  freezeMarble(): void;
  thawMarble(): void;
  teleportMarbleToSpawn(): void;
  resetRunState(): void;
  snapCameraBehindMarble(): void;
  // Called when the forge session transitions between build and play. In
  // play we need full marble input (jump, surge, powerups); in build the
  // camera is a flycam, WASD still works via the raw `pressed` set but
  // Space/Shift/E should not trigger gameplay actions.
  setMarbleInputActive(active: boolean): void;
}

export interface ForgeSessionDeps {
  camera: PerspectiveCamera;
  scene: Scene;
  renderer: WebGLRenderer;
  hudHost: HTMLElement;
  worldVisuals: WorldVisuals;
  level: LevelDefinition;
  serializedLevel: SerializedLevelDefinition;
  runtimeHooks: RuntimeForgeHooks;
  openEntryId?: string;
  openEntryName?: string;
  borrowedFromCommunity?: boolean;
}

export const FORGE_COLLECTION_KEYS = [
  "platforms", "movingPlatforms", "pickups", "powerups", "timeBonuses",
  "bumpers", "trapdoors", "fans", "pulseBeacons", "teleporters",
  "boostPads", "flowVolumes", "hazards", "movingHazards", "checkpoints",
  "eggs", "magnets",
] as const;
export type ForgeCollectionKey = typeof FORGE_COLLECTION_KEYS[number];

export interface ForgeSessionHandle {
  update(deltaSeconds: number): void;
  handleKeyDown(event: KeyboardEvent): boolean;
  handleKeyUp(event: KeyboardEvent): boolean;
  handleMouseMove(dxPx: number, dyPx: number): void;
  handlePointerLockChange(locked: boolean): void;
  handleLeftClick(modifiers?: { shiftKey?: boolean }): void;
  handleForgePointerDown(event: MouseEvent): boolean;
  handleForgePointerMove(event: MouseEvent): void;
  dispose(): void;
  getSubState(): ForgeSubState;
  getFlycamPosition(): { x: number; y: number; z: number };
  applyCommand(command: ForgeCommand<any>): void;
  undo(): void;
  redo(): void;
  getUndoDepth(): number;
  getRedoDepth(): number;
  getLevel(): SerializedLevelDefinition;
  getValidation(): ForgeValidationResult;
  enterPlaySubState(): void;
  hasUnsavedChanges(): boolean;
  getOpenEntryName(): string | null;
  getComplexity(): number;
  hasActiveSelection(): boolean;
  hasArmedPlacement(): boolean;
  isBorrowedFromCommunity(): boolean;
  saveBorrowedToLibrary(): void;
  getObjectCount(): number;
  getHistory(): { undo: readonly { label: string }[]; redo: readonly { label: string }[] };
  getActiveTool(): "none" | "measure";
  setActiveTool(id: "none" | "measure"): void;
  getMeasure(): { a: [number, number, number]; b: [number, number, number]; distance: number } | null;
  getSelectedIds(): Array<{ collection: CollectionKey; id: string }>;
  getSelectedEntries(): Array<{
    collection: CollectionKey;
    id: string;
    position: [number, number, number];
    size?: [number, number, number];
  }>;
  getUserPrefabs(): Array<{ id: string; name: string; subCategory: string; entryCount: number }>;
}

interface FlyInputState extends FlycamInput {}

const AUTOSAVE_DELAY_MS = 1400;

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

export function createForgeSession(deps: ForgeSessionDeps): ForgeSessionHandle {
  const isBorrowed = deps.borrowedFromCommunity === true;
  const flycam = createFlycam(deps.camera);
  const hud = createForgeHud(deps.hudHost);
  const library = createForgeLibrary();
  const userPrefabLibrary = createUserPrefabLibrary();

  let subState: ForgeSubState = "build";
  let openEntryId: string | null = deps.openEntryId ?? null;
  let openEntryName: string | null = deps.openEntryName ?? null;
  let currentSerialized: SerializedLevelDefinition = deps.serializedLevel;
  let autosaveTimer: number | null = null;
  // Deserialized runtime level — kept in sync via the commandStack onChange callback.
  // Reserved for Task 9 selection queries and future runtime lookups.
  let currentRuntime: LevelDefinition = deserializeSerializedLevel(currentSerialized);
  let lastValidation: ForgeValidationResult = validateForgeLevel(currentSerialized);

  let selection: InspectorSelection | null = null;
  let dirty = false;

  let activeToolId: "none" | "measure" = "none";
  let measureState: { a: [number, number, number]; b: [number, number, number]; distance: number } | null = null;

  const beforeUnloadHandler = (event: BeforeUnloadEvent): string | void => {
    if (dirty) {
      event.preventDefault();
      event.returnValue = "You have unsaved Forge changes.";
      return "You have unsaved Forge changes.";
    }
  };
  window.addEventListener("beforeunload", beforeUnloadHandler);

  function findEntry(
    collection: CollectionKey,
    entryId: string,
  ): ({ id: string } & Record<string, unknown>) | null {
    const list = (currentSerialized as any)[collection] as ({ id: string } & Record<string, unknown>)[];
    return list.find((entry) => entry.id === entryId) ?? null;
  }

  function refreshSelectionFromLevel(): void {
    if (!selection) {
      setGizmoTarget(null);
      return;
    }
    const entry = findEntry(selection.collection, selection.entry.id);
    if (!entry) {
      selection = null;
      secondarySelections = [];
      inspector.setSelection(null);
      setGizmoTarget(null);
      updateAlignVisibility();
      return;
    }
    selection = { collection: selection.collection, entry };
    inspector.setSelection(selection);
    // After syncLevel the mesh instance may have been replaced. Re-resolve
    // the current mesh for this entry so the gizmo tracks it.
    const nextMesh = findMeshByForgeId(selection.collection, selection.entry.id);
    setGizmoTarget(nextMesh);
  }

  const commandStack: CommandStackHandle<SerializedLevelDefinition> = createCommandStack<SerializedLevelDefinition>(
    currentSerialized,
    (nextSerialized) => {
      currentSerialized = nextSerialized;
      currentRuntime = deserializeSerializedLevel(nextSerialized);
      deps.worldVisuals.syncLevel(currentRuntime);
      refreshSelectionFromLevel();
      rearmAutosave();
      lastValidation = validateForgeLevel(nextSerialized);
      hud.setValidation(lastValidation);
      dirty = true;
      hud.setComplexity(computeComplexity(nextSerialized));
      hud.setUndoDepth(commandStack.undoDepth(), commandStack.redoDepth());
      hud.setDirty(dirty);
      historyController.emit();
    },
  );

  const historyController = createHistoryController(commandStack);
  const historyPanel = createHistoryPanel(deps.hudHost, historyController);
  hud.onHistoryChipClick(() => historyPanel.toggle());

  const measureTool: MeasureToolHandle = createMeasureTool(deps.scene);
  const measureOverlay: MeasureOverlayHandle = createMeasureOverlay(deps.hudHost);
  const unsubscribeMeasure = measureTool.onChange((state) => {
    measureState = state;
    measureOverlay.setState(state);
  });

  hud.onMeasureChipClick(() => {
    const next: "none" | "measure" = activeToolId === "measure" ? "none" : "measure";
    activeToolId = next;
    hud.setMeasureChipActive(next === "measure");
    if (next === "none") {
      measureState = null;
      measureOverlay.setState(null);
    }
    if (next === "measure" && armedUserPrefabId) {
      armedUserPrefabId = null;
      hud.setMessage(null);
    }
  });

  // Wire align + distribute toolbar callbacks (registered after gatherAlignTargets
  // and runAlign/runDistribute are defined later in this function — but since JS
  // hoists function declarations, closures over them are fine even if the
  // callbacks are set up before the helper definitions in source order).
  // Note: runAlign and runDistribute are defined as function expressions below
  // and referenced here as closures — they will be resolved at call time.
  hud.onAlignClick((axis, mode) => runAlign(axis, mode));
  hud.onDistributeClick((axis) => runDistribute(axis));

  // Build a ToolContext that raycasts from client coordinates into the scene.
  // Returns the first world-space hit point, or a point 20 units in front of
  // the camera if nothing is hit.
  function makeToolContext(): ToolContext {
    return {
      raycast(clientX: number, clientY: number): Vector3 {
        const canvas = deps.renderer.domElement;
        const rect = canvas.getBoundingClientRect();
        const ndcX = ((clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -((clientY - rect.top) / rect.height) * 2 + 1;
        const raycaster = new Raycaster();
        raycaster.setFromCamera(new Vector2(ndcX, ndcY), deps.camera);
        const hits = raycaster.intersectObject(deps.scene, true);
        if (hits.length > 0) {
          return hits[0].point.clone();
        }
        // Fallback: 20 units in front of camera along ray
        return raycaster.ray.origin.clone().addScaledVector(raycaster.ray.direction, 20);
      },
      // Measure tool reads raw world coordinates — the expectation is you're
      // measuring actual geometry, not snapped placement targets. Grid snap lives
      // on ghostPreview for object placement; the ruler intentionally bypasses it.
      snap(point: Vector3): Vector3 {
        return point;
      },
    };
  }

  const inspector: InspectorHandle = createForgeInspector(deps.hudHost, {
    onFieldCommit: (collection, entryId, path, previousValue, nextValue) => {
      applyCommand(
        createSetPropertyCommand({ collection, entryId, path, previousValue, nextValue }),
      );
      // refreshSelectionFromLevel is called by commandStack onChange above
    },
    onSavePrefab: () => openSavePrefabDialog(),
    onDelete: (collection, entryId) => {
      // Build the full list of entries to delete: the primary + every secondary
      // selection that still resolves to a real entry. One composite command so
      // undo restores the whole batch.
      const targets: { collection: CollectionKey; entry: { id: string } & Record<string, unknown> }[] = [];
      const primary = findEntry(collection, entryId);
      if (primary) targets.push({ collection, entry: primary });
      for (const secondary of secondarySelections) {
        const entry = findEntry(secondary.collection, secondary.entry.id);
        if (entry) targets.push({ collection: secondary.collection, entry });
      }
      if (targets.length === 0) return;
      if (targets.length === 1) {
        applyCommand(createDeleteCommand({ collection: targets[0].collection, entry: targets[0].entry }));
      } else {
        applyCommand(
          createCompositeCommand({
            label: `Delete ${targets.length} objects`,
            commands: targets.map((target) =>
              createDeleteCommand({ collection: target.collection, entry: target.entry }),
            ),
          }),
        );
      }
      selection = null;
      secondarySelections = [];
      inspector.setSelection(null);
      refreshSelectionCountHud();
    },
  });
  inspector.open();

  const placement = createPlacement();
  const ghostPreview = createGhostPreview(deps.scene);

  let armedUserPrefabId: string | null = null;

  function armUserPrefabPlacement(id: string): void {
    if (activeToolId === "measure") {
      activeToolId = "none";
      hud.setMeasureChipActive(false);
    }
    armedUserPrefabId = id;
    palette.close();
    hud.setMessage("Click in the world to place prefab");
  }

  function openSavePrefabDialog(): void {
    const slices: SelectionSlice[] = [];
    if (selection) slices.push({ collection: selection.collection as CollectionKey, entry: selection.entry });
    for (const s of secondarySelections) {
      slices.push({ collection: s.collection as CollectionKey, entry: s.entry });
    }
    if (slices.length === 0) return;

    // Dry-run to surface the teleporter-link-drop warning.
    const preview = buildPrefabFromSelection(slices, {
      id: "__preview__",
      name: "__preview__",
      subCategory: "",
      description: "",
    });

    showSavePrefabDialog(deps.hudHost, {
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

  const palette = createForgePalette(deps.hudHost, {
    onPickCollection: (collection) => {
      placement.armPlacement({ collection });
      ghostPreview.setIntent(collection, currentSerialized);
      palette.close();
      hud.setCrosshairArmed(true);
      hud.setMessage(
        `${collection} · Click place · Wheel push/pull · G snap · F recenter · Esc cancel`,
      );
    },
    onPickUserPrefab: (id) => armUserPrefabPlacement(id),
  }, () => userPrefabLibrary.listIndex());

  // 3D transform gizmo. Attaches to the selected object's scene mesh. Mutates
  // the mesh directly during a drag; on drag-end the mesh's final transform
  // is read and committed as a SetProperty command so undo works and the
  // serialized level stays authoritative.
  let selectedMeshGroup: Object3D | null = null;
  const gizmo: TransformGizmoHandle = createTransformGizmo(
    deps.camera,
    deps.renderer.domElement,
    {
      onDragEnd() {
        commitGizmoTransform();
      },
    },
  );
  // TransformControls exposes the draggable gizmo handles via .getHelper().
  // In modern three.js the controls object itself is NOT an Object3D — only
  // the helper is. Add the helper to the scene so the handles render.
  const gizmoHelper = gizmo.controls.getHelper();
  deps.scene.add(gizmoHelper);

  function rearmAutosave(): void {
    if (isBorrowed) return; // borrowed sessions never autosave
    if (autosaveTimer !== null) {
      window.clearTimeout(autosaveTimer);
    }
    autosaveTimer = window.setTimeout(() => {
      autosaveTimer = null;
      saveForgeAutosave({
        savedAtMs: Date.now(),
        openEntryId,
        openEntryName,
        level: currentSerialized,
      });
    }, AUTOSAVE_DELAY_MS);
  }

  function applyCommand(command: ForgeCommand<any>): void {
    commandStack.apply(command);
  }

  // After the gizmo finishes dragging a selected mesh, read the mesh's final
  // world-space position and commit it as a SetProperty command so undo/redo
  // and save/load stay consistent with the serialized level.
  function commitGizmoTransform(): void {
    if (!selection || !selectedMeshGroup) return;
    const entry = selection.entry as any;
    // Detect which serialized field holds the position — most families use
    // `position`, moving objects use `basePosition`.
    const positionField =
      Array.isArray(entry.position) ? "position"
      : Array.isArray(entry.basePosition) ? "basePosition"
      : null;
    if (!positionField) return;
    const previousValue = entry[positionField] as number[];
    const nextValue: [number, number, number] = [
      selectedMeshGroup.position.x,
      selectedMeshGroup.position.y,
      selectedMeshGroup.position.z,
    ];
    // Skip if nothing actually moved (rotate/scale drags also fire onDragEnd)
    if (
      Math.abs(previousValue[0] - nextValue[0]) < 1e-4 &&
      Math.abs(previousValue[1] - nextValue[1]) < 1e-4 &&
      Math.abs(previousValue[2] - nextValue[2]) < 1e-4
    ) {
      return;
    }
    applyCommand(
      createSetPropertyCommand({
        collection: selection.collection,
        entryId: entry.id,
        path: [positionField],
        previousValue,
        nextValue,
      }),
    );
  }

  function setGizmoTarget(meshGroup: Object3D | null): void {
    selectedMeshGroup = meshGroup;
    gizmo.attach(meshGroup);
  }

  function releasePointerLockForEdit(): void {
    if (document.pointerLockElement) {
      document.exitPointerLock();
    }
  }

  function cloneEntryWithNewId(
    _collection: CollectionKey,
    entry: { id: string } & Record<string, unknown>,
    existingIds: Set<string>,
  ): { id: string } & Record<string, unknown> {
    const cloned = structuredClone(entry) as { id: string } & Record<string, unknown>;
    let suffix = 1;
    let newId = `${entry.id}-copy-${suffix}`;
    while (existingIds.has(newId)) {
      suffix += 1;
      newId = `${entry.id}-copy-${suffix}`;
    }
    cloned.id = newId;
    existingIds.add(newId);
    // Offset the duplicate so it doesn't sit exactly on top of the source.
    // Both position (Vec3 tuple) and basePosition (used by moving objects)
    // are handled.
    const positionField =
      Array.isArray((cloned as any).position) ? "position"
      : Array.isArray((cloned as any).basePosition) ? "basePosition"
      : null;
    if (positionField) {
      const pos = (cloned as any)[positionField] as number[];
      (cloned as any)[positionField] = [pos[0] + 2, pos[1], pos[2] + 2];
    }
    return cloned;
  }

  function duplicateSelection(): void {
    if (subState !== "build") return;
    if (!selection) {
      hud.setMessage("Nothing selected to duplicate");
      window.setTimeout(() => hud.setMessage(null), 1200);
      return;
    }

    // Build the full list of targets: the primary + every secondary. We track
    // existingIds across iterations so duplicating two objects with the same
    // base id doesn't collide on the -copy-1 suffix.
    const targets = [{ collection: selection.collection, entry: selection.entry }];
    for (const secondary of secondarySelections) {
      const entry = findEntry(secondary.collection, secondary.entry.id);
      if (entry) targets.push({ collection: secondary.collection, entry });
    }

    // Seed existingIds with all current ids from every affected collection
    const existingIds = new Set<string>();
    for (const target of targets) {
      const list = (currentSerialized as any)[target.collection] as { id: string }[];
      for (const item of list) existingIds.add(item.id);
    }

    // Build the commands AND track the new ids so we can promote the first one
    // to the primary selection afterwards.
    const commands = targets.map((target) => {
      const cloned = cloneEntryWithNewId(target.collection, target.entry, existingIds);
      return {
        collection: target.collection,
        newId: cloned.id,
        command: createPlaceCommand({ collection: target.collection as any, entry: cloned }),
      };
    });

    if (commands.length === 1) {
      applyCommand(commands[0].command);
    } else {
      applyCommand(
        createCompositeCommand({
          label: `Duplicate ${commands.length} objects`,
          commands: commands.map((c) => c.command),
        }),
      );
    }

    // Promote the first new duplicate to the primary selection; subsequent
    // duplicates become the new secondary set so the multi-selection moves
    // with the player's edit.
    const firstEntry = findEntry(commands[0].collection, commands[0].newId);
    if (firstEntry) {
      selection = { collection: commands[0].collection, entry: firstEntry };
    }
    secondarySelections = [];
    for (let i = 1; i < commands.length; i++) {
      const entry = findEntry(commands[i].collection, commands[i].newId);
      if (entry) secondarySelections.push({ collection: commands[i].collection, entry });
    }
    inspector.setSelection(selection);
    refreshSelectionCountHud();
  }

  function collectSelectedIds(): Array<{ collection: CollectionKey; id: string }> {
    const out: Array<{ collection: CollectionKey; id: string }> = [];
    if (selection) out.push({ collection: selection.collection, id: selection.entry.id });
    for (const s of secondarySelections) {
      out.push({ collection: s.collection, id: s.entry.id });
    }
    return out;
  }

  function gatherAlignTargets(): { primary: AlignTarget | null; all: AlignTarget[] } {
    const level = commandStack.getLevel() as any;
    function toTarget(sel: { collection: string; entry: { id: string } }): AlignTarget | null {
      const arr = level[sel.collection] as any[];
      const entry = arr.find((e) => e.id === sel.entry.id);
      if (!entry) return null;
      return {
        collection: sel.collection as CollectionKey,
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
  }

  function runDistribute(axis: 0 | 1 | 2): void {
    const { all } = gatherAlignTargets();
    if (all.length < 3) return;
    const payload = computeDistribute(all, axis);
    if (payload.moves.length === 0) return;
    commandStack.apply(createMoveMultipleCommand(payload));
  }

  function updateAlignVisibility(): void {
    const count = (selection ? 1 : 0) + secondarySelections.length;
    hud.setAlignToolbarVisible(count >= 2);
  }

  function undo(): void {
    commandStack.undo();
  }

  function redo(): void {
    commandStack.redo();
  }

  function findForgeObjectId(
    object: Object3D,
  ): { collection: CollectionKey; id: string; root: Object3D } | null {
    let node: Object3D | null = object;
    while (node) {
      const marker = node.userData?.forgeObjectId;
      if (marker && typeof marker === "object" && marker.collection && marker.id) {
        return {
          collection: marker.collection as CollectionKey,
          id: marker.id as string,
          root: node,
        };
      }
      node = node.parent;
    }
    return null;
  }

  // Locate the current scene mesh for a given forge entry by walking the
  // scene graph. Used after syncLevel replaces meshes so the gizmo can
  // re-attach to the fresh instance.
  function findMeshByForgeId(collection: CollectionKey, entryId: string): Object3D | null {
    let found: Object3D | null = null;
    deps.scene.traverse((child) => {
      if (found) return;
      const marker = child.userData?.forgeObjectId;
      if (
        marker &&
        typeof marker === "object" &&
        marker.collection === collection &&
        marker.id === entryId
      ) {
        found = child;
      }
    });
    return found;
  }

  // Additional entries that move/delete/duplicate together with the primary
  // selection. Shift-click toggles an entry in or out of this list. The
  // inspector always operates on the primary `selection` — multi-select is
  // strictly for bulk delete and duplicate.
  let secondarySelections: InspectorSelection[] = [];

  function hasSecondary(collection: CollectionKey, entryId: string): number {
    return secondarySelections.findIndex(
      (entry) => entry.collection === collection && entry.entry.id === entryId,
    );
  }

  function clearSecondarySelections(): void {
    if (secondarySelections.length === 0) return;
    secondarySelections = [];
    hud.setSelectionCount(1);
    updateAlignVisibility();
  }

  function refreshSelectionCountHud(): void {
    const count = (selection ? 1 : 0) + secondarySelections.length;
    hud.setSelectionCount(count);
    updateAlignVisibility();
  }

  function handleLeftClick(modifiers: { shiftKey?: boolean } = {}): void {
    if (subState !== "build") return;

    // Placement takes priority when armed — use the ghost's resolved
    // position so the object lands exactly where the preview is shown,
    // including any grid snap / push-pull offset the user dialed in.
    if (placement.getIntent()) {
      const pos = ghostPreview.getPlacementPosition();
      const command = pos
        ? placement.placeAt(pos, currentSerialized)
        : placement.tryPlaceAtCrosshair(deps.camera, deps.scene, currentSerialized);
      if (command) {
        applyCommand(command);
        // Stay armed for chain-placement
      }
      return;
    }

    // Otherwise, raycast for selection
    const raycaster = new Raycaster();
    raycaster.setFromCamera(new Vector2(0, 0), deps.camera);
    const hits = raycaster.intersectObject(deps.scene, true);
    for (const hit of hits) {
      const forgeId = findForgeObjectId(hit.object);
      if (forgeId) {
        const entry = findEntry(forgeId.collection, forgeId.id);
        if (!entry) return;
        if (modifiers.shiftKey && selection) {
          // Clicked object is the current primary — shift-clicking it removes it
          if (
            selection.collection === forgeId.collection &&
            selection.entry.id === forgeId.id
          ) {
            // Promote one of the secondaries to primary if available
            const next = secondarySelections.shift();
            selection = next ?? null;
            inspector.setSelection(selection);
            refreshSelectionCountHud();
            // Re-attach the gizmo to the new primary (or detach if empty)
            if (selection) {
              setGizmoTarget(findMeshByForgeId(selection.collection, selection.entry.id));
            } else {
              setGizmoTarget(null);
            }
            return;
          }
          // Toggle in/out of the secondary set
          const existingIdx = hasSecondary(forgeId.collection, forgeId.id);
          if (existingIdx !== -1) {
            secondarySelections.splice(existingIdx, 1);
          } else {
            secondarySelections.push({ collection: forgeId.collection, entry });
          }
          refreshSelectionCountHud();
          return;
        }
        // Normal click replaces the selection and attaches the gizmo.
        // Pointer lock is released so the player can drag gizmo handles
        // with a visible cursor. Clicking the empty canvas later will
        // re-acquire pointer lock via createGame.ts's click listener.
        selection = { collection: forgeId.collection, entry };
        clearSecondarySelections();
        inspector.setSelection(selection);
        refreshSelectionCountHud();
        setGizmoTarget(forgeId.root);
        releasePointerLockForEdit();
        return;
      }
    }

    // Miss — deselect (unless shift was held, in which case leave things alone)
    if (modifiers.shiftKey) return;
    selection = null;
    clearSecondarySelections();
    inspector.setSelection(null);
    refreshSelectionCountHud();
    setGizmoTarget(null);
  }

  const input: FlyInputState = {
    forward: false,
    back: false,
    left: false,
    right: false,
    up: false,
    down: false,
    sprint: false,
  };

  function enterBuild(): void {
    deps.runtimeHooks.freezeMarble();
    deps.runtimeHooks.setMarbleInputActive(false);
    subState = "build";
    hud.setSubState("build");
    hud.setMessage("Click to fly · WASD move · Q palette · Tab play · M menu");
    if (isBorrowed) {
      hud.setMessage("Borrowed from Community. Click to fly · Q palette · Tab play · M menu.");
    }
    flycam.enable();
    // Restore the gizmo on the primary selection if one exists
    if (selection) {
      const mesh = findMeshByForgeId(selection.collection, selection.entry.id);
      setGizmoTarget(mesh);
    }
  }

  function enterPlay(): void {
    subState = "play";
    deps.runtimeHooks.thawMarble();
    deps.runtimeHooks.setMarbleInputActive(true);
    deps.runtimeHooks.snapCameraBehindMarble();
    hud.setSubState("play");
    hud.setMessage("Playing. Press Tab to return to build. Press R to reset marble.");
    // Close editing UI so it doesn't leak into play mode
    if (palette.isOpen()) palette.close();
    if (inspector.isOpen()) inspector.close();
    if (placement.getIntent()) {
      placement.cancelPlacement();
      hud.setCrosshairArmed(false);
    }
    ghostPreview.setIntent(null, currentSerialized);
    // Detach the gizmo in play mode so it doesn't visually clash with the
    // running marble. Selection state is preserved so returning to build
    // restores the previous selection.
    setGizmoTarget(null);
  }

  function toggleSubState(): void {
    if (subState === "build") {
      enterPlay();
    } else {
      enterBuild();
    }
  }

  function resetRun(): void {
    deps.runtimeHooks.teleportMarbleToSpawn();
    deps.runtimeHooks.resetRunState();
    hud.setMessage("Marble reset to spawn.");
  }

  function saveCurrent(): void {
    if (isBorrowed) {
      hud.setMessage("This level is borrowed from Community. Use Save to my library to keep a copy.");
      window.setTimeout(() => hud.setMessage(null), 2000);
      return;
    }
    if (!lastValidation.schemaValid) {
      if (!window.confirm(`Level has schema errors:\n\n${lastValidation.messages.join("\n")}\n\nSave anyway?`)) {
        return;
      }
    }
    if (!openEntryId) {
      saveAs();
      return;
    }
    const thumbnailDataUrl = captureThumbnailFromCanvas(deps.renderer.domElement);
    library.saveEntry({
      id: openEntryId,
      name: openEntryName ?? "Untitled",
      author: "",
      level: currentSerialized,
      thumbnailDataUrl,
    });
    clearForgeAutosave();
    dirty = false;
    hud.setDirty(false);
    hud.setMessage("Saved.");
    setTimeout(() => hud.setMessage(null), 1600);
  }

  function saveAs(): void {
    if (isBorrowed) {
      hud.setMessage("This level is borrowed from Community. Use Save to my library to keep a copy.");
      window.setTimeout(() => hud.setMessage(null), 2000);
      return;
    }
    if (!lastValidation.schemaValid) {
      if (!window.confirm(`Level has schema errors:\n\n${lastValidation.messages.join("\n")}\n\nSave anyway?`)) {
        return;
      }
    }
    const name = window.prompt("Route name:", openEntryName ?? currentSerialized.name ?? "Untitled");
    if (name === null) return; // user cancelled
    const trimmed = name.trim() || "Untitled";
    const thumbnailDataUrl = captureThumbnailFromCanvas(deps.renderer.domElement);
    const meta = library.saveEntry({
      id: openEntryId ?? undefined,
      name: trimmed,
      author: "",
      level: currentSerialized,
      thumbnailDataUrl,
    });
    openEntryId = meta.id;
    openEntryName = meta.name;
    clearForgeAutosave();
    dirty = false;
    hud.setDirty(false);
    hud.setMessage(`Saved as "${trimmed}".`);
    setTimeout(() => hud.setMessage(null), 1600);
  }

  // level.start is [x, y, z]
  const spawnX = deps.level.start[0];
  const spawnY = deps.level.start[1];
  const spawnZ = deps.level.start[2];
  flycam.teleport(
    new Vector3(spawnX, spawnY + 12, spawnZ + 12),
    0,
    -0.4,
  );
  // Initialize HUD meters with current level state
  hud.setComplexity(computeComplexity(currentSerialized));
  hud.setUndoDepth(commandStack.undoDepth(), commandStack.redoDepth());
  hud.setDirty(dirty);
  // Enter build sub-state to initialize: marble frozen, flycam enabled, HUD set.
  enterBuild();
  hud.setValidation(lastValidation);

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
        secondarySelections = [];
        inspector.setSelection(null);
        updateAlignVisibility();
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

  function handleKeyDown(event: KeyboardEvent): boolean {
    // When the player is typing in a forge UI input (palette search,
    // inspector field, hub library name, etc.) let the keystroke flow to that
    // input instead of being eaten by global hotkeys. Esc still routes here
    // so it can close the palette.
    const target = event.target;
    const targetIsTextInput =
      target instanceof HTMLElement &&
      (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
    if (targetIsTextInput && event.code !== "Escape") {
      return false;
    }

    // Dispatch to the active tool first so it can consume (e.g. Escape clears measure)
    if (activeToolId === "measure" && measureTool.onKeyDown(event)) {
      return true;
    }

    // These keys are active in both sub-states.
    switch (event.code) {
      case "Tab":
        toggleSubState();
        return true;
      case "KeyR":
        resetRun();
        return true;
      default:
        break;
    }

    // Remaining keys only apply in build sub-state.
    if (subState !== "build") return false;

    // Alt+X/Y/Z aligns center on that axis; Ctrl+Alt+X/Y/Z distributes.
    // Guard against palette being open (same guard used by other hotkeys).
    if (event.altKey && !event.shiftKey && !palette.isOpen()) {
      const axisMap: Record<string, 0 | 1 | 2 | undefined> = {
        KeyX: 0, KeyY: 1, KeyZ: 2,
      };
      const axis = axisMap[event.code];
      if (axis !== undefined) {
        event.preventDefault();
        if (event.ctrlKey || event.metaKey) {
          runDistribute(axis);
        } else {
          runAlign(axis, "center");
        }
        return true;
      }
    }

    switch (event.code) {
      case "KeyW": input.forward = true; return true;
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
        input.back = true;
        return true;
      case "KeyA": input.left = true; return true;
      case "KeyD":
        if (event.ctrlKey || event.metaKey) {
          duplicateSelection();
          return true;
        }
        input.right = true;
        return true;
      case "Space": input.up = true; return true;
      case "ControlLeft":
      case "ControlRight": input.down = true; return true;
      case "ShiftLeft":
      case "ShiftRight": input.sprint = true; return true;
      case "KeyE":
        if (event.ctrlKey || event.metaKey) {
          downloadCurrentLevel();
          return true;
        }
        return false;
      case "KeyO":
        if (event.ctrlKey || event.metaKey) {
          openFileReplace();
          return true;
        }
        return false;
      case "KeyZ":
        if (event.ctrlKey || event.metaKey) {
          if (event.shiftKey) redo();
          else undo();
          return true;
        }
        return false;
      case "KeyQ":
        if (palette.isOpen()) {
          palette.close();
        } else {
          // Release pointer lock so the cursor reappears for the user to
          // search and click items in the palette panel.
          if (document.pointerLockElement) document.exitPointerLock();
          palette.open();
        }
        return true;
      case "KeyI":
        if (inspector.isOpen()) inspector.close();
        else inspector.open();
        return true;
      case "KeyH":
        if (palette.isOpen()) return false;
        historyPanel.toggle();
        return true;
      case "Digit1":
        gizmo.setMode("translate" satisfies TransformMode);
        return true;
      case "Digit2":
        gizmo.setMode("rotate" satisfies TransformMode);
        return true;
      case "Digit3":
        gizmo.setMode("scale" satisfies TransformMode);
        return true;
      case "KeyG":
        if (placement.getIntent()) {
          ghostPreview.cycleGridSnap();
          const snap = ghostPreview.getGridSnap();
          hud.setMessage(
            snap > 0
              ? `Grid snap: ${snap} units. Wheel to push/pull. Esc to cancel.`
              : `Grid snap: off. Wheel to push/pull. Esc to cancel.`,
          );
          return true;
        }
        return false;
      case "KeyF":
        if (placement.getIntent()) {
          // Re-center: zero out any push/pull offset so the ghost snaps
          // back to the crosshair surface hit.
          ghostPreview.adjustDistance(-ghostPreview.getDistanceOffset());
          return true;
        }
        return false;
      case "Escape":
        if (armedUserPrefabId) {
          armedUserPrefabId = null;
          hud.setMessage(null);
          return true;
        }
        if (palette.isOpen()) {
          palette.close();
          return true;
        }
        if (placement.getIntent()) {
          placement.cancelPlacement();
          ghostPreview.setIntent(null, currentSerialized);
          hud.setCrosshairArmed(false);
          hud.setMessage(null);
          return true;
        }
        // Esc with a selection clears it and detaches the gizmo
        if (selection) {
          selection = null;
          secondarySelections = [];
          inspector.setSelection(null);
          refreshSelectionCountHud();
          setGizmoTarget(null);
          return true;
        }
        return false;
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
      input.forward = input.back = input.left = input.right = false;
      input.up = input.down = input.sprint = false;
    }
  }

  function update(deltaSeconds: number): void {
    if (subState === "build") {
      flycam.update(deltaSeconds, input);
      if (placement.getIntent()) {
        ghostPreview.update(deps.camera, deps.scene);
      }
    }
  }

  // Mouse wheel while placement is armed pushes/pulls the ghost along the
  // view ray. Shift scales for fine-grained control. Wheel events bubble
  // to window when the canvas isn't focused, so we listen on window and
  // gate by placement intent.
  const wheelHandler = (event: WheelEvent): void => {
    if (subState !== "build") return;
    if (!placement.getIntent()) return;
    event.preventDefault();
    // deltaY > 0 means wheel down → push object away from camera.
    // deltaY < 0 means wheel up → pull object toward camera.
    const scale = event.shiftKey ? 0.25 : 1;
    const delta = Math.sign(event.deltaY) * scale;
    ghostPreview.adjustDistance(delta);
  };
  window.addEventListener("wheel", wheelHandler, { passive: false });

  // Test fixture globals for smoke tests. Mirroring the pattern used by
  // render_game_to_text, debug_camera_look, etc. which are also unconditionally
  // exposed (the smoke test runs against the built dist).
  if (typeof window !== "undefined") {
    (window as any).__forgeTestPlaceAlignFixtures = () => {
      const level = commandStack.getLevel() as any;
      const n = (level.platforms as any[]).length;
      const picks: Array<{ collection: string; id: string }> = [];
      for (let i = 0; i < 3; i++) {
        const id = `test-align-${n + i}-${Date.now().toString(36)}`;
        commandStack.apply({
          label: "Place object in platforms",
          apply(lvl: any) {
            const entry = {
              id,
              position: [i * 4, 2 + i * 1.5, 0],
              size: [2, 0.5, 2],
              color: "#6680ff",
            };
            return { ...lvl, platforms: [...lvl.platforms, entry] };
          },
          revert(lvl: any) {
            return { ...lvl, platforms: (lvl.platforms as any[]).filter((e) => e.id !== id) };
          },
        });
        picks.push({ collection: "platforms", id });
      }
      return picks;
    };

    (window as any).__forgeTestSelect = (picks: Array<{ collection: string; id: string }>) => {
      if (picks.length === 0) return;
      const level = commandStack.getLevel() as any;
      const findLevelEntry = (collection: string, id: string) =>
        (level[collection] as any[]).find((e) => e.id === id);
      const [first, ...rest] = picks;
      const firstEntry = findLevelEntry(first.collection, first.id);
      if (!firstEntry) return;
      selection = { collection: first.collection as CollectionKey, entry: firstEntry };
      secondarySelections = rest
        .map((p) => {
          const e = findLevelEntry(p.collection, p.id);
          return e ? { collection: p.collection as CollectionKey, entry: e } : null;
        })
        .filter((s): s is InspectorSelection => s !== null);
      inspector.open();
      inspector.setSelection(selection);
      refreshSelectionCountHud();
    };
  }

  return {
    update,
    handleKeyDown,
    handleKeyUp,
    handleMouseMove,
    handlePointerLockChange,
    handleLeftClick,
    dispose() {
      if (autosaveTimer !== null) {
        window.clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
      window.removeEventListener("beforeunload", beforeUnloadHandler);
      window.removeEventListener("wheel", wheelHandler);
      ghostPreview.dispose();
      gizmo.attach(null);
      deps.scene.remove(gizmoHelper);
      gizmo.dispose();
      inspector.dispose();
      palette.dispose();
      historyPanel.dispose();
      historyController.dispose();
      unsubscribeMeasure();
      measureOverlay.dispose();
      measureTool.dispose();
      flycam.dispose();
      hud.dispose();
      if (typeof window !== "undefined") {
        delete (window as any).__forgeTestPlaceAlignFixtures;
        delete (window as any).__forgeTestSelect;
      }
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
    applyCommand,
    undo,
    redo,
    getUndoDepth: () => commandStack.undoDepth(),
    getRedoDepth: () => commandStack.redoDepth(),
    getLevel: () => commandStack.getLevel(),
    getValidation: () => lastValidation,
    enterPlaySubState: () => enterPlay(),
    hasUnsavedChanges: () => dirty,
    getOpenEntryName: () => openEntryName,
    getComplexity: () => computeComplexity(currentSerialized),
    hasActiveSelection: () => selection !== null,
    hasArmedPlacement: () => placement.getIntent() !== null,
    isBorrowedFromCommunity: () => isBorrowed,
    saveBorrowedToLibrary,
    getObjectCount: () => {
      const level = commandStack.getLevel() as any;
      let n = 0;
      for (const key of FORGE_COLLECTION_KEYS) {
        const arr = level[key];
        if (Array.isArray(arr)) n += arr.length;
      }
      return n;
    },
    getHistory: () => commandStack.getHistory(),
    getActiveTool: () => activeToolId,
    setActiveTool: (id) => {
      if (activeToolId === id) return;
      activeToolId = id;
      hud.setMeasureChipActive(id === "measure");
    },
    getMeasure: () => measureState,
    getSelectedIds: () => collectSelectedIds(),
    getSelectedEntries: () => {
      const level = commandStack.getLevel() as any;
      const out: Array<{
        collection: CollectionKey;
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
    getUserPrefabs: () => userPrefabLibrary.listIndex(),
    handleForgePointerDown(event: MouseEvent): boolean {
      if (activeToolId === "measure") {
        measureTool.onPointerDown(makeToolContext(), event.clientX, event.clientY);
        return true;
      }
      if (armedUserPrefabId) {
        const prefab = userPrefabLibrary.load(armedUserPrefabId);
        if (!prefab) { armedUserPrefabId = null; return false; }
        const hit = makeToolContext().raycast(event.clientX, event.clientY);
        const anchor: [number, number, number] = [hit.x, hit.y, hit.z];
        const level = commandStack.getLevel() as any;
        const lengths = {} as Record<CollectionKey, number>;
        for (const k of FORGE_COLLECTION_KEYS) {
          lengths[k as CollectionKey] = Array.isArray(level[k]) ? (level[k] as unknown[]).length : 0;
        }
        const { entries } = instantiatePrefab(prefab, anchor, lengths);
        commandStack.apply(
          createPlaceMultipleCommand({
            label: `Place prefab ${prefab.name}`,
            entries,
          }),
        );
        armedUserPrefabId = null;
        hud.setMessage(null);
        return true;
      }
      return false;
    },
    handleForgePointerMove(event: MouseEvent): void {
      if (activeToolId === "measure") {
        measureTool.onPointerMove(makeToolContext(), event.clientX, event.clientY);
      }
    },
  };
}
