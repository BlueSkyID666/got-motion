import type { PowerupType } from "../content/level";
import type { MedalTier } from "./campaign";

export type RunType = "campaign" | "practice";
export type CampaignChapter = "Beginner" | "Intermediate" | "Advanced";
export type OverlayView =
  | "main"
  | "routes"
  | "competition"
  | "multiplayer"
  | "settings"
  | "skins"
  | "accolades";
export type OverlayActionId =
  | "main"
  | "routes"
  | "competition"
  | "multiplayer"
  | "forge"
  | "community"
  | "start"
  | "resume"
  | "restart"
  | "next"
  | "menu"
  | "practice"
  | "checkpoint"
  | "skins"
  | "settings"
  | "accolades"
  | "back"
  | "toggleTips"
  | "toggleAudio"
  | "toggleMusic"
  | "toggleGhost"
  | "toggleHaptics"
  | "togglePerformance"
  | "cycleGraphicsQuality"
  | "cycleHudScale"
  | "toggleContrast"
  | "toggleMotion"
  | "shareGhost"
  | "importGhost"
  | "quit"
  | "chapterBeginner"
  | "chapterIntermediate"
  | "chapterAdvanced";

export interface HudPaceState {
  bestLabel: string;
  bestValue: string;
  bestTone: "neutral" | "positive" | "negative";
  targetLabel: string;
  targetValue: string;
  targetTone: "neutral" | "positive" | "negative" | "success";
}

export interface HudCompetitionState {
  visible: boolean;
  label: string;
  value: string;
  tone: "neutral" | "positive" | "negative" | "accent";
}

export interface HudLaunchGateState {
  visible: boolean;
  eyebrow: string;
  title: string;
  subtitle: string;
  focusLabel: string;
  focusValue: string;
  supportLabel: string;
  supportValue: string;
  detail: string;
}

export interface HudState {
  visible: boolean;
  runLabel: string;
  levelName: string;
  objective: string;
  launchGate: HudLaunchGateState;
  introVisible: boolean;
  introEyebrow: string;
  introTitle: string;
  introSubtitle: string;
  introDetail: string;
  countdownLabel: string;
  countdownDetail: string;
  countdownVisible: boolean;
  timeMs: number;
  bestTimeMs: number | null;
  pickupsCollected: number;
  totalPickups: number;
  speed: number;
  energy: number;
  energyLabel: string;
  medalLabel: string;
  powerupType: PowerupType | null;
  powerupStatus: "empty" | "held" | "active";
  powerupLabel: string;
  powerupDetail: string;
  message: string;
  prompt: string;
  tipsVisible: boolean;
  variant: "live" | "alert" | "won";
  performanceVisible: boolean;
  pace: HudPaceState;
  competition: HudCompetitionState;
  performance: {
    fps: number;
    frameMs: number;
    simMs: number;
    renderMs: number;
    latencyEstimateMs: number;
  };
}

export interface LevelCardState {
  index: number;
  id: string;
  name: string;
  chapter: string;
  visible: boolean;
  tagline: string;
  objective: string;
  mechanicSummary: string;
  estimatedTimeLabel: string;
  unlocked: boolean;
  selected: boolean;
  lockReason: string | null;
  bestTimeMs: number | null;
  medal: MedalTier;
  eggLabel: string;
  rivalLabel: string;
  rivalTone: "neutral" | "accent" | "success" | "danger";
  nextTargetLabel: string;
  poster: {
    banner: string;
    hook: string;
    motif: string;
    primaryColor: string;
    secondaryColor: string;
  };
}

export interface SkinCardState {
  id: string;
  name: string;
  description: string;
  unlockLabel: string;
  progressLabel: string;
  statusLabel: string;
  collection: string;
  finishLabel: string;
  patternLabel: string;
  effectLabel: string;
  rarity: "stock" | "rare" | "elite" | "ultra";
  unlocked: boolean;
  equipped: boolean;
  selected: boolean;
  previewColor: string;
  emissiveColor: string;
  glowColor: string;
}

export interface TrailCardState {
  id: string;
  name: string;
  description: string;
  unlockLabel: string;
  progressLabel: string;
  statusLabel: string;
  collection: string;
  styleLabel: string;
  cadenceLabel: string;
  rarity: "stock" | "rare" | "elite" | "ultra";
  unlocked: boolean;
  equipped: boolean;
  selected: boolean;
  previewColor: string;
  accentColor: string;
}

export interface RunResultState {
  runType: RunType;
  levelName: string;
  timeMs: number;
  bestTimeMs: number;
  medal: MedalTier;
  isNewBest: boolean;
  unlockedNext: boolean;
  nextLevelName: string | null;
  savedToCampaign: boolean;
  previousBestTimeMs: number | null;
  deltaToPreviousBestMs: number | null;
  penaltyMs: number;
  timeBonusesSavedMs: number;
  pickupsCollected: number;
  pickupsTotal: number;
  nextTargetMedal: MedalTier | null;
  nextTargetTimeMs: number | null;
  nextTargetDeltaMs: number | null;
  ghostSaved: boolean;
  newlyUnlockedSkinNames: string[];
  newlyUnlockedAchievementNames: string[];
  newlyUnlockedChapterNames: string[];
  newlyFoundEggLabels: string[];
  eggsFoundOnRoute: number;
  eggsTotalOnRoute: number;
  rivalName: string;
  rivalTimeMs: number;
  rivalDeltaMs: number | null;
  rivalStatus: "unlogged" | "ahead" | "behind" | "tied";
  splits: RunSplitState[];
}

