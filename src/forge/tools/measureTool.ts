import { BufferGeometry, Float32BufferAttribute, Group, Line, LineBasicMaterial, Mesh, MeshBasicMaterial, Scene, SphereGeometry, Vector3 } from "three";
import type { ForgeTool, ToolContext } from "./types";

export interface MeasureState {
  a: [number, number, number];
  b: [number, number, number];
  distance: number;
}

export interface MeasureToolHandle extends ForgeTool {
  getState(): MeasureState | null;
  onChange(listener: (state: MeasureState | null) => void): () => void;
}

export function createMeasureTool(scene: Scene): MeasureToolHandle {
  const group = new Group();
  group.name = "forge-measure";
  scene.add(group);

  const lineMaterial = new LineBasicMaterial({ color: 0x9ac1ff, depthTest: false, transparent: true, opacity: 0.9 });
  const lineGeometry = new BufferGeometry();
  lineGeometry.setAttribute("position", new Float32BufferAttribute(new Float32Array(6), 3));
  const line = new Line(lineGeometry, lineMaterial);
  line.renderOrder = 999;
  line.visible = false;
  group.add(line);

  const anchorGeometry = new SphereGeometry(0.18, 12, 8);
  const anchorMaterial = new MeshBasicMaterial({ color: 0x4058ff, depthTest: false });
  const anchorA = new Mesh(anchorGeometry, anchorMaterial);
  const anchorB = new Mesh(anchorGeometry, anchorMaterial);
  anchorA.visible = false;
  anchorB.visible = false;
  anchorA.renderOrder = 999;
  anchorB.renderOrder = 999;
  group.add(anchorA, anchorB);

  let a: Vector3 | null = null;
  let b: Vector3 | null = null;
  const listeners = new Set<(state: MeasureState | null) => void>();

  function emit(): void {
    const state = getState();
    for (const l of listeners) l(state);
  }

  function getState(): MeasureState | null {
    if (!a || !b) return null;
    return {
      a: [a.x, a.y, a.z],
      b: [b.x, b.y, b.z],
      distance: a.distanceTo(b),
    };
  }

  function setLine(from: Vector3 | null, to: Vector3 | null, ghost: boolean): void {
    if (!from || !to) {
      line.visible = false;
      return;
    }
    const positions = line.geometry.getAttribute("position") as Float32BufferAttribute;
    positions.setXYZ(0, from.x, from.y, from.z);
    positions.setXYZ(1, to.x, to.y, to.z);
    positions.needsUpdate = true;
    lineMaterial.opacity = ghost ? 0.4 : 0.9;
    line.visible = true;
  }

  function clearAll(): void {
    a = null;
    b = null;
    setLine(null, null, false);
    anchorA.visible = false;
    anchorB.visible = false;
  }

  return {
    id: "measure",
    onEnter() { /* state preserved across enter/exit if not cleared */ },
    onExit() { /* don't auto-clear; caller decides */ },
    onPointerMove(ctx: ToolContext, x: number, y: number) {
      if (a && !b) {
        const ghost = ctx.snap(ctx.raycast(x, y));
        setLine(a, ghost, true);
      }
    },
    onPointerDown(ctx: ToolContext, x: number, y: number) {
      const point = ctx.snap(ctx.raycast(x, y));
      if (!a) {
        a = point.clone();
        anchorA.position.copy(a);
        anchorA.visible = true;
        emit();
      } else if (!b) {
        b = point.clone();
        anchorB.position.copy(b);
        anchorB.visible = true;
        setLine(a, b, false);
        emit();
      } else {
        a = point.clone();
        b = null;
        anchorA.position.copy(a);
        anchorB.visible = false;
        setLine(null, null, false);
        emit();
      }
    },
    onKeyDown(event: KeyboardEvent): boolean {
      if (event.key === "Escape") {
        clearAll();
        emit();
        return true;
      }
      return false;
    },
    getState,
    onChange(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    dispose() {
      listeners.clear();
      scene.remove(group);
      lineGeometry.dispose();
      lineMaterial.dispose();
      anchorGeometry.dispose();
      anchorMaterial.dispose();
    },
  };
}
