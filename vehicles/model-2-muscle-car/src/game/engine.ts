import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera';
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import type { Camera } from '@babylonjs/core/Cameras/camera';

import { buildModel2Vehicle } from './vehicleModel2';
import { buildTestYard, type TestYard } from './testYard';
import { EffectsPool } from './effectsPool';
import type { ControlInput, HudSnapshot, VehicleRig, ViewerPhase, WeaponId } from './types';

function setSafeFov(cam: Camera | null | undefined, fov: number) {
  if (cam && typeof cam.fov === 'number') {
    cam.fov = fov;
  }
}

function createPhoneSafeEngine(canvas: HTMLCanvasElement): Engine {
  const attempts: Array<{ antialias: boolean; disableWebGL2Support: boolean; powerPreference?: WebGLPowerPreference }> = [
    { antialias: true, disableWebGL2Support: false, powerPreference: 'high-performance' },
    { antialias: true, disableWebGL2Support: true, powerPreference: 'default' },
    { antialias: false, disableWebGL2Support: true, powerPreference: 'default' },
  ];

  let lastErr: unknown = null;
  for (const cfg of attempts) {
    try {
      return new Engine(
        canvas,
        cfg.antialias,
        {
          antialias: cfg.antialias,
          preserveDrawingBuffer: false,
          stencil: false,
          failIfMajorPerformanceCaveat: false,
          disableWebGL2Support: cfg.disableWebGL2Support,
          powerPreference: cfg.powerPreference,
        },
        false,
      );
    } catch (err) {
      lastErr = err;
    }
  }

  throw lastErr instanceof Error
    ? lastErr
    : new Error(typeof lastErr === 'string' && lastErr ? lastErr : 'WebGL context creation failed.');
}

