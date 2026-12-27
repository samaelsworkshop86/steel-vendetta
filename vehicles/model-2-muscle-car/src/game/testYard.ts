import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/instancedMesh';
import '@babylonjs/core/Meshes/groundMesh';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import {
  createYardGroundTexture,
  createHazardTexture,
  createCrateTexture,
  createBarrelTexture,
} from './textures';

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface DestructibleTarget {
  id: number;
  kind: 'crate' | 'barrel';
  mesh: Mesh;
  spawnPos: Vector3;
  pos: Vector3;
  vel: Vector3;
  rotVel: Vector3;
  radius: number;
  height: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  dyingTimer: number;
  respawnTimer: number;
  hitFlash: number;
  burnTimer: number;
  burnTick: number;
}

export interface TestYard {
  halfSize: number;
  ground: Mesh;
  barriers: BoxCollider[];
  targets: DestructibleTarget[];
  shadowMeshes: AbstractMesh[];
  update: (dt: number) => void;
  resetTargets: () => void;
  dispose: () => void;
}

/**
 * Lightweight proving-ground test yard:
 *  - Bright concrete floor with painted slab grid & X marks (high contrast against Model 2!)
 *  - Merged perimeter concrete walls (1 draw call)
 *  - Instanced concrete Jersey barriers (1 source mesh + instances)
 *  - Destructible wooden/steel crates and flammable fuel barrels with box/cylinder colliders & timed respawn
 */
