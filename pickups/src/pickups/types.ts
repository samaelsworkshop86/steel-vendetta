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
  Vector3,
  VertexData,
} from '@babylonjs/core';

export interface PickupHandle {
  root: TransformNode;
  update: (deltaSeconds: number) => void;
}

export const HOVER_HEIGHT = 1.05;
export const BOB_AMPLITUDE = 0.1;
export const BOB_SPEED = 2.05;

export interface SharedTexturePalette {
  napalmDiffuse: DynamicTexture;
  napalmEmissive: DynamicTexture;
  missileSilver: DynamicTexture;
}

export interface SharedMaterialPalette {
  darkGunmetal: StandardMaterial;
  charcoalArmor: StandardMaterial;
  silverMetal: StandardMaterial;
  lightSilverEdge: StandardMaterial;
  whiteCase: StandardMaterial;
  crimsonRed: StandardMaterial;
  orangeRedCone: StandardMaterial;
  pureRedCone: StandardMaterial;
  crossRed: StandardMaterial;
  purpleCone: StandardMaterial;
  contactShadow: StandardMaterial;
}

const sceneTextureCache = new WeakMap<Scene, SharedTexturePalette>();
const scenePaletteCache = new WeakMap<Scene, SharedMaterialPalette>();

/**
 * Forces a material to render strictly solid and opaque from every viewing angle:
 * - alpha = 1.0, ALPHA_DISABLE, MATERIAL_OPAQUE
 * - ignores any diffuse/emissive texture alpha channel
 * - full depth write enabled
 * - back-face culling disabled so meshes never look hollow or see-through
 */
export function enforceOpaqueMaterial(mat: StandardMaterial): StandardMaterial {
  mat.alpha = 1.0;
  mat.alphaMode = Engine.ALPHA_DISABLE;
  mat.transparencyMode = Material.MATERIAL_OPAQUE;
  mat.useAlphaFromDiffuseTexture = false;
  mat.disableDepthWrite = false;
  mat.forceDepthWrite = true;
  mat.needDepthPrePass = false;
  mat.backFaceCulling = false;
  if (mat.diffuseTexture) {
    mat.diffuseTexture.hasAlpha = false;
    mat.diffuseTexture.getAlphaFromRGB = false;
  }
  if (mat.emissiveTexture) {
    mat.emissiveTexture.hasAlpha = false;
    mat.emissiveTexture.getAlphaFromRGB = false;
  }
  return mat;
}

function createNapalmCanisterTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('napalmCanisterTex', { width: 512, height: 256 }, scene, false);
  tex.hasAlpha = false;
  tex.getAlphaFromRGB = false;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.globalAlpha = 1;

  // Base solid glossy crimson metal gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#E12D1C');
  grad.addColorStop(0.18, '#C91D12');
  grad.addColorStop(0.82, '#B0160D');
  grad.addColorStop(1.0, '#7E0E08');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle horizontal metallic rim bands
  ctx.fillStyle = '#38130F';
  ctx.fillRect(0, 24, 512, 10);
  ctx.fillRect(0, 222, 512, 10);

  // Vertical recessed panel seam lines and tiny rivets
  const seams = [86, 200, 342, 456];
  ctx.strokeStyle = '#3C120E';
  ctx.lineWidth = 3;
  for (const sx of seams) {
    ctx.beginPath();
    ctx.moveTo(sx, 34);
    ctx.lineTo(sx, 222);
    ctx.stroke();

    ctx.fillStyle = '#D9644C';
    for (const ry of [52, 128, 204]) {
      ctx.beginPath();
      ctx.arc(sx + 8, ry, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Draw bright yellow-orange flame emblem on front and back sides
  const drawFlame = (cx: number, cy: number, scale: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.moveTo(0, -58);
    ctx.bezierCurveTo(18, -32, 34, -18, 36, 12);
    ctx.bezierCurveTo(38, 42, 18, 56, 0, 56);
    ctx.bezierCurveTo(-22, 56, -38, 38, -34, 8);
    ctx.bezierCurveTo(-31, -12, -16, -24, -12, -34);
    ctx.bezierCurveTo(-10, -24, -6, -18, -2, -16);
    ctx.bezierCurveTo(-2, -34, -2, -46, 0, -58);
    ctx.closePath();
    ctx.fillStyle = '#FF9A14';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(2, -26);
    ctx.bezierCurveTo(14, -8, 22, 8, 20, 26);
    ctx.bezierCurveTo(18, 44, 8, 50, 0, 50);
    ctx.bezierCurveTo(-12, 50, -20, 38, -18, 22);
    ctx.bezierCurveTo(-16, 8, -4, -4, 2, -26);
    ctx.closePath();
    ctx.fillStyle = '#FFE44D';
    ctx.fill();

    ctx.restore();
  };

  drawFlame(128, 128, 0.92);
  drawFlame(384, 128, 0.92);

  tex.update(true, false);
  return tex;
}

function createNapalmEmissiveTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('napalmFlameEmissiveTex', { width: 512, height: 256 }, scene, false);
  tex.hasAlpha = false;
  tex.getAlphaFromRGB = false;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.globalAlpha = 1;

  // Black emissive mask outside the flame so the red canister stays rich, solid, and shaded
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, 512, 256);

  const drawFlame = (cx: number, cy: number, scale: number) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.moveTo(0, -58);
    ctx.bezierCurveTo(18, -32, 34, -18, 36, 12);
    ctx.bezierCurveTo(38, 42, 18, 56, 0, 56);
    ctx.bezierCurveTo(-22, 56, -38, 38, -34, 8);
    ctx.bezierCurveTo(-31, -12, -16, -24, -12, -34);
    ctx.bezierCurveTo(-10, -24, -6, -18, -2, -16);
    ctx.bezierCurveTo(-2, -34, -2, -46, 0, -58);
    ctx.closePath();
    ctx.fillStyle = '#FF8A00';
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(2, -26);
    ctx.bezierCurveTo(14, -8, 22, 8, 20, 26);
    ctx.bezierCurveTo(18, 44, 8, 50, 0, 50);
    ctx.bezierCurveTo(-12, 50, -20, 38, -18, 22);
    ctx.bezierCurveTo(-16, 8, -4, -4, 2, -26);
    ctx.closePath();
    ctx.fillStyle = '#FFD93D';
    ctx.fill();

    ctx.restore();
  };

  drawFlame(128, 128, 0.92);
  drawFlame(384, 128, 0.92);

  tex.update(true, false);
  return tex;
}

function createMissileSilverTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('missileSilverTex', { width: 256, height: 256 }, scene, false);
  tex.hasAlpha = false;
  tex.getAlphaFromRGB = false;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.globalAlpha = 1;

  // Solid brushed silver metallic gradient
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0.0, '#9DA6B3');
  grad.addColorStop(0.25, '#D7DEE6');
  grad.addColorStop(0.5, '#A9B2BE');
  grad.addColorStop(0.78, '#DCE2EA');
  grad.addColorStop(1.0, '#9DA6B3');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Subtle horizontal brushed sheen lines
  ctx.fillStyle = '#D5DCE5';
  for (let y = 0; y < 256; y += 8) {
    ctx.fillRect(0, y, 256, 1.5);
  }

  // Solid dark steel panel seam lines
  ctx.fillStyle = '#383E48';
  ctx.fillRect(0, 74, 256, 5);
  ctx.fillRect(0, 178, 256, 5);

  ctx.strokeStyle = '#586170';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, 74);
  ctx.lineTo(64, 178);
  ctx.moveTo(192, 74);
  ctx.lineTo(192, 178);
  ctx.stroke();

  // Rivet dots
  ctx.fillStyle = '#3E4450';
  for (const x of [32, 96, 160, 224]) {
    for (const y of [86, 168]) {
      ctx.beginPath();
      ctx.arc(x, y, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  tex.update(true, false);
  return tex;
}

function createContactShadowTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('contactShadowTex', { width: 128, height: 128 }, scene, true);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 128, 128);

  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0, 0, 0, 0.52)');
  grad.addColorStop(0.55, 'rgba(0, 0, 0, 0.2)');
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  tex.update(false);
  return tex;
}

export function getSharedTextures(scene: Scene): SharedTexturePalette {
  const cached = sceneTextureCache.get(scene);
  if (cached) {
    return cached;
  }

  const palette: SharedTexturePalette = {
    napalmDiffuse: createNapalmCanisterTexture(scene),
    napalmEmissive: createNapalmEmissiveTexture(scene),
    missileSilver: createMissileSilverTexture(scene),
  };

  sceneTextureCache.set(scene, palette);
  return palette;
}

