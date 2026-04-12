import * as THREE from "three";
import type { Vec3 } from "../content/level";

export interface VectorLike {
  x: number;
  y: number;
  z: number;
}

export interface RotationLike {
  x: number;
  y: number;
  z: number;
  w: number;
}

export const UP = new THREE.Vector3(0, 1, 0);

export function tupleToVector3([x, y, z]: Vec3): THREE.Vector3 {
  return new THREE.Vector3(x, y, z);
}

export function tupleToObject([x, y, z]: Vec3): VectorLike {
  return { x, y, z };
}

export function getOscillatingPosition(
  basePosition: Vec3,
  axis: "x" | "y" | "z",
  amplitude: number,
  speed: number,
  phase: number | undefined,
  elapsedSeconds: number,
): Vec3 {
  const offset = Math.sin(elapsedSeconds * speed + (phase ?? 0)) * amplitude;

  return [
    basePosition[0] + (axis === "x" ? offset : 0),
    basePosition[1] + (axis === "y" ? offset : 0),
    basePosition[2] + (axis === "z" ? offset : 0),
  ];
}

export function vectorLikeToObject(vector: VectorLike): VectorLike {
  return { x: vector.x, y: vector.y, z: vector.z };
}

export function pointInAabb(point: VectorLike, min: Vec3, max: Vec3): boolean {
  return (
    point.x >= min[0] &&
    point.x <= max[0] &&
    point.y >= min[1] &&
    point.y <= max[1] &&
    point.z >= min[2] &&
    point.z <= max[2]
  );
}

export function pointInCenteredBox(point: VectorLike, center: Vec3, size: Vec3): boolean {
  return (
    point.x >= center[0] - size[0] * 0.5 &&
    point.x <= center[0] + size[0] * 0.5 &&
    point.y >= center[1] - size[1] * 0.5 &&
    point.y <= center[1] + size[1] * 0.5 &&
    point.z >= center[2] - size[2] * 0.5 &&
    point.z <= center[2] + size[2] * 0.5
  );
}
