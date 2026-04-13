import type {
  CampaignTier,
  LevelDefinition,
  MedalTargets,
  PowerupType,
  RoutePosterConfig,
} from "./types";
import { loadRequestedDraftRuntimeLevel } from "./serialized/draft";
import {
  deserializeSerializedLevel,
  type SerializedLevelDefinition,
  validateSerializedLevelDefinition,
} from "./serialized/schema";

export interface CampaignLevelSummary {
  id: string;
  name: string;
  chapter: CampaignTier;
  tagline: string;
  objective: string;
  mechanicTags: string[];
  introducedPowerups: PowerupType[];
  estimatedClearTimeMs: number;
  poster: RoutePosterConfig;
  medalTimes: MedalTargets;
  eggIds: string[];
}

interface SerializedCatalogRecord {
  sourcePath: string;
  serialized: SerializedLevelDefinition;
  summary: CampaignLevelSummary;
}

function summarizeLevel(
  level: Pick<
    LevelDefinition,
    | "id"
    | "name"
    | "chapter"
    | "tagline"
    | "objective"
    | "mechanicTags"
    | "introducedPowerups"
    | "estimatedClearTimeMs"
    | "poster"
    | "medalTimes"
    | "eggs"
  >,
): CampaignLevelSummary {
  return {
    id: level.id,
    name: level.name,
    chapter: level.chapter,
    tagline: level.tagline,
    objective: level.objective,
    mechanicTags: [...level.mechanicTags],
    introducedPowerups: [...level.introducedPowerups],
    estimatedClearTimeMs: level.estimatedClearTimeMs,
    poster: {
      ...level.poster,
    },
    medalTimes: {
      ...level.medalTimes,
    },
    eggIds: level.eggs.map((egg) => egg.id),
  };
}

function sortSerializedRecords(left: SerializedCatalogRecord, right: SerializedCatalogRecord) {
  return (
    left.serialized.editor.campaignOrder - right.serialized.editor.campaignOrder ||
    left.summary.name.localeCompare(right.summary.name) ||
    left.sourcePath.localeCompare(right.sourcePath)
  );
}

const serializedLevelModules = import.meta.glob("./serialized/levels/*.level.json", {
  eager: true,
  import: "default",
}) as Record<string, unknown>;

const serializedLevelLoaders = import.meta.glob("./serialized/levels/*.level.json", {
  import: "default",
}) as Record<string, () => Promise<unknown>>;

const serializedCatalogRecords = Object.entries(serializedLevelModules)
  .map(([sourcePath, raw]) => {
    const serialized = validateSerializedLevelDefinition(raw);
    return {
      sourcePath,
      serialized,
      summary: summarizeLevel(serialized),
    };
  })
  .sort(sortSerializedRecords);

const serializedCatalogRecordById = new Map(
  serializedCatalogRecords.map((record) => [record.summary.id, record]),
);