export class VendettaEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;

  private engine: Engine;
  private scene: Scene;
  private chaseCam: UniversalCamera;
  private showcaseCam: ArcRotateCamera;
  private shadowGen: ShadowGenerator | null = null;

  private vehicle: VehicleRig;
  private yard: TestYard;
  private fx: EffectsPool;

  private phase: ViewerPhase = 'drive';
  private autoLoop = false;
  private paused = false;
  private lowQuality = false;

  // Input state (keyboard + touch merged externally)
  private touchInput: ControlInput = {
    left: false,
    right: false,
    gas: false,
    brake: false,
    mg: false,
    missile: false,
    napalm: false,
    specialty: false,
  };
  private keyInput: ControlInput = {
    left: false,
    right: false,
    gas: false,
    brake: false,
    mg: false,
    missile: false,
    napalm: false,
    specialty: false,
  };

  // Driving state
  private carPos = new Vector3(0, 0, -4);
  private carHeading = 0; // radians, 0 = facing +Z
  private carSpeed = 0;
  private steerAngle = 0;
  private wheelSpinAngle = 0;
  private bodyPitch = 0;
  private bodyRoll = 0;
  private cannonRecoil = 0;
  private cannonBarrelSpin = 0;
  private cameraShake = 0;

  // Weapons state
  private static readonly NAPALM_COOLDOWN_SEC = 1.65;
  private static readonly GATLING_ROUNDS_PER_BURST = 30;
  private static readonly GATLING_SPINUP_SEC = 0.28;
  private static readonly GATLING_FIRE_INTERVAL = 0.042;
  private static readonly GATLING_MAX_SPIN = 34;
  private static readonly GATLING_SPINDOWN_RATE = 18;
  private static readonly GATLING_COOLDOWN_SEC = 1.8;

  private mgCooldown = 0;
  private missileCooldown = 0;
  private napalmCooldown = 0;
  private specialtyCooldown = 0;
  private gatlingPhase: 'idle' | 'spinup' | 'firing' | 'spindown' = 'idle';
  private gatlingSpinupTimer = 0;
  private gatlingFireTimer = 0;
  private gatlingRoundsRemaining = 0;
  private carBurnTick = 0;
  private activeWeapon: WeaponId | null = null;
  private mgSideToggle = false;
  private targetsDestroyed = 0;

  // Auto-loop state
  private autoTime = 0;
  private autoWeaponTimer = 0;
  private autoWeaponIdx = 0;

  // FPS & auto quality tracking
  private fps = 60;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private lowFpsTimer = 0;
  private hudEmitTimer = 0;
  private showcaseUserDragging = false;
  private errorMessage: string | null = null;
  private ready = false;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    this.onHudUpdate = onHudUpdate;

    // 1. Single phone-safe Engine with WebGL2 -> WebGL1 fallback & capped DPR
    let createdEngine: Engine | null = null;
    try {
      createdEngine = createPhoneSafeEngine(canvas);
      this.engine = createdEngine;
      this.applyResolutionCap(false);

      // 2. Scene with crisp light-slate overcast daylight backdrop (matches Image 2 readability!)
      this.scene = new Scene(this.engine);
      this.scene.clearColor = new Color4(0.75, 0.77, 0.79, 1);
      this.scene.fogMode = Scene.FOGMODE_EXP2;
      this.scene.fogColor = new Color3(0.74, 0.76, 0.78);
      this.scene.fogDensity = 0.0068;

      // 3. Cameras — ALWAYS construct cameras FIRST before calling setSafeFov!
      this.chaseCam = new UniversalCamera('chaseCam', new Vector3(0, 4.3, -13.2), this.scene);
      this.chaseCam.minZ = 0.2;
      this.chaseCam.maxZ = 280;
      this.chaseCam.setTarget(new Vector3(0, 1.4, 2));
      setSafeFov(this.chaseCam, this.computeChaseFov());

      this.showcaseCam = new ArcRotateCamera(
        'showcaseCam',
        -Math.PI * 0.72,
        1.18,
        this.computeShowcaseRadius(),
        new Vector3(0, 1.15, 0),
        this.scene,
      );
      this.showcaseCam.minZ = 0.2;
      this.showcaseCam.maxZ = 260;
      this.showcaseCam.lowerRadiusLimit = 5.2;
      this.showcaseCam.upperRadiusLimit = 18;
      this.showcaseCam.lowerBetaLimit = 0.45;
      this.showcaseCam.upperBetaLimit = Math.PI * 0.485;
      this.showcaseCam.wheelPrecision = 26;
      this.showcaseCam.pinchPrecision = 40;
      this.showcaseCam.panningSensibility = 0;
      setSafeFov(this.showcaseCam, 0.78);

      this.scene.activeCamera = this.chaseCam;

      // 4. Lighting — crisp daylight key + sky/ground fill + 1 low-res shadow map
      const hemi = new HemisphericLight('hemiLight', new Vector3(0.1, 1, 0.2), this.scene);
      hemi.intensity = 0.92;
      hemi.diffuse = new Color3(0.95, 0.96, 1.0);
      hemi.groundColor = new Color3(0.45, 0.43, 0.4);

      const sun = new DirectionalLight('sunLight', new Vector3(-0.55, -0.95, -0.45), this.scene);
      sun.position = new Vector3(28, 46, 22);
      sun.intensity = 1.45;
      sun.diffuse = new Color3(1.0, 0.95, 0.88);
      sun.specular = new Color3(0.9, 0.86, 0.78);

      // 5. Build Yard, Model 2 Muscle Car & Pooled VFX
      this.yard = buildTestYard(this.scene);
      this.vehicle = buildModel2Vehicle(this.scene);
      this.fx = new EffectsPool(this.scene);

      this.vehicle.root.position.copyFrom(this.carPos);
      this.vehicle.root.rotation.y = this.carHeading;

      // One low-res shadow map (disabled automatically if FPS dips < 30)
      try {
        const sg = new ShadowGenerator(512, sun);
        sg.useBlurExponentialShadowMap = false;
        sg.usePercentageCloserFiltering = false;
        sg.darkness = 0.35;
        for (const m of this.vehicle.shadowMeshes) {
          sg.addShadowCaster(m, false);
        }
        for (const m of this.yard.shadowMeshes) {
          sg.addShadowCaster(m, false);
        }
        this.shadowGen = sg;
      } catch {
        this.shadowGen = null;
      }

      // Track manual drag in showcase mode so auto-orbit yields cleanly to the user
      this.canvas.addEventListener('pointerdown', this.handlePointerDown);
      window.addEventListener('pointerup', this.handlePointerUp);

      // WebGL context loss safety
      this.canvas.addEventListener('webglcontextlost', this.handleContextLost);
      this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

      // Keyboard & resize listeners
      window.addEventListener('keydown', this.handleKeyDown);
      window.addEventListener('keyup', this.handleKeyUp);
      window.addEventListener('resize', this.handleResize);

      // Ensure scene & camera exist before sizing & starting render loop
      this.engine.resize();
      this.snapChaseCamera();
      this.ready = true;
      this.engine.runRenderLoop(this.tick);
      this.emitHud();
    } catch (err) {
      // Never leak a partially initialized WebGL context
      if (this.shadowGen) {
        try { this.shadowGen.dispose(); } catch { /* ignore */ }
        this.shadowGen = null;
      }
      if (createdEngine) {
        try { createdEngine.dispose(); } catch { /* ignore */ }
      }
      throw err instanceof Error
        ? err
        : new Error(typeof err === 'string' && err ? err : 'Unable to initialize 3D WebGL view.');
    }
  }

  private applyResolutionCap(isLow: boolean) {
    if (!this.engine) return;
    const isPhone = Math.min(window.innerWidth, window.innerHeight) < 700 || navigator.maxTouchPoints > 0;
    const rawDpr = window.devicePixelRatio || 1;
    const maxDpr = isLow ? (isPhone ? 0.9 : 1.0) : isPhone ? 1.25 : 1.5;
    const targetDpr = Math.min(rawDpr, maxDpr);
    const scale = rawDpr / Math.max(0.5, targetDpr);
    this.engine.setHardwareScalingLevel(Math.max(1.0, Math.min(2.4, scale)));
  }

  private computeChaseFov(): number {
    const w = this.canvas.clientWidth || window.innerWidth || 1;
    const h = this.canvas.clientHeight || window.innerHeight || 1;
    const aspect = w / Math.max(1, h);
    // Wider vertical FOV on portrait phones so the whole wide muscle car is framed cleanly
    if (aspect < 0.72) return 1.06;
    if (aspect < 1.0) return 0.92;
    return 0.76;
  }

  private computeShowcaseRadius(): number {
    const w = this.canvas.clientWidth || window.innerWidth || 1;
    const h = this.canvas.clientHeight || window.innerHeight || 1;
    const aspect = w / Math.max(1, h);
    return aspect < 0.75 ? 11.4 : aspect < 1.0 ? 9.6 : 7.8;
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.errorMessage = 'WebGL graphics context was interrupted. Waiting to restore...';
    this.emitHud();
  };

  private handleContextRestored = () => {
    this.errorMessage = null;
    this.emitHud();
  };

  private handlePointerDown = () => {
    this.showcaseUserDragging = true;
  };

  private handlePointerUp = () => {
    this.showcaseUserDragging = false;
  };

  private handleResize = () => {
    if (this.disposed || !this.ready || !this.engine || !this.scene) return;
    this.engine.resize();
    setSafeFov(this.chaseCam, this.computeChaseFov());
    this.applyResolutionCap(this.lowQuality);
  };

  private handleKeyDown = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) {
      e.preventDefault();
    }
    if (k === 'w' || k === 'arrowup') this.keyInput.gas = true;
    if (k === 's' || k === 'arrowdown') this.keyInput.brake = true;
    if (k === 'a' || k === 'arrowleft') this.keyInput.left = true;
    if (k === 'd' || k === 'arrowright') this.keyInput.right = true;
    if (k === ' ' || k === '1' || k === 'j') this.keyInput.mg = true;
    if (k === 'e' || k === '2' || k === 'k') this.keyInput.missile = true;
    if (k === 'q' || k === '3' || k === 'l') this.keyInput.napalm = true;
    if (k === 'f' || k === '4' || k === 'shift') this.keyInput.specialty = true;
    if (k === 'r') this.resetVehicle();
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (k === 'w' || k === 'arrowup') this.keyInput.gas = false;
    if (k === 's' || k === 'arrowdown') this.keyInput.brake = false;
    if (k === 'a' || k === 'arrowleft') this.keyInput.left = false;
    if (k === 'd' || k === 'arrowright') this.keyInput.right = false;
    if (k === ' ' || k === '1' || k === 'j') this.keyInput.mg = false;
    if (k === 'e' || k === '2' || k === 'k') this.keyInput.missile = false;
    if (k === 'q' || k === '3' || k === 'l') this.keyInput.napalm = false;
    if (k === 'f' || k === '4' || k === 'shift') this.keyInput.specialty = false;
  };

  public setTouchInput(partial: Partial<ControlInput>) {
    Object.assign(this.touchInput, partial);
  }

  public fireWeaponOnce(id: WeaponId) {
    if (this.phase !== 'drive') return;
    if (id === 'missile') this.tryFireMissile();
    if (id === 'specialty') this.tryFireSpecialty();
    if (id === 'mg') this.tryFireMg();
    if (id === 'napalm') this.tryFireNapalm();
  }

  public setPhase(phase: ViewerPhase) {
    if (this.phase === phase) return;
    this.phase = phase;
    if (phase === 'showcase') {
      this.carSpeed = 0;
      this.showcaseCam.target.set(this.carPos.x, 1.15, this.carPos.z);
      this.showcaseCam.radius = this.computeShowcaseRadius();
      this.showcaseCam.alpha = this.carHeading + Math.PI * 0.72;
      this.showcaseCam.beta = 1.2;
      this.scene.activeCamera = this.showcaseCam;
      this.showcaseCam.attachControl(this.canvas, true);
    } else {
      this.showcaseCam.detachControl();
      this.scene.activeCamera = this.chaseCam;
      setSafeFov(this.chaseCam, this.computeChaseFov());
      this.snapChaseCamera();
    }
    this.emitHud();
  }

  public setAutoLoop(enabled: boolean) {
    this.autoLoop = enabled;
    this.autoTime = 0;
    this.autoWeaponTimer = 0.6;
    if (enabled && this.phase === 'showcase') {
      this.setPhase('drive');
    }
    this.emitHud();
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    this.emitHud();
  }

  public resetVehicle() {
    this.carPos.set(0, 0, -4);
    this.carHeading = 0;
    this.carSpeed = 0;
    this.steerAngle = 0;
    this.bodyPitch = 0;
    this.bodyRoll = 0;
    this.gatlingPhase = 'idle';
    this.gatlingSpinupTimer = 0;
    this.gatlingFireTimer = 0;
    this.gatlingRoundsRemaining = 0;
    this.cannonBarrelSpin = 0;
    this.cannonRecoil = 0;
    this.specialtyCooldown = 0;
    this.vehicle.cannonRecoilNode.position.z = 0;
    this.yard.resetTargets();
    this.vehicle.root.position.copyFrom(this.carPos);
    this.vehicle.root.rotation.y = this.carHeading;
    if (this.phase === 'drive') {
      this.snapChaseCamera();
    } else {
      this.showcaseCam.target.set(this.carPos.x, 1.15, this.carPos.z);
    }
    this.emitHud();
  }

  private getForwardVector(): Vector3 {
    return new Vector3(Math.sin(this.carHeading), 0, Math.cos(this.carHeading));
  }

  private getRightVector(): Vector3 {
    return new Vector3(Math.cos(this.carHeading), 0, -Math.sin(this.carHeading));
  }

  private snapChaseCamera() {
    const fwd = this.getForwardVector();
    const isPortrait = (this.canvas.clientWidth || 1) < (this.canvas.clientHeight || 1);
    const backDist = isPortrait ? 10.6 : 9.4;
    const height = isPortrait ? 4.4 : 3.85;
    this.chaseCam.position.set(
      this.carPos.x - fwd.x * backDist,
      height,
      this.carPos.z - fwd.z * backDist,
    );
    this.chaseCam.setTarget(
      new Vector3(this.carPos.x + fwd.x * 2.4, 1.35, this.carPos.z + fwd.z * 2.4),
    );
  }

  private updateQualityGuard(dt: number) {
    this.fpsAccum += dt;
    this.fpsFrames += 1;
    if (this.fpsAccum >= 0.45) {
      const measured = this.fpsFrames / Math.max(0.001, this.fpsAccum);
      const engineFps = this.engine.getFps();
      this.fps = Math.max(1, Math.round(Number.isFinite(engineFps) && engineFps > 0 ? engineFps : measured));
      this.fpsAccum = 0;
      this.fpsFrames = 0;

      if (!this.lowQuality && !this.paused && this.fps < 30) {
        this.lowFpsTimer += 0.45;
        if (this.lowFpsTimer >= 1.5) {
          this.dropQuality();
        }
      } else {
        this.lowFpsTimer = 0;
      }
    }
  }

  private dropQuality() {
    this.lowQuality = true;
    this.applyResolutionCap(true);
    if (this.shadowGen) {
      this.shadowGen.dispose();
      this.shadowGen = null;
    }
    this.emitHud();
  }

  private damageTarget(targetIdx: number, dmg: number, hitDir: Vector3, pushStrength = 10) {
    const t = this.yard.targets[targetIdx];
    if (!t || !t.alive) return;
    t.hp -= dmg;
    t.hitFlash = 0.24;

    if (t.hp <= 0) {
      t.alive = false;
      t.dyingTimer = 0.65;
      t.vel.set(
        hitDir.x * pushStrength + (Math.random() - 0.5) * 4,
        5.5 + Math.random() * 4.5,
        hitDir.z * pushStrength + (Math.random() - 0.5) * 4,
      );
      t.rotVel.set(
        (Math.random() - 0.5) * 11,
        (Math.random() - 0.5) * 9,
        (Math.random() - 0.5) * 11,
      );
      this.targetsDestroyed += 1;

      if (t.kind === 'barrel') {
        this.fx.spawnExplosion(t.pos, 1.35);
        this.cameraShake = Math.max(this.cameraShake, 0.28);
        this.applySplashDamage(t.pos, 5.2, 26);
      } else {
        this.fx.spawnSparks(t.pos, 8, 12);
        this.fx.spawnSmoke(t.pos, new Vector3(0, 2.5, 0), 0.7, 2.2, 0.7);
      }
    }
  }

  private applySplashDamage(center: Vector3, radius: number, dmg: number) {
    const r2 = radius * radius;
    for (let i = 0; i < this.yard.targets.length; i++) {
      const t = this.yard.targets[i];
      if (!t.alive) continue;
      const dx = t.pos.x - center.x;
      const dz = t.pos.z - center.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= r2) {
        const len = Math.max(0.1, Math.sqrt(d2));
        this.damageTarget(i, dmg, new Vector3(dx / len, 0, dz / len), 14);
      }
    }
  }

  private tryFireMg() {
    if (this.mgCooldown > 0) return;
    this.mgCooldown = 0.08;
    this.activeWeapon = 'mg';

    // Alternate left & right front-side fender guns (roof Gatling cannon is reserved strictly for SPECIALTY)
    const muzzleNode = this.mgSideToggle ? this.vehicle.mgMuzzleR : this.vehicle.mgMuzzleL;
    this.mgSideToggle = !this.mgSideToggle;

    const muzzle = muzzleNode.getAbsolutePosition().clone();
    const fwd = this.getForwardVector();
    const spreadX = (Math.random() - 0.5) * 0.032;
    const spreadY = (Math.random() - 0.5) * 0.015 - 0.008;
    const dir = new Vector3(fwd.x + spreadX, spreadY, fwd.z + (Math.random() - 0.5) * 0.032).normalize();

    this.fx.triggerMuzzleFlash(muzzle, 0.48, 0.05);
    this.fx.spawnTracer(muzzle, dir, 88);

    // Instant ray-cylinder hit test against targets so sparks feel crisp & responsive
    let bestDist = 48;
    let bestTarget = -1;
    let hitPos = muzzle.add(dir.scale(bestDist));

    for (let i = 0; i < this.yard.targets.length; i++) {
      const t = this.yard.targets[i];
      if (!t.alive) continue;
      const toX = t.pos.x - muzzle.x;
      const toZ = t.pos.z - muzzle.z;
      const proj = toX * dir.x + toZ * dir.z;
      if (proj < 0 || proj > bestDist) continue;
      const perpX = muzzle.x + dir.x * proj - t.pos.x;
      const perpZ = muzzle.z + dir.z * proj - t.pos.z;
      const hitR = t.radius + 0.55;
      if (perpX * perpX + perpZ * perpZ <= hitR * hitR) {
        bestDist = proj;
        bestTarget = i;
        hitPos = new Vector3(muzzle.x + dir.x * proj, t.height * 0.65, muzzle.z + dir.z * proj);
      }
    }

    if (bestTarget >= 0) {
      this.fx.spawnSparks(hitPos, 7, 13);
      this.damageTarget(bestTarget, 10, dir, 8);
    } else if (muzzle.y + dir.y * 42 <= 0.1) {
      const gt = Math.max(2, -muzzle.y / Math.min(-0.001, dir.y));
      this.fx.spawnSparks(muzzle.add(dir.scale(gt)), 4, 8);
    }
  }

  private tryFireMissile() {
    if (this.missileCooldown > 0) return;
    this.missileCooldown = 1.05;
    this.activeWeapon = 'missile';

    const start = this.vehicle.missileLaunchNode.getAbsolutePosition().clone();
    const fwd = this.getForwardVector();
    const dir = new Vector3(fwd.x, -0.02, fwd.z).normalize();
    this.fx.spawnMissile(start, dir, 38);
    this.fx.spawnSmoke(start.subtract(fwd.scale(0.8)), new Vector3(0, 1.5, 0), 0.7, 2.2, 0.75);
    this.cameraShake = Math.max(this.cameraShake, 0.12);
  }

  private tryFireNapalm() {
    if (this.napalmCooldown > 0) return;
    this.napalmCooldown = VendettaEngine.NAPALM_COOLDOWN_SEC;
    this.activeWeapon = 'napalm';

    const fwd = this.getForwardVector();
    // Launch slightly above the hood/roof silhouette so the upward parabolic arc is unmistakable from chase cam
    const start = new Vector3(
      this.carPos.x + fwd.x * 1.15,
      1.95,
      this.carPos.z + fwd.z * 1.15,
    );
    const launchFwdSpeed = 14.5 + Math.max(0, this.carSpeed) * 0.7;
    const vel = new Vector3(fwd.x * launchFwdSpeed, 11.4, fwd.z * launchFwdSpeed);

    this.fx.spawnNapalmCanister(start, vel);
    this.fx.spawnFire(start, new Vector3(fwd.x * 4, 3.2, fwd.z * 4), 0.55, 1.35, 0.28, 1.2);
    this.fx.spawnSmoke(start, new Vector3(fwd.x * 2, 2.0, fwd.z * 2), 0.4, 1.2, 0.5);
    this.cameraShake = Math.max(this.cameraShake, 0.1);
  }

  private tryFireSpecialty() {
    // One trigger = one 30-round Gatling Barrage burst; ignore retriggers while active or cooling down
    if (this.gatlingPhase === 'spinup' || this.gatlingPhase === 'firing') return;
    if (this.specialtyCooldown > 0) return;
    this.gatlingPhase = 'spinup';
    this.gatlingSpinupTimer = VendettaEngine.GATLING_SPINUP_SEC;
    this.gatlingFireTimer = 0;
    this.gatlingRoundsRemaining = VendettaEngine.GATLING_ROUNDS_PER_BURST;
    this.activeWeapon = 'specialty';
  }

  private fireSingleGatlingBolt() {
    const muzzle = this.vehicle.cannonMuzzleNode.getAbsolutePosition().clone();
    const fwd = this.getForwardVector();
    const spreadX = (Math.random() - 0.5) * 0.026;
    const spreadY = (Math.random() - 0.5) * 0.016;
    // Flat, fast, straight fire — no explosive shell, no lobbed arc
    const dir = new Vector3(fwd.x + spreadX, spreadY, fwd.z + (Math.random() - 0.5) * 0.026).normalize();

    this.cannonRecoil = 0.28 + Math.random() * 0.08;
    this.cameraShake = Math.max(this.cameraShake, 0.085);
    this.fx.triggerGatlingMuzzleFlash(muzzle, 0.72 + Math.random() * 0.26, 0.042);
    this.fx.spawnGatlingBolt(muzzle, dir, 78);

    // Straight kinetic ray-cylinder hit test (heavier bolt damage, sparks & knockback — no explosive splash)
    let bestDist = 56;
    let bestTarget = -1;
    let hitPos = muzzle.add(dir.scale(bestDist));
    for (let i = 0; i < this.yard.targets.length; i++) {
      const t = this.yard.targets[i];
      if (!t.alive) continue;
      const toX = t.pos.x - muzzle.x;
      const toZ = t.pos.z - muzzle.z;
      const proj = toX * dir.x + toZ * dir.z;
      if (proj < 0 || proj > bestDist) continue;
      const perpX = muzzle.x + dir.x * proj - t.pos.x;
      const perpZ = muzzle.z + dir.z * proj - t.pos.z;
      const hitR = t.radius + 0.62;
      if (perpX * perpX + perpZ * perpZ <= hitR * hitR) {
        bestDist = proj;
        bestTarget = i;
        hitPos = new Vector3(muzzle.x + dir.x * proj, t.height * 0.65, muzzle.z + dir.z * proj);
      }
    }

    if (bestTarget >= 0) {
      this.fx.spawnSparks(hitPos, 6, 13);
      this.damageTarget(bestTarget, 18, dir, 12);
    }
  }

  private updateGatlingBarrage(dt: number) {
    if (this.gatlingPhase === 'spinup') {
      this.activeWeapon = 'specialty';
      this.gatlingSpinupTimer -= dt;
      const p = 1 - Math.max(0, this.gatlingSpinupTimer / VendettaEngine.GATLING_SPINUP_SEC);
      this.cannonBarrelSpin = VendettaEngine.GATLING_MAX_SPIN * (0.25 + 0.75 * p);
      if (this.gatlingSpinupTimer <= 0) {
        this.gatlingPhase = 'firing';
        this.gatlingFireTimer = 0;
      }
    } else if (this.gatlingPhase === 'firing') {
      this.activeWeapon = 'specialty';
      this.cannonBarrelSpin = VendettaEngine.GATLING_MAX_SPIN;
      this.gatlingFireTimer -= dt;
      while (this.gatlingFireTimer <= 0 && this.gatlingRoundsRemaining > 0) {
        this.fireSingleGatlingBolt();
        this.gatlingRoundsRemaining -= 1;
        this.gatlingFireTimer += VendettaEngine.GATLING_FIRE_INTERVAL;
      }
      if (this.gatlingRoundsRemaining <= 0) {
        this.gatlingPhase = 'spindown';
        this.specialtyCooldown = VendettaEngine.GATLING_COOLDOWN_SEC;
      }
    } else if (this.gatlingPhase === 'spindown') {
      this.cannonBarrelSpin = Math.max(0, this.cannonBarrelSpin - VendettaEngine.GATLING_SPINDOWN_RATE * dt);
      if (this.cannonBarrelSpin <= 0.1) {
        this.cannonBarrelSpin = 0;
        this.gatlingPhase = 'idle';
      }
    }

    // Apply barrel cluster rotation around its Z axis and existing recoil return
    this.cannonRecoil = Math.max(0, this.cannonRecoil - dt * 3.8);
    this.vehicle.cannonRecoilNode.position.z = -this.cannonRecoil;
    if (this.cannonBarrelSpin > 0.01) {
      this.vehicle.cannonBarrels.rotation.z += this.cannonBarrelSpin * dt;
    }
  }

  private updateProjectiles(dt: number) {
    // Missiles
    for (const m of this.fx.missiles) {
      if (!m.active) continue;
      m.age += dt;
      m.smokeTimer -= dt;

      // Gentle front-cone lock guidance toward nearest live target
      const spd = m.vel.length();
      const dir = m.vel.scale(1 / Math.max(0.01, spd));
      let bestIdx = -1;
      let bestScore = 999;
      for (let i = 0; i < this.yard.targets.length; i++) {
        const t = this.yard.targets[i];
        if (!t.alive) continue;
        const dx = t.pos.x - m.pos.x;
        const dz = t.pos.z - m.pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 34 || dist < 1.5) continue;
        const dot = (dx * dir.x + dz * dir.z) / dist;
        if (dot > 0.72 && dist < bestScore) {
          bestScore = dist;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const t = this.yard.targets[bestIdx];
        const desired = new Vector3(t.pos.x - m.pos.x, t.height * 0.5 - m.pos.y, t.pos.z - m.pos.z).normalize();
        const steered = Vector3.Lerp(dir, desired, Math.min(1, dt * 4.5)).normalize();
        m.vel.copyFrom(steered).scaleInPlace(spd);
        m.mesh.rotation.y = Math.atan2(steered.x, steered.z);
      }

      m.pos.addInPlace(m.vel.scale(dt));
      m.mesh.position.copyFrom(m.pos);

      if (m.smokeTimer <= 0) {
        m.smokeTimer = 0.032;
        this.fx.spawnSmoke(m.pos.clone(), new Vector3((Math.random() - 0.5) * 0.8, 1.0, (Math.random() - 0.5) * 0.8), 0.35, 1.55, 0.72);
        this.fx.spawnFire(m.pos.clone(), Vector3.Zero(), 0.22, 0.5, 0.14, 0);
      }

      let exploded = m.age >= m.life || m.pos.y <= 0.25 || Math.abs(m.pos.x) > this.yard.halfSize || Math.abs(m.pos.z) > this.yard.halfSize;

      if (!exploded) {
        for (const t of this.yard.targets) {
          if (!t.alive) continue;
          if (Math.hypot(m.pos.x - t.pos.x, m.pos.z - t.pos.z) < t.radius + 0.85) {
            exploded = true;
            break;
          }
        }
      }
      if (!exploded) {
        for (const b of this.yard.barriers) {
          if (m.pos.x >= b.minX && m.pos.x <= b.maxX && m.pos.z >= b.minZ && m.pos.z <= b.maxZ) {
            exploded = true;
            break;
          }
        }
      }

      if (exploded) {
        m.active = false;
        m.mesh.isVisible = false;
        this.fx.spawnExplosion(m.pos, 1.45);
        this.applySplashDamage(m.pos, 6.2, 40);
        this.cameraShake = Math.max(this.cameraShake, 0.28);
      }
    }

    // Heavy Specialty Cannon Shells
    for (const s of this.fx.shells) {
      if (!s.active) continue;
      s.age += dt;
      s.vel.y -= 3.8 * dt;
      s.pos.addInPlace(s.vel.scale(dt));
      s.mesh.position.copyFrom(s.pos);

      this.fx.spawnSmoke(s.pos.clone(), new Vector3(0, 0.6, 0), 0.32, 1.1, 0.38);

      let detonate = s.age >= s.life || s.pos.y <= 0.2 || Math.abs(s.pos.x) > this.yard.halfSize || Math.abs(s.pos.z) > this.yard.halfSize;
      if (!detonate) {
        for (const t of this.yard.targets) {
          if (!t.alive) continue;
          if (Math.hypot(s.pos.x - t.pos.x, s.pos.z - t.pos.z) < t.radius + 1.0) {
            detonate = true;
            break;
          }
        }
      }
      if (!detonate) {
        for (const b of this.yard.barriers) {
          if (s.pos.x >= b.minX && s.pos.x <= b.maxX && s.pos.z >= b.minZ && s.pos.z <= b.maxZ) {
            detonate = true;
            break;
          }
        }
      }
      if (detonate) {
        s.active = false;
        s.mesh.isVisible = false;
        this.fx.spawnExplosion(s.pos, 2.25);
        this.applySplashDamage(s.pos, 9.5, 80);
        this.cameraShake = Math.max(this.cameraShake, 0.45);
      }
    }

    // Ballistic arcing burning napalm canisters
    const napalmGravity = 22.5;
    for (const c of this.fx.napalmCanisters) {
      if (!c.active) continue;
      c.age += dt;
      c.trailTimer -= dt;
      c.vel.y -= napalmGravity * dt;
      c.pos.addInPlace(c.vel.scale(dt));
      c.mesh.position.copyFrom(c.pos);
      c.mesh.rotation.x += dt * 7.5;
      c.mesh.rotation.z += dt * 5.2;

      if (c.trailTimer <= 0) {
        c.trailTimer = 0.045;
        this.fx.spawnFire(
          c.pos.clone(),
          new Vector3((Math.random() - 0.5) * 0.9, 1.0 + Math.random() * 0.8, (Math.random() - 0.5) * 0.9),
          0.36,
          0.95,
          0.26,
          1.4,
        );
        this.fx.spawnSmoke(
          c.pos.clone(),
          new Vector3((Math.random() - 0.5) * 0.8, 1.4, (Math.random() - 0.5) * 0.8),
          0.28,
          1.15,
          0.55,
        );
      }

      let landed =
        c.age >= c.life ||
        c.pos.y <= 0.25 ||
        Math.abs(c.pos.x) > this.yard.halfSize ||
        Math.abs(c.pos.z) > this.yard.halfSize;

      if (!landed) {
        for (const t of this.yard.targets) {
          if (!t.alive) continue;
          if (c.pos.y <= t.height + 0.4 && Math.hypot(c.pos.x - t.pos.x, c.pos.z - t.pos.z) < t.radius + 0.7) {
            landed = true;
            break;
          }
        }
      }
      if (!landed) {
        for (const b of this.yard.barriers) {
          if (c.pos.y <= 1.5 && c.pos.x >= b.minX && c.pos.x <= b.maxX && c.pos.z >= b.minZ && c.pos.z <= b.maxZ) {
            landed = true;
            break;
          }
        }
      }

      if (landed) {
        c.active = false;
        c.mesh.isVisible = false;
        const impactPos = new Vector3(
          Math.max(-this.yard.halfSize + 2, Math.min(this.yard.halfSize - 2, c.pos.x)),
          0.14,
          Math.max(-this.yard.halfSize + 2, Math.min(this.yard.halfSize - 2, c.pos.z)),
        );
        this.fx.spawnNapalmSplash(impactPos);
        this.cameraShake = Math.max(this.cameraShake, 0.16);
        this.igniteTargetsInZone(impactPos, 3.6, 10);
      }
    }
  }

  private igniteTargetsInZone(center: Vector3, radius: number, directDmg = 0) {
    const r2 = radius * radius;
    for (let i = 0; i < this.yard.targets.length; i++) {
      const t = this.yard.targets[i];
      if (!t.alive) continue;
      const dx = t.pos.x - center.x;
      const dz = t.pos.z - center.z;
      const d2 = dx * dx + dz * dz;
      if (d2 <= r2) {
        t.burnTimer = Math.max(t.burnTimer, 2.2);
        if (directDmg > 0) {
          const len = Math.max(0.1, Math.sqrt(d2));
          this.damageTarget(i, directDmg, new Vector3(dx / len, 0, dz / len), 7);
        }
      }
    }
  }

  private updateBurnEffects(dt: number) {
    // Targets visibly catch fire & take periodic DoT while burning
    for (let i = 0; i < this.yard.targets.length; i++) {
      const t = this.yard.targets[i];
      if (!t.alive || t.burnTimer <= 0) continue;
      t.burnTimer = Math.max(0, t.burnTimer - dt);
      t.burnTick -= dt;
      if (t.burnTick <= 0) {
        t.burnTick = 0.42;
        this.fx.spawnFire(
          new Vector3(t.pos.x + (Math.random() - 0.5) * 0.65, t.height * 0.85, t.pos.z + (Math.random() - 0.5) * 0.65),
          new Vector3((Math.random() - 0.5) * 0.5, 2.6 + Math.random() * 1.4, (Math.random() - 0.5) * 0.5),
          0.38,
          1.1,
          0.36,
          1.6,
        );
        this.damageTarget(i, 8, new Vector3(0, 0, 1), 6);
      }
    }

    // Visual fire reaction if the car drives through an active burning ground zone
    this.carBurnTick = Math.max(0, this.carBurnTick - dt);
    if (this.carBurnTick <= 0) {
      for (const p of this.fx.napalmPatches) {
        if (!p.active) continue;
        const d = Math.hypot(this.carPos.x - p.pos.x, this.carPos.z - p.pos.z);
        if (d < p.radius + 0.9) {
          this.carBurnTick = 0.24;
          const side = Math.random() > 0.5 ? 1.05 : -1.05;
          this.fx.spawnFire(
            new Vector3(this.carPos.x + (Math.random() - 0.5) * side, 0.35, this.carPos.z + (Math.random() - 0.5) * 1.6),
            new Vector3((Math.random() - 0.5) * 1.0, 2.5 + Math.random() * 1.0, (Math.random() - 0.5) * 1.0),
            0.35,
            1.0,
            0.32,
            1.8,
          );
          break;
        }
      }
    }
  }

  private resolveCollisions(fwd: Vector3) {
    const carRadius = 1.9;
    const limit = this.yard.halfSize - carRadius - 0.5;
    if (this.carPos.x > limit) {
      this.carPos.x = limit;
      this.carSpeed *= 0.65;
    } else if (this.carPos.x < -limit) {
      this.carPos.x = -limit;
      this.carSpeed *= 0.65;
    }
    if (this.carPos.z > limit) {
      this.carPos.z = limit;
      this.carSpeed *= 0.65;
    } else if (this.carPos.z < -limit) {
      this.carPos.z = -limit;
      this.carSpeed *= 0.65;
    }

    // Simple AABB barrier collision response (no heavy physics engine!)
    for (const b of this.yard.barriers) {
      const closestX = Math.max(b.minX, Math.min(this.carPos.x, b.maxX));
      const closestZ = Math.max(b.minZ, Math.min(this.carPos.z, b.maxZ));
      const dx = this.carPos.x - closestX;
      const dz = this.carPos.z - closestZ;
      const d2 = dx * dx + dz * dz;
      const hitR = 1.55;
      if (d2 < hitR * hitR) {
        const d = Math.max(0.01, Math.sqrt(d2));
        const nx = dx / d;
        const nz = dz / d;
        this.carPos.x += nx * (hitR - d);
        this.carPos.z += nz * (hitR - d);
        this.carSpeed *= 0.55;
        this.fx.spawnSparks(new Vector3(closestX, 0.7, closestZ), 3, 6);
      }
    }

    // Ramming destructible crates/barrels with the front spike ram
    const impactSpeed = Math.abs(this.carSpeed);
    for (let i = 0; i < this.yard.targets.length; i++) {
      const t = this.yard.targets[i];
      if (!t.alive) continue;
      const dx = t.pos.x - this.carPos.x;
      const dz = t.pos.z - this.carPos.z;
      const dist = Math.hypot(dx, dz);
      const minD = t.radius + 1.85;
      if (dist < minD && impactSpeed > 2.2) {
        this.damageTarget(i, 45, fwd, Math.max(12, impactSpeed * 0.9));
        this.cameraShake = Math.max(this.cameraShake, 0.2);
      }
    }
  }

  private getEffectiveInput(dt: number): ControlInput {
    if (this.autoLoop && this.phase === 'drive') {
      this.autoTime += dt;
      this.autoWeaponTimer -= dt;
      const distFromCenter = Math.hypot(this.carPos.x, this.carPos.z);
      const tooCloseToWall = distFromCenter > 30;
      let wantLeft = Math.sin(this.autoTime * 0.55) > 0.22;
      let wantRight = Math.sin(this.autoTime * 0.55) < -0.22;
      if (tooCloseToWall) {
        const toCenter = Math.atan2(-this.carPos.x, -this.carPos.z);
        let diff = toCenter - this.carHeading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        wantLeft = diff < -0.15;
        wantRight = diff > 0.15;
      }

      const fireCycle: WeaponId[] = ['mg', 'napalm', 'missile', 'specialty'];
      const curW = fireCycle[this.autoWeaponIdx % fireCycle.length];
      if (this.autoWeaponTimer <= 0) {
        this.autoWeaponIdx += 1;
        this.autoWeaponTimer = fireCycle[this.autoWeaponIdx % fireCycle.length] === 'specialty' ? 4.4 : 2.0;
      }
      const firingNow = curW === 'specialty' ? this.autoWeaponTimer > 3.9 : this.autoWeaponTimer > 1.15;
      return {
        left: wantLeft,
        right: wantRight,
        gas: true,
        brake: false,
        mg: firingNow && curW === 'mg',
        napalm: firingNow && curW === 'napalm',
        missile: firingNow && curW === 'missile',
        specialty: firingNow && curW === 'specialty',
      };
    }

    return {
      left: this.keyInput.left || this.touchInput.left,
      right: this.keyInput.right || this.touchInput.right,
      gas: this.keyInput.gas || this.touchInput.gas,
      brake: this.keyInput.brake || this.touchInput.brake,
      mg: this.keyInput.mg || this.touchInput.mg,
      missile: this.keyInput.missile || this.touchInput.missile,
      napalm: this.keyInput.napalm || this.touchInput.napalm,
      specialty: this.keyInput.specialty || this.touchInput.specialty,
    };
  }

  private tick = () => {
    if (this.disposed || !this.ready || !this.engine || !this.scene || !this.scene.activeCamera) return;
    const rawDt = this.engine.getDeltaTime() / 1000;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    this.updateQualityGuard(dt);

    if (!this.paused) {
      // Cooldowns
      this.mgCooldown = Math.max(0, this.mgCooldown - dt);
      this.missileCooldown = Math.max(0, this.missileCooldown - dt);
      this.napalmCooldown = Math.max(0, this.napalmCooldown - dt);
      this.specialtyCooldown = Math.max(0, this.specialtyCooldown - dt);

      if (this.phase === 'drive') {
        const inp = this.getEffectiveInput(dt);
        const steerInput = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);

        // Front wheel visible steering interpolation
        const targetSteer = steerInput * 0.56;
        this.steerAngle += (targetSteer - this.steerAngle) * Math.min(1, dt * 11);

        // Arcade-responsive muscle car acceleration & reverse
        const maxSpeed = 24;
        const maxRev = -11;
        if (inp.gas) {
          this.carSpeed += 20 * dt;
        } else if (inp.brake) {
          this.carSpeed -= (this.carSpeed > 0.5 ? 28 : 13) * dt;
        } else {
          // Natural rolling resistance
          const drag = Math.sign(this.carSpeed) * Math.min(Math.abs(this.carSpeed), 9.5 * dt);
          this.carSpeed -= drag;
        }
        this.carSpeed = Math.max(maxRev, Math.min(maxSpeed, this.carSpeed));

        // Heading turns smoothly relative to speed (allows reversing cleanly!)
        const speedFactor = Math.min(1, Math.abs(this.carSpeed) / 5.5);
        const reverseDir = this.carSpeed >= -0.05 ? 1 : -1;
        this.carHeading += this.steerAngle * 2.55 * speedFactor * reverseDir * dt;

        const fwd = this.getForwardVector();
        this.carPos.x += fwd.x * this.carSpeed * dt;
        this.carPos.z += fwd.z * this.carSpeed * dt;

        this.resolveCollisions(fwd);

        // Subtle muscle-car squat/dive & cornering body roll
        const accelTilt = inp.gas ? -0.025 : inp.brake && this.carSpeed > 1 ? 0.032 : 0;
        const rollTilt = -steerInput * speedFactor * 0.045;
        this.bodyPitch += (accelTilt - this.bodyPitch) * Math.min(1, dt * 8);
        this.bodyRoll += (rollTilt - this.bodyRoll) * Math.min(1, dt * 8);

        // Spin wheels visually proportional to ground speed
        this.wheelSpinAngle += this.carSpeed * dt;

        // Fire active weapons
        this.activeWeapon = null;
        if (inp.mg) this.tryFireMg();
        if (inp.missile) this.tryFireMissile();
        if (inp.napalm) this.tryFireNapalm();
        if (inp.specialty) this.tryFireSpecialty();

        // Update vehicle rig transforms
        this.vehicle.root.position.copyFrom(this.carPos);
        this.vehicle.root.rotation.y = this.carHeading;
        this.vehicle.chassisNode.rotation.x = this.bodyPitch;
        this.vehicle.chassisNode.rotation.z = this.bodyRoll;
        this.vehicle.frontLeftSteer.rotation.y = this.steerAngle;
        this.vehicle.frontRightSteer.rotation.y = this.steerAngle;

        for (const w of this.vehicle.wheels) {
          w.spinNode.rotation.x = this.wheelSpinAngle / w.radius;
        }

        // Whip antenna sway
        const antTargetX = Math.max(-0.28, Math.min(0.28, -this.carSpeed * 0.012));
        this.vehicle.antennaNode.rotation.x += (antTargetX - this.vehicle.antennaNode.rotation.x) * Math.min(1, dt * 6);
        this.vehicle.antennaNode.rotation.z += (-this.bodyRoll * 2.2 - this.vehicle.antennaNode.rotation.z) * Math.min(1, dt * 8);

        // Chase camera smooth tracking
        const isPortrait = (this.canvas.clientWidth || 1) < (this.canvas.clientHeight || 1);
        const backDist = (isPortrait ? 10.6 : 9.3) + Math.min(1.6, Math.abs(this.carSpeed) * 0.05);
        const camHeight = isPortrait ? 4.4 : 3.85;
        const desiredCamPos = new Vector3(
          this.carPos.x - fwd.x * backDist,
          camHeight,
          this.carPos.z - fwd.z * backDist,
        );
        this.chaseCam.position = Vector3.Lerp(this.chaseCam.position, desiredCamPos, Math.min(1, dt * 6.8));
        if (this.cameraShake > 0.005) {
          this.chaseCam.position.x += (Math.random() - 0.5) * this.cameraShake;
          this.chaseCam.position.y += (Math.random() - 0.5) * this.cameraShake * 0.6;
          this.cameraShake = Math.max(0, this.cameraShake - dt * 1.4);
        }
        const lookAhead = new Vector3(
          this.carPos.x + fwd.x * 2.8,
          1.35,
          this.carPos.z + fwd.z * 2.8,
        );
        this.chaseCam.setTarget(lookAhead);
      } else {
        // SHOWCASE slow orbit when not dragging
        if (!this.showcaseUserDragging) {
          this.showcaseCam.alpha += dt * 0.34;
        }
        this.showcaseCam.target.set(this.carPos.x, 1.15, this.carPos.z);
        this.vehicle.antennaNode.rotation.x *= Math.max(0, 1 - dt * 5);
        this.vehicle.antennaNode.rotation.z *= Math.max(0, 1 - dt * 5);
      }

      // Keep Gatling Barrage burst & barrel spin animating smoothly in both DRIVE and SHOWCASE
      this.updateGatlingBarrage(dt);

      // Projectiles, burning napalm patches, DoT fire & destructible target updates
      this.updateProjectiles(dt);
      this.fx.update(dt, (pos, radius) => {
        this.igniteTargetsInZone(pos, radius + 0.45, 0);
      });
      this.updateBurnEffects(dt);
      this.yard.update(dt);
    }

    this.scene.render();

    this.hudEmitTimer -= dt;
    if (this.hudEmitTimer <= 0) {
      this.hudEmitTimer = 0.08;
      this.emitHud();
    }
  };

  private emitHud() {
    let alive = 0;
    for (const t of this.yard.targets) {
      if (t.alive) alive++;
    }
    this.onHudUpdate({
      fps: this.fps,
      speedKmh: Math.round(Math.abs(this.carSpeed) * 4.2),
      phase: this.phase,
      autoLoop: this.autoLoop,
      paused: this.paused,
      lowQuality: this.lowQuality,
      targetsDestroyed: this.targetsDestroyed,
      targetsAlive: alive,
      targetsTotal: this.yard.targets.length,
      cooldowns: {
        mg: Math.min(1, this.mgCooldown / 0.08),
        missile: Math.min(1, this.missileCooldown / 1.05),
        napalm: Math.min(1, this.napalmCooldown / VendettaEngine.NAPALM_COOLDOWN_SEC),
        specialty:
          this.gatlingPhase === 'spinup' || this.gatlingPhase === 'firing'
            ? this.gatlingRoundsRemaining / VendettaEngine.GATLING_ROUNDS_PER_BURST
            : Math.min(1, this.specialtyCooldown / VendettaEngine.GATLING_COOLDOWN_SEC),
      },
      activeWeapon: this.activeWeapon,
      errorMessage: this.errorMessage,
    });
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    try {
      this.engine?.stopRenderLoop(this.tick);
    } catch { /* ignore */ }
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('resize', this.handleResize);

    if (this.shadowGen) {
      try { this.shadowGen.dispose(); } catch { /* ignore */ }
      this.shadowGen = null;
    }
    try { this.fx?.dispose(); } catch { /* ignore */ }
    try { this.vehicle?.dispose(); } catch { /* ignore */ }
    try { this.yard?.dispose(); } catch { /* ignore */ }
    try { this.scene?.dispose(); } catch { /* ignore */ }
    try { this.engine?.dispose(); } catch { /* ignore */ }
  }
}
