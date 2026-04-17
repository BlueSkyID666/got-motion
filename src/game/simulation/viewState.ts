import type { PowerupType } from "../content/level";
import type { CampaignLevelSummary } from "../content/campaignCatalog";
import { formatTime } from "../utils/math";
import { listAchievementDefinitions } from "./achievements";
import { getRivalState } from "./leaderboards";
import {
  getFoundEggCount,
  getFoundEggCountForLevel,
  getBestTime,
  getLevelLockReason,
  getMedalForTime,
  getMedalLabel,
  getNextMedalTarget,
  isLevelUnlocked,
  type CampaignProgress,
} from "./campaign";
import type { SphereSkinDefinition } from "./skins";
import type { TrailEffectDefinition } from "./trails";
import type {
  AchievementCardState,
  CampaignBrowserState,
  CampaignChapter,
  CompetitionCardState,
  LevelCardState,
  MainMenuSection,
  MainMenuState,
  OverlayNoticeState,
  OverlayState,
  RunSplitState,
  RunResultState,
  RunType,
  SkinCardState,
  TrailCardState,
} from "./types";
import type { GameplaySettingsState } from "./gameplaySettings";
import { getPowerupLabel } from "./runtimePresentation";

function getHudScaleLabel(value: GameplaySettingsState["hudScale"]) {
  switch (value) {
    case "compact":
      return "Compact";
    case "large":
      return "Large";
    default:
      return "Standard";
  }
}

function getGraphicsQualityLabel(value: GameplaySettingsState["graphicsQuality"]) {
  switch (value) {
    case "performance":
      return "Performance";
    case "quality":
      return "Quality";
    default:
      return "Balanced";
  }
}

function formatRivalLabel(
  level: CampaignLevelSummary,
  bestTimeMs: number | null,
): { label: string; tone: "neutral" | "accent" | "success" | "danger" } {
  const rival = getRivalState(level, bestTimeMs);

  if (rival.deltaMs === null) {
    return {
      label: `${rival.name} target ${formatTime(rival.timeMs)}`,
      tone: "accent",
    };
  }

  if (rival.status === "ahead") {
    return {
      label: `Ahead of ${rival.name} by ${formatTime(Math.abs(rival.deltaMs))}`,
      tone: "success",
    };
  }

  if (rival.status === "behind") {
    return {
      label: `${rival.name} ahead by ${formatTime(rival.deltaMs)}`,
      tone: "danger",
    };
  }

  return {
    label: `Tied with ${rival.name} at ${formatTime(rival.timeMs)}`,
    tone: "neutral",
  };
}

export interface OverlayRuntimeState {
  runType: RunType;
  activeCheckpointId: string | null;
  activeCheckpointLabel: string;
  checkpointSplits: RunSplitState[];
  activeFlowVolumeLabel: string | null;
  ghostTimeMs: number | null;
  timerMs: number;
  penaltyMs: number;
  pickupsCollected: number;
  pickupsTotal: number;
  energy: number;
  heldPowerupType: PowerupType | null;
}

interface BuildOverlayStateInput {
  mode: OverlayState["mode"];
  overlayView: OverlayState["view"];
  selectedLevelIndex: number;
  levels: CampaignLevelSummary[];
  progress: CampaignProgress;
  currentRuntime: OverlayRuntimeState | null;
  lastResult: RunResultState | undefined;
  gameplaySettings: GameplaySettingsState;
  skinCards: SkinCardState[];
  equippedSkin: SphereSkinDefinition;
  trailCards: TrailCardState[];
  equippedTrail: TrailEffectDefinition;
  notice?: OverlayNoticeState;
}

function getActiveChapter(
  levels: CampaignLevelSummary[],
  selectedLevelIndex: number,
): CampaignChapter {
  const selectedChapter = levels[selectedLevelIndex]?.chapter;

  if (
    selectedChapter === "Beginner" ||
    selectedChapter === "Intermediate" ||
    selectedChapter === "Advanced"
  ) {
    return selectedChapter;
  }

  return "Beginner";
}

function getChapterAction(chapter: CampaignChapter) {
  switch (chapter) {
    case "Intermediate":
      return "chapterIntermediate" as const;
    case "Advanced":
      return "chapterAdvanced" as const;
    default:
      return "chapterBeginner" as const;
  }
}

function buildLevelCards(
  levels: CampaignLevelSummary[],
  progress: CampaignProgress,
  selectedLevelIndex: number,
  activeChapter: CampaignChapter,
) {
  return levels.map((level, index) => {
    const bestTimeMs = getBestTime(progress, level.id);
    const nextTarget = getNextMedalTarget(level, bestTimeMs);
    const rival = formatRivalLabel(level, bestTimeMs);

    return {
      index,
      id: level.id,
      name: level.name,
      chapter: level.chapter,
      visible: level.chapter === activeChapter,
      tagline: level.tagline,
      objective: level.objective,
      mechanicSummary: level.mechanicTags.slice(0, 3).join(" · "),
      estimatedTimeLabel: formatTime(level.estimatedClearTimeMs),
      unlocked: isLevelUnlocked(levels, progress, index),
      selected: index === selectedLevelIndex,
      lockReason: getLevelLockReason(levels, progress, index),
      bestTimeMs,
      medal: getMedalForTime(level.medalTimes, bestTimeMs),
      eggLabel:
        level.eggIds.length === 0
          ? "No hidden egg"
          : `${getFoundEggCountForLevel(progress, level)} / ${level.eggIds.length} egg`,
      rivalLabel: rival.label,
      rivalTone: rival.tone,
      nextTargetLabel: nextTarget
        ? `${getMedalLabel(nextTarget.medal)} ${formatTime(nextTarget.timeMs)}`
        : "Ultra secured",
      poster: level.poster,
    };
  });
}

