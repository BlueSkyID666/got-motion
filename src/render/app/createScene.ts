import * as THREE from "three";
import type { LevelDefinition } from "../../game/content/level";
import { createLevelAtmosphere } from "./createLevelAtmosphere";

export function createScene(level: LevelDefinition): THREE.Scene {
  const scene = new THREE.Scene();
  createLevelAtmosphere(scene, level);

  return scene;
}
