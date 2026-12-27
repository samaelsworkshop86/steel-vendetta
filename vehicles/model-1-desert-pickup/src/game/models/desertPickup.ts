import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import type { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Scene } from '@babylonjs/core/scene';
import type { SharedMaterials } from '../textures';
import type { VehicleRig } from '../types';

function addBox(
  scene: Scene,
  name: string,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  mat: StandardMaterial,
  rx = 0,
  ry = 0,
  rz = 0
): Mesh {
  const m = CreateBox(name, { width: w, height: h, depth: d }, scene);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.material = mat;
  return m;
}

function addCyl(
  scene: Scene,
  name: string,
  dTop: number,
  dBot: number,
  h: number,
  tess: number,
  x: number,
  y: number,
  z: number,
  mat: StandardMaterial,
  rx = 0,
  ry = 0,
  rz = 0
): Mesh {
  const m = CreateCylinder(
    name,
    { diameterTop: dTop, diameterBottom: dBot, height: h, tessellation: tess },
    scene
  );
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.material = mat;
  return m;
}

/**
 * Adds a chunky low-poly link chain between two 3D points with optional sag.
 */
function addChainSpan(
  scene: Scene,
  list: Mesh[],
  p0: Vector3,
  p1: Vector3,
  links: number,
  sag: number,
  thickness: number,
  mat: StandardMaterial
): void {
  for (let i = 0; i <= links; i++) {
    const t = i / links;
    const pos = Vector3.Lerp(p0, p1, t);
    pos.y -= Math.sin(t * Math.PI) * sag;
    const nextT = Math.min(1, t + 0.08);
    const next = Vector3.Lerp(p0, p1, nextT);
    next.y -= Math.sin(nextT * Math.PI) * sag;
    const dir = next.subtract(pos);
    const link = CreateBox(
      `chain_${i}`,
      { width: thickness, height: thickness * 0.7, depth: Math.max(0.08, dir.length() * 0.95) },
      scene
    );
    link.position.copyFrom(pos);
    link.lookAt(next);
    if (i % 2 === 1) {
      link.rotation.z += Math.PI * 0.45;
    }
    link.material = mat;
    list.push(link);
  }
}

/**
 * Adds a bar/tube connecting two exact 3D points.
 */
function addStrut(
  scene: Scene,
  list: Mesh[],
  p0: Vector3,
  p1: Vector3,
  radius: number,
  tess: number,
  mat: StandardMaterial
): void {
  const diff = p1.subtract(p0);
  const len = diff.length();
  if (len < 0.001) return;
  const cyl = CreateCylinder(
    'strut',
    { diameter: radius * 2, height: len, tessellation: tess },
    scene
  );
  cyl.position.copyFrom(Vector3.Lerp(p0, p1, 0.5));
  const up = new Vector3(0, 1, 0);
  const dir = diff.normalize();
  const axis = Vector3.Cross(up, dir);
  const dot = Math.max(-1, Math.min(1, Vector3.Dot(up, dir)));
  if (axis.lengthSquared() > 1e-6) {
    cyl.rotationQuaternion = null;
    const q = Math.acos(dot);
    cyl.rotate(axis.normalize(), q);
  } else if (dot < 0) {
    cyl.rotation.z = Math.PI;
  }
  cyl.material = mat;
  list.push(cyl);
}

/**
 * Merges static meshes grouped by material to slash draw calls while keeping
 * every sculptural detail of Model 1 intact.
 */
function mergeByMaterial(meshes: Mesh[], parent: TransformNode, prefix: string): Mesh[] {
  const groups = new Map<StandardMaterial, Mesh[]>();
  for (const m of meshes) {
    const mat = m.material as StandardMaterial;
    if (!mat) continue;
    const arr = groups.get(mat);
    if (arr) arr.push(m);
    else groups.set(mat, [m]);
  }
  const mergedResults: Mesh[] = [];
  let idx = 0;
  for (const [mat, list] of groups.entries()) {
    if (list.length === 1) {
      list[0].parent = parent;
      mergedResults.push(list[0]);
      continue;
    }
    list.forEach((m) => m.computeWorldMatrix(true));
    const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
    if (merged) {
      merged.name = `${prefix}_merged_${idx++}`;
      merged.material = mat;
      merged.parent = parent;
      mergedResults.push(merged);
    }
  }
  return mergedResults;
}

/**
 * Builds MODEL 1: Weathered tan armored desert pickup truck (matching Image 1).
 * Note: Model 2 (muscle car) is NOT included here.
 */
