import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Scene } from '@babylonjs/core/scene';

interface Puff {
  mesh: Mesh;
  vel: Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  gravity: number;
  active: boolean;
}

interface Tracer {
  mesh: Mesh;
  pos: Vector3;
  vel: Vector3;
  life: number;
  active: boolean;
}

interface FirePatch {
  mesh: Mesh;
  pos: Vector3;
  life: number;
  maxLife: number;
  emitAccum: number;
  damageAccum: number;
  active: boolean;
}

interface BlastRing {
  mesh: Mesh;
  life: number;
  maxLife: number;
  maxScale: number;
  active: boolean;
}

export interface ProjectileMissile {
  mesh: Mesh;
  pos: Vector3;
  vel: Vector3;
  life: number;
  smokeAccum: number;
  active: boolean;
}

export interface ProjectileMortar {
  mesh: Mesh;
  pos: Vector3;
  vel: Vector3;
  life: number;
  smokeAccum: number;
  active: boolean;
}

function makeSoftDotTexture(scene: Scene, name: string, inner: string, mid: string, outer: string): DynamicTexture {
  const tex = new DynamicTexture(name, 64, scene, false);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, inner);
  g.addColorStop(0.55, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

/**
 * Strictly capped, pre-allocated VFX and projectile pool.
 * Zero unbounded mesh/particle allocation during combat.
 */
export class EffectsPool {
  private readonly scene: Scene;
  private readonly puffs: Puff[] = [];
  private readonly tracers: Tracer[] = [];
  private readonly firePatches: FirePatch[] = [];
  private readonly rings: BlastRing[] = [];
  public readonly missiles: ProjectileMissile[] = [];
  public readonly mortars: ProjectileMortar[] = [];

  private readonly muzzleFlash: Mesh;
  private muzzleTimer = 0;

  private readonly mats: StandardMaterial[] = [];
  private readonly textures: DynamicTexture[] = [];
  private readonly allMeshes: Mesh[] = [];
  private puffCursor = 0;
  private tracerCursor = 0;
  private patchCursor = 0;
  private ringCursor = 0;
  private missileCursor = 0;
  private mortarCursor = 0;

  private readonly matFire: StandardMaterial;
  private readonly matSmoke: StandardMaterial;
  private readonly matSpark: StandardMaterial;
  private readonly matDust: StandardMaterial;

  constructor(scene: Scene) {
    this.scene = scene;

    const fireTex = makeSoftDotTexture(scene, 'vfxFire', 'rgba(255,244,180,1)', 'rgba(255,112,24,0.85)', 'rgba(180,32,8,0)');
    const smokeTex = makeSoftDotTexture(scene, 'vfxSmoke', 'rgba(92,86,78,0.85)', 'rgba(64,58,52,0.5)', 'rgba(42,38,34,0)');
    const dustTex = makeSoftDotTexture(scene, 'vfxDust', 'rgba(205,184,152,0.6)', 'rgba(176,152,120,0.32)', 'rgba(155,132,102,0)');
    const sparkTex = makeSoftDotTexture(scene, 'vfxSpark', 'rgba(255,250,200,1)', 'rgba(255,190,64,0.9)', 'rgba(255,90,20,0)');
    const patchTex = makeSoftDotTexture(scene, 'vfxPatch', 'rgba(255,142,26,0.95)', 'rgba(198,58,14,0.72)', 'rgba(24,18,14,0)');
    this.textures.push(fireTex, smokeTex, dustTex, sparkTex, patchTex);

    const mkBillMat = (name: string, tex: DynamicTexture, emissive: Color3, alpha = 1) => {
      const m = new StandardMaterial(name, scene);
      m.diffuseTexture = tex;
      m.emissiveColor = emissive;
      m.disableLighting = true;
      m.useAlphaFromDiffuseTexture = true;
      m.alpha = alpha;
      m.backFaceCulling = false;
      this.mats.push(m);
      return m;
    };

    this.matFire = mkBillMat('vfxMatFire', fireTex, new Color3(1, 0.72, 0.35), 0.95);
    this.matSmoke = mkBillMat('vfxMatSmoke', smokeTex, new Color3(0.32, 0.28, 0.25), 0.72);
    this.matDust = mkBillMat('vfxMatDust', dustTex, new Color3(0.55, 0.48, 0.38), 0.48);
    this.matSpark = mkBillMat('vfxMatSpark', sparkTex, new Color3(1, 0.88, 0.45), 1.0);

    const matTracer = new StandardMaterial('vfxMatTracer', scene);
    matTracer.emissiveColor = new Color3(1, 0.88, 0.38);
    matTracer.disableLighting = true;
    this.mats.push(matTracer);

    const matPatch = mkBillMat('vfxMatPatch', patchTex, new Color3(1, 0.45, 0.12), 0.9);
    const matRing = mkBillMat('vfxMatRing', fireTex, new Color3(1, 0.6, 0.2), 0.85);

    const matMissile = new StandardMaterial('vfxMatMissile', scene);
    matMissile.diffuseColor = new Color3(0.86, 0.8, 0.7);
    matMissile.emissiveColor = new Color3(0.2, 0.1, 0.05);
    this.mats.push(matMissile);

    const matMortar = new StandardMaterial('vfxMatMortar', scene);
    matMortar.diffuseColor = new Color3(0.22, 0.2, 0.18);
    matMortar.emissiveColor = new Color3(0.3, 0.12, 0.04);
    this.mats.push(matMortar);

    // Muzzle flash quad
    this.muzzleFlash = CreatePlane('muzzle_flash', { size: 0.9 }, scene);
    this.muzzleFlash.material = this.matSpark;
    this.muzzleFlash.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.muzzleFlash.isVisible = false;
    this.allMeshes.push(this.muzzleFlash);

    // Pre-allocated puff pool (64 capped billboards)
    for (let i = 0; i < 64; i++) {
      const mesh = CreatePlane(`puff_${i}`, { size: 1 }, scene);
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
      mesh.material = this.matSmoke;
      mesh.isVisible = false;
      this.allMeshes.push(mesh);
      this.puffs.push({
        mesh,
        vel: Vector3.Zero(),
        life: 0,
        maxLife: 0.5,
        startScale: 0.4,
        endScale: 1.5,
        gravity: 0,
        active: false,
      });
    }

    // Pre-allocated tracer pool (14 bolts)
    for (let i = 0; i < 14; i++) {
      const mesh = CreateBox(`tracer_${i}`, { width: 0.07, height: 0.07, depth: 1.65 }, scene);
      mesh.material = matTracer;
      mesh.isVisible = false;
      this.allMeshes.push(mesh);
      this.tracers.push({ mesh, pos: Vector3.Zero(), vel: Vector3.Zero(), life: 0, active: false });
    }

    // Pre-allocated napalm ground fire patches (12)
    for (let i = 0; i < 12; i++) {
      const mesh = CreatePlane(`patch_${i}`, { size: 3.1 }, scene);
      mesh.rotation.x = Math.PI / 2;
      mesh.material = matPatch;
      mesh.isVisible = false;
      this.allMeshes.push(mesh);
      this.firePatches.push({
        mesh,
        pos: Vector3.Zero(),
        life: 0,
        maxLife: 4.5,
        emitAccum: 0,
        damageAccum: 0,
        active: false,
      });
    }

    // Pre-allocated blast rings (4)
    for (let i = 0; i < 4; i++) {
      const mesh = CreateTorus(`ring_${i}`, { diameter: 2.0, thickness: 0.22, tessellation: 20 }, scene);
      mesh.material = matRing;
      mesh.isVisible = false;
      this.allMeshes.push(mesh);
      this.rings.push({ mesh, life: 0, maxLife: 0.45, maxScale: 5.5, active: false });
    }

    // Pre-allocated missiles (3)
    for (let i = 0; i < 3; i++) {
      const mesh = CreateCylinder(
        `missile_${i}`,
        { diameterTop: 0.08, diameterBottom: 0.22, height: 1.15, tessellation: 8 },
        scene
      );
      mesh.rotation.x = Math.PI / 2;
      mesh.bakeCurrentTransformIntoVertices();
      mesh.material = matMissile;
      mesh.isVisible = false;
      this.allMeshes.push(mesh);
      this.missiles.push({ mesh, pos: Vector3.Zero(), vel: Vector3.Zero(), life: 0, smokeAccum: 0, active: false });
    }

    // Pre-allocated heavy mortar shells (3)
    for (let i = 0; i < 3; i++) {
      const mesh = CreateSphere(`mortar_${i}`, { diameter: 0.48, segments: 6 }, scene);
      mesh.material = matMortar;
      mesh.isVisible = false;
      this.allMeshes.push(mesh);
      this.mortars.push({ mesh, pos: Vector3.Zero(), vel: Vector3.Zero(), life: 0, smokeAccum: 0, active: false });
    }
  }

  public spawnPuff(
    kind: 'fire' | 'smoke' | 'spark' | 'dust',
    pos: Vector3,
    vel: Vector3,
    maxLife: number,
    startScale: number,
    endScale: number,
    gravity = 0
  ): void {
    const p = this.puffs[this.puffCursor];
    this.puffCursor = (this.puffCursor + 1) % this.puffs.length;
    p.active = true;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.startScale = startScale;
    p.endScale = endScale;
    p.gravity = gravity;
    p.vel.copyFrom(vel);
    p.mesh.position.copyFrom(pos);
    p.mesh.scaling.setAll(startScale);
    p.mesh.material =
      kind === 'fire' ? this.matFire : kind === 'smoke' ? this.matSmoke : kind === 'dust' ? this.matDust : this.matSpark;
    p.mesh.isVisible = true;
  }

  public showMuzzleFlash(worldPos: Vector3): void {
    this.muzzleFlash.position.copyFrom(worldPos);
    const s = 0.72 + Math.random() * 0.46;
    this.muzzleFlash.scaling.setAll(s);
    this.muzzleFlash.isVisible = true;
    this.muzzleTimer = 0.055;
  }

  public spawnTracer(start: Vector3, dir: Vector3, speed = 82): void {
    const t = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    t.active = true;
    t.pos.copyFrom(start);
    t.vel.copyFrom(dir).scaleInPlace(speed);
    t.life = 0.42;
    t.mesh.position.copyFrom(start);
    t.mesh.lookAt(start.add(dir));
    t.mesh.isVisible = true;
  }

  public spawnSparks(pos: Vector3, count = 4): void {
    for (let i = 0; i < count; i++) {
      const v = new Vector3(
        (Math.random() - 0.5) * 9,
        2.5 + Math.random() * 5.5,
        (Math.random() - 0.5) * 9
      );
      this.spawnPuff('spark', pos, v, 0.24 + Math.random() * 0.14, 0.34, 0.06, -18);
    }
  }

  public spawnExplosion(pos: Vector3, big: boolean): void {
    const ring = this.rings[this.ringCursor];
    this.ringCursor = (this.ringCursor + 1) % this.rings.length;
    ring.active = true;
    ring.life = big ? 0.58 : 0.4;
    ring.maxLife = ring.life;
    ring.maxScale = big ? 7.8 : 4.2;
    ring.mesh.position.set(pos.x, Math.max(0.28, pos.y * 0.25), pos.z);
    ring.mesh.scaling.set(0.3, 0.3, 0.3);
    ring.mesh.isVisible = true;

    const fireCount = big ? 11 : 6;
    for (let i = 0; i < fireCount; i++) {
      const a = (i / fireCount) * Math.PI * 2 + Math.random() * 0.4;
      const spd = (big ? 5.5 : 3.2) + Math.random() * (big ? 5 : 3);
      this.spawnPuff(
        'fire',
        pos.add(new Vector3(0, 0.4, 0)),
        new Vector3(Math.cos(a) * spd, (big ? 4.5 : 2.8) + Math.random() * 4.5, Math.sin(a) * spd),
        big ? 0.65 + Math.random() * 0.25 : 0.42 + Math.random() * 0.18,
        big ? 1.8 : 1.1,
        big ? 4.2 : 2.4,
        -2.5
      );
    }

    const smokeCount = big ? 9 : 4;
    for (let i = 0; i < smokeCount; i++) {
      this.spawnPuff(
        'smoke',
        pos.add(new Vector3((Math.random() - 0.5) * 1.4, 0.7, (Math.random() - 0.5) * 1.4)),
        new Vector3((Math.random() - 0.5) * 2.5, (big ? 5.8 : 3.5) + Math.random() * 3.5, (Math.random() - 0.5) * 2.5),
        big ? 1.45 + Math.random() * 0.4 : 0.95,
        big ? 1.6 : 1.0,
        big ? 5.0 : 3.0,
        0.5
      );
    }
    this.spawnSparks(pos.add(new Vector3(0, 0.6, 0)), big ? 8 : 4);
  }

  public spawnFirePatch(x: number, z: number): void {
    const p = this.firePatches[this.patchCursor];
    this.patchCursor = (this.patchCursor + 1) % this.firePatches.length;
    p.active = true;
    p.pos.set(x, 0.08, z);
    p.life = 4.5;
    p.maxLife = 4.5;
    p.emitAccum = 0;
    p.damageAccum = 0;
    p.mesh.position.copyFrom(p.pos);
    p.mesh.scaling.setAll(0.75 + Math.random() * 0.4);
    p.mesh.isVisible = true;
  }

  public launchMissile(start: Vector3, dir: Vector3): ProjectileMissile {
    const m = this.missiles[this.missileCursor];
    this.missileCursor = (this.missileCursor + 1) % this.missiles.length;
    m.active = true;
    m.pos.copyFrom(start);
    m.vel.copyFrom(dir).scaleInPlace(36);
    m.life = 2.6;
    m.smokeAccum = 0;
    m.mesh.position.copyFrom(start);
    m.mesh.lookAt(start.add(dir));
    m.mesh.isVisible = true;
    return m;
  }

  public launchMortar(start: Vector3, vel: Vector3): ProjectileMortar {
    const m = this.mortars[this.mortarCursor];
    this.mortarCursor = (this.mortarCursor + 1) % this.mortars.length;
    m.active = true;
    m.pos.copyFrom(start);
    m.vel.copyFrom(vel);
    m.life = 3.2;
    m.smokeAccum = 0;
    m.mesh.position.copyFrom(start);
    m.mesh.isVisible = true;
    return m;
  }

  public update(dt: number, onPatchBurn?: (pos: Vector3) => void): void {
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      if (this.muzzleTimer <= 0) this.muzzleFlash.isVisible = false;
    }

    for (const p of this.puffs) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.isVisible = false;
        continue;
      }
      p.vel.y += p.gravity * dt;
      p.mesh.position.addInPlace(p.vel.scale(dt));
      const t = 1 - p.life / p.maxLife;
      const sc = p.startScale + (p.endScale - p.startScale) * t;
      p.mesh.scaling.setAll(sc);
      p.mesh.visibility = Math.max(0, 1 - t * t);
    }

    for (const tr of this.tracers) {
      if (!tr.active) continue;
      tr.life -= dt;
      if (tr.life <= 0) {
        tr.active = false;
        tr.mesh.isVisible = false;
        continue;
      }
      tr.pos.addInPlace(tr.vel.scale(dt));
      tr.mesh.position.copyFrom(tr.pos);
    }

    for (const r of this.rings) {
      if (!r.active) continue;
      r.life -= dt;
      if (r.life <= 0) {
        r.active = false;
        r.mesh.isVisible = false;
        continue;
      }
      const t = 1 - r.life / r.maxLife;
      const sc = 0.4 + r.maxScale * t;
      r.mesh.scaling.set(sc, 0.5 + (1 - t) * 0.5, sc);
      r.mesh.visibility = Math.max(0, 1 - t);
    }

    for (const fp of this.firePatches) {
      if (!fp.active) continue;
      fp.life -= dt;
      if (fp.life <= 0) {
        fp.active = false;
        fp.mesh.isVisible = false;
        continue;
      }
      const fade = Math.min(1, fp.life / 1.2);
      fp.mesh.visibility = fade * 0.9;
      fp.emitAccum += dt;
      if (fp.emitAccum >= 0.14) {
        fp.emitAccum = 0;
        this.spawnPuff(
          'fire',
          new Vector3(fp.pos.x + (Math.random() - 0.5) * 2.0, 0.35, fp.pos.z + (Math.random() - 0.5) * 2.0),
          new Vector3((Math.random() - 0.5) * 0.9, 2.2 + Math.random() * 1.4, (Math.random() - 0.5) * 0.9),
          0.42,
          0.75 * fade,
          1.45 * fade,
          0.2
        );
      }
      fp.damageAccum += dt;
      if (fp.damageAccum >= 0.35 && onPatchBurn) {
        fp.damageAccum = 0;
        onPatchBurn(fp.pos);
      }
    }
  }

  public dispose(): void {
    this.allMeshes.forEach((m) => m.dispose());
    this.mats.forEach((m) => m.dispose());
    this.textures.forEach((t) => t.dispose());
  }
}
