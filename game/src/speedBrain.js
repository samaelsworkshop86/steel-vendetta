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
    situation = clamp(9 + distT * 0.8, 12, 30);
  } else if (s.mode === 'orb' || s.mode === 'health') {
    // Pickup approach: taper with distance so the car arrives at the
    // 3.4-unit collection radius slow enough to actually hit it.
    // 30+ units out is still near full speed; 12 out is ~15; the
    // final approach is ~9.
    situation = clamp(6 + distT * 0.75, 8, TOP_SPEED);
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
  //    of arriving at the wall at full speed.
  const avoid = Math.abs(s.avoid || 0);
  if (avoid >= 0.9) want = Math.min(want, 13);
  else if (avoid >= 0.55) want = Math.min(want, 18);
  else if (avoid >= 0.3) want = Math.min(want, 23);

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
