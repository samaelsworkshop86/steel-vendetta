// Occlusion see-through fade — ENGINE layer only (the arena module in
// lib/ is used as-is and never modified).
//
// When a structure stands between the chase camera and a vehicle, THAT
// structure — and only that structure — fades to semi-transparent so the
// vehicle stays visible, and fades back to solid once the line of sight
// is clear again. A structure in front of a vehicle (not hiding it) is
// never touched. (Aaron's rule, fix-round-6.)
//
// History:
//  - Round 3: fader logic built at merged-mesh granularity (the arena
//    module merges its static geometry into a handful of big meshes, one
//    per material group — all red containers together, all ramps
//    together, the whole perimeter wall ring together...). Fading one
//    mesh faded the whole group.
//  - Round 3b: root-caused why the fade never reached a pixel —
//    StandardMaterial.clone() serializes/re-parses, so cloned procedural
//    DynamicTextures never become ready and the clone silently never
//    renders. Fix (still applied below, per component): after clone(),
//    rebind all 9 texture slots to the SOURCE material's texture
//    objects. See fix-round-3b/FIX_NOTES.md.
//  - Round 6 (this file): granularity changed from merged-mesh groups to
//    INDIVIDUAL structures. At load, each occludable merged mesh is
//    split into per-structure component meshes (connected components of
//    its geometry, welding vertices by position — Babylon boxes
//    duplicate vertices per face, so index-connectivity would shatter
//    every solid into faces). The perimeter wall ring is one welded
//    loop of segments, so it is partitioned into its 4 sides by
//    triangle-centroid angle around the arena centre. Thin-instanced
//    props (crates, barrels) become one regular mesh per instance,
//    sharing the source geometry. Each component gets its OWN material
//    clone (with the 3b texture rebind), so fading one structure can
//    never fade another. The originals are removed (shadow-caster lists
//    are re-pointed at the components first), so nothing double-draws.
//    The fader itself is unchanged: every 0.1 s one ray per vehicle from
//    the camera; only components actually hit between camera and vehicle
//    (stopping a margin short) fade to 0.25; alpha eases ~0.3 s.
//  - Round 6 CORRECTION CHAIN (Dec 27, 2026, recorded honestly):
//    Aaron's rule NEVER changed: it applies to ramps exactly like every
//    other structure — a ramp hiding a vehicle (vehicle on the other
//    side of the incline from the camera) goes transparent; a ramp not
//    hiding a vehicle stays solid. His phone-test frustration was with
//    the old GROUP fade (one ramp hiding a car faded every ramp), not
//    with ramps fading per se. An intermediate instruction to exclude
//    ramps from the fade set entirely was a misread of that frustration;
//    it was implemented and tested locally, then superseded by Aaron's
//    explicit clarification before this round was delivered. The final
//    build follows the original rule: ramps ARE fadeable, as individual
//    structures, under the same per-structure rule as buildings,
//    containers, walls and the overpass decks.
//  - The ground, sky, markers, decals and fence are never faded.
import { Ray } from '@babylonjs/core/Culling/ray';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';

const FADE_ALPHA = 0.25; // clearly visible see-through, per Aaron's spec
const TICK_SECONDS = 0.1; // ray-cast cadence (max 2 rays per tick)
const VEHICLE_MARGIN = 3.2; // ignore hits this close to the vehicle itself
const AIM_HEIGHT = 1.2; // aim at the vehicle body centre (matches combat.js)
const SMOOTH_RATE = 9; // exponential approach rate for alpha (per second)

// The arena's merged static meshes that can legitimately block the view.
// Deliberately NOT included: arena_ground / outer_ground / hazard pit
// (ground is never faded), sky_dome, merged_shadow_strips and
// merged_lane_stripes (flat decals), merged_perimeter_fence (already a
// translucent texture), the background merges outside the walls
// (bg_silos, bg_warehouses, bg_cranes, merged_tower_*) — a camera inside
// the arena can never have one of those between it and a vehicle — and
// all marker meshes. Ramps (merged_ramp_decks / merged_ramp_bodies) ARE
// included, as individual structures, per Aaron's rule (see header).
const OCCLUDABLE_NAMES = new Set([
  'merged_containers_red',
  'merged_containers_blue',
  'merged_containers_yellow',
  'merged_containers_teal',
  'merged_containers_slate',
  'merged_barriers',
  'merged_overpass_decks',
  'merged_girders',
  'merged_piers',
  'merged_hazard_trim',
  'merged_ramp_decks',
  'merged_ramp_bodies',
  'merged_perimeter_walls',
  'crates_wood_instanced',
  'crates_steel_instanced',
  'barrels_red_instanced',
  'barrels_yellow_instanced',
  'barrels_blue_instanced',
]);

