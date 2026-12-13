import { beforeEach, describe, expect, it } from "vitest";
import {
  getMedalForTime,
  getMedalLabel,
  getNextMedalTarget,
  loadCampaignProgress,
  recordLevelResult,
} from "../../src/game/simulation/campaign";
import { campaignLevelCatalog } from "../../src/game/content/campaignCatalog";
import { clamp, dampAngle, formatTime } from "../../src/game/utils/math";

const medals = { bronze: 40_000, silver: 30_000, gold: 20_000, ultra: 15_000 };

describe("medals", () => {
  it("awards the best tier the time qualifies for, inclusive of the target", () => {
    expect(getMedalForTime(medals, null)).toBe("none");
    expect(getMedalForTime(medals, 40_001)).toBe("none");
    expect(getMedalForTime(medals, 40_000)).toBe("bronze");
    expect(getMedalForTime(medals, 30_000)).toBe("silver");
    expect(getMedalForTime(medals, 20_000)).toBe("gold");
    expect(getMedalForTime(medals, 15_000)).toBe("ultra");
    expect(getMedalLabel("none")).toBe("Unranked");
  });

  it("points at the next medal to chase", () => {
    const level = { medalTimes: medals };
    expect(getNextMedalTarget(level, null)).toEqual({ medal: "bronze", timeMs: 40_000 });
    expect(getNextMedalTarget(level, 35_000)).toEqual({ medal: "silver", timeMs: 30_000 });
    expect(getNextMedalTarget(level, 15_000)).toBeNull();
  });
});

describe("campaign progress", () => {
  beforeEach(() => window.localStorage.clear());

  it("starts with one route unlocked and ignores corrupt saves", () => {
    expect(loadCampaignProgress(12).unlockedCount).toBe(1);
    window.localStorage.setItem("got-motion-progress-v2", "{not json");
    expect(loadCampaignProgress(12)).toMatchObject({ unlockedCount: 1, bestTimes: {} });
  });

  it("records best times, unlocks the next route, and persists", () => {
    const levels = campaignLevelCatalog;
    const progress = loadCampaignProgress(levels.length);
    const first = recordLevelResult(progress, levels, 0, 30_000);
    expect(first).toMatchObject({ bestTimeMs: 30_000, isNewBest: true, unlockedNext: true });
    expect(progress.unlockedCount).toBe(2);

    const slower = recordLevelResult(progress, levels, 0, 35_000);
    expect(slower).toMatchObject({ bestTimeMs: 30_000, isNewBest: false, unlockedNext: false });

    const reloaded = loadCampaignProgress(levels.length);
    expect(reloaded.bestTimes[levels[0].id]).toBe(30_000);
    expect(reloaded.unlockedCount).toBe(2);
  });
});

describe("math helpers", () => {
  it("formats run times as m:ss.cc", () => {
    expect(formatTime(0)).toBe("0:00.00");
    expect(formatTime(61_234)).toBe("1:01.23");
    expect(formatTime(-5)).toBe("0:00.00");
  });

  it("clamps and damps angles the short way round", () => {
    expect(clamp(5, 0, 1)).toBe(1);
    expect(clamp(-5, 0, 1)).toBe(0);
    // From just below +π towards just above -π should move forward across the seam, not backwards.
    const next = dampAngle(Math.PI - 0.1, -Math.PI + 0.1, 10, 1);
    expect(next).toBeGreaterThan(Math.PI - 0.1);
  });
});
