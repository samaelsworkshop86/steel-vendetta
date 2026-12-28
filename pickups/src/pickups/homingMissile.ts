import { Color3, Mesh, MeshBuilder, Scene, TransformNode } from '@babylonjs/core';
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
  makeVectorProfile,
} from './types';

export const HALO_COLOR = '#B44DFF';

export function createPickup(scene: Scene): PickupHandle {
  const root = new TransformNode('pickup_homing', scene);
  const body = new TransformNode('pickup_homing_body', scene);
  body.parent = root;
  body.position.y = HOVER_HEIGHT;

  const neonColor = Color3.FromHexString(HALO_COLOR);
  const neonPurple = createEmissiveMaterial('homing_neonPurple', HALO_COLOR, scene, 0.85);
  const tipMat = createSolidMaterial('homing_tipLive', scene, '#9B39FF', 0.82, 52);
  const darkCasingMat = createSolidMaterial('homing_casingLive', scene, '#1E222A', 0.42, 36);
  const silverSectionMat = createSolidMaterial('homing_silverLive', scene, '#B8C0CA', 0.82, 48);
  const thrusterGlowMat = createThrusterFlareMaterial('homing_thrusterGlow', HALO_COLOR, scene);

  const missile = new TransformNode('homing_missile_group', scene);
  missile.parent = body;

  // Solid capped pointed purple tip cap
  const tipCap = MeshBuilder.CreateLathe(
    'homing_tipCap',
    {
      shape: makeVectorProfile([
        [0.148, 0.72],
        [0.105, 0.84],
        [0.045, 0.93],
        [0.0, 0.96],
      ]),
      tessellation: 16,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  tipCap.material = tipMat;
  tipCap.parent = missile;

  // Solid capped glossy black mid-nose band
  const noseBlack = MeshBuilder.CreateLathe(
    'homing_noseBlack',
    {
      shape: makeVectorProfile([
        [0.215, 0.50],
        [0.19, 0.61],
        [0.148, 0.72],
      ]),
      tessellation: 16,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  noseBlack.material = darkCasingMat;
  noseBlack.parent = missile;

  // Bright pulsing purple seeker collar band
  const noseGlow = MeshBuilder.CreateCylinder(
    'homing_noseGlow',
    {
      height: 0.145,
      diameterTop: 0.435,
      diameterBottom: 0.486,
      tessellation: 16,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  noseGlow.material = neonPurple;
  noseGlow.position.y = 0.44;
  noseGlow.parent = missile;

  // Dark gunmetal-black upper-mid body casing
  const upperBody = MeshBuilder.CreateCylinder(
    'homing_upperBody',
    {
      height: 0.54,
      diameterTop: 0.485,
      diameterBottom: 0.475,
      tessellation: 16,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  upperBody.material = darkCasingMat;
  upperBody.position.y = 0.105;
  upperBody.parent = missile;

  // Pulsing purple separator ring
  const midRing = MeshBuilder.CreateCylinder(
    'homing_midRing',
    { height: 0.052, diameter: 0.494, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  midRing.material = neonPurple;
  midRing.position.y = -0.18;
  midRing.parent = missile;

  // Solid capped brushed silver lower engine section
  const lowerBody = MeshBuilder.CreateLathe(
    'homing_lowerBody',
    {
      shape: makeVectorProfile([
        [0.195, -0.56],
        [0.228, -0.42],
        [0.238, -0.20],
      ]),
      tessellation: 16,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  lowerBody.material = silverSectionMat;
  lowerBody.parent = missile;

  // Solid capped dark tapered exhaust nozzle
  const nozzle = MeshBuilder.CreateLathe(
    'homing_nozzle',
    {
      shape: makeVectorProfile([
        [0.125, -0.74],
        [0.165, -0.68],
        [0.192, -0.56],
      ]),
      tessellation: 14,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  nozzle.material = darkCasingMat;
  nozzle.parent = missile;

  // Glowing purple exhaust core disc inside nozzle bottom
  const exhaustCore = MeshBuilder.CreateDisc(
    'homing_exhaustCore',
    { radius: 0.12, tessellation: 14, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  exhaustCore.rotation.x = Math.PI * 0.5;
  exhaustCore.position.y = -0.744;
  exhaustCore.material = neonPurple;
  exhaustCore.parent = missile;

  // Subtle downward purple thruster flare strictly below nozzle
  const flare = MeshBuilder.CreateCylinder(
    'homing_flare',
    { height: 0.34, diameterTop: 0.21, diameterBottom: 0.02, tessellation: 12 },
    scene
  );
  flare.position.y = -0.95;
  flare.material = thrusterGlowMat;
  flare.isPickable = false;
  flare.parent = missile;

  // Four swept dark fins with pulsing purple leading-edge trims
  for (let i = 0; i < 4; i++) {
    const finHolder = new TransformNode(`homing_finHolder_${i}`, scene);
    finHolder.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
    finHolder.parent = missile;

    const fin = createSweptFinMesh(
      `homing_fin_${i}`,
      scene,
      -0.66,
      -0.25,
      -0.74,
      -0.46,
      0.19,
      0.47,
      0.055
    );
    fin.material = darkCasingMat;
    fin.parent = finHolder;

    const trim = createSweptFinMesh(
      `homing_finTrim_${i}`,
      scene,
      -0.27,
      -0.23,
      -0.48,
      -0.435,
      0.20,
      0.482,
      0.064
    );
    trim.material = neonPurple;
    trim.parent = finHolder;
  }

  const shadow = createGroundShadowDisc(scene, root, 0.72);
  const halo = createHalo(scene, HALO_COLOR, root, {
    baseRadius: 0.85,
    maxScale: 2.2,
    pulseDuration: 1.6,
    pauseDuration: 0.9,
    initialOffset: 0.42,
  });

  const applyPulse = (p: number) => {
    neonColor.scaleToRef(0.4 + p * 0.72, neonPurple.emissiveColor);
    neonColor.scaleToRef(0.18 + p * 0.36, tipMat.emissiveColor);
    neonColor.scaleToRef(0.03 + p * 0.14, darkCasingMat.emissiveColor);
    neonColor.scaleToRef(0.04 + p * 0.14, silverSectionMat.emissiveColor);
    thrusterGlowMat.alpha = 0.12 + p * 0.32;
    flare.scaling.y = 0.8 + p * 0.35;
  };
  applyPulse(halo.pulse);

  let bobPhase = 0.85;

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
