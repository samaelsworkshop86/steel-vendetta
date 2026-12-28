// World queries over the Arena 1 module data (maps/arena-1 export, used as-is).
// The engine reads the arena's exported colliders / surface helpers and adds
// only gameplay-side queries: height-aware surface following and vehicle
// collision.
//
// FIX ROUND 12 (engine collision fixes E1–E4, answering collider-audit):
//  E1 — the perimeter clamp no longer adds a flat +2.2 margin; it clamps the
//       vehicle's oriented box against the actual bounds, so a car can run
//       with its flank visually at the wall.
//  E2 — vehicles collide as an ORIENTED BOX (halfW × halfL, rotated by
//       heading) fitted to their real visual footprint, not an oversized
//       circle. 2D SAT against the (possibly rotated) AABB colliders.
//  E3 — ramp wedges are solid from their SIDE faces and their high edge:
//       a vehicle below the slope surface is pushed out of the wedge
//       footprint instead of sinking into the wedge body.
//  E4 — surfaceYAt no longer adopts a wedge's height when the vehicle
//       crosses INTO the footprint through a side face (the pop-up step);
//       wedge height is adopted only on entry over the low/high run edges,
//       or while already inside. Callers pass the previous position as
//       `move` ({px, pz}) to enable the check.
import {
  ARENA_BOUNDS,
  BOX_COLLIDERS,
  RAMP_COLLIDERS,
  getRampSurfaceY,
} from '../lib/arena/arena1.js';

export const BOUNDS = ARENA_BOUNDS;
export const BOXES = BOX_COLLIDERS;

const DECKS = BOX_COLLIDERS.filter((c) => c.drivableSurface);

/**
 * Which footprint edge does the segment (px,pz)->(x,z) enter ramp r
 * through? (x,z) is inside the footprint, (px,pz) outside. Returns
 * 'side' | 'run' | null (degenerate). The two faces perpendicular to the
 * climb axis are the run edges (low/high); the other two are sides.
 */
function rampEntryEdge(r, x, z, px, pz) {
  const dx = x - px;
  const dz = z - pz;
  let tEnter = -Infinity;
  let edge = null;
  if (dx > 1e-9) { const t = (r.minX - px) / dx; if (t > tEnter) { tEnter = t; edge = 'minX'; } }
  else if (dx < -1e-9) { const t = (r.maxX - px) / dx; if (t > tEnter) { tEnter = t; edge = 'maxX'; } }
  if (dz > 1e-9) { const t = (r.minZ - pz) / dz; if (t > tEnter) { tEnter = t; edge = 'minZ'; } }
  else if (dz < -1e-9) { const t = (r.maxZ - pz) / dz; if (t > tEnter) { tEnter = t; edge = 'maxZ'; } }
  if (!edge) return null;
  const runEdges = r.axis === 'x' ? ['minX', 'maxX'] : ['minZ', 'maxZ'];
  return runEdges.includes(edge) ? 'run' : 'side';
}

/**
 * Drivable surface height at (x, z) for a body currently at refY.
 * Picks the highest surface that is not more than stepUp above refY, so a
 * vehicle under the overpass stays on the ground while one driving up a
 * ramp or onto a deck follows that surface, and one leaving a deck falls.
 * `move` (optional, {px, pz} = the body's previous position) enables the
 * E4 side-entry gate for ramps.
 */
export function surfaceYAt(x, z, refY, move) {
  const stepUp = 1.7;
  let best = BOUNDS.floorY;
  for (const r of RAMP_COLLIDERS) {
    const ry = getRampSurfaceY(r, x, z);
    if (ry === null || ry <= best || ry > refY + stepUp) continue;
    if (move) {
      const wasIn = move.px >= r.minX && move.px <= r.maxX && move.pz >= r.minZ && move.pz <= r.maxZ;
      if (!wasIn && rampEntryEdge(r, x, z, move.px, move.pz) === 'side') continue;
    }
    best = ry;
  }
  for (const d of DECKS) {
    if (x >= d.min.x && x <= d.max.x && z >= d.min.z && z <= d.max.z) {
      const top = d.center.y + d.size.y / 2;
      if (top > best && top <= refY + stepUp) best = top;
    }
  }
  return best;
}

