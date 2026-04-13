import type { CampaignTier, MedalTargets } from "../content/level";
import type { CampaignLevelSummary } from "../content/campaignCatalog";
import {
  evaluateAchievementUnlocks,
  type AchievementId,
  type AchievementMedalTier,
} from "./achievements";

export type MedalTier = "none" | "bronze" | "silver" | "gold" | "ultra";

export interface CampaignProgress {
  unlockedCount: number;
  bestTimes: Record<string, number>;
  foundEggIds: string[];
  achievements: string[];
}

const STORAGE_KEY = "got-motion-progress-v2";
const LEGACY_STORAGE_KEY = "got-motion-progress-v1";

function sanitizeStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === "string")
    : [];
}

function getPriorChapter(chapter: CampaignTier): CampaignTier | null {
  if (chapter === "Intermediate") {
    return "Beginner";
  }

  if (chapter === "Advanced") {
    return "Intermediate";
  }

  return null;
}

function getCompletedLevelIds(progress: CampaignProgress): Set<string> {
  return new Set(Object.keys(progress.bestTimes));
}

function getUnlockedChapterSet(
  levels: CampaignLevelSummary[],
  progress: CampaignProgress,
): Set<CampaignTier> {
  const completedLevelIds = getCompletedLevelIds(progress);
  const chapters: CampaignTier[] = ["Beginner", "Intermediate", "Advanced"];
  const unlocked = new Set<CampaignTier>(["Beginner"]);

  chapters.forEach((chapter) => {
    const priorChapter = getPriorChapter(chapter);

    if (!priorChapter) {
      return;
    }

    const priorLevels = levels.filter((level) => level.chapter === priorChapter);
    if (priorLevels.length > 0 && priorLevels.every((level) => completedLevelIds.has(level.id))) {
      unlocked.add(chapter);
    }
  });

  return unlocked;
}

export function loadCampaignProgress(levelCount: number): CampaignProgress {
  const fallback: CampaignProgress = {
    unlockedCount: 1,
    bestTimes: {},
    foundEggIds: [],
    achievements: [],
  };

  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEY) ?? window.localStorage.getItem(LEGACY_STORAGE_KEY);

    if (!raw) {
      return fallback;
    }

    const parsed = JSON.parse(raw) as Partial<CampaignProgress>;
    const unlockedCount =
      typeof parsed.unlockedCount === "number" && Number.isFinite(parsed.unlockedCount)
        ? Math.min(levelCount, Math.max(1, Math.floor(parsed.unlockedCount)))
        : 1;

    const bestTimes = Object.fromEntries(
      Object.entries(parsed.bestTimes ?? {}).filter(
        (entry): entry is [string, number] =>
          typeof entry[0] === "string" &&
          typeof entry[1] === "number" &&
          Number.isFinite(entry[1]) &&
          entry[1] > 0,
      ),
    );

    return {
      unlockedCount,
      bestTimes,
      foundEggIds: sanitizeStringArray(parsed.foundEggIds),
      achievements: sanitizeStringArray(parsed.achievements),
    };
  } catch {
    return fallback;
  }
}

export function saveCampaignProgress(progress: CampaignProgress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Ignore storage failures. The game still runs without persistence.
  }
}

export function getBestTime(progress: CampaignProgress, levelId: string): number | null {
  return progress.bestTimes[levelId] ?? null;
}

export function hasFoundEgg(progress: CampaignProgress, eggId: string): boolean {
  return progress.foundEggIds.includes(eggId);
}

export function getFoundEggCount(progress: CampaignProgress): number {
  return progress.foundEggIds.length;
}

export function getFoundEggCountForLevel(
  progress: CampaignProgress,
  level: CampaignLevelSummary,
): number {
  return level.eggIds.filter((eggId) => hasFoundEgg(progress, eggId)).length;
}

export function isChapterUnlocked(
  levels: CampaignLevelSummary[],
  progress: CampaignProgress,
  chapter: CampaignTier,
): boolean {
  return getUnlockedChapterSet(levels, progress).has(chapter);
}

export function getLevelLockReason(
  levels: CampaignLevelSummary[],
  progress: CampaignProgress,
  levelIndex: number,
): string | null {
  if (levelIndex >= progress.unlockedCount) {
    return "Clear the prior route first";
  }

  const level = levels[levelIndex];
  const priorChapter = getPriorChapter(level.chapter);

  if (!priorChapter || isChapterUnlocked(levels, progress, level.chapter)) {
    return null;
  }

  return `Complete every ${priorChapter} route first`;
}

