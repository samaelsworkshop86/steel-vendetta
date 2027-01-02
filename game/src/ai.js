// AI driver: hunts the enemy, detours to orbs / health, avoids obstacles,
// reverses out when stuck. Decisions are staggered (replan every ~0.15 s,
// offset per driver) per the performance guardrails; steering is per-frame.
//
// SPEED BRAIN (Jan 2 2027, Aaron / Johnny Five handoff): every frame the
// driver also produces a DESIRED SPEED (speedBrain.js) from the angle to
// the target, the target kind and distance, and the whisker avoidance
// bias. The vehicle accelerates slowly toward it (Aaron: slow ramp to
// full speed for better control) and brakes firmer when it drops. That
// replaces full-speed-only driving, whose ~18-unit turning radius at
// top speed made cars orbit targets and pickups.
//
// Stuck recovery is POSITION-progress based (see _updateRecovery): the old
// speed-based check never fired in a wall grind, because collideCircle
// pushes the car out without zeroing its speed — a car pinned nose-in on a
// container sits at |speed| 6-12 forever (measured 9.28 avg in the
// fix-round-4 harness) while its position does not change at all.
//
// FIX ROUND 15 (Aaron: the AI must DODGE obstacles, not ram them):
// two avoidance layers replace the old single centre probe at 9.5 units
// (one point, fixed distance, blind to the car's corners — the round-12
// note: the OBB's corners reach structures its point probes don't see,
// so recovery fired constantly).
//  1. Route-around (in _updateDetour, on the 0.15 s replan cadence):
//     if the straight line to the current target crosses a solid box,
//     steer via a waypoint around the blocking box's nearer corner
//     (box expanded by halfW + ~1) instead of aiming through it.
//  2. Whiskers (per frame, in _avoidSteer): probe points at the car's
//     front-left corner, front-centre and front-right corner, in a near
//     ring and a far ring whose look-ahead grows with speed, tested
//     with driveBlocked (boxes + wedge side/high faces + perimeter).
//     A blocked whisker biases steering away from that side BEFORE
//     contact; a blocked centre picks the clearer side (with memory,
//     so it doesn't dither). Wedge recovery below stays untouched as
//     the last-resort backstop — avoidance should make it rare.
import { pointBlocked, driveBlocked, wrapAngle, clamp, BOUNDS, BOXES } from './world.js';
import { desiredSpeed, progressVerdict, waypointCost, orbHuntAllowed, mgAngleTolerance, healthHuntWanted, orbHuntWanted, stallBreaker, pickStallWaypoint, AI_ACCEL_RATE } from './speedBrain.js';

/**
 * Segment (x1,z1)->(x2,z2) vs one box collider expanded by margin m, in
 * the box's local frame (slab test). Returns { t, axis, sign } for the
 * entry point — axis 0 = entered through an X face, 1 = through a Z
 * face; sign = the face's outward direction on that axis (-1 or +1) —
 * or null when the segment misses, or STARTS inside the expanded box
 * (a car already in the margin zone is the whiskers' problem, not the
 * route planner's).
 */
