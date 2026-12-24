// Pure, deterministic Procedural Infinite Frontier generator & region resolver (Part 4B).
// Strictly zero React/DOM/Date/Math.random usage.

import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  FrontierSectorId,
  MaterialDef,
  RegionDef,
  RegionDynamicState,
  SaveState,
  SimEvent,
  WorldState,
} from '../types/schema';
import { createSeedState, nextIntInPlace } from './rng';

export const FRONTIER_SECTORS: readonly FrontierSectorId[] = ['north', 'east', 'south', 'west'];

export interface FrontierSectorConfig {
  id: FrontierSectorId;
  name: string;
  subtitle: string;
  landmasses: readonly string[];
  originAnchorIds: readonly ContentId[];
  biomes: readonly string[];
  rivers: readonly string[];
  mountains: readonly string[];
  settlementPrefixes: readonly string[];
  settlementSuffixes: readonly string[];
  landmarkPrefixes: readonly string[];
  landmarkSuffixes: readonly string[];
  dominantLadders: readonly MaterialDef['ladder'][];
  hazards: readonly string[];
  /** Base vector direction in 0..100 continent space */
  anchorCoord: { x: number; y: number };
  stepVector: { dx: number; dy: number };
  allowedEnemyIds: readonly ContentId[];
  allowedDungeonIds: readonly ContentId[];
  resourceNodeIds: readonly ContentId[];
}

