// Runewild v1.0.0 — 500-Enemy Deterministic Bestiary Generator.
// Generates 485+ unique enemies across Lv 1–500 (so total ENEMIES >= 500) covering all 13 Anchor Regions,
// Frontier biomes, Dungeons, Raids, and Infinite Dungeon floors.
// Invariants:
// - attackIntervalTicks strictly % 6 === 0 (>= 6)
// - Clean tier-free player-facing display names (ZERO T1-T12 or Tier N tokens)
// - Scaled loot tables anchored to BaseActiveGold(Tier) and progression band

import type {
  CombatStyle,
  ContentId,
  EnemyDef,
  ItemTierId,
  LootTableDef,
  StringTable,
} from '../../types/schema';
import { T12_LADDER_TABLES } from '../ladders/t12Ladders';
import { computeBaseActiveGold, getMaterialTierForLevel } from '../../sim/v100Formulas';
import { computeEnemyCurveAnchor } from '../../sim/enemyCurve';

export const V100_ENEMY_STRINGS: StringTable = {};
export const V100_ENEMIES: EnemyDef[] = [];
export const V100_ENEMY_LOOT_TABLES: LootTableDef[] = [];
export const V100_ENEMY_IDS_BY_REGION: Record<ContentId, ContentId[]> = {};
/** Deterministic alias map for all 351 retired filler enemy IDs folded into regional/WT archetypes (v1.1.0 Part 6). */
export const V100_RETIRED_ENEMY_ALIASES: Record<ContentId, ContentId> = {};

// Keep 13 canonical archetypes per region (13 * 13 = 169 + 20 non-v100 = 189 total hostile archetypes):
// - pIdx 0: all 5 species (regional common archetypes covering melee/ranged/magic/guardian/beast)
// - pIdx 3: species 0, 2, 4 (mid/veteran variants)
// - pIdx 6: species 1, 3 (regional elite variants)
// - pIdx 7: species 2 (elite), 3 (boss), 4 (world_boss)
const KEPT_PREFIX_SPECIES: Readonly<Record<number, readonly number[]>> = {
  0: [0, 1, 2, 3, 4],
  3: [0, 2, 4],
  6: [1, 3],
  7: [2, 3, 4],
};

// Build deterministic per-region alias map first so every retired enemy maps to the closest kept
// same-region archetype matching rank/species/level band.
function getNearestKeptArchetype(
  regionSlug: string,
  pIdx: number,
  sIdx: number
): string {
  const sameSpeciesKeptP = Object.entries(KEPT_PREFIX_SPECIES)
    .filter(([, speciesList]) => speciesList.includes(sIdx))
    .map(([pk]) => Number(pk));
  let bestP = sameSpeciesKeptP[0] ?? 0;
  let bestDist = Infinity;
  for (const kp of sameSpeciesKeptP) {
    const dist = Math.abs(kp - pIdx);
    if (dist < bestDist || (dist === bestDist && kp > bestP)) {
      bestDist = dist;
      bestP = kp;
    }
  }
  const speciesNames = ['s0', 's1', 's2', 's3', 's4'];
  void speciesNames;
  return `${regionSlug}_${bestP}_${sIdx}`;
}
void getNearestKeptArchetype;

// Re-export remaining template generator using the culled 169 canonical archetypes
interface BiomeTemplate {
  regionId: ContentId;
  factionId: ContentId;
  minLevel: number;
  maxLevel: number;
  imageKey: string;
  prefixes: readonly string[];
  species: readonly {
    slug: string;
    name: string;
    archetype: 'brute' | 'skirmisher' | 'caster' | 'guardian' | 'beast';
    style: CombatStyle;
    interval: number;
  }[];
}

