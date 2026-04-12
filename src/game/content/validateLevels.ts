import type { LevelDefinition } from "./types";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) {
    throw new Error(`Level validation failed: ${message}`);
  }
}

function validateUniqueIds(level: LevelDefinition, label: string, ids: string[]) {
  const seen = new Set<string>();

  ids.forEach((id) => {
    assert(!seen.has(id), `${level.id} has duplicate ${label} id "${id}"`);
    seen.add(id);
  });
}

export function validateCampaignLevels(levels: LevelDefinition[]): LevelDefinition[] {
  const levelIds = levels.map((level) => level.id);
  validateUniqueIds(
    {
      id: "campaign",
      name: "Campaign",
      chapter: "Beginner",
      tagline: "",
      objective: "",
      mechanicTags: [],
      introducedPowerups: [],
      estimatedClearTimeMs: 0,
      start: [0, 0, 0],
      checkpoint: [0, 0, 0],
      playerRadius: 1,
      platforms: [],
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
      goal: { position: [0, 0, 0], radius: 1 },
      fallY: 0,
      fogColor: "#000000",
      atmosphere: {
        theme: "neon",
        skyTopColor: "#000000",
        skyBottomColor: "#000000",
        horizonColor: "#000000",
        ambientColor: "#000000",
        ambientIntensity: 0,
        hemisphereSkyColor: "#000000",
        hemisphereGroundColor: "#000000",
        hemisphereIntensity: 0,
        sunColor: "#000000",
        sunIntensity: 0,
        sunPosition: [0, 0, 0],
        fillColor: "#000000",
        fillIntensity: 0,
        fillPosition: [0, 0, 0],
        fogNear: 0,
        fogFar: 0,
        particleColor: "#000000",
        particleCount: 0,
        particleSize: 0,
      },
      poster: {
        banner: "",
        hook: "",
        motif: "",
        primaryColor: "#000000",
        secondaryColor: "#000000",
      },
      medalTimes: {
        bronze: 0,
        silver: 0,
        gold: 0,
        ultra: 0,
      },
    },
    "level",
    levelIds,
  );

  levels.forEach((level) => {
    assert(
      level.medalTimes.bronze > level.medalTimes.silver &&
        level.medalTimes.silver > level.medalTimes.gold &&
        level.medalTimes.gold > level.medalTimes.ultra,
      `${level.id} medal times must descend bronze > silver > gold > ultra`,
    );
    assert(level.goal.radius > 0, `${level.id} goal radius must be positive`);
    assert(level.playerRadius > 0, `${level.id} player radius must be positive`);
    assert(level.mechanicTags.length > 0, `${level.id} must declare at least one mechanic tag`);
    assert(level.estimatedClearTimeMs > 0, `${level.id} estimated clear time must be positive`);

    validateUniqueIds(level, "platform", level.platforms.map((entry) => entry.id));
    validateUniqueIds(level, "moving platform", level.movingPlatforms.map((entry) => entry.id));
    validateUniqueIds(level, "pickup", level.pickups.map((entry) => entry.id));
    validateUniqueIds(level, "powerup", level.powerups.map((entry) => entry.id));
    validateUniqueIds(level, "time bonus", level.timeBonuses.map((entry) => entry.id));
    validateUniqueIds(level, "egg", level.eggs.map((entry) => entry.id));
    validateUniqueIds(level, "bumper", level.bumpers.map((entry) => entry.id));
    validateUniqueIds(level, "trapdoor", level.trapdoors.map((entry) => entry.id));
    validateUniqueIds(level, "fan", level.fans.map((entry) => entry.id));
    validateUniqueIds(level, "pulse beacon", level.pulseBeacons.map((entry) => entry.id));
    validateUniqueIds(level, "teleporter", level.teleporters.map((entry) => entry.id));
    validateUniqueIds(level, "boost pad", level.boostPads.map((entry) => entry.id));
    validateUniqueIds(level, "flow volume", level.flowVolumes.map((entry) => entry.id));
    validateUniqueIds(level, "magnet", level.magnets.map((entry) => entry.id));
    validateUniqueIds(level, "hazard", level.hazards.map((entry) => entry.id));
    validateUniqueIds(level, "checkpoint", level.checkpoints.map((entry) => entry.id));
    validateUniqueIds(level, "moving hazard", level.movingHazards.map((entry) => entry.id));

    const teleporterIds = new Set(level.teleporters.map((entry) => entry.id));
    const levelPowerupTypes = new Set(level.powerups.map((entry) => entry.type));
    level.teleporters.forEach((teleporter) => {
      assert(
        teleporterIds.has(teleporter.targetId),
        `${level.id} teleporter "${teleporter.id}" targets missing id "${teleporter.targetId}"`,
      );
    });
    level.introducedPowerups.forEach((powerupType) => {
      assert(
        levelPowerupTypes.has(powerupType),
        `${level.id} metadata references introduced powerup "${powerupType}" without an authored pickup`,
      );
    });
  });

  return levels;
}