const builtInLevelSummaries: CampaignLevelSummary[] = [
  {
    id: "launch-lift",
    name: "Launch Lift",
    chapter: "Beginner",
    tagline: "A short rise route that teaches Super Jump and boost-pad trust without piling on hazards.",
    objective:
      "Collect the opening core, load Super Jump, clear the lift pad, then ride the upper boost into the finish lane.",
    mechanicTags: ["tutorial", "super jump", "boost pad", "vertical read"],
    introducedPowerups: ["superJump"],
    estimatedClearTimeMs: 22000,
    poster: {
      banner: "Lift Line",
      hook: "Trust the pad.",
      motif: "clean vertical neon launch lane with a bright lift vector",
      primaryColor: "#71e7ff",
      secondaryColor: "#ffe0a8",
    },
    medalTimes: {
      bronze: 25000,
      silver: 21500,
      gold: 18500,
      ultra: 16000,
    },
    eggIds: ["lift-egg"],
  },
  {
    id: "cushion-drop",
    name: "Cushion Drop",
    chapter: "Beginner",
    tagline: "A short descent route that teaches Shock Absorber through a deliberate vertical drop.",
    objective:
      "Collect the opening core, load Shock Absorber, commit to the deep drop, then sprint the lower lane into the finish.",
    mechanicTags: ["tutorial", "shock absorber", "fall recovery", "drop route"],
    introducedPowerups: ["shockAbsorber"],
    estimatedClearTimeMs: 22000,
    poster: {
      banner: "Soft Landing",
      hook: "Commit to the fall.",
      motif: "sunset skyline drop shaft and shock-absorber lane",
      primaryColor: "#ffbc86",
      secondaryColor: "#7abfff",
    },
    medalTimes: {
      bronze: 26000,
      silver: 22500,
      gold: 19500,
      ultra: 17000,
    },
    eggIds: ["drop-egg"],
  },
  {
    id: "beacon-bend",
    name: "Beacon Bend",
    chapter: "Beginner",
    tagline: "A compact neon bend that teaches flow control, speed boosts, and a fan-assisted finish.",
    objective:
      "Collect the opening cores, ride the flow ribbon through the bend, tap Super Speed, then clear the fan lift into the finish terrace.",
    mechanicTags: ["flow volume", "speed pickup", "fan lift", "soft bend"],
    introducedPowerups: ["superSpeed"],
    estimatedClearTimeMs: 28000,
    poster: {
      banner: "Beacon Bend",
      hook: "Follow the glow.",
      motif: "a neon ribbon bend with a fan-lit finish",
      primaryColor: "#68ecff",
      secondaryColor: "#ffdd9e",
    },
    medalTimes: {
      bronze: 31000,
      silver: 26500,
      gold: 23000,
      ultra: 20000,
    },
    eggIds: ["beacon-egg"],
  },
  {
    id: "gravity-arc",
    name: "Gravity Arc",
    chapter: "Intermediate",
    tagline: "A floating bridge route built to teach Gravity Modifier as a carry-and-correct tool.",
    objective:
      "Load Gravity Modifier, stretch the air time across the split arc, then reconnect to the upper lane and close with a clean finish.",
    mechanicTags: ["tutorial", "gravity modifier", "air correction", "split arc"],
    introducedPowerups: ["gravityModifier"],
    estimatedClearTimeMs: 30000,
    poster: {
      banner: "Air Curve",
      hook: "Float the bridge.",
      motif: "orbital bridge arc and gravity-bent split lanes",
      primaryColor: "#7ce7ff",
      secondaryColor: "#c4f3ff",
    },
    medalTimes: {
      bronze: 34000,
      silver: 29500,
      gold: 25500,
      ultra: 22500,
    },
    eggIds: ["arc-egg"],
  },
  {
    id: "neon-ascent",
    name: "Neon Ascent",
    chapter: "Intermediate",
    tagline: "Warm-up route with a cleaner opening, a readable relay-fan handoff, and a stronger launch finish.",
    objective:
      "Collect three flow cores, use Super Bounce after Drift Gate to line up the vector fan and relay gate, then convert the magnet, surge pad, and launch deck into a clean finish.",
    mechanicTags: ["trapdoor opener", "checkpoint intro", "blast launch", "fan carry", "magnet redirect"],
    introducedPowerups: ["superJump", "superBounce", "shockwave"],
    estimatedClearTimeMs: 36000,
    poster: {
      banner: "Sky Relay",
      hook: "Climb the beam.",
      motif: "neon city relay gate, vector fan, and surge finish",
      primaryColor: "#18d9ff",
      secondaryColor: "#ffb56f",
    },
    medalTimes: {
      bronze: 50000,
      silver: 43000,
      gold: 38500,
      ultra: 34500,
    },
    eggIds: ["neon-egg"],
  },
  {
    id: "relay-spiral",
    name: "Relay Spiral",
    chapter: "Intermediate",
    tagline: "A relay route that teaches gyrocopter carry through a teleporter spiral.",
    objective:
      "Grab the opening core, load Gyrocopter, float into the relay gate, then stabilize through the upper spiral and finish clean.",
    mechanicTags: ["gyrocopter", "teleporter relay", "air hold", "upper spiral"],
    introducedPowerups: ["gyrocopter"],
    estimatedClearTimeMs: 34000,
    poster: {
      banner: "Relay Spiral",
      hook: "Ride the gate.",
      motif: "teleporter spiral above a dusk skyline",
      primaryColor: "#87edff",
      secondaryColor: "#ffbf82",
    },
    medalTimes: {
      bronze: 38000,
      silver: 33000,
      gold: 29000,
      ultra: 25000,
    },
    eggIds: ["relay-egg"],
  },
  {
    id: "signal-fork",
    name: "Signal Fork",
    chapter: "Intermediate",
    tagline: "A skyline split route with teleporter choices, magnet pressure, and one clean gyrocopter lane.",
    objective:
      "Collect the fork cores, load Gyrocopter, pick the correct teleporter branch, then thread the magnet exit into the upper finish.",
    mechanicTags: ["gyrocopter", "teleporter fork", "magnet lane", "branch read"],
    introducedPowerups: ["gyrocopter"],
    estimatedClearTimeMs: 36000,
    poster: {
      banner: "Signal Fork",
      hook: "Choose the clean line.",
      motif: "a forked skyline relay with magnet hum",
      primaryColor: "#a6f7ff",
      secondaryColor: "#ffb978",
    },
    medalTimes: {
      bronze: 41000,
      silver: 35000,
      gold: 30500,
      ultra: 26500,
    },
    eggIds: ["fork-egg"],
  },
  {
    id: "skyline-switchbacks",
    name: "Skyline Switchbacks",
    chapter: "Advanced",
    tagline: "Lateral cuts through a dusk skyline with a faster bridge opener and a tighter return finish.",
    objective:
      "Chain the three side-route cores, settle the opening switchback cut, then convert the surge pad and return lane into a clean finish.",
    mechanicTags: ["switchbacks", "bridge opener", "surge finish", "return-lane read", "speed carry"],
    introducedPowerups: ["gyrocopter", "superSpeed", "shockAbsorber"],
    estimatedClearTimeMs: 47000,
    poster: {
      banner: "Dusk Cut",
      hook: "Snap the return.",
      motif: "switchback bridges and a dusk return-lane finish",
      primaryColor: "#ffb876",
      secondaryColor: "#8af5ff",
    },
    medalTimes: {
      bronze: 27000,
      silver: 23000,
      gold: 20000,
      ultra: 17500,
    },
    eggIds: ["skyline-egg"],
  },
  {
    id: "orbital-drop",
    name: "Orbital Drop",
    chapter: "Advanced",
    tagline: "A faster final route with orbital drops, steeper vertical rhythm, and a compressed surge finish.",
    objective:
      "Collect four cores, stay composed through the opening descent, then convert the orbital surge into a clean finish before the route breaks away.",
    mechanicTags: ["vertical descent", "orbital drops", "surge finish", "transfer read", "speed carry"],
    introducedPowerups: ["megaMarble", "gravityModifier", "shockAbsorber"],
    estimatedClearTimeMs: 52000,
    poster: {
      banner: "Orbit Fall",
      hook: "Hold the descent.",
      motif: "vertical orbital platforms and a compressed surge finish",
      primaryColor: "#b8e5ff",
      secondaryColor: "#6ecfff",
    },
    medalTimes: {
      bronze: 35000,
      silver: 30000,
      gold: 26500,
      ultra: 22500,
    },
    eggIds: ["orbital-egg"],
  },
  {
    id: "crown-cascade",
    name: "Crown Cascade",
    chapter: "Advanced",
    tagline: "An upper-crown route built around magnet redirects, trapdoor timing, and a final fan cascade.",
    objective:
      "Collect the crown cores, time the trapdoor chain, then use the magnet redirect and upper fan cascade to close the final crown.",
    mechanicTags: ["advanced", "magnet redirect", "trapdoor timing", "fan cascade", "late commit"],
    introducedPowerups: ["superSpeed", "megaMarble", "gravityModifier"],
    estimatedClearTimeMs: 56000,
    poster: {
      banner: "Final Crown",
      hook: "Chain the upper lane.",
      motif: "magnet crowns, trapdoor cascades, and fan finish",
      primaryColor: "#9aeaff",
      secondaryColor: "#ffb977",
    },
    medalTimes: {
      bronze: 43000,
      silver: 37500,
      gold: 33000,
      ultra: 28500,
    },
    eggIds: ["crown-egg"],
  },
  {
    id: "aurora-meridian",
    name: "Aurora Meridian",
    chapter: "Advanced",
    tagline: "An aurora-lit endgame route with pulse beacons, trapdoors, magnets, and a high turn into the crown.",
    objective:
      "Collect four cores, ride the opening trapdoor chain, time the pulse beacon, cross the magnet span, then commit to the gravity turn into the final crown.",
    mechanicTags: ["pulse beacon", "trapdoor timing", "magnet turn", "gravity modifier", "late crown"],
    introducedPowerups: ["shockAbsorber", "gravityModifier"],
    estimatedClearTimeMs: 59000,
    poster: {
      banner: "Aurora Meridian",
      hook: "Cut the aurora line.",
      motif: "aurora-lit orbital spine with a gravity turn finish",
      primaryColor: "#9df6ff",
      secondaryColor: "#c4a4ff",
    },
    medalTimes: {
      bronze: 47000,
      silver: 41000,
      gold: 36000,
      ultra: 31000,
    },
    eggIds: ["aurora-egg"],
  },
];