function segBoxEntry(x1, z1, x2, z2, c, m) {
  let ax = x1 - c.center.x;
  let az = z1 - c.center.z;
  let bx = x2 - c.center.x;
  let bz = z2 - c.center.z;
  if (c.rotationY) {
    const cos = Math.cos(-c.rotationY);
    const sin = Math.sin(-c.rotationY);
    const tax = ax * cos - az * sin; az = ax * sin + az * cos; ax = tax;
    const tbx = bx * cos - bz * sin; bz = bx * sin + bz * cos; bx = tbx;
  }
  const hx = c.size.x / 2 + m;
  const hz = c.size.z / 2 + m;
  const dx = bx - ax;
  const dz = bz - az;
  let tmin = 0;
  let tmax = 1;
  let axis = -1;
  let sign = 0;
  if (Math.abs(dx) < 1e-9) {
    if (ax < -hx || ax > hx) return null;
  } else {
    let t1 = (-hx - ax) / dx;
    let t2 = (hx - ax) / dx;
    let s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 0; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (Math.abs(dz) < 1e-9) {
    if (az < -hz || az > hz) return null;
  } else {
    let t1 = (-hz - az) / dz;
    let t2 = (hz - az) / dz;
    let s = -1;
    if (t1 > t2) { const tt = t1; t1 = t2; t2 = tt; s = 1; }
    if (t1 > tmin) { tmin = t1; axis = 1; sign = s; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (axis === -1) return null; // starts inside the expanded box
  return { t: tmin, axis, sign, hx, hz };
}

export class AIDriver {
  constructor(vehicle, enemy, pickups, phase) {
    this.v = vehicle;
    this.e = enemy;
    this.pickups = pickups;
    this.thinkCd = phase; // stagger
    this.mode = 'fight';
    this.tx = 0;
    this.tz = 0;
    this.desiredSpeed = 0; // speed-brain output, for inspection/tests
    this.pickupTarget = null; // committed pickup {x,z,kind} or null
    this.pickupUntil = -1; // AI-clock commitment deadline
    this.pickupBlacklist = []; // {x,z,kind,until} timed-out pickups
    this.lastDamageT = 0; // AI clock of last hp change either car
    this.prevHp = null;
    this.prevEnemyHp = null;
    this.healthCooldownUntil = -1; // no health re-hunt after a heal
    this.stallWp = null; this.stallWpUntil = -1;
    this.reverseUntil = -1;
    this.stuckT = 0;
    this.secCd = 1 + Math.random();
    this.specCd = 3 + Math.random() * 4; // aggression up (Aaron Jan 2): specials come out sooner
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
    this.lastX = 0;
    this.lastZ = 0; // previous position, for path-length tracking
    this.pathDist = 0; // distance actually travelled in the window
    this.wedgeCount = 0; // consecutive wedges near one spot (escalation)
    this.lastWedgeX = null;
    this.lastWedgeZ = null;
    this.lastWedgeT = -99;
    // --- Round 15 avoidance state ---
    this.navActive = false; // a route-around waypoint is being followed
    this.navX = 0;
    this.navZ = 0;
    this.navBox = null; // collider object the current waypoint rounds
    this.navCommitUntil = -1; // AI-clock time the waypoint is committed to
    this.navDirX = 0;
    this.navDirZ = 0; // waypoint -> target direction, for passed checks
    this.avoidSide = 1; // last clearer side for centre blocks (+1 right, -1 left)
    this.hitTimes = []; // AI-clock times of recent hard obstacle hits
    this.lastHitSeen = -9; // last vehicle.lastWallHit value accounted for
  }

  reset() {
    this.mode = 'fight';
    this.desiredSpeed = 0;
    this.pickupTarget = null;
    this.pickupUntil = -1;
    this.pickupBlacklist.length = 0;
    this.lastDamageT = 0;
    this.prevHp = null;
    this.prevEnemyHp = null;
    this.healthCooldownUntil = -1;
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
    this.navActive = false;
    this.navBox = null;
    this.navCommitUntil = -1;
    this.hitTimes.length = 0;
    this.lastHitSeen = -9;
  }

  _nearest(points, kind) {
    let best = null;
    let bd = Infinity;
    for (const p of points) {
      if (p.kind !== kind) continue;
      // Level-aware: a pickup on the overpass/platform deck cannot be
      // collected from the ground underneath it (collection needs
      // |carY - surfaceY| < 3.4), and chasing its x/z from below is
      // one of the ways the old AI circled a point it could never
      // reach. Ramp pickups within 3 units of height stay eligible so
      // the car can still drive up a ramp to one.
      if (p.y != null && Math.abs(p.y - this.v.pos.y) > 3.0) continue;
      if (this.pickupBlacklist.some((b) => b.kind === kind && b.x === p.x && b.z === p.z && this.time < b.until)) continue;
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
    // Pickup commitment: re-picking the nearest pickup every 0.15 s
    // meant the target kept switching as the car moved, so it drove
    // past pickups without collecting and looped the arena without
    // engaging (visual test round 2). Commit to one pickup until it
    // is collected, no longer needed, or a deadline passes; a
    // timed-out pickup is blacklisted briefly so the car fights or
    // picks a different one instead of looping on it forever.
    if (this.pickupTarget) {
      const t = this.pickupTarget;
      const stillThere = points.some((q) => q.kind === t.kind && q.x === t.x && q.z === t.z &&
        (q.y == null || Math.abs(q.y - v.pos.y) <= 3.0));
      const distP = Math.hypot(t.x - v.pos.x, t.z - v.pos.z);
      const stillNeeded = t.kind === 'health' ? v.hp < 1900 : v.secondary.shots < 2;
      const fightInstead = (t.kind === 'orb' && !orbHuntAllowed(distE, distP)) ||
        (stallBreaker(this.time - this.lastDamageT) && v.hp >= 500) ||
        (t.kind === 'health' && this.time < this.healthCooldownUntil && v.hp >= 500);
      if (stillThere && stillNeeded && !fightInstead && this.time < this.pickupUntil) {
        this.mode = t.kind; this.tx = t.x; this.tz = t.z; return;
      }
      if (stillThere && stillNeeded && !fightInstead && this.time >= this.pickupUntil) {
        this.pickupBlacklist.push({ x: t.x, z: t.z, kind: t.kind, until: this.time + 10 });
      }
      this.pickupTarget = null;
      this.pickupUntil = -1;
    }
    // Health: critical HP goes for health at any range (as before);
    // a hurt car also detours when health is the closer, better play
    // instead of only noticing health when nearly dead.
    const stalled = stallBreaker(this.time - this.lastDamageT);
    if (v.hp < 1400 && !(e.hp < 700 && v.hp > e.hp) && !(stalled && v.hp >= 500) && !(this.time < this.healthCooldownUntil && v.hp >= 500)) {
      const h = this._nearest(points, 'health');
      if (h) {
        const distH = Math.hypot(h.x - v.pos.x, h.z - v.pos.z);
        if (healthHuntWanted(v.hp, distH, distE)) {
          this.pickupTarget = { x: h.x, z: h.z, kind: 'health' };
          this.pickupUntil = this.time + 15;
          this.mode = 'health'; this.tx = h.x; this.tz = h.z; return;
        }
      }
    }
    // Weapon orbs: empty secondary hunts one (as before); a car down
    // to its last shot tops up when an orb is close and the enemy is
    // not already on top of it.
    if (v.secondary.shots <= 1 && !stalled) {
      const o = this._nearest(points, 'orb');
      if (o) {
        const distO = Math.hypot(o.x - v.pos.x, o.z - v.pos.z);
        if (orbHuntAllowed(distE, distO) &&
            orbHuntWanted(v.secondary.shots, distO, distE)) {
          this.pickupTarget = { x: o.x, z: o.z, kind: 'orb' };
          this.pickupUntil = this.time + 12;
          this.mode = 'orb';
          this.tx = o.x;
          this.tz = o.z;
          return;
        }
      }
    }
    // Stall escalation: long no-damage + far enemy = route via an
    // open-ground node toward the enemy (platform pathing failure).
    if (this.time - this.lastDamageT > 16 && distE > 25) {
      if (!this.stallWp || this.time >= this.stallWpUntil ||
          Math.hypot(this.stallWp.x - v.pos.x, this.stallWp.z - v.pos.z) < 10) {
        this.stallWp = pickStallWaypoint(v.pos.x, v.pos.z, e.pos.x, e.pos.z);
        this.stallWpUntil = this.time + 7;
      }
      if (this.stallWp) {
        this.mode = 'fight'; this.tx = this.stallWp.x; this.tz = this.stallWp.z; return;
      }
    } else {
      this.stallWp = null;
    }
    this.mode = 'fight';
    // Aim at the enemy's near-future position.
    const lead = clamp(distE / 55, 0, 0.55);
    this.tx = e.pos.x + Math.sin(e.heading) * e.speed * lead;
    this.tz = e.pos.z + Math.cos(e.heading) * e.speed * lead;
  }

  // Same vertical test world.js applies before a box can collide with
  // this vehicle (kept in step with verticalOverlap there): a box the
  // car passes UNDER (overpass deck) or that sits below its deck does
  // not block its route.
  _vertHit(c) {
    const v = this.v;
    const top = c.center.y + c.size.y / 2;
    const bot = c.center.y - c.size.y / 2;
    return v.pos.y < top - 0.35 && v.pos.y + v.height > bot + 0.15;
  }

  // Line of sight to the enemy: no solid box on the segment and on
  // roughly the same level. Aggression goes up, but shots are not
  // wasted into walls or at a car on a deck overhead.
  _hasLineOfSight() {
    const v = this.v;
    const e = this.e;
    if (Math.abs(e.pos.y - v.pos.y) > 3.5) return false;
    for (const c of BOXES) {
      if (!this._vertHit(c)) continue;
      if (segBoxEntry(v.pos.x, v.pos.z, e.pos.x, e.pos.z, c, 0.1)) return false;
    }
    return true;
  }

  // Is a candidate route-around corner usable? It must sit inside the
  // arena and outside every OTHER box expanded by a smaller margin
  // (so the waypoint itself is never inside a second obstacle).
  _cornerClear(x, z, selfBox) {
    const v = this.v;
    if (x < BOUNDS.minX + 4 || x > BOUNDS.maxX - 4 || z < BOUNDS.minZ + 4 || z > BOUNDS.maxZ - 4) return false;
    const m = v.halfW + 0.55;
    for (const c of BOXES) {
      if (c === selfBox || !this._vertHit(c)) continue;
      let lx = x - c.center.x;
      let lz = z - c.center.z;
      if (c.rotationY) {
        const cos = Math.cos(-c.rotationY);
        const sin = Math.sin(-c.rotationY);
        const tx = lx * cos - lz * sin;
        lz = lx * sin + lz * cos;
        lx = tx;
      }
      if (Math.abs(lx) <= c.size.x / 2 + m && Math.abs(lz) <= c.size.z / 2 + m) return false;
    }
    return true;
  }

  // Round 15 route-around: if the straight line from the car to its
  // current target crosses a solid box, set a waypoint around the
  // blocking box's nearer corner (box expanded by halfW + 1.05, corner
  // pushed a little further out along the entry face) so the car flows
  // around the obstacle instead of grinding along its face. Runs on
  // the replan cadence. Three cases, in priority order:
  //  1. KEEP: an existing waypoint whose path is still clear and whose
  //     target line is still blocked is kept as-is (the first battle
  //     diag showed the waypoint flip-flopping between two boxes'
  //     corners on alternate replans, dragging the car in circles).
  //  2. TOUCHING: the car is already inside a box's expanded margin
  //     (pressed on its face — the segment test proper skips such
  //     boxes, which left the planner steering along the very face
  //     the car was grinding on, toward a distant box's corner). The
  //     waypoint becomes the nearest corner of THAT box: drive to the
  //     end of the wall you are pressed on, then around it.
  //  3. BLOCKED AHEAD: the first box the target segment enters.
  _updateDetour() {
    const v = this.v;
    // Recovery owns the car; a waypoint chosen before/during a wedge
    // is stale afterwards and was one route back into the same wall.
    // Clear it so the first replan after escape routes fresh.
    if (this.recState !== 0) { this.navActive = false; this.navBox = null; return; }
    const dx = this.tx - v.pos.x;
    const dz = this.tz - v.pos.z;
    // Close targets used to skip route-around entirely, so an enemy
    // or pickup just behind a container meant driving straight into
    // the wall, reversing, and repeating (Aaron, Jan 2). Route
    // around at any range; use a tighter margin up close so ordinary
    // close combat near a corner does not trigger needless detours.
    const distT = Math.hypot(dx, dz);
    const m = v.halfW + (distT < 13 ? 0.25 : 1.05);
    if (this.navActive) {
      const nd = Math.hypot(this.navX - v.pos.x, this.navZ - v.pos.z);
      if (nd >= 3.2) {
        let pathBlocked = false;
        for (const c of BOXES) {
          if (!this._vertHit(c)) continue;
          if (segBoxEntry(v.pos.x, v.pos.z, this.navX, this.navZ, c, v.halfW + 0.55)) { pathBlocked = true; break; }
        }
        if (!pathBlocked) {
          let directBlocked = false;
          for (const c of BOXES) {
            if (!this._vertHit(c)) continue;
            if (segBoxEntry(v.pos.x, v.pos.z, this.tx, this.tz, c, m)) { directBlocked = true; break; }
          }
          // Keep the waypoint while the direct line is blocked, and
          // for a short commitment window even if it momentarily
          // clears (moving enemy): dropping and re-picking a corner
          // on alternate replans is the back-and-forth wall loop.
          if (directBlocked || this.time < this.navCommitUntil) return;
        }
      }
    }
    let blocker = null;
    let hit = null;
    // Case 2: a box whose expanded margin the car is already inside —
    // its nearest face (from inside) becomes the synthetic entry face.
    let insideDepth = Infinity;
    for (const c of BOXES) {
      if (!this._vertHit(c)) continue;
      let lx = v.pos.x - c.center.x;
      let lz = v.pos.z - c.center.z;
      if (c.rotationY) {
        const cos = Math.cos(-c.rotationY);
        const sin = Math.sin(-c.rotationY);
        const tx2 = lx * cos - lz * sin;
        lz = lx * sin + lz * cos;
        lx = tx2;
      }
      const hx = c.size.x / 2 + m;
      const hz = c.size.z / 2 + m;
      if (Math.abs(lx) >= hx || Math.abs(lz) >= hz) continue;
      const faces = [
        { d: lx + hx, axis: 0, sign: -1 },
        { d: hx - lx, axis: 0, sign: 1 },
        { d: lz + hz, axis: 1, sign: -1 },
        { d: hz - lz, axis: 1, sign: 1 },
      ];
      let f = faces[0];
      for (const g of faces) if (g.d < f.d) f = g;
      if (f.d < insideDepth) {
        insideDepth = f.d;
        blocker = c;
        hit = { t: 0, axis: f.axis, sign: f.sign, hx, hz };
      }
    }
    // Case 3: first box the target segment enters.
    if (!blocker) {
      for (const c of BOXES) {
        if (!this._vertHit(c)) continue;
        const h = segBoxEntry(v.pos.x, v.pos.z, this.tx, this.tz, c, m);
        if (h && (!hit || h.t < hit.t)) { blocker = c; hit = h; }
      }
    }
    if (!blocker) { this.navActive = false; this.navBox = null; return; }
    if (this.navActive && this.navBox === blocker && this._cornerClear(this.navX, this.navZ, blocker)) {
      return; // same box, same corner still good — keep it
    }
    // The two corners of the expanded box on the entry face, pushed
    // further out along the face normal, in the box's local frame.
    // The standoff is 2.2, not a token 0.7: the waypoint protects the
    // car's CENTRE, but the car steers toward it nose-first, and the
    // staged diag showed the nose (halfL ahead of the centre) dipping
    // into the real box's face while the centre was still short of
    // the corner line — light clips on the thin barrier and the
    // barrel cluster just past the staged container. The extra
    // standoff starts the turn early enough for the nose to clear.
    // Corner candidates at two standoffs: if the near corner sits
    // inside a neighbouring obstacle in dense clutter, the wider
    // corner may still be clear instead of giving up on routing
    // entirely and steering straight into the wall.
    const cands = [];
    if (hit.axis === 0) {
      for (const out of [2.2, 5.0]) {
        const lx = hit.sign * (hit.hx + out);
        cands.push([lx, -hit.hz], [lx, hit.hz]);
      }
    } else {
      for (const out of [2.2, 5.0]) {
        const lz = hit.sign * (hit.hz + out);
        cands.push([-hit.hx, lz], [hit.hx, lz]);
      }
    }
    let best = null;
    let bestCost = Infinity;
    for (const [lx, lz] of cands) {
      let wx = lx;
      let wz = lz;
      if (blocker.rotationY) {
        const cos = Math.cos(blocker.rotationY);
        const sin = Math.sin(blocker.rotationY);
        wx = lx * cos - lz * sin;
        wz = lx * sin + lz * cos;
      }
      wx += blocker.center.x;
      wz += blocker.center.z;
      if (!this._cornerClear(wx, wz, blocker)) continue;
      const headingDiff = wrapAngle(Math.atan2(wx - v.pos.x, wz - v.pos.z) - v.heading);
      const cost = waypointCost(
        Math.hypot(wx - v.pos.x, wz - v.pos.z),
        Math.hypot(this.tx - wx, this.tz - wz),
        headingDiff,
      );
      if (cost < bestCost) { bestCost = cost; best = [wx, wz]; }
    }
    if (!best) { this.navActive = false; this.navBox = null; return; }
    this.navActive = true;
    this.navBox = blocker;
    this.navX = best[0];
    this.navZ = best[1];
    this.navCommitUntil = this.time + 1.4;
    const ndx = this.tx - best[0];
    const ndz = this.tz - best[1];
    const ndl = Math.hypot(ndx, ndz) || 1;
    this.navDirX = ndx / ndl;
    this.navDirZ = ndz / ndl;
  }

  // Round 15 whiskers: SEGMENT probes from the car's nose along the
  // front-centre and both front corners (offset ±(halfW + 0.35)), out
  // to a speed-scaled look-ahead. Each probe reports blocked / blocked-
  // near (entry within the near distance). Segments, not point rings:
  // the staged diag proved a thin obstacle (the 1.2-deep barrier just
  // past the staged container) falls BETWEEN two point rings and is
  // never seen — a segment entry test (segBoxEntry, the same math as
  // the route-around) cannot skip over it. Wedges and the perimeter
  // are still point-tested at the probe end and at the near distance
  // (driveBlocked). Returns a steering bias: a blocked side pushes
  // the steer AWAY from that side; a blocked centre steers toward the
  // side with the FEWER blocked probes, re-scored every frame (the
  // first version's sticky avoidSide memory, in dense clutter where
  // the centre is blocked for seconds at a time, saturated the steer
  // and drove the car in donuts — memory now only breaks exact ties).
  // Caller runs this only in normal driving (recState 0): recovery
  // owns the steering while it reverses AND while it drives to its
  // escape point. No allocations: probe results are packed numbers.
  _probeRay(ox, oz, dx, dz, far, nearD) {
    // Returns 0 = clear, 1 = blocked far, 2 = blocked near.
    const v = this.v;
    const sx = v.pos.x + ox;
    const sz = v.pos.z + oz;
    const ex = sx + dx * far;
    const ez = sz + dz * far;
    let code = 0;
    for (const c of BOXES) {
      if (!this._vertHit(c)) continue;
      const h = segBoxEntry(sx, sz, ex, ez, c, 0.15);
      if (h) {
        if (h.t * far < nearD) return 2;
        code = 1;
      }
    }
    if (code === 0 && driveBlocked(ex, ez, v.pos.y, v.height, v.pos.x, v.pos.z)) code = 1;
    if (code < 2 && driveBlocked(sx + dx * nearD, sz + dz * nearD, v.pos.y, v.height, v.pos.x, v.pos.z)) code = 2;
    return code;
  }

  _avoidSteer() {
    const v = this.v;
    const fx = Math.sin(v.heading);
    const fz = Math.cos(v.heading);
    const rx = fz; // vehicle right (world.js convention)
    const rz = -fx;
    const sp = Math.abs(v.speed);
    const far = clamp(v.halfL + 2.6 + sp * 0.42, 8.5, 19);
    const nearD = Math.max(v.halfL + 2.4, far * 0.52);
    const lat = v.halfW + 0.35;
    const nx = fx * v.halfL; // nose offset from centre
    const nz = fz * v.halfL;
    const C = this._probeRay(nx, nz, fx, fz, far, nearD);
    const L = this._probeRay(nx - rx * lat, nz - rz * lat, fx, fz, far, nearD);
    const R = this._probeRay(nx + rx * lat, nz + rz * lat, fx, fz, far, nearD);
    let avoid = 0;
    if (L === 2) avoid += 0.8; else if (L === 1) avoid += 0.35;
    if (R === 2) avoid -= 0.8; else if (R === 1) avoid -= 0.35;
    if (C > 0) {
      const dl = this._probeRay(nx, nz, Math.sin(v.heading - 0.55), Math.cos(v.heading - 0.55), far, nearD);
      const dr = this._probeRay(nx, nz, Math.sin(v.heading + 0.55), Math.cos(v.heading + 0.55), far, nearD);
      const scoreL = (L === 2 ? 2 : 0) + (L > 0 ? 1 : 0) + (dl > 0 ? 1 : 0);
      const scoreR = (R === 2 ? 2 : 0) + (R > 0 ? 1 : 0) + (dr > 0 ? 1 : 0);
      if (scoreL < scoreR) this.avoidSide = -1;
      else if (scoreR < scoreL) this.avoidSide = 1;
      avoid += this.avoidSide * (C === 2 ? 1.0 : 0.55);
    }
    return clamp(avoid, -1, 1);
  }

  _resetAnchor() {
    this.anchorX = this.v.pos.x;
    this.anchorZ = this.v.pos.z;
    this.lastX = this.v.pos.x;
    this.lastZ = this.v.pos.z;
    this.pathDist = 0;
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
    this.navActive = false; // round 15: recovery owns the car until clear
    this.navBox = null;
    this.hitTimes.length = 0;
    this.recState = 1;
    this.recT = 0.95 + (this.wedgeCount - 1) * 0.3;
    this.reverseUntil = performance.now() / 1000 + this.recT;
    this.stuckT = 0;
    this._resetAnchor();
  }

  // Wedge detection + recovery state machine. Detection is by POSITION
  // progress over a fixed window (speedBrain.progressVerdict): if the
  // car nets under 6.4 units of displacement in 1.6 s — creeping or
  // grinding along a face counts, it no longer resets the timer by
  // displacing 3 units — or is effectively stationary for 1.0 s, it
  // is wedged, no matter what its wheel speed says.
  _updateRecovery(dt) {
    const v = this.v;
    if (this.anchorInit) {
      this.pathDist += Math.hypot(v.pos.x - this.lastX, v.pos.z - this.lastZ);
    }
    this.lastX = v.pos.x;
    this.lastZ = v.pos.z;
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
    // Round 15 contact escalation: repeated hard obstacle hits while
    // driving normally count as a wedge even when the position
    // detector sees "progress" — the battle diag showed a car creeping
    // along a face at ~3 u/s for 30 s, displacing just enough to keep
    // the position detector quiet while hitting the wall ~5 times a
    // second. Three hits inside 2.5 s hands the car to the recovery
    // backstop. Hits are only counted in normal driving; recovery
    // periods just keep the seen-marker current.
    if (this.recState === 0) {
      const lh = v.lastWallHit;
      if (lh !== this.lastHitSeen) {
        this.lastHitSeen = lh;
        this.hitTimes.push(this.time);
        if (this.hitTimes.length > 5) this.hitTimes.shift();
      }
      while (this.hitTimes.length && this.time - this.hitTimes[0] > 2.5) this.hitTimes.shift();
      if (this.hitTimes.length >= 3) {
        this.hitTimes.length = 0;
        this._startRecovery();
        return;
      }
    } else {
      this.lastHitSeen = v.lastWallHit;
    }
    if (!this.anchorInit) this._resetAnchor();
    const adist = Math.hypot(v.pos.x - this.anchorX, v.pos.z - this.anchorZ);
    this.progT += dt;
    const verdict = progressVerdict(this.progT, adist, this.pathDist);
    if (verdict === 'stuck') {
      this._startRecovery();
    } else if (verdict === 'ok') {
      this._resetAnchor();
    }
  }

  update(dt) {
    const v = this.v;
    const e = this.e;
    const now = performance.now() / 1000;
    const inp = v.input;
    if (!v.alive) {
      inp.steer = 0; inp.reverse = false; inp.mg = false; inp.secondary = false; inp.special = false;
      inp.targetSpeed = null; inp.accelRate = null;
      this.desiredSpeed = 0;
      return;
    }
    this.time += dt;
    // Anti-stall bookkeeping: any hp change (damage or heal) counts
    // as action; a heal starts a health re-hunt cooldown.
    if (this.prevHp != null) {
      // Only MEANINGFUL damage resets the stall timer: occasional
      // -6 MG ticks during a 150s separation kept resetting it
      // (cloud visual, battle 1 heal-loop at a barrier).
      if (this.prevHp - this.v.hp >= 30 || this.prevEnemyHp - this.e.hp >= 30) this.lastDamageT = this.time;
      if (this.v.hp > this.prevHp + 50) {
        // A heal is NOT action for the stall timer (visual test:
        // heal reset + travel = 25-35s separations). It starts a
        // longer re-hunt cooldown instead.
        this.healthCooldownUntil = this.time + 30;
      }
    }
    this.prevHp = this.v.hp;
    this.prevEnemyHp = this.e.hp;
    this.thinkCd -= dt;
    if (this.thinkCd <= 0) {
      this.thinkCd = 0.15;
      this._replan();
      this._updateDetour();
    }
    this._updateRecovery(dt);
    if (this.recState === 2) {
      // Escape drive overrides the hunt target until the car is clear.
      this.tx = this.escX;
      this.tz = this.escZ;
    } else if (this.recState === 0 && this.navActive) {
      // Round 15: route-around waypoint overrides the hunt target
      // until the car reaches it; the next replan then re-checks
      // whether the direct line has cleared. Clearing at 5 units
      // cut the corner back into the box (back-and-forth wall loop,
      // Aaron Jan 2): hold the waypoint until the car is within
      // 3.2 units or has actually passed it along the route.
      const nd = Math.hypot(this.navX - v.pos.x, this.navZ - v.pos.z);
      const passed = (this.navX - v.pos.x) * this.navDirX +
        (this.navZ - v.pos.z) * this.navDirZ < 0;
      if (nd < 3.2 || (passed && nd < 7)) {
        this.navActive = false;
        this.navBox = null;
      } else {
        this.tx = this.navX;
        this.tz = this.navZ;
      }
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

    // Round 15 whisker avoidance (replaces the old single centre probe
    // at a fixed 9.5 units): corner/centre probes in near + far rings,
    // biasing the steer away from blocked sides BEFORE contact. Only
    // in normal driving: recovery owns the steering while it reverses
    // (recState 1) AND while it drives to its escape point (recState
    // 2) — the first staging trace showed whisker bias fighting the
    // escape drive into donuts in clutter.
    let avoid = 0;
    if (this.recState === 0) {
      avoid = this._avoidSteer();
      steer = clamp(steer + avoid, -1, 1);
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

    // Weapons geometry (also feeds the speed brain's fight distance).
    const edx = e.pos.x - v.pos.x;
    const edz = e.pos.z - v.pos.z;
    const distE = Math.hypot(edx, edz);

    // Speed brain: desired speed for this frame's situation, with the
    // slow AI acceleration cap. While reversing out of a wedge the
    // reverse branch owns the speed; the desired speed is parked at
    // 0 so the car re-accelerates slowly once it drives forwards
    // again instead of launching.
    this.desiredSpeed = reversing ? 0 : desiredSpeed({
      mode: this.mode,
      distTarget: distT,
      angleDiff: diff,
      avoid,
      distEnemy: distE,
      navActive: this.recState === 0 && this.navActive,
      escaping: this.recState === 2,
    });
    inp.targetSpeed = this.desiredSpeed;
    inp.accelRate = AI_ACCEL_RATE;
    const diffE = wrapAngle(Math.atan2(edx, edz) - v.heading);
    // Attack aggression (Aaron, Jan 2 2027): shoot far more often and
    // from further out, not only when close and dead-on. Main gun
    // reaches 85 units with a range-scaled angle tolerance; the
    // line-of-sight gate keeps the extra fire aimed at the enemy
    // instead of into containers.
    const los = e.alive && this._hasLineOfSight();
    inp.mg = los && distE < 85 && Math.abs(diffE) < mgAngleTolerance(distE); // fires at ram range and while backing out, enemy ahead
    if (e.alive && this.secCd <= 0 && v.secondary.shots > 0) {
      // Round 19: gates per typed secondary. Standard/power keep the
      // old missile gate (straight forward — the enemy must be ahead).
      // Homing gets a wider gate because it curves after launch.
      // Mines are DROPPED, not fired: drop one when the enemy is
      // close BEHIND (|diffE| near PI) so he runs over it.
      const t = v.secondary.type;
      if ((t === 'standard' || t === 'power') && los && distE > 6 && distE < 72 && Math.abs(diffE) < 0.45) {
        this.secPulse = 0.06;
        this.secCd = 0.9;
      } else if (t === 'homing' && distE > 8 && distE < 80 && Math.abs(diffE) < 0.7) {
        this.secPulse = 0.06;
        this.secCd = 0.9;
      } else if (t === 'napalm' && los && distE < 34 && Math.abs(diffE) < 0.5) {
        this.secPulse = 0.06;
        this.secCd = 0.9;
      } else if (t === 'mine' && distE < 20 && Math.abs(diffE) > 2.4) {
        this.secPulse = 0.06;
        this.secCd = 0.9;
      }
    }
    if (los && this.specCd <= 0 && v.specialCharges > 0 && distE < 60 && Math.abs(diffE) < (distE < 14 ? 0.85 : 0.55)) {
      if (Math.random() < 0.9) this.specPulse = 0.06;
      this.specCd = 3 + Math.random() * 3;
    }
    this.secPulse -= dt;
    this.specPulse -= dt;
    inp.secondary = this.secPulse > 0;
    inp.special = this.specPulse > 0;
  }
}
