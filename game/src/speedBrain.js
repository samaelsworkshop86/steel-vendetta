// Speed brain (Aaron / Johnny Five handoff, Jan 2 2027).
//
// Root cause of the AI circling: the vehicle accelerated to top speed
// (33) whenever it was not reversing, with no desired-speed concept and
// no braking. At 33 units/s and the vehicle's 1.8 rad/s maximum turn
// rate, the turning radius is about 18 units, so an AI car orbited
// targets and pickups instead of closing on them.
//
// This module is deliberately pure (no Babylon, no arena data) so the
// speed decisions can be exercised in a plain Node harness. The AI
// driver asks desiredSpeed() what speed the current situation calls
// for; the vehicle then moves its actual speed toward that number with
// managedSpeed(): SLOW acceleration (Aaron: the AI is supposed to
// accelerate slowly up to full speed so it has better control) and
// firmer braking, so easing off for a turn or a pickup is visible and
// happens before the car arrives, not after it overshoots.

export const TOP_SPEED = 33;

// AI acceleration cap, units/s^2. 0 -> 33 takes about 3.7 s. This is
// the slow ramp Aaron asked for; the old code reached near top speed
// in roughly a second. Player takeover does not use this cap.
export const AI_ACCEL_RATE = 9;

// Braking is deliberately stronger than acceleration: shedding speed
// for a sharp turn, a wall, or a close pickup has to happen inside the
// distance the whisker probes can see.
export const AI_BRAKE_RATE = 26;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

/**
 * Desired AI speed for the current driving situation.
 *
 * @param {object} s
 * @param {string} s.mode        'fight' | 'orb' | 'health' | 'cruise'
 * @param {number} s.distTarget  distance to the current steering target
 * @param {number} s.angleDiff   signed angle to that target, radians
 * @param {number} s.avoid       whisker avoidance bias, -1..1 (0 = clear)
 * @param {number} s.distEnemy   distance to the enemy vehicle
 * @param {boolean} s.navActive  steering target is a route-around waypoint
 * @param {boolean} s.escaping   driving to a wedge-recovery escape point
 * @returns {number} desired speed, 0..TOP_SPEED
 */
export function desiredSpeed(s) {
  const angle = Math.abs(s.angleDiff || 0);
  const distT = Math.max(0, s.distTarget || 0);

  // 1. Angle: the sharper the turn still to make, the slower the car
  //    must be going for its turning radius to close on the target
  //    instead of orbiting it. Straight ahead keeps full speed.
  //    ~10 deg -> 30, ~34 deg -> 23, ~57 deg -> 17, ~90 deg -> 8.
  let want = clamp(TOP_SPEED - angle * 16, 8, TOP_SPEED);

  // 2. Situation: how fast this kind of target should be approached.
  let situation;
  if (s.escaping) {
    // Recovery escape point: brisk enough to clear the obstacle, slow
    // enough to stop orbiting the escape point itself.
    situation = clamp(8 + distT * 0.8, 10, 24);
  } else if (s.navActive) {
    // Route-around waypoint is a pass-through corner, not a stop:
    // keep rolling around it, but do not take the corner at top speed.
    situation = clamp(8 + distT * 0.7, 11, 28);
  } else if (s.mode === 'orb' || s.mode === 'health') {
    // Pickup approach: taper with distance so the car arrives at the
    // 3.4-unit collection radius slow enough to actually hit it.
    // Visual test round 1 still saw approaches missed at the old
    // taper, so this is tighter: 20 out is ~17, 12 out is ~12, the
    // final approach is ~7-9 (turning radius ~4-5, inside the
    // collection radius instead of swinging past it).
    situation = clamp(4 + distT * 0.65, 7, TOP_SPEED);
  } else if (s.mode === 'cruise') {
    situation = 18;
  } else {
    // Fight: close hard from range, then settle to a fighting speed
    // near the enemy so the nose can stay on him for forward fire
    // instead of ramming past and circling. The floor stays high
    // enough that the car never turns timid.
    const distE = Math.max(0, s.distEnemy == null ? distT : s.distEnemy);
    situation = clamp(12 + distE * 0.6, 17, TOP_SPEED);
  }
  want = Math.min(want, situation);

  // 3. Obstacles: a strong whisker bias means something solid is in
  //    the near probe ring. Ease off while steering around it instead
  //    of arriving at the wall at full speed. Caps are firm because
  //    braking 33 -> 14 needs ~15 units, about the whiskers' far
  //    look-ahead at top speed: waiting for a near-ring block is
  //    already too late to shed the speed (visual test round 1).
  const avoid = Math.abs(s.avoid || 0);
  if (avoid >= 0.9) want = Math.min(want, 10);
  else if (avoid >= 0.55) want = Math.min(want, 14);
  else if (avoid >= 0.3) want = Math.min(want, 18);

  return clamp(want, 0, TOP_SPEED);
}

/**
 * Move actual speed toward desired speed for one frame.
 * Acceleration is capped at accelRate (the slow AI ramp); braking is
 * capped at brakeRate. Coming out of reverse, momentum is killed at
 * the brake rate so a recovery reverse does not leave the car rolling
 * backwards while it is trying to drive away forwards.
 */