const builtInLevelLoaders = new Map<string, () => Promise<LevelDefinition>>([
  ["launch-lift", () => import("./levels/launchLift").then((module) => module.launchLiftLevel)],
  ["cushion-drop", () => import("./levels/cushionDrop").then((module) => module.cushionDropLevel)],
  ["beacon-bend", () => import("./levels/beaconBend").then((module) => module.beaconBendLevel)],
  ["gravity-arc", () => import("./levels/gravityArc").then((module) => module.gravityArcLevel)],
  ["neon-ascent", () => import("./levels/neonAscent").then((module) => module.neonAscentLevel)],
  ["relay-spiral", () => import("./levels/relaySpiral").then((module) => module.relaySpiralLevel)],
  ["signal-fork", () => import("./levels/signalFork").then((module) => module.signalForkLevel)],
  [
    "skyline-switchbacks",
    () => import("./levels/skylineSwitchbacks").then((module) => module.skylineSwitchbacksLevel),
  ],
  ["orbital-drop", () => import("./levels/orbitalDrop").then((module) => module.orbitalDropLevel)],
  ["crown-cascade", () => import("./levels/crownCascade").then((module) => module.crownCascadeLevel)],
  [
    "aurora-meridian",
    () => import("./levels/auroraMeridian").then((module) => module.auroraMeridianLevel),
  ],
]);

