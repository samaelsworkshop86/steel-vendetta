import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateIcoSphere } from '@babylonjs/core/Meshes/Builders/icoSphereBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';

interface ParticleSlot {
  mesh: Mesh;
  vel: Vector3;
  age: number;
  life: number;
  startScale: number;
  endScale: number;
  gravity: number;
  active: boolean;
}

export interface ProjectileMissile {
  mesh: Mesh;
  pos: Vector3;
  vel: Vector3;
  age: number;
  life: number;
  smokeTimer: number;
  active: boolean;
}

export interface ProjectileShell {
  mesh: Mesh;
  pos: Vector3;
  vel: Vector3;
  age: number;
  life: number;
  active: boolean;
}

export interface ProjectileNapalm {
  mesh: Mesh;
  pos: Vector3;
  vel: Vector3;
  age: number;
  life: number;
  trailTimer: number;
  active: boolean;
}

export interface NapalmPatch {
  mesh: Mesh;
  pos: Vector3;
  radius: number;
  age: number;
  life: number;
  burnTick: number;
  smokeTick: number;
  active: boolean;
}

/**
 * Pooled, strictly capped VFX system — zero per-shot mesh or material allocation.
 * Handles muzzle flash, MG tracers, hit sparks, missile smoke trails, arcing napalm canisters,
 * impact splash & burning ground zones, heavy cannon shells, and explosions.
 */
export class EffectsPool {
  private readonly disposables: Array<{ dispose: () => void }> = [];
  private readonly tracers: ParticleSlot[] = [];
  private readonly gatlingBolts: ParticleSlot[] = [];
  private readonly sparks: ParticleSlot[] = [];
  private readonly firePuffs: ParticleSlot[] = [];
  private readonly smokePuffs: ParticleSlot[] = [];
  private readonly muzzleMesh: Mesh;
  private readonly gatlingMuzzleMesh: Mesh;
  private muzzleLife = 0;
  private muzzleMaxLife = 0.08;
  private gatlingMuzzleLife = 0;

  public readonly missiles: ProjectileMissile[] = [];
  public readonly shells: ProjectileShell[] = [];
  public readonly napalmCanisters: ProjectileNapalm[] = [];
  public readonly napalmPatches: NapalmPatch[] = [];

  private tracerCursor = 0;
  private gatlingBoltCursor = 0;
  private sparkCursor = 0;
  private fireCursor = 0;
  private smokeCursor = 0;
  private missileCursor = 0;
  private shellCursor = 0;
  private napalmCursor = 0;
  private patchCursor = 0;

