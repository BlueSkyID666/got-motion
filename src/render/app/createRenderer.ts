import * as THREE from "three";

export interface RendererBundle {
  renderer: THREE.WebGLRenderer;
  canvas: HTMLCanvasElement;
  dispose(): void;
}

export function createRenderer(
  container: HTMLElement,
  camera: THREE.PerspectiveCamera,
): RendererBundle {
  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.setClearColor(0x000000, 0);
  renderer.domElement.className = "game-canvas";

  const resize = () => {
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  };

  resize();
  container.append(renderer.domElement);
  window.addEventListener("resize", resize);

  return {
    renderer,
    canvas: renderer.domElement,
    dispose() {
      window.removeEventListener("resize", resize);
      renderer.dispose();
    },
  };
}