export const FRONTIER_SECTOR_CONFIGS: Record<FrontierSectorId, FrontierSectorConfig> = {
  north: {
    id: 'north',
    name: 'Boreal Spires',
    subtitle: 'Glacial ridges, basalt chasms, and spore-scarred northern reaches beyond Fanghollow & Khaz-Dweorg.',
    landmasses: ['Frost-Vein Peninsula', 'High-Basalt Shelf', 'Rimecrown Plateau', 'Glacier-Rift Marches'],
    originAnchorIds: ['khaz_dweorg_hold', 'fanghollow', 'ironcrag_foothills'],
    biomes: ['glacial_crags', 'boreal_taiga', 'permafrost_basalt', 'frost_mire'],
    rivers: ['Rimeflow Torrent', 'Anvilmelt River', 'Coldglass Stream', 'Deepfrost Beck'],
    mountains: ['Spine of Vaelis', 'Ironfrost Peaks', 'Shattercrest Range', 'Basalt Crown'],
    settlementPrefixes: ['Frost', 'Anvil', 'Rime', 'Crag', 'Granite', 'Hollow'],
    settlementSuffixes: ['watch', 'bastion', 'delve', 'cairn', 'hold', 'outpost'],
    landmarkPrefixes: ['Sunken', 'Frozen', 'Runed', 'Broken', 'Obsidian', 'Ancient'],
    landmarkSuffixes: ['Pylon', 'Monolith', 'Shaft', 'Spire', 'Bridge', 'Vault'],
    dominantLadders: ['metal', 'stone', 'gem'],
    hazards: ['glacial_gale', 'spore_frost'],
    anchorCoord: { x: 50, y: 10 },
    stepVector: { dx: 0, dy: -6 },
    allowedEnemyIds: ['enemy_deep_automaton', 'enemy_blight_husk', 'enemy_ironcrag_marauder'],
    allowedDungeonIds: ['dungeon_deepdelve_foundry', 'dungeon_spore_catacombs'],
    resourceNodeIds: ['act_mine_iron', 'act_mine_tin'],
  },
  east: {
    id: 'east',
    name: 'Cinder Expanse',
    subtitle: 'Volcanic calderas, starmetal mesas, and ash-swept steppes past Pyrepeak & Krag-Gor Wastes.',
    landmasses: ['Ember-Scar Shelf', 'Khoros Steppe', 'Starmetal Caldera', 'Ashwind Reach'],
    originAnchorIds: ['pyrepeak', 'krag_gor_wastes', 'khaz_dweorg_hold'],
    biomes: ['volcanic_badlands', 'cinder_mesa', 'obsidian_steppe', 'magma_basin'],
    rivers: ['Slagrun Channel', 'Redcinder Wash', 'Brimstone Gorge', 'Emberfork River'],
    mountains: ['Khoros Teeth', 'Pyrespine Ridge', 'Obsidian Escarpment', 'Cinderwall Peaks'],
    settlementPrefixes: ['Cinder', 'Ember', 'Ash', 'Pyre', 'Forge', 'Red'],
    settlementSuffixes: ['kraal', 'aerie', 'bastion', 'camp', 'forge', 'crossing'],
    landmarkPrefixes: ['Molten', 'Charred', 'Draconic', 'Starmetal', 'Searing', 'Shattered'],
    landmarkSuffixes: ['Caldera', 'Anvil', 'Crucible', 'Mesa', 'Vent', 'Obelisk'],
    dominantLadders: ['metal', 'gem', 'hide'],
    hazards: ['volcanic_heat', 'ash_gale'],
    anchorCoord: { x: 92, y: 38 },
    stepVector: { dx: 6, dy: 0 },
    allowedEnemyIds: ['enemy_obsidian_wyrmling', 'enemy_ashclaw_reaver', 'enemy_ironcrag_marauder'],
    allowedDungeonIds: ['dungeon_sunken_smeltery', 'dungeon_deepdelve_foundry'],
    resourceNodeIds: ['act_mine_iron', 'act_mine_copper'],
  },
  south: {
    id: 'south',
    name: 'Shattered Ley-Archipelago',
    subtitle: 'Rift-lit twilight isles and fractured Aetherium currents extending past Umbra Reach & Threshold.',
    landmasses: ['Rift-Scar Archipelago', 'Aetherium Shoals', 'Nyxara Expanse', 'Twilight Drift'],
    originAnchorIds: ['umbra_reach', 'runewild_threshold', 'cogspire_enclave'],
    biomes: ['ley_fractured_wilds', 'twilight_atoll', 'aetherium_rift', 'void_marsh'],
    rivers: ['Aether-Tide Strait', 'Vespera Channel', 'Loom-Drift Current', 'Gloomwater Canal'],
    mountains: ['Rift-Edge Spires', 'Shadowglass Crags', 'Starfall Ridge', 'Aetherium Pillars'],
    settlementPrefixes: ['Vesper', 'Rift', 'Ley', 'Aether', 'Star', 'Brass'],
    settlementSuffixes: ['cloister', 'beacon', 'spire', 'haven', 'anchor', 'quay'],
    landmarkPrefixes: ['Fractured', 'Resonant', 'Twilight', 'Astral', 'Sunken', 'Loom-Woven'],
    landmarkSuffixes: ['Nexus', 'Rift-Scar', 'Orrery', 'Lighthouse', 'Mirror', 'Gate'],
    dominantLadders: ['gem', 'metal', 'herb'],
    hazards: ['rift_shadow', 'aether_static'],
    anchorCoord: { x: 64, y: 92 },
    stepVector: { dx: 0, dy: 6 },
    allowedEnemyIds: ['enemy_umbral_acolyte', 'enemy_clockwork_sentinel', 'enemy_ley_wisp'],
    allowedDungeonIds: ['dungeon_rift_sanctum'],
    resourceNodeIds: ['act_mine_iron', 'act_chop_oak'],
  },
  west: {
    id: 'west',
    name: 'Whispering Deepwood',
    subtitle: 'Uncharted emerald canopies, coral reefs, and living root-islands beyond Eldrath & Nereid Shoals.',
    landmasses: ['Sylvara Verge', 'Coral-Root Isles', 'Emerald Sound', 'Moonbough Reach'],
    originAnchorIds: ['eldrath_canopy', 'nereid_shoals', 'hearthmeadow'],
    biomes: ['ancient_deepwood', 'coral_reef_atoll', 'mist_canopy', 'tidal_fen'],
    rivers: ['Dewbough River', 'Pearlcurrent Estuary', 'Sylvanmelt Stream', 'Mistveil Brook'],
    mountains: ['Rootcrown Cliffs', 'Mooncrest Bluffs', 'Coralspine Reefs', 'Cloudbough Terrace'],
    settlementPrefixes: ['Sylvan', 'Coral', 'Moon', 'Tide', 'Briar', 'Moss'],
    settlementSuffixes: ['terrace', 'port', 'glade', 'sanctum', 'atoll', 'harbor'],
    landmarkPrefixes: ['Living', 'Moonlit', 'Sunken', 'Ancient', 'Verdant', 'Pearl'],
    landmarkSuffixes: ['Heartwood', 'Reef', 'Trench', 'Canopy', 'Shrine', 'Grove'],
    dominantLadders: ['wood', 'herb', 'fish', 'fiber'],
    hazards: ['tidal_squall', 'thorn_mist'],
    anchorCoord: { x: 8, y: 52 },
    stepVector: { dx: -6, dy: 0 },
    allowedEnemyIds: ['enemy_canopy_stalker', 'enemy_shoal_leviathan', 'enemy_meadow_boar_alpha'],
    allowedDungeonIds: ['dungeon_heartwood_hollow'],
    resourceNodeIds: ['act_chop_oak', 'act_chop_birch'],
  },
};