  constructor(scene: Scene) {
    const track = <T extends { dispose: () => void }>(o: T): T => {
      this.disposables.push(o);
      return o;
    };

    const matTracer = track(new StandardMaterial('fxTracerMat', scene));
    matTracer.disableLighting = true;
    matTracer.emissiveColor = new Color3(1, 0.85, 0.25);

    const matSpark = track(new StandardMaterial('fxSparkMat', scene));
    matSpark.disableLighting = true;
    matSpark.emissiveColor = new Color3(1, 0.62, 0.14);

    const matFire = track(new StandardMaterial('fxFireMat', scene));
    matFire.disableLighting = true;
    matFire.emissiveColor = new Color3(1, 0.38, 0.06);
    matFire.alpha = 0.88;

    const matSmoke = track(new StandardMaterial('fxSmokeMat', scene));
    matSmoke.diffuseColor = new Color3(0.28, 0.27, 0.26);
    matSmoke.emissiveColor = new Color3(0.14, 0.13, 0.12);
    matSmoke.alpha = 0.68;

    const matMuzzle = track(new StandardMaterial('fxMuzzleMat', scene));
    matMuzzle.disableLighting = true;
    matMuzzle.emissiveColor = new Color3(1, 0.78, 0.28);
    matMuzzle.alpha = 0.92;

    const matMissile = track(new StandardMaterial('fxMissileMat', scene));
    matMissile.diffuseColor = new Color3(0.88, 0.26, 0.12);
    matMissile.emissiveColor = new Color3(0.35, 0.08, 0.02);

    const matShell = track(new StandardMaterial('fxShellMat', scene));
    matShell.disableLighting = true;
    matShell.emissiveColor = new Color3(1, 0.74, 0.2);

    const matPatch = track(new StandardMaterial('fxPatchMat', scene));
    matPatch.disableLighting = true;
    matPatch.emissiveColor = new Color3(0.95, 0.28, 0.04);
    matPatch.alpha = 0.82;

    // 22 fast MG tracer bolts (warm yellow-amber)
    for (let i = 0; i < 22; i++) {
      const m = track(CreateBox(`fxTracer_${i}`, { width: 0.11, height: 0.11, depth: 2.8 }, scene));
      m.material = matTracer;
      m.isVisible = false;
      m.isPickable = false;
      this.tracers.push({ mesh: m, vel: Vector3.Zero(), age: 0, life: 0.25, startScale: 1, endScale: 0.6, gravity: 0, active: false });
    }

    // 28 heavier Gatling Barrage bolt tracers (glowing reddish-orange, flat straight fire)
    const matGatlingBolt = track(new StandardMaterial('fxGatlingBoltMat', scene));
    matGatlingBolt.disableLighting = true;
    matGatlingBolt.emissiveColor = new Color3(1.0, 0.22, 0.03);
    for (let i = 0; i < 28; i++) {
      const m = track(CreateBox(`fxGatlingBolt_${i}`, { width: 0.22, height: 0.22, depth: 3.5 }, scene));
      m.material = matGatlingBolt;
      m.isVisible = false;
      m.isPickable = false;
      this.gatlingBolts.push({ mesh: m, vel: Vector3.Zero(), age: 0, life: 0.55, startScale: 1, endScale: 0.78, gravity: 0, active: false });
    }

    // 36 sharp spark streaks
    for (let i = 0; i < 36; i++) {
      const m = track(CreateBox(`fxSpark_${i}`, { width: 0.1, height: 0.1, depth: 0.42 }, scene));
      m.material = matSpark;
      m.isVisible = false;
      m.isPickable = false;
      this.sparks.push({ mesh: m, vel: Vector3.Zero(), age: 0, life: 0.35, startScale: 1, endScale: 0.2, gravity: -16, active: false });
    }

    // 42 fire puffs (napalm stream + explosions + muzzle blasts)
    for (let i = 0; i < 42; i++) {
      const m = track(CreateIcoSphere(`fxFire_${i}`, { radius: 0.45, subdivisions: 1 }, scene));
      m.material = matFire;
      m.isVisible = false;
      m.isPickable = false;
      this.firePuffs.push({ mesh: m, vel: Vector3.Zero(), age: 0, life: 0.5, startScale: 0.5, endScale: 2.1, gravity: 2.5, active: false });
    }

    // 34 smoke puffs (missile trail + explosions + burnout dust)
    for (let i = 0; i < 34; i++) {
      const m = track(CreateIcoSphere(`fxSmoke_${i}`, { radius: 0.48, subdivisions: 1 }, scene));
      m.material = matSmoke;
      m.isVisible = false;
      m.isPickable = false;
      this.smokePuffs.push({ mesh: m, vel: Vector3.Zero(), age: 0, life: 0.9, startScale: 0.55, endScale: 2.2, gravity: 1.8, active: false });
    }

    // Shared muzzle flash star burst (MG) + dedicated reddish-orange Gatling muzzle flash
    this.muzzleMesh = track(CreateIcoSphere('fxMuzzleFlash', { radius: 0.55, subdivisions: 1 }, scene));
    this.muzzleMesh.material = matMuzzle;
    this.muzzleMesh.isVisible = false;
    this.muzzleMesh.isPickable = false;

    const matGatlingMuzzle = track(new StandardMaterial('fxGatlingMuzzleMat', scene));
    matGatlingMuzzle.disableLighting = true;
    matGatlingMuzzle.emissiveColor = new Color3(1.0, 0.28, 0.05);
    matGatlingMuzzle.alpha = 0.95;
    this.gatlingMuzzleMesh = track(CreateIcoSphere('fxGatlingMuzzle', { radius: 0.58, subdivisions: 1 }, scene));
    this.gatlingMuzzleMesh.material = matGatlingMuzzle;
    this.gatlingMuzzleMesh.isVisible = false;
    this.gatlingMuzzleMesh.isPickable = false;

    // 4 visible missiles
    for (let i = 0; i < 4; i++) {
      const m = track(CreateCylinder(`fxMissile_${i}`, { height: 1.35, diameterTop: 0.08, diameterBottom: 0.22, tessellation: 8 }, scene));
      m.material = matMissile;
      m.isVisible = false;
      m.isPickable = false;
      this.missiles.push({ mesh: m, pos: Vector3.Zero(), vel: Vector3.Zero(), age: 0, life: 3.5, smokeTimer: 0, active: false });
    }

    // 2 heavy cannon shells
    for (let i = 0; i < 2; i++) {
      const m = track(CreateIcoSphere(`fxShell_${i}`, { radius: 0.28, subdivisions: 1 }, scene));
      m.material = matShell;
      m.isVisible = false;
      m.isPickable = false;
      this.shells.push({ mesh: m, pos: Vector3.Zero(), vel: Vector3.Zero(), age: 0, life: 2.6, active: false });
    }

    // 4 arcing burning napalm canisters (pooled, capped)
    const matNapalmCan = track(new StandardMaterial('fxNapalmCanMat', scene));
    matNapalmCan.diffuseColor = new Color3(1.0, 0.36, 0.04);
    matNapalmCan.emissiveColor = new Color3(1.0, 0.48, 0.06);
    for (let i = 0; i < 4; i++) {
      const m = track(CreateCylinder(`fxNapalmCan_${i}`, { height: 0.72, diameter: 0.42, tessellation: 8 }, scene));
      m.material = matNapalmCan;
      m.isVisible = false;
      m.isPickable = false;
      this.napalmCanisters.push({
        mesh: m,
        pos: Vector3.Zero(),
        vel: Vector3.Zero(),
        age: 0,
        life: 3.0,
        trailTimer: 0,
        active: false,
      });
    }

    // 8 temporary burning napalm ground zones (radius 3.2m, burns ~5s then fades out cleanly)
    for (let i = 0; i < 8; i++) {
      const m = track(CreateDisc(`fxNapalmPatch_${i}`, { radius: 3.2, tessellation: 14 }, scene));
      m.rotation.x = Math.PI / 2;
      m.material = matPatch;
      m.isVisible = false;
      m.isPickable = false;
      this.napalmPatches.push({
        mesh: m,
        pos: Vector3.Zero(),
        radius: 3.2,
        age: 0,
        life: 5.0,
        burnTick: 0,
        smokeTick: 0,
        active: false,
      });
    }
  }

