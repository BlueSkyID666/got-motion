import type { LevelDefinition } from "../types";
import {
  deserializeSerializedLevel,
  type SerializedLevelDefinition,
  validateSerializedLevelDefinition,
} from "./schema";

export const DEFAULT_EDITOR_DRAFT_ID = "level-editor-draft";
export const DEFAULT_EDITOR_AUTOSAVE_ID = "level-editor-autosave";
const EDITOR_DRAFT_STORAGE_PREFIX = "got-motion-editor-draft-v1:";
const EDITOR_AUTOSAVE_STORAGE_PREFIX = "got-motion-editor-autosave-v1:";

export interface LevelEditorAutosaveSnapshot {
  savedAtMs: number;
  sourceLabel: string;
  workingFileName: string | null;
  level: SerializedLevelDefinition;
}

function getDraftStorageKey(draftId: string) {
  return `${EDITOR_DRAFT_STORAGE_PREFIX}${draftId}`;
}

function getAutosaveStorageKey(autosaveId: string) {
  return `${EDITOR_AUTOSAVE_STORAGE_PREFIX}${autosaveId}`;
}

export function saveLevelEditorDraft(level: SerializedLevelDefinition, draftId = DEFAULT_EDITOR_DRAFT_ID) {
  window.localStorage.setItem(getDraftStorageKey(draftId), JSON.stringify(level));
}

export function loadLevelEditorDraft(
  draftId = DEFAULT_EDITOR_DRAFT_ID,
): SerializedLevelDefinition | null {
  const raw = window.localStorage.getItem(getDraftStorageKey(draftId));

  if (!raw) {
    return null;
  }

  try {
    return validateSerializedLevelDefinition(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function saveLevelEditorAutosave(
  level: SerializedLevelDefinition,
  options?: {
    savedAtMs?: number;
    sourceLabel?: string;
    workingFileName?: string | null;
  },
  autosaveId = DEFAULT_EDITOR_AUTOSAVE_ID,
) {
  const snapshot: LevelEditorAutosaveSnapshot = {
    savedAtMs: options?.savedAtMs ?? Date.now(),
    sourceLabel: options?.sourceLabel ?? "Editor Session",
    workingFileName: options?.workingFileName ?? null,
    level,
  };
  window.localStorage.setItem(getAutosaveStorageKey(autosaveId), JSON.stringify(snapshot));
  return snapshot;
}

export function loadLevelEditorAutosave(
  autosaveId = DEFAULT_EDITOR_AUTOSAVE_ID,
): LevelEditorAutosaveSnapshot | null {
  const raw = window.localStorage.getItem(getAutosaveStorageKey(autosaveId));

  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as Partial<LevelEditorAutosaveSnapshot>;
    if (typeof parsed.savedAtMs !== "number" || !parsed.level) {
      return null;
    }

    return {
      savedAtMs: parsed.savedAtMs,
      sourceLabel: typeof parsed.sourceLabel === "string" ? parsed.sourceLabel : "Recovered Session",
      workingFileName: typeof parsed.workingFileName === "string" ? parsed.workingFileName : null,
      level: validateSerializedLevelDefinition(parsed.level),
    };
  } catch {
    return null;
  }
}

export function clearLevelEditorAutosave(autosaveId = DEFAULT_EDITOR_AUTOSAVE_ID) {
  window.localStorage.removeItem(getAutosaveStorageKey(autosaveId));
}

export function getRequestedDraftId(): string | null {
  if (typeof window === "undefined") {
    return null;
  }

  return new URLSearchParams(window.location.search).get("draftLevel");
}

export function hasRequestedDraftPreview() {
  return getRequestedDraftId() !== null;
}

export function loadRequestedDraftRuntimeLevel(): LevelDefinition | null {
  if (typeof window === "undefined") {
    return null;
  }

  const draftId = getRequestedDraftId();
  if (!draftId) {
    return null;
  }

  const serialized = loadLevelEditorDraft(draftId);
  return serialized ? deserializeSerializedLevel(serialized) : null;
}