/** True when the vertical span [y, y+height] overlaps the box's span. */
function verticalOverlap(c, y, height) {
  const top = c.center.y + c.size.y / 2;
  const bot = c.center.y - c.size.y / 2;
  return y < top - 0.35 && y + height > bot + 0.15;
}

/**
 * Push a circle (pos.x/pos.z, radius) out of every solid box collider it
 * overlaps vertically. Mutates pos. Returns true if any push happened.
 * Retained unchanged from the pre-round-12 engine; vehicles no longer use
 * it (they use collideVehicle below).
 */
export function collideCircle(pos, radius, y, height) {
  let hit = false;
  for (const c of BOX_COLLIDERS) {
    if (!verticalOverlap(c, y, height)) continue;
    const dx = pos.x - c.center.x;
    const dz = pos.z - c.center.z;
    let lx = dx;
    let lz = dz;
    if (c.rotationY) {
      const cos = Math.cos(-c.rotationY);
      const sin = Math.sin(-c.rotationY);
      lx = dx * cos - dz * sin;
      lz = dx * sin + dz * cos;
    }
    const hx = c.size.x / 2 + radius;
    const hz = c.size.z / 2 + radius;
    if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
      const px = hx - Math.abs(lx);
      const pz = hz - Math.abs(lz);
      if (px < pz) lx = lx < 0 ? -hx : hx;
      else lz = lz < 0 ? -hz : hz;
      if (c.rotationY) {
        const cos = Math.cos(c.rotationY);
        const sin = Math.sin(c.rotationY);
        pos.x = c.center.x + (lx * cos - lz * sin);
        pos.z = c.center.z + (lx * sin + lz * cos);
      } else {
        pos.x = c.center.x + lx;
        pos.z = c.center.z + lz;
      }
      hit = true;
    }
  }
  // Safety clamp inside the arena bounds (perimeter walls are colliders too).
  const m = radius + 2.2;
  if (pos.x < BOUNDS.minX + m) pos.x = BOUNDS.minX + m;
  if (pos.x > BOUNDS.maxX - m) pos.x = BOUNDS.maxX - m;
  if (pos.z < BOUNDS.minZ + m) pos.z = BOUNDS.minZ + m;
  if (pos.z > BOUNDS.maxZ - m) pos.z = BOUNDS.maxZ - m;
  return hit;
}

// ---------------------------------------------------------------------------
// Round 12: oriented-box vehicle collision (E1–E3).
// Vehicle frame: forward f = (sin h, cos h) with half-extent halfL,
// right r = (cos h, -sin h) with half-extent halfW.
// ---------------------------------------------------------------------------

/** SAT overlap of the vehicle OBB against one box collider; pushes pos out
 *  along the minimum-penetration axis. Returns true on a push.
 *  `surfY` is the drivable-surface height at the vehicle's centre: a
 *  drivable deck slab whose underside is at/below that surface is the
 *  floor the vehicle is riding onto (ramp→deck seam), not a wall — the
 *  2D footprint test cannot express "the nose is already on the deck
 *  surface", so without this the deck's leading face stalls every climb
 *  0.35 short of the seam (measured: pickup held at the overpass seam,
 *  centre x=-35.3, deck face -32, surface 4.54 vs deck top 5.2). */