  public triggerMuzzleFlash(pos: Vector3, scale = 0.7, duration = 0.07) {
    this.muzzleMesh.position.copyFrom(pos);
    this.muzzleMesh.scaling.setAll(scale);
    this.muzzleMesh.isVisible = true;
    this.muzzleLife = duration;
    this.muzzleMaxLife = duration;
  }

  public triggerGatlingMuzzleFlash(pos: Vector3, scale = 0.85, duration = 0.045) {
    this.gatlingMuzzleMesh.position.copyFrom(pos);
    this.gatlingMuzzleMesh.scaling.setAll(scale);
    this.gatlingMuzzleMesh.isVisible = true;
    this.gatlingMuzzleLife = duration;
  }

  public spawnTracer(start: Vector3, dir: Vector3, speed = 82) {
    const slot = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % this.tracers.length;
    slot.mesh.position.copyFrom(start);
    slot.vel.copyFrom(dir).scaleInPlace(speed);
    slot.mesh.lookAt(start.add(dir));
    slot.age = 0;
    slot.life = 0.42;
    slot.startScale = 1;
    slot.endScale = 0.55;
    slot.mesh.scaling.setAll(1);
    slot.mesh.isVisible = true;
    slot.active = true;
  }

  public spawnGatlingBolt(start: Vector3, dir: Vector3, speed = 78) {
    const slot = this.gatlingBolts[this.gatlingBoltCursor];
    this.gatlingBoltCursor = (this.gatlingBoltCursor + 1) % this.gatlingBolts.length;
    slot.mesh.position.copyFrom(start);
    slot.vel.copyFrom(dir).scaleInPlace(speed);
    slot.mesh.lookAt(start.add(dir));
    slot.age = 0;
    slot.life = 0.62;
    slot.startScale = 1;
    slot.endScale = 0.78;
    slot.mesh.scaling.setAll(1);
    slot.mesh.isVisible = true;
    slot.active = true;
  }

