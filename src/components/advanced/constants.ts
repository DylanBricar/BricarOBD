export const ECU_ADDRESSES = [
  { address: "0x7E0", labelKey: "advanced.ecuEngine" },
  { address: "0x7E1", labelKey: "advanced.ecuTransmission" },
  { address: "0x7E2", labelKey: "advanced.ecuAbs" },
  { address: "0x7E3", labelKey: "advanced.ecuAirbag" },
  { address: "0x7E4", labelKey: "advanced.ecuBody" },
  { address: "0x7E6", labelKey: "advanced.ecuHvac" },
  { address: "0x75D", labelKey: "advanced.ecuBsi" },
];

/** Writes and actuator tests, refused by the backend and listed only to say so. */
export const LOCKED_OPERATIONS = [
  "resetService",
  "setServiceThreshold",
  "writeConfig",
  "forceRegen",
  "testInjectors",
  "testRelays",
];
