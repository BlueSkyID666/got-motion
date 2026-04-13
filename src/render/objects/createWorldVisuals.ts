import * as THREE from "three";
import type {
  BumperConfig,
  EggConfig,
  FanConfig,
  LevelDefinition,
  MagnetConfig,
  PowerupConfig,
  PowerupType,
  PulseBeaconConfig,
  TeleporterConfig,
  TrapdoorConfig,
} from "../../game/content/level";
import { getOscillatingPosition } from "../../game/utils/vector";
import type { PhysicsWorld } from "../../physics/createPhysicsWorld";
import type { RotationLike, VectorLike } from "../../game/utils/vector";
import type { TrailEffectVisual } from "../../game/simulation/trails";
import type { GraphicsQualityMode } from "../../game/simulation/gameplaySettings";
import { createRouteBackdrop } from "./createRouteBackdrop";

export interface WorldVisualState {
  elapsedSeconds: number;
  playerPosition: VectorLike;
  playerRotation: RotationLike;
  speed: number;
  surging: boolean;
  collectedPickupIds: ReadonlySet<string>;
  collectedPowerupIds: ReadonlySet<string>;
  collectedTimeBonusIds: ReadonlySet<string>;
  collectedEggIds: ReadonlySet<string>;
  activatedCheckpointIds: ReadonlySet<string>;
  activeCheckpointId: string | null;
  activeBumperId: string | null;
  activeTeleporterId: string | null;
  activeFanId: string | null;
  armedTrapdoorIds: ReadonlySet<string>;
  openTrapdoorIds: ReadonlySet<string>;
  heldPowerupType: PowerupType | null;
  activePowerupType: PowerupType | null;
  activePowerupTimer: number;
  activeFlowVolumeId: string | null;
  activeMagnetId: string | null;
  activePulseBeaconId: string | null;
  goalUnlocked: boolean;
  ghostVisible: boolean;
  ghostPosition: VectorLike | null;
  ghostRotation: RotationLike | null;
  ghostPowerupType: PowerupType | null;
}

export interface PlayerSkinPalette {
  coreColor: string;
  emissiveColor: string;
  glowColor: string;
  lightColor: string;
}

export interface WorldVisuals {
  update(state: WorldVisualState): void;
  setPlayerSkin(palette: PlayerSkinPalette): void;
  setPlayerTrail(trail: TrailEffectVisual): void;
  syncLevel(nextLevel: LevelDefinition): void;
}

function getSceneGraphicsQuality(scene: THREE.Scene): GraphicsQualityMode {
  const graphicsQuality = scene.userData.routeGraphicsQuality;
  return graphicsQuality === "performance" || graphicsQuality === "quality"
    ? graphicsQuality
    : "balanced";
}

function getDecorativeAnimationInterval(graphicsQuality: GraphicsQualityMode) {
  switch (graphicsQuality) {
    case "performance":
      return 1 / 20;
    case "balanced":
      return 1 / 30;
    default:
      return 0;
  }
}

function getGeometryDetailScale(graphicsQuality: GraphicsQualityMode) {
  switch (graphicsQuality) {
    case "performance":
      return 0.58;
    case "balanced":
      return 0.8;
    default:
      return 1;
  }
}

function scaleSegments(base: number, graphicsQuality: GraphicsQualityMode, minimum: number) {
  return Math.max(minimum, Math.round(base * getGeometryDetailScale(graphicsQuality)));
}

function createSphereGeometry(
  radius: number,
  widthSegments: number,
  heightSegments: number,
  graphicsQuality: GraphicsQualityMode,
) {
  return new THREE.SphereGeometry(
    radius,
    scaleSegments(widthSegments, graphicsQuality, 8),
    scaleSegments(heightSegments, graphicsQuality, 6),
  );
}

function createTorusGeometry(
  radius: number,
  tube: number,
  radialSegments: number,
  tubularSegments: number,
  graphicsQuality: GraphicsQualityMode,
) {
  return new THREE.TorusGeometry(
    radius,
    tube,
    scaleSegments(radialSegments, graphicsQuality, 6),
    scaleSegments(tubularSegments, graphicsQuality, 12),
  );
}

function createCylinderGeometry(
  radiusTop: number,
  radiusBottom: number,
  height: number,
  radialSegments: number,
  graphicsQuality: GraphicsQualityMode,
  heightSegments = 1,
  openEnded = false,
) {
  return new THREE.CylinderGeometry(
    radiusTop,
    radiusBottom,
    height,
    scaleSegments(radialSegments, graphicsQuality, 6),
    heightSegments,
    openEnded,
  );
}

function createRingGeometry(
  innerRadius: number,
  outerRadius: number,
  thetaSegments: number,
  graphicsQuality: GraphicsQualityMode,
) {
  return new THREE.RingGeometry(
    innerRadius,
    outerRadius,
    scaleSegments(thetaSegments, graphicsQuality, 12),
  );
}

function createTorusKnotGeometry(
  radius: number,
  tube: number,
  tubularSegments: number,
  radialSegments: number,
  p: number,
  q: number,
  graphicsQuality: GraphicsQualityMode,
) {
  return new THREE.TorusKnotGeometry(
    radius,
    tube,
    scaleSegments(tubularSegments, graphicsQuality, 24),
    scaleSegments(radialSegments, graphicsQuality, 4),
    p,
    q,
  );
}

function createConeGeometry(
  radius: number,
  height: number,
  radialSegments: number,
  graphicsQuality: GraphicsQualityMode,
) {
  return new THREE.ConeGeometry(
    radius,
    height,
    scaleSegments(radialSegments, graphicsQuality, 4),
  );
}

function createOutlinedBox(size: [number, number, number], color: string): THREE.Group {
  const group = new THREE.Group();
  const geometry = new THREE.BoxGeometry(size[0], size[1], size[2]);
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.32,
    metalness: 0.56,
    emissive: new THREE.Color(color).multiplyScalar(0.18),
    emissiveIntensity: 0.35,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  group.add(mesh);

  const edgeMaterial = new THREE.LineBasicMaterial({
    color: "#d8fbff",
    transparent: true,
    opacity: 0.28,
  });
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry), edgeMaterial);
  group.add(edges);

  return group;
}

function getPowerupPalette(type: PowerupType) {
  if (type === "superJump") {
    return {
      color: "#ffe36d",
      emissive: "#ffd04a",
      accent: "#fff4c1",
    };
  }

  if (type === "superBounce") {
    return {
      color: "#ffe0a6",
      emissive: "#ffbb58",
      accent: "#fff3d3",
    };
  }

  if (type === "superSpeed") {
    return {
      color: "#ffb86f",
      emissive: "#ff9348",
      accent: "#ffe0bb",
    };
  }

  if (type === "megaMarble") {
    return {
      color: "#9cff90",
      emissive: "#61e06b",
      accent: "#efffe8",
    };
  }

  if (type === "shockwave") {
    return {
      color: "#ff8cb2",
      emissive: "#ff5d8f",
      accent: "#ffe3ef",
    };
  }

  if (type === "shockAbsorber") {
    return {
      color: "#83ffd5",
      emissive: "#45d9af",
      accent: "#ddfff4",
    };
  }

  if (type === "gravityModifier") {
    return {
      color: "#b1a4ff",
      emissive: "#8b72ff",
      accent: "#ede8ff",
    };
  }

  return {
    color: "#7cf2ff",
    emissive: "#55d9ff",
    accent: "#dafcff",
  };
}

function createPowerupVisual(powerup: PowerupConfig, graphicsQuality: GraphicsQualityMode) {
  const palette = getPowerupPalette(powerup.type);
  const group = new THREE.Group();

  const coreGeometry =
    powerup.type === "superJump"
      ? new THREE.OctahedronGeometry(0.92, 0)
      : powerup.type === "superBounce"
        ? createSphereGeometry(0.8, 16, 16, graphicsQuality)
      : powerup.type === "superSpeed"
        ? createCylinderGeometry(0.52, 0.78, 1.45, 6, graphicsQuality)
        : powerup.type === "megaMarble"
          ? createSphereGeometry(0.88, 18, 16, graphicsQuality)
          : powerup.type === "shockwave"
            ? new THREE.TetrahedronGeometry(0.98, 0)
            : powerup.type === "shockAbsorber"
              ? new THREE.DodecahedronGeometry(0.82, 0)
              : powerup.type === "gravityModifier"
                ? new THREE.OctahedronGeometry(0.84, 1)
            : new THREE.IcosahedronGeometry(0.72, 0);
  const core = new THREE.Mesh(
    coreGeometry,
    new THREE.MeshStandardMaterial({
      color: palette.color,
      roughness: 0.16,
      metalness: 0.72,
      emissive: palette.emissive,
      emissiveIntensity: 0.92,
    }),
  );
  core.castShadow = false;
  group.add(core);

  const outerRing = new THREE.Mesh(
    createTorusGeometry(1.15, 0.09, 12, 36, graphicsQuality),
    new THREE.MeshBasicMaterial({
      color: palette.accent,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    }),
  );
  outerRing.rotation.x = Math.PI / 2;
  group.add(outerRing);

  const accent =
    powerup.type === "superJump"
      ? new THREE.Mesh(
          createConeGeometry(0.38, 1.25, 5, graphicsQuality),
          new THREE.MeshStandardMaterial({
            color: palette.accent,
            roughness: 0.18,
            metalness: 0.55,
            emissive: palette.emissive,
            emissiveIntensity: 0.8,
          }),
        )
      : powerup.type === "superBounce"
        ? new THREE.Mesh(
            createTorusKnotGeometry(0.44, 0.07, 64, 8, 2, 5, graphicsQuality),
            new THREE.MeshStandardMaterial({
              color: palette.accent,
              roughness: 0.18,
              metalness: 0.6,
              emissive: palette.emissive,
              emissiveIntensity: 0.72,
            }),
          )
      : powerup.type === "superSpeed"
        ? new THREE.Mesh(
            createTorusGeometry(0.94, 0.08, 10, 28, graphicsQuality),
            new THREE.MeshBasicMaterial({
              color: palette.accent,
              transparent: true,
              opacity: 0.56,
              depthWrite: false,
            }),
          )
        : powerup.type === "megaMarble"
          ? new THREE.Mesh(
              createTorusKnotGeometry(0.62, 0.08, 72, 10, 2, 3, graphicsQuality),
              new THREE.MeshStandardMaterial({
                color: palette.accent,
                roughness: 0.18,
                metalness: 0.64,
                emissive: palette.emissive,
                emissiveIntensity: 0.7,
              }),
            )
          : powerup.type === "shockwave"
            ? new THREE.Mesh(
                new THREE.OctahedronGeometry(0.56, 0),
                new THREE.MeshStandardMaterial({
                  color: palette.accent,
                  roughness: 0.16,
                  metalness: 0.62,
                  emissive: palette.emissive,
                  emissiveIntensity: 0.78,
                }),
              )
            : powerup.type === "shockAbsorber"
              ? new THREE.Mesh(
                  createTorusGeometry(0.76, 0.12, 10, 28, graphicsQuality),
                  new THREE.MeshBasicMaterial({
                    color: palette.accent,
                    transparent: true,
                    opacity: 0.62,
                    depthWrite: false,
                  }),
                )
              : powerup.type === "gravityModifier"
                ? new THREE.Mesh(
                    createConeGeometry(0.42, 1.3, 6, graphicsQuality),
                    new THREE.MeshStandardMaterial({
                      color: palette.accent,
                      roughness: 0.2,
                      metalness: 0.58,
                      emissive: palette.emissive,
                      emissiveIntensity: 0.8,
                    }),
                  )
      : new THREE.Mesh(
          createTorusGeometry(0.82, 0.07, 10, 28, graphicsQuality),
          new THREE.MeshBasicMaterial({
            color: palette.accent,
            transparent: true,
            opacity: 0.48,
            depthWrite: false,
          }),
        );

  accent.position.y =
    powerup.type === "superJump" ? 0.9 : powerup.type === "gravityModifier" ? 0.82 : 0;
  accent.rotation.x =
    powerup.type === "superJump"
      ? 0
      : powerup.type === "superBounce"
        ? 0.35
      : powerup.type === "megaMarble"
        ? 0.55
        : powerup.type === "shockwave"
          ? 0.2
          : powerup.type === "gravityModifier"
            ? Math.PI
          : Math.PI / 2;
  accent.rotation.y = powerup.type === "shockwave" ? Math.PI / 4 : accent.rotation.y;
  group.add(accent);

  return { group, core, outerRing, accent };
}

