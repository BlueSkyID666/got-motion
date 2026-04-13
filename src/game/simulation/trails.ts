import type { CampaignLevelSummary } from "../content/campaignCatalog";
import {
  getMedalForTime,
  type CampaignProgress,
  type MedalTier,
} from "./campaign";

export type TrailEffectId =
  | "classicWake"
  | "ionRibbon"
  | "emberDraft"
  | "frostPulse"
  | "goldComet"
  | "archiveEcho"
  | "royalNova";

export type TrailEffectCollection =
  | "Stock"
  | "Clear"
  | "Medal"
  | "Archive"
  | "Mastery";

export type TrailEffectRarity = "stock" | "rare" | "elite" | "ultra";

export interface TrailEffectVisual {
  color: string;
  accentColor: string;
  pulseSpeed: number;
  spread: number;
}

export interface TrailEffectDefinition {
  id: TrailEffectId;
  name: string;
  description: string;
  unlockLabel: string;
  collection: TrailEffectCollection;
  rarity: TrailEffectRarity;
  styleLabel: string;
  cadenceLabel: string;
  visual: TrailEffectVisual;
}

interface TrailProfile {
  equippedTrailId: TrailEffectId;
}

const STORAGE_KEY = "got-motion-trails-v1";
const DEFAULT_TRAIL_ID: TrailEffectId = "classicWake";

const TRAIL_EFFECTS: readonly TrailEffectDefinition[] = [
  {
    id: "classicWake",
    name: "Classic Wake",
    description: "A clean cabinet glow with a short balanced afterimage.",
    unlockLabel: "Default",
    collection: "Stock",
    rarity: "stock",
    styleLabel: "Balanced wake",
    cadenceLabel: "Standard cadence",
    visual: {
      color: "#8cf4ff",
      accentColor: "#d9fbff",
      pulseSpeed: 5.2,
      spread: 1,
    },
  },
  {
    id: "ionRibbon",
    name: "Ion Ribbon",
    description: "A tighter cyan trail for early clear lines.",
    unlockLabel: "Unlock: clear any 2 routes",
    collection: "Clear",
    rarity: "rare",
    styleLabel: "Ribbon wake",
    cadenceLabel: "Tight cadence",
    visual: {
      color: "#66f4ff",
      accentColor: "#e5ffff",
      pulseSpeed: 6.4,
      spread: 1.05,
    },
  },
  {
    id: "emberDraft",
    name: "Ember Draft",
    description: "A hot orange draft for longer clear streaks.",
    unlockLabel: "Unlock: clear any 5 routes",
    collection: "Clear",
    rarity: "rare",
    styleLabel: "Heat draft",
    cadenceLabel: "Long cadence",
    visual: {
      color: "#ffb06d",
      accentColor: "#ffe8c8",
      pulseSpeed: 4.7,
      spread: 1.15,
    },
  },
  {
    id: "frostPulse",
    name: "Frost Pulse",
    description: "A cool silver-blue wake reserved for medal pressure.",
    unlockLabel: "Unlock: earn any Silver medal",
    collection: "Medal",
    rarity: "elite",
    styleLabel: "Pulse wake",
    cadenceLabel: "Split cadence",
    visual: {
      color: "#aee2ff",
      accentColor: "#f1fbff",
      pulseSpeed: 6.8,
      spread: 1.08,
    },
  },
  {
    id: "goldComet",
    name: "Gold Comet",
    description: "A bright gold streak tuned for cleaner medal pushes.",
    unlockLabel: "Unlock: earn any Gold medal",
    collection: "Medal",
    rarity: "elite",
    styleLabel: "Comet streak",
    cadenceLabel: "Fast cadence",
    visual: {
      color: "#ffd66d",
      accentColor: "#fff6cd",
      pulseSpeed: 7.5,
      spread: 1.18,
    },
  },
  {
    id: "archiveEcho",
    name: "Archive Echo",
    description: "A mint archive shimmer pulled from hidden egg routes.",
    unlockLabel: "Unlock: find any 6 hidden eggs",
    collection: "Archive",
    rarity: "elite",
    styleLabel: "Echo wake",
    cadenceLabel: "Soft cadence",
    visual: {
      color: "#8cffd3",
      accentColor: "#effff8",
      pulseSpeed: 5.9,
      spread: 1.1,
    },
  },
  {
    id: "royalNova",
    name: "Royal Nova",
    description: "A deep cobalt trail reserved for long-run cabinet mastery.",
    unlockLabel: "Unlock: earn any 6 accolades",
    collection: "Mastery",
    rarity: "ultra",
    styleLabel: "Nova wake",
    cadenceLabel: "Royal cadence",
    visual: {
      color: "#8ea0ff",
      accentColor: "#eef1ff",
      pulseSpeed: 8.4,
      spread: 1.24,
    },
  },
];

function getMedalRank(medal: MedalTier): number {
  switch (medal) {
    case "ultra":
      return 4;
    case "gold":
      return 3;
    case "silver":
      return 2;
    case "bronze":
      return 1;
    default:
      return 0;
  }
}

