// Vehicle controller: wraps a Studio vehicle rig (used as-is) with arcade
// driving on the arena surfaces, weapon state, and the locked economy rules.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { surfaceYAt, collideVehicle, wrapAngle, clamp } from './world.js';

export const MAX_HP = 1000;
const MAX_SPEED = 33;
const REVERSE_SPEED = 11;

export class Vehicle {
  /**
   * @param kind 'pickup' | 'muscle' — selects the rig accessor layout.
   */
  constructor(scene, rig, kind, name, combat) {
    this.scene = scene;
    this.rig = rig;
    this.kind = kind;
    this.name = name;
    this.combat = combat;
    this.pos = rig.root.position;
    if (kind === 'pickup') {
      this.radius = Math.max(rig.collider.halfWidth, rig.collider.halfLength) * 0.88;
      // Round 12 (E2): collision footprint = the rig's MEASURED visual box
      // (collider-audit drive-results: halfWidth 1.59 at the chained tires,
      // nose 3.27 ahead of centre in the audit's head-on drive test; the
      // model's own spec halfWidth/halfLength are 1.24 / 3.05). `radius`
      // above is kept only for combat hit tests / occlusion aim sizing.
      this.halfW = 1.59;
      this.halfL = 3.27;
      this.height = rig.collider.halfHeight * 2;
      this.tilt = rig.bodyTilt;
      this.turret = rig.turretPivot;
      this.mgNode = rig.muzzlePoint;
      this.missileNode = rig.missilePoint;
      this.napalmNode = rig.napalmPoint;
      this.specialNode = rig.mortarPoint;
    } else {
      // Model 2's rig exports no collider spec; fixed footprint for the car.
      this.radius = 2.5;
      // Round 12 (E2): collision footprint from the audit's measured visual
      // bounding box of the real rig (halfWidth 1.32, halfLength 2.92).
      this.halfW = 1.32;
      this.halfL = 2.92;
      this.height = 1.9;
      this.tilt = rig.chassisNode;
      this.turret = rig.cannonPivot;
      this.mgNode = rig.mgMuzzleNode;
      this.missileNode = rig.missileLaunchNode;
      this.napalmNode = rig.napalmNozzleNode;
      this.specialNode = rig.cannonMuzzleNode;
    }
    this.enemy = null;
    this.onDeath = null;
    this.input = { steer: 0, reverse: false, mg: false, secondary: false, special: false };
    this._prevSecondary = false;
    this._prevSpecial = false;
    this.pending = []; // scheduled shots (muscle-car special barrage)
    this.reset({ position: { x: 0, y: 0, z: 0 }, headingRad: 0 });
  }

  reset(spawn) {
    this.hp = MAX_HP;
    this.alive = true;
    this.heading = spawn.headingRad;
    this.speed = 0;
    this.vy = 0;
    this.grounded = true;
    this.steerVis = 0;
    this.spinDist = 0;
    this.secondary = { type: null, shots: 0 };
    this.specialCharges = 0;
    this.specialTimer = 0;
    this.mgHeat = 0;
    this.mgLockout = false;
    this.mgCd = 0;
    this.aimYaw = this.heading;
    this.lastWallHit = -9;
    this.lastHitAngle = 0;
    this.lastHitT = -9;
    this.pending.length = 0;
    this.pos.set(spawn.position.x, spawn.position.y, spawn.position.z);
    this.pos.y = surfaceYAt(this.pos.x, this.pos.z, this.pos.y + 4);
    this.rig.root.rotation.set(0, this.heading, 0);
    if (this.tilt) this.tilt.rotation.set(0, 0, 0);
  }

  giveSecondary(type) {
    if (this.secondary.shots >= 2 && this.secondary.type === type) return false;
    if (this.secondary.type === type) this.secondary.shots = Math.min(2, this.secondary.shots + 2);
    else { this.secondary.type = type; this.secondary.shots = 2; }
    return true;
  }

  heal(n) {
    if (!this.alive || this.hp >= MAX_HP) return false;
    this.hp = Math.min(MAX_HP, this.hp + n);
    return true;
  }

  takeDamage(amount, sourcePos, attacker) {
    if (!this.alive || amount <= 0) return;
    this.hp -= amount;
    if (sourcePos) {
      this.lastHitAngle = Math.atan2(sourcePos.x - this.pos.x, sourcePos.z - this.pos.z);
      this.lastHitT = performance.now() / 1000;
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      const c = this.pos.clone(); c.y += 1.2;
      this.combat.explode(c, 7, 50, attacker || null);
      if (this.onDeath) this.onDeath(this);
    }
  }

  _nodePos(node) {
    return node ? node.getAbsolutePosition() : this.pos.clone().add(new Vector3(0, 1.6, 0));
  }

