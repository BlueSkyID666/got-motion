import type {
  BoostPadConfig,
  BumperConfig,
  CampaignTier,
  CheckpointConfig,
  EggConfig,
  FanConfig,
  FlowVolumeConfig,
  HazardConfig,
  MagnetConfig,
  MovingHazardConfig,
  MovingPlatformConfig,
  PlatformConfig,
  PowerupConfig,
  PowerupType,
  PulseBeaconConfig,
  RouteAtmosphereTheme,
  TeleporterConfig,
  TimeBonusConfig,
  TrapdoorConfig,
} from "../game/content/level";
import type {
  SerializedLevelDefinition,
  SerializedLevelEditorState,
} from "../game/content/serialized/schema";

export type CollectionKey =
  | "platforms"
  | "movingPlatforms"
  | "pickups"
  | "powerups"
  | "timeBonuses"
  | "eggs"
  | "bumpers"
  | "trapdoors"
  | "fans"
  | "pulseBeacons"
  | "teleporters"
  | "boostPads"
  | "flowVolumes"
  | "magnets"
  | "hazards"
  | "checkpoints"
  | "movingHazards";

export type FieldType =
  | "text"
  | "textarea"
  | "number"
  | "color"
  | "select"
  | "vec3"
  | "string-list"
  | "multi-select";

export type TransformMode = "translate" | "rotate" | "scale";

export interface EditorFieldDescriptor {
  path: string;
  label: string;
  type: FieldType;
  step?: number;
  min?: number;
  placeholder?: string;
  options?: { label: string; value: string }[];
}

export interface CollectionSchema {
  label: string;
  fields: EditorFieldDescriptor[];
  createDefault(index: number): unknown;
  getTitle(entry: any, index: number): string;
}

const powerupOptions: { label: string; value: PowerupType }[] = [
  { label: "Super Jump", value: "superJump" },
  { label: "Super Bounce", value: "superBounce" },
  { label: "Gyrocopter", value: "gyrocopter" },
  { label: "Super Speed", value: "superSpeed" },
  { label: "Mega Marble", value: "megaMarble" },
  { label: "Shockwave", value: "shockwave" },
  { label: "Shock Absorber", value: "shockAbsorber" },
  { label: "Gravity Modifier", value: "gravityModifier" },
];

const chapterOptions: { label: string; value: CampaignTier }[] = [
  { label: "Beginner", value: "Beginner" },
  { label: "Intermediate", value: "Intermediate" },
  { label: "Advanced", value: "Advanced" },
];

const atmosphereOptions: { label: string; value: RouteAtmosphereTheme }[] = [
  { label: "Neon", value: "neon" },
  { label: "Skyline", value: "skyline" },
  { label: "Orbital", value: "orbital" },
];

const axisOptions = [
  { label: "X", value: "x" },
  { label: "Y", value: "y" },
  { label: "Z", value: "z" },
];

const magnetModeOptions = [
  { label: "Pull", value: "pull" },
  { label: "Push", value: "push" },
];

export const collectionOrder: CollectionKey[] = [
  "platforms",
  "movingPlatforms",
  "pickups",
  "powerups",
  "timeBonuses",
  "eggs",
  "bumpers",
  "trapdoors",
  "fans",
  "pulseBeacons",
  "teleporters",
  "boostPads",
  "flowVolumes",
  "magnets",
  "hazards",
  "checkpoints",
  "movingHazards",
];

function createId(prefix: string, index: number) {
  return `${prefix}-${index + 1}`;
}

export const levelFieldDescriptors: EditorFieldDescriptor[] = [
  { path: "id", label: "Level ID", type: "text" },
  { path: "name", label: "Name", type: "text" },
  { path: "chapter", label: "Chapter", type: "select", options: chapterOptions },
  { path: "tagline", label: "Tagline", type: "textarea" },
  { path: "objective", label: "Objective", type: "textarea" },
  { path: "mechanicTags", label: "Mechanic Tags", type: "string-list" },
  { path: "introducedPowerups", label: "Introduced Powerups", type: "multi-select", options: powerupOptions },
  { path: "estimatedClearTimeMs", label: "Estimated Clear (ms)", type: "number", step: 100 },
  { path: "start", label: "Spawn", type: "vec3", step: 0.25 },
  { path: "checkpoint", label: "Default Checkpoint", type: "vec3", step: 0.25 },
  { path: "playerRadius", label: "Player Radius", type: "number", step: 0.05, min: 0.1 },
  { path: "fallY", label: "Fall Y", type: "number", step: 0.5 },
  { path: "fogColor", label: "Fog Color", type: "color" },
];