export function isLevelUnlocked(
  levels: CampaignLevelSummary[],
  progress: CampaignProgress,
  levelIndex: number,
): boolean {
  return getLevelLockReason(levels, progress, levelIndex) === null;
}

export function getMedalForTime(
  medalTimes: MedalTargets,
  timeMs: number | null,
): MedalTier {
  if (timeMs === null) {
    return "none";
  }

  if (timeMs <= medalTimes.ultra) {
    return "ultra";
  }

  if (timeMs <= medalTimes.gold) {
    return "gold";
  }

  if (timeMs <= medalTimes.silver) {
    return "silver";
  }

  if (timeMs <= medalTimes.bronze) {
    return "bronze";
  }

  return "none";
}

export function getMedalLabel(medal: MedalTier): string {
  switch (medal) {
    case "ultra":
      return "Ultra";
    case "gold":
      return "Gold";
    case "silver":
      return "Silver";
    case "bronze":
      return "Bronze";
    default:
      return "Unranked";
  }
}

export function getNextMedalTarget(
  level: Pick<CampaignLevelSummary, "medalTimes">,
  bestTimeMs: number | null,
): { medal: MedalTier; timeMs: number } | null {
  const order: Array<{ medal: MedalTier; timeMs: number }> = [
    { medal: "bronze", timeMs: level.medalTimes.bronze },
    { medal: "silver", timeMs: level.medalTimes.silver },
    { medal: "gold", timeMs: level.medalTimes.gold },
    { medal: "ultra", timeMs: level.medalTimes.ultra },
  ];

  if (bestTimeMs === null) {
    return order[0];
  }

  return order.find((entry) => bestTimeMs > entry.timeMs) ?? null;
}

export function recordLevelResult(
  progress: CampaignProgress,
  levels: CampaignLevelSummary[],
  levelIndex: number,
  timeMs: number,
  context?: {
    medal?: AchievementMedalTier;
    penaltyMs?: number;
  },
): {
  bestTimeMs: number;
  isNewBest: boolean;
  unlockedNext: boolean;
  newlyUnlockedChapters: CampaignTier[];
  newlyUnlockedAchievementIds: AchievementId[];
} {
  const level = levels[levelIndex];
  const existing = progress.bestTimes[level.id] ?? null;
  const bestTimeMs = existing === null ? timeMs : Math.min(existing, timeMs);
  const isNewBest = existing === null || timeMs < existing;
  const unlockedChaptersBefore = getUnlockedChapterSet(levels, progress);

  progress.bestTimes[level.id] = bestTimeMs;

  const nextUnlock = Math.min(levels.length, levelIndex + 2);
  const unlockedNext = nextUnlock > progress.unlockedCount;
  progress.unlockedCount = Math.max(progress.unlockedCount, nextUnlock);
  const unlockedChaptersAfter = getUnlockedChapterSet(levels, progress);
  const newlyUnlockedChapters = [...unlockedChaptersAfter].filter(
    (chapter) => !unlockedChaptersBefore.has(chapter),
  );
  const newlyUnlockedAchievementIds = evaluateAchievementUnlocks({
    levels,
    progress,
    medal: context?.medal,
    penaltyMs: context?.penaltyMs,
  });
  progress.achievements.push(...newlyUnlockedAchievementIds);

  saveCampaignProgress(progress);

  return {
    bestTimeMs,
    isNewBest,
    unlockedNext,
    newlyUnlockedChapters,
    newlyUnlockedAchievementIds,
  };
}

export function recordEggDiscovery(
  progress: CampaignProgress,
  levels: CampaignLevelSummary[],
  eggId: string,
): { isNew: boolean; newlyUnlockedAchievementIds: AchievementId[] } {
  if (hasFoundEgg(progress, eggId)) {
    return {
      isNew: false,
      newlyUnlockedAchievementIds: [],
    };
  }

  progress.foundEggIds.push(eggId);
  const newlyUnlockedAchievementIds = evaluateAchievementUnlocks({
    levels,
    progress,
  });
  progress.achievements.push(...newlyUnlockedAchievementIds);
  saveCampaignProgress(progress);

  return {
    isNew: true,
    newlyUnlockedAchievementIds,
  };
}
