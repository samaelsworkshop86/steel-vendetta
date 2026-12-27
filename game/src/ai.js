// AI driver: hunts the enemy, detours to orbs / health, avoids obstacles,
// reverses out when stuck. Decisions are staggered (replan every ~0.15 s,
// offset per driver) per the performance guardrails; steering is per-frame.
//
// Stuck recovery is POSITION-progress based (see _updateRecovery): the old
// speed-based check never fired in a wall grind, because collideCircle
// pushes the car out without zeroing its speed — a car pinned nose-in on a
// container sits at |speed| 6-12 forever (measured 9.28 avg in the
// fix-round-4 harness) while its position does not change at all.
import { pointBlocked, wrapAngle, clamp, BOUNDS } from './world.js';

export class AIDriver {
  constructor(vehicle, enemy, pickups, phase) {
    this.v = vehicle;
    this.e = enemy;
    this.pickups = pickups;
    this.thinkCd = phase; // stagger
    this.mode = 'fight';
    this.tx = 0;
    this.tz = 0;
    this.reverseUntil = -1;
    this.stuckT = 0;
    this.secCd = 1 + Math.random();
    this.specCd = 6 + Math.random() * 8;
    this.secPulse = 0;
    this.specPulse = 0;
    // --- Wedge recovery state ---
    this.time = 0; // AI-local clock (dt-accumulated)
    this.recState = 0; // 0 = none, 1 = reversing out, 2 = driving to escape point
    this.recT = 0; // time left in the current recovery state
    this.escX = 0;
    this.escZ = 0; // escape waypoint (open space, away from the obstacle)
    this.anchorX = 0;
    this.anchorZ = 0;
    this.anchorInit = false;
    this.progT = 0; // time since the progress anchor was set
    this.wedgeCount = 0; // consecutive wedges near one spot (escalation)
    this.lastWedgeX = null;
    this.lastWedgeZ = null;
    this.lastWedgeT = -99;
  }

  reset() {
    this.mode = 'fight';
    this.stuckT = 0;
    this.reverseUntil = -1;
    this.secPulse = 0;
    this.specPulse = 0;
    this.recState = 0;
    this.recT = 0;
    this.anchorInit = false;
    this.progT = 0;
    this.wedgeCount = 0;
    this.lastWedgeX = null;
    this.lastWedgeZ = null;
    this.lastWedgeT = -99;
  }