function collideOBBWithBox(pos, halfW, halfL, fx, fz, rx, rz, c, y, height, surfY) {
  if (c.drivableSurface && surfY !== undefined && surfY >= c.center.y - c.size.y / 2 - 0.35) return false;
  if (!verticalOverlap(c, y, height)) return false;
  // Centre delta and vehicle axes, in the box's local frame.
  let dx = pos.x - c.center.x;
  let dz = pos.z - c.center.z;
  let ax = fx; let az = fz; // vehicle forward in box frame
  let bx = rx; let bz = rz; // vehicle right in box frame
  if (c.rotationY) {
    const cosB = Math.cos(-c.rotationY);
    const sinB = Math.sin(-c.rotationY);
    const tdx = dx * cosB - dz * sinB; dz = dx * sinB + dz * cosB; dx = tdx;
    const tax = ax * cosB - az * sinB; az = ax * sinB + az * cosB; ax = tax;
    const tbx = bx * cosB - bz * sinB; bz = bx * sinB + bz * cosB; bx = tbx;
  }
  const hx = c.size.x / 2;
  const hz = c.size.z / 2;
  // Candidate separating axes: box X, box Z, vehicle forward, vehicle right.
  const axes = [[1, 0], [0, 1], [ax, az], [bx, bz]];
  let minPen = Infinity;
  let pushX = 0; let pushZ = 0;
  for (const [ux, uz] of axes) {
    const d = dx * ux + dz * uz;
    const rBox = hx * Math.abs(ux) + hz * Math.abs(uz);
    const rVeh = halfL * Math.abs(ax * ux + az * uz) + halfW * Math.abs(bx * ux + bz * uz);
    const pen = rBox + rVeh - Math.abs(d);
    if (pen <= 0) return false; // separated on this axis
    if (pen < minPen) {
      minPen = pen;
      const s = d < 0 ? -1 : 1;
      pushX = ux * s * pen;
      pushZ = uz * s * pen;
    }
  }
  dx += pushX;
  dz += pushZ;
  if (c.rotationY) {
    const cos = Math.cos(c.rotationY);
    const sin = Math.sin(c.rotationY);
    pos.x = c.center.x + (dx * cos - dz * sin);
    pos.z = c.center.z + (dx * sin + dz * cos);
  } else {
    pos.x = c.center.x + dx;
    pos.z = c.center.z + dz;
  }
  return true;
}

/** E3: a ramp wedge is solid from its two side faces and its high edge.
 *  The test is driven by where the vehicle's CENTRE sits relative to the
 *  footprint:
 *   - centre outside across a SIDE face: if the vehicle is below the wedge
 *     surface at that climb position, it is pushed back out that same side.
 *   - centre outside beyond the HIGH edge: same, out the high edge (the
 *     low edge never blocks — that is where the ramp is mounted).
 *   - centre INSIDE the footprint: the vehicle is on the run and surface
 *     following owns its height — no push, UNLESS it is buried a full unit
 *     below the surface (an impossible state in normal play, e.g. it was
 *     shoved in sideways), in which case it is ejected by the smallest
 *     exit. The 1.0 tolerance is deliberate: a vehicle mounting the ramp
 *     legitimately lags the centre-surface by a frame of slope rise. */