  public spawnSparks(pos: Vector3, count = 6, speed = 11) {
    for (let i = 0; i < count; i++) {
      const slot = this.sparks[this.sparkCursor];
      this.sparkCursor = (this.sparkCursor + 1) % this.sparks.length;
      slot.mesh.position.copyFrom(pos);
      slot.vel.set(
        (Math.random() - 0.5) * speed * 1.4,
        3.5 + Math.random() * speed * 0.75,
        (Math.random() - 0.5) * speed * 1.4,
      );
      slot.mesh.lookAt(pos.add(slot.vel));
      slot.age = 0;
      slot.life = 0.25 + Math.random() * 0.2;
      slot.startScale = 1;
      slot.endScale = 0.15;
      slot.mesh.scaling.setAll(1);
      slot.mesh.isVisible = true;
      slot.active = true;
    }
  }

  public spawnFire(pos: Vector3, vel: Vector3, startScale = 0.55, endScale = 1.9, life = 0.45, gravity = 2.6) {
    const slot = this.firePuffs[this.fireCursor];
    this.fireCursor = (this.fireCursor + 1) % this.firePuffs.length;
    slot.mesh.position.copyFrom(pos);
    slot.vel.copyFrom(vel);
    slot.age = 0;
    slot.life = life;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.gravity = gravity;
    slot.mesh.scaling.setAll(startScale);
    slot.mesh.isVisible = true;
    slot.active = true;
  }

  public spawnSmoke(pos: Vector3, vel: Vector3, startScale = 0.45, endScale = 2.0, life = 0.85) {
    const slot = this.smokePuffs[this.smokeCursor];
    this.smokeCursor = (this.smokeCursor + 1) % this.smokePuffs.length;
    slot.mesh.position.copyFrom(pos);
    slot.vel.copyFrom(vel);
    slot.age = 0;
    slot.life = life;
    slot.startScale = startScale;
    slot.endScale = endScale;
    slot.gravity = 1.6;
    slot.mesh.scaling.setAll(startScale);
    slot.mesh.isVisible = true;
    slot.active = true;
  }

  public spawnMissile(start: Vector3, dir: Vector3, speed = 36) {
    const m = this.missiles[this.missileCursor];
    this.missileCursor = (this.missileCursor + 1) % this.missiles.length;
    m.pos.copyFrom(start);
    m.vel.copyFrom(dir).normalize().scaleInPlace(speed);
    m.mesh.position.copyFrom(start);
    m.mesh.rotation.x = Math.PI / 2;
    m.mesh.rotation.y = Math.atan2(dir.x, dir.z);
    m.age = 0;
    m.life = 3.2;
    m.smokeTimer = 0;
    m.mesh.isVisible = true;
    m.active = true;
    return m;
  }

  public spawnShell(start: Vector3, dir: Vector3, speed = 48) {
    const s = this.shells[this.shellCursor];
    this.shellCursor = (this.shellCursor + 1) % this.shells.length;
    s.pos.copyFrom(start);
    s.vel.copyFrom(dir).normalize().scaleInPlace(speed);
    s.mesh.position.copyFrom(start);
    s.age = 0;
    s.life = 2.4;
    s.mesh.scaling.setAll(1.1);
    s.mesh.isVisible = true;
    s.active = true;
    return s;
  }