export function buildTestYard(scene: Scene): TestYard {
  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(o: T): T => {
    disposables.push(o);
    return o;
  };

  const halfSize = 58;
  const shadowMeshes: AbstractMesh[] = [];

  // Ground plane
  const groundTex = track(createYardGroundTexture(scene));
  const groundMat = track(new StandardMaterial('yardGroundMat', scene));
  groundMat.diffuseTexture = groundTex;
  groundMat.specularColor = new Color3(0.08, 0.08, 0.08);
  groundMat.specularPower = 8;

  const ground = track(CreateGround('yardGround', { width: halfSize * 2 + 40, height: halfSize * 2 + 40, subdivisions: 2 }, scene));
  ground.material = groundMat;
  ground.receiveShadows = true;
  ground.isPickable = false;

  // Shared materials
  const wallMat = track(new StandardMaterial('yardWallMat', scene));
  wallMat.diffuseColor = new Color3(0.54, 0.53, 0.51);
  wallMat.specularColor = new Color3(0.08, 0.08, 0.08);

  const hazardTex = track(createHazardTexture(scene));
  const hazardMat = track(new StandardMaterial('yardHazardMat', scene));
  hazardMat.diffuseTexture = hazardTex;
  hazardMat.specularColor = new Color3(0.1, 0.1, 0.1);

  const crateTex = track(createCrateTexture(scene));
  const crateMat = track(new StandardMaterial('yardCrateMat', scene));
  crateMat.diffuseTexture = crateTex;
  crateMat.specularColor = new Color3(0.14, 0.12, 0.1);

  const barrelTex = track(createBarrelTexture(scene));
  const barrelMat = track(new StandardMaterial('yardBarrelMat', scene));
  barrelMat.diffuseTexture = barrelTex;
  barrelMat.specularColor = new Color3(0.28, 0.24, 0.2);

  // Merged perimeter walls (single draw call!)
  const wallHeight = 2.6;
  const wallThick = 2.4;
  const wN = CreateBox('wallN', { width: halfSize * 2 + wallThick * 2, height: wallHeight, depth: wallThick }, scene);
  wN.position.set(0, wallHeight / 2, halfSize + wallThick / 2);
  const wS = CreateBox('wallS', { width: halfSize * 2 + wallThick * 2, height: wallHeight, depth: wallThick }, scene);
  wS.position.set(0, wallHeight / 2, -halfSize - wallThick / 2);
  const wE = CreateBox('wallE', { width: wallThick, height: wallHeight, depth: halfSize * 2 }, scene);
  wE.position.set(halfSize + wallThick / 2, wallHeight / 2, 0);
  const wW = CreateBox('wallW', { width: wallThick, height: wallHeight, depth: halfSize * 2 }, scene);
  wW.position.set(-halfSize - wallThick / 2, wallHeight / 2, 0);

  for (const w of [wN, wS, wE, wW]) w.computeWorldMatrix(true);
  const mergedWalls = Mesh.MergeMeshes([wN, wS, wE, wW], true, true, undefined, false, false);
  if (mergedWalls) {
    mergedWalls.name = 'yardPerimeterWalls';
    mergedWalls.material = wallMat;
    mergedWalls.receiveShadows = true;
    track(mergedWalls);
  }

  // Painted yellow/black caution corner stripes merged into 1 draw call
  const stripeParts: Mesh[] = [];
  for (const [sx, sz, rot] of [
    [-halfSize + 10, halfSize - 0.1, 0],
    [halfSize - 10, halfSize - 0.1, 0],
    [-halfSize + 10, -halfSize + 0.1, 0],
    [halfSize - 10, -halfSize + 0.1, 0],
    [halfSize - 0.1, 14, Math.PI / 2],
    [-halfSize + 0.1, -14, Math.PI / 2],
  ]) {
    const s = CreateBox('wallStripe', { width: 12, height: 0.7, depth: 0.25 }, scene);
    s.position.set(sx, 0.9, sz);
    s.rotation.y = rot;
    s.computeWorldMatrix(true);
    stripeParts.push(s);
  }
  const mergedStripes = Mesh.MergeMeshes(stripeParts, true, true, undefined, false, false);
  if (mergedStripes) {
    mergedStripes.name = 'yardWallStripes';
    mergedStripes.material = hazardMat;
    track(mergedStripes);
  }

  // Instanced concrete Jersey barriers (low draw calls!)
  const barrierBase = track(CreateBox('jerseyBarrierBase', { width: 5.4, height: 1.35, depth: 1.15 }, scene));
  barrierBase.material = wallMat;
  barrierBase.receiveShadows = true;
  barrierBase.isVisible = false;

  const barrierPlacements: Array<{ x: number; z: number; rotY: number }> = [
    { x: -16, z: 18, rotY: 0.25 },
    { x: 16, z: 18, rotY: -0.25 },
    { x: -24, z: -8, rotY: Math.PI / 2 },
    { x: 24, z: -8, rotY: Math.PI / 2 },
    { x: -10, z: -26, rotY: 0 },
    { x: 10, z: -26, rotY: 0 },
    { x: 0, z: 38, rotY: 0 },
  ];

  const barriers: BoxCollider[] = [];
  barrierPlacements.forEach((bp, idx) => {
    const inst = track(barrierBase.createInstance(`barrier_${idx}`));
    inst.position.set(bp.x, 0.675, bp.z);
    inst.rotation.y = bp.rotY;
    inst.receiveShadows = true;
    shadowMeshes.push(inst);

    const cos = Math.abs(Math.cos(bp.rotY));
    const sin = Math.abs(Math.sin(bp.rotY));
    const hx = (5.4 * cos + 1.15 * sin) * 0.5;
    const hz = (5.4 * sin + 1.15 * cos) * 0.5;
    barriers.push({
      minX: bp.x - hx,
      maxX: bp.x + hx,
      minZ: bp.z - hz,
      maxZ: bp.z + hz,
    });
  });

  // Destructible target crates & explosive fuel barrels arranged in clear firing lanes
  const targets: DestructibleTarget[] = [];

  const crateSpecs = [
    { x: 0, z: 16 },
    { x: -3.2, z: 21 },
    { x: 3.2, z: 21 },
    { x: -12, z: 6 },
    { x: 12, z: 6 },
    { x: -14, z: -18 },
    { x: 14, z: -18 },
    { x: 0, z: -16 },
    { x: -26, z: 22 },
    { x: 26, z: 22 },
  ];

  crateSpecs.forEach((sp, i) => {
    const size = 1.5;
    const mesh = track(CreateBox(`crate_${i}`, { size }, scene));
    mesh.material = crateMat;
    mesh.position.set(sp.x, size / 2, sp.z);
    mesh.receiveShadows = true;
    shadowMeshes.push(mesh);
    targets.push({
      id: targets.length,
      kind: 'crate',
      mesh,
      spawnPos: new Vector3(sp.x, size / 2, sp.z),
      pos: new Vector3(sp.x, size / 2, sp.z),
      vel: Vector3.Zero(),
      rotVel: Vector3.Zero(),
      radius: 0.92,
      height: size,
      hp: 30,
      maxHp: 30,
      alive: true,
      dyingTimer: 0,
      respawnTimer: 0,
      hitFlash: 0,
      burnTimer: 0,
      burnTick: 0,
    });
  });

  const barrelSpecs = [
    { x: -1.8, z: 13.5 },
    { x: 1.8, z: 13.5 },
    { x: 0, z: 26.5 },
    { x: -8.5, z: 18 },
    { x: 8.5, z: 18 },
    { x: -18, z: -4 },
    { x: 18, z: -4 },
    { x: -6, z: -20 },
    { x: 6, z: -20 },
    { x: 0, z: 32 },
  ];

  barrelSpecs.forEach((sp, i) => {
    const h = 1.48;
    const mesh = track(CreateCylinder(`barrel_${i}`, { height: h, diameter: 0.96, tessellation: 12 }, scene));
    mesh.material = barrelMat;
    mesh.position.set(sp.x, h / 2, sp.z);
    mesh.receiveShadows = true;
    shadowMeshes.push(mesh);
    targets.push({
      id: targets.length,
      kind: 'barrel',
      mesh,
      spawnPos: new Vector3(sp.x, h / 2, sp.z),
      pos: new Vector3(sp.x, h / 2, sp.z),
      vel: Vector3.Zero(),
      rotVel: Vector3.Zero(),
      radius: 0.65,
      height: h,
      hp: 20,
      maxHp: 20,
      alive: true,
      dyingTimer: 0,
      respawnTimer: 0,
      hitFlash: 0,
      burnTimer: 0,
      burnTick: 0,
    });
  });

  const resetTargets = () => {
    for (const t of targets) {
      t.pos.copyFrom(t.spawnPos);
      t.vel.setAll(0);
      t.rotVel.setAll(0);
      t.hp = t.maxHp;
      t.alive = true;
      t.dyingTimer = 0;
      t.respawnTimer = 0;
      t.hitFlash = 0;
      t.burnTimer = 0;
      t.burnTick = 0;
      t.mesh.position.copyFrom(t.spawnPos);
      t.mesh.rotation.setAll(0);
      t.mesh.scaling.setAll(1);
      t.mesh.isVisible = true;
    }
  };

  const update = (dt: number) => {
    for (const t of targets) {
      if (t.alive) {
        if (t.hitFlash > 0) {
          t.hitFlash -= dt;
          const shake = Math.sin(t.hitFlash * 48) * 0.08;
          t.mesh.scaling.set(1 + Math.abs(shake), 1 - Math.abs(shake) * 0.6, 1 + Math.abs(shake));
          if (t.hitFlash <= 0) {
            t.mesh.scaling.setAll(1);
          }
        }
      } else if (t.dyingTimer > 0) {
        t.dyingTimer -= dt;
        t.vel.y -= 24 * dt;
        t.pos.addInPlace(t.vel.scale(dt));
        if (t.pos.y < t.height * 0.35) {
          t.pos.y = t.height * 0.35;
          t.vel.y *= -0.35;
          t.vel.x *= 0.72;
          t.vel.z *= 0.72;
        }
        t.mesh.position.copyFrom(t.pos);
        t.mesh.rotation.x += t.rotVel.x * dt;
        t.mesh.rotation.y += t.rotVel.y * dt;
        t.mesh.rotation.z += t.rotVel.z * dt;
        const shrink = Math.max(0.01, Math.min(1, t.dyingTimer / 0.35));
        t.mesh.scaling.setAll(shrink);
        if (t.dyingTimer <= 0) {
          t.mesh.isVisible = false;
          t.respawnTimer = 4.2;
        }
      } else if (t.respawnTimer > 0) {
        t.respawnTimer -= dt;
        if (t.respawnTimer <= 0) {
          t.pos.copyFrom(t.spawnPos);
          t.vel.setAll(0);
          t.rotVel.setAll(0);
          t.hp = t.maxHp;
          t.alive = true;
          t.hitFlash = 0.2;
          t.mesh.position.copyFrom(t.spawnPos);
          t.mesh.rotation.setAll(0);
          t.mesh.scaling.setAll(0.4);
          t.mesh.isVisible = true;
        }
      }
    }
  };

  return {
    halfSize,
    ground,
    barriers,
    targets,
    shadowMeshes,
    update,
    resetTargets,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}
