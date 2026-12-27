import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { Scene } from '@babylonjs/core/scene';

export interface SharedMaterials {
  tanBody: StandardMaterial;
  tanLight: StandardMaterial;
  tanDirty: StandardMaterial;
  darkSteel: StandardMaterial;
  gunmetal: StandardMaterial;
  whiteRail: StandardMaterial;
  chainIron: StandardMaterial;
  rustIron: StandardMaterial;
  redArmor: StandardMaterial;
  yellowPatch: StandardMaterial;
  glassTint: StandardMaterial;
  headlightGlass: StandardMaterial;
  taillightRed: StandardMaterial;
  tireRubber: StandardMaterial;
  hubDisc: StandardMaterial;
  stopSign: StandardMaterial;
  windingSign: StandardMaterial;
  desertGround: StandardMaterial;
  concreteBarrier: StandardMaterial;
  crateWood: StandardMaterial;
  targetBarrel: StandardMaterial;
  mesaRock: StandardMaterial;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function makeWeatheredTanTexture(scene: Scene, name: string, baseHex: string, dirtLevel: number): DynamicTexture {
  const tex = new DynamicTexture(name, 256, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(name.length * 9137 + Math.round(dirtLevel * 100));

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 256, 256);

  // Patchy matte desert paint blotches
  for (let i = 0; i < 65; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const w = 18 + rand() * 54;
    const h = 14 + rand() * 42;
    const light = rand() > 0.48;
    ctx.fillStyle = light
      ? `rgba(218, 200, 170, ${0.06 + rand() * 0.1})`
      : `rgba(110, 82, 54, ${0.06 + rand() * 0.12 * dirtLevel})`;
    ctx.fillRect(x - w * 0.5, y - h * 0.5, w, h);
  }

  // Lower dust & mud grime gradient
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, 'rgba(92, 68, 44, 0.08)');
  grad.addColorStop(0.55, 'rgba(130, 102, 70, 0.06)');
  grad.addColorStop(1, `rgba(74, 52, 34, ${0.32 * dirtLevel})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);

  // Scratches and exposed dark metal chips
  for (let i = 0; i < 42; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const len = 8 + rand() * 28;
    const ang = (rand() - 0.5) * 0.8;
    ctx.strokeStyle = rand() > 0.4 ? 'rgba(60, 48, 36, 0.35)' : 'rgba(220, 208, 190, 0.25)';
    ctx.lineWidth = 1 + rand() * 1.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Subtle vertical rust streaks
  for (let i = 0; i < 14; i++) {
    const x = rand() * 256;
    const y = rand() * 180;
    const h = 18 + rand() * 55;
    ctx.fillStyle = `rgba(98, 52, 28, ${0.12 + rand() * 0.18 * dirtLevel})`;
    ctx.fillRect(x, y, 2 + rand() * 4, h);
  }

  // Panel seam line + rivets
  ctx.strokeStyle = 'rgba(46, 36, 26, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(4, 4, 248, 248);
  ctx.fillStyle = 'rgba(44, 34, 24, 0.42)';
  for (let r = 20; r < 240; r += 36) {
    ctx.fillRect(r, 10, 3, 3);
    ctx.fillRect(r, 243, 3, 3);
  }

  tex.update(false);
  return tex;
}

function makeSteelTexture(scene: Scene, name: string, base: string, streak: string, rustAmt: number): DynamicTexture {
  const tex = new DynamicTexture(name, 256, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(name.length * 4129);

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 80; i++) {
    ctx.fillStyle = i % 2 === 0 ? streak : `rgba(115, 62, 32, ${rustAmt * (0.1 + rand() * 0.22)})`;
    ctx.fillRect(rand() * 256, rand() * 256, 10 + rand() * 34, 6 + rand() * 24);
  }

  for (let i = 0; i < 50; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    ctx.strokeStyle = `rgba(195, 190, 180, ${0.06 + rand() * 0.14})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.5) * 32, y + (rand() - 0.5) * 14);
    ctx.stroke();
  }

  tex.update(false);
  return tex;
}

function makeTireChainTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tireChainTex', 256, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(777);

  // Dark dusty knobby rubber base
  ctx.fillStyle = '#23201d';
  ctx.fillRect(0, 0, 256, 256);

  // Muddy sand dust in tread grooves
  ctx.fillStyle = 'rgba(130, 108, 82, 0.22)';
  for (let y = 0; y < 256; y += 16) {
    ctx.fillRect(0, y, 256, 4);
  }

  // Heavy alternating knobby lugs
  ctx.fillStyle = '#181614';
  for (let y = 0; y < 256; y += 22) {
    for (let x = 0; x < 256; x += 42) {
      const off = (y / 22) % 2 === 0 ? 0 : 18;
      ctx.fillRect((x + off) % 256, y + 3, 28, 12);
    }
  }

  // Criss-crossing wrapped tire chains (metallic iron with light rust)
  const drawChainLine = (x1: number, y1: number, x2: number, y2: number) => {
    const steps = 16;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t;
      ctx.fillStyle = i % 2 === 0 ? '#777168' : '#5e4c3d';
      ctx.beginPath();
      ctx.ellipse(x, y, 4.5, 2.8, Math.atan2(y2 - y1, x2 - x1), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#1e1b18';
      ctx.beginPath();
      ctx.ellipse(x, y, 2, 1.1, Math.atan2(y2 - y1, x2 - x1), 0, Math.PI * 2);
      ctx.fill();
    }
  };

  for (let y = -32; y < 288; y += 44) {
    drawChainLine(0, y, 256, y + 52);
    drawChainLine(256, y, 0, y + 52);
  }

  // Subtle grime flecks
  for (let i = 0; i < 90; i++) {
    ctx.fillStyle = `rgba(148, 124, 92, ${0.12 + rand() * 0.16})`;
    ctx.fillRect(rand() * 256, rand() * 256, 3 + rand() * 5, 2 + rand() * 4);
  }

  tex.update(false);
  return tex;
}

function makeHubDiscTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('hubDiscTex', 256, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;

  // Dark tire sidewall outer ring
  ctx.fillStyle = '#24211e';
  ctx.fillRect(0, 0, 256, 256);

  // Dusty tire sidewall radial rings
  ctx.strokeStyle = 'rgba(136, 114, 86, 0.25)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(128, 128, 108, 0, Math.PI * 2);
  ctx.stroke();

  // Steel rim ring
  ctx.fillStyle = '#3c352d';
  ctx.beginPath();
  ctx.arc(128, 128, 86, 0, Math.PI * 2);
  ctx.fill();

  // Tan steel dish hub disc (matching Image 1)
  ctx.fillStyle = '#b49e7e';
  ctx.beginPath();
  ctx.arc(128, 128, 72, 0, Math.PI * 2);
  ctx.fill();

  // Recessed dark groove
  ctx.strokeStyle = '#483c2f';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(128, 128, 52, 0, Math.PI * 2);
  ctx.stroke();

  // Lug bolts ring
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.fillStyle = '#3a3026';
    ctx.beginPath();
    ctx.arc(128 + Math.cos(a) * 62, 128 + Math.sin(a) * 62, 4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Center raised tan locking hub bar (as in Image 1)
  ctx.fillStyle = '#9c8667';
  ctx.beginPath();
  ctx.arc(128, 128, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#2e261d';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(106, 134);
  ctx.lineTo(150, 122);
  ctx.stroke();

  // Scratches and dust wash
  ctx.fillStyle = 'rgba(88, 66, 44, 0.2)';
  ctx.beginPath();
  ctx.arc(128, 128, 74, 0, Math.PI * 2);
  ctx.fill();

  tex.update(false);
  return tex;
}

function makeStopSignTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('stopSignTex', 256, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(101);

  ctx.clearRect(0, 0, 256, 256);
  const cx = 128;
  const cy = 128;
  const r = 118;

  // Draw octagon
  const drawOct = (radius: number) => {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = Math.PI / 8 + (i * Math.PI) / 4;
      const x = cx + Math.cos(a) * radius;
      const y = cy + Math.sin(a) * radius;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };

  drawOct(r);
  ctx.fillStyle = '#9f231e';
  ctx.fill();

  // Crisp white border
  drawOct(r - 12);
  ctx.strokeStyle = '#e8e0d2';
  ctx.lineWidth = 9;
  ctx.stroke();

  // Bold STOP text
  ctx.fillStyle = '#ece5d8';
  ctx.font = 'bold 76px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STOP', cx, cy + 4);

  // Weathering dust, chips & scratches
  ctx.save();
  drawOct(r);
  ctx.clip();
  for (let i = 0; i < 45; i++) {
    ctx.fillStyle = rand() > 0.35 ? 'rgba(92, 66, 42, 0.22)' : 'rgba(42, 34, 28, 0.38)';
    ctx.fillRect(rand() * 256, rand() * 256, 6 + rand() * 22, 4 + rand() * 14);
  }
  ctx.strokeStyle = 'rgba(220, 200, 175, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(35, 80);
  ctx.lineTo(220, 150);
  ctx.moveTo(190, 45);
  ctx.lineTo(85, 205);
  ctx.stroke();
  ctx.restore();

  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

function makeWindingSignTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('windingSignTex', 256, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(202);

  // Highway weathered yellow square (will be rotated 45deg as diamond on door)
  ctx.fillStyle = '#c8a62a';
  ctx.fillRect(0, 0, 256, 256);

  // Black border
  ctx.strokeStyle = '#1b1814';
  ctx.lineWidth = 10;
  ctx.strokeRect(16, 16, 224, 224);

  // Winding road arrow aligned along the vertical axis when rotated 45 deg
  ctx.save();
  ctx.translate(128, 128);
  ctx.rotate(Math.PI / 4);
  ctx.strokeStyle = '#191612';
  ctx.lineWidth = 26;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-20, 74);
  ctx.lineTo(-20, 28);
  ctx.quadraticCurveTo(-20, 12, 0, 0);
  ctx.quadraticCurveTo(22, -14, 22, -32);
  ctx.lineTo(22, -48);
  ctx.stroke();

  // Arrowhead pointing straight up in diamond space
  ctx.fillStyle = '#191612';
  ctx.beginPath();
  ctx.moveTo(22, -88);
  ctx.lineTo(-10, -40);
  ctx.lineTo(54, -40);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Weathering dust & grime splatters
  for (let i = 0; i < 65; i++) {
    ctx.fillStyle = rand() > 0.35 ? 'rgba(96, 70, 38, 0.2)' : 'rgba(38, 30, 20, 0.32)';
    ctx.fillRect(rand() * 256, rand() * 256, 6 + rand() * 26, 4 + rand() * 18);
  }

  tex.update(false);
  return tex;
}

function makeDesertGroundTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('desertGroundTex', 512, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const rand = seededRand(505);

  // Sun-baked pale warm desert dust matching Image 1 ground
  ctx.fillStyle = '#b9a68f';
  ctx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 240; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 10 + rand() * 44;
    ctx.fillStyle = rand() > 0.5
      ? `rgba(205, 190, 170, ${0.1 + rand() * 0.14})`
      : `rgba(130, 108, 84, ${0.08 + rand() * 0.14})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Grit & pebbles
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(90, 72, 54, 0.24)' : 'rgba(232, 222, 206, 0.25)';
    ctx.fillRect(rand() * 512, rand() * 512, 2 + rand() * 3, 2 + rand() * 3);
  }

  // Faint proving-ground grid seams
  ctx.strokeStyle = 'rgba(84, 68, 52, 0.14)';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, 512, 512);
  ctx.setLineDash([14, 14]);
  ctx.beginPath();
  ctx.moveTo(256, 0);
  ctx.lineTo(256, 512);
  ctx.moveTo(0, 256);
  ctx.lineTo(512, 256);
  ctx.stroke();

  tex.uScale = 14;
  tex.vScale = 14;
  tex.update(false);
  return tex;
}

function makeCrateTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('crateTex', 128, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = '#9c784d';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#5c4123';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(10, 10);
  ctx.lineTo(118, 118);
  ctx.moveTo(118, 10);
  ctx.lineTo(10, 118);
  ctx.stroke();
  ctx.fillStyle = 'rgba(42, 30, 18, 0.28)';
  ctx.fillRect(0, 42, 128, 3);
  ctx.fillRect(0, 84, 128, 3);
  tex.update(false);
  return tex;
}

function makeTargetBarrelTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('targetBarrelTex', 128, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.fillStyle = '#a83124';
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#dfd0b8';
  ctx.fillRect(0, 48, 128, 30);
  ctx.fillStyle = '#2a221d';
  ctx.fillRect(0, 14, 128, 7);
  ctx.fillRect(0, 106, 128, 7);
  // Hazard stripes
  ctx.fillStyle = '#a83124';
  for (let x = 0; x < 128; x += 26) {
    ctx.beginPath();
    ctx.moveTo(x, 78);
    ctx.lineTo(x + 12, 48);
    ctx.lineTo(x + 22, 48);
    ctx.lineTo(x + 10, 78);
    ctx.closePath();
    ctx.fill();
  }
  tex.update(false);
  return tex;
}

export function createSharedMaterials(scene: Scene): SharedMaterials {
  const textures: DynamicTexture[] = [];
  const mats: StandardMaterial[] = [];

  const trackMat = (mat: StandardMaterial, spec = 0.12, power = 16) => {
    mat.specularColor = new Color3(spec, spec * 0.95, spec * 0.85);
    mat.specularPower = power;
    mats.push(mat);
    return mat;
  };

  const tanTex = makeWeatheredTanTexture(scene, 'tanBodyTex', '#baa280', 1.0);
  const tanLightTex = makeWeatheredTanTexture(scene, 'tanLightTex', '#ccba9b', 0.55);
  const tanDirtyTex = makeWeatheredTanTexture(scene, 'tanDirtyTex', '#9e8260', 1.55);
  const darkTex = makeSteelTexture(scene, 'darkSteelTex', '#262422', 'rgba(72,68,62,0.28)', 0.4);
  const gunTex = makeSteelTexture(scene, 'gunmetalTex', '#312f2c', 'rgba(110,104,96,0.25)', 0.2);
  const rustTex = makeSteelTexture(scene, 'rustIronTex', '#6b3a24', 'rgba(145,76,34,0.34)', 1.2);
  const redTex = makeSteelTexture(scene, 'redArmorTex', '#9e2a21', 'rgba(54,28,22,0.38)', 0.9);
  const tireTex = makeTireChainTexture(scene);
  const hubTex = makeHubDiscTexture(scene);
  const stopTex = makeStopSignTexture(scene);
  const windTex = makeWindingSignTexture(scene);
  const groundTex = makeDesertGroundTexture(scene);
  const crateTex = makeCrateTexture(scene);
  const barrelTex = makeTargetBarrelTexture(scene);

  textures.push(
    tanTex, tanLightTex, tanDirtyTex, darkTex, gunTex, rustTex, redTex,
    tireTex, hubTex, stopTex, windTex, groundTex, crateTex, barrelTex
  );

  const tanBody = trackMat(new StandardMaterial('tanBody', scene), 0.14, 14);
  tanBody.diffuseTexture = tanTex;

  const tanLight = trackMat(new StandardMaterial('tanLight', scene), 0.16, 16);
  tanLight.diffuseTexture = tanLightTex;

  const tanDirty = trackMat(new StandardMaterial('tanDirty', scene), 0.08, 10);
  tanDirty.diffuseTexture = tanDirtyTex;

  const darkSteel = trackMat(new StandardMaterial('darkSteel', scene), 0.24, 24);
  darkSteel.diffuseTexture = darkTex;

  const gunmetal = trackMat(new StandardMaterial('gunmetal', scene), 0.34, 32);
  gunmetal.diffuseTexture = gunTex;

  const whiteRail = trackMat(new StandardMaterial('whiteRail', scene), 0.18, 14);
  whiteRail.diffuseColor = new Color3(0.84, 0.79, 0.7);

  const chainIron = trackMat(new StandardMaterial('chainIron', scene), 0.3, 28);
  chainIron.diffuseColor = new Color3(0.28, 0.25, 0.22);

  const rustIron = trackMat(new StandardMaterial('rustIron', scene), 0.12, 12);
  rustIron.diffuseTexture = rustTex;

  const redArmor = trackMat(new StandardMaterial('redArmor', scene), 0.16, 16);
  redArmor.diffuseTexture = redTex;

  const yellowPatch = trackMat(new StandardMaterial('yellowPatch', scene), 0.15, 16);
  yellowPatch.diffuseColor = new Color3(0.76, 0.64, 0.22);

  const glassTint = trackMat(new StandardMaterial('glassTint', scene), 0.65, 64);
  glassTint.diffuseColor = new Color3(0.08, 0.09, 0.1);

  const headlightGlass = trackMat(new StandardMaterial('headlightGlass', scene), 0.75, 48);
  headlightGlass.diffuseColor = new Color3(0.92, 0.88, 0.76);
  headlightGlass.emissiveColor = new Color3(0.45, 0.4, 0.3);

  const taillightRed = trackMat(new StandardMaterial('taillightRed', scene), 0.4, 24);
  taillightRed.diffuseColor = new Color3(0.68, 0.12, 0.1);
  taillightRed.emissiveColor = new Color3(0.26, 0.04, 0.03);

  const tireRubber = trackMat(new StandardMaterial('tireRubber', scene), 0.12, 12);
  tireRubber.diffuseTexture = tireTex;

  const hubDisc = trackMat(new StandardMaterial('hubDisc', scene), 0.18, 16);
  hubDisc.diffuseTexture = hubTex;

  const stopSign = trackMat(new StandardMaterial('stopSign', scene), 0.18, 18);
  stopSign.diffuseTexture = stopTex;
  stopSign.useAlphaFromDiffuseTexture = true;
  stopSign.backFaceCulling = false;

  const windingSign = trackMat(new StandardMaterial('windingSign', scene), 0.2, 18);
  windingSign.diffuseTexture = windTex;
  windingSign.backFaceCulling = false;

  const desertGround = trackMat(new StandardMaterial('desertGround', scene), 0.03, 6);
  desertGround.diffuseTexture = groundTex;

  const concreteBarrier = trackMat(new StandardMaterial('concreteBarrier', scene), 0.06, 8);
  concreteBarrier.diffuseColor = new Color3(0.62, 0.58, 0.52);

  const crateWood = trackMat(new StandardMaterial('crateWood', scene), 0.08, 10);
  crateWood.diffuseTexture = crateTex;

  const targetBarrel = trackMat(new StandardMaterial('targetBarrel', scene), 0.2, 18);
  targetBarrel.diffuseTexture = barrelTex;

  const mesaRock = trackMat(new StandardMaterial('mesaRock', scene), 0.04, 6);
  mesaRock.diffuseColor = new Color3(0.64, 0.55, 0.45);

  return {
    tanBody,
    tanLight,
    tanDirty,
    darkSteel,
    gunmetal,
    whiteRail,
    chainIron,
    rustIron,
    redArmor,
    yellowPatch,
    glassTint,
    headlightGlass,
    taillightRed,
    tireRubber,
    hubDisc,
    stopSign,
    windingSign,
    desertGround,
    concreteBarrier,
    crateWood,
    targetBarrel,
    mesaRock,
    dispose: () => {
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
