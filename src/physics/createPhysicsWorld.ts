import * as THREE from "three";
import type {
  LevelDefinition,
  MovingPlatformConfig,
  PlatformConfig,
  TrapdoorConfig,
  Vec3,
} from "../game/content/level";
import { getOscillatingPosition, tupleToObject } from "../game/utils/vector";

type RapierApi = (typeof import("@dimforge/rapier3d-compat"))["default"];
type RapierWorld = InstanceType<RapierApi["World"]>;
type RapierRigidBody = InstanceType<RapierApi["RigidBody"]>;
type RapierCollider = InstanceType<RapierApi["Collider"]>;

let rapierPromise: Promise<RapierApi> | null = null;

export interface MovingPlatformRuntime {
  config: MovingPlatformConfig;
  body: RapierRigidBody;
}

export interface TrapdoorRuntime {
  config: TrapdoorConfig;
  body: RapierRigidBody;
  collider: RapierCollider;
}

export interface PhysicsWorld {
  world: RapierWorld;
  playerBody: RapierRigidBody;
  playerCollider: RapierCollider;
  movingPlatforms: MovingPlatformRuntime[];
  trapdoors: TrapdoorRuntime[];
  loadMetrics: {
    rapierMs: number;
    setupMs: number;
  };
  step(elapsedSeconds: number): void;
  resetPlayer(position: Vec3): void;
  setTrapdoorOpen(id: string, open: boolean): void;
  isPlayerGrounded(): boolean;
  dispose(): void;
}

const FIXED_TIMESTEP = 1 / 60;

async function loadRapier(): Promise<RapierApi> {
  if (!rapierPromise) {
    rapierPromise = import("@dimforge/rapier3d-compat").then(async ({ default: RAPIER }) => {
      await RAPIER.init();
      return RAPIER;
    });
  }

  return rapierPromise;
}

export async function prewarmPhysicsWorldRuntime(): Promise<void> {
  await loadRapier();
}

function rotationFromEuler(euler?: Vec3): { x: number; y: number; z: number; w: number } {
  const quaternion = new THREE.Quaternion();

  if (euler) {
    quaternion.setFromEuler(new THREE.Euler(euler[0], euler[1], euler[2]));
  }

  return {
    x: quaternion.x,
    y: quaternion.y,
    z: quaternion.z,
    w: quaternion.w,
  };
}

function createStaticPlatform(
  RAPIER: RapierApi,
  world: RapierWorld,
  platform: PlatformConfig,
): RapierRigidBody {
  const bodyDesc = RAPIER.RigidBodyDesc.fixed()
    .setTranslation(
      platform.position[0],
      platform.position[1],
      platform.position[2],
    )
    .setRotation(rotationFromEuler(platform.rotation));
  const body = world.createRigidBody(bodyDesc);
  const colliderDesc = RAPIER.ColliderDesc.cuboid(
    platform.size[0] * 0.5,
    platform.size[1] * 0.5,
    platform.size[2] * 0.5,
  )
    .setFriction(2.2)
    .setRestitution(0.03);

  world.createCollider(colliderDesc, body);
  return body;
}

function createMovingPlatform(
  RAPIER: RapierApi,
  world: RapierWorld,
  config: MovingPlatformConfig,
): MovingPlatformRuntime {
  const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
    config.basePosition[0],
    config.basePosition[1],
    config.basePosition[2],
  );
  const body = world.createRigidBody(bodyDesc);
  const colliderDesc = RAPIER.ColliderDesc.cuboid(
    config.size[0] * 0.5,
    config.size[1] * 0.5,
    config.size[2] * 0.5,
  )
    .setFriction(2.3)
    .setRestitution(0.01);

  world.createCollider(colliderDesc, body);

  return {
    config,
    body,
  };
}

function createTrapdoor(
  RAPIER: RapierApi,
  world: RapierWorld,
  config: TrapdoorConfig,
): TrapdoorRuntime {
  const bodyDesc = RAPIER.RigidBodyDesc.fixed()
    .setTranslation(config.position[0], config.position[1], config.position[2])
    .setRotation(rotationFromEuler(config.rotation));
  const body = world.createRigidBody(bodyDesc);
  const colliderDesc = RAPIER.ColliderDesc.cuboid(
    config.size[0] * 0.5,
    config.size[1] * 0.5,
    config.size[2] * 0.5,
  )
    .setFriction(2.1)
    .setRestitution(0.03);
  const collider = world.createCollider(colliderDesc, body);

  return {
    config,
    body,
    collider,
  };
}

export async function createPhysicsWorld(level: LevelDefinition): Promise<PhysicsWorld> {
  const rapierStartedAt = performance.now();
  const RAPIER = await loadRapier();
  const rapierMs = performance.now() - rapierStartedAt;
  const setupStartedAt = performance.now();

  const world = new RAPIER.World({ x: 0, y: -24, z: 0 });
  world.integrationParameters.dt = FIXED_TIMESTEP;

  level.platforms.forEach((platform) => {
    createStaticPlatform(RAPIER, world, platform);
  });

  const movingPlatforms = level.movingPlatforms.map((config) =>
    createMovingPlatform(RAPIER, world, config),
  );
  const trapdoors = level.trapdoors.map((config) => createTrapdoor(RAPIER, world, config));
  const trapdoorLookup = new Map(
    trapdoors.map((runtime) => [runtime.config.id, runtime]),
  );

  const playerBodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(level.start[0], level.start[1], level.start[2])
    .setCanSleep(false)
    .setLinearDamping(0.52)
    .setAngularDamping(0.24);

  const playerBody = world.createRigidBody(playerBodyDesc);
  playerBody.enableCcd(true);

  const playerColliderDesc = RAPIER.ColliderDesc.ball(level.playerRadius)
    .setFriction(3.1)
    .setRestitution(0.08);
  const playerCollider = world.createCollider(playerColliderDesc, playerBody);

  return {
    world,
    playerBody,
    playerCollider,
    movingPlatforms,
    trapdoors,
    loadMetrics: {
      rapierMs,
      setupMs: performance.now() - setupStartedAt,
    },
    step(elapsedSeconds) {
      movingPlatforms.forEach(({ body, config }) => {
        const [x, y, z] = getOscillatingPosition(
          config.basePosition,
          config.axis,
          config.amplitude,
          config.speed,
          config.phase,
          elapsedSeconds,
        );

        body.setNextKinematicTranslation({ x, y, z });
      });

      world.step();
    },
    resetPlayer(position) {
      playerBody.setTranslation(tupleToObject(position), true);
      playerBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      playerBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
      playerBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    },
    setTrapdoorOpen(id, open) {
      const trapdoor = trapdoorLookup.get(id);

      if (!trapdoor) {
        return;
      }

      trapdoor.collider.setEnabled(!open);
    },
    isPlayerGrounded() {
      const origin = playerBody.translation();
      const ray = new RAPIER.Ray(origin, { x: 0, y: -1, z: 0 });
      const hit = world.castRay(
        ray,
        level.playerRadius + 0.32,
        true,
        undefined,
        undefined,
        playerCollider,
        playerBody,
      );

      return hit !== null && hit.timeOfImpact <= level.playerRadius + 0.14;
    },
    dispose() {
      world.free();
    },
  };
}
