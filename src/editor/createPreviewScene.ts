import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";

import type { CollectionKey, TransformMode } from "../shared/objectSchema";
import type { Vec3 } from "../game/content/level";
import type { SerializedLevelDefinition } from "../game/content/serialized/schema";

export interface PreviewTransformPayload {
  position?: Vec3;
  rotation?: Vec3;
  size?: Vec3;
  radius?: number;
  min?: Vec3;
  max?: Vec3;
}

export interface PreviewRenderOptions {
  selectedToken: string | null;
  transformMode: TransformMode;
  snapEnabled: boolean;
  snapStep: number;
}

export interface PreviewScene {
  render(level: SerializedLevelDefinition, options: PreviewRenderOptions): void;
  frameSelection(): Vec3 | null;
  frameLevel(): Vec3 | null;
  dispose(): void;
}

type BindingKind = "box" | "sphere" | "ring" | "hazard";

interface TransformBinding {
  token: string;
  kind: BindingKind;
  baseSize?: Vec3;
  baseRadius?: number;
}

const collectionColors: Partial<Record<CollectionKey, string>> = {
  movingPlatforms: "#4dbaf2",
  pickups: "#63f2ff",
  powerups: "#ffd56a",
  timeBonuses: "#8ef0ff",
  eggs: "#ffffff",
  bumpers: "#ff9856",
  trapdoors: "#b46d39",
  fans: "#6ff6ff",
  pulseBeacons: "#ff6d96",
  teleporters: "#ae8eff",
  boostPads: "#ffe37c",
  flowVolumes: "#63e4ff",
  magnets: "#ff8a74",
  hazards: "#ff5d6e",
  checkpoints: "#78fff0",
  movingHazards: "#ff6f82",
};

function disposeObject(node: THREE.Object3D) {
  node.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }

    const material = (mesh as THREE.Mesh).material;
    if (Array.isArray(material)) {
      material.forEach((entry) => entry.dispose());
    } else {
      material?.dispose();
    }
  });
}

function toTuple(vector: THREE.Vector3): Vec3 {
  return [
    Number(vector.x.toFixed(2)),
    Number(vector.y.toFixed(2)),
    Number(vector.z.toFixed(2)),
  ];
}

function addBox(
  group: THREE.Group,
  size: Vec3,
  position: Vec3,
  color: string,
  token: string,
  pickables: THREE.Object3D[],
  rotation?: Vec3,
  opacity = 1,
) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size[0], size[1], size[2]),
    new THREE.MeshStandardMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      emissive: new THREE.Color(color).multiplyScalar(0.1),
    }),
  );
  mesh.position.set(position[0], position[1], position[2]);
  if (rotation) {
    mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  }
  mesh.userData.selectionToken = token;
  group.add(mesh);
  pickables.push(mesh);
  return mesh;
}

function addSphere(
  group: THREE.Group,
  radius: number,
  position: Vec3,
  color: string,
  token: string,
  pickables: THREE.Object3D[],
  opacity = 1,
) {
  const mesh = new THREE.Mesh(
    new THREE.SphereGeometry(radius, 24, 18),
    new THREE.MeshStandardMaterial({
      color,
      transparent: opacity < 1,
      opacity,
      emissive: new THREE.Color(color).multiplyScalar(0.18),
    }),
  );
  mesh.position.set(position[0], position[1], position[2]);
  mesh.userData.selectionToken = token;
  group.add(mesh);
  pickables.push(mesh);
  return mesh;
}

function addRing(
  group: THREE.Group,
  radius: number,
  tube: number,
  position: Vec3,
  color: string,
  token: string,
  pickables: THREE.Object3D[],
) {
  const mesh = new THREE.Mesh(
    new THREE.TorusGeometry(radius, tube, 14, 42),
    new THREE.MeshStandardMaterial({
      color,
      emissive: new THREE.Color(color).multiplyScalar(0.2),
    }),
  );
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(position[0], position[1], position[2]);
  mesh.userData.selectionToken = token;
  group.add(mesh);
  pickables.push(mesh);
  return mesh;
}

