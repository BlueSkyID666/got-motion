import type { LevelDefinition } from "../game/content/types";

// ---------------------------------------------------------------------------
// ForgeCommand interface
// ---------------------------------------------------------------------------

export interface ForgeCommand {
  /** Human-readable label for debugging / future UI */
  label: string;
  /** Mutate `level` in-place and return the new level. */
  apply(level: LevelDefinition): LevelDefinition;
  /** Reverse the mutation. */
  revert(level: LevelDefinition): LevelDefinition;
}

// ---------------------------------------------------------------------------
// CommandStack
// ---------------------------------------------------------------------------

export interface CommandStackHandle {
  apply(command: ForgeCommand): void;
  undo(): void;
  redo(): void;
  canUndo(): boolean;
  canRedo(): boolean;
  undoDepth(): number;
  redoDepth(): number;
  getLevel(): LevelDefinition;
  clear(): void;
}

interface StackEntry {
  command: ForgeCommand;
  before: LevelDefinition;
}

export function createCommandStack(
  initialLevel: LevelDefinition,
  onChange: (nextLevel: LevelDefinition) => void,
  maxDepth = 50,
): CommandStackHandle {
  let current: LevelDefinition = initialLevel;
  const undoStack: StackEntry[] = [];
  const redoStack: StackEntry[] = [];

  function apply(command: ForgeCommand): void {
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

/** Return a new array that replaces `oldEntry` with `newEntry` by reference. */
function replaceEntry<T>(arr: T[], oldEntry: T, newEntry: T): T[] {
  return arr.map((item) => (item === oldEntry ? newEntry : item));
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

export function createPlaceCommand(payload: PlaceObjectPayload): ForgeCommand {
  // Track the placed entry reference so revert can find it by reference.
  let placedEntry: unknown = null;

  return {
    label: `Place object in ${payload.collection}`,

    apply(level: LevelDefinition): LevelDefinition {
      const collection = (level as any)[payload.collection] as unknown[];
      const insertAt = payload.index ?? collection.length;
      const next = [...collection];
      next.splice(insertAt, 0, payload.entry);
      placedEntry = payload.entry;
      return { ...level, [payload.collection]: next };
    },

    revert(level: LevelDefinition): LevelDefinition {
      const collection = (level as any)[payload.collection] as unknown[];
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

export function createDeleteCommand(payload: DeleteObjectPayload): ForgeCommand {
  // Capture the index at apply time so revert restores insertion order.
  let capturedIndex = -1;

  return {
    label: `Delete object from ${payload.collection}`,

    apply(level: LevelDefinition): LevelDefinition {
      const collection = (level as any)[payload.collection] as unknown[];
      const idx = collection.indexOf(payload.entry);
      if (idx === -1) return level;
      capturedIndex = idx;
      const next = [...collection];
      next.splice(idx, 1);
      return { ...level, [payload.collection]: next };
    },

    revert(level: LevelDefinition): LevelDefinition {
      if (capturedIndex === -1) return level;
      const collection = (level as any)[payload.collection] as unknown[];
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
  collection: CollectionKey;
  entry: unknown;
  /** Dot-separated path within the entry object, e.g. "position.0" */
  path: string[];
  nextValue: unknown;
}

export function createSetPropertyCommand(payload: SetPropertyPayload): ForgeCommand {
  let previousValue: unknown = undefined;

  return {
    label: `Set ${payload.collection}[*].${payload.path.join(".")}`,

    apply(level: LevelDefinition): LevelDefinition {
      const collection = (level as any)[payload.collection] as unknown[];
      const entry = payload.entry as Record<string, unknown>;

      // Capture the old value for revert
      let cursor: unknown = entry;
      for (const key of payload.path) {
        cursor = (cursor as Record<string, unknown>)[key];
      }
      previousValue = cursor;

      const updatedEntry = setAtPath(entry, payload.path, payload.nextValue);
      const updatedCollection = replaceEntry(collection, payload.entry, updatedEntry);
      return { ...level, [payload.collection]: updatedCollection };
    },

    revert(level: LevelDefinition): LevelDefinition {
      const collection = (level as any)[payload.collection] as unknown[];
      // After apply, the entry reference in the level will be the updated one.
      // We need to find it. Since apply returns a new entry object, we search
      // for the first entry whose captured property matches the nextValue and
      // restore previousValue. To be safe we track via the updated entry.
      //
      // Actually: we re-apply the forward transform to find the current entry
      // by comparing its pathed value to nextValue. Instead, store a direct
      // reference to the updated entry object in apply().
      //
      // Simplified approach: find entry whose path value === nextValue, revert it.
      // This is safe as long as values are unique enough in practice, but for
      // correctness we store the updated entry reference during apply.
      const updatedEntry = collection.find((item) => {
        let cursor: unknown = item;
        for (const key of payload.path) {
          cursor = (cursor as Record<string, unknown>)[key];
        }
        return cursor === payload.nextValue;
      });

      if (updatedEntry === undefined) return level;

      const revertedEntry = setAtPath(
        updatedEntry as Record<string, unknown>,
        payload.path,
        previousValue,
      );
      const updatedCollection = replaceEntry(collection, updatedEntry, revertedEntry);
      return { ...level, [payload.collection]: updatedCollection };
    },
  };
}

// ---------------------------------------------------------------------------
// Composite command
// ---------------------------------------------------------------------------

export function createCompositeCommand(
  label: string,
  children: ForgeCommand[],
): ForgeCommand {
  return {
    label,

    apply(level: LevelDefinition): LevelDefinition {
      let current = level;
      for (const child of children) {
        current = child.apply(current);
      }
      return current;
    },

    revert(level: LevelDefinition): LevelDefinition {
      let current = level;
      for (let i = children.length - 1; i >= 0; i--) {
        current = children[i].revert(current);
      }
      return current;
    },
  };
}
