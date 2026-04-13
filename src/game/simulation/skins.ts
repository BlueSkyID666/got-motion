import type { CampaignLevelSummary } from "../content/campaignCatalog";
import {
  getMedalForTime,
  type CampaignProgress,
  type MedalTier,
} from "./campaign";

export type SphereSkinId =
  | "classic"
  | "neonWire"
  | "sunflare"
  | "silverPulse"
  | "goldRush"
  | "ultraCore"
  | "eggPulse"
  | "cabinetRoyal";

export type SphereSkinCollection =
  | "Stock"
  | "Clear"
  | "Medal"
  | "Archive"
  | "Mastery";

export type SphereSkinRarity = "stock" | "rare" | "elite" | "ultra";

export interface SphereSkinPalette {
  coreColor: string;
  emissiveColor: string;
  glowColor: string;
  lightColor: string;
}

export interface SphereSkinDefinition {
  id: SphereSkinId;
  name: string;
  description: string;
  unlockLabel: string;
  collection: SphereSkinCollection;
  rarity: SphereSkinRarity;
  finishLabel: string;
  patternLabel: string;
  effectLabel: string;
  palette: SphereSkinPalette;
}

interface SkinProfile {
  equippedSkinId: SphereSkinId;
}

const STORAGE_KEY = "got-motion-skins-v1";
const DEFAULT_SKIN_ID: SphereSkinId = "classic";