export function buildDesertPickup(scene: Scene, mats: SharedMaterials): VehicleRig {
  const root = new TransformNode('model1_root', scene);
  const bodyTilt = new TransformNode('model1_bodyTilt', scene);
  bodyTilt.parent = root;

  const staticParts: Mesh[] = [];
  const shadowCasters: Mesh[] = [];
  const disposables: Mesh[] = [];

  // ---- 1. CHASSIS, SUSPENSION & LIFTED AXLES ----
  staticParts.push(
    addBox(scene, 'frame_l', 0.16, 0.22, 5.55, -0.58, 0.8, -0.05, mats.darkSteel),
    addBox(scene, 'frame_r', 0.16, 0.22, 5.55, 0.58, 0.8, -0.05, mats.darkSteel),
    addBox(scene, 'skid_front', 1.24, 0.12, 1.0, 0, 0.72, 2.25, mats.darkSteel, 0.36),
    addBox(scene, 'underbody', 1.56, 0.16, 4.4, 0, 0.84, -0.1, mats.darkSteel),
    // Solid front & rear lifted axles + diff pumpkins
    addCyl(scene, 'axle_f', 0.16, 0.16, 2.1, 8, 0, 0.66, 1.85, mats.darkSteel, 0, 0, Math.PI / 2),
    addCyl(scene, 'axle_r', 0.17, 0.17, 2.1, 8, 0, 0.66, -1.9, mats.darkSteel, 0, 0, Math.PI / 2),
    addBox(scene, 'diff_f', 0.36, 0.32, 0.38, 0.12, 0.66, 1.85, mats.rustIron),
    addBox(scene, 'diff_r', 0.4, 0.34, 0.42, 0, 0.66, -1.9, mats.rustIron)
  );
  // Suspension coil/leaf struts
  for (const sx of [-0.62, 0.62]) {
    addStrut(scene, staticParts, new Vector3(sx, 0.7, 1.85), new Vector3(sx, 1.12, 1.85), 0.065, 6, mats.rustIron);
    addStrut(scene, staticParts, new Vector3(sx, 0.7, -1.9), new Vector3(sx, 1.12, -1.9), 0.065, 6, mats.rustIron);
  }

  // ---- 2. LOWER BODY, HOOD, LONG BED & FENDER FLARES ----
  // Front hood & nose (boxy classic Jeep J-10 shape)
  staticParts.push(
    addBox(scene, 'hood_core', 1.98, 0.72, 1.88, 0, 1.38, 1.88, mats.tanBody),
    addBox(scene, 'hood_top', 1.92, 0.14, 1.82, 0, 1.78, 1.82, mats.tanLight, 0.03),
    // Subtle brow overhang above grill (classic J-10 visor nose)
    addBox(scene, 'nose_brow', 1.98, 0.16, 0.24, 0, 1.76, 2.78, mats.tanLight),
    addBox(scene, 'grill_recess', 1.72, 0.56, 0.12, 0, 1.4, 2.79, mats.darkSteel),
    // Grill vertical slats
    ...[-0.65, -0.44, -0.22, 0, 0.22, 0.44, 0.65].map((gx) =>
      addBox(scene, `gslat_${gx}`, 0.045, 0.52, 0.1, gx, 1.4, 2.84, mats.tanDirty)
    ),
    // Dual recessed round headlights
    addCyl(scene, 'hl_l', 0.2, 0.2, 0.12, 10, -0.74, 1.44, 2.82, mats.headlightGlass, Math.PI / 2),
    addCyl(scene, 'hl_r', 0.2, 0.2, 0.12, 10, 0.74, 1.44, 2.82, mats.headlightGlass, Math.PI / 2)
  );

  // Heavy flared fender arches (boxy cut-out armor style)
  for (const sx of [-1, 1]) {
    staticParts.push(
      // Front wheel flare brow & sides
      addBox(scene, 'ff_top', 0.22, 0.14, 1.48, sx * 1.07, 1.56, 1.85, mats.tanDirty),
      addBox(scene, 'ff_f', 0.22, 0.46, 0.18, sx * 1.05, 1.32, 2.54, mats.tanDirty, -0.35),
      addBox(scene, 'ff_b', 0.22, 0.48, 0.2, sx * 1.05, 1.3, 1.16, mats.tanDirty, 0.35),
      // Rear wheel flare brow & sides
      addBox(scene, 'rf_top', 0.22, 0.14, 1.5, sx * 1.07, 1.58, -1.9, mats.tanDirty),
      addBox(scene, 'rf_f', 0.22, 0.46, 0.2, sx * 1.05, 1.32, -1.18, mats.tanDirty, -0.32),
      addBox(scene, 'rf_b', 0.22, 0.46, 0.2, sx * 1.05, 1.32, -2.6, mats.tanDirty, 0.32)
    );
  }

  // Yellow riveted armor scrap patch on front left fender (and smaller mirror patch on right)
  staticParts.push(
    addBox(scene, 'fender_patch_l', 0.05, 0.34, 0.44, -1.03, 1.52, 1.12, mats.yellowPatch, 0, 0, -0.05),
    addBox(scene, 'fender_patch_r', 0.05, 0.28, 0.36, 1.03, 1.46, 1.14, mats.yellowPatch, 0, 0, 0.05)
  );
  // Small curved side elbow pipe on front fender behind wheel arch (Image 1 detail)
  for (const sx of [-1, 1]) {
    addStrut(scene, staticParts, new Vector3(sx * 1.06, 1.38, 0.88), new Vector3(sx * 1.15, 1.02, 0.88), 0.045, 6, mats.tanDirty);
    addStrut(scene, staticParts, new Vector3(sx * 0.99, 1.42, 0.94), new Vector3(sx * 1.06, 1.38, 0.88), 0.045, 6, mats.tanDirty);
  }

  // ---- 3. CAB, DOORS, TINTED WINDOWS, SIDE STEPS & MIRRORS ----
  staticParts.push(
    // Lower cab body (doors)
    addBox(scene, 'cab_lower', 2.02, 0.86, 1.42, 0, 1.34, 0.24, mats.tanBody),
    // Rocker trim & dirty grime strip
    addBox(scene, 'rocker_l', 0.08, 0.24, 1.44, -1.02, 0.96, 0.24, mats.tanDirty),
    addBox(scene, 'rocker_r', 0.08, 0.24, 1.44, 1.02, 0.96, 0.24, mats.tanDirty),
    // Slatted steel side step running boards under both doors
    addBox(scene, 'step_l', 0.34, 0.06, 1.42, -1.16, 0.8, 0.16, mats.darkSteel),
    addBox(scene, 'step_r', 0.34, 0.06, 1.42, 1.16, 0.8, 0.16, mats.darkSteel),
    // Step slat ribs
    ...[-0.4, -0.1, 0.2, 0.5].flatMap((sz) => [
      addBox(scene, `sl_l_${sz}`, 0.32, 0.02, 0.06, -1.16, 0.84, sz, mats.tanDirty),
      addBox(scene, `sl_r_${sz}`, 0.32, 0.02, 0.06, 1.16, 0.84, sz, mats.tanDirty),
    ]),
    // Upper cab greenhouse core (dark tinted glass inside pillars)
    addBox(scene, 'cab_glass', 1.78, 0.68, 1.12, 0, 2.06, 0.18, mats.glassTint),
    // Solid tan roof cap
    addBox(scene, 'cab_roof', 1.88, 0.14, 1.36, 0, 2.48, 0.12, mats.tanLight),
    // Rear cab wall
    addBox(scene, 'cab_back', 1.9, 0.72, 0.16, 0, 2.1, -0.44, mats.tanBody),
    // Side window divider bars (vent window pillar)
    addBox(scene, 'win_div_l', 0.05, 0.68, 0.06, -0.9, 2.06, 0.36, mats.tanDirty),
    addBox(scene, 'win_div_r', 0.05, 0.68, 0.06, 0.9, 2.06, 0.36, mats.tanDirty),
    // Door handles
    addBox(scene, 'hdl_l', 0.06, 0.05, 0.18, -1.04, 1.54, -0.18, mats.darkSteel),
    addBox(scene, 'hdl_r', 0.06, 0.05, 0.18, 1.04, 1.54, -0.18, mats.darkSteel)
  );

  // Sturdy angled A-pillars & B-pillars
  for (const sx of [-1, 1]) {
    addStrut(scene, staticParts, new Vector3(sx * 0.96, 1.74, 0.88), new Vector3(sx * 0.89, 2.46, 0.62), 0.065, 6, mats.tanLight);
    addStrut(scene, staticParts, new Vector3(sx * 0.96, 1.74, -0.36), new Vector3(sx * 0.91, 2.46, -0.38), 0.075, 6, mats.tanBody);
    // Top door rail
    addStrut(scene, staticParts, new Vector3(sx * 0.89, 2.44, 0.62), new Vector3(sx * 0.91, 2.44, -0.38), 0.05, 6, mats.tanLight);
    // Side mirrors
    addStrut(scene, staticParts, new Vector3(sx * 1.0, 1.78, 0.68), new Vector3(sx * 1.24, 1.88, 0.66), 0.025, 5, mats.darkSteel);
    staticParts.push(addBox(scene, 'mirror', 0.07, 0.24, 0.16, sx * 1.26, 1.94, 0.65, mats.darkSteel));
  }

  // ---- 4. ROAD-SIGN DOOR ARMOR (Driver Door -X & matching weathered Passenger armor) ----
  // Red octagonal STOP sign mounted high on Driver Door (-X)
  const stopPlaneL = CreatePlane('stop_sign_l', { width: 0.78, height: 0.78 }, scene);
  stopPlaneL.position.set(-1.04, 1.44, 0.14);
  stopPlaneL.rotation.set(0, Math.PI / 2, 0.12);
  stopPlaneL.material = mats.stopSign;
  staticParts.push(stopPlaneL);

  // Yellow diamond winding-road sign overlapping lower-left of STOP sign (exact Image 1 placement!)
  const windPlaneL = CreatePlane('winding_sign_l', { width: 0.64, height: 0.64 }, scene);
  windPlaneL.position.set(-1.055, 1.18, 0.34);
  windPlaneL.rotation.set(0, Math.PI / 2, Math.PI / 4 + 0.06);
  windPlaneL.material = mats.windingSign;
  staticParts.push(windPlaneL);

  // Passenger door (+X) gets battered bolted road-sign scrap so SHOWCASE looks great from both sides
  const stopPlaneR = CreatePlane('stop_sign_r', { width: 0.72, height: 0.72 }, scene);
  stopPlaneR.position.set(1.04, 1.42, 0.16);
  stopPlaneR.rotation.set(0, -Math.PI / 2, -0.1);
  stopPlaneR.material = mats.stopSign;
  staticParts.push(stopPlaneR);

  const windPlaneR = CreatePlane('winding_sign_r', { width: 0.56, height: 0.56 }, scene);
  windPlaneR.position.set(1.055, 1.16, 0.32);
  windPlaneR.rotation.set(0, -Math.PI / 2, Math.PI / 4 - 0.08);
  windPlaneR.material = mats.windingSign;
  staticParts.push(windPlaneR);

  // ---- 5. LONG BED, SAIL PANELS, RED CHAINED PLATE & WHITE TRUSS RAIL ----
  staticParts.push(
    // Bed floor & solid side walls
    addBox(scene, 'bed_floor', 1.94, 0.22, 2.48, 0, 1.04, -1.7, mats.darkSteel),
    addBox(scene, 'bed_wall_l', 0.18, 0.76, 2.5, -0.94, 1.42, -1.7, mats.tanBody),
    addBox(scene, 'bed_wall_r', 0.18, 0.76, 2.5, 0.94, 1.42, -1.7, mats.tanBody),
    // Tailgate & rear bumper
    addBox(scene, 'tailgate', 1.96, 0.72, 0.14, 0, 1.4, -2.9, mats.tanBody),
    addBox(scene, 'rear_bumper', 2.18, 0.24, 0.26, 0, 1.04, -3.02, mats.tanDirty),
    // Rear taillights
    addBox(scene, 'tl_l', 0.14, 0.26, 0.08, -0.88, 1.44, -2.98, mats.taillightRed),
    addBox(scene, 'tl_r', 0.14, 0.26, 0.08, 0.88, 1.44, -2.98, mats.taillightRed)
  );

  // Angled cab-to-bed armor sail panels (signature silhouette from Image 1)
  for (const sx of [-1, 1]) {
    const sail = addBox(scene, 'sail_panel', 0.18, 0.92, 0.78, sx * 0.94, 2.02, -0.68, mats.tanBody, 0.56);
    staticParts.push(sail);
    // Stamped trapezoidal relief plate on sail panel
    staticParts.push(addBox(scene, 'sail_relief', 0.05, 0.5, 0.36, sx * 1.02, 2.04, -0.62, mats.tanLight, 0.45));
  }

  // Red armor plate chained on the left bedside (-X, exact Image 1 feature!)
  staticParts.push(
    addBox(scene, 'red_plate_l', 0.08, 0.38, 1.24, -1.06, 1.72, -1.74, mats.redArmor, 0.06, 0, -0.06),
    addBox(scene, 'red_plate_l2', 0.07, 0.22, 0.54, -1.07, 1.66, -1.32, mats.redArmor, -0.22),
    addBox(scene, 'red_plate_r', 0.08, 0.34, 1.08, 1.06, 1.7, -1.76, mats.redArmor, -0.05)
  );
  // Dark steel chains wrapped over the red bedside plate
  addChainSpan(scene, staticParts, new Vector3(-1.08, 1.9, -1.48), new Vector3(-1.12, 1.5, -1.74), 6, 0.03, 0.055, mats.chainIron);
  addChainSpan(scene, staticParts, new Vector3(-1.11, 1.88, -1.96), new Vector3(-1.07, 1.5, -1.6), 6, 0.03, 0.055, mats.chainIron);

  // White zig-zag tubular truss rail running along both bed tops (Image 1!)
  for (const sx of [-1, 1]) {
    const rx = sx * 0.94;
    addStrut(scene, staticParts, new Vector3(rx, 2.04, -1.0), new Vector3(rx, 2.04, -2.8), 0.035, 6, mats.whiteRail);
    addStrut(scene, staticParts, new Vector3(rx, 1.82, -1.0), new Vector3(rx, 1.82, -2.8), 0.03, 6, mats.whiteRail);
    const segs = 6;
    for (let i = 0; i < segs; i++) {
      const z0 = -1.0 - i * 0.3;
      const z1 = z0 - 0.3;
      const yA = i % 2 === 0 ? 1.82 : 2.04;
      const yB = i % 2 === 0 ? 2.04 : 1.82;
      addStrut(scene, staticParts, new Vector3(rx, yA, z0), new Vector3(rx, yB, z1), 0.024, 5, mats.whiteRail);
    }
  }

  // ---- 6. BED CARGO: RUSTY BARRELS, MORTAR/CRANE RIG & TALL ANTENNA ----
  staticParts.push(
    // Two rusty fuel barrels resting horizontally in the bed
    addCyl(scene, 'bed_drum_1', 0.56, 0.56, 1.0, 12, -0.34, 1.62, -2.18, mats.rustIron, 0, 0.25, Math.PI / 2),
    addCyl(scene, 'bed_drum_2', 0.54, 0.54, 0.94, 12, 0.44, 1.62, -2.02, mats.rustIron, 0, -0.18, Math.PI / 2),
    addBox(scene, 'bed_crate', 0.62, 0.46, 0.54, 0.06, 1.4, -2.58, mats.tanDirty),
    // Heavy scrap turret/mortar mount rising out of the front bed (matches Image 1 silhouette)
    addBox(scene, 'mortar_base', 0.96, 0.36, 0.88, 0, 1.46, -1.28, mats.darkSteel),
    addCyl(scene, 'mortar_tube', 0.24, 0.34, 1.15, 10, 0, 2.28, -1.24, mats.tanDirty, -0.32),
    addCyl(scene, 'mortar_lip', 0.32, 0.28, 0.14, 10, 0, 2.82, -1.42, mats.rustIron, -0.32),
    // Curved scrap shield flanks behind mortar
    addCyl(scene, 'mortar_shield_l', 0.66, 0.66, 0.12, 10, -0.44, 2.02, -1.32, mats.tanLight, 0, 0.35, Math.PI / 2),
    addCyl(scene, 'mortar_shield_r', 0.66, 0.66, 0.12, 10, 0.44, 2.02, -1.32, mats.tanLight, 0, -0.35, Math.PI / 2)
  );
  // Tripod steel chain collar on mortar spire
  addChainSpan(scene, staticParts, new Vector3(-0.36, 1.72, -1.28), new Vector3(0.0, 2.48, -1.28), 6, 0.0, 0.045, mats.chainIron);

  // Rear tall thin whip antenna (Image 1 right side)
  staticParts.push(
    addCyl(scene, 'ant_base', 0.08, 0.12, 0.24, 6, -0.82, 1.9, -2.86, mats.darkSteel),
    addCyl(scene, 'ant_whip', 0.018, 0.032, 2.05, 6, -0.82, 3.0, -2.86, mats.darkSteel)
  );
  const antennaTip = new TransformNode('antenna_tip', scene);
  antennaTip.parent = bodyTilt;
  antennaTip.position.set(-0.82, 4.02, -2.86);

  // ---- 7. HOOD BLACK PANEL, CHAINS, DIAGONAL SUPPORT BAR & LOUVERED WINDSHIELD ----
  staticParts.push(
    // Raised black armored engine/manifold panel on hood
    addBox(scene, 'hood_black_panel', 1.24, 0.24, 1.56, 0, 1.94, 1.88, mats.darkSteel),
    addBox(scene, 'hood_scoop', 0.94, 0.16, 0.44, 0, 2.08, 2.28, mats.gunmetal, 0.14),
    // Manifold exhaust row bumps along left & right edges of black hood panel
    ...[-0.58, 0.58].flatMap((mx) =>
      [1.36, 1.58, 1.8, 2.02, 2.24, 2.46].map((mz) =>
        addCyl(scene, 'mani', 0.09, 0.09, 0.14, 6, mx, 1.92, mz, mats.gunmetal, 0, 0, Math.PI / 2)
      )
    ),
    // Angled mechanical ram/lever arm mounted above front-left of hood (Image 1!)
    addBox(scene, 'hood_arm', 0.18, 0.09, 1.18, -0.34, 2.2, 1.92, mats.tanLight, -0.22, 0.18),
    addBox(scene, 'hood_arm_strut', 0.1, 0.28, 0.1, -0.34, 2.08, 1.48, mats.tanDirty)
  );

  // Heavy chain draped across the hood sides down to the front bumper corner (Image 1 signature detail!)
  addChainSpan(scene, staticParts, new Vector3(-0.78, 1.96, 1.32), new Vector3(-0.98, 1.62, 2.86), 12, 0.08, 0.055, mats.chainIron);
  addChainSpan(scene, staticParts, new Vector3(0.78, 1.96, 1.32), new Vector3(0.98, 1.62, 2.86), 12, 0.08, 0.055, mats.chainIron);
  // Secondary chain line across lower hood edge
  addChainSpan(scene, staticParts, new Vector3(-0.98, 1.8, 0.92), new Vector3(-1.02, 1.5, 2.74), 13, 0.14, 0.05, mats.chainIron);

  // Diagonal white/tan brush-guard support bars from front hood corner up to cab roof (Image 1!)
  for (const sx of [-1, 1]) {
    addStrut(scene, staticParts, new Vector3(sx * 0.96, 1.72, 2.48), new Vector3(sx * 0.89, 2.38, 0.72), 0.04, 6, mats.tanLight);
    addStrut(scene, staticParts, new Vector3(sx * 0.96, 1.72, 1.34), new Vector3(sx * 0.92, 2.24, 0.84), 0.036, 6, mats.tanLight);
  }

  // Louvered armor slats covering the windshield
  const wsSlats = 7;
  for (let i = 0; i < wsSlats; i++) {
    const t = i / (wsSlats - 1);
    const wy = 1.82 + t * 0.58;
    const wz = 0.88 - t * 0.25;
    staticParts.push(
      addBox(scene, `louver_${i}`, 1.74, 0.045, 0.11, 0, wy, wz, mats.darkSteel, 0.48)
    );
  }
  // Center windshield armor divider bar & side louver frame
  staticParts.push(
    addBox(scene, 'ws_div', 0.08, 0.7, 0.09, 0, 2.11, 0.77, mats.tanDirty, 0.4),
    addBox(scene, 'ws_top_bar', 1.86, 0.08, 0.14, 0, 2.44, 0.62, mats.tanLight)
  );

  // ---- 8. HEAVY FRONT RAM BUMPER WITH TWO TAN ARMOR PLATES ----
  staticParts.push(
    // Main heavy dark steel bumper beam
    addBox(scene, 'bumper_main', 2.24, 0.34, 0.34, 0, 1.04, 2.98, mats.darkSteel),
    addBox(scene, 'bumper_lower', 1.92, 0.22, 0.28, 0, 0.84, 2.92, mats.gunmetal, 0.28),
    // Two prominent tan armor plates mounted on the front ram bumper (exact Image 1!)
    addBox(scene, 'ram_plate_center', 0.92, 0.56, 0.09, 0, 1.44, 3.04, mats.tanLight, -0.14),
    addBox(scene, 'ram_plate_low', 0.68, 0.34, 0.08, -0.62, 0.96, 3.16, mats.tanBody, 0.16, -0.12),
    addBox(scene, 'ram_plate_low_r', 0.68, 0.34, 0.08, 0.62, 0.96, 3.16, mats.tanBody, 0.16, 0.12)
  );
  // Tubular push-bar uprights curving across front bumper
  for (const sx of [-0.52, 0.52]) {
    addStrut(scene, staticParts, new Vector3(sx, 0.98, 3.14), new Vector3(sx, 1.72, 2.9), 0.048, 6, mats.darkSteel);
  }
  addStrut(scene, staticParts, new Vector3(-0.56, 1.66, 2.92), new Vector3(0.56, 1.66, 2.92), 0.045, 6, mats.darkSteel);
  // Outer bumper brush guard loops
  for (const sx of [-1, 1]) {
    addStrut(scene, staticParts, new Vector3(sx * 1.04, 1.08, 3.02), new Vector3(sx * 0.96, 1.66, 2.86), 0.036, 6, mats.darkSteel);
  }

  // ---- 9. ROOF RACK, SPOTLIGHT & MACHINE GUN TURRET ----
  staticParts.push(
    // Round roof spotlight on front-left cab brow (Image 1!)
    addCyl(scene, 'spot_body', 0.24, 0.2, 0.24, 10, -0.52, 2.66, 0.52, mats.tanLight, Math.PI / 2),
    addCyl(scene, 'spot_lens', 0.18, 0.18, 0.06, 10, -0.52, 2.66, 0.64, mats.headlightGlass, Math.PI / 2),
    // Small roof rear beacon/filter box
    addCyl(scene, 'roof_cap', 0.22, 0.26, 0.2, 8, 0.44, 2.62, -0.26, mats.darkSteel)
  );
  // Tubular tan roof rack frame above the cab
  const ry0 = 2.55;
  const ry1 = 2.82;
  for (const sx of [-0.56, 0.56]) {
    addStrut(scene, staticParts, new Vector3(sx, ry1, 0.52), new Vector3(sx, ry1, -0.34), 0.03, 6, mats.tanLight);
    addStrut(scene, staticParts, new Vector3(sx, ry0, 0.52), new Vector3(sx, ry1, 0.52), 0.03, 6, mats.tanLight);
    addStrut(scene, staticParts, new Vector3(sx, ry0, -0.34), new Vector3(sx, ry1, -0.34), 0.03, 6, mats.tanLight);
  }
  addStrut(scene, staticParts, new Vector3(-0.56, ry1, 0.52), new Vector3(0.56, ry1, 0.52), 0.03, 6, mats.tanLight);
  addStrut(scene, staticParts, new Vector3(-0.56, ry1, -0.34), new Vector3(0.56, ry1, -0.34), 0.03, 6, mats.tanLight);
  // Cross deck plate for turret mount
  staticParts.push(addBox(scene, 'turret_deck', 0.66, 0.06, 0.56, 0, 2.82, 0.14, mats.darkSteel));

  // Merge all static body meshes by material to crush draw calls!
  const mergedBody = mergeByMaterial(staticParts, bodyTilt, 'm1_body');
  shadowCasters.push(...mergedBody);
  disposables.push(...mergedBody);

  // ---- 10. ARTICULATED ROOF MACHINE GUN TURRET ----
  const turretPivot = new TransformNode('m1_turret_pivot', scene);
  turretPivot.parent = bodyTilt;
  turretPivot.position.set(0, 2.86, 0.14);

  const gunRecoilNode = new TransformNode('m1_gun_recoil', scene);
  gunRecoilNode.parent = turretPivot;

  const gunParts: Mesh[] = [
    // Pintle pedestal & yoke
    addCyl(scene, 'mg_pedestal', 0.12, 0.18, 0.34, 8, 0, 0.17, 0, mats.darkSteel),
    addBox(scene, 'mg_yoke', 0.24, 0.2, 0.2, 0, 0.34, 0, mats.darkSteel),
  ];
  const mergedPed = mergeByMaterial(gunParts, turretPivot, 'm1_ped');
  disposables.push(...mergedPed);

  const barrelParts: Mesh[] = [
    // Heavy receiver
    addBox(scene, 'mg_receiver', 0.22, 0.22, 0.72, 0, 0.44, 0.08, mats.darkSteel),
    addBox(scene, 'mg_top_cover', 0.2, 0.08, 0.48, 0, 0.58, 0.04, mats.gunmetal),
    // Cooling jacket + barrel + muzzle brake
    addCyl(scene, 'mg_shroud', 0.11, 0.11, 0.62, 8, 0, 0.46, 0.7, mats.gunmetal, Math.PI / 2),
    addCyl(scene, 'mg_barrel', 0.055, 0.055, 0.58, 8, 0, 0.46, 1.18, mats.darkSteel, Math.PI / 2),
    addCyl(scene, 'mg_muzzle', 0.095, 0.075, 0.16, 8, 0, 0.46, 1.48, mats.gunmetal, Math.PI / 2),
    // Side ammo box
    addBox(scene, 'mg_ammo_box', 0.18, 0.24, 0.32, -0.22, 0.36, 0.1, mats.tanDirty),
    // Rear stock / spade grip handles
    addBox(scene, 'mg_grip_l', 0.05, 0.18, 0.08, -0.1, 0.42, -0.34, mats.darkSteel),
    addBox(scene, 'mg_grip_r', 0.05, 0.18, 0.08, 0.1, 0.42, -0.34, mats.darkSteel),
    addBox(scene, 'mg_aim_bar', 0.04, 0.28, 0.04, 0, 0.64, 0.38, mats.darkSteel),
  ];
  // Looping ammo belt/chain draping from receiver back to roof rack
  addChainSpan(scene, barrelParts, new Vector3(-0.14, 0.44, 0.06), new Vector3(-0.42, 0.1, -0.24), 8, 0.16, 0.048, mats.chainIron);
  const mergedBarrel = mergeByMaterial(barrelParts, gunRecoilNode, 'm1_gun');
  shadowCasters.push(...mergedBarrel);
  disposables.push(...mergedBarrel);

  // Weapon anchor points
  const muzzlePoint = new TransformNode('muzzle_point', scene);
  muzzlePoint.parent = gunRecoilNode;
  muzzlePoint.position.set(0, 0.46, 1.6);

  const missilePoint = new TransformNode('missile_point', scene);
  missilePoint.parent = bodyTilt;
  missilePoint.position.set(0.68, 2.02, 1.15);

  const napalmPoint = new TransformNode('napalm_point', scene);
  napalmPoint.parent = bodyTilt;
  napalmPoint.position.set(-0.78, 1.18, 2.95);

  const mortarPoint = new TransformNode('mortar_point', scene);
  mortarPoint.parent = bodyTilt;
  mortarPoint.position.set(0, 2.86, -1.42);

  // ---- 11. FOUR HUGE KNOBBY OFF-ROAD TIRES WITH WRAPPED CHAINS & TAN HUB DISCS ----
  const wheelRadius = 0.66;
  const wheelWidth = 0.44;
  const wheelPositions: Array<{ name: string; x: number; z: number; front: boolean }> = [
    { name: 'fl', x: -1.04, z: 1.85, front: true },
    { name: 'fr', x: 1.04, z: 1.85, front: true },
    { name: 'rl', x: -1.04, z: -1.9, front: false },
    { name: 'rr', x: 1.04, z: -1.9, front: false },
  ];

  const frontWheelPivots: TransformNode[] = [];
  const wheelSpins: TransformNode[] = [];

  for (const wp of wheelPositions) {
    const steerPivot = new TransformNode(`wheel_pivot_${wp.name}`, scene);
    steerPivot.parent = root;
    steerPivot.position.set(wp.x, wheelRadius, wp.z);
    if (wp.front) frontWheelPivots.push(steerPivot);

    const spin = new TransformNode(`wheel_spin_${wp.name}`, scene);
    spin.parent = steerPivot;
    wheelSpins.push(spin);

    // Main tire tread drum (uses knobby + painted chain wrap texture)
    const tire = CreateCylinder(
      `tire_${wp.name}`,
      { diameter: wheelRadius * 2, height: wheelWidth, tessellation: 18 },
      scene
    );
    tire.rotation.z = Math.PI / 2;
    tire.material = mats.tireRubber;
    tire.parent = spin;
    shadowCasters.push(tire);
    disposables.push(tire);

    // Outer & inner tan steel dish hub discs
    const discOuter = CreateDisc(
      `hub_o_${wp.name}`,
      { radius: wheelRadius * 0.96, tessellation: 16 },
      scene
    );
    discOuter.rotation.y = wp.x < 0 ? Math.PI / 2 : -Math.PI / 2;
    discOuter.position.x = wp.x < 0 ? -wheelWidth * 0.505 : wheelWidth * 0.505;
    discOuter.material = mats.hubDisc;
    discOuter.parent = spin;
    disposables.push(discOuter);

    const discInner = CreateDisc(
      `hub_i_${wp.name}`,
      { radius: wheelRadius * 0.96, tessellation: 16 },
      scene
    );
    discInner.rotation.y = wp.x < 0 ? -Math.PI / 2 : Math.PI / 2;
    discInner.position.x = wp.x < 0 ? wheelWidth * 0.505 : -wheelWidth * 0.505;
    discInner.material = mats.hubDisc;
    discInner.parent = spin;
    disposables.push(discInner);

    // Physical wrapped tire chain ribs around the knobby tread circumference (visible in silhouette!)
    const ribMeshes: Mesh[] = [];
    const numChains = 8;
    for (let i = 0; i < numChains; i++) {
      const ang = (i / numChains) * Math.PI * 2;
      const rib = CreateBox(
        `wchain_${wp.name}_${i}`,
        { width: wheelWidth + 0.03, height: 0.055, depth: 0.075 },
        scene
      );
      rib.position.set(0, Math.sin(ang) * (wheelRadius + 0.015), Math.cos(ang) * (wheelRadius + 0.015));
      rib.rotation.x = -ang;
      rib.rotation.y = i % 2 === 0 ? 0.24 : -0.24;
      rib.material = mats.chainIron;
      ribMeshes.push(rib);
    }
    const mergedChains = mergeByMaterial(ribMeshes, spin, `m1_wchain_${wp.name}`);
    disposables.push(...mergedChains);
  }

  return {
    id: 'model-1-desert-pickup',
    root,
    bodyTilt,
    frontWheelPivots,
    wheelSpins,
    wheelRadius,
    turretPivot,
    gunRecoilNode,
    muzzlePoint,
    missilePoint,
    napalmPoint,
    mortarPoint,
    antennaTip,
    collider: {
      halfWidth: 1.24,
      halfLength: 3.05,
      halfHeight: 1.35,
      centerY: 1.4,
    },
    shadowCasters,
    dispose: () => {
      disposables.forEach((m) => m.dispose());
      root.dispose();
    },
  };
}
