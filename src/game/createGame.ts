import * as THREE from "three";
import {
  type LevelDefinition,
  type PowerupType,
  type PulseBeaconConfig,
  type TeleporterConfig,
  type TrapdoorConfig,
} from "./content/level";
import {
  campaignLevelCatalog as campaignLevels,
  loadCampaignLevelRuntime,
  type CampaignLevelSummary,
} from "./content/campaignCatalog";
import { hasRequestedDraftPreview } from "./content/serialized/draft";
import { createInput } from "./input/createInput";
import {
  getBestTime,
  getLevelLockReason,
  getMedalForTime,
  getMedalLabel,
  getNextMedalTarget,
  type MedalTier,
  isLevelUnlocked,
  loadCampaignProgress,
  recordEggDiscovery,
  recordLevelResult,
} from "./simulation/campaign";
import { getAchievementDefinition } from "./simulation/achievements";
import type {
  CampaignChapter,
  HudState,
  OverlayActionId,
  OverlayState,
  RunResultState,
  RunSplitState,
  RunType,
} from "./simulation/types";
import {
  buildOverlayState as buildMenuOverlayState,
} from "./simulation/viewState";
import {
  loadGameplaySettings,
  saveGameplaySettings,
} from "./simulation/gameplaySettings";
import {
  getSphereSkinById,
  getSphereSkinProgressLabel,
  getUnlockedSkinIds,
  listSphereSkins,
  loadEquippedSkinId,
  saveEquippedSkinId,
} from "./simulation/skins";
import {
  getTrailEffectById,
  getTrailEffectProgressLabel,
  getUnlockedTrailIds,
  listTrailEffects,
  loadEquippedTrailId,
  saveEquippedTrailId,
} from "./simulation/trails";
import {
  exportGhostRunCode,
  getGhostRun,
  importGhostRunCode,
  loadGhostStore,
  sampleGhostPose,
  setGhostRun,
  type GhostRunRecord,
  type GhostSample,
} from "./simulation/ghosts";
import { getRivalState, type RivalState } from "./simulation/leaderboards";
import {
  getCountdownDetail,
  getCountdownLabel,
  getPowerupLabel,
  getRunLabel,
} from "./simulation/runtimePresentation";
import { clamp, formatTime } from "./utils/math";
import {
  getOscillatingPosition,
  pointInAabb,
  pointInCenteredBox,
  tupleToVector3,
  vectorLikeToObject,
} from "./utils/vector";
import { createCameraRig } from "../render/app/createCameraRig";
import { createRenderer } from "../render/app/createRenderer";
import type { PhysicsWorld } from "../physics/createPhysicsWorld";
import type { WorldVisuals } from "../render/objects/createWorldVisuals";
import { createCampaignOverlay } from "../ui/createCampaignOverlay";
import { createHud } from "../ui/createHud";
import { createArcadeAudio } from "../audio/createArcadeAudio";
import { createHaptics } from "./input/createHaptics";
import { createEmptySerializedLevel, deserializeSerializedLevel, validateSerializedLevelDefinition, type SerializedLevelDefinition } from "./content/level";
import { createForgeSession, type ForgeSessionHandle, type RuntimeForgeHooks } from "../forge/createForgeSession";
import { createForgeHub, type HubHandle } from "../forge/ui/hub";
import {
  createBlankTemplate,
  createArenaTemplate,
  createTowerTemplate,
  createCampaignCopyTemplate,
  listCampaignTemplates,
} from "../forge/templates";
import { createForgeLibrary } from "../forge/library";
import { createCommunityTab, type CommunityTabHandle } from "../community/ui/tab";
import { fetchCommunityLevel, incrementPlayCount, reportLevel } from "../community/library";
import { getCurrentUser } from "../community/auth";
import { showSignInModal } from "../community/ui/signInModal";
import "../community/style.css";

const FIXED_STEP = 1 / 60;
const GHOST_SAMPLE_INTERVAL_MS = 55;
const SHOCKWAVE_BURST_DURATION = 0.72;
const GLOBAL_SPEED_MULTIPLIER = 1.1;
const BLAST_BURST_HORIZONTAL = 9.25;
const BLAST_BURST_VERTICAL = 6.4;
const BLAST_AIR_HORIZONTAL = 5.4;
const BLAST_AIR_VERTICAL = 3.1;
const BLAST_CARRY_DURATION = 0.34;
const ROUTE_LAUNCH_GATE_DURATION = 1.15;
const ROUTE_INTRO_DURATION = 4.7;
const ROUTE_PREWARM_DELAY_MS = 120;
const PHYSICS_RUNTIME_WARMUP_DELAY_MS = 24;
const PHYSICS_RUNTIME_WARMUP_TIMEOUT_MS = 160;
const JUMP_BUFFER_DURATION = 0.16;
const GROUNDED_GRACE_DURATION = 0.15;
const HUD_REFRESH_INTERVAL = 1 / 30;
const BLAST_CARRY_DRIVE_MULTIPLIER = 1.2;
const BLAST_AIR_CONTROL_MULTIPLIER = 1.34;
const SHOCK_ABSORBER_DURATION = 5.4;
const GRAVITY_MODIFIER_DURATION = 5.2;
const DEFAULT_LINEAR_DAMPING = 0.52;
const DEFAULT_ANGULAR_DAMPING = 0.24;
const SUPER_SPEED_LINEAR_DAMPING = 0.4;
const SUPER_SPEED_ANGULAR_DAMPING = 0.16;
const MEGA_LINEAR_DAMPING = 0.82;
const MEGA_ANGULAR_DAMPING = 0.58;
const GROUNDED_DRIVE_FORCE = 30;
const AIR_DRIVE_FORCE = 14;
const GROUNDED_LINEAR_DRIVE_FACTOR = 0.34;
const STANDARD_TORQUE_FORCE = 23;
const SUPER_SPEED_TORQUE_FORCE = 26.5;
const MEGA_TORQUE_FORCE = 14.8;
const ROLL_GRIP_FORCE = 7.2;
const ROLL_ANGULAR_ASSIST = 2.2;

declare global {
  interface Window {
    advanceTime?: (ms: number) => void;
    render_game_to_text?: () => string;
    debug_camera_look?: (x: number, y: number, deltaSeconds?: number) => void;
    debug_complete_run?: (
      timeMs?: number,
      options?: { penaltyMs?: number; collectTimeBonuses?: boolean },
    ) => void;
    debug_grant_powerup?: (powerupType: PowerupType | null, active?: boolean) => void;
    debug_set_player_state?: (options: {
      position?: [number, number, number];
      velocity?: [number, number, number];
      angularVelocity?: [number, number, number];
    }) => void;
  }
}

type GameMode = "title" | "pause" | "playing" | "results" | "forge" | "community";
type TrapdoorPhase = "arming" | "open";

interface TrapdoorRuntimeState {
  phase: TrapdoorPhase;
  timer: number;
}

interface LevelRuntime {
  levelIndex: number;
  level: LevelDefinition;
  hudContext: RuntimeHudContext;
  scene: THREE.Scene;
  physics: PhysicsWorld;
  visuals: WorldVisuals;
  goalPosition: THREE.Vector3;
  collectedPickupIds: Set<string>;
  collectedPowerupIds: Set<string>;
  collectedTimeBonusIds: Set<string>;
  collectedEggIds: Set<string>;
  activatedCheckpointIds: Set<string>;
  checkpointSplits: RunSplitState[];
  ghostCheckpointTimes: Map<string, number>;
  activeCheckpointId: string | null;
  activeCheckpointPosition: [number, number, number];
  activeBumperId: string | null;
  activeBumperTimer: number;
  armedTrapdoorIds: Set<string>;
  openTrapdoorIds: Set<string>;
  trapdoorStates: Map<string, TrapdoorRuntimeState>;
  activeTeleporterId: string | null;
  activeTeleporterTimer: number;
  heldPowerupType: PowerupType | null;
  activePowerupType: PowerupType | null;
  activePowerupTimer: number;
  boostCooldowns: Map<string, number>;
  bumperCooldowns: Map<string, number>;
  teleporterCooldowns: Map<string, number>;
  elapsedSeconds: number;
  timerMs: number;
  penaltyMs: number;
  timeBonusesSavedMs: number;
  startCountdownTimer: number;
  launchGateTimer: number;
  introTimer: number;
  countdownCueLabel: string;
  goalWarningTimer: number;
  jumpBufferTimer: number;
  groundedGraceTimer: number;
  energy: number;
  surging: boolean;
  surgeTimer: number;
  activeFanId: string | null;
  activeFlowVolumeId: string | null;
  activeMagnetId: string | null;
  activePulseBeaconId: string | null;
  activePulseBeaconTimer: number;
  pulseBeaconCycles: Map<string, number>;
  ghostReplay: GhostRunRecord | null;
  ghostRecording: GhostSample[];
  runType: RunType;
  message: string;
  messageTimer: number;
  newlyFoundEggIds: Set<string>;
  newlyUnlockedAchievementIds: Set<string>;
}

interface PerformanceStats {
  fps: number;
  frameMs: number;
  simMs: number;
  renderMs: number;
  latencyEstimateMs: number;
}

interface RuntimeLoadBreakdown {
  levelId: string;
  background: boolean;
  totalMs: number;
  levelMs: number;
  modulesMs: number;
  sceneMs: number;
  physicsMs: number;
  physicsInitMs: number;
  physicsSetupMs: number;
  visualsMs: number;
}

interface LaunchBreakdown {
  levelId: string;
  runType: RunType;
  runtimeReadyMs: number;
  playingMs: number;
}

type NextMedalTarget = ReturnType<typeof getNextMedalTarget>;

interface RuntimeHudContext {
  chapterRouteIndex: number;
  bestTimeMs: number | null;
  medalLabel: string;
  nextTarget: NextMedalTarget;
  rival: RivalState;
}

interface RuntimeModuleBundle {
  createPhysicsWorld: typeof import("../physics/createPhysicsWorld").createPhysicsWorld;
  prewarmPhysicsWorldRuntime: typeof import("../physics/createPhysicsWorld").prewarmPhysicsWorldRuntime;
  createScene: typeof import("../render/app/createScene").createScene;
  applySceneGraphicsQuality: typeof import("../render/app/createScene").applySceneGraphicsQuality;
  disposeScene: typeof import("../render/app/disposeScene").disposeScene;
  createWorldVisuals: typeof import("../render/objects/createWorldVisuals").createWorldVisuals;
}