function collideWedgeSide(pos, halfW, halfL, fx, fz, rx, rz, r, y) {
  const alongX = r.axis === 'x';
  const sMin = alongX ? r.minX : r.minZ;
  const sMax = alongX ? r.maxX : r.maxZ;
  const cMin = alongX ? r.minZ : r.minX;
  const cMax = alongX ? r.maxZ : r.maxX;
  const s = alongX ? pos.x : pos.z;
  const c = alongX ? pos.z : pos.x;
  // OBB projected extents on the world axes → along climb / cross axes.
  const ex = halfW * Math.abs(rx) + halfL * Math.abs(fx);
  const ez = halfW * Math.abs(rz) + halfL * Math.abs(fz);
  const es = alongX ? ex : ez;
  const ec = alongX ? ez : ex;
  if (s + es <= sMin || s - es >= sMax || c + ec <= cMin || c - ec >= cMax) return false;
  // Slope surface height at the (clamped) centre climb position.
  const sc = s < sMin ? sMin : s > sMax ? sMax : s;
  const run = sMax - sMin;
  const t = r.climbSign === 1 ? (sc - sMin) / run : (sMax - sc) / run;
  const surfY = r.lowY + t * (r.highY - r.lowY);
  const lowIsMin = r.climbSign === 1;
  const beyondHigh = lowIsMin ? s > sMax : s < sMin;
  const beyondLow = lowIsMin ? s < sMin : s > sMax;
  let ns = s;
  let nc = c;
  if (c < cMin || c > cMax) {
    // Approaching across a side face.
    if (y >= surfY - 0.35) return false; // at/above the local surface
    nc = c < cMin ? cMin - ec : cMax + ec;
  } else if (beyondHigh) {
    // Facing the tall high-edge face from outside.
    if (y >= r.highY - 0.35) return false; // up on the deck — free to move
    ns = lowIsMin ? sMax + es : sMin - es;
  } else if (beyondLow) {
    return false; // mounting over the low edge — never blocks
  } else {
    // Centre inside the footprint: only the buried-eject applies.
    if (y >= surfY - 1.0) return false;
    const penCmin = c + ec - cMin;
    const penCmax = cMax + ec - c;
    const penHigh = lowIsMin ? sMax + es - s : s + es - sMin;
    const penLow = lowIsMin ? s + es - sMin : sMax + es - s;
    const m = Math.min(penCmin, penCmax, penHigh, penLow);
    if (m === penCmin) nc = cMin - ec;
    else if (m === penCmax) nc = cMax + ec;
    else if (m === penHigh) ns = lowIsMin ? sMax + es : sMin - es;
    else ns = lowIsMin ? sMin - es : sMax + es;
  }
  if (alongX) { pos.x = ns; pos.z = nc; } else { pos.z = ns; pos.x = nc; }
  return true;
}

/**
 * Collide a vehicle (oriented box at pos, rotated by heading) against all
 * box colliders, all ramp wedge sides, and the arena perimeter.
 * Mutates pos. Returns true if any push/clamp happened.
 */
export function collideVehicle(pos, halfW, halfL, heading, y, height, surfY) {
  const fx = Math.sin(heading);
  const fz = Math.cos(heading);
  const rx = fz;
  const rz = -fx;
  let hit = false;
  for (const c of BOX_COLLIDERS) {
    if (collideOBBWithBox(pos, halfW, halfL, fx, fz, rx, rz, c, y, height, surfY)) hit = true;
  }
  for (const r of RAMP_COLLIDERS) {
    if (collideWedgeSide(pos, halfW, halfL, fx, fz, rx, rz, r, y)) hit = true;
  }
  // E1: perimeter clamp driven by the OBB's own extents — no extra margin.
  const ex = halfW * Math.abs(rx) + halfL * Math.abs(fx);
  const ez = halfW * Math.abs(rz) + halfL * Math.abs(fz);
  if (pos.x < BOUNDS.minX + ex) { pos.x = BOUNDS.minX + ex; hit = true; }
  if (pos.x > BOUNDS.maxX - ex) { pos.x = BOUNDS.maxX - ex; hit = true; }
  if (pos.z < BOUNDS.minZ + ez) { pos.z = BOUNDS.minZ + ez; hit = true; }
  if (pos.z > BOUNDS.maxZ - ez) { pos.z = BOUNDS.maxZ - ez; hit = true; }
  return hit;
}

/**
 * Vehicle-vs-vehicle: SAT overlap of two OBBs. If they overlap, push each
 * half the minimum penetration along the contact axis (mutates both
 * positions). Returns { nx, nz, pen } (unit axis from a to b) or null.
 * a and b need { pos, heading, halfW, halfL }.
 */
