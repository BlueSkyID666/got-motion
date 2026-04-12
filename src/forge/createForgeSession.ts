import "./style.css";
import { Vector3 } from "three";
import type { PerspectiveCamera, Scene, WebGLRenderer } from "three";
import type { LevelDefinition } from "../game/content/types";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";
import { deserializeSerializedLevel } from "../game/content/serialized/schema";
import type { WorldVisuals } from "../render/objects/createWorldVisuals";
import { createFlycam, type FlycamInput } from "./flycam";
import { createForgeHud } from "./ui/hud";
import { createCommandStack, type CommandStackHandle, type ForgeCommand } from "./commands";
import { createPlacement } from "./placement";
import { createForgePalette } from "./ui/palette";

export type ForgeSubState = "build" | "play";

export interface ForgeSessionDeps {
  camera: PerspectiveCamera;
  scene: Scene;
  renderer: WebGLRenderer;
  hudHost: HTMLElement;
  worldVisuals: WorldVisuals;
  level: LevelDefinition;
  serializedLevel: SerializedLevelDefinition;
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
}

interface FlyInputState extends FlycamInput {}

export function createForgeSession(deps: ForgeSessionDeps): ForgeSessionHandle {
  const flycam = createFlycam(deps.camera);
  const hud = createForgeHud(deps.hudHost);

  let subState: ForgeSubState = "build";
  let currentSerialized: SerializedLevelDefinition = deps.serializedLevel;
  // Deserialized runtime level — kept in sync via the commandStack onChange callback.
  // Reserved for Task 9 selection queries and future runtime lookups.
  let currentRuntime: LevelDefinition = deserializeSerializedLevel(currentSerialized);

  const commandStack: CommandStackHandle<SerializedLevelDefinition> = createCommandStack<SerializedLevelDefinition>(
    currentSerialized,
    (nextSerialized) => {
      currentSerialized = nextSerialized;
      currentRuntime = deserializeSerializedLevel(nextSerialized);
      deps.worldVisuals.syncLevel(currentRuntime);
    },
  );

  const placement = createPlacement();
  const palette = createForgePalette(deps.hudHost, {
    onPick: (collection) => {
      placement.armPlacement({ collection });
      palette.close();
      hud.setCrosshairArmed(true);
      hud.setMessage(`Placement armed: ${collection}. Click to place. Esc to cancel.`);
    },
  });

  function applyCommand(command: ForgeCommand<any>): void {
    commandStack.apply(command);
  }

  function undo(): void {
    commandStack.undo();
  }

  function redo(): void {
    commandStack.redo();
  }

  function handleLeftClick(): void {
    if (subState !== "build") return;
    if (!placement.getIntent()) return;
    const command = placement.tryPlaceAtCrosshair(deps.camera, deps.scene, currentSerialized);
    if (command) {
      applyCommand(command);
      // Stay armed for chain-placement
    }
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

  // level.start is [x, y, z]
  const spawnX = deps.level.start[0];
  const spawnY = deps.level.start[1];
  const spawnZ = deps.level.start[2];
  flycam.teleport(
    new Vector3(spawnX, spawnY + 12, spawnZ + 12),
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
  };
}
