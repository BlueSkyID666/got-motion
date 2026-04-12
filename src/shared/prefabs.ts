import type { Vec3 } from "../game/content/level";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";
import type { CollectionKey } from "./objectSchema";

export type EditorPrefabCategory = "Layout" | "Progression" | "Traversal" | "Hazards";

export interface EditorPrefabDefinition {
  id: string;
  category: EditorPrefabCategory;
  label: string;
  description: string;
  apply(level: SerializedLevelDefinition, anchor: Vec3): string | null;
}

function withOffset(anchor: Vec3, x: number, y: number, z: number): Vec3 {
  return [anchor[0] + x, anchor[1] + y, anchor[2] + z];
}

function nextToken(level: SerializedLevelDefinition, collection: CollectionKey) {
  return `${collection}:${level[collection].length}`;
}

function nextCollectionId(
  level: SerializedLevelDefinition,
  collection: CollectionKey,
  prefix: string,
) {
  return `${prefix}-${level[collection].length + 1}`;
}

function addPlatform(
  level: SerializedLevelDefinition,
  anchor: Vec3,
  options: {
    offset: Vec3;
    size: Vec3;
    color: string;
    rotation?: Vec3;
  },
) {
  level.platforms.push({
    id: nextCollectionId(level, "platforms", "platform"),
    position: withOffset(anchor, options.offset[0], options.offset[1], options.offset[2]),
    size: options.size,
    color: options.color,
    rotation: options.rotation,
  });
}

function addMovingPlatform(
  level: SerializedLevelDefinition,
  anchor: Vec3,
  options: {
    offset: Vec3;
    size: Vec3;
    color: string;
    axis: "x" | "y" | "z";
    amplitude: number;
    speed: number;
    phase?: number;
  },
) {
  level.movingPlatforms.push({
    id: nextCollectionId(level, "movingPlatforms", "moving-platform"),
    basePosition: withOffset(anchor, options.offset[0], options.offset[1], options.offset[2]),
    size: options.size,
    color: options.color,
    axis: options.axis,
    amplitude: options.amplitude,
    speed: options.speed,
    phase: options.phase,
  });
}

