import type { CollectionKey } from "../commands";

const INDEX_KEY = "got-motion-forge-prefabs-v1:index";
const ENTRY_PREFIX = "got-motion-forge-prefabs-v1:";

type Vec3 = [number, number, number];

const BASE_POSITION_COLLECTIONS: ReadonlySet<CollectionKey> = new Set([
  "movingPlatforms",
  "movingHazards",
]);

function positionField(collection: CollectionKey): "basePosition" | "position" {
  return BASE_POSITION_COLLECTIONS.has(collection) ? "basePosition" : "position";
}

function getEntryPosition(entry: Record<string, unknown>, collection: CollectionKey): Vec3 | undefined {
  const value = entry[positionField(collection)];
  return Array.isArray(value) ? (value as Vec3) : undefined;
}

const ID_PREFIX: Record<CollectionKey, string> = {
  platforms: "platform",
  movingPlatforms: "moving-platform",
  pickups: "pickup",
  powerups: "powerup",
  timeBonuses: "clock",
  bumpers: "bumper",
  trapdoors: "trapdoor",
  fans: "fan",
  pulseBeacons: "beacon",
  teleporters: "teleporter",
  boostPads: "boost-pad",
  flowVolumes: "flow",
  hazards: "hazard",
  movingHazards: "moving-hazard",
  checkpoints: "checkpoint",
  eggs: "egg",
  magnets: "magnet",
};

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

export interface SelectionSlice {
  collection: CollectionKey;
  entry: Record<string, unknown>;
}

export function buildPrefabFromSelection(
  slices: SelectionSlice[],
  meta: { id: string; name: string; subCategory: string; description: string },
): { prefab: UserPrefab; droppedTeleporterLinks: number } {
  const positions = slices
    .map((s) => getEntryPosition(s.entry, s.collection))
    .filter((p): p is Vec3 => Array.isArray(p));
  const centroid: Vec3 = positions.length > 0
    ? [
        positions.reduce((a, p) => a + p[0], 0) / positions.length,
        positions.reduce((a, p) => a + p[1], 0) / positions.length,
        positions.reduce((a, p) => a + p[2], 0) / positions.length,
      ]
    : [0, 0, 0];

  let droppedTeleporterLinks = 0;
  const teleporterSlices = slices.filter((s) => s.collection === "teleporters");
  const pairGroups = new Map<string, number>();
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
    const position = getEntryPosition(s.entry, s.collection) ?? [0, 0, 0];
    const template: Record<string, unknown> = { ...s.entry };
    delete template.id;
    delete template[positionField(s.collection)];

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

export interface InstantiateResult {
  entries: Array<{ collection: CollectionKey; entry: Record<string, unknown> }>;
}

export function instantiatePrefab(
  prefab: UserPrefab,
  anchor: Vec3,
  currentCollectionLengths: Record<CollectionKey, number>,
): InstantiateResult {
  const freshIds = new Map<number, string>();
  const perCollectionCounter = { ...currentCollectionLengths };
  prefab.entries.forEach((pe, i) => {
    const collection = pe.collection;
    const n = perCollectionCounter[collection] ?? 0;
    const id = `${ID_PREFIX[collection]}-${n + 1}`;
    perCollectionCounter[collection] = n + 1;
    freshIds.set(i, id);
  });

  const pairIdMap = new Map<string, string>();
  const entries: InstantiateResult["entries"] = prefab.entries.map((pe, i) => {
    const computedPosition: Vec3 = [
      anchor[0] + pe.offsetPosition[0],
      anchor[1] + pe.offsetPosition[1],
      anchor[2] + pe.offsetPosition[2],
    ];
    const entry: Record<string, unknown> = { ...pe.template, id: freshIds.get(i)! };
    entry[positionField(pe.collection)] = computedPosition;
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