function addArrow(group: THREE.Group, origin: Vec3, direction: Vec3, color: string) {
  const vector = new THREE.Vector3(direction[0], direction[1], direction[2]);
  if (vector.lengthSq() < 0.0001) {
    return;
  }

  vector.normalize();
  const arrow = new THREE.ArrowHelper(
    vector,
    new THREE.Vector3(origin[0], origin[1], origin[2]),
    4,
    color,
    1.25,
    0.65,
  );
  group.add(arrow);
}

function addSelectionHighlight(group: THREE.Group, object: THREE.Object3D) {
  const box = new THREE.Box3().setFromObject(object);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);
  const helper = new THREE.LineSegments(
    new THREE.EdgesGeometry(
      new THREE.BoxGeometry(
        Math.max(size.x + 0.2, 0.2),
        Math.max(size.y + 0.2, 0.2),
        Math.max(size.z + 0.2, 0.2),
      ),
    ),
    new THREE.LineBasicMaterial({ color: "#ffffff" }),
  );
  helper.position.copy(center);
  group.add(helper);
}

function frameCameraToBox(
  box: THREE.Box3,
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
): Vec3 | null {
  if (box.isEmpty()) {
    return null;
  }

  const center = new THREE.Vector3();
  const size = new THREE.Vector3();
  box.getCenter(center);
  box.getSize(size);

  const radius = Math.max(size.length() * 0.7, 12);
  const direction = camera.position.clone().sub(controls.target);
  if (direction.lengthSq() < 0.0001) {
    direction.set(0.65, 0.5, 0.75);
  }
  direction.normalize();

  controls.target.copy(center);
  camera.position.copy(center.clone().add(direction.multiplyScalar(radius)));
  camera.lookAt(center);
  return toTuple(center);
}

function getTransformPayload(binding: TransformBinding, object: THREE.Object3D): PreviewTransformPayload {
  const mesh = object as THREE.Mesh;
  const scale = mesh.scale;
  const payload: PreviewTransformPayload = {
    position: toTuple(mesh.position),
  };

  if (binding.kind === "box" && binding.baseSize) {
    payload.size = [
      Number((binding.baseSize[0] * Math.abs(scale.x)).toFixed(2)),
      Number((binding.baseSize[1] * Math.abs(scale.y)).toFixed(2)),
      Number((binding.baseSize[2] * Math.abs(scale.z)).toFixed(2)),
    ];
    payload.rotation = [
      Number(mesh.rotation.x.toFixed(3)),
      Number(mesh.rotation.y.toFixed(3)),
      Number(mesh.rotation.z.toFixed(3)),
    ];
    return payload;
  }

  if (binding.kind === "sphere" && binding.baseRadius) {
    const scalar = Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
    payload.radius = Number((binding.baseRadius * scalar).toFixed(2));
    return payload;
  }

  if (binding.kind === "ring" && binding.baseRadius) {
    const scalar = Math.max(Math.abs(scale.x), Math.abs(scale.z));
    payload.radius = Number((binding.baseRadius * scalar).toFixed(2));
    return payload;
  }

  if (binding.kind === "hazard" && binding.baseSize) {
    const size: Vec3 = [
      Number((binding.baseSize[0] * Math.abs(scale.x)).toFixed(2)),
      Number((binding.baseSize[1] * Math.abs(scale.y)).toFixed(2)),
      Number((binding.baseSize[2] * Math.abs(scale.z)).toFixed(2)),
    ];
    payload.min = [
      Number((mesh.position.x - size[0] * 0.5).toFixed(2)),
      Number((mesh.position.y - size[1] * 0.5).toFixed(2)),
      Number((mesh.position.z - size[2] * 0.5).toFixed(2)),
    ];
    payload.max = [
      Number((mesh.position.x + size[0] * 0.5).toFixed(2)),
      Number((mesh.position.y + size[1] * 0.5).toFixed(2)),
      Number((mesh.position.z + size[2] * 0.5).toFixed(2)),
    ];
  }

  return payload;
}

