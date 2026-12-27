import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import type { Scene } from '@babylonjs/core/scene';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawScratches(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  rand: () => number,
  alpha = 0.25,
) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 6 + rand() * 38;
    const ang = (rand() - 0.5) * 0.45;
    ctx.strokeStyle = rand() > 0.35 ? `rgba(175,180,185,${alpha * rand()})` : `rgba(18,16,14,${alpha * 1.1})`;
    ctx.lineWidth = 0.7 + rand() * 1.3;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGrime(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  rand: () => number,
) {
  ctx.save();
  for (let i = 0; i < count; i++) {
    const x = rand() * w;
    const y = h * (0.42 + rand() * 0.58);
    const r = 10 + rand() * 44;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const rust = rand() > 0.5;
    g.addColorStop(0, rust ? 'rgba(92,50,24,0.22)' : 'rgba(20,18,16,0.28)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Side body texture for Model 2 muscle car matching Image 2:
 * Dark charcoal base, orange fender/upper stripes, weathered crimson door panel,
 * fiery yellow-orange-red flame & wild graffiti mural on lower flank, and
 * spray-painted tags on front fender and rear door.
 */
export function createSideBodyTexture(scene: Scene, flipped = false): DynamicTexture {
  const tex = new DynamicTexture(`m2SideTex_${flipped ? 'L' : 'R'}`, { width: 1024, height: 384 }, scene, false);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const w = 1024;
  const h = 384;
  const rand = seededRand(flipped ? 409 : 211);

  if (flipped) {
    ctx.save();
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }

  // Base charcoal matte-satin muscle paint
  const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
  baseGrad.addColorStop(0, '#2a2c30');
  baseGrad.addColorStop(0.55, '#1e2024');
  baseGrad.addColorStop(1, '#141518');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal metallic panel shading
  ctx.fillStyle = 'rgba(255,255,255,0.035)';
  ctx.fillRect(0, 34, w, 16);
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.fillRect(0, 152, w, 10);

  // Front orange fender accent stripe (nose -> wheel arch -> hood line)
  const frontGrad = ctx.createLinearGradient(0, 0, 330, 0);
  frontGrad.addColorStop(0, '#d8781d');
  frontGrad.addColorStop(0.65, '#c46016');
  frontGrad.addColorStop(1, 'rgba(196,96,22,0)');
  ctx.fillStyle = frontGrad;
  ctx.beginPath();
  ctx.moveTo(0, 26);
  ctx.lineTo(315, 26);
  ctx.lineTo(270, 88);
  ctx.lineTo(0, 108);
  ctx.closePath();
  ctx.fill();

  // Rear upper orange shoulder sweep
  const rearStripe = ctx.createLinearGradient(620, 0, w, 0);
  rearStripe.addColorStop(0, '#c25b14');
  rearStripe.addColorStop(0.6, '#e28822');
  rearStripe.addColorStop(1, '#b64f10');
  ctx.fillStyle = rearStripe;
  ctx.beginPath();
  ctx.moveTo(645, 32);
  ctx.lineTo(w, 12);
  ctx.lineTo(w, 148);
  ctx.lineTo(930, 185);
  ctx.lineTo(665, 118);
  ctx.closePath();
  ctx.fill();

  // Deep weathered crimson/red door panel block (matches Image 2 mid-side)
  const doorGrad = ctx.createLinearGradient(420, 25, 760, 240);
  doorGrad.addColorStop(0, '#7c2224');
  doorGrad.addColorStop(0.6, '#691b1e');
  doorGrad.addColorStop(1, '#441215');
  ctx.fillStyle = doorGrad;
  ctx.beginPath();
  ctx.moveTo(410, 26);
  ctx.lineTo(740, 26);
  ctx.lineTo(710, 265);
  ctx.lineTo(420, 265);
  ctx.closePath();
  ctx.fill();

  // Fiery flame tongues sweeping from behind front wheel to rear quarter
  const flameColors = ['#b32018', '#e34b14', '#f2951b', '#f7cf3a'];
  flameColors.forEach((col, idx) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    const yBase = 340 - idx * 14;
    const xStart = 285 + idx * 34;
    ctx.moveTo(xStart, yBase);
    for (let x = xStart; x <= 980; x += 65) {
      const wave = Math.sin((x + idx * 45) * 0.025) * (42 - idx * 5);
      const lift = (x - xStart) * 0.14;
      ctx.quadraticCurveTo(x + 25, yBase - 85 - lift - wave, x + 65, yBase - 42 - lift * 0.65);
    }
    ctx.lineTo(w, h);
    ctx.lineTo(xStart - 20, h);
    ctx.closePath();
    ctx.fill();
  });

  // Fender vent louvers behind front wheel
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#0c0d0f';
    ctx.fillRect(288 + i * 22, 118, 12, 74);
    ctx.fillStyle = '#d97c1e';
    ctx.fillRect(288 + i * 22, 118, 3, 74);
  }

  // Painted black panel seams (door line, fender seam, rear quarter seam)
  ctx.strokeStyle = 'rgba(10,10,12,0.88)';
  ctx.lineWidth = 3;
  [365, 675, 920].forEach((px) => {
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px + (px === 675 ? -14 : 6), h);
    ctx.stroke();
  });

  if (flipped) {
    ctx.restore();
  }

  // Wild street graffiti angular slashes & outlines over the flame mural (always readable left-to-right!)
  ctx.save();
  ctx.strokeStyle = '#181414';
  ctx.lineWidth = 4;
  ctx.font = 'bold italic 76px "Barlow Condensed", Impact, sans-serif';
  ctx.transform(1, -0.11, -0.18, 1, 0, 0);
  const tagText = 'VENDETTA';
  const vx = flipped ? 315 : 455;
  ctx.strokeText(tagText, vx, 362);
  const gradText = ctx.createLinearGradient(vx, 290, vx, 365);
  gradText.addColorStop(0, '#ffe86b');
  gradText.addColorStop(0.55, '#ff8e1c');
  gradText.addColorStop(1, '#d6281c');
  ctx.fillStyle = gradText;
  ctx.fillText(tagText, vx, 362);
  ctx.strokeStyle = 'rgba(255,245,205,0.75)';
  ctx.lineWidth = 2;
  ctx.strokeText(tagText, vx - 2, 360);
  ctx.restore();

  // Front fender yellow/white hand-sprayed graffiti tag (matches Image 2 fender tag)
  ctx.save();
  ctx.translate(flipped ? 785 : 105, 198);
  ctx.rotate(flipped ? 0.06 : -0.08);
  ctx.font = 'bold italic 34px "Barlow Condensed", Impact, sans-serif';
  ctx.strokeStyle = '#141414';
  ctx.lineWidth = 5;
  ctx.strokeText('WOLFPACK', 0, 0);
  ctx.fillStyle = '#f8e68d';
  ctx.fillText('WOLFPACK', 0, 0);
  ctx.font = 'bold italic 20px "Barlow Condensed", Impact, sans-serif';
  ctx.fillStyle = '#f1f2f0';
  ctx.fillText('NO.02', flipped ? 20 : 112, 26);
  ctx.restore();

  // Rear door small white stencil tag
  ctx.save();
  ctx.translate(flipped ? 468 : 455, 185);
  ctx.rotate(-0.05);
  ctx.font = 'bold 24px "Barlow Condensed", sans-serif';
  ctx.fillStyle = 'rgba(235,232,222,0.85)';
  ctx.fillText('HOODLUM', 0, 0);
  ctx.restore();

  // Heavy grime, mud splatter along bottom, and battle scratches
  drawGrime(ctx, w, h, 42, rand);
  drawScratches(ctx, w, h, 110, rand, 0.34);

  // Scratched bottom rocker shadow
  const botGrad = ctx.createLinearGradient(0, h - 55, 0, h);
  botGrad.addColorStop(0, 'rgba(0,0,0,0)');
  botGrad.addColorStop(1, 'rgba(8,8,9,0.72)');
  ctx.fillStyle = botGrad;
  ctx.fillRect(0, h - 55, w, 55);

  tex.update(true);
  return tex;
}