/**
 * Lore-Bible faction expansion rules: maps each Anchor region (and sector) to lore-coherent
 * factions that may plausibly contest or govern adjacent Frontier territories.
 * Example: Verdant Circle never expands into Pyrepeak volcanic calderas; Blightborn Swarm
 * only spreads from corrupted/blighted borders.
 */
const LORE_COHERENT_FACTIONS_BY_SECTOR: Record<
  FrontierSectorId,
  readonly { factionId: ContentId; requiresCorruptedOrBlighted?: boolean }[]
> = {
  north: [
    { factionId: 'ironhearth_guild' },
    { factionId: 'valerian_crown' },
    { factionId: 'clockwork_collegium' },
    { factionId: 'blightborn_swarm', requiresCorruptedOrBlighted: true },
  ],
  east: [
    { factionId: 'obsidian_drakeflight' },
    { factionId: 'ashclaw_vanguard' },
    { factionId: 'ironhearth_guild' },
  ],
  south: [
    { factionId: 'crimson_pact' },
    { factionId: 'clockwork_collegium' },
    { factionId: 'golden_ledger' },
    { factionId: 'blightborn_swarm', requiresCorruptedOrBlighted: true },
  ],
  west: [
    { factionId: 'verdant_circle' },
    { factionId: 'tidebound_concord' },
    { factionId: 'golden_ledger' },
  ],
};

export interface FrontierUnlockStatus {
  unlocked: boolean;
  reasons: string[];
  missingHint: string;
}

export function getFrontierUnlockStatus(
  state: SaveState,
  character: CharacterState
): FrontierUnlockStatus {
  const reasons: string[] = [];
  if (state.world.frontierUnlocked) {
    reasons.push('Frontier Charter active');
  }
  if (state.world.storyFlags?.beyond_the_pale_complete) {
    reasons.push('Completed Beyond the Pale (Chapter 3)');
  }
  if (state.world.storyFlags?.anchor_spine_complete) {
    reasons.push('Completed Anchor Convergence capstone');
  }
  if ((state.account.highestWorldTierUnlocked ?? 1) >= 2) {
    reasons.push(`World Tier ${state.account.highestWorldTierUnlocked} unlocked`);
  }
  if ((state.account.accountLevel ?? 1) >= 5) {
    reasons.push(`Account Level ${state.account.accountLevel}`);
  }
  const maxSkillLv = Object.values(character.skills).reduce(
    (max, s) => (s.level > max ? s.level : max),
    1
  );
  const maxClassLv = Object.values(character.classLevels).reduce(
    (max, c) => (c.level > max ? c.level : max),
    1
  );
  if (maxSkillLv >= 20 || maxClassLv >= 20) {
    reasons.push(
      maxSkillLv >= 20 ? `Skill Mastery Lv ${maxSkillLv}` : `Class Mastery Lv ${maxClassLv}`
    );
  }

  return {
    unlocked: reasons.length > 0,
    reasons,
    missingHint:
      'Complete "Beyond the Pale" or "Anchor Convergence", reach World Tier II / Account Lv 5, or reach Lv 20 in any Skill or Class to survey the Infinite Frontier.',
  };
}

/**
 * Unified O(1) region lookup across static Anchor/core regions AND persisted Frontier regions.
 */
export function getRegionById(
  regionId: ContentId,
  world?: WorldState,
  registry: ContentRegistry = contentRegistry
): RegionDef | undefined {
  const staticReg = registry.regions.get(regionId);
  if (staticReg) return staticReg;
  return world?.generatedFrontierRegions?.[regionId];
}

/**
 * Unified list of all static Anchor/core regions + persisted generated Frontier regions.
 */