function getCampaignMedalSnapshot(levels: CampaignLevelSummary[], progress: CampaignProgress) {
  let earnedCount = 0;
  let ultraCount = 0;

  levels.forEach((level) => {
    const medal = getMedalForTime(level.medalTimes, getBestTime(progress, level.id));

    if (medal !== "none") {
      earnedCount += 1;
    }

    if (medal === "ultra") {
      ultraCount += 1;
    }
  });

  return {
    earnedCount,
    ultraCount,
  };
}

function getAccoladeCards(progress: CampaignProgress): AchievementCardState[] {
  const unlocked = new Set(progress.achievements);
  return listAchievementDefinitions().map((entry) => ({
    id: entry.id,
    icon: entry.icon,
    name: entry.name,
    description: entry.description,
    unlocked: unlocked.has(entry.id),
  }));
}

function getOverlayTabs(overlayView: OverlayState["view"]): OverlayState["tabs"] {
  if (overlayView === "main") {
    return [];
  }

  return [
    {
      action: "main",
      label: "Main Menu",
      active: false,
    },
    {
      action: "routes",
      label: "Campaign",
      active: overlayView === "routes",
    },
    {
      action: "competition",
      label: "Competition",
      active: overlayView === "competition",
    },
    {
      action: "multiplayer",
      label: "Multiplayer",
      active: overlayView === "multiplayer",
    },
    {
      action: "skins",
      label: "Customization",
      active: overlayView === "skins",
    },
    {
      action: "settings",
      label: "Settings",
      active: overlayView === "settings",
    },
    {
      action: "accolades",
      label: "Accolades",
      active: overlayView === "accolades",
    },
  ];
}

function getMainMenuSection(overlayView: OverlayState["view"]): MainMenuSection {
  switch (overlayView) {
    case "main":
      return "campaign";
    case "multiplayer":
    case "competition":
      return "multiplayer";
    case "skins":
      return "customization";
    case "settings":
      return "settings";
    case "routes":
    case "accolades":
    default:
      return "campaign";
  }
}

function buildMainMenuState(input: {
  overlayView: OverlayState["view"];
  unlockedSkinCount: number;
  totalSkins: number;
  equippedSkin: SphereSkinDefinition;
  unlockedTrailCount: number;
  totalTrails: number;
  equippedTrail: TrailEffectDefinition;
  gameplaySettings: GameplaySettingsState;
  progress: CampaignProgress;
  currentRuntime: OverlayRuntimeState | null;
  levels: CampaignLevelSummary[];
}): MainMenuState {
  const activeSection = getMainMenuSection(input.overlayView);
  const totalAchievements = listAchievementDefinitions().length;
  const totalEggs = input.levels.reduce((sum, level) => sum + level.eggIds.length, 0);

  return {
    title: "Got Motion",
    subtitle:
      "A blast-driven marble cabinet with campaign ladders, ghost rivalry, sphere unlocks, and arcade-grade route pressure.",
    activeSection,
    statusChips: [
      `${input.progress.unlockedCount}/${input.levels.length} routes online`,
      `${getFoundEggCount(input.progress)}/${totalEggs} hidden eggs`,
      `${input.progress.achievements.length}/${totalAchievements} accolades`,
      `${input.unlockedSkinCount + input.unlockedTrailCount}/${input.totalSkins + input.totalTrails} cosmetics open`,
      input.currentRuntime?.ghostTimeMs ? `Ghost ${formatTime(input.currentRuntime.ghostTimeMs)}` : "Ghost bay ready",
      `HUD ${getHudScaleLabel(input.gameplaySettings.hudScale)}`,
    ],
    entries: [
      {
        section: "campaign",
        action: "routes",
        label: "Campaign",
        description: "Pick a difficulty chapter, inspect medal ladders, and launch a highlighted route.",
        badge: `${input.progress.unlockedCount}/${input.levels.length} routes open`,
        active: activeSection === "campaign",
        tone: "accent",
      },
      {
        section: "forge",
        action: "forge",
        label: "Forge",
        description: "Build and playtest your own routes.",
        badge: "New",
        active: activeSection === "forge",
        tone: "accent",
      },
      {
        section: "community",
        label: "Community",
        description: "Browse and publish player-made levels.",
        action: "community",
        badge: "New",
        active: activeSection === "community",
        tone: "accent",
      },
      {
        section: "multiplayer",
        action: "multiplayer",
        label: "Multiplayer",
        description: "Reserve the lane for future live races and gem-hunt style cabinet modes.",
        badge: "Prototype queue",
        active: activeSection === "multiplayer",
        tone: "warning",
      },
      {
        section: "customization",
        action: "skins",
        label: "Customization",
        description: "Swap sphere shells and trail effects, review unlock rules, and keep your cabinet profile distinct.",
        badge: `${input.equippedSkin.name} · ${input.equippedTrail.name}`,
        active: activeSection === "customization",
        tone: "success",
      },
      {
        section: "settings",
        action: "settings",
        label: "Settings",
        description: "Tune audio, HUD density, performance meters, contrast, and reduced motion.",
        badge: input.gameplaySettings.audioEnabled ? "Audio live" : "Audio muted",
        active: activeSection === "settings",
        tone: "neutral",
      },
      {
        section: "quit",
        action: "quit",
        label: "Quit",
        description: "Return control to the browser shell when you are done with this cabinet session.",
        badge: "Close tab",
        active: activeSection === "quit",
        tone: "danger",
      },
    ],
  };
}

