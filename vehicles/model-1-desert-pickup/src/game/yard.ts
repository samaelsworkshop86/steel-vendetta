import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import type { Scene } from '@babylonjs/core/scene';
import type { SharedMaterials } from './textures';

export interface BoxCollider {
  x: number;
  z: number;
  halfW: number;
  halfD: number;
  height: number;
}

export interface DestructibleTarget {
  mesh: Mesh;
  kind: 'crate' | 'barrel';
  homePos: Vector3;
  pos: Vector3;
  vel: Vector3;
  rotVel: Vector3;
  halfW: number;
  halfD: number;
  height: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnTimer: number;
}

export interface TestYard {
  ground: Mesh;
  arenaHalfSize: number;
  barriers: BoxCollider[];
  targets: DestructibleTarget[];
  hitTarget: (target: DestructibleTarget, damage: number, impulse: Vector3) => boolean;
  damageRadius: (center: Vector3, radius: number, damage: number, force: number) => DestructibleTarget[];
  update: (dt: number) => void;
  dispose: () => void;
}

export function buildTestYard(scene: Scene, mats: SharedMaterials): TestYard {
  const arenaHalfSize = 46;
  const disposables: Mesh[] = [];

  // Flat sunlit desert test yard ground
  const ground = CreateGround('yard_ground', { width: 150, height: 150, subdivisions: 2 }, scene);
  ground.material = mats.desertGround;
  ground.receiveShadows = true;
  disposables.push(ground);

  // Subtle distant low-poly mesa/dune ring for desert horizon framing (merged single mesh)
  const mesaParts: Mesh[] = [];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2;
    const dist = 66 + (i % 3) * 6;
    const w = 18 + (i % 4) * 5;
    const h = 4.5 + ((i * 7) % 5) * 1.8;
    const rock = CreateCylinder(
      `mesa_${i}`,
      { diameterTop: w * 0.65, diameterBottom: w * 1.15, height: h, tessellation: 6 },
      scene
    );
    rock.position.set(Math.cos(a) * dist, h * 0.42, Math.sin(a) * dist);
    rock.rotation.y = a + 0.4;
    rock.material = mats.mesaRock;
    mesaParts.push(rock);
  }
  const mergedMesas = Mesh.MergeMeshes(mesaParts, true, true, undefined, false, false);
  if (mergedMesas) {
    mergedMesas.name = 'yard_mesas';
    mergedMesas.material = mats.mesaRock;
    disposables.push(mergedMesas);
  }

  // Merged static concrete barriers (simple box colliders)
  const barrierSpecs: BoxCollider[] = [
    // Low jersey barriers creating a clear forward firing lane & driving loop
    { x: -13, z: 14, halfW: 3.0, halfD: 0.65, height: 1.3 },
    { x: 13, z: 14, halfW: 3.0, halfD: 0.65, height: 1.3 },
    { x: -18, z: -12, halfW: 0.7, halfD: 3.2, height: 1.3 },
    { x: 18, z: -12, halfW: 0.7, halfD: 3.2, height: 1.3 },
    { x: 0, z: 32, halfW: 4.5, halfD: 0.75, height: 1.4 },
    { x: 0, z: -32, halfW: 4.5, halfD: 0.75, height: 1.4 },
  ];

  const barrierMeshes: Mesh[] = barrierSpecs.map((b, i) => {
    const m = CreateBox(
      `barrier_${i}`,
      { width: b.halfW * 2, height: b.height, depth: b.halfD * 2 },
      scene
    );
    m.position.set(b.x, b.height * 0.5, b.z);
    m.material = mats.concreteBarrier;
    return m;
  });

  // Low perimeter concrete blocks around yard edge
  const periHalf = arenaHalfSize + 1.0;
  for (let i = -3; i <= 3; i++) {
    const off = i * 13;
    const sides = [
      { x: off, z: periHalf, w: 6.5, d: 1.1 },
      { x: off, z: -periHalf, w: 6.5, d: 1.1 },
      { x: periHalf, z: off, w: 1.1, d: 6.5 },
      { x: -periHalf, z: off, w: 1.1, d: 6.5 },
    ];
    for (const s of sides) {
      const m = CreateBox('peri', { width: s.w, height: 1.25, depth: s.d }, scene);
      m.position.set(s.x, 0.625, s.z);
      m.material = mats.concreteBarrier;
      barrierMeshes.push(m);
    }
  }

  const mergedBarriers = Mesh.MergeMeshes(barrierMeshes, true, true, undefined, false, false);
  if (mergedBarriers) {
    mergedBarriers.name = 'yard_barriers';
    mergedBarriers.material = mats.concreteBarrier;
    mergedBarriers.receiveShadows = true;
    disposables.push(mergedBarriers);
  }

  // Instanced repeated yard pylons (single draw call via thin instances!)
  const pylonBase = CreateCylinder('yard_pylon', { diameter: 0.42, height: 2.2, tessellation: 6 }, scene);
  pylonBase.material = mats.rustIron;
  const pylonPositions: Vector3[] = [];
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      pylonPositions.push(new Vector3(sx * 26, 1.1, sz * 26));
      pylonPositions.push(new Vector3(sx * 38, 1.1, sz * 14));
      pylonPositions.push(new Vector3(sx * 14, 1.1, sz * 38));
    }
  }
  const matrices = new Float32Array(pylonPositions.length * 16);
  pylonPositions.forEach((p, idx) => {
    Matrix.Translation(p.x, p.y, p.z).copyToArray(matrices, idx * 16);
  });
  pylonBase.thinInstanceSetBuffer('matrix', matrices, 16, true);
  disposables.push(pylonBase);

  // Destructible target crates & hazard barrels arranged directly ahead & around yard
  const targets: DestructibleTarget[] = [];

  const spawnTarget = (kind: 'crate' | 'barrel', x: number, z: number) => {
    const isCrate = kind === 'crate';
    const mesh = isCrate
      ? CreateBox(`t_crate_${targets.length}`, { size: 1.5 }, scene)
      : CreateCylinder(`t_barrel_${targets.length}`, { diameter: 1.05, height: 1.5, tessellation: 10 }, scene);
    mesh.material = isCrate ? mats.crateWood : mats.targetBarrel;
    mesh.position.set(x, 0.75, z);
    disposables.push(mesh);

    targets.push({
      mesh,
      kind,
      homePos: new Vector3(x, 0.75, z),
      pos: new Vector3(x, 0.75, z),
      vel: Vector3.Zero(),
      rotVel: Vector3.Zero(),
      halfW: isCrate ? 0.78 : 0.56,
      halfD: isCrate ? 0.78 : 0.56,
      height: 1.5,
      hp: isCrate ? 45 : 30,
      maxHp: isCrate ? 45 : 30,
      alive: true,
      respawnTimer: 0,
    });
  };

  // Straight ahead firing range cluster (so weapons immediately hit visible targets!)
  spawnTarget('crate', -2.6, 17);
  spawnTarget('barrel', 0, 16.5);
  spawnTarget('crate', 2.6, 17);
  spawnTarget('barrel', -1.2, 21.5);
  spawnTarget('barrel', 1.4, 21.5);
  spawnTarget('crate', 0, 26);

  // Left & right flank clusters for driving loop & wide arcs
  spawnTarget('barrel', -12, 8);
  spawnTarget('crate', -15, 6);
  spawnTarget('barrel', 12, 8);
  spawnTarget('crate', 15, 6);

  spawnTarget('crate', -14, -18);
  spawnTarget('barrel', -11, -16);
  spawnTarget('crate', 14, -18);
  spawnTarget('barrel', 11, -16);

  spawnTarget('barrel', -24, 0);
  spawnTarget('barrel', 24, 0);

  const hitTarget = (target: DestructibleTarget, damage: number, impulse: Vector3): boolean => {
    if (!target.alive) return false;
    target.hp -= damage;
    target.vel.addInPlace(impulse);
    target.rotVel.set(
      (Math.random() - 0.5) * 6,
      (Math.random() - 0.5) * 6,
      (Math.random() - 0.5) * 6
    );
    if (target.hp <= 0) {
      target.alive = false;
      target.respawnTimer = 4.2;
      target.mesh.isVisible = false;
      return true;
    }
    return false;
  };

  const damageRadius = (center: Vector3, radius: number, damage: number, force: number): DestructibleTarget[] => {
    const destroyed: DestructibleTarget[] = [];
    for (const t of targets) {
      if (!t.alive) continue;
      const diff = t.pos.subtract(center);
      const dist = diff.length();
      if (dist <= radius) {
        const falloff = 1 - dist / radius;
        const dir = dist > 0.05 ? diff.normalize() : new Vector3(0, 1, 0);
        dir.y = Math.max(0.45, dir.y + 0.55);
        const died = hitTarget(t, damage * (0.4 + falloff * 0.8), dir.scale(force * (0.5 + falloff)));
        if (died) destroyed.push(t);
      }
    }
    return destroyed;
  };

  const update = (dt: number) => {
    for (const t of targets) {
      if (!t.alive) {
        t.respawnTimer -= dt;
        if (t.respawnTimer <= 0) {
          t.alive = true;
          t.hp = t.maxHp;
          t.pos.copyFrom(t.homePos);
          t.vel.setAll(0);
          t.rotVel.setAll(0);
          t.mesh.position.copyFrom(t.homePos);
          t.mesh.rotation.setAll(0);
          t.mesh.isVisible = true;
        }
        continue;
      }

      // Simple lightweight bounce/drag motion when struck or rammed
      if (t.vel.lengthSquared() > 0.002 || t.pos.y > t.homePos.y + 0.01) {
        t.vel.y -= 20 * dt;
        t.pos.addInPlace(t.vel.scale(dt));
        t.mesh.rotation.addInPlace(t.rotVel.scale(dt));

        if (t.pos.y <= t.homePos.y) {
          t.pos.y = t.homePos.y;
          if (Math.abs(t.vel.y) > 2.2) {
            t.vel.y = -t.vel.y * 0.25;
          } else {
            t.vel.y = 0;
          }
          t.vel.x *= Math.max(0, 1 - 6 * dt);
          t.vel.z *= Math.max(0, 1 - 6 * dt);
          t.rotVel.scaleInPlace(Math.max(0, 1 - 6 * dt));
        }

        // Clamp inside arena bounds
        t.pos.x = Math.max(-arenaHalfSize + 1.5, Math.min(arenaHalfSize - 1.5, t.pos.x));
        t.pos.z = Math.max(-arenaHalfSize + 1.5, Math.min(arenaHalfSize - 1.5, t.pos.z));
        t.mesh.position.copyFrom(t.pos);
      }
    }
  };

  return {
    ground,
    arenaHalfSize,
    barriers: barrierSpecs,
    targets,
    hitTarget,
    damageRadius,
    update,
    dispose: () => {
      disposables.forEach((m) => m.dispose());
    },
  };
}
