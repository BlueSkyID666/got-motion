import { Raycaster, Vector2, Vector3, type Camera, type Scene } from "three";
import type { CollectionKey } from "../shared/objectSchema";
import { createCollectionEntry } from "../shared/objectSchema";
import type { ForgeCommand } from "./commands";
import { createPlaceCommand } from "./commands";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";

export interface PlacementIntent {
  collection: CollectionKey;
}

export interface PlacementHandle {
  getIntent(): PlacementIntent | null;
  armPlacement(intent: PlacementIntent): void;
  cancelPlacement(): void;
  tryPlaceAtCrosshair(
    camera: Camera,
    scene: Scene,
    level: SerializedLevelDefinition,
  ): ForgeCommand | null;
  // Place at an explicit position (used by the ghost preview so the placed
  // object lands exactly where the ghost was rendered — including snap and
  // push/pull offsets).
  placeAt(
    position: Vector3,
    level: SerializedLevelDefinition,
  ): ForgeCommand | null;
}

const RAY_ORIGIN = new Vector2(0, 0); // center of viewport
const DEFAULT_FALLBACK_DISTANCE = 20;

export function createPlacement(): PlacementHandle {
  let intent: PlacementIntent | null = null;

  function armPlacement(next: PlacementIntent): void {
    intent = next;
  }

  function cancelPlacement(): void {
    intent = null;
  }

  function tryPlaceAtCrosshair(
    camera: Camera,
    scene: Scene,
    level: SerializedLevelDefinition,
  ): ForgeCommand | null {
    if (!intent) return null;

    const raycaster = new Raycaster();
    raycaster.setFromCamera(RAY_ORIGIN, camera);
    const hits = raycaster.intersectObject(scene, true);

    const position = new Vector3();
    if (hits.length > 0) {
      position.copy(hits[0].point);
    } else {
      camera.getWorldDirection(position);
      position.multiplyScalar(DEFAULT_FALLBACK_DISTANCE).add(camera.position);
    }

    // createCollectionEntry returns a new default entry; it does NOT mutate the level.
    // We call it with the live level so the index-based default ID is correct.
    const created = structuredClone(
      createCollectionEntry(level, intent.collection),
    ) as Record<string, unknown>;

    // Override position if the entry has a "position" field (Vec3 tuple [x, y, z])
    if ("position" in created) {
      created["position"] = [position.x, position.y, position.z];
    }
    // Moving platforms use "basePosition" instead of "position"
    if ("basePosition" in created) {
      created["basePosition"] = [position.x, position.y, position.z];
    }

    return createPlaceCommand({ collection: intent.collection as any, entry: created });
  }

  function placeAt(
    position: Vector3,
    level: SerializedLevelDefinition,
  ): ForgeCommand | null {
    if (!intent) return null;
    const created = structuredClone(
      createCollectionEntry(level, intent.collection),
    ) as Record<string, unknown>;
    if ("position" in created) {
      created["position"] = [position.x, position.y, position.z];
    }
    if ("basePosition" in created) {
      created["basePosition"] = [position.x, position.y, position.z];
    }
    return createPlaceCommand({ collection: intent.collection as any, entry: created });
  }

  return {
    getIntent: () => intent,
    armPlacement,
    cancelPlacement,
    tryPlaceAtCrosshair,
    placeAt,
  };
}
