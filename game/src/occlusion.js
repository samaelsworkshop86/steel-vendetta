// Occlusion see-through fade — ENGINE layer only (the arena module in
// lib/ is used as-is and never modified).
//
// When a structure stands between the chase camera and a vehicle, the
// structure fades to semi-transparent so the vehicle stays visible, and
// fades back to solid once the line of sight is clear again.
//
// How it works:
//  - The arena module merges its static geometry into a handful of big
//    meshes (one per material group: all red containers together, all
//    overpass decks together, ...). Those merged meshes are the fade
//    units — see FIX_NOTES.md for exactly how large each unit is.
//  - Arena materials are shared between meshes and frozen by the arena
//    module, so at load each occludable mesh gets its OWN material clone
//    (unfrozen) in this layer. Fading one mesh can never fade another.
//  - Every 0.1 s (staggered, per the project's perf guardrails) one ray
//    per vehicle is cast from the camera to the vehicle. Any occludable
//    mesh hit strictly between camera and vehicle (stopping a margin
//    short of the vehicle) becomes a fade target; everything else targets
//    full opacity. Alpha eases toward its target every frame.
//  - The ground, sky, markers, decals and fence are never faded.
//
// FIX (fix-round-3b): Material.clone() does NOT share texture objects.
// In Babylon 9.40.0, StandardMaterial.clone() goes through
// SerializationHelper.Clone (Materials/standardMaterial.pure.js), which
// serializes and re-parses the material — every texture slot comes back
// holding a NEW texture instance. For the arena's procedural
// DynamicTextures that copy is dead: live probe of the round-3 build
// showed the clone's diffuseTexture is a different object from the
// source's (uniqueId 2602 vs 8) and its isReady() returns false forever,
// while the source texture reports ready. A material whose texture never
// becomes ready never enters the render path: on a fresh test mesh the
// round-3 clone rendered NOTHING AT ALL, and on the already-rendering
// arena meshes the draw state built for the original material kept
// drawing — opaque, ignoring every alpha write. The fader's state was
// perfect (targets and material.alpha moved exactly as designed, proven
// live); the writes simply never reached a pixel. Round 3's NullEngine
// harness could not see this because it only asserted .alpha VALUES.
// Fix: after cloning, rebind every texture slot on the clone to the
// SOURCE material's texture object (same reference). All scalar/color
// properties still come from the clone, so the look is unchanged; the
// clone becomes a normal ready material and .alpha blends as intended.
// Verified with real rendering — see fix-round-3b/FIX_NOTES.md.
//
// Babylon APIs used (all verified against @babylonjs/core@9.40.0 sources):
//  - Ray(origin, direction, length) with mutable origin/direction/length
//    fields (Culling/ray.core.js), imported from Culling/ray, which also
//    registers Scene.prototype.multiPickWithRay (Culling/ray.pure.js).
//  - Scene.multiPickWithRay(ray, predicate) -> PickingInfo[] with
//    .hit / .distance / .pickedMesh (scene.pure.js).
//  - Vector3.subtractToRef / normalizeToRef / length / copyFrom
//    (Maths/math.vector.pure.js).
//  - Material.clone(name) (Materials/material.pure.js) and
//    Material.unfreeze(); StandardMaterial.needAlphaBlending() turns
//    true as soon as alpha < 1, so once the material is genuinely ready
//    (see the fix above), setting .alpha is all it takes to move a mesh
//    into the blended pass and back.
import { Ray } from '@babylonjs/core/Culling/ray';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';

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
// all marker meshes.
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
// rebound to the source material's texture object — see the fix note in
// the header. Slots the source leaves null stay null.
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

export class OcclusionFader {
  constructor(scene) {
    this.scene = scene;
    this.entries = []; // { name, mesh, mat, alpha, target }
    this._byMesh = new Map();
    for (const mesh of scene.meshes) {
      if (!OCCLUDABLE_NAMES.has(mesh.name)) continue;
      if (!mesh.material || typeof mesh.material.clone !== 'function') continue;
      // Per-mesh material clone (engine layer): the arena shares its
      // materials across meshes (e.g. hazardYellow also drives the lane
      // stripes and background cranes) and freezes them, so fading the
      // shared material would fade unrelated meshes — and a frozen
      // material is not ours to mutate anyway.
      const srcMat = mesh.material;
      const mat = srcMat.clone(mesh.name + '_fade');
      // FIX (fix-round-3b): clone() deep-copies textures through
      // serialization; the copied DynamicTextures never become ready,
      // which silently disconnects the clone from the render path (see
      // header). Rebind the source's own texture objects so the clone
      // renders — and blends — exactly like the source.
      for (const slot of TEXTURE_SLOTS) {
        if (slot in mat && slot in srcMat) mat[slot] = srcMat[slot];
      }
      mat.unfreeze();
      mat.alpha = 1;
      mesh.material = mat;
      const entry = { name: mesh.name, mesh, mat, alpha: 1, target: 1 };
      this.entries.push(entry);
      this._byMesh.set(mesh, entry);
    }
    // Reused ray + scratch vector: no per-frame allocation in the hot path.
    this._ray = new Ray(new Vector3(0, 0, 0), new Vector3(0, 0, 1), 1);
    this._aim = new Vector3();
    this._timer = 0;
    this._predicate = (mesh) => this._byMesh.has(mesh);
  }

  /**
   * Advance the fader. Called once per frame from the game loop.
   * dt: seconds; cameraPosition: active camera world position;
   * vehicles: array of objects with a .pos Vector3.
   */
  update(dt, cameraPosition, vehicles) {
    // Ease alpha toward targets every frame (cheap: <= 18 materials).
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
