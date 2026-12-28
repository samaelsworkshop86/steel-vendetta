import { createPickup as createHealth, HALO_COLOR as HEALTH_COLOR } from "./health.js";
import { createPickup as createHoming, HALO_COLOR as HOMING_COLOR } from "./homingMissile.js";
import { createPickup as createMine, HALO_COLOR as MINE_COLOR } from "./mine.js";
import { createPickup as createNapalm, HALO_COLOR as NAPALM_COLOR } from "./napalm.js";
import { createPickup as createPower, HALO_COLOR as POWER_COLOR } from "./powerMissile.js";
import { createPickup as createStandard, HALO_COLOR as STANDARD_COLOR } from "./standardMissile.js";
const PICKUP_COLLECTION = [
  { id: "napalm", label: "NAPALM", color: NAPALM_COLOR, createPickup: createNapalm },
  { id: "homing", label: "HOMING", color: HOMING_COLOR, createPickup: createHoming },
  { id: "power", label: "POWER", color: POWER_COLOR, createPickup: createPower },
  { id: "standard", label: "STANDARD", color: STANDARD_COLOR, createPickup: createStandard },
  { id: "mine", label: "MINE", color: MINE_COLOR, createPickup: createMine },
  { id: "health", label: "HEALTH", color: HEALTH_COLOR, createPickup: createHealth }
];
export {
  PICKUP_COLLECTION
};