// Every texture slot a StandardMaterial can hold in 9.40.0 (verified in
// Materials/standardMaterial.pure.js). After clone(), each slot is
// rebound to the source material's texture object — see the round-3b
// note in the header. Slots the source leaves null stay null.
const TEXTURE_SLOTS = [
  'diffuseTexture',
  'ambientTexture',
  'opacityTexture',
  'bumpTexture',
  'emissiveTexture',
  'specularTexture',
  'lightmapTexture',
  'reflectionTexture',
  'refractionTexture',
];

// VertexData field name -> [vertex-data kind, stride]. Only kinds the
// source mesh actually carries are copied to its components.
const VD_KINDS = [
  ['positions', 'position', 3],
  ['normals', 'normal', 3],
  ['uvs', 'uv', 2],
  ['uvs2', 'uv2', 2],
  ['colors', 'color', 4],
  ['tangents', 'tangent', 4],
];

/**
 * Clone an arena material for one fade unit, applying the round-3b fix:
 * clone() deep-copies textures through serialization and the copies of
 * the arena's procedural DynamicTextures never become ready, which
 * silently disconnects the clone from the render path. Rebinding the
 * source's own texture objects makes the clone render — and blend —
 * exactly like the source.
 */
function cloneArenaMaterial(srcMat, name) {
  const mat = srcMat.clone(name);
  for (const slot of TEXTURE_SLOTS) {
    if (slot in mat && slot in srcMat) mat[slot] = srcMat[slot];
  }
  mat.unfreeze();
  mat.alpha = 1;
  return mat;
}

/**
 * Group a merged mesh's triangles into individual structures.
 * Returns an array of triangle-index groups (each group = list of
 * triangle numbers, triangle t covers indices[3t..3t+2]).
 *
 * Normal case: connected components, welding vertices by POSITION
 * (rounded to 1e-3). Babylon's box geometry duplicates vertices per
 * face (for flat normals), so connectivity over vertex indices would
 * shatter every solid into its 6 faces; position welding rejoins them.
 * Physically separate structures share no corner positions, so they
 * stay separate. (Verified against the arena's collider table: e.g.
 * merged_containers_red -> 11 components of exactly 12 triangles = the
 * 11 red containers.)
 *
 * Special case — merged_perimeter_walls: the four wall boxes touch at
 * the corners, so welding merges the whole ring into ONE component.
 * The ring is partitioned into its 4 sides instead: each triangle is
 * assigned to a side by its centroid's angle around the mesh's
 * bounding-box centre (the arena centre). Coincident corner geometry
 * keeps every seam crack-free; only the partition changes.
 */
function triangleGroups(mesh, positions, indices) {
  const triCount = indices.length / 3;
  if (mesh.name === 'merged_perimeter_walls') {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      if (positions[i] < minX) minX = positions[i];
      if (positions[i] > maxX) maxX = positions[i];
      if (positions[i + 2] < minZ) minZ = positions[i + 2];
      if (positions[i + 2] > maxZ) maxZ = positions[i + 2];
    }
    const cx = (minX + maxX) / 2;
    const cz = (minZ + maxZ) / 2;
    const bySide = [[], [], [], []];
    for (let t = 0; t < triCount; t++) {
      let gx = 0, gz = 0;
      for (let k = 0; k < 3; k++) {
        const vi = indices[t * 3 + k] * 3;
        gx += positions[vi];
        gz += positions[vi + 2];
      }
      const ang = Math.atan2(gz / 3 - cz, gx / 3 - cx); // -PI..PI
      // Boundaries on the diagonals so each side is centred on an axis
      // direction (side 0 = north, 1 = east, 2 = south, 3 = west).
      let a = ang + Math.PI * 0.75;
      if (a < 0) a += Math.PI * 2;
      const side = Math.floor(a / (Math.PI / 2)) % 4;
      bySide[side].push(t);
    }
    return bySide.filter((g) => g.length > 0);
  }
  // Position-welded union-find over triangles.
  const weldId = new Map();
  const vertWeld = new Int32Array(positions.length / 3);
  for (let v = 0; v < vertWeld.length; v++) {
    const key =
      Math.round(positions[v * 3] * 1000) + ',' +
      Math.round(positions[v * 3 + 1] * 1000) + ',' +
      Math.round(positions[v * 3 + 2] * 1000);
    let id = weldId.get(key);
    if (id === undefined) { id = weldId.size; weldId.set(key, id); }
    vertWeld[v] = id;
  }
  const parent = new Int32Array(weldId.size);
  for (let i = 0; i < parent.length; i++) parent[i] = i;
  const find = (x) => {
    while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; }
    return x;
  };
  const link = (a, b) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  };
  for (let t = 0; t < triCount; t++) {
    const a = vertWeld[indices[t * 3]];
    const b = vertWeld[indices[t * 3 + 1]];
    const c = vertWeld[indices[t * 3 + 2]];
    link(a, b);
    link(b, c);
  }
  const groups = new Map();
  for (let t = 0; t < triCount; t++) {
    const r = find(vertWeld[indices[t * 3]]);
    let g = groups.get(r);
    if (!g) { g = []; groups.set(r, g); }
    g.push(t);
  }
  return [...groups.values()];
}