function buildCampaignBrowserState(
  levels: CampaignLevelSummary[],
  progress: CampaignProgress,
  selectedLevelIndex: number,
): { campaignLevels: LevelCardState[]; campaignBrowser: CampaignBrowserState } {
  const activeChapter = getActiveChapter(levels, selectedLevelIndex);
  const allLevelCards = buildLevelCards(levels, progress, selectedLevelIndex, activeChapter);
  const chapterOrder: CampaignChapter[] = ["Beginner", "Intermediate", "Advanced"];
  const chapters = chapterOrder.map((chapter) => {
    const chapterLevels = levels.filter((level) => level.chapter === chapter);
    const openRoutes = levels.reduce((count, level, index) => {
      if (level.chapter !== chapter) {
        return count;
      }

      return count + (isLevelUnlocked(levels, progress, index) ? 1 : 0);
    }, 0);
    const clearedRoutes = chapterLevels.reduce((count, level) => {
      return count + (getBestTime(progress, level.id) === null ? 0 : 1);
    }, 0);

    return {
      chapter,
      label: chapter,
      routeCount: chapterLevels.length,
      summary: `${openRoutes}/${chapterLevels.length} open · ${clearedRoutes} cleared`,
      active: chapter === activeChapter,
      action: getChapterAction(chapter),
    };
  });
  const campaignLevels = allLevelCards.filter((card) => card.chapter === activeChapter);

  return {
    campaignLevels,
    campaignBrowser: {
      activeChapter,
      chapters,
      visibleRouteCount: campaignLevels.length,
      totalRouteCount: levels.length,
      summary: `${activeChapter} routes only. Toggle chapters to keep the browser readable instead of dumping the full campaign at once.`,
    },
  };
}

function getCompetitionCards(
  level: CampaignLevelSummary,
  bestTimeMs: number | null,
  ghostTimeMs: number | null,
): CompetitionCardState[] {
  const rival = getRivalState(level, bestTimeMs);
  const ghostDelta =
    ghostTimeMs === null || bestTimeMs === null ? null : bestTimeMs - ghostTimeMs;

  return [
    {
      title: "Cabinet Rival",
      value: `${rival.name} ${formatTime(rival.timeMs)}`,
      detail:
        rival.deltaMs === null
          ? "No personal best logged against this route yet."
          : rival.status === "ahead"
            ? `Your best is ${formatTime(Math.abs(rival.deltaMs))} ahead of the rival line.`
            : rival.status === "behind"
              ? `Your best is ${formatTime(rival.deltaMs)} behind the rival line.`
              : "Your best is exactly tied with the rival line.",
      tone:
        rival.status === "ahead"
          ? "success"
          : rival.status === "behind"
            ? "danger"
            : "accent",
    },
    {
      title: "Best Ghost",
      value: ghostTimeMs === null ? "No ghost saved" : formatTime(ghostTimeMs),
      detail:
        ghostTimeMs === null
          ? "Set or import a route ghost, then race it live from the cabinet."
          : ghostDelta === null
            ? "Ghost is loaded and ready to race."
            : ghostDelta <= 0
              ? `Your personal best is ${formatTime(Math.abs(ghostDelta))} ahead of the loaded ghost.`
              : `Your personal best trails the loaded ghost by ${formatTime(ghostDelta)}.`,
      tone:
        ghostTimeMs === null
          ? "neutral"
          : ghostDelta === null
            ? "accent"
            : ghostDelta <= 0
              ? "success"
              : "warning",
    },
    {
      title: "Medal Pressure",
      value: `${getMedalLabel(getNextMedalTarget(level, bestTimeMs)?.medal ?? "ultra")} ${formatTime(getNextMedalTarget(level, bestTimeMs)?.timeMs ?? level.medalTimes.ultra)}`,
      detail:
        getNextMedalTarget(level, bestTimeMs) === null
          ? "Top medal already secured. The next pressure is cleaner ghost pace."
          : "This is the next cabinet medal target to beat after the current best.",
      tone: getNextMedalTarget(level, bestTimeMs) === null ? "success" : "warning",
    },
    {
      title: "Transfer Tools",
      value: ghostTimeMs === null ? "Import only" : "Share or import",
      detail:
        ghostTimeMs === null
          ? "Import a ghost code to bring another line onto this route."
          : "Share the loaded route ghost to another machine or import a better one.",
      tone: ghostTimeMs === null ? "neutral" : "accent",
    },
  ];
}

