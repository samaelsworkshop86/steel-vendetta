// STEEL VENDETTA — engine test boot.
// ONE engine: loads the Arena 1 map module and the two vehicle modules from
// the repo library (all Studio exports, used as-is) and runs the battle:
// AI vs AI on load, TAKE OVER for manual driving, CAMERA swap, RESTART.
import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color4 } from '@babylonjs/core/Maths/math.color';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import { buildArena, VEHICLE_SPAWN_POINTS } from '../lib/arena/arena1.js';
import { createSharedMaterials } from '../lib/vehicles/model1Textures.js';
import { buildDesertPickup } from '../lib/vehicles/desertPickup.js';
import { buildModel2Vehicle } from '../lib/vehicles/vehicleModel2.js';
import { Vehicle } from './vehicle.js';
import { Combat } from './combat.js';
import { Pickups } from './pickups.js';
import { AIDriver } from './ai.js';
import { PlayerInput } from './input.js';
import { Hud } from './hud.js';
import { OcclusionFader } from './occlusion.js';
import { surfaceYAt, collideVehiclePair } from './world.js';

const overlay = document.getElementById('overlay');
const overlayMsg = document.getElementById('overlayMsg');

function fail(err) {
  overlay.style.display = 'flex';
  overlayMsg.textContent = 'Engine failed to start:\n' + (err && err.message ? err.message : String(err));
  console.error(err);
}
window.addEventListener('error', (e) => {
  if (overlay.style.display !== 'none') fail(e.error || e.message);
});

let G = null;

function pickSpawns() {
  const pts = VEHICLE_SPAWN_POINTS;
  const a = pts[Math.floor(Math.random() * pts.length)];
  const sorted = pts
    .filter((p) => p !== a)
    .map((p) => ({ p, d: Math.hypot(p.position.x - a.position.x, p.position.z - a.position.z) }))
    .sort((m, n) => n.d - m.d);
  const far = sorted.filter((s) => s.d > 60);
  const pool = (far.length >= 3 ? far.slice(0, 4) : sorted.slice(0, 3)).map((s) => s.p);
  const b = pool[Math.floor(Math.random() * pool.length)];
  return [a, b];
}

function resetMatch() {
  const [sa, sb] = pickSpawns();
  G.v1.reset(sa);
  G.v2.reset(sb);
  G.combat.clear();
  G.pickups.reset();
  G.ai1.reset();
  G.ai2.reset();
  G.state = 'fight';
  G.overT = 0;
  const rbReset = document.getElementById('btnRestart');
  rbReset.classList.remove('winner');
  document.getElementById('sysButtons').appendChild(rbReset);
  document.getElementById('btnTakeover').style.display = 'block';
  G.hud.hideBanner();
  setTakeover(false);
  G.snapCamera = true;
}

function setTakeover(on) {
  const btnT = document.getElementById('btnTakeover');
  const btnR = document.getElementById('btnRelease');
  if (on) {
    G.playerControlled = G.followed;
    document.body.classList.add('playing');
    btnT.style.display = 'none';
    btnR.style.display = 'block';
  } else {
    if (G.playerControlled) {
      const inp = G.playerControlled.input;
      inp.steer = 0; inp.reverse = false; inp.mg = false; inp.secondary = false; inp.special = false;
      inp.targetSpeed = null; inp.accelRate = null;
    }
    G.playerControlled = null;
    G.input.releaseAll();
    document.body.classList.remove('playing');
    btnT.style.display = 'block';
    btnR.style.display = 'none';
  }
}

