import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Texture } from '@babylonjs/core/Materials/Textures/texture';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';

export interface ArenaMaterials {
  ground: StandardMaterial;
  outerGround: StandardMaterial;
  containerRed: StandardMaterial;
  containerBlue: StandardMaterial;
  containerYellow: StandardMaterial;
  containerTeal: StandardMaterial;
  containerSlate: StandardMaterial;
  concrete: StandardMaterial;
  barrier: StandardMaterial;
  rampDeck: StandardMaterial;
  rampSide: StandardMaterial;
  overpassDeck: StandardMaterial;
  overpassGirder: StandardMaterial;
  hazardPit: StandardMaterial;
  crateWood: StandardMaterial;
  crateSteel: StandardMaterial;
  barrelRed: StandardMaterial;
  barrelYellow: StandardMaterial;
  barrelBlue: StandardMaterial;
  perimeterWall: StandardMaterial;
  fencePanel: StandardMaterial;
  steelDark: StandardMaterial;
  hazardYellow: StandardMaterial;
  siloMetal: StandardMaterial;
  siloBand: StandardMaterial;
  skyDome: StandardMaterial;
  shadowTint: StandardMaterial;
  allTextures: DynamicTexture[];
  allMaterials: StandardMaterial[];
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function configureTexture(
  tex: DynamicTexture,
  uScale: number,
  vScale: number,
  wrap = true,
): DynamicTexture {
  tex.uScale = uScale;
  tex.vScale = vScale;
  tex.wrapU = wrap ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
  tex.wrapV = wrap ? Texture.WRAP_ADDRESSMODE : Texture.CLAMP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 4;
  return tex;
}

function drawHazardStripes(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  stripeW: number,
  yellowColor = '#f4b400',
  darkColor = '#1c1f24',
): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = yellowColor;
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = darkColor;
  for (let i = -h; i < w + h; i += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i + stripeW, y);
    ctx.lineTo(x + i + stripeW - h, y + h);
    ctx.lineTo(x + i - h, y + h);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function createGroundTexture(scene: Scene): DynamicTexture {
  const size = 1024;
  const tex = new DynamicTexture('tex_ground_arena', { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(104729);

  // Rich warm dusty tan base — strong saturation, never washed out
  ctx.fillStyle = '#c48f52';
  ctx.fillRect(0, 0, size, size);

  // Layered warm ochre and terracotta dirt patches for rich depth
  for (let i = 0; i < 650; i++) {
    const px = rand() * size;
    const py = rand() * size;
    const r = 14 + rand() * 78;
    const pick = rand();
    if (pick < 0.35) {
      ctx.fillStyle = `rgba(156, 98, 44, ${0.06 + rand() * 0.08})`;
    } else if (pick < 0.72) {
      ctx.fillStyle = `rgba(214, 162, 92, ${0.07 + rand() * 0.09})`;
    } else {
      ctx.fillStyle = `rgba(112, 72, 38, ${0.05 + rand() * 0.07})`;
    }
    ctx.beginPath();
    ctx.ellipse(px, py, r, r * (0.55 + rand() * 0.6), rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sweeping vehicular tire track arcs (subtle worn dirt grooves)
  ctx.strokeStyle = 'rgba(92, 58, 28, 0.14)';
  ctx.lineWidth = 7;
  for (let t = 0; t < 18; t++) {
    const x0 = rand() * size;
    const y0 = rand() * size;
    const r = 90 + rand() * 240;
    const a0 = rand() * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(x0, y0, r, a0, a0 + 0.7 + rand() * 1.1);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x0, y0, r + 14, a0, a0 + 0.7 + rand() * 1.1);
    ctx.stroke();
  }

  // Fine mineral grit & gravel speckles
  for (let i = 0; i < 16000; i++) {
    const gx = rand() * size;
    const gy = rand() * size;
    const s = 1 + Math.floor(rand() * 2.5);
    const v = rand();
    ctx.fillStyle =
      v < 0.5
        ? `rgba(82, 52, 26, ${0.14 + rand() * 0.14})`
        : `rgba(238, 198, 134, ${0.14 + rand() * 0.14})`;
    ctx.fillRect(gx, gy, s, s);
  }

  // Subtle industrial yard panel grid seams (faint worn painted lines)
  ctx.strokeStyle = 'rgba(72, 48, 28, 0.10)';
  ctx.lineWidth = 2;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  tex.update(false);
  return configureTexture(tex, 6, 6, true);
}

function createContainerTexture(
  scene: Scene,
  name: string,
  baseHex: string,
  darkHex: string,
  lightHex: string,
  stencilCode: string,
  seed: number,
): DynamicTexture {
  const w = 512;
  const h = 256;
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(seed);

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Corrugated steel vertical ribs with strong contrast
  const ribW = 16;
  for (let x = 0; x < w; x += ribW) {
    ctx.fillStyle = darkHex;
    ctx.fillRect(x, 18, 5, h - 36);
    ctx.fillStyle = lightHex;
    ctx.fillRect(x + 5, 18, 4, h - 36);
  }

  // Heavy welded perimeter frame
  ctx.fillStyle = darkHex;
  ctx.fillRect(0, 0, w, 18);
  ctx.fillRect(0, h - 18, w, 18);
  ctx.fillRect(0, 0, 18, h);
  ctx.fillRect(w - 18, 0, 18, h);

  // Subtle grime & rust wear along bottom sill
  const grimeGrad = ctx.createLinearGradient(0, h - 60, 0, h);
  grimeGrad.addColorStop(0, 'rgba(30, 18, 12, 0)');
  grimeGrad.addColorStop(1, 'rgba(30, 18, 12, 0.34)');
  ctx.fillStyle = grimeGrad;
  ctx.fillRect(0, h - 60, w, 60);

  // Light weathering flecks
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(20, 12, 8, 0.14)' : 'rgba(255, 232, 198, 0.08)';
    ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 4, 2 + rand() * 6);
  }

  // Bold corner yellow safety castings
  ctx.fillStyle = '#f2b705';
  ctx.fillRect(4, 4, 16, 16);
  ctx.fillRect(w - 20, 4, 16, 16);
  ctx.fillRect(4, h - 20, 16, 16);
  ctx.fillRect(w - 20, h - 20, 16, 16);

  // Crisp white/yellow industrial stencil plate
  ctx.fillStyle = 'rgba(18, 22, 26, 0.65)';
  ctx.fillRect(34, 34, 152, 42);
  ctx.fillStyle = '#f4ede2';
  ctx.font = 'bold 24px monospace';
  ctx.fillText(stencilCode, 46, 63);

  // Diagonal hazard stripe near bottom corner
  drawHazardStripes(ctx, w - 122, h - 42, 92, 16, 10, '#f2b705', '#1b1d21');

  tex.update(false);
  return configureTexture(tex, 1, 1, false);
}

function createConcreteTexture(scene: Scene, name: string, withHazardBand: boolean): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(withHazardBand ? 8821 : 4417);

  ctx.fillStyle = withHazardBand ? '#7f878f' : '#8b9196';
  ctx.fillRect(0, 0, size, size);

  // Formwork panel seams
  ctx.strokeStyle = 'rgba(42, 46, 52, 0.35)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.beginPath();
  ctx.moveTo(size / 2, 0);
  ctx.lineTo(size / 2, size);
  ctx.stroke();

  // Warm dust accumulation at base
  const dust = ctx.createLinearGradient(0, size * 0.55, 0, size);
  dust.addColorStop(0, 'rgba(166, 118, 66, 0)');
  dust.addColorStop(1, 'rgba(166, 118, 66, 0.32)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, size * 0.55, size, size * 0.45);

  // Surface aggregate & pitting
  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(38, 42, 48, 0.14)' : 'rgba(235, 238, 240, 0.11)';
    ctx.fillRect(rand() * size, rand() * size, 1 + rand() * 2, 1 + rand() * 2);
  }

  if (withHazardBand) {
    drawHazardStripes(ctx, 0, 14, size, 42, 18, '#f4b700', '#181b20');
  }

  tex.update(false);
  return configureTexture(tex, 1, 1, true);
}

function createRampDeckTexture(scene: Scene): DynamicTexture {
  const w = 512;
  const h = 256;
  const tex = new DynamicTexture('tex_ramp_deck', { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(55213);

  // Dark steel-asphalt deck for punchy yellow chevron contrast
  ctx.fillStyle = '#363d45';
  ctx.fillRect(0, 0, w, h);

  // Metal tread ribs
  for (let x = 0; x < w; x += 24) {
    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.fillRect(x, 0, 4, h);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(x + 4, 0, 4, h);
  }

  // Dust scuffing
  for (let i = 0; i < 2500; i++) {
    ctx.fillStyle = `rgba(186, 134, 72, ${0.06 + rand() * 0.12})`;
    ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 5, 2 + rand() * 3);
  }

  // Bold safety-yellow edge stripes
  drawHazardStripes(ctx, 0, 0, w, 26, 22, '#f5b800', '#1a1e24');
  drawHazardStripes(ctx, 0, h - 26, w, 26, 22, '#f5b800', '#1a1e24');

  // Crisp chevron launch arrows pointing along +U (toward top of ramp)
  ctx.fillStyle = '#ffbe0b';
  for (let cx = 60; cx < w - 20; cx += 112) {
    ctx.beginPath();
    ctx.moveTo(cx, 54);
    ctx.lineTo(cx + 42, 54);
    ctx.lineTo(cx + 88, h / 2);
    ctx.lineTo(cx + 42, h - 54);
    ctx.lineTo(cx, h - 54);
    ctx.lineTo(cx + 46, h / 2);
    ctx.closePath();
    ctx.fill();
  }

  tex.update(false);
  return configureTexture(tex, 1, 1, false);
}

function createOverpassDeckTexture(scene: Scene): DynamicTexture {
  const w = 512;
  const h = 512;
  const tex = new DynamicTexture('tex_overpass_deck', { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(77419);

  // Rich charcoal asphalt roadway
  ctx.fillStyle = '#333940';
  ctx.fillRect(0, 0, w, h);

  // Expansion joints
  ctx.strokeStyle = 'rgba(18, 21, 25, 0.5)';
  ctx.lineWidth = 4;
  for (let x = 0; x <= w; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }

  // Grit & tire dust wear
  for (let i = 0; i < 4200; i++) {
    ctx.fillStyle =
      rand() > 0.45
        ? `rgba(184, 134, 76, ${0.06 + rand() * 0.1})`
        : `rgba(220, 224, 230, ${0.05 + rand() * 0.06})`;
    ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 3, 2 + rand() * 3);
  }

  // Bold hazard drop-off edges along top and bottom
  drawHazardStripes(ctx, 0, 0, w, 34, 22, '#f7ba00', '#181c22');
  drawHazardStripes(ctx, 0, h - 34, w, 34, 22, '#f7ba00', '#181c22');

  // Double dashed safety-yellow center lane stripes
  ctx.fillStyle = '#f7ba00';
  for (let x = 16; x < w; x += 96) {
    ctx.fillRect(x, h / 2 - 14, 56, 8);
    ctx.fillRect(x, h / 2 + 6, 56, 8);
  }

  tex.update(false);
  return configureTexture(tex, 2, 1, true);
}

function createHazardPitTexture(scene: Scene): DynamicTexture {
  const w = 512;
  const h = 512;
  const tex = new DynamicTexture('tex_hazard_pit', { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;

  // Stark high-contrast jump-gap landing zone marker
  ctx.fillStyle = '#202429';
  ctx.fillRect(0, 0, w, h);

  // Outer warning chevron frame
  drawHazardStripes(ctx, 0, 0, w, h, 36, '#f2b705', '#1b1f24');

  // Inner dark danger concrete basin
  ctx.fillStyle = '#262b30';
  ctx.fillRect(48, 48, w - 96, h - 96);

  // Bold rust-orange cross hazard bars inside
  ctx.strokeStyle = '#c94022';
  ctx.lineWidth = 22;
  ctx.strokeRect(72, 72, w - 144, h - 144);
  ctx.beginPath();
  ctx.moveTo(82, 82);
  ctx.lineTo(w - 82, h - 82);
  ctx.moveTo(w - 82, 82);
  ctx.lineTo(82, h - 82);
  ctx.stroke();

  // Center warning stencil
  ctx.fillStyle = '#f5b800';
  ctx.font = 'bold 46px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('JUMP GAP', w / 2, h / 2);

  tex.update(false);
  return configureTexture(tex, 1, 1, false);
}

function createWoodCrateTexture(scene: Scene): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture('tex_crate_wood', { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(9091);

  ctx.fillStyle = '#b47b3e';
  ctx.fillRect(0, 0, size, size);

  // Horizontal plank seams
  for (let y = 0; y < size; y += 32) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(92, 54, 22, 0.22)' : 'rgba(218, 162, 92, 0.14)';
    ctx.fillRect(0, y, size, 30);
    ctx.fillStyle = '#4e2f14';
    ctx.fillRect(0, y + 30, size, 2);
  }

  // Heavy diagonal timber brace & frame
  ctx.strokeStyle = '#7e4e20';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, size - 22, size - 22);
  ctx.beginPath();
  ctx.moveTo(18, 18);
  ctx.lineTo(size - 18, size - 18);
  ctx.stroke();

  // Corner steel brackets
  ctx.fillStyle = '#2d333a';
  ctx.fillRect(0, 0, 26, 26);
  ctx.fillRect(size - 26, 0, 26, 26);
  ctx.fillRect(0, size - 26, 26, 26);
  ctx.fillRect(size - 26, size - 26, 26, 26);

  tex.update(false);
  return configureTexture(tex, 1, 1, false);
}

function createBarrelTexture(
  scene: Scene,
  name: string,
  baseHex: string,
  bandHex: string,
): DynamicTexture {
  const w = 128;
  const h = 256;
  const tex = new DynamicTexture(name, { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  // Center bright identification band
  ctx.fillStyle = bandHex;
  ctx.fillRect(0, 92, w, 58);

  // Embossed steel rolling rings
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.fillRect(0, 68, w, 10);
  ctx.fillRect(0, 176, w, 10);
  ctx.fillRect(0, 0, w, 12);
  ctx.fillRect(0, h - 12, w, 12);

  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.fillRect(0, 78, w, 4);
  ctx.fillRect(0, 186, w, 4);

  tex.update(false);
  return configureTexture(tex, 1, 1, true);
}

function createPerimeterWallTexture(scene: Scene): DynamicTexture {
  const w = 512;
  const h = 256;
  const tex = new DynamicTexture('tex_perimeter_wall', { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(31117);

  // Upper corrugated slate-steel blast panel
  ctx.fillStyle = '#3c4550';
  ctx.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 20) {
    ctx.fillStyle = 'rgba(0,0,0,0.24)';
    ctx.fillRect(x, 0, 6, 152);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x + 6, 0, 4, 152);
  }

  // Lower reinforced concrete barrier wall
  ctx.fillStyle = '#8b8f94';
  ctx.fillRect(0, 152, w, 104);
  for (let i = 0; i < 1200; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(30,30,32,0.16)' : 'rgba(235,235,230,0.12)';
    ctx.fillRect(rand() * w, 152 + rand() * 104, 2, 2);
  }

  // Dust splatter along base
  const dust = ctx.createLinearGradient(0, 210, 0, 256);
  dust.addColorStop(0, 'rgba(176, 122, 66, 0)');
  dust.addColorStop(1, 'rgba(176, 122, 66, 0.45)');
  ctx.fillStyle = dust;
  ctx.fillRect(0, 210, w, 46);

  // Crisp industrial safety yellow stripe dividing panel & concrete
  drawHazardStripes(ctx, 0, 134, w, 24, 20, '#f4b400', '#1c2026');

  // Vertical steel I-beam pilasters
  ctx.fillStyle = '#252b33';
  ctx.fillRect(0, 0, 16, h);
  ctx.fillRect(w / 2 - 8, 0, 16, h);
  ctx.fillRect(w - 16, 0, 16, h);

  tex.update(false);
  return configureTexture(tex, 1, 1, true);
}

function createFenceTexture(scene: Scene): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture('tex_chainlink_fence', { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;

  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(42, 48, 56, 0.85)';
  ctx.lineWidth = 3;
  const step = 24;
  for (let i = -size; i < size * 2; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }

  // Top & bottom frame bars
  ctx.fillStyle = '#2a3038';
  ctx.fillRect(0, 0, size, 16);
  ctx.fillRect(0, size - 14, size, 14);
  // Subtle rust-yellow accent cap
  ctx.fillStyle = '#d99e0d';
  ctx.fillRect(0, 4, size, 6);

  tex.hasAlpha = true;
  tex.update(false);
  return configureTexture(tex, 6, 1, true);
}

function createSkyDomeTexture(scene: Scene): DynamicTexture {
  const w = 1024;
  const h = 512;
  const tex = new DynamicTexture('tex_sky_dome', { width: w, height: h }, scene, false);
  const ctx = tex.getContext() as CanvasRenderingContext2D;

  // Vivid blue industrial desert sky with sunlit golden horizon haze
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#174ea6');
  grad.addColorStop(0.24, '#2a75cf');
  grad.addColorStop(0.42, '#6ba9e3');
  grad.addColorStop(0.50, '#e3be8a');
  grad.addColorStop(0.56, '#c48f52');
  grad.addColorStop(1.0, '#7d552d');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle high-altitude sun glow
  const sunGrad = ctx.createRadialGradient(w * 0.28, h * 0.30, 8, w * 0.28, h * 0.30, 140);
  sunGrad.addColorStop(0.0, 'rgba(255, 248, 214, 0.95)');
  sunGrad.addColorStop(0.22, 'rgba(255, 224, 150, 0.45)');
  sunGrad.addColorStop(1.0, 'rgba(255, 224, 150, 0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 0, w, h * 0.6);

  // Crisp wispy distant cirrus bands
  const rand = seededRand(60211);
  for (let i = 0; i < 24; i++) {
    const cx = rand() * w;
    const cy = h * (0.14 + rand() * 0.26);
    const rw = 65 + rand() * 150;
    const rh = 6 + rand() * 14;
    ctx.fillStyle = `rgba(255, 248, 236, ${0.14 + rand() * 0.16})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  tex.update(false);
  return configureTexture(tex, 1, 1, false);
}

function makeMat(
  scene: Scene,
  name: string,
  tex: DynamicTexture | null,
  diffuse: Color3,
  specular: Color3,
  specularPower: number,
  emissive?: Color3,
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  if (tex) {
    mat.diffuseTexture = tex;
    mat.diffuseColor = Color3.White();
  } else {
    mat.diffuseColor = diffuse;
  }
  mat.specularColor = specular;
  mat.specularPower = specularPower;
  mat.ambientColor = new Color3(0.45, 0.42, 0.38);
  if (emissive) {
    mat.emissiveColor = emissive;
  }
  return mat;
}

export function createArenaMaterials(scene: Scene): ArenaMaterials {
  const allTextures: DynamicTexture[] = [];
  const allMaterials: StandardMaterial[] = [];

  const trackTex = (t: DynamicTexture) => {
    allTextures.push(t);
    return t;
  };
  const trackMat = (m: StandardMaterial) => {
    allMaterials.push(m);
    return m;
  };

  const groundTex = trackTex(createGroundTexture(scene));
  const outerGroundTex = trackTex(createGroundTexture(scene));
  outerGroundTex.uScale = 14;
  outerGroundTex.vScale = 14;

  const containerRedTex = trackTex(
    createContainerTexture(scene, 'tex_cont_red', '#b8321e', '#741b0e', '#d64c34', 'SV-4091', 101),
  );
  const containerBlueTex = trackTex(
    createContainerTexture(scene, 'tex_cont_blue', '#185ba3', '#0e3766', '#2c78c8', 'IND-882', 202),
  );
  const containerYellowTex = trackTex(
    createContainerTexture(scene, 'tex_cont_yellow', '#d49412', '#8f5f06', '#f0b62b', 'HZ-1140', 303),
  );
  const containerTealTex = trackTex(
    createContainerTexture(scene, 'tex_cont_teal', '#1a6b66', '#0e423e', '#2c8f88', 'MK-2204', 404),
  );
  const containerSlateTex = trackTex(
    createContainerTexture(scene, 'tex_cont_slate', '#3d4752', '#222830', '#586675', 'YARD-07', 505),
  );

  const concreteTex = trackTex(createConcreteTexture(scene, 'tex_concrete', false));
  const barrierTex = trackTex(createConcreteTexture(scene, 'tex_barrier', true));
  const rampDeckTex = trackTex(createRampDeckTexture(scene));
  const overpassDeckTex = trackTex(createOverpassDeckTexture(scene));
  const hazardPitTex = trackTex(createHazardPitTexture(scene));
  const crateWoodTex = trackTex(createWoodCrateTexture(scene));
  const barrelRedTex = trackTex(createBarrelTexture(scene, 'tex_barrel_red', '#b9311e', '#f2b705'));
  const barrelYellowTex = trackTex(createBarrelTexture(scene, 'tex_barrel_yellow', '#e0a10c', '#1f242b'));
  const barrelBlueTex = trackTex(createBarrelTexture(scene, 'tex_barrel_blue', '#1b5fa8', '#f0f3f7'));
  const perimeterWallTex = trackTex(createPerimeterWallTexture(scene));
  const fenceTex = trackTex(createFenceTexture(scene));
  const skyTex = trackTex(createSkyDomeTexture(scene));

  const ground = trackMat(makeMat(scene, 'mat_ground', groundTex, Color3.White(), new Color3(0.08, 0.06, 0.04), 8));
  const outerGround = trackMat(makeMat(scene, 'mat_outer_ground', outerGroundTex, new Color3(0.9, 0.82, 0.72), new Color3(0.04, 0.03, 0.02), 4));

  const containerRed = trackMat(makeMat(scene, 'mat_cont_red', containerRedTex, Color3.White(), new Color3(0.24, 0.18, 0.16), 24));
  const containerBlue = trackMat(makeMat(scene, 'mat_cont_blue', containerBlueTex, Color3.White(), new Color3(0.22, 0.24, 0.28), 26));
  const containerYellow = trackMat(makeMat(scene, 'mat_cont_yellow', containerYellowTex, Color3.White(), new Color3(0.26, 0.22, 0.12), 24));
  const containerTeal = trackMat(makeMat(scene, 'mat_cont_teal', containerTealTex, Color3.White(), new Color3(0.2, 0.24, 0.24), 24));
  const containerSlate = trackMat(makeMat(scene, 'mat_cont_slate', containerSlateTex, Color3.White(), new Color3(0.22, 0.22, 0.24), 26));

  const concrete = trackMat(makeMat(scene, 'mat_concrete', concreteTex, Color3.White(), new Color3(0.08, 0.08, 0.08), 10));
  const barrier = trackMat(makeMat(scene, 'mat_barrier', barrierTex, Color3.White(), new Color3(0.1, 0.1, 0.1), 12));
  const rampDeck = trackMat(makeMat(scene, 'mat_ramp_deck', rampDeckTex, Color3.White(), new Color3(0.2, 0.2, 0.2), 18));
  const rampSide = trackMat(makeMat(scene, 'mat_ramp_side', containerSlateTex, new Color3(0.75, 0.72, 0.68), new Color3(0.2, 0.2, 0.22), 20));
  const overpassDeck = trackMat(makeMat(scene, 'mat_overpass_deck', overpassDeckTex, Color3.White(), new Color3(0.14, 0.14, 0.14), 14));
  const overpassGirder = trackMat(makeMat(scene, 'mat_overpass_girder', null, Color3.FromHexString('#c96a16'), new Color3(0.28, 0.2, 0.12), 22));
  const hazardPit = trackMat(makeMat(scene, 'mat_hazard_pit', hazardPitTex, Color3.White(), new Color3(0.1, 0.1, 0.1), 10));

  const crateWood = trackMat(makeMat(scene, 'mat_crate_wood', crateWoodTex, Color3.White(), new Color3(0.08, 0.06, 0.04), 8));
  const crateSteel = trackMat(makeMat(scene, 'mat_crate_steel', containerBlueTex, new Color3(0.85, 0.9, 0.95), new Color3(0.26, 0.26, 0.28), 28));

  const barrelRed = trackMat(makeMat(scene, 'mat_barrel_red', barrelRedTex, Color3.White(), new Color3(0.32, 0.24, 0.2), 32));
  const barrelYellow = trackMat(makeMat(scene, 'mat_barrel_yellow', barrelYellowTex, Color3.White(), new Color3(0.34, 0.3, 0.16), 32));
  const barrelBlue = trackMat(makeMat(scene, 'mat_barrel_blue', barrelBlueTex, Color3.White(), new Color3(0.28, 0.32, 0.38), 32));

  const perimeterWall = trackMat(makeMat(scene, 'mat_perimeter_wall', perimeterWallTex, Color3.White(), new Color3(0.14, 0.14, 0.14), 14));
  const fencePanel = trackMat(makeMat(scene, 'mat_fence_panel', fenceTex, Color3.White(), new Color3(0.12, 0.12, 0.14), 16));
  fencePanel.diffuseTexture!.hasAlpha = true;
  fencePanel.useAlphaFromDiffuseTexture = true;
  fencePanel.backFaceCulling = false;

  const steelDark = trackMat(makeMat(scene, 'mat_steel_dark', null, Color3.FromHexString('#262d36'), new Color3(0.32, 0.34, 0.38), 32));
  const hazardYellow = trackMat(makeMat(scene, 'mat_hazard_yellow', null, Color3.FromHexString('#f2b205'), new Color3(0.25, 0.22, 0.1), 24));
  const siloMetal = trackMat(makeMat(scene, 'mat_silo_metal', null, Color3.FromHexString('#9aa3ab'), new Color3(0.32, 0.32, 0.35), 24));
  const siloBand = trackMat(makeMat(scene, 'mat_silo_band', null, Color3.FromHexString('#b93822'), new Color3(0.2, 0.16, 0.14), 20));

  const skyDome = trackMat(new StandardMaterial('mat_sky_dome', scene));
  skyDome.emissiveTexture = skyTex;
  skyDome.disableLighting = true;
  skyDome.backFaceCulling = false;
  skyDome.fogEnabled = false;

  const shadowTint = trackMat(new StandardMaterial('mat_shadow_tint', scene));
  shadowTint.diffuseColor = new Color3(0.08, 0.05, 0.03);
  shadowTint.specularColor = Color3.Black();
  shadowTint.alpha = 0.28;
  shadowTint.disableLighting = true;
  shadowTint.zOffset = -2;

  return {
    ground,
    outerGround,
    containerRed,
    containerBlue,
    containerYellow,
    containerTeal,
    containerSlate,
    concrete,
    barrier,
    rampDeck,
    rampSide,
    overpassDeck,
    overpassGirder,
    hazardPit,
    crateWood,
    crateSteel,
    barrelRed,
    barrelYellow,
    barrelBlue,
    perimeterWall,
    fencePanel,
    steelDark,
    hazardYellow,
    siloMetal,
    siloBand,
    skyDome,
    shadowTint,
    allTextures,
    allMaterials,
  };
}
