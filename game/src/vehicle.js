// Vehicle controller: wraps a Studio vehicle rig (used as-is) with arcade
// driving on the arena surfaces, weapon state, and the locked economy rules.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { surfaceYAt, collideVehicle, clamp } from './world.js';
import { TOP_SPEED, AI_BRAKE_RATE, managedSpeed } from './speedBrain.js';

export const MAX_HP = 2000; // Aaron, Jan 2 2027: raised from 1000 so battles last longer
const MAX_SPEED = TOP_SPEED;
const REVERSE_SPEED = 11;
// Round 14: fixed FORWARD landing range for lobbed weapons (napalm
// secondary, shell special). Under forward-fire targeting a lob can no
// longer be aimed at the enemy — it lands this many units ahead of the
// shooter's nose. 24 sits inside the ranges these weapons were actually
// fired at under the old tracking aim (the AI's napalm gate was < 27
// units), so the lob feel is preserved; flagged in FIX_NOTES.md for
// the owner to tune by feel.
const LOB_FORWARD_RANGE = 24;

// Round 19: typed secondaries (Arena 1 pickup bundle). The standard
// missile keeps its existing numbers (damage 170, blast 6.5, speed
// 56). POWER damage = 2x standard = 340 (blast/speed unchanged).
// HOMING damage = standard (170); its guidance turn rate is capped
// at HOMING_TURN_RATE rad/s — fast enough to curve onto a target in
// the open, slow enough that a structure between still blocks it.
const POWER_MISSILE_DAMAGE = 340;
const HOMING_TURN_RATE = 3.0;