function getPauseSnapshot(
  level: CampaignLevelSummary,
  bestTimeMs: number | null,
  runtime: OverlayRuntimeState | null,
): OverlayState["pauseSnapshot"] {
  if (!runtime) {
    return undefined;
  }

  const rival = getRivalState(level, bestTimeMs);
  const nextTarget = getNextMedalTarget(level, bestTimeMs);
  const heldPowerupLabel =
    runtime.heldPowerupType === null ? "Empty" : getPowerupLabel(runtime.heldPowerupType);
  const blastReady = runtime.energy >= 24;
  const rivalTone =
    runtime.ghostTimeMs !== null
      ? "accent"
      : rival.status === "ahead"
        ? "success"
        : rival.status === "behind"
          ? "danger"
          : "neutral";

  return {
    eyebrow: "Live Snapshot",
    title: runtime.runType === "practice" ? "Practice Hold" : "Campaign Hold",
    detail:
      runtime.activeFlowVolumeLabel !== null
        ? `${runtime.activeFlowVolumeLabel} was the active route cue when the run was paused.`
        : "Pause keeps the route context visible without forcing everything into the live HUD.",
    cards: [
      {
        label: "Run Clock",
        value: formatTime(runtime.timerMs + runtime.penaltyMs),
        detail:
          runtime.penaltyMs > 0
            ? `Penalty bank ${formatTime(runtime.penaltyMs)}.`
            : "Clean line so far.",
        tone: runtime.penaltyMs > 0 ? "warning" : "neutral",
      },
      {
        label: "Checkpoint",
        value: runtime.activeCheckpointLabel,
        detail:
          runtime.runType === "practice"
            ? "Reloadable on T while training."
            : "Respawns return here after hazard resets.",
        tone: "accent",
      },
      {
        label: "Flow Cores",
        value: `${runtime.pickupsCollected} / ${runtime.pickupsTotal}`,
        detail:
          nextTarget === null
            ? "Top medal already secured on this route."
            : `Next medal is ${getMedalLabel(nextTarget.medal)} at ${formatTime(nextTarget.timeMs)}.`,
        tone: nextTarget === null ? "success" : "neutral",
      },
      {
        label: "Blast Meter",
        value: `${Math.round(runtime.energy)}%`,
        detail: blastReady ? "Burst ready on Shift / RT." : "Build charge before the next burst.",
        tone: blastReady ? "success" : "warning",
      },
      {
        label: "Loaded Powerup",
        value: heldPowerupLabel,
        detail:
          runtime.heldPowerupType === null
            ? "No box is currently loaded."
            : "Held and ready to deploy on E.",
        tone: runtime.heldPowerupType === null ? "neutral" : "accent",
      },
      {
        label: "Rival Pressure",
        value:
          runtime.ghostTimeMs !== null
            ? `Ghost ${formatTime(runtime.ghostTimeMs)}`
            : `${rival.name} ${formatTime(rival.timeMs)}`,
        detail:
          runtime.ghostTimeMs !== null
            ? "Loaded ghost is available on the next launch."
            : rival.deltaMs === null
              ? "No personal best logged against the cabinet rival yet."
              : rival.status === "ahead"
                ? `Your best stands ${formatTime(Math.abs(rival.deltaMs))} ahead of the rival line.`
                : rival.status === "behind"
                  ? `Your best trails by ${formatTime(rival.deltaMs)}.`
                  : "Your best is tied with the rival line.",
        tone: rivalTone,
      },
    ],
    splits: runtime.checkpointSplits,
  };
}

function getOverlayHeroState(input: {
  mode: OverlayState["mode"];
  level: CampaignLevelSummary;
  levels: CampaignLevelSummary[];
  bestTimeMs: number | null;
  runType: RunType;
  selectedLevelIndex: number;
  totalLevels: number;
  progress: CampaignProgress;
  equippedSkin: SphereSkinDefinition;
  equippedTrail: TrailEffectDefinition;
  ghostTimeMs: number | null;
}): OverlayState["hero"] {
  const nextTarget = getNextMedalTarget(input.level, input.bestTimeMs);
  const { earnedCount: campaignEarned, ultraCount: campaignUltra } = getCampaignMedalSnapshot(
    input.levels,
    input.progress,
  );
  const foundEggs = getFoundEggCount(input.progress);
  const totalEggs = input.levels.reduce((sum, level) => sum + level.eggIds.length, 0);
  const unlockedAchievements = input.progress.achievements.length;
  const totalAchievements = listAchievementDefinitions().length;
  const rival = getRivalState(input.level, input.bestTimeMs);

  const medalTargets = [
    { medal: "bronze" as const, timeMs: input.level.medalTimes.bronze },
    { medal: "silver" as const, timeMs: input.level.medalTimes.silver },
    { medal: "gold" as const, timeMs: input.level.medalTimes.gold },
    { medal: "ultra" as const, timeMs: input.level.medalTimes.ultra },
  ];

  return {
    eyebrow: input.mode === "pause" ? "Run Deck" : "Arcade Cabinet",
    routeLabel: `${input.level.chapter} · Route ${String(input.selectedLevelIndex + 1).padStart(2, "0")} / ${String(input.totalLevels).padStart(2, "0")}`,
    runTypeLabel:
      input.mode === "pause"
        ? input.runType === "practice"
          ? "Practice Paused"
          : "Campaign Paused"
        : input.runType === "practice"
          ? "Practice Route"
          : "Campaign Route",
    title: input.level.name,
    subtitle: input.level.tagline,
    objective: input.level.objective,
    equippedSkinName: input.equippedSkin.name,
    equippedSkinColor: input.equippedSkin.palette.coreColor,
    equippedTrailName: input.equippedTrail.name,
    equippedTrailColor: input.equippedTrail.visual.color,
    posterBanner: input.level.poster.banner,
    posterHook: input.level.poster.hook,
    posterMotif: input.level.poster.motif,
    posterPrimaryColor: input.level.poster.primaryColor,
    posterSecondaryColor: input.level.poster.secondaryColor,
    stats: [
      {
        label: "Clear Window",
        value: formatTime(input.level.estimatedClearTimeMs),
        tone: "neutral",
      },
      {
        label: "Best Line",
        value: input.bestTimeMs === null ? "Unlogged" : formatTime(input.bestTimeMs),
        tone: input.bestTimeMs === null ? "neutral" : "success",
      },
      {
        label: "Next Target",
        value: nextTarget
          ? `${getMedalLabel(nextTarget.medal)} ${formatTime(nextTarget.timeMs)}`
          : "Ultra secured",
        tone: nextTarget ? "accent" : "success",
      },
      {
        label: "Routes Open",
        value: `${input.progress.unlockedCount}/${input.totalLevels}`,
        tone: "neutral",
      },
      {
        label: "Mechanics",
        value: input.level.mechanicTags.slice(0, 3).join(" · "),
        tone: "accent",
      },
      {
        label: "Campaign Medals",
        value: `${campaignEarned} logged / ${campaignUltra} ultra`,
        tone: campaignUltra > 0 ? "warning" : "neutral",
      },
      {
        label: "Hidden Eggs",
        value: totalEggs === 0 ? "No eggs" : `${foundEggs} / ${totalEggs} found`,
        tone: foundEggs > 0 ? "accent" : "neutral",
      },
      {
        label: "Accolades",
        value: `${unlockedAchievements} / ${totalAchievements} unlocked`,
        tone: unlockedAchievements > 0 ? "success" : "neutral",
      },
      {
        label: "Ghost Line",
        value: input.ghostTimeMs === null ? "No ghost yet" : formatTime(input.ghostTimeMs),
        tone: input.ghostTimeMs === null ? "neutral" : "accent",
      },
      {
        label: "Cabinet Rival",
        value:
          rival.deltaMs === null
            ? `${rival.name} ${formatTime(rival.timeMs)}`
            : rival.status === "ahead"
              ? `${rival.name} by -${formatTime(Math.abs(rival.deltaMs))}`
              : rival.status === "behind"
                ? `${rival.name} by +${formatTime(rival.deltaMs)}`
                : `${rival.name} tied`,
        tone:
          rival.status === "ahead"
            ? "success"
            : rival.status === "behind"
              ? "warning"
              : "accent",
      },
    ],
    medalTargets: medalTargets.map((entry) => ({
      medal: entry.medal,
      timeLabel: formatTime(entry.timeMs),
      status:
        input.bestTimeMs !== null && input.bestTimeMs <= entry.timeMs
          ? "earned"
          : nextTarget?.medal === entry.medal
            ? "next"
            : "locked",
    })),
  };
}

