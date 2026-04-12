import * as THREE from "three";

function disposeMaterial(material: THREE.Material): void {
  material.dispose();
}

export function disposeScene(scene: THREE.Scene): void {
  scene.traverse((object) => {
    const geometry = (object as THREE.Mesh).geometry;
    const material = (object as THREE.Mesh).material;

    if (geometry instanceof THREE.BufferGeometry) {
      geometry.dispose();
    }

    if (Array.isArray(material)) {
      material.forEach(disposeMaterial);
    } else if (material instanceof THREE.Material) {
      disposeMaterial(material);
    }
  });

  scene.clear();
}
