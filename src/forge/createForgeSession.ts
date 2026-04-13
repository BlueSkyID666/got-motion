import "./style.css";
import { Raycaster, Vector2, Vector3 } from "three";
import type { Object3D, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { LevelDefinition } from "../game/content/types";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";
import { deserializeSerializedLevel, cloneSerializedLevel, validateSerializedLevelDefinition } from "../game/content/serialized/schema";
import type { WorldVisuals } from "../render/objects/createWorldVisuals";
import { createFlycam, type FlycamInput } from "./flycam";
import { createForgeHud } from "./ui/hud";
import { createCommandStack, type CommandStackHandle, type ForgeCommand, createSetPropertyCommand, createDeleteCommand, createPlaceCommand } from "./commands";
import { createPlacement } from "./placement";
import { createForgePalette } from "./ui/palette";
import { createForgeInspector, type InspectorHandle, type InspectorSelection } from "./ui/inspector";
import type { CollectionKey } from "../shared/objectSchema";
import { createForgeLibrary, captureThumbnailFromCanvas } from "./library";
import { saveForgeAutosave, clearForgeAutosave } from "./autosave";
import { validateForgeLevel, type ForgeValidationResult } from "./validation";

export type ForgeSubState = "build" | "play";

export interface RuntimeForgeHooks {
  freezeMarble(): void;
  thawMarble(): void;
  teleportMarbleToSpawn(): void;
  resetRunState(): void;
  snapCameraBehindMarble(): void;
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
}

export interface ForgeSessionHandle {
  update(deltaSeconds: number): void;
  handleKeyDown(event: KeyboardEvent): boolean;
  handleKeyUp(event: KeyboardEvent): boolean;
  handleMouseMove(dxPx: number, dyPx: number): void;
  handlePointerLockChange(locked: boolean): void;
  handleLeftClick(): void;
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
  const flycam = createFlycam(deps.camera);
  const hud = createForgeHud(deps.hudHost);
  const library = createForgeLibrary();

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
    },
  );

  const inspector: InspectorHandle = createForgeInspector(deps.hudHost, {
    onFieldCommit: (collection, entryId, path, previousValue, nextValue) => {
      applyCommand(
        createSetPropertyCommand({ collection, entryId, path, previousValue, nextValue }),
      );
      // refreshSelectionFromLevel is called by commandStack onChange above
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

  const placement = createPlacement();
  const palette = createForgePalette(deps.hudHost, {
    onPick: (collection) => {
      placement.armPlacement({ collection });
      palette.close();
      hud.setCrosshairArmed(true);
      hud.setMessage(`Placement armed: ${collection}. Click to place. Esc to cancel.`);
    },
  });

  function rearmAutosave(): void {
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

  function duplicateSelection(): void {
    if (subState !== "build") return;
    if (!selection) {
      hud.setMessage("Nothing selected to duplicate");
      window.setTimeout(() => hud.setMessage(null), 1200);
      return;
    }
    const sourceCollection = selection.collection;
    const cloned = structuredClone(selection.entry) as { id: string } & Record<string, unknown>;
    // Generate a unique id by appending -copy-N for the smallest unused N
    const list = (currentSerialized as any)[sourceCollection] as { id: string }[];
    const existingIds = new Set(list.map((entry) => entry.id));
    let suffix = 1;
    let newId = `${selection.entry.id}-copy-${suffix}`;
    while (existingIds.has(newId)) {
      suffix += 1;
      newId = `${selection.entry.id}-copy-${suffix}`;
    }
    cloned.id = newId;
    // Offset the duplicate so it doesn't sit exactly on top of the source.
    // Both position (Vec3) and basePosition (used by moving objects) are
    // checked.
    const positionField =
      Array.isArray((cloned as any).position) ? "position"
      : Array.isArray((cloned as any).basePosition) ? "basePosition"
      : null;
    if (positionField) {
      const pos = (cloned as any)[positionField] as number[];
      (cloned as any)[positionField] = [pos[0] + 2, pos[1], pos[2] + 2];
    }
    applyCommand(createPlaceCommand({ collection: sourceCollection as any, entry: cloned }));
    // Promote the new duplicate to the active selection so the inspector
    // reflects it. refreshSelectionFromLevel runs first via the command
    // stack onChange, so the selection here points at the newly cloned id.
    const newEntry = findEntry(sourceCollection, newId);
    if (newEntry) {
      selection = { collection: sourceCollection, entry: newEntry };
      inspector.setSelection(selection);
    }
  }

  function undo(): void {
    commandStack.undo();
  }

  function redo(): void {
    commandStack.redo();
  }

  function findForgeObjectId(
    object: Object3D,
  ): { collection: CollectionKey; id: string } | null {
    let node: Object3D | null = object;
    while (node) {
      const marker = node.userData?.forgeObjectId;
      if (marker && typeof marker === "object" && marker.collection && marker.id) {
        return marker as { collection: CollectionKey; id: string };
      }
      node = node.parent;
    }
    return null;
  }

  function handleLeftClick(): void {
    if (subState !== "build") return;

    // Placement takes priority when armed
    if (placement.getIntent()) {
      const command = placement.tryPlaceAtCrosshair(deps.camera, deps.scene, currentSerialized);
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
        if (entry) {
          selection = { collection: forgeId.collection, entry };
          inspector.setSelection(selection);
        }
        return;
      }
    }

    // Miss — deselect
    selection = null;
    inspector.setSelection(null);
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
    subState = "build";
    hud.setSubState("build");
    hud.setMessage("Press Tab to test. Press M to return to main menu.");
    flycam.enable();
  }

  function enterPlay(): void {
    subState = "play";
    deps.runtimeHooks.thawMarble();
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

  function handleKeyDown(event: KeyboardEvent): boolean {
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

    switch (event.code) {
      case "KeyW": input.forward = true; return true;
      case "KeyS":
        if (event.ctrlKey || event.metaKey) {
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
        if (palette.isOpen()) palette.close();
        else palette.open();
        return true;
      case "KeyI":
        if (inspector.isOpen()) inspector.close();
        else inspector.open();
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
    }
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
      inspector.dispose();
      palette.dispose();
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
  };
}