function getSettingsGroups(
  runtime: OverlayRuntimeState | null,
  gameplaySettings: GameplaySettingsState,
): NonNullable<OverlayState["settingsGroups"]> {
  return [
    {
      title: "Controls — Keyboard + Mouse",
      items: [
        "W / S: drive forward, brake, or reverse",
        "A / D: steer left and right",
        "Space: jump",
        "Shift: trigger blast drive (surge)",
        "E: deploy the loaded powerup",
        "Hold left mouse + drag: rotate camera",
        "C: reset the chase camera behind the marble",
        "R: restart the full route",
        "Esc or M: open or close the menu",
        "P: toggle the performance overlay",
        runtime?.runType === "practice"
          ? "T: reload the active practice checkpoint"
          : "T: reserved for practice checkpoint reloads",
      ],
    },
    {
      title: "Controls — Gamepad",
      items: [
        "Left stick or D-pad: steer and drive",
        "Right stick: rotate camera",
        "A (bottom face): jump",
        "RT or RB: blast drive (surge)",
        "X (left face): deploy the loaded powerup",
        "Y (top face): restart the full route",
        "LB: reload the active practice checkpoint",
        "Start: open or close the menu",
        "Back / Select: toggle the performance overlay",
        "Right stick click: reset the chase camera",
        gameplaySettings.hapticsEnabled
          ? "Rumble is enabled — jumps, hazards, pickups, and finishes all pulse the controller."
          : "Rumble is currently disabled in settings.",
      ],
    },
    {
      title: "Controls — Forge (in-game editor)",
      items: [
        "Click the canvas: enter pointer lock for mouse-look flycam",
        "W / A / S / D + mouse: fly around in Build mode",
        "Space: rise, Ctrl: drop, Shift: sprint while flying",
        "Q: open the object palette (type to search, Enter to arm)",
        "Click world: place the armed object at the ghost preview",
        "Scroll wheel: push or pull the ghost preview along the view ray",
        "Tab: swap between Build and Play sub-states",
        "R: reset the marble to spawn during Play",
        "Ctrl+Z / Ctrl+Shift+Z: undo / redo",
        "Ctrl+S: save to library, Ctrl+Shift+S: save as",
        "Ctrl+E: export .level.json, Ctrl+O: import",
        "Esc: release pointer lock (does not exit Forge)",
      ],
    },
    {
      title: "HUD",
      items: [
        "The runtime HUD is compact so the route stays visible during live play.",
        "Top-right shows time, best, cores, speed, medal, and the tiny performance strip.",
        "Bottom-left keeps the blast meter, while a dedicated bottom-edge dock shows the current powerup.",
        "Race countdown text only appears during the opening launch window, then drops out completely.",
      ],
    },
    {
      title: "Audio",
      items: [
        "Arcade cues are synthesized in-browser so launches, pickups, hazards, and clears read more like a cabinet racer.",
        gameplaySettings.audioEnabled
          ? "Audio is currently enabled."
          : "Audio is currently muted from settings.",
        gameplaySettings.musicEnabled
          ? "Music bed is enabled for menu, run, and results scenes."
          : "Music bed is currently disabled.",
      ],
    },
    {
      title: "Ghost Replay",
      items: [
        "Best campaign clears save a translucent ghost so you can race your line later.",
        runtime?.ghostTimeMs
          ? `Current route ghost loaded at ${formatTime(runtime.ghostTimeMs)}.`
          : "No ghost saved for the current route yet. Set a new campaign best to create one.",
      ],
    },
    {
      title: "Performance",
      items: [
        "The perf overlay is intentionally tiny and sits under the top-right stats stack when enabled.",
        "Latency is shown as a local frame-time estimate, alongside FPS plus sim and draw costs.",
        `Graphics mode is currently ${getGraphicsQualityLabel(gameplaySettings.graphicsQuality)}.`,
      ],
    },
    {
      title: "Accessibility",
      items: [
        `HUD scale is currently ${getHudScaleLabel(gameplaySettings.hudScale)}.`,
        gameplaySettings.highContrast
          ? "High contrast mode is enabled for cleaner panel separation."
          : "High contrast mode is currently off.",
        gameplaySettings.reducedMotion
          ? "Reduced motion is enabled to cut decorative transitions and glow sweeps."
          : "Reduced motion is currently off.",
      ],
    },
  ];
}

