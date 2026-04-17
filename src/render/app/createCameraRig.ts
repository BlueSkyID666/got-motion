import * as THREE from "three";
import { clamp } from "../../game/utils/math";

export interface CameraRig {
  camera: THREE.PerspectiveCamera;
  getYaw(): number;
  getPitch(): number;
  applyLookInput(x: number, y: number, deltaSeconds: number): void;
  snapBehind(direction: THREE.Vector3): void;
  setEnabled(enabled: boolean): void;
  reset(): void;
  // Hard-snap: reset angles/distance AND teleport camera to the desired chase
  // position for `target`. Skips the smoothing lerp so there's no visible
  // glide the next time update() runs. Used when the camera comes from an
  // unrelated position (e.g. Forge flycam → play-mode chase cam).
  snapToTarget(target: THREE.Vector3, direction?: THREE.Vector3): void;
  update(target: THREE.Vector3, velocity: THREE.Vector3, deltaSeconds: number): void;
  dispose(): void;
}

export function createCameraRig(surface: HTMLElement): CameraRig {
  const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 300);
  let controlYaw = 0;
  let cameraYaw = 0;
  let pitch = 0.62;
  let distance = 15.5;
  let dragging = false;
  let enabled = true;
  let pointerLocked = false;
  const desiredPosition = new THREE.Vector3();
  const focusPoint = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const lookAhead = new THREE.Vector3();

  camera.position.set(0, 9, -14);

  const onPointerDown = (event: PointerEvent) => {
    if (!enabled) {
      return;
    }

    if (event.button !== 0) {
      return;
    }

    dragging = true;
    if (surface.setPointerCapture) {
      surface.setPointerCapture(event.pointerId);
    }
    cameraYaw = controlYaw;
    if (!pointerLocked && surface.requestPointerLock) {
      surface.requestPointerLock().catch(() => {
        // Pointer lock can fail in some contexts (iframes, permissions, gesture requirements).
        // Keep fallback behavior via pointer capture while still tracking pointer movement.
      });
    }
  };

  const onPointerUp = (event: PointerEvent) => {
    dragging = false;
    if (surface.hasPointerCapture(event.pointerId)) {
      surface.releasePointerCapture(event.pointerId);
    }

    if (pointerLocked && document.exitPointerLock) {
      document.exitPointerLock();
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!dragging || !enabled) {
      return;
    }

    controlYaw += event.movementX * 0.006;
    cameraYaw = controlYaw;
    pitch = clamp(pitch + event.movementY * 0.0035, 0.28, 1.1);
  };

  const onPointerLockChange = () => {
    pointerLocked = document.pointerLockElement === surface;
    if (!pointerLocked && dragging) {
      dragging = false;
    }
  };

  const onWheel = (event: WheelEvent) => {
    if (!enabled) {
      return;
    }

    event.preventDefault();
    distance = clamp(distance + event.deltaY * 0.012, 11, 21);
  };

  surface.addEventListener("pointerdown", onPointerDown);
  surface.addEventListener("pointerup", onPointerUp);
  surface.addEventListener("pointerleave", onPointerUp);
  surface.addEventListener("pointercancel", onPointerUp);
  surface.addEventListener("pointerout", onPointerUp);
  window.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerup", onPointerUp);
  document.addEventListener("pointerlockchange", onPointerLockChange);
  surface.addEventListener("wheel", onWheel, { passive: false });

  return {
    camera,
    getYaw() {
      return controlYaw;
    },
    getPitch() {
      return pitch;
    },
    applyLookInput(x, y, deltaSeconds) {
      if (!enabled) {
        return;
      }

      controlYaw += x * 2.8 * deltaSeconds;
      cameraYaw = controlYaw;
      pitch = clamp(pitch + y * 1.9 * deltaSeconds, 0.28, 1.1);
    },
    snapBehind(direction) {
      if (direction.lengthSq() <= 0.0001) {
        return;
      }

      controlYaw = Math.atan2(-direction.x, direction.z);
      cameraYaw = controlYaw;
    },
    setEnabled(nextEnabled) {
      enabled = nextEnabled;
      if (!enabled) {
        dragging = false;
      }
      if (pointerLocked && document.exitPointerLock) {
        document.exitPointerLock();
      }
    },
    reset() {
      controlYaw = 0;
      cameraYaw = 0;
      pitch = 0.62;
      distance = 15.5;
      dragging = false;
    },
    snapToTarget(target, direction) {
      // Reset angles and distance like reset(), but also jump camera.position
      // and focusPoint to their target-relative values immediately so update()
      // on the next frame has nowhere to lerp to.
      controlYaw = 0;
      cameraYaw = 0;
      pitch = 0.62;
      distance = 15.5;
      dragging = false;
      if (direction && direction.lengthSq() > 0.0001) {
        controlYaw = Math.atan2(-direction.x, direction.z);
        cameraYaw = controlYaw;
      }
      offset.set(
        Math.sin(cameraYaw) * Math.cos(pitch) * distance,
        Math.sin(pitch) * distance + 1.6,
        -Math.cos(cameraYaw) * Math.cos(pitch) * distance,
      );
      desiredPosition.copy(target).add(offset);
      camera.position.copy(desiredPosition);
      focusPoint.copy(target);
      camera.lookAt(focusPoint);
    },
    update(target, velocity, deltaSeconds) {
      cameraYaw = controlYaw;

      offset.set(
        Math.sin(cameraYaw) * Math.cos(pitch) * distance,
        Math.sin(pitch) * distance + 1.6,
        -Math.cos(cameraYaw) * Math.cos(pitch) * distance,
      );

      desiredPosition.copy(target).add(offset);
      lookAhead.copy(target).addScaledVector(velocity, 0.18);
      focusPoint.lerp(lookAhead, 1 - Math.exp(-deltaSeconds * 6));
      camera.position.lerp(desiredPosition, 1 - Math.exp(-deltaSeconds * 5));
      camera.lookAt(focusPoint);
    },
    dispose() {
      surface.removeEventListener("pointerdown", onPointerDown);
      surface.removeEventListener("pointerup", onPointerUp);
      surface.removeEventListener("pointerleave", onPointerUp);
      surface.removeEventListener("pointercancel", onPointerUp);
      surface.removeEventListener("pointerout", onPointerUp);
      window.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointerlockchange", onPointerLockChange);
      surface.removeEventListener("wheel", onWheel);
    },
  };
}
