// Pickups: secondary-weapon orbs and health packs placed on the Arena 1
// module's exported spawn points. Orb grants 2 shots (max 2 held), taken
// orbs / health packs respawn after ~25 s.
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { PICKUP_ORB_SPAWN_POINTS, HEALTH_PICKUP_POINTS } from '../lib/arena/arena1.js';

const RESPAWN_S = 25;
export const HEAL_AMOUNT = 300;

export class Pickups {
  constructor(scene) {
    this.scene = scene;
    this.orbs = [];
    this.healths = [];
    const mkMat = (hex, emissive) => {
      const m = new StandardMaterial('pk-mat', scene);
      m.diffuseColor = Color3.FromHexString(hex);
      m.emissiveColor = Color3.FromHexString(emissive);
      m.specularColor = Color3.Black();
      return m;
    };
    this.matMissile = mkMat('#7a1408', '#ff2d12');
    this.matNapalm = mkMat('#7a3a00', '#ff8c1a');
    this.matHealth = mkMat('#0d5c1e', '#2eff5e');
    this.matCross = mkMat('#e8f5e9', '#b9ffcc');
    PICKUP_ORB_SPAWN_POINTS.forEach((pt, i) => {
      const root = new TransformNode('orb-' + pt.id, scene);
      const ball = CreateSphere('orb-ball', { diameter: 1.5 }, scene);
      ball.parent = root;
      const ring = CreateTorus('orb-ring', { diameter: 2.3, thickness: 0.14, tessellation: 20 }, scene);
      ring.rotation.x = Math.PI / 2.4;
      ring.parent = root;
      root.position.set(pt.position.x, pt.position.y, pt.position.z);
      this.orbs.push({ data: pt, root, ball, ring, type: 'missile', active: true, timer: 0, phase: i * 0.7 });
    });
    HEALTH_PICKUP_POINTS.forEach((pt, i) => {
      const root = new TransformNode('hp-' + pt.id, scene);
      const ball = CreateSphere('hp-ball', { diameter: 1.4 }, scene);
      ball.material = this.matHealth;
      ball.parent = root;
      const c1 = CreateBox('hp-c1', { width: 1.5, height: 0.45, depth: 0.3 }, scene);
      c1.material = this.matCross;
      c1.parent = root;
      const c2 = CreateBox('hp-c2', { width: 0.45, height: 1.5, depth: 0.3 }, scene);
      c2.material = this.matCross;
      c2.parent = root;
      root.position.set(pt.position.x, pt.position.y, pt.position.z);
      this.healths.push({ data: pt, root, active: true, timer: 0, phase: i * 0.9 });
    });
  }

  _applyOrbMaterial(o) {
    const mat = o.type === 'missile' ? this.matMissile : this.matNapalm;
    o.ball.material = mat;
    o.ring.material = mat;
  }

  reset() {
    // Alternate types, then shuffle so each match differs.
    const types = this.orbs.map((_, i) => (i % 2 === 0 ? 'missile' : 'napalm'));
    for (let i = types.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [types[i], types[j]] = [types[j], types[i]];
    }
    this.orbs.forEach((o, i) => {
      o.type = types[i];
      o.active = true;
      o.timer = 0;
      o.root.setEnabled(true);
      this._applyOrbMaterial(o);
    });
    for (const h of this.healths) {
      h.active = true;
      h.timer = 0;
      h.root.setEnabled(true);
    }
  }

  /** Active points for AI / minimap: {x, z, kind:'orb'|'health', type} */
  activePoints() {
    const out = [];
    for (const o of this.orbs) if (o.active) out.push({ x: o.data.position.x, z: o.data.position.z, kind: 'orb', type: o.type });
    for (const h of this.healths) if (h.active) out.push({ x: h.data.position.x, z: h.data.position.z, kind: 'health', type: 'health' });
    return out;
  }

  update(dt, vehicles, elapsed) {
    for (const o of this.orbs) {
      if (!o.active) {
        o.timer -= dt;
        if (o.timer <= 0) { o.active = true; o.root.setEnabled(true); }
        continue;
      }
      o.root.position.y = o.data.position.y + Math.sin(elapsed * 2.2 + o.phase) * 0.22;
      o.root.rotation.y += dt * 1.6;
      for (const v of vehicles) {
        if (!v.alive) continue;
        const dx = v.pos.x - o.data.position.x;
        const dz = v.pos.z - o.data.position.z;
        if (dx * dx + dz * dz < 3.4 * 3.4 && Math.abs(v.pos.y - o.data.surfaceY) < 3.4) {
          if (v.giveSecondary(o.type)) {
            o.active = false;
            o.timer = RESPAWN_S;
            o.root.setEnabled(false);
          }
          break;
        }
      }
    }
    for (const h of this.healths) {
      if (!h.active) {
        h.timer -= dt;
        if (h.timer <= 0) { h.active = true; h.root.setEnabled(true); }
        continue;
      }
      h.root.position.y = h.data.position.y + Math.sin(elapsed * 2.0 + h.phase) * 0.2;
      h.root.rotation.y += dt * 1.2;
      for (const v of vehicles) {
        if (!v.alive) continue;
        const dx = v.pos.x - h.data.position.x;
        const dz = v.pos.z - h.data.position.z;
        if (dx * dx + dz * dz < 3.4 * 3.4 && Math.abs(v.pos.y - h.data.surfaceY) < 3.4) {
          if (v.heal(HEAL_AMOUNT)) {
            h.active = false;
            h.timer = RESPAWN_S;
            h.root.setEnabled(false);
          }
          break;
        }
      }
    }
  }
}
