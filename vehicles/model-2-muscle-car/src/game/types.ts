import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';

export type ViewerPhase = 'drive' | 'showcase';

export type WeaponId = 'mg' | 'missile' | 'napalm' | 'specialty';

export interface ControlInput {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  mg: boolean;
  missile: boolean;
  napalm: boolean;
  specialty: boolean;
}

export interface HudSnapshot {
  fps: number;
  speedKmh: number;
  phase: ViewerPhase;
  autoLoop: boolean;
  paused: boolean;
  lowQuality: boolean;
  targetsDestroyed: number;
  targetsAlive: number;
  targetsTotal: number;
  cooldowns: Record<WeaponId, number>; // 0 = ready, 1 = full cooldown
  activeWeapon: WeaponId | null;
  errorMessage: string | null;
}

export interface VehicleRig {
  root: TransformNode;
  chassisNode: TransformNode;
  frontLeftSteer: TransformNode;
  frontRightSteer: TransformNode;
  wheels: Array<{
    spinNode: TransformNode;
    radius: number;
    isFront: boolean;
  }>;
  cannonPivot: TransformNode;
  cannonRecoilNode: TransformNode;
  cannonBarrels: TransformNode;
  cannonMuzzleNode: TransformNode;
  mgMuzzleL: TransformNode;
  mgMuzzleR: TransformNode;
  missileLaunchNode: TransformNode;
  napalmNozzleNode: TransformNode;
  antennaNode: TransformNode;
  shadowMeshes: AbstractMesh[];
  dispose: () => void;
}