/** Build one component mesh carrying exactly the given triangles of src. */
function buildComponentMesh(scene, src, data, tris, name) {
  const remap = new Map();
  const vd = new VertexData();
  for (const [field, kind, stride] of VD_KINDS) {
    const srcArr = data[field];
    if (!srcArr) continue;
    const out = [];
    vd[field] = out;
    data['_' + field] = { srcArr, stride, out };
  }
  const outIndices = [];
  for (const t of tris) {
    for (let k = 0; k < 3; k++) {
      const oldV = data.indices[t * 3 + k];
      let newV = remap.get(oldV);
      if (newV === undefined) {
        newV = remap.size;
        remap.set(oldV, newV);
        for (const [field] of VD_KINDS) {
          const rec = data['_' + field];
          if (!rec) continue;
          const base = oldV * rec.stride;
          for (let s = 0; s < rec.stride; s++) rec.out.push(rec.srcArr[base + s]);
        }
      }
      outIndices.push(newV);
    }
  }
  vd.indices = outIndices;
  const mesh = new Mesh(name, scene);
  vd.applyToMesh(mesh);
  return mesh;
}

/** Copy the render-relevant settings from a source mesh to a component. */
function inheritSettings(src, dst) {
  dst.parent = src.parent;
  dst.receiveShadows = src.receiveShadows;
  dst.isPickable = src.isPickable;
  dst.visibility = src.visibility;
  dst.computeWorldMatrix(true);
  dst.refreshBoundingInfo();
  dst.freezeWorldMatrix();
}

export class OcclusionFader {
  constructor(scene) {
    this.scene = scene;
    this.entries = []; // { name, mesh, mat, alpha, target }
    this._byMesh = new Map();
    // Snapshot: splitting replaces meshes in scene.meshes as we go.
    for (const mesh of [...scene.meshes]) {
      if (!OCCLUDABLE_NAMES.has(mesh.name)) continue;
      if (!mesh.material || typeof mesh.material.clone !== 'function') continue;
      if (mesh.thinInstanceCount > 0) this._splitInstances(mesh);
      else this._splitMerged(mesh);
    }
    // Reused ray + scratch vector: no per-frame allocation in the hot path.
    this._ray = new Ray(new Vector3(0, 0, 0), new Vector3(0, 0, 1), 1);
    this._aim = new Vector3();
    this._timer = 0;
    this._predicate = (mesh) => this._byMesh.has(mesh);
  }

  _register(mesh, mat) {
    mesh.material = mat;
    const entry = { name: mesh.name, mesh, mat, alpha: 1, target: 1 };
    this.entries.push(entry);
    this._byMesh.set(mesh, entry);
  }

  /** Replace src in every shadow generator's caster list with parts. */
  _swapShadowCasters(src, parts) {
    for (const light of this.scene.lights) {
      const sg = light.getShadowGenerator && light.getShadowGenerator();
      if (!sg) continue;
      const sm = sg.getShadowMap && sg.getShadowMap();
      const list = sm && sm.renderList;
      if (!list) continue;
      const idx = list.indexOf(src);
      if (idx >= 0) list.splice(idx, 1, ...parts);
    }
  }