export function getAllRegions(
  world?: WorldState,
  registry: ContentRegistry = contentRegistry
): RegionDef[] {
  const staticList = registry.regions.all();
  const frontierObj = world?.generatedFrontierRegions;
  if (!frontierObj) return [...staticList];
  const frontierList = Object.values(frontierObj).sort((a, b) => {
    const sa = a.frontierMeta?.sectorIndex ?? 0;
    const sb = b.frontierMeta?.sectorIndex ?? 0;
    if (sa !== sb) return sa - sb;
    return a.id.localeCompare(b.id);
  });
  return [...staticList, ...frontierList];
}

/**
 * Static Anchor Hunting Grounds only (v1.1.0 Part 5 audit):
 * Excludes Frontier threshold (`layer === 'frontier'`) and procedurally generated Frontier zones.
 */
export function getStaticHuntingGroundRegions(
  registry: ContentRegistry = contentRegistry
): RegionDef[] {
  return registry.regions
    .all()
    .filter((reg) => reg.layer === 'anchor' && !reg.frontierMeta);
}

/**
 * Deterministic biome-, level-, and threat-derived enemy pool resolver for surveyed
 * Frontier territories (e.g. Starquay Reach / Shattered Ley-Archipelago).
 */
export function resolveFrontierCombatPool(
  region: RegionDef,
  registry: ContentRegistry = contentRegistry
): { enemyIds: ContentId[]; dungeonIds: ContentId[] } {
  const validExisting = region.enemyIds.filter((eid) => registry.enemies.get(eid) !== undefined);
  const meta = region.frontierMeta;
  if (!meta && validExisting.length > 0) {
    return {
      enemyIds: validExisting,
      dungeonIds: region.dungeonIds.filter((did) => registry.dungeons.get(did) !== undefined),
    };
  }

  const sectorCfg = meta ? FRONTIER_SECTOR_CONFIGS[meta.sector] : undefined;
  const seedHash = meta?.seedHash ?? hashSeedTuple(1, 'south', 0);
  const [minLv, maxLv] = region.levelBand;

  // Prefer sector-curated enemies first, then deterministically supplement from level-appropriate registry enemies
  const pool = new Set<ContentId>();
  if (sectorCfg) {
    for (const eid of sectorCfg.allowedEnemyIds) {
      if (registry.enemies.get(eid)) pool.add(eid);
    }
  }
  for (const eid of validExisting) {
    pool.add(eid);
  }
  if (pool.size < 3) {
    const candidates = registry.enemies
      .all()
      .filter((e) => e.level >= Math.max(1, minLv - 30) && e.level <= maxLv + 40)
      .sort((a, b) => a.level - b.level || a.id.localeCompare(b.id));
    if (candidates.length > 0) {
      const rng = createSeedState(seedHash);
      for (let i = 0; i < Math.min(4, candidates.length) && pool.size < 3; i++) {
        const idx = nextIntInPlace(rng, 0, candidates.length - 1);
        pool.add(candidates[idx]!.id);
      }
    }
  }
  if (pool.size === 0) {
    const firstEnemy = registry.enemies.all()[0];
    if (firstEnemy) pool.add(firstEnemy.id);
  }

  const dungeonSet = new Set<ContentId>();
  for (const did of region.dungeonIds) {
    if (registry.dungeons.get(did)) dungeonSet.add(did);
  }
  if (dungeonSet.size === 0 && sectorCfg) {
    for (const did of sectorCfg.allowedDungeonIds) {
      if (registry.dungeons.get(did)) {
        dungeonSet.add(did);
        break;
      }
    }
  }

  return {
    enemyIds: Array.from(pool),
    dungeonIds: Array.from(dungeonSet),
  };
}

export function getRegionDisplayName(
  region: RegionDef,
  registry: ContentRegistry = contentRegistry
): string {
  const translated = registry.strings.t(region.nameKey);
  return translated !== region.nameKey ? translated : region.nameKey;
}

export function getRegionDisplayDescription(
  region: RegionDef,
  registry: ContentRegistry = contentRegistry
): string {
  if (!region.descriptionKey) return '';
  const translated = registry.strings.t(region.descriptionKey);
  return translated !== region.descriptionKey ? translated : region.descriptionKey;
}

function hashSeedTuple(seed: number, sector: FrontierSectorId, index: number): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  for (let i = 0; i < sector.length; i++) {
    h = Math.imul(h ^ sector.charCodeAt(i), 0x01000193) >>> 0;
  }
  h = Math.imul(h ^ (index + 17), 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}