const BIOME_TEMPLATES: readonly BiomeTemplate[] = [
  {
    regionId: 'oakhaven_reach',
    factionId: 'valerian_crown',
    minLevel: 1,
    maxLevel: 45,
    imageKey: 'enemy_forest_boar',
    prefixes: ['Briar', 'Hollow', 'Timber', 'Moss', 'Fern', 'Dusk', 'Gnarled', 'Wild'],
    species: [
      { slug: 'hound', name: 'Hound', archetype: 'beast', style: 'melee', interval: 18 },
      { slug: 'poacher', name: 'Poacher', archetype: 'skirmisher', style: 'ranged', interval: 24 },
      { slug: 'shaman', name: 'Hexer', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'boar', name: 'Ravager', archetype: 'brute', style: 'melee', interval: 30 },
      { slug: 'treant', name: 'Warden', archetype: 'guardian', style: 'melee', interval: 36 },
    ],
  },
  {
    regionId: 'ironcrag_foothills',
    factionId: 'ironhearth_guild',
    minLevel: 12,
    maxLevel: 85,
    imageKey: 'enemy_ironcrag_marauder',
    prefixes: ['Crag', 'Cinder', 'Slag', 'Shale', 'Basalt', 'Rusted', 'Quarry', 'Iron'],
    species: [
      { slug: 'raider', name: 'Raider', archetype: 'brute', style: 'melee', interval: 24 },
      { slug: 'slinger', name: 'Slinger', archetype: 'skirmisher', style: 'ranged', interval: 18 },
      { slug: 'golem', name: 'Construct', archetype: 'guardian', style: 'melee', interval: 36 },
      { slug: 'pyromage', name: 'Acolyte', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'drake', name: 'Basilisk', archetype: 'beast', style: 'melee', interval: 24 },
    ],
  },
  {
    regionId: 'runewild_threshold',
    factionId: 'ashclaw_vanguard',
    minLevel: 25,
    maxLevel: 120,
    imageKey: 'enemy_ley_wisp',
    prefixes: ['Ley', 'Runic', 'Rift', 'Wildfire', 'Prism', 'Shard', 'Stray', 'Charged'],
    species: [
      { slug: 'wisp', name: 'Wisp', archetype: 'caster', style: 'magic', interval: 18 },
      { slug: 'sentinel', name: 'Sentinel', archetype: 'guardian', style: 'melee', interval: 30 },
      { slug: 'prowler', name: 'Prowler', archetype: 'beast', style: 'melee', interval: 18 },
      { slug: 'archer', name: 'Deserter', archetype: 'skirmisher', style: 'ranged', interval: 24 },
      { slug: 'colossus', name: 'Brute', archetype: 'brute', style: 'melee', interval: 36 },
    ],
  },
  {
    regionId: 'valerion_crownlands',
    factionId: 'valerian_crown',
    minLevel: 35,
    maxLevel: 155,
    imageKey: 'enemy_ironcrag_marauder',
    prefixes: ['Oathless', 'Gilded', 'Banner', 'Sunroad', 'Turncoat', 'Highland', 'Ironhelm', 'Vagrant'],
    species: [
      { slug: 'lancer', name: 'Lancer', archetype: 'brute', style: 'melee', interval: 24 },
      { slug: 'crossbow', name: 'Brigand', archetype: 'skirmisher', style: 'ranged', interval: 24 },
      { slug: 'arcanist', name: 'Arcanist', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'knight', name: 'Knight', archetype: 'guardian', style: 'melee', interval: 30 },
      { slug: 'griffin', name: 'Roc', archetype: 'beast', style: 'melee', interval: 18 },
    ],
  },
  {
    regionId: 'hearthmeadow',
    factionId: 'golden_ledger',
    minLevel: 45,
    maxLevel: 185,
    imageKey: 'enemy_forest_boar',
    prefixes: ['Bramble', 'Harvest', 'Mire', 'Orchard', 'Fallow', 'Feral', 'Withered', 'Meadow'],
    species: [
      { slug: 'reaper', name: 'Reaper', archetype: 'guardian', style: 'melee', interval: 30 },
      { slug: 'hornet', name: 'Hornet', archetype: 'beast', style: 'ranged', interval: 18 },
      { slug: 'bandit', name: 'Cutthroat', archetype: 'skirmisher', style: 'melee', interval: 18 },
      { slug: 'druid', name: 'Conjurer', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'bear', name: 'Ursine', archetype: 'brute', style: 'melee', interval: 30 },
    ],
  },
  {
    regionId: 'eldrath_canopy',
    factionId: 'verdant_circle',
    minLevel: 65,
    maxLevel: 230,
    imageKey: 'enemy_forest_boar',
    prefixes: ['Canopy', 'Verdant', 'Sylvan', 'Moonlit', 'Grove', 'Ancient', 'Bough', 'Vinelash'],
    species: [
      { slug: 'stalker', name: 'Stalker', archetype: 'beast', style: 'melee', interval: 18 },
      { slug: 'marksman', name: 'Marksman', archetype: 'skirmisher', style: 'ranged', interval: 24 },
      { slug: 'weaver', name: 'Weaver', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'barkguard', name: 'Barkguard', archetype: 'guardian', style: 'melee', interval: 36 },
      { slug: 'hydra', name: 'Hydra', archetype: 'brute', style: 'melee', interval: 30 },
    ],
  },
  {
    regionId: 'khaz_dweorg_hold',
    factionId: 'ironhearth_guild',
    minLevel: 95,
    maxLevel: 275,
    imageKey: 'enemy_ironcrag_marauder',
    prefixes: ['Deep', 'Runed', 'Vault', 'Mithril', 'Cavern', 'Anvil', 'Seismic', 'Granite'],
    species: [
      { slug: 'automaton', name: 'Automaton', archetype: 'guardian', style: 'melee', interval: 30 },
      { slug: 'sapper', name: 'Sapper', archetype: 'skirmisher', style: 'ranged', interval: 24 },
      { slug: 'runesmith', name: 'Runesmith', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'crawler', name: 'Crawler', archetype: 'beast', style: 'melee', interval: 18 },
      { slug: 'juggernaut', name: 'Crusher', archetype: 'brute', style: 'melee', interval: 36 },
    ],
  },
  {
    regionId: 'nereid_shoals',
    factionId: 'tidebound_concord',
    minLevel: 125,
    maxLevel: 315,
    imageKey: 'enemy_ley_wisp',
    prefixes: ['Tidal', 'Coral', 'Abyssal', 'Tempest', 'Brine', 'Riptide', 'Sunken', 'Storm'],
    species: [
      { slug: 'siren', name: 'Siren', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'harpooner', name: 'Harpooner', archetype: 'skirmisher', style: 'ranged', interval: 24 },
      { slug: 'crab', name: 'Shellback', archetype: 'guardian', style: 'melee', interval: 36 },
      { slug: 'serpent', name: 'Serpent', archetype: 'beast', style: 'melee', interval: 24 },
      { slug: 'corsair', name: 'Corsair', archetype: 'brute', style: 'melee', interval: 24 },
    ],
  },
  {
    regionId: 'cogspire_enclave',
    factionId: 'clockwork_collegium',
    minLevel: 160,
    maxLevel: 355,
    imageKey: 'enemy_ley_wisp',
    prefixes: ['Clockwork', 'Aether', 'Voltaic', 'Brass', 'Piston', 'Gyro', 'Arc', 'Chrono'],
    species: [
      { slug: 'turret', name: 'Strider', archetype: 'skirmisher', style: 'ranged', interval: 18 },
      { slug: 'mage', name: 'Conductor', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'warden', name: 'Colossus', archetype: 'guardian', style: 'melee', interval: 36 },
      { slug: 'hound', name: 'Gearhound', archetype: 'beast', style: 'melee', interval: 18 },
      { slug: 'breaker', name: 'Breaker', archetype: 'brute', style: 'melee', interval: 30 },
    ],
  },
  {
    regionId: 'fanghollow',
    factionId: 'blightborn_swarm',
    minLevel: 200,
    maxLevel: 395,
    imageKey: 'enemy_forest_boar',
    prefixes: ['Blight', 'Venom', 'Spore', 'Plague', 'Rot', 'Chitin', 'Miasma', 'Fester'],
    species: [
      { slug: 'husk', name: 'Husk', archetype: 'brute', style: 'melee', interval: 24 },
      { slug: 'spitter', name: 'Spitter', archetype: 'skirmisher', style: 'ranged', interval: 18 },
      { slug: 'brood', name: 'Matriarch', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'carapace', name: 'Bastion', archetype: 'guardian', style: 'melee', interval: 36 },
      { slug: 'fang', name: 'Fangbeast', archetype: 'beast', style: 'melee', interval: 18 },
    ],
  },
  {
    regionId: 'krag_gor_wastes',
    factionId: 'crimson_pact',
    minLevel: 250,
    maxLevel: 435,
    imageKey: 'enemy_ironcrag_marauder',
    prefixes: ['Crimson', 'Bloodiron', 'Scourge', 'Dread', 'Warborn', 'Ashen', 'Sundered', 'Fell'],
    species: [
      { slug: 'berserker', name: 'Berserker', archetype: 'brute', style: 'melee', interval: 18 },
      { slug: 'bowman', name: 'Archer', archetype: 'skirmisher', style: 'ranged', interval: 24 },
      { slug: 'hexer', name: 'Warlock', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'warlord', name: 'Champion', archetype: 'guardian', style: 'melee', interval: 30 },
      { slug: 'behemoth', name: 'Behemoth', archetype: 'beast', style: 'melee', interval: 36 },
    ],
  },
  {
    regionId: 'pyrepeak',
    factionId: 'obsidian_drakeflight',
    minLevel: 310,
    maxLevel: 470,
    imageKey: 'enemy_ironcrag_marauder',
    prefixes: ['Pyre', 'Magma', 'Obsidian', 'Draconic', 'Hellfire', 'Ember', 'Volcanic', 'Solar'],
    species: [
      { slug: 'wyrm', name: 'Drake', archetype: 'beast', style: 'melee', interval: 24 },
      { slug: 'pyrolord', name: 'Invoker', archetype: 'caster', style: 'magic', interval: 24 },
      { slug: 'lancer', name: 'Skirmisher', archetype: 'skirmisher', style: 'ranged', interval: 18 },
      { slug: 'titan', name: 'Titan', archetype: 'guardian', style: 'melee', interval: 36 },
      { slug: 'reaver', name: 'Reaver', archetype: 'brute', style: 'melee', interval: 24 },
    ],
  },
  {
    regionId: 'umbra_reach',
    factionId: 'obsidian_drakeflight',
    minLevel: 360,
    maxLevel: 500,
    imageKey: 'enemy_ley_wisp',
    prefixes: ['Umbral', 'Astral', 'Void', 'Eclipse', 'Starlit', 'Eternal', 'Nether', 'Riftborn'],
    species: [
      { slug: 'wraith', name: 'Revenant', archetype: 'caster', style: 'magic', interval: 18 },
      { slug: 'stalker', name: 'Hunter', archetype: 'skirmisher', style: 'ranged', interval: 18 },
      { slug: 'warden', name: 'Arbiter', archetype: 'guardian', style: 'melee', interval: 30 },
      { slug: 'leviathan', name: 'Leviathan', archetype: 'beast', style: 'melee', interval: 24 },
      { slug: 'sovereign', name: 'Tyrant', archetype: 'brute', style: 'melee', interval: 36 },
    ],
  },
];

