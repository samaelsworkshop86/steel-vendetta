// Pickups — ROUND 19: the generic orbs are GONE. Each Arena 1 weapon
// point now hosts ONE TYPED pickup from the Studio pickup bundle
// (game/lib/pickups/, used as-is): floating model + bob + pulsing neon
// halo, driven by the module's own update(). The type is FIXED per
// point for the whole match (distribution below). Collection grants
// that weapon as the vehicle's secondary (vehicle.giveSecondary:
// 2 shots, max 2 held; a different held type is replaced — see
// FIX_NOTES). Health points host the bundle's health pickup and heal
// +600, scaled with MAX_HP 2000. Respawn ~25 s, collection radius unchanged.
import { PICKUP_ORB_SPAWN_POINTS, HEALTH_PICKUP_POINTS } from '../lib/arena/arena1.js';
import { createPickup as createStandard } from '../lib/pickups/standardMissile.js';
import { createPickup as createHoming } from '../lib/pickups/homingMissile.js';
import { createPickup as createNapalm } from '../lib/pickups/napalm.js';
import { createPickup as createPower } from '../lib/pickups/powerMissile.js';
import { createPickup as createMine } from '../lib/pickups/mine.js';
import { createPickup as createHealth } from '../lib/pickups/health.js';

const RESPAWN_S = 25;
export const HEAL_AMOUNT = 600; // scaled with MAX_HP 2000 (was +300 at 1000 HP)

const CREATORS = {
  standard: createStandard,
  homing: createHoming,
  napalm: createNapalm,
  power: createPower,
  mine: createMine,
  health: createHealth,
};

// Fixed type per weapon point, in PICKUP_ORB_SPAWN_POINTS order
// (24 points): standard x8, homing x5, napalm x4, power x4, mine x3.
// The sequence interleaves types so no arena zone is single-typed.
// (Point ids in the same order: overpass w/c_n/c_s/e, plat_ne w/e,
// ramp op_w/op_e/ne_s/jg_w/jg_e/nw/sw/e, gnd 01..10.)
export const WEAPON_POINT_TYPES = [
  'standard', 'homing', 'napalm', 'standard', // overpass w, c_n, c_s, e
  'power', 'standard', // plat_ne w, e
  'mine', 'homing', 'standard', 'power', 'napalm', 'standard', 'homing', 'power', // ramps
  'standard', 'mine', 'napalm', 'standard', 'homing', 'power', 'standard', 'napalm', 'homing', 'mine', // ground 01..10
];

export class Pickups {
  constructor(scene) {
    this.scene = scene;
    this.orbs = [];
    this.healths = [];
    PICKUP_ORB_SPAWN_POINTS.forEach((pt, i) => {
      const type = WEAPON_POINT_TYPES[i];
      const handle = CREATORS[type](scene);
      // The module root sits ON the surface: its body hovers ~1.05
      // above the root and its halo pulses at root level, so the root
      // goes at surfaceY (pt.position.y is surfaceY + clearance).
      handle.root.position.set(pt.position.x, pt.surfaceY, pt.position.z);
      this.orbs.push({ data: pt, handle, type, active: true, timer: 0 });
    });
    HEALTH_PICKUP_POINTS.forEach((pt) => {
      const handle = CREATORS.health(scene);
      handle.root.position.set(pt.position.x, pt.surfaceY, pt.position.z);
      this.healths.push({ data: pt, handle, active: true, timer: 0 });
    });
  }

  reset() {
    for (const o of this.orbs) {
      o.active = true;
      o.timer = 0;
      o.handle.root.setEnabled(true);
    }
    for (const h of this.healths) {
      h.active = true;
      h.timer = 0;
      h.handle.root.setEnabled(true);
    }
  }

  /** Active points for AI / minimap: {x, y, z, kind:'orb'|'health', type}
   *  y is the pickup's surface height so the AI can stay level-aware
   *  and not chase a deck pickup from the ground underneath it. */
  activePoints() {
    const out = [];
    for (const o of this.orbs) if (o.active) out.push({ x: o.data.position.x, y: o.data.surfaceY, z: o.data.position.z, kind: 'orb', type: o.type });
    for (const h of this.healths) if (h.active) out.push({ x: h.data.position.x, y: h.data.surfaceY, z: h.data.position.z, kind: 'health', type: 'health' });
    return out;
  }

  update(dt, vehicles, elapsed) {
    for (const o of this.orbs) {
      if (!o.active) {
        o.timer -= dt;
        if (o.timer <= 0) { o.active = true; o.handle.root.setEnabled(true); }
        continue;
      }
      o.handle.update(dt);
      // Slow turntable spin (engine-side, as the old orbs spun) so the
      // model reads from every approach angle. The halo ring and the
      // contact shadow are radially symmetric, so the spin does not
      // disturb the module's own visuals.
      o.handle.root.rotation.y += dt * 0.8;
      for (const v of vehicles) {
        if (!v.alive) continue;
        const dx = v.pos.x - o.data.position.x;
        const dz = v.pos.z - o.data.position.z;
        if (dx * dx + dz * dz < 3.4 * 3.4 && Math.abs(v.pos.y - o.data.surfaceY) < 3.4) {
          if (v.giveSecondary(o.type)) {
            o.active = false;
            o.timer = RESPAWN_S;
            o.handle.root.setEnabled(false);
          }
          break;
        }
      }
    }
    for (const h of this.healths) {
      if (!h.active) {
        h.timer -= dt;
        if (h.timer <= 0) { h.active = true; h.handle.root.setEnabled(true); }
        continue;
      }
      h.handle.update(dt);
      h.handle.root.rotation.y += dt * 0.8;
      for (const v of vehicles) {
        if (!v.alive) continue;
        const dx = v.pos.x - h.data.position.x;
        const dz = v.pos.z - h.data.position.z;
        if (dx * dx + dz * dz < 3.4 * 3.4 && Math.abs(v.pos.y - h.data.surfaceY) < 3.4) {
          if (v.heal(HEAL_AMOUNT)) {
            h.active = false;
            h.timer = RESPAWN_S;
            h.handle.root.setEnabled(false);
          }
          break;
        }
      }
    }
  }
}
