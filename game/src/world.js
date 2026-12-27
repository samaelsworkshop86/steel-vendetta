// World queries over the Arena 1 module data (maps/arena-1 export, used as-is).
// The engine reads the arena's exported colliders / surface helpers and adds
// only gameplay-side queries: height-aware surface following and circle
// collision for the vehicles.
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
 * Drivable surface height at (x, z) for a body currently at refY.
 * Picks the highest surface that is not more than stepUp above refY, so a
 * vehicle under the overpass stays on the ground while one driving up a
 * ramp or onto a deck follows that surface, and one leaving a deck falls.
 */
export function surfaceYAt(x, z, refY) {
  const stepUp = 1.7;
  let best = BOUNDS.floorY;
  for (const r of RAMP_COLLIDERS) {
    const ry = getRampSurfaceY(r, x, z);
    if (ry !== null && ry > best && ry <= refY + stepUp) best = ry;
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

export function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
