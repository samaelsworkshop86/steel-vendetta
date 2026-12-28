import { Color3, Mesh, MeshBuilder, Scene, StandardMaterial, TransformNode } from '@babylonjs/core';
import { createHalo } from './halo';
import {
  BOB_AMPLITUDE,
  BOB_SPEED,
  HOVER_HEIGHT,
  PickupHandle,
  createEmissiveMaterial,
  createGroundShadowDisc,
  createSolidMaterial,
  createSweptFinMesh,
  createThrusterFlareMaterial,
  enforceOpaqueMaterial,
  getSharedMaterials,
  getSharedTextures,
  makeVectorProfile,
} from './types';

export const HALO_COLOR = '#33B5FF';

export function createPickup(scene: Scene): PickupHandle {
  const root = new TransformNode('pickup_power', scene);
  const body = new TransformNode('pickup_power_body', scene);
  body.parent = root;
  body.position.y = HOVER_HEIGHT;

  const mats = getSharedMaterials(scene);
  const textures = getSharedTextures(scene);
  const neonColor = Color3.FromHexString(HALO_COLOR);
  const coneBase = Color3.FromHexString('#E0421C');
  const neonBlue = createEmissiveMaterial('power_neonBlue', HALO_COLOR, scene, 0.85);

  // Strictly opaque brushed silver fuselage material (no cloning, no transparency)
  const silverBodyMat = new StandardMaterial('power_silverBodyLive', scene);
  silverBodyMat.diffuseTexture = textures.missileSilver;
  silverBodyMat.diffuseColor = Color3.White();
  silverBodyMat.specularColor = new Color3(0.86, 0.88, 0.92);
  silverBodyMat.specularPower = 54;
  silverBodyMat.emissiveColor = new Color3(0.04, 0.06, 0.09);
  enforceOpaqueMaterial(silverBodyMat);

  // Strictly opaque silver fin/tail and orange-red warhead materials
  const silverFinMat = createSolidMaterial('power_silverFinLive', scene, '#B8C0CA', 0.84, 50);
  const coneMat = createSolidMaterial('power_coneLive', scene, '#E0421C', 0.82, 50);

  // Faint additive thruster glow strictly below nozzle
  const thrusterGlowMat = createThrusterFlareMaterial('power_thrusterGlow', HALO_COLOR, scene);

  // Solid capped heavy orange-red rounded ogive warhead cone
  const cone = MeshBuilder.CreateLathe(
    'power_cone',
    {
      shape: makeVectorProfile([
        [0.242, 0.42],
        [0.232, 0.56],
        [0.195, 0.71],
        [0.132, 0.84],
        [0.055, 0.935],
        [0.0, 0.97],
      ]),
      tessellation: 16,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  cone.material = coneMat;
  cone.parent = body;

  // Pulsing blue collar ring separating warhead and silver fuselage
  const collar = MeshBuilder.CreateCylinder(
    'power_collar',
    { height: 0.048, diameter: 0.502, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  collar.material = neonBlue;
  collar.position.y = 0.412;
  collar.parent = body;

  // Solid brushed silver main fuselage cylinder
  const fuselage = MeshBuilder.CreateCylinder(
    'power_fuselage',
    {
      height: 0.72,
      diameterTop: 0.49,
      diameterBottom: 0.47,
      tessellation: 16,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  fuselage.material = silverBodyMat;
  fuselage.position.y = 0.04;
  fuselage.parent = body;

  // Pulsing blue lower fuselage energy band
  const lowerBand = MeshBuilder.CreateCylinder(
    'power_lowerBand',
    { height: 0.044, diameter: 0.484, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  lowerBand.material = neonBlue;
  lowerBand.position.y = -0.31;
  lowerBand.parent = body;

  // Solid capped tapered silver boat-tail lower section
  const tail = MeshBuilder.CreateLathe(
    'power_tail',
    {
      shape: makeVectorProfile([
        [0.17, -0.62],
        [0.215, -0.49],
        [0.235, -0.32],
      ]),
      tessellation: 16,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  tail.material = silverFinMat;
  tail.parent = body;

  // Solid capped dark metallic exhaust nozzle bell
  const nozzle = MeshBuilder.CreateLathe(
    'power_nozzle',
    {
      shape: makeVectorProfile([
        [0.135, -0.76],
        [0.15, -0.69],
        [0.178, -0.61],
      ]),
      tessellation: 14,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  nozzle.material = mats.darkGunmetal;
  nozzle.parent = body;

  // Glowing blue exhaust ring & core disc
  const exhaustRing = MeshBuilder.CreateCylinder(
    'power_exhaustRing',
    { height: 0.028, diameter: 0.285, tessellation: 14, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  exhaustRing.material = neonBlue;
  exhaustRing.position.y = -0.746;
  exhaustRing.parent = body;

  const exhaust = MeshBuilder.CreateDisc(
    'power_exhaust',
    { radius: 0.13, tessellation: 14, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  exhaust.rotation.x = Math.PI * 0.5;
  exhaust.position.y = -0.764;
  exhaust.material = neonBlue;
  exhaust.parent = body;

  // Translucent neon blue thruster cone strictly below the solid nozzle
  const flare = MeshBuilder.CreateCylinder(
    'power_flare',
    { height: 0.38, diameterTop: 0.24, diameterBottom: 0.02, tessellation: 12 },
    scene
  );
  flare.position.y = -0.99;
  flare.material = thrusterGlowMat;
  flare.isPickable = false;
  flare.parent = body;

  // Four chunky swept silver metallic fins with pulsing blue leading edges
  for (let i = 0; i < 4; i++) {
    const finHolder = new TransformNode(`power_finHolder_${i}`, scene);
    finHolder.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
    finHolder.parent = body;

    const fin = createSweptFinMesh(
      `power_fin_${i}`,
      scene,
      -0.66,
      -0.18,
      -0.78,
      -0.46,
      0.19,
      0.47,
      0.056
    );
    fin.material = silverFinMat;
    fin.parent = finHolder;

    const finGlow = createSweptFinMesh(
      `power_finGlow_${i}`,
      scene,
      -0.21,
      -0.17,
      -0.485,
      -0.445,
      0.20,
      0.48,
      0.064
    );
    finGlow.material = neonBlue;
    finGlow.parent = finHolder;
  }

  const shadow = createGroundShadowDisc(scene, root, 0.74);
  const halo = createHalo(scene, HALO_COLOR, root, {
    baseRadius: 0.85,
    maxScale: 2.2,
    pulseDuration: 1.6,
    pauseDuration: 0.9,
    initialOffset: 0.84,
  });

  const applyPulse = (p: number) => {
    neonColor.scaleToRef(0.4 + p * 0.72, neonBlue.emissiveColor);
    neonColor.scaleToRef(0.04 + p * 0.14, silverBodyMat.emissiveColor);
    neonColor.scaleToRef(0.04 + p * 0.14, silverFinMat.emissiveColor);
    coneBase.scaleToRef(0.12 + p * 0.18, coneMat.emissiveColor);
    thrusterGlowMat.alpha = 0.12 + p * 0.34;
    flare.scaling.y = 0.78 + p * 0.38;
  };
  applyPulse(halo.pulse);

  let bobPhase = 1.7;

  return {
    root,
    update(deltaSeconds: number) {
      bobPhase += deltaSeconds * BOB_SPEED;
      const bob = Math.sin(bobPhase) * BOB_AMPLITUDE;
      body.position.y = HOVER_HEIGHT + bob;
      const s = 1.0 - bob * 0.65;
      shadow.scaling.set(s, s, 1);
      halo.update(deltaSeconds);
      applyPulse(halo.pulse);
    },
  };
}