export function createSolidMaterial(
  name: string,
  scene: Scene,
  hexColor: string,
  specularStrength = 0.65,
  specularPower = 44
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = Color3.FromHexString(hexColor);
  mat.specularColor = new Color3(specularStrength, specularStrength, specularStrength);
  mat.specularPower = specularPower;
  mat.emissiveColor = Color3.Black();
  return enforceOpaqueMaterial(mat);
}

export function getSharedMaterials(scene: Scene): SharedMaterialPalette {
  const cached = scenePaletteCache.get(scene);
  if (cached) {
    return cached;
  }

  const darkGunmetal = enforceOpaqueMaterial(new StandardMaterial('shared_darkGunmetal', scene));
  darkGunmetal.diffuseColor = Color3.FromHexString('#2A2F38');
  darkGunmetal.specularColor = new Color3(0.45, 0.48, 0.52);
  darkGunmetal.specularPower = 38;
  darkGunmetal.emissiveColor = new Color3(0.03, 0.035, 0.045);

  const charcoalArmor = enforceOpaqueMaterial(new StandardMaterial('shared_charcoalArmor', scene));
  charcoalArmor.diffuseColor = Color3.FromHexString('#1E222A');
  charcoalArmor.specularColor = new Color3(0.35, 0.38, 0.44);
  charcoalArmor.specularPower = 32;
  charcoalArmor.emissiveColor = new Color3(0.02, 0.025, 0.03);

  const silverMetal = enforceOpaqueMaterial(new StandardMaterial('shared_silverMetal', scene));
  silverMetal.diffuseColor = Color3.FromHexString('#B8C0CA');
  silverMetal.specularColor = new Color3(0.82, 0.85, 0.9);
  silverMetal.specularPower = 48;
  silverMetal.emissiveColor = new Color3(0.06, 0.07, 0.08);

  const lightSilverEdge = enforceOpaqueMaterial(new StandardMaterial('shared_lightSilverEdge', scene));
  lightSilverEdge.diffuseColor = Color3.FromHexString('#CFD6DF');
  lightSilverEdge.specularColor = new Color3(0.9, 0.92, 0.96);
  lightSilverEdge.specularPower = 54;
  lightSilverEdge.emissiveColor = new Color3(0.08, 0.09, 0.1);

  const whiteCase = enforceOpaqueMaterial(new StandardMaterial('shared_whiteCase', scene));
  whiteCase.diffuseColor = Color3.FromHexString('#E8EDF2');
  whiteCase.specularColor = new Color3(0.55, 0.58, 0.62);
  whiteCase.specularPower = 28;
  whiteCase.emissiveColor = new Color3(0.08, 0.09, 0.09);

  const crimsonRed = enforceOpaqueMaterial(new StandardMaterial('shared_crimsonRed', scene));
  crimsonRed.diffuseColor = Color3.FromHexString('#CC2018');
  crimsonRed.specularColor = new Color3(0.75, 0.4, 0.35);
  crimsonRed.specularPower = 42;
  crimsonRed.emissiveColor = new Color3(0.16, 0.03, 0.01);

  const orangeRedCone = enforceOpaqueMaterial(new StandardMaterial('shared_orangeRedCone', scene));
  orangeRedCone.diffuseColor = Color3.FromHexString('#E0421C');
  orangeRedCone.specularColor = new Color3(0.85, 0.55, 0.4);
  orangeRedCone.specularPower = 50;
  orangeRedCone.emissiveColor = new Color3(0.16, 0.04, 0.01);

  const pureRedCone = enforceOpaqueMaterial(new StandardMaterial('shared_pureRedCone', scene));
  pureRedCone.diffuseColor = Color3.FromHexString('#C91820');
  pureRedCone.specularColor = new Color3(0.85, 0.45, 0.45);
  pureRedCone.specularPower = 50;
  pureRedCone.emissiveColor = new Color3(0.16, 0.02, 0.02);

  const crossRed = enforceOpaqueMaterial(new StandardMaterial('shared_crossRed', scene));
  crossRed.diffuseColor = Color3.FromHexString('#DF1E26');
  crossRed.specularColor = new Color3(0.6, 0.3, 0.3);
  crossRed.specularPower = 24;
  crossRed.emissiveColor = new Color3(0.32, 0.03, 0.03);

  const purpleCone = enforceOpaqueMaterial(new StandardMaterial('shared_purpleCone', scene));
  purpleCone.diffuseColor = Color3.FromHexString('#9B39FF');
  purpleCone.specularColor = new Color3(0.85, 0.65, 1.0);
  purpleCone.specularPower = 52;
  purpleCone.emissiveColor = new Color3(0.28, 0.1, 0.44);

  const contactShadow = new StandardMaterial('shared_contactShadow', scene);
  contactShadow.diffuseTexture = createContactShadowTexture(scene);
  contactShadow.opacityTexture = contactShadow.diffuseTexture;
  contactShadow.disableLighting = true;
  contactShadow.emissiveColor = Color3.Black();
  contactShadow.backFaceCulling = false;

  const palette: SharedMaterialPalette = {
    darkGunmetal,
    charcoalArmor,
    silverMetal,
    lightSilverEdge,
    whiteCase,
    crimsonRed,
    orangeRedCone,
    pureRedCone,
    crossRed,
    purpleCone,
    contactShadow,
  };

  scenePaletteCache.set(scene, palette);
  return palette;
}

