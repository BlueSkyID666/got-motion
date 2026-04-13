import * as THREE from "three";
import type { LevelDefinition, PlatformConfig } from "../../game/content/level";
import type { GraphicsQualityMode } from "../../game/simulation/gameplaySettings";

interface RouteBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
  spanZ: number;
}

interface AnimatedBackdropNode {
  object: THREE.Object3D;
  baseY: number;
  bobAmplitude: number;
  bobSpeed: number;
  phase: number;
  spinSpeed: number;
  spinAxis: "x" | "y" | "z";
  baseRotation: [number, number, number];
}

export interface RouteBackdrop {
  update(elapsedSeconds: number): void;
}

function getSceneGraphicsQuality(scene: THREE.Scene): GraphicsQualityMode {
  const graphicsQuality = scene.userData.routeGraphicsQuality;
  return graphicsQuality === "performance" || graphicsQuality === "quality"
    ? graphicsQuality
    : "balanced";
}

function getBackdropUpdateInterval(graphicsQuality: GraphicsQualityMode) {
  switch (graphicsQuality) {
    case "performance":
      return 1 / 15;
    case "balanced":
      return 1 / 24;
    default:
      return 0;
  }
}

function createSeededRandom(seedSource: string) {
  let seed = 0x811c9dc5;

  for (let index = 0; index < seedSource.length; index += 1) {
    seed ^= seedSource.charCodeAt(index);
    seed = Math.imul(seed, 16777619);
  }

  return () => {
    seed += 0x6d2b79f5;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function getRouteBounds(level: LevelDefinition): RouteBounds {
  let minX = level.start[0];
  let maxX = level.start[0];
  let minY = level.start[1];
  let maxY = level.start[1];
  let minZ = level.start[2];
  let maxZ = level.start[2];

  for (const platform of level.platforms) {
    minX = Math.min(minX, platform.position[0] - platform.size[0] * 0.5);
    maxX = Math.max(maxX, platform.position[0] + platform.size[0] * 0.5);
    minY = Math.min(minY, platform.position[1] - platform.size[1] * 0.5);
    maxY = Math.max(maxY, platform.position[1] + platform.size[1] * 0.5);
    minZ = Math.min(minZ, platform.position[2] - platform.size[2] * 0.5);
    maxZ = Math.max(maxZ, platform.position[2] + platform.size[2] * 0.5);
  }

  for (const platform of level.movingPlatforms) {
    minX = Math.min(minX, platform.basePosition[0] - platform.size[0] * 0.5 - platform.amplitude);
    maxX = Math.max(maxX, platform.basePosition[0] + platform.size[0] * 0.5 + platform.amplitude);
    minY = Math.min(minY, platform.basePosition[1] - platform.size[1] * 0.5 - platform.amplitude);
    maxY = Math.max(maxY, platform.basePosition[1] + platform.size[1] * 0.5 + platform.amplitude);
    minZ = Math.min(minZ, platform.basePosition[2] - platform.size[2] * 0.5 - platform.amplitude);
    maxZ = Math.max(maxZ, platform.basePosition[2] + platform.size[2] * 0.5 + platform.amplitude);
  }

  minX = Math.min(minX, level.goal.position[0] - level.goal.radius);
  maxX = Math.max(maxX, level.goal.position[0] + level.goal.radius);
  minY = Math.min(minY, level.goal.position[1] - level.goal.radius);
  maxY = Math.max(maxY, level.goal.position[1] + level.goal.radius);
  minZ = Math.min(minZ, level.goal.position[2] - level.goal.radius);
  maxZ = Math.max(maxZ, level.goal.position[2] + level.goal.radius);

  return {
    minX,
    maxX,
    minY,
    maxY,
    minZ,
    maxZ,
    centerX: (minX + maxX) * 0.5,
    centerZ: (minZ + maxZ) * 0.5,
    spanZ: Math.max(1, maxZ - minZ),
  };
}

function createTower(width: number, height: number, depth: number, color: string, accent: string) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, depth),
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.72,
      metalness: 0.18,
      emissive: new THREE.Color(accent).multiplyScalar(0.2),
      emissiveIntensity: 0.24,
    }),
  );
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  for (let index = 0; index < 3; index += 1) {
    const strip = new THREE.Mesh(
      new THREE.BoxGeometry(width * 0.12, height * 0.74, 0.08),
      new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
      }),
    );
    strip.position.set((index - 1) * width * 0.28, 0, depth * 0.5 + 0.05);
    group.add(strip);
  }

  return group;
}

