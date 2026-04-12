import * as THREE from "three";
import type { LevelDefinition, RouteAtmosphereConfig } from "../../game/content/level";

function createSeededRandom(seedSource: string) {
  let seed = 0x811c9dc5;

  for (let index = 0; index < seedSource.length; index += 1) {
    seed ^= seedSource.charCodeAt(index);
    seed = Math.imul(seed, 16777619);
  }

  return () => {
    seed += 0x6d2b79f5;
    let value = seed;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function createSkyDome(atmosphere: RouteAtmosphereConfig) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(420, 48, 32),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color(atmosphere.skyTopColor) },
        bottomColor: { value: new THREE.Color(atmosphere.skyBottomColor) },
        horizonColor: { value: new THREE.Color(atmosphere.horizonColor) },
      },
      vertexShader: `
        varying vec3 vWorldPosition;

        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 bottomColor;
        uniform vec3 horizonColor;
        varying vec3 vWorldPosition;

        void main() {
          vec3 direction = normalize(vWorldPosition);
          float heightMix = smoothstep(-0.18, 0.82, direction.y);
          float horizonMix = pow(1.0 - abs(direction.y), 1.7);
          vec3 color = mix(bottomColor, topColor, heightMix);
          color = mix(color, horizonColor, horizonMix * 0.4);
          gl_FragColor = vec4(color, 1.0);
        }
      `,
    }),
  );
}

function createParticleField(level: LevelDefinition) {
  const random = createSeededRandom(`${level.id}-atmosphere`);
  const count = level.atmosphere.particleCount;
  const routeCenterX =
    level.platforms.reduce((sum, platform) => sum + platform.position[0], 0) /
    Math.max(1, level.platforms.length);
  const routeEndZ = Math.max(
    level.goal.position[2] + 28,
    ...level.platforms.map((platform) => platform.position[2] + platform.size[2] * 0.5),
  );
  const routeStartZ = Math.min(
    level.start[2] - 28,
    ...level.platforms.map((platform) => platform.position[2] - platform.size[2] * 0.5),
  );
  const horizontalRadius = level.atmosphere.theme === "orbital" ? 180 : 130;
  const verticalMin = level.atmosphere.theme === "orbital" ? 10 : 6;
  const verticalMax = level.atmosphere.theme === "orbital" ? 118 : 58;

  const positions = new Float32Array(count * 3);

  for (let index = 0; index < count; index += 1) {
    const stride = index * 3;
    positions[stride] = routeCenterX + (random() - 0.5) * horizontalRadius * 2;
    positions[stride + 1] = verticalMin + random() * (verticalMax - verticalMin);
    positions[stride + 2] = routeStartZ + random() * (routeEndZ - routeStartZ);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    color: level.atmosphere.particleColor,
    size: level.atmosphere.particleSize,
    transparent: true,
    opacity: level.atmosphere.theme === "orbital" ? 0.78 : 0.34,
    sizeAttenuation: true,
    depthWrite: false,
  });

  return new THREE.Points(geometry, material);
}

export function createLevelAtmosphere(scene: THREE.Scene, level: LevelDefinition) {
  scene.background = new THREE.Color(level.atmosphere.skyBottomColor);
  scene.fog = new THREE.Fog(level.fogColor, level.atmosphere.fogNear, level.atmosphere.fogFar);

  const ambient = new THREE.AmbientLight(
    level.atmosphere.ambientColor,
    level.atmosphere.ambientIntensity,
  );
  scene.add(ambient);

  const hemisphere = new THREE.HemisphereLight(
    level.atmosphere.hemisphereSkyColor,
    level.atmosphere.hemisphereGroundColor,
    level.atmosphere.hemisphereIntensity,
  );
  scene.add(hemisphere);

  const sun = new THREE.DirectionalLight(
    level.atmosphere.sunColor,
    level.atmosphere.sunIntensity,
  );
  sun.position.set(
    level.atmosphere.sunPosition[0],
    level.atmosphere.sunPosition[1],
    level.atmosphere.sunPosition[2],
  );
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 180;
  sun.shadow.camera.left = -48;
  sun.shadow.camera.right = 48;
  sun.shadow.camera.top = 48;
  sun.shadow.camera.bottom = -48;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(
    level.atmosphere.fillColor,
    level.atmosphere.fillIntensity,
  );
  fill.position.set(
    level.atmosphere.fillPosition[0],
    level.atmosphere.fillPosition[1],
    level.atmosphere.fillPosition[2],
  );
  scene.add(fill);

  scene.add(createSkyDome(level.atmosphere));
  scene.add(createParticleField(level));
}