const draftPreviewLevel = loadRequestedDraftRuntimeLevel();
const bounceFoundryRecord = serializedCatalogRecordById.get("bounce-foundry");

if (!draftPreviewLevel && !bounceFoundryRecord) {
  throw new Error('Missing required serialized level "bounce-foundry".');
}

const customSerializedRecords = serializedCatalogRecords.filter(
  (record) => record.summary.id !== "bounce-foundry",
);

const campaignLevelRuntimeCache = new Map<string, LevelDefinition | null>();
const campaignLevelRuntimePromiseCache = new Map<string, Promise<LevelDefinition | null>>();

export const campaignLevelCatalog: CampaignLevelSummary[] = draftPreviewLevel
  ? [summarizeLevel(draftPreviewLevel)]
  : [
      bounceFoundryRecord!.summary,
      ...builtInLevelSummaries,
      ...customSerializedRecords.map((record) => record.summary),
    ];

async function resolveCampaignLevelRuntime(levelId: string): Promise<LevelDefinition | null> {
  if (draftPreviewLevel) {
    return draftPreviewLevel.id === levelId ? draftPreviewLevel : null;
  }

  const builtInLoader = builtInLevelLoaders.get(levelId);
  if (builtInLoader) {
    return builtInLoader();
  }

  const serializedRecord = serializedCatalogRecordById.get(levelId);
  if (!serializedRecord) {
    return null;
  }

  const serializedLoader = serializedLevelLoaders[serializedRecord.sourcePath];
  if (!serializedLoader) {
    return deserializeSerializedLevel(serializedRecord.serialized);
  }

  return deserializeSerializedLevel(
    validateSerializedLevelDefinition(await serializedLoader()),
  );
}

export async function loadCampaignLevelRuntime(levelId: string): Promise<LevelDefinition | null> {
  if (campaignLevelRuntimeCache.has(levelId)) {
    return campaignLevelRuntimeCache.get(levelId) ?? null;
  }

  const existingPromise = campaignLevelRuntimePromiseCache.get(levelId);
  if (existingPromise) {
    return existingPromise;
  }

  const runtimePromise = resolveCampaignLevelRuntime(levelId).then((level) => {
    campaignLevelRuntimeCache.set(levelId, level);
    campaignLevelRuntimePromiseCache.delete(levelId);
    return level;
  });
  campaignLevelRuntimePromiseCache.set(levelId, runtimePromise);
  return runtimePromise;
}
