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
  publishedAs?: string;  // Community level id if published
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
    publishedAs?: string;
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

  function loadEntryById(id: string): ForgeLibraryEntry | null {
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
        publishedAs: typeof parsed.publishedAs === "string" ? parsed.publishedAs : undefined,
        level,
      };
    } catch {
      return null;
    }
  }

  const handle: LibraryHandle = {
    listEntries() {
      return readIndex().slice().sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    },

    loadEntry(id) {
      return loadEntryById(id);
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
        publishedAs: "publishedAs" in input ? input.publishedAs : existing?.publishedAs,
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
      const entry = loadEntryById(id);
      if (!entry) return;
      entry.name = name;
      entry.updatedAtMs = Date.now();
      window.localStorage.setItem(ENTRY_PREFIX + id, JSON.stringify(entry));
      const nextIndex = index.map((e) =>
        e.id === id ? { ...e, name, updatedAtMs: entry.updatedAtMs } : e,
      );
      writeIndex(nextIndex);
    },

    deleteEntry(id) {
      const index = readIndex();
      window.localStorage.removeItem(ENTRY_PREFIX + id);
      writeIndex(index.filter((e) => e.id !== id));
    },

    updatePlaytimeBest(id, playtimeMs) {
      const entry = loadEntryById(id);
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

  return handle;
}

export function markEntryPublished(libraryHandle: LibraryHandle, entryId: string, communityId: string): void {
  const entry = libraryHandle.loadEntry(entryId);
  if (!entry) return;
  libraryHandle.saveEntry({
    id: entry.id,
    name: entry.name,
    author: entry.author,
    level: entry.level,
    thumbnailDataUrl: entry.thumbnailDataUrl,
    status: entry.status,
    playtimeBestMs: entry.playtimeBestMs,
    publishedAs: communityId,
  });
}

export function markEntryUnpublished(libraryHandle: LibraryHandle, entryId: string): void {
  const entry = libraryHandle.loadEntry(entryId);
  if (!entry) return;
  libraryHandle.saveEntry({
    id: entry.id,
    name: entry.name,
    author: entry.author,
    level: entry.level,
    thumbnailDataUrl: entry.thumbnailDataUrl,
    status: entry.status,
    playtimeBestMs: entry.playtimeBestMs,
    publishedAs: undefined,
  });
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
