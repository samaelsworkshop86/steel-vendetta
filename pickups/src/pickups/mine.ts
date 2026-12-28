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
  getSharedMaterials,
  makeVectorProfile,
} from './types';

export const HALO_COLOR = '#FF2A2A';

export function createPickup(scene: Scene): PickupHandle {
  const root = new TransformNode('pickup_mine', scene);
  const body = new TransformNode('pickup_mine_body', scene);
  body.parent = root;
  body.position.y = HOVER_HEIGHT - 0.12;

  const mats = getSharedMaterials(scene);
  const neonColor = Color3.FromHexString(HALO_COLOR);
  const hotColor = Color3.FromHexString('#FF9B7A');
  const redLight = createEmissiveMaterial('mine_redLight', HALO_COLOR, scene, 0.9);
  const hotCore = createEmissiveMaterial('mine_hotCore', '#FF9B7A', scene, 0.9);

  // Strictly opaque hull & armor materials
  const hullMat = createSolidMaterial('mine_hullLive', scene, '#1E222A', 0.42, 34);
  const armorMat = createSolidMaterial('mine_armorLive', scene, '#B8C0CA', 0.82, 48);

  const mineGroup = new TransformNode('mine_group', scene);
  mineGroup.parent = body;
  mineGroup.rotation.x = 0.08;

  // Solid capped heavy low-profile dark armored disc hull
  const hull = MeshBuilder.CreateLathe(
    'mine_hull',
    {
      shape: makeVectorProfile([
        [0.0, -0.22],
        [0.44, -0.22],
        [0.64, -0.11],
        [0.68, 0.02],
        [0.54, 0.12],
        [0.36, 0.17],
        [0.29, 0.25],
        [0.0, 0.25],
      ]),
      tessellation: 16,
      cap: Mesh.CAP_ALL,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  hull.material = hullMat;
  hull.parent = mineGroup;

  // Thin pulsing red hazard seam ring encircling the upper hull waist
  const hullRing = MeshBuilder.CreateCylinder(
    'mine_hullRing',
    { height: 0.032, diameter: 1.32, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  hullRing.material = redLight;
  hullRing.position.y = 0.025;
  hullRing.parent = mineGroup;

  // Brushed silver upper dome collar ring
  const collar = MeshBuilder.CreateCylinder(
    'mine_collar',
    {
      height: 0.075,
      diameterTop: 0.56,
      diameterBottom: 0.64,
      tessellation: 16,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  collar.material = armorMat;
  collar.position.y = 0.24;
  collar.parent = mineGroup;

  // Pulsing red ring nestled right around the central trigger dome
  const domeRing = MeshBuilder.CreateCylinder(
    'mine_domeRing',
    { height: 0.025, diameter: 0.59, tessellation: 16, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  domeRing.material = redLight;
  domeRing.position.y = 0.205;
  domeRing.parent = mineGroup;

  // Central glowing red circular trigger button
  const domeRed = MeshBuilder.CreateCylinder(
    'mine_domeRed',
    {
      height: 0.055,
      diameterTop: 0.41,
      diameterBottom: 0.45,
      tessellation: 16,
      sideOrientation: Mesh.DOUBLESIDE,
    },
    scene
  );
  domeRed.material = redLight;
  domeRed.position.y = 0.278;
  domeRed.parent = mineGroup;

  // Hot orange-white glowing inner button center
  const domeCore = MeshBuilder.CreateCylinder(
    'mine_domeCore',
    { height: 0.025, diameter: 0.26, tessellation: 14, sideOrientation: Mesh.DOUBLESIDE },
    scene
  );
  domeCore.material = hotCore;
  domeCore.position.y = 0.305;
  domeCore.parent = mineGroup;

  // Four chunky radial armor clamps holding glowing red rectangular lights
  for (let i = 0; i < 4; i++) {
    const holder = new TransformNode(`mine_lampHolder_${i}`, scene);
    holder.rotation.y = (i * Math.PI) / 2 + Math.PI / 4;
    holder.parent = mineGroup;

    const housing = MeshBuilder.CreateBox(
      `mine_lampHousing_${i}`,
      { width: 0.29, height: 0.28, depth: 0.28 },
      scene
    );
    housing.position.set(0, -0.02, -0.58);
    housing.rotation.x = -0.35;
    housing.material = armorMat;
    housing.parent = holder;

    const bezel = MeshBuilder.CreateBox(
      `mine_lampBezel_${i}`,
      { width: 0.21, height: 0.2, depth: 0.06 },
      scene
    );
    bezel.position.set(0, -0.002, -0.71);
    bezel.rotation.x = -0.35;
    bezel.material = hullMat;
    bezel.parent = holder;

    const lens = MeshBuilder.CreateBox(
      `mine_lampLens_${i}`,
      { width: 0.165, height: 0.155, depth: 0.042 },
      scene
    );
    lens.position.set(0, 0.004, -0.732);
    lens.rotation.x = -0.35;
    lens.material = redLight;
    lens.parent = holder;

    const lensCore = MeshBuilder.CreateBox(
      `mine_lampCore_${i}`,
      { width: 0.095, height: 0.09, depth: 0.022 },
      scene
    );
    lensCore.position.set(0, 0.008, -0.752);
    lensCore.rotation.x = -0.35;
    lensCore.material = hotCore;
    lensCore.parent = holder;
  }

  // Four dark gunmetal armored wedge bumpers between light housings
  for (let i = 0; i < 4; i++) {
    const spurHolder = new TransformNode(`mine_spurHolder_${i}`, scene);
    spurHolder.rotation.y = (i * Math.PI) / 2;
    spurHolder.parent = mineGroup;

    const shoulder = MeshBuilder.CreateBox(
      `mine_spurBlock_${i}`,
      { width: 0.23, height: 0.22, depth: 0.24 },
      scene
    );
    shoulder.position.set(0, -0.02, -0.58);
    shoulder.rotation.x = -0.22;
    shoulder.material = mats.darkGunmetal;
    shoulder.parent = spurHolder;

    const spike = MeshBuilder.CreateCylinder(
      `mine_spike_${i}`,
      {
        height: 0.22,
        diameterTop: 0.0,
        diameterBottom: 0.2,
        tessellation: 4,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      scene
    );
    spike.rotation.x = -Math.PI * 0.5;
    spike.rotation.z = Math.PI * 0.25;
    spike.position.set(0, -0.04, -0.76);
    spike.material = armorMat;
    spike.parent = spurHolder;
  }

  const shadow = createGroundShadowDisc(scene, root, 0.92);
  const halo = createHalo(scene, HALO_COLOR, root, {
    baseRadius: 0.92,
    maxScale: 2.2,
    pulseDuration: 1.6,
    pauseDuration: 0.9,
    initialOffset: 1.68,
  });

  const applyPulse = (p: number) => {
    neonColor.scaleToRef(0.45 + p * 0.72, redLight.emissiveColor);
    hotColor.scaleToRef(0.4 + p * 0.72, hotCore.emissiveColor);
    neonColor.scaleToRef(0.04 + p * 0.14, hullMat.emissiveColor);
    neonColor.scaleToRef(0.03 + p * 0.13, armorMat.emissiveColor);
  };
  applyPulse(halo.pulse);

  let bobPhase = 3.4;
  const baseHover = HOVER_HEIGHT - 0.12;

  return {
    root,
    update(deltaSeconds: number) {
      bobPhase += deltaSeconds * BOB_SPEED;
      const bob = Math.sin(bobPhase) * (BOB_AMPLITUDE * 0.9);
      body.position.y = baseHover + bob;
      const s = 1.0 - bob * 0.65;
      shadow.scaling.set(s, s, 1);
      halo.update(deltaSeconds);
      applyPulse(halo.pulse);
    },
  };
}
