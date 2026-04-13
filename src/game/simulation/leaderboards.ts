import type { CampaignLevelSummary } from "../content/campaignCatalog";

export interface RivalState {
  name: string;
  timeMs: number;
  deltaMs: number | null;
  status: "unlogged" | "ahead" | "behind" | "tied";
}

const RIVAL_NAMES = [
  "Nyx",
  "Vector",
  "Kite",
  "Pulse",
  "Astra",
  "Drift",
  "Cinder",
  "Helix",
  "Quill",
];

function hashLevelId(levelId: string): number {
  return [...levelId].reduce((sum, char, index) => sum + char.charCodeAt(0) * (index + 3), 0);
}

function getRivalTime(level: Pick<CampaignLevelSummary, "id" | "medalTimes">): number {
  const hash = hashLevelId(level.id);
  const variance = 0.92 + ((hash % 9) * 0.015);
  return Math.round(level.medalTimes.gold * variance);
}

export function getRivalState(
  level: Pick<CampaignLevelSummary, "id" | "medalTimes">,
  bestTimeMs: number | null,
): RivalState {
  const timeMs = getRivalTime(level);
  const deltaMs = bestTimeMs === null ? null : bestTimeMs - timeMs;
  return {
    name: RIVAL_NAMES[hashLevelId(level.id) % RIVAL_NAMES.length],
    timeMs,
    deltaMs,
    status:
      deltaMs === null ? "unlogged" : deltaMs < 0 ? "ahead" : deltaMs > 0 ? "behind" : "tied",
  };
}