const SPHERE_SKINS: readonly SphereSkinDefinition[] = [
  {
    id: "classic",
    name: "Classic Alloy",
    description: "The stock race sphere. Clean, bright, and always available.",
    unlockLabel: "Default",
    collection: "Stock",
    rarity: "stock",
    finishLabel: "Chrome shell",
    patternLabel: "Factory sheen",
    effectLabel: "Cabinet glow",
    palette: {
      coreColor: "#fff0a8",
      emissiveColor: "#ffd873",
      glowColor: "#79f2ff",
      lightColor: "#86f8ff",
    },
  },
  {
    id: "neonWire",
    name: "Neon Wire",
    description: "A cyan chassis with a tighter electric glow.",
    unlockLabel: "Unlock: clear any 1 route",
    collection: "Clear",
    rarity: "rare",
    finishLabel: "Wireframe coat",
    patternLabel: "Cyan lattice",
    effectLabel: "Ion wake",
    palette: {
      coreColor: "#9ffaff",
      emissiveColor: "#62e8ff",
      glowColor: "#83ffff",
      lightColor: "#90fbff",
    },
  },
  {
    id: "sunflare",
    name: "Sunflare",
    description: "A hot amber shell tuned for high-speed lines.",
    unlockLabel: "Unlock: clear any 3 routes",
    collection: "Clear",
    rarity: "rare",
    finishLabel: "Hotcoat finish",
    patternLabel: "Solar burn",
    effectLabel: "Ember wake",
    palette: {
      coreColor: "#ffd08c",
      emissiveColor: "#ff9f56",
      glowColor: "#ffd4a8",
      lightColor: "#ffb76f",
    },
  },
  {
    id: "silverPulse",
    name: "Silver Pulse",
    description: "Cool silver metalwork with a bright white pulse core.",
    unlockLabel: "Unlock: earn any Silver medal",
    collection: "Medal",
    rarity: "elite",
    finishLabel: "Brushed silver",
    patternLabel: "Pulse ring",
    effectLabel: "Frost flare",
    palette: {
      coreColor: "#d5e6f4",
      emissiveColor: "#9ec8ea",
      glowColor: "#d7f2ff",
      lightColor: "#cdeeff",
    },
  },
  {
    id: "goldRush",
    name: "Gold Rush",
    description: "A polished gold finish for tighter medal routes.",
    unlockLabel: "Unlock: earn any Gold medal",
    collection: "Medal",
    rarity: "elite",
    finishLabel: "Polished gold",
    patternLabel: "Rush band",
    effectLabel: "Radiant trail",
    palette: {
      coreColor: "#ffe089",
      emissiveColor: "#ffc84f",
      glowColor: "#fff0b8",
      lightColor: "#ffe180",
    },
  },
  {
    id: "ultraCore",
    name: "Ultra Core",
    description: "High-tier chassis with an aggressive ultra-rank glow.",
    unlockLabel: "Unlock: earn any Ultra medal",
    collection: "Medal",
    rarity: "ultra",
    finishLabel: "Ultra alloy",
    patternLabel: "Fractured core",
    effectLabel: "Ultra halo",
    palette: {
      coreColor: "#c8fff3",
      emissiveColor: "#6dffd8",
      glowColor: "#dffef6",
      lightColor: "#9affea",
    },
  },
  {
    id: "eggPulse",
    name: "Egg Pulse",
    description: "A hidden-archive shell with a bright mint pulse core.",
    unlockLabel: "Unlock: find any 4 hidden eggs",
    collection: "Archive",
    rarity: "elite",
    finishLabel: "Archive glass",
    patternLabel: "Hidden archive",
    effectLabel: "Mint pulse",
    palette: {
      coreColor: "#d1ffe4",
      emissiveColor: "#8effc2",
      glowColor: "#e9fff3",
      lightColor: "#b1ffd6",
    },
  },
  {
    id: "cabinetRoyal",
    name: "Cabinet Royal",
    description: "A deep cobalt shell reserved for long-run cabinet mastery.",
    unlockLabel: "Unlock: earn any 6 accolades",
    collection: "Mastery",
    rarity: "ultra",
    finishLabel: "Royal cobalt",
    patternLabel: "Crown arc",
    effectLabel: "Regal echo",
    palette: {
      coreColor: "#d4dbff",
      emissiveColor: "#7088ff",
      glowColor: "#dfe6ff",
      lightColor: "#9aacff",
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

function sanitizeSkinId(value: unknown): SphereSkinId | null {
  if (typeof value !== "string") {
    return null;
  }

  return SPHERE_SKINS.some((entry) => entry.id === value)
    ? (value as SphereSkinId)
    : null;
}

function resolveEquippedSkinId(
  preferred: SphereSkinId | null,
  unlocked: ReadonlySet<SphereSkinId>,
): SphereSkinId {
  if (preferred && unlocked.has(preferred)) {
    return preferred;
  }

  return DEFAULT_SKIN_ID;
}

export function listSphereSkins(): readonly SphereSkinDefinition[] {
  return SPHERE_SKINS;
}

export function getSphereSkinById(id: string): SphereSkinDefinition | null {
  return SPHERE_SKINS.find((entry) => entry.id === id) ?? null;
}

export function getUnlockedSkinIds(
  progress: CampaignProgress,
  levels: readonly CampaignLevelSummary[],
): Set<SphereSkinId> {
  const clearedCount = Object.keys(progress.bestTimes).length;
  const highestMedalRank = getHighestMedalRank(progress, levels);
  const foundEggCount = progress.foundEggIds.length;
  const unlockedAchievementCount = progress.achievements.length;
  const unlocked = new Set<SphereSkinId>();

  SPHERE_SKINS.forEach((skin) => {
    if (skin.id === "classic") {
      unlocked.add(skin.id);
      return;
    }

    if (skin.id === "neonWire" && clearedCount >= 1) {
      unlocked.add(skin.id);
      return;
    }

    if (skin.id === "sunflare" && clearedCount >= Math.min(3, levels.length)) {
      unlocked.add(skin.id);
      return;
    }

    if (skin.id === "silverPulse" && highestMedalRank >= 2) {
      unlocked.add(skin.id);
      return;
    }

    if (skin.id === "goldRush" && highestMedalRank >= 3) {
      unlocked.add(skin.id);
      return;
    }

    if (skin.id === "ultraCore" && highestMedalRank >= 4) {
      unlocked.add(skin.id);
      return;
    }

    if (skin.id === "eggPulse" && foundEggCount >= 4) {
      unlocked.add(skin.id);
      return;
    }

    if (skin.id === "cabinetRoyal" && unlockedAchievementCount >= 6) {
      unlocked.add(skin.id);
    }
  });

  return unlocked;
}

export function getSphereSkinProgressLabel(
  skinId: SphereSkinId,
  progress: CampaignProgress,
  levels: readonly CampaignLevelSummary[],
): string {
  const clearedCount = Object.keys(progress.bestTimes).length;
  const highestMedalRank = getHighestMedalRank(progress, levels);
  const foundEggCount = progress.foundEggIds.length;
  const unlockedAchievementCount = progress.achievements.length;

  switch (skinId) {
    case "classic":
      return "Ready by default";
    case "neonWire":
      return `Routes cleared: ${Math.min(clearedCount, 1)} / 1`;
    case "sunflare":
      return `Routes cleared: ${Math.min(clearedCount, Math.min(3, levels.length))} / ${Math.min(3, levels.length)}`;
    case "silverPulse":
      return `Highest medal: ${getMedalRankLabel(highestMedalRank)} / Silver`;
    case "goldRush":
      return `Highest medal: ${getMedalRankLabel(highestMedalRank)} / Gold`;
    case "ultraCore":
      return `Highest medal: ${getMedalRankLabel(highestMedalRank)} / Ultra`;
    case "eggPulse":
      return `Eggs found: ${Math.min(foundEggCount, 4)} / 4`;
    case "cabinetRoyal":
      return `Accolades: ${Math.min(unlockedAchievementCount, 6)} / 6`;
    default:
      return "";
  }
}

export function loadEquippedSkinId(
  progress: CampaignProgress,
  levels: readonly CampaignLevelSummary[],
): SphereSkinId {
  const unlocked = getUnlockedSkinIds(progress, levels);
  const fallback = resolveEquippedSkinId(DEFAULT_SKIN_ID, unlocked);

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);

    if (!raw) {
      return fallback;
    }

    const parsed = JSON.parse(raw) as Partial<SkinProfile>;
    const savedId = sanitizeSkinId(parsed.equippedSkinId);
    return resolveEquippedSkinId(savedId, unlocked);
  } catch {
    return fallback;
  }
}

export function saveEquippedSkinId(equippedSkinId: SphereSkinId): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        equippedSkinId,
      } satisfies SkinProfile),
    );
  } catch {
    // Ignore storage failures. The game still runs without persistence.
  }
}
