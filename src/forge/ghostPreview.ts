import {
  BoxGeometry,
  Color,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  Raycaster,
  SphereGeometry,
  Vector2,
  Vector3,
  type Camera,
  type Scene,
} from "three";
import type { CollectionKey } from "../shared/objectSchema";
import { createCollectionEntry } from "../shared/objectSchema";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";

export interface GhostPreviewHandle {
  // Refresh the preview mesh shape when the armed collection changes.
  setIntent(collection: CollectionKey | null, level: SerializedLevelDefinition): void;
  // Raycast from the camera center and position the ghost mesh at the hit.
  update(camera: Camera, scene: Scene): void;
  // Push (positive) or pull (negative) the ghost along the view ray, in world units.
  adjustDistance(delta: number): void;
  // Cycle the snap-to-grid size: off → 0.5 → 1 → 2 → off.
  cycleGridSnap(): void;
  // Read-only access to the current placement hint (after snap/offset).
  getPlacementPosition(): Vector3 | null;
  // Current snap size in world units, or 0 if snap is off. For HUD display.
  getGridSnap(): number;
  // Current push/pull offset, in world units. For HUD display.
  getDistanceOffset(): number;
  // Remove from scene.
  dispose(): void;
}

const RAY_ORIGIN = new Vector2(0, 0);
const FALLBACK_DISTANCE = 20;
const GHOST_COLOR = new Color(0x4aff9c);
const SNAP_SIZES = [0, 0.5, 1, 2];
const MIN_OFFSET = -40;
const MAX_OFFSET = 40;

export function createGhostPreview(scene: Scene): GhostPreviewHandle {
  const group = new Group();
  group.name = "forge-ghost-preview";
  group.visible = false;
  group.renderOrder = 999;
  scene.add(group);

  let faceMesh: Mesh | null = null;
  let outline: LineSegments | null = null;
  let intentKey: CollectionKey | null = null;
  let halfHeight = 0;    // so the ghost sits *on* a surface instead of clipping it
  let boundingRadius = 0; // for sphere/point entries
  let distanceOffset = 0; // push/pull along the view ray, user-controlled
  let gridSnapIndex = 0;  // index into SNAP_SIZES (0 = off)

  function clearMesh(): void {
    if (faceMesh) {
      faceMesh.geometry.dispose();
      (faceMesh.material as MeshBasicMaterial).dispose();
      group.remove(faceMesh);
      faceMesh = null;
    }
    if (outline) {
      outline.geometry.dispose();
      (outline.material as LineBasicMaterial).dispose();
      group.remove(outline);
      outline = null;
    }
  }

  function buildMesh(collection: CollectionKey, level: SerializedLevelDefinition): void {
    clearMesh();

    const entry = createCollectionEntry(level, collection) as Record<string, unknown>;

    // Three common shape hints:
    //   - "size"  : Vec3 box dimensions (platforms, trapdoors, fans, boostPads, flowVolumes, hazards…)
    //   - "radius": scalar sphere radius (pickups, powerups, bumpers, teleporters, beacons, eggs…)
    //   - neither : generic small marker
    const size = Array.isArray(entry.size) ? (entry.size as number[]) : null;
    const radius = typeof entry.radius === "number" ? entry.radius : null;

    let geometry: BoxGeometry | SphereGeometry;
    if (size && size.length >= 3) {
      const sx = Math.max(size[0], 0.1);
      const sy = Math.max(size[1], 0.1);
      const sz = Math.max(size[2], 0.1);
      geometry = new BoxGeometry(sx, sy, sz);
      halfHeight = sy / 2;
      boundingRadius = 0;
    } else if (radius !== null) {
      const r = Math.max(radius, 0.1);
      geometry = new SphereGeometry(r, 16, 12);
      halfHeight = r;
      boundingRadius = r;
    } else {
      geometry = new BoxGeometry(1.5, 1.5, 1.5);
      halfHeight = 0.75;
      boundingRadius = 0;
    }

    const faceMaterial = new MeshBasicMaterial({
      color: GHOST_COLOR,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    faceMesh = new Mesh(geometry, faceMaterial);
    group.add(faceMesh);

    const edgeGeometry = new EdgesGeometry(geometry);
    const edgeMaterial = new LineBasicMaterial({
      color: GHOST_COLOR,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    outline = new LineSegments(edgeGeometry, edgeMaterial);
    group.add(outline);
  }

  const raycaster = new Raycaster();
  const forwardVec = new Vector3();
  const hitPos = new Vector3();

  function applySnap(p: Vector3): void {
    const size = SNAP_SIZES[gridSnapIndex];
    if (size > 0) {
      p.x = Math.round(p.x / size) * size;
      p.y = Math.round(p.y / size) * size;
      p.z = Math.round(p.z / size) * size;
    }
  }

  function update(camera: Camera, scene: Scene): void {
    if (!group.visible) return;

    raycaster.setFromCamera(RAY_ORIGIN, camera);
    const hits = raycaster.intersectObjects(
      scene.children.filter((child) => child !== group),
      true,
    );

    camera.getWorldDirection(forwardVec);

    let surfaceHit = false;
    if (hits.length > 0) {
      hitPos.copy(hits[0].point);
      surfaceHit = true;
      // Push the ghost up by half its height so its base sits ON the surface
      // instead of half-buried. Only meaningful when the surface normal is
      // roughly world-up — side-wall hits still render at the raw point.
      const normal = hits[0].face?.normal;
      if (normal && Math.abs(normal.y) > 0.5) {
        hitPos.y += halfHeight + 0.001;
      } else if (boundingRadius > 0) {
        // Sphere-like entries: nudge out along the hit normal so the ball
        // doesn't intersect the hit geometry.
        if (normal) {
          hitPos.x += normal.x * boundingRadius;
          hitPos.y += normal.y * boundingRadius;
          hitPos.z += normal.z * boundingRadius;
        }
      }
    } else {
      hitPos.copy(forwardVec).multiplyScalar(FALLBACK_DISTANCE).add(camera.position);
    }

    // Apply the user's push/pull offset along the view direction. Positive
    // offset pushes the ghost away from the camera along the view ray.
    if (distanceOffset !== 0) {
      hitPos.x += forwardVec.x * distanceOffset;
      hitPos.y += forwardVec.y * distanceOffset;
      hitPos.z += forwardVec.z * distanceOffset;
    }

    applySnap(hitPos);
    group.position.copy(hitPos);
    // Mark as surface-hit even if we pushed the ghost, so callers can know.
    void surfaceHit;
  }

  return {
    setIntent(collection, level) {
      if (collection === null) {
        intentKey = null;
        group.visible = false;
        distanceOffset = 0;
        return;
      }
      if (collection !== intentKey) {
        intentKey = collection;
        buildMesh(collection, level);
        distanceOffset = 0;
      }
      group.visible = true;
    },
    update,
    adjustDistance(delta) {
      distanceOffset = Math.max(MIN_OFFSET, Math.min(MAX_OFFSET, distanceOffset + delta));
    },
    cycleGridSnap() {
      gridSnapIndex = (gridSnapIndex + 1) % SNAP_SIZES.length;
    },
    getPlacementPosition() {
      return group.visible ? group.position.clone() : null;
    },
    getGridSnap() {
      return SNAP_SIZES[gridSnapIndex];
    },
    getDistanceOffset() {
      return distanceOffset;
    },
    dispose() {
      clearMesh();
      scene.remove(group);
    },
  };
}
