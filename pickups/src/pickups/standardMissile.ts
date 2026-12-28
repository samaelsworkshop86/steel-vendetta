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

export const HALO_COLOR = '#FFB300';

export function createPickup(scene: Scene): PickupHandle {
  const root = new TransformNode('pickup_standard', scene);
  const body = new TransformNode('pickup_standard_body', scene);
  body.parent = root;
  body.position.y = HOVER_HEIGHT;

  const mats = getSharedMaterials(scene);
  const textures = getSharedTextures(scene);
  const neonColor = Color3.FromHexString(HALO_COLOR);
  const coneBase = Color3.FromHexString('#C91820');
  const neonAmber = createEmissiveMaterial('standard_neonAmber', HALO_COLOR, scene, 0.85);

  // Strictly opaque brushed silver fuselage material (no cloning, no transparency)
  const silverBodyMat = new StandardMaterial('standard_silverBodyLive', scene);
  silverBodyMat.diffuseTexture = textures.missileSilver;
  silverBodyMat.diffuseColor = Color3.White();
  silverBodyMat.specularColor = new Color3(0.86, 0.88, 0.92);
  silverBodyMat.specularPower = 54;
  silverBodyMat.emissiveColor = new Color3(0.06, 0.05, 0.02);
  enforceOpaqueMaterial(silverBodyMat);

  // Strictly opaque silver fin/tail and crimson-red warhead materials
  const silverFinMat = createSolidMaterial('standard_silverFinLive', scene, '#B8C0CA', 0.84, 50);
  const coneMat = createSolidMaterial('standard_coneLive', scene, '#C91820', 0.82, 50);

  // Faint additive thruster glow strictly below nozzle
  const thrusterGlowMat = createThrusterFlareMaterial('standard_thrusterGlow', HALO_COLOR, scene);

  // Solid capped classic crimson-red pointed ogive nose cone
  const cone = MeshBuilder.CreateLathe(
    'standard_cone',
    {
      shape: makeVectorProfile([
        [0.212, 0.44],
        [0.20, 0.58],
        [0.162, 0.72],
        [0.105, 0.85],
        [0.042, 0.94],
        [0.0, 0.975],
      ]),
      tessellation: 16,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  cone.material = coneMat;
  cone.parent = body;

  // Pulsing yellow-orange collar band separating nose cone and body
  const collar = MeshBuilder.CreateCylinder(
    'standard_collar',
    { height: 0.044, diameter: 0.44, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  collar.material = neonAmber;
  collar.position.y = 0.432;
  collar.parent = body;

  // Solid brushed silver main body cylinder
  const fuselage = MeshBuilder.CreateCylinder(
    'standard_fuselage',
    {
      height: 0.76,
      diameterTop: 0.428,
      diameterBottom: 0.41,
      tessellation: 16,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  fuselage.material = silverBodyMat;
  fuselage.position.y = 0.04;
  fuselage.parent = body;

  // Pulsing amber lower fuselage ring
  const lowerBand = MeshBuilder.CreateCylinder(
    'standard_lowerBand',
    { height: 0.04, diameter: 0.422, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  lowerBand.material = neonAmber;
  lowerBand.position.y = -0.33;
  lowerBand.parent = body;

  // Solid capped lower tapered engine casing
  const tail = MeshBuilder.CreateLathe(
    'standard_tail',
    {
      shape: makeVectorProfile([
        [0.155, -0.62],
        [0.19, -0.49],
        [0.205, -0.34],
      ]),
      tessellation: 16,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  tail.material = silverFinMat;
  tail.parent = body;

  // Solid capped dark metallic flared exhaust nozzle
  const nozzle = MeshBuilder.CreateLathe(
    'standard_nozzle',
    {
      shape: makeVectorProfile([
        [0.138, -0.76],
        [0.125, -0.68],
        [0.158, -0.60],
      ]),
      tessellation: 14,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  nozzle.material = mats.darkGunmetal;
  nozzle.parent = body;

  // Glowing yellow-orange exhaust ring & core disc
  const exhaustRing = MeshBuilder.CreateCylinder(
    'standard_exhaustRing',
    { height: 0.026, diameter: 0.28, tessellation: 14, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  exhaustRing.material = neonAmber;
  exhaustRing.position.y = -0.746;
  exhaustRing.parent = body;

  const exhaust = MeshBuilder.CreateDisc(
    'standard_exhaust',
    { radius: 0.125, tessellation: 14, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  exhaust.rotation.x = Math.PI * 0.5;
  exhaust.position.y = -0.764;
  exhaust.material = neonAmber;
  exhaust.parent = body;

  // Subtle downward yellow-orange glow plume strictly below the solid nozzle
  const flare = MeshBuilder.CreateCylinder(
    'standard_flare',
    { height: 0.34, diameterTop: 0.22, diameterBottom: 0.02, tessellation: 12 },
    scene
  );
  flare.position.y = -0.97;
  flare.material = thrusterGlowMat;
  flare.isPickable = false;
  flare.parent = body;

  // Four sleek swept silver fins with pulsing yellow-orange leading edges
  for (let i = 0; i < 4; i++) {
    const finHolder = new TransformNode(`standard_finHolder_${i}`, scene);
    finHolder.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
    finHolder.parent = body;

    const fin = createSweptFinMesh(
      `standard_fin_${i}`,
      scene,
      -0.66,
      -0.19,
      -0.78,
      -0.46,
      0.17,
      0.43,
      0.048
    );
    fin.material = silverFinMat;
    fin.parent = finHolder;

    const finGlow = createSweptFinMesh(
      `standard_finGlow_${i}`,
      scene,
      -0.215,
      -0.18,
      -0.482,
      -0.445,
      0.18,
      0.44,
      0.056
    );
    finGlow.material = neonAmber;
    finGlow.parent = finHolder;
  }

  const shadow = createGroundShadowDisc(scene, root, 0.7);
  const halo = createHalo(scene, HALO_COLOR, root, {
    baseRadius: 0.85,
    maxScale: 2.2,
    pulseDuration: 1.6,
    pauseDuration: 0.9,
    initialOffset: 1.26,
  });

  const applyPulse = (p: number) => {
    neonColor.scaleToRef(0.4 + p * 0.72, neonAmber.emissiveColor);
    neonColor.scaleToRef(0.04 + p * 0.14, silverBodyMat.emissiveColor);
    neonColor.scaleToRef(0.04 + p * 0.13, silverFinMat.emissiveColor);
    coneBase.scaleToRef(0.12 + p * 0.18, coneMat.emissiveColor);
    thrusterGlowMat.alpha = 0.12 + p * 0.32;
    flare.scaling.y = 0.78 + p * 0.36;
  };
  applyPulse(halo.pulse);

  let bobPhase = 2.55;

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