function boot() {
  const canvas = document.getElementById('renderCanvas');
  const engine = new Engine(canvas, true, { stencil: false, powerPreference: 'high-performance' });
  engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 1.75));
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0.42, 0.58, 0.74, 1);
  const camera = new FreeCamera('cam', new Vector3(0, 42, -64), scene);
  camera.setTarget(Vector3.Zero());
  scene.activeCamera = camera;

  // --- Library modules (as-is Studio exports) ---
  const arenaHandle = buildArena(scene);
  arenaHandle.setMarkersVisible(false);
  const combat = new Combat(scene);
  const pickups = new Pickups(scene);
  const mats1 = createSharedMaterials(scene);
  const rig1 = buildDesertPickup(scene, mats1);
  const rig2 = buildModel2Vehicle(scene);
  // Let the arena's shadow generator cover the vehicles too (best effort).
  const shadowGens = [];
  try {
    for (const light of scene.lights) {
      const sg = light.getShadowGenerator && light.getShadowGenerator();
      if (sg) {
        for (const m of rig1.shadowCasters || []) sg.addShadowCaster(m);
        for (const m of rig2.shadowMeshes || []) sg.addShadowCaster(m);
        shadowGens.push(sg);
      }
    }
    // FIX ROUND 16 (smooth shadows): the map modules create their shadow
    // generator at 512px with filtering OFF, spread over the whole arena —
    // that is why vehicle shadows come out stair-stepped. Normalize quality
    // HERE, in the engine, so every map benefits: 2048px map + PCF soft
    // filtering at high quality. The mapSize setter recreates the shadow
    // map and carries the caster render list over (Babylon's
    // recreateShadowMap tracks it), so the arena casters and the vehicle
    // casters added above survive; the occlusion module looks the
    // generator up per swap, so its later caster swaps still land.
    // Bias/normalBias stay exactly as the map set them.
    for (const sg of shadowGens) {
      sg.usePercentageCloserFiltering = true;
      sg.filteringQuality = ShadowGenerator.QUALITY_HIGH;
      if (sg.mapSize !== 2048) sg.mapSize = 2048;
    }
  } catch (e) { /* shadows are optional */ }

  const v1 = new Vehicle(scene, rig1, 'pickup', 'DESERT PICKUP', combat);
  const v2 = new Vehicle(scene, rig2, 'muscle', 'MUSCLE CAR', combat);
  v1.enemy = v2;
  v2.enemy = v1;
  combat.vehicles = [v1, v2];

  const hud = new Hud();
  const input = new PlayerInput();
  // Occlusion see-through fade: structures between camera and a vehicle
  // fade out (engine layer; clones the arena's materials per mesh).
  const occlusion = new OcclusionFader(scene);
  G = {
    engine, scene, camera, arenaHandle, combat, pickups, v1, v2, hud, input, occlusion, shadowGens,
    ai1: new AIDriver(v1, v2, pickups, 0),
    ai2: new AIDriver(v2, v1, pickups, 0.07),
    followed: v2, // chase camera follows the muscle car by default
    playerControlled: null,
    state: 'fight',
    elapsed: 0,
    snapCamera: true,
    camTargetPos: new Vector3(0, 2, 0),
    fps: 0, _frames: 0, _acc: 0, _lowT: 0, _qLevel: 0, _lastRam: -9,
  };
  v1.onDeath = v2.onDeath = (dead) => {
    // Round 13: the loser's body is removed from the arena, so if the
    // camera was following it, follow the winner instead of staring
    // at the empty spot where it exploded.
    if (G.followed === dead) G.followed = dead.enemy;
    if (G.state === 'fight') {
      // Aaron, Jan 2 2027: when a winner is declared the game STOPS,
      // with a restart button option. No more winner cruising the
      // arena while the banner sits there.
      G.state = 'over';
      G.overT = 0;
      setTakeover(false);
      document.getElementById('btnTakeover').style.display = 'none';
      G.combat.freezeProjectiles();
      // Reparent to body: inside #sysButtons (transformed) a fixed
      // button anchors to that row, covering CAMERA/FPS at top-centre
      // instead of sitting centre-screen (visual test Jan 2).
      const rb = document.getElementById('btnRestart');
      document.body.appendChild(rb);
      rb.classList.add('winner');
      hud.showBanner('🏆 WINNER: ' + dead.enemy.name);
    }
  };

  document.getElementById('btnCamera').addEventListener('click', () => {
    G.followed = G.followed === G.v1 ? G.v2 : G.v1;
    G.snapCamera = false;
  });
  document.getElementById('btnTakeover').addEventListener('click', () => setTakeover(true));
  document.getElementById('btnRelease').addEventListener('click', () => setTakeover(false));
  document.getElementById('btnRestart').addEventListener('click', () => resetMatch());

  resetMatch();
  window.__sv = G; // inspection hook

  let firstFrame = true;
  engine.runRenderLoop(() => {
    const dt = Math.min(engine.getDeltaTime() / 1000, 0.05);
    G.elapsed += dt;
    step(dt);
    scene.render();
    if (firstFrame) {
      firstFrame = false;
      overlay.style.display = 'none';
    }
  });
  window.addEventListener('resize', () => engine.resize());
}