  _nearest(points, kind) {
    let best = null;
    let bd = Infinity;
    for (const p of points) {
      if (p.kind !== kind) continue;
      const dx = p.x - this.v.pos.x;
      const dz = p.z - this.v.pos.z;
      const d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  _replan() {
    const v = this.v;
    const e = this.e;
    const points = this.pickups.activePoints();
    if (!e.alive) {
      this.mode = 'cruise';
      const a = performance.now() / 2600;
      this.tx = Math.sin(a) * 42;
      this.tz = Math.cos(a) * 42;
      return;
    }
    const distE = Math.hypot(e.pos.x - v.pos.x, e.pos.z - v.pos.z);
    if (v.hp < 320) {
      const h = this._nearest(points, 'health');
      if (h) { this.mode = 'health'; this.tx = h.x; this.tz = h.z; return; }
    }
    if (v.secondary.shots === 0) {
      const o = this._nearest(points, 'orb');
      if (o) {
        const distO = Math.hypot(o.x - v.pos.x, o.z - v.pos.z);
        if (distO < distE * 1.15 || distE > 48) {
          this.mode = 'orb';
          this.tx = o.x;
          this.tz = o.z;
          return;
        }
      }
    }
    this.mode = 'fight';
    // Aim at the enemy's near-future position.
    const lead = clamp(distE / 55, 0, 0.55);
    this.tx = e.pos.x + Math.sin(e.heading) * e.speed * lead;
    this.tz = e.pos.z + Math.cos(e.heading) * e.speed * lead;
  }

  _resetAnchor() {
    this.anchorX = this.v.pos.x;
    this.anchorZ = this.v.pos.z;
    this.anchorInit = true;
    this.progT = 0;
  }

  // Pick an escape waypoint in open space, generally back the way the car
  // came in, fanning to wider angles (and farther out) on escalation.
  // Deterministic candidate order — no Math.random, so recovery behaviour
  // is reproducible. Falls back to straight back if everything is blocked.
  _pickEscapePoint() {
    const v = this.v;
    const dist = 17 + (this.wedgeCount - 1) * 5;
    const back = v.heading + Math.PI;
    let ex = v.pos.x + Math.sin(back) * dist;
    let ez = v.pos.z + Math.cos(back) * dist;
    const offsets = [0, 0.6, -0.6, 1.1, -1.1, 1.7, -1.7, 2.4, -2.4];
    for (const off of offsets) {
      const a = back + off;
      const cx = v.pos.x + Math.sin(a) * dist;
      const cz = v.pos.z + Math.cos(a) * dist;
      if (cx < BOUNDS.minX + 7 || cx > BOUNDS.maxX - 7 || cz < BOUNDS.minZ + 7 || cz > BOUNDS.maxZ - 7) continue;
      if (pointBlocked(cx, cz, v.pos.y, v.height)) continue;
      const mx = v.pos.x + Math.sin(a) * dist * 0.55;
      const mz = v.pos.z + Math.cos(a) * dist * 0.55;
      if (pointBlocked(mx, mz, v.pos.y, v.height)) continue;
      ex = cx;
      ez = cz;
      break;
    }
    this.escX = ex;
    this.escZ = ez;
  }

  _startRecovery() {
    const v = this.v;
    // Escalate when the car re-sticks near the same spot (or very soon
    // after the last wedge — same obstacle complex); forget after 25 s
    // of clean driving (handled in _updateRecovery).
    const nearLast = this.lastWedgeX !== null &&
      this.time - this.lastWedgeT < 25 &&
      Math.hypot(v.pos.x - this.lastWedgeX, v.pos.z - this.lastWedgeZ) < 22;
    this.wedgeCount = nearLast ? Math.min(3, this.wedgeCount + 1) : 1;
    this.lastWedgeX = v.pos.x;
    this.lastWedgeZ = v.pos.z;
    this.lastWedgeT = this.time;
    this._pickEscapePoint();
    this.recState = 1;
    this.recT = 0.95 + (this.wedgeCount - 1) * 0.3;
    this.reverseUntil = performance.now() / 1000 + this.recT;
    this.stuckT = 0;
    this._resetAnchor();
  }

  // Wedge detection + recovery state machine. Detection is by POSITION
  // progress: if the car fails to displace 3 units within 1.6 s — or is
  // effectively stationary (< 1.2 units) for 1.0 s — it is wedged, no
  // matter what its wheel speed says.
  _updateRecovery(dt) {
    const v = this.v;
    if (this.wedgeCount > 0 && this.time - this.lastWedgeT > 25) {
      this.wedgeCount = 0;
      this.lastWedgeX = null;
    }
    if (this.recState === 1) {
      this.recT -= dt;
      if (this.recT <= 0) {
        this.recState = 2;
        this.recT = 3.0;
        this._resetAnchor();
      }
      return;
    }
    if (this.recState === 2) {
      this.recT -= dt;
      const d = Math.hypot(this.escX - v.pos.x, this.escZ - v.pos.z);
      if (d < 4.5 || this.recT <= 0) {
        this.recState = 0;
        this._resetAnchor();
        return;
      }
      // Fall through: wedge detection stays armed during the escape drive.
    }
    if (!this.e.alive) {
      this._resetAnchor();
      return;
    }
    if (!this.anchorInit) this._resetAnchor();
    const adist = Math.hypot(v.pos.x - this.anchorX, v.pos.z - this.anchorZ);
    if (adist >= 3) {
      this._resetAnchor();
      return;
    }
    this.progT += dt;
    if ((this.progT >= 1.0 && adist < 1.2) || this.progT >= 1.6) {
      this._startRecovery();
    }
  }

  update(dt) {
    const v = this.v;
    const e = this.e;
    const now = performance.now() / 1000;
    const inp = v.input;
    if (!v.alive) {
      inp.steer = 0; inp.reverse = false; inp.mg = false; inp.secondary = false; inp.special = false;
      return;
    }
    this.time += dt;
    this.thinkCd -= dt;
    if (this.thinkCd <= 0) {
      this.thinkCd = 0.15;
      this._replan();
    }
    this._updateRecovery(dt);
    if (this.recState === 2) {
      // Escape drive overrides the hunt target until the car is clear.
      this.tx = this.escX;
      this.tz = this.escZ;
    }
    this.secCd -= dt;
    this.specCd -= dt;

    // Steering toward target point.
    const dx = this.tx - v.pos.x;
    const dz = this.tz - v.pos.z;
    const distT = Math.hypot(dx, dz);
    const desired = Math.atan2(dx, dz);
    const diff = wrapAngle(desired - v.heading);
    let steer = clamp(diff * 1.7, -1, 1);

    // Obstacle avoidance probes (skip while on a ramp / deck approach is
    // handled naturally: probes only test solid boxes at vehicle height).
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const probeD = 9.5;
    const blockedC = pointBlocked(v.pos.x + fx * probeD, v.pos.z + fz * probeD, v.pos.y, v.height);
    if (blockedC) {
      const lx = Math.sin(v.heading - 0.55);
      const lz = Math.cos(v.heading - 0.55);
      const rx = Math.sin(v.heading + 0.55);
      const rz = Math.cos(v.heading + 0.55);
      const blockedL = pointBlocked(v.pos.x + lx * probeD, v.pos.z + lz * probeD, v.pos.y, v.height);
      const blockedR = pointBlocked(v.pos.x + rx * probeD, v.pos.z + rz * probeD, v.pos.y, v.height);
      if (!blockedL && blockedR) steer = -1;
      else if (blockedL && !blockedR) steer = 1;
      else steer = steer >= 0 ? 1 : -1;
    }

    // Reverse control: the recovery state machine owns reversing when it
    // is active; the legacy "target directly behind at close range"
    // reverse only applies in normal driving.
    const inRecoveryReverse = this.recState === 1;
    const reversing = inRecoveryReverse || (this.recState === 0 && Math.abs(diff) > 2.5 && distT < 9);
    inp.reverse = reversing;
    if (inRecoveryReverse) {
      // Steer so the nose swings toward the escape heading while backing
      // out (vehicle steering inverts in reverse, hence the negation —
      // same convention as the legacy reverse steering below).
      const escDiff = wrapAngle(Math.atan2(this.escX - v.pos.x, this.escZ - v.pos.z) - v.heading);
      inp.steer = clamp(-escDiff * 1.7, -1, 1);
    } else {
      inp.steer = reversing ? clamp(-steer, -1, 1) : steer;
    }

    // Weapons (evaluated against the enemy, not the navigation target).
    const edx = e.pos.x - v.pos.x;
    const edz = e.pos.z - v.pos.z;
    const distE = Math.hypot(edx, edz);
    const diffE = wrapAngle(Math.atan2(edx, edz) - v.heading);
    inp.mg = e.alive && distE < 58 && Math.abs(diffE) < 0.16 && !reversing;
    if (e.alive && this.secCd <= 0 && v.secondary.shots > 0) {
      if (v.secondary.type === 'missile' && distE > 13 && distE < 56 && Math.abs(diffE) < 0.25) {
        this.secPulse = 0.06;
        this.secCd = 1.5;
      } else if (v.secondary.type === 'napalm' && distE < 27 && Math.abs(diffE) < 0.35) {
        this.secPulse = 0.06;
        this.secCd = 1.5;
      }
    }
    if (e.alive && this.specCd <= 0 && v.specialCharges > 0 && distE < 48 && Math.abs(diffE) < 0.4) {
      if (Math.random() < 0.65) this.specPulse = 0.06;
      this.specCd = 5 + Math.random() * 5;
    }
    this.secPulse -= dt;
    this.specPulse -= dt;
    inp.secondary = this.secPulse > 0;
    inp.special = this.specPulse > 0;
  }
}
