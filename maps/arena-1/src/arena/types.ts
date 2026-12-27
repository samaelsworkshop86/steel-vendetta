export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface ArenaBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorY: number;
  ceilingY: number;
  width: number;
  depth: number;
}

export type BoxColliderCategory =
  | 'perimeter_wall'
  | 'container'
  | 'barrier'
  | 'crate'
  | 'barrel_cluster'
  | 'overpass_deck'
  | 'platform_deck'
  | 'pier'
  | 'bollard';

export interface BoxCollider {
  type: 'box';
  id: string;
  label: string;
  category: BoxColliderCategory;
  center: Vec3;
  size: Vec3;
  /** Yaw rotation in radians (0 for axis-aligned boxes). */
  rotationY: number;
  /** World-space AABB minimum corner (exact when rotationY === 0). */
  min: Vec3;
  /** World-space AABB maximum corner (exact when rotationY === 0). */
  max: Vec3;
  /** True when the top face of this box is intended to be driven on (e.g. overpass/platform deck). */
  drivableSurface: boolean;
}

export type RampAxis = 'x' | 'z';

export interface InclinedPlaneCollider {
  type: 'inclined_plane';
  id: string;
  label: string;
  /** Horizontal axis along which the ramp rises. */
  axis: RampAxis;
  /** +1 if height increases toward +axis, -1 if height increases toward -axis. */
  climbSign: 1 | -1;
  /** Horizontal AABB footprint of the ramp surface. */
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /** Elevation at the entry edge (bottom of the wedge). */
  lowY: number;
  /** Elevation at the launch/deck edge (top of the wedge). */
  highY: number;
  /** Outward unit surface normal pointing up and back down the slope. */
  normal: Vec3;
  /** Unit climb vector pointing along the inclined surface from low to high. */
  climbDirection: Vec3;
  /** Slope angle in radians. */
  slopeAngleRad: number;
  /** True if this ramp connects cleanly to an elevated deck surface. */
  connectsToDeck: boolean;
}

export type ArenaCollider = BoxCollider | InclinedPlaneCollider;

export interface VehicleSpawnPoint {
  id: string;
  position: Vec3;
  /** Heading yaw angle in radians (0 = +Z, PI/2 = +X, PI = -Z, -PI/2 = -X). */
  headingRad: number;
  zone: string;
}

export type PickupSurface = 'ground' | 'ramp' | 'overpass' | 'platform';

export interface PickupSpawnPoint {
  id: string;
  kind: 'orb' | 'health';
  surface: PickupSurface;
  /** Floating spawn position (surfaceY + clearance). */
  position: Vec3;
  /** Exact drivable surface Y directly underneath this spawn point. */
  surfaceY: number;
}

export interface JumpGapInfo {
  id: string;
  label: string;
  center: Vec3;
  gapWidth: number;
  axis: RampAxis;
  rampIds: [string, string];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ArenaData {
  id: string;
  name: string;
  version: string;
  bounds: ArenaBounds;
  colliders: ArenaCollider[];
  boxColliders: BoxCollider[];
  rampColliders: InclinedPlaneCollider[];
  vehicleSpawnPoints: VehicleSpawnPoint[];
  pickupOrbSpawnPoints: PickupSpawnPoint[];
  healthPickupPoints: PickupSpawnPoint[];
  jumpGaps: JumpGapInfo[];
}

export interface ArenaSceneHandle {
  data: ArenaData;
  setMarkersVisible: (visible: boolean) => void;
  getMarkersVisible: () => boolean;
  updateMarkers: (elapsedSec: number) => void;
  dispose: () => void;
}