function step(dt) {
  const { v1, v2 } = G;
  if (G.state === 'over') {
    // Game stopped: no AI, no player input, no weapons, no pickups.
    // The winner rolls to a halt, the explosion particles finish,
    // and the only way forward is the RESTART button.
    G.overT += dt;
    for (const veh of [v1, v2]) {
      const inp = veh.input;
      inp.steer = 0; inp.reverse = false; inp.mg = false;
      inp.secondary = false; inp.special = false;
      inp.targetSpeed = null; inp.accelRate = null;
      if (veh.alive && veh.speed !== 0) {
        const decel = 20 * dt;
        veh.speed = Math.abs(veh.speed) <= decel ? 0 : veh.speed - Math.sign(veh.speed) * decel;
        veh.pos.x += Math.sin(veh.heading) * veh.speed * dt;
        veh.pos.z += Math.cos(veh.heading) * veh.speed * dt;
        veh.rig.root.rotation.y = veh.heading;
      }
    }
    G.combat.updateWreckDebris(dt); // debris finishes flying/settling
    G.combat.updateFlashes(dt); // death flash fades, not frozen over wreck
    // Combat is frozen too: a stray projectile must not damage or
    // kill the winner after the banner. Explosion particles are
    // Babylon particle systems and finish on render regardless.
    updateCamera(dt);
    G.occlusion.update(dt, G.camera.position, [v1, v2]);
    G._frames++; G._acc += dt;
    if (G._acc >= 1) { G.fps = Math.round(G._frames / G._acc); G._frames = 0; G._acc = 0; }
    const otherOver = G.followed === G.v1 ? G.v2 : G.v1;
    G.hud.update(G.followed, otherOver, true, G.fps, G.pickups);
    return;
  }
  // Control sources
  for (const [veh, ai] of [[v1, G.ai1], [v2, G.ai2]]) {
    if (veh === G.playerControlled) G.input.apply(veh, dt);
    else ai.update(dt);
  }
  v1.update(dt);
  v2.update(dt);
  ramCheck();
  G.combat.update(dt);
  G.pickups.update(dt, [v1, v2], G.elapsed);
  updateCamera(dt);
  G.occlusion.update(dt, G.camera.position, [v1, v2]);
  // FPS + auto quality drop under 30 FPS
  G._frames++;
  G._acc += dt;
  if (G._acc >= 1) {
    G.fps = Math.round(G._frames / G._acc);
    G._frames = 0;
    G._acc = 0;
    if (G.fps < 30) G._lowT++;
    else G._lowT = 0;
    if (G._lowT >= 2 && G._qLevel < 3) {
      G._qLevel++;
      G._lowT = 0;
      if (G._qLevel === 1) {
        // FIX ROUND 16: cheapest step first — drop the shadow map from
        // 2048 to 1024 before touching render scale or combat quality.
        // Shadows stay ON and PCF-filtered at this rung; they are only
        // disabled at the last rung below, as before.
        for (const sg of G.shadowGens) {
          try { if (sg.mapSize !== 1024) sg.mapSize = 1024; } catch (e) { /* optional */ }
        }
      } else if (G._qLevel === 2) {
        G.engine.setHardwareScalingLevel(1);
        G.combat.setQuality(1);
      } else {
        G.engine.setHardwareScalingLevel(1.5);
        G.scene.shadowsEnabled = false;
        G.combat.setQuality(2);
      }
    }
  }
  const other = G.followed === G.v1 ? G.v2 : G.v1;
  G.hud.update(G.followed, other, G.playerControlled === null, G.fps, G.pickups);
}

