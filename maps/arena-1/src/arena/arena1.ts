import { DirectionalLight } from '@babylonjs/core/Lights/directionalLight';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder';
import { CreateDisc } from '@babylonjs/core/Meshes/Builders/discBuilder';
import { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder';
import { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder';
import { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { Scene } from '@babylonjs/core/scene';

import { createArenaMaterials } from './textures';
import type {
  ArenaBounds,
  ArenaCollider,
  ArenaData,
  ArenaSceneHandle,
  BoxCollider,
  BoxColliderCategory,
  InclinedPlaneCollider,
  JumpGapInfo,
  PickupSpawnPoint,
  RampAxis,
  Vec3,
  VehicleSpawnPoint,
} from './types';

export type {
  ArenaBounds,
  ArenaCollider,
  ArenaData,
  ArenaSceneHandle,
  BoxCollider,
  BoxColliderCategory,
  InclinedPlaneCollider,
  JumpGapInfo,
  PickupSpawnPoint,
  PickupSurface,
  RampAxis,
  Vec3,
  VehicleSpawnPoint,
} from './types';

// ---------------------------------------------------------------------------
// ARENA BOUNDS (240m x 240m high-speed industrial battle yard)
// ---------------------------------------------------------------------------
const HALF_ARENA = 118;
const WALL_THICKNESS = 4;
const WALL_HEIGHT = 9.5;
const OVERPASS_TOP_Y = 5.2;
const OVERPASS_THICKNESS = 0.9;
const PLATFORM_TOP_Y = 4.2;
const PLATFORM_THICKNESS = 0.8;

export const ARENA_BOUNDS: ArenaBounds = {
  minX: -HALF_ARENA,
  maxX: HALF_ARENA,
  minZ: -HALF_ARENA,
  maxZ: HALF_ARENA,
  floorY: 0,
  ceilingY: 48,
  width: HALF_ARENA * 2,
  depth: HALF_ARENA * 2,
};

// ---------------------------------------------------------------------------
// INTERNAL SPEC TYPES (single source of truth for geometry + colliders)
// ---------------------------------------------------------------------------
type ContainerTone = 'red' | 'blue' | 'yellow' | 'teal' | 'slate';

interface ContainerSpec {
  id: string;
  x: number;
  z: number;
  length: number; // along local X before rotation
  width: number;  // along local Z before rotation
  height: number;
  yBase: number;
  orientedAlongZ: boolean;
  tone: ContainerTone;
}

interface BarrierSpec {
  id: string;
  x: number;
  z: number;
  length: number;
  orientedAlongZ: boolean;
}

interface CrateSpec {
  x: number;
  yBase: number;
  z: number;
  size: number;
  metal: boolean;
  rotY: number;
}

interface BarrelSpec {
  x: number;
  z: number;
  tone: 'red' | 'yellow' | 'blue';
}

interface RampSpec {
  id: string;
  label: string;
  axis: RampAxis;
  climbSign: 1 | -1;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  lowY: number;
  highY: number;
  connectsToDeck: boolean;
}

interface DeckSpec {
  id: string;
  label: string;
  category: 'overpass_deck' | 'platform_deck';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  topY: number;
  thickness: number;
}

// ---------------------------------------------------------------------------
// STRUCTURAL LAYOUT DATA
// ---------------------------------------------------------------------------
const DECK_SPECS: DeckSpec[] = [
  {
    id: 'overpass_main',
    label: 'Central Elevated Overpass',
    category: 'overpass_deck',
    minX: -32,
    maxX: 32,
    minZ: -11,
    maxZ: 11,
    topY: OVERPASS_TOP_Y,
    thickness: OVERPASS_THICKNESS,
  },
  {
    id: 'platform_ne',
    label: 'North-East Elevated Platform',
    category: 'platform_deck',
    minX: 56,
    maxX: 90,
    minZ: -78,
    maxZ: -54,
    topY: PLATFORM_TOP_Y,
    thickness: PLATFORM_THICKNESS,
  },
];

const PIER_BOXES: Array<{ id: string; x: number; z: number; sizeX: number; sizeZ: number; height: number }> = [
  // Main Overpass Piers (wide 19.6m center underpass & 15.6m side lanes)
  { id: 'pier_op_nw_outer', x: -29, z: -9.2, sizeX: 2.2, sizeZ: 2.2, height: OVERPASS_TOP_Y - OVERPASS_THICKNESS },
  { id: 'pier_op_sw_outer', x: -29, z: 9.2, sizeX: 2.2, sizeZ: 2.2, height: OVERPASS_TOP_Y - OVERPASS_THICKNESS },
  { id: 'pier_op_nw_inner', x: -11, z: -9.2, sizeX: 2.2, sizeZ: 2.2, height: OVERPASS_TOP_Y - OVERPASS_THICKNESS },
  { id: 'pier_op_sw_inner', x: -11, z: 9.2, sizeX: 2.2, sizeZ: 2.2, height: OVERPASS_TOP_Y - OVERPASS_THICKNESS },
  { id: 'pier_op_ne_inner', x: 11, z: -9.2, sizeX: 2.2, sizeZ: 2.2, height: OVERPASS_TOP_Y - OVERPASS_THICKNESS },
  { id: 'pier_op_se_inner', x: 11, z: 9.2, sizeX: 2.2, sizeZ: 2.2, height: OVERPASS_TOP_Y - OVERPASS_THICKNESS },
  { id: 'pier_op_ne_outer', x: 29, z: -9.2, sizeX: 2.2, sizeZ: 2.2, height: OVERPASS_TOP_Y - OVERPASS_THICKNESS },
  { id: 'pier_op_se_outer', x: 29, z: 9.2, sizeX: 2.2, sizeZ: 2.2, height: OVERPASS_TOP_Y - OVERPASS_THICKNESS },
  // NE Elevated Platform Piers (clear drive-through underneath!)
  { id: 'pier_ne_nw', x: 58.2, z: -75.8, sizeX: 2.2, sizeZ: 2.2, height: PLATFORM_TOP_Y - PLATFORM_THICKNESS },
  { id: 'pier_ne_ne', x: 87.8, z: -75.8, sizeX: 2.2, sizeZ: 2.2, height: PLATFORM_TOP_Y - PLATFORM_THICKNESS },
  { id: 'pier_ne_sw', x: 58.2, z: -56.2, sizeX: 2.2, sizeZ: 2.2, height: PLATFORM_TOP_Y - PLATFORM_THICKNESS },
  { id: 'pier_ne_se', x: 87.8, z: -56.2, sizeX: 2.2, sizeZ: 2.2, height: PLATFORM_TOP_Y - PLATFORM_THICKNESS },
];

const RAMP_SPECS: RampSpec[] = [
  // Main Overpass West & East approach ramps (11.3° gentle grade)
  {
    id: 'ramp_overpass_west',
    label: 'Overpass West Approach Ramp',
    axis: 'x',
    climbSign: 1,
    minX: -58,
    maxX: -32,
    minZ: -9,
    maxZ: 9,
    lowY: 0,
    highY: OVERPASS_TOP_Y,
    connectsToDeck: true,
  },
  {
    id: 'ramp_overpass_east',
    label: 'Overpass East Approach Ramp',
    axis: 'x',
    climbSign: -1,
    minX: 32,
    maxX: 58,
    minZ: -9,
    maxZ: 9,
    lowY: 0,
    highY: OVERPASS_TOP_Y,
    connectsToDeck: true,
  },
  // NE Platform South approach ramp
  {
    id: 'ramp_platform_ne_south',
    label: 'NE Platform South Approach Ramp',
    axis: 'z',
    climbSign: -1,
    minX: 64,
    maxX: 82,
    minZ: -54,
    maxZ: -32,
    lowY: 0,
    highY: PLATFORM_TOP_Y,
    connectsToDeck: true,
  },
  // SIGNATURE SOUTH RUNWAY JUMP GAP (14m gap across x: -7..7)
  {
    id: 'ramp_jump_gap_west',
    label: 'South Jump Gap West Launch Ramp',
    axis: 'x',
    climbSign: 1,
    minX: -27,
    maxX: -7,
    minZ: 47,
    maxZ: 61,
    lowY: 0,
    highY: 3.6,
    connectsToDeck: false,
  },
  {
    id: 'ramp_jump_gap_east',
    label: 'South Jump Gap East Launch Ramp',
    axis: 'x',
    climbSign: -1,
    minX: 7,
    maxX: 27,
    minZ: 47,
    maxZ: 61,
    lowY: 0,
    highY: 3.6,
    connectsToDeck: false,
  },
  // Standalone high-speed drive-over wedge ramps across the yard
  {
    id: 'ramp_nw_east',
    label: 'NW Straight Launch Ramp',
    axis: 'x',
    climbSign: 1,
    minX: -88,
    maxX: -68,
    minZ: -72,
    maxZ: -60,
    lowY: 0,
    highY: 3.0,
    connectsToDeck: false,
  },
  {
    id: 'ramp_w_south',
    label: 'West Lane South Launch Ramp',
    axis: 'z',
    climbSign: 1,
    minX: -90,
    maxX: -78,
    minZ: -32,
    maxZ: -14,
    lowY: 0,
    highY: 2.6,
    connectsToDeck: false,
  },
  {
    id: 'ramp_sw_north',
    label: 'SW Boulevard North Launch Ramp',
    axis: 'z',
    climbSign: -1,
    minX: -94,
    maxX: -82,
    minZ: 54,
    maxZ: 74,
    lowY: 0,
    highY: 2.9,
    connectsToDeck: false,
  },
  {
    id: 'ramp_e_north',
    label: 'East Drag Strip Launch Ramp',
    axis: 'z',
    climbSign: -1,
    minX: 80,
    maxX: 92,
    minZ: 48,
    maxZ: 68,
    lowY: 0,
    highY: 3.0,
    connectsToDeck: false,
  },
  {
    id: 'ramp_n_west',
    label: 'North Perimeter Launch Ramp',
    axis: 'x',
    climbSign: -1,
    minX: -12,
    maxX: 8,
    minZ: -86,
    maxZ: -74,
    lowY: 0,
    highY: 2.7,
    connectsToDeck: false,
  },
  {
    id: 'ramp_s_north',
    label: 'South-Center Stunt Ramp',
    axis: 'z',
    climbSign: -1,
    minX: -6,
    maxX: 6,
    minZ: 84,
    maxZ: 100,
    lowY: 0,
    highY: 2.5,
    connectsToDeck: false,
  },
];

export const JUMP_GAPS: JumpGapInfo[] = [
  {
    id: 'jump_gap_south_runway',
    label: 'South Runway Main Jump Gap',
    center: { x: 0, y: 0, z: 54 },
    gapWidth: 14,
    axis: 'x',
    rampIds: ['ramp_jump_gap_west', 'ramp_jump_gap_east'],
    minX: -7,
    maxX: 7,
    minZ: 47,
    maxZ: 61,
  },
];

const CONT_L = 12.2;
const CONT_W = 2.8;
const CONT_H = 3.0;
const CONT_SHORT = 6.2;

const CONTAINER_SPECS: ContainerSpec[] = [
  // NW Freight Yard Cluster (2-high colorful stacks)
  { id: 'c_nw_1', x: -84, z: -96, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'red' },
  { id: 'c_nw_2', x: -84, z: -96, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: false, tone: 'blue' },
  { id: 'c_nw_3', x: -70, z: -96, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'yellow' },
  { id: 'c_nw_4', x: -50, z: -88, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'blue' },
  { id: 'c_nw_5', x: -50, z: -88, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: false, tone: 'teal' },
  { id: 'c_nw_6', x: -50, z: -84.6, length: CONT_SHORT, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'red' },

  // North-Center Flanking Bunkers (leaves wide 44m center lane out from overpass!)
  { id: 'c_nc_w1', x: -30, z: -56, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'red' },
  { id: 'c_nc_w2', x: -30, z: -56, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: false, tone: 'slate' },
  { id: 'c_nc_e1', x: 26, z: -56, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'blue' },
  { id: 'c_nc_e2', x: 26, z: -56, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: false, tone: 'yellow' },

  // North-East Freight Cluster
  { id: 'c_ne_1', x: 34, z: -98, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'teal' },
  { id: 'c_ne_2', x: 34, z: -98, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: false, tone: 'red' },
  { id: 'c_ne_3', x: 102, z: -98, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: true, tone: 'red' },
  { id: 'c_ne_4', x: 102, z: -98, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: true, tone: 'blue' },

  // West Cargo Row & Mid-West Cover
  { id: 'c_w_1', x: -104, z: -36, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: true, tone: 'blue' },
  { id: 'c_w_2', x: -104, z: -36, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: true, tone: 'yellow' },
  { id: 'c_w_3', x: -104, z: -20, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: true, tone: 'red' },
  { id: 'c_w_4', x: -72, z: 24, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'red' },
  { id: 'c_w_5', x: -72, z: 24, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: false, tone: 'teal' },
  { id: 'c_w_6', x: -58, z: 24, length: CONT_SHORT, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'blue' },

  // East Depot Cluster
  { id: 'c_e_1', x: 104, z: -22, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: true, tone: 'blue' },
  { id: 'c_e_2', x: 104, z: -22, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: true, tone: 'red' },
  { id: 'c_e_3', x: 104, z: -6, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: true, tone: 'yellow' },
  { id: 'c_e_4', x: 74, z: 22, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'red' },
  { id: 'c_e_5', x: 74, z: 22, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: false, tone: 'blue' },
  { id: 'c_e_6', x: 74, z: 25.4, length: CONT_SHORT, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'yellow' },

  // SW Scrapyard Island
  { id: 'c_sw_1', x: -56, z: 80, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'blue' },
  { id: 'c_sw_2', x: -56, z: 80, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: false, tone: 'red' },
  { id: 'c_sw_3', x: -42, z: 80, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'yellow' },
  { id: 'c_sw_4', x: -56, z: 83.4, length: CONT_SHORT, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'teal' },

  // SE Freight Gate
  { id: 'c_se_1', x: 44, z: 82, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'red' },
  { id: 'c_se_2', x: 44, z: 82, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: false, tone: 'yellow' },
  { id: 'c_se_3', x: 58, z: 82, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: false, tone: 'blue' },
  { id: 'c_se_4', x: 104, z: 88, length: CONT_L, width: CONT_W, height: CONT_H, yBase: 0, orientedAlongZ: true, tone: 'yellow' },
  { id: 'c_se_5', x: 104, z: 88, length: CONT_L, width: CONT_W, height: CONT_H, yBase: CONT_H, orientedAlongZ: true, tone: 'teal' },
];

const BARRIER_H = 1.25;
const BARRIER_W = 1.1;

const BARRIER_SPECS: BarrierSpec[] = [
  // Flanking Jump Gap trench north/south warning lines
  { id: 'bar_jg_n', x: 0, z: 44.5, length: 12, orientedAlongZ: false },
  { id: 'bar_jg_s', x: 0, z: 63.5, length: 12, orientedAlongZ: false },
  // Flanking overpass ramp mouths (subtle guide curbs)
  { id: 'bar_op_wn', x: -60, z: -13.5, length: 7, orientedAlongZ: false },
  { id: 'bar_op_ws', x: -60, z: 13.5, length: 7, orientedAlongZ: false },
  { id: 'bar_op_en', x: 60, z: -13.5, length: 7, orientedAlongZ: false },
  { id: 'bar_op_es', x: 60, z: 13.5, length: 7, orientedAlongZ: false },
  // Tactical chicane dividers in wide straightaways
  { id: 'bar_nw_1', x: -24, z: -86, length: 8, orientedAlongZ: false },
  { id: 'bar_ne_1', x: 30, z: -32, length: 7.5, orientedAlongZ: false },
  { id: 'bar_sw_1', x: -28, z: 32, length: 7.5, orientedAlongZ: false },
  { id: 'bar_se_1', x: 26, z: 32, length: 7.5, orientedAlongZ: false },
  { id: 'bar_w_1', x: -84, z: 8, length: 7, orientedAlongZ: true },
  { id: 'bar_e_1', x: 96, z: 22, length: 7, orientedAlongZ: true },
  { id: 'bar_s_w', x: -22, z: 76, length: 6.5, orientedAlongZ: false },
  { id: 'bar_s_e', x: 22, z: 76, length: 6.5, orientedAlongZ: false },
  // Container corner protectors
  { id: 'bar_c_nw', x: -61, z: -96, length: 5.5, orientedAlongZ: true },
  { id: 'bar_c_sw', x: -66, z: 80, length: 5.5, orientedAlongZ: true },
  { id: 'bar_c_se', x: 68, z: 82, length: 5.5, orientedAlongZ: true },
  { id: 'bar_c_nc', x: -40, z: -56, length: 5.5, orientedAlongZ: true },
];

// Tidy crate clusters tucked next to containers (each cluster gets a crisp box collider!)
interface CrateClusterSpec {
  id: string;
  x: number;
  z: number;
  crates: CrateSpec[];
}

const CRATE_CLUSTERS: CrateClusterSpec[] = [
  {
    id: 'crates_nw',
    x: -77,
    z: -91,
    crates: [
      { x: -78.1, yBase: 0, z: -91.5, size: 1.8, metal: false, rotY: 0.05 },
      { x: -76.0, yBase: 0, z: -91.3, size: 1.7, metal: true, rotY: -0.04 },
      { x: -77.1, yBase: 1.8, z: -91.4, size: 1.6, metal: false, rotY: 0.12 },
    ],
  },
  {
    id: 'crates_nc_w',
    x: -22,
    z: -52.5,
    crates: [
      { x: -22.2, yBase: 0, z: -52.5, size: 1.8, metal: false, rotY: 0.04 },
      { x: -20.2, yBase: 0, z: -52.4, size: 1.75, metal: false, rotY: -0.06 },
    ],
  },
  {
    id: 'crates_nc_e',
    x: 34.5,
    z: -54.5,
    crates: [
      { x: 34.2, yBase: 0, z: -55.0, size: 1.85, metal: true, rotY: 0.02 },
      { x: 34.6, yBase: 0, z: -52.9, size: 1.65, metal: false, rotY: -0.08 },
      { x: 34.3, yBase: 1.85, z: -54.9, size: 1.5, metal: false, rotY: 0.18 },
    ],
  },
  {
    id: 'crates_w_cargo',
    x: -79,
    z: 24,
    crates: [
      { x: -80.2, yBase: 0, z: 23.6, size: 1.8, metal: false, rotY: 0.06 },
      { x: -80.0, yBase: 0, z: 25.6, size: 1.7, metal: true, rotY: -0.05 },
      { x: -80.1, yBase: 1.8, z: 23.8, size: 1.5, metal: false, rotY: 0.2 },
    ],
  },
  {
    id: 'crates_e_depot',
    x: 82,
    z: 22.5,
    crates: [
      { x: 82.0, yBase: 0, z: 21.8, size: 1.85, metal: true, rotY: 0 },
      { x: 82.1, yBase: 0, z: 23.9, size: 1.8, metal: false, rotY: 0.08 },
      { x: 82.0, yBase: 1.85, z: 21.9, size: 1.55, metal: false, rotY: -0.14 },
    ],
  },
  {
    id: 'crates_sw',
    x: -34.2,
    z: 80.5,
    crates: [
      { x: -34.1, yBase: 0, z: 79.8, size: 1.8, metal: false, rotY: 0.04 },
      { x: -34.3, yBase: 0, z: 81.9, size: 1.75, metal: true, rotY: -0.05 },
    ],
  },
  {
    id: 'crates_se',
    x: 35.8,
    z: 82.5,
    crates: [
      { x: 35.6, yBase: 0, z: 81.8, size: 1.8, metal: true, rotY: 0.02 },
      { x: 35.9, yBase: 0, z: 83.8, size: 1.7, metal: false, rotY: -0.08 },
      { x: 35.7, yBase: 1.8, z: 82.0, size: 1.5, metal: false, rotY: 0.1 },
    ],
  },
  {
    id: 'crates_ne_corner',
    x: 98,
    z: -95,
    crates: [
      { x: 98.2, yBase: 0, z: -96.0, size: 1.85, metal: false, rotY: 0.06 },
      { x: 98.0, yBase: 0, z: -93.9, size: 1.8, metal: true, rotY: -0.06 },
    ],
  },
];

// Barrel clusters tucked neatly around yard props & corners
interface BarrelClusterSpec {
  id: string;
  barrels: BarrelSpec[];
}

const BARREL_CLUSTERS: BarrelClusterSpec[] = [
  {
    id: 'barrels_nw_1',
    barrels: [
      { x: -91.5, z: -95.2, tone: 'red' },
      { x: -92.3, z: -94.4, tone: 'yellow' },
      { x: -91.2, z: -94.1, tone: 'blue' },
      { x: -92.4, z: -95.5, tone: 'red' },
    ],
  },
  {
    id: 'barrels_nw_2',
    barrels: [
      { x: -57.2, z: -87.4, tone: 'yellow' },
      { x: -57.9, z: -86.5, tone: 'red' },
      { x: -57.1, z: -86.2, tone: 'yellow' },
    ],
  },
  {
    id: 'barrels_nc_1',
    barrels: [
      { x: -37.2, z: -53.2, tone: 'red' },
      { x: -36.3, z: -52.9, tone: 'yellow' },
      { x: -36.8, z: -52.1, tone: 'blue' },
    ],
  },
  {
    id: 'barrels_nc_2',
    barrels: [
      { x: 18.4, z: -55.8, tone: 'blue' },
      { x: 17.6, z: -55.0, tone: 'red' },
      { x: 18.6, z: -54.7, tone: 'yellow' },
    ],
  },
  {
    id: 'barrels_ne_1',
    barrels: [
      { x: 26.2, z: -97.4, tone: 'red' },
      { x: 25.3, z: -96.8, tone: 'yellow' },
      { x: 26.4, z: -96.2, tone: 'red' },
    ],
  },
  {
    id: 'barrels_w_1',
    barrels: [
      { x: -101.5, z: -43.2, tone: 'yellow' },
      { x: -100.6, z: -43.0, tone: 'blue' },
      { x: -101.1, z: -42.1, tone: 'red' },
    ],
  },
  {
    id: 'barrels_w_2',
    barrels: [
      { x: -101.4, z: -12.6, tone: 'red' },
      { x: -100.6, z: -12.2, tone: 'yellow' },
    ],
  },
  {
    id: 'barrels_w_3',
    barrels: [
      { x: -53.2, z: 23.6, tone: 'red' },
      { x: -52.4, z: 24.4, tone: 'blue' },
      { x: -53.4, z: 24.8, tone: 'yellow' },
    ],
  },
  {
    id: 'barrels_e_1',
    barrels: [
      { x: 101.2, z: -29.2, tone: 'red' },
      { x: 100.3, z: -28.6, tone: 'yellow' },
      { x: 101.4, z: -28.1, tone: 'blue' },
    ],
  },
  {
    id: 'barrels_e_2',
    barrels: [
      { x: 101.2, z: 1.5, tone: 'yellow' },
      { x: 100.4, z: 2.2, tone: 'red' },
    ],
  },
  {
    id: 'barrels_sw_1',
    barrels: [
      { x: -63.4, z: 81.8, tone: 'red' },
      { x: -62.6, z: 82.6, tone: 'yellow' },
      { x: -63.5, z: 83.0, tone: 'blue' },
    ],
  },
  {
    id: 'barrels_se_1',
    barrels: [
      { x: 65.5, z: 81.2, tone: 'yellow' },
      { x: 66.3, z: 82.0, tone: 'red' },
      { x: 65.2, z: 82.5, tone: 'blue' },
    ],
  },
  {
    id: 'barrels_se_2',
    barrels: [
      { x: 101.2, z: 80.5, tone: 'red' },
      { x: 100.4, z: 81.2, tone: 'yellow' },
      { x: 101.4, z: 81.8, tone: 'red' },
    ],
  },
];

// ---------------------------------------------------------------------------
// COLLIDER GENERATION (exact match to visual geometry)
// ---------------------------------------------------------------------------
function makeBoxCollider(
  id: string,
  label: string,
  category: BoxColliderCategory,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  minZ: number,
  maxZ: number,
  drivableSurface = false,
): BoxCollider {
  return {
    type: 'box',
    id,
    label,
    category,
    center: { x: (minX + maxX) * 0.5, y: (minY + maxY) * 0.5, z: (minZ + maxZ) * 0.5 },
    size: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
    rotationY: 0,
    min: { x: minX, y: minY, z: minZ },
    max: { x: maxX, y: maxY, z: maxZ },
    drivableSurface,
  };
}

function makeInclinedPlaneCollider(spec: RampSpec): InclinedPlaneCollider {
  const run = spec.axis === 'x' ? spec.maxX - spec.minX : spec.maxZ - spec.minZ;
  const rise = spec.highY - spec.lowY;
  const slopeLen = Math.hypot(run, rise);
  const slopeAngleRad = Math.atan2(rise, run);

  const ux = spec.axis === 'x' ? (spec.climbSign * run) / slopeLen : 0;
  const uy = rise / slopeLen;
  const uz = spec.axis === 'z' ? (spec.climbSign * run) / slopeLen : 0;

  // Outward normal perpendicular to climb vector pointing UP and back down-slope
  const nx = spec.axis === 'x' ? (-spec.climbSign * rise) / slopeLen : 0;
  const ny = run / slopeLen;
  const nz = spec.axis === 'z' ? (-spec.climbSign * rise) / slopeLen : 0;

  return {
    type: 'inclined_plane',
    id: spec.id,
    label: spec.label,
    axis: spec.axis,
    climbSign: spec.climbSign,
    minX: spec.minX,
    maxX: spec.maxX,
    minZ: spec.minZ,
    maxZ: spec.maxZ,
    lowY: spec.lowY,
    highY: spec.highY,
    normal: { x: nx, y: ny, z: nz },
    climbDirection: { x: ux, y: uy, z: uz },
    slopeAngleRad,
    connectsToDeck: spec.connectsToDeck,
  };
}

function buildBoxColliders(): BoxCollider[] {
  const boxes: BoxCollider[] = [];

  // 1. Perimeter walls (solid outer boundary)
  boxes.push(
    makeBoxCollider('wall_north', 'North Perimeter Wall', 'perimeter_wall', -HALF_ARENA - WALL_THICKNESS, HALF_ARENA + WALL_THICKNESS, 0, WALL_HEIGHT, -HALF_ARENA - WALL_THICKNESS, -HALF_ARENA),
    makeBoxCollider('wall_south', 'South Perimeter Wall', 'perimeter_wall', -HALF_ARENA - WALL_THICKNESS, HALF_ARENA + WALL_THICKNESS, 0, WALL_HEIGHT, HALF_ARENA, HALF_ARENA + WALL_THICKNESS),
    makeBoxCollider('wall_west', 'West Perimeter Wall', 'perimeter_wall', -HALF_ARENA - WALL_THICKNESS, -HALF_ARENA, 0, WALL_HEIGHT, -HALF_ARENA, HALF_ARENA),
    makeBoxCollider('wall_east', 'East Perimeter Wall', 'perimeter_wall', HALF_ARENA, HALF_ARENA + WALL_THICKNESS, 0, WALL_HEIGHT, -HALF_ARENA, HALF_ARENA),
  );

  // 2. Elevated decks (drivable top surface)
  for (const d of DECK_SPECS) {
    boxes.push(
      makeBoxCollider(d.id, d.label, d.category, d.minX, d.maxX, d.topY - d.thickness, d.topY, d.minZ, d.maxZ, true),
    );
  }

  // 3. Structural bridge & platform piers
  for (const p of PIER_BOXES) {
    boxes.push(
      makeBoxCollider(
        p.id,
        `Support Pier ${p.id}`,
        'pier',
        p.x - p.sizeX * 0.5,
        p.x + p.sizeX * 0.5,
        0,
        p.height,
        p.z - p.sizeZ * 0.5,
        p.z + p.sizeZ * 0.5,
      ),
    );
  }

  // 4. Shipping containers
  for (const c of CONTAINER_SPECS) {
    const sx = c.orientedAlongZ ? c.width : c.length;
    const sz = c.orientedAlongZ ? c.length : c.width;
    boxes.push(
      makeBoxCollider(
        c.id,
        `Shipping Container (${c.tone})`,
        'container',
        c.x - sx * 0.5,
        c.x + sx * 0.5,
        c.yBase,
        c.yBase + c.height,
        c.z - sz * 0.5,
        c.z + sz * 0.5,
      ),
    );
  }

  // 5. Concrete Jersey barriers
  for (const b of BARRIER_SPECS) {
    const sx = b.orientedAlongZ ? BARRIER_W : b.length;
    const sz = b.orientedAlongZ ? b.length : BARRIER_W;
    boxes.push(
      makeBoxCollider(
        b.id,
        'Concrete Barrier',
        'barrier',
        b.x - sx * 0.5,
        b.x + sx * 0.5,
        0,
        BARRIER_H,
        b.z - sz * 0.5,
        b.z + sz * 0.5,
      ),
    );
  }

  // 6. Crates (one tight oriented BoxCollider per crate carrying its actual rotationY)
  for (const cluster of CRATE_CLUSTERS) {
    for (let i = 0; i < cluster.crates.length; i++) {
      const cr = cluster.crates[i];
      const h = cr.size * 0.5;
      const aabbHalf = h * (Math.abs(Math.cos(cr.rotY)) + Math.abs(Math.sin(cr.rotY)));
      boxes.push({
        type: 'box',
        id: `${cluster.id}_${i}`,
        label: cr.metal ? 'Steel Crate' : 'Wood Crate',
        category: 'crate',
        center: { x: cr.x, y: cr.yBase + h, z: cr.z },
        size: { x: cr.size, y: cr.size, z: cr.size },
        rotationY: cr.rotY,
        min: { x: cr.x - aabbHalf, y: cr.yBase, z: cr.z - aabbHalf },
        max: { x: cr.x + aabbHalf, y: cr.yBase + cr.size, z: cr.z + aabbHalf },
        drivableSurface: false,
      });
    }
  }

  // 7. Barrel clusters (tight AABB around each cluster)
  const br = 0.36;
  const bh = 1.08;
  for (const cluster of BARREL_CLUSTERS) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const bl of cluster.barrels) {
      minX = Math.min(minX, bl.x - br);
      maxX = Math.max(maxX, bl.x + br);
      minZ = Math.min(minZ, bl.z - br);
      maxZ = Math.max(maxZ, bl.z + br);
    }
    boxes.push(makeBoxCollider(cluster.id, 'Barrel Cluster', 'barrel_cluster', minX, maxX, 0, bh, minZ, maxZ));
  }

  return boxes;
}

export const BOX_COLLIDERS: BoxCollider[] = buildBoxColliders();
export const RAMP_COLLIDERS: InclinedPlaneCollider[] = RAMP_SPECS.map(makeInclinedPlaneCollider);
export const COLLIDERS: ArenaCollider[] = [...BOX_COLLIDERS, ...RAMP_COLLIDERS];

/** Exact surface height query on a specific inclined-plane ramp collider. */
export function getRampSurfaceY(ramp: InclinedPlaneCollider, x: number, z: number): number | null {
  if (x < ramp.minX || x > ramp.maxX || z < ramp.minZ || z > ramp.maxZ) {
    return null;
  }
  const t =
    ramp.axis === 'x'
      ? ramp.climbSign === 1
        ? (x - ramp.minX) / (ramp.maxX - ramp.minX)
        : (ramp.maxX - x) / (ramp.maxX - ramp.minX)
      : ramp.climbSign === 1
        ? (z - ramp.minZ) / (ramp.maxZ - ramp.minZ)
        : (ramp.maxZ - z) / (ramp.maxZ - ramp.minZ);
  return ramp.lowY + Math.max(0, Math.min(1, t)) * (ramp.highY - ramp.lowY);
}

/** Query the highest drivable surface Y at world (x, z) including ground, ramps, and elevated decks. */
export function getDrivableSurfaceY(x: number, z: number): number {
  let y = ARENA_BOUNDS.floorY;
  for (const r of RAMP_COLLIDERS) {
    const ry = getRampSurfaceY(r, x, z);
    if (ry !== null && ry > y) {
      y = ry;
    }
  }
  for (const d of DECK_SPECS) {
    if (x >= d.minX && x <= d.maxX && z >= d.minZ && z <= d.maxZ && d.topY > y) {
      y = d.topY;
    }
  }
  return y;
}

// ---------------------------------------------------------------------------
// VEHICLE SPAWN POINTS (16 points, sporadically scattered, wide open clearance)
// ---------------------------------------------------------------------------
export const VEHICLE_SPAWN_POINTS: VehicleSpawnPoint[] = [
  { id: 'spawn_01', position: { x: -102, y: 0.4, z: -72 }, headingRad: Math.PI * 0.45, zone: 'NW Outer Yard' },
  { id: 'spawn_02', position: { x: -64, y: 0.4, z: -42 }, headingRad: Math.PI * 0.2, zone: 'NW Inner Curve' },
  { id: 'spawn_03', position: { x: -18, y: 0.4, z: -104 }, headingRad: Math.PI * 0.5, zone: 'North Perimeter' },
  { id: 'spawn_04', position: { x: 24, y: 0.4, z: -78 }, headingRad: -Math.PI * 0.35, zone: 'North-Central Plaza' },
  { id: 'spawn_05', position: { x: 104, y: 0.4, z: -64 }, headingRad: Math.PI, zone: 'Far NE Lane' },
  { id: 'spawn_06', position: { x: -104, y: 0.4, z: 18 }, headingRad: 0, zone: 'West Alley' },
  { id: 'spawn_07', position: { x: -46, y: 0.4, z: -26 }, headingRad: Math.PI * 0.3, zone: 'Mid-West North Approach' },
  { id: 'spawn_08', position: { x: 0, y: 0.4, z: 0 }, headingRad: Math.PI * 0.5, zone: 'Overpass Underpass Center' },
  { id: 'spawn_09', position: { x: 40, y: 0.4, z: 28 }, headingRad: -Math.PI * 0.65, zone: 'Mid-East South Apron' },
  { id: 'spawn_10', position: { x: 90, y: 0.4, z: 8 }, headingRad: -Math.PI * 0.5, zone: 'East Boulevard' },
  { id: 'spawn_11', position: { x: -102, y: 0.4, z: 98 }, headingRad: Math.PI * 0.25, zone: 'SW Corner' },
  { id: 'spawn_12', position: { x: -50, y: 0.4, z: 54 }, headingRad: Math.PI * 0.5, zone: 'West Jump Runway' },
  { id: 'spawn_13', position: { x: 50, y: 0.4, z: 54 }, headingRad: -Math.PI * 0.5, zone: 'East Jump Runway' },
  { id: 'spawn_14', position: { x: -24, y: 0.4, z: 102 }, headingRad: 0, zone: 'SW Backstretch' },
  { id: 'spawn_15', position: { x: 28, y: 0.4, z: 102 }, headingRad: Math.PI, zone: 'SE Backstretch' },
  { id: 'spawn_16', position: { x: 82, y: 0.4, z: 100 }, headingRad: -Math.PI * 0.85, zone: 'SE Corner Lane' },
];

// ---------------------------------------------------------------------------
// PICKUP ORBS (24 points: ground, ramps, overpass, and elevated platform)
// ---------------------------------------------------------------------------
const ORB_CLEARANCE = 1.25;
const HEALTH_CLEARANCE = 1.3;

function orbPoint(id: string, x: number, z: number, surface: PickupSpawnPoint['surface']): PickupSpawnPoint {
  const surfaceY = getDrivableSurfaceY(x, z);
  return { id, kind: 'orb', surface, position: { x, y: surfaceY + ORB_CLEARANCE, z }, surfaceY };
}

function healthPoint(id: string, x: number, z: number, surface: PickupSpawnPoint['surface']): PickupSpawnPoint {
  const surfaceY = getDrivableSurfaceY(x, z);
  return { id, kind: 'health', surface, position: { x, y: surfaceY + HEALTH_CLEARANCE, z }, surfaceY };
}

export const PICKUP_ORB_SPAWN_POINTS: PickupSpawnPoint[] = [
  // On the Main Elevated Overpass
  orbPoint('orb_overpass_w', -20, 0, 'overpass'),
  orbPoint('orb_overpass_c_n', 0, -6.2, 'overpass'),
  orbPoint('orb_overpass_c_s', 0, 6.2, 'overpass'),
  orbPoint('orb_overpass_e', 20, 0, 'overpass'),
  // On the NE Elevated Platform
  orbPoint('orb_plat_ne_w', 63, -66, 'platform'),
  orbPoint('orb_plat_ne_e', 83, -66, 'platform'),
  // Directly on inclined RAMPS
  orbPoint('orb_ramp_op_w', -44, 0, 'ramp'),
  orbPoint('orb_ramp_op_e', 44, 0, 'ramp'),
  orbPoint('orb_ramp_ne_s', 73, -43, 'ramp'),
  orbPoint('orb_ramp_jg_w', -15, 54, 'ramp'),
  orbPoint('orb_ramp_jg_e', 15, 54, 'ramp'),
  orbPoint('orb_ramp_nw', -76, -66, 'ramp'),
  orbPoint('orb_ramp_sw', -88, 63, 'ramp'),
  orbPoint('orb_ramp_e', 86, 57, 'ramp'),
  // Ground wide lanes & tactical intersections
  orbPoint('orb_gnd_01', -96, -48, 'ground'),
  orbPoint('orb_gnd_02', -50, -68, 'ground'),
  orbPoint('orb_gnd_03', -2, -32, 'ground'),
  orbPoint('orb_gnd_04', 44, -66, 'ground'),
  orbPoint('orb_gnd_05', -84, 2, 'ground'),
  orbPoint('orb_gnd_06', -40, 26, 'ground'),
  orbPoint('orb_gnd_07', 0, 32, 'ground'),
  orbPoint('orb_gnd_08', 62, 12, 'ground'),
  orbPoint('orb_gnd_09', -64, 96, 'ground'),
  orbPoint('orb_gnd_10', 48, 98, 'ground'),
];

// ---------------------------------------------------------------------------
// HEALTH PICKUP POINTS (8 strategic points across all elevation layers)
// ---------------------------------------------------------------------------
export const HEALTH_PICKUP_POINTS: PickupSpawnPoint[] = [
  healthPoint('hp_overpass_center', 0, 0, 'overpass'),
  healthPoint('hp_platform_ne_center', 73, -68, 'platform'),
  healthPoint('hp_jump_gap_north', 0, 54, 'ground'),
  healthPoint('hp_nw_depot', -80, -82, 'ground'),
  healthPoint('hp_w_alley', -86, 36, 'ground'),
  healthPoint('hp_e_lane', 92, -36, 'ground'),
  healthPoint('hp_sw_pit', -50, 96, 'ground'),
  healthPoint('hp_se_yard', 66, 62, 'ground'),
];

export const ARENA_DATA: ArenaData = {
  id: 'steel_vendetta_arena_01',
  name: 'STEEL VENDETTA — Arena 1 (Industrial Battle Yard)',
  version: '1.0.0',
  bounds: ARENA_BOUNDS,
  colliders: COLLIDERS,
  boxColliders: BOX_COLLIDERS,
  rampColliders: RAMP_COLLIDERS,
  vehicleSpawnPoints: VEHICLE_SPAWN_POINTS,
  pickupOrbSpawnPoints: PICKUP_ORB_SPAWN_POINTS,
  healthPickupPoints: HEALTH_PICKUP_POINTS,
  jumpGaps: JUMP_GAPS,
};

// ---------------------------------------------------------------------------
// WATERTIGHT WEDGE RAMP MESH BUILDER (exact match to InclinedPlaneCollider)
// ---------------------------------------------------------------------------
function createWedgeRampMesh(spec: RampSpec, name: string, scene: Scene, deckMat: StandardMaterial, sideMat: StandardMaterial): { deck: Mesh; body: Mesh } {
  // Helper builds a quad whose winding guarantees normal points toward desiredDir
  const buildQuad = (
    positions: number[],
    normals: number[],
    uvs: number[],
    indices: number[],
    p0: Vector3,
    p1: Vector3,
    p2: Vector3,
    p3: Vector3,
    uv0: [number, number],
    uv1: [number, number],
    uv2: [number, number],
    uv3: [number, number],
    desiredNormal: Vector3,
  ) => {
    const baseIdx = positions.length / 3;
    const e1 = p1.subtract(p0);
    const e2 = p2.subtract(p0);
    const n = Vector3.Cross(e1, e2).normalize();
    const flip = Vector3.Dot(n, desiredNormal) < 0;
    const finalN = flip ? n.scale(-1) : n;

    const pts = [p0, p1, p2, p3];
    const uvList = [uv0, uv1, uv2, uv3];
    for (let i = 0; i < 4; i++) {
      positions.push(pts[i].x, pts[i].y, pts[i].z);
      normals.push(finalN.x, finalN.y, finalN.z);
      uvs.push(uvList[i][0], uvList[i][1]);
    }
    if (!flip) {
      indices.push(baseIdx, baseIdx + 1, baseIdx + 2, baseIdx, baseIdx + 2, baseIdx + 3);
    } else {
      indices.push(baseIdx, baseIdx + 2, baseIdx + 1, baseIdx, baseIdx + 3, baseIdx + 2);
    }
  };

  const buildTri = (
    positions: number[],
    normals: number[],
    uvs: number[],
    indices: number[],
    p0: Vector3,
    p1: Vector3,
    p2: Vector3,
    desiredNormal: Vector3,
  ) => {
    const baseIdx = positions.length / 3;
    const e1 = p1.subtract(p0);
    const e2 = p2.subtract(p0);
    const n = Vector3.Cross(e1, e2).normalize();
    const flip = Vector3.Dot(n, desiredNormal) < 0;
    const finalN = flip ? n.scale(-1) : n;

    const pts = [p0, p1, p2];
    for (let i = 0; i < 3; i++) {
      positions.push(pts[i].x, pts[i].y, pts[i].z);
      normals.push(finalN.x, finalN.y, finalN.z);
      uvs.push(i === 1 ? 1 : 0, i === 2 ? 1 : 0);
    }
    if (!flip) {
      indices.push(baseIdx, baseIdx + 1, baseIdx + 2);
    } else {
      indices.push(baseIdx, baseIdx + 2, baseIdx + 1);
    }
  };

  // Corners: L0/L1 = low entry edge, H0/H1 = high launch edge (top), B0/B1 = high edge base (ground)
  let L0: Vector3, L1: Vector3, H0: Vector3, H1: Vector3, B0: Vector3, B1: Vector3;
  let sideN0: Vector3, sideN1: Vector3, backN: Vector3;

  if (spec.axis === 'x') {
    const xLow = spec.climbSign === 1 ? spec.minX : spec.maxX;
    const xHigh = spec.climbSign === 1 ? spec.maxX : spec.minX;
    L0 = new Vector3(xLow, spec.lowY, spec.minZ);
    L1 = new Vector3(xLow, spec.lowY, spec.maxZ);
    H0 = new Vector3(xHigh, spec.highY, spec.minZ);
    H1 = new Vector3(xHigh, spec.highY, spec.maxZ);
    B0 = new Vector3(xHigh, spec.lowY, spec.minZ);
    B1 = new Vector3(xHigh, spec.lowY, spec.maxZ);
    sideN0 = new Vector3(0, 0, -1);
    sideN1 = new Vector3(0, 0, 1);
    backN = new Vector3(spec.climbSign, 0, 0);
  } else {
    const zLow = spec.climbSign === 1 ? spec.minZ : spec.maxZ;
    const zHigh = spec.climbSign === 1 ? spec.maxZ : spec.minZ;
    L0 = new Vector3(spec.minX, spec.lowY, zLow);
    L1 = new Vector3(spec.maxX, spec.lowY, zLow);
    H0 = new Vector3(spec.minX, spec.highY, zHigh);
    H1 = new Vector3(spec.maxX, spec.highY, zHigh);
    B0 = new Vector3(spec.minX, spec.lowY, zHigh);
    B1 = new Vector3(spec.maxX, spec.lowY, zHigh);
    sideN0 = new Vector3(-1, 0, 0);
    sideN1 = new Vector3(1, 0, 0);
    backN = new Vector3(0, 0, spec.climbSign);
  }

  // Slope deck mesh (UV u=0 at low edge -> u=1 at high launch edge so chevron arrows point UP!)
  const dPos: number[] = [];
  const dNorm: number[] = [];
  const dUv: number[] = [];
  const dIdx: number[] = [];
  buildQuad(dPos, dNorm, dUv, dIdx, L0, H0, H1, L1, [0, 0], [1, 0], [1, 1], [0, 1], new Vector3(0, 1, 0));

  const deck = new Mesh(`${name}_deck`, scene);
  const deckVd = new VertexData();
  deckVd.positions = dPos;
  deckVd.normals = dNorm;
  deckVd.uvs = dUv;
  deckVd.indices = dIdx;
  deckVd.applyToMesh(deck);
  deck.material = deckMat;

  // Solid side walls + vertical back face
  const bPos: number[] = [];
  const bNorm: number[] = [];
  const bUv: number[] = [];
  const bIdx: number[] = [];
  buildTri(bPos, bNorm, bUv, bIdx, L0, B0, H0, sideN0);
  buildTri(bPos, bNorm, bUv, bIdx, L1, B1, H1, sideN1);
  buildQuad(bPos, bNorm, bUv, bIdx, B0, B1, H1, H0, [0, 0], [1, 0], [1, 1], [0, 1], backN);

  const body = new Mesh(`${name}_body`, scene);
  const bodyVd = new VertexData();
  bodyVd.positions = bPos;
  bodyVd.normals = bNorm;
  bodyVd.uvs = bUv;
  bodyVd.indices = bIdx;
  bodyVd.applyToMesh(body);
  body.material = sideMat;

  return { deck, body };
}

function mergeGroup(meshes: Mesh[], name: string, mat: StandardMaterial, shadowGen?: ShadowGenerator, receiveShadows = true, freeze = true): Mesh | null {
  if (meshes.length === 0) return null;
  const merged = Mesh.MergeMeshes(meshes, true, true, undefined, false, false);
  if (!merged) return null;
  merged.name = name;
  merged.material = mat;
  merged.receiveShadows = receiveShadows;
  if (shadowGen) {
    shadowGen.addShadowCaster(merged, false);
  }
  if (freeze) {
    merged.freezeWorldMatrix();
  }
  return merged;
}

// ---------------------------------------------------------------------------
// FLOATING MARKER TEXTURES (high visibility inspection markers)
// ---------------------------------------------------------------------------
function createHealthDiscTexture(scene: Scene): DynamicTexture {
  const size = 128;
  const tex = new DynamicTexture('tex_marker_health', { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
  ctx.fillStyle = '#e53935';
  ctx.fill();
  ctx.lineWidth = 6;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();

  // Crisp white medical cross
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(size / 2 - 12, size / 2 - 34, 24, 68);
  ctx.fillRect(size / 2 - 34, size / 2 - 12, 68, 24);

  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

function createSpawnArrowTexture(scene: Scene): DynamicTexture {
  const size = 128;
  const tex = new DynamicTexture('tex_marker_spawn', { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size / 2 - 4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(22, 163, 74, 0.34)';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#22c55e';
  ctx.stroke();

  // Bright heading arrow pointing up (+Z when laid flat)
  ctx.fillStyle = '#4ade80';
  ctx.beginPath();
  ctx.moveTo(size / 2, 18);
  ctx.lineTo(size / 2 + 26, 68);
  ctx.lineTo(size / 2 + 10, 62);
  ctx.lineTo(size / 2 + 10, 102);
  ctx.lineTo(size / 2 - 10, 102);
  ctx.lineTo(size / 2 - 10, 62);
  ctx.lineTo(size / 2 - 26, 68);
  ctx.closePath();
  ctx.fill();

  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

// ---------------------------------------------------------------------------
// MAIN EXPORTED BUILDER: buildArena(scene)
// ---------------------------------------------------------------------------
export function buildArena(scene: Scene): ArenaSceneHandle {
  const mats = createArenaMaterials(scene);
  const arenaRoot = new TransformNode('arena_root', scene);
  const staticRoot = new TransformNode('arena_static', scene);
  staticRoot.parent = arenaRoot;
  const bgRoot = new TransformNode('arena_background', scene);
  bgRoot.parent = arenaRoot;
  const markerRoot = new TransformNode('arena_markers', scene);
  markerRoot.parent = arenaRoot;

  // Vivid daylight sky & crisp atmospheric depth (no bloom, no post-processing)
  scene.clearColor = new Color4(0.32, 0.58, 0.86, 1.0);
  scene.fogMode = Scene.FOGMODE_EXP2;
  scene.fogDensity = 0.00145;
  scene.fogColor = new Color3(0.84, 0.72, 0.56);
  scene.ambientColor = new Color3(0.35, 0.33, 0.3);

  // Strong directional sunlight for crisp contrast & saturated industrial colors
  const sunLight = new DirectionalLight('sun_light', new Vector3(-0.55, -0.78, -0.45).normalize(), scene);
  sunLight.position = new Vector3(110, 145, 90);
  sunLight.intensity = 2.15;
  sunLight.diffuse = new Color3(1.0, 0.94, 0.84);
  sunLight.specular = new Color3(1.0, 0.92, 0.8);
  sunLight.orthoLeft = -125;
  sunLight.orthoRight = 125;
  sunLight.orthoTop = 125;
  sunLight.orthoBottom = -125;
  sunLight.shadowMinZ = 20;
  sunLight.shadowMaxZ = 340;

  // Cool sky fill + warm dusty ground bounce
  const hemiLight = new HemisphericLight('hemi_light', new Vector3(0, 1, 0), scene);
  hemiLight.intensity = 0.72;
  hemiLight.diffuse = new Color3(0.68, 0.82, 0.98);
  hemiLight.groundColor = new Color3(0.46, 0.32, 0.18);
  hemiLight.specular = new Color3(0.15, 0.15, 0.15);

  // Single low-resolution shadow map (512x512) for grounded depth with great mobile FPS
  const shadowGen = new ShadowGenerator(512, sunLight);
  shadowGen.useBlurExponentialShadowMap = false;
  shadowGen.usePercentageCloserFiltering = false;
  shadowGen.bias = 0.0015;
  shadowGen.normalBias = 0.03;

  // -------------------------------------------------------------------------
  // 1. SKY DOME & GROUND PLANES
  // -------------------------------------------------------------------------
  const skyDome = CreateSphere('sky_dome', { segments: 24, diameter: 1100, sideOrientation: Mesh.BACKSIDE }, scene);
  skyDome.material = mats.skyDome;
  skyDome.isPickable = false;
  skyDome.infiniteDistance = true;
  skyDome.parent = bgRoot;

  const arenaGround = CreateGround('arena_ground', { width: ARENA_BOUNDS.width + 8, height: ARENA_BOUNDS.depth + 8, subdivisions: 2 }, scene);
  arenaGround.material = mats.ground;
  arenaGround.receiveShadows = true;
  arenaGround.freezeWorldMatrix();
  arenaGround.parent = staticRoot;

  const outerGround = CreateGround('outer_ground', { width: 1000, height: 1000, subdivisions: 1 }, scene);
  outerGround.position.y = -0.08;
  outerGround.material = mats.outerGround;
  outerGround.receiveShadows = false;
  outerGround.freezeWorldMatrix();
  outerGround.parent = bgRoot;

  // Subtle painted arena yard lane markings & Jump Gap hazard pit slab
  const jumpPit = CreateGround('jump_gap_hazard_pit', { width: 14, height: 14, subdivisions: 1 }, scene);
  jumpPit.position.set(0, 0.03, 54);
  jumpPit.material = mats.hazardPit;
  jumpPit.receiveShadows = true;
  jumpPit.freezeWorldMatrix();
  jumpPit.parent = staticRoot;

  // Ground contact shadow strips under overpass & NE platform for bold visual grounding
  const shadowMeshes: Mesh[] = [];
  const opShadow = CreateGround('overpass_shadow_strip', { width: 64, height: 22 }, scene);
  opShadow.position.set(0, 0.02, 0);
  shadowMeshes.push(opShadow);
  const neShadow = CreateGround('platform_ne_shadow_strip', { width: 34, height: 24 }, scene);
  neShadow.position.set(73, 0.02, -66);
  shadowMeshes.push(neShadow);
  const mergedShadowStrips = mergeGroup(shadowMeshes, 'merged_shadow_strips', mats.shadowTint, undefined, false, true);
  if (mergedShadowStrips) mergedShadowStrips.parent = staticRoot;

  // Subtle lane dashes on main ground leading into overpass & jump gap
  const laneMarkMeshes: Mesh[] = [];
  const addStripe = (x: number, z: number, w: number, d: number) => {
    const s = CreateBox('stripe', { width: w, height: 0.03, depth: d }, scene);
    s.position.set(x, 0.015, z);
    laneMarkMeshes.push(s);
  };
  for (let x = -84; x <= -64; x += 10) addStripe(x, 0, 5.2, 0.45);
  for (let x = 64; x <= 84; x += 10) addStripe(x, 0, 5.2, 0.45);
  for (let x = -48; x <= -32; x += 8) addStripe(x, 54, 4.4, 0.55);
  for (let x = 32; x <= 48; x += 8) addStripe(x, 54, 4.4, 0.55);
  for (let z = -42; z <= -18; z += 8) addStripe(0, z, 0.45, 4.2);
  for (let z = 18; z <= 38; z += 8) addStripe(0, z, 0.45, 4.2);
  const mergedStripes = mergeGroup(laneMarkMeshes, 'merged_lane_stripes', mats.hazardYellow, undefined, true, true);
  if (mergedStripes) mergedStripes.parent = staticRoot;

  // -------------------------------------------------------------------------
  // 2. MERGED SHIPPING CONTAINERS (1 draw call per color!)
  // -------------------------------------------------------------------------
  const contBuckets: Record<ContainerTone, Mesh[]> = {
    red: [],
    blue: [],
    yellow: [],
    teal: [],
    slate: [],
  };
  for (const c of CONTAINER_SPECS) {
    const sx = c.orientedAlongZ ? c.width : c.length;
    const sz = c.orientedAlongZ ? c.length : c.width;
    const box = CreateBox(c.id, { width: sx, height: c.height, depth: sz }, scene);
    box.position.set(c.x, c.yBase + c.height * 0.5, c.z);
    contBuckets[c.tone].push(box);
  }
  const contMatMap: Record<ContainerTone, StandardMaterial> = {
    red: mats.containerRed,
    blue: mats.containerBlue,
    yellow: mats.containerYellow,
    teal: mats.containerTeal,
    slate: mats.containerSlate,
  };
  for (const tone of Object.keys(contBuckets) as ContainerTone[]) {
    const m = mergeGroup(contBuckets[tone], `merged_containers_${tone}`, contMatMap[tone], shadowGen, true, true);
    if (m) m.parent = staticRoot;
  }

  // -------------------------------------------------------------------------
  // 3. CONCRETE BARRIERS (merged)
  // -------------------------------------------------------------------------
  const barrierMeshes: Mesh[] = [];
  for (const b of BARRIER_SPECS) {
    const sx = b.orientedAlongZ ? BARRIER_W : b.length;
    const sz = b.orientedAlongZ ? b.length : BARRIER_W;
    const m = CreateBox(b.id, { width: sx, height: BARRIER_H, depth: sz }, scene);
    m.position.set(b.x, BARRIER_H * 0.5, b.z);
    barrierMeshes.push(m);
  }
  const mergedBarriers = mergeGroup(barrierMeshes, 'merged_barriers', mats.barrier, shadowGen, true, true);
  if (mergedBarriers) mergedBarriers.parent = staticRoot;

  // -------------------------------------------------------------------------
  // 4. ELEVATED OVERPASS, NE PLATFORM, PIERS & STEEL GIRDERS
  // -------------------------------------------------------------------------
  const deckMeshes: Mesh[] = [];
  const girderMeshes: Mesh[] = [];
  const pierMeshes: Mesh[] = [];
  const yellowTrimMeshes: Mesh[] = [];

  for (const d of DECK_SPECS) {
    const sx = d.maxX - d.minX;
    const sz = d.maxZ - d.minZ;
    const deck = CreateBox(d.id, { width: sx, height: d.thickness, depth: sz }, scene);
    deck.position.set((d.minX + d.maxX) * 0.5, d.topY - d.thickness * 0.5, (d.minZ + d.maxZ) * 0.5);
    deckMeshes.push(deck);

    // Bold orange-steel support edge girders beneath deck
    const g1 = CreateBox(`${d.id}_girder_n`, { width: sx + 0.4, height: 0.65, depth: 0.55 }, scene);
    g1.position.set((d.minX + d.maxX) * 0.5, d.topY - d.thickness - 0.15, d.minZ + 0.35);
    girderMeshes.push(g1);

    const g2 = CreateBox(`${d.id}_girder_s`, { width: sx + 0.4, height: 0.65, depth: 0.55 }, scene);
    g2.position.set((d.minX + d.maxX) * 0.5, d.topY - d.thickness - 0.15, d.maxZ - 0.35);
    girderMeshes.push(g2);
  }

  // Overpass outer low guide curbs (leaves center 32m completely open for drop-offs!)
  const addCurb = (x: number, y: number, z: number, w: number, h: number, d: number) => {
    const c = CreateBox('curb', { width: w, height: h, depth: d }, scene);
    c.position.set(x, y + h * 0.5, z);
    yellowTrimMeshes.push(c);
  };
  addCurb(-24, OVERPASS_TOP_Y, -10.7, 16, 0.32, 0.45);
  addCurb(24, OVERPASS_TOP_Y, -10.7, 16, 0.32, 0.45);
  addCurb(-24, OVERPASS_TOP_Y, 10.7, 16, 0.32, 0.45);
  addCurb(24, OVERPASS_TOP_Y, 10.7, 16, 0.32, 0.45);

  // Subtle low yellow launch lip along ramp edges so silhouette pops from afar
  for (const r of RAMP_SPECS) {
    if (r.axis === 'x') {
      const len = r.maxX - r.minX;
      const xLip = r.climbSign === 1 ? r.maxX - 0.25 : r.minX + 0.25;
      addCurb(xLip, r.highY - 0.12, (r.minZ + r.maxZ) * 0.5, 0.5, 0.16, r.maxZ - r.minZ + 0.2);
      // Low diagonal base cap
      const cap = CreateBox('ramp_cap', { width: 0.35, height: 0.14, depth: r.maxZ - r.minZ }, scene);
      cap.position.set(r.climbSign === 1 ? r.minX : r.maxX, 0.05, (r.minZ + r.maxZ) * 0.5);
      yellowTrimMeshes.push(cap);
      void len;
    } else {
      const zLip = r.climbSign === 1 ? r.maxZ - 0.25 : r.minZ + 0.25;
      addCurb((r.minX + r.maxX) * 0.5, r.highY - 0.12, zLip, r.maxX - r.minX + 0.2, 0.16, 0.5);
    }
  }

  for (const p of PIER_BOXES) {
    const pier = CreateBox(p.id, { width: p.sizeX, height: p.height, depth: p.sizeZ }, scene);
    pier.position.set(p.x, p.height * 0.5, p.z);
    pierMeshes.push(pier);

    // Yellow hazard bumper collar at base of every bridge pier
    const collar = CreateBox(`${p.id}_collar`, { width: p.sizeX + 0.22, height: 0.9, depth: p.sizeZ + 0.22 }, scene);
    collar.position.set(p.x, 0.45, p.z);
    yellowTrimMeshes.push(collar);
  }

  const mergedDecks = mergeGroup(deckMeshes, 'merged_overpass_decks', mats.overpassDeck, shadowGen, true, true);
  if (mergedDecks) mergedDecks.parent = staticRoot;
  const mergedGirders = mergeGroup(girderMeshes, 'merged_girders', mats.overpassGirder, shadowGen, true, true);
  if (mergedGirders) mergedGirders.parent = staticRoot;
  const mergedPiers = mergeGroup(pierMeshes, 'merged_piers', mats.concrete, shadowGen, true, true);
  if (mergedPiers) mergedPiers.parent = staticRoot;
  const mergedTrim = mergeGroup(yellowTrimMeshes, 'merged_hazard_trim', mats.hazardYellow, undefined, true, true);
  if (mergedTrim) mergedTrim.parent = staticRoot;

  // -------------------------------------------------------------------------
  // 5. MERGED DRIVABLE WEDGE RAMPS
  // -------------------------------------------------------------------------
  const rampDecks: Mesh[] = [];
  const rampBodies: Mesh[] = [];
  for (const spec of RAMP_SPECS) {
    const { deck, body } = createWedgeRampMesh(spec, spec.id, scene, mats.rampDeck, mats.rampSide);
    rampDecks.push(deck);
    rampBodies.push(body);
  }
  const mergedRampDecks = mergeGroup(rampDecks, 'merged_ramp_decks', mats.rampDeck, undefined, true, true);
  if (mergedRampDecks) mergedRampDecks.parent = staticRoot;
  const mergedRampBodies = mergeGroup(rampBodies, 'merged_ramp_bodies', mats.rampSide, shadowGen, true, true);
  if (mergedRampBodies) mergedRampBodies.parent = staticRoot;

  // -------------------------------------------------------------------------
  // 6. PERIMETER WALLS, CHAINLINK FENCE, CORNER TOWERS & LIGHT MASTS
  // -------------------------------------------------------------------------
  const wallLowerMeshes: Mesh[] = [];
  const fenceMeshes: Mesh[] = [];
  const towerSteelMeshes: Mesh[] = [];
  const towerYellowMeshes: Mesh[] = [];

  const solidWallH = 5.4;
  const fenceH = WALL_HEIGHT - solidWallH;
  const segLen = 29.5;
  const perimCount = Math.round((HALF_ARENA * 2) / segLen);

  for (let i = 0; i < perimCount; i++) {
    const offset = -HALF_ARENA + (i + 0.5) * ((HALF_ARENA * 2) / perimCount);
    const panelLen = (HALF_ARENA * 2) / perimCount;

    // North & South
    for (const sgn of [-1, 1]) {
      const w = CreateBox(`pw_ns_${sgn}_${i}`, { width: panelLen, height: solidWallH, depth: WALL_THICKNESS }, scene);
      w.position.set(offset, solidWallH * 0.5, sgn * (HALF_ARENA + WALL_THICKNESS * 0.5));
      wallLowerMeshes.push(w);

      const f = CreatePlane(`fn_ns_${sgn}_${i}`, { width: panelLen, height: fenceH }, scene);
      f.position.set(offset, solidWallH + fenceH * 0.5, sgn * (HALF_ARENA + 0.25));
      fenceMeshes.push(f);

      // Steel fence post
      const post = CreateBox(`post_ns_${sgn}_${i}`, { width: 0.45, height: WALL_HEIGHT + 0.4, depth: 0.45 }, scene);
      post.position.set(offset - panelLen * 0.5, (WALL_HEIGHT + 0.4) * 0.5, sgn * (HALF_ARENA + 0.3));
      towerSteelMeshes.push(post);
    }

    // West & East
    for (const sgn of [-1, 1]) {
      const w = CreateBox(`pw_we_${sgn}_${i}`, { width: WALL_THICKNESS, height: solidWallH, depth: panelLen }, scene);
      w.position.set(sgn * (HALF_ARENA + WALL_THICKNESS * 0.5), solidWallH * 0.5, offset);
      wallLowerMeshes.push(w);

      const f = CreatePlane(`fn_we_${sgn}_${i}`, { width: panelLen, height: fenceH }, scene);
      f.rotation.y = Math.PI * 0.5;
      f.position.set(sgn * (HALF_ARENA + 0.25), solidWallH + fenceH * 0.5, offset);
      fenceMeshes.push(f);

      const post = CreateBox(`post_we_${sgn}_${i}`, { width: 0.45, height: WALL_HEIGHT + 0.4, depth: 0.45 }, scene);
      post.position.set(sgn * (HALF_ARENA + 0.3), (WALL_HEIGHT + 0.4) * 0.5, offset - panelLen * 0.5);
      towerSteelMeshes.push(post);
    }
  }

  // 4 Industrial corner watch towers + 8 stadium floodlight masts outside perimeter
  const corners = [
    [-HALF_ARENA - 6, -HALF_ARENA - 6],
    [HALF_ARENA + 6, -HALF_ARENA - 6],
    [-HALF_ARENA - 6, HALF_ARENA + 6],
    [HALF_ARENA + 6, HALF_ARENA + 6],
  ];
  for (const [cx, cz] of corners) {
    const base = CreateBox('tower_base', { width: 7.5, height: 12, depth: 7.5 }, scene);
    base.position.set(cx, 6, cz);
    towerSteelMeshes.push(base);

    const cab = CreateBox('tower_cab', { width: 8.8, height: 3.4, depth: 8.8 }, scene);
    cab.position.set(cx, 13.7, cz);
    towerYellowMeshes.push(cab);

    const roof = CreateBox('tower_roof', { width: 9.6, height: 0.9, depth: 9.6 }, scene);
    roof.position.set(cx, 15.85, cz);
    towerSteelMeshes.push(roof);
  }

  const mastCoords = [
    [-65, -HALF_ARENA - 7],
    [65, -HALF_ARENA - 7],
    [-65, HALF_ARENA + 7],
    [65, HALF_ARENA + 7],
    [-HALF_ARENA - 7, -60],
    [-HALF_ARENA - 7, 60],
    [HALF_ARENA + 7, -60],
    [HALF_ARENA + 7, 60],
  ];
  for (const [mx, mz] of mastCoords) {
    const pole = CreateCylinder('mast_pole', { height: 22, diameterTop: 0.55, diameterBottom: 0.95, tessellation: 8 }, scene);
    pole.position.set(mx, 11, mz);
    towerSteelMeshes.push(pole);

    const head = CreateBox('mast_head', { width: 5.5, height: 1.5, depth: 1.2 }, scene);
    head.position.set(mx, 22.3, mz);
    if (Math.abs(mx) > Math.abs(mz)) {
      head.rotation.y = Math.PI * 0.5;
    }
    towerYellowMeshes.push(head);
  }

  const mergedWalls = mergeGroup(wallLowerMeshes, 'merged_perimeter_walls', mats.perimeterWall, shadowGen, true, true);
  if (mergedWalls) mergedWalls.parent = staticRoot;
  const mergedFence = mergeGroup(fenceMeshes, 'merged_perimeter_fence', mats.fencePanel, undefined, false, true);
  if (mergedFence) mergedFence.parent = staticRoot;
  const mergedTowerSteel = mergeGroup(towerSteelMeshes, 'merged_tower_steel', mats.steelDark, shadowGen, true, true);
  if (mergedTowerSteel) mergedTowerSteel.parent = bgRoot;
  const mergedTowerYellow = mergeGroup(towerYellowMeshes, 'merged_tower_yellow', mats.hazardYellow, undefined, true, true);
  if (mergedTowerYellow) mergedTowerYellow.parent = bgRoot;

  // -------------------------------------------------------------------------
  // 7. THIN-INSTANCED REPEATED PROPS (crates & 55-gallon barrels)
  // -------------------------------------------------------------------------
  const woodCrateMatrices: number[] = [];
  const steelCrateMatrices: number[] = [];
  for (const cluster of CRATE_CLUSTERS) {
    for (const cr of cluster.crates) {
      const m = Matrix.Compose(
        new Vector3(cr.size, cr.size, cr.size),
        Quaternion.RotationYawPitchRoll(cr.rotY, 0, 0),
        new Vector3(cr.x, cr.yBase + cr.size * 0.5, cr.z),
      );
      const target = cr.metal ? steelCrateMatrices : woodCrateMatrices;
      target.push(...m.toArray());
    }
  }
  if (woodCrateMatrices.length > 0) {
    const protoWood = CreateBox('crates_wood_instanced', { size: 1 }, scene);
    protoWood.material = mats.crateWood;
    protoWood.receiveShadows = true;
    protoWood.thinInstanceSetBuffer('matrix', new Float32Array(woodCrateMatrices), 16, true);
    protoWood.freezeWorldMatrix();
    shadowGen.addShadowCaster(protoWood, false);
    protoWood.parent = staticRoot;
  }
  if (steelCrateMatrices.length > 0) {
    const protoSteel = CreateBox('crates_steel_instanced', { size: 1 }, scene);
    protoSteel.material = mats.crateSteel;
    protoSteel.receiveShadows = true;
    protoSteel.thinInstanceSetBuffer('matrix', new Float32Array(steelCrateMatrices), 16, true);
    protoSteel.freezeWorldMatrix();
    shadowGen.addShadowCaster(protoSteel, false);
    protoSteel.parent = staticRoot;
  }

  const barrelBuckets: Record<'red' | 'yellow' | 'blue', number[]> = {
    red: [],
    yellow: [],
    blue: [],
  };
  for (const cluster of BARREL_CLUSTERS) {
    for (const bl of cluster.barrels) {
      const m = Matrix.Translation(bl.x, 0.54, bl.z);
      barrelBuckets[bl.tone].push(...m.toArray());
    }
  }
  const barrelMatMap = {
    red: mats.barrelRed,
    yellow: mats.barrelYellow,
    blue: mats.barrelBlue,
  };
  for (const tone of ['red', 'yellow', 'blue'] as const) {
    const arr = barrelBuckets[tone];
    if (arr.length === 0) continue;
    const proto = CreateCylinder(`barrels_${tone}_instanced`, { height: 1.08, diameter: 0.72, tessellation: 10 }, scene);
    proto.material = barrelMatMap[tone];
    proto.receiveShadows = true;
    proto.thinInstanceSetBuffer('matrix', new Float32Array(arr), 16, true);
    proto.freezeWorldMatrix();
    shadowGen.addShadowCaster(proto, false);
    proto.parent = staticRoot;
  }

  // -------------------------------------------------------------------------
  // 8. DISTANT INDUSTRIAL SKYLINE (silos, smokestacks, warehouses, cranes)
  // -------------------------------------------------------------------------
  const siloMetalMeshes: Mesh[] = [];
  const siloBandMeshes: Mesh[] = [];
  const bgWarehouseMeshes: Mesh[] = [];
  const craneYellowMeshes: Mesh[] = [];

  const addSilo = (x: number, z: number, radius: number, height: number) => {
    const body = CreateCylinder('silo', { height, diameter: radius * 2, tessellation: 14 }, scene);
    body.position.set(x, height * 0.5, z);
    siloMetalMeshes.push(body);

    const band = CreateCylinder('silo_band', { height: height * 0.14, diameter: radius * 2 + 0.4, tessellation: 14 }, scene);
    band.position.set(x, height * 0.74, z);
    siloBandMeshes.push(band);

    const dome = CreateSphere('silo_dome', { diameter: radius * 2, segments: 10 }, scene);
    dome.scaling.y = 0.35;
    dome.position.set(x, height, z);
    siloMetalMeshes.push(dome);
  };

  // North Refinery Silo Farm
  addSilo(-95, -168, 12, 34);
  addSilo(-65, -172, 11, 40);
  addSilo(-38, -168, 13, 30);
  addSilo(15, -176, 15, 42);
  addSilo(48, -170, 12, 34);

  // Smokestacks with aviation warning bands
  const stacks = [
    { x: -15, z: -202, r: 3.8, h: 78 },
    { x: 0, z: -208, r: 3.5, h: 70 },
    { x: 175, z: -120, r: 4.0, h: 82 },
    { x: -176, z: 72, r: 3.6, h: 68 },
  ];
  for (const st of stacks) {
    const col = CreateCylinder('stack', { height: st.h, diameterTop: st.r * 1.35, diameterBottom: st.r * 2.2, tessellation: 12 }, scene);
    col.position.set(st.x, st.h * 0.5, st.z);
    siloMetalMeshes.push(col);

    for (const frac of [0.72, 0.88]) {
      const band = CreateCylinder('stack_band', { height: 5.5, diameter: st.r * (2.1 - frac * 0.65), tessellation: 12 }, scene);
      band.position.set(st.x, st.h * frac, st.z);
      siloBandMeshes.push(band);
    }
  }

  // East & West Massive Industrial Warehouses
  const warehouses = [
    { x: 176, z: -22, w: 42, h: 22, d: 86 },
    { x: 174, z: 78, w: 36, h: 18, d: 62 },
    { x: -178, z: -36, w: 38, h: 20, d: 78 },
    { x: -168, z: -140, w: 54, h: 24, d: 40 },
    { x: 10, z: 178, w: 88, h: 19, d: 38 },
    { x: -96, z: 172, w: 52, h: 16, d: 34 },
    { x: 102, z: 168, w: 46, h: 18, d: 36 },
  ];
  for (const wh of warehouses) {
    const b = CreateBox('warehouse', { width: wh.w, height: wh.h, depth: wh.d }, scene);
    b.position.set(wh.x, wh.h * 0.5, wh.z);
    bgWarehouseMeshes.push(b);

    const stripe = CreateBox('warehouse_band', { width: wh.w + 0.5, height: 2.2, depth: wh.d + 0.5 }, scene);
    stripe.position.set(wh.x, wh.h * 0.78, wh.z);
    siloBandMeshes.push(stripe);
  }

  // Towering Yellow Gantry Cranes (unmistakable industrial silhouette!)
  const cranes = [
    { x: 148, z: -154, rotY: 0.45 },
    { x: -152, z: 146, rotY: -0.6 },
  ];
  for (const cr of cranes) {
    const root = new TransformNode('crane_tmp', scene);
    root.position.set(cr.x, 0, cr.z);
    root.rotation.y = cr.rotY;

    const legL = CreateBox('crane_leg_l', { width: 3.5, height: 48, depth: 3.5 }, scene);
    legL.position.set(-10, 24, 0);
    legL.parent = root;
    const legR = CreateBox('crane_leg_r', { width: 3.5, height: 48, depth: 3.5 }, scene);
    legR.position.set(10, 24, 0);
    legR.parent = root;
    const boom = CreateBox('crane_boom', { width: 58, height: 3.8, depth: 4.2 }, scene);
    boom.position.set(12, 48, 0);
    boom.parent = root;

    for (const part of [legL, legR, boom]) {
      part.computeWorldMatrix(true);
      part.parent = null;
      craneYellowMeshes.push(part);
    }
    root.dispose();
  }

  const mSilo = mergeGroup(siloMetalMeshes, 'bg_silos', mats.siloMetal, undefined, false, true);
  if (mSilo) mSilo.parent = bgRoot;
  const mBand = mergeGroup(siloBandMeshes, 'bg_silo_bands', mats.siloBand, undefined, false, true);
  if (mBand) mBand.parent = bgRoot;
  const mWare = mergeGroup(bgWarehouseMeshes, 'bg_warehouses', mats.containerSlate, undefined, false, true);
  if (mWare) mWare.parent = bgRoot;
  const mCrane = mergeGroup(craneYellowMeshes, 'bg_cranes', mats.hazardYellow, undefined, false, true);
  if (mCrane) mCrane.parent = bgRoot;

  // -------------------------------------------------------------------------
  // 9. TOGGLEABLE FLOATING MARKERS (spawns, orbs, health pickups)
  // -------------------------------------------------------------------------
  const healthTex = createHealthDiscTexture(scene);
  const spawnTex = createSpawnArrowTexture(scene);

  const matSpawnRing = new StandardMaterial('mat_marker_spawn', scene);
  matSpawnRing.emissiveTexture = spawnTex;
  matSpawnRing.diffuseTexture = spawnTex;
  matSpawnRing.diffuseTexture.hasAlpha = true;
  matSpawnRing.useAlphaFromDiffuseTexture = true;
  matSpawnRing.disableLighting = true;
  matSpawnRing.backFaceCulling = false;

  const matOrbDisc = new StandardMaterial('mat_marker_orb', scene);
  matOrbDisc.emissiveColor = new Color3(0.08, 0.85, 1.0);
  matOrbDisc.diffuseColor = new Color3(0.08, 0.85, 1.0);
  matOrbDisc.alpha = 0.88;
  matOrbDisc.disableLighting = true;
  matOrbDisc.backFaceCulling = false;

  const matOrbRing = new StandardMaterial('mat_marker_orb_ring', scene);
  matOrbRing.emissiveColor = new Color3(0.0, 0.58, 1.0);
  matOrbRing.disableLighting = true;

  const matHealthDisc = new StandardMaterial('mat_marker_health', scene);
  matHealthDisc.emissiveTexture = healthTex;
  matHealthDisc.diffuseTexture = healthTex;
  matHealthDisc.diffuseTexture.hasAlpha = true;
  matHealthDisc.useAlphaFromDiffuseTexture = true;
  matHealthDisc.disableLighting = true;
  matHealthDisc.backFaceCulling = false;

  const matHealthRing = new StandardMaterial('mat_marker_health_ring', scene);
  matHealthRing.emissiveColor = new Color3(1.0, 0.25, 0.22);
  matHealthRing.disableLighting = true;

  const animatedMarkers: Array<{ node: TransformNode; baseY: number; phase: number; spin: number }> = [];

  const matSpawnRingTorus = new StandardMaterial('mat_marker_spawn_torus', scene);
  matSpawnRingTorus.emissiveColor = new Color3(0.14, 0.88, 0.36);
  matSpawnRingTorus.disableLighting = true;

  // Vehicle Spawn Markers (emerald-green directional discs)
  for (let i = 0; i < VEHICLE_SPAWN_POINTS.length; i++) {
    const sp = VEHICLE_SPAWN_POINTS[i];
    const node = new TransformNode(`marker_${sp.id}`, scene);
    node.position.set(sp.position.x, sp.position.y + 0.12, sp.position.z);
    node.parent = markerRoot;

    const disc = CreatePlane(`disc_${sp.id}`, { size: 4.8 }, scene);
    disc.rotation.x = Math.PI * 0.5;
    disc.rotation.y = sp.headingRad;
    disc.material = matSpawnRing;
    disc.isPickable = false;
    disc.parent = node;

    const ring = CreateTorus(`ring_${sp.id}`, { diameter: 5.0, thickness: 0.2, tessellation: 24 }, scene);
    ring.material = matSpawnRingTorus;
    ring.isPickable = false;
    ring.parent = node;

    animatedMarkers.push({ node, baseY: sp.position.y + 0.16, phase: i * 0.5, spin: 0 });
  }

  // Pickup Orb Spawn Markers (bright electric cyan floating discs + rings)
  for (let i = 0; i < PICKUP_ORB_SPAWN_POINTS.length; i++) {
    const op = PICKUP_ORB_SPAWN_POINTS[i];
    const node = new TransformNode(`marker_${op.id}`, scene);
    node.position.set(op.position.x, op.position.y, op.position.z);
    node.parent = markerRoot;

    const disc = CreateDisc(`disc_${op.id}`, { radius: 0.85, tessellation: 18 }, scene);
    disc.rotation.x = Math.PI * 0.5;
    disc.material = matOrbDisc;
    disc.isPickable = false;
    disc.parent = node;

    const ring = CreateTorus(`ring_${op.id}`, { diameter: 2.3, thickness: 0.18, tessellation: 20 }, scene);
    ring.material = matOrbRing;
    ring.isPickable = false;
    ring.parent = node;

    // Grounded vertical indicator stem down to exact surfaceY
    const stemH = op.position.y - op.surfaceY;
    const stem = CreateCylinder(`stem_${op.id}`, { height: stemH, diameter: 0.08, tessellation: 6 }, scene);
    stem.position.y = -stemH * 0.5;
    stem.material = matOrbRing;
    stem.isPickable = false;
    stem.parent = node;

    animatedMarkers.push({ node, baseY: op.position.y, phase: i * 0.42, spin: 1.4 });
  }

  // Health Pickup Markers (bright red/white medical cross floating discs + rings)
  for (let i = 0; i < HEALTH_PICKUP_POINTS.length; i++) {
    const hp = HEALTH_PICKUP_POINTS[i];
    const node = new TransformNode(`marker_${hp.id}`, scene);
    node.position.set(hp.position.x, hp.position.y, hp.position.z);
    node.parent = markerRoot;

    const disc = CreateDisc(`disc_${hp.id}`, { radius: 1.05, tessellation: 20 }, scene);
    disc.rotation.x = Math.PI * 0.5;
    disc.material = matHealthDisc;
    disc.isPickable = false;
    disc.parent = node;

    const ring = CreateTorus(`ring_${hp.id}`, { diameter: 2.75, thickness: 0.22, tessellation: 24 }, scene);
    ring.material = matHealthRing;
    ring.isPickable = false;
    ring.parent = node;

    const stemH = hp.position.y - hp.surfaceY;
    const stem = CreateCylinder(`stem_${hp.id}`, { height: stemH, diameter: 0.1, tessellation: 6 }, scene);
    stem.position.y = -stemH * 0.5;
    stem.material = matHealthRing;
    stem.isPickable = false;
    stem.parent = node;

    animatedMarkers.push({ node, baseY: hp.position.y, phase: i * 0.78, spin: 0.9 });
  }

  let markersVisible = true;
  const setMarkersVisible = (visible: boolean) => {
    markersVisible = visible;
    markerRoot.setEnabled(visible);
  };

  const updateMarkers = (elapsedSec: number) => {
    if (!markersVisible) return;
    for (const m of animatedMarkers) {
      m.node.position.y = m.baseY + Math.sin(elapsedSec * 2.4 + m.phase) * (m.spin > 0 ? 0.22 : 0.06);
      if (m.spin > 0) {
        m.node.rotation.y = elapsedSec * m.spin + m.phase;
      }
    }
  };

  // Freeze static materials to shave per-frame CPU overhead
  for (const mat of mats.allMaterials) {
    mat.freeze();
  }

  const dispose = () => {
    shadowGen.dispose();
    arenaRoot.dispose(false, false);
    for (const t of mats.allTextures) t.dispose();
    for (const m of mats.allMaterials) m.dispose();
    healthTex.dispose();
    spawnTex.dispose();
    matSpawnRing.dispose();
    matSpawnRingTorus.dispose();
    matOrbDisc.dispose();
    matOrbRing.dispose();
    matHealthDisc.dispose();
    matHealthRing.dispose();
  };

  return {
    data: ARENA_DATA,
    setMarkersVisible,
    getMarkersVisible: () => markersVisible,
    updateMarkers,
    dispose,
  };
}