export function managedSpeed(current, desired, dt, accelRate, brakeRate) {
  const target = clamp(desired, 0, TOP_SPEED);
  if (current < target) {
    const rate = current < 0 ? Math.max(accelRate, brakeRate) : accelRate;
    return Math.min(target, current + rate * dt);
  }
  if (current > target) {
    return Math.max(target, current - brakeRate * dt);
  }
  return current;
}

/**
 * Wedge/progress verdict over a fixed time window.
 *
 * The old detector reset its anchor whenever the car displaced 3
 * units, so a car CREEPING along a container face at ~3 units/s
 * reset the stuck timer forever — visual test round 1 watched one
 * grind for roughly 10 seconds. With the speed brain the car also
 * re-accelerates slowly after a wall hit, so hit-based escalation
 * fires less often. This verdict instead asks, over a full window:
 * did the car actually get anywhere?
 *
 * Normal driving clears it easily: even the slow acceleration ramp
 * covers ~11 units in the first 1.6 s, and a tight turn at the
 * minimum desired speed (8) nets ~7.5 units of displacement.
 * Creeping/grinding nets under 6.4 units (4 units/s) and is stuck.
 *
 * @returns {'wait'|'ok'|'stuck'}
 */
export function progressVerdict(windowTime, netDist, pathDist) {
  if (windowTime >= 1.0 && netDist < 1.2 && pathDist < 2.5) return 'stuck';
  if (windowTime < 1.6) return 'wait';
  return netDist < 6.4 ? 'stuck' : 'ok';
}

/**
 * Route-around waypoint cost. Distance alone can pick the corner
 * BEHIND the car when it is marginally shorter on paper, which is
 * one way the AI ended up driving back and forth into walls: reverse
 * out, re-aim at a corner behind/through the obstacle, hit it again.
 * Penalise the heading change needed to reach the waypoint so the
 * car keeps flowing around the side it is already committed to.
 */
export function waypointCost(distCar, distTarget, headingDiff) {
  return distCar + distTarget + Math.abs(headingDiff) * 9;
}

/**
 * Engagement guard: hunting a weapon orb must not preempt a fight
 * that is already happening. Visual test round 2 watched a car loop
 * the perimeter for ~90 s without engaging while it chased pickups.
 * A close orb (<=14) is still worth grabbing mid-fight.
 */
export function orbHuntAllowed(distEnemy, distOrb) {
  return !(distEnemy < 34 && distOrb > 14);
}

/**
 * Main-gun firing tolerance (radians off the enemy bearing) by range.
 * Aaron, Jan 2 2027: attack aggression up — they should be shooting
 * at each other far more often, not only when close and dead-on.
 * Wider up close (enemy fills the sights), tighter at long range.
 */
export function mgAngleTolerance(distEnemy) {
  // Ram range (Aaron, Jan 2 2027): cars ramming side-by-side were not
  // firing at all. Tolerance opens right up close (still forward
  // hemisphere — forward-fire lock holds), tapering with range.
  return Math.min(0.9, Math.max(0.18, 10 / Math.max(distEnemy, 1) + 0.12));
}

/**
 * Pickup hunting (Aaron, Jan 2 2027): low health finds health, empty
 * ammo finds weapon orbs, so they can continue the fight. Wider than
 * the old gates, still bounded so hunting does not replace fighting.
 */
export function healthHuntWanted(hp, distHealth, distEnemy) {
  if (hp < 700) return true; // critical: any range
  if (hp < 1300) return distHealth < 60 && distHealth < distEnemy * 1.25;
  if (hp < 1400) return distEnemy > 50 && distHealth < 45; // top up while separated
  return false;
}
export function orbHuntWanted(shots, distOrb, distEnemy) {
  if (shots === 0) return distOrb < distEnemy * 1.5 || distEnemy > 40;
  if (shots === 1) return distOrb < 32 && distEnemy > 22;
  return false;
}

/**
 * Anti-stall (Aaron, Jan 2 2027): battles dragged to 5-9 minutes via
 * separation + repeated healing. If no damage has happened for a
 * while, pickup detours stop and the cars hunt each other down.
 */
export function stallBreaker(noDamageSec) {
  return noDamageSec > 8;
}

/**
 * Stall escalation (visual test: 54-60s separations under the elevated
 * platform — timers fired, pathing did not re-engage). After a long
 * no-damage stretch, route via an open-ground node toward the enemy
 * instead of aiming through platform/container geometry.
 */
export const NAV_NODES = [
  [-102, -72], [-64, -42], [-18, -104], [24, -78], [104, -64],
  [-104, 18], [-46, -26], [0, 0], [40, 28], [90, 8],
  [-102, 98], [-50, 54], [50, 54], [-24, 102], [28, 102], [82, 100],
];
export function pickStallWaypoint(carX, carZ, enemyX, enemyZ) {
  let best = null;
  let bestCost = Infinity;
  for (const [x, z] of NAV_NODES) {
    const dCar = Math.hypot(x - carX, z - carZ);
    if (dCar < 14) continue; // already there; pick the next leg
    const cost = dCar + Math.hypot(x - enemyX, z - enemyZ);
    if (cost < bestCost) { bestCost = cost; best = { x, z }; }
  }
  return best;
}