function chooseDynamicStateForFrontier(
  parentState: RegionDynamicState,
  factionId: ContentId,
  ringDepth: number,
  rng: [number, number, number, number]
): RegionDynamicState {
  if (factionId === 'blightborn_swarm') {
    return nextIntInPlace(rng, 0, 1) === 0 ? 'blighted' : 'corrupted';
  }
  if (parentState === 'corrupted' || parentState === 'blighted') {
    const roll = nextIntInPlace(rng, 0, 2);
    return roll === 0 ? 'blighted' : roll === 1 ? 'contested' : 'reclaimed';
  }
  if (parentState === 'blessed' || parentState === 'prosperous') {
    const roll = nextIntInPlace(rng, 0, 3);
    if (ringDepth >= 3 && roll === 0) return 'awakened';
    return roll === 0 ? 'blessed' : roll === 1 ? 'prosperous' : roll === 2 ? 'awakened' : 'contested';
  }
  const pool: RegionDynamicState[] = ['contested', 'awakened', 'reclaimed', 'prosperous'];
  return pool[nextIntInPlace(rng, 0, pool.length - 1)]!;
}

/**
 * Pure deterministic procedural generator for a Frontier region.
 * Given identical (frontierSeed, sector, sectorIndex, parentRegion, parentDynamicState),
 * produces a byte-identical RegionDef every time.
 */
