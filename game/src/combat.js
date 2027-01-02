// Combat: pooled projectiles, explosions, napalm burn zones, particle bursts.
// Everything is pooled and capped per the locked performance guardrails.
import { Vector3, Quaternion } from '@babylonjs/core/Maths/math.vector';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { ParticleSystem } from '@babylonjs/core/Particles/particleSystem';
import '@babylonjs/core/Particles/particleSystemComponent';
import { surfaceYAt, pointBlocked } from './world.js';
import { createPickup as createMinePickup } from '../lib/pickups/mine.js';

const MAX_PROJECTILES = 72;
const MAX_ZONES = 6;
// ROUND 19 — deployed mines. Blast follows the engine's standard
// secondary convention (the standard missile: damage 170, blast 6.5).
// Trigger is ENEMY-ONLY: the owner can drive over his own mines
// forever without setting one off (the blast itself can still hurt
// him if an enemy triggers it while he is close). A 1.0 s arm delay
// after the drop protects the dropper, who starts right on top of it.
const MINE_DAMAGE = 170;
const MINE_BLAST_RADIUS = 6.5;
const MINE_TRIGGER_DIST = 3.5;
const MINE_ARM_S = 1.0;
const MAX_MINES_PER_VEHICLE = 4;

function makeSpriteTexture(scene) {
  const tex = new DynamicTexture('sv-sprite', { width: 64, height: 64 }, scene, false);
  const ctx = tex.getContext();
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.7)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  tex.update();
  tex.hasAlpha = true;
  return tex;
}

export class Combat {
  constructor(scene) {
    this.scene = scene;
    this.sprite = makeSpriteTexture(scene);
    this.projectiles = [];
    this.zones = [];
    this.bursts = [];
    this.flashes = [];
    this.deathFx = [];
    this.mines = []; // round 19 deployed-mine pool (built lazily)
    this.wreckDebris = []; // persistent debris left where a vehicle exploded
    this.quality = 0; // 0 high, 1 med, 2 low
    this._buildPools();
  }

  _mat(color, emissive) {
    const m = new StandardMaterial('sv-mat', this.scene);
    m.diffuseColor = color;
    m.emissiveColor = emissive || color;
    m.specularColor = Color3.Black();
    return m;
  }

