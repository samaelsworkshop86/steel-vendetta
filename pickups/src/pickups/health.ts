import { Color3, Mesh, MeshBuilder, Scene, TransformNode, VertexData } from '@babylonjs/core';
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
} from './types';

export const HALO_COLOR = '#39FF4A';

/**
 * Builds a clean chamfered rectangular briefcase body extruded along Z
 * without external polygon triangulation dependencies.
 */
function createChamferedBox(
  name: string,
  scene: Scene,
  width: number,
  height: number,
  depth: number,
  chamfer: number
): Mesh {
  const hw = width * 0.5;
  const hh = height * 0.5;
  const hd = depth * 0.5;
  const c = chamfer;

  const profile: Array<[number, number]> = [
    [-hw + c, -hh],
    [hw - c, -hh],
    [hw, -hh + c],
    [hw, hh - c],
    [hw - c, hh],
    [-hw + c, hh],
    [-hw, hh - c],
    [-hw, -hh + c],
  ];

  const positions: number[] = [];
  const indices: number[] = [];

  positions.push(0, 0, -hd);
  for (const [x, y] of profile) {
    positions.push(x, y, -hd);
  }

  positions.push(0, 0, hd);
  for (const [x, y] of profile) {
    positions.push(x, y, hd);
  }

  const sideStart = 18;
  for (let i = 0; i < 8; i++) {
    const next = (i + 1) % 8;
    const [x0, y0] = profile[i];
    const [x1, y1] = profile[next];
    positions.push(x0, y0, -hd, x1, y1, -hd, x1, y1, hd, x0, y0, hd);
  }

  for (let i = 0; i < 8; i++) {
    const next = (i + 1) % 8;
    indices.push(0, 1 + i, 1 + next);
  }

  for (let i = 0; i < 8; i++) {
    const next = (i + 1) % 8;
    indices.push(9, 10 + next, 10 + i);
  }

  for (let i = 0; i < 8; i++) {
    const b = sideStart + i * 4;
    indices.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);

  const vd = new VertexData();
  vd.positions = positions;
  vd.indices = indices;
  vd.normals = normals;

  const mesh = new Mesh(name, scene);
  vd.applyToMesh(mesh);
  return mesh;
}

export function createPickup(scene: Scene): PickupHandle {
  const root = new TransformNode('pickup_health', scene);
  const body = new TransformNode('pickup_health_body', scene);
  body.parent = root;
  body.position.y = HOVER_HEIGHT;

  const mats = getSharedMaterials(scene);
  const neonColor = Color3.FromHexString(HALO_COLOR);
  const neonGreen = createEmissiveMaterial('health_neonGreen', HALO_COLOR, scene, 0.85);
  const latchRed = createEmissiveMaterial('health_latchRed', '#FF2626', scene, 0.9);

  // Strictly opaque white shell catching subtle pulsing green bounce glow
  const shellMat = createSolidMaterial('health_shellLive', scene, '#E8EDF2', 0.52, 28);
  const whiteBase = new Color3(0.08, 0.09, 0.09);

  // Dark charcoal outer armored perimeter frame
  const outerFrame = createChamferedBox('health_frame', scene, 1.14, 0.9, 0.44, 0.145);
  outerFrame.material = mats.charcoalArmor;
  outerFrame.parent = body;

  // Pulsing neon green chamfered energy trim framing the white medkit case
  const greenTrim = createChamferedBox('health_greenTrim', scene, 1.03, 0.805, 0.478, 0.12);
  greenTrim.material = neonGreen;
  greenTrim.parent = body;

  // Main white chamfered medkit shell proud in Z so red cross sits on bright white
  const whiteShell = createChamferedBox('health_shell', scene, 0.97, 0.745, 0.515, 0.11);
  whiteShell.material = shellMat;
  whiteShell.parent = body;

  // Dark armored side latches with pulsing green indicator strips
  for (const side of [-1, 1]) {
    const tag = side > 0 ? 'r' : 'l';
    const latch = MeshBuilder.CreateBox(
      `health_latch_${tag}`,
      { width: 0.11, height: 0.32, depth: 0.36 },
      scene
    );
    latch.position.set(side * 0.585, -0.02, 0);
    latch.material = mats.darkGunmetal;
    latch.parent = body;

    const latchFace = MeshBuilder.CreateBox(
      `health_latchFace_${tag}`,
      { width: 0.032, height: 0.24, depth: 0.24 },
      scene
    );
    latchFace.position.set(side * 0.64, -0.02, 0);
    latchFace.material = mats.silverMetal;
    latchFace.parent = body;

    const latchGlow = MeshBuilder.CreateBox(
      `health_latchGlow_${tag}`,
      { width: 0.036, height: 0.14, depth: 0.08 },
      scene
    );
    latchGlow.position.set(side * 0.644, -0.02, 0);
    latchGlow.material = neonGreen;
    latchGlow.parent = body;
  }

  // Top carry handle housing in silver-grey & charcoal
  const handleArch = createChamferedBox('health_handleArch', scene, 0.52, 0.18, 0.24, 0.06);
  handleArch.position.y = 0.495;
  handleArch.material = mats.silverMetal;
  handleArch.parent = body;

  // Glowing red handle latch strip recessed into front & back of handle arch
  const handleLatch = MeshBuilder.CreateBox(
    'health_handleLatch',
    { width: 0.34, height: 0.085, depth: 0.265 },
    scene
  );
  handleLatch.position.y = 0.48;
  handleLatch.material = latchRed;
  handleLatch.parent = body;

  // Thin pulsing green edge light strip underneath the carry handle base
  const handleGlow = MeshBuilder.CreateBox(
    'health_handleGlow',
    { width: 0.46, height: 0.024, depth: 0.28 },
    scene
  );
  handleGlow.position.y = 0.422;
  handleGlow.material = neonGreen;
  handleGlow.parent = body;

  // Bold embossed red cross (+) on BOTH front (-Z) and back (+Z) faces
  for (const dir of [-1, 1]) {
    const tag = dir < 0 ? 'front' : 'back';
    const crossZ = dir * 0.278;

    const vBar = MeshBuilder.CreateBox(
      `health_crossV_${tag}`,
      { width: 0.175, height: 0.485, depth: 0.048 },
      scene
    );
    vBar.position.z = crossZ;
    vBar.material = mats.crossRed;
    vBar.parent = body;

    const hBar = MeshBuilder.CreateBox(
      `health_crossH_${tag}`,
      { width: 0.485, height: 0.175, depth: 0.048 },
      scene
    );
    hBar.position.z = crossZ;
    hBar.material = mats.crossRed;
    hBar.parent = body;
  }

  const shadow = createGroundShadowDisc(scene, root, 0.85);
  const halo = createHalo(scene, HALO_COLOR, root, {
    baseRadius: 0.9,
    maxScale: 2.2,
    pulseDuration: 1.6,
    pauseDuration: 0.9,
    initialOffset: 2.1,
  });

  const applyPulse = (p: number) => {
    neonColor.scaleToRef(0.38 + p * 0.72, neonGreen.emissiveColor);
    shellMat.emissiveColor.set(
      whiteBase.r + neonColor.r * (0.02 + p * 0.1),
      whiteBase.g + neonColor.g * (0.04 + p * 0.14),
      whiteBase.b + neonColor.b * (0.02 + p * 0.1)
    );
  };
  applyPulse(halo.pulse);

  let bobPhase = 4.25;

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
