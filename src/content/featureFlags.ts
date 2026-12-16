export interface FeatureFlags {
  enableFrontierRunewild: boolean;
  enablePrestige: boolean;
  enableWorldTiers: boolean;
  enableInfiniteDungeon: boolean;
  enablePartyCombat: boolean;
  enableCharacterDuels: boolean;
  enableHolidayEvents: boolean;
}

export const FEATURE_FLAGS: FeatureFlags = {
  enableFrontierRunewild: false,
  enablePrestige: false,
  enableWorldTiers: false,
  enableInfiniteDungeon: false,
  enablePartyCombat: false,
  enableCharacterDuels: false,
  enableHolidayEvents: false,
};