/**
 * Hood/roof/trunk charcoal base paint with weathered orange racing stripes.
 */
export function createTopBodyTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('m2TopTex', { width: 512, height: 512 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const w = 512;
  const h = 512;
  const rand = seededRand(877);

  ctx.fillStyle = '#212327';
  ctx.fillRect(0, 0, w, h);

  // Broad weathered orange center-edge pinstripes
  ctx.fillStyle = '#c86a18';
  ctx.fillRect(58, 0, 26, h);
  ctx.fillRect(w - 84, 0, 26, h);
  ctx.fillStyle = '#e58e26';
  ctx.fillRect(92, 0, 8, h);
  ctx.fillRect(w - 100, 0, 8, h);

  // Subtle dark center matte stripe
  ctx.fillStyle = '#151619';
  ctx.fillRect(114, 0, w - 228, h);

  drawGrime(ctx, w, h, 24, rand);
  drawScratches(ctx, w, h, 90, rand, 0.28);

  tex.update(true);
  return tex;
}

/**
 * Yellow-and-black diagonal hazard stripe armor texture for the front wedge ram.
 */
export function createHazardTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('hazardTex', { width: 256, height: 256 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const w = 256;
  const h = 256;
  const rand = seededRand(317);

  ctx.fillStyle = '#d99e1a';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#191a1d';
  for (let i = -h; i < w + h; i += 44) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 22, 0);
    ctx.lineTo(i - h + 22, h);
    ctx.lineTo(i - h, h);
    ctx.closePath();
    ctx.fill();
  }

  // Heavy chipped metal edges and dirt
  drawGrime(ctx, w, h, 22, rand);
  drawScratches(ctx, w, h, 75, rand, 0.4);

  tex.update(true);
  return tex;
}