export const posterFieldDescriptors: EditorFieldDescriptor[] = [
  { path: "poster.banner", label: "Banner", type: "text" },
  { path: "poster.hook", label: "Hook", type: "text" },
  { path: "poster.motif", label: "Motif", type: "textarea" },
  { path: "poster.primaryColor", label: "Primary Color", type: "color" },
  { path: "poster.secondaryColor", label: "Secondary Color", type: "color" },
];

export const atmosphereFieldDescriptors: EditorFieldDescriptor[] = [
  { path: "atmosphere.theme", label: "Theme", type: "select", options: atmosphereOptions },
  { path: "atmosphere.skyTopColor", label: "Sky Top", type: "color" },
  { path: "atmosphere.skyBottomColor", label: "Sky Bottom", type: "color" },
  { path: "atmosphere.horizonColor", label: "Horizon", type: "color" },
  { path: "atmosphere.ambientColor", label: "Ambient", type: "color" },
  { path: "atmosphere.ambientIntensity", label: "Ambient Intensity", type: "number", step: 0.05 },
  { path: "atmosphere.hemisphereSkyColor", label: "Hemisphere Sky", type: "color" },
  { path: "atmosphere.hemisphereGroundColor", label: "Hemisphere Ground", type: "color" },
  { path: "atmosphere.hemisphereIntensity", label: "Hemisphere Intensity", type: "number", step: 0.05 },
  { path: "atmosphere.sunColor", label: "Sun Color", type: "color" },
  { path: "atmosphere.sunIntensity", label: "Sun Intensity", type: "number", step: 0.05 },
  { path: "atmosphere.sunPosition", label: "Sun Position", type: "vec3", step: 0.5 },
  { path: "atmosphere.fillColor", label: "Fill Color", type: "color" },
  { path: "atmosphere.fillIntensity", label: "Fill Intensity", type: "number", step: 0.05 },
  { path: "atmosphere.fillPosition", label: "Fill Position", type: "vec3", step: 0.5 },
  { path: "atmosphere.fogNear", label: "Fog Near", type: "number", step: 1 },
  { path: "atmosphere.fogFar", label: "Fog Far", type: "number", step: 1 },
  { path: "atmosphere.particleColor", label: "Particle Color", type: "color" },
  { path: "atmosphere.particleCount", label: "Particle Count", type: "number", step: 10 },
  { path: "atmosphere.particleSize", label: "Particle Size", type: "number", step: 0.05 },
];

export const goalFieldDescriptors: EditorFieldDescriptor[] = [
  { path: "goal.position", label: "Goal Position", type: "vec3", step: 0.25 },
  { path: "goal.radius", label: "Goal Radius", type: "number", step: 0.05, min: 0.1 },
];

export const medalFieldDescriptors: EditorFieldDescriptor[] = [
  { path: "medalTimes.bronze", label: "Bronze", type: "number", step: 100 },
  { path: "medalTimes.silver", label: "Silver", type: "number", step: 100 },
  { path: "medalTimes.gold", label: "Gold", type: "number", step: 100 },
  { path: "medalTimes.ultra", label: "Ultra", type: "number", step: 100 }
];

export const editorFieldDescriptors: EditorFieldDescriptor[] = [
  { path: "editor.gridSize", label: "Grid Size", type: "number", step: 0.25, min: 0.25 },
  { path: "editor.cameraTarget", label: "Camera Target", type: "vec3", step: 0.5 },
  { path: "editor.campaignOrder", label: "Campaign Order", type: "number", step: 1 },
  { path: "editor.notes", label: "Notes", type: "textarea" },
];

