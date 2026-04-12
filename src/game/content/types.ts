export type Vec3 = [number, number, number];
export type CampaignTier = "Beginner" | "Intermediate" | "Advanced";

export interface MedalTargets {
  bronze: number;
  silver: number;
  gold: number;
  ultra: number;
}

export interface PlatformConfig {
  id: string;
  position: Vec3;
  size: Vec3;
  color: string;
  rotation?: Vec3;
}

export interface MovingPlatformConfig {
  id: string;
  basePosition: Vec3;
  size: Vec3;
  color: string;
  axis: "x" | "y" | "z";
  amplitude: number;
  speed: number;
  phase?: number;
}

export interface PickupConfig {
  id: string;
  position: Vec3;
  radius: number;
  energy: number;
}

export interface BoostPadConfig {
  id: string;
  position: Vec3;
  size: Vec3;
  direction: Vec3;
  strength: number;
  cooldown: number;
  color: string;
}

export type PowerupType =
  | "superJump"
  | "superBounce"
  | "gyrocopter"
  | "superSpeed"
  | "megaMarble"
  | "shockwave"
  | "shockAbsorber"
  | "gravityModifier";

export interface PowerupConfig {
  id: string;
  type: PowerupType;
  position: Vec3;
  radius: number;
  label: string;
}

export interface TimeBonusConfig {
  id: string;
  position: Vec3;
  radius: number;
  amountMs: number;
  label: string;
}

export interface EggConfig {
  id: string;
  position: Vec3;
  radius: number;
  label: string;
}

export interface BumperConfig {
  id: string;
  position: Vec3;
  radius: number;
  strength: number;
  cooldown: number;
  color: string;
  label: string;
}

export interface TrapdoorConfig {
  id: string;
  position: Vec3;
  size: Vec3;
  color: string;
  label: string;
  triggerDelay: number;
  openDuration: number;
  rotation?: Vec3;
}

export interface FanConfig {
  id: string;
  position: Vec3;
  size: Vec3;
  direction: Vec3;
  strength: number;
  liftFloor: number;
  color: string;
  label: string;
}

export interface PulseBeaconConfig {
  id: string;
  position: Vec3;
  radius: number;
  strength: number;
  pulseInterval: number;
  activeWindow: number;
  color: string;
  label: string;
  phase?: number;
}

export interface TeleporterConfig {
  id: string;
  position: Vec3;
  radius: number;
  targetId: string;
  exitVelocity: Vec3;
  color: string;
  label: string;
}

export interface FlowVolumeConfig {
  id: string;
  position: Vec3;
  size: Vec3;
  direction: Vec3;
  strength: number;
  color: string;
  label: string;
}

export interface MagnetConfig {
  id: string;
  position: Vec3;
  radius: number;
  strength: number;
  mode: "pull" | "push";
  color: string;
  label: string;
  axis?: "x" | "y" | "z";
  amplitude?: number;
  speed?: number;
  phase?: number;
}

export interface HazardConfig {
  id: string;
  min: Vec3;
  max: Vec3;
}

export interface GoalConfig {
  position: Vec3;
  radius: number;
}

export type RouteAtmosphereTheme = "neon" | "skyline" | "orbital";

export interface RouteAtmosphereConfig {
  theme: RouteAtmosphereTheme;
  skyTopColor: string;
  skyBottomColor: string;
  horizonColor: string;
  ambientColor: string;
  ambientIntensity: number;
  hemisphereSkyColor: string;
  hemisphereGroundColor: string;
  hemisphereIntensity: number;
  sunColor: string;
  sunIntensity: number;
  sunPosition: Vec3;
  fillColor: string;
  fillIntensity: number;
  fillPosition: Vec3;
  fogNear: number;
  fogFar: number;
  particleColor: string;
  particleCount: number;
  particleSize: number;
}

export interface RoutePosterConfig {
  banner: string;
  hook: string;
  motif: string;
  primaryColor: string;
  secondaryColor: string;
}

export interface CheckpointConfig {
  id: string;
  position: Vec3;
  respawnPosition?: Vec3;
  radius: number;
  label: string;
}

export interface MovingHazardConfig {
  id: string;
  basePosition: Vec3;
  size: Vec3;
  axis: "x" | "y" | "z";
  amplitude: number;
  speed: number;
  phase?: number;
  color: string;
  penaltyMs?: number;
  message?: string;
}

export interface LevelDefinition {
  id: string;
  name: string;
  chapter: CampaignTier;
  tagline: string;
  objective: string;
  mechanicTags: string[];
  introducedPowerups: PowerupType[];
  estimatedClearTimeMs: number;
  start: Vec3;
  checkpoint: Vec3;
  playerRadius: number;
  platforms: PlatformConfig[];
  movingPlatforms: MovingPlatformConfig[];
  pickups: PickupConfig[];
  powerups: PowerupConfig[];
  timeBonuses: TimeBonusConfig[];
  eggs: EggConfig[];
  bumpers: BumperConfig[];
  trapdoors: TrapdoorConfig[];
  fans: FanConfig[];
  pulseBeacons: PulseBeaconConfig[];
  teleporters: TeleporterConfig[];
  boostPads: BoostPadConfig[];
  flowVolumes: FlowVolumeConfig[];
  magnets: MagnetConfig[];
  hazards: HazardConfig[];
  checkpoints: CheckpointConfig[];
  movingHazards: MovingHazardConfig[];
  goal: GoalConfig;
  fallY: number;
  fogColor: string;
  atmosphere: RouteAtmosphereConfig;
  poster: RoutePosterConfig;
  medalTimes: MedalTargets;
}
