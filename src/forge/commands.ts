import type { LevelDefinition } from "../game/content/types";

// ---------------------------------------------------------------------------
// ForgeCommand interface
// ---------------------------------------------------------------------------

export interface ForgeCommand<L = LevelDefinition> {
  /** Human-readable label for debugging / future UI */
  label: string;
  /** Pure transform: given the current level, return the next level. */
  apply(level: L): L;
  /** Reverse the transform. */
  revert(level: L): L;
}

// ---------------------------------------------------------------------------
// CommandStack
// ---------------------------------------------------------------------------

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
}

interface StackEntry<L> {
  command: ForgeCommand<L>;
  before: L;
}

export function createCommandStack<L = LevelDefinition>(
  initialLevel: L,
  onChange: (nextLevel: L) => void,
  maxDepth = 50,
): CommandStackHandle<L> {
  let current: L = initialLevel;
  const undoStack: StackEntry<L>[] = [];
  const redoStack: StackEntry<L>[] = [];

  function apply(command: ForgeCommand<L>): void {
    const before = current;
    const next = command.apply(current);
    undoStack.push({ command, before });
    if (undoStack.length > maxDepth) {
      undoStack.shift();
    }
    redoStack.length = 0;
    current = next;
    onChange(current);
  }

  function undo(): void {
    const entry = undoStack.pop();
    if (!entry) return;
    const reverted = entry.command.revert(current);
    redoStack.push({ command: entry.command, before: entry.before });
    current = reverted;
    onChange(current);
  }

  function redo(): void {
    const entry = redoStack.pop();
    if (!entry) return;
    const next = entry.command.apply(current);
    undoStack.push({ command: entry.command, before: entry.before });
    if (undoStack.length > maxDepth) {
      undoStack.shift();
    }
    current = next;
    onChange(current);
  }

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
  };
}

// ---------------------------------------------------------------------------
// Collection key union
// ---------------------------------------------------------------------------

export type CollectionKey =
  | "platforms"
  | "movingPlatforms"
  | "pickups"
  | "powerups"
  | "timeBonuses"
  | "bumpers"
  | "trapdoors"
  | "fans"
  | "pulseBeacons"
  | "teleporters"
  | "boostPads"
  | "flowVolumes"
  | "hazards"
  | "movingHazards"
  | "checkpoints"
  | "eggs"
  | "magnets";

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/**
 * Return a new level with the entry identified by `entryId` in
 * `collection` replaced by `transform(entry)`.
 */
function replaceEntry(
  level: any,
  collection: CollectionKey,
  entryId: string,
  transform: (entry: Record<string, unknown>) => Record<string, unknown>,
): any {
  const arr = level[collection] as Array<Record<string, unknown>>;
  const next = arr.map((item) => (item["id"] === entryId ? transform(item) : item));
  return { ...level, [collection]: next };
}

/**
 * Return a new object with the nested property at `path` set to `value`.
 * E.g. setAtPath({ a: { b: 1 } }, ["a", "b"], 2) → { a: { b: 2 } }
 */
function setAtPath(obj: Record<string, unknown>, path: string[], value: unknown): Record<string, unknown> {
  if (path.length === 0) return obj;
  const [head, ...rest] = path;
  if (rest.length === 0) {
    return { ...obj, [head]: value };
  }
  return {
    ...obj,
    [head]: setAtPath(obj[head] as Record<string, unknown>, rest, value),
  };
}

// ---------------------------------------------------------------------------
// PlaceObject command
// ---------------------------------------------------------------------------

export interface PlaceObjectPayload {
  collection: CollectionKey;
  entry: unknown;
  /** If omitted, the entry is appended to the end of the collection. */
  index?: number;
}

export function createPlaceCommand(payload: PlaceObjectPayload): ForgeCommand<any> {
  // Track the placed entry reference so revert can find it by reference.
  let placedEntry: unknown = null;

  return {
    label: `Place object in ${payload.collection}`,

    apply(level: any): any {
      const collection = level[payload.collection] as unknown[];
      const insertAt = payload.index ?? collection.length;
      const next = [...collection];
      next.splice(insertAt, 0, payload.entry);
      placedEntry = payload.entry;
      return { ...level, [payload.collection]: next };
    },

    revert(level: any): any {
      const collection = level[payload.collection] as unknown[];
      const idx = collection.indexOf(placedEntry);
      if (idx === -1) return level;
      const next = [...collection];
      next.splice(idx, 1);
      return { ...level, [payload.collection]: next };
    },
  };
}

// ---------------------------------------------------------------------------
// DeleteObject command
// ---------------------------------------------------------------------------

export interface DeleteObjectPayload {
  collection: CollectionKey;
  entry: unknown;
}

export function createDeleteCommand(payload: DeleteObjectPayload): ForgeCommand<any> {
  // Capture the index at apply time so revert restores insertion order.
  let capturedIndex = -1;

  return {
    label: `Delete object from ${payload.collection}`,

    apply(level: any): any {
      const collection = level[payload.collection] as unknown[];
      const idx = collection.indexOf(payload.entry);
      if (idx === -1) return level;
      capturedIndex = idx;
      const next = [...collection];
      next.splice(idx, 1);
      return { ...level, [payload.collection]: next };
    },

    revert(level: any): any {
      if (capturedIndex === -1) return level;
      const collection = level[payload.collection] as unknown[];
      const next = [...collection];
      next.splice(capturedIndex, 0, payload.entry);
      return { ...level, [payload.collection]: next };
    },
  };
}

// ---------------------------------------------------------------------------
// SetProperty command
// ---------------------------------------------------------------------------

export interface SetPropertyPayload {
  collection: PlaceObjectPayload["collection"];
  entryId: string;
  path: string[]; // e.g. ["position", "x"] or ["strength"]
  previousValue: unknown;
  nextValue: unknown;
}

export function createSetPropertyCommand(payload: SetPropertyPayload): ForgeCommand<any> {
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

// ---------------------------------------------------------------------------
// Composite command
// ---------------------------------------------------------------------------

export interface CompositePayload {
  label: string;
  commands: ForgeCommand<any>[];
}

export function createCompositeCommand(payload: CompositePayload): ForgeCommand<any> {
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