export const collectionSchemas: Record<CollectionKey, CollectionSchema> = {
  platforms: {
    label: "Platforms",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "size", label: "Size", type: "vec3", step: 0.25, min: 0.1 },
      { path: "color", label: "Color", type: "color" },
      { path: "rotation", label: "Rotation", type: "vec3", step: 0.1 },
    ],
    createDefault(index) {
      const entry: PlatformConfig = {
        id: createId("platform", index),
        position: [0, 0.2, index * 8],
        size: [8, 0.8, 8],
        color: "#1a5f8b",
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Platform ${index + 1}`;
    },
  },
  movingPlatforms: {
    label: "Moving Platforms",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "basePosition", label: "Base Position", type: "vec3", step: 0.25 },
      { path: "size", label: "Size", type: "vec3", step: 0.25, min: 0.1 },
      { path: "color", label: "Color", type: "color" },
      { path: "axis", label: "Axis", type: "select", options: axisOptions },
      { path: "amplitude", label: "Amplitude", type: "number", step: 0.25 },
      { path: "speed", label: "Speed", type: "number", step: 0.1 },
      { path: "phase", label: "Phase", type: "number", step: 0.1 },
    ],
    createDefault(index) {
      const entry: MovingPlatformConfig = {
        id: createId("moving-platform", index),
        basePosition: [0, 2, index * 10],
        size: [6, 0.8, 6],
        color: "#2482b3",
        axis: "x",
        amplitude: 4,
        speed: 1,
        phase: 0,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Moving Platform ${index + 1}`;
    },
  },
  pickups: {
    label: "Pickups",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "radius", label: "Radius", type: "number", step: 0.05, min: 0.1 },
      { path: "energy", label: "Energy", type: "number", step: 1, min: 0 },
    ],
    createDefault(index) {
      return {
        id: createId("pickup", index),
        position: [0, 3, index * 8 + 4],
        radius: 2,
        energy: 32,
      };
    },
    getTitle(entry, index) {
      return entry.id || `Pickup ${index + 1}`;
    },
  },
  powerups: {
    label: "Powerups",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "type", label: "Type", type: "select", options: powerupOptions },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "radius", label: "Radius", type: "number", step: 0.05, min: 0.1 },
      { path: "label", label: "Label", type: "text" },
    ],
    createDefault(index) {
      const entry: PowerupConfig = {
        id: createId("powerup", index),
        type: "superJump",
        position: [0, 3, index * 8 + 6],
        radius: 2,
        label: "Super Jump",
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Powerup ${index + 1}`;
    },
  },
  timeBonuses: {
    label: "Time Bonuses",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "radius", label: "Radius", type: "number", step: 0.05, min: 0.1 },
      { path: "amountMs", label: "Amount (ms)", type: "number", step: 100, min: 100 },
      { path: "label", label: "Label", type: "text" },
    ],
    createDefault(index) {
      const entry: TimeBonusConfig = {
        id: createId("clock", index),
        position: [0, 3, index * 10 + 12],
        radius: 1.9,
        amountMs: 2000,
        label: "Time Travel +2s",
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Clock ${index + 1}`;
    },
  },
  eggs: {
    label: "Eggs",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "radius", label: "Radius", type: "number", step: 0.05, min: 0.1 },
      { path: "label", label: "Label", type: "text" },
    ],
    createDefault(index) {
      const entry: EggConfig = {
        id: createId("egg", index),
        position: [3, 4, index * 10 + 10],
        radius: 1.4,
        label: `Egg ${index + 1}`,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Egg ${index + 1}`;
    },
  },
  bumpers: {
    label: "Bumpers",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "radius", label: "Radius", type: "number", step: 0.05, min: 0.1 },
      { path: "strength", label: "Strength", type: "number", step: 1 },
      { path: "cooldown", label: "Cooldown", type: "number", step: 0.05, min: 0 },
      { path: "color", label: "Color", type: "color" },
      { path: "label", label: "Label", type: "text" },
    ],
    createDefault(index) {
      const entry: BumperConfig = {
        id: createId("bumper", index),
        position: [0, 2, index * 10 + 8],
        radius: 1.5,
        strength: 24,
        cooldown: 0.45,
        color: "#ff9d4b",
        label: `Bumper ${index + 1}`,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Bumper ${index + 1}`;
    },
  },
  trapdoors: {
    label: "Trapdoors",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "size", label: "Size", type: "vec3", step: 0.25, min: 0.1 },
      { path: "color", label: "Color", type: "color" },
      { path: "label", label: "Label", type: "text" },
      { path: "triggerDelay", label: "Trigger Delay", type: "number", step: 0.05, min: 0 },
      { path: "openDuration", label: "Open Duration", type: "number", step: 0.05, min: 0.05 },
      { path: "rotation", label: "Rotation", type: "vec3", step: 0.1 },
    ],
    createDefault(index) {
      const entry: TrapdoorConfig = {
        id: createId("trapdoor", index),
        position: [0, 0.2, index * 10 + 12],
        size: [8, 0.8, 8],
        color: "#8b4a21",
        label: `Trapdoor ${index + 1}`,
        triggerDelay: 0.35,
        openDuration: 1.25,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Trapdoor ${index + 1}`;
    },
  },
  fans: {
    label: "Fans",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "size", label: "Size", type: "vec3", step: 0.25, min: 0.1 },
      { path: "direction", label: "Direction", type: "vec3", step: 0.1 },
      { path: "strength", label: "Strength", type: "number", step: 0.5 },
      { path: "liftFloor", label: "Lift Floor", type: "number", step: 0.25 },
      { path: "color", label: "Color", type: "color" },
      { path: "label", label: "Label", type: "text" },
    ],
    createDefault(index) {
      const entry: FanConfig = {
        id: createId("fan", index),
        position: [0, 0.5, index * 12 + 12],
        size: [5, 4, 5],
        direction: [0, 1, 1],
        strength: 11,
        liftFloor: 5,
        color: "#6ff6ff",
        label: `Fan ${index + 1}`,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Fan ${index + 1}`;
    },
  },
  pulseBeacons: {
    label: "Pulse Beacons",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "radius", label: "Radius", type: "number", step: 0.05, min: 0.1 },
      { path: "strength", label: "Strength", type: "number", step: 1 },
      { path: "pulseInterval", label: "Interval", type: "number", step: 0.05, min: 0.1 },
      { path: "activeWindow", label: "Active Window", type: "number", step: 0.05, min: 0.05 },
      { path: "color", label: "Color", type: "color" },
      { path: "label", label: "Label", type: "text" },
      { path: "phase", label: "Phase", type: "number", step: 0.05 },
    ],
    createDefault(index) {
      const entry: PulseBeaconConfig = {
        id: createId("beacon", index),
        position: [0, 2, index * 12 + 14],
        radius: 2.5,
        strength: 18,
        pulseInterval: 1.5,
        activeWindow: 0.35,
        color: "#ff5b88",
        label: `Pulse Beacon ${index + 1}`,
        phase: 0,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Pulse Beacon ${index + 1}`;
    },
  },
  teleporters: {
    label: "Teleporters",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "radius", label: "Radius", type: "number", step: 0.05, min: 0.1 },
      { path: "targetId", label: "Target ID", type: "text" },
      { path: "exitVelocity", label: "Exit Velocity", type: "vec3", step: 0.1 },
      { path: "color", label: "Color", type: "color" },
      { path: "label", label: "Label", type: "text" },
    ],
    createDefault(index) {
      const entry: TeleporterConfig = {
        id: createId("teleporter", index),
        position: [0, 2, index * 14 + 12],
        radius: 2,
        targetId: index % 2 === 0 ? createId("teleporter", index + 1) : createId("teleporter", index - 1),
        exitVelocity: [0, 4, 10],
        color: "#a97cff",
        label: `Teleporter ${index + 1}`,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Teleporter ${index + 1}`;
    },
  },
  boostPads: {
    label: "Boost Pads",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "size", label: "Size", type: "vec3", step: 0.25, min: 0.1 },
      { path: "direction", label: "Direction", type: "vec3", step: 0.1 },
      { path: "strength", label: "Strength", type: "number", step: 0.5 },
      { path: "cooldown", label: "Cooldown", type: "number", step: 0.05, min: 0 },
      { path: "color", label: "Color", type: "color" },
    ],
    createDefault(index) {
      const entry: BoostPadConfig = {
        id: createId("boost-pad", index),
        position: [0, 0.35, index * 12 + 10],
        size: [4, 0.6, 4],
        direction: [0, 1, 1],
        strength: 18,
        cooldown: 0.7,
        color: "#ffe078",
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Boost Pad ${index + 1}`;
    },
  },
  flowVolumes: {
    label: "Flow Volumes",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "size", label: "Size", type: "vec3", step: 0.25, min: 0.1 },
      { path: "direction", label: "Direction", type: "vec3", step: 0.1 },
      { path: "strength", label: "Strength", type: "number", step: 0.5 },
      { path: "color", label: "Color", type: "color" },
      { path: "label", label: "Label", type: "text" },
    ],
    createDefault(index) {
      const entry: FlowVolumeConfig = {
        id: createId("flow", index),
        position: [0, 2, index * 12 + 10],
        size: [6, 5, 10],
        direction: [0, 0, 1],
        strength: 10,
        color: "#57dbff",
        label: `Flow Volume ${index + 1}`,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Flow Volume ${index + 1}`;
    },
  },
  magnets: {
    label: "Magnets",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "radius", label: "Radius", type: "number", step: 0.05, min: 0.1 },
      { path: "strength", label: "Strength", type: "number", step: 0.5 },
      { path: "mode", label: "Mode", type: "select", options: magnetModeOptions },
      { path: "color", label: "Color", type: "color" },
      { path: "label", label: "Label", type: "text" },
      { path: "axis", label: "Axis", type: "select", options: axisOptions },
      { path: "amplitude", label: "Amplitude", type: "number", step: 0.1 },
      { path: "speed", label: "Speed", type: "number", step: 0.1 },
      { path: "phase", label: "Phase", type: "number", step: 0.1 },
    ],
    createDefault(index) {
      const entry: MagnetConfig = {
        id: createId("magnet", index),
        position: [0, 2.5, index * 12 + 12],
        radius: 4,
        strength: 11,
        mode: "pull",
        color: "#ff7f6e",
        label: `Magnet ${index + 1}`,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Magnet ${index + 1}`;
    },
  },
  hazards: {
    label: "Hazards",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "min", label: "Min", type: "vec3", step: 0.25 },
      { path: "max", label: "Max", type: "vec3", step: 0.25 },
    ],
    createDefault(index) {
      const entry: HazardConfig = {
        id: createId("hazard", index),
        min: [-2, -2, index * 12 + 8],
        max: [2, 2, index * 12 + 12],
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Hazard ${index + 1}`;
    },
  },
  checkpoints: {
    label: "Checkpoints",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "position", label: "Position", type: "vec3", step: 0.25 },
      { path: "respawnPosition", label: "Respawn", type: "vec3", step: 0.25 },
      { path: "radius", label: "Radius", type: "number", step: 0.05, min: 0.1 },
      { path: "label", label: "Label", type: "text" },
    ],
    createDefault(index) {
      const entry: CheckpointConfig = {
        id: createId("checkpoint", index),
        position: [0, 2.5, index * 12 + 12],
        respawnPosition: [0, 2.25, index * 12 + 10],
        radius: 2.2,
        label: `Checkpoint ${index + 1}`,
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Checkpoint ${index + 1}`;
    },
  },
  movingHazards: {
    label: "Moving Hazards",
    fields: [
      { path: "id", label: "ID", type: "text" },
      { path: "basePosition", label: "Base Position", type: "vec3", step: 0.25 },
      { path: "size", label: "Size", type: "vec3", step: 0.25, min: 0.1 },
      { path: "axis", label: "Axis", type: "select", options: axisOptions },
      { path: "amplitude", label: "Amplitude", type: "number", step: 0.1 },
      { path: "speed", label: "Speed", type: "number", step: 0.1 },
      { path: "phase", label: "Phase", type: "number", step: 0.1 },
      { path: "color", label: "Color", type: "color" },
      { path: "penaltyMs", label: "Penalty (ms)", type: "number", step: 100 },
      { path: "message", label: "Message", type: "text" },
    ],
    createDefault(index) {
      const entry: MovingHazardConfig = {
        id: createId("moving-hazard", index),
        basePosition: [0, 1.5, index * 12 + 12],
        size: [4, 4, 4],
        axis: "x",
        amplitude: 4,
        speed: 1,
        phase: 0,
        color: "#ff6479",
        penaltyMs: 3000,
        message: "Hazard sweep.",
      };
      return entry;
    },
    getTitle(entry, index) {
      return entry.id || `Moving Hazard ${index + 1}`;
    },
  },
};

export function getCollectionEntries(level: SerializedLevelDefinition, collection: CollectionKey) {
  return level[collection] as unknown[];
}

export function createCollectionEntry(level: SerializedLevelDefinition, collection: CollectionKey) {
  return collectionSchemas[collection].createDefault(getCollectionEntries(level, collection).length);
}

export function getCollectionItemTitle(collection: CollectionKey, entry: unknown, index: number) {
  return collectionSchemas[collection].getTitle(entry, index);
}

export type RootSelectionKey = "level" | "goal" | "poster" | "atmosphere" | "medals" | "editor";

export const rootSelectionLabels: Record<RootSelectionKey, string> = {
  level: "Level Settings",
  goal: "Goal",
  poster: "Poster",
  atmosphere: "Atmosphere",
  medals: "Medals",
  editor: "Editor",
};

export function getRootFieldDescriptors(selection: RootSelectionKey): EditorFieldDescriptor[] {
  switch (selection) {
    case "goal":
      return goalFieldDescriptors;
    case "poster":
      return posterFieldDescriptors;
    case "atmosphere":
      return atmosphereFieldDescriptors;
    case "medals":
      return medalFieldDescriptors;
    case "editor":
      return editorFieldDescriptors;
    case "level":
    default:
      return levelFieldDescriptors;
  }
}

export function createLevelEditorDefaults(level: SerializedLevelDefinition): SerializedLevelEditorState {
  return {
    gridSize: level.editor.gridSize,
    cameraTarget: [...level.editor.cameraTarget],
    notes: level.editor.notes,
    campaignOrder: level.editor.campaignOrder,
  };
}