function getHighestMedalRank(
  progress: CampaignProgress,
  levels: readonly CampaignLevelSummary[],
): number {
  let highest = 0;

  levels.forEach((level) => {
    const bestTime = progress.bestTimes[level.id] ?? null;
    const medal = getMedalForTime(level.medalTimes, bestTime);
    highest = Math.max(highest, getMedalRank(medal));
  });

  return highest;
}

function getMedalRankLabel(rank: number): string {
  switch (rank) {
    case 4:
      return "Ultra";
    case 3:
      return "Gold";
    case 2:
      return "Silver";
    case 1:
      return "Bronze";
    default:
      return "None";
  }
}

function sanitizeTrailId(value: unknown): TrailEffectId | null {
  if (typeof value !== "string") {
    return null;
  }

  return TRAIL_EFFECTS.some((entry) => entry.id === value)
    ? (value as TrailEffectId)
    : null;
}

function resolveEquippedTrailId(
  preferred: TrailEffectId | null,
  unlocked: ReadonlySet<TrailEffectId>,
): TrailEffectId {
  if (preferred && unlocked.has(preferred)) {
    return preferred;
  }

  return DEFAULT_TRAIL_ID;
}

export function listTrailEffects(): readonly TrailEffectDefinition[] {
  return TRAIL_EFFECTS;
}

export function getTrailEffectById(id: string): TrailEffectDefinition | null {
  return TRAIL_EFFECTS.find((entry) => entry.id === id) ?? null;
}

export function getUnlockedTrailIds(
  progress: CampaignProgress,
  levels: readonly CampaignLevelSummary[],
): Set<TrailEffectId> {
  const clearedCount = Object.keys(progress.bestTimes).length;
  const highestMedalRank = getHighestMedalRank(progress, levels);
  const foundEggCount = progress.foundEggIds.length;
  const unlockedAchievementCount = progress.achievements.length;
  const unlocked = new Set<TrailEffectId>();

  TRAIL_EFFECTS.forEach((trail) => {
    if (trail.id === "classicWake") {
      unlocked.add(trail.id);
      return;
    }

    if (trail.id === "ionRibbon" && clearedCount >= Math.min(2, levels.length)) {
      unlocked.add(trail.id);
      return;
    }

    if (trail.id === "emberDraft" && clearedCount >= Math.min(5, levels.length)) {
      unlocked.add(trail.id);
      return;
    }

    if (trail.id === "frostPulse" && highestMedalRank >= 2) {
      unlocked.add(trail.id);
      return;
    }

    if (trail.id === "goldComet" && highestMedalRank >= 3) {
      unlocked.add(trail.id);
      return;
    }

    if (trail.id === "archiveEcho" && foundEggCount >= 6) {
      unlocked.add(trail.id);
      return;
    }

    if (trail.id === "royalNova" && unlockedAchievementCount >= 6) {
      unlocked.add(trail.id);
    }
  });

  return unlocked;
}

export function getTrailEffectProgressLabel(
  trailId: TrailEffectId,
  progress: CampaignProgress,
  levels: readonly CampaignLevelSummary[],
): string {
  const clearedCount = Object.keys(progress.bestTimes).length;
  const highestMedalRank = getHighestMedalRank(progress, levels);
  const foundEggCount = progress.foundEggIds.length;
  const unlockedAchievementCount = progress.achievements.length;

  switch (trailId) {
    case "classicWake":
      return "Ready by default";
    case "ionRibbon":
      return `Routes cleared: ${Math.min(clearedCount, Math.min(2, levels.length))} / ${Math.min(2, levels.length)}`;
    case "emberDraft":
      return `Routes cleared: ${Math.min(clearedCount, Math.min(5, levels.length))} / ${Math.min(5, levels.length)}`;
    case "frostPulse":
      return `Highest medal: ${getMedalRankLabel(highestMedalRank)} / Silver`;
    case "goldComet":
      return `Highest medal: ${getMedalRankLabel(highestMedalRank)} / Gold`;
    case "archiveEcho":
      return `Eggs found: ${Math.min(foundEggCount, 6)} / 6`;
    case "royalNova":
      return `Accolades: ${Math.min(unlockedAchievementCount, 6)} / 6`;
    default:
      return "";
  }
}

export function loadEquippedTrailId(
  progress: CampaignProgress,
  levels: readonly CampaignLevelSummary[],
): TrailEffectId {
  const unlocked = getUnlockedTrailIds(progress, levels);
  const fallback = resolveEquippedTrailId(DEFAULT_TRAIL_ID, unlocked);

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return fallback;
    }

    const parsed = JSON.parse(raw) as Partial<TrailProfile>;
    const savedId = sanitizeTrailId(parsed.equippedTrailId);
    return resolveEquippedTrailId(savedId, unlocked);
  } catch {
    return fallback;
  }
}

export function saveEquippedTrailId(equippedTrailId: TrailEffectId): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        equippedTrailId,
      } satisfies TrailProfile),
    );
  } catch {
    // Ignore storage failures. The game still runs without persistence.
  }
}
