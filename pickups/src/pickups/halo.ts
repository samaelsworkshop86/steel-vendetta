import {
  Color3,
  DynamicTexture,
  Engine,
  Material,
  Mesh,
  MeshBuilder,
  Scene,
  StandardMaterial,
  TransformNode,
} from '@babylonjs/core';

export interface HaloHandle {
  mesh: Mesh;
  /** Synchronized breathing intensity (0..1) driven by the same halo cycle timing */
  pulse: number;
  update: (deltaSeconds: number) => void;
}

export interface HaloOptions {
  /** Starting diameter scale multiplier relative to baseRadius (default 1.0) */
  baseRadius?: number;
  /** Scale multiplier reached at the end of each pulse (default 2.2) */
  maxScale?: number;
  /** Expand-and-fade duration in seconds (default 1.6) */
  pulseDuration?: number;
  /** Hidden pause duration before the next pulse spawns (default 0.9) */
  pauseDuration?: number;
  /** Optional starting offset inside the cycle in seconds */
  initialOffset?: number;
}

const ringTextureCache = new WeakMap<Scene, DynamicTexture>();

/**
 * Generates one shared alpha-only radial ring mask reused by all six halos.
 * Applied strictly to opacityTexture so the ring's pure emissiveColor is never
 * diluted toward white or gray.
 */
function getSharedRingMask(scene: Scene): DynamicTexture {
  const existing = ringTextureCache.get(scene);
  if (existing) {
    return existing;
  }

  const size = 256;
  const tex = new DynamicTexture('sharedHaloRingMask', { width: size, height: size }, scene, false);
  tex.hasAlpha = true;
  tex.getAlphaFromRGB = false;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);

  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  // Crisp neon ring profile with hollow center and saturated full-strength core band
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.48, 'rgba(255, 255, 255, 0.0)');
  grad.addColorStop(0.62, 'rgba(255, 255, 255, 0.22)');
  grad.addColorStop(0.73, 'rgba(255, 255, 255, 0.95)');
  grad.addColorStop(0.81, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.87, 'rgba(255, 255, 255, 0.65)');
  grad.addColorStop(0.96, 'rgba(255, 255, 255, 0.08)');
  grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  tex.update(false);

  ringTextureCache.set(scene, tex);
  return tex;
}

/**
 * Shared pulsing ground halo ring used by all six pickups.
 * Cycle:
 *  - Spawns at pickup center (scale 1.0)
 *  - Expands outward to ~2.2x over ~1.6s while fading alpha out
 *  - Disappears completely during a ~0.9s pause
 *  - Repeats endlessly
 */
export function createHalo(
  scene: Scene,
  hexColor: string,
  parent: TransformNode,
  options: HaloOptions = {}
): HaloHandle {
  const baseRadius = options.baseRadius ?? 0.95;
  const maxScale = options.maxScale ?? 2.2;
  const pulseDuration = options.pulseDuration ?? 1.6;
  const pauseDuration = options.pauseDuration ?? 0.9;
  const totalCycle = pulseDuration + pauseDuration;

  const ringMask = getSharedRingMask(scene);
  const neonColor = Color3.FromHexString(hexColor);

  // Strictly emissive-dominant material with black diffuse/specular so scene
  // lighting cannot wash out the saturated neon color; fading uses mat.alpha only.
  const mat = new StandardMaterial(`${parent.name}_haloMat`, scene);
  mat.diffuseTexture = null;
  mat.emissiveTexture = null;
  mat.opacityTexture = ringMask;
  mat.emissiveColor = neonColor.clone();
  mat.diffuseColor = Color3.Black();
  mat.specularColor = Color3.Black();
  mat.ambientColor = Color3.Black();
  mat.disableLighting = true;
  mat.fogEnabled = false;
  mat.backFaceCulling = false;
  mat.disableDepthWrite = true;
  mat.transparencyMode = Material.MATERIAL_ALPHABLEND;
  mat.alphaMode = Engine.ALPHA_COMBINE;
  mat.alpha = 0;

  // Flat horizontal plane mesh rotated onto the ground plane
  const mesh = MeshBuilder.CreatePlane(
    `${parent.name}_halo`,
    { size: baseRadius * 2 },
    scene
  );
  mesh.rotation.x = Math.PI * 0.5;
  mesh.position.y = 0.022;
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.parent = parent;
  mesh.isVisible = false;

  let elapsed = ((options.initialOffset ?? 0) % totalCycle + totalCycle) % totalCycle;

  const handle: HaloHandle = {
    mesh,
    pulse: 0,
    update(deltaSeconds: number) {
      elapsed += deltaSeconds;
      if (elapsed >= totalCycle) {
        elapsed -= totalCycle * Math.floor(elapsed / totalCycle);
      }
      applyPhase();
    },
  };

  const applyPhase = () => {
    if (elapsed < pulseDuration) {
      const t = elapsed / pulseDuration;
      // Smooth ease-out expansion for responsive ring pop
      const eased = 1 - Math.pow(1 - t, 2.15);
      const scale = 1.0 + (maxScale - 1.0) * eased;

      // Fast crisp fade-in over first 8% then smooth fade-out to zero
      const fadeIn = Math.min(1, t / 0.08);
      const fadeOut = Math.pow(1 - t, 1.45);
      const alpha = fadeIn * fadeOut * 0.98;

      mesh.scaling.set(scale, scale, 1);
      mat.alpha = alpha;
      mesh.isVisible = alpha > 0.005;

      // Breathing glow peaks quickly as the halo ignites and smoothly settles as it fades
      const rise = Math.min(1, t / 0.14);
      const decay = Math.pow(1 - t, 1.15);
      handle.pulse = rise * decay;
    } else {
      mat.alpha = 0;
      mesh.isVisible = false;
      // Subtle anticipation breath near end of pause right before next halo spawns
      const pt = (elapsed - pulseDuration) / pauseDuration;
      handle.pulse = pt > 0.72 ? Math.pow((pt - 0.72) / 0.28, 2) * 0.22 : 0;
    }
  };

  applyPhase();

  return handle;
}