export function generateFrontierRegion(params: {
  frontierSeed: number;
  sector: FrontierSectorId;
  sectorIndex: number;
  parentRegion: RegionDef;
  parentDynamicState: RegionDynamicState;
  generatedAtTick: number;
  registry?: ContentRegistry;
}): RegionDef {
  const { frontierSeed, sector, sectorIndex, parentRegion, parentDynamicState, generatedAtTick } =
    params;
  const registry = params.registry ?? contentRegistry;
  const cfg = FRONTIER_SECTOR_CONFIGS[sector];
  const seedHash = hashSeedTuple(frontierSeed, sector, sectorIndex);
  const rng = createSeedState(seedHash);

  const ringDepth = sectorIndex + 1;
  const regionId = `frontier_${sector}_${ringDepth}`;

  const landmassName = cfg.landmasses[nextIntInPlace(rng, 0, cfg.landmasses.length - 1)]!;
  const biome = cfg.biomes[nextIntInPlace(rng, 0, cfg.biomes.length - 1)]!;
  const riverName = cfg.rivers[nextIntInPlace(rng, 0, cfg.rivers.length - 1)]!;
  const mountainRange = cfg.mountains[nextIntInPlace(rng, 0, cfg.mountains.length - 1)]!;

  const sPref = cfg.settlementPrefixes[nextIntInPlace(rng, 0, cfg.settlementPrefixes.length - 1)]!;
  const sSuf = cfg.settlementSuffixes[nextIntInPlace(rng, 0, cfg.settlementSuffixes.length - 1)]!;
  const capitalName = `${sPref}${sSuf}`;

  const sPref2 =
    cfg.settlementPrefixes[(nextIntInPlace(rng, 0, cfg.settlementPrefixes.length - 1) + 2) % cfg.settlementPrefixes.length]!;
  const sSuf2 =
    cfg.settlementSuffixes[(nextIntInPlace(rng, 0, cfg.settlementSuffixes.length - 1) + 1) % cfg.settlementSuffixes.length]!;
  const secondarySettlement = `${sPref2}${sSuf2}`;

  const lmPref = cfg.landmarkPrefixes[nextIntInPlace(rng, 0, cfg.landmarkPrefixes.length - 1)]!;
  const lmSuf = cfg.landmarkSuffixes[nextIntInPlace(rng, 0, cfg.landmarkSuffixes.length - 1)]!;
  const landmarkName = `${lmPref} ${lmSuf}`;

  // Lore-constrained faction selection honoring parent dynamic state & sector affinities
  const parentIsCorrupted =
    parentDynamicState === 'corrupted' || parentDynamicState === 'blighted';
  const eligibleFactions = LORE_COHERENT_FACTIONS_BY_SECTOR[sector].filter(
    (entry) => !entry.requiresCorruptedOrBlighted || parentIsCorrupted
  );
  // 50% chance to inherit parent's faction if lore-valid in this sector
  const parentValidInSector = eligibleFactions.some(
    (e) => e.factionId === parentRegion.controllingFactionId
  );
  const controllingFactionId =
    parentValidInSector && nextIntInPlace(rng, 0, 1) === 0
      ? parentRegion.controllingFactionId
      : eligibleFactions[nextIntInPlace(rng, 0, eligibleFactions.length - 1)]!.factionId;

  const defaultDynamicState = chooseDynamicStateForFrontier(
    parentDynamicState,
    controllingFactionId,
    ringDepth,
    rng
  );

  // Coherent safety & level progression with ringDepth (scales up to Lv 500 pinnacle Frontier)
  const safetyProfile: RegionDef['safetyProfile'] =
    ringDepth === 1 ? 'standard' : ringDepth <= 3 ? 'perilous' : 'abyssal';
  const minLv = Math.min(475, 25 + ringDepth * 24);
  const maxLv = Math.min(500, minLv + 25);
  const xpMult = Number((1.35 + ringDepth * 0.3).toFixed(2));
  const lootMult = Number((1.35 + ringDepth * 0.3).toFixed(2));
  const tierLow = Math.min(12, 4 + ringDepth * 2);
  const tierHigh = Math.min(12, tierLow + 2);
  const worldTierMin = Math.min(10, 1 + Math.floor(ringDepth / 2));

  // Coherent enemies & dungeon POIs from real registry entries
  const enemyIds = cfg.allowedEnemyIds.filter((eid) => registry.enemies.get(eid) !== undefined);
  const dungeonIds =
    ringDepth % 2 === 0
      ? cfg.allowedDungeonIds
          .filter((did) => registry.dungeons.get(did) !== undefined)
          .slice(0, 1)
      : [];

  // Map coordinates inside the sector sub-map (and outer ring on continent map)
  const jitterX = nextIntInPlace(rng, -4, 4);
  const jitterY = nextIntInPlace(rng, -4, 4);
  const mapCoord = {
    x: Math.max(4, Math.min(96, Math.round(cfg.anchorCoord.x + cfg.stepVector.dx * (ringDepth - 1) + jitterX))),
    y: Math.max(4, Math.min(96, Math.round(cfg.anchorCoord.y + cfg.stepVector.dy * (ringDepth - 1) + jitterY))),
  };

  const regionTitle = `${sPref}${sSuf} Reach (${cfg.name} ${ringDepth})`;
  const originAnchorId = parentRegion.frontierMeta?.originAnchorId ?? parentRegion.id;
  const originName = getRegionDisplayName(parentRegion, registry);
  const factionDef = registry.factions.get(controllingFactionId);
  const factionName = factionDef ? registry.strings.t(factionDef.nameKey) : controllingFactionId;

  const geographyFeatures = [
    `Landmass: ${landmassName}`,
    `River: ${riverName}`,
    `Mountains: ${mountainRange}`,
    `Landmark: ${landmarkName}`,
  ];

  const localLoreFragment = `Survey Log #${ringDepth} (${cfg.name}): Extending outward from ${originName} along the ${riverName} and ${mountainRange}, ${regionTitle} bears the marks of ${factionName} expeditions. Scouts report ${defaultDynamicState} ley-currents around the ${landmarkName} and rich ${cfg.dominantLadders.join('/')} deposits across ${landmassName}.`;

  const descriptionText = `Frontier territory in the ${cfg.name} (Ring ${ringDepth}) bordered by ${originName}. Dominated by ${biome.replace(/_/g, ' ')}, ${riverName}, and ${mountainRange}.`;

  return {
    id: regionId,
    nameKey: regionTitle,
    descriptionKey: descriptionText,
    capitalName,
    settlements: [capitalName, secondarySettlement],
    landmarks: [landmarkName, mountainRange],
    resourceTierBand: [tierLow, tierHigh],
    layer: 'frontier',
    biome,
    controllingFactionId,
    safetyProfile,
    xpMult,
    lootMult,
    levelBand: [minLv, maxLv],
    resourceNodeIds: [...cfg.resourceNodeIds],
    enemyIds: enemyIds.length > 0 ? enemyIds : ['enemy_ley_wisp'],
    dungeonIds,
    npcIds: [],
    loreIds: ['lore_beyond_the_pale'],
    adjacentRegionIds: [parentRegion.id],
    defaultDynamicState,
    mapCoord,
    tags: ['frontier', sector, biome],
    biomeHazards: [...cfg.hazards],
    dominantLadders: [...cfg.dominantLadders],
    frontierMeta: {
      sector,
      sectorIndex,
      ringDepth,
      originAnchorId,
      parentRegionId: parentRegion.id,
      landmassName,
      riverName,
      mountainRange,
      geographyFeatures,
      localLoreFragment,
      seedHash,
      worldTierMin,
      generatedAtTick,
    },
  };
}