function createTimeBonusVisual(graphicsQuality: GraphicsQualityMode) {
  const group = new THREE.Group();

  const halo = new THREE.Mesh(
    createTorusGeometry(1.04, 0.08, 12, 40, graphicsQuality),
    new THREE.MeshBasicMaterial({
      color: "#fff2a8",
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
    }),
  );
  halo.rotation.x = Math.PI / 2;
  group.add(halo);

  const face = new THREE.Mesh(
    createCylinderGeometry(0.82, 0.82, 0.24, 24, graphicsQuality),
    new THREE.MeshStandardMaterial({
      color: "#ffe58c",
      roughness: 0.18,
      metalness: 0.72,
      emissive: "#ffd265",
      emissiveIntensity: 0.82,
    }),
  );
  face.rotation.x = Math.PI / 2;
  face.castShadow = false;
  group.add(face);

  const handMaterial = new THREE.MeshBasicMaterial({
    color: "#fffbe1",
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
  });
  const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.52, 0.1), handMaterial);
  minuteHand.position.set(0, 0.26, 0.14);
  group.add(minuteHand);

  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.34, 0.1), handMaterial);
  hourHand.position.set(0.16, 0.12, 0.15);
  hourHand.rotation.z = Math.PI / 4;
  group.add(hourHand);

  const jewel = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.2, 0),
    new THREE.MeshBasicMaterial({
      color: "#fffbe1",
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    }),
  );
  jewel.position.z = 0.26;
  group.add(jewel);

  return { group, halo, minuteHand, hourHand, jewel };
}