function createArch(platform: PlatformConfig, color: string, accent: string) {
  const group = new THREE.Group();
  const pillarHeight = 8 + platform.size[1] * 0.4;
  const pillarOffset = platform.size[0] * 0.55 + 2.8;

  const pillarGeometry = new THREE.BoxGeometry(0.85, pillarHeight, 0.85);
  const pillarMaterial = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.24,
    metalness: 0.7,
    emissive: new THREE.Color(accent).multiplyScalar(0.34),
    emissiveIntensity: 0.4,
  });

  [-1, 1].forEach((side) => {
    const pillar = new THREE.Mesh(pillarGeometry, pillarMaterial);
    pillar.position.set(side * pillarOffset, pillarHeight * 0.5 - 2.2, 0);
    pillar.castShadow = true;
    group.add(pillar);
  });

  const cap = new THREE.Mesh(
    new THREE.BoxGeometry(pillarOffset * 2 + 1.4, 0.55, 1.1),
    new THREE.MeshStandardMaterial({
      color: accent,
      roughness: 0.16,
      metalness: 0.82,
      emissive: accent,
      emissiveIntensity: 0.48,
    }),
  );
  cap.position.y = pillarHeight - 2.2;
  cap.castShadow = true;
  group.add(cap);

  const halo = new THREE.Mesh(
    new THREE.TorusGeometry(pillarOffset * 0.86, 0.08, 10, 48),
    new THREE.MeshBasicMaterial({
      color: accent,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    }),
  );
  halo.rotation.x = Math.PI / 2;
  halo.position.y = pillarHeight - 3.4;
  group.add(halo);

  return group;
}

function createBillboard(width: number, height: number, color: string, glow: string) {
  const group = new THREE.Group();
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(width, height, 0.32),
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.18,
      metalness: 0.72,
      emissive: glow,
      emissiveIntensity: 0.8,
    }),
  );
  panel.castShadow = true;
  group.add(panel);

  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.3, height + 0.3, 0.1),
    new THREE.MeshBasicMaterial({
      color: glow,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      wireframe: true,
    }),
  );
  group.add(frame);

  return group;
}

function createSatellite(color: string, accent: string) {
  const group = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.8, 1.2, 1.2),
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.22,
      metalness: 0.82,
      emissive: new THREE.Color(accent).multiplyScalar(0.32),
      emissiveIntensity: 0.4,
    }),
  );
  body.castShadow = true;
  group.add(body);

  [-1, 1].forEach((side) => {
    const panel = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.12, 1.4),
      new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    );
    panel.position.x = side * 2.2;
    group.add(panel);
  });

  return group;
}

function registerAnimation(
  animatedNodes: AnimatedBackdropNode[],
  object: THREE.Object3D,
  options: Partial<Omit<AnimatedBackdropNode, "object">> = {},
) {
  animatedNodes.push({
    object,
    baseY: object.position.y,
    bobAmplitude: options.bobAmplitude ?? 0,
    bobSpeed: options.bobSpeed ?? 0,
    phase: options.phase ?? 0,
    spinSpeed: options.spinSpeed ?? 0,
    spinAxis: options.spinAxis ?? "y",
    baseRotation: options.baseRotation ?? [object.rotation.x, object.rotation.y, object.rotation.z],
  });
}

function createNeonBackdrop(
  group: THREE.Group,
  level: LevelDefinition,
  bounds: RouteBounds,
  random: () => number,
  animatedNodes: AnimatedBackdropNode[],
) {
  const towerColor = "#06172a";
  const accent = "#2ee8ff";
  const magenta = "#ff7bcf";
  const baseY = bounds.minY - 18;

  [-1, 1].forEach((side) => {
    for (let index = 0; index < 14; index += 1) {
      const height = 14 + random() * 30;
      const tower = createTower(
        3 + random() * 3,
        height,
        3 + random() * 2.8,
        towerColor,
        index % 2 === 0 ? accent : magenta,
      );
      tower.position.set(
        bounds.centerX + side * (28 + random() * 16),
        baseY + height * 0.5,
        bounds.minZ - 12 + (bounds.spanZ + 60) * (index / 13) + (random() - 0.5) * 5,
      );
      group.add(tower);
    }
  });

  level.platforms
    .filter((_, index) => index > 1 && index % 3 === 1)
    .forEach((platform, index) => {
      const arch = createArch(platform, "#0e3957", index % 2 === 0 ? accent : magenta);
      arch.position.set(platform.position[0], platform.position[1] + 2.8, platform.position[2]);
      group.add(arch);
    });

  for (let index = 0; index < 6; index += 1) {
    const billboard = createBillboard(4.2 + random() * 2.4, 2 + random() * 1.2, "#102744", accent);
    billboard.position.set(
      bounds.centerX + (index % 2 === 0 ? -1 : 1) * (18 + random() * 12),
      bounds.maxY + 8 + random() * 12,
      bounds.minZ + 18 + random() * (bounds.spanZ + 10),
    );
    billboard.rotation.y = (index % 2 === 0 ? 0.3 : -0.3) + (random() - 0.5) * 0.18;
    group.add(billboard);
    registerAnimation(animatedNodes, billboard, {
      bobAmplitude: 0.45 + random() * 0.28,
      bobSpeed: 0.85 + random() * 0.5,
      phase: random() * Math.PI * 2,
      spinSpeed: index % 2 === 0 ? 0.14 : -0.12,
      spinAxis: "z",
    });
  }
}

