import type {
  CampaignTier,
  GoalConfig,
  LevelDefinition,
  MedalTargets,
  PowerupType,
  RouteAtmosphereConfig,
  RoutePosterConfig,
  Vec3,
} from "../types";
import { validateCampaignLevels } from "../validateLevels";

export const SERIALIZED_LEVEL_VERSION = 1 as const;
export const SERIALIZED_LEVEL_EXTENSION = ".level.json";

export interface SerializedLevelEditorState {
  gridSize: number;
  cameraTarget: Vec3;
  notes: string;
  campaignOrder: number;
}

export interface SerializedLevelDefinition extends LevelDefinition {
  version: typeof SERIALIZED_LEVEL_VERSION;
  editor: SerializedLevelEditorState;
}

const POWERUP_TYPES: PowerupType[] = [
  "superJump",
  "superBounce",
  "gyrocopter",
  "superSpeed",
  "megaMarble",
  "shockwave",
  "shockAbsorber",
  "gravityModifier",
];

const CAMPAIGN_TIERS: CampaignTier[] = ["Beginner", "Intermediate", "Advanced"];
const AXES = ["x", "y", "z"] as const;
const ATMOSPHERE_THEMES = ["neon", "skyline", "orbital"] as const;
const MAGNET_MODES = ["pull", "push"] as const;

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Serialized level validation failed: ${message}`);
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertRecord(value: unknown, path: string): asserts value is Record<string, unknown> {
  assert(isRecord(value), `${path} must be an object`);
}

function assertString(value: unknown, path: string) {
  assert(typeof value === "string", `${path} must be a string`);
}

function assertNumber(value: unknown, path: string) {
  assert(typeof value === "number" && Number.isFinite(value), `${path} must be a finite number`);
}

function assertStringArray(value: unknown, path: string) {
  assert(Array.isArray(value), `${path} must be an array`);
  value.forEach((entry, index) => assertString(entry, `${path}[${index}]`));
}

function assertNumberArray(value: unknown, path: string, length?: number) {
  assert(Array.isArray(value), `${path} must be an array`);
  if (length !== undefined) {
    assert(value.length === length, `${path} must have length ${length}`);
  }
  value.forEach((entry, index) => assertNumber(entry, `${path}[${index}]`));
}

function assertVec3(value: unknown, path: string): asserts value is Vec3 {
  assertNumberArray(value, path, 3);
}

function assertAxis(value: unknown, path: string) {
  assert(typeof value === "string" && AXES.includes(value as (typeof AXES)[number]), `${path} must be x, y, or z`);
}

function assertCampaignTier(value: unknown, path: string) {
  assert(
    typeof value === "string" && CAMPAIGN_TIERS.includes(value as CampaignTier),
    `${path} must be Beginner, Intermediate, or Advanced`,
  );
}

function assertPowerupType(value: unknown, path: string) {
  assert(
    typeof value === "string" && POWERUP_TYPES.includes(value as PowerupType),
    `${path} must be a known powerup type`,
  );
}

function assertOptionalVec3(value: unknown, path: string) {
  if (value === undefined) {
    return;
  }
  assertVec3(value, path);
}

function assertOptionalNumber(value: unknown, path: string) {
  if (value === undefined) {
    return;
  }
  assertNumber(value, path);
}

function assertOptionalString(value: unknown, path: string) {
  if (value === undefined) {
    return;
  }
  assertString(value, path);
}

function assertOptionalAxis(value: unknown, path: string) {
  if (value === undefined) {
    return;
  }
  assertAxis(value, path);
}

function assertArrayOfRecords<T extends Record<string, unknown>>(
  value: unknown,
  path: string,
  validator: (entry: T, path: string) => void,
) {
  assert(Array.isArray(value), `${path} must be an array`);
  value.forEach((entry, index) => {
    assertRecord(entry, `${path}[${index}]`);
    validator(entry as T, `${path}[${index}]`);
  });
}

function assertLevelObjectBase(entry: Record<string, unknown>, path: string) {
  assertString(entry.id, `${path}.id`);
}

function validatePlatform(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertVec3(entry.size, `${path}.size`);
  assertString(entry.color, `${path}.color`);
  assertOptionalVec3(entry.rotation, `${path}.rotation`);
}

function validateMovingPlatform(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.basePosition, `${path}.basePosition`);
  assertVec3(entry.size, `${path}.size`);
  assertString(entry.color, `${path}.color`);
  assertAxis(entry.axis, `${path}.axis`);
  assertNumber(entry.amplitude, `${path}.amplitude`);
  assertNumber(entry.speed, `${path}.speed`);
  assertOptionalNumber(entry.phase, `${path}.phase`);
}

function validatePickup(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertNumber(entry.radius, `${path}.radius`);
  assertNumber(entry.energy, `${path}.energy`);
}

function validateBoostPad(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertVec3(entry.size, `${path}.size`);
  assertVec3(entry.direction, `${path}.direction`);
  assertNumber(entry.strength, `${path}.strength`);
  assertNumber(entry.cooldown, `${path}.cooldown`);
  assertString(entry.color, `${path}.color`);
}

function validatePowerup(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertPowerupType(entry.type, `${path}.type`);
  assertVec3(entry.position, `${path}.position`);
  assertNumber(entry.radius, `${path}.radius`);
  assertString(entry.label, `${path}.label`);
}

function validateTimeBonus(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertNumber(entry.radius, `${path}.radius`);
  assertNumber(entry.amountMs, `${path}.amountMs`);
  assertString(entry.label, `${path}.label`);
}

function validateEgg(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertNumber(entry.radius, `${path}.radius`);
  assertString(entry.label, `${path}.label`);
}

function validateBumper(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertNumber(entry.radius, `${path}.radius`);
  assertNumber(entry.strength, `${path}.strength`);
  assertNumber(entry.cooldown, `${path}.cooldown`);
  assertString(entry.color, `${path}.color`);
  assertString(entry.label, `${path}.label`);
}

function validateTrapdoor(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertVec3(entry.size, `${path}.size`);
  assertString(entry.color, `${path}.color`);
  assertString(entry.label, `${path}.label`);
  assertNumber(entry.triggerDelay, `${path}.triggerDelay`);
  assertNumber(entry.openDuration, `${path}.openDuration`);
  assertOptionalVec3(entry.rotation, `${path}.rotation`);
}

function validateFan(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertVec3(entry.size, `${path}.size`);
  assertVec3(entry.direction, `${path}.direction`);
  assertNumber(entry.strength, `${path}.strength`);
  assertNumber(entry.liftFloor, `${path}.liftFloor`);
  assertString(entry.color, `${path}.color`);
  assertString(entry.label, `${path}.label`);
}

function validatePulseBeacon(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertNumber(entry.radius, `${path}.radius`);
  assertNumber(entry.strength, `${path}.strength`);
  assertNumber(entry.pulseInterval, `${path}.pulseInterval`);
  assertNumber(entry.activeWindow, `${path}.activeWindow`);
  assertString(entry.color, `${path}.color`);
  assertString(entry.label, `${path}.label`);
  assertOptionalNumber(entry.phase, `${path}.phase`);
}

function validateTeleporter(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertNumber(entry.radius, `${path}.radius`);
  assertString(entry.targetId, `${path}.targetId`);
  assertVec3(entry.exitVelocity, `${path}.exitVelocity`);
  assertString(entry.color, `${path}.color`);
  assertString(entry.label, `${path}.label`);
}

function validateFlowVolume(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertVec3(entry.size, `${path}.size`);
  assertVec3(entry.direction, `${path}.direction`);
  assertNumber(entry.strength, `${path}.strength`);
  assertString(entry.color, `${path}.color`);
  assertString(entry.label, `${path}.label`);
}

function validateMagnet(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertNumber(entry.radius, `${path}.radius`);
  assertNumber(entry.strength, `${path}.strength`);
  assert(
    typeof entry.mode === "string" && MAGNET_MODES.includes(entry.mode as (typeof MAGNET_MODES)[number]),
    `${path}.mode must be pull or push`,
  );
  assertString(entry.color, `${path}.color`);
  assertString(entry.label, `${path}.label`);
  assertOptionalAxis(entry.axis, `${path}.axis`);
  assertOptionalNumber(entry.amplitude, `${path}.amplitude`);
  assertOptionalNumber(entry.speed, `${path}.speed`);
  assertOptionalNumber(entry.phase, `${path}.phase`);
}

function validateHazard(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.min, `${path}.min`);
  assertVec3(entry.max, `${path}.max`);
}

function validateCheckpoint(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertOptionalVec3(entry.respawnPosition, `${path}.respawnPosition`);
  assertNumber(entry.radius, `${path}.radius`);
  assertString(entry.label, `${path}.label`);
}

function validateMovingHazard(entry: Record<string, unknown>, path: string) {
  assertLevelObjectBase(entry, path);
  assertVec3(entry.basePosition, `${path}.basePosition`);
  assertVec3(entry.size, `${path}.size`);
  assertAxis(entry.axis, `${path}.axis`);
  assertNumber(entry.amplitude, `${path}.amplitude`);
  assertNumber(entry.speed, `${path}.speed`);
  assertOptionalNumber(entry.phase, `${path}.phase`);
  assertString(entry.color, `${path}.color`);
  assertOptionalNumber(entry.penaltyMs, `${path}.penaltyMs`);
  assertOptionalString(entry.message, `${path}.message`);
}

function validateGoal(entry: unknown, path: string): asserts entry is GoalConfig {
  assertRecord(entry, path);
  assertVec3(entry.position, `${path}.position`);
  assertNumber(entry.radius, `${path}.radius`);
}

function validateMedalTimes(entry: unknown, path: string): asserts entry is MedalTargets {
  assertRecord(entry, path);
  assertNumber(entry.bronze, `${path}.bronze`);
  assertNumber(entry.silver, `${path}.silver`);
  assertNumber(entry.gold, `${path}.gold`);
  assertNumber(entry.ultra, `${path}.ultra`);
}

function validatePoster(entry: unknown, path: string): asserts entry is RoutePosterConfig {
  assertRecord(entry, path);
  assertString(entry.banner, `${path}.banner`);
  assertString(entry.hook, `${path}.hook`);
  assertString(entry.motif, `${path}.motif`);
  assertString(entry.primaryColor, `${path}.primaryColor`);
  assertString(entry.secondaryColor, `${path}.secondaryColor`);
}

function validateAtmosphere(entry: unknown, path: string): asserts entry is RouteAtmosphereConfig {
  assertRecord(entry, path);
  assert(
    typeof entry.theme === "string" &&
      ATMOSPHERE_THEMES.includes(entry.theme as (typeof ATMOSPHERE_THEMES)[number]),
    `${path}.theme must be neon, skyline, or orbital`,
  );
  assertString(entry.skyTopColor, `${path}.skyTopColor`);
  assertString(entry.skyBottomColor, `${path}.skyBottomColor`);
  assertString(entry.horizonColor, `${path}.horizonColor`);
  assertString(entry.ambientColor, `${path}.ambientColor`);
  assertNumber(entry.ambientIntensity, `${path}.ambientIntensity`);
  assertString(entry.hemisphereSkyColor, `${path}.hemisphereSkyColor`);
  assertString(entry.hemisphereGroundColor, `${path}.hemisphereGroundColor`);
  assertNumber(entry.hemisphereIntensity, `${path}.hemisphereIntensity`);
  assertString(entry.sunColor, `${path}.sunColor`);
  assertNumber(entry.sunIntensity, `${path}.sunIntensity`);
  assertVec3(entry.sunPosition, `${path}.sunPosition`);
  assertString(entry.fillColor, `${path}.fillColor`);
  assertNumber(entry.fillIntensity, `${path}.fillIntensity`);
  assertVec3(entry.fillPosition, `${path}.fillPosition`);
  assertNumber(entry.fogNear, `${path}.fogNear`);
  assertNumber(entry.fogFar, `${path}.fogFar`);
  assertString(entry.particleColor, `${path}.particleColor`);
  assertNumber(entry.particleCount, `${path}.particleCount`);
  assertNumber(entry.particleSize, `${path}.particleSize`);
}

function validateEditorState(entry: unknown, path: string): asserts entry is SerializedLevelEditorState {
  assertRecord(entry, path);
  assertNumber(entry.gridSize, `${path}.gridSize`);
  assertVec3(entry.cameraTarget, `${path}.cameraTarget`);
  assertString(entry.notes, `${path}.notes`);
  assertNumber(entry.campaignOrder, `${path}.campaignOrder`);
}

function stripSerializedLevel(serialized: SerializedLevelDefinition): LevelDefinition {
  const { version: _version, editor: _editor, ...level } = serialized;
  return structuredClone(level);
}

export function validateSerializedLevelDefinition(raw: unknown): SerializedLevelDefinition {
  assertRecord(raw, "level");
  assertNumber(raw.version, "level.version");
  assert(raw.version === SERIALIZED_LEVEL_VERSION, `level.version must equal ${SERIALIZED_LEVEL_VERSION}`);
  validateEditorState(raw.editor, "level.editor");

  assertString(raw.id, "level.id");
  assertString(raw.name, "level.name");
  assertCampaignTier(raw.chapter, "level.chapter");
  assertString(raw.tagline, "level.tagline");
  assertString(raw.objective, "level.objective");
  assertStringArray(raw.mechanicTags, "level.mechanicTags");
  assert(Array.isArray(raw.introducedPowerups), "level.introducedPowerups must be an array");
  raw.introducedPowerups.forEach((powerup, index) =>
    assertPowerupType(powerup, `level.introducedPowerups[${index}]`),
  );
  assertNumber(raw.estimatedClearTimeMs, "level.estimatedClearTimeMs");
  assertVec3(raw.start, "level.start");
  assertVec3(raw.checkpoint, "level.checkpoint");
  assertNumber(raw.playerRadius, "level.playerRadius");
  assertString(raw.fogColor, "level.fogColor");
  validateAtmosphere(raw.atmosphere, "level.atmosphere");
  validatePoster(raw.poster, "level.poster");
  assertNumber(raw.fallY, "level.fallY");
  validateMedalTimes(raw.medalTimes, "level.medalTimes");
  validateGoal(raw.goal, "level.goal");

  assertArrayOfRecords(raw.platforms, "level.platforms", validatePlatform);
  assertArrayOfRecords(raw.movingPlatforms, "level.movingPlatforms", validateMovingPlatform);
  assertArrayOfRecords(raw.pickups, "level.pickups", validatePickup);
  assertArrayOfRecords(raw.powerups, "level.powerups", validatePowerup);
  assertArrayOfRecords(raw.timeBonuses, "level.timeBonuses", validateTimeBonus);
  assertArrayOfRecords(raw.eggs, "level.eggs", validateEgg);
  assertArrayOfRecords(raw.bumpers, "level.bumpers", validateBumper);
  assertArrayOfRecords(raw.trapdoors, "level.trapdoors", validateTrapdoor);
  assertArrayOfRecords(raw.fans, "level.fans", validateFan);
  assertArrayOfRecords(raw.pulseBeacons, "level.pulseBeacons", validatePulseBeacon);
  assertArrayOfRecords(raw.teleporters, "level.teleporters", validateTeleporter);
  assertArrayOfRecords(raw.boostPads, "level.boostPads", validateBoostPad);
  assertArrayOfRecords(raw.flowVolumes, "level.flowVolumes", validateFlowVolume);
  assertArrayOfRecords(raw.magnets, "level.magnets", validateMagnet);
  assertArrayOfRecords(raw.hazards, "level.hazards", validateHazard);
  assertArrayOfRecords(raw.checkpoints, "level.checkpoints", validateCheckpoint);
  assertArrayOfRecords(raw.movingHazards, "level.movingHazards", validateMovingHazard);

  const serialized = structuredClone(raw) as unknown as SerializedLevelDefinition;
  validateCampaignLevels([stripSerializedLevel(serialized)]);
  return serialized;
}

export function deserializeSerializedLevel(raw: unknown): LevelDefinition {
  return stripSerializedLevel(validateSerializedLevelDefinition(raw));
}

export function cloneSerializedLevel(level: SerializedLevelDefinition): SerializedLevelDefinition {
  return structuredClone(level);
}

export function createSerializedLevel(
  level: LevelDefinition,
  editor: Partial<SerializedLevelEditorState> = {},
): SerializedLevelDefinition {
  return {
    ...structuredClone(level),
    version: SERIALIZED_LEVEL_VERSION,
    editor: {
      gridSize: editor.gridSize ?? 2,
      cameraTarget: editor.cameraTarget ?? structuredClone(level.goal.position),
      notes: editor.notes ?? "",
      campaignOrder: editor.campaignOrder ?? 999,
    },
  };
}

export function createEmptySerializedLevel(): SerializedLevelDefinition {
  return {
    version: SERIALIZED_LEVEL_VERSION,
    editor: {
      gridSize: 2,
      cameraTarget: [0, 0, 12],
      notes: "New custom route.",
      campaignOrder: 999,
    },
    id: "custom-route",
    name: "Custom Route",
    chapter: "Beginner",
    tagline: "A fresh route authored in the external editor.",
    objective: "Place platforms, pickups, and a goal, then export the JSON into the serialized level folder.",
    mechanicTags: ["custom", "editor", "prototype"],
    introducedPowerups: [],
    estimatedClearTimeMs: 20000,
    start: [0, 2.25, -6],
    checkpoint: [0, 2.25, -6],
    playerRadius: 1.15,
    platforms: [{ id: "start-deck", position: [0, 0.2, 0], size: [12, 0.8, 12], color: "#1a4b70" }],
    movingPlatforms: [],
    pickups: [],
    powerups: [],
    timeBonuses: [],
    eggs: [],
    bumpers: [],
    trapdoors: [],
    fans: [],
    pulseBeacons: [],
    teleporters: [],
    boostPads: [],
    flowVolumes: [],
    magnets: [],
    hazards: [],
    checkpoints: [],
    movingHazards: [],
    goal: { position: [0, 3.1, 16], radius: 2.1 },
    fallY: -18,
    fogColor: "#081f31",
    atmosphere: {
      theme: "neon",
      skyTopColor: "#0b2340",
      skyBottomColor: "#02070f",
      horizonColor: "#34d8ff",
      ambientColor: "#d8f5ff",
      ambientIntensity: 0.76,
      hemisphereSkyColor: "#62dbff",
      hemisphereGroundColor: "#07111a",
      hemisphereIntensity: 1.08,
      sunColor: "#ffd39b",
      sunIntensity: 1.56,
      sunPosition: [24, 26, 8],
      fillColor: "#2fd8ff",
      fillIntensity: 0.8,
      fillPosition: [-18, 10, -8],
      fogNear: 42,
      fogFar: 156,
      particleColor: "#4fecff",
      particleCount: 160,
      particleSize: 1.15,
    },
    poster: {
      banner: "Custom Deck",
      hook: "Build the line, then run it.",
      motif: "prototype decks, bright guide rails, and a clean finish gate",
      primaryColor: "#4fecff",
      secondaryColor: "#ffcc7a",
    },
    medalTimes: {
      bronze: 26000,
      silver: 22000,
      gold: 19000,
      ultra: 16500,
    },
  };
}