/**
 * Expand the Procedural Infinite Frontier by surveying the next deterministic region in a sector.
 */
export function expandFrontierOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  sector?: FrontierSectorId;
  fromRegionId?: ContentId;
  registry?: ContentRegistry;
  events: SimEvent[];
}): RegionDef | null {
  const { state, character, events } = params;
  const registry = params.registry ?? contentRegistry;
  const unlock = getFrontierUnlockStatus(state, character);
  if (!unlock.unlocked) return null;

  if (!state.world.frontierUnlocked) {
    state.world.frontierUnlocked = true;
    events.push({
      type: 'FRONTIER_UNLOCKED',
      reason: unlock.reasons[0] ?? 'Milestone reached',
    });
  }

  const sector: FrontierSectorId =
    params.sector ??
    FRONTIER_SECTORS[(state.world.frontierExpansionCount ?? 0) % FRONTIER_SECTORS.length]!;
  const cfg = FRONTIER_SECTOR_CONFIGS[sector];

  const existingInSector = Object.values(state.world.generatedFrontierRegions ?? {})
    .filter((r) => r.frontierMeta?.sector === sector)
    .sort((a, b) => (a.frontierMeta?.sectorIndex ?? 0) - (b.frontierMeta?.sectorIndex ?? 0));

  const sectorIndex = existingInSector.length;
  const explicitParent = params.fromRegionId
    ? getRegionById(params.fromRegionId, state.world, registry)
    : undefined;
  const fallbackAnchorId = cfg.originAnchorIds[0]!;
  const parentRegion =
    explicitParent ??
    (existingInSector.length > 0
      ? existingInSector[existingInSector.length - 1]!
      : registry.regions.get(fallbackAnchorId)!);

  if (!parentRegion) return null;

  const parentDynamicState: RegionDynamicState =
    state.world.anchorRegionStates?.[parentRegion.id] ??
    parentRegion.defaultDynamicState ??
    'contested';

  const generated = generateFrontierRegion({
    frontierSeed: state.world.frontierSeed,
    sector,
    sectorIndex,
    parentRegion,
    parentDynamicState,
    generatedAtTick: state.totalTicks,
    registry,
  });

  if (!state.world.generatedFrontierRegions) {
    state.world.generatedFrontierRegions = {};
  }
  state.world.generatedFrontierRegions[generated.id] = generated;
  state.world.frontierExpansionCount = Object.keys(state.world.generatedFrontierRegions).length;

  // Link bidirectional border if parent is also a generated Frontier region
  const parentFrontier = state.world.generatedFrontierRegions[parentRegion.id];
  if (parentFrontier && !parentFrontier.adjacentRegionIds.includes(generated.id)) {
    parentFrontier.adjacentRegionIds = [...parentFrontier.adjacentRegionIds, generated.id];
  }

  if (!state.world.anchorRegionStates) {
    state.world.anchorRegionStates = {};
  }
  state.world.anchorRegionStates[generated.id] = generated.defaultDynamicState ?? 'contested';

  const discovered =
    state.world.discoveredRegionIds ?? (state.world.discoveredRegionIds = ['oakhaven_reach']);
  if (!discovered.includes(generated.id)) {
    discovered.push(generated.id);
  }

  // Record in Codex as discovered + unread so player sees new Frontier survey in Codex
  const codex =
    state.account.codex ??
    (state.account.codex = {
      discoveredIds: [...state.account.discoveredLoreIds],
      unreadIds: [],
      killCounts: {},
      pinnedIds: [],
    });
  if (!codex.discoveredIds.includes(generated.id)) {
    codex.discoveredIds.push(generated.id);
  }
  if (!codex.unreadIds.includes(generated.id)) {
    codex.unreadIds.push(generated.id);
  }

  events.push({
    type: 'FRONTIER_REGION_GENERATED',
    regionId: generated.id,
    name: generated.nameKey,
    originAnchorId: generated.frontierMeta?.originAnchorId ?? parentRegion.id,
    sector,
    ringDepth: generated.frontierMeta?.ringDepth ?? 1,
  });

  return generated;
}
