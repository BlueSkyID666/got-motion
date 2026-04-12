import {
  createEmptySerializedLevel,
  cloneSerializedLevel,
  type SerializedLevelDefinition,
} from "../game/content/serialized/schema";
import { serializedLevelLibrary } from "../game/content/serialized/registry";

export type ForgeTemplateKey = "blank" | "arena" | "tower";

export function createBlankTemplate(): SerializedLevelDefinition {
  return createEmptySerializedLevel();
}

export function createArenaTemplate(): SerializedLevelDefinition {
  const level = createEmptySerializedLevel();
  level.id = "forge-arena-start";
  level.name = "Arena";
  level.tagline = "A flat 40×40 arena — add your own obstacles.";
  level.objective = "Roll from the spawn pad to the goal ring at the far end of the arena floor.";
  level.mechanicTags = ["arena", "open", "forge"];
  level.estimatedClearTimeMs = 15000;
  level.medalTimes = {
    bronze: 20000,
    silver: 16000,
    gold: 13000,
    ultra: 10000,
  };

  // 40×40 flat floor
  level.platforms = [
    {
      id: "arena-floor",
      position: [0, 0, 0],
      size: [40, 1, 40],
      color: "#2a3040",
    },
    // Thin spawn platform raised slightly above the floor
    {
      id: "arena-spawn-deck",
      position: [0, 1, -16],
      size: [6, 0.4, 6],
      color: "#1a4b70",
    },
  ];

  // Spawn near one end, goal at the other
  level.start = [0, 2.2, -16];
  level.checkpoint = [0, 2.2, -16];
  level.goal = { position: [0, 2.5, 16], radius: 2.2 };

  // Camera starts above the centre of the arena
  level.editor.cameraTarget = [0, 0, 0];

  // Lower the fall-death plane to just beneath the floor
  level.fallY = -6;

  return level;
}

export function createTowerTemplate(): SerializedLevelDefinition {
  const level = createEmptySerializedLevel();
  level.id = "forge-tower-start";
  level.name = "Tower";
  level.tagline = "Eight helical platforms spiraling to the top — can you climb them all?";
  level.objective = "Ascend the helical ring of platforms and reach the goal at the summit.";
  level.mechanicTags = ["tower", "vertical", "forge"];
  level.estimatedClearTimeMs = 30000;
  level.medalTimes = {
    bronze: 40000,
    silver: 32000,
    gold: 25000,
    ultra: 20000,
  };

  // Base launch pad
  const platforms = [
    {
      id: "tower-base",
      position: [0, 0, 0] as [number, number, number],
      size: [8, 0.8, 8] as [number, number, number],
      color: "#1a4b70",
    },
  ];

  // 8 helical ring platforms spiraling upward
  const ringCount = 8;
  const heightStep = 5;      // vertical step per ring
  const radius = 9;           // horizontal distance from centre
  const platformWidth = 5;
  const platformDepth = 3;

  for (let i = 0; i < ringCount; i++) {
    const angleDeg = i * (360 / ringCount) + (i * 20); // helix twist per step
    const angleRad = (angleDeg * Math.PI) / 180;
    const x = Math.round(Math.cos(angleRad) * radius * 10) / 10;
    const z = Math.round(Math.sin(angleRad) * radius * 10) / 10;
    const y = (i + 1) * heightStep;
    const rotationY = -angleDeg;

    platforms.push({
      id: `tower-ring-${i + 1}`,
      position: [x, y, z],
      size: [platformWidth, 0.6, platformDepth],
      color: i % 2 === 0 ? "#2a3a50" : "#1e3560",
      ...(rotationY !== 0 ? { rotation: [0, rotationY, 0] as [number, number, number] } : {}),
    } as typeof platforms[number]);
  }

  // Summit pad above the last ring
  const summitY = (ringCount + 1) * heightStep;
  platforms.push({
    id: "tower-summit",
    position: [0, summitY, 0],
    size: [8, 0.8, 8],
    color: "#3a4860",
  });

  level.platforms = platforms;

  // Spawn on the base, goal at the summit
  level.start = [0, 2.2, 0];
  level.checkpoint = [0, 2.2, 0];
  level.goal = { position: [0, summitY + 2.5, 0], radius: 2.2 };

  // Camera looks up at the tower from the side
  level.editor.cameraTarget = [0, summitY / 2, 0];

  // Fall plane well below the base
  level.fallY = -12;

  return level;
}

export function listCampaignTemplates(): { id: string; name: string }[] {
  return serializedLevelLibrary.map((item) => ({ id: item.id, name: item.name }));
}

export function createCampaignCopyTemplate(sourceId: string): SerializedLevelDefinition | null {
  const source = serializedLevelLibrary.find((item) => item.id === sourceId);
  if (!source) return null;
  const clone = cloneSerializedLevel(source.serialized);
  clone.id = `${source.id}-forge-copy`;
  clone.name = `${source.name} (Forge copy)`;
  return clone;
}