function getSettingsActions(
  gameplaySettings: GameplaySettingsState,
): NonNullable<OverlayState["settingsActions"]> {
  return [
    {
      label: "Gameplay Tips",
      description: "Show or hide the in-run route callouts and hint prompts.",
      valueLabel: gameplaySettings.tipsEnabled ? "On" : "Off",
      action: "toggleTips",
    },
    {
      label: "Arcade Audio",
      description: "Enable or mute the synthesized race cues for countdowns, pickups, boosts, and hazards.",
      valueLabel: gameplaySettings.audioEnabled ? "On" : "Off",
      action: "toggleAudio",
    },
    {
      label: "Music Bed",
      description: "Enable or disable the lightweight menu, run, and results music scenes.",
      valueLabel: gameplaySettings.musicEnabled ? "On" : "Off",
      action: "toggleMusic",
    },
    {
      label: "Ghost Replay",
      description: "Show or hide the saved best-line ghost during live runs and practice.",
      valueLabel: gameplaySettings.ghostEnabled ? "On" : "Off",
      action: "toggleGhost",
    },
    {
      label: "Controller Rumble",
      description: "Vibrate a connected gamepad on jumps, bumpers, hazards, pickups, and clears.",
      valueLabel: gameplaySettings.hapticsEnabled ? "On" : "Off",
      action: "toggleHaptics",
    },
    {
      label: "Performance HUD",
      description: "Show or hide the compact FPS, frame, sim, draw, and local latency estimate overlay.",
      valueLabel: gameplaySettings.performanceEnabled ? "On" : "Off",
      action: "togglePerformance",
    },
    {
      label: "Graphics Mode",
      description: "Cycle render scale, particle density, and shadow quality between performance, balanced, and quality.",
      valueLabel: getGraphicsQualityLabel(gameplaySettings.graphicsQuality),
      action: "cycleGraphicsQuality",
    },
    {
      label: "HUD Scale",
      description: "Cycle the gameplay HUD between compact, standard, and large layouts.",
      valueLabel: getHudScaleLabel(gameplaySettings.hudScale),
      action: "cycleHudScale",
    },
    {
      label: "High Contrast",
      description: "Strengthen panel separation and text contrast for route readability.",
      valueLabel: gameplaySettings.highContrast ? "On" : "Off",
      action: "toggleContrast",
    },
    {
      label: "Reduced Motion",
      description: "Trim decorative transitions and animated overlays while keeping gameplay readable.",
      valueLabel: gameplaySettings.reducedMotion ? "On" : "Off",
      action: "toggleMotion",
    },
  ];
}

