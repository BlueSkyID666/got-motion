import { describe, expect, it } from "vitest";
import { campaignLevels } from "../../src/game/content/campaignLevels";
import { validateCampaignLevels } from "../../src/game/content/validateLevels";
import { serializedLevelRegistry } from "../../src/game/content/serialized/registry";
import {
  createEmptySerializedLevel,
  deserializeSerializedLevel,
  validateSerializedLevelDefinition,
} from "../../src/game/content/serialized/schema";
import { validateForgeLevel } from "../../src/forge/validation";

const collections = [
  "platforms", "movingPlatforms", "pickups", "powerups", "timeBonuses", "eggs", "bumpers",
  "trapdoors", "fans", "pulseBeacons", "teleporters", "boostPads", "flowVolumes", "magnets",
  "hazards", "checkpoints", "movingHazards",
] as const;

describe("campaign levels", () => {
  it("ships 12 routes with unique ids, starting with Bounce Foundry", () => {
    expect(campaignLevels).toHaveLength(12);
    expect(campaignLevels[0].id).toBe("bounce-foundry");
    expect(new Set(campaignLevels.map((level) => level.id)).size).toBe(12);
  });

  it.each(campaignLevels.map((level) => [level.id, level] as const))("%s has a sane layout", (_id, level) => {
    // Medal targets get harder from bronze to ultra.
    const { bronze, silver, gold, ultra } = level.medalTimes;
    expect(ultra).toBeLessThan(gold);
    expect(gold).toBeLessThan(silver);
    expect(silver).toBeLessThan(bronze);

    // The route needs somewhere to stand and something to reach.
    expect(level.platforms.length).toBeGreaterThan(0);
    expect(level.pickups.length).toBeGreaterThan(0);
    expect(level.goal.radius).toBeGreaterThan(0);

    // Falling is detected below the starting point and the goal.
    expect(level.fallY).toBeLessThan(level.start[1]);
    expect(level.fallY).toBeLessThan(level.goal.position[1]);

    // Object ids are unique within each collection.
    for (const key of collections) {
      const ids = (level[key] as Array<{ id: string }>).map((entry) => entry.id);
      expect(new Set(ids).size, `${level.id}.${key} has duplicate ids`).toBe(ids.length);
    }

    // Every coordinate is a real number.
    const coordinates = JSON.stringify(level);
    expect(coordinates).not.toMatch(/null|NaN|Infinity/);
  });

  it("rejects a campaign with duplicate level ids", () => {
    expect(() => validateCampaignLevels([campaignLevels[0], campaignLevels[0]])).toThrow(/duplicate/);
  });
});

describe("serialized .level.json files", () => {
  it.each(serializedLevelRegistry.map((record) => [record.sourcePath, record] as const))(
    "%s validates and survives a JSON round trip",
    (_name, record) => {
      const json = JSON.parse(JSON.stringify(record.serialized));
      const validated = validateSerializedLevelDefinition(json);
      expect(validated).toEqual(record.serialized);
      expect(deserializeSerializedLevel(json).id).toBe(record.level.id);
    },
  );

  it("rejects malformed level files with a useful message", () => {
    expect(() => validateSerializedLevelDefinition(null)).toThrow();
    expect(() => validateSerializedLevelDefinition({ id: "x" })).toThrow();
    const broken = JSON.parse(JSON.stringify(serializedLevelRegistry[0].serialized));
    broken.start = [0, "high", 0];
    expect(() => validateSerializedLevelDefinition(broken)).toThrow();
  });

  it("creates an empty level that passes the schema", () => {
    const empty = createEmptySerializedLevel();
    expect(() => validateSerializedLevelDefinition(JSON.parse(JSON.stringify(empty)))).not.toThrow();
  });
});

describe("Forge validation", () => {
  it("reports shipped levels as playable", () => {
    for (const record of serializedLevelRegistry) {
      const result = validateForgeLevel(record.serialized);
      expect(result, result.messages.join("; ")).toMatchObject({ schemaValid: true, playable: true });
    }
  });

  it("explains why a broken level is not playable", () => {
    const broken = { ...createEmptySerializedLevel(), start: "nowhere" } as never;
    const result = validateForgeLevel(broken);
    expect(result.schemaValid).toBe(false);
    expect(result.playable).toBe(false);
    expect(result.messages[0]).toMatch(/^Schema:/);
  });
});