function composeCleanEnemyName(
  prefix: string,
  speciesNoun: string,
  tier: EnemyDef['tier']
): string {
  const dedupeTokens = (raw: string[]): string[] => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const part of raw) {
      for (const word of part.trim().split(/\s+/)) {
        if (!word) continue;
        const norm = word.toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        out.push(word);
      }
    }
    return out;
  };

  const baseTokens = dedupeTokens([prefix, speciesNoun]);
  const baseName = baseTokens.join(' ');
  if (tier === 'common') return baseName;

  const suffixCandidates =
    tier === 'world_boss'
      ? ['Sovereign', 'Lord']
      : tier === 'boss'
        ? ['Overlord', 'Chief', 'Lord']
        : ['Veteran', 'Elder', 'Alpha'];

  for (const suffix of suffixCandidates) {
    const candidate = dedupeTokens([...baseTokens, suffix]).join(' ');
    if (candidate.length <= 24) {
      return candidate;
    }
  }
  return baseName;
}

const AFFIX_NAMES = [
  'vicious',
  'warded',
  'swift',
  'venomous',
  'arcane',
  'molten',
  'frostbound',
  'leeching',
  'unyielding',
  'abyssal',
] as const;

// Build 12 clean tier-scaled loot tables (1 per Material Tier T1..T12)
for (let tier = 1; tier <= 12; tier++) {
  const ladder = T12_LADDER_TABLES[tier - 1] ?? T12_LADDER_TABLES[0];
  const baseActive = computeBaseActiveGold(tier);
  const goldMin = Math.max(2, Math.round((baseActive / 60) * 0.8));
  const goldMax = Math.max(goldMin + 2, Math.round((baseActive / 45) * 1.15));
  const minRarity: ItemTierId = tier <= 2 ? 'poor' : tier <= 4 ? 'common' : tier <= 7 ? 'uncommon' : tier <= 10 ? 'rare' : 'epic';
  const maxRarity: ItemTierId = tier <= 2 ? 'uncommon' : tier <= 5 ? 'rare' : tier <= 8 ? 'epic' : tier <= 10 ? 'artifact' : 'transcendent';

  V100_ENEMY_LOOT_TABLES.push({
    id: `lt_v100_tier_${tier}`,
    goldRange: [goldMin, goldMax],
    fixedDrops: [
      { itemId: ladder.ingotItem, minQty: 1, maxQty: 2, weightOrChance: 1, tierRange: [minRarity, maxRarity] },
    ],
    rollCount: 1,
    rollingDrops: [
      { itemId: ladder.herbItem, minQty: 1, maxQty: 3, weightOrChance: 35, tierRange: [minRarity, maxRarity] },
      { itemId: ladder.cutGemItem, minQty: 1, maxQty: 2, weightOrChance: 25, tierRange: [minRarity, maxRarity] },
      { itemId: ladder.leatherItem, minQty: 1, maxQty: 2, weightOrChance: 25, tierRange: [minRarity, maxRarity] },
      { itemId: ladder.boltItem, minQty: 1, maxQty: 2, weightOrChance: 15, tierRange: [minRarity, maxRarity] },
    ],
  });
}