export async function createGame(surface: HTMLElement): Promise<void> {
  const viewport = surface.querySelector<HTMLElement>("[data-viewport]");
  const hudRoot = surface.querySelector<HTMLElement>("[data-hud]");
  const overlayRoot = surface.querySelector<HTMLElement>("[data-overlay]");
  const appShell = surface.closest<HTMLElement>(".app-shell");

  if (!viewport || !hudRoot || !overlayRoot) {
    throw new Error("Game shell is missing viewport, HUD, or overlay containers.");
  }

  const input = createInput();
  input.setMenuMode(true);
  const hud = createHud(hudRoot);
  const cameraRig = createCameraRig(surface);
  const gameplaySettings = loadGameplaySettings();
  const rendererBundle = createRenderer(
    viewport,
    cameraRig.camera,
    gameplaySettings.graphicsQuality,
  );
  const overlay = createCampaignOverlay(overlayRoot, {
    onAction(action) {
      void handleOverlayAction(action);
    },
    onSelectLevel(index) {
      void handleLevelSelection(index);
    },
    onSelectSkin(skinId) {
      handleSkinSelection(skinId);
    },
    onSelectTrail(trailId) {
      handleTrailSelection(trailId);
    },
  });

  const progress = loadCampaignProgress(campaignLevels.length);
  const chapterRouteIndexByLevelId = new Map<string, number>();
  const chapterRouteCounts = new Map<CampaignChapter, number>();
  campaignLevels.forEach((level) => {
    const chapterRouteIndex = chapterRouteCounts.get(level.chapter) ?? 0;
    chapterRouteIndexByLevelId.set(level.id, chapterRouteIndex);
    chapterRouteCounts.set(level.chapter, chapterRouteIndex + 1);
  });
  let equippedSkinId = loadEquippedSkinId(progress, campaignLevels);
  let selectedSkinId = equippedSkinId;
  let equippedTrailId = loadEquippedTrailId(progress, campaignLevels);
  let selectedTrailId = equippedTrailId;
  const ghostStore = loadGhostStore();
  const haptics = createHaptics(gameplaySettings.hapticsEnabled);
  const audio = createArcadeAudio(
    gameplaySettings.audioEnabled,
    gameplaySettings.musicEnabled,
    (event) => haptics.trigger(event),
  );
  const performanceStats: PerformanceStats = {
    fps: 60,
    frameMs: 16.7,
    simMs: 0.9,
    renderMs: 2.4,
    latencyEstimateMs: 16.7,
  };
  const playerDirection = new THREE.Vector3();
  const velocityVector = new THREE.Vector3();
  const horizontalVelocity = new THREE.Vector3();
  const driveVector = new THREE.Vector3();
  const boostVector = new THREE.Vector3();
  const powerupVector = new THREE.Vector3();
  const blastDirection = new THREE.Vector3();
  const slipVector = new THREE.Vector3();
  const cameraResetDirection = new THREE.Vector3();
  const playerPositionVector = new THREE.Vector3();
  const cameraForward = new THREE.Vector3();
  const cameraRight = new THREE.Vector3();

  let currentRuntime: LevelRuntime | null = null;
  let forgeSession: ForgeSessionHandle | null = null;
  let forgeHub: HubHandle | null = null;
  let communityTab: CommunityTabHandle | null = null;
  // borrowedCommunityLevelId is set/cleared now; read access arrives in Task 14+.
  // The void reference below satisfies noUnusedLocals until then.
  let borrowedCommunityLevelId: string | null = null;
  void borrowedCommunityLevelId;
  let selectedLevelIndex = 0;
  let mode: GameMode = "title";
  let overlayView: OverlayState["view"] = "main";
  let lastResult: RunResultState | undefined;
  let overlayNotice: OverlayState["notice"];
  let accumulator = 0;
  let lastTime = performance.now();
  let lastHudUpdateSeconds = Number.NEGATIVE_INFINITY;
  let loadingLevel = false;
  let runtimeLoadIndex: number | null = null;
  let runtimeLoadPromise: Promise<LevelRuntime | null> | null = null;
  let runtimePrewarmTimer: number | null = null;
  let physicsWarmupTimer: number | null = null;
  let physicsWarmupIdleHandle: number | null = null;
  let physicsWarmupRequested = false;
  let pendingLaunchRunType: RunType | null = null;
  let pendingLaunchSource: "start" | "practice" | "next" | null = null;
  let runtimeModules: RuntimeModuleBundle | null = null;
  let runtimeModulesPromise: Promise<RuntimeModuleBundle> | null = null;
  let lastRuntimeLoadBreakdown: RuntimeLoadBreakdown | null = null;
  let lastLaunchBreakdown: LaunchBreakdown | null = null;
  let disposed = false;
  // When true, stepSimulation skips applying input forces to the marble.
  // Set by freezeMarble (forge build sub-state) and cleared by thawMarble (forge play sub-state).
  let forgeSuspendMarble = false;

  function setRuntimeMessage(runtime: LevelRuntime, next: string, duration = 2.25) {
    runtime.message = next;
    runtime.messageTimer = duration;
  }

  function smoothMetric(current: number, next: number, alpha = 0.16) {
    return current + (next - current) * alpha;
  }

  function recordLaunchBreakdown(
    runtime: LevelRuntime,
    runType: RunType,
    launchStartedAt: number,
  ) {
    const elapsedMs = performance.now() - launchStartedAt;
    lastLaunchBreakdown = {
      levelId: runtime.level.id,
      runType,
      runtimeReadyMs: elapsedMs,
      playingMs: elapsedMs,
    };
  }

  function setPendingLaunch(
    runType: RunType,
    source: "start" | "practice" | "next",
  ) {
    pendingLaunchRunType = runType;
    pendingLaunchSource = source;
  }

  function clearPendingLaunch() {
    pendingLaunchRunType = null;
    pendingLaunchSource = null;
  }

  function getGraphicsQualityLabel() {
    switch (gameplaySettings.graphicsQuality) {
      case "performance":
        return "Performance";
      case "quality":
        return "Quality";
      default:
        return "Balanced";
    }
  }

  function buildRuntimeHudContext(
    level: Pick<CampaignLevelSummary, "id" | "medalTimes">,
  ): RuntimeHudContext {
    const bestTimeMs = getBestTime(progress, level.id);

    return {
      chapterRouteIndex: chapterRouteIndexByLevelId.get(level.id) ?? 0,
      bestTimeMs,
      medalLabel: getMedalLabel(getMedalForTime(level.medalTimes, bestTimeMs)),
      nextTarget: getNextMedalTarget(level, bestTimeMs),
      rival: getRivalState(level, bestTimeMs),
    };
  }

  function refreshRuntimeHudContext(runtime: LevelRuntime) {
    runtime.hudContext = buildRuntimeHudContext(runtime.level);
  }

  function getSelectedLevel() {
    return campaignLevels[selectedLevelIndex] ?? campaignLevels[0];
  }

  async function loadRuntimeModules(): Promise<RuntimeModuleBundle> {
    if (runtimeModules) {
      return runtimeModules;
    }

    if (!runtimeModulesPromise) {
      runtimeModulesPromise = Promise.all([
        import("../physics/createPhysicsWorld"),
        import("../render/app/createScene"),
        import("../render/app/disposeScene"),
        import("../render/objects/createWorldVisuals"),
      ]).then(([physicsModule, sceneModule, disposeSceneModule, worldVisualsModule]) => {
        runtimeModules = {
          createPhysicsWorld: physicsModule.createPhysicsWorld,
          prewarmPhysicsWorldRuntime: physicsModule.prewarmPhysicsWorldRuntime,
          createScene: sceneModule.createScene,
          applySceneGraphicsQuality: sceneModule.applySceneGraphicsQuality,
          disposeScene: disposeSceneModule.disposeScene,
          createWorldVisuals: worldVisualsModule.createWorldVisuals,
        };
        return runtimeModules;
      });
    }

    return runtimeModulesPromise;
  }

  function cancelRuntimePrewarm() {
    if (runtimePrewarmTimer !== null) {
      window.clearTimeout(runtimePrewarmTimer);
      runtimePrewarmTimer = null;
    }
  }

  function cancelPhysicsRuntimeWarmup() {
    if (physicsWarmupTimer !== null) {
      window.clearTimeout(physicsWarmupTimer);
      physicsWarmupTimer = null;
    }

    if (physicsWarmupIdleHandle !== null && "cancelIdleCallback" in window) {
      window.cancelIdleCallback(physicsWarmupIdleHandle);
      physicsWarmupIdleHandle = null;
    }
  }

  function schedulePhysicsRuntimeWarmup() {
    if (physicsWarmupRequested || disposed || mode === "playing" || currentRuntime) {
      return;
    }

    cancelPhysicsRuntimeWarmup();
    physicsWarmupTimer = window.setTimeout(() => {
      physicsWarmupTimer = null;

      const runWarmup = () => {
        physicsWarmupIdleHandle = null;

        if (disposed || mode === "playing" || currentRuntime) {
          return;
        }

        physicsWarmupRequested = true;
        void loadRuntimeModules()
          .then((bundle) => bundle.prewarmPhysicsWorldRuntime())
          .catch(() => {
            physicsWarmupRequested = false;
          });
      };

      if ("requestIdleCallback" in window) {
        physicsWarmupIdleHandle = window.requestIdleCallback(runWarmup, {
          timeout: PHYSICS_RUNTIME_WARMUP_TIMEOUT_MS,
        });
        return;
      }

      runWarmup();
    }, PHYSICS_RUNTIME_WARMUP_DELAY_MS);
  }

  function scheduleSelectedLevelPrewarm() {
    cancelRuntimePrewarm();
    schedulePhysicsRuntimeWarmup();

    if (disposed || mode === "playing" || currentRuntime?.levelIndex === selectedLevelIndex) {
      return;
    }

    void loadRuntimeModules();

    runtimePrewarmTimer = window.setTimeout(() => {
      runtimePrewarmTimer = null;

      if (disposed || mode === "playing" || currentRuntime?.levelIndex === selectedLevelIndex) {
        return;
      }

      void loadLevel(selectedLevelIndex, { background: true });
    }, ROUTE_PREWARM_DELAY_MS);
  }

  function cycleHudScale() {
    gameplaySettings.hudScale =
      gameplaySettings.hudScale === "compact"
        ? "standard"
        : gameplaySettings.hudScale === "standard"
          ? "large"
          : "compact";
  }

  function cycleGraphicsQuality() {
    gameplaySettings.graphicsQuality =
      gameplaySettings.graphicsQuality === "performance"
        ? "balanced"
        : gameplaySettings.graphicsQuality === "balanced"
          ? "quality"
          : "performance";
  }

  function applyGraphicsSettings() {
    rendererBundle.applyGraphicsQuality(gameplaySettings.graphicsQuality);

    if (currentRuntime && runtimeModules) {
      runtimeModules.applySceneGraphicsQuality(
        currentRuntime.scene,
        gameplaySettings.graphicsQuality,
      );
    }
  }

  function applyPresentationSettings() {
    if (!appShell) {
      return;
    }

    appShell.dataset.hudScale = gameplaySettings.hudScale;
    appShell.classList.toggle("is-high-contrast", gameplaySettings.highContrast);
    appShell.classList.toggle("is-reduced-motion", gameplaySettings.reducedMotion);
  }

  function setOverlayNotice(
    tone: NonNullable<OverlayState["notice"]>["tone"],
    message: string,
  ) {
    overlayNotice = {
      tone,
      message,
    };
  }

  function clearOverlayNotice() {
    overlayNotice = undefined;
  }

  function getRouteLockMessage(levelIndex: number) {
    return getLevelLockReason(campaignLevels, progress, levelIndex) ?? "Route locked.";
  }

  function showRouteLockNotice(levelIndex: number, mode: "inspect" | "launch" = "launch") {
    const level = campaignLevels[levelIndex];
    const reason = getRouteLockMessage(levelIndex);
    const message =
      mode === "inspect"
        ? `${level.name} locked. ${reason} Inspect the route, but launch stays offline until the gate opens.`
        : `${level.name} locked. ${reason}`;

    setOverlayNotice("accent", message);

    if (currentRuntime) {
      setRuntimeMessage(currentRuntime, reason, 1.8);
    }
  }

  function triggerMenuMoveSound() {
    audio.trigger("menuMove");
  }

  function triggerMenuConfirmSound() {
    audio.trigger("menuConfirm");
  }

  function triggerMenuBackSound() {
    audio.trigger("menuBack");
  }

  function isMegaMarbleActive(runtime: LevelRuntime) {
    return runtime.activePowerupType === "megaMarble";
  }

  function isSuperSpeedActive(runtime: LevelRuntime) {
    return runtime.activePowerupType === "superSpeed";
  }

  function syncPlayerHandling(runtime: LevelRuntime) {
    runtime.physics.playerBody.setLinearDamping(
      isMegaMarbleActive(runtime)
        ? MEGA_LINEAR_DAMPING
        : isSuperSpeedActive(runtime)
          ? SUPER_SPEED_LINEAR_DAMPING
          : DEFAULT_LINEAR_DAMPING,
    );
    runtime.physics.playerBody.setAngularDamping(
      isMegaMarbleActive(runtime)
        ? MEGA_ANGULAR_DAMPING
        : isSuperSpeedActive(runtime)
          ? SUPER_SPEED_ANGULAR_DAMPING
          : DEFAULT_ANGULAR_DAMPING,
    );
  }

  function resolveMoveDirection(
    output: THREE.Vector3,
    options: {
      allowVelocityFallback?: boolean;
      allowCameraFallback?: boolean;
      minVelocitySq?: number;
    } = {},
  ) {
    if (playerDirection.lengthSq() > 0.04) {
      output.copy(playerDirection).normalize();
      return true;
    }

    if (options.allowVelocityFallback && horizontalVelocity.lengthSq() > (options.minVelocitySq ?? 0.04)) {
      output.copy(horizontalVelocity).setY(0).normalize();
      return true;
    }

    if (options.allowCameraFallback) {
      const yaw = cameraRig.getYaw();
      output.set(-Math.sin(yaw), 0, Math.cos(yaw));

      if (output.lengthSq() > 0.001) {
        output.normalize();
        return true;
      }
    }

    output.set(0, 0, 0);
    return false;
  }

  function getFinishAudioEvent(medal: MedalTier) {
    switch (medal) {
      case "bronze":
        return "finishBronze";
      case "silver":
        return "finishSilver";
      case "gold":
        return "finishGold";
      case "ultra":
        return "finishUltra";
      default:
        return "finish";
    }
  }

  function applyBlastBurst(runtime: LevelRuntime, groundedLaunch: boolean) {
    const currentVelocity = runtime.physics.playerBody.linvel();

    resolveMoveDirection(blastDirection, {
      allowVelocityFallback: true,
      allowCameraFallback: true,
      minVelocitySq: 0.05,
    });

    const horizontalStrength =
      (groundedLaunch ? BLAST_BURST_HORIZONTAL : BLAST_AIR_HORIZONTAL) * GLOBAL_SPEED_MULTIPLIER;
    const verticalStrength = groundedLaunch ? BLAST_BURST_VERTICAL : BLAST_AIR_VERTICAL;

    runtime.physics.playerBody.applyImpulse(
      {
        x: blastDirection.x * horizontalStrength,
        y: verticalStrength,
        z: blastDirection.z * horizontalStrength,
      },
      true,
    );

    const postBlastVelocity = runtime.physics.playerBody.linvel();
    const minimumLift = groundedLaunch ? 5.8 : 2.9;

    if (postBlastVelocity.y < minimumLift) {
      runtime.physics.playerBody.setLinvel(
        {
          x: postBlastVelocity.x,
          y: minimumLift,
          z: postBlastVelocity.z,
        },
        true,
      );
    }

    if (groundedLaunch && horizontalVelocity.lengthSq() < 20) {
      runtime.physics.playerBody.setLinvel(
        {
          x: currentVelocity.x + blastDirection.x * 4.2,
          y: Math.max(minimumLift, postBlastVelocity.y),
          z: currentVelocity.z + blastDirection.z * 4.2,
        },
        true,
      );
    }
  }

  function applyGroundedRollingGrip(runtime: LevelRuntime, grounded: boolean) {
    if (!grounded || horizontalVelocity.lengthSq() < 0.06) {
      return;
    }

    if (playerDirection.lengthSq() > 0.04) {
      const forwardSpeed = horizontalVelocity.dot(playerDirection);

      slipVector
        .copy(horizontalVelocity)
        .addScaledVector(playerDirection, -forwardSpeed);

      if (slipVector.lengthSq() > 0.01) {
        const gripForce =
          (isMegaMarbleActive(runtime) ? ROLL_GRIP_FORCE * 0.74 : ROLL_GRIP_FORCE) * FIXED_STEP;

        runtime.physics.playerBody.applyImpulse(
          {
            x: -slipVector.x * gripForce,
            y: 0,
            z: -slipVector.z * gripForce,
          },
          true,
        );
      }
    }

    const currentAngularVelocity = runtime.physics.playerBody.angvel();
    const radius = Math.max(runtime.level.playerRadius, 0.001);
    const angularAssist =
      (isMegaMarbleActive(runtime) ? ROLL_ANGULAR_ASSIST * 0.8 : ROLL_ANGULAR_ASSIST) * FIXED_STEP;

    runtime.physics.playerBody.applyTorqueImpulse(
      {
        x: ((-horizontalVelocity.z / radius) - currentAngularVelocity.x) * angularAssist,
        y: 0,
        z: ((horizontalVelocity.x / radius) - currentAngularVelocity.z) * angularAssist,
      },
      true,
    );
  }

  function resetRun(runtime: LevelRuntime, runType: RunType = runtime.runType) {
    runtime.collectedPickupIds.clear();
    runtime.collectedPowerupIds.clear();
    runtime.collectedTimeBonusIds.clear();
    runtime.collectedEggIds.clear();
    runtime.boostCooldowns.clear();
    runtime.bumperCooldowns.clear();
    runtime.teleporterCooldowns.clear();
    runtime.physics.resetPlayer(runtime.level.start);
    runtime.activatedCheckpointIds.clear();
    runtime.checkpointSplits.length = 0;
    runtime.activeCheckpointId = null;
    runtime.activeCheckpointPosition = runtime.level.checkpoint;
    runtime.activeBumperId = null;
    runtime.activeBumperTimer = 0;
    resetTrapdoors(runtime);
    runtime.activeTeleporterId = null;
    runtime.activeTeleporterTimer = 0;
    runtime.heldPowerupType = null;
    runtime.activePowerupType = null;
    runtime.activePowerupTimer = 0;
    runtime.elapsedSeconds = 0;
    runtime.timerMs = 0;
    runtime.penaltyMs = 0;
    runtime.timeBonusesSavedMs = 0;
    runtime.startCountdownTimer = 3.55;
    runtime.launchGateTimer = ROUTE_LAUNCH_GATE_DURATION;
    runtime.introTimer = ROUTE_INTRO_DURATION;
    runtime.countdownCueLabel = "";
    runtime.goalWarningTimer = 0;
    runtime.jumpBufferTimer = 0;
    runtime.groundedGraceTimer = 0;
    runtime.energy = 48;
    runtime.surging = false;
    runtime.surgeTimer = 0;
    runtime.activeFanId = null;
    runtime.activeFlowVolumeId = null;
    runtime.activeMagnetId = null;
    runtime.activePulseBeaconId = null;
    runtime.activePulseBeaconTimer = 0;
    runtime.pulseBeaconCycles.clear();
    runtime.ghostReplay = getGhostRun(ghostStore, runtime.level.id);
    runtime.ghostCheckpointTimes = deriveGhostCheckpointTimes(runtime.level, runtime.ghostReplay);
    runtime.ghostRecording = [];
    runtime.newlyFoundEggIds.clear();
    runtime.newlyUnlockedAchievementIds.clear();
    runtime.runType = runType;
    syncPlayerHandling(runtime);
    recordGhostSample(runtime, true);
    setRuntimeMessage(
      runtime,
      runType === "practice"
        ? "Practice route staged. Lock checkpoints, reload freely, and learn the line."
        : runtime.ghostReplay
          ? `Route staged. Best ghost loaded at ${formatTime(runtime.ghostReplay.timeMs)}.`
          : "Route staged. Collect the cores, keep the line clean, and convert speed into control.",
      2.8,
    );
  }

  function disposeRuntime(runtime: LevelRuntime) {
    runtime.physics.dispose();
    runtimeModules?.disposeScene(runtime.scene);
  }

  async function buildRuntime(levelIndex: number, background = false): Promise<LevelRuntime> {
    const levelSummary = campaignLevels[levelIndex];
    const loadStartedAt = performance.now();
    let levelMs = 0;
    let modulesMs = 0;
    const [level, runtimeModuleBundle] = await Promise.all([
      (async () => {
        const levelLoadStartedAt = performance.now();
        const nextLevel = await loadCampaignLevelRuntime(levelSummary.id);
        levelMs = performance.now() - levelLoadStartedAt;
        return nextLevel;
      })(),
      (async () => {
        const runtimeModulesStartedAt = performance.now();
        const nextRuntimeModuleBundle = await loadRuntimeModules();
        modulesMs = performance.now() - runtimeModulesStartedAt;
        return nextRuntimeModuleBundle;
      })(),
    ]);

    if (!level) {
      throw new Error(`Unable to load runtime for route "${levelSummary.id}".`);
    }
    const sceneStartedAt = performance.now();
    const scene = runtimeModuleBundle.createScene(level, gameplaySettings.graphicsQuality);
    const sceneMs = performance.now() - sceneStartedAt;
    const physicsStartedAt = performance.now();
    const physics = await runtimeModuleBundle.createPhysicsWorld(level);
    const physicsMs = performance.now() - physicsStartedAt;
    const visualsStartedAt = performance.now();
    const visuals = runtimeModuleBundle.createWorldVisuals(
      scene,
      physics,
      level,
      getEquippedSkinDefinition().palette,
      getEquippedTrailDefinition().visual,
    );
    const visualsMs = performance.now() - visualsStartedAt;
    lastRuntimeLoadBreakdown = {
      levelId: level.id,
      background,
      totalMs: performance.now() - loadStartedAt,
      levelMs,
      modulesMs,
      sceneMs,
      physicsMs,
      physicsInitMs: physics.loadMetrics.rapierMs,
      physicsSetupMs: physics.loadMetrics.setupMs,
      visualsMs,
    };
    const runtime: LevelRuntime = {
      levelIndex,
      level,
      hudContext: buildRuntimeHudContext(level),
      scene,
      physics,
      visuals,
      goalPosition: tupleToVector3(level.goal.position),
      collectedPickupIds: new Set<string>(),
      collectedPowerupIds: new Set<string>(),
      collectedTimeBonusIds: new Set<string>(),
      collectedEggIds: new Set<string>(),
      activatedCheckpointIds: new Set<string>(),
      checkpointSplits: [],
      ghostCheckpointTimes: new Map<string, number>(),
      activeCheckpointId: null,
      activeCheckpointPosition: level.checkpoint,
      activeBumperId: null,
      activeBumperTimer: 0,
      armedTrapdoorIds: new Set<string>(),
      openTrapdoorIds: new Set<string>(),
      trapdoorStates: new Map<string, TrapdoorRuntimeState>(),
      activeTeleporterId: null,
      activeTeleporterTimer: 0,
      heldPowerupType: null,
      activePowerupType: null,
      activePowerupTimer: 0,
      boostCooldowns: new Map<string, number>(),
      bumperCooldowns: new Map<string, number>(),
      teleporterCooldowns: new Map<string, number>(),
      elapsedSeconds: 0,
      timerMs: 0,
      penaltyMs: 0,
      timeBonusesSavedMs: 0,
      startCountdownTimer: 0,
      launchGateTimer: 0,
      introTimer: 0,
      countdownCueLabel: "",
      goalWarningTimer: 0,
      jumpBufferTimer: 0,
      groundedGraceTimer: 0,
      energy: 48,
      surging: false,
      surgeTimer: 0,
      activeFanId: null,
      activeFlowVolumeId: null,
      activeMagnetId: null,
      activePulseBeaconId: null,
      activePulseBeaconTimer: 0,
      pulseBeaconCycles: new Map<string, number>(),
      ghostReplay: null,
      ghostRecording: [],
      runType: "campaign",
      message: "",
      messageTimer: 0,
      newlyFoundEggIds: new Set<string>(),
      newlyUnlockedAchievementIds: new Set<string>(),
    };

    resetRun(runtime);
    return runtime;
  }

  function getPrompt(runtime: LevelRuntime): string {
    if (runtime.surging) {
      return `Blast window live for ${runtime.surgeTimer.toFixed(1)}s. Chain the burst into the next landing before the carry fades.`;
    }

    if (runtime.activePowerupType === "gyrocopter") {
      return `Gyrocopter live for ${runtime.activePowerupTimer.toFixed(1)}s. Feather the line and float the landing.`;
    }

    if (runtime.activePowerupType === "gravityModifier") {
      return `Gravity Modifier live for ${runtime.activePowerupTimer.toFixed(1)}s. Stay light on the route and use the extra air time to reshape the line.`;
    }

    if (runtime.activePowerupType === "shockAbsorber") {
      return `Shock Absorber live for ${runtime.activePowerupTimer.toFixed(1)}s. Heavy falls are safer, so commit to the drop and trust the recovery.`;
    }

    if (runtime.activePowerupType === "superSpeed") {
      return `Super Speed live for ${runtime.activePowerupTimer.toFixed(1)}s. Stay committed and let the route stretch open.`;
    }

    if (runtime.activePowerupType === "megaMarble") {
      return `Mega Marble live for ${runtime.activePowerupTimer.toFixed(1)}s. Heavier line, weaker air control, and bigger momentum.`;
    }

    if (runtime.activePowerupType === "shockwave") {
      return `Shockwave Burst live for ${runtime.activePowerupTimer.toFixed(1)}s. Ride the blast arc, then settle the landing clean.`;
    }

    if (runtime.activeFanId) {
      const activeFan = runtime.level.fans.find((entry) => entry.id === runtime.activeFanId);

      if (activeFan) {
        return `${activeFan.label} live. Stay centered, trust the lift, and spot the next landing early.`;
      }
    }

    if (runtime.activeFlowVolumeId) {
      const activeFlowVolume = runtime.level.flowVolumes.find(
        (entry) => entry.id === runtime.activeFlowVolumeId,
      );

      if (activeFlowVolume) {
        return `${activeFlowVolume.label} live. Stay centered and let the carry do the work.`;
      }
    }

    if (runtime.activeMagnetId) {
      const activeMagnet = runtime.level.magnets.find(
        (entry) => entry.id === runtime.activeMagnetId,
      );

      if (activeMagnet) {
        return activeMagnet.mode === "pull"
          ? `${activeMagnet.label} live. Let the field bend the line, then leave on the tangent.`
          : `${activeMagnet.label} live. Respect the shove and rebuild the route on exit.`;
      }
    }

    if (runtime.heldPowerupType) {
      return `${getPowerupLabel(runtime.heldPowerupType)} loaded. Press E to deploy it.`;
    }

    const remaining = runtime.level.pickups.length - runtime.collectedPickupIds.size;

    if (remaining > 0) {
      return `${remaining} core${remaining === 1 ? "" : "s"} left before the gate wakes up.`;
    }

    return "Gate armed. Time the moving bridge and close the run.";
  }

  function getUnlockedSkins() {
    return getUnlockedSkinIds(progress, campaignLevels);
  }

  function getUnlockedTrails() {
    return getUnlockedTrailIds(progress, campaignLevels);
  }

  function getEquippedSkinDefinition() {
    const unlockedSkins = getUnlockedSkins();

    if (!unlockedSkins.has(equippedSkinId)) {
      equippedSkinId = "classic";
      saveEquippedSkinId(equippedSkinId);
      selectedSkinId = equippedSkinId;
    }

    return getSphereSkinById(equippedSkinId) ?? listSphereSkins()[0];
  }

  function getEquippedTrailDefinition() {
    const unlockedTrails = getUnlockedTrails();

    if (!unlockedTrails.has(equippedTrailId)) {
      equippedTrailId = "classicWake";
      saveEquippedTrailId(equippedTrailId);
      selectedTrailId = equippedTrailId;
    }

    return getTrailEffectById(equippedTrailId) ?? listTrailEffects()[0];
  }

  function getSkinCards(): NonNullable<OverlayState["skins"]> {
    const unlockedSkins = getUnlockedSkins();

    return listSphereSkins().map((skin) => {
      const unlocked = unlockedSkins.has(skin.id);
      const equipped = skin.id === equippedSkinId;
      return {
        id: skin.id,
        name: skin.name,
        description: skin.description,
        unlockLabel: skin.unlockLabel,
        progressLabel: getSphereSkinProgressLabel(skin.id, progress, campaignLevels),
        statusLabel: equipped ? "Equipped" : unlocked ? "Unlocked" : "Locked",
        collection: skin.collection,
        finishLabel: skin.finishLabel,
        patternLabel: skin.patternLabel,
        effectLabel: skin.effectLabel,
        rarity: skin.rarity,
        unlocked,
        equipped,
        selected: skin.id === selectedSkinId,
        previewColor: skin.palette.coreColor,
        emissiveColor: skin.palette.emissiveColor,
        glowColor: skin.palette.glowColor,
      };
    });
  }

  function getTrailCards(): NonNullable<OverlayState["trails"]> {
    const unlockedTrails = getUnlockedTrails();

    return listTrailEffects().map((trail) => {
      const unlocked = unlockedTrails.has(trail.id);
      const equipped = trail.id === equippedTrailId;
      return {
        id: trail.id,
        name: trail.name,
        description: trail.description,
        unlockLabel: trail.unlockLabel,
        progressLabel: getTrailEffectProgressLabel(trail.id, progress, campaignLevels),
        statusLabel: equipped ? "Equipped" : unlocked ? "Unlocked" : "Locked",
        collection: trail.collection,
        styleLabel: trail.styleLabel,
        cadenceLabel: trail.cadenceLabel,
        rarity: trail.rarity,
        unlocked,
        equipped,
        selected: trail.id === selectedTrailId,
        previewColor: trail.visual.color,
        accentColor: trail.visual.accentColor,
      };
    });
  }

  function runtimePowerupLabel(runtime: LevelRuntime): string {
    if (runtime.activePowerupType) {
      return getPowerupLabel(runtime.activePowerupType);
    }

    if (runtime.heldPowerupType) {
      return getPowerupLabel(runtime.heldPowerupType);
    }

    return "Empty";
  }

  function runtimePowerupDetail(runtime: LevelRuntime): string {
    if (runtime.activePowerupType) {
      return `${runtime.activePowerupTimer.toFixed(1)}s active`;
    }

    if (runtime.heldPowerupType) {
      return "Press E";
    }

    return "Collect one";
  }

  function getRuntimePowerupType(runtime: LevelRuntime): PowerupType | null {
    return runtime.activePowerupType ?? runtime.heldPowerupType;
  }

  function getRuntimePowerupStatus(runtime: LevelRuntime): HudState["powerupStatus"] {
    if (runtime.activePowerupType) {
      return "active";
    }

    if (runtime.heldPowerupType) {
      return "held";
    }

    return "empty";
  }

  function recordGhostSample(runtime: LevelRuntime, force = false) {
    if (runtime.runType !== "campaign") {
      return;
    }

    const effectiveTimeMs = runtime.timerMs + runtime.penaltyMs;
    const position = runtime.physics.playerBody.translation();
    const rotation = runtime.physics.playerBody.rotation();
    const lastSample = runtime.ghostRecording[runtime.ghostRecording.length - 1];

    if (!force && lastSample) {
      const elapsedMs = effectiveTimeMs - lastSample.timeMs;
      const dx = position.x - lastSample.position[0];
      const dy = position.y - lastSample.position[1];
      const dz = position.z - lastSample.position[2];
      const movedEnough = dx * dx + dy * dy + dz * dz >= 0.75 * 0.75;

      if (
        elapsedMs < GHOST_SAMPLE_INTERVAL_MS &&
        !movedEnough &&
        lastSample.activePowerupType === runtime.activePowerupType
      ) {
        return;
      }
    }

    runtime.ghostRecording.push({
      timeMs: Math.round(effectiveTimeMs),
      position: [
        Number(position.x.toFixed(3)),
        Number(position.y.toFixed(3)),
        Number(position.z.toFixed(3)),
      ],
      rotation: [
        Number(rotation.x.toFixed(4)),
        Number(rotation.y.toFixed(4)),
        Number(rotation.z.toFixed(4)),
        Number(rotation.w.toFixed(4)),
      ],
      activePowerupType: runtime.activePowerupType,
    });
  }

  function formatSignedTimeDelta(deltaMs: number) {
    return `${deltaMs <= 0 ? "-" : "+"}${formatTime(Math.abs(deltaMs))}`;
  }

  function deriveGhostCheckpointTimes(
    level: Pick<LevelDefinition, "checkpoints" | "playerRadius">,
    record: GhostRunRecord | null,
  ) {
    const checkpointTimes = new Map<string, number>();

    if (!record || level.checkpoints.length === 0) {
      return checkpointTimes;
    }

    let checkpointIndex = 0;

    for (const sample of record.samples) {
      const checkpoint = level.checkpoints[checkpointIndex];

      if (!checkpoint) {
        break;
      }

      const dx = sample.position[0] - checkpoint.position[0];
      const dy = sample.position[1] - checkpoint.position[1];
      const dz = sample.position[2] - checkpoint.position[2];
      const reach = checkpoint.radius + level.playerRadius * 0.45;

      if (dx * dx + dy * dy + dz * dz > reach * reach) {
        continue;
      }

      checkpointTimes.set(checkpoint.id, sample.timeMs);
      checkpointIndex += 1;
    }

    return checkpointTimes;
  }

  function getPreviousTargetCheckpointTime(runtime: LevelRuntime, checkpointId: string) {
    let previousTargetTimeMs: number | null = null;

    for (const checkpoint of runtime.level.checkpoints) {
      if (checkpoint.id === checkpointId) {
        break;
      }

      const targetTimeMs = runtime.ghostCheckpointTimes.get(checkpoint.id);

      if (targetTimeMs !== undefined) {
        previousTargetTimeMs = targetTimeMs;
      }
    }

    return previousTargetTimeMs;
  }

  function buildCheckpointSplit(
    runtime: LevelRuntime,
    checkpoint: Pick<LevelDefinition["checkpoints"][number], "id" | "label">,
    cumulativeTimeMs: number,
  ): RunSplitState {
    const previousSplit = runtime.checkpointSplits[runtime.checkpointSplits.length - 1];
    const targetCumulativeTimeMs = runtime.ghostCheckpointTimes.get(checkpoint.id) ?? null;
    const previousTargetTimeMs = getPreviousTargetCheckpointTime(runtime, checkpoint.id);
    const deltaToTargetMs =
      targetCumulativeTimeMs === null ? null : cumulativeTimeMs - targetCumulativeTimeMs;

    return {
      checkpointId: checkpoint.id,
      label: checkpoint.label,
      cumulativeTimeMs,
      segmentTimeMs: Math.max(0, cumulativeTimeMs - (previousSplit?.cumulativeTimeMs ?? 0)),
      targetCumulativeTimeMs,
      targetSegmentTimeMs:
        targetCumulativeTimeMs === null
          ? null
          : Math.max(0, targetCumulativeTimeMs - (previousTargetTimeMs ?? 0)),
      deltaToTargetMs,
      status:
        deltaToTargetMs === null
          ? "unlogged"
          : deltaToTargetMs < 0
            ? "ahead"
            : deltaToTargetMs > 0
              ? "behind"
              : "tied",
    };
  }

  function buildFinishSplit(runtime: LevelRuntime, finalTimeMs: number): RunSplitState | null {
    if (runtime.level.checkpoints.length === 0) {
      return null;
    }

    const previousSplit = runtime.checkpointSplits[runtime.checkpointSplits.length - 1];
    let previousTargetTimeMs: number | null = null;

    for (const checkpoint of runtime.level.checkpoints) {
      const targetTimeMs = runtime.ghostCheckpointTimes.get(checkpoint.id);

      if (targetTimeMs !== undefined) {
        previousTargetTimeMs = targetTimeMs;
      }
    }

    const targetCumulativeTimeMs = runtime.ghostReplay?.timeMs ?? null;
    const deltaToTargetMs =
      targetCumulativeTimeMs === null ? null : finalTimeMs - targetCumulativeTimeMs;

    return {
      checkpointId: "finish",
      label: "Finish Gate",
      cumulativeTimeMs: finalTimeMs,
      segmentTimeMs: Math.max(0, finalTimeMs - (previousSplit?.cumulativeTimeMs ?? 0)),
      targetCumulativeTimeMs,
      targetSegmentTimeMs:
        targetCumulativeTimeMs === null
          ? null
          : Math.max(0, targetCumulativeTimeMs - (previousTargetTimeMs ?? 0)),
      deltaToTargetMs,
      status:
        deltaToTargetMs === null
          ? "unlogged"
          : deltaToTargetMs < 0
            ? "ahead"
            : deltaToTargetMs > 0
              ? "behind"
              : "tied",
    };
  }

  function getGhostPlayback(runtime: LevelRuntime) {
    if (!gameplaySettings.ghostEnabled || !runtime.ghostReplay || mode !== "playing") {
      return null;
    }

    return sampleGhostPose(runtime.ghostReplay, runtime.timerMs + runtime.penaltyMs);
  }

  function applyTimeBonus(runtime: LevelRuntime, amountMs: number) {
    let remaining = amountMs;

    if (runtime.penaltyMs > 0) {
      const reducedPenalty = Math.min(runtime.penaltyMs, remaining);
      runtime.penaltyMs -= reducedPenalty;
      remaining -= reducedPenalty;
    }

    if (remaining > 0) {
      runtime.timerMs = Math.max(0, runtime.timerMs - remaining);
    }
  }

  function setTrapdoorState(
    runtime: LevelRuntime,
    trapdoorId: string,
    nextPhase: TrapdoorPhase | null,
    timer = 0,
  ) {
    runtime.armedTrapdoorIds.delete(trapdoorId);
    runtime.openTrapdoorIds.delete(trapdoorId);

    if (!nextPhase) {
      runtime.trapdoorStates.delete(trapdoorId);
      runtime.physics.setTrapdoorOpen(trapdoorId, false);
      return;
    }

    runtime.trapdoorStates.set(trapdoorId, {
      phase: nextPhase,
      timer,
    });

    if (nextPhase === "arming") {
      runtime.armedTrapdoorIds.add(trapdoorId);
      runtime.physics.setTrapdoorOpen(trapdoorId, false);
      return;
    }

    runtime.openTrapdoorIds.add(trapdoorId);
    runtime.physics.setTrapdoorOpen(trapdoorId, true);
  }

  function resetTrapdoors(runtime: LevelRuntime) {
    runtime.armedTrapdoorIds.clear();
    runtime.openTrapdoorIds.clear();
    runtime.trapdoorStates.clear();
    runtime.level.trapdoors.forEach((trapdoor) => {
      runtime.physics.setTrapdoorOpen(trapdoor.id, false);
    });
  }

  function playerStandingOnTrapdoor(
    runtime: LevelRuntime,
    trapdoor: TrapdoorConfig,
    playerPosition: { x: number; y: number; z: number },
    grounded: boolean,
  ) {
    if (!grounded) {
      return false;
    }

    const halfX = trapdoor.size[0] * 0.5 + runtime.level.playerRadius * 0.14;
    const halfZ = trapdoor.size[2] * 0.5 + runtime.level.playerRadius * 0.14;

    if (
      Math.abs(playerPosition.x - trapdoor.position[0]) > halfX ||
      Math.abs(playerPosition.z - trapdoor.position[2]) > halfZ
    ) {
      return false;
    }

    const trapdoorTop = trapdoor.position[1] + trapdoor.size[1] * 0.5;
    const playerBase = playerPosition.y - runtime.level.playerRadius;
    return Math.abs(playerBase - trapdoorTop) <= 0.38;
  }

  function playerBlockingTrapdoor(
    runtime: LevelRuntime,
    trapdoor: TrapdoorConfig,
    playerPosition: { x: number; y: number; z: number },
  ) {
    const halfX = trapdoor.size[0] * 0.5 + runtime.level.playerRadius * 0.85;
    const halfZ = trapdoor.size[2] * 0.5 + runtime.level.playerRadius * 0.85;
    const minY = trapdoor.position[1] - runtime.level.playerRadius * 1.4;
    const maxY = trapdoor.position[1] + runtime.level.playerRadius * 2.8;

    return (
      Math.abs(playerPosition.x - trapdoor.position[0]) <= halfX &&
      Math.abs(playerPosition.z - trapdoor.position[2]) <= halfZ &&
      playerPosition.y >= minY &&
      playerPosition.y <= maxY
    );
  }

  function getPulseBeaconWindow(
    elapsedSeconds: number,
    beacon: PulseBeaconConfig,
  ) {
    const shiftedTime = elapsedSeconds + (beacon.phase ?? 0);
    const cycle = Math.floor(shiftedTime / beacon.pulseInterval);
    const cycleTime = shiftedTime - cycle * beacon.pulseInterval;

    return {
      cycle,
      active: cycleTime <= beacon.activeWindow,
      cycleTime,
    };
  }

  function isFiniteVector3Like(vector: { x: number; y: number; z: number }) {
    return (
      Number.isFinite(vector.x) &&
      Number.isFinite(vector.y) &&
      Number.isFinite(vector.z)
    );
  }

  function resetCorruptPhysicsState(runtime: LevelRuntime, reason: string) {
    runtime.physics.resetPlayer(runtime.activeCheckpointPosition);
    runtime.surging = false;
    runtime.surgeTimer = 0;
    runtime.activeTeleporterId = null;
    runtime.activeTeleporterTimer = 0;
    runtime.teleporterCooldowns.clear();
    runtime.activePowerupType = null;
    runtime.activePowerupTimer = 0;
    syncPlayerHandling(runtime);
    setRuntimeMessage(runtime, reason, 2.2);
    audio.trigger("hazard");
  }

  function triggerTeleporter(
    runtime: LevelRuntime,
    source: TeleporterConfig,
    target: TeleporterConfig,
  ) {
    if (
      !Number.isFinite(target.position[0]) ||
      !Number.isFinite(target.position[1]) ||
      !Number.isFinite(target.position[2]) ||
      !Number.isFinite(target.exitVelocity[0]) ||
      !Number.isFinite(target.exitVelocity[1]) ||
      !Number.isFinite(target.exitVelocity[2])
    ) {
      setRuntimeMessage(runtime, `${source.label} offline. Teleporter target data is invalid.`, 1.9);
      return;
    }

    runtime.activeTeleporterId = source.id;
    runtime.activeTeleporterTimer = 0.52;
    runtime.teleporterCooldowns.set(source.id, runtime.elapsedSeconds);
    runtime.teleporterCooldowns.set(target.id, runtime.elapsedSeconds);

    const currentVelocity = runtime.physics.playerBody.linvel();
    runtime.physics.playerBody.setTranslation(
      {
        x: target.position[0],
        y: target.position[1] + runtime.level.playerRadius + 0.24,
        z: target.position[2],
      },
      true,
    );
    runtime.physics.playerBody.setLinvel(
      {
        x: target.exitVelocity[0],
        y: Math.max(currentVelocity.y, target.exitVelocity[1]),
        z: target.exitVelocity[2],
      },
      true,
    );
    setRuntimeMessage(
      runtime,
      `${source.label} linked. Spot the exit line before the marble lands.`,
      1.7,
    );
    audio.trigger("teleport");
  }

  function buildLaunchStagingState(): OverlayState["staging"] {
    if (!loadingLevel) {
      return undefined;
    }

    const selectedLevel = getSelectedLevel();
    const chapterRouteIndex = chapterRouteIndexByLevelId.get(selectedLevel.id) ?? 0;
    const runType = pendingLaunchRunType ?? "campaign";
    const recentLoad =
      lastRuntimeLoadBreakdown?.levelId === selectedLevel.id ? lastRuntimeLoadBreakdown : null;
    const routeLoadLabel =
      recentLoad === null
        ? "Cold start"
        : `${recentLoad.totalMs.toFixed(1)} ms${recentLoad.background ? " warm" : ""}`;
    const runtimeStatus =
      recentLoad === null
        ? "Arming route core"
        : recentLoad.background
          ? "Warm runtime online"
          : "Cold runtime online";
    const detail =
      pendingLaunchSource === "next"
        ? "Promoting the next route and carrying the cabinet shell forward while the launch gate arms."
        : recentLoad?.background
          ? `${
              selectedLevel.name
            } is already prewarmed. Finalizing the ${runType === "practice" ? "practice lane" : "campaign clock"} and camera handoff.`
          : `Loading ${selectedLevel.name} with the ${getGraphicsQualityLabel()} graphics profile, physics core, and route deck.`;

    return {
      visible: true,
      eyebrow: `${selectedLevel.chapter} Tier · Route ${String(chapterRouteIndex + 1).padStart(2, "0")}`,
      title:
        runType === "practice"
          ? `Staging Practice Route`
          : pendingLaunchSource === "next"
            ? "Staging Next Route"
            : "Staging Route Deck",
      detail,
      chips: [
        {
          label: "Route",
          value: selectedLevel.name,
        },
        {
          label: "Run",
          value: getRunLabel(runType),
        },
        {
          label: "Runtime",
          value: runtimeStatus,
        },
        {
          label: "Route Load",
          value: routeLoadLabel,
        },
        {
          label: "Graphics",
          value: getGraphicsQualityLabel(),
        },
      ],
    };
  }

  function buildOverlayState(): OverlayState {
    const runtime = currentRuntime?.levelIndex === selectedLevelIndex ? currentRuntime : null;
    const overlayState = buildMenuOverlayState({
      mode: mode === "playing" || mode === "forge" || mode === "community" ? "title" : mode,
      overlayView,
      selectedLevelIndex,
      levels: campaignLevels,
      progress,
      currentRuntime: runtime
        ? {
            runType: runtime.runType,
            activeCheckpointId: runtime.activeCheckpointId,
            activeCheckpointLabel:
              runtime.level.checkpoints.find(
                (checkpoint) => checkpoint.id === runtime.activeCheckpointId,
              )?.label ?? "Start Grid",
            checkpointSplits: runtime.checkpointSplits.map((split) => ({ ...split })),
            activeFlowVolumeLabel:
              runtime.level.flowVolumes.find(
                (flow) => flow.id === runtime.activeFlowVolumeId,
              )?.label ?? null,
            ghostTimeMs: runtime.ghostReplay?.timeMs ?? null,
            timerMs: runtime.timerMs,
            penaltyMs: runtime.penaltyMs,
            pickupsCollected: runtime.collectedPickupIds.size,
            pickupsTotal: runtime.level.pickups.length,
            energy: runtime.energy,
            heldPowerupType: runtime.heldPowerupType,
          }
        : null,
      lastResult,
      gameplaySettings,
      skinCards: getSkinCards(),
      equippedSkin: getEquippedSkinDefinition(),
      trailCards: getTrailCards(),
      equippedTrail: getEquippedTrailDefinition(),
      notice: loadingLevel ? undefined : overlayNotice,
    });

    return {
      ...overlayState,
      staging: buildLaunchStagingState(),
    };
  }

  function updateOverlay() {
    appShell?.classList.toggle("is-playing", mode === "playing");
    appShell?.classList.toggle("has-cabinet-overlay", mode !== "playing");
    // Menu mode gates Space/Shift/E to menu navigation instead of marble
    // actions. Forge play sub-state is marble gameplay even though `mode`
    // is still "forge", so don't flip us back to menu here — the forge
    // session owns that transition via setMarbleInputActive.
    const forgeInPlay = mode === "forge" && forgeSession?.getSubState() === "play";
    input.setMenuMode(mode !== "playing" && !forgeInPlay);

    // Hide the campaign overlay whenever the canvas needs to receive clicks
    // directly. In forge mode the player must click the canvas to acquire
    // pointer lock and to place objects; in community mode the community tab
    // owns the hud-layer; in playing mode the game is running. In all three
    // cases the overlay's full-screen pointer-events:auto scrim would
    // otherwise eat clicks meant for the canvas (or the hud overlay above it).
    if (mode === "playing" || mode === "forge" || mode === "community") {
      overlay.update({
        visible: false,
        mode: "title",
        view: "routes",
        headline: "",
        subtitle: "",
        tabs: [],
        levels: [],
        skins: [],
        hero: undefined,
        settingsGroups: [],
        settingsActions: [],
        primaryAction: {
          action: "start",
          label: "",
        },
        secondaryActions: [],
      });
      return;
    }

    overlay.update(buildOverlayState());
  }

  function formatBudgetWindow(remainingMs: number | null, emptyLabel: string): string {
    if (remainingMs === null) {
      return emptyLabel;
    }

    return `${remainingMs >= 0 ? "+" : "-"}${formatTime(Math.abs(remainingMs))}`;
  }

  function updateHud(force = true) {
    if (!currentRuntime) {
      return;
    }

    const runtime = currentRuntime;
    if (!force && runtime.elapsedSeconds - lastHudUpdateSeconds < HUD_REFRESH_INTERVAL) {
      return;
    }

    lastHudUpdateSeconds = runtime.elapsedSeconds;
    const {
      bestTimeMs,
      rival,
      medalLabel,
      nextTarget,
      chapterRouteIndex,
    } = runtime.hudContext;
    const currentTimeMs = currentRuntime.timerMs + currentRuntime.penaltyMs;
    const bestBudgetMs = bestTimeMs === null ? null : bestTimeMs - currentTimeMs;
    const targetBudgetMs = nextTarget === null ? null : nextTarget.timeMs - currentTimeMs;
    const ghostBudgetMs =
      gameplaySettings.ghostEnabled && currentRuntime.ghostReplay
        ? currentRuntime.ghostReplay.timeMs - currentTimeMs
        : null;
    const rivalBudgetMs = rival.timeMs - currentTimeMs;
    const launchGateVisible = mode === "playing" && currentRuntime.launchGateTimer > 0;
    const routeIntroVisible =
      mode === "playing" && currentRuntime.introTimer > 0 && currentRuntime.launchGateTimer <= 0;
    const launchGateFocusLabel =
      gameplaySettings.ghostEnabled && currentRuntime.ghostReplay
        ? "Ghost Line"
        : nextTarget
          ? "Next Medal"
          : "Cabinet Medal";
    const launchGateFocusValue =
      gameplaySettings.ghostEnabled && currentRuntime.ghostReplay
        ? formatTime(currentRuntime.ghostReplay.timeMs)
        : nextTarget
          ? `${getMedalLabel(nextTarget.medal)} ${formatTime(nextTarget.timeMs)}`
          : "Ultra secured";
    const launchGateSupportLabel = bestTimeMs === null ? "Cabinet Rival" : "Best Line";
    const launchGateSupportValue =
      bestTimeMs === null
        ? `${rival.name} ${formatTime(rival.timeMs)}`
        : `${formatTime(bestTimeMs)} ${rival.deltaMs === null ? "logged" : rival.status === "ahead" ? "ahead" : rival.status === "behind" ? "under pressure" : "even"}`;
    const routeIntroTarget =
      gameplaySettings.ghostEnabled && currentRuntime.ghostReplay
        ? `Ghost ${formatTime(currentRuntime.ghostReplay.timeMs)} loaded`
        : nextTarget
          ? `${getMedalLabel(nextTarget.medal)} target ${formatTime(nextTarget.timeMs)}`
          : "Top medal already secured";
    const routeIntroDetail =
      currentRuntime.startCountdownTimer > 0
        ? currentRuntime.runType === "practice"
          ? "Practice line arms on green. Use the count to frame the opening section."
          : "Clock arms on green. Read the first landing before the timer goes live."
        : currentRuntime.runType === "practice"
          ? "Practice line live. Reload checkpoints freely and drill the route."
          : "Clock live. Carry the opening speed into the first clean split.";

    let message = currentRuntime.message;
    let prompt = getPrompt(currentRuntime);
    let variant: HudState["variant"] = "live";
    const tipsVisible = gameplaySettings.tipsEnabled || mode !== "playing";

    if (mode === "title") {
      if (currentRuntime.runType === "practice") {
        message = "Practice route staged. Checkpoints reload cleanly and runs do not touch campaign progress.";
        prompt =
          "Launch a penalty-free training line, lock a checkpoint, then use T to drill the section.";
      } else if (gameplaySettings.ghostEnabled && currentRuntime.ghostReplay) {
        message = `Best ghost loaded at ${formatTime(currentRuntime.ghostReplay.timeMs)}.`;
        prompt = nextTarget
          ? `Launch and chase the ghost while aiming for ${getMedalLabel(nextTarget.medal)} at ${formatTime(nextTarget.timeMs)}.`
          : "Launch and chase the ghost line for a cleaner clear.";
      } else {
        message = "Route staged. Launch when ready.";
        prompt = nextTarget
          ? `Next target: ${getMedalLabel(nextTarget.medal)} at ${formatTime(nextTarget.timeMs)}.`
          : "Top medal secured. Push the route anyway and chase a cleaner line.";
      }
    } else if (mode === "pause") {
      message =
        currentRuntime.runType === "practice"
          ? "Practice paused. Camera input is gated while the menu is open."
          : "Run paused. Camera input is gated while the menu is open.";
      prompt =
        currentRuntime.runType === "practice"
          ? "Resume, reload the active checkpoint, or restart the full route."
          : "Resume, restart, or switch to another unlocked route.";
      variant = "alert";
    } else if (mode === "results" && lastResult) {
      if (lastResult.runType === "practice") {
        message = "Practice clear logged. Campaign medals and unlocks were left untouched.";
        prompt =
          "Replay the route, keep drilling checkpoints, or jump back to campaign progression.";
      } else {
        message = lastResult.isNewBest
          ? "New best recorded."
          : "Run logged. The leaderboard time stands.";
        prompt = lastResult.unlockedNext
          ? `Next route unlocked: ${lastResult.nextLevelName ?? "ready"}.`
          : "Route list is open. Chase a better medal or pivot to another stage.";
      }
      variant = "won";
    } else if (currentRuntime.startCountdownTimer > 0) {
      message =
        currentRuntime.runType === "practice"
          ? "Practice line staged. Roll the route on green."
          : "Clock staged. Roll on green.";
      prompt =
        currentRuntime.runType === "practice"
          ? "Use the countdown to frame the opening line without penalty pressure."
          : "Timer stays frozen until GO, so use the opening count to set the line.";
    } else if (currentRuntime.messageTimer <= 0) {
      message = getPrompt(currentRuntime);
      variant = message.includes("locked") || message.includes("Penalty") ? "alert" : "live";
    } else if (message.includes("Penalty") || message.includes("locked")) {
      variant = "alert";
    }

    if (!gameplaySettings.tipsEnabled && mode === "playing") {
      message = "";
      prompt = "";
    }

    const powerupLabel = runtimePowerupLabel(currentRuntime);
    const powerupDetail = runtimePowerupDetail(currentRuntime);
    const powerupType = getRuntimePowerupType(currentRuntime);
    const countdownLabel = getCountdownLabel(mode, currentRuntime.startCountdownTimer);

    const hudState: HudState = {
      visible: mode === "playing",
      runLabel: getRunLabel(currentRuntime.runType),
      levelName: currentRuntime.level.name,
      objective: currentRuntime.level.objective,
      launchGate: {
        visible: launchGateVisible,
        eyebrow: `${currentRuntime.level.chapter} Tier · Route ${String(chapterRouteIndex + 1).padStart(2, "0")} · ${getRunLabel(currentRuntime.runType)}`,
        title: currentRuntime.level.name,
        subtitle: currentRuntime.level.tagline,
        focusLabel: launchGateFocusLabel,
        focusValue: launchGateFocusValue,
        supportLabel: launchGateSupportLabel,
        supportValue: launchGateSupportValue,
        detail:
          currentRuntime.runType === "practice"
            ? `${currentRuntime.level.objective} Practice line arms on green and checkpoints stay reload-friendly once the lane opens.`
            : `${currentRuntime.level.objective} Clock arms on green, so read the first landing before the route goes hot.`,
      },
      introVisible: routeIntroVisible,
      introEyebrow: `${currentRuntime.level.chapter} Tier · Opening Read`,
      introTitle: currentRuntime.level.name,
      introSubtitle: currentRuntime.level.tagline,
      introDetail: `${routeIntroTarget} · ${routeIntroDetail}`,
      countdownLabel,
      countdownDetail: getCountdownDetail(
        mode,
        currentRuntime.startCountdownTimer,
        currentRuntime.runType,
      ),
      countdownVisible: countdownLabel.length > 0,
      timeMs: currentTimeMs,
      bestTimeMs,
      pickupsCollected: currentRuntime.collectedPickupIds.size,
      totalPickups: currentRuntime.level.pickups.length,
      speed: horizontalVelocity.length(),
      energy: currentRuntime.energy,
      energyLabel:
        currentRuntime.surging ? "Blast live" : currentRuntime.energy >= 24 ? "Blast ready" : "Charging",
      medalLabel,
      powerupType,
      powerupStatus: getRuntimePowerupStatus(currentRuntime),
      powerupLabel,
      powerupDetail,
      message,
      prompt,
      tipsVisible,
      variant,
      performanceVisible: gameplaySettings.performanceEnabled,
      pace: {
        bestLabel: "Best Window",
        bestValue: formatBudgetWindow(bestBudgetMs, "Unlogged"),
        bestTone:
          bestBudgetMs === null ? "neutral" : bestBudgetMs >= 0 ? "positive" : "negative",
        targetLabel: nextTarget ? `${getMedalLabel(nextTarget.medal)} Pace` : "Top Pace",
        targetValue: nextTarget
          ? formatBudgetWindow(targetBudgetMs, "--")
          : "Ultra secured",
        targetTone:
          nextTarget === null
            ? "success"
            : (targetBudgetMs ?? 0) >= 0
              ? "positive"
              : "negative",
      },
      competition: {
        visible: mode === "playing",
        label: ghostBudgetMs !== null ? "Ghost Delta" : `${rival.name} Pace`,
        value: formatBudgetWindow(ghostBudgetMs ?? rivalBudgetMs, "--"),
        tone:
          ghostBudgetMs === null
            ? rivalBudgetMs >= 0
              ? "accent"
              : "negative"
            : ghostBudgetMs >= 0
              ? "positive"
              : "negative",
      },
      performance: performanceStats,
    };

    hud.update(hudState);
  }

  function renderCurrentFrame(deltaSeconds: number) {
    if (!currentRuntime) {
      return;
    }

    const playerPosition = currentRuntime.physics.playerBody.translation();
    const playerRotation = currentRuntime.physics.playerBody.rotation();
    const rawVelocity = currentRuntime.physics.playerBody.linvel();
    const ghostPlayback = getGhostPlayback(currentRuntime);
    velocityVector.set(rawVelocity.x, rawVelocity.y, rawVelocity.z);
    horizontalVelocity.set(rawVelocity.x, 0, rawVelocity.z);

    const renderStart = performance.now();
    currentRuntime.visuals.update({
      elapsedSeconds: currentRuntime.elapsedSeconds,
      playerPosition,
      playerRotation,
      speed: horizontalVelocity.length(),
      surging: currentRuntime.surging,
      collectedPickupIds: currentRuntime.collectedPickupIds,
      collectedPowerupIds: currentRuntime.collectedPowerupIds,
      collectedTimeBonusIds: currentRuntime.collectedTimeBonusIds,
      collectedEggIds: currentRuntime.collectedEggIds,
      activatedCheckpointIds: currentRuntime.activatedCheckpointIds,
      activeCheckpointId: currentRuntime.activeCheckpointId,
      activeBumperId: currentRuntime.activeBumperId,
      activeTeleporterId: currentRuntime.activeTeleporterId,
      activeFanId: currentRuntime.activeFanId,
      armedTrapdoorIds: currentRuntime.armedTrapdoorIds,
      openTrapdoorIds: currentRuntime.openTrapdoorIds,
      heldPowerupType: currentRuntime.heldPowerupType,
      activePowerupType: currentRuntime.activePowerupType,
      activePowerupTimer: currentRuntime.activePowerupTimer,
      activeFlowVolumeId: currentRuntime.activeFlowVolumeId,
      activeMagnetId: currentRuntime.activeMagnetId,
      activePulseBeaconId: currentRuntime.activePulseBeaconId,
      goalUnlocked:
        currentRuntime.collectedPickupIds.size === currentRuntime.level.pickups.length,
      ghostVisible: ghostPlayback !== null,
      ghostPosition:
        ghostPlayback === null
          ? null
          : {
              x: ghostPlayback.position[0],
              y: ghostPlayback.position[1],
              z: ghostPlayback.position[2],
            },
      ghostRotation:
        ghostPlayback === null
          ? null
          : {
              x: ghostPlayback.rotation[0],
              y: ghostPlayback.rotation[1],
              z: ghostPlayback.rotation[2],
              w: ghostPlayback.rotation[3],
            },
      ghostPowerupType: ghostPlayback?.activePowerupType ?? null,
    });

    playerPositionVector.set(playerPosition.x, playerPosition.y, playerPosition.z);
    if (!(mode === "forge" && forgeSession?.getSubState() === "build")) {
      cameraRig.update(playerPositionVector, velocityVector, deltaSeconds);
    }
    updateHud(false);
    rendererBundle.renderer.render(currentRuntime.scene, cameraRig.camera);
    performanceStats.renderMs = smoothMetric(
      performanceStats.renderMs,
      performance.now() - renderStart,
    );
    performanceStats.latencyEstimateMs = smoothMetric(
      performanceStats.latencyEstimateMs,
      Math.max(performanceStats.frameMs, performanceStats.simMs + performanceStats.renderMs),
    );
  }

  function renderGameToText(): string {
    if (!currentRuntime) {
      const selectedLevel = getSelectedLevel();
      const overlayState = mode === "playing" ? null : buildOverlayState();
      const overlayFocus = mode === "playing" ? null : overlay.getFocusState();
      const loadState =
        lastRuntimeLoadBreakdown === null
          ? null
          : {
              levelId: lastRuntimeLoadBreakdown.levelId,
              background: lastRuntimeLoadBreakdown.background,
              totalMs: Number(lastRuntimeLoadBreakdown.totalMs.toFixed(2)),
              levelMs: Number(lastRuntimeLoadBreakdown.levelMs.toFixed(2)),
              modulesMs: Number(lastRuntimeLoadBreakdown.modulesMs.toFixed(2)),
              sceneMs: Number(lastRuntimeLoadBreakdown.sceneMs.toFixed(2)),
              physicsMs: Number(lastRuntimeLoadBreakdown.physicsMs.toFixed(2)),
              physicsInitMs: Number(lastRuntimeLoadBreakdown.physicsInitMs.toFixed(2)),
              physicsSetupMs: Number(lastRuntimeLoadBreakdown.physicsSetupMs.toFixed(2)),
              visualsMs: Number(lastRuntimeLoadBreakdown.visualsMs.toFixed(2)),
            };
      const launchState =
        lastLaunchBreakdown === null
          ? null
          : {
              levelId: lastLaunchBreakdown.levelId,
              runType: lastLaunchBreakdown.runType,
              runtimeReadyMs: Number(lastLaunchBreakdown.runtimeReadyMs.toFixed(2)),
              playingMs: Number(lastLaunchBreakdown.playingMs.toFixed(2)),
            };

      return JSON.stringify({
        mode,
        ready: false,
        loadingLevel,
        load: loadState,
        launch: launchState,
        level: {
          index: selectedLevelIndex,
          id: selectedLevel.id,
          name: selectedLevel.name,
          runType: "campaign",
          mechanicTags: selectedLevel.mechanicTags,
          introducedPowerups: selectedLevel.introducedPowerups,
          eggsTotal: selectedLevel.eggIds.length,
        },
        settings: {
          hudScale: gameplaySettings.hudScale,
          graphicsQuality: gameplaySettings.graphicsQuality,
          highContrast: gameplaySettings.highContrast,
          reducedMotion: gameplaySettings.reducedMotion,
          musicEnabled: gameplaySettings.musicEnabled,
        },
        performance: {
          enabled: gameplaySettings.performanceEnabled,
          fps: Number(performanceStats.fps.toFixed(1)),
          frameMs: Number(performanceStats.frameMs.toFixed(2)),
          simMs: Number(performanceStats.simMs.toFixed(2)),
          renderMs: Number(performanceStats.renderMs.toFixed(2)),
          latencyEstimateMs: Number(performanceStats.latencyEstimateMs.toFixed(2)),
        },
        overlay:
          overlayState === null
            ? null
            : {
                mode: overlayState.mode,
                view: overlayState.view,
                headline: overlayState.headline,
                focusKey: overlayFocus?.key ?? null,
                focusLabel: overlayFocus?.label ?? null,
              },
      });
    }

    const runtime = currentRuntime;
    const unlockedSkins = getUnlockedSkins();
    const playerPosition = runtime.physics.playerBody.translation();
    const playerVelocity = runtime.physics.playerBody.linvel();
    const playerAngularVelocity = runtime.physics.playerBody.angvel();
    const bestTimeMs = getBestTime(progress, runtime.level.id);
    const ghostPlayback = getGhostPlayback(runtime);
    const rival = getRivalState(runtime.level, bestTimeMs);
    const overlayState = mode === "playing" ? null : buildOverlayState();
    const overlayFocus = mode === "playing" ? null : overlay.getFocusState();
    const loadState =
      lastRuntimeLoadBreakdown === null
        ? null
        : {
            levelId: lastRuntimeLoadBreakdown.levelId,
            background: lastRuntimeLoadBreakdown.background,
            totalMs: Number(lastRuntimeLoadBreakdown.totalMs.toFixed(2)),
            levelMs: Number(lastRuntimeLoadBreakdown.levelMs.toFixed(2)),
            modulesMs: Number(lastRuntimeLoadBreakdown.modulesMs.toFixed(2)),
            sceneMs: Number(lastRuntimeLoadBreakdown.sceneMs.toFixed(2)),
            physicsMs: Number(lastRuntimeLoadBreakdown.physicsMs.toFixed(2)),
            physicsInitMs: Number(lastRuntimeLoadBreakdown.physicsInitMs.toFixed(2)),
            physicsSetupMs: Number(lastRuntimeLoadBreakdown.physicsSetupMs.toFixed(2)),
            visualsMs: Number(lastRuntimeLoadBreakdown.visualsMs.toFixed(2)),
          };
    const launchState =
      lastLaunchBreakdown === null
        ? null
        : {
            levelId: lastLaunchBreakdown.levelId,
            runType: lastLaunchBreakdown.runType,
            runtimeReadyMs: Number(lastLaunchBreakdown.runtimeReadyMs.toFixed(2)),
            playingMs: Number(lastLaunchBreakdown.playingMs.toFixed(2)),
          };

    return JSON.stringify({
      coordinateSystem: "x:right y:up z:forward",
      mode,
      ready: true,
      loadingLevel,
      load: loadState,
      launch: launchState,
      level: {
        index: runtime.levelIndex,
        id: runtime.level.id,
        name: runtime.level.name,
        runType: runtime.runType,
        mechanicTags: runtime.level.mechanicTags,
        introducedPowerups: runtime.level.introducedPowerups,
        eggsTotal: runtime.level.eggs.length,
      },
      player: {
        radius: runtime.level.playerRadius,
        x: Number(playerPosition.x.toFixed(2)),
        y: Number(playerPosition.y.toFixed(2)),
        z: Number(playerPosition.z.toFixed(2)),
        vx: Number(playerVelocity.x.toFixed(2)),
        vy: Number(playerVelocity.y.toFixed(2)),
        vz: Number(playerVelocity.z.toFixed(2)),
        avx: Number(playerAngularVelocity.x.toFixed(2)),
        avy: Number(playerAngularVelocity.y.toFixed(2)),
        avz: Number(playerAngularVelocity.z.toFixed(2)),
        speed: Number(horizontalVelocity.length().toFixed(2)),
        energy: Number(runtime.energy.toFixed(1)),
        grounded: runtime.physics.isPlayerGrounded(),
      },
      camera: {
        yaw: Number(cameraRig.getYaw().toFixed(3)),
        pitch: Number(cameraRig.getPitch().toFixed(3)),
      },
      run: {
        timeMs: Math.round(runtime.timerMs + runtime.penaltyMs),
        penaltyMs: Math.round(runtime.penaltyMs),
        bestTimeMs,
        pickupsCollected: runtime.collectedPickupIds.size,
        pickupsTotal: runtime.level.pickups.length,
        collectedEggIds: [...runtime.collectedEggIds],
        eggsFoundOnRoute: runtime.level.eggs.filter((egg) => progress.foundEggIds.includes(egg.id)).length,
        eggsTotalOnRoute: runtime.level.eggs.length,
        collectedPowerupIds: [...runtime.collectedPowerupIds],
        collectedTimeBonusIds: [...runtime.collectedTimeBonusIds],
        timeBonusesSavedMs: Math.round(runtime.timeBonusesSavedMs),
        goalUnlocked:
          runtime.collectedPickupIds.size === runtime.level.pickups.length,
        activatedCheckpointIds: [...runtime.activatedCheckpointIds],
        activeCheckpointId: runtime.activeCheckpointId,
        activeBumperId: runtime.activeBumperId,
        activeBumperTimerMs: Math.round(runtime.activeBumperTimer * 1000),
        activeTeleporterId: runtime.activeTeleporterId,
        activeTeleporterTimerMs: Math.round(runtime.activeTeleporterTimer * 1000),
        activeFanId: runtime.activeFanId,
        activeFanLabel:
          runtime.level.fans.find((entry) => entry.id === runtime.activeFanId)?.label ?? null,
        armedTrapdoorIds: [...runtime.armedTrapdoorIds],
        openTrapdoorIds: [...runtime.openTrapdoorIds],
        activeCheckpointPosition: runtime.activeCheckpointPosition,
        activeFlowVolumeId: runtime.activeFlowVolumeId,
        activeFlowVolumeLabel:
          runtime.level.flowVolumes.find((entry) => entry.id === runtime.activeFlowVolumeId)?.label ??
          null,
        activeMagnetId: runtime.activeMagnetId,
        activeMagnetLabel:
          runtime.level.magnets.find((entry) => entry.id === runtime.activeMagnetId)?.label ?? null,
        activePulseBeaconId: runtime.activePulseBeaconId,
        activePulseBeaconTimerMs: Math.round(runtime.activePulseBeaconTimer * 1000),
        runType: runtime.runType,
        blasting: runtime.surging,
        blastTimerMs: Math.round(runtime.surgeTimer * 1000),
        heldPowerupType: runtime.heldPowerupType,
        heldPowerupLabel: runtime.heldPowerupType ? getPowerupLabel(runtime.heldPowerupType) : null,
        powerupStatus: getRuntimePowerupStatus(runtime),
        activePowerupType: runtime.activePowerupType,
        activePowerupTimerMs: Math.round(runtime.activePowerupTimer * 1000),
        startCountdownMs: Math.round(runtime.startCountdownTimer * 1000),
        startCountdownLabel: getCountdownLabel(mode, runtime.startCountdownTimer) || null,
        launchGateMs: Math.round(runtime.launchGateTimer * 1000),
        launchGateVisible: mode === "playing" && runtime.launchGateTimer > 0,
        routeIntroMs: Math.round(runtime.introTimer * 1000),
        routeIntroVisible:
          mode === "playing" && runtime.introTimer > 0 && runtime.launchGateTimer <= 0,
        message: runtime.message,
        tipsEnabled: gameplaySettings.tipsEnabled,
        ghostEnabled: gameplaySettings.ghostEnabled,
        ghostTimeMs: runtime.ghostReplay?.timeMs ?? null,
        achievementsUnlocked: progress.achievements.length,
        rivalName: rival.name,
        rivalTimeMs: rival.timeMs,
        rivalDeltaMs: rival.deltaMs,
        rivalStatus: rival.status,
        ghostVisible: ghostPlayback !== null,
        ghostPosition:
          ghostPlayback === null
            ? null
            : {
                x: Number(ghostPlayback.position[0].toFixed(2)),
                y: Number(ghostPlayback.position[1].toFixed(2)),
                z: Number(ghostPlayback.position[2].toFixed(2)),
              },
        ghostPowerupType: ghostPlayback?.activePowerupType ?? null,
      },
      audio: audio.getState(),
      settings: {
        hudScale: gameplaySettings.hudScale,
        graphicsQuality: gameplaySettings.graphicsQuality,
        highContrast: gameplaySettings.highContrast,
        reducedMotion: gameplaySettings.reducedMotion,
        musicEnabled: gameplaySettings.musicEnabled,
      },
      performance: {
        enabled: gameplaySettings.performanceEnabled,
        fps: Number(performanceStats.fps.toFixed(1)),
        frameMs: Number(performanceStats.frameMs.toFixed(2)),
        simMs: Number(performanceStats.simMs.toFixed(2)),
        renderMs: Number(performanceStats.renderMs.toFixed(2)),
        latencyEstimateMs: Number(performanceStats.latencyEstimateMs.toFixed(2)),
      },
      skins: {
        equippedSkinId,
        unlockedSkinIds: [...unlockedSkins],
      },
      trails: {
        equippedTrailId,
        unlockedTrailIds: [...getUnlockedTrails()],
      },
      result:
        mode === "results" && lastResult
          ? {
              levelName: lastResult.levelName,
              runType: lastResult.runType,
              timeMs: lastResult.timeMs,
              bestTimeMs: lastResult.bestTimeMs,
              medal: lastResult.medal,
              isNewBest: lastResult.isNewBest,
              unlockedNext: lastResult.unlockedNext,
              ghostSaved: lastResult.ghostSaved,
              rivalName: lastResult.rivalName,
              rivalTimeMs: lastResult.rivalTimeMs,
              rivalDeltaMs: lastResult.rivalDeltaMs,
              rivalStatus: lastResult.rivalStatus,
            }
          : null,
      overlayNotice,
      overlay:
        overlayState === null
          ? null
          : {
              mode: overlayState.mode,
              view: overlayState.view,
              headline: overlayState.headline,
              focusKey: overlayFocus?.key ?? null,
              focusLabel: overlayFocus?.label ?? null,
            },
      menu: overlayState?.mode ?? null,
      forge: (() => {
        if (mode !== "forge" || !forgeSession) return null;
        const fValidation = forgeSession.getValidation();
        return {
          subState: forgeSession.getSubState(),
          flycam: forgeSession.getFlycamPosition(),
          undoDepth: forgeSession.getUndoDepth(),
          redoDepth: forgeSession.getRedoDepth(),
          complexity: forgeSession.getComplexity(),
          dirty: forgeSession.hasUnsavedChanges(),
          openEntryName: forgeSession.getOpenEntryName(),
          validation: {
            schemaValid: fValidation.schemaValid,
            playable: fValidation.playable,
            messages: fValidation.messages,
          },
          library: {
            entryCount: createForgeLibrary().listEntries().length,
          },
          objectCount: forgeSession.getObjectCount(),
          history: forgeSession.getHistory(),
          activeTool: forgeSession.getActiveTool(),
          measure: forgeSession.getMeasure(),
          selectedIds: forgeSession.getSelectedIds(),
          selectedEntries: forgeSession.getSelectedEntries(),
          userPrefabs: forgeSession.getUserPrefabs(),
        };
      })(),
    });
  }

  async function loadLevel(
    levelIndex: number,
    options: { background?: boolean } = {},
  ): Promise<LevelRuntime | null> {
    const background = options.background === true;

    if (disposed) {
      return null;
    }

    cancelRuntimePrewarm();

    if (currentRuntime?.levelIndex === levelIndex) {
      selectedLevelIndex = levelIndex;
      return currentRuntime;
    }

    if (runtimeLoadPromise) {
      if (runtimeLoadIndex === levelIndex) {
        return runtimeLoadPromise;
      }

      await runtimeLoadPromise;

      if (disposed) {
        return null;
      }

      if (currentRuntime?.levelIndex === levelIndex) {
        selectedLevelIndex = levelIndex;
        return currentRuntime;
      }
    }

    selectedLevelIndex = levelIndex;
    runtimeLoadIndex = levelIndex;

    runtimeLoadPromise = (async () => {
      const nextRuntime = await buildRuntime(levelIndex, background);

      if (disposed) {
        disposeRuntime(nextRuntime);
        return null;
      }

      if (background && mode !== "playing" && selectedLevelIndex !== levelIndex) {
        disposeRuntime(nextRuntime);
        return currentRuntime?.levelIndex === levelIndex ? currentRuntime : null;
      }

      if (currentRuntime) {
        disposeRuntime(currentRuntime);
      }

      currentRuntime = nextRuntime;
      if (mode === "playing") {
        mode = "title";
      }
      clearOverlayNotice();
      lastResult = undefined;
      accumulator = 0;
      cameraRig.reset();
      cameraRig.setEnabled(false);
      horizontalVelocity.setScalar(0);
      velocityVector.setScalar(0);
      audio.setScene("menu", nextRuntime.level.chapter);
      updateHud();
      updateOverlay();
      return nextRuntime;
    })();

    try {
      return await runtimeLoadPromise;
    } finally {
      if (runtimeLoadPromise) {
        runtimeLoadPromise = null;
        runtimeLoadIndex = null;
      }
    }
  }

  async function ensureSelectedLevelRuntime(loadingMessage: string) {
    if (currentRuntime?.levelIndex === selectedLevelIndex) {
      return currentRuntime;
    }

    setOverlayNotice("accent", loadingMessage);
    updateOverlay();
    loadingLevel = true;

    try {
      return await loadLevel(selectedLevelIndex);
    } catch (error) {
      clearPendingLaunch();
      throw error;
    } finally {
      loadingLevel = false;
    }
  }

  function resumeRun() {
    if (!currentRuntime) {
      return;
    }

    cancelRuntimePrewarm();
    cancelPhysicsRuntimeWarmup();
    clearPendingLaunch();
    audio.prime();
    audio.setScene("run", currentRuntime.level.chapter);
    if (currentRuntime.startCountdownTimer > 0) {
      audio.trigger("launchStage");
    }
    mode = "playing";
    overlayView = "routes";
    lastResult = undefined;
    clearOverlayNotice();
    cameraRig.setEnabled(true);
    updateHud();
    updateOverlay();
  }

  function openTitleMenu() {
    audio.prime();
    clearPendingLaunch();
    mode = "title";
    overlayView = "main";
    cameraRig.setEnabled(false);
    audio.setScene("menu", currentRuntime?.level.chapter ?? getSelectedLevel().chapter);
    updateHud();
    updateOverlay();
    scheduleSelectedLevelPrewarm();
  }

  function openPauseMenu() {
    audio.prime();
    mode = "pause";
    overlayView = "routes";
    cameraRig.setEnabled(false);
    audio.setScene("menu", currentRuntime?.level.chapter);
    updateHud();
    updateOverlay();
  }

  function handleForgeCanvasClick(event: MouseEvent): void {
    if (mode !== "forge") return;
    const session = forgeSession;
    if (!session) return;

    // Active tool (e.g. measure) intercepts clicks first.
    if (session.handleForgePointerDown(event)) return;

    const isLocked =
      document.pointerLockElement === rendererBundle.renderer.domElement;

    // When placement is armed, the click should place the object regardless
    // of pointer-lock state — otherwise the first click after picking from
    // the palette would be "wasted" acquiring lock and the player sees no
    // object appear. If lock isn't active, also re-acquire it so the player
    // can immediately fly to the next spot.
    if (session.hasArmedPlacement()) {
      session.handleLeftClick({ shiftKey: event.shiftKey });
      if (!isLocked) {
        tryRequestPointerLock();
      }
      return;
    }

    // When a gizmo selection exists, keep the cursor free for dragging
    // handles and treat the click as a selection/deselect.
    if (session.hasActiveSelection()) {
      session.handleLeftClick({ shiftKey: event.shiftKey });
      return;
    }

    // Otherwise the click enters/maintains flycam. If lock isn't active,
    // this click acquires it. If lock is already active, the click is a
    // raycast-select on whatever's under the crosshair.
    if (!isLocked) {
      tryRequestPointerLock();
      return;
    }
    session.handleLeftClick({ shiftKey: event.shiftKey });
  }

  function handleForgeCanvasMouseMove(event: MouseEvent): void {
    if (mode !== "forge") return;
    forgeSession?.handleForgePointerMove(event);
  }

  function tryRequestPointerLock(): void {
    // requestPointerLock returns a Promise that rejects in headless/CI
    // environments (and when the browser denies the request). Swallow the
    // rejection so the click still completes cleanly.
    const result = rendererBundle.renderer.domElement.requestPointerLock() as unknown;
    if (result && typeof (result as Promise<unknown>).then === "function") {
      (result as Promise<unknown>).catch(() => {
        // Pointer lock denied — keep the cursor free. Placement still works.
      });
    }
  }

  function buildForgeRuntimeHooks(): RuntimeForgeHooks {
    return {
      freezeMarble() {
        if (!currentRuntime) return;
        currentRuntime.physics.playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        currentRuntime.physics.playerBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
        forgeSuspendMarble = true;
      },
      thawMarble() {
        forgeSuspendMarble = false;
        // Skip the campaign-style startCountdownTimer when the player drops
        // into forge play — the countdown is what gates drive force and
        // jump/surge/powerup in the main sim loop, so leaving it active
        // would make the marble unresponsive for ~3.5s after every Tab.
        if (currentRuntime) {
          currentRuntime.startCountdownTimer = 0;
          currentRuntime.launchGateTimer = 0;
          currentRuntime.introTimer = 0;
          currentRuntime.countdownCueLabel = "";
        }
      },
      teleportMarbleToSpawn() {
        if (!currentRuntime) return;
        currentRuntime.physics.resetPlayer(currentRuntime.level.start);
      },
      resetRunState() {
        if (!currentRuntime) return;
        const runtime = currentRuntime;
        resetTrapdoors(runtime);
        runtime.collectedPickupIds.clear();
        runtime.collectedPowerupIds.clear();
        runtime.collectedTimeBonusIds.clear();
        runtime.collectedEggIds.clear();
        runtime.boostCooldowns.clear();
        runtime.bumperCooldowns.clear();
        runtime.teleporterCooldowns.clear();
        runtime.activatedCheckpointIds.clear();
        runtime.activeCheckpointId = null;
        runtime.activeCheckpointPosition = runtime.level.checkpoint;
        runtime.activeBumperId = null;
        runtime.activeBumperTimer = 0;
        runtime.activeTeleporterId = null;
        runtime.activeTeleporterTimer = 0;
        runtime.heldPowerupType = null;
        runtime.activePowerupType = null;
        runtime.activePowerupTimer = 0;
        runtime.elapsedSeconds = 0;
        runtime.timerMs = 0;
        runtime.penaltyMs = 0;
        runtime.timeBonusesSavedMs = 0;
        runtime.startCountdownTimer = 0;
        runtime.launchGateTimer = 0;
        runtime.introTimer = 0;
        runtime.countdownCueLabel = "";
        runtime.jumpBufferTimer = 0;
        runtime.groundedGraceTimer = 0;
        runtime.energy = 48;
        runtime.surging = false;
        runtime.surgeTimer = 0;
        runtime.activeFanId = null;
        runtime.activeFlowVolumeId = null;
        runtime.activeMagnetId = null;
        runtime.activePulseBeaconId = null;
        runtime.activePulseBeaconTimer = 0;
        runtime.pulseBeaconCycles.clear();
        runtime.newlyFoundEggIds.clear();
        runtime.newlyUnlockedAchievementIds.clear();
        syncPlayerHandling(runtime);
      },
      snapCameraBehindMarble() {
        // Forge flycam can leave the camera anywhere in the scene. A bare
        // cameraRig.reset() resets the spherical orbit but leaves camera.position
        // wherever flycam left it, producing a visible glide into place during
        // the first few frames of play. Use snapToTarget so the camera hard-
        // teleports behind the marble (aligned with its facing, if any) and
        // update() has nowhere to lerp to on the next frame.
        if (!currentRuntime) {
          cameraRig.reset();
          return;
        }
        const pos = currentRuntime.physics.playerBody.translation();
        const vel = currentRuntime.physics.playerBody.linvel();
        playerPositionVector.set(pos.x, pos.y, pos.z);
        velocityVector.set(vel.x, 0, vel.z); // y-component ignored for chase alignment
        cameraRig.snapToTarget(playerPositionVector, velocityVector);
      },
      setMarbleInputActive(active) {
        // Flip the input layer to "playing" (non-menu) mode so Space/Shift/E
        // route to jump/surge/powerup instead of menu navigation, matching
        // how the normal campaign handles marble input.
        input.setMenuMode(!active);
      },
    };
  }

  function createSerializedLevelFromTemplate(template: "blank" | "arena" | "tower" | "copy-campaign"): SerializedLevelDefinition | null {
    switch (template) {
      case "blank":
        return createBlankTemplate();
      case "arena":
        return createArenaTemplate();
      case "tower":
        return createTowerTemplate();
      case "copy-campaign": {
        const options = listCampaignTemplates();
        if (options.length === 0) return null;
        const labels = options.map((o, i) => `${i + 1}. ${o.name}`).join("\n");
        const choice = window.prompt(`Copy which route?\n${labels}\n\nEnter number:`, "1");
        if (!choice) return null;
        const index = parseInt(choice, 10) - 1;
        if (!Number.isFinite(index) || index < 0 || index >= options.length) return null;
        return createCampaignCopyTemplate(options[index].id);
      }
    }
  }

  function enterForgeMode(): void {
    if (!currentRuntime) return;
    mode = "forge";
    overlayView = "routes";
    clearOverlayNotice();

    // Show the hub — clear any stale world visuals so the background is empty.
    const emptyLevel = deserializeSerializedLevel(createEmptySerializedLevel());
    currentRuntime.visuals.syncLevel(emptyLevel);
    currentRuntime.level = emptyLevel;
    currentRuntime.physics.resetPlayer(emptyLevel.start);

    forgeHub = createForgeHub({
      onStartNew: (template) => {
        const level = createSerializedLevelFromTemplate(template);
        if (!level) return;
        forgeHub?.dispose();
        forgeHub = null;
        startForgeSession(level);
      },
      onOpenEntry: (id) => {
        const entry = createForgeLibrary().loadEntry(id);
        if (!entry) return;
        forgeHub?.dispose();
        forgeHub = null;
        startForgeSession(entry.level, { openEntryId: entry.id, openEntryName: entry.name });
      },
      onPlayEntry: (id) => {
        const entry = createForgeLibrary().loadEntry(id);
        if (!entry) return;
        forgeHub?.dispose();
        forgeHub = null;
        startForgeSession(entry.level, { openEntryId: entry.id, openEntryName: entry.name, immediatePlay: true });
      },
      onDeleteEntry: (id) => {
        createForgeLibrary().deleteEntry(id);
        forgeHub?.refresh();
      },
      onDownloadEntry: (id) => {
        const entry = createForgeLibrary().loadEntry(id);
        if (!entry) return;
        const blob = new Blob([JSON.stringify(entry.level, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `${entry.name.replace(/\s+/g, "-")}.level.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
      },
      onImportFile: async (file) => {
        const text = await file.text();
        try {
          const level = validateSerializedLevelDefinition(JSON.parse(text));
          createForgeLibrary().saveEntry({
            name: file.name.replace(/\.(level\.)?json$/i, ""),
            author: "Imported",
            level,
            thumbnailDataUrl: null,
          });
          forgeHub?.refresh();
        } catch (error) {
          window.alert(`Failed to import: ${(error as Error).message}`);
        }
      },
      onCancel: () => {
        forgeHub?.dispose();
        forgeHub = null;
        fullExitForgeMode();
      },
      onRecoverAutosave: (snapshot) => {
        forgeHub?.dispose();
        forgeHub = null;
        startForgeSession(snapshot.level, {
          openEntryId: snapshot.openEntryId ?? undefined,
          openEntryName: snapshot.openEntryName ?? undefined,
        });
      },
    });
    forgeHub.mount(hudRoot!);
    rendererBundle.renderer.domElement.addEventListener("click", handleForgeCanvasClick);
    rendererBundle.renderer.domElement.addEventListener("mousemove", handleForgeCanvasMouseMove);
    updateOverlay();
    updateHud();
  }

  function startForgeSession(
    level: SerializedLevelDefinition,
    options: { openEntryId?: string; openEntryName?: string; immediatePlay?: boolean; borrowedFromCommunity?: boolean } = {},
  ): void {
    if (!currentRuntime) return;
    const runtimeLevel = deserializeSerializedLevel(level);
    currentRuntime.visuals.syncLevel(runtimeLevel);
    currentRuntime.level = runtimeLevel;
    currentRuntime.physics.resetPlayer(runtimeLevel.start);

    forgeSession = createForgeSession({
      camera: cameraRig.camera,
      scene: currentRuntime.scene,
      renderer: rendererBundle.renderer,
      hudHost: hudRoot!,
      worldVisuals: currentRuntime.visuals,
      level: runtimeLevel,
      serializedLevel: level,
      runtimeHooks: buildForgeRuntimeHooks(),
      openEntryId: options.openEntryId,
      openEntryName: options.openEntryName,
      borrowedFromCommunity: options.borrowedFromCommunity ?? false,
    });

    if (options.immediatePlay) {
      forgeSession.enterPlaySubState();
    }

    updateOverlay();
    updateHud();
  }

  function confirmDiscardIfDirty(): boolean {
    if (forgeSession?.hasUnsavedChanges() && !forgeSession.isBorrowedFromCommunity()) {
      return window.confirm("You have unsaved Forge changes. Leave anyway?");
    }
    return true;
  }

  function exitForgeMode(): void {
    // M key in forge sub-state: if a session is active, return to hub.
    // If just the hub is showing, do a full exit.
    if (!confirmDiscardIfDirty()) return;

    if (forgeSession !== null) {
      const wasBorrowed = forgeSession.isBorrowedFromCommunity();
      if (document.pointerLockElement) document.exitPointerLock();
      forgeSession.dispose();
      forgeSession = null;
      if (wasBorrowed) {
        borrowedCommunityLevelId = null;
        enterCommunityMode();
        return;
      }
      enterForgeMode();
    } else {
      // Hub is showing — fully exit.
      forgeHub?.dispose();
      forgeHub = null;
      fullExitForgeMode();
    }
  }

  function fullExitForgeMode(): void {
    rendererBundle.renderer.domElement.removeEventListener("click", handleForgeCanvasClick);
    rendererBundle.renderer.domElement.removeEventListener("mousemove", handleForgeCanvasMouseMove);
    if (document.pointerLockElement) document.exitPointerLock();
    forgeSession?.dispose();
    forgeSession = null;
    forgeHub?.dispose();
    forgeHub = null;
    mode = "title";
    void loadLevel(selectedLevelIndex).then(() => openTitleMenu());
  }

  async function playCommunityLevel(levelId: string): Promise<void> {
    let entry;
    try {
      entry = await fetchCommunityLevel(levelId);
    } catch (error) {
      window.alert(`Couldn't load this level: ${(error as Error).message}`);
      return;
    }
    if (!entry) {
      window.alert("This level isn't available.");
      return;
    }
    // Best-effort play count increment
    void incrementPlayCount(levelId);

    // Tear down the Community tab and start a Forge session in borrowed mode.
    if (communityTab) {
      communityTab.dispose();
      communityTab = null;
    }
    borrowedCommunityLevelId = levelId;

    startForgeSession(entry.level, {
      openEntryName: entry.name,
      immediatePlay: true,
      borrowedFromCommunity: true,
    });
  }

  async function reportCommunityLevel(levelId: string): Promise<void> {
    if (!getCurrentUser()) {
      showSignInModal("Sign in to report this level.");
      return;
    }
    const reason = window.prompt("Why are you reporting this level? (optional)", "");
    if (reason === null) return; // Cancelled
    try {
      await reportLevel({ levelId, reason: reason.trim() || null });
      window.alert("Thanks, we'll review it.");
    } catch (error) {
      window.alert(`Couldn't report: ${(error as Error).message}`);
    }
  }

  async function saveBorrowedLevelToLibrary(communityLevelId: string): Promise<void> {
    if (!getCurrentUser()) {
      showSignInModal("Sign in to save levels to your library.");
      return;
    }
    try {
      const entry = await fetchCommunityLevel(communityLevelId);
      if (!entry) return;
      const library = createForgeLibrary();
      const author = (window.localStorage.getItem("got-motion-forge-author") ?? "Anonymous").trim();
      library.saveEntry({
        name: `${entry.name} (community)`,
        author,
        level: entry.level,
        thumbnailDataUrl: entry.thumbnailDataUrl,
      });
      window.alert(`Saved "${entry.name}" to your library.`);
    } catch (error) {
      window.alert(`Couldn't save: ${(error as Error).message}`);
    }
  }

  function enterCommunityMode(): void {
    if (communityTab) communityTab.dispose();
    communityTab = createCommunityTab(hudRoot!, {
      onPlayLevel: (id) => { void playCommunityLevel(id); },
      onReportLevel: (id) => { void reportCommunityLevel(id); },
      onSaveToLibrary: (id) => { void saveBorrowedLevelToLibrary(id); },
      onCancel: () => exitCommunityMode(),
    });
    mode = "community";
    cameraRig.setEnabled(false);
  }

  function exitCommunityMode(): void {
    if (communityTab) {
      communityTab.dispose();
      communityTab = null;
    }
    mode = "title";
    openTitleMenu();
  }

  function reloadCheckpoint(runtime: LevelRuntime, reason: string, applyPenalty: boolean) {
    runtime.physics.resetPlayer(runtime.activeCheckpointPosition);
    runtime.energy = Math.max(applyPenalty ? 24 : 42, runtime.energy * (applyPenalty ? 0.55 : 0.82));
    runtime.surging = false;
    runtime.surgeTimer = 0;
    runtime.activePowerupType = null;
    runtime.activePowerupTimer = 0;
    runtime.activeFanId = null;
    runtime.activeFlowVolumeId = null;
    runtime.activeMagnetId = null;
    runtime.activeBumperId = null;
    runtime.activeBumperTimer = 0;
    runtime.activeTeleporterId = null;
    runtime.activeTeleporterTimer = 0;
    runtime.activePulseBeaconId = null;
    runtime.activePulseBeaconTimer = 0;
    runtime.pulseBeaconCycles.clear();
    runtime.teleporterCooldowns.clear();
    resetTrapdoors(runtime);
    syncPlayerHandling(runtime);

    if (applyPenalty) {
      runtime.penaltyMs += 3000;
      setRuntimeMessage(runtime, `${reason} Penalty +3s.`, 2.6);
      audio.trigger("hazard");
      return;
    }

    setRuntimeMessage(runtime, reason, 1.6);
  }

  function activateHeldPowerup(runtime: LevelRuntime) {
    if (!runtime.heldPowerupType) {
      return;
    }

    const powerupType = runtime.heldPowerupType;
    runtime.heldPowerupType = null;

    if (powerupType === "superJump") {
      const currentVelocity = runtime.physics.playerBody.linvel();
      powerupVector.set(currentVelocity.x, 0, currentVelocity.z);

      if (powerupVector.lengthSq() > 0.25) {
        powerupVector.normalize().multiplyScalar(4.2);
      } else {
        powerupVector.set(0, 0, 0);
      }

      runtime.physics.playerBody.setLinvel(
        {
          x: currentVelocity.x + powerupVector.x,
          y: Math.max(currentVelocity.y, 18.8),
          z: currentVelocity.z + powerupVector.z,
        },
        true,
      );
      setRuntimeMessage(runtime, "Super Jump fired. Climb high and spot the next platform early.", 1.9);
      audio.trigger("usePowerup");
      return;
    }

    if (powerupType === "superBounce") {
      const currentVelocity = runtime.physics.playerBody.linvel();
      const downwardSpeed = Math.max(0, -currentVelocity.y);
      resolveMoveDirection(powerupVector, {
        allowVelocityFallback: true,
        minVelocitySq: 0.01,
      });

      if (powerupVector.lengthSq() > 0.001) {
        powerupVector.normalize().multiplyScalar(3.4);
      }

      runtime.physics.playerBody.setLinvel(
        {
          x: currentVelocity.x + powerupVector.x,
          y: Math.max(20.4, 18.2 + downwardSpeed * 0.8),
          z: currentVelocity.z + powerupVector.z,
        },
        true,
      );
      setRuntimeMessage(runtime, "Super Bounce fired. Convert the rebound into height and re-aim on the way up.", 1.9);
      audio.trigger("usePowerup");
      return;
    }

    if (powerupType === "shockwave") {
      const currentVelocity = runtime.physics.playerBody.linvel();
      const currentHorizontalSpeed = Math.hypot(currentVelocity.x, currentVelocity.z);

      resolveMoveDirection(powerupVector, {
        allowVelocityFallback: true,
        allowCameraFallback: true,
        minVelocitySq: 0.01,
      });

      powerupVector.normalize();
      runtime.activePowerupType = powerupType;
      runtime.activePowerupTimer = SHOCKWAVE_BURST_DURATION;
      runtime.physics.playerBody.setLinvel(
        {
          x:
            powerupVector.x *
            Math.max(14.8 * GLOBAL_SPEED_MULTIPLIER, currentHorizontalSpeed + 6.2),
          y: Math.max(currentVelocity.y, 10.8),
          z:
            powerupVector.z *
            Math.max(14.8 * GLOBAL_SPEED_MULTIPLIER, currentHorizontalSpeed + 6.2),
        },
        true,
      );
      setRuntimeMessage(runtime, "Shockwave Burst fired. Ride the blast arc, then reconnect to the route.", 1.8);
      audio.trigger("shockwave");
      return;
    }

    runtime.activePowerupType = powerupType;
    syncPlayerHandling(runtime);

    if (powerupType === "shockAbsorber") {
      runtime.activePowerupTimer = SHOCK_ABSORBER_DURATION;
      setRuntimeMessage(runtime, "Shock Absorber engaged. Heavy drops are safer for a short window.", 1.9);
      audio.trigger("usePowerup");
      return;
    }

    if (powerupType === "gravityModifier") {
      runtime.activePowerupTimer = GRAVITY_MODIFIER_DURATION;
      setRuntimeMessage(runtime, "Gravity Modifier engaged. Stay patient and reshape the route in the air.", 1.9);
      audio.trigger("usePowerup");
      return;
    }

    if (powerupType === "superSpeed") {
      runtime.activePowerupTimer = 4.2;
      const currentVelocity = runtime.physics.playerBody.linvel();
      const currentHorizontalSpeed = Math.hypot(currentVelocity.x, currentVelocity.z);

      if (
        resolveMoveDirection(powerupVector, {
          allowVelocityFallback: true,
          minVelocitySq: 0.14,
        })
      ) {
        const launchSpeed = Math.max(15.5 * GLOBAL_SPEED_MULTIPLIER, currentHorizontalSpeed + 5.8);

        runtime.physics.playerBody.setLinvel(
          {
            x: powerupVector.x * launchSpeed,
            y: currentVelocity.y,
            z: powerupVector.z * launchSpeed,
          },
          true,
        );
      }

      setRuntimeMessage(runtime, "Super Speed engaged. Keep the marble pointed and let the route compress.", 1.9);
      audio.trigger("usePowerup");
      return;
    }

    if (powerupType === "megaMarble") {
      runtime.activePowerupTimer = 6.2;
      const currentVelocity = runtime.physics.playerBody.linvel();
      powerupVector.set(currentVelocity.x, 0, currentVelocity.z);

      if (powerupVector.lengthSq() > 0.16) {
        powerupVector.normalize().multiplyScalar(Math.max(11.5, powerupVector.length()));
        runtime.physics.playerBody.setLinvel(
          {
            x: powerupVector.x,
            y: Math.min(currentVelocity.y, 3.6),
            z: powerupVector.z,
          },
          true,
        );
      }

      syncPlayerHandling(runtime);
      setRuntimeMessage(runtime, "Mega Marble engaged. Heavier line, wider turns, and stronger momentum.", 2);
      audio.trigger("usePowerup");
      return;
    }

    runtime.activePowerupTimer = 4.6;
    syncPlayerHandling(runtime);
    setRuntimeMessage(runtime, "Gyrocopter online. Glide the line and steer the drop.", 1.9);
    audio.trigger("usePowerup");
  }

  function completeRun(runtime: LevelRuntime) {
    clearOverlayNotice();
    const finalTime = runtime.timerMs + runtime.penaltyMs;
    const finishSplit = buildFinishSplit(runtime, finalTime);
    const resultSplits = runtime.checkpointSplits.map((split) => ({ ...split }));

    if (finishSplit) {
      resultSplits.push(finishSplit);
    }

    const medal = getMedalForTime(runtime.level.medalTimes, finalTime);
    const previousBestTimeMs = getBestTime(progress, runtime.level.id);
    const unlockedSkinsBeforeRun = getUnlockedSkins();
    const nextTarget = getNextMedalTarget(runtime.level, finalTime);
    const nextLevelName =
      runtime.levelIndex + 1 < campaignLevels.length
        ? campaignLevels[runtime.levelIndex + 1].name
        : null;

    if (runtime.runType === "practice") {
      const rival = getRivalState(runtime.level, finalTime);
      lastResult = {
        runType: runtime.runType,
        levelName: runtime.level.name,
        timeMs: finalTime,
        bestTimeMs: previousBestTimeMs ?? finalTime,
        medal,
        isNewBest: false,
        unlockedNext: false,
        nextLevelName,
        savedToCampaign: false,
        previousBestTimeMs,
        deltaToPreviousBestMs: previousBestTimeMs === null ? null : finalTime - previousBestTimeMs,
        penaltyMs: runtime.penaltyMs,
        timeBonusesSavedMs: runtime.timeBonusesSavedMs,
        pickupsCollected: runtime.collectedPickupIds.size,
        pickupsTotal: runtime.level.pickups.length,
        nextTargetMedal: nextTarget?.medal ?? null,
        nextTargetTimeMs: nextTarget?.timeMs ?? null,
        nextTargetDeltaMs: nextTarget ? finalTime - nextTarget.timeMs : null,
        ghostSaved: false,
        newlyUnlockedSkinNames: [],
        newlyUnlockedAchievementNames: [],
        newlyUnlockedChapterNames: [],
        newlyFoundEggLabels: [],
        eggsFoundOnRoute: runtime.level.eggs.filter((egg) => progress.foundEggIds.includes(egg.id)).length,
        eggsTotalOnRoute: runtime.level.eggs.length,
        rivalName: rival.name,
        rivalTimeMs: rival.timeMs,
        rivalDeltaMs: finalTime - rival.timeMs,
        rivalStatus:
          finalTime < rival.timeMs
            ? "ahead"
            : finalTime > rival.timeMs
              ? "behind"
              : "tied",
        splits: resultSplits,
      };
    } else {
      const record = recordLevelResult(progress, campaignLevels, runtime.levelIndex, finalTime, {
        medal,
        penaltyMs: runtime.penaltyMs,
      });
      const rival = getRivalState(runtime.level, record.bestTimeMs);
      const ghostSaved = record.isNewBest && runtime.ghostRecording.length > 1;
      const unlockedSkinsAfterRun = getUnlockedSkins();
      const newlyUnlockedSkinNames = [...unlockedSkinsAfterRun]
        .filter((skinId) => !unlockedSkinsBeforeRun.has(skinId))
        .map((skinId) => getSphereSkinById(skinId)?.name ?? null)
        .filter((name): name is string => name !== null);
      const newlyUnlockedAchievementNames = [
        ...runtime.newlyUnlockedAchievementIds,
        ...record.newlyUnlockedAchievementIds
          .map((achievementId) => getAchievementDefinition(achievementId)?.name ?? null)
          .filter((name): name is string => name !== null),
      ].filter((name, index, array) => array.indexOf(name) === index);

      if (ghostSaved) {
        const ghostRecord: GhostRunRecord = {
          levelId: runtime.level.id,
          timeMs: finalTime,
          samples: runtime.ghostRecording.map((sample) => ({ ...sample })),
          recordedAt: new Date().toISOString(),
        };
        setGhostRun(ghostStore, ghostRecord);
        runtime.ghostReplay = ghostRecord;
      }

      lastResult = {
        runType: runtime.runType,
        levelName: runtime.level.name,
        timeMs: finalTime,
        bestTimeMs: record.bestTimeMs,
        medal,
        isNewBest: record.isNewBest,
        unlockedNext: record.unlockedNext,
        nextLevelName,
        savedToCampaign: true,
        previousBestTimeMs,
        deltaToPreviousBestMs: previousBestTimeMs === null ? null : finalTime - previousBestTimeMs,
        penaltyMs: runtime.penaltyMs,
        timeBonusesSavedMs: runtime.timeBonusesSavedMs,
        pickupsCollected: runtime.collectedPickupIds.size,
        pickupsTotal: runtime.level.pickups.length,
        nextTargetMedal: nextTarget?.medal ?? null,
        nextTargetTimeMs: nextTarget?.timeMs ?? null,
        nextTargetDeltaMs: nextTarget ? finalTime - nextTarget.timeMs : null,
        ghostSaved,
        newlyUnlockedSkinNames,
        newlyUnlockedAchievementNames,
        newlyUnlockedChapterNames: record.newlyUnlockedChapters,
        newlyFoundEggLabels: [...runtime.newlyFoundEggIds],
        eggsFoundOnRoute: runtime.level.eggs.filter((egg) => progress.foundEggIds.includes(egg.id)).length,
        eggsTotalOnRoute: runtime.level.eggs.length,
        rivalName: rival.name,
        rivalTimeMs: rival.timeMs,
        rivalDeltaMs: rival.deltaMs,
        rivalStatus: rival.status,
        splits: resultSplits,
      };
    }

    mode = "results";
    overlayView = "routes";
    refreshRuntimeHudContext(runtime);
    cameraRig.setEnabled(false);
    audio.trigger("goalEntry");
    audio.setScene("results", runtime.level.chapter);
    audio.trigger(getFinishAudioEvent(medal));
    updateOverlay();
    updateHud();
  }

  function debugCompleteRun(
    runtime: LevelRuntime,
    timeMs?: number,
    options?: { penaltyMs?: number; collectTimeBonuses?: boolean },
  ) {
    runtime.collectedPickupIds.clear();
    runtime.level.pickups.forEach((pickup) => {
      runtime.collectedPickupIds.add(pickup.id);
    });

    if (options?.collectTimeBonuses) {
      runtime.collectedTimeBonusIds.clear();
      runtime.level.timeBonuses.forEach((timeBonus) => {
        runtime.collectedTimeBonusIds.add(timeBonus.id);
      });
      runtime.timeBonusesSavedMs = runtime.level.timeBonuses.reduce(
        (sum, timeBonus) => sum + timeBonus.amountMs,
        0,
      );
    }

    runtime.startCountdownTimer = 0;
    runtime.messageTimer = 0;
    runtime.timerMs = Math.max(0, timeMs ?? Math.max(runtime.timerMs, 1000));
    runtime.penaltyMs = Math.max(0, options?.penaltyMs ?? runtime.penaltyMs);
    recordGhostSample(runtime, true);
    completeRun(runtime);
  }

  function handleSkinSelection(skinId: string) {
    const selectedSkin = getSphereSkinById(skinId);

    if (!selectedSkin) {
      return;
    }

    triggerMenuConfirmSound();
    selectedSkinId = selectedSkin.id;

    const unlockedSkins = getUnlockedSkins();

    if (!unlockedSkins.has(selectedSkin.id)) {
      setOverlayNotice("accent", `${selectedSkin.name} locked. ${selectedSkin.unlockLabel}.`);
      updateOverlay();
      return;
    }

    if (equippedSkinId === selectedSkin.id) {
      clearOverlayNotice();
      updateOverlay();
      return;
    }

    equippedSkinId = selectedSkin.id;
    saveEquippedSkinId(equippedSkinId);
    clearOverlayNotice();

    if (currentRuntime) {
      currentRuntime.visuals.setPlayerSkin(selectedSkin.palette);
      setRuntimeMessage(currentRuntime, `${selectedSkin.name} equipped.`, 1.4);
    }

    updateOverlay();
    updateHud();
  }

  function handleTrailSelection(trailId: string) {
    const selectedTrail = getTrailEffectById(trailId);

    if (!selectedTrail) {
      return;
    }

    triggerMenuConfirmSound();
    selectedTrailId = selectedTrail.id;

    const unlockedTrails = getUnlockedTrails();

    if (!unlockedTrails.has(selectedTrail.id)) {
      setOverlayNotice("accent", `${selectedTrail.name} locked. ${selectedTrail.unlockLabel}.`);
      updateOverlay();
      return;
    }

    if (equippedTrailId === selectedTrail.id) {
      clearOverlayNotice();
      updateOverlay();
      return;
    }

    equippedTrailId = selectedTrail.id;
    saveEquippedTrailId(equippedTrailId);
    clearOverlayNotice();

    if (currentRuntime) {
      currentRuntime.visuals.setPlayerTrail(selectedTrail.visual);
      setRuntimeMessage(currentRuntime, `${selectedTrail.name} equipped.`, 1.4);
    }

    updateOverlay();
    updateHud();
  }

  async function handleOverlayAction(
    action: OverlayActionId,
  ) {
    if (loadingLevel) {
      return;
    }

    clearOverlayNotice();
    if (action === "back" || action === "menu") {
      triggerMenuBackSound();
    } else {
      triggerMenuConfirmSound();
    }

    async function switchCampaignChapter(chapter: CampaignChapter) {
      const nextIndex = campaignLevels.findIndex((level) => level.chapter === chapter);

      if (nextIndex === -1) {
        return;
      }

      overlayView = "routes";

      if (nextIndex !== selectedLevelIndex) {
        if (mode === "pause" || mode === "results") {
          mode = "title";
          lastResult = undefined;
        }

        clearOverlayNotice();
        selectedLevelIndex = nextIndex;
        audio.setScene("menu", campaignLevels[nextIndex].chapter);
      }

      updateOverlay();
      updateHud();
      scheduleSelectedLevelPrewarm();
    }

    if (action === "main") {
      overlayView = "main";
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "routes") {
      overlayView = "routes";
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "multiplayer") {
      overlayView = "multiplayer";
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "competition") {
      overlayView = "competition";
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "settings") {
      overlayView = "settings";
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "skins") {
      overlayView = "skins";
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "accolades") {
      overlayView = "accolades";
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "forge") {
      enterForgeMode();
      return;
    }

    if (action === "community") {
      enterCommunityMode();
      return;
    }

    if (action === "chapterBeginner") {
      await switchCampaignChapter("Beginner");
      return;
    }

    if (action === "chapterIntermediate") {
      await switchCampaignChapter("Intermediate");
      return;
    }

    if (action === "chapterAdvanced") {
      await switchCampaignChapter("Advanced");
      return;
    }

    if (action === "toggleTips") {
      gameplaySettings.tipsEnabled = !gameplaySettings.tipsEnabled;
      saveGameplaySettings(gameplaySettings);
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "toggleAudio") {
      gameplaySettings.audioEnabled = !gameplaySettings.audioEnabled;
      saveGameplaySettings(gameplaySettings);
      audio.setEnabled(gameplaySettings.audioEnabled);
      if (gameplaySettings.audioEnabled) {
        audio.prime();
        triggerMenuConfirmSound();
      }
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "toggleMusic") {
      gameplaySettings.musicEnabled = !gameplaySettings.musicEnabled;
      saveGameplaySettings(gameplaySettings);
      audio.setMusicEnabled(gameplaySettings.musicEnabled);
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "toggleGhost") {
      gameplaySettings.ghostEnabled = !gameplaySettings.ghostEnabled;
      saveGameplaySettings(gameplaySettings);
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "toggleHaptics") {
      gameplaySettings.hapticsEnabled = !gameplaySettings.hapticsEnabled;
      saveGameplaySettings(gameplaySettings);
      haptics.setEnabled(gameplaySettings.hapticsEnabled);
      // On-enable confirmation pulse so the user knows it worked.
      if (gameplaySettings.hapticsEnabled) {
        haptics.trigger("checkpoint");
      }
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "togglePerformance") {
      gameplaySettings.performanceEnabled = !gameplaySettings.performanceEnabled;
      saveGameplaySettings(gameplaySettings);
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "cycleGraphicsQuality") {
      cycleGraphicsQuality();
      saveGameplaySettings(gameplaySettings);
      applyGraphicsSettings();
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "cycleHudScale") {
      cycleHudScale();
      saveGameplaySettings(gameplaySettings);
      applyPresentationSettings();
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "toggleContrast") {
      gameplaySettings.highContrast = !gameplaySettings.highContrast;
      saveGameplaySettings(gameplaySettings);
      applyPresentationSettings();
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "toggleMotion") {
      gameplaySettings.reducedMotion = !gameplaySettings.reducedMotion;
      saveGameplaySettings(gameplaySettings);
      applyPresentationSettings();
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "back") {
      overlayView = mode === "title" ? "main" : "routes";
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "quit") {
      overlayView = "main";
      setOverlayNotice(
        "accent",
        "Browser builds cannot close themselves reliably. Close the tab or window when you are done.",
      );
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "shareGhost") {
      const runtime = await ensureSelectedLevelRuntime("Loading ghost bay.");

      if (!runtime) {
        return;
      }

      if (!runtime.ghostReplay) {
        setOverlayNotice("danger", "No ghost is loaded for this route yet.");
        updateOverlay();
        return;
      }

      const code = exportGhostRunCode(runtime.ghostReplay);

      try {
        if (window.isSecureContext && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(code);
          setOverlayNotice(
            "success",
            `${runtime.level.name} ghost copied to the clipboard.`,
          );
        } else {
          window.prompt("Copy this ghost code", code);
          setOverlayNotice(
            "accent",
            `${runtime.level.name} ghost code opened for manual copy.`,
          );
        }
      } catch {
        window.prompt("Copy this ghost code", code);
        setOverlayNotice(
          "accent",
          `${runtime.level.name} ghost code opened for manual copy.`,
        );
      }

      updateOverlay();
      return;
    }

    if (action === "importGhost") {
      const runtime = await ensureSelectedLevelRuntime("Loading ghost bay.");

      if (!runtime) {
        return;
      }

      const code = window.prompt(
        `Paste a ghost code for ${runtime.level.name}`,
      );

      if (!code) {
        return;
      }

      const importedGhost = importGhostRunCode(code, runtime.level.id);

      if (!importedGhost) {
        setOverlayNotice(
          "danger",
          `That ghost code is invalid or belongs to a different route than ${runtime.level.name}.`,
        );
        updateOverlay();
        return;
      }

      setGhostRun(ghostStore, importedGhost);
      runtime.ghostReplay = importedGhost;
      setRuntimeMessage(
        runtime,
        `Imported ghost loaded at ${formatTime(importedGhost.timeMs)}.`,
        2,
      );
      setOverlayNotice(
        "success",
        `${runtime.level.name} ghost imported. Race it on the next launch.`,
      );
      updateOverlay();
      updateHud();
      return;
    }

    if (action === "menu") {
      openTitleMenu();
      return;
    }

    if (action === "resume") {
      if (!currentRuntime) {
        return;
      }
      resumeRun();
      return;
    }

    if (action === "restart") {
      if (!currentRuntime) {
        return;
      }
      resetRun(currentRuntime);
      resumeRun();
      return;
    }

    if (action === "checkpoint") {
      if (!currentRuntime) {
        return;
      }
      reloadCheckpoint(
        currentRuntime,
        currentRuntime.activeCheckpointId ? "Checkpoint reloaded." : "Start reloaded.",
        false,
      );
      resumeRun();
      return;
    }

    if (action === "next") {
      const launchStartedAt = performance.now();
      setPendingLaunch(currentRuntime?.runType ?? "campaign", "next");
      const nextIndex = Math.min(campaignLevels.length - 1, selectedLevelIndex + 1);
      if (nextIndex !== selectedLevelIndex && isLevelUnlocked(campaignLevels, progress, nextIndex)) {
        loadingLevel = true;

        try {
          await loadLevel(nextIndex);
        } finally {
          loadingLevel = false;
        }
      }
      if (currentRuntime) {
        resetRun(currentRuntime);
      }
      resumeRun();
      if (currentRuntime) {
        recordLaunchBreakdown(currentRuntime, currentRuntime.runType, launchStartedAt);
      } else {
        clearPendingLaunch();
      }
      return;
    }

    if (action === "practice") {
      if (!isLevelUnlocked(campaignLevels, progress, selectedLevelIndex)) {
        showRouteLockNotice(selectedLevelIndex);
        updateOverlay();
        updateHud();
        return;
      }

      const launchStartedAt = performance.now();
      setPendingLaunch("practice", "practice");
      const runtime = await ensureSelectedLevelRuntime("Loading practice route.");

      if (!runtime) {
        clearPendingLaunch();
        return;
      }

      resetRun(runtime, "practice");
      resumeRun();
      recordLaunchBreakdown(runtime, "practice", launchStartedAt);
      return;
    }

    if (action === "start") {
      if (!isLevelUnlocked(campaignLevels, progress, selectedLevelIndex)) {
        showRouteLockNotice(selectedLevelIndex);
        updateOverlay();
        updateHud();
        return;
      }

      const launchStartedAt = performance.now();
      setPendingLaunch("campaign", "start");
      const runtime = await ensureSelectedLevelRuntime("Loading route deck.");

      if (!runtime) {
        clearPendingLaunch();
        return;
      }

      resetRun(runtime, "campaign");
      resumeRun();
      recordLaunchBreakdown(runtime, "campaign", launchStartedAt);
    }
  }

  async function handleLevelSelection(index: number) {
    if (loadingLevel || index < 0 || index >= campaignLevels.length) {
      return;
    }

    const levelUnlocked = isLevelUnlocked(campaignLevels, progress, index);

    if (index === selectedLevelIndex) {
      if (!levelUnlocked) {
        triggerMenuConfirmSound();
        showRouteLockNotice(index, "inspect");
        updateOverlay();
        updateHud();
        return;
      }

      if (mode === "results") {
        triggerMenuConfirmSound();
        mode = "title";
        clearOverlayNotice();
        lastResult = undefined;
        updateOverlay();
      } else if (mode === "title" && overlayView === "routes") {
        void handleOverlayAction("start");
      }
      return;
    }

    triggerMenuConfirmSound();
    if (mode === "pause" || mode === "results") {
      mode = "title";
      clearOverlayNotice();
      lastResult = undefined;
    }

    selectedLevelIndex = index;
    audio.setScene("menu", campaignLevels[index].chapter);
    updateOverlay();
    updateHud();
    scheduleSelectedLevelPrewarm();

    if (!levelUnlocked) {
      showRouteLockNotice(index, "inspect");
      updateOverlay();
      updateHud();
    }
  }

  function softReset(runtime: LevelRuntime, reason: string, penalty = 3000) {
    if (runtime.runType === "practice") {
      reloadCheckpoint(runtime, `${reason} Practice reload.`, false);
      return;
    }

    runtime.physics.resetPlayer(runtime.activeCheckpointPosition);
    runtime.energy = Math.max(24, runtime.energy * 0.55);
    runtime.surging = false;
    runtime.surgeTimer = 0;
    runtime.activeFanId = null;
    runtime.activeFlowVolumeId = null;
    runtime.activeMagnetId = null;
    runtime.activeBumperId = null;
    runtime.activeBumperTimer = 0;
    runtime.activeTeleporterId = null;
    runtime.activeTeleporterTimer = 0;
    runtime.activePulseBeaconId = null;
    runtime.activePulseBeaconTimer = 0;
    runtime.pulseBeaconCycles.clear();
    runtime.teleporterCooldowns.clear();
    resetTrapdoors(runtime);
    syncPlayerHandling(runtime);
    runtime.penaltyMs += penalty;
    setRuntimeMessage(runtime, `${reason} Penalty +${(penalty / 1000).toFixed(0)}s.`, 2.6);
    audio.trigger("hazard");
  }

  function processFrameInputs(runtime: LevelRuntime) {
    const cameraAxes = input.getCameraAxes();

    if (mode === "playing" && (cameraAxes.x !== 0 || cameraAxes.y !== 0)) {
      cameraRig.applyLookInput(cameraAxes.x, cameraAxes.y, FIXED_STEP);
    }

    if (mode === "playing" && input.consumeCameraReset()) {
      if (horizontalVelocity.lengthSq() > 0.08) {
        cameraResetDirection.copy(horizontalVelocity).normalize();
      } else if (playerDirection.lengthSq() > 0.001) {
        cameraResetDirection.copy(playerDirection);
      } else {
        cameraResetDirection.set(0, 0, 1);
      }

      cameraRig.snapBehind(cameraResetDirection);
      setRuntimeMessage(runtime, "Camera reset behind the marble.", 1.2);
    }

    if (input.consumePerformanceToggle()) {
      gameplaySettings.performanceEnabled = !gameplaySettings.performanceEnabled;
      saveGameplaySettings(gameplaySettings);
      updateOverlay();
      updateHud();
    }

    if (mode !== "playing") {
      const navigate = input.consumeMenuNavigate();

      if (navigate) {
        const focusBefore = overlay.getFocusState().key;
        overlay.moveFocus(navigate);
        const focusAfter = overlay.getFocusState().key;

        if (focusAfter && focusAfter !== focusBefore) {
          triggerMenuMoveSound();
        }
      }

      if (input.consumeMenuConfirm()) {
        overlay.activateFocused();
        return;
      }
    }

    if (input.consumeMenu()) {
      if (mode === "playing") {
        openPauseMenu();
      } else if (mode === "title") {
        if (overlayView !== "main") {
          triggerMenuBackSound();
          overlayView = "main";
          clearOverlayNotice();
          updateOverlay();
          updateHud();
        }
      } else if (mode === "pause") {
        triggerMenuBackSound();
        resumeRun();
      } else if (mode === "results") {
        triggerMenuBackSound();
        openTitleMenu();
      } else if (mode === "forge") {
        triggerMenuBackSound();
        exitForgeMode();
      } else if (mode === "community") {
        triggerMenuBackSound();
        exitCommunityMode();
      }
    }

    if (mode === "playing" && input.consumeRestart()) {
      resetRun(runtime);
    }
  }

  function activateCheckpoint(runtime: LevelRuntime, checkpointId: string) {
    const checkpoint = runtime.level.checkpoints.find((entry) => entry.id === checkpointId);

    if (!checkpoint) {
      return;
    }

    const split = buildCheckpointSplit(
      runtime,
      checkpoint,
      Math.round(runtime.timerMs + runtime.penaltyMs),
    );

    runtime.activatedCheckpointIds.add(checkpoint.id);
    runtime.checkpointSplits.push(split);
    runtime.activeCheckpointId = checkpoint.id;
    runtime.activeCheckpointPosition = checkpoint.respawnPosition ?? checkpoint.position;
    runtime.energy = clamp(runtime.energy + 12, 0, 100);
    setRuntimeMessage(
      runtime,
      split.deltaToTargetMs === null
        ? `${checkpoint.label} locked. Split ${formatTime(split.cumulativeTimeMs)}. Sector ${formatTime(split.segmentTimeMs)}.`
        : `${checkpoint.label} locked. Split ${formatTime(split.cumulativeTimeMs)}. Ghost ${formatSignedTimeDelta(split.deltaToTargetMs)}.`,
      2.1,
    );
    audio.trigger("checkpoint");
  }

  function playerWithinCheckpoint(runtime: LevelRuntime, checkpointId: string) {
    const checkpoint = runtime.level.checkpoints.find((entry) => entry.id === checkpointId);

    if (!checkpoint) {
      return false;
    }

    const playerPosition = runtime.physics.playerBody.translation();
    const dx = playerPosition.x - checkpoint.position[0];
    const dy = playerPosition.y - checkpoint.position[1];
    const dz = playerPosition.z - checkpoint.position[2];
    const reach = checkpoint.radius + runtime.level.playerRadius * 0.45;

    return dx * dx + dy * dy + dz * dz <= reach * reach;
  }

  function stepSimulation(runtime: LevelRuntime) {
    if (runtime.runType === "practice" && input.consumeCheckpointReset()) {
      reloadCheckpoint(
        runtime,
        runtime.activeCheckpointId ? "Checkpoint reloaded." : "Start reloaded.",
        false,
      );
    }

    runtime.elapsedSeconds += FIXED_STEP;

    if (runtime.messageTimer > 0) {
      runtime.messageTimer = Math.max(0, runtime.messageTimer - FIXED_STEP);
    }

    if (runtime.activeBumperTimer > 0) {
      runtime.activeBumperTimer = Math.max(0, runtime.activeBumperTimer - FIXED_STEP);

      if (runtime.activeBumperTimer <= 0) {
        runtime.activeBumperId = null;
      }
    }

    if (runtime.activeTeleporterTimer > 0) {
      runtime.activeTeleporterTimer = Math.max(0, runtime.activeTeleporterTimer - FIXED_STEP);

      if (runtime.activeTeleporterTimer <= 0) {
        runtime.activeTeleporterId = null;
      }
    }

    if (runtime.activePulseBeaconTimer > 0) {
      runtime.activePulseBeaconTimer = Math.max(0, runtime.activePulseBeaconTimer - FIXED_STEP);

      if (runtime.activePulseBeaconTimer <= 0) {
        runtime.activePulseBeaconId = null;
      }
    }

    if (runtime.trapdoorStates.size > 0) {
      const trapdoorsToOpen: TrapdoorConfig[] = [];
      const trapdoorsToClose: string[] = [];
      const playerPosition = runtime.physics.playerBody.translation();

      runtime.trapdoorStates.forEach((state, trapdoorId) => {
        state.timer = Math.max(0, state.timer - FIXED_STEP);

        if (state.timer > 0) {
          return;
        }

        const trapdoor = runtime.level.trapdoors.find((entry) => entry.id === trapdoorId);

        if (!trapdoor) {
          trapdoorsToClose.push(trapdoorId);
          return;
        }

        if (state.phase === "arming") {
          trapdoorsToOpen.push(trapdoor);
          return;
        }

        if (playerBlockingTrapdoor(runtime, trapdoor, playerPosition)) {
          state.timer = 0.18;
          return;
        }

        trapdoorsToClose.push(trapdoor.id);
      });

      trapdoorsToOpen.forEach((trapdoor) => {
        setTrapdoorState(runtime, trapdoor.id, "open", trapdoor.openDuration);
        setRuntimeMessage(runtime, `${trapdoor.label} dropped. Rebuild the route off the gap.`, 1.6);
        audio.trigger("trapdoor");
      });

      trapdoorsToClose.forEach((trapdoorId) => {
        setTrapdoorState(runtime, trapdoorId, null);
      });
    }

    const countdownActive = runtime.startCountdownTimer > 0;
    runtime.launchGateTimer = Math.max(0, runtime.launchGateTimer - FIXED_STEP);
    runtime.introTimer = Math.max(0, runtime.introTimer - FIXED_STEP);
    runtime.goalWarningTimer = Math.max(0, runtime.goalWarningTimer - FIXED_STEP);

    if (countdownActive) {
      runtime.startCountdownTimer = Math.max(0, runtime.startCountdownTimer - FIXED_STEP);
      const countdownLabel = getCountdownLabel(mode, runtime.startCountdownTimer);

      if (countdownLabel && countdownLabel !== runtime.countdownCueLabel) {
        runtime.countdownCueLabel = countdownLabel;
        audio.trigger(
          countdownLabel === "GO"
            ? "countdownGo"
            : countdownLabel === "1"
              ? "countdownFinal"
              : countdownLabel === "2"
                ? "countdownPulse"
                : "countdownTick",
        );
      }

      input.consumeJump();
      input.consumeSurge();
      input.consumePowerup();
      runtime.jumpBufferTimer = 0;

      if (runtime.startCountdownTimer <= 0) {
        runtime.countdownCueLabel = "";
        setRuntimeMessage(
          runtime,
          runtime.runType === "practice"
            ? "Practice run live. Lock the first checkpoint and build the route."
            : "Clock live. Convert the drop into speed and keep the route clean.",
          1.35,
        );
      }
    } else {
      runtime.timerMs += FIXED_STEP * 1000;
      runtime.jumpBufferTimer = Math.max(0, runtime.jumpBufferTimer - FIXED_STEP);
    }

    if (forgeSuspendMarble) {
      // Marble is suspended in forge build sub-state: keep it stationary and step physics
      // without applying any input forces.
      runtime.physics.playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      runtime.physics.playerBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      runtime.physics.step(runtime.elapsedSeconds);
      return;
    }

    const moveAxes = input.getMoveAxes();
    const grounded = runtime.physics.isPlayerGrounded();
    runtime.groundedGraceTimer = grounded
      ? GROUNDED_GRACE_DURATION
      : Math.max(0, runtime.groundedGraceTimer - FIXED_STEP);
    const rawVelocity = runtime.physics.playerBody.linvel();
    velocityVector.set(rawVelocity.x, rawVelocity.y, rawVelocity.z);
    horizontalVelocity.set(rawVelocity.x, 0, rawVelocity.z);

    const moveX = moveAxes.x;
    const moveY = moveAxes.y;

    if (moveX !== 0 || moveY !== 0) {
      const yaw = cameraRig.getYaw();

      cameraForward.set(-Math.sin(yaw), 0, Math.cos(yaw));
      cameraRight.set(cameraForward.z, 0, -cameraForward.x);
      playerDirection
        .copy(cameraForward)
        .multiplyScalar(moveY)
        .addScaledVector(cameraRight, moveX);
      playerDirection.normalize();
    } else {
      playerDirection.set(0, 0, 0);
    }

    if (!countdownActive && input.consumePowerup()) {
      activateHeldPowerup(runtime);
    }

    if (!countdownActive && input.consumeSurge() && runtime.energy >= 24 && !runtime.surging) {
      const groundedLaunch = grounded || runtime.groundedGraceTimer > 0;
      runtime.surging = true;
      runtime.surgeTimer = BLAST_CARRY_DURATION;
      runtime.energy = Math.max(0, runtime.energy - 24);
      applyBlastBurst(runtime, groundedLaunch);
      setRuntimeMessage(
        runtime,
        groundedLaunch
          ? "Blast fired. Use the launch to build the next platform instead of holding a long boost."
          : "Air blast fired. Correct the line in the air, then settle the landing clean.",
        1.65,
      );
      audio.trigger("surge");
    }

    if (runtime.surging) {
      runtime.surgeTimer = Math.max(0, runtime.surgeTimer - FIXED_STEP);

      if (runtime.surgeTimer <= 0) {
        runtime.surging = false;
      }
    }

    runtime.energy = clamp(runtime.energy + (runtime.surging ? 2.8 : 7.2) * FIXED_STEP, 0, 100);

    if (runtime.activePowerupType === "gyrocopter") {
      runtime.activePowerupTimer = Math.max(0, runtime.activePowerupTimer - FIXED_STEP);

      const currentVelocity = runtime.physics.playerBody.linvel();
      runtime.physics.playerBody.applyImpulse({ x: 0, y: 15 * FIXED_STEP, z: 0 }, true);

      if (currentVelocity.y < -5.4) {
        runtime.physics.playerBody.setLinvel(
          {
            x: currentVelocity.x,
            y: -5.4,
            z: currentVelocity.z,
          },
          true,
        );
      }

      if (playerDirection.lengthSq() > 0) {
        driveVector
          .copy(playerDirection)
          .multiplyScalar(18 * GLOBAL_SPEED_MULTIPLIER * FIXED_STEP);
        runtime.physics.playerBody.applyImpulse(vectorLikeToObject(driveVector), true);
      }

      if (runtime.activePowerupTimer <= 0) {
        runtime.activePowerupType = null;
        syncPlayerHandling(runtime);
        setRuntimeMessage(runtime, "Gyrocopter spent. Reconnect to the deck and keep the route alive.", 1.7);
      }
    }

    if (runtime.activePowerupType === "superSpeed") {
      runtime.activePowerupTimer = Math.max(0, runtime.activePowerupTimer - FIXED_STEP);

      const currentVelocity = runtime.physics.playerBody.linvel();
      const currentHorizontalSpeed = Math.hypot(currentVelocity.x, currentVelocity.z);

      if (playerDirection.lengthSq() > 0.04) {
        powerupVector.copy(playerDirection).normalize();
        driveVector
          .copy(powerupVector)
          .multiplyScalar(34 * GLOBAL_SPEED_MULTIPLIER * FIXED_STEP);
        runtime.physics.playerBody.applyImpulse(vectorLikeToObject(driveVector), true);

        if (currentHorizontalSpeed < 18 * GLOBAL_SPEED_MULTIPLIER) {
          runtime.physics.playerBody.setLinvel(
            {
              x: powerupVector.x * 18 * GLOBAL_SPEED_MULTIPLIER,
              y: currentVelocity.y,
              z: powerupVector.z * 18 * GLOBAL_SPEED_MULTIPLIER,
            },
            true,
          );
        }
      }

      if (runtime.activePowerupTimer <= 0) {
        runtime.activePowerupType = null;
        syncPlayerHandling(runtime);
        setRuntimeMessage(runtime, "Super Speed spent. Settle the marble and reconnect to the route.", 1.7);
      }
    }

    if (runtime.activePowerupType === "megaMarble") {
      runtime.activePowerupTimer = Math.max(0, runtime.activePowerupTimer - FIXED_STEP);

      if (!grounded) {
        runtime.physics.playerBody.applyImpulse({ x: 0, y: -7.5 * FIXED_STEP, z: 0 }, true);
      }

      if (runtime.activePowerupTimer <= 0) {
        runtime.activePowerupType = null;
        syncPlayerHandling(runtime);
        setRuntimeMessage(runtime, "Mega Marble spent. The line is light again, so respect the air space.", 1.8);
      }
    }

    if (runtime.activePowerupType === "shockwave") {
      runtime.activePowerupTimer = Math.max(0, runtime.activePowerupTimer - FIXED_STEP);

      if (runtime.activePowerupTimer <= 0) {
        runtime.activePowerupType = null;
      }
    }

    if (runtime.activePowerupType === "shockAbsorber") {
      runtime.activePowerupTimer = Math.max(0, runtime.activePowerupTimer - FIXED_STEP);
      const currentVelocity = runtime.physics.playerBody.linvel();

      if (currentVelocity.y < -6.4) {
        runtime.physics.playerBody.setLinvel(
          {
            x: currentVelocity.x,
            y: -6.4,
            z: currentVelocity.z,
          },
          true,
        );
      }

      if (runtime.activePowerupTimer <= 0) {
        runtime.activePowerupType = null;
        setRuntimeMessage(runtime, "Shock Absorber spent. Big drops are lethal again.", 1.6);
      }
    }

    if (runtime.activePowerupType === "gravityModifier") {
      runtime.activePowerupTimer = Math.max(0, runtime.activePowerupTimer - FIXED_STEP);
      const currentVelocity = runtime.physics.playerBody.linvel();

      runtime.physics.playerBody.applyImpulse({ x: 0, y: 8.5 * FIXED_STEP, z: 0 }, true);

      if (currentVelocity.y < -4.5) {
        runtime.physics.playerBody.setLinvel(
          {
            x: currentVelocity.x,
            y: -4.5,
            z: currentVelocity.z,
          },
          true,
        );
      }

      if (runtime.activePowerupTimer <= 0) {
        runtime.activePowerupType = null;
        setRuntimeMessage(runtime, "Gravity Modifier spent. The route is heavy again, so commit earlier.", 1.6);
      }
    }

    if (!countdownActive && playerDirection.lengthSq() > 0) {
      const speed = horizontalVelocity.length();
      const speedLimit =
        runtime.activePowerupType === "superSpeed"
          ? 34 * GLOBAL_SPEED_MULTIPLIER
          : runtime.activePowerupType === "megaMarble"
            ? 22.5 * GLOBAL_SPEED_MULTIPLIER
            : runtime.surging
              ? 23.5 * GLOBAL_SPEED_MULTIPLIER
              : 17.5 * GLOBAL_SPEED_MULTIPLIER;
      const driveScale =
        speed < speedLimit ? 1 : Math.max(0.14, 1 - (speed - speedLimit) / 10);
      const driveStrength =
        (grounded ? GROUNDED_DRIVE_FORCE : AIR_DRIVE_FORCE) *
        GLOBAL_SPEED_MULTIPLIER *
        driveScale *
        (runtime.surging ? (grounded ? BLAST_CARRY_DRIVE_MULTIPLIER : BLAST_AIR_CONTROL_MULTIPLIER) : 1) *
        (runtime.activePowerupType === "gravityModifier" && !grounded ? 1.24 : 1) *
        (runtime.activePowerupType === "superSpeed" ? 1.48 : 1) *
        (runtime.activePowerupType === "megaMarble" ? (grounded ? 1.16 : 0.88) : 1);
      const linearDriveStrength = grounded ? driveStrength * GROUNDED_LINEAR_DRIVE_FACTOR : driveStrength;
      const torqueStrength =
        (runtime.activePowerupType === "megaMarble"
          ? MEGA_TORQUE_FORCE
          : runtime.activePowerupType === "superSpeed"
            ? SUPER_SPEED_TORQUE_FORCE
            : STANDARD_TORQUE_FORCE) * driveScale;

      driveVector.copy(playerDirection).multiplyScalar(linearDriveStrength * FIXED_STEP);
      runtime.physics.playerBody.applyImpulse(vectorLikeToObject(driveVector), true);
      runtime.physics.playerBody.applyTorqueImpulse(
        {
          x: playerDirection.z * torqueStrength * FIXED_STEP,
          y: 0,
          z: -playerDirection.x * torqueStrength * FIXED_STEP,
        },
        true,
      );
    }

    if (!countdownActive) {
      applyGroundedRollingGrip(runtime, grounded);
    }

    if (input.consumeJump()) {
      runtime.jumpBufferTimer = JUMP_BUFFER_DURATION;
    }

    if (!countdownActive && runtime.jumpBufferTimer > 0 && runtime.groundedGraceTimer > 0) {
      runtime.jumpBufferTimer = 0;
      runtime.groundedGraceTimer = 0;
      const jumpVelocity =
        (9.5 + Math.min(horizontalVelocity.length() * 0.1, 1.4)) *
        (runtime.activePowerupType === "megaMarble" ? 0.78 : 1);
      const currentVelocity = runtime.physics.playerBody.linvel();
      runtime.physics.playerBody.setLinvel(
        {
          x: currentVelocity.x,
          y: Math.max(currentVelocity.y, jumpVelocity),
          z: currentVelocity.z,
        },
        true,
      );
      setRuntimeMessage(runtime, "Air pop. Keep the nose pointed at the next landing.", 1.3);
      audio.trigger("jump");
    }

    runtime.physics.step(runtime.elapsedSeconds);

    let playerPosition = runtime.physics.playerBody.translation();
    const steppedVelocity = runtime.physics.playerBody.linvel();
    if (!isFiniteVector3Like(playerPosition) || !isFiniteVector3Like(steppedVelocity)) {
      resetCorruptPhysicsState(runtime, "Physics state recovered. Resuming from checkpoint.");
      return;
    }

    const groundedAfterStep = runtime.physics.isPlayerGrounded();

    if (countdownActive) {
      return;
    }

    runtime.level.pickups.forEach((pickup) => {
      if (runtime.collectedPickupIds.has(pickup.id)) {
        return;
      }

      const dx = playerPosition.x - pickup.position[0];
      const dy = playerPosition.y - pickup.position[1];
      const dz = playerPosition.z - pickup.position[2];
      const reach = pickup.radius + runtime.level.playerRadius * 0.45;

      if (dx * dx + dy * dy + dz * dz <= reach * reach) {
        runtime.collectedPickupIds.add(pickup.id);
        runtime.energy = clamp(runtime.energy + pickup.energy, 0, 100);
        const remaining = runtime.level.pickups.length - runtime.collectedPickupIds.size;

        if (remaining === 0) {
          setRuntimeMessage(runtime, "Goal unlocked. Ride the bridge and close the run.", 2.8);
          audio.trigger("goalUnlock");
        } else {
          setRuntimeMessage(
            runtime,
            `${remaining} core${remaining === 1 ? "" : "s"} left.`,
            1.8,
          );
        }
        audio.trigger("pickupCore");
      }
    });

    runtime.level.timeBonuses.forEach((timeBonus) => {
      if (runtime.collectedTimeBonusIds.has(timeBonus.id)) {
        return;
      }

      const dx = playerPosition.x - timeBonus.position[0];
      const dy = playerPosition.y - timeBonus.position[1];
      const dz = playerPosition.z - timeBonus.position[2];
      const reach = timeBonus.radius + runtime.level.playerRadius * 0.45;

      if (dx * dx + dy * dy + dz * dz <= reach * reach) {
        runtime.collectedTimeBonusIds.add(timeBonus.id);
        runtime.timeBonusesSavedMs += timeBonus.amountMs;
        applyTimeBonus(runtime, timeBonus.amountMs);
        setRuntimeMessage(
          runtime,
          `${timeBonus.label} clocked. ${formatTime(timeBonus.amountMs)} off the board.`,
          1.9,
        );
        audio.trigger("pickupTimeBonus");
      }
    });

    runtime.level.eggs.forEach((egg) => {
      if (runtime.collectedEggIds.has(egg.id)) {
        return;
      }

      const dx = playerPosition.x - egg.position[0];
      const dy = playerPosition.y - egg.position[1];
      const dz = playerPosition.z - egg.position[2];
      const reach = egg.radius + runtime.level.playerRadius * 0.42;

      if (dx * dx + dy * dy + dz * dz <= reach * reach) {
        runtime.collectedEggIds.add(egg.id);

        if (runtime.runType === "campaign") {
          const eggRecord = recordEggDiscovery(progress, campaignLevels, egg.id);

          if (eggRecord.isNew) {
            runtime.newlyFoundEggIds.add(egg.label);
            eggRecord.newlyUnlockedAchievementIds.forEach((achievementId) => {
              const achievement = getAchievementDefinition(achievementId);
              if (achievement) {
                runtime.newlyUnlockedAchievementIds.add(achievement.name);
              }
            });
            setRuntimeMessage(runtime, `${egg.label} logged. Hidden archive updated.`, 2.25);
          } else {
            setRuntimeMessage(runtime, `${egg.label} revisited. Archive already logged.`, 1.8);
          }
        } else {
          setRuntimeMessage(runtime, `${egg.label} spotted. Switch to campaign to log it.`, 2.1);
        }

        audio.trigger("pickupCore");
        updateOverlay();
      }
    });

    runtime.level.powerups.forEach((powerup) => {
      if (runtime.collectedPowerupIds.has(powerup.id)) {
        return;
      }

      const dx = playerPosition.x - powerup.position[0];
      const dy = playerPosition.y - powerup.position[1];
      const dz = playerPosition.z - powerup.position[2];
      const reach = powerup.radius + runtime.level.playerRadius * 0.45;

      if (dx * dx + dy * dy + dz * dz <= reach * reach) {
        const replacedLabel = runtime.heldPowerupType
          ? getPowerupLabel(runtime.heldPowerupType)
          : null;

        runtime.collectedPowerupIds.add(powerup.id);
        runtime.heldPowerupType = powerup.type;
        setRuntimeMessage(
          runtime,
          replacedLabel
            ? `${powerup.label} loaded. Replaced ${replacedLabel}.`
            : `${powerup.label} loaded. Press E to deploy it.`,
          2,
        );
        audio.trigger("pickupPowerup");
      }
    });

    runtime.level.teleporters.some((teleporter) => {
      const lastTrigger = runtime.teleporterCooldowns.get(teleporter.id) ?? -Infinity;

      if (runtime.elapsedSeconds - lastTrigger < 0.9) {
        return false;
      }

      const dx = playerPosition.x - teleporter.position[0];
      const dy = playerPosition.y - teleporter.position[1];
      const dz = playerPosition.z - teleporter.position[2];
      const reach = teleporter.radius + runtime.level.playerRadius * 0.42;

      if (dx * dx + dy * dy + dz * dz > reach * reach) {
        return false;
      }

      const target = runtime.level.teleporters.find((entry) => entry.id === teleporter.targetId);

      if (!target) {
        setRuntimeMessage(runtime, `${teleporter.label} offline. Missing target gate.`, 1.8);
        return false;
      }

      triggerTeleporter(runtime, teleporter, target);
      playerPosition = runtime.physics.playerBody.translation();
      if (!isFiniteVector3Like(playerPosition)) {
        resetCorruptPhysicsState(runtime, "Physics state recovered after teleport. Resuming.");
        return true;
      }

      return true;
    });

    runtime.level.checkpoints.forEach((checkpoint) => {
      if (
        runtime.activatedCheckpointIds.has(checkpoint.id) ||
        runtime.activeCheckpointId === checkpoint.id
      ) {
        return;
      }

      if (playerWithinCheckpoint(runtime, checkpoint.id)) {
        activateCheckpoint(runtime, checkpoint.id);
      }
    });

    runtime.level.trapdoors.forEach((trapdoor) => {
      if (runtime.trapdoorStates.has(trapdoor.id)) {
        return;
      }

      if (playerStandingOnTrapdoor(runtime, trapdoor, playerPosition, groundedAfterStep)) {
        setTrapdoorState(runtime, trapdoor.id, "arming", trapdoor.triggerDelay);
        setRuntimeMessage(runtime, `${trapdoor.label} armed. Clear the panel before it drops.`, 1.35);
      }
    });

    runtime.level.bumpers.forEach((bumper) => {
      const lastTrigger = runtime.bumperCooldowns.get(bumper.id) ?? -Infinity;

      if (runtime.elapsedSeconds - lastTrigger < bumper.cooldown) {
        return;
      }

      const dx = playerPosition.x - bumper.position[0];
      const dy = playerPosition.y - bumper.position[1];
      const dz = playerPosition.z - bumper.position[2];
      const reach = bumper.radius + runtime.level.playerRadius * 0.78;
      const distanceSq = dx * dx + dy * dy + dz * dz;

      if (distanceSq > reach * reach) {
        return;
      }

      runtime.bumperCooldowns.set(bumper.id, runtime.elapsedSeconds);
      runtime.activeBumperId = bumper.id;
      runtime.activeBumperTimer = 0.36;

      const currentVelocity = runtime.physics.playerBody.linvel();
      boostVector.set(dx, dy + 0.35, dz);

      if (boostVector.lengthSq() < 0.06) {
        boostVector.set(-currentVelocity.x, 0.4, -currentVelocity.z);
      }

      if (boostVector.lengthSq() < 0.06) {
        boostVector.set(0, 0.55, -1);
      }

      boostVector
        .normalize()
        .multiplyScalar(
          bumper.strength * (runtime.activePowerupType === "megaMarble" ? 0.58 : 1),
        );
      runtime.physics.playerBody.setLinvel(
        {
          x: boostVector.x,
          y: Math.max(currentVelocity.y, boostVector.y * 0.88),
          z: boostVector.z,
        },
        true,
      );
      setRuntimeMessage(runtime, `${bumper.label} fired. Rebuild the line before the next commit.`, 1.8);
      audio.trigger("bumper");
    });

    runtime.level.boostPads.forEach((pad) => {
      const halfX = pad.size[0] * 0.5;
      const halfY = 1.2;
      const halfZ = pad.size[2] * 0.5;
      const insidePad =
        playerPosition.x >= pad.position[0] - halfX &&
        playerPosition.x <= pad.position[0] + halfX &&
        playerPosition.y >= pad.position[1] - halfY &&
        playerPosition.y <= pad.position[1] + halfY &&
        playerPosition.z >= pad.position[2] - halfZ &&
        playerPosition.z <= pad.position[2] + halfZ;

      if (!insidePad) {
        return;
      }

      const lastTrigger = runtime.boostCooldowns.get(pad.id) ?? -Infinity;

      if (runtime.elapsedSeconds - lastTrigger < pad.cooldown) {
        return;
      }

      runtime.boostCooldowns.set(pad.id, runtime.elapsedSeconds);
      boostVector
        .set(pad.direction[0], pad.direction[1], pad.direction[2])
        .normalize()
        .multiplyScalar(pad.strength * (runtime.activePowerupType === "megaMarble" ? 1.08 : 1));

      runtime.physics.playerBody.applyImpulse(vectorLikeToObject(boostVector), true);
      const boostedVelocity = runtime.physics.playerBody.linvel();
      const liftFloor = Math.max(7.6, boostVector.y * 0.62);

      if (boostVector.y > 0.2 && boostedVelocity.y < liftFloor) {
        runtime.physics.playerBody.setLinvel(
          {
            x: boostedVelocity.x,
            y: liftFloor,
            z: boostedVelocity.z,
          },
          true,
        );
      }

      setRuntimeMessage(runtime, "Launch vector locked. Ride the lift and spot the landing early.", 1.8);
      audio.trigger("boostPad");
    });

    const previousFanId = runtime.activeFanId;
    const activeFan =
      runtime.level.fans.find((fan) =>
        pointInCenteredBox(playerPosition, fan.position, fan.size),
      ) ?? null;

    runtime.activeFanId = activeFan?.id ?? null;

    if (activeFan) {
      const fanResponse = runtime.activePowerupType === "megaMarble" ? 0.72 : 1;
      boostVector
        .set(activeFan.direction[0], activeFan.direction[1], activeFan.direction[2])
        .normalize()
        .multiplyScalar(activeFan.strength * fanResponse * FIXED_STEP);

      runtime.physics.playerBody.applyImpulse(vectorLikeToObject(boostVector), true);
      const fanVelocity = runtime.physics.playerBody.linvel();

      if (activeFan.direction[1] > 0.08 && fanVelocity.y < activeFan.liftFloor * fanResponse) {
        runtime.physics.playerBody.setLinvel(
          {
            x: fanVelocity.x,
            y: activeFan.liftFloor * fanResponse,
            z: fanVelocity.z,
          },
          true,
        );
      }

      if (previousFanId !== activeFan.id) {
        setRuntimeMessage(
          runtime,
          `${activeFan.label} engaged. Stay centered and let the lift build the next line.`,
          1.6,
        );
        audio.trigger("fan");
      }
    }

    const previousFlowVolumeId = runtime.activeFlowVolumeId;
    const activeFlowVolume =
      runtime.level.flowVolumes.find((flowVolume) =>
        pointInCenteredBox(playerPosition, flowVolume.position, flowVolume.size),
      ) ?? null;

    runtime.activeFlowVolumeId = activeFlowVolume?.id ?? null;

    if (activeFlowVolume) {
      const flowResponse = runtime.activePowerupType === "megaMarble" ? 0.74 : 1;
      boostVector
        .set(
          activeFlowVolume.direction[0],
          activeFlowVolume.direction[1],
          activeFlowVolume.direction[2],
        )
        .normalize()
        .multiplyScalar(activeFlowVolume.strength * flowResponse * FIXED_STEP);

      runtime.physics.playerBody.applyImpulse(vectorLikeToObject(boostVector), true);
      runtime.energy = clamp(runtime.energy + 7.5 * FIXED_STEP, 0, 100);

      if (previousFlowVolumeId !== activeFlowVolume.id) {
        setRuntimeMessage(
          runtime,
          `${activeFlowVolume.label} engaged. Stay centered and trust the carry.`,
          1.8,
        );
        audio.trigger("flowEnter");
      }
    }

    const previousMagnetId = runtime.activeMagnetId;
    let activeMagnetPosition: [number, number, number] | null = null;
    const activeMagnet =
      runtime.level.magnets.find((magnet) => {
        const magnetPosition =
          magnet.axis && magnet.amplitude && magnet.speed
            ? getOscillatingPosition(
                magnet.position,
                magnet.axis,
                magnet.amplitude,
                magnet.speed,
                magnet.phase,
                runtime.elapsedSeconds,
              )
            : magnet.position;
        const dx = playerPosition.x - magnetPosition[0];
        const dy = playerPosition.y - magnetPosition[1];
        const dz = playerPosition.z - magnetPosition[2];
        const reach = magnet.radius + runtime.level.playerRadius * 0.6;

        if (dx * dx + dy * dy + dz * dz > reach * reach) {
          return false;
        }

        activeMagnetPosition = magnetPosition;
        return true;
      }) ?? null;

    runtime.activeMagnetId = activeMagnet?.id ?? null;

    if (activeMagnet && activeMagnetPosition) {
      const currentVelocity = runtime.physics.playerBody.linvel();
      const dx = activeMagnetPosition[0] - playerPosition.x;
      const dy = activeMagnetPosition[1] - playerPosition.y;
      const dz = activeMagnetPosition[2] - playerPosition.z;
      const reach = activeMagnet.radius + runtime.level.playerRadius * 0.6;

      boostVector.set(
        activeMagnet.mode === "pull" ? dx : -dx,
        activeMagnet.mode === "pull" ? dy : -dy,
        activeMagnet.mode === "pull" ? dz : -dz,
      );

      if (boostVector.lengthSq() > 0.0001) {
        const magnetDistance = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const magnetFalloff = clamp(1 - magnetDistance / reach, 0.18, 1);
        const magnetResponse = runtime.activePowerupType === "megaMarble" ? 0.82 : 1;

        boostVector
          .normalize()
          .multiplyScalar(activeMagnet.strength * magnetFalloff * magnetResponse * FIXED_STEP);
        runtime.physics.playerBody.applyImpulse(vectorLikeToObject(boostVector), true);

        if (
          activeMagnet.mode === "pull" &&
          activeMagnetPosition[1] > playerPosition.y + 0.4 &&
          currentVelocity.y < 7.8 * magnetResponse
        ) {
          runtime.physics.playerBody.setLinvel(
            {
              x: currentVelocity.x,
              y: Math.max(currentVelocity.y, 7.8 * magnetResponse),
              z: currentVelocity.z,
            },
            true,
          );
        }
      }

      if (previousMagnetId !== activeMagnet.id) {
        setRuntimeMessage(
          runtime,
          activeMagnet.mode === "pull"
            ? `${activeMagnet.label} engaged. Let the field bend the line, then leave on the tangent.`
            : `${activeMagnet.label} engaged. Respect the shove and reset the angle early.`,
          1.75,
        );
        audio.trigger("magnet");
      }
    }

    runtime.level.pulseBeacons.forEach((beacon) => {
      const pulseWindow = getPulseBeaconWindow(runtime.elapsedSeconds, beacon);

      if (!pulseWindow.active) {
        return;
      }

      const lastTriggeredCycle = runtime.pulseBeaconCycles.get(beacon.id) ?? -1;

      if (lastTriggeredCycle === pulseWindow.cycle) {
        return;
      }

      const dx = playerPosition.x - beacon.position[0];
      const dy = playerPosition.y - beacon.position[1];
      const dz = playerPosition.z - beacon.position[2];
      const reach = beacon.radius + runtime.level.playerRadius * 0.72;
      const distanceSq = dx * dx + dy * dy + dz * dz;

      if (distanceSq > reach * reach) {
        return;
      }

      runtime.pulseBeaconCycles.set(beacon.id, pulseWindow.cycle);
      runtime.activePulseBeaconId = beacon.id;
      runtime.activePulseBeaconTimer = 0.42;

      const currentVelocity = runtime.physics.playerBody.linvel();
      boostVector.set(dx, dy + 0.55, dz);

      if (boostVector.lengthSq() < 0.06) {
        boostVector.set(-currentVelocity.x, 0.85, -currentVelocity.z);
      }

      if (boostVector.lengthSq() < 0.06) {
        boostVector.set(0, 0.9, -1);
      }

      boostVector
        .normalize()
        .multiplyScalar(
          beacon.strength * (runtime.activePowerupType === "megaMarble" ? 0.56 : 1),
        );
      runtime.physics.playerBody.setLinvel(
        {
          x: boostVector.x,
          y: Math.max(currentVelocity.y, boostVector.y * 0.9),
          z: boostVector.z,
        },
        true,
      );
      setRuntimeMessage(
        runtime,
        `${beacon.label} fired. Respect the cadence and rebuild around the pulse.`,
        1.75,
      );
      audio.trigger("pulseBeacon");
    });

    const hitStaticHazard = runtime.level.hazards.some((hazard) => {
      if (pointInAabb(playerPosition, hazard.min, hazard.max)) {
        softReset(runtime, "Plasma wash.");
        return true;
      }

      return false;
    });

    if (hitStaticHazard) {
      return;
    }

    const hitMovingHazard = runtime.level.movingHazards.some((hazard) => {
      const hazardPosition = getOscillatingPosition(
        hazard.basePosition,
        hazard.axis,
        hazard.amplitude,
        hazard.speed,
        hazard.phase,
        runtime.elapsedSeconds,
      );
      const expandedSize = [
        hazard.size[0] + runtime.level.playerRadius * 2,
        hazard.size[1] + runtime.level.playerRadius * 2,
        hazard.size[2] + runtime.level.playerRadius * 2,
      ] as [number, number, number];

      if (pointInCenteredBox(playerPosition, hazardPosition, expandedSize)) {
        softReset(
          runtime,
          hazard.message ?? "Moving hazard clipped the line.",
          hazard.penaltyMs ?? 3500,
        );
        return true;
      }

      return false;
    });

    if (hitMovingHazard) {
      return;
    }

    if (playerPosition.y < runtime.level.fallY) {
      if (runtime.activePowerupType === "shockAbsorber") {
        runtime.activePowerupType = null;
        reloadCheckpoint(
          runtime,
          "Shock Absorber caught the fall. No penalty applied.",
          false,
        );
        return;
      }

      softReset(runtime, "Void drop.");
      return;
    }

    recordGhostSample(runtime);

    playerPositionVector.set(playerPosition.x, playerPosition.y, playerPosition.z);
    const goalDistance = runtime.goalPosition.distanceTo(playerPositionVector);

    if (goalDistance <= runtime.level.goal.radius) {
      if (runtime.collectedPickupIds.size === runtime.level.pickups.length) {
        recordGhostSample(runtime, true);
        completeRun(runtime);
      } else if (runtime.goalWarningTimer <= 0) {
        runtime.goalWarningTimer = 0.72;
        setRuntimeMessage(runtime, "Goal locked. Pull every flow core first.", 1.6);
        audio.trigger("goalLocked");
      }
    }
  }

  applyPresentationSettings();
  openTitleMenu();

  if (hasRequestedDraftPreview()) {
    overlayView = "routes";
    setOverlayNotice("accent", "Editor draft preview loaded. Start the route or run it in practice.");
    updateOverlay();
  }

  window.render_game_to_text = renderGameToText;
  window.debug_camera_look = (x: number, y: number, deltaSeconds = FIXED_STEP) => {
    cameraRig.applyLookInput(x, y, deltaSeconds);
    renderCurrentFrame(deltaSeconds);
  };
  window.debug_complete_run = (
    timeMs?: number,
    options?: { penaltyMs?: number; collectTimeBonuses?: boolean },
  ) => {
    if (!currentRuntime || disposed) {
      return;
    }

    debugCompleteRun(currentRuntime, timeMs, options);
  };
  window.debug_grant_powerup = (powerupType: PowerupType | null, active = false) => {
    if (!currentRuntime || disposed) {
      return;
    }

    currentRuntime.heldPowerupType = active ? null : powerupType;
    currentRuntime.activePowerupType = active ? powerupType : null;
    currentRuntime.activePowerupTimer =
      active && powerupType
        ? powerupType === "shockwave"
          ? SHOCKWAVE_BURST_DURATION
          : powerupType === "shockAbsorber"
            ? SHOCK_ABSORBER_DURATION
            : powerupType === "gravityModifier"
              ? GRAVITY_MODIFIER_DURATION
              : powerupType === "megaMarble"
                ? 6.2
                : powerupType === "superSpeed"
                  ? 4.2
                  : 4.6
        : 0;
    syncPlayerHandling(currentRuntime);
    renderCurrentFrame(FIXED_STEP);
  };
  window.debug_set_player_state = (options) => {
    if (!currentRuntime || disposed) {
      return;
    }

    if (options.position) {
      currentRuntime.physics.playerBody.setTranslation(
        tupleToVector3(options.position),
        true,
      );
    }

    if (options.velocity) {
      currentRuntime.physics.playerBody.setLinvel(
        tupleToVector3(options.velocity),
        true,
      );
    }

    if (options.angularVelocity) {
      currentRuntime.physics.playerBody.setAngvel(
        tupleToVector3(options.angularVelocity),
        true,
      );
    }

    renderCurrentFrame(FIXED_STEP);
  };
  window.advanceTime = (ms: number) => {
    if (!currentRuntime || disposed) {
      return;
    }

    // From the first call on, tests own game time: real-time frames only draw.
    externallyDriven = true;

    const steps = Math.max(1, Math.round(ms / (FIXED_STEP * 1000)));
    const simStart = performance.now();

    for (let step = 0; step < steps; step += 1) {
      processFrameInputs(currentRuntime);

      // Same rule as the real-time frame loop, so Forge's Play mode also runs.
      if (isSimulationRunning()) {
        stepSimulation(currentRuntime);
      }

      if (mode === "forge" && forgeSession) {
        forgeSession.update(FIXED_STEP);
      }
    }

    performanceStats.simMs = smoothMetric(performanceStats.simMs, performance.now() - simStart);
    performanceStats.frameMs = smoothMetric(performanceStats.frameMs, steps * FIXED_STEP * 1000);
    performanceStats.fps = smoothMetric(
      performanceStats.fps,
      1000 / Math.max(1, steps * FIXED_STEP * 1000),
    );
    renderCurrentFrame(FIXED_STEP);
    lastTime = performance.now();
  };

  const isSimulationRunning = () =>
    mode === "playing" || (mode === "forge" && forgeSession?.getSubState() === "play");

  // Set once window.advanceTime is used (automated tests). See frame().
  let externallyDriven = false;

  const frame = (time: number) => {
    if (disposed) {
      return;
    }

    const deltaSeconds = Math.min((time - lastTime) / 1000, 0.05);
    lastTime = time;

    if (!currentRuntime) {
      requestAnimationFrame(frame);
      return;
    }

    if (externallyDriven) {
      // A test is stepping the game through advanceTime. Processing input or
      // simulating here as well would make runs depend on real frame timing,
      // so only draw, without advancing camera smoothing either.
      renderCurrentFrame(0);
      requestAnimationFrame(frame);
      return;
    }

    processFrameInputs(currentRuntime);

    if (isSimulationRunning()) {
      accumulator += deltaSeconds;
      const simStart = performance.now();
      let stepped = false;

      while (accumulator >= FIXED_STEP) {
        stepSimulation(currentRuntime);
        accumulator -= FIXED_STEP;
        stepped = true;
      }

      if (stepped) {
        performanceStats.simMs = smoothMetric(
          performanceStats.simMs,
          performance.now() - simStart,
        );
      }
    }

    if (mode === "forge" && forgeSession) {
      forgeSession.update(deltaSeconds);
    }

    performanceStats.frameMs = smoothMetric(performanceStats.frameMs, deltaSeconds * 1000);
    performanceStats.fps = smoothMetric(
      performanceStats.fps,
      1000 / Math.max(1, deltaSeconds * 1000),
    );
    renderCurrentFrame(deltaSeconds);
    requestAnimationFrame(frame);
  };

  document.addEventListener("pointerlockchange", () => {
    const locked = document.pointerLockElement === rendererBundle.renderer.domElement;
    forgeSession?.handlePointerLockChange(locked);
  });

  document.addEventListener("mousemove", (event) => {
    if (mode !== "forge") return;
    if (document.pointerLockElement !== rendererBundle.renderer.domElement) return;
    forgeSession?.handleMouseMove(event.movementX, event.movementY);
  });

  window.addEventListener("keydown", (event) => {
    if (mode !== "forge") return;
    if (forgeSession?.handleKeyDown(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, { capture: true });

  window.addEventListener("keyup", (event) => {
    if (mode !== "forge") return;
    if (forgeSession?.handleKeyUp(event)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, { capture: true });

  updateHud();
  requestAnimationFrame(frame);

  const onBeforeUnload = () => {
    disposed = true;
    cancelRuntimePrewarm();
    cancelPhysicsRuntimeWarmup();
    input.dispose();
    cameraRig.dispose();
    rendererBundle.dispose();
    audio.dispose();

    if (currentRuntime) {
      disposeRuntime(currentRuntime);
      currentRuntime = null;
    }

    delete window.advanceTime;
    delete window.render_game_to_text;
    delete window.debug_camera_look;
    delete window.debug_complete_run;
    delete window.debug_grant_powerup;
    delete window.debug_set_player_state;
  };

  window.addEventListener("beforeunload", onBeforeUnload, { once: true });
}