// SWAP (Model 2 v2, Dec 27, 2026): GATLING BARRAGE — the muscle car's
// special, replacing the placeholder napalm-canister barrage. Spec is
// Aaron's, mirrored from the Studio Model 2 app (GATLING_* constants
// there): one activation = one burst of exactly 30 heavier bolts,
// fired straight forward from the roof cannon's cannonMuzzle anchor
// while the cannonBarrels cluster spins (spin-up / sustained /
// spin-down). Bolts use the 'gatling' projectile kind in combat.js:
// bigger than a standard MG round, reddish-orange hot tracer.
const GATLING_ROUNDS_PER_BURST = 30;
const GATLING_FIRE_INTERVAL = 0.042; // s between bolts (~24/s)
const GATLING_SPINUP_SEC = 0.28;
const GATLING_MAX_SPIN = 34; // rad/s at full spin
const GATLING_SPINDOWN_RATE = 18; // rad/s^2 after the last bolt
// TUNABLE (flagged for Aaron): damage per Gatling bolt = 2x the
// standard MG bullet (MG damage is 6, set at the main-gun fire call).
const GATLING_BOLT_DAMAGE = 12;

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
      // SWAP (Model 2 v2): the main gun now fires from the TWIN front
      // fender machine guns — mgMuzzleL / mgMuzzleR anchors on the rig
      // (the old single centre mgMuzzleNode is gone from the v2 rig).
      // mgNode keeps the old anchor as a fallback for any rig that
      // still exports it; when L/R exist they take over (see the
      // main-gun fire block in _fireWeapons).
      this.mgNodeL = rig.mgMuzzleL || null;
      this.mgNodeR = rig.mgMuzzleR || null;
      this.mgNode = this.mgNodeL || rig.mgMuzzleNode;
      // Gatling special: the spinnable barrel cluster of the roof cannon.
      this.cannonBarrels = rig.cannonBarrels || null;
      this.missileNode = rig.missileLaunchNode;
      this.napalmNode = rig.napalmNozzleNode;
      this.specialNode = rig.cannonMuzzleNode;
    }
    this.enemy = null;
    this.onDeath = null;
    this.removed = false;
    // targetSpeed / accelRate are the speed-brain inputs: the AI sets
    // them every frame (desired speed + slow acceleration cap). Null
    // means no speed management — player takeover keeps the original
    // auto-accelerate-to-top-speed behaviour exactly as before.
    this.input = {
      steer: 0, reverse: false, mg: false, secondary: false, special: false,
      targetSpeed: null, accelRate: null,
    };
    this._prevSecondary = false;
    this._prevSpecial = false;
    this.pending = []; // scheduled shots (legacy queue; no current user)
    // SWAP (Model 2 v2): Gatling burst state (muscle car only).
    this.mgSide = false; // fender-gun alternation toggle (false = L next)
    this.gatling = null; // { phase, t, shots, cd } while a burst runs
    this.gatlingSpin = 0; // current barrel spin speed, rad/s
    this.reset({ position: { x: 0, y: 0, z: 0 }, headingRad: 0 });
  }

  reset(spawn) {
    this.hp = MAX_HP;
    this.alive = true;
    // Round 13: a vehicle removed by death (destroy()) comes back for
    // the next match — re-enable the whole rig.
    this.removed = false;
    if (this.rig && this.rig.root) this.rig.root.setEnabled(true);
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
    // SWAP (Model 2 v2): a fresh match starts with the Gatling cold —
    // no half-finished burst, barrels stopped and back at rest angle.
    this.gatling = null;
    this.gatlingSpin = 0;
    if (this.cannonBarrels) this.cannonBarrels.rotation.z = 0;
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
      // Round 13: the death moment gets the BIG explosion, and the
      // body is removed from the arena in the same instant.
      // Jan 2 2027 correction (Aaron): debris is left over where the
      // vehicle exploded — wreck core, wheels, panels, shards.
      this.combat.deathExplosion(c, this.heading);
      this.destroy();
      if (this.onDeath) this.onDeath(this);
    }
  }

  /**
   * Round 13: on death the vehicle is GONE — the whole rig leaves the
   * arena at the moment of the explosion (Aaron: "dead and gone", not
   * an intact wreck left sitting there). Jan 2 2027: Aaron corrected
   * the leftover — exploded vehicles DO leave debris behind (spawned
   * by combat.deathExplosion), just not an intact body. setEnabled(false) drops the
   * entire hierarchy from rendering and shadow maps; reset() above
   * re-enables it for the next match. Nothing keeps interacting with
   * the removed car: collision (main.js ramCheck), combat hit tests,
   * burn zones, pickups and AI targeting all key off `alive`, which is
   * already false before this runs.
   */
  destroy() {
    if (this.removed) return;
    this.removed = true;
    this.speed = 0;
    this.pending.length = 0;
    // SWAP (Model 2 v2): death cancels a running Gatling burst.
    this.gatling = null;
    this.gatlingSpin = 0;
    if (this.rig && this.rig.root) this.rig.root.setEnabled(false);
  }

  _nodePos(node) {
    return node ? node.getAbsolutePosition() : this.pos.clone().add(new Vector3(0, 1.6, 0));
  }

  /**
   * Round 14: FORWARD-FIRE targeting (Aaron, locked Dec 27, 2026).
   * Every weapon fires STRAIGHT FORWARD, where the nose points — no
   * auto-tracking turret, no aim-lead, no aiming at the enemy's
   * position. The aim point is always a point ahead of the vehicle
   * along its own heading, so the opponent has to be in front to be
   * hit; positioning is the skill. (Round 19 adds the one guided
   * exception from the design: the homing missile still LAUNCHES
   * straight forward from this aim, then steers itself onto the
   * enemy in flight — guidance lives in combat.js, not here.)
   * `dist` only sets where a LOBBED weapon lands; direct-fire
   * weapons (main gun, missile) use the point purely as a direction.
   */
  _aimPoint(dist = 40) {
    return this.pos.clone().add(new Vector3(Math.sin(this.heading) * dist, 1, Math.cos(this.heading) * dist));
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
      // SWAP (Model 2 v2): when the rig provides twin fender-gun
      // anchors (muscle car v2), rounds ALTERNATE between the left and
      // right gun. Any other rig (pickup) keeps the single-muzzle path
      // exactly as before. Damage / rate / spread / heat unchanged.
      let mgNode = this.mgNode;
      if (this.mgNodeL && this.mgNodeR) {
        this.mgSide = !this.mgSide;
        mgNode = this.mgSide ? this.mgNodeR : this.mgNodeL;
      }
      const from = this._nodePos(mgNode);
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
      if (type === 'standard') {
        const from = this._nodePos(this.missileNode);
        const dir = this._aimPoint().subtract(from).normalize();
        fired = this.combat.fire('missile', this, from, dir, { speed: 56, damage: 170, blast: 6.5 });
      } else if (type === 'power') {
        const from = this._nodePos(this.missileNode);
        const dir = this._aimPoint().subtract(from).normalize();
        fired = this.combat.fire('power', this, from, dir, { speed: 56, damage: POWER_MISSILE_DAMAGE, blast: 6.5 });
      } else if (type === 'homing') {
        const from = this._nodePos(this.missileNode);
        const dir = this._aimPoint().subtract(from).normalize();
        // Launches straight forward like everything else; guidance
        // (combat._steerHoming) curves it onto the enemy afterwards.
        fired = this.combat.fire('homing', this, from, dir, {
          speed: 56, damage: 170, blast: 6.5,
          homing: { target: this.enemy, turnRate: HOMING_TURN_RATE },
        });
      } else if (type === 'mine') {
        // Mines are not fired — they are DROPPED behind the vehicle
        // at ground level (combat.dropMine; deployed mines have no
        // halo ring, hard rule).
        fired = this.combat.dropMine(this);
      } else if (type === 'napalm') {
        const from = this._nodePos(this.napalmNode);
        // Round 14: lob lands at the fixed forward range, not on the enemy.
        fired = this.combat.lobTo('napalm', this, from, this._aimPoint(LOB_FORWARD_RANGE), 0, 0);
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
        // Round 14: lob lands at the fixed forward range, not on the enemy.
        fired = this.combat.lobTo('shell', this, from, this._aimPoint(LOB_FORWARD_RANGE), 260, 9.5);
      } else if (!this.gatling) {
        // SWAP (Model 2 v2): muscle car special = GATLING BARRAGE
        // (replaces the placeholder napalm-canister barrage). One
        // activation starts ONE burst — barrels spin up, 30 bolts,
        // spin down; _updateGatling runs it to completion. A trigger
        // pulled mid-burst does nothing and spends no charge.
        this.gatling = { phase: 'spinup', t: GATLING_SPINUP_SEC, shots: GATLING_ROUNDS_PER_BURST, cd: 0 };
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
    // SWAP (Model 2 v2): run the Gatling burst state machine.
    this._updateGatling(dt);
    // Special charge accrual: +1 every 30 s, max 2.
    this.specialTimer += dt;
    if (this.specialTimer >= 30) {
      this.specialTimer -= 30;
      this.specialCharges = Math.min(2, this.specialCharges + 1);
    }
  }

  /**
   * SWAP (Model 2 v2): Gatling Barrage progression (muscle car only —
   * state is only ever created for kind 'muscle'). Phases mirror the
   * Studio app: spinup (barrels accelerate, no fire) → firing (30 bolts
   * at GATLING_FIRE_INTERVAL, straight forward from cannonMuzzle, same
   * small random spread as the main gun) → spindown (barrels decay to
   * rest, burst ends). The barrel cluster rotates on its local Z for
   * the whole burst, exactly like the Studio model (rotation.z +=
   * spin * dt). If the projectile pool is momentarily full a bolt is
   * retried next frame instead of being dropped, so a completed burst
   * always delivers exactly GATLING_ROUNDS_PER_BURST bolts.
   */
  _updateGatling(dt) {
    const g = this.gatling;
    if (!g) return;
    if (g.phase === 'spinup') {
      this.gatlingSpin = Math.min(GATLING_MAX_SPIN, this.gatlingSpin + (GATLING_MAX_SPIN / GATLING_SPINUP_SEC) * dt);
      g.t -= dt;
      if (g.t <= 0) { g.phase = 'firing'; g.cd = 0; }
    } else if (g.phase === 'firing') {
      this.gatlingSpin = GATLING_MAX_SPIN;
      g.cd -= dt;
      while (g.cd <= 0 && g.shots > 0) {
        const from = this._nodePos(this.specialNode);
        const dir = this._aimPoint().subtract(from).normalize();
        dir.x += (Math.random() - 0.5) * 0.02;
        dir.y += (Math.random() - 0.5) * 0.012;
        if (!this.combat.fire('gatling', this, from, dir.normalize(), { speed: 130, damage: GATLING_BOLT_DAMAGE })) break;
        g.shots--;
        g.cd += GATLING_FIRE_INTERVAL;
      }
      if (g.shots <= 0) g.phase = 'spindown';
    } else { // spindown
      this.gatlingSpin = Math.max(0, this.gatlingSpin - GATLING_SPINDOWN_RATE * dt);
      if (this.gatlingSpin <= 0) { this.gatling = null; this.gatlingSpin = 0; }
    }
    if (this.cannonBarrels && this.gatlingSpin > 0) {
      this.cannonBarrels.rotation.z += this.gatlingSpin * dt;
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
    } else if (inp.targetSpeed != null) {
      // Speed brain (AI only): accelerate SLOWLY toward the desired
      // speed at the AI's capped rate, brake firmer when the desired
      // speed drops for a turn / pickup / obstacle. This replaces the
      // old full-speed-only AI driving that orbited targets.
      this.speed = managedSpeed(
        this.speed,
        clamp(inp.targetSpeed, 0, MAX_SPEED),
        dt,
        inp.accelRate != null ? inp.accelRate : 9,
        AI_BRAKE_RATE,
      );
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
    // Round 14: the turret / cannon NO LONGER tracks the enemy (the old
    // 85-unit auto-track is removed entirely). It stays locked facing
    // the vehicle's forward direction at all times — pivot rotation
    // relative to the body is 0, so what you see is where shots go:
    // straight ahead. aimYaw is kept equal to heading for state sanity.
    this.aimYaw = this.heading;
    if (this.turret) this.turret.rotation.y = 0;
    // Weapons
    this._fireWeapons(dt, now);
  }
}