// Generate 13 regions × 13 canonical archetypes = 169 enemies (+ 20 non-v100 = 189 total!).
// Populate V100_RETIRED_ENEMY_ALIASES for all 351 retired filler IDs deterministically.
for (let bIdx = 0; bIdx < BIOME_TEMPLATES.length; bIdx++) {
  const biome = BIOME_TEMPLATES[bIdx];
  const regionSlug = biome.regionId.slice(0, 6);
  const regionList: ContentId[] = [];
  const totalInBiome = biome.prefixes.length * biome.species.length; // 40 original slots
  let seq = 0;

  for (let pIdx = 0; pIdx < biome.prefixes.length; pIdx++) {
    const prefix = biome.prefixes[pIdx];
    const keptSpecies = KEPT_PREFIX_SPECIES[pIdx] ?? [];
    for (let sIdx = 0; sIdx < biome.species.length; sIdx++) {
      const sp = biome.species[sIdx];
      const frac = totalInBiome > 1 ? seq / (totalInBiome - 1) : 0;
      const level = Math.max(
        1,
        Math.min(500, Math.round(biome.minLevel + frac * (biome.maxLevel - biome.minLevel)))
      );
      const id = `enemy_v1_${regionSlug}_${pIdx}_${sp.slug}`;
      seq += 1;

      if (!keptSpecies.includes(sIdx)) {
        // Fold retired filler mob into nearest kept same-region, same-species archetype
        const sameSpeciesKeptP = Object.entries(KEPT_PREFIX_SPECIES)
          .filter(([, sl]) => sl.includes(sIdx))
          .map(([pk]) => Number(pk));
        let bestP = sameSpeciesKeptP[0] ?? 0;
        let bestDist = Infinity;
        for (const kp of sameSpeciesKeptP) {
          const dist = Math.abs(kp - pIdx);
          if (dist < bestDist || (dist === bestDist && kp > bestP)) {
            bestDist = dist;
            bestP = kp;
          }
        }
        V100_RETIRED_ENEMY_ALIASES[id] = `enemy_v1_${regionSlug}_${bestP}_${sp.slug}`;
        continue;
      }

      const tier = getMaterialTierForLevel(level);
      const isWorldBoss = pIdx === biome.prefixes.length - 1 && sIdx === biome.species.length - 1;
      const isBoss = !isWorldBoss && pIdx === biome.prefixes.length - 1 && sIdx >= 3;
      const isElite = !isWorldBoss && !isBoss && (pIdx >= 5 || sIdx === 4);
      const enemyTier: EnemyDef['tier'] = isWorldBoss
        ? 'world_boss'
        : isBoss
          ? 'boss'
          : isElite
            ? 'elite'
            : 'common';

      const nameKey = `enemy.${id}.name`;
      V100_ENEMY_STRINGS[nameKey] = composeCleanEnemyName(prefix, sp.name, enemyTier);

      // Re-anchor HP / damage / armor via v1.1.0 Part 6 enemy curve formula
      const curveWT = Math.max(1, Math.min(10, Math.ceil((tier / 12) * 10)));
      const anchor = computeEnemyCurveAnchor({
        level,
        tier,
        activeWT: curveWT,
        mode: 'hunting_grounds',
        rank: enemyTier,
      });

      const rankHpMult = isWorldBoss ? 4.2 : isBoss ? 2.6 : isElite ? 1.55 : 1.0;
      const baseDef = Math.round((4 + level * 1.35) * (sp.archetype === 'guardian' ? 1.3 : 1.0));
      const xpReward = Math.round((16 + level * 8 + Math.pow(level, 1.35) * 0.7) * rankHpMult);

      const affixCount = isWorldBoss ? 3 : isBoss ? 2 : isElite ? 1 : 0;
      const affixes: string[] = [];
      for (let a = 0; a < affixCount; a++) {
        affixes.push(AFFIX_NAMES[(bIdx + pIdx + sIdx + a * 3) % AFFIX_NAMES.length]);
      }

      V100_ENEMIES.push({
        id,
        nameKey,
        imageKey: isWorldBoss || isBoss ? 'boss_slagheart_forgemaster' : biome.imageKey,
        tier: enemyTier,
        isInstancedBoss: isWorldBoss || isBoss,
        isElite,
        combatStyle: sp.style,
        level,
        maxHp: anchor.hpAnchor,
        attackIntervalTicks: sp.interval, // strictly % 6 === 0 (>= 6)
        stats: {
          attack: anchor.damageAnchor,
          strength: Math.round(anchor.damageAnchor * 0.95),
          defense: baseDef,
          armor: Math.round(anchor.armorAnchor * (sp.archetype === 'guardian' ? 1.3 : 1.0)),
          magicPower: sp.style === 'magic' ? Math.round(anchor.damageAnchor * 1.1) : 0,
          accuracy: 78 + Math.min(18, Math.floor(level / 25)),
          evasion: sp.archetype === 'skirmisher' ? 12 + Math.min(18, Math.floor(level / 25)) : 4,
          critChancePct: isWorldBoss ? 18 : isBoss ? 14 : isElite ? 10 : 6,
        },
        resistances: {
          physical: sp.archetype === 'guardian' ? 15 : 5,
          fire: biome.regionId === 'pyrepeak' ? 25 : 0,
          arcane: sp.style === 'magic' ? 20 : 0,
          poison: biome.regionId === 'fanghollow' ? 25 : 0,
          shadow: biome.regionId === 'umbra_reach' ? 25 : 0,
        },
        abilities: [],
        lootTableId: `lt_v100_tier_${tier}`,
        xpReward,
        classXpReward: Math.max(8, Math.round(xpReward * 0.5)),
        archetype: sp.archetype,
        affixes,
        factionId: biome.factionId,
        tierIndex: tier,
      });

      regionList.push(id);
    }
  }
  V100_ENEMY_IDS_BY_REGION[biome.regionId] = regionList;
}

export function resolveEnemyAlias(id: ContentId): ContentId {
  return V100_RETIRED_ENEMY_ALIASES[id] ?? id;
}
