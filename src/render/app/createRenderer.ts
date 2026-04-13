import * as THREE from "three";
import type { GraphicsQualityMode } from "../../game/simulation/gameplaySettings";

export interface RendererBundle {
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  applyGraphicsQuality(mode: GraphicsQualityMode): void;
  dispose(): void;
}

function getGraphicsProfile(mode: GraphicsQualityMode) {
  switch (mode) {
    case "performance":
      return {
        pixelRatioCap: 1,
        shadowsEnabled: false,
        shadowType: THREE.BasicShadowMap,
      };
    case "quality":
      return {
        pixelRatioCap: 2,
        shadowsEnabled: true,
        shadowType: THREE.PCFShadowMap,
      };
    default:
      return {
        pixelRatioCap: 1.25,
        shadowsEnabled: true,
        shadowType: THREE.BasicShadowMap,
      };
  }
}

export function createRenderer(
  container: HTMLElement,
  camera: THREE.PerspectiveCamera,
  initialGraphicsQuality: GraphicsQualityMode = "balanced",
): RendererBundle {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  let graphicsQuality = initialGraphicsQuality;

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = "game-canvas";

  const resize = () => {
    const profile = getGraphicsProfile(graphicsQuality);
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, profile.pixelRatioCap));
  };

  const applyGraphicsQuality = (mode: GraphicsQualityMode) => {
    graphicsQuality = mode;
    const profile = getGraphicsProfile(mode);
    renderer.shadowMap.enabled = profile.shadowsEnabled;
    renderer.shadowMap.type = profile.shadowType;
    resize();
  };

  applyGraphicsQuality(initialGraphicsQuality);
  container.append(renderer.domElement);
  window.addEventListener("resize", resize);

  return {
    renderer,
    canvas: renderer.domElement,
    applyGraphicsQuality,
    dispose() {
      window.removeEventListener("resize", resize);
      renderer.dispose();
    },
  };
}