  _splitMerged(src) {
    const positions = src.getVerticesData('position');
    const indices = src.getIndices();
    if (!positions || !indices || indices.length === 0) {
      // No index data to split by — keep the mesh as a single fade unit.
      this._register(src, cloneArenaMaterial(src.material, src.name + '_fade'));
      return;
    }
    const groups = triangleGroups(src, positions, indices);
    if (groups.length <= 1) {
      this._register(src, cloneArenaMaterial(src.material, src.name + '_fade'));
      return;
    }
    const data = { indices };
    for (const [field, kind] of VD_KINDS) {
      const arr = src.getVerticesData(kind);
      if (arr && arr.length > 0) data[field] = arr;
    }
    const parts = [];
    for (let i = 0; i < groups.length; i++) {
      const part = buildComponentMesh(this.scene, src, data, groups[i], src.name + '__p' + i);
      inheritSettings(src, part);
      this._register(part, cloneArenaMaterial(src.material, part.name + '_fade'));
      parts.push(part);
    }
    this._swapShadowCasters(src, parts);
    src.dispose(); // geometry is per-source and fully copied; material is shared and NOT disposed (default)
  }

  _splitInstances(src) {
    const storage = src._thinInstanceDataStorage;
    const matrixData = storage && storage.matrixData;
    const count = src.thinInstanceCount || 0;
    if (!matrixData || count === 0 || !src.geometry) {
      this._register(src, cloneArenaMaterial(src.material, src.name + '_fade'));
      return;
    }
    const parts = [];
    const m = new Matrix();
    const pos = new Vector3();
    const rot = new Quaternion();
    const scl = new Vector3();
    for (let i = 0; i < count; i++) {
      Matrix.FromArrayToRef(matrixData, i * 16, m);
      if (!m.decompose(scl, rot, pos)) continue;
      const part = new Mesh(src.name + '__p' + i, this.scene);
      src.geometry.applyToMesh(part); // shares the source geometry (refcounted)
      part.position.copyFrom(pos);
      part.rotationQuaternion = rot.clone();
      part.scaling.copyFrom(scl);
      inheritSettings(src, part);
      this._register(part, cloneArenaMaterial(src.material, part.name + '_fade'));
      parts.push(part);
    }
    if (parts.length === 0) {
      this._register(src, cloneArenaMaterial(src.material, src.name + '_fade'));
      return;
    }
    this._swapShadowCasters(src, parts);
    // Safe: the shared geometry survives because the parts hold
    // references (Geometry.releaseForMesh disposes only at refcount 0).
    src.dispose();
  }

  /**
   * Advance the fader. Called once per frame from the game loop.
   * dt: seconds; cameraPosition: active camera world position;
   * vehicles: array of objects with a .pos Vector3.
   */
  update(dt, cameraPosition, vehicles) {
    // Ease alpha toward targets every frame.
    if (dt > 0 && this.entries.length > 0) {
      const k = Math.min(1, dt * SMOOTH_RATE);
      for (const e of this.entries) {
        if (e.alpha === e.target) continue;
        e.alpha += (e.target - e.alpha) * k;
        if (Math.abs(e.target - e.alpha) < 0.01) e.alpha = e.target;
        e.mat.alpha = e.alpha;
      }
    }
    // Ray casts only on the staggered tick.
    this._timer -= dt;
    if (this._timer > 0) return;
    this._timer = TICK_SECONDS;
    this._retarget(cameraPosition, vehicles);
  }

  _retarget(cameraPosition, vehicles) {
    for (const e of this.entries) e.target = 1;
    if (!cameraPosition || !vehicles) return;
    for (const v of vehicles) {
      if (!v || !v.pos) continue;
      this._aim.copyFrom(v.pos);
      this._aim.y += AIM_HEIGHT;
      this._aim.subtractToRef(cameraPosition, this._ray.direction);
      const dist = this._ray.direction.length();
      if (dist <= VEHICLE_MARGIN + 0.5) continue; // camera on top of vehicle
      this._ray.direction.normalizeToRef(this._ray.direction);
      this._ray.origin.copyFrom(cameraPosition);
      this._ray.length = dist;
      const limit = dist - VEHICLE_MARGIN;
      const hits = this.scene.multiPickWithRay(this._ray, this._predicate);
      for (const h of hits) {
        if (!h || !h.hit || !h.pickedMesh) continue;
        if (h.distance <= 0.3 || h.distance >= limit) continue;
        const e = this._byMesh.get(h.pickedMesh);
        if (e) e.target = FADE_ALPHA;
      }
    }
  }
}