function createEggVisual(egg: EggConfig, graphicsQuality: GraphicsQualityMode) {
  const group = new THREE.Group();
  const shellMaterial = new THREE.MeshStandardMaterial({
    color: "#f8f0d0",
    roughness: 0.22,
    metalness: 0.32,
    emissive: "#ffd67a",
    emissiveIntensity: 0.78,
  });
  const shell = new THREE.Mesh(new THREE.OctahedronGeometry(0.78, 1), shellMaterial);
  shell.castShadow = false;
  group.add(shell);

  const haloMaterial = new THREE.MeshBasicMaterial({
    color: "#fff6cb",
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(
    createTorusGeometry(1.12, 0.06, 10, 32, graphicsQuality),
    haloMaterial,
  );
  halo.rotation.x = Math.PI / 2;
  group.add(halo);

  const tracer = new THREE.Mesh(
    new THREE.ConeGeometry(0.16, 0.92, 6),
    new THREE.MeshStandardMaterial({
      color: "#ffe9a2",
      roughness: 0.14,
      metalness: 0.48,
      emissive: "#ffd780",
      emissiveIntensity: 0.9,
    }),
  );
  tracer.position.y = 1;
  group.add(tracer);

  group.position.set(egg.position[0], egg.position[1], egg.position[2]);
  return { group, shell, halo, haloMaterial, tracer };
}

function createMagnetVisual(magnet: MagnetConfig, graphicsQuality: GraphicsQualityMode) {
  const group = new THREE.Group();
  const accent = magnet.mode === "pull" ? "#efffff" : "#ffe8f5";

  const coreMaterial = new THREE.MeshStandardMaterial({
    color: magnet.color,
    roughness: 0.16,
    metalness: 0.72,
    emissive: new THREE.Color(magnet.color).multiplyScalar(0.82),
    emissiveIntensity: 0.94,
  });
  const core = new THREE.Mesh(
    createSphereGeometry(magnet.radius * 0.24, 18, 16, graphicsQuality),
    coreMaterial,
  );
  core.castShadow = false;
  group.add(core);

  const cageMaterial = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0.18,
    wireframe: true,
    depthWrite: false,
  });
  const cage = new THREE.Mesh(
    createSphereGeometry(magnet.radius, 18, 14, graphicsQuality),
    cageMaterial,
  );
  group.add(cage);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: accent,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(
    createTorusGeometry(magnet.radius * 0.78, 0.08, 10, 40, graphicsQuality),
    ringMaterial,
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const fieldMaterial = new THREE.MeshBasicMaterial({
    color: magnet.color,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const field = new THREE.Mesh(
    createRingGeometry(magnet.radius * 0.44, magnet.radius * 0.96, 40, graphicsQuality),
    fieldMaterial,
  );
  field.rotation.x = -Math.PI / 2;
  group.add(field);

  const shard = new THREE.Mesh(
    new THREE.OctahedronGeometry(magnet.radius * 0.16, 0),
    new THREE.MeshStandardMaterial({
      color: accent,
      roughness: 0.14,
      metalness: 0.62,
      emissive: magnet.color,
      emissiveIntensity: 0.78,
    }),
  );
  shard.position.set(magnet.radius * 0.38, 0, 0);
  shard.castShadow = false;
  group.add(shard);

  return { group, coreMaterial, core, cageMaterial, cage, ringMaterial, ring, fieldMaterial, field, shard };
}

function createBumperVisual(bumper: BumperConfig) {
  const group = new THREE.Group();

  const shellMaterial = new THREE.MeshStandardMaterial({
    color: bumper.color,
    roughness: 0.18,
    metalness: 0.72,
    emissive: new THREE.Color(bumper.color).multiplyScalar(0.72),
    emissiveIntensity: 0.9,
    transparent: true,
    opacity: 0.84,
  });
  const shell = new THREE.Mesh(
    new THREE.IcosahedronGeometry(bumper.radius * 0.58, 1),
    shellMaterial,
  );
  shell.castShadow = false;
  group.add(shell);

  const cageMaterial = new THREE.MeshBasicMaterial({
    color: "#efffc9",
    transparent: true,
    opacity: 0.28,
    wireframe: true,
    depthWrite: false,
  });
  const cage = new THREE.Mesh(
    new THREE.SphereGeometry(bumper.radius, 14, 12),
    cageMaterial,
  );
  group.add(cage);

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(bumper.radius * 0.9, 0.08, 10, 36),
    new THREE.MeshBasicMaterial({
      color: "#efffc9",
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const spikeCount = 6;
  const spikes = Array.from({ length: spikeCount }, (_, index) => {
    const spike = new THREE.Mesh(
      new THREE.ConeGeometry(bumper.radius * 0.16, bumper.radius * 0.55, 5),
      new THREE.MeshStandardMaterial({
        color: "#f9ffd8",
        roughness: 0.18,
        metalness: 0.48,
        emissive: new THREE.Color(bumper.color).multiplyScalar(0.4),
        emissiveIntensity: 0.52,
      }),
    );
    const angle = (index / spikeCount) * Math.PI * 2;
    spike.position.set(
      Math.cos(angle) * bumper.radius * 0.9,
      0,
      Math.sin(angle) * bumper.radius * 0.9,
    );
    spike.rotation.z = Math.PI / 2;
    spike.rotation.y = -angle;
    group.add(spike);
    return spike;
  });

  return { group, shellMaterial, cageMaterial, ring, spikes };
}

function createTrapdoorVisual(trapdoor: TrapdoorConfig) {
  const group = new THREE.Group();

  const frameMaterial = new THREE.MeshStandardMaterial({
    color: "#10344d",
    roughness: 0.52,
    metalness: 0.64,
    emissive: "#0f2d40",
    emissiveIntensity: 0.28,
  });
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(
      trapdoor.size[0] + 0.28,
      Math.max(0.26, trapdoor.size[1] * 0.42),
      trapdoor.size[2] + 0.28,
    ),
    frameMaterial,
  );
  frame.receiveShadow = true;
  group.add(frame);

  const panelMaterial = new THREE.MeshStandardMaterial({
    color: trapdoor.color,
    roughness: 0.22,
    metalness: 0.78,
    emissive: new THREE.Color(trapdoor.color).multiplyScalar(0.62),
    emissiveIntensity: 0.44,
  });
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(trapdoor.size[0], trapdoor.size[1], trapdoor.size[2]),
    panelMaterial,
  );
  panel.castShadow = false;
  panel.receiveShadow = true;
  panel.position.y = trapdoor.size[1] * 0.12;
  group.add(panel);

  const stripeMaterial = new THREE.MeshBasicMaterial({
    color: "#fff3b0",
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
  });
  const stripes = [-0.26, 0, 0.26].map((offset) => {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(trapdoor.size[0] * 0.7, 0.03, 0.18),
      stripeMaterial,
    );
    stripe.position.set(0, trapdoor.size[1] * 0.64, offset * trapdoor.size[2]);
    group.add(stripe);
    return stripe;
  });

  const ring = new THREE.Mesh(
    new THREE.TorusGeometry(
      Math.max(0.58, Math.min(trapdoor.size[0], trapdoor.size[2]) * 0.28),
      0.05,
      8,
      28,
    ),
    new THREE.MeshBasicMaterial({
      color: "#f7ffd4",
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    }),
  );
  ring.rotation.x = Math.PI / 2;
  ring.position.y = trapdoor.size[1] * 0.76;
  group.add(ring);

  return {
    group,
    frameMaterial,
    panel,
    panelMaterial,
    stripeMaterial,
    stripes,
    ring,
  };
}

function createFanVisual(fan: FanConfig, graphicsQuality: GraphicsQualityMode) {
  const group = new THREE.Group();

  const housingMaterial = new THREE.MeshStandardMaterial({
    color: fan.color,
    roughness: 0.22,
    metalness: 0.76,
    emissive: new THREE.Color(fan.color).multiplyScalar(0.6),
    emissiveIntensity: 0.52,
  });
  const housing = new THREE.Mesh(
    createCylinderGeometry(
      fan.size[0] * 0.24,
      fan.size[0] * 0.24,
      fan.size[2] * 0.42,
      20,
      graphicsQuality,
    ),
    housingMaterial,
  );
  housing.rotation.x = Math.PI / 2;
  housing.castShadow = false;
  housing.receiveShadow = true;
  group.add(housing);

  const ringMaterial = new THREE.MeshBasicMaterial({
    color: "#ebffff",
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
  });
  const ring = new THREE.Mesh(
    createTorusGeometry(
      Math.max(fan.size[0], fan.size[2]) * 0.34,
      0.08,
      10,
      36,
      graphicsQuality,
    ),
    ringMaterial,
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const bladeGroup = new THREE.Group();
  const bladeMaterial = new THREE.MeshStandardMaterial({
    color: "#f2fffc",
    roughness: 0.18,
    metalness: 0.58,
    emissive: "#d6fffb",
    emissiveIntensity: 0.3,
  });
  const blades = Array.from({ length: 3 }, (_, index) => {
    const blade = new THREE.Mesh(
      new THREE.BoxGeometry(fan.size[0] * 0.1, 0.08, fan.size[2] * 0.44),
      bladeMaterial,
    );
    blade.rotation.y = (index / 3) * Math.PI * 2;
    bladeGroup.add(blade);
    return blade;
  });
  group.add(bladeGroup);

  const plumeMaterial = new THREE.MeshBasicMaterial({
    color: fan.color,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
    wireframe: true,
  });
  const plume = new THREE.Mesh(
    createCylinderGeometry(
      fan.size[0] * 0.3,
      fan.size[0] * 0.56,
      fan.size[1],
      18,
      graphicsQuality,
      1,
      true,
    ),
    plumeMaterial,
  );
  plume.position.y = fan.size[1] * 0.46;
  group.add(plume);

  return {
    group,
    housingMaterial,
    bladeGroup,
    blades,
    ringMaterial,
    ring,
    plumeMaterial,
    plume,
  };
}

function getPulseBeaconWindow(elapsedSeconds: number, beacon: PulseBeaconConfig) {
  const shiftedTime = elapsedSeconds + (beacon.phase ?? 0);
  const cycleTime = shiftedTime % beacon.pulseInterval;
  return {
    active: cycleTime <= beacon.activeWindow,
    progress: cycleTime / beacon.pulseInterval,
    windowProgress:
      beacon.activeWindow > 0 ? Math.min(1, cycleTime / beacon.activeWindow) : 1,
  };
}

function createPulseBeaconVisual(
  beacon: PulseBeaconConfig,
  graphicsQuality: GraphicsQualityMode,
) {
  const group = new THREE.Group();

  const coreMaterial = new THREE.MeshStandardMaterial({
    color: beacon.color,
    roughness: 0.18,
    metalness: 0.74,
    emissive: new THREE.Color(beacon.color).multiplyScalar(0.62),
    emissiveIntensity: 0.54,
  });
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(beacon.radius * 0.24, 0), coreMaterial);
  core.castShadow = false;
  group.add(core);

  const stem = new THREE.Mesh(
    createCylinderGeometry(
      beacon.radius * 0.08,
      beacon.radius * 0.12,
      beacon.radius * 0.8,
      12,
      graphicsQuality,
    ),
    new THREE.MeshStandardMaterial({
      color: "#294457",
      roughness: 0.34,
      metalness: 0.62,
      emissive: "#162532",
      emissiveIntensity: 0.3,
    }),
  );
  stem.position.y = -beacon.radius * 0.4;
  group.add(stem);

  const haloMaterial = new THREE.MeshBasicMaterial({
    color: "#fff0d2",
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  const halo = new THREE.Mesh(
    createTorusGeometry(beacon.radius * 0.42, 0.06, 10, 34, graphicsQuality),
    haloMaterial,
  );
  halo.rotation.x = Math.PI / 2;
  group.add(halo);

  const waveMaterial = new THREE.MeshBasicMaterial({
    color: beacon.color,
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const wave = new THREE.Mesh(
    createRingGeometry(beacon.radius * 0.36, beacon.radius * 0.42, 42, graphicsQuality),
    waveMaterial,
  );
  wave.rotation.x = -Math.PI / 2;
  group.add(wave);

  return {
    group,
    coreMaterial,
    core,
    haloMaterial,
    halo,
    waveMaterial,
    wave,
  };
}

function createTeleporterVisual(
  teleporter: TeleporterConfig,
  graphicsQuality: GraphicsQualityMode,
) {
  const group = new THREE.Group();

  const ringMaterial = new THREE.MeshStandardMaterial({
    color: teleporter.color,
    roughness: 0.18,
    metalness: 0.8,
    emissive: new THREE.Color(teleporter.color).multiplyScalar(0.78),
    emissiveIntensity: 0.62,
  });
  const ring = new THREE.Mesh(
    createTorusGeometry(teleporter.radius * 0.9, 0.14, 14, 40, graphicsQuality),
    ringMaterial,
  );
  ring.rotation.x = Math.PI / 2;
  group.add(ring);

  const columnMaterial = new THREE.MeshBasicMaterial({
    color: teleporter.color,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
  });
  const column = new THREE.Mesh(
    createCylinderGeometry(
      teleporter.radius * 0.44,
      teleporter.radius * 0.62,
      teleporter.radius * 2.2,
      18,
      graphicsQuality,
      1,
      true,
    ),
    columnMaterial,
  );
  group.add(column);

  const coreMaterial = new THREE.MeshBasicMaterial({
    color: "#f3e7ff",
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
  });
  const core = new THREE.Mesh(
    createSphereGeometry(teleporter.radius * 0.34, 18, 16, graphicsQuality),
    coreMaterial,
  );
  core.position.y = 0.12;
  group.add(core);

  return {
    group,
    ringMaterial,
    ring,
    columnMaterial,
    column,
    coreMaterial,
    core,
  };
}

export type WorldVisualsHandle = ReturnType<typeof createWorldVisuals>;

export function createWorldVisuals(
  scene: THREE.Scene,
  physics: PhysicsWorld,
  level: LevelDefinition,
  initialSkin: PlayerSkinPalette,
  initialTrail: TrailEffectVisual,
): WorldVisuals {
  const geometryQuality = getSceneGraphicsQuality(scene);

  // Remove an object from its parent AND dispose every geometry/material it
  // owns. Used by the remove*Visual helpers so Forge edits that move or delete
  // objects don't leak GPU resources over a long authoring session.
  function disposeObject3D(object: THREE.Object3D): void {
    object.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        if (mesh.geometry) {
          mesh.geometry.dispose();
        }
        const material = mesh.material;
        if (Array.isArray(material)) {
          for (const mat of material) mat.dispose();
        } else if (material) {
          material.dispose();
        }
      }
    });
    if (object.parent) {
      object.parent.remove(object);
    }
  }

  const playerMaterial = new THREE.MeshStandardMaterial({
    color: initialSkin.coreColor,
    roughness: 0.18,
    metalness: 0.84,
    emissive: new THREE.Color(initialSkin.emissiveColor),
    emissiveIntensity: 0.35,
  });
  const playerMesh = new THREE.Mesh(
    createSphereGeometry(level.playerRadius, 32, 32, geometryQuality),
    playerMaterial,
  );
  playerMesh.castShadow = true;
  playerMesh.receiveShadow = true;
  scene.add(playerMesh);

  const playerGlowMaterial = new THREE.MeshBasicMaterial({
    color: initialSkin.glowColor,
    transparent: true,
    opacity: 0.4,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const playerGlow = new THREE.Mesh(
    createRingGeometry(level.playerRadius * 1.25, level.playerRadius * 1.8, 32, geometryQuality),
    playerGlowMaterial,
  );
  playerGlow.rotation.x = -Math.PI / 2;
  scene.add(playerGlow);

  const playerLight = new THREE.PointLight(initialSkin.lightColor, 1.5, 24, 2);
  scene.add(playerLight);
  let currentSkin = initialSkin;
  let currentTrail = initialTrail;

  function applyPlayerSkin(nextSkin: PlayerSkinPalette) {
    currentSkin = nextSkin;
    playerMaterial.color.set(nextSkin.coreColor);
    playerGlowMaterial.color.set(nextSkin.glowColor);
    playerLight.color.set(nextSkin.lightColor);
  }

  const trailGeometry = createSphereGeometry(level.playerRadius * 0.34, 12, 12, geometryQuality);
  const trailNodes = Array.from({ length: 7 }, (_, index) => {
    const material = new THREE.MeshBasicMaterial({
      color: index === 0 ? currentTrail.accentColor : currentTrail.color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(trailGeometry, material);
    mesh.visible = false;
    scene.add(mesh);
    return { mesh, material };
  });
  const trailTarget = new THREE.Vector3();

  function applyPlayerTrail(nextTrail: TrailEffectVisual) {
    currentTrail = nextTrail;
    trailNodes.forEach(({ material }, index) => {
      material.color.set(index === 0 ? nextTrail.accentColor : nextTrail.color);
    });
  }

  const gyroRing = new THREE.Mesh(
    createTorusGeometry(level.playerRadius * 1.55, 0.12, 12, 36, geometryQuality),
    new THREE.MeshBasicMaterial({
      color: "#dafcff",
      transparent: true,
      opacity: 0.68,
      depthWrite: false,
    }),
  );
  gyroRing.rotation.x = Math.PI / 2;
  gyroRing.visible = false;
  scene.add(gyroRing);

  const speedAura = new THREE.Group();
  speedAura.visible = false;
  scene.add(speedAura);

  const speedRings = Array.from({ length: 3 }, (_, index) => {
    const ring = new THREE.Mesh(
      createTorusGeometry(
        level.playerRadius * (1.35 + index * 0.18),
        0.08,
        10,
        34,
        geometryQuality,
      ),
      new THREE.MeshBasicMaterial({
        color: index === 1 ? "#ffd79a" : "#ffb86f",
        transparent: true,
        opacity: 0.55 - index * 0.1,
        depthWrite: false,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    speedAura.add(ring);
    return ring;
  });

  const megaShell = new THREE.Group();
  megaShell.visible = false;
  scene.add(megaShell);

  const megaCore = new THREE.Mesh(
    createSphereGeometry(level.playerRadius * 1.42, 28, 24, geometryQuality),
    new THREE.MeshBasicMaterial({
      color: "#95ff8d",
      transparent: true,
      opacity: 0.16,
      depthWrite: false,
    }),
  );
  megaShell.add(megaCore);

  const megaRing = new THREE.Mesh(
    createTorusGeometry(level.playerRadius * 1.78, 0.12, 12, 40, geometryQuality),
    new THREE.MeshBasicMaterial({
      color: "#efffe6",
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
  );
  megaRing.rotation.x = Math.PI / 2;
  megaShell.add(megaRing);

  const shockwaveBurst = new THREE.Group();
  shockwaveBurst.visible = false;
  scene.add(shockwaveBurst);

  const shockwaveShellMaterial = new THREE.MeshBasicMaterial({
    color: "#ff8cb2",
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
  });
  const shockwaveShell = new THREE.Mesh(
    createSphereGeometry(level.playerRadius * 1.24, 24, 18, geometryQuality),
    shockwaveShellMaterial,
  );
  shockwaveBurst.add(shockwaveShell);

  const shockwaveRingMaterial = new THREE.MeshBasicMaterial({
    color: "#ffe6f1",
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });
  const shockwaveRing = new THREE.Mesh(
    createTorusGeometry(level.playerRadius * 1.8, 0.1, 12, 40, geometryQuality),
    shockwaveRingMaterial,
  );
  shockwaveRing.rotation.x = Math.PI / 2;
  shockwaveBurst.add(shockwaveRing);

  const shockwaveRippleMaterial = new THREE.MeshBasicMaterial({
    color: "#ff94bc",
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const shockwaveRipple = new THREE.Mesh(
    createRingGeometry(
      level.playerRadius * 1.02,
      level.playerRadius * 2.05,
      40,
      geometryQuality,
    ),
    shockwaveRippleMaterial,
  );
  shockwaveRipple.rotation.x = -Math.PI / 2;
  shockwaveBurst.add(shockwaveRipple);

  const ghostMesh = new THREE.Mesh(
    createSphereGeometry(level.playerRadius, 24, 24, geometryQuality),
    new THREE.MeshBasicMaterial({
      color: "#9ae8ff",
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  ghostMesh.visible = false;
  scene.add(ghostMesh);

  const ghostRing = new THREE.Mesh(
    createTorusGeometry(level.playerRadius * 1.38, 0.08, 10, 36, geometryQuality),
    new THREE.MeshBasicMaterial({
      color: "#d9fbff",
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    }),
  );
  ghostRing.rotation.x = Math.PI / 2;
  ghostRing.visible = false;
  scene.add(ghostRing);

  let currentLevel = level;

  // ── per-family diff helpers (create / remove / update) ───────────────────

  // Generic diffCollection: compares two collections by id and calls
  // create/update/remove as needed.
  interface DiffHandlers<T> {
    create: (item: T) => void;
    update: (previous: T, next: T) => void;
    remove: (previous: T) => void;
  }

  function diffCollection<T extends { id: string }>(
    _label: string,
    previous: readonly T[],
    next: readonly T[],
    handlers: DiffHandlers<T>,
  ): void {
    const previousById = new Map(previous.map((item) => [item.id, item]));
    const nextById = new Map(next.map((item) => [item.id, item]));

    for (const [id, prev] of previousById) {
      if (!nextById.has(id)) {
        handlers.remove(prev);
      }
    }

    for (const [id, nextItem] of nextById) {
      const prev = previousById.get(id);
      if (!prev) {
        handlers.create(nextItem);
      } else if (prev !== nextItem) {
        handlers.update(prev, nextItem);
      }
    }
  }

  // ── platforms ─────────────────────────────────────────────────────────────
  const platformVisuals: Array<{ platform: typeof level.platforms[number]; group: THREE.Group }> = [];

  function addPlatformVisual(platform: typeof level.platforms[number]) {
    const group = createOutlinedBox(platform.size, platform.color);
    group.position.set(platform.position[0], platform.position[1], platform.position[2]);
    if (platform.rotation) {
      group.rotation.set(platform.rotation[0], platform.rotation[1], platform.rotation[2]);
    }
    group.userData.forgeObjectId = { collection: "platforms", id: platform.id };
    scene.add(group);
    platformVisuals.push({ platform, group });
  }

  function removePlatformVisual(platform: typeof level.platforms[number]) {
    const index = platformVisuals.findIndex((v) => v.platform.id === platform.id);
    if (index !== -1) {
      disposeObject3D(platformVisuals[index].group);
      platformVisuals.splice(index, 1);
    }
  }

  level.platforms.forEach((platform) => {
    addPlatformVisual(platform);
  });

  // ── movingPlatforms ───────────────────────────────────────────────────────
  // Physics bodies for moving platforms are owned by the PhysicsWorld (passed
  // in as `physics`). The visuals factory only manages the Three.js groups
  // and associates them with the pre-built bodies.
  const movingPlatformVisuals: Array<{ config: typeof level.movingPlatforms[number]; body: import("@dimforge/rapier3d-compat").RigidBody; group: THREE.Group }> = [];

  function addMovingPlatformVisual(config: typeof level.movingPlatforms[number]) {
    // Find the corresponding physics body from PhysicsWorld.
    const runtime = physics.movingPlatforms.find((mp) => mp.config.id === config.id);
    if (!runtime) return; // no physics body yet — skip
    const group = createOutlinedBox(config.size, config.color);
    group.userData.forgeObjectId = { collection: "movingPlatforms", id: config.id };
    scene.add(group);
    movingPlatformVisuals.push({ config, body: runtime.body, group });
  }

  function removeMovingPlatformVisual(config: typeof level.movingPlatforms[number]) {
    const index = movingPlatformVisuals.findIndex((v) => v.config.id === config.id);
    if (index !== -1) {
      disposeObject3D(movingPlatformVisuals[index].group);
      movingPlatformVisuals.splice(index, 1);
    }
  }

  level.movingPlatforms.forEach((config) => addMovingPlatformVisual(config));

  // ── pickups ───────────────────────────────────────────────────────────────
  type PickupVisual = { pickup: typeof level.pickups[number]; group: THREE.Group; ring: THREE.Mesh };
  const pickupVisuals: PickupVisual[] = [];

  function addPickupVisual(pickup: typeof level.pickups[number]) {
    const group = new THREE.Group();
    const shard = new THREE.Mesh(
      new THREE.OctahedronGeometry(1.1, 0),
      new THREE.MeshStandardMaterial({
        color: "#c7ff7c",
        roughness: 0.14,
        metalness: 0.55,
        emissive: "#b7ff66",
        emissiveIntensity: 0.8,
      }),
    );
    shard.castShadow = false;
    group.add(shard);

    const ring = new THREE.Mesh(
      createTorusGeometry(1.6, 0.08, 10, 32, geometryQuality),
      new THREE.MeshBasicMaterial({
        color: "#edffbe",
        transparent: true,
        opacity: 0.72,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    group.position.set(pickup.position[0], pickup.position[1], pickup.position[2]);
    group.userData.forgeObjectId = { collection: "pickups", id: pickup.id };
    scene.add(group);
    pickupVisuals.push({ pickup, group, ring });
  }

  function removePickupVisual(pickup: typeof level.pickups[number]) {
    const index = pickupVisuals.findIndex((v) => v.pickup.id === pickup.id);
    if (index !== -1) {
      disposeObject3D(pickupVisuals[index].group);
      pickupVisuals.splice(index, 1);
    }
  }

  level.pickups.forEach((pickup) => addPickupVisual(pickup));

  // ── powerups ──────────────────────────────────────────────────────────────
  type PowerupVisual = ReturnType<typeof createPowerupVisual> & {
    powerup: typeof level.powerups[number];
    accentBaseRotationY: number;
  };
  const powerupVisuals: PowerupVisual[] = [];

  function addPowerupVisual(powerup: typeof level.powerups[number]) {
    const { group, core, outerRing, accent } = createPowerupVisual(powerup, geometryQuality);
    group.position.set(powerup.position[0], powerup.position[1], powerup.position[2]);
    group.userData.forgeObjectId = { collection: "powerups", id: powerup.id };
    scene.add(group);
    powerupVisuals.push({
      powerup,
      group,
      core,
      outerRing,
      accent,
      accentBaseRotationY: accent.rotation.y,
    });
  }

  function removePowerupVisual(powerup: typeof level.powerups[number]) {
    const index = powerupVisuals.findIndex((v) => v.powerup.id === powerup.id);
    if (index !== -1) {
      disposeObject3D(powerupVisuals[index].group);
      powerupVisuals.splice(index, 1);
    }
  }

  level.powerups.forEach((powerup) => addPowerupVisual(powerup));

  // ── timeBonuses ───────────────────────────────────────────────────────────
  type TimeBonusVisual = ReturnType<typeof createTimeBonusVisual> & { timeBonus: typeof level.timeBonuses[number] };
  const timeBonusVisuals: TimeBonusVisual[] = [];

  function addTimeBonusVisual(timeBonus: typeof level.timeBonuses[number]) {
    const { group, halo, minuteHand, hourHand, jewel } = createTimeBonusVisual(geometryQuality);
    group.position.set(timeBonus.position[0], timeBonus.position[1], timeBonus.position[2]);
    group.userData.forgeObjectId = { collection: "timeBonuses", id: timeBonus.id };
    scene.add(group);
    timeBonusVisuals.push({ timeBonus, group, halo, minuteHand, hourHand, jewel });
  }

  function removeTimeBonusVisual(timeBonus: typeof level.timeBonuses[number]) {
    const index = timeBonusVisuals.findIndex((v) => v.timeBonus.id === timeBonus.id);
    if (index !== -1) {
      disposeObject3D(timeBonusVisuals[index].group);
      timeBonusVisuals.splice(index, 1);
    }
  }

  level.timeBonuses.forEach((timeBonus) => addTimeBonusVisual(timeBonus));

  // ── eggs ──────────────────────────────────────────────────────────────────
  type EggVisual = ReturnType<typeof createEggVisual> & { egg: typeof level.eggs[number] };
  const eggVisuals: EggVisual[] = [];

  function addEggVisual(egg: typeof level.eggs[number]) {
    const { group, shell, halo, haloMaterial, tracer } = createEggVisual(egg, geometryQuality);
    group.userData.forgeObjectId = { collection: "eggs", id: egg.id };
    scene.add(group);
    eggVisuals.push({ egg, group, shell, halo, haloMaterial, tracer });
  }

  function removeEggVisual(egg: typeof level.eggs[number]) {
    const index = eggVisuals.findIndex((v) => v.egg.id === egg.id);
    if (index !== -1) {
      disposeObject3D(eggVisuals[index].group);
      eggVisuals.splice(index, 1);
    }
  }

  level.eggs.forEach((egg) => addEggVisual(egg));

  // ── boostPads ─────────────────────────────────────────────────────────────
  type BoostVisual = { pad: typeof level.boostPads[number]; group: THREE.Group; ring: THREE.Mesh };
  const boostVisuals: BoostVisual[] = [];

  function addBoostPadVisual(pad: typeof level.boostPads[number]) {
    const group = new THREE.Group();
    const plate = new THREE.Mesh(
      new THREE.BoxGeometry(pad.size[0], pad.size[1], pad.size[2]),
      new THREE.MeshStandardMaterial({
        color: pad.color,
        roughness: 0.18,
        metalness: 0.78,
        emissive: new THREE.Color(pad.color).multiplyScalar(0.8),
        emissiveIntensity: 0.8,
      }),
    );
    plate.receiveShadow = true;
    group.add(plate);

    const ring = new THREE.Mesh(
      createTorusGeometry(pad.size[0] * 0.32, 0.15, 12, 32, geometryQuality),
      new THREE.MeshBasicMaterial({
        color: "#fff1d2",
        transparent: true,
        opacity: 0.55,
      }),
    );
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.18;
    group.add(ring);

    group.position.set(pad.position[0], pad.position[1], pad.position[2]);
    group.userData.forgeObjectId = { collection: "boostPads", id: pad.id };
    scene.add(group);
    boostVisuals.push({ pad, group, ring });
  }

  function removeBoostPadVisual(pad: typeof level.boostPads[number]) {
    const index = boostVisuals.findIndex((v) => v.pad.id === pad.id);
    if (index !== -1) {
      disposeObject3D(boostVisuals[index].group);
      boostVisuals.splice(index, 1);
    }
  }

  level.boostPads.forEach((pad) => addBoostPadVisual(pad));

  // ── bumpers ───────────────────────────────────────────────────────────────
  type BumperVisual = ReturnType<typeof createBumperVisual> & { bumper: typeof level.bumpers[number] };
  const bumperVisuals: BumperVisual[] = [];

  function addBumperVisual(bumper: typeof level.bumpers[number]) {
    const { group, shellMaterial, cageMaterial, ring, spikes } = createBumperVisual(bumper);
    group.position.set(bumper.position[0], bumper.position[1], bumper.position[2]);
    group.userData.forgeObjectId = { collection: "bumpers", id: bumper.id };
    scene.add(group);
    bumperVisuals.push({ bumper, group, shellMaterial, cageMaterial, ring, spikes });
  }

  function removeBumperVisual(bumper: typeof level.bumpers[number]) {
    const index = bumperVisuals.findIndex((v) => v.bumper.id === bumper.id);
    if (index !== -1) {
      disposeObject3D(bumperVisuals[index].group);
      bumperVisuals.splice(index, 1);
    }
  }

  level.bumpers.forEach((bumper) => addBumperVisual(bumper));

  // ── trapdoors ─────────────────────────────────────────────────────────────
  type TrapdoorVisual = ReturnType<typeof createTrapdoorVisual> & { trapdoor: typeof level.trapdoors[number] };
  const trapdoorVisuals: TrapdoorVisual[] = [];

  function addTrapdoorVisual(trapdoor: typeof level.trapdoors[number]) {
    const { group, frameMaterial, panel, panelMaterial, stripeMaterial, stripes, ring } =
      createTrapdoorVisual(trapdoor);
    group.position.set(trapdoor.position[0], trapdoor.position[1], trapdoor.position[2]);
    if (trapdoor.rotation) {
      group.rotation.set(trapdoor.rotation[0], trapdoor.rotation[1], trapdoor.rotation[2]);
    }
    group.userData.forgeObjectId = { collection: "trapdoors", id: trapdoor.id };
    scene.add(group);
    trapdoorVisuals.push({ trapdoor, group, frameMaterial, panel, panelMaterial, stripeMaterial, stripes, ring });
  }

  function removeTrapdoorVisual(trapdoor: typeof level.trapdoors[number]) {
    const index = trapdoorVisuals.findIndex((v) => v.trapdoor.id === trapdoor.id);
    if (index !== -1) {
      disposeObject3D(trapdoorVisuals[index].group);
      trapdoorVisuals.splice(index, 1);
    }
  }

  level.trapdoors.forEach((trapdoor) => addTrapdoorVisual(trapdoor));

  // ── fans ──────────────────────────────────────────────────────────────────
  type FanVisual = ReturnType<typeof createFanVisual> & { fan: typeof level.fans[number] };
  const fanVisuals: FanVisual[] = [];

  function addFanVisual(fan: typeof level.fans[number]) {
    const { group, housingMaterial, bladeGroup, blades, ringMaterial, ring, plumeMaterial, plume } =
      createFanVisual(fan, geometryQuality);
    group.position.set(fan.position[0], fan.position[1], fan.position[2]);
    group.userData.forgeObjectId = { collection: "fans", id: fan.id };
    scene.add(group);
    fanVisuals.push({ fan, group, housingMaterial, bladeGroup, blades, ringMaterial, ring, plumeMaterial, plume });
  }

  function removeFanVisual(fan: typeof level.fans[number]) {
    const index = fanVisuals.findIndex((v) => v.fan.id === fan.id);
    if (index !== -1) {
      disposeObject3D(fanVisuals[index].group);
      fanVisuals.splice(index, 1);
    }
  }

  level.fans.forEach((fan) => addFanVisual(fan));

  // ── pulseBeacons ──────────────────────────────────────────────────────────
  type PulseBeaconVisual = ReturnType<typeof createPulseBeaconVisual> & { beacon: typeof level.pulseBeacons[number] };
  const pulseBeaconVisuals: PulseBeaconVisual[] = [];

  function addPulseBeaconVisual(beacon: typeof level.pulseBeacons[number]) {
    const { group, coreMaterial, core, haloMaterial, halo, waveMaterial, wave } =
      createPulseBeaconVisual(beacon, geometryQuality);
    group.position.set(beacon.position[0], beacon.position[1], beacon.position[2]);
    group.userData.forgeObjectId = { collection: "pulseBeacons", id: beacon.id };
    scene.add(group);
    pulseBeaconVisuals.push({ beacon, group, coreMaterial, core, haloMaterial, halo, waveMaterial, wave });
  }

  function removePulseBeaconVisual(beacon: typeof level.pulseBeacons[number]) {
    const index = pulseBeaconVisuals.findIndex((v) => v.beacon.id === beacon.id);
    if (index !== -1) {
      disposeObject3D(pulseBeaconVisuals[index].group);
      pulseBeaconVisuals.splice(index, 1);
    }
  }

  level.pulseBeacons.forEach((beacon) => addPulseBeaconVisual(beacon));

  // ── teleporters ───────────────────────────────────────────────────────────
  type TeleporterVisual = ReturnType<typeof createTeleporterVisual> & { teleporter: typeof level.teleporters[number] };
  const teleporterVisuals: TeleporterVisual[] = [];

  function addTeleporterVisual(teleporter: typeof level.teleporters[number]) {
    const { group, ringMaterial, ring, columnMaterial, column, coreMaterial, core } =
      createTeleporterVisual(teleporter, geometryQuality);
    group.position.set(teleporter.position[0], teleporter.position[1], teleporter.position[2]);
    group.userData.forgeObjectId = { collection: "teleporters", id: teleporter.id };
    scene.add(group);
    teleporterVisuals.push({ teleporter, group, ringMaterial, ring, columnMaterial, column, coreMaterial, core });
  }

  function removeTeleporterVisual(teleporter: typeof level.teleporters[number]) {
    const index = teleporterVisuals.findIndex((v) => v.teleporter.id === teleporter.id);
    if (index !== -1) {
      disposeObject3D(teleporterVisuals[index].group);
      teleporterVisuals.splice(index, 1);
    }
  }

  level.teleporters.forEach((teleporter) => addTeleporterVisual(teleporter));

  // ── flowVolumes ───────────────────────────────────────────────────────────
  type FlowVolumeVisual = {
    flowVolume: typeof level.flowVolumes[number];
    shellMaterial: THREE.MeshBasicMaterial;
    beamMaterial: THREE.MeshBasicMaterial;
    capMaterial: THREE.MeshStandardMaterial;
    rings: { ring: THREE.Mesh; ringMaterial: THREE.MeshBasicMaterial; offset: number }[];
    streamLength: number;
    group: THREE.Group;
  };
  const flowVolumeVisuals: FlowVolumeVisual[] = [];

  function addFlowVolumeVisual(flowVolume: typeof level.flowVolumes[number]) {
    const group = new THREE.Group();
    group.position.set(flowVolume.position[0], flowVolume.position[1], flowVolume.position[2]);

    const shellMaterial = new THREE.MeshBasicMaterial({
      color: flowVolume.color,
      transparent: true,
      opacity: 0.12,
      wireframe: true,
      depthWrite: false,
    });
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(flowVolume.size[0], flowVolume.size[1], flowVolume.size[2]),
      shellMaterial,
    );
    group.add(shell);

    const streamGroup = new THREE.Group();
    const direction = new THREE.Vector3(
      flowVolume.direction[0],
      flowVolume.direction[1],
      flowVolume.direction[2],
    ).normalize();
    streamGroup.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction);

    const streamLength = Math.max(flowVolume.size[0], flowVolume.size[1], flowVolume.size[2]) * 0.92;
    const streamRadius = Math.max(0.9, Math.min(flowVolume.size[0], flowVolume.size[2]) * 0.18);

    const beamMaterial = new THREE.MeshBasicMaterial({
      color: flowVolume.color,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(
      createCylinderGeometry(
        streamRadius * 0.75,
        streamRadius,
        streamLength,
        18,
        geometryQuality,
        1,
        true,
      ),
      beamMaterial,
    );
    streamGroup.add(beam);

    const capMaterial = new THREE.MeshStandardMaterial({
      color: flowVolume.color,
      roughness: 0.18,
      metalness: 0.62,
      emissive: new THREE.Color(flowVolume.color).multiplyScalar(0.85),
      emissiveIntensity: 0.5,
    });
    const cap = new THREE.Mesh(
      createConeGeometry(streamRadius * 1.15, streamLength * 0.22, 18, geometryQuality),
      capMaterial,
    );
    cap.position.y = streamLength * 0.42;
    streamGroup.add(cap);

    const rings = Array.from({ length: 3 }, (_, index) => {
      const ringMaterial = new THREE.MeshBasicMaterial({
        color: "#f3feff",
        transparent: true,
        opacity: 0.24,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(
        createTorusGeometry(streamRadius * 1.28, 0.06, 10, 32, geometryQuality),
        ringMaterial,
      );
      ring.rotation.x = Math.PI / 2;
      streamGroup.add(ring);
      return { ring, ringMaterial, offset: index / 3 };
    });

    group.add(streamGroup);
    group.userData.forgeObjectId = { collection: "flowVolumes", id: flowVolume.id };
    scene.add(group);
    flowVolumeVisuals.push({ flowVolume, shellMaterial, beamMaterial, capMaterial, rings, streamLength, group });
  }

  function removeFlowVolumeVisual(flowVolume: typeof level.flowVolumes[number]) {
    const index = flowVolumeVisuals.findIndex((v) => v.flowVolume.id === flowVolume.id);
    if (index !== -1) {
      disposeObject3D(flowVolumeVisuals[index].group);
      flowVolumeVisuals.splice(index, 1);
    }
  }

  level.flowVolumes.forEach((flowVolume) => addFlowVolumeVisual(flowVolume));

  // ── magnets ───────────────────────────────────────────────────────────────
  type MagnetVisual = ReturnType<typeof createMagnetVisual> & { magnet: typeof level.magnets[number] };
  const magnetVisuals: MagnetVisual[] = [];

  function addMagnetVisual(magnet: typeof level.magnets[number]) {
    const { group, coreMaterial, core, cageMaterial, cage, ringMaterial, ring, fieldMaterial, field, shard } =
      createMagnetVisual(magnet, geometryQuality);
    group.position.set(magnet.position[0], magnet.position[1], magnet.position[2]);
    group.userData.forgeObjectId = { collection: "magnets", id: magnet.id };
    scene.add(group);
    magnetVisuals.push({ magnet, group, coreMaterial, core, cageMaterial, cage, ringMaterial, ring, fieldMaterial, field, shard });
  }

  function removeMagnetVisual(magnet: typeof level.magnets[number]) {
    const index = magnetVisuals.findIndex((v) => v.magnet.id === magnet.id);
    if (index !== -1) {
      disposeObject3D(magnetVisuals[index].group);
      magnetVisuals.splice(index, 1);
    }
  }

  level.magnets.forEach((magnet) => addMagnetVisual(magnet));

  // ── hazards ───────────────────────────────────────────────────────────────
  type HazardVisual = { hazard: typeof level.hazards[number]; mesh: THREE.Mesh };
  const hazardVisuals: HazardVisual[] = [];

  function addHazardVisual(hazard: typeof level.hazards[number]) {
    const size = [
      hazard.max[0] - hazard.min[0],
      hazard.max[1] - hazard.min[1],
      hazard.max[2] - hazard.min[2],
    ] as const;
    const center = [
      (hazard.min[0] + hazard.max[0]) * 0.5,
      (hazard.min[1] + hazard.max[1]) * 0.5,
      (hazard.min[2] + hazard.max[2]) * 0.5,
    ] as const;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size[0], size[1], size[2]),
      new THREE.MeshBasicMaterial({
        color: "#ff576a",
        transparent: true,
        opacity: 0.26,
      }),
    );
    mesh.position.set(center[0], center[1], center[2]);
    mesh.userData.forgeObjectId = { collection: "hazards", id: hazard.id };
    scene.add(mesh);
    hazardVisuals.push({ hazard, mesh });
  }

  function removeHazardVisual(hazard: typeof level.hazards[number]) {
    const index = hazardVisuals.findIndex((v) => v.hazard.id === hazard.id);
    if (index !== -1) {
      disposeObject3D(hazardVisuals[index].mesh);
      hazardVisuals.splice(index, 1);
    }
  }

  level.hazards.forEach((hazard) => addHazardVisual(hazard));

  // ── checkpoints ───────────────────────────────────────────────────────────
  type CheckpointVisual = {
    checkpoint: typeof level.checkpoints[number];
    group: THREE.Group;
    ringMaterial: THREE.MeshBasicMaterial;
    beamMaterial: THREE.MeshBasicMaterial;
    marker: THREE.Mesh;
    markerMaterial: THREE.MeshStandardMaterial;
    statusKey: { value: string };
  };
  const checkpointVisuals: CheckpointVisual[] = [];

  function addCheckpointVisual(checkpoint: typeof level.checkpoints[number]) {
    const group = new THREE.Group();
    group.position.set(
      checkpoint.position[0],
      checkpoint.position[1],
      checkpoint.position[2],
    );

    const ringMaterial = new THREE.MeshBasicMaterial({
      color: "#79f2ff",
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(
      createTorusGeometry(checkpoint.radius * 0.68, 0.14, 12, 48, geometryQuality),
      ringMaterial,
    );
    ring.rotation.x = Math.PI / 2;
    group.add(ring);

    const beamMaterial = new THREE.MeshBasicMaterial({
      color: "#79f2ff",
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(
      createCylinderGeometry(
        checkpoint.radius * 0.4,
        checkpoint.radius * 0.64,
        4.2,
        20,
        geometryQuality,
        1,
        true,
      ),
      beamMaterial,
    );
    beam.position.y = -2.1;
    group.add(beam);

    const marker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.7, 0),
      new THREE.MeshStandardMaterial({
        color: "#b9feff",
        roughness: 0.18,
        metalness: 0.62,
        emissive: "#79f2ff",
        emissiveIntensity: 0.75,
      }),
    );
    marker.castShadow = false;
    marker.position.y = 0.95;
    group.add(marker);
    const markerMaterial = marker.material as THREE.MeshStandardMaterial;

    group.userData.forgeObjectId = { collection: "checkpoints", id: checkpoint.id };
    scene.add(group);
    checkpointVisuals.push({
      checkpoint,
      group,
      ringMaterial,
      beamMaterial,
      marker,
      markerMaterial,
      statusKey: { value: "" },
    });
  }

  function removeCheckpointVisual(checkpoint: typeof level.checkpoints[number]) {
    const index = checkpointVisuals.findIndex((v) => v.checkpoint.id === checkpoint.id);
    if (index !== -1) {
      disposeObject3D(checkpointVisuals[index].group);
      checkpointVisuals.splice(index, 1);
    }
  }

  level.checkpoints.forEach((checkpoint) => addCheckpointVisual(checkpoint));

  // ── movingHazards ─────────────────────────────────────────────────────────
  type MovingHazardVisual = {
    hazard: typeof level.movingHazards[number];
    group: THREE.Group;
    coreMaterial: THREE.MeshStandardMaterial;
    shellMaterial: THREE.MeshBasicMaterial;
  };
  const movingHazardVisuals: MovingHazardVisual[] = [];

  function addMovingHazardVisual(hazard: typeof level.movingHazards[number]) {
    const group = new THREE.Group();
    const coreMaterial = new THREE.MeshStandardMaterial({
      color: hazard.color,
      roughness: 0.14,
      metalness: 0.72,
      emissive: new THREE.Color(hazard.color).multiplyScalar(0.85),
      emissiveIntensity: 1,
      transparent: true,
      opacity: 0.88,
    });
    const core = new THREE.Mesh(
      new THREE.BoxGeometry(hazard.size[0], hazard.size[1], hazard.size[2]),
      coreMaterial,
    );
    core.castShadow = false;
    group.add(core);

    const shellMaterial = new THREE.MeshBasicMaterial({
      color: "#ffd3db",
      transparent: true,
      opacity: 0.16,
      wireframe: true,
    });
    const shell = new THREE.Mesh(
      new THREE.BoxGeometry(
        hazard.size[0] + 0.3,
        hazard.size[1] + 0.3,
        hazard.size[2] + 0.3,
      ),
      shellMaterial,
    );
    group.add(shell);

    group.userData.forgeObjectId = { collection: "movingHazards", id: hazard.id };
    scene.add(group);
    movingHazardVisuals.push({ hazard, group, coreMaterial, shellMaterial });
  }

  function removeMovingHazardVisual(hazard: typeof level.movingHazards[number]) {
    const index = movingHazardVisuals.findIndex((v) => v.hazard.id === hazard.id);
    if (index !== -1) {
      disposeObject3D(movingHazardVisuals[index].group);
      movingHazardVisuals.splice(index, 1);
    }
  }

  level.movingHazards.forEach((hazard) => addMovingHazardVisual(hazard));

  const goalGroup = new THREE.Group();
  const goalRingMaterial = new THREE.MeshStandardMaterial({
    color: "#ffbb6f",
    roughness: 0.1,
    metalness: 0.62,
    emissive: "#ffb66a",
    emissiveIntensity: 0.65,
  });
  const goalRing = new THREE.Mesh(
    createTorusGeometry(level.goal.radius, 0.26, 16, 48, geometryQuality),
    goalRingMaterial,
  );
  goalRing.rotation.x = Math.PI / 2;
  goalGroup.add(goalRing);

  const goalBeamMaterial = new THREE.MeshBasicMaterial({
    color: "#ffd39f",
    transparent: true,
    opacity: 0.22,
  });
  const goalBeam = new THREE.Mesh(
    createCylinderGeometry(
      level.goal.radius * 0.55,
      level.goal.radius * 0.55,
      5.4,
      24,
      geometryQuality,
      1,
      true,
    ),
    goalBeamMaterial,
  );
  goalBeam.position.y = -2.7;
  goalGroup.add(goalBeam);
  goalGroup.position.set(level.goal.position[0], level.goal.position[1], level.goal.position[2]);
  scene.add(goalGroup);
  const routeBackdrop = createRouteBackdrop(scene, level);
  let lastPlayerLightColor = "";
  let lastPlayerEmissiveColor = "";
  let lastGoalUnlocked: boolean | null = null;
  let lastDecorativeAnimationSeconds = Number.NEGATIVE_INFINITY;
  let lastDecorativeAnimationQuality: GraphicsQualityMode | null = null;

  return {
    setPlayerSkin(palette) {
      applyPlayerSkin(palette);
    },
    setPlayerTrail(trail) {
      applyPlayerTrail(trail);
    },
    update({
      elapsedSeconds,
      playerPosition,
      playerRotation,
      speed,
      surging,
      collectedPickupIds,
      collectedPowerupIds,
      collectedTimeBonusIds,
      collectedEggIds,
      activatedCheckpointIds,
      activeCheckpointId,
      activeBumperId,
      activeTeleporterId,
      activeFanId,
      armedTrapdoorIds,
      openTrapdoorIds,
      heldPowerupType,
      activePowerupType,
      activePowerupTimer,
      activeFlowVolumeId,
      activeMagnetId,
      activePulseBeaconId,
      goalUnlocked,
      ghostVisible,
      ghostPosition,
      ghostRotation,
      ghostPowerupType,
    }) {
      const graphicsQuality = getSceneGraphicsQuality(scene);
      const decorativeAnimationInterval = getDecorativeAnimationInterval(graphicsQuality);
      const decorativeAnimationDue =
        graphicsQuality !== lastDecorativeAnimationQuality ||
        decorativeAnimationInterval <= 0 ||
        elapsedSeconds - lastDecorativeAnimationSeconds >= decorativeAnimationInterval;

      if (decorativeAnimationDue) {
        lastDecorativeAnimationQuality = graphicsQuality;
        lastDecorativeAnimationSeconds = elapsedSeconds;
      }

      const megaActive = activePowerupType === "megaMarble";
      const shockwaveActive = activePowerupType === "shockwave";
      const playerScale = megaActive ? 1.62 : 1;
      playerMesh.position.set(playerPosition.x, playerPosition.y, playerPosition.z);
      playerMesh.quaternion.set(
        playerRotation.x,
        playerRotation.y,
        playerRotation.z,
        playerRotation.w,
      );
      playerMesh.scale.setScalar(playerScale);

      playerGlow.position.set(
        playerPosition.x,
        playerPosition.y - level.playerRadius + 0.08,
        playerPosition.z,
      );
      playerGlow.scale.setScalar((1 + Math.min(speed / 20, 1.2)) * (megaActive ? 1.25 : 1));
      playerGlowMaterial.opacity = surging ? 0.78 : 0.28 + Math.min(speed / 35, 0.22);

      playerLight.position.set(playerPosition.x, playerPosition.y + 1.1 * playerScale, playerPosition.z);
      playerLight.intensity =
        megaActive ? 2.35 : surging ? 2.8 : 1.25 + Math.min(speed / 14, 0.9);
      const playerLightColor =
        activePowerupType === "gyrocopter"
          ? "#8cf4ff"
        : activePowerupType === "gravityModifier"
            ? "#b1a4ff"
          : activePowerupType === "shockAbsorber"
            ? "#83ffd5"
        : activePowerupType === "superSpeed"
            ? "#ffb86f"
          : activePowerupType === "shockwave"
            ? "#ff8cb2"
          : activePowerupType === "megaMarble"
            ? "#8cff90"
          : surging
            ? "#79f2ff"
            : currentSkin.lightColor;

      if (playerLightColor !== lastPlayerLightColor) {
        playerLight.color.set(playerLightColor);
        lastPlayerLightColor = playerLightColor;
      }

      const playerEmissiveColor =
        activePowerupType === "gyrocopter"
          ? "#8cf4ff"
        : activePowerupType === "gravityModifier"
            ? "#a99aff"
          : activePowerupType === "shockAbsorber"
            ? "#7deccc"
        : activePowerupType === "superSpeed"
            ? "#ffb86f"
          : activePowerupType === "shockwave"
            ? "#ff74a4"
          : activePowerupType === "megaMarble"
            ? "#8cff90"
          : heldPowerupType === "superBounce"
            ? "#ffc16b"
          : heldPowerupType === "shockAbsorber"
            ? "#7eeace"
          : heldPowerupType === "gravityModifier"
            ? "#b3a4ff"
          : heldPowerupType === "superJump"
            ? "#ffd873"
          : heldPowerupType === "superSpeed"
              ? "#ffb86f"
            : heldPowerupType === "shockwave"
              ? "#ff9dbf"
            : heldPowerupType === "megaMarble"
            ? "#8cff90"
            : surging
              ? "#79f2ff"
              : currentSkin.emissiveColor;

      if (playerEmissiveColor !== lastPlayerEmissiveColor) {
        playerMaterial.emissive.set(playerEmissiveColor);
        lastPlayerEmissiveColor = playerEmissiveColor;
      }
      playerMaterial.emissiveIntensity =
        activePowerupType === "gyrocopter"
          ? 1.3
        : activePowerupType === "gravityModifier"
            ? 1.18
          : activePowerupType === "shockAbsorber"
            ? 1.08
        : activePowerupType === "superSpeed"
            ? 1.22
          : activePowerupType === "shockwave"
            ? 1.28
          : activePowerupType === "megaMarble"
            ? 1.1
          : surging
            ? 1.15
            : 0.35 + Math.min(speed / 20, 0.35);

      const trailStrength = Math.min(1, speed / 16);
      const trailVisible = trailStrength > 0.08;
      const trailLift = 0.08 + playerScale * 0.06;
      const trailLerp = 0.2 + trailStrength * 0.22;

      trailNodes.forEach(({ mesh, material }, index) => {
        const source = index === 0 ? playerMesh.position : trailNodes[index - 1].mesh.position;
        mesh.visible = trailVisible;

        if (!trailVisible) {
          mesh.position.set(playerMesh.position.x, playerMesh.position.y + trailLift, playerMesh.position.z);
          material.opacity = Math.max(0, material.opacity - 0.08);
          return;
        }

        trailTarget.set(source.x, source.y + trailLift, source.z);
        mesh.position.lerp(trailTarget, trailLerp);
        mesh.scale.setScalar(
          (0.22 + trailStrength * 0.26 - index * 0.018) * currentTrail.spread * playerScale,
        );
        material.opacity = Math.max(
          0,
          0.34 * trailStrength * (1 - index / trailNodes.length) +
            Math.sin(elapsedSeconds * currentTrail.pulseSpeed + index * 0.45) * 0.04,
        );
      });

      gyroRing.visible = activePowerupType === "gyrocopter";
      if (gyroRing.visible) {
        gyroRing.position.set(playerPosition.x, playerPosition.y + 0.25, playerPosition.z);
        gyroRing.scale.setScalar(playerScale);
        gyroRing.rotation.z = elapsedSeconds * 4.5;
      }

      speedAura.visible = activePowerupType === "superSpeed";
      if (speedAura.visible) {
        speedAura.position.set(playerPosition.x, playerPosition.y + 0.2, playerPosition.z);
        speedRings.forEach((ring, index) => {
          ring.rotation.z = elapsedSeconds * (5.5 + index * 1.3);
          ring.position.y = Math.sin(elapsedSeconds * (4 + index) + index) * 0.18;
          ring.scale.setScalar(1 + Math.sin(elapsedSeconds * (6 + index * 0.8)) * 0.08);
        });
      }

      megaShell.visible = megaActive;
      if (megaShell.visible) {
        megaShell.position.set(playerPosition.x, playerPosition.y + 0.16, playerPosition.z);
        megaRing.rotation.z = elapsedSeconds * 2.1;
        megaCore.scale.setScalar(1 + Math.sin(elapsedSeconds * 5.5) * 0.05);
      }

      shockwaveBurst.visible = shockwaveActive;
      if (shockwaveBurst.visible) {
        const burstProgress = 1 - Math.min(1, activePowerupTimer / 0.72);
        shockwaveBurst.position.set(playerPosition.x, playerPosition.y, playerPosition.z);
        shockwaveShell.scale.setScalar(1.04 + burstProgress * 0.42);
        shockwaveShellMaterial.opacity = 0.18 * (1 - burstProgress);
        shockwaveRing.rotation.z = elapsedSeconds * 8.2;
        shockwaveRing.scale.setScalar(0.92 + burstProgress * 0.98);
        shockwaveRingMaterial.opacity = 0.7 * (1 - burstProgress * 0.52);
        shockwaveRipple.scale.setScalar(0.94 + burstProgress * 1.12);
        shockwaveRippleMaterial.opacity = 0.34 * (1 - burstProgress);
      }

      ghostMesh.visible = ghostVisible && ghostPosition !== null && ghostRotation !== null;
      ghostRing.visible = ghostMesh.visible;
      if (ghostMesh.visible && ghostPosition && ghostRotation) {
        const ghostScale = ghostPowerupType === "megaMarble" ? 1.62 : 1;
        ghostMesh.position.set(ghostPosition.x, ghostPosition.y, ghostPosition.z);
        ghostMesh.quaternion.set(
          ghostRotation.x,
          ghostRotation.y,
          ghostRotation.z,
          ghostRotation.w,
        );
        ghostMesh.scale.setScalar(ghostScale);
        ghostRing.position.set(ghostPosition.x, ghostPosition.y - level.playerRadius * 0.82, ghostPosition.z);
        ghostRing.scale.setScalar(ghostScale);
        ghostRing.rotation.z = elapsedSeconds * 1.75;
      }

      movingPlatformVisuals.forEach(({ body, group }) => {
        const translation = body.translation();
        const rotation = body.rotation();
        group.position.set(translation.x, translation.y, translation.z);
        group.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      });

      pickupVisuals.forEach(({ pickup, group, ring }, index) => {
        const isCollected = collectedPickupIds.has(pickup.id);
        group.visible = !isCollected;

        if (!isCollected && decorativeAnimationDue) {
          group.rotation.y = elapsedSeconds * 1.8 + index * 0.5;
          group.position.y = pickup.position[1] + Math.sin(elapsedSeconds * 3 + index) * 0.35;
          ring.rotation.z = elapsedSeconds * 2.4;
        }
      });

      powerupVisuals.forEach(
        ({ powerup, group, core, outerRing, accent, accentBaseRotationY }, index) => {
          const collected = collectedPowerupIds.has(powerup.id);
          group.visible = !collected;

          if (!collected && decorativeAnimationDue) {
            group.rotation.y = elapsedSeconds * (1.6 + index * 0.22);
            group.position.y = powerup.position[1] + Math.sin(elapsedSeconds * 3.4 + index) * 0.28;
            outerRing.rotation.z = elapsedSeconds * (2.1 + index * 0.18);
            accent.rotation.y =
              accentBaseRotationY +
              elapsedSeconds *
                (powerup.type === "superJump"
                  ? 2.7
                  : powerup.type === "superSpeed"
                    ? 4.8
                    : powerup.type === "shockwave"
                      ? 6.6
                      : 1.5);
          core.scale.setScalar(
            powerup.type === "superJump"
              ? 1 + Math.sin(elapsedSeconds * 6 + index) * 0.08
              : powerup.type === "superSpeed"
                ? 1 + Math.sin(elapsedSeconds * 7 + index) * 0.06
                : powerup.type === "megaMarble"
                  ? 1 + Math.sin(elapsedSeconds * 4.4 + index) * 0.07
                  : powerup.type === "shockwave"
                    ? 1 + Math.sin(elapsedSeconds * 8.2 + index) * 0.1
                    : 1 + Math.sin(elapsedSeconds * 5 + index) * 0.05,
            );
          }
        },
      );

      timeBonusVisuals.forEach(({ timeBonus, group, halo, minuteHand, hourHand, jewel }, index) => {
        const collected = collectedTimeBonusIds.has(timeBonus.id);
        group.visible = !collected;

        if (!collected && decorativeAnimationDue) {
          group.rotation.y = elapsedSeconds * (1.2 + index * 0.18);
          group.position.y = timeBonus.position[1] + Math.sin(elapsedSeconds * 4 + index) * 0.22;
          halo.rotation.z = elapsedSeconds * (2.4 + index * 0.22);
          minuteHand.rotation.z = -elapsedSeconds * (1.9 + index * 0.16);
          hourHand.rotation.z = Math.PI / 4 - elapsedSeconds * (0.9 + index * 0.1);
          jewel.scale.setScalar(1 + Math.sin(elapsedSeconds * 6 + index) * 0.14);
        }
      });

      eggVisuals.forEach(({ egg, group, shell, halo, haloMaterial, tracer }, index) => {
        const collected = collectedEggIds.has(egg.id);
        group.visible = !collected;

        if (!collected && decorativeAnimationDue) {
          group.rotation.y = elapsedSeconds * (1.4 + index * 0.16);
          group.position.y = egg.position[1] + Math.sin(elapsedSeconds * 3.6 + index) * 0.18;
          shell.scale.setScalar(1 + Math.sin(elapsedSeconds * 5.5 + index) * 0.06);
          halo.rotation.z = elapsedSeconds * (1.8 + index * 0.14);
          haloMaterial.opacity = 0.4 + Math.sin(elapsedSeconds * 4.2 + index) * 0.12;
          tracer.rotation.z = Math.sin(elapsedSeconds * 3.2 + index) * 0.22;
        }
      });

      if (decorativeAnimationDue) {
        boostVisuals.forEach(({ pad, group, ring }, index) => {
          ring.rotation.z = elapsedSeconds * (2.6 + index * 0.18);
          group.position.y =
            pad.position[1] + Math.sin(elapsedSeconds * 4.2 + index) * 0.05;
        });
      }

      bumperVisuals.forEach(
        ({ bumper, group, shellMaterial, cageMaterial, ring, spikes }, index) => {
          const active = activeBumperId === bumper.id;
          if (!active && !decorativeAnimationDue) {
            return;
          }

          group.rotation.y = elapsedSeconds * (0.8 + index * 0.14);
          group.position.y = bumper.position[1] + Math.sin(elapsedSeconds * 2.8 + index) * 0.08;
          ring.rotation.z = elapsedSeconds * (2.1 + index * 0.2);
          shellMaterial.emissiveIntensity = active ? 1.6 : 0.9 + Math.sin(elapsedSeconds * 5 + index) * 0.16;
          cageMaterial.opacity = active ? 0.5 : 0.22 + Math.sin(elapsedSeconds * 4 + index) * 0.04;
          spikes.forEach((spike, spikeIndex) => {
            spike.position.y = Math.sin(elapsedSeconds * 4.6 + spikeIndex + index) * 0.06;
            spike.rotation.x = Math.sin(elapsedSeconds * 3.2 + spikeIndex) * 0.12;
          });
        },
      );

      trapdoorVisuals.forEach(
        (
          {
            trapdoor,
            frameMaterial,
            panel,
            panelMaterial,
            stripeMaterial,
            stripes,
            ring,
          },
          index,
        ) => {
          const armed = armedTrapdoorIds.has(trapdoor.id);
          const open = openTrapdoorIds.has(trapdoor.id);
          const wobble = armed && !open ? Math.sin(elapsedSeconds * 24 + index) * 0.04 : 0;
          const sink = open ? trapdoor.size[1] * 1.45 : armed ? trapdoor.size[1] * 0.16 : 0;

          panel.position.y = trapdoor.size[1] * 0.12 - sink;
          panel.rotation.x = open ? -1.08 : wobble;
          panelMaterial.emissiveIntensity = open
            ? 0.12
            : armed
              ? 1.18
              : 0.42 + Math.sin(elapsedSeconds * 4.4 + index) * 0.08;
          frameMaterial.emissiveIntensity = open ? 0.14 : armed ? 0.56 : 0.28;
          stripeMaterial.opacity = open ? 0.08 : armed ? 0.86 : 0.34;
          ring.position.y = trapdoor.size[1] * 0.76 - (open ? trapdoor.size[1] * 0.8 : 0);
          ring.rotation.z = elapsedSeconds * (armed ? 5.8 : 2.2) + index * 0.2;
          ring.scale.setScalar(open ? 0.84 : armed ? 1.08 : 1);
          stripes.forEach((stripe, stripeIndex) => {
            stripe.position.y =
              trapdoor.size[1] * 0.64 - (open ? trapdoor.size[1] * 0.72 : 0) +
              Math.sin(elapsedSeconds * 12 + stripeIndex + index) * (armed && !open ? 0.03 : 0);
          });
        },
      );

      fanVisuals.forEach(
        (
          { fan, group, housingMaterial, bladeGroup, blades, ringMaterial, ring, plumeMaterial, plume },
          index,
        ) => {
          const active = activeFanId === fan.id;
          if (!active && !decorativeAnimationDue) {
            return;
          }

          group.rotation.y = elapsedSeconds * (0.35 + index * 0.08);
          bladeGroup.rotation.y = elapsedSeconds * (active ? 18 : 10);
          housingMaterial.emissiveIntensity = active ? 1.02 : 0.52;
          ringMaterial.opacity = active ? 0.48 : 0.22;
          ring.rotation.z = elapsedSeconds * (active ? 4.8 : 2.1);
          plumeMaterial.opacity = active ? 0.34 : 0.14;
          plume.scale.y = active ? 1.12 : 0.92 + Math.sin(elapsedSeconds * 3 + index) * 0.04;
          blades.forEach((blade, bladeIndex) => {
            blade.position.y = Math.sin(elapsedSeconds * 6 + bladeIndex + index) * 0.02;
          });
        },
      );

      pulseBeaconVisuals.forEach(
        ({ beacon, coreMaterial, core, haloMaterial, halo, waveMaterial, wave }, index) => {
          const pulse = getPulseBeaconWindow(elapsedSeconds, beacon);
          const active = activePulseBeaconId === beacon.id;
          if (!active && !pulse.active && !decorativeAnimationDue) {
            return;
          }

          core.rotation.y = elapsedSeconds * (2.4 + index * 0.16);
          coreMaterial.emissiveIntensity = active
            ? 1.45
            : pulse.active
              ? 1.05
              : 0.54 + Math.sin(elapsedSeconds * 4.6 + index) * 0.08;
          halo.rotation.z = elapsedSeconds * (2.8 + index * 0.12);
          haloMaterial.opacity = active ? 0.62 : pulse.active ? 0.44 : 0.24;
          const waveScale = pulse.active
            ? 0.9 + pulse.windowProgress * 1.35
            : 0.84 + Math.sin(elapsedSeconds * 2.2 + index) * 0.04;
          wave.scale.setScalar(waveScale);
          waveMaterial.opacity = pulse.active ? 0.36 * (1 - pulse.windowProgress) : 0.1;
        },
      );

      teleporterVisuals.forEach(
        ({ teleporter, ringMaterial, ring, columnMaterial, coreMaterial, core }, index) => {
          const active = activeTeleporterId === teleporter.id;
          if (!active && !decorativeAnimationDue) {
            return;
          }

          ring.rotation.z = elapsedSeconds * (2.8 + index * 0.14);
          ringMaterial.emissiveIntensity = active
            ? 1.35
            : 0.62 + Math.sin(elapsedSeconds * 4.4 + index) * 0.08;
          columnMaterial.opacity = active ? 0.32 : 0.16 + Math.sin(elapsedSeconds * 2.8 + index) * 0.03;
          core.position.y = Math.sin(elapsedSeconds * 4.2 + index) * 0.14;
          core.scale.setScalar(active ? 1.18 : 0.94 + Math.sin(elapsedSeconds * 5.8 + index) * 0.06);
          coreMaterial.opacity = active ? 0.8 : 0.5;
        },
      );

      flowVolumeVisuals.forEach(
        ({ flowVolume, shellMaterial, beamMaterial, capMaterial, rings, streamLength }, index) => {
          const active = activeFlowVolumeId === flowVolume.id;
          if (!active && !decorativeAnimationDue) {
            return;
          }

          shellMaterial.opacity =
            (active ? 0.32 : 0.12) + Math.sin(elapsedSeconds * 2.4 + index) * 0.03;
          beamMaterial.opacity = active ? 0.34 : 0.16;
          capMaterial.emissiveIntensity = active ? 1.05 : 0.5;

          rings.forEach(({ ring, ringMaterial, offset }, ringIndex) => {
            const travel = ((elapsedSeconds * (active ? 1.65 : 1.1) + offset) % 1) - 0.5;
            ring.position.y = travel * streamLength;
            ring.scale.setScalar(active ? 1.08 : 0.96 + Math.sin(elapsedSeconds * 3 + ringIndex) * 0.04);
            ringMaterial.opacity = active ? 0.5 : 0.24;
          });
        },
      );

      magnetVisuals.forEach(
        ({ magnet, group, coreMaterial, core, cageMaterial, cage, ringMaterial, ring, fieldMaterial, field, shard }, index) => {
          const active = activeMagnetId === magnet.id;
          const position =
            magnet.axis && magnet.amplitude && magnet.speed
              ? getOscillatingPosition(
                  magnet.position,
                  magnet.axis,
                  magnet.amplitude,
                  magnet.speed,
                  magnet.phase,
                  elapsedSeconds,
                )
              : magnet.position;

          group.position.set(position[0], position[1], position[2]);
          if (!active && !decorativeAnimationDue) {
            return;
          }

          group.rotation.y = elapsedSeconds * (magnet.mode === "pull" ? 1.8 : -1.8) + index * 0.22;
          core.scale.setScalar(active ? 1.18 : 0.94 + Math.sin(elapsedSeconds * 4.6 + index) * 0.05);
          coreMaterial.emissiveIntensity = active
            ? 1.32
            : 0.82 + Math.sin(elapsedSeconds * 4.2 + index) * 0.12;
          cageMaterial.opacity = active ? 0.3 : 0.14 + Math.sin(elapsedSeconds * 2.4 + index) * 0.03;
          cage.scale.setScalar(active ? 1.04 : 1);
          ring.rotation.z = elapsedSeconds * (active ? 5.4 : 2.6);
          ring.scale.setScalar(active ? 1.12 : 0.96);
          ringMaterial.opacity = active ? 0.66 : 0.3;
          field.scale.setScalar(active ? 1.08 : 0.92 + Math.sin(elapsedSeconds * 3.4 + index) * 0.05);
          fieldMaterial.opacity = active ? 0.24 : 0.1;
          shard.position.x = Math.cos(elapsedSeconds * 2.8 + index) * magnet.radius * 0.38;
          shard.position.z = Math.sin(elapsedSeconds * 2.8 + index) * magnet.radius * 0.38;
        },
      );

      if (decorativeAnimationDue) {
        hazardVisuals.forEach(({ mesh }, index) => {
          const material = mesh.material as THREE.MeshBasicMaterial;
          material.opacity = 0.18 + Math.sin(elapsedSeconds * 5 + index) * 0.08 + 0.1;
        });
      }

      checkpointVisuals.forEach(
        ({ checkpoint, group, ringMaterial, beamMaterial, marker, markerMaterial, statusKey }, index) => {
          const activated = activatedCheckpointIds.has(checkpoint.id);
          const isActive = activeCheckpointId === checkpoint.id;

          if (decorativeAnimationDue) {
            group.rotation.y = elapsedSeconds * (0.65 + index * 0.08);
            marker.rotation.y = elapsedSeconds * (2.2 + index * 0.18);
            marker.position.y = 0.95 + Math.sin(elapsedSeconds * 3 + index) * 0.2;
          }

          const nextStatusKey = isActive ? "active" : activated ? "armed" : "idle";

          if (statusKey.value !== nextStatusKey) {
            const color =
              nextStatusKey === "active"
                ? "#c3ff5f"
                : nextStatusKey === "armed"
                  ? "#9ef8ff"
                  : "#79f2ff";
            ringMaterial.color.set(color);
            ringMaterial.opacity = nextStatusKey === "active" ? 0.76 : nextStatusKey === "armed" ? 0.5 : 0.28;
            beamMaterial.color.set(color);
            beamMaterial.opacity = nextStatusKey === "active" ? 0.28 : nextStatusKey === "armed" ? 0.18 : 0.12;
            markerMaterial.emissive.set(
              nextStatusKey === "active"
                ? "#baff62"
                : nextStatusKey === "armed"
                  ? "#79f2ff"
                  : "#3ad9ff",
            );
            markerMaterial.emissiveIntensity =
              nextStatusKey === "active" ? 1.2 : nextStatusKey === "armed" ? 0.9 : 0.55;
            statusKey.value = nextStatusKey;
          }
        },
      );

      movingHazardVisuals.forEach(
        ({ hazard, group, coreMaterial, shellMaterial }, index) => {
          const position = getOscillatingPosition(
            hazard.basePosition,
            hazard.axis,
            hazard.amplitude,
            hazard.speed,
            hazard.phase,
            elapsedSeconds,
          );

          group.position.set(position[0], position[1], position[2]);

          if (decorativeAnimationDue) {
            group.rotation.y = elapsedSeconds * (1.1 + index * 0.18);
            coreMaterial.emissiveIntensity = 0.82 + Math.sin(elapsedSeconds * 7 + index) * 0.16;
            shellMaterial.opacity = 0.12 + Math.sin(elapsedSeconds * 6 + index) * 0.04;
          }
        },
      );

      if (decorativeAnimationDue) {
        goalGroup.rotation.y = elapsedSeconds * 0.85;
      }
      if (lastGoalUnlocked !== goalUnlocked) {
        goalRingMaterial.color.set(goalUnlocked ? "#c8ff7b" : "#ffbb6f");
        goalRingMaterial.emissive.set(goalUnlocked ? "#9cff4f" : "#ffb66a");
        goalRingMaterial.emissiveIntensity = goalUnlocked ? 1.05 : 0.62;
        goalBeamMaterial.color.set(goalUnlocked ? "#c8ff7b" : "#ffd39f");
        goalBeamMaterial.opacity = goalUnlocked ? 0.36 : 0.2;
        lastGoalUnlocked = goalUnlocked;
      }

      routeBackdrop.update(elapsedSeconds);
    },

    syncLevel(nextLevel: LevelDefinition): void {
      diffCollection("platforms", currentLevel.platforms, nextLevel.platforms, {
        create: (item) => addPlatformVisual(item),
        update: (prev, next) => { removePlatformVisual(prev); addPlatformVisual(next); },
        remove: (item) => removePlatformVisual(item),
      });

      diffCollection("movingPlatforms", currentLevel.movingPlatforms, nextLevel.movingPlatforms, {
        create: (item) => addMovingPlatformVisual(item),
        update: (prev, next) => { removeMovingPlatformVisual(prev); addMovingPlatformVisual(next); },
        remove: (item) => removeMovingPlatformVisual(item),
      });

      diffCollection("pickups", currentLevel.pickups, nextLevel.pickups, {
        create: (item) => addPickupVisual(item),
        update: (prev, next) => { removePickupVisual(prev); addPickupVisual(next); },
        remove: (item) => removePickupVisual(item),
      });

      diffCollection("powerups", currentLevel.powerups, nextLevel.powerups, {
        create: (item) => addPowerupVisual(item),
        update: (prev, next) => { removePowerupVisual(prev); addPowerupVisual(next); },
        remove: (item) => removePowerupVisual(item),
      });

      diffCollection("timeBonuses", currentLevel.timeBonuses, nextLevel.timeBonuses, {
        create: (item) => addTimeBonusVisual(item),
        update: (prev, next) => { removeTimeBonusVisual(prev); addTimeBonusVisual(next); },
        remove: (item) => removeTimeBonusVisual(item),
      });

      diffCollection("eggs", currentLevel.eggs, nextLevel.eggs, {
        create: (item) => addEggVisual(item),
        update: (prev, next) => { removeEggVisual(prev); addEggVisual(next); },
        remove: (item) => removeEggVisual(item),
      });

      diffCollection("boostPads", currentLevel.boostPads, nextLevel.boostPads, {
        create: (item) => addBoostPadVisual(item),
        update: (prev, next) => { removeBoostPadVisual(prev); addBoostPadVisual(next); },
        remove: (item) => removeBoostPadVisual(item),
      });

      diffCollection("bumpers", currentLevel.bumpers, nextLevel.bumpers, {
        create: (item) => addBumperVisual(item),
        update: (prev, next) => { removeBumperVisual(prev); addBumperVisual(next); },
        remove: (item) => removeBumperVisual(item),
      });

      diffCollection("trapdoors", currentLevel.trapdoors, nextLevel.trapdoors, {
        create: (item) => addTrapdoorVisual(item),
        update: (prev, next) => { removeTrapdoorVisual(prev); addTrapdoorVisual(next); },
        remove: (item) => removeTrapdoorVisual(item),
      });

      diffCollection("fans", currentLevel.fans, nextLevel.fans, {
        create: (item) => addFanVisual(item),
        update: (prev, next) => { removeFanVisual(prev); addFanVisual(next); },
        remove: (item) => removeFanVisual(item),
      });

      diffCollection("pulseBeacons", currentLevel.pulseBeacons, nextLevel.pulseBeacons, {
        create: (item) => addPulseBeaconVisual(item),
        update: (prev, next) => { removePulseBeaconVisual(prev); addPulseBeaconVisual(next); },
        remove: (item) => removePulseBeaconVisual(item),
      });

      diffCollection("teleporters", currentLevel.teleporters, nextLevel.teleporters, {
        create: (item) => addTeleporterVisual(item),
        update: (prev, next) => { removeTeleporterVisual(prev); addTeleporterVisual(next); },
        remove: (item) => removeTeleporterVisual(item),
      });

      diffCollection("flowVolumes", currentLevel.flowVolumes, nextLevel.flowVolumes, {
        create: (item) => addFlowVolumeVisual(item),
        update: (prev, next) => { removeFlowVolumeVisual(prev); addFlowVolumeVisual(next); },
        remove: (item) => removeFlowVolumeVisual(item),
      });

      diffCollection("magnets", currentLevel.magnets, nextLevel.magnets, {
        create: (item) => addMagnetVisual(item),
        update: (prev, next) => { removeMagnetVisual(prev); addMagnetVisual(next); },
        remove: (item) => removeMagnetVisual(item),
      });

      diffCollection("hazards", currentLevel.hazards, nextLevel.hazards, {
        create: (item) => addHazardVisual(item),
        update: (prev, next) => { removeHazardVisual(prev); addHazardVisual(next); },
        remove: (item) => removeHazardVisual(item),
      });

      diffCollection("checkpoints", currentLevel.checkpoints, nextLevel.checkpoints, {
        create: (item) => addCheckpointVisual(item),
        update: (prev, next) => { removeCheckpointVisual(prev); addCheckpointVisual(next); },
        remove: (item) => removeCheckpointVisual(item),
      });

      diffCollection("movingHazards", currentLevel.movingHazards, nextLevel.movingHazards, {
        create: (item) => addMovingHazardVisual(item),
        update: (prev, next) => { removeMovingHazardVisual(prev); addMovingHazardVisual(next); },
        remove: (item) => removeMovingHazardVisual(item),
      });

      currentLevel = nextLevel;
    },
  };
}