export const editorPrefabs: EditorPrefabDefinition[] = [
  {
    id: "straight-run",
    category: "Layout",
    label: "Straight Run",
    description: "Three quick deck segments for blocking out a clean beginner lane.",
    apply(level, anchor) {
      const token = nextToken(level, "platforms");
      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [10, 0.8, 12], color: "#1e638e" });
      addPlatform(level, anchor, { offset: [0, 0.2, 14], size: [10, 0.8, 12], color: "#226f9e" });
      addPlatform(level, anchor, { offset: [0, 0.2, 28], size: [10, 0.8, 12], color: "#287bad" });
      return token;
    },
  },
  {
    id: "starter-sprint",
    category: "Progression",
    label: "Starter Sprint",
    description: "Five-beat opener with a pickup, checkpoint, and clock for route pacing.",
    apply(level, anchor) {
      const checkpointToken = nextToken(level, "checkpoints");
      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [12, 0.8, 12], color: "#1b5c81" });
      addPlatform(level, anchor, { offset: [0, 0.2, 14], size: [10, 0.8, 10], color: "#236a90" });
      addPlatform(level, anchor, { offset: [0, 1.4, 28], size: [10, 0.8, 10], color: "#27759c" });
      addPlatform(level, anchor, { offset: [0, 3.4, 42], size: [12, 0.8, 12], color: "#2b7fa9" });
      addPlatform(level, anchor, { offset: [0, 3.4, 56], size: [14, 0.8, 14], color: "#1f587d" });
      level.pickups.push({
        id: nextCollectionId(level, "pickups", "pickup"),
        position: withOffset(anchor, 0, 3.3, 13.8),
        radius: 2,
        energy: 30,
      });
      level.checkpoints.push({
        id: nextCollectionId(level, "checkpoints", "checkpoint"),
        position: withOffset(anchor, 0, 4.4, 42),
        respawnPosition: withOffset(anchor, 0, 4, 40.5),
        radius: 2.3,
        label: `Checkpoint ${level.checkpoints.length + 1}`,
      });
      level.timeBonuses.push({
        id: nextCollectionId(level, "timeBonuses", "time-bonus"),
        position: withOffset(anchor, 0, 6.1, 56),
        radius: 1.85,
        amountMs: 2000,
        label: "Time Travel +2s",
      });
      return checkpointToken;
    },
  },
  {
    id: "stair-climb",
    category: "Layout",
    label: "Stair Climb",
    description: "A stepped platform staircase with a pickup on the high landing.",
    apply(level, anchor) {
      const token = nextToken(level, "platforms");
      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [8, 0.8, 8], color: "#1c5878" });
      addPlatform(level, anchor, { offset: [0, 1.8, 10], size: [8, 0.8, 8], color: "#23678b" });
      addPlatform(level, anchor, { offset: [0, 3.6, 20], size: [8, 0.8, 8], color: "#29759d" });
      addPlatform(level, anchor, { offset: [0, 5.8, 30], size: [10, 0.8, 10], color: "#2d83ae" });
      level.pickups.push({
        id: nextCollectionId(level, "pickups", "pickup"),
        position: withOffset(anchor, 0, 8.5, 30),
        radius: 2,
        energy: 28,
      });
      return token;
    },
  },
  {
    id: "checkpoint-pocket",
    category: "Progression",
    label: "Checkpoint Pocket",
    description: "Landing pad with a core pickup and checkpoint ring for route recovery.",
    apply(level, anchor) {
      const checkpointToken = nextToken(level, "checkpoints");
      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [12, 0.8, 12], color: "#1d597d" });
      level.pickups.push({
        id: nextCollectionId(level, "pickups", "pickup"),
        position: withOffset(anchor, 0, 3.2, -1.2),
        radius: 2,
        energy: 32,
      });
      level.checkpoints.push({
        id: nextCollectionId(level, "checkpoints", "checkpoint"),
        position: withOffset(anchor, 0, 3, 1.4),
        respawnPosition: withOffset(anchor, 0, 2.25, -1.2),
        radius: 2.2,
        label: `Checkpoint ${level.checkpoints.length + 1}`,
      });
      return checkpointToken;
    },
  },
  {
    id: "boost-gap",
    category: "Traversal",
    label: "Boost Gap",
    description: "Approach deck, launch pad, and landing deck for a simple jump line.",
    apply(level, anchor) {
      const token = nextToken(level, "boostPads");
      addPlatform(level, anchor, { offset: [0, 0.2, -8], size: [8, 0.8, 8], color: "#165b81" });
      addPlatform(level, anchor, { offset: [0, 4.5, 14], size: [10, 0.8, 10], color: "#236b90" });
      level.boostPads.push({
        id: nextCollectionId(level, "boostPads", "boost-pad"),
        position: withOffset(anchor, 0, 0.35, -2),
        size: [4.5, 0.6, 4.5],
        direction: [0, 1, 1],
        strength: 20,
        cooldown: 0.75,
        color: "#ffe07c",
      });
      return token;
    },
  },
  {
    id: "moving-platform-ladder",
    category: "Traversal",
    label: "Moving Platform Ladder",
    description: "Two oscillating movers bridging to a higher deck for rhythm timing.",
    apply(level, anchor) {
      const token = nextToken(level, "movingPlatforms");
      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [10, 0.8, 10], color: "#1a5b7b" });
      addMovingPlatform(level, anchor, {
        offset: [-4, 3, 12],
        size: [5, 0.8, 5],
        color: "#2a82b1",
        axis: "x",
        amplitude: 4,
        speed: 1.1,
      });
      addMovingPlatform(level, anchor, {
        offset: [4, 6, 24],
        size: [5, 0.8, 5],
        color: "#2f92c2",
        axis: "x",
        amplitude: 4,
        speed: 1.2,
        phase: 1.6,
      });
      addPlatform(level, anchor, { offset: [0, 8.5, 38], size: [12, 0.8, 12], color: "#265f86" });
      level.pickups.push({
        id: nextCollectionId(level, "pickups", "pickup"),
        position: withOffset(anchor, 0, 11.3, 38),
        radius: 2,
        energy: 30,
      });
      return token;
    },
  },
  {
    id: "fan-lift",
    category: "Traversal",
    label: "Fan Lift",
    description: "A fan column with a catch platform above the source deck.",
    apply(level, anchor) {
      const token = nextToken(level, "fans");
      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [8, 0.8, 8], color: "#1c5d7e" });
      addPlatform(level, anchor, { offset: [0, 10, 10], size: [10, 0.8, 10], color: "#257297" });
      level.fans.push({
        id: nextCollectionId(level, "fans", "fan"),
        position: withOffset(anchor, 0, 0.5, 0),
        size: [5, 7, 5],
        direction: [0, 1, 0.45],
        strength: 12,
        liftFloor: 7,
        color: "#71f3ff",
        label: `Fan ${level.fans.length + 1}`,
      });
      return token;
    },
  },
  {
    id: "magnet-slalom",
    category: "Traversal",
    label: "Magnet Slalom",
    description: "Twin magnet gates that push and pull a route through an S bend.",
    apply(level, anchor) {
      const token = nextToken(level, "magnets");
      const firstMagnetIndex = level.magnets.length;
      const firstMagnetId = `magnet-${firstMagnetIndex + 1}`;
      const secondMagnetId = `magnet-${firstMagnetIndex + 2}`;
      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [12, 0.8, 12], color: "#184f71" });
      addPlatform(level, anchor, { offset: [-8, 0.2, 16], size: [10, 0.8, 10], color: "#205f83" });
      addPlatform(level, anchor, { offset: [8, 0.2, 32], size: [10, 0.8, 10], color: "#296f95" });
      addPlatform(level, anchor, { offset: [0, 0.2, 48], size: [12, 0.8, 12], color: "#1c5578" });
      level.magnets.push(
        {
          id: firstMagnetId,
          position: withOffset(anchor, -4, 3.1, 12),
          radius: 6.5,
          strength: 10,
          mode: "pull",
          color: "#6ab8ff",
          label: `Magnet ${firstMagnetIndex + 1}`,
        },
        {
          id: secondMagnetId,
          position: withOffset(anchor, 4, 3.1, 36),
          radius: 6.5,
          strength: 10,
          mode: "push",
          color: "#ff9d7c",
          label: `Magnet ${firstMagnetIndex + 2}`,
        },
      );
      return token;
    },
  },
  {
    id: "teleporter-hop",
    category: "Traversal",
    label: "Teleporter Hop",
    description: "Linked entry and exit gates with landing decks to stage route skips.",
    apply(level, anchor) {
      const startIndex = level.teleporters.length;
      const entryId = nextCollectionId(level, "teleporters", "teleporter");
      const exitId = `teleporter-${startIndex + 2}`;

      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [8, 0.8, 8], color: "#235d84" });
      addPlatform(level, anchor, { offset: [12, 6, 22], size: [10, 0.8, 10], color: "#2a7399" });
      level.teleporters.push(
        {
          id: entryId,
          position: withOffset(anchor, 0, 2.2, 0),
          radius: 2.1,
          targetId: exitId,
          exitVelocity: [0, 4.5, 12],
          color: "#a680ff",
          label: `Relay Gate ${startIndex + 1}`,
        },
        {
          id: exitId,
          position: withOffset(anchor, 12, 8.2, 22),
          radius: 2.1,
          targetId: entryId,
          exitVelocity: [0, 2, 8],
          color: "#8fa2ff",
          label: `Relay Gate ${startIndex + 2}`,
        },
      );
      return `teleporters:${startIndex}`;
    },
  },
  {
    id: "bumper-pocket",
    category: "Hazards",
    label: "Bumper Pocket",
    description: "Pocket bumper that kicks the marble onto a side landing with reward space.",
    apply(level, anchor) {
      const token = nextToken(level, "bumpers");
      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [12, 0.8, 12], color: "#1b5374" });
      addPlatform(level, anchor, { offset: [10, 3.2, 12], size: [10, 0.8, 10], color: "#26678a" });
      level.bumpers.push({
        id: nextCollectionId(level, "bumpers", "bumper"),
        position: withOffset(anchor, 0, 2.6, 4),
        radius: 2.35,
        strength: 18,
        cooldown: 0.75,
        color: "#ff8f66",
        label: `Bumper ${level.bumpers.length + 1}`,
      });
      level.pickups.push({
        id: nextCollectionId(level, "pickups", "pickup"),
        position: withOffset(anchor, 10, 6, 12),
        radius: 1.9,
        energy: 26,
      });
      return token;
    },
  },
  {
    id: "trapdoor-bridge",
    category: "Hazards",
    label: "Trapdoor Bridge",
    description: "Three-beat bridge with a timed hatch in the middle and a safe catch deck.",
    apply(level, anchor) {
      const token = nextToken(level, "trapdoors");
      addPlatform(level, anchor, { offset: [0, 0.2, -10], size: [10, 0.8, 10], color: "#1b5372" });
      addPlatform(level, anchor, { offset: [0, 0.2, 14], size: [12, 0.8, 12], color: "#245f7f" });
      level.trapdoors.push({
        id: nextCollectionId(level, "trapdoors", "trapdoor"),
        position: withOffset(anchor, 0, 0.3, 2),
        size: [8, 0.55, 8],
        color: "#ffb168",
        label: `Trapdoor ${level.trapdoors.length + 1}`,
        triggerDelay: 0.35,
        openDuration: 1.5,
      });
      level.checkpoints.push({
        id: nextCollectionId(level, "checkpoints", "checkpoint"),
        position: withOffset(anchor, 0, 3.1, 14),
        respawnPosition: withOffset(anchor, 0, 2.25, 12),
        radius: 2.25,
        label: `Checkpoint ${level.checkpoints.length + 1}`,
      });
      return token;
    },
  },
  {
    id: "hazard-chicane",
    category: "Hazards",
    label: "Hazard Chicane",
    description: "Wide run with side kill boxes that force quick lane changes through the center.",
    apply(level, anchor) {
      const token = nextToken(level, "hazards");
      const firstHazardId = `hazard-${level.hazards.length + 1}`;
      const secondHazardId = `hazard-${level.hazards.length + 2}`;
      addPlatform(level, anchor, { offset: [0, 0.2, 0], size: [18, 0.8, 36], color: "#194f70" });
      addPlatform(level, anchor, { offset: [0, 0.2, 38], size: [18, 0.8, 14], color: "#235f81" });
      level.hazards.push(
        {
          id: firstHazardId,
          min: withOffset(anchor, -8.5, -2, 6),
          max: withOffset(anchor, -2.5, 4.5, 16),
        },
        {
          id: secondHazardId,
          min: withOffset(anchor, 2.5, -2, 18),
          max: withOffset(anchor, 8.5, 4.5, 28),
        },
      );
      return token;
    },
  },
];
