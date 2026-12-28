import { Color3, Mesh, MeshBuilder, StandardMaterial, TransformNode } from "@babylonjs/core";
import { createHalo } from "./halo.js";
import {
  BOB_AMPLITUDE,
  BOB_SPEED,
  HOVER_HEIGHT,
  createEmissiveMaterial,
  createGroundShadowDisc,
  createSolidMaterial,
  enforceOpaqueMaterial,
  getSharedMaterials,
  getSharedTextures,
  makeVectorProfile
} from "./types.js";
const HALO_COLOR = "#FF8A00";
function createPickup(scene) {
  const root = new TransformNode("pickup_napalm", scene);
  const body = new TransformNode("pickup_napalm_body", scene);
  body.parent = root;
  body.position.y = HOVER_HEIGHT;
  const mats = getSharedMaterials(scene);
  const textures = getSharedTextures(scene);
  const neonColor = Color3.FromHexString(HALO_COLOR);
  const shoulderBase = Color3.FromHexString("#CC2018");
  const neonOrange = createEmissiveMaterial("napalm_neonOrange", HALO_COLOR, scene, 0.85);
  const canisterMat = new StandardMaterial("napalm_canisterLive", scene);
  canisterMat.diffuseTexture = textures.napalmDiffuse;
  canisterMat.emissiveTexture = textures.napalmEmissive;
  canisterMat.diffuseColor = Color3.White();
  canisterMat.specularColor = new Color3(0.68, 0.45, 0.35);
  canisterMat.specularPower = 42;
  canisterMat.emissiveColor = new Color3(0.45, 0.35, 0.2);
  enforceOpaqueMaterial(canisterMat);
  const shoulderMat = createSolidMaterial("napalm_shoulderLive", scene, "#CC2018", 0.72, 44);
  const flamePeak = new Color3(0.95, 0.65, 0.25);
  const buildCanister = (suffix, offsetX, offsetY, offsetZ, scale) => {
    const can = new TransformNode(`napalm_can_${suffix}`, scene);
    can.parent = body;
    can.position.set(offsetX, offsetY, offsetZ);
    can.scaling.setAll(scale);
    const drum = MeshBuilder.CreateCylinder(
      `napalm_drum_${suffix}`,
      { height: 0.68, diameter: 0.54, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
      scene
    );
    drum.material = canisterMat;
    drum.position.y = 0;
    drum.parent = can;
    const shoulder = MeshBuilder.CreateLathe(
      `napalm_shoulder_${suffix}`,
      {
        shape: makeVectorProfile([
          [0.27, 0.34],
          [0.268, 0.38],
          [0.245, 0.445],
          [0.195, 0.495],
          [0.145, 0.515]
        ]),
        tessellation: 16,
        cap: Mesh.CAP_ALL,
        sideOrientation: Mesh.DOUBLESIDE
      },
      scene
    );
    shoulder.material = shoulderMat;
    shoulder.parent = can;
    const shoulderGlow = MeshBuilder.CreateCylinder(
      `napalm_shoulderGlow_${suffix}`,
      { height: 0.032, diameter: 0.556, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
      scene
    );
    shoulderGlow.material = neonOrange;
    shoulderGlow.position.y = 0.345;
    shoulderGlow.parent = can;
    const neckRing = MeshBuilder.CreateCylinder(
      `napalm_neck_${suffix}`,
      {
        height: 0.055,
        diameterTop: 0.255,
        diameterBottom: 0.31,
        tessellation: 16,
        sideOrientation: Mesh.DOUBLESIDE
      },
      scene
    );
    neckRing.material = mats.silverMetal;
    neckRing.position.y = 0.525;
    neckRing.parent = can;
    const cap = MeshBuilder.CreateCylinder(
      `napalm_cap_${suffix}`,
      { height: 0.095, diameter: 0.23, tessellation: 12, sideOrientation: Mesh.DOUBLESIDE },
      scene
    );
    cap.material = mats.charcoalArmor;
    cap.position.y = 0.59;
    cap.parent = can;
    const capGlow = MeshBuilder.CreateCylinder(
      `napalm_capGlow_${suffix}`,
      { height: 0.022, diameter: 0.238, tessellation: 12, sideOrientation: Mesh.DOUBLESIDE },
      scene
    );
    capGlow.material = neonOrange;
    capGlow.position.y = 0.552;
    capGlow.parent = can;
    const capLip = MeshBuilder.CreateCylinder(
      `napalm_capLip_${suffix}`,
      { height: 0.022, diameter: 0.21, tessellation: 12, sideOrientation: Mesh.DOUBLESIDE },
      scene
    );
    capLip.material = mats.silverMetal;
    capLip.position.y = 0.642;
    capLip.parent = can;
    const base = MeshBuilder.CreateLathe(
      `napalm_base_${suffix}`,
      {
        shape: makeVectorProfile([
          [0, -0.49],
          [0.21, -0.49],
          [0.245, -0.45],
          [0.275, -0.42],
          [0.278, -0.34]
        ]),
        tessellation: 16,
        cap: Mesh.CAP_ALL,
        sideOrientation: Mesh.DOUBLESIDE
      },
      scene
    );
    base.material = mats.darkGunmetal;
    base.parent = can;
    const baseTrim = MeshBuilder.CreateCylinder(
      `napalm_baseTrim_${suffix}`,
      { height: 0.038, diameter: 0.566, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
      scene
    );
    baseTrim.material = neonOrange;
    baseTrim.position.y = -0.342;
    baseTrim.parent = can;
  };
  buildCanister("left", -0.33, -0.025, 0.1, 0.94);
  buildCanister("right", 0.31, 0.03, -0.08, 1);
  const shadow = createGroundShadowDisc(scene, root, 0.9);
  const halo = createHalo(scene, HALO_COLOR, root, {
    baseRadius: 0.88,
    maxScale: 2.2,
    pulseDuration: 1.6,
    pauseDuration: 0.9,
    initialOffset: 0
  });
  const applyPulse = (p) => {
    neonColor.scaleToRef(0.4 + p * 0.72, neonOrange.emissiveColor);
    flamePeak.scaleToRef(0.35 + p * 0.65, canisterMat.emissiveColor);
    shoulderBase.scaleToRef(0.08 + p * 0.22, shoulderMat.emissiveColor);
    shoulderMat.emissiveColor.g += p * 0.04;
  };
  applyPulse(halo.pulse);
  let bobPhase = 0;
  return {
    root,
    update(deltaSeconds) {
      bobPhase += deltaSeconds * BOB_SPEED;
      const bob = Math.sin(bobPhase) * BOB_AMPLITUDE;
      body.position.y = HOVER_HEIGHT + bob;
      const s = 1 - bob * 0.65;
      shadow.scaling.set(s, s, 1);
      halo.update(deltaSeconds);
      applyPulse(halo.pulse);
    }
  };
}
export {
  HALO_COLOR,
  createPickup
};