export function createPreviewScene(
  host: HTMLElement,
  onSelect: (selectionToken: string) => void,
  onTransformCommit: (selectionToken: string, payload: PreviewTransformPayload) => void,
): PreviewScene {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#08111d");

  const camera = new THREE.PerspectiveCamera(52, 1, 0.1, 800);
  camera.position.set(22, 20, 30);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 2, 12);

  const transformControls = new TransformControls(camera, renderer.domElement);
  transformControls.setSpace("world");
  const transformHelper = transformControls.getHelper();
  scene.add(transformHelper);

  const ambient = new THREE.AmbientLight("#b9e7ff", 1.1);
  const sun = new THREE.DirectionalLight("#ffd8a9", 1.6);
  sun.position.set(24, 30, 14);
  const fill = new THREE.DirectionalLight("#56dfff", 0.9);
  fill.position.set(-16, 14, -12);

  let gridSpacing = 2;
  let grid = new THREE.GridHelper(220, 110, "#2f8bb4", "#12344f");
  (grid.material as THREE.Material).transparent = true;
  (grid.material as THREE.Material).opacity = 0.42;

  scene.add(ambient, sun, fill, grid);

  const objectGroup = new THREE.Group();
  const overlayGroup = new THREE.Group();
  scene.add(objectGroup, overlayGroup);

  const pickables: THREE.Object3D[] = [];
  const selectionTargets = new Map<string, THREE.Object3D>();
  const selectionBindings = new Map<string, TransformBinding>();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  let animationFrame = 0;
  let lastCameraTarget = "";
  let activeSelectionToken: string | null = null;
  let isTransforming = false;
  let transformDirty = false;

  function resize() {
    const width = Math.max(host.clientWidth, 320);
    const height = Math.max(host.clientHeight, 240);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }

  function renderFrame() {
    animationFrame = window.requestAnimationFrame(renderFrame);
    controls.update();
    renderer.render(scene, camera);
  }

  function clearGroup(group: THREE.Group) {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      disposeObject(child);
    }
  }

  function syncGrid(step: number) {
    if (Math.abs(step - gridSpacing) < 0.001) {
      return;
    }

    gridSpacing = step;
    scene.remove(grid);
    disposeObject(grid);
    const divisions = Math.max(10, Math.round(220 / Math.max(step, 0.25)));
    grid = new THREE.GridHelper(220, divisions, "#2f8bb4", "#12344f");
    (grid.material as THREE.Material).transparent = true;
    (grid.material as THREE.Material).opacity = 0.42;
    scene.add(grid);
  }

  function syncCameraTarget(level: SerializedLevelDefinition) {
    const nextTarget = level.editor.cameraTarget.join(",");
    if (nextTarget === lastCameraTarget) {
      return;
    }

    lastCameraTarget = nextTarget;
    controls.target.set(
      level.editor.cameraTarget[0],
      level.editor.cameraTarget[1],
      level.editor.cameraTarget[2],
    );
    camera.position.set(
      level.editor.cameraTarget[0] + 22,
      level.editor.cameraTarget[1] + 20,
      level.editor.cameraTarget[2] + 30,
    );
  }

  function registerSelectionTarget(token: string, object: THREE.Object3D, binding?: TransformBinding) {
    selectionTargets.set(token, object);
    if (binding) {
      selectionBindings.set(token, binding);
    }
  }

  function attachTransformControls(selectionToken: string | null) {
    activeSelectionToken = selectionToken;
    transformControls.detach();
    if (!selectionToken) {
      return;
    }

    const object = selectionTargets.get(selectionToken);
    const binding = selectionBindings.get(selectionToken);

    if (!object || !binding) {
      return;
    }

    transformControls.attach(object);
  }

  function rebuild(level: SerializedLevelDefinition, options: PreviewRenderOptions) {
    pickables.length = 0;
    selectionTargets.clear();
    selectionBindings.clear();
    clearGroup(objectGroup);
    clearGroup(overlayGroup);
    transformControls.detach();
    syncGrid(options.snapStep);
    syncCameraTarget(level);

    const spawn = addSphere(objectGroup, level.playerRadius, level.start, "#ffffff", "spawn", pickables, 0.9);
    registerSelectionTarget("spawn", spawn, {
      token: "spawn",
      kind: "sphere",
      baseRadius: level.playerRadius,
    });

    const defaultCheckpoint = addSphere(
      objectGroup,
      0.48,
      level.checkpoint,
      "#94f1ff",
      "default-checkpoint",
      pickables,
      0.85,
    );
    registerSelectionTarget("default-checkpoint", defaultCheckpoint, {
      token: "default-checkpoint",
      kind: "sphere",
      baseRadius: 0.48,
    });

    const goal = addRing(objectGroup, level.goal.radius, 0.22, level.goal.position, "#7dffce", "goal", pickables);
    registerSelectionTarget("goal", goal, {
      token: "goal",
      kind: "ring",
      baseRadius: level.goal.radius,
    });

    level.platforms.forEach((entry, index) => {
      const token = `platforms:${index}`;
      const mesh = addBox(objectGroup, entry.size, entry.position, entry.color, token, pickables, entry.rotation);
      registerSelectionTarget(token, mesh, {
        token,
        kind: "box",
        baseSize: entry.size,
      });
    });

    level.movingPlatforms.forEach((entry, index) => {
      const token = `movingPlatforms:${index}`;
      const mesh = addBox(
        objectGroup,
        entry.size,
        entry.basePosition,
        entry.color,
        token,
        pickables,
        undefined,
        0.9,
      );
      addArrow(
        objectGroup,
        entry.basePosition,
        entry.axis === "x" ? [1, 0, 0] : entry.axis === "y" ? [0, 1, 0] : [0, 0, 1],
        "#82d8ff",
      );
      registerSelectionTarget(token, mesh, {
        token,
        kind: "box",
        baseSize: entry.size,
      });
    });

    const sphereCollections: Array<[CollectionKey, Array<Record<string, unknown>>]> = [
      ["pickups", level.pickups as unknown as Array<Record<string, unknown>>],
      ["powerups", level.powerups as unknown as Array<Record<string, unknown>>],
      ["timeBonuses", level.timeBonuses as unknown as Array<Record<string, unknown>>],
      ["eggs", level.eggs as unknown as Array<Record<string, unknown>>],
      ["bumpers", level.bumpers as unknown as Array<Record<string, unknown>>],
      ["pulseBeacons", level.pulseBeacons as unknown as Array<Record<string, unknown>>],
      ["teleporters", level.teleporters as unknown as Array<Record<string, unknown>>],
      ["magnets", level.magnets as unknown as Array<Record<string, unknown>>],
      ["checkpoints", level.checkpoints as unknown as Array<Record<string, unknown>>],
    ];

    sphereCollections.forEach(([collection, entries]) => {
      entries.forEach((entry, index) => {
        const token = `${collection}:${index}`;
        const radius = typeof entry.radius === "number" ? entry.radius : 1;
        const position = entry.position as Vec3;
        const mesh =
          collection === "teleporters"
            ? addRing(
                objectGroup,
                radius,
                0.14,
                position,
                collectionColors[collection] ?? "#ffffff",
                token,
                pickables,
              )
            : addSphere(
                objectGroup,
                radius,
                position,
                collectionColors[collection] ?? "#ffffff",
                token,
                pickables,
                collection === "checkpoints" ? 0.35 : 0.92,
              );

        registerSelectionTarget(token, mesh, {
          token,
          kind: collection === "teleporters" ? "ring" : "sphere",
          baseRadius: radius,
        });

        if (Array.isArray(entry.direction)) {
          addArrow(
            objectGroup,
            position,
            entry.direction as Vec3,
            collectionColors[collection] ?? "#ffffff",
          );
        }
        if (Array.isArray(entry.exitVelocity)) {
          addArrow(
            objectGroup,
            position,
            entry.exitVelocity as Vec3,
            collectionColors[collection] ?? "#ffffff",
          );
        }
      });
    });

    const boxCollections: Array<[CollectionKey, unknown[]]> = [
      ["trapdoors", level.trapdoors],
      ["fans", level.fans],
      ["boostPads", level.boostPads],
      ["flowVolumes", level.flowVolumes],
      ["movingHazards", level.movingHazards],
    ];

    boxCollections.forEach(([collection, entries]) => {
      entries.forEach((entry, index) => {
        const source = entry as Record<string, unknown>;
        const token = `${collection}:${index}`;
        const position = (source.position ?? source.basePosition) as Vec3 | undefined;
        if (!position) {
          return;
        }
        const size = (source.size as Vec3 | undefined) ?? [2, 2, 2];
        const rotation = source.rotation as Vec3 | undefined;
        const mesh = addBox(
          objectGroup,
          size,
          position,
          (source.color as string | undefined) ?? collectionColors[collection] ?? "#ffffff",
          token,
          pickables,
          rotation,
          collection === "flowVolumes" || collection === "fans" ? 0.32 : 0.78,
        );
        registerSelectionTarget(token, mesh, {
          token,
          kind: "box",
          baseSize: size,
        });
        if (Array.isArray(source.direction)) {
          addArrow(
            objectGroup,
            position,
            source.direction as Vec3,
            (source.color as string | undefined) ?? collectionColors[collection] ?? "#ffffff",
          );
        }
      });
    });

    level.hazards.forEach((entry, index) => {
      const token = `hazards:${index}`;
      const size: Vec3 = [
        entry.max[0] - entry.min[0],
        entry.max[1] - entry.min[1],
        entry.max[2] - entry.min[2],
      ];
      const position: Vec3 = [
        (entry.max[0] + entry.min[0]) * 0.5,
        (entry.max[1] + entry.min[1]) * 0.5,
        (entry.max[2] + entry.min[2]) * 0.5,
      ];
      const mesh = addBox(
        objectGroup,
        size,
        position,
        collectionColors.hazards ?? "#ff5d6e",
        token,
        pickables,
        undefined,
        0.3,
      );
      registerSelectionTarget(token, mesh, {
        token,
        kind: "hazard",
        baseSize: size,
      });
    });

    transformControls.setMode(options.transformMode);
    transformControls.translationSnap = options.snapEnabled ? options.snapStep : null;
    transformControls.rotationSnap = options.snapEnabled ? Math.PI / 12 : null;
    transformControls.scaleSnap = options.snapEnabled ? Math.max(0.25, options.snapStep * 0.25) : null;

    attachTransformControls(options.selectedToken);

    if (options.selectedToken && selectionTargets.has(options.selectedToken)) {
      addSelectionHighlight(overlayGroup, selectionTargets.get(options.selectedToken)!);
    }
  }

  transformControls.addEventListener("dragging-changed", (event) => {
    const dragging = Boolean((event as { value?: unknown }).value);
    isTransforming = dragging;
    controls.enabled = !dragging;

    if (!dragging && transformDirty && activeSelectionToken) {
      const object = selectionTargets.get(activeSelectionToken);
      const binding = selectionBindings.get(activeSelectionToken);
      if (object && binding) {
        onTransformCommit(activeSelectionToken, getTransformPayload(binding, object));
      }
      transformDirty = false;
    }
  });

  transformControls.addEventListener("objectChange", () => {
    transformDirty = true;
  });

  renderer.domElement.addEventListener("pointerdown", (event) => {
    if (isTransforming) {
      return;
    }

    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hit = raycaster.intersectObjects(pickables, false)[0];
    const token = hit?.object.userData.selectionToken;
    if (typeof token === "string") {
      onSelect(token);
    }
  });

  const resizeObserver = new ResizeObserver(() => resize());
  resizeObserver.observe(host);
  resize();
  renderFrame();

  return {
    render(level, options) {
      scene.background = new THREE.Color(level.fogColor);
      rebuild(level, options);
    },
    frameSelection() {
      if (!activeSelectionToken) {
        return null;
      }

      const object = selectionTargets.get(activeSelectionToken);
      if (!object) {
        return null;
      }

      return frameCameraToBox(new THREE.Box3().setFromObject(object), camera, controls);
    },
    frameLevel() {
      return frameCameraToBox(new THREE.Box3().setFromObject(objectGroup), camera, controls);
    },
    dispose() {
      resizeObserver.disconnect();
      window.cancelAnimationFrame(animationFrame);
      transformControls.detach();
      transformControls.dispose();
      controls.dispose();
      clearGroup(objectGroup);
      clearGroup(overlayGroup);
      scene.remove(grid);
      disposeObject(grid);
      scene.remove(transformHelper);
      disposeObject(transformHelper);
      renderer.dispose();
      host.removeChild(renderer.domElement);
    },
  };
}