/**
 * Creates a clean low-poly swept missile fin centered on the +X axis
 * with thickness along Z.
 */
export function createSweptFinMesh(
  name: string,
  scene: Scene,
  rootYBottom: number,
  rootYTop: number,
  tipYBottom: number,
  tipYTop: number,
  innerRadius: number,
  outerRadius: number,
  thickness: number
): Mesh {
  const half = thickness * 0.5;
  const x0 = innerRadius;
  const x1 = outerRadius;
  const tipHalf = half * 0.42;

  const positions = [
    // Front face (+Z)
    x0, rootYBottom, half,       // 0
    x1, tipYBottom, tipHalf,     // 1
    x1, tipYTop, tipHalf,        // 2
    x0, rootYTop, half,          // 3
    // Back face (-Z)
    x0, rootYBottom, -half,      // 4
    x1, tipYBottom, -tipHalf,    // 5
    x1, tipYTop, -tipHalf,       // 6
    x0, rootYTop, -half,         // 7
  ];

  const indices = [
    // +Z side
    0, 2, 1, 0, 3, 2,
    // -Z side
    5, 7, 4, 5, 6, 7,
    // Outer edge (+X)
    1, 6, 5, 1, 2, 6,
    // Top leading edge
    3, 6, 2, 3, 7, 6,
    // Bottom trailing edge
    4, 1, 5, 4, 0, 1,
    // Inner root cap (-X)
    0, 4, 7, 0, 7, 3,
  ];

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

export function createGroundShadowDisc(scene: Scene, parent: TransformNode, radius: number): Mesh {
  const palette = getSharedMaterials(scene);
  const disc = MeshBuilder.CreateDisc(
    `${parent.name}_shadow`,
    { radius, tessellation: 20 },
    scene
  );
  disc.rotation.x = Math.PI * 0.5;
  disc.position.y = 0.008;
  disc.material = palette.contactShadow;
  disc.isPickable = false;
  disc.parent = parent;
  return disc;
}

/**
 * Creates a strictly opaque neon emissive accent material (no alpha blending).
 */
export function createEmissiveMaterial(
  name: string,
  hexColor: string,
  scene: Scene,
  intensity = 0.85
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  const c = Color3.FromHexString(hexColor);
  mat.diffuseColor = c.scale(0.5);
  mat.emissiveColor = c.scale(intensity);
  mat.specularColor = c.scale(0.4);
  mat.disableLighting = true;
  return enforceOpaqueMaterial(mat);
}

/**
 * Creates a soft additive thruster plume material strictly for the faint glow
 * flare cone underneath missile nozzles (never used on solid body geometry).
 */
export function createThrusterFlareMaterial(
  name: string,
  hexColor: string,
  scene: Scene
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  const c = Color3.FromHexString(hexColor);
  mat.diffuseColor = Color3.Black();
  mat.emissiveColor = c;
  mat.specularColor = Color3.Black();
  mat.disableLighting = true;
  mat.alpha = 0.24;
  mat.alphaMode = Engine.ALPHA_ADD;
  mat.disableDepthWrite = true;
  mat.backFaceCulling = false;
  return mat;
}

export function makeVectorProfile(points: ReadonlyArray<[number, number]>): Vector3[] {
  return points.map(([r, y]) => new Vector3(r, y, 0));
}