export function buildOverlayState(input: BuildOverlayStateInput): OverlayState {
  const selectedLevel = input.levels[input.selectedLevelIndex];
  const selectedLevelUnlocked = isLevelUnlocked(input.levels, input.progress, input.selectedLevelIndex);
  const selectedLevelLockReason = getLevelLockReason(
    input.levels,
    input.progress,
    input.selectedLevelIndex,
  );
  const bestTimeMs = getBestTime(input.progress, selectedLevel.id);
  const nextTarget = getNextMedalTarget(selectedLevel, bestTimeMs);
  const activeChapter = getActiveChapter(input.levels, input.selectedLevelIndex);
  const activeRunType = input.currentRuntime?.runType ?? "campaign";
  const showingMain = input.overlayView === "main";
  const showingRoutes = input.overlayView === "routes";
  const showingSettings = input.overlayView === "settings";
  const showingCompetition = input.overlayView === "competition";
  const showingMultiplayer = input.overlayView === "multiplayer";
  const showingSkins = input.overlayView === "skins";
  const showingAccolades = input.overlayView === "accolades";
  const showingInfoView =
    showingSettings || showingCompetition || showingMultiplayer || showingSkins || showingAccolades;
  const unlockedSkinCount = input.skinCards.filter((entry) => entry.unlocked).length;
  const unlockedTrailCount = input.trailCards.filter((entry) => entry.unlocked).length;
  const tabs = getOverlayTabs(input.overlayView);
  const levels = buildLevelCards(
    input.levels,
    input.progress,
    input.selectedLevelIndex,
    activeChapter,
  );
  const menu = buildMainMenuState({
    overlayView: input.overlayView,
    unlockedSkinCount,
    totalSkins: input.skinCards.length,
    equippedSkin: input.equippedSkin,
    unlockedTrailCount,
    totalTrails: input.trailCards.length,
    equippedTrail: input.equippedTrail,
    gameplaySettings: input.gameplaySettings,
    progress: input.progress,
    currentRuntime: input.currentRuntime,
    levels: input.levels,
  });
  const { campaignLevels, campaignBrowser } = buildCampaignBrowserState(
    input.levels,
    input.progress,
    input.selectedLevelIndex,
  );
  const achievements = getAccoladeCards(input.progress);
  const totalEggs = input.levels.reduce((sum, level) => sum + level.eggIds.length, 0);
  const accoladeSummary = {
    foundEggs: getFoundEggCount(input.progress),
    totalEggs,
    unlockedAchievements: achievements.filter((entry) => entry.unlocked).length,
    totalAchievements: achievements.length,
  };
  const competitionCards = getCompetitionCards(
    selectedLevel,
    bestTimeMs,
    input.currentRuntime?.ghostTimeMs ?? null,
  );
  const hero =
    showingRoutes || showingMain
      ? getOverlayHeroState({
          mode: input.mode,
          level: selectedLevel,
          levels: input.levels,
          bestTimeMs,
          runType: activeRunType,
          selectedLevelIndex: input.selectedLevelIndex,
          totalLevels: input.levels.length,
          progress: input.progress,
          equippedSkin: input.equippedSkin,
          equippedTrail: input.equippedTrail,
          ghostTimeMs: input.currentRuntime?.ghostTimeMs ?? null,
        })
      : undefined;
  const settingsGroups = getSettingsGroups(input.currentRuntime, input.gameplaySettings);
  const settingsActions = getSettingsActions(input.gameplaySettings);
  const pauseSnapshot = getPauseSnapshot(selectedLevel, bestTimeMs, input.currentRuntime);

  if (input.mode === "results" && input.lastResult) {
    const nextAvailable =
      input.lastResult.runType === "campaign" &&
      input.lastResult.unlockedNext &&
      input.selectedLevelIndex + 1 < input.levels.length &&
      isLevelUnlocked(input.levels, input.progress, input.selectedLevelIndex + 1);

    return {
      visible: true,
      mode: input.mode,
      view: input.overlayView,
      headline: showingSettings
        ? "Settings Bay"
        : showingCompetition
          ? "Competition Deck"
        : showingMultiplayer
          ? "Multiplayer Bay"
        : showingSkins
          ? "Sphere Garage"
          : showingAccolades
            ? "Accolade Board"
          : "Run Complete",
      subtitle: showingSettings
        ? "Controls, HUD notes, and debug toggles stay here so the route view stays clean while you drive."
        : showingCompetition
          ? "Race targets, ghost pressure, and transfer tools stay here so async competition has a real cabinet surface."
        : showingMultiplayer
          ? "Live race modes are not online yet. Use the cabinet competition deck for ghost rivalry while multiplayer is still in production."
        : showingSkins
          ? `Sphere shells unlocked: ${unlockedSkinCount} / ${input.skinCards.length}. Trails unlocked: ${unlockedTrailCount} / ${input.trailCards.length}. Equip a new identity before the next launch.`
        : showingAccolades
            ? `Hidden eggs found: ${accoladeSummary.foundEggs} / ${accoladeSummary.totalEggs}. Accolades unlocked: ${accoladeSummary.unlockedAchievements} / ${accoladeSummary.totalAchievements}.`
          : nextAvailable
            ? "Take the next route immediately or rerun this one for a sharper medal margin."
            : input.lastResult.runType === "practice"
              ? "Practice clear logged. Reset checkpoints, rerun the line, or return to campaign progression."
              : "The result is locked in. Push the next route or trim the current line.",
      tabs,
      levels,
      campaignLevels,
      mainMenu: menu,
      campaignBrowser,
      skins: input.skinCards,
      trails: input.trailCards,
      achievements,
      competitionCards,
      pauseSnapshot: undefined,
      accoladeSummary,
      hero,
      notice: input.notice,
      settingsGroups,
      settingsActions,
      primaryAction: {
        action: showingInfoView ? "back" : nextAvailable ? "next" : "restart",
        label: showingInfoView
          ? "Back to Results"
          : nextAvailable
            ? "Load Next Route"
            : "Rerun Route",
      },
      secondaryActions: [
        ...(showingInfoView
          ? []
          : [
              {
                action: "skins" as const,
                label: "Customize Sphere",
              },
              {
                action: "settings" as const,
                label: "Settings",
              },
              {
                action: "menu" as const,
                label: "Route List",
              },
              ...(input.currentRuntime?.ghostTimeMs
                ? [
                    {
                      action: "shareGhost" as const,
                      label: "Share Ghost",
                    },
                  ]
                : []),
              {
                action: "importGhost" as const,
                label: "Import Ghost",
              },
              ...(input.lastResult.runType === "campaign"
                ? [
                    {
                      action: "practice" as const,
                      label: "Practice Route",
                    },
                  ]
                : []),
              ...(nextAvailable
                ? [
                    {
                      action: "restart" as const,
                      label: "Replay Route",
                    },
                  ]
                : []),
            ]),
      ],
      result: input.lastResult,
    };
  }

  if (input.mode === "pause") {
    return {
      visible: true,
      mode: input.mode,
      view: input.overlayView,
      headline: showingSettings
        ? "Settings Bay"
        : showingCompetition
          ? "Competition Deck"
        : showingMultiplayer
          ? "Multiplayer Bay"
        : showingSkins
          ? "Sphere Garage"
          : showingAccolades
            ? "Accolade Board"
            : "Run Paused",
      subtitle: showingSettings
        ? "Tune readability, ghosting, audio, and debug overlays without burying the playfield."
        : showingCompetition
          ? "Pause and inspect the active route's rival, ghost, and medal pressure without leaving the cabinet."
        : showingMultiplayer
          ? "The live multiplayer lane is still a placeholder. Async ghost competition is the available pressure path today."
        : showingSkins
          ? `Sphere shells unlocked: ${unlockedSkinCount} / ${input.skinCards.length}. Trails unlocked: ${unlockedTrailCount} / ${input.trailCards.length}. Equip changes now and the live marble updates immediately.`
        : showingAccolades
            ? `Campaign meta stays here: ${accoladeSummary.foundEggs} / ${accoladeSummary.totalEggs} eggs and ${accoladeSummary.unlockedAchievements} / ${accoladeSummary.totalAchievements} accolades unlocked.`
          : "Resume the line, restart it, or pivot the route selection without leaving the cabinet.",
      tabs,
      levels,
      campaignLevels,
      mainMenu: menu,
      campaignBrowser,
      skins: input.skinCards,
      trails: input.trailCards,
      achievements,
      competitionCards,
      pauseSnapshot: showingInfoView ? undefined : pauseSnapshot,
      accoladeSummary,
      hero,
      notice: input.notice,
      settingsGroups,
      settingsActions,
      primaryAction: {
        action: showingInfoView ? "back" : "resume",
        label: showingInfoView ? "Back to Pause" : "Resume Run",
      },
      secondaryActions: [
        ...(showingInfoView
          ? []
          : [
              ...(activeRunType === "practice"
                ? [
                    {
                      action: "checkpoint" as const,
                      label: input.currentRuntime?.activeCheckpointId ? "Reload Checkpoint" : "Reload Start",
                    },
                  ]
                : []),
              {
                action: "skins" as const,
                label: "Customize Sphere",
              },
              {
                action: "settings" as const,
                label: "Settings",
              },
              {
                action: "restart" as const,
                label: "Restart Route",
              },
              {
                action: "menu" as const,
                label: "Route List",
              },
              ...(input.currentRuntime?.ghostTimeMs
                ? [
                    {
                      action: "shareGhost" as const,
                      label: "Share Ghost",
                    },
                  ]
                : []),
              {
                action: "importGhost" as const,
                label: "Import Ghost",
              },
            ]),
      ],
    };
  }

  return {
    visible: true,
    mode: "title",
    view: input.overlayView,
    headline: showingMain
      ? "Cabinet Ready"
      : showingSettings
      ? "Settings Bay"
      : showingCompetition
        ? "Competition Deck"
      : showingMultiplayer
        ? "Multiplayer Bay"
      : showingSkins
        ? "Sphere Garage"
        : showingAccolades
          ? "Accolade Board"
          : "Campaign Deck",
    subtitle: showingMain
      ? selectedLevelUnlocked
        ? "Choose a cabinet channel, then quick-launch the highlighted route or drill into the campaign browser."
        : `${selectedLevel.name} is staged for inspection only. ${selectedLevelLockReason ?? "Route locked."}`
      : showingSettings
      ? "Controls, camera inputs, HUD notes, and debug toggles live here instead of covering the route."
      : showingCompetition
        ? "Use this deck to compare your best line, the cabinet rival, and the currently loaded ghost before you launch."
      : showingMultiplayer
        ? "Treat this as the staging bay for future live races and gem hunt. The async competition deck is the active rivalry mode right now."
      : showingSkins
        ? `Sphere shells unlocked: ${unlockedSkinCount} / ${input.skinCards.length}. Trails unlocked: ${unlockedTrailCount} / ${input.trailCards.length}. Unlock more cosmetics by clearing routes, finding eggs, and pushing medals.`
        : showingAccolades
          ? `Hidden eggs found: ${accoladeSummary.foundEggs} / ${accoladeSummary.totalEggs}. Accolades unlocked: ${accoladeSummary.unlockedAchievements} / ${accoladeSummary.totalAchievements}.`
        : selectedLevelUnlocked
          ? `${campaignBrowser.summary} ${bestTimeMs === null ? "No best line logged on the highlighted route yet." : nextTarget ? `Next medal is ${getMedalLabel(nextTarget.medal)} at ${formatTime(nextTarget.timeMs)}.` : "The highlighted route already holds ultra."}`
          : `${campaignBrowser.summary} ${selectedLevelLockReason ?? "Route locked."} You can inspect the route now, but campaign launch stays offline until the gate opens.`,
    tabs,
    levels,
    campaignLevels,
    mainMenu: menu,
    campaignBrowser,
    skins: input.skinCards,
    trails: input.trailCards,
    achievements,
    competitionCards,
    pauseSnapshot: undefined,
    accoladeSummary,
    hero,
    notice: input.notice,
    settingsGroups,
    settingsActions,
    primaryAction: {
      action: showingMain ? "start" : showingInfoView ? "back" : "start",
      label: showingMain
        ? selectedLevelUnlocked
          ? "Launch Highlighted Route"
          : "Highlighted Route Locked"
        : showingInfoView
          ? "Back to Main Menu"
          : selectedLevelUnlocked
            ? "Launch Campaign"
            : "Route Locked",
    },
    secondaryActions: [
      ...(showingMain
        ? [
            {
              action: "routes" as const,
              label: "Campaign Browser",
            },
            ...(selectedLevelUnlocked
              ? [
                  {
                    action: "practice" as const,
                    label: "Practice Highlighted Route",
                  },
                ]
              : []),
          ]
        : showingInfoView
        ? []
        : [
            {
              action: "back" as const,
              label: "Main Menu",
            },
            ...(selectedLevelUnlocked
              ? [
                  {
                    action: "practice" as const,
                    label: "Practice Route",
                  },
                ]
              : []),
            {
              action: "competition" as const,
              label: "Competition",
            },
            {
              action: "settings" as const,
              label: "Settings",
            },
            {
              action: "skins" as const,
              label: "Customize Sphere",
            },
          ]),
    ],
  };
}
