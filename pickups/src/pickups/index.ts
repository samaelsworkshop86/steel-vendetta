import { Scene } from '@babylonjs/core';
import { createPickup as createHealth, HALO_COLOR as HEALTH_COLOR } from './health';
import { createPickup as createHoming, HALO_COLOR as HOMING_COLOR } from './homingMissile';
import { createPickup as createMine, HALO_COLOR as MINE_COLOR } from './mine';
import { createPickup as createNapalm, HALO_COLOR as NAPALM_COLOR } from './napalm';
import { createPickup as createPower, HALO_COLOR as POWER_COLOR } from './powerMissile';
import { createPickup as createStandard, HALO_COLOR as STANDARD_COLOR } from './standardMissile';
import { PickupHandle } from './types';

export type PickupId = 'napalm' | 'homing' | 'power' | 'mine' | 'health' | 'standard';

export interface PickupDefinition {
  id: PickupId;
  label: string;
  color: string;
  createPickup: (scene: Scene) => PickupHandle;
}

export const PICKUP_COLLECTION: readonly PickupDefinition[] = [
  { id: 'napalm', label: 'NAPALM', color: NAPALM_COLOR, createPickup: createNapalm },
  { id: 'homing', label: 'HOMING', color: HOMING_COLOR, createPickup: createHoming },
  { id: 'power', label: 'POWER', color: POWER_COLOR, createPickup: createPower },
  { id: 'standard', label: 'STANDARD', color: STANDARD_COLOR, createPickup: createStandard },
  { id: 'mine', label: 'MINE', color: MINE_COLOR, createPickup: createMine },
  { id: 'health', label: 'HEALTH', color: HEALTH_COLOR, createPickup: createHealth },
];

export type { PickupHandle };
