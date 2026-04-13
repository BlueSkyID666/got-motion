import type { CampaignTier } from "../content/level";
import type { CampaignLevelSummary } from "../content/campaignCatalog";

export type AchievementId =
  | "first-clear"
  | "gold-run"
  | "ultra-run"
  | "clean-run"
  | "egg-scout"
  | "egg-collector"
  | "all-eggs"
  | "beginner-cleared"
  | "intermediate-cleared"
  | "advanced-cleared";

export type AchievementMedalTier = "none" | "bronze" | "silver" | "gold" | "ultra";

export interface AchievementDefinition {
  id: AchievementId;
  name: string;
  description: string;
  icon: string;
}

export interface AchievementProgressView {
  bestTimes: Record<string, number>;
  foundEggIds: string[];
  achievements: string[];
}

interface AchievementUnlockContext {
  levels: CampaignLevelSummary[];
  progress: AchievementProgressView;
  medal?: AchievementMedalTier;
  penaltyMs?: number;
}

const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: "first-clear",
    name: "First Roll",
    description: "Log your first campaign clear.",
    icon: "01",
  },
  {
    id: "gold-run",
    name: "Gold District",
    description: "Earn your first Gold medal or better.",
    icon: "G1",
  },
  {
    id: "ultra-run",
    name: "Ultra Circuit",
    description: "Earn your first Ultra medal.",
    icon: "U1",
  },
  {
    id: "clean-run",
    name: "No Scratches",
    description: "Clear a campaign route without penalty time.",
    icon: "CL",
  },
  {
    id: "egg-scout",
    name: "Egg Scout",
    description: "Find your first hidden egg.",
    icon: "E1",
  },
  {
    id: "egg-collector",
    name: "Egg Collector",
    description: "Find three hidden eggs.",
    icon: "E3",
  },
  {
    id: "all-eggs",
    name: "Archive Complete",
    description: "Find every hidden egg in the current campaign.",
    icon: "EA",
  },
  {
    id: "beginner-cleared",
    name: "Beginner Sweep",
    description: "Clear every Beginner route.",
    icon: "B+",
  },
  {
    id: "intermediate-cleared",
    name: "Intermediate Sweep",
    description: "Clear every Intermediate route.",
    icon: "I+",
  },
  {
    id: "advanced-cleared",
    name: "Advanced Sweep",
    description: "Clear every Advanced route.",
    icon: "A+",
  },
];

function hasCleared(progress: AchievementProgressView, levelId: string): boolean {
  return typeof progress.bestTimes[levelId] === "number";
}

function isChapterCleared(
  levels: CampaignLevelSummary[],
  progress: AchievementProgressView,
  chapter: CampaignTier,
): boolean {
  const chapterLevels = levels.filter((level) => level.chapter === chapter);
  return chapterLevels.length > 0 && chapterLevels.every((level) => hasCleared(progress, level.id));
}

export function listAchievementDefinitions(): AchievementDefinition[] {
  return ACHIEVEMENTS;
}

export function getAchievementDefinition(id: string): AchievementDefinition | null {
  return ACHIEVEMENTS.find((entry) => entry.id === id) ?? null;
}

export function evaluateAchievementUnlocks(
  context: AchievementUnlockContext,
): AchievementId[] {
  const unlocked = new Set(
    context.progress.achievements.filter((value): value is AchievementId =>
      ACHIEVEMENTS.some((entry) => entry.id === value),
    ),
  );
  const next: AchievementId[] = [];
  const totalEggs = context.levels.reduce((sum, level) => sum + level.eggIds.length, 0);
  const foundEggCount = context.progress.foundEggIds.length;

  const push = (id: AchievementId) => {
    if (!unlocked.has(id) && !next.includes(id)) {
      next.push(id);
    }
  };

  if (Object.keys(context.progress.bestTimes).length > 0) {
    push("first-clear");
  }

  if (context.medal === "gold" || context.medal === "ultra") {
    push("gold-run");
  }

  if (context.medal === "ultra") {
    push("ultra-run");
  }

  if (typeof context.penaltyMs === "number" && context.penaltyMs === 0) {
    push("clean-run");
  }

  if (foundEggCount >= 1) {
    push("egg-scout");
  }

  if (foundEggCount >= 3) {
    push("egg-collector");
  }

  if (totalEggs > 0 && foundEggCount >= totalEggs) {
    push("all-eggs");
  }

  if (isChapterCleared(context.levels, context.progress, "Beginner")) {
    push("beginner-cleared");
  }

  if (isChapterCleared(context.levels, context.progress, "Intermediate")) {
    push("intermediate-cleared");
  }

  if (isChapterCleared(context.levels, context.progress, "Advanced")) {
    push("advanced-cleared");
  }

  return next;
}