  _buildPools() {
    const s = this.scene;
    const kinds = {
      mg: () => { const m = CreateBox('p-mg', { width: 0.14, height: 0.14, depth: 1.7 }, s); m.material = this._mat(new Color3(1, 0.85, 0.3)); return m; },
      // SWAP (Model 2 v2): Gatling bolt — visibly bigger than an MG round
      // (0.22 x 0.22 x 3.5, the Studio app's bolt size) with a hot
      // REDDISH-ORANGE tracer: emissive core #FF7A1A over a #FF2A00 body.
      // Direct-hit damage like 'mg' (see the impact branch in update).
      gatling: () => { const m = CreateBox('p-gt', { width: 0.22, height: 0.22, depth: 3.5 }, s); m.material = this._mat(new Color3(1, 0.165, 0), new Color3(1, 0.478, 0.102)); return m; },
      // ROUND 19 projectile looks, matched to Aaron's in-flight
      // references (cheap pooled boxes/cones, combat.js style):
      // standard = silver body, red tip, orange flame core at the tail.
      missile: () => {
        const m = CreateBox('p-ms', { width: 0.4, height: 0.4, depth: 1.9 }, s);
        m.material = this._mat(new Color3(0.72, 0.75, 0.8), new Color3(0.1, 0.1, 0.11));
        const tip = CreateCylinder('p-ms-tip', { diameterTop: 0.02, diameterBottom: 0.4, height: 0.55, tessellation: 10 }, s);
        tip.material = this._mat(new Color3(0.85, 0.08, 0.05), new Color3(0.35, 0.02, 0.01));
        tip.rotation.x = Math.PI / 2;
        tip.position.z = 1.2;
        tip.parent = m;
        const core = CreateBox('p-ms-core', { width: 0.2, height: 0.2, depth: 0.5 }, s);
        core.material = this._mat(new Color3(1, 0.45, 0.05), new Color3(1, 0.5, 0.05));
        core.position.z = -1.1;
        core.parent = m;
        return m;
      },
      // power = same family but VISIBLY larger, orange-red tip, blue
      // accent band + blue core (the blue-stream reference).
      power: () => {
        const m = CreateBox('p-pw', { width: 0.6, height: 0.6, depth: 2.7 }, s);
        m.material = this._mat(new Color3(0.72, 0.75, 0.8), new Color3(0.1, 0.1, 0.11));
        const tip = CreateCylinder('p-pw-tip', { diameterTop: 0.02, diameterBottom: 0.6, height: 0.8, tessellation: 10 }, s);
        tip.material = this._mat(new Color3(0.9, 0.25, 0.05), new Color3(0.4, 0.08, 0.01));
        tip.rotation.x = Math.PI / 2;
        tip.position.z = 1.72;
        tip.parent = m;
        const band = CreateBox('p-pw-band', { width: 0.64, height: 0.64, depth: 0.34 }, s);
        band.material = this._mat(new Color3(0.1, 0.35, 0.9), new Color3(0.15, 0.5, 1));
        band.position.z = -0.95;
        band.parent = m;
        const core = CreateBox('p-pw-core', { width: 0.3, height: 0.3, depth: 0.6 }, s);
        core.material = this._mat(new Color3(0.3, 0.65, 1), new Color3(0.2, 0.6, 1));
        core.position.z = -1.55;
        core.parent = m;
        return m;
      },
      // homing = dark body, purple tip, purple glow at the tail (the
      // purple in-flight reference). Steering lives in update().
      homing: () => {
        const m = CreateBox('p-hm', { width: 0.36, height: 0.36, depth: 1.9 }, s);
        m.material = this._mat(new Color3(0.13, 0.09, 0.22), new Color3(0.16, 0.05, 0.3));
        const tip = CreateCylinder('p-hm-tip', { diameterTop: 0.02, diameterBottom: 0.36, height: 0.5, tessellation: 10 }, s);
        tip.material = this._mat(new Color3(0.55, 0.2, 0.95), new Color3(0.45, 0.15, 0.9));
        tip.rotation.x = Math.PI / 2;
        tip.position.z = 1.18;
        tip.parent = m;
        const glow = CreateSphere('p-hm-glow', { diameter: 0.95 }, s);
        const gm = this._mat(new Color3(0.62, 0.3, 1), new Color3(0.62, 0.3, 1));
        gm.alpha = 0.38;
        gm.disableLighting = true;
        glow.material = gm;
        glow.position.z = -1.15;
        glow.parent = m;
        return m;
      },
      shell: () => { const m = CreateSphere('p-sh', { diameter: 0.85 }, s); m.material = this._mat(new Color3(0.25, 0.22, 0.2), new Color3(0.4, 0.1, 0.02)); return m; },
      napalm: () => { const m = CreateSphere('p-np', { diameter: 0.8 }, s); m.material = this._mat(new Color3(1, 0.45, 0.08), new Color3(0.9, 0.3, 0.02)); return m; },
    };
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      const p = { mesh: null, vel: new Vector3(), active: false, kind: 'mg', owner: null, damage: 0, blast: 0, gravity: 0, age: 0, homing: null, speed: 0 };
      p.spawnMesh = (kind) => {
        if (p.mesh) p.mesh.dispose();
        p.mesh = kinds[kind]();
        p.mesh.isVisible = false;
      };
      p.spawnMesh('mg');
      this.projectiles.push(p);
    }
    // Explosion flashes (expanding fading spheres)
    for (let i = 0; i < 4; i++) {
      const m = CreateSphere('flash', { diameter: 1 }, s);
      const mat = new StandardMaterial('flash-mat', s);
      mat.emissiveColor = new Color3(1, 0.6, 0.15);
      mat.diffuseColor = Color3.Black();
      mat.alpha = 0.85;
      mat.disableLighting = true;
      m.material = mat;
      m.isVisible = false;
      this.flashes.push({ mesh: m, t: 0, dur: 0.28, maxR: 6 });
    }
    // Burn zones
    for (let i = 0; i < MAX_ZONES; i++) {
      const disc = CreateDisc('zone', { radius: 5.5, tessellation: 24 }, s);
      const mat = new StandardMaterial('zone-mat', s);
      mat.emissiveColor = new Color3(0.95, 0.35, 0.03);
      mat.diffuseColor = new Color3(0.3, 0.05, 0);
      mat.alpha = 0.55;
      mat.disableLighting = true;
      disc.material = mat;
      disc.rotation.x = Math.PI / 2;
      disc.isVisible = false;
      const ps = new ParticleSystem('zone-fire', 90, s);
      ps.particleTexture = this.sprite;
      ps.emitter = disc;
      ps.minEmitBox = new Vector3(-4.4, 0, -4.4);
      ps.maxEmitBox = new Vector3(4.4, 0, 4.4);
      ps.color1 = new Color4(1, 0.55, 0.1, 1);
      ps.color2 = new Color4(1, 0.25, 0.02, 0.8);
      ps.colorDead = new Color4(0.4, 0.05, 0, 0);
      ps.minSize = 0.7; ps.maxSize = 1.9;
      ps.minLifeTime = 0.35; ps.maxLifeTime = 0.8;
      ps.emitRate = 55;
      ps.direction1 = new Vector3(-0.4, 2.2, -0.4);
      ps.direction2 = new Vector3(0.4, 3.6, 0.4);
      ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
      this.zones.push({ mesh: disc, ps, active: false, t: 0, owner: null, pos: new Vector3() });
    }
    // Round 13: DEATH explosion pool. A killed vehicle must explode big
    // and be GONE (vehicle.js destroy()). Two slots, each with three
    // PRE-CREATED particle systems — fireball, debris/sparks, smoke —
    // replayed via stop+reset+start with manualEmitCount, so a death
    // never allocates a new system. Capacities are hard caps (locked
    // guardrail: pooled, capped particles, no unbounded creation).
    // Two slots because the kill blast (explode 7/50) can chain-kill
    // the attacker at point blank — both vehicles can die ~together.
    for (let i = 0; i < 2; i++) {
      const mk = (name, capacity) => {
        const ps = new ParticleSystem(name, capacity, s);
        ps.particleTexture = this.sprite;
        ps.emitter = new Vector3(0, -100, 0); // parked inert until played
        ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
        return ps;
      };
      const fire = mk('death-fire', 380);
      fire.minEmitBox = new Vector3(-0.8, -0.4, -0.8);
      fire.maxEmitBox = new Vector3(0.8, 0.8, 0.8);
      fire.color1 = new Color4(1, 0.88, 0.5, 1);
      fire.color2 = new Color4(1, 0.5, 0.1, 1);
      fire.colorDead = new Color4(0.45, 0.06, 0, 0);
      fire.minSize = 2.0; fire.maxSize = 4.8;
      fire.minLifeTime = 0.35; fire.maxLifeTime = 0.9;
      fire.direction1 = new Vector3(-1, -0.15, -1);
      fire.direction2 = new Vector3(1, 1, 1);
      fire.minEmitPower = 3; fire.maxEmitPower = 10;
      fire.gravity = new Vector3(0, -2.5, 0);
      const debris = mk('death-debris', 280);
      debris.minEmitBox = new Vector3(-0.5, 0, -0.5);
      debris.maxEmitBox = new Vector3(0.5, 0.8, 0.5);
      debris.color1 = new Color4(1, 0.92, 0.55, 1);
      debris.color2 = new Color4(1, 0.62, 0.16, 1);
      debris.colorDead = new Color4(0.3, 0.1, 0, 0);
      debris.minSize = 0.12; debris.maxSize = 0.38;
      debris.minLifeTime = 0.5; debris.maxLifeTime = 1.5;
      debris.direction1 = new Vector3(-1, 0.15, -1);
      debris.direction2 = new Vector3(1, 1.5, 1);
      debris.minEmitPower = 8; debris.maxEmitPower = 23;
      debris.gravity = new Vector3(0, -24, 0);
      const smoke = mk('death-smoke', 180);
      smoke.minEmitBox = new Vector3(-1.1, 0, -1.1);
      smoke.maxEmitBox = new Vector3(1.1, 1, 1.1);
      smoke.color1 = new Color4(0.17, 0.17, 0.17, 0.55);
      smoke.color2 = new Color4(0.1, 0.1, 0.1, 0.45);
      smoke.colorDead = new Color4(0.07, 0.07, 0.07, 0);
      smoke.minSize = 1.9; smoke.maxSize = 4.4;
      smoke.minLifeTime = 1.4; smoke.maxLifeTime = 2.8;
      smoke.direction1 = new Vector3(-0.35, 1, -0.35);
      smoke.direction2 = new Vector3(0.35, 1.9, 0.35);
      smoke.minEmitPower = 1.5; smoke.maxEmitPower = 4;
      smoke.gravity = new Vector3(0, 1.6, 0);
      this.deathFx.push({ fire, debris, smoke, t: 0 });
    }
  }

  _burst(pos, big) {
    const s = this.scene;
    const count = Math.round((big ? 46 : 20) * [1, 0.6, 0.35][this.quality]);
    const ps = new ParticleSystem('burst', Math.max(8, count), s);
    ps.particleTexture = this.sprite;
    ps.emitter = pos.clone();
    ps.minEmitBox = new Vector3(-0.3, -0.3, -0.3);
    ps.maxEmitBox = new Vector3(0.3, 0.3, 0.3);
    ps.color1 = new Color4(1, 0.7, 0.2, 1);
    ps.color2 = new Color4(1, 0.4, 0.05, 1);
    ps.colorDead = new Color4(0.2, 0.05, 0, 0);
    ps.minSize = big ? 0.5 : 0.25;
    ps.maxSize = big ? 1.3 : 0.6;
    ps.minLifeTime = 0.25; ps.maxLifeTime = big ? 0.9 : 0.5;
    ps.manualEmitCount = Math.max(8, count);
    const sp = big ? 15 : 9;
    ps.direction1 = new Vector3(-sp, 2, -sp);
    ps.direction2 = new Vector3(sp, sp, sp);
    ps.minEmitPower = 2; ps.maxEmitPower = big ? 11 : 7;
    ps.gravity = new Vector3(0, -14, 0);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.start();
    this.bursts.push({ ps, t: 1.0 });
  }

  _flash(pos, radius) {
    const f = this.flashes.find((x) => x.t <= 0);
    if (!f) return;
    f.t = f.dur;
    f.maxR = radius;
    f.mesh.position.copyFrom(pos);
    f.mesh.isVisible = true;
  }

  fire(kind, owner, from, dir, opts) {
    const p = this.projectiles.find((x) => !x.active);
    if (!p) return false;
    p.spawnMesh(kind);
    p.kind = kind;
    p.owner = owner;
    p.damage = opts.damage;
    p.blast = opts.blast || 0;
    p.gravity = opts.gravity || 0;
    // Round 19: homing guidance state ({ target, turnRate } or null).
    p.homing = opts.homing || null;
    p.speed = opts.speed;
    p.age = 0;
    p.vel.copyFrom(dir).scaleInPlace(opts.speed);
    p.mesh.position.copyFrom(from);
    p.mesh.isVisible = true;
    // Orient the projectile along its velocity (+Z forward convention).
    p.mesh.rotation.set(0, Math.atan2(p.vel.x, p.vel.z), 0);
    if (kind === 'shell' || kind === 'napalm') p.mesh.rotation.x = -Math.atan2(p.vel.y, Math.hypot(p.vel.x, p.vel.z));
    p.active = true;
    return true;
  }

  /**
   * Round 19 homing guidance: rotate the velocity direction toward
   * the target's centre, capped at the projectile's turn rate
   * (rad/s), speed held constant. The missile launches straight (the
   * forward-fire rule) and only starts curving once airborne. If the
   * target dies mid-flight the missile just flies straight on.
   */
  _steerHoming(p, dt) {
    const t = p.homing.target;
    if (!t || !t.alive) { p.homing = null; return; }
    const pos = p.mesh.position;
    const desired = this._hDesired || (this._hDesired = new Vector3());
    const cur = this._hCur || (this._hCur = new Vector3());
    const axis = this._hAxis || (this._hAxis = new Vector3());
    desired.set(t.pos.x - pos.x, (t.pos.y + 1.1) - pos.y, t.pos.z - pos.z);
    if (desired.lengthSquared() < 0.01) return;
    desired.normalize();
    cur.copyFrom(p.vel).normalize();
    const dot = Math.max(-1, Math.min(1, Vector3.Dot(cur, desired)));
    const angle = Math.acos(dot);
    if (angle < 1e-4) return;
    Vector3.CrossToRef(cur, desired, axis);
    if (axis.lengthSquared() < 1e-8) return; // exactly opposite: keep straight
    axis.normalize();
    const q = Quaternion.RotationAxis(axis, Math.min(angle, p.homing.turnRate * dt));
    cur.rotateByQuaternionToRef(q, cur);
    p.vel.copyFrom(cur).scaleInPlace(p.speed);
  }

  /** Ballistic lob that lands near targetPos: fixed 58° launch, solved speed. */
  lobTo(kind, owner, from, targetPos, damage, blast) {
    const dx = targetPos.x - from.x;
    const dz = targetPos.z - from.z;
    const dist = Math.max(6, Math.hypot(dx, dz));
    const dy = targetPos.y - from.y;
    const ang = (58 * Math.PI) / 180;
    const g = 30;
    const cos = Math.cos(ang);
    const denom = 2 * cos * cos * (dist * Math.tan(ang) - dy);
    const speed = denom > 0.5 ? Math.sqrt((g * dist * dist) / denom) : 22;
    const dir = new Vector3(dx / dist, 0, dz / dist).scaleInPlace(cos);
    dir.y = Math.sin(ang);
    return this.fire(kind, owner, from, dir, { speed, gravity: g, damage, blast: blast || 0 });
  }

  explode(pos, radius, damage, owner) {
    this._burst(pos, true);
    this._flash(pos, radius * 1.5);
    for (const v of this.vehicles || []) {
      if (!v.alive) continue;
      const dx = v.pos.x - pos.x;
      const dz = v.pos.z - pos.z;
      const dy = (v.pos.y + 1.1) - pos.y;
      const d = Math.sqrt(dx * dx + dz * dz + dy * dy * 0.5);
      const reach = radius + v.radius;
      if (d < reach) {
        const dmg = damage * (1 - (d / reach) * 0.65);
        v.takeDamage(dmg, pos, owner);
      }
    }
  }

  /**
   * Round 13: the DEATH explosion — the big one, fired at the moment a
   * vehicle dies (vehicle.js takeDamage). Purely visual; the kill's
   * area damage stays in explode() (radius 7, damage 50, unchanged).
   * Replays a pooled slot: fireball + debris burst + rising smoke,
   * plus an extra-large flash from the pooled flash set.
   */
  deathExplosion(pos, heading = 0) {
    let slot = this.deathFx.find((x) => x.t <= 0);
    if (!slot) slot = this.deathFx.reduce((a, b) => (a.t <= b.t ? a : b));
    const q = [1, 0.6, 0.35][this.quality];
    const play = (ps, count) => {
      ps.stop();
      ps.reset();
      ps.emitter = pos.clone();
      ps.manualEmitCount = Math.max(8, Math.round(count * q));
      ps.start();
    };
    play(slot.fire, 330);
    play(slot.debris, 230);
    play(slot.smoke, 150);
    slot.t = 3.4;
    this._flash(pos, 18);
    this._spawnWreckDebris(pos, heading);
  }

  /**
   * Aaron, Jan 2 2027 (correction): when a vehicle explodes there
   * must be vehicle debris LEFTOVER — the body still vanishes in the
   * blast (round 13), but a burnt wreck slab, wheels, panels and
   * shards stay scattered where it died until the next restart.
   * Pooled meshes, shown/hidden, never created per death.
   */
  _buildWreckDebris() {
    const mats = [
      this._mat(new Color3(0.09, 0.09, 0.10)), // charred
      this._mat(new Color3(0.35, 0.20, 0.12)), // burnt rust
      this._mat(new Color3(0.23, 0.25, 0.28)), // scorched metal
      this._mat(new Color3(0.05, 0.05, 0.06)), // tyre
    ];
    const add = (mesh, mat) => {
      mesh.material = mat;
      mesh.receiveShadows = true;
      mesh.setEnabled(false);
      const chunk = { mesh, vel: new Vector3(), spin: new Vector3(),
        rest: new Vector3(), restRot: new Vector3(), flying: false, bounces: 0 };
      this.wreckDebris.push(chunk);
      return chunk;
    };
    // Burnt hull slab + cabin chunk (the recognisable wreck core)
    add(CreateBox('wreckHull', { width: 2.0, height: 0.55, depth: 4.0 }, this.scene), mats[0]);
    add(CreateBox('wreckCabin', { width: 1.7, height: 0.6, depth: 1.9 }, this.scene), mats[2]);
    add(CreateBox('wreckPanel', { width: 1.6, height: 0.12, depth: 2.2 }, this.scene), mats[1]);
    add(CreateBox('wreckPanel', { width: 1.2, height: 0.12, depth: 1.6 }, this.scene), mats[0]);
    // Wheels
    for (let i = 0; i < 4; i++) {
      add(CreateCylinder('wreckWheel', { diameter: 0.95, height: 0.45, tessellation: 14 }, this.scene), mats[3]);
    }
    // Shards and chunks
    for (let i = 0; i < 26; i++) {
      const w = 0.25 + Math.random() * 0.85;
      add(CreateBox('wreckShard', { width: w, height: 0.14 + Math.random() * 0.4, depth: w * (0.6 + Math.random()) }, this.scene),
        mats[i % 3]);
    }
    // Scorched divot: dark blast scar left in the ground.
    const scorchMat = new StandardMaterial('scorch-mat', this.scene);
    scorchMat.diffuseColor = new Color3(0.04, 0.035, 0.03);
    scorchMat.alpha = 0.82;
    scorchMat.disableLighting = true;
    this.scorch = CreateDisc('scorchDivot', { radius: 4.4, tessellation: 28 }, this.scene);
    this.scorch.material = scorchMat;
    this.scorch.rotation.x = Math.PI / 2;
    this.scorch.setEnabled(false);
    const scorchCoreMat = new StandardMaterial('scorch-core-mat', this.scene);
    scorchCoreMat.diffuseColor = new Color3(0.01, 0.01, 0.01);
    scorchCoreMat.alpha = 0.92;
    scorchCoreMat.disableLighting = true;
    this.scorchCore = CreateDisc('scorchCore', { radius: 2.5, tessellation: 24 }, this.scene);
    this.scorchCore.material = scorchCoreMat;
    this.scorchCore.rotation.x = Math.PI / 2;
    this.scorchCore.setEnabled(false);
    // Smoking, flaming leftover: animated flame tongues + rising
    // smoke puffs over the wreck core until restart (Aaron, Jan 2
    // 2027). Meshes driven by updateWreckDebris, not particle
    // systems: the PS version did not visibly render while the game
    // was stopped (visual test), meshes animate in both states.
    this.wreckFlames = [];
    const flameCols = [new Color3(1, 0.45, 0.05), new Color3(1, 0.65, 0.12), new Color3(1, 0.85, 0.3)];
    for (let i = 0; i < 8; i++) {
      const mat = new StandardMaterial('wreck-flame-mat', this.scene);
      mat.emissiveColor = flameCols[i % 3];
      mat.diffuseColor = Color3.Black();
      mat.alpha = 0.82;
      mat.disableLighting = true;
      const m = CreateSphere('wreckFlame', { diameter: 1, segments: 10 }, this.scene);
      m.material = mat;
      m.setEnabled(false);
      this.wreckFlames.push({ mesh: m, phase: i * 1.37, ox: 0, oz: 0 });
    }
    this.wreckSmokePuffs = [];
    for (let i = 0; i < 9; i++) {
      const mat = new StandardMaterial('wreck-smoke-mat', this.scene);
      mat.diffuseColor = new Color3(0.12, 0.12, 0.12);
      mat.alpha = 0.4;
      mat.disableLighting = true;
      const m = CreateSphere('wreckSmoke', { diameter: 1, segments: 10 }, this.scene);
      m.material = mat;
      m.setEnabled(false);
      this.wreckSmokePuffs.push({ mesh: m, phase: i / 9, ox: 0, oz: 0 });
    }
    this.wreckBurning = false;
    this.wreckBurnT = 0;
    this.wreckBurnPos = new Vector3();
  }

  /**
   * Destruction sequence (Aaron, Jan 2 2027): big fireball + smoke
   * (deathExplosion particles), debris FLYING out from the blast,
   * then a smoking, flaming wreck in a scorched divot left over.
   * Chunks launch from the death spot on ballistic arcs to their
   * rest positions, tumble, bounce once or twice, and settle.
   */
  _spawnWreckDebris(pos, heading) {
    if (!this.wreckDebris.length) this._buildWreckDebris();
    const GRAV = 22;
    const groundY = (x, z) => surfaceYAt(x, z, pos.y + 2);
    const launch = (chunk, tx, tz, lift, rx, ry, rz, flightT) => {
      const restY = groundY(tx, tz) + lift;
      chunk.mesh.position.set(pos.x, pos.y + 0.4, pos.z);
      chunk.mesh.rotation.set(Math.random() * 0.6, heading, Math.random() * 0.6);
      chunk.mesh.setEnabled(true);
      chunk.rest.set(tx, restY, tz);
      chunk.restRot.set(rx, ry, rz);
      chunk.vel.set(
        (tx - pos.x) / flightT,
        (restY - (pos.y + 0.4)) / flightT + 0.5 * GRAV * flightT,
        (tz - pos.z) / flightT);
      chunk.spin.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 9);
      chunk.flying = true;
      chunk.bounces = 0;
    };
    const hide = (chunk) => { chunk.flying = false; chunk.mesh.setEnabled(false); };
    const [hull, cabin, panel1, panel2, ...rest] = this.wreckDebris;
    launch(hull, pos.x, pos.z, 0.3, 0.10, heading + 0.25, 0.16, 0.65);
    launch(cabin, pos.x + Math.sin(heading + 2.4) * 2.6, pos.z + Math.cos(heading + 2.4) * 2.6, 0.32, -0.2, heading + 1.1, 0.35, 0.9);
    launch(panel1, pos.x + Math.sin(heading - 1.2) * 3.4, pos.z + Math.cos(heading - 1.2) * 3.4, 0.10, 0.15, heading - 0.7, -0.1, 1.0);
    launch(panel2, pos.x + Math.sin(heading + 0.6) * 4.6, pos.z + Math.cos(heading + 0.6) * 4.6, 0.10, -0.12, heading + 1.9, 0.2, 1.05);
    const wheels = rest.slice(0, 4);
    const shards = rest.slice(4);
    wheels.forEach((wheel, i) => {
      const a = heading + i * 1.7 + Math.random() * 0.8;
      const r = 2.2 + Math.random() * 4.2;
      const x = pos.x + Math.sin(a) * r;
      const z = pos.z + Math.cos(a) * r;
      if (pointBlocked(x, z, groundY(x, z) + 0.5, 0.5)) { hide(wheel); return; }
      launch(wheel, x, z, 0.24, Math.PI / 2 + (Math.random() - 0.5) * 0.7, Math.random() * Math.PI, 0, 1.1 + Math.random() * 0.35);
    });
    const shardCount = [26, 18, 12][this.quality];
    shards.forEach((shard, i) => {
      if (i >= shardCount) { hide(shard); return; }
      const a = Math.random() * Math.PI * 2;
      const r = 0.8 + Math.random() * Math.random() * 7.5;
      const x = pos.x + Math.sin(a) * r;
      const z = pos.z + Math.cos(a) * r;
      if (pointBlocked(x, z, groundY(x, z) + 0.4, 0.4)) { hide(shard); return; }
      launch(shard, x, z, 0.16, (Math.random() - 0.5) * 0.9, Math.random() * Math.PI, (Math.random() - 0.5) * 0.9, 0.6 + Math.random() * 0.65);
    });
    // Scorched divot under the wreck.
    const gy = groundY(pos.x, pos.z);
    this.scorch.position.set(pos.x, gy + 0.04, pos.z);
    this.scorch.setEnabled(true);
    this.scorchCore.position.set(pos.x, gy + 0.07, pos.z);
    this.scorchCore.setEnabled(true);
    // Smoking, flaming leftover until restart.
    this.wreckBurning = true;
    this.wreckBurnT = 0;
    this.wreckBurnPos.set(pos.x, gy, pos.z);
    this.wreckFlames.forEach((f, i) => {
      const along = (i / (this.wreckFlames.length - 1) - 0.5) * 3.2;
      f.ox = Math.sin(heading) * along + (Math.random() - 0.5) * 0.9;
      f.oz = Math.cos(heading) * along + (Math.random() - 0.5) * 0.9;
      f.mesh.setEnabled(true);
    });
    this.wreckSmokePuffs.forEach((puff) => {
      puff.ox = (Math.random() - 0.5) * 1.6;
      puff.oz = (Math.random() - 0.5) * 1.6;
      puff.mesh.setEnabled(true);
    });
  }

  /** Explosion flash fade; visual only, safe while game is stopped.
   *  Without this in the winner-stop branch the death flash froze as
   *  a permanent orange disc over the wreck (visual test Jan 2). */
  updateFlashes(dt) {
    for (const f of this.flashes) {
      if (f.t <= 0) continue;
      f.t -= dt;
      const k = Math.max(0, f.t / f.dur);
      const r = f.maxR * (1 - k) + 0.5;
      f.mesh.scaling.set(r, r, r);
      f.mesh.material.alpha = 0.85 * k;
      if (f.t <= 0) f.mesh.isVisible = false;
    }
  }

  /** Ballistic debris flight; visual only, safe while game is stopped. */
  updateWreckDebris(dt) {
    const GRAV = 22;
    if (this.wreckBurning) {
      this.wreckBurnT += dt;
      const t = this.wreckBurnT;
      const base = this.wreckBurnPos;
      for (const f of this.wreckFlames) {
        const flick = 0.85 + 0.38 * Math.sin(t * 11 + f.phase) + 0.14 * Math.sin(t * 23 + f.phase * 2);
        f.mesh.position.set(
          base.x + f.ox + Math.sin(t * 7 + f.phase) * 0.12,
          base.y + 0.85 * flick,
          base.z + f.oz + Math.cos(t * 6 + f.phase) * 0.12);
        f.mesh.scaling.set(0.62, 1.5 * flick, 0.62);
      }
      for (const puff of this.wreckSmokePuffs) {
        const cycle = (t / 3.6 + puff.phase) % 1;
        puff.mesh.position.set(
          base.x + puff.ox + cycle * 1.1,
          base.y + 1.1 + cycle * 5.2,
          base.z + puff.oz + cycle * 0.5);
        const sc = 1.1 + cycle * 2.6;
        puff.mesh.scaling.set(sc, sc * 0.82, sc);
        puff.mesh.material.alpha = 0.42 * (1 - cycle);
      }
    }
    for (const chunk of this.wreckDebris) {
      if (!chunk.flying) continue;
      const m = chunk.mesh;
      chunk.vel.y -= GRAV * dt;
      m.position.x += chunk.vel.x * dt;
      m.position.y += chunk.vel.y * dt;
      m.position.z += chunk.vel.z * dt;
      m.rotation.x += chunk.spin.x * dt;
      m.rotation.y += chunk.spin.y * dt;
      m.rotation.z += chunk.spin.z * dt;
      if (m.position.y <= chunk.rest.y && chunk.vel.y < 0) {
        m.position.y = chunk.rest.y;
        if (Math.abs(chunk.vel.y) > 7 && chunk.bounces < 2) {
          chunk.vel.y = Math.abs(chunk.vel.y) * 0.35;
          chunk.vel.x *= 0.45;
          chunk.vel.z *= 0.45;
          chunk.spin.scaleInPlace(0.5);
          chunk.bounces++;
        } else {
          m.position.x = chunk.rest.x;
          m.position.z = chunk.rest.z;
          m.rotation.copyFrom(chunk.restRot);
          chunk.flying = false;
        }
      }
    }
  }

  /**
   * Round 19: one pooled deployed-mine visual — the Studio bundle's
   * mine model with its halo ring REMOVED (hard rule: a deployed mine
   * has NO ring; only the mine PICKUP pulses). The handle's update()
   * is never called (no bob, no pulse): the body node is lowered so
   * the hull rests on the ground and the halo mesh is disposed.
   */
  _makeMineSlot() {
    const handle = createMinePickup(this.scene);
    const root = handle.root;
    const body = root.getChildTransformNodes(false).find((n) => n.name === 'pickup_mine_body');
    if (body) body.position.y = 0.24; // hull bottom (-0.22) rests on the surface
    const haloMesh = root.getChildMeshes(false).find((m) => m.name.endsWith('_halo'));
    if (haloMesh) haloMesh.dispose();
    root.setEnabled(false);
    const slot = { handle, root, active: false, owner: null, armT: 0, age: 0 };
    this.mines.push(slot);
    return slot;
  }

  /**
   * Drop a mine behind the vehicle at ground level. Cap
   * MAX_MINES_PER_VEHICLE active per owner — the owner's OLDEST mine
   * is removed when the cap is exceeded. Returns false only if no
   * slot can be provided (cannot happen with 2 vehicles x cap 4 = the
   * pool size of 8).
   */
  dropMine(owner) {
    const minePoolMax = MAX_MINES_PER_VEHICLE * 2;
    let mineCount = 0;
    let oldest = null;
    for (const m of this.mines) {
      if (m.active && m.owner === owner) {
        mineCount++;
        if (!oldest || m.age > oldest.age) oldest = m;
      }
    }
    let slot = this.mines.find((m) => !m.active);
    if (!slot && this.mines.length < minePoolMax) slot = this._makeMineSlot();
    if (!slot) slot = oldest; // recycle the owner's oldest
    if (!slot) return false;
    if (mineCount >= MAX_MINES_PER_VEHICLE && oldest && slot !== oldest) {
      oldest.active = false;
      oldest.root.setEnabled(false);
    }
    const back = owner.halfL + 1.4;
    const bx = owner.pos.x - Math.sin(owner.heading) * back;
    const bz = owner.pos.z - Math.cos(owner.heading) * back;
    const by = surfaceYAt(bx, bz, owner.pos.y + 2);
    slot.root.position.set(bx, by + 0.02, bz);
    slot.root.rotation.set(0, owner.heading, 0);
    slot.owner = owner;
    slot.armT = MINE_ARM_S;
    slot.age = 0;
    slot.active = true;
    slot.root.setEnabled(true);
    return true;
  }

  _updateMines(dt) {
    if (!this.mines.length) return;
    for (const m of this.mines) {
      if (!m.active) continue;
      m.age += dt;
      if (m.armT > 0) { m.armT -= dt; continue; }
      if (!this.vehicles) continue;
      for (const v of this.vehicles) {
        if (v === m.owner || !v.alive) continue; // enemy-only trigger
        const dx = v.pos.x - m.root.position.x;
        const dz = v.pos.z - m.root.position.z;
        if (dx * dx + dz * dz < MINE_TRIGGER_DIST * MINE_TRIGGER_DIST &&
            Math.abs(v.pos.y - m.root.position.y) < 3) {
          const pos = m.root.position.clone();
          pos.y += 0.3;
          m.active = false;
          m.root.setEnabled(false);
          this.explode(pos, MINE_BLAST_RADIUS, MINE_DAMAGE, m.owner);
          break;
        }
      }
    }
  }

  spawnBurnZone(pos, owner) {
    const z = this.zones.find((x) => !x.active) || this.zones[0];
    const y = surfaceYAt(pos.x, pos.z, pos.y + 2);
    z.pos.set(pos.x, y + 0.12, pos.z);
    z.mesh.position.copyFrom(z.pos);
    z.owner = owner;
    z.t = 6;
    z.active = true;
    z.mesh.isVisible = true;
    z.ps.start();
  }

  update(dt) {
    this.updateWreckDebris(dt);
    // Round 19: deployed mines (proximity, enemy-only trigger)
    this._updateMines(dt);
    // Projectiles
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.age += dt;
      if (p.homing) this._steerHoming(p, dt);
      if (p.gravity) p.vel.y -= p.gravity * dt;
      p.mesh.position.x += p.vel.x * dt;
      p.mesh.position.y += p.vel.y * dt;
      p.mesh.position.z += p.vel.z * dt;
      const pos = p.mesh.position;
      if (p.kind === 'missile' || p.kind === 'power' || p.kind === 'homing' || p.kind === 'mg' || p.kind === 'gatling') {
        p.mesh.rotation.y = Math.atan2(p.vel.x, p.vel.z);
      } else {
        p.mesh.rotation.x = -Math.atan2(p.vel.y, Math.hypot(p.vel.x, p.vel.z)) ;
        p.mesh.rotation.y = Math.atan2(p.vel.x, p.vel.z);
      }
      let impact = null;
      const gy = surfaceYAt(pos.x, pos.z, pos.y + 2);
      if (pos.y <= gy + 0.25) impact = 'ground';
      else if (pointBlocked(pos.x, pos.z, pos.y - 0.3, 0.6)) impact = 'wall';
      if (!impact && this.vehicles) {
        for (const v of this.vehicles) {
          if (!v.alive) continue;
          if (v === p.owner && p.age < 0.22) continue;
          const dx = pos.x - v.pos.x;
          const dz = pos.z - v.pos.z;
          const dy = pos.y - (v.pos.y + 1.15);
          if (dx * dx + dz * dz < (v.radius + 0.7) * (v.radius + 0.7) && Math.abs(dy) < 2.5) {
            impact = 'vehicle';
            p.hitVehicle = v;
            break;
          }
        }
      }
      if (p.age > 6) impact = impact || 'expired';
      if (impact) {
        p.active = false;
        p.mesh.isVisible = false;
        if (p.kind === 'mg' || p.kind === 'gatling') {
          if (impact === 'vehicle') p.hitVehicle.takeDamage(p.damage, p.owner ? p.owner.pos : pos, p.owner);
          else this._burst(pos, false);
        } else if (p.kind === 'napalm') {
          this.spawnBurnZone(pos, p.owner);
          this.explode(pos, 3.5, 18, p.owner);
        } else {
          this.explode(pos, p.blast, p.damage, p.owner);
        }
      }
    }
    // Burn zones
    for (const z of this.zones) {
      if (!z.active) continue;
      z.t -= dt;
      if (z.t <= 0) {
        z.active = false;
        z.mesh.isVisible = false;
        z.ps.stop();
        continue;
      }
      if (this.vehicles) {
        for (const v of this.vehicles) {
          if (!v.alive) continue;
          const dx = v.pos.x - z.pos.x;
          const dz = v.pos.z - z.pos.z;
          if (dx * dx + dz * dz < 5.5 * 5.5 && Math.abs(v.pos.y - z.pos.y) < 3) {
            v.takeDamage(45 * dt, z.pos, z.owner);
          }
        }
      }
    }
    // Bursts cleanup
    for (let i = this.bursts.length - 1; i >= 0; i--) {
      const b = this.bursts[i];
      b.t -= dt;
      if (b.t <= 0) {
        b.ps.dispose();
        this.bursts.splice(i, 1);
      }
    }
    // Round 13 death-explosion slots: once the timer runs out, the
    // longest-lived particles (smoke, ~2.8 s) have died; stop the
    // systems so the slot is fully inert until its next replay.
    for (const s of this.deathFx) {
      if (s.t <= 0) continue;
      s.t -= dt;
      if (s.t <= 0) { s.fire.stop(); s.debris.stop(); s.smoke.stop(); }
    }
    // Flashes
    this.updateFlashes(dt);
  }

  sparks(pos) { this._burst(pos, false); }

  /** Winner declared: hide in-flight projectiles/mines/burn zones so
   *  nothing hangs frozen mid-air while the game is stopped. */
  freezeProjectiles() {
    for (const p of this.projectiles) { p.active = false; p.homing = null; if (p.mesh) p.mesh.isVisible = false; }
    for (const m of this.mines) { m.active = false; m.owner = null; m.root.setEnabled(false); }
    for (const z of this.zones) { z.active = false; z.mesh.isVisible = false; z.ps.stop(); }
  }

  clear() {
    // Round 19: a restart removes every deployed mine.
    for (const m of this.mines) { m.active = false; m.owner = null; m.root.setEnabled(false); }
    for (const p of this.projectiles) { p.active = false; p.homing = null; if (p.mesh) p.mesh.isVisible = false; }
    for (const z of this.zones) { z.active = false; z.mesh.isVisible = false; z.ps.stop(); }
    for (const d of this.wreckDebris) { d.flying = false; d.mesh.setEnabled(false); }
    if (this.scorch) this.scorch.setEnabled(false);
    if (this.scorchCore) this.scorchCore.setEnabled(false);
    this.wreckBurning = false;
    if (this.wreckFlames) for (const f of this.wreckFlames) f.mesh.setEnabled(false);
    if (this.wreckSmokePuffs) for (const puff of this.wreckSmokePuffs) puff.mesh.setEnabled(false);
    for (const s of this.deathFx) {
      s.t = 0;
      s.fire.stop(); s.fire.reset();
      s.debris.stop(); s.debris.reset();
      s.smoke.stop(); s.smoke.reset();
    }
  }

  setQuality(q) { this.quality = q; }
}