export interface RunSplitState {
  checkpointId: string;
  label: string;
  cumulativeTimeMs: number;
  segmentTimeMs: number;
  targetCumulativeTimeMs: number | null;
  targetSegmentTimeMs: number | null;
  deltaToTargetMs: number | null;
  status: "unlogged" | "ahead" | "behind" | "tied";
}

export interface OverlayTabState {
  action: "main" | "routes" | "competition" | "multiplayer" | "skins" | "settings" | "accolades";
  label: string;
  active: boolean;
}

export type MainMenuSection = "campaign" | "forge" | "community" | "multiplayer" | "customization" | "settings" | "quit";

export interface MainMenuEntryState {
  section: MainMenuSection;
  action: "routes" | "competition" | "multiplayer" | "forge" | "community" | "skins" | "settings" | "quit";
  label: string;
  description: string;
  badge: string;
  active: boolean;
  tone: "neutral" | "accent" | "success" | "warning" | "danger";
}

export interface MainMenuState {
  title: string;
  subtitle: string;
  activeSection: MainMenuSection;
  statusChips: string[];
  entries: MainMenuEntryState[];
}

export interface CampaignChapterState {
  chapter: CampaignChapter;
  label: string;
  routeCount: number;
  summary: string;
  active: boolean;
  action: "chapterBeginner" | "chapterIntermediate" | "chapterAdvanced";
}

export interface CampaignBrowserState {
  activeChapter: CampaignChapter;
  chapters: CampaignChapterState[];
  visibleRouteCount: number;
  totalRouteCount: number;
  summary: string;
}

export interface AchievementCardState {
  id: string;
  icon: string;
  name: string;
  description: string;
  unlocked: boolean;
}

export interface OverlayHeroStatState {
  label: string;
  value: string;
  tone?: "neutral" | "accent" | "success" | "warning" | "danger";
}

export interface OverlayHeroMedalState {
  medal: MedalTier;
  timeLabel: string;
  status: "locked" | "next" | "earned";
}

export interface OverlayHeroState {
  eyebrow: string;
  routeLabel: string;
  runTypeLabel: string;
  title: string;
  subtitle: string;
  objective: string;
  equippedSkinName: string;
  equippedSkinColor: string;
  equippedTrailName: string;
  equippedTrailColor: string;
  posterBanner: string;
  posterHook: string;
  posterMotif: string;
  posterPrimaryColor: string;
  posterSecondaryColor: string;
  stats: OverlayHeroStatState[];
  medalTargets: OverlayHeroMedalState[];
}

export interface OverlayNoticeState {
  tone: "neutral" | "accent" | "success" | "danger";
  message: string;
}

export interface OverlayStagingChipState {
  label: string;
  value: string;
}

export interface OverlayStagingState {
  visible: boolean;
  eyebrow: string;
  title: string;
  detail: string;
  chips: OverlayStagingChipState[];
}

export interface CompetitionCardState {
  title: string;
  value: string;
  detail: string;
  tone: "neutral" | "accent" | "success" | "warning" | "danger";
}

export interface PauseSnapshotCardState {
  label: string;
  value: string;
  detail: string;
  tone: "neutral" | "accent" | "success" | "warning" | "danger";
}

export interface PauseSnapshotState {
  eyebrow: string;
  title: string;
  detail: string;
  cards: PauseSnapshotCardState[];
  splits?: RunSplitState[];
}

export interface OverlayState {
  visible: boolean;
  mode: "title" | "pause" | "results";
  view: OverlayView;
  headline: string;
  subtitle: string;
  tabs: OverlayTabState[];
  levels: LevelCardState[];
  campaignLevels?: LevelCardState[];
  mainMenu?: MainMenuState;
  campaignBrowser?: CampaignBrowserState;
  skins?: SkinCardState[];
  trails?: TrailCardState[];
  achievements?: AchievementCardState[];
  competitionCards?: CompetitionCardState[];
  pauseSnapshot?: PauseSnapshotState;
  accoladeSummary?: {
    foundEggs: number;
    totalEggs: number;
    unlockedAchievements: number;
    totalAchievements: number;
  };
  hero?: OverlayHeroState;
  staging?: OverlayStagingState;
  notice?: OverlayNoticeState;
  settingsGroups?: Array<{
    title: string;
    items: string[];
  }>;
  settingsActions?: Array<{
    label: string;
    description: string;
    valueLabel: string;
    action:
      | "toggleTips"
      | "toggleAudio"
      | "toggleMusic"
      | "toggleGhost"
      | "toggleHaptics"
      | "togglePerformance"
      | "cycleGraphicsQuality"
      | "cycleHudScale"
      | "toggleContrast"
      | "toggleMotion";
  }>;
  primaryAction: {
    action: "start" | "resume" | "restart" | "next" | "practice" | "back" | "routes";
    label: string;
  };
  secondaryActions: Array<{
    action:
      | "main"
      | "routes"
      | "menu"
      | "restart"
      | "practice"
      | "checkpoint"
      | "competition"
      | "multiplayer"
      | "skins"
      | "settings"
      | "accolades"
      | "back"
      | "toggleTips"
      | "toggleAudio"
      | "toggleMusic"
      | "toggleGhost"
      | "toggleHaptics"
      | "togglePerformance"
      | "cycleGraphicsQuality"
      | "cycleHudScale"
      | "toggleContrast"
      | "toggleMotion"
      | "shareGhost"
      | "importGhost"
      | "quit";
    label: string;
  }>;
  result?: RunResultState;
}
