import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';

export type GamePhase = 'drive' | 'showcase';

export type WeaponId = 'mg' | 'missile' | 'napalm' | 'specialty';

export type QualityTier = 'high' | 'medium' | 'low';

export interface ControlState {
  throttle: number; // -1 (reverse/brake) to +1 (gas)
  steer: number; // -1 (left) to +1 (right)
  fireMg: boolean;
  fireMissile: boolean;
  fireNapalm: boolean;
  fireSpecialty: boolean;
}

export interface HudSnapshot {
  fps: number;
  phase: GamePhase;
  autoLoop: boolean;
  paused: boolean;
  quality: QualityTier;
  speedKmh: number;
  activeWeapon: WeaponId | null;
  cooldowns: Record<WeaponId, number>; // 0 (ready) .. 1 (cooling)
  webglLost: boolean;
}

export interface VehicleColliderSpec {
  halfWidth: number;
  halfLength: number;
  halfHeight: number;
  centerY: number;
}

/**
 * Shared vehicle rig interface designed so future models (e.g. Model 2)
 * plug directly into the same driving, camera, and weapon controller.
 */
export interface VehicleRig {
  id: string;
  root: TransformNode;
  bodyTilt: TransformNode;
  frontWheelPivots: TransformNode[];
  wheelSpins: TransformNode[];
  wheelRadius: number;
  turretPivot: TransformNode;
  gunRecoilNode: TransformNode;
  muzzlePoint: TransformNode;
  missilePoint: TransformNode;
  napalmPoint: TransformNode;
  mortarPoint: TransformNode;
  antennaTip: TransformNode | null;
  collider: VehicleColliderSpec;
  shadowCasters: Mesh[];
  dispose: () => void;
}
