import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import '@babylonjs/core/Engines/Extensions/engine.alpha';
import '@babylonjs/core/Engines/Extensions/engine.dynamicTexture';
import { Engine } from '@babylonjs/core/Engines/engine';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { Scene } from '@babylonjs/core/scene';
import '@babylonjs/core/Shaders/default.fragment';
import '@babylonjs/core/Shaders/default.vertex';
import '@babylonjs/core/Shaders/shadowMap.fragment';
import '@babylonjs/core/Shaders/shadowMap.vertex';
import { EffectsPool } from './effects';
import { buildDesertPickup } from './models/desertPickup';
import { createSharedMaterials, type SharedMaterials } from './textures';
import type { ControlState, GamePhase, HudSnapshot, QualityTier, VehicleRig, WeaponId } from './types';
import { buildTestYard, type TestYard } from './yard';

export class SteelVendettaEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: Engine;
  private readonly scene: Scene;
  private readonly mats: SharedMaterials;
  private readonly vehicle: VehicleRig;
  private readonly yard: TestYard;
  private readonly effects: EffectsPool;

  private readonly chaseCam: FreeCamera;
  private readonly orbitCam: ArcRotateCamera;
  private readonly sunLight: DirectionalLight;
  private shadowGen: ShadowGenerator | null = null;

  private phase: GamePhase = 'drive';
  private autoLoop = false;
  private paused = false;
  private quality: QualityTier = 'high';
  private webglLost = false;
  private runtimeErrorReported = false;

  // Vehicle physics state
  private pos = new Vector3(0, 0, -4);
  private heading = 0; // 0 faces +Z
  private speed = 0;
  private steerAngle = 0;
  private wheelSpinAngle = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private recoilOffset = 0;
  private shakeTime = 0;
  private shakeAmp = 0;
  private dustAccum = 0;

  // Weapon timers & cooldowns
  private mgCooldown = 0;
  private missileCooldown = 0;
  private napalmCooldown = 0;
  private specialtyCooldown = 0;
  private napalmStreamTimer = 0;
  private napalmStreamAccum = 0;
  private napalmPatchAccum = 0;
  private activeWeapon: WeaponId | null = null;

  // Auto-loop timers
  private loopClock = 0;
  private loopWeaponPhase = 0;

  // FPS & auto-quality monitor
  private fpsSamples: number[] = [];
  private currentFps = 60;
  private lowFpsDuration = 0;
  private hudEmitAccum = 0;

  private controls: ControlState = {
    throttle: 0,
    steer: 0,
    fireMg: false,
    fireMissile: false,
    fireNapalm: false,
    fireSpecialty: false,
  };

  private readonly onHudUpdate: (snap: HudSnapshot) => void;
  private readonly onRuntimeError?: (message: string) => void;
  private readonly onContextLost: (e: Event) => void;
  private readonly onContextRestored: () => void;
  private readonly onResize: () => void;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    onRuntimeError?: (message: string) => void
  ) {
    this.canvas = canvas;
    this.onHudUpdate = onHudUpdate;
    this.onRuntimeError = onRuntimeError;

    const isMobile = window.innerWidth <= 820;
    try {
      this.engine = new Engine(canvas, !isMobile, {
        preserveDrawingBuffer: false,
        stencil: false,
        failIfMajorPerformanceCaveat: false,
      });
    } catch {
      // Fallback to WebGL1 if WebGL2 initialization fails on older GPUs or software renderers
      this.engine = new Engine(canvas, false, {
        preserveDrawingBuffer: false,
        stencil: false,
        disableWebGL2Support: true,
        failIfMajorPerformanceCaveat: false,
      });
    }

    // Cap render resolution on phones instead of full devicePixelRatio
    const maxDpr = isMobile ? 1.25 : 1.5;
    const targetDpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.engine.setHardwareScalingLevel(1 / targetDpr);
    this.engine.resize();

    if (isMobile) {
      this.quality = 'medium';
    }

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.84, 0.79, 0.73, 1); // hazy pale desert sky matching Image 1 mood
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.0085;
    this.scene.fogColor = new Color3(0.83, 0.78, 0.71);

    // Lighting: warm key sun + soft desert sky/ground hemisphere
    const hemi = new HemisphericLight('hemi', new Vector3(0.15, 1, -0.2), this.scene);
    hemi.intensity = 0.88;
    hemi.groundColor = new Color3(0.45, 0.37, 0.29);
    hemi.diffuse = new Color3(0.96, 0.94, 0.9);

    this.sunLight = new DirectionalLight('sun', new Vector3(-0.62, -0.78, 0.45), this.scene);
    this.sunLight.position = new Vector3(26, 36, -18);
    this.sunLight.intensity = 1.15;
    this.sunLight.diffuse = new Color3(1.0, 0.92, 0.8);

    // Shared materials, Model 1 pickup, test yard, pooled VFX
    this.mats = createSharedMaterials(this.scene);
    this.yard = buildTestYard(this.scene, this.mats);
    this.vehicle = buildDesertPickup(this.scene, this.mats);
    this.effects = new EffectsPool(this.scene);

    // Single low-res shadow map (optional; safe-guarded so shadow driver issues never blank the scene)
    if (!isMobile) {
      try {
        this.shadowGen = new ShadowGenerator(512, this.sunLight);
        this.shadowGen.useBlurExponentialShadowMap = false;
        this.shadowGen.darkness = 0.42;
        for (const caster of this.vehicle.shadowCasters) {
          this.shadowGen.addShadowCaster(caster, false);
        }
      } catch {
        this.shadowGen = null;
      }
    }

    // Chase camera (DRIVE mode) — calibrated for both portrait phones & wide desktops
    this.chaseCam = new FreeCamera('chaseCam', new Vector3(0, 5.2, -16), this.scene);
    this.chaseCam.minZ = 0.2;
    this.chaseCam.maxZ = 220;

    // Orbit camera (SHOWCASE mode) — drag to orbit, pinch/scroll to zoom
    this.orbitCam = new ArcRotateCamera(
      'orbitCam',
      Math.PI * 1.18, // frames driver side (-X) 3/4 view matching Image 1
      1.26,
      isMobile ? 10.6 : 8.8,
      new Vector3(0, 1.55, 0),
      this.scene
    );
    this.orbitCam.lowerRadiusLimit = 4.8;
    this.orbitCam.upperRadiusLimit = 18;
    this.orbitCam.lowerBetaLimit = 0.35;
    this.orbitCam.upperBetaLimit = 1.48;
    this.orbitCam.wheelDeltaPercentage = 0.03;
    this.orbitCam.pinchDeltaPercentage = 0.008;
    this.orbitCam.panningSensibility = 0;

    // Apply responsive FOV only after both cameras exist
    this.updateCameraFov();

    this.scene.activeCamera = this.chaseCam;
    this.syncVehicleTransform();
    this.snapChaseCamera();

    // Context lost/restored safety handlers
    this.onContextLost = (e: Event) => {
      e.preventDefault();
      this.webglLost = true;
      this.emitHud();
    };
    this.onContextRestored = () => {
      this.webglLost = false;
      this.emitHud();
    };
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);

    this.onResize = () => {
      this.engine.resize();
      this.updateCameraFov();
    };
    window.addEventListener('resize', this.onResize);

    // Main render loop guarded against runtime exceptions
    this.engine.runRenderLoop(() => {
      if (this.disposed) return;
      try {
        const dt = Math.min(0.05, Math.max(0.001, this.engine.getDeltaTime() / 1000));
        this.step(dt);
        this.scene.render();
      } catch (err) {
        if (!this.runtimeErrorReported) {
          this.runtimeErrorReported = true;
          const msg = err instanceof Error ? err.message : String(err);
          this.onRuntimeError?.(msg);
        }
      }
    });

    this.emitHud();
  }

  private updateCameraFov(): void {
    const aspect = Math.max(1, this.canvas.clientWidth) / Math.max(1, this.canvas.clientHeight);
    // Wider vertical FOV on narrow portrait phones so the full lifted pickup stays centered and visible
    if (this.chaseCam) {
      this.chaseCam.fov = aspect < 0.85 ? 0.96 : aspect < 1.2 ? 0.82 : 0.72;
    }
    if (this.orbitCam) {
      this.orbitCam.fov = aspect < 0.85 ? 0.9 : 0.68;
    }
  }

  public setControls(next: Partial<ControlState>): void {
    this.controls = { ...this.controls, ...next };
  }

  public setPhase(phase: GamePhase): void {
    if (this.phase === phase) return;
    this.phase = phase;
    if (phase === 'showcase') {
      // Stop vehicle neatly and frame driver side (-X) 3/4 view matching Image 1
      this.speed = 0;
      this.steerAngle = 0;
      this.orbitCam.target.set(this.pos.x, 1.55, this.pos.z);
      this.orbitCam.alpha = -this.heading + Math.PI * 1.18;
      this.orbitCam.beta = 1.26;
      const isMobile = window.innerWidth <= 820;
      this.orbitCam.radius = isMobile ? 11.2 : 8.8;
      this.scene.activeCamera = this.orbitCam;
      this.orbitCam.attachControl(this.canvas, true);
    } else {
      this.orbitCam.detachControl();
      this.scene.activeCamera = this.chaseCam;
      this.snapChaseCamera();
    }
    this.emitHud();
  }

  public setAutoLoop(enabled: boolean): void {
    this.autoLoop = enabled;
    this.loopClock = 0;
    this.loopWeaponPhase = 0;
    this.emitHud();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    this.emitHud();
  }

  public triggerWeapon(id: WeaponId): void {
    if (this.paused) return;
    if (id === 'mg') this.fireMachineGun();
    if (id === 'missile') this.fireMissile();
    if (id === 'napalm') this.fireNapalm();
    if (id === 'specialty') this.fireSpecialtyMortar();
  }

  private getForward(): Vector3 {
    return new Vector3(Math.sin(this.heading), 0, Math.cos(this.heading));
  }

  private fireMachineGun(): void {
    if (this.mgCooldown > 0) return;
    this.mgCooldown = 0.085;
    this.activeWeapon = 'mg';
    this.recoilOffset = -0.14;
    this.bodyPitch -= 0.008;

    const muzzlePos = this.vehicle.muzzlePoint.getAbsolutePosition().clone();
    const fwd = this.getForward();
    const spread = new Vector3(
      (Math.random() - 0.5) * 0.045,
      -0.02 + (Math.random() - 0.5) * 0.025,
      (Math.random() - 0.5) * 0.045
    );
    const dir = fwd.add(spread).normalize();

    this.effects.showMuzzleFlash(muzzlePos);
    this.effects.spawnTracer(muzzlePos, dir, 90);

    // Hitscan check against targets (fast tracer feedback + sparks)
    const range = 44;
    let bestT = range;
    let hitTargetIdx = -1;
    let hitPos: Vector3 | null = null;

    for (let i = 0; i < this.yard.targets.length; i++) {
      const t = this.yard.targets[i];
      if (!t.alive) continue;
      const toT = t.pos.subtract(muzzlePos);
      const proj = Vector3.Dot(toT, dir);
      if (proj < 1 || proj > bestT) continue;
      const closest = muzzlePos.add(dir.scale(proj));
      const dx = Math.abs(closest.x - t.pos.x);
      const dz = Math.abs(closest.z - t.pos.z);
      const dy = Math.abs(closest.y - t.pos.y);
      if (dx <= t.halfW + 0.55 && dz <= t.halfD + 0.55 && dy <= 1.55) {
        bestT = proj;
        hitTargetIdx = i;
        hitPos = closest;
      }
    }

    if (hitTargetIdx >= 0 && hitPos) {
      const tgt = this.yard.targets[hitTargetIdx];
      const killed = this.yard.hitTarget(tgt, 14, dir.scale(5.5).add(new Vector3(0, 2.2, 0)));
      this.effects.spawnSparks(hitPos, killed ? 7 : 4);
      if (killed) this.effects.spawnExplosion(tgt.pos, tgt.kind === 'barrel');
    } else if (dir.y < -0.01) {
      const groundT = -muzzlePos.y / dir.y;
      if (groundT > 2 && groundT < range) {
        this.effects.spawnSparks(muzzlePos.add(dir.scale(groundT)), 2);
      }
    }
  }

  private fireMissile(): void {
    if (this.missileCooldown > 0) return;
    this.missileCooldown = 1.6;
    this.activeWeapon = 'missile';
    this.bodyPitch -= 0.025;
    this.shake(0.18, 0.14);

    const start = this.vehicle.missilePoint.getAbsolutePosition().clone();
    const fwd = this.getForward();
    const dir = fwd.add(new Vector3(0, -0.04, 0)).normalize();
    this.effects.launchMissile(start, dir);
    this.effects.spawnPuff('smoke', start.subtract(fwd.scale(0.6)), fwd.scale(-3), 0.55, 0.7, 2.1, 0.5);
  }

  private fireNapalm(): void {
    if (this.napalmCooldown > 0) return;
    this.napalmCooldown = 2.1;
    this.napalmStreamTimer = 0.95;
    this.napalmStreamAccum = 0;
    this.napalmPatchAccum = 0;
    this.activeWeapon = 'napalm';
    this.shake(0.25, 0.08);
  }

  private fireSpecialtyMortar(): void {
    if (this.specialtyCooldown > 0) return;
    this.specialtyCooldown = 3.2;
    this.activeWeapon = 'specialty';
    this.bodyPitch += 0.065;
    this.shake(0.28, 0.2);

    const start = this.vehicle.mortarPoint.getAbsolutePosition().clone();
    const fwd = this.getForward();
    const vel = fwd.scale(17 + Math.max(0, this.speed * 0.45)).add(new Vector3(0, 14.5, 0));
    this.effects.launchMortar(start, vel);
    this.effects.spawnPuff('fire', start, new Vector3(0, 4, 0), 0.42, 0.9, 2.2, 0.2);
    this.effects.spawnPuff('smoke', start, new Vector3(0, 5.5, 0), 0.95, 1.0, 2.8, 0.6);
  }

  private shake(duration: number, amp: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeAmp = Math.max(this.shakeAmp, amp);
  }

  private step(dt: number): void {
    // FPS tracking & automatic quality drop below 30 FPS
    const instFps = 1 / Math.max(0.001, dt);
    this.fpsSamples.push(instFps);
    if (this.fpsSamples.length > 24) this.fpsSamples.shift();
    this.currentFps = Math.round(
      this.fpsSamples.reduce((a, b) => a + b, 0) / Math.max(1, this.fpsSamples.length)
    );

    if (this.currentFps < 30) {
      this.lowFpsDuration += dt;
      if (this.lowFpsDuration > 1.8) {
        this.lowFpsDuration = 0;
        this.dropQuality();
      }
    } else {
      this.lowFpsDuration = Math.max(0, this.lowFpsDuration - dt * 0.5);
    }

    if (this.paused) {
      if (this.phase === 'showcase') {
        this.orbitCam.target.set(this.pos.x, 1.55, this.pos.z);
      }
      this.hudEmitAccum += dt;
      if (this.hudEmitAccum >= 0.2) {
        this.hudEmitAccum = 0;
        this.emitHud();
      }
      return;
    }

    // Cooldowns
    this.mgCooldown = Math.max(0, this.mgCooldown - dt);
    this.missileCooldown = Math.max(0, this.missileCooldown - dt);
    this.napalmCooldown = Math.max(0, this.napalmCooldown - dt);
    this.specialtyCooldown = Math.max(0, this.specialtyCooldown - dt);

    // Auto-loop demo behavior (works in both DRIVE and SHOWCASE)
    let throttle = this.controls.throttle;
    let steer = this.controls.steer;
    let fireMg = this.controls.fireMg;
    let fireMissile = this.controls.fireMissile;
    let fireNapalm = this.controls.fireNapalm;
    let fireSpecialty = this.controls.fireSpecialty;

    if (this.autoLoop) {
      this.loopClock += dt;
      if (this.phase === 'drive') {
        throttle = 0.65;
        steer = Math.sin(this.loopClock * 0.55) * 0.72;
      }
      // Rotate cleanly through all 4 weapons every 2.2 seconds
      const cycle = Math.floor(this.loopClock / 2.2) % 4;
      if (cycle !== this.loopWeaponPhase) {
        this.loopWeaponPhase = cycle;
        if (cycle === 1) fireMissile = true;
        if (cycle === 2) fireNapalm = true;
        if (cycle === 3) fireSpecialty = true;
      }
      if (cycle === 0 && (this.loopClock % 2.2) < 1.1) {
        fireMg = true;
      }
    }

    // Driving physics (disabled in SHOWCASE so truck stays parked for inspection)
    if (this.phase === 'drive') {
      const accel = throttle > 0 ? 18 : throttle < 0 ? 20 : 0;
      const maxFwd = 17.5;
      const maxRev = -8.5;

      if (throttle !== 0) {
        this.speed += throttle * accel * dt;
      } else {
        // Natural rolling resistance
        const drag = Math.min(Math.abs(this.speed), 11 * dt);
        this.speed -= Math.sign(this.speed) * drag;
      }
      this.speed = Math.max(maxRev, Math.min(maxFwd, this.speed));

      // Front wheel steering angle (visibly turns wheels even when stationary)
      const targetSteer = steer * 0.46;
      this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, 9 * dt);

      if (Math.abs(this.speed) > 0.15) {
        const turnRate = 1.95 * steer * (this.speed >= 0 ? 1 : -1) * Math.min(1, Math.abs(this.speed) / 4.2);
        this.heading += turnRate * dt;
      }

      const fwd = this.getForward();
      const prevX = this.pos.x;
      const prevZ = this.pos.z;
      this.pos.x += fwd.x * this.speed * dt;
      this.pos.z += fwd.z * this.speed * dt;

      // Simple box collision vs yard perimeter & concrete barriers
      this.resolveBarrierCollisions(prevX, prevZ);

      // Wheel rolling spin
      this.wheelSpinAngle += (this.speed / this.vehicle.wheelRadius) * dt;

      // Dust trail behind rear tires when moving briskly
      if (Math.abs(this.speed) > 3.5) {
        this.dustAccum += dt;
        if (this.dustAccum > 0.11) {
          this.dustAccum = 0;
          const right = new Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
          const side = Math.random() > 0.5 ? 1.0 : -1.0;
          const wheelBack = this.pos.subtract(fwd.scale(2.1)).add(right.scale(side)).add(new Vector3(0, 0.25, 0));
          this.effects.spawnPuff('dust', wheelBack, new Vector3((Math.random() - 0.5) * 1.2, 0.9, (Math.random() - 0.5) * 1.2), 0.72, 0.7, 2.0, 0.1);
        }
      }

      // Suspension body pitch & roll for weighty lifted pickup feel
      const targetPitch = -throttle * 0.038;
      const targetRoll = steer * Math.min(1, Math.abs(this.speed) / 10) * 0.068;
      this.bodyPitch += (targetPitch - this.bodyPitch) * Math.min(1, 7 * dt);
      this.bodyRoll += (targetRoll - this.bodyRoll) * Math.min(1, 7 * dt);
    } else {
      // Showcase idle breathing & gentle orbit auto-rotation
      this.bodyPitch *= 0.9;
      this.bodyRoll *= 0.9;
      this.orbitCam.alpha += dt * 0.22;
      this.orbitCam.target.set(this.pos.x, 1.55, this.pos.z);
    }

    // Weapon triggers
    if (fireMg) this.fireMachineGun();
    if (fireMissile) this.fireMissile();
    if (fireNapalm) this.fireNapalm();
    if (fireSpecialty) this.fireSpecialtyMortar();

    // Update active napalm flame stream
    if (this.napalmStreamTimer > 0) {
      this.napalmStreamTimer -= dt;
      this.napalmStreamAccum += dt;
      this.napalmPatchAccum += dt;
      const nozzle = this.vehicle.napalmPoint.getAbsolutePosition().clone();
      const fwd = this.getForward();
      const right = new Vector3(Math.cos(this.heading), 0, -Math.sin(this.heading));
      const streamDir = fwd.scale(0.9).add(right.scale(-0.22)).normalize();

      if (this.napalmStreamAccum >= 0.045) {
        this.napalmStreamAccum = 0;
        this.effects.spawnPuff(
          'fire',
          nozzle,
          streamDir.scale(15 + Math.random() * 5).add(new Vector3(0, -1.6 + Math.random() * 1.4, 0)),
          0.44,
          0.48,
          1.75,
          -3.2
        );
      }

      if (this.napalmPatchAccum >= 0.24) {
        this.napalmPatchAccum = 0;
        const patchPos = nozzle.add(streamDir.scale(5.2 + Math.random() * 3.0));
        this.effects.spawnFirePatch(patchPos.x, patchPos.z);
        this.yard.damageRadius(new Vector3(patchPos.x, 0.75, patchPos.z), 3.6, 22, 2.5);
      }
    }

    // Update gun recoil recovery
    this.recoilOffset += (0 - this.recoilOffset) * Math.min(1, 16 * dt);

    // Sync vehicle hierarchy transforms
    this.syncVehicleTransform();

    // Update active projectiles (missiles & mortar shells)
    this.updateProjectiles(dt);

    // Update pooled particles & fire patch burn damage
    this.effects.update(dt, (patchPos) => {
      const dead = this.yard.damageRadius(patchPos, 3.0, 12, 1.5);
      for (const d of dead) {
        this.effects.spawnExplosion(d.pos, d.kind === 'barrel');
      }
    });

    // Update targets & respawn timers
    this.yard.update(dt);

    // Smooth chase camera tracking
    if (this.phase === 'drive') {
      this.updateChaseCamera(dt);
    }

    // Emit HUD state at ~10 Hz (keeps React renders super light)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.1) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private resolveBarrierCollisions(prevX: number, prevZ: number): void {
    const r = this.vehicle.collider.halfWidth + 0.5;
    const lim = this.yard.arenaHalfSize - r;
    if (this.pos.x < -lim || this.pos.x > lim) {
      this.pos.x = Math.max(-lim, Math.min(lim, this.pos.x));
      this.speed *= -0.25;
    }
    if (this.pos.z < -lim || this.pos.z > lim) {
      this.pos.z = Math.max(-lim, Math.min(lim, this.pos.z));
      this.speed *= -0.25;
    }

    // Simple box vs barrier check
    for (const b of this.yard.barriers) {
      const dx = Math.abs(this.pos.x - b.x);
      const dz = Math.abs(this.pos.z - b.z);
      if (dx < b.halfW + r * 0.9 && dz < b.halfD + r * 0.9) {
        this.pos.x = prevX;
        this.pos.z = prevZ;
        this.speed *= -0.35;
        this.shake(0.14, 0.1);
        break;
      }
    }

    // Ramming destructible target crates & barrels
    const ramFwd = this.getForward();
    for (const t of this.yard.targets) {
      if (!t.alive) continue;
      const dx = this.pos.x - t.pos.x;
      const dz = this.pos.z - t.pos.z;
      const distSq = dx * dx + dz * dz;
      const hitDist = t.halfW + 1.65;
      if (distSq < hitDist * hitDist) {
        const spd = Math.max(4, Math.abs(this.speed));
        const push = ramFwd.scale(spd * 0.85 * Math.sign(this.speed || 1)).add(new Vector3(0, 4.2, 0));
        const died = this.yard.hitTarget(t, 28, push);
        if (died) {
          this.effects.spawnExplosion(t.pos, t.kind === 'barrel');
          this.shake(0.16, 0.12);
        } else {
          this.effects.spawnSparks(t.pos, 3);
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    // Missiles
    for (const m of this.effects.missiles) {
      if (!m.active) continue;
      m.life -= dt;
      m.pos.addInPlace(m.vel.scale(dt));
      m.mesh.position.copyFrom(m.pos);

      m.smokeAccum += dt;
      if (m.smokeAccum >= 0.03) {
        m.smokeAccum = 0;
        this.effects.spawnPuff('smoke', m.pos, new Vector3((Math.random() - 0.5) * 0.8, 0.8, (Math.random() - 0.5) * 0.8), 0.72, 0.45, 1.5, 0.4);
        this.effects.spawnPuff('fire', m.pos, Vector3.Zero(), 0.12, 0.35, 0.12, 0);
      }

      let hit = m.life <= 0 || m.pos.y <= 0.2;
      if (!hit && (Math.abs(m.pos.x) > this.yard.arenaHalfSize || Math.abs(m.pos.z) > this.yard.arenaHalfSize)) {
        hit = true;
      }
      if (!hit) {
        for (const t of this.yard.targets) {
          if (!t.alive) continue;
          if (Vector3.DistanceSquared(m.pos, t.pos) < 2.8) {
            hit = true;
            break;
          }
        }
      }
      if (!hit) {
        for (const b of this.yard.barriers) {
          if (
            Math.abs(m.pos.x - b.x) < b.halfW + 0.45 &&
            Math.abs(m.pos.z - b.z) < b.halfD + 0.45 &&
            m.pos.y < b.height + 0.4
          ) {
            hit = true;
            break;
          }
        }
      }

      if (hit) {
        m.active = false;
        m.mesh.isVisible = false;
        this.effects.spawnExplosion(m.pos, false);
        const dead = this.yard.damageRadius(m.pos, 6.2, 65, 12);
        for (const d of dead) {
          this.effects.spawnExplosion(d.pos, d.kind === 'barrel');
        }
        this.shake(0.24, 0.18);
      }
    }

    // Heavy specialty mortar shells
    for (const ms of this.effects.mortars) {
      if (!ms.active) continue;
      ms.life -= dt;
      ms.vel.y -= 21 * dt;
      ms.pos.addInPlace(ms.vel.scale(dt));
      ms.mesh.position.copyFrom(ms.pos);

      ms.smokeAccum += dt;
      if (ms.smokeAccum >= 0.045) {
        ms.smokeAccum = 0;
        this.effects.spawnPuff('smoke', ms.pos, new Vector3((Math.random() - 0.5) * 0.6, 0.5, (Math.random() - 0.5) * 0.6), 0.85, 0.4, 1.4, 0.2);
      }

      if (ms.life <= 0 || ms.pos.y <= 0.25) {
        ms.active = false;
        ms.mesh.isVisible = false;
        const impact = new Vector3(ms.pos.x, 0.35, ms.pos.z);
        this.effects.spawnExplosion(impact, true);
        const dead = this.yard.damageRadius(impact, 10.5, 110, 17);
        for (const d of dead) {
          this.effects.spawnExplosion(d.pos, true);
        }
        this.shake(0.42, 0.32);
      }
    }
  }

  private syncVehicleTransform(): void {
    this.vehicle.root.position.copyFrom(this.pos);
    this.vehicle.root.rotation.y = this.heading;
    this.vehicle.bodyTilt.rotation.x = this.bodyPitch;
    this.vehicle.bodyTilt.rotation.z = -this.bodyRoll;

    for (const fp of this.vehicle.frontWheelPivots) {
      fp.rotation.y = this.steerAngle;
    }
    for (const ws of this.vehicle.wheelSpins) {
      ws.rotation.x = this.wheelSpinAngle;
    }

    // Roof gun faces straight forward with subtle recoil kick
    this.vehicle.gunRecoilNode.position.z = this.recoilOffset;
  }

  private snapChaseCamera(): void {
    const fwd = this.getForward();
    const isPortrait = this.canvas.clientWidth < this.canvas.clientHeight;
    const dist = isPortrait ? 13.8 : 11.4;
    const height = isPortrait ? 5.3 : 4.5;
    this.chaseCam.position.copyFrom(this.pos.subtract(fwd.scale(dist)).add(new Vector3(0, height, 0)));
    this.chaseCam.setTarget(this.pos.add(fwd.scale(2.8)).add(new Vector3(0, 1.35, 0)));
  }

  private updateChaseCamera(dt: number): void {
    const fwd = this.getForward();
    const isPortrait = this.canvas.clientWidth < this.canvas.clientHeight;
    const dist = isPortrait ? 13.8 : 11.4;
    const height = isPortrait ? 5.3 : 4.5;

    const desiredPos = this.pos
      .subtract(fwd.scale(dist))
      .add(new Vector3(0, height, 0));

    if (this.shakeTime > 0) {
      this.shakeTime -= dt;
      desiredPos.x += (Math.random() - 0.5) * this.shakeAmp;
      desiredPos.y += (Math.random() - 0.5) * this.shakeAmp;
    }

    this.chaseCam.position = Vector3.Lerp(this.chaseCam.position, desiredPos, Math.min(1, 6.2 * dt));
    const lookTarget = this.pos.add(fwd.scale(2.8)).add(new Vector3(0, 1.35, 0));
    this.chaseCam.setTarget(lookTarget);
  }

  private dropQuality(): void {
    if (this.quality === 'high') {
      this.quality = 'medium';
      this.engine.setHardwareScalingLevel(1.0);
    } else if (this.quality === 'medium') {
      this.quality = 'low';
      this.engine.setHardwareScalingLevel(1.35);
      if (this.shadowGen) {
        this.shadowGen.dispose();
        this.shadowGen = null;
      }
    }
    this.emitHud();
  }

  private emitHud(): void {
    this.onHudUpdate({
      fps: this.currentFps,
      phase: this.phase,
      autoLoop: this.autoLoop,
      paused: this.paused,
      quality: this.quality,
      speedKmh: Math.round(Math.abs(this.speed) * 3.6),
      activeWeapon: this.activeWeapon,
      cooldowns: {
        mg: Math.min(1, this.mgCooldown / 0.085),
        missile: Math.min(1, this.missileCooldown / 1.6),
        napalm: Math.min(1, this.napalmCooldown / 2.1),
        specialty: Math.min(1, this.specialtyCooldown / 3.2),
      },
      webglLost: this.webglLost,
    });
  }

  public dispose(): void {
    this.disposed = true;
    window.removeEventListener('resize', this.onResize);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.effects.dispose();
    this.vehicle.dispose();
    this.yard.dispose();
    this.mats.dispose();
    this.shadowGen?.dispose();
    this.scene.dispose();
    this.engine.dispose();
  }
}
