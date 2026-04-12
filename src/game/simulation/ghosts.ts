import type { PowerupType } from "../content/level";
import { clamp } from "../utils/math";

const STORAGE_KEY = "got-motion-ghosts-v1";
const GHOST_SHARE_PREFIX = "GOTMOTION_GHOST:";

const VALID_GHOST_POWERUPS = new Set<PowerupType>([
  "superJump",
  "superBounce",
  "shockwave",
  "shockAbsorber",
  "gravityModifier",
  "gyrocopter",
  "superSpeed",
  "megaMarble",
]);

export interface GhostSample {
  timeMs: number;
  position: [number, number, number];
  rotation: [number, number, number, number];
  activePowerupType: PowerupType | null;
}

export interface GhostRunRecord {
  levelId: string;
  timeMs: number;
  samples: GhostSample[];
  recordedAt: string;
}

export type GhostStore = Record<string, GhostRunRecord>;

export interface GhostPose {
  position: [number, number, number];
  rotation: [number, number, number, number];
  activePowerupType: PowerupType | null;
  finished: boolean;
}

function sanitizeGhostPowerupType(value: unknown): PowerupType | null {
  return typeof value === "string" && VALID_GHOST_POWERUPS.has(value as PowerupType)
    ? (value as PowerupType)
    : null;
}

function normalizeGhostRecord(levelIdKey: string, record: Partial<GhostRunRecord>): GhostRunRecord | null {
  if (
    typeof record?.levelId !== "string" ||
    record.levelId !== levelIdKey ||
    typeof record.timeMs !== "number" ||
    !Number.isFinite(record.timeMs) ||
    record.timeMs <= 0 ||
    !Array.isArray(record.samples) ||
    record.samples.length === 0
  ) {
    return null;
  }

  const samples = record.samples.flatMap((sample) => {
    if (
      typeof sample?.timeMs !== "number" ||
      !Number.isFinite(sample.timeMs) ||
      !Array.isArray(sample.position) ||
      sample.position.length !== 3 ||
      !sample.position.every((value) => typeof value === "number" && Number.isFinite(value)) ||
      !Array.isArray(sample.rotation) ||
      sample.rotation.length !== 4 ||
      !sample.rotation.every((value) => typeof value === "number" && Number.isFinite(value))
    ) {
      return [];
    }

    return [
      {
        timeMs: sample.timeMs,
        position: [
          sample.position[0],
          sample.position[1],
          sample.position[2],
        ] as [number, number, number],
        rotation: [
          sample.rotation[0],
          sample.rotation[1],
          sample.rotation[2],
          sample.rotation[3],
        ] as [number, number, number, number],
        activePowerupType: sanitizeGhostPowerupType(sample.activePowerupType),
      } satisfies GhostSample,
    ];
  });

  if (samples.length === 0) {
    return null;
  }

  return {
    levelId: levelIdKey,
    timeMs: record.timeMs,
    samples,
    recordedAt:
      typeof record.recordedAt === "string" ? record.recordedAt : new Date().toISOString(),
  };
}

export function loadGhostStore(): GhostStore {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw) as Record<string, Partial<GhostRunRecord>>;

    return Object.fromEntries(
      Object.entries(parsed).flatMap(([levelId, record]) => {
        const normalized = normalizeGhostRecord(levelId, record);

        if (!normalized) {
          return [];
        }

        return [
          [
            levelId,
            normalized,
          ],
        ];
      }),
    );
  } catch {
    return {};
  }
}

export function saveGhostStore(store: GhostStore): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage failures. Ghost playback is optional.
  }
}

export function getGhostRun(store: GhostStore, levelId: string): GhostRunRecord | null {
  return store[levelId] ?? null;
}

export function setGhostRun(store: GhostStore, record: GhostRunRecord): void {
  store[record.levelId] = record;
  saveGhostStore(store);
}

export function exportGhostRunCode(record: GhostRunRecord): string {
  return `${GHOST_SHARE_PREFIX}${btoa(JSON.stringify(record))}`;
}

export function importGhostRunCode(
  value: string,
  expectedLevelId?: string,
): GhostRunRecord | null {
  try {
    const trimmed = value.trim();
    const encoded = trimmed.startsWith(GHOST_SHARE_PREFIX)
      ? trimmed.slice(GHOST_SHARE_PREFIX.length)
      : trimmed;
    const parsed = JSON.parse(atob(encoded)) as Partial<GhostRunRecord>;
    const levelId =
      expectedLevelId && parsed.levelId === expectedLevelId
        ? expectedLevelId
        : typeof parsed.levelId === "string"
          ? parsed.levelId
          : "";

    if (!levelId || (expectedLevelId && levelId !== expectedLevelId)) {
      return null;
    }

    return normalizeGhostRecord(levelId, parsed);
  } catch {
    return null;
  }
}

export function sampleGhostPose(record: GhostRunRecord, timeMs: number): GhostPose | null {
  if (record.samples.length === 0) {
    return null;
  }

  if (timeMs <= record.samples[0].timeMs) {
    const sample = record.samples[0];
    return {
      position: sample.position,
      rotation: sample.rotation,
      activePowerupType: sample.activePowerupType,
      finished: false,
    };
  }

  const lastSample = record.samples[record.samples.length - 1];

  if (timeMs >= lastSample.timeMs) {
    return {
      position: lastSample.position,
      rotation: lastSample.rotation,
      activePowerupType: lastSample.activePowerupType,
      finished: true,
    };
  }

  for (let index = 1; index < record.samples.length; index += 1) {
    const next = record.samples[index];

    if (timeMs > next.timeMs) {
      continue;
    }

    const previous = record.samples[index - 1];
    const span = Math.max(1, next.timeMs - previous.timeMs);
    const alpha = clamp((timeMs - previous.timeMs) / span, 0, 1);

    return {
      position: [
        previous.position[0] + (next.position[0] - previous.position[0]) * alpha,
        previous.position[1] + (next.position[1] - previous.position[1]) * alpha,
        previous.position[2] + (next.position[2] - previous.position[2]) * alpha,
      ],
      rotation: [
        previous.rotation[0] + (next.rotation[0] - previous.rotation[0]) * alpha,
        previous.rotation[1] + (next.rotation[1] - previous.rotation[1]) * alpha,
        previous.rotation[2] + (next.rotation[2] - previous.rotation[2]) * alpha,
        previous.rotation[3] + (next.rotation[3] - previous.rotation[3]) * alpha,
      ],
      activePowerupType: alpha < 0.5 ? previous.activePowerupType : next.activePowerupType,
      finished: false,
    };
  }

  return null;
}
