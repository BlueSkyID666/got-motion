import type { CollectionKey, MoveMultiplePayload } from "../commands";

type Vec3 = [number, number, number];
type Axis = 0 | 1 | 2;
type AlignMode = "min" | "center" | "max";

export interface AlignTarget {
  collection: CollectionKey;
  id: string;
  position: Vec3;
  size?: Vec3;
}

function bounds(entry: AlignTarget, axis: Axis): { min: number; center: number; max: number } {
  const half = (entry.size?.[axis] ?? 0) / 2;
  const c = entry.position[axis];
  return { min: c - half, center: c, max: c + half };
}

export function computeAlign(
  primary: AlignTarget,
  secondaries: AlignTarget[],
  axis: Axis,
  mode: AlignMode,
): MoveMultiplePayload {
  const pBounds = bounds(primary, axis);
  const target = mode === "min" ? pBounds.min : mode === "max" ? pBounds.max : pBounds.center;

  const moves: MoveMultiplePayload["moves"] = [];
  for (const s of secondaries) {
    const sBounds = bounds(s, axis);
    const currentEdge = mode === "min" ? sBounds.min : mode === "max" ? sBounds.max : sBounds.center;
    const delta = target - currentEdge;
    if (Math.abs(delta) < 1e-6) continue;
    const to: Vec3 = [s.position[0], s.position[1], s.position[2]];
    to[axis] = s.position[axis] + delta;
    moves.push({
      collection: s.collection,
      entryId: s.id,
      fromPosition: [...s.position],
      toPosition: to,
    });
  }

  return { moves, label: `Align ${["X", "Y", "Z"][axis]} ${mode} × ${moves.length}` };
}

export function computeDistribute(
  all: AlignTarget[],
  axis: Axis,
): MoveMultiplePayload {
  if (all.length < 3) return { moves: [], label: "Distribute (no-op)" };
  const sorted = [...all].sort((a, b) => a.position[axis] - b.position[axis]);
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const span = last.position[axis] - first.position[axis];
  const step = span / (sorted.length - 1);
  const moves: MoveMultiplePayload["moves"] = [];
  for (let i = 1; i < sorted.length - 1; i++) {
    const target = first.position[axis] + step * i;
    if (Math.abs(target - sorted[i].position[axis]) < 1e-6) continue;
    const to: Vec3 = [sorted[i].position[0], sorted[i].position[1], sorted[i].position[2]];
    to[axis] = target;
    moves.push({
      collection: sorted[i].collection,
      entryId: sorted[i].id,
      fromPosition: [...sorted[i].position],
      toPosition: to,
    });
  }
  return { moves, label: `Distribute ${["X", "Y", "Z"][axis]} × ${moves.length}` };
}
