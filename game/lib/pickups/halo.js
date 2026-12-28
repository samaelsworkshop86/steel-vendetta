import {
  Color3,
  DynamicTexture,
  Engine,
  Material,
  MeshBuilder,
  StandardMaterial
} from "@babylonjs/core";
const ringTextureCache = /* @__PURE__ */ new WeakMap();
function getSharedRingMask(scene) {
  const existing = ringTextureCache.get(scene);
  if (existing) {
    return existing;
  }
  const size = 256;
  const tex = new DynamicTexture("sharedHaloRingMask", { width: size, height: size }, scene, false);
  tex.hasAlpha = true;
  tex.getAlphaFromRGB = false;
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.0)");
  grad.addColorStop(0.48, "rgba(255, 255, 255, 0.0)");
  grad.addColorStop(0.62, "rgba(255, 255, 255, 0.22)");
  grad.addColorStop(0.73, "rgba(255, 255, 255, 0.95)");
  grad.addColorStop(0.81, "rgba(255, 255, 255, 1.0)");
  grad.addColorStop(0.87, "rgba(255, 255, 255, 0.65)");
  grad.addColorStop(0.96, "rgba(255, 255, 255, 0.08)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  tex.update(false);
  ringTextureCache.set(scene, tex);
  return tex;
}
function createHalo(scene, hexColor, parent, options = {}) {
  const baseRadius = options.baseRadius ?? 0.95;
  const maxScale = options.maxScale ?? 2.2;
  const pulseDuration = options.pulseDuration ?? 1.6;
  const pauseDuration = options.pauseDuration ?? 0.9;
  const totalCycle = pulseDuration + pauseDuration;
  const ringMask = getSharedRingMask(scene);
  const neonColor = Color3.FromHexString(hexColor);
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
  const handle = {
    mesh,
    pulse: 0,
    update(deltaSeconds) {
      elapsed += deltaSeconds;
      if (elapsed >= totalCycle) {
        elapsed -= totalCycle * Math.floor(elapsed / totalCycle);
      }
      applyPhase();
    }
  };
  const applyPhase = () => {
    if (elapsed < pulseDuration) {
      const t = elapsed / pulseDuration;
      const eased = 1 - Math.pow(1 - t, 2.15);
      const scale = 1 + (maxScale - 1) * eased;
      const fadeIn = Math.min(1, t / 0.08);
      const fadeOut = Math.pow(1 - t, 1.45);
      const alpha = fadeIn * fadeOut * 0.98;
      mesh.scaling.set(scale, scale, 1);
      mat.alpha = alpha;
      mesh.isVisible = alpha > 5e-3;
      const rise = Math.min(1, t / 0.14);
      const decay = Math.pow(1 - t, 1.15);
      handle.pulse = rise * decay;
    } else {
      mat.alpha = 0;
      mesh.isVisible = false;
      const pt = (elapsed - pulseDuration) / pauseDuration;
      handle.pulse = pt > 0.72 ? Math.pow((pt - 0.72) / 0.28, 2) * 0.22 : 0;
    }
  };
  applyPhase();
  return handle;
}
export {
  createHalo
};
