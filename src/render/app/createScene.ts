import * as THREE from "three";
import type { LevelDefinition } from "../../game/content/level";
import type { GraphicsQualityMode } from "../../game/simulation/gameplaySettings";
import { applyGraphicsQualityToScene, createLevelAtmosphere } from "./createLevelAtmosphere";

export function createScene(
  level: LevelDefinition,
  graphicsQuality: GraphicsQualityMode = "balanced",
): THREE.Scene {
  const scene = new THREE.Scene();
  createLevelAtmosphere(scene, level, graphicsQuality);

  return scene;
}

export function applySceneGraphicsQuality(
  scene: THREE.Scene,
  graphicsQuality: GraphicsQualityMode,
) {
  applyGraphicsQualityToScene(scene, graphicsQuality);
}