export function collideVehiclePair(a, b) {
  const afx = Math.sin(a.heading); const afz = Math.cos(a.heading);
  const arx = afz; const arz = -afx;
  const bfx = Math.sin(b.heading); const bfz = Math.cos(b.heading);
  const brx = bfz; const brz = -bfx;
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const axes = [[afx, afz], [arx, arz], [bfx, bfz], [brx, brz]];
  let minPen = Infinity;
  let nx = 0; let nz = 0;
  for (const [ux, uz] of axes) {
    const d = dx * ux + dz * uz;
    const ra = a.halfL * Math.abs(afx * ux + afz * uz) + a.halfW * Math.abs(arx * ux + arz * uz);
    const rb = b.halfL * Math.abs(bfx * ux + bfz * uz) + b.halfW * Math.abs(brx * ux + brz * uz);
    const pen = ra + rb - Math.abs(d);
    if (pen <= 0) return null;
    if (pen < minPen) {
      minPen = pen;
      const s = d < 0 ? -1 : 1;
      nx = ux * s; nz = uz * s;
    }
  }
  const push = minPen / 2;
  a.pos.x -= nx * push; a.pos.z -= nz * push;
  b.pos.x += nx * push; b.pos.z += nz * push;
  return { nx, nz, pen: minPen };
}

/** Point-in-solid test used by projectiles and AI obstacle probes. */
export function pointBlocked(x, z, y, height) {
  for (const c of BOX_COLLIDERS) {
    if (!verticalOverlap(c, y, height)) continue;
    let lx = x - c.center.x;
    let lz = z - c.center.z;
    if (c.rotationY) {
      const cos = Math.cos(-c.rotationY);
      const sin = Math.sin(-c.rotationY);
      const tx = lx * cos - lz * sin;
      lz = lx * sin + lz * cos;
      lx = tx;
    }
    if (Math.abs(lx) <= c.size.x / 2 && Math.abs(lz) <= c.size.z / 2) return true;
  }
  return false;
}

/**
 * FIX ROUND 15 (AI driving probes): like pointBlocked, but answers the
 * question a DRIVER asks — "is there a wall-like face between where I
 * am (fromX, fromZ) and this point?" Differences from pointBlocked:
 *  - the perimeter counts as blocked (a probe point outside the arena
 *    bounds is a wall the vehicle would be clamped against);
 *  - ramp wedges: a probe point inside a wedge footprint is blocked
 *    only when the face the segment enters through is solid for a
 *    vehicle at height y — entry over the LOW run edge is drivable
 *    (not blocked, the car should climb the ramp, not dodge it), entry
 *    through a SIDE face or the HIGH edge is a wall unless the vehicle
 *    is already at that surface's height. This mirrors the
 *    collideWedgeSide rules (E3). A probe whose origin is already
 *    inside the footprint is never blocked by that wedge (surface
 *    following owns a car that is on the ramp).
 * Projectiles keep using pointBlocked — this helper is AI-only, which
 * is why it lives here as a separate export instead of changing
 * pointBlocked's semantics for combat.
 */
export function driveBlocked(x, z, y, height, fromX, fromZ) {
  if (pointBlocked(x, z, y, height)) return true;
  if (x < BOUNDS.minX + 0.5 || x > BOUNDS.maxX - 0.5 || z < BOUNDS.minZ + 0.5 || z > BOUNDS.maxZ - 0.5) return true;
  for (const r of RAMP_COLLIDERS) {
    if (x < r.minX || x > r.maxX || z < r.minZ || z > r.maxZ) continue;
    const fromIn = fromX >= r.minX && fromX <= r.maxX && fromZ >= r.minZ && fromZ <= r.maxZ;
    if (fromIn) continue;
    const edge = rampEntryEdge(r, x, z, fromX, fromZ);
    if (!edge) continue;
    if (edge === 'side') {
      const surfY = getRampSurfaceY(r, x, z);
      if (surfY !== null && y < surfY - 0.35) return true;
    } else {
      // Run edge: low end is the mounting edge (never blocks); the
      // high end is a tall face unless the vehicle is at deck height.
      let isLow;
      if (edge === 'minX') isLow = r.climbSign === 1;
      else if (edge === 'maxX') isLow = r.climbSign === -1;
      else if (edge === 'minZ') isLow = r.climbSign === 1;
      else isLow = r.climbSign === -1; // maxZ
      if (!isLow && y < r.highY - 0.35) return true;
    }
  }
  return false;
}

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
