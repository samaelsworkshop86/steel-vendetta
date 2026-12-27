// AI driver: hunts the enemy, detours to orbs / health, avoids obstacles,
// reverses out when stuck. Decisions are staggered (replan every ~0.15 s,
// offset per driver) per the performance guardrails; steering is per-frame.
import { pointBlocked, wrapAngle, clamp } from './world.js';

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
  }

  reset() {
    this.mode = 'fight';
    this.stuckT = 0;
    this.reverseUntil = -1;
    this.secPulse = 0;
    this.specPulse = 0;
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

  update(dt) {
    const v = this.v;
    const e = this.e;
    const now = performance.now() / 1000;
    const inp = v.input;
    if (!v.alive) {
      inp.steer = 0; inp.reverse = false; inp.mg = false; inp.secondary = false; inp.special = false;
      return;
    }
    this.thinkCd -= dt;
    if (this.thinkCd <= 0) {
      this.thinkCd = 0.15;
      this._replan();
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

    // Stuck detection → reverse out.
    if (Math.abs(v.speed) < 1.6 && now > this.reverseUntil && e.alive) this.stuckT += dt;
    else this.stuckT = Math.max(0, this.stuckT - dt * 2);
    if (this.stuckT > 0.7) {
      this.reverseUntil = now + 0.85;
      this.stuckT = 0;
    }
    const reversing = now < this.reverseUntil || (Math.abs(diff) > 2.5 && distT < 9);
    inp.reverse = reversing;
    inp.steer = reversing ? clamp(-steer, -1, 1) : steer;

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