function createSkylineBackdrop(
  group: THREE.Group,
  level: LevelDefinition,
  bounds: RouteBounds,
  random: () => number,
  animatedNodes: AnimatedBackdropNode[],
) {
  const baseY = bounds.minY - 20;
  const towerColor = "#101e2c";
  const accent = "#ffb575";

  [-1, 1].forEach((side) => {
    for (let index = 0; index < 16; index += 1) {
      const height = 18 + random() * 38;
      const tower = createTower(
        3.2 + random() * 4.2,
        height,
        3 + random() * 3.2,
        towerColor,
        accent,
      );
      tower.position.set(
        bounds.centerX + side * (30 + random() * 20),
        baseY + height * 0.5,
        bounds.minZ - 18 + (bounds.spanZ + 70) * (index / 15) + (random() - 0.5) * 7,
      );
      group.add(tower);
    }
  });

  level.platforms
    .filter((_, index) => index > 1 && index % 2 === 0)
    .forEach((platform) => {
      const frame = new THREE.Group();
      const offset = platform.size[0] * 0.6 + 3.6;
      const height = 11;
      const legMaterial = new THREE.MeshStandardMaterial({
        color: "#17374d",
        roughness: 0.3,
        metalness: 0.74,
        emissive: "#ffbf8a",
        emissiveIntensity: 0.18,
      });

      [-1, 1].forEach((side) => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.7, height, 0.7), legMaterial);
        leg.position.set(side * offset, height * 0.5 - 2.8, 0);
        leg.rotation.z = side * 0.12;
        leg.castShadow = true;
        frame.add(leg);
      });

      const beam = new THREE.Mesh(
        new THREE.BoxGeometry(offset * 2 + 1.4, 0.4, 0.8),
        new THREE.MeshStandardMaterial({
          color: "#ffbf8a",
          roughness: 0.16,
          metalness: 0.8,
          emissive: "#ffbb76",
          emissiveIntensity: 0.36,
        }),
      );
      beam.position.y = height - 2.8;
      beam.castShadow = true;
      frame.add(beam);

      frame.position.set(platform.position[0], platform.position[1] + 3.1, platform.position[2]);
      group.add(frame);
    });

  for (let index = 0; index < 4; index += 1) {
    const beam = new THREE.Mesh(
      new THREE.BoxGeometry(bounds.maxX - bounds.minX + 54, 6 + index * 2.2, 0.4),
      new THREE.MeshBasicMaterial({
        color: index % 2 === 0 ? "#ffca8c" : "#ffdcb8",
        transparent: true,
        opacity: 0.05 + index * 0.015,
        depthWrite: false,
      }),
    );
    beam.position.set(bounds.centerX, baseY + 30 + index * 7, bounds.maxZ + 34 + index * 12);
    group.add(beam);
  }

  for (let index = 0; index < 5; index += 1) {
    const drone = new THREE.Mesh(
      new THREE.SphereGeometry(0.45 + random() * 0.2, 12, 10),
      new THREE.MeshBasicMaterial({
        color: index % 2 === 0 ? "#ffd4af" : "#fff0cb",
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
      }),
    );
    drone.position.set(
      bounds.centerX + (random() - 0.5) * 32,
      bounds.maxY + 10 + random() * 14,
      bounds.minZ + 18 + random() * (bounds.spanZ + 12),
    );
    group.add(drone);
    registerAnimation(animatedNodes, drone, {
      bobAmplitude: 0.4 + random() * 0.24,
      bobSpeed: 0.8 + random() * 0.45,
      phase: random() * Math.PI * 2,
      spinSpeed: 0.7 + random() * 0.4,
      spinAxis: "y",
    });
  }
}

