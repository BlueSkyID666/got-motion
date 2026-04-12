import { PerspectiveCamera, Vector3, Euler } from "three";

export interface FlycamInput {
  forward: boolean;
  back: boolean;
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  sprint: boolean;
}

export interface FlycamConfig {
  moveSpeed: number;       // world units per second
  sprintMultiplier: number;
  mouseSensitivity: number;
  maxPitch: number;        // radians, clamp away from straight up/down
}

export interface FlycamHandle {
  readonly camera: PerspectiveCamera;
  enable(): void;
  disable(): void;
  update(deltaSeconds: number, input: FlycamInput): void;
  applyMouseDelta(dxPx: number, dyPx: number): void;
  teleport(position: Vector3, yaw: number, pitch: number): void;
  dispose(): void;
}

const DEFAULT_CONFIG: FlycamConfig = {
  moveSpeed: 18,
  sprintMultiplier: 3,
  mouseSensitivity: 0.0025,
  maxPitch: Math.PI / 2 - 0.05,
};

export function createFlycam(
  camera: PerspectiveCamera,
  config: Partial<FlycamConfig> = {},
): FlycamHandle {
  const cfg = { ...DEFAULT_CONFIG, ...config };

  let yaw = 0;
  let pitch = 0;
  let enabled = false;
  const euler = new Euler(0, 0, 0, "YXZ");
  const forwardVec = new Vector3();
  const rightVec = new Vector3();
  const worldUp = new Vector3(0, 1, 0);

  function applyOrientation(): void {
    euler.set(pitch, yaw, 0, "YXZ");
    camera.quaternion.setFromEuler(euler);
  }

  function update(deltaSeconds: number, input: FlycamInput): void {
    if (!enabled) return;

    camera.getWorldDirection(forwardVec);
    rightVec.copy(forwardVec).cross(worldUp).normalize();

    const speed = cfg.moveSpeed * (input.sprint ? cfg.sprintMultiplier : 1);
    const step = speed * deltaSeconds;

    if (input.forward) camera.position.addScaledVector(forwardVec, step);
    if (input.back) camera.position.addScaledVector(forwardVec, -step);
    if (input.right) camera.position.addScaledVector(rightVec, step);
    if (input.left) camera.position.addScaledVector(rightVec, -step);
    if (input.up) camera.position.addScaledVector(worldUp, step);
    if (input.down) camera.position.addScaledVector(worldUp, -step);
  }

  function applyMouseDelta(dxPx: number, dyPx: number): void {
    if (!enabled) return;
    yaw -= dxPx * cfg.mouseSensitivity;
    pitch -= dyPx * cfg.mouseSensitivity;
    if (pitch > cfg.maxPitch) pitch = cfg.maxPitch;
    if (pitch < -cfg.maxPitch) pitch = -cfg.maxPitch;
    applyOrientation();
  }

  function teleport(position: Vector3, nextYaw: number, nextPitch: number): void {
    camera.position.copy(position);
    yaw = nextYaw;
    pitch = nextPitch;
    applyOrientation();
  }

  return {
    camera,
    enable() {
      enabled = true;
      applyOrientation();
    },
    disable() {
      enabled = false;
    },
    update,
    applyMouseDelta,
    teleport,
    dispose() {
      enabled = false;
    },
  };
}
