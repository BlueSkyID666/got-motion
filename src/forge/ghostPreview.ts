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
  // Remove from scene.
  dispose(): void;
}

const RAY_ORIGIN = new Vector2(0, 0);
const FALLBACK_DISTANCE = 20;
const GHOST_COLOR = new Color(0x4aff9c);
const HINT_Y_OFFSET_FOR_VEC3 = 0.02; // nudge flat meshes off the floor

export function createGhostPreview(scene: Scene): GhostPreviewHandle {
  const group = new Group();
  group.name = "forge-ghost-preview";
  group.visible = false;
  // Rendered last so it draws on top of world geometry at the hit point.
  group.renderOrder = 999;
  scene.add(group);

  let faceMesh: Mesh | null = null;
  let outline: LineSegments | null = null;
  let intentKey: CollectionKey | null = null;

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

    // Create a default entry for this collection so we can read its size/radius.
    // createCollectionEntry returns a NEW entry and does not mutate `level`.
    const entry = createCollectionEntry(level, collection) as Record<string, unknown>;

    // Three common shape hints:
    //   - "size"  : Vec3 box dimensions (platforms, trapdoors, fans, boostPads, flowVolumes, hazards…)
    //   - "radius": scalar sphere radius (pickups, powerups, bumpers, teleporters, beacons, eggs…)
    //   - neither : generic small marker
    const size = Array.isArray(entry.size) ? (entry.size as number[]) : null;
    const radius = typeof entry.radius === "number" ? entry.radius : null;

    let geometry: BoxGeometry | SphereGeometry;
    if (size && size.length >= 3) {
      geometry = new BoxGeometry(Math.max(size[0], 0.1), Math.max(size[1], 0.1), Math.max(size[2], 0.1));
    } else if (radius !== null) {
      geometry = new SphereGeometry(Math.max(radius, 0.1), 16, 12);
    } else {
      // Point-like entries (checkpoints sometimes, etc.): small box marker
      geometry = new BoxGeometry(1.5, 1.5, 1.5);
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

  function update(camera: Camera, scene: Scene): void {
    if (!group.visible) return;

    raycaster.setFromCamera(RAY_ORIGIN, camera);
    // Intersect only non-ghost objects so the preview doesn't hit itself.
    const hits = raycaster.intersectObjects(
      scene.children.filter((child) => child !== group),
      true,
    );

    if (hits.length > 0) {
      hitPos.copy(hits[0].point);
      hitPos.y += HINT_Y_OFFSET_FOR_VEC3;
    } else {
      camera.getWorldDirection(forwardVec);
      hitPos.copy(forwardVec).multiplyScalar(FALLBACK_DISTANCE).add(camera.position);
    }
    group.position.copy(hitPos);
  }

  return {
    setIntent(collection, level) {
      if (collection === null) {
        intentKey = null;
        group.visible = false;
        return;
      }
      if (collection !== intentKey) {
        intentKey = collection;
        buildMesh(collection, level);
      }
      group.visible = true;
    },
    update,
    dispose() {
      clearMesh();
      scene.remove(group);
    },
  };
}