/**
 * Tire sidewall texture with subtle yellow lettering ("RADIAL T/A" inspired from Image 2).
 */
export function createTireSidewallTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('tireSideTex', { width: 256, height: 256 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const cx = 128;
  const cy = 128;

  ctx.fillStyle = '#1c1d20';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle dusty rubber rings
  ctx.strokeStyle = '#2d2e31';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(cx, cy, 108, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = '#26272a';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.arc(cx, cy, 86, 0, Math.PI * 2);
  ctx.stroke();

  // Yellow sidewall arc markings
  ctx.save();
  ctx.translate(cx, cy);
  ctx.font = 'bold 15px "Barlow Condensed", sans-serif';
  ctx.fillStyle = '#d4a62a';
  ctx.textAlign = 'center';
  const topLetters = 'RADIAL T/A';
  for (let i = 0; i < topLetters.length; i++) {
    const a = -Math.PI / 2 + (i - (topLetters.length - 1) / 2) * 0.14;
    ctx.save();
    ctx.rotate(a);
    ctx.fillText(topLetters[i], 0, -94);
    ctx.restore();
  }
  const botLetters = 'VENDETTA';
  for (let i = 0; i < botLetters.length; i++) {
    const a = Math.PI / 2 + (i - (botLetters.length - 1) / 2) * 0.15;
    ctx.save();
    ctx.rotate(a);
    ctx.fillText(botLetters[i], 0, -94);
    ctx.restore();
  }
  ctx.restore();

  tex.update(true);
  return tex;
}

/**
 * Gritty concrete proving-ground yard floor with painted X markers (nod to Image 2)
 * and subtle tire skid marks / lane lines.
 */
export function createYardGroundTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('yardGroundTex', { width: 512, height: 512 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const w = 512;
  const h = 512;
  const rand = seededRand(909);

  // Dusty warm-cool light concrete so the black/red/orange car pops boldly
  ctx.fillStyle = '#b4b2ad';
  ctx.fillRect(0, 0, w, h);

  // Mottled concrete blotches
  for (let i = 0; i < 65; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const r = 24 + rand() * 88;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const dark = rand() > 0.45;
    g.addColorStop(0, dark ? 'rgba(130,126,118,0.16)' : 'rgba(218,215,208,0.16)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Expansion joint grid lines
  ctx.strokeStyle = 'rgba(72,70,66,0.34)';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  ctx.beginPath();
  ctx.moveTo(w / 2, 0);
  ctx.lineTo(w / 2, h);
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();

  // Subtle registration X marks at slab intersections (echoes Image 2 ground!)
  ctx.strokeStyle = 'rgba(58,56,54,0.45)';
  ctx.lineWidth = 3;
  [
    [w * 0.25, h * 0.25],
    [w * 0.75, h * 0.25],
    [w * 0.25, h * 0.75],
    [w * 0.75, h * 0.75],
  ].forEach(([cx, cy]) => {
    const s = 14;
    ctx.beginPath();
    ctx.moveTo(cx - s, cy - s);
    ctx.lineTo(cx + s, cy + s);
    ctx.moveTo(cx + s, cy - s);
    ctx.lineTo(cx - s, cy + s);
    ctx.stroke();
  });

  // Grit speckles
  for (let i = 0; i < 900; i++) {
    const x = rand() * w;
    const y = rand() * h;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(60,58,54,0.18)' : 'rgba(240,238,232,0.22)';
    ctx.fillRect(x, y, 2, 2);
  }

  tex.uScale = 14;
  tex.vScale = 14;
  tex.update(true);
  return tex;
}

/**
 * Target crate texture (wooden/steel armored supply crate with amber X braces).
 */
export function createCrateTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('crateTex', { width: 256, height: 256 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const w = 256;
  const h = 256;
  const rand = seededRand(512);

  ctx.fillStyle = '#8b643b';
  ctx.fillRect(0, 0, w, h);

  // Horizontal planks
  ctx.strokeStyle = 'rgba(42,28,14,0.6)';
  ctx.lineWidth = 4;
  for (let y = 32; y < h; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Outer steel frame + diagonal cross brace
  ctx.strokeStyle = '#332b22';
  ctx.lineWidth = 22;
  ctx.strokeRect(11, 11, w - 22, h - 22);

  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(20, 20);
  ctx.lineTo(w - 20, h - 20);
  ctx.moveTo(w - 20, 20);
  ctx.lineTo(20, h - 20);
  ctx.stroke();

  // Bright amber target band in middle
  ctx.fillStyle = '#e08b1a';
  ctx.fillRect(68, 102, 120, 52);
  ctx.fillStyle = '#181614';
  ctx.font = 'bold 28px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('TARGET', 128, 129);

  drawScratches(ctx, w, h, 45, rand, 0.25);
  tex.update(true);
  return tex;
}

/**
 * Red/orange explosive fuel barrel texture with hazard stripe band.
 */
export function createBarrelTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture('barrelTex', { width: 256, height: 256 }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const w = 256;
  const h = 256;
  const rand = seededRand(613);

  ctx.fillStyle = '#b42a1d';
  ctx.fillRect(0, 0, w, h);

  // Dark steel rolling ribs
  ctx.fillStyle = '#281917';
  ctx.fillRect(0, 0, w, 14);
  ctx.fillRect(0, 74, w, 10);
  ctx.fillRect(0, 172, w, 10);
  ctx.fillRect(0, h - 14, w, 14);

  // Warning yellow center band
  ctx.fillStyle = '#e4ab1d';
  ctx.fillRect(0, 104, w, 48);
  ctx.fillStyle = '#1c1816';
  ctx.font = 'bold 26px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('FLAMMABLE', 64, 129);
  ctx.fillText('FLAMMABLE', 192, 129);

  drawGrime(ctx, w, h, 18, rand);
  drawScratches(ctx, w, h, 40, rand, 0.3);
  tex.update(true);
  return tex;
}