function createOrbitalBackdrop(
  group: THREE.Group,
  bounds: RouteBounds,
  random: () => number,
  animatedNodes: AnimatedBackdropNode[],
) {
  const ringColor = "#8bdfff";
  const accent = "#8ce7ff";

  for (let index = 0; index < 3; index += 1) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(38 + index * 10, 0.55 + index * 0.12, 18, 96),
      new THREE.MeshBasicMaterial({
        color: index === 1 ? "#b5f8ff" : ringColor,
        transparent: true,
        opacity: 0.18 - index * 0.03,
        depthWrite: false,
      }),
    );
    ring.position.set(
      bounds.centerX + (index - 1) * 14,
      bounds.maxY + 18 + index * 8,
      bounds.centerZ + 10 + index * 16,
    );
    ring.rotation.set(0.9 - index * 0.16, 0.2 + index * 0.34, 0.25 + index * 0.18);
    group.add(ring);
    registerAnimation(animatedNodes, ring, {
      spinSpeed: 0.04 + index * 0.02,
      spinAxis: "y",
    });
  }

  for (let index = 0; index < 6; index += 1) {
    const satellite = createSatellite("#1c3049", accent);
    satellite.position.set(
      bounds.centerX + (index % 2 === 0 ? -1 : 1) * (18 + random() * 22),
      bounds.maxY + 9 + random() * 18,
      bounds.minZ + 18 + random() * (bounds.spanZ + 20),
    );
    satellite.rotation.z = (random() - 0.5) * 0.4;
    group.add(satellite);
    registerAnimation(animatedNodes, satellite, {
      bobAmplitude: 0.6 + random() * 0.4,
      bobSpeed: 0.6 + random() * 0.35,
      phase: random() * Math.PI * 2,
      spinSpeed: random() > 0.5 ? 0.08 : -0.08,
      spinAxis: "z",
    });
  }

  for (let index = 0; index < 18; index += 1) {
    const rock = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.8 + random() * 1.8, 0),
      new THREE.MeshStandardMaterial({
        color: index % 3 === 0 ? "#3a5474" : "#28384f",
        roughness: 0.92,
        metalness: 0.08,
        emissive: "#4a6d92",
        emissiveIntensity: 0.06,
      }),
    );
    rock.position.set(
      bounds.centerX + (random() - 0.5) * 70,
      bounds.maxY + 5 + random() * 26,
      bounds.minZ + random() * (bounds.spanZ + 44),
    );
    rock.rotation.set(random() * Math.PI, random() * Math.PI, random() * Math.PI);
    group.add(rock);
    registerAnimation(animatedNodes, rock, {
      bobAmplitude: 0.25 + random() * 0.18,
      bobSpeed: 0.45 + random() * 0.2,
      phase: random() * Math.PI * 2,
      spinSpeed: 0.05 + random() * 0.04,
      spinAxis: "x",
    });
  }
}

export function createRouteBackdrop(scene: THREE.Scene, level: LevelDefinition): RouteBackdrop {
  const backdrop = new THREE.Group();
  backdrop.renderOrder = -20;
  scene.add(backdrop);

  const bounds = getRouteBounds(level);
  const random = createSeededRandom(`${level.id}-backdrop`);
  const animatedNodes: AnimatedBackdropNode[] = [];
  let lastBackdropUpdateSeconds = Number.NEGATIVE_INFINITY;
  let lastBackdropQuality: GraphicsQualityMode | null = null;

  if (level.atmosphere.theme === "neon") {
    createNeonBackdrop(backdrop, level, bounds, random, animatedNodes);
  } else if (level.atmosphere.theme === "skyline") {
    createSkylineBackdrop(backdrop, level, bounds, random, animatedNodes);
  } else {
    createOrbitalBackdrop(backdrop, bounds, random, animatedNodes);
  }

  return {
    update(elapsedSeconds) {
      const graphicsQuality = getSceneGraphicsQuality(scene);
      const updateInterval = getBackdropUpdateInterval(graphicsQuality);
      const qualityChanged = graphicsQuality !== lastBackdropQuality;

      if (!qualityChanged && updateInterval > 0 && elapsedSeconds - lastBackdropUpdateSeconds < updateInterval) {
        return;
      }

      lastBackdropQuality = graphicsQuality;
      lastBackdropUpdateSeconds = elapsedSeconds;
      animatedNodes.forEach((node) => {
        node.object.position.y =
          node.baseY + Math.sin(elapsedSeconds * node.bobSpeed + node.phase) * node.bobAmplitude;
        node.object.rotation.x =
          node.baseRotation[0] +
          (node.spinAxis === "x" ? elapsedSeconds * node.spinSpeed : 0);
        node.object.rotation.y =
          node.baseRotation[1] +
          (node.spinAxis === "y" ? elapsedSeconds * node.spinSpeed : 0);
        node.object.rotation.z =
          node.baseRotation[2] +
          (node.spinAxis === "z" ? elapsedSeconds * node.spinSpeed : 0);
      });
    },
  };
}
