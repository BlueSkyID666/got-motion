import { Object3D, PerspectiveCamera } from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import type { TransformMode } from "./objectSchema";

export interface TransformGizmoHandle {
  controls: TransformControls;
  setMode(mode: TransformMode): void;
  attach(target: Object3D | null): void;
  setSnap(step: number | null): void;
  setRotationSnap(radians: number | null): void;
  dispose(): void;
}

export interface TransformGizmoEvents {
  onDragStart?: () => void;
  onDragEnd?: () => void;
  onChange?: () => void;
}

export function createTransformGizmo(
  camera: PerspectiveCamera,
  domElement: HTMLElement,
  events: TransformGizmoEvents = {},
): TransformGizmoHandle {
  const controls = new TransformControls(camera, domElement);
  controls.setMode("translate");
  controls.setSize(0.8);

  let dragging = false;

  controls.addEventListener("dragging-changed", (event) => {
    const nowDragging = Boolean((event as { value?: unknown }).value);
    if (nowDragging && !dragging) {
      dragging = true;
      events.onDragStart?.();
    } else if (!nowDragging && dragging) {
      dragging = false;
      events.onDragEnd?.();
    }
  });

  controls.addEventListener("objectChange", () => {
    events.onChange?.();
  });

  return {
    controls,
    setMode(mode) {
      controls.setMode(mode);
    },
    attach(target) {
      if (target) {
        controls.attach(target);
      } else {
        controls.detach();
      }
    },
    setSnap(step) {
      controls.setTranslationSnap(step);
    },
    setRotationSnap(radians) {
      controls.setRotationSnap(radians);
    },
    dispose() {
      controls.detach();
      controls.dispose();
    },
  };
}