  _aimPoint() {
    if (this.enemy && this.enemy.alive) {
      const p = this.enemy.pos.clone();
      p.y += 1.1;
      // Small lead on the target.
      p.x += Math.sin(this.enemy.heading) * this.enemy.speed * 0.12;
      p.z += Math.cos(this.enemy.heading) * this.enemy.speed * 0.12;
      return p;
    }
    return this.pos.clone().add(new Vector3(Math.sin(this.heading) * 40, 1, Math.cos(this.heading) * 40));
  }

  _fireWeapons(dt, now) {
    const inp = this.input;
    // --- Main gun (level-triggered, with overheat) ---
    this.mgCd -= dt;
    if (this.mgLockout) {
      this.mgHeat -= 34 * dt;
      if (this.mgHeat <= 38) { this.mgLockout = false; this.mgHeat = Math.max(0, this.mgHeat); }
    } else {
      this.mgHeat = Math.max(0, this.mgHeat - 26 * dt);
    }
    if (inp.mg && !this.mgLockout && this.mgCd <= 0) {
      const from = this._nodePos(this.mgNode);
      const aim = this._aimPoint();
      const dir = aim.subtract(from).normalize();
      dir.x += (Math.random() - 0.5) * 0.02;
      dir.y += (Math.random() - 0.5) * 0.012;
      if (this.combat.fire('mg', this, from, dir.normalize(), { speed: 130, damage: 6 })) {
        this.mgCd = 0.12;
        this.mgHeat += 8.5;
        if (this.mgHeat >= 100) { this.mgLockout = true; this.mgHeat = 100; }
      }
    }
    // --- Secondary (edge-triggered) ---
    if (inp.secondary && !this._prevSecondary && this.secondary.shots > 0 && this.secondary.type) {
      const type = this.secondary.type;
      let fired = false;
      if (type === 'missile') {
        const from = this._nodePos(this.missileNode);
        const dir = this._aimPoint().subtract(from).normalize();
        fired = this.combat.fire('missile', this, from, dir, { speed: 56, damage: 170, blast: 6.5 });
      } else if (type === 'napalm') {
        const from = this._nodePos(this.napalmNode);
        fired = this.combat.lobTo('napalm', this, from, this._aimPoint(), 0, 0);
      }
      if (fired) {
        this.secondary.shots--;
        if (this.secondary.shots <= 0) this.secondary.type = null;
      }
    }
    this._prevSecondary = !!inp.secondary;
    // --- Special (edge-triggered) ---
    if (inp.special && !this._prevSpecial && this.specialCharges > 0) {
      let fired = false;
      if (this.kind === 'pickup') {
        const from = this._nodePos(this.specialNode);
        fired = this.combat.lobTo('shell', this, from, this._aimPoint(), 260, 9.5);
      } else {
        // Muscle car special: arcing napalm barrage (3 canisters).
        const base = this._aimPoint();
        for (let i = 0; i < 3; i++) {
          this.pending.push({
            t: i * 0.18,
            fn: () => {
              const from = this._nodePos(this.napalmNode);
              const t = base.clone();
              t.x += (Math.random() - 0.5) * 7;
              t.z += (Math.random() - 0.5) * 7;
              this.combat.lobTo('napalm', this, from, t, 0, 0);
            },
          });
        }
        fired = true;
      }
      if (fired) this.specialCharges--;
    }
    this._prevSpecial = !!inp.special;
    // Scheduled shots
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const p = this.pending[i];
      p.t -= dt;
      if (p.t <= 0) { p.fn(); this.pending.splice(i, 1); }
    }
    // Special charge accrual: +1 every 30 s, max 2.
    this.specialTimer += dt;
    if (this.specialTimer >= 30) {
      this.specialTimer -= 30;
      this.specialCharges = Math.min(2, this.specialCharges + 1);
    }
  }

  update(dt) {
    const now = performance.now() / 1000;
    const inp = this.input;
    if (!this.alive) {
      this.speed = 0;
      return;
    }
    // Steering
    const steerTarget = clamp(inp.steer, -1, 1);
    this.steerVis += (steerTarget - this.steerVis) * Math.min(1, dt * 7);
    if (inp.reverse) {
      this.speed += (-REVERSE_SPEED - this.speed) * Math.min(1, dt * 2.6);
    } else {
      const accel = this.speed < 0 ? 34 : 15 * (1 - (this.speed / MAX_SPEED) * 0.45);
      this.speed += (MAX_SPEED - this.speed) * Math.min(1, (accel / MAX_SPEED) * dt * 3.2);
      if (this.speed > MAX_SPEED) this.speed = MAX_SPEED;
    }
    const speedFactor = clamp(Math.abs(this.speed) / 9, 0, 1);
    this.heading += this.steerVis * 1.8 * dt * speedFactor * (this.speed < 0 ? -1 : 1);
    // Move
    const fx = Math.sin(this.heading);
    const fz = Math.cos(this.heading);
    const prevX = this.pos.x;
    const prevZ = this.pos.z;
    this.pos.x += fx * this.speed * dt;
    this.pos.z += fz * this.speed * dt;
    // Surface hint for the deck-seam rule in collideVehicle: the drivable
    // surface at the position we are moving INTO (E4-gated like below).
    const surfHint = surfaceYAt(this.pos.x, this.pos.z, this.pos.y, { px: prevX, pz: prevZ });
    const hit = collideVehicle(this.pos, this.halfW, this.halfL, this.heading, this.pos.y, this.height, surfHint);
    if (hit && now - this.lastWallHit > 0.22 && Math.abs(this.speed) > 7) {
      this.lastWallHit = now;
      this.speed *= 0.45;
      const nose = this.pos.clone(); nose.x += fx * this.halfL; nose.z += fz * this.halfL; nose.y += 1;
      this.combat.sparks(nose);
    }
    // Surface following / falling. `move` carries the pre-move position so
    // surfaceYAt can refuse wedge heights entered through a side (E4); the
    // step is measured from the position collision actually left us at.
    const move = { px: prevX, pz: prevZ };
    const gy = surfaceYAt(this.pos.x, this.pos.z, this.pos.y, move);
    if (this.grounded) {
      if (gy < this.pos.y - 0.45) {
        this.grounded = false;
        this.vy = 0;
      } else {
        this.pos.y = gy;
      }
    }
    if (!this.grounded) {
      this.vy -= 34 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= gy) {
        this.pos.y = gy;
        this.grounded = true;
        if (this.vy < -17) {
          const p = this.pos.clone(); p.y += 0.4;
          this.combat.sparks(p);
        }
        this.vy = 0;
      }
    }
    // Orientation: root yaw only (rig convention); slope pitch/roll on tilt node.
    this.rig.root.rotation.y = this.heading;
    if (this.tilt) {
      let targetPitch;
      let targetRoll = 0;
      if (this.grounded) {
        // Probes are gated from the vehicle centre (E4): a probe point that
        // falls inside a wedge through its side reads ground, not the
        // wedge's side height, so the body doesn't tilt toward a wall.
        const cm = { px: this.pos.x, pz: this.pos.z };
        const yF = surfaceYAt(this.pos.x + fx * 2.6, this.pos.z + fz * 2.6, this.pos.y, cm);
        const yB = surfaceYAt(this.pos.x - fx * 2.6, this.pos.z - fz * 2.6, this.pos.y, cm);
        targetPitch = Math.atan2(yB - yF, 5.2);
        const rx = Math.cos(this.heading);
        const rz = -Math.sin(this.heading);
        const yR = surfaceYAt(this.pos.x + rx * 1.4, this.pos.z + rz * 1.4, this.pos.y, cm);
        const yL = surfaceYAt(this.pos.x - rx * 1.4, this.pos.z - rz * 1.4, this.pos.y, cm);
        targetRoll = Math.atan2(yR - yL, 2.8) - this.steerVis * 0.05 * speedFactor;
      } else {
        targetPitch = clamp(-this.vy * 0.012, -0.2, 0.35);
      }
      const k = Math.min(1, dt * 8);
      this.tilt.rotation.x += (targetPitch - this.tilt.rotation.x) * k;
      this.tilt.rotation.z += (targetRoll - this.tilt.rotation.z) * k;
    }
    // Wheels (rig conventions from the Studio engines)
    this.spinDist += this.speed * dt;
    if (this.kind === 'pickup') {
      for (const fp of this.rig.frontWheelPivots) fp.rotation.y = this.steerVis * 0.45;
      for (const ws of this.rig.wheelSpins) ws.rotation.x = this.spinDist / this.rig.wheelRadius;
    } else {
      this.rig.frontLeftSteer.rotation.y = this.steerVis * 0.45;
      this.rig.frontRightSteer.rotation.y = this.steerVis * 0.45;
      for (const w of this.rig.wheels) w.spinNode.rotation.x = this.spinDist / w.radius;
    }
    // Turret / cannon tracks the enemy when in range, else faces forward.
    let desired = this.heading;
    if (this.enemy && this.enemy.alive) {
      const dx = this.enemy.pos.x - this.pos.x;
      const dz = this.enemy.pos.z - this.pos.z;
      if (dx * dx + dz * dz < 85 * 85) desired = Math.atan2(dx, dz);
    }
    this.aimYaw += wrapAngle(desired - this.aimYaw) * Math.min(1, dt * 5);
    if (this.turret) this.turret.rotation.y = wrapAngle(this.aimYaw - this.heading);
    // Weapons
    this._fireWeapons(dt, now);
  }
}