function ramCheck() {
  const { v1, v2 } = G;
  if (!v1.alive || !v2.alive) return;
  // Round 12 (E2): vehicle-vs-vehicle uses the same oriented boxes as
  // world collision — SAT push-out along the minimum-penetration axis.
  const contact = collideVehiclePair(v1, v2);
  if (!contact) return;
  const { nx, nz } = contact;
  // Closing speed along the contact normal → ram damage.
  const v1x = Math.sin(v1.heading) * v1.speed;
  const v1z = Math.cos(v1.heading) * v1.speed;
  const v2x = Math.sin(v2.heading) * v2.speed;
  const v2z = Math.cos(v2.heading) * v2.speed;
  const closing = (v1x - v2x) * nx + (v1z - v2z) * nz;
  const now = performance.now() / 1000;
  if (closing > 3 && now - G._lastRam > 0.4) {
    G._lastRam = now;
    const dmg = closing * 5;
    const mid = v1.pos.clone(); mid.x += nx * v1.halfL; mid.z += nz * v1.halfL; mid.y += 1;
    G.combat.sparks(mid);
    v1.takeDamage(dmg, v2.pos, v2);
    v2.takeDamage(dmg, v1.pos, v1);
    v1.speed *= 0.72;
    v2.speed *= 0.72;
  }
}

function updateCamera(dt) {
  const t = G.followed;
  if (G.state === 'over') {
    // Frame winner AND smoking wreck together: following only the
    // winner left the wreck out of frame in visual tests.
    const dead = t.enemy;
    const mx = (t.pos.x + dead.pos.x) / 2;
    const mz = (t.pos.z + dead.pos.z) / 2;
    const sep = Math.hypot(t.pos.x - dead.pos.x, t.pos.z - dead.pos.z);
    const back = Math.min(34, Math.max(17, sep * 0.95 + 12));
    const fx = Math.sin(t.heading);
    const fz = Math.cos(t.heading);
    const desired = new Vector3(mx - fx * back, Math.max(t.pos.y, dead.pos.y) + 10.5, mz - fz * back);
    const minY = surfaceYAt(desired.x, desired.z, desired.y + 30) + 1.6;
    if (desired.y < minY) desired.y = minY;
    const k = 1 - Math.exp(-dt * 2.2);
    Vector3.LerpToRef(G.camera.position, desired, k, G.camera.position);
    Vector3.LerpToRef(G.camTargetPos, new Vector3(mx, dead.pos.y + 1.2, mz), 1 - Math.exp(-dt * 3), G.camTargetPos);
    G.camera.setTarget(G.camTargetPos);
    return;
  }
  const fx = Math.sin(t.heading);
  const fz = Math.cos(t.heading);
  const desired = new Vector3(
    t.pos.x - fx * 11.5,
    t.pos.y + 5.4,
    t.pos.z - fz * 11.5
  );
  const minY = surfaceYAt(desired.x, desired.z, desired.y + 30) + 1.4;
  if (desired.y < minY) desired.y = minY;
  if (G.snapCamera) {
    G.camera.position.copyFrom(desired);
    G.camTargetPos.copyFrom(t.pos);
    G.snapCamera = false;
  } else {
    const k = 1 - Math.exp(-dt * 3.6);
    Vector3.LerpToRef(G.camera.position, desired, k, G.camera.position);
    const look = new Vector3(t.pos.x + fx * 7, t.pos.y + 1.6, t.pos.z + fz * 7);
    Vector3.LerpToRef(G.camTargetPos, look, 1 - Math.exp(-dt * 5), G.camTargetPos);
  }
  G.camera.setTarget(G.camTargetPos);
}

try {
  boot();
} catch (err) {
  fail(err);
}
