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
    // quota - drop silently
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