  public spawnNapalmCanister(start: Vector3, vel: Vector3) {
    const c = this.napalmCanisters[this.napalmCursor];
    this.napalmCursor = (this.napalmCursor + 1) % this.napalmCanisters.length;
    c.pos.copyFrom(start);
    c.vel.copyFrom(vel);
    c.mesh.position.copyFrom(start);
    c.mesh.rotation.set(0.4, 0, 0.2);
    c.age = 0;
    c.life = 3.2;
    c.trailTimer = 0;
    c.mesh.isVisible = true;
    c.active = true;
    return c;
  }

  public spawnNapalmSplash(pos: Vector3) {
    const impact = new Vector3(pos.x, 0.14, pos.z);
    // Fiery splash spreading radially across the ground where the canister landed
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
      const spd = 4.2 + Math.random() * 4.5;
      this.spawnFire(
        new Vector3(impact.x + Math.cos(a) * 0.35, 0.28, impact.z + Math.sin(a) * 0.35),
        new Vector3(Math.cos(a) * spd, 2.2 + Math.random() * 3.0, Math.sin(a) * spd),
        0.52,
        1.55,
        0.48 + Math.random() * 0.18,
        -5.5,
      );
    }
    this.spawnSparks(new Vector3(impact.x, 0.35, impact.z), 8, 12);
    for (let i = 0; i < 3; i++) {
      this.spawnSmoke(
        new Vector3(impact.x + (Math.random() - 0.5) * 1.4, 0.4, impact.z + (Math.random() - 0.5) * 1.4),
        new Vector3((Math.random() - 0.5) * 2.2, 2.4 + Math.random() * 2.0, (Math.random() - 0.5) * 2.2),
        0.7,
        2.3,
        0.95,
      );
    }
    this.spawnNapalmPatch(impact);
  }

  public spawnNapalmPatch(pos: Vector3) {
    const p = this.napalmPatches[this.patchCursor];
    this.patchCursor = (this.patchCursor + 1) % this.napalmPatches.length;
    p.pos.set(pos.x, 0.045 + (this.patchCursor % 4) * 0.006, pos.z);
    p.mesh.position.copyFrom(p.pos);
    p.mesh.scaling.setAll(0.28);
    p.age = 0;
    p.life = 5.0;
    p.burnTick = 0;
    p.smokeTick = 0.2;
    p.mesh.isVisible = true;
    p.active = true;
  }

  public spawnExplosion(pos: Vector3, scale = 1) {
    this.spawnSparks(pos, Math.min(12, Math.round(7 * scale)), 14 * scale);
    const fireCount = Math.min(8, Math.round(5 * scale));
    for (let i = 0; i < fireCount; i++) {
      this.spawnFire(
        new Vector3(
          pos.x + (Math.random() - 0.5) * scale,
          Math.max(0.25, pos.y + (Math.random() - 0.2) * 0.6),
          pos.z + (Math.random() - 0.5) * scale,
        ),
        new Vector3((Math.random() - 0.5) * 6 * scale, 2 + Math.random() * 5 * scale, (Math.random() - 0.5) * 6 * scale),
        0.6 * scale,
        2.3 * scale,
        0.48 + Math.random() * 0.22,
        2.2,
      );
    }
    const smokeCount = Math.min(6, Math.round(4 * scale));
    for (let i = 0; i < smokeCount; i++) {
      this.spawnSmoke(
        new Vector3(
          pos.x + (Math.random() - 0.5) * scale * 1.1,
          Math.max(0.35, pos.y + 0.35),
          pos.z + (Math.random() - 0.5) * scale * 1.1,
        ),
        new Vector3((Math.random() - 0.5) * 3.5, 2.4 + Math.random() * 3.5, (Math.random() - 0.5) * 3.5),
        0.75 * scale,
        2.8 * scale,
        0.95 + Math.random() * 0.35,
      );
    }
  }

  public update(dt: number, onPatchFlame?: (pos: Vector3, radius: number) => void) {
    if (this.muzzleLife > 0) {
      this.muzzleLife -= dt;
      if (this.muzzleLife <= 0) {
        this.muzzleMesh.isVisible = false;
      } else {
        const s = 0.75 + (this.muzzleLife / Math.max(0.01, this.muzzleMaxLife)) * 0.6;
        this.muzzleMesh.scaling.multiplyInPlace(new Vector3(0.95 + s * 0.05, 0.95 + s * 0.05, 0.95 + s * 0.05));
      }
    }

    if (this.gatlingMuzzleLife > 0) {
      this.gatlingMuzzleLife -= dt;
      if (this.gatlingMuzzleLife <= 0) {
        this.gatlingMuzzleMesh.isVisible = false;
      }
    }

    const updateSlots = (slots: ParticleSlot[]) => {
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (!s.active) continue;
        s.age += dt;
        if (s.age >= s.life) {
          s.active = false;
          s.mesh.isVisible = false;
          continue;
        }
        const t = s.age / s.life;
        s.vel.y += s.gravity * dt;
        s.mesh.position.addInPlace(s.vel.scale(dt));
        if (s.mesh.position.y < 0.08 && s.gravity < 0) {
          s.mesh.position.y = 0.08;
          s.vel.y *= -0.35;
        }
        const sc = s.startScale + (s.endScale - s.startScale) * t;
        s.mesh.scaling.setAll(sc);
      }
    };

    updateSlots(this.tracers);
    updateSlots(this.gatlingBolts);
    updateSlots(this.sparks);
    updateSlots(this.firePuffs);
    updateSlots(this.smokePuffs);

    // Update temporary burning napalm ground zones (expand on splash, burn ~5s, then fade out)
    for (let i = 0; i < this.napalmPatches.length; i++) {
      const p = this.napalmPatches[i];
      if (!p.active) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        p.mesh.isVisible = false;
        continue;
      }
      const scaleFactor =
        p.age < 0.26
          ? 0.28 + (p.age / 0.26) * 0.72
          : p.age > p.life - 1.15
            ? Math.max(0.05, (p.life - p.age) / 1.15)
            : 0.96 + Math.sin(p.age * 11 + i) * 0.04;
      p.mesh.scaling.setAll(scaleFactor);

      const isDying = p.age > p.life - 0.9;
      p.burnTick -= dt;
      if (p.burnTick <= 0) {
        p.burnTick = isDying ? 0.28 : 0.14;
        const spread = p.radius * 0.85 * scaleFactor;
        const ang = Math.random() * Math.PI * 2;
        const dist = Math.sqrt(Math.random()) * spread;
        this.spawnFire(
          new Vector3(p.pos.x + Math.cos(ang) * dist, 0.18, p.pos.z + Math.sin(ang) * dist),
          new Vector3((Math.random() - 0.5) * 0.7, 2.5 + Math.random() * 1.9, (Math.random() - 0.5) * 0.7),
          isDying ? 0.28 : 0.44,
          isDying ? 0.85 : 1.35,
          0.38,
          1.9,
        );
        if (onPatchFlame) {
          onPatchFlame(p.pos, p.radius * scaleFactor);
        }
      }

      p.smokeTick -= dt;
      if (p.smokeTick <= 0) {
        p.smokeTick = 0.55;
        this.spawnSmoke(
          new Vector3(p.pos.x + (Math.random() - 0.5) * 2.2, 0.45, p.pos.z + (Math.random() - 0.5) * 2.2),
          new Vector3((Math.random() - 0.5) * 0.8, 2.2 + Math.random() * 1.3, (Math.random() - 0.5) * 0.8),
          0.45,
          1.75,
          0.85,
        );
      }
    }
  }

  public dispose() {
    for (const d of this.disposables) {
      d.dispose();
    }
  }
}
