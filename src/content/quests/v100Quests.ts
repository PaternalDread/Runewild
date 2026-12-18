import type { ContentId, QuestDef, StringTable } from '../../types/schema';
import { T12_LADDER_TABLES } from '../ladders/t12Ladders';
import { V100_ENEMY_IDS_BY_REGION } from '../enemies/v100Enemies';
import { V100_DUNGEONS } from '../dungeons/v100Dungeons';
import { computeQuestBountyGold } from '../../sim/v100Formulas';

export const V100_QUESTS: QuestDef[] = [];
export const V100_QUEST_STRINGS: StringTable = {};

interface FactionQuestMeta {
  factionId: ContentId;
  regionId: ContentId;
  npcId: ContentId;
  label: string;
  minLevel: number;
  baseTier: number;
  skillId: ContentId;
}

const FACTION_META: readonly FactionQuestMeta[] = [
  { factionId: 'valerian_crown', regionId: 'valerion_crownlands', npcId: 'npc_high_marshal_aldric', label: 'Valerian Crown', minLevel: 10, baseTier: 2, skillId: 'smithing' },
  { factionId: 'golden_ledger', regionId: 'hearthmeadow', npcId: 'npc_syndic_mira', label: 'Golden Ledger', minLevel: 20, baseTier: 3, skillId: 'cooking' },
  { factionId: 'verdant_circle', regionId: 'eldrath_canopy', npcId: 'npc_archdruid_lyra', label: 'Verdant Circle', minLevel: 40, baseTier: 4, skillId: 'woodcutting' },
  { factionId: 'ironhearth_guild', regionId: 'khaz_dweorg_hold', npcId: 'npc_forgelord_bram', label: 'Ironhearth Guild', minLevel: 65, baseTier: 5, skillId: 'mining' },
  { factionId: 'tidebound_concord', regionId: 'nereid_shoals', npcId: 'npc_tidecaller_neris', label: 'Tidebound Concord', minLevel: 95, baseTier: 6, skillId: 'fishing' },
  { factionId: 'clockwork_collegium', regionId: 'cogspire_enclave', npcId: 'npc_arch_artificer_vex', label: 'Clockwork Collegium', minLevel: 130, baseTier: 7, skillId: 'engineering' },
  { factionId: 'blightborn_swarm', regionId: 'fanghollow', npcId: 'npc_warden_fenrik', label: 'Briarwatch Wardens', minLevel: 170, baseTier: 8, skillId: 'herblore' },
  { factionId: 'ashclaw_vanguard', regionId: 'krag_gor_wastes', npcId: 'npc_warchief_korr', label: 'Ashclaw Vanguard', minLevel: 220, baseTier: 9, skillId: 'leatherworking' },
  { factionId: 'obsidian_drakeflight', regionId: 'pyrepeak', npcId: 'npc_flamekeeper_ignis', label: 'Obsidian Drakeflight', minLevel: 280, baseTier: 10, skillId: 'alchemy' },
  { factionId: 'crimson_pact', regionId: 'umbra_reach', npcId: 'npc_archon_seraphine', label: 'Crimson Pact', minLevel: 350, baseTier: 11, skillId: 'enchanting' },
];

function pickRegionEnemy(regionId: ContentId, index: number): ContentId {
  const pool = V100_ENEMY_IDS_BY_REGION[regionId];
  if (pool && pool.length > 0) {
    return pool[index % pool.length];
  }
  return 'enemy_briar_bowman';
}

// ---------------------------------------------------------------------------
// 1. Main Story Arc Chapters (24 quests spanning Lv 1..500 across Kaeldrin & Runewild)
// ---------------------------------------------------------------------------
const MAIN_ARC_TITLES = [
  'Echoes of the First Lattice',
  'Warden of the Birch Road',
  'Smelters of the Highland Spur',
  'Charter of the Crownlands',
  'Ledgers of Millbridge',
  'Whispers Beneath Heartwood',
  'Oaths of the Sun-Anvil',
  'Lanterns Over Coralspire',
  'The Orrery Resonance',
  'Spore-Shadow in Fanghollow',
  'Drums Across Ashclaw Steppe',
  'Embers of Caldera Khoros',
  'Mirror of Vespera Spire',
  'Beacons of the Threshold',
  'Ley-Fracture Reckoning',
  'Seal of the Second Age',
  'Sanctuary of the Runebound',
  'Tides of the Outer Rim',
  'Chronicle of the Ten Banners',
  'The Astral Convergence',
  'Crown of the Endless Deep',
  'Sovereign of the Rift',
  'Reforging the Seventh Seal',
  'Ascension of Kaeldrin',
];

for (let i = 0; i < MAIN_ARC_TITLES.length; i++) {
  const tier = Math.min(12, 1 + Math.floor(i / 2));
  const ladder = T12_LADDER_TABLES[tier - 1] ?? T12_LADDER_TABLES[0];
  const meta = FACTION_META[i % FACTION_META.length];
  const id = `quest_v1_main_${String(i + 1).padStart(2, '0')}`;
  const nameKey = `quest.${id}.name`;
  const descKey = `quest.${id}.desc`;
  const recLevel = Math.min(500, Math.max(5, Math.round(5 + i * 21)));
  const prevId = i > 0 ? `quest_v1_main_${String(i).padStart(2, '0')}` : undefined;
  const enemyId = pickRegionEnemy(meta.regionId, i * 3);

  V100_QUEST_STRINGS[nameKey] = MAIN_ARC_TITLES[i];
  V100_QUEST_STRINGS[descKey] = `Advance the chronicle of Kaeldrin in ${meta.label} territory by securing refined supplies and defeating hostile forces.`;

  V100_QUESTS.push({
    id,
    nameKey,
    descriptionKey: descKey,
    questKind: i % 2 === 0 ? 'kill' : 'craft',
    questline: 'main',
    chapterOrder: 10 + i,
    recommendedLevel: recLevel,
    giverNpcId: meta.npcId,
    factionId: meta.factionId,
    prerequisites: prevId ? [{ type: 'quest_complete', targetId: prevId, amount: 1 }] : [],
    objectives: [
      { id: `${id}_kill`, kind: 'kill', targetId: enemyId, requiredCount: 4 + (i % 5) },
      { id: `${id}_gather`, kind: 'gather', targetId: ladder.ingotItem, requiredCount: 2 + (tier % 4) },
    ],
    rewards: {
      xp: [
        { skillId: 'attack', amount: Math.round(140 * Math.pow(1.26, tier - 1)) },
        { skillId: meta.skillId, amount: Math.round(140 * Math.pow(1.26, tier - 1)) },
      ],
      gold: computeQuestBountyGold(tier),
      factionRep: 60 + tier * 20,
      items: [{ itemId: ladder.ingotItem, tier: tier >= 7 ? 'rare' : 'uncommon', qty: 3 }],
    },
    worldStateEffects: { [`main_chapter_${i + 1}_done`]: true },
  });
}

// ---------------------------------------------------------------------------
// 2. 10 Regional & Faction Chains (10 × 10 = 100 quests)
// ---------------------------------------------------------------------------
const FACTION_CHAPTER_VERBS = [
  'Scouting Dispatch',
  'Supply Caravan',
  'Border Patrol',
  'Artisan Commission',
  'Vanguard Cull',
  'Relic Recovery',
  'Citadel Provisions',
  'Champion Trial',
  'Sanctum Clearance',
  'Banner Sovereign',
];

for (let fIdx = 0; fIdx < FACTION_META.length; fIdx++) {
  const meta = FACTION_META[fIdx];
  for (let step = 0; step < 10; step++) {
    const tier = Math.min(12, Math.max(1, meta.baseTier - 1 + Math.floor(step / 2)));
    const ladder = T12_LADDER_TABLES[tier - 1] ?? T12_LADDER_TABLES[0];
    const id = `quest_v1_fac_${meta.factionId.slice(0, 6)}_${step + 1}`;
    const nameKey = `quest.${id}.name`;
    const descKey = `quest.${id}.desc`;
    const recLevel = Math.min(500, meta.minLevel + step * 18);
    const enemyId = pickRegionEnemy(meta.regionId, step * 4 + 1);
    const prevId = step > 0 ? `quest_v1_fac_${meta.factionId.slice(0, 6)}_${step}` : undefined;

    V100_QUEST_STRINGS[nameKey] = `${meta.label}: ${FACTION_CHAPTER_VERBS[step]}`;
    V100_QUEST_STRINGS[descKey] = `Serve ${meta.label} across regional strongholds to strengthen faction standing and earn curated bounties.`;

    V100_QUESTS.push({
      id,
      nameKey,
      descriptionKey: descKey,
      questKind: step % 3 === 1 ? 'gather' : step % 3 === 2 ? 'craft' : 'kill',
      questline: 'faction',
      chapterOrder: step + 1,
      recommendedLevel: recLevel,
      giverNpcId: meta.npcId,
      factionId: meta.factionId,
      prerequisites: prevId ? [{ type: 'quest_complete', targetId: prevId, amount: 1 }] : [],
      objectives:
        step % 3 === 1
          ? [{ id: `${id}_mat`, kind: 'gather', targetId: ladder.herbItem, requiredCount: 6 + step * 2 }]
          : step % 3 === 2
            ? [{ id: `${id}_ing`, kind: 'gather', targetId: ladder.ingotItem, requiredCount: 3 + step }]
            : [{ id: `${id}_foe`, kind: 'kill', targetId: enemyId, requiredCount: 5 + step }],
      rewards: {
        xp: [{ skillId: meta.skillId, amount: Math.round(110 * Math.pow(1.24, tier - 1)) }],
        gold: computeQuestBountyGold(tier),
        factionRep: 75 + step * 25,
        items: [{ itemId: ladder.cutGemItem, tier: tier >= 8 ? 'rare' : 'uncommon', qty: 2 }],
      },
    });
  }
}

// ---------------------------------------------------------------------------
// 3. NPC Story & Choice Arcs (13 NPCs × 3 quests = 39 quests)
// ---------------------------------------------------------------------------
const ALL_NPCS: readonly { npcId: ContentId; factionId: ContentId; regionId: ContentId; title: string; baseTier: number }[] = [
  { npcId: 'npc_quartermaster_bren', factionId: 'valerian_crown', regionId: 'oakhaven_reach', title: 'Bren', baseTier: 1 },
  { npcId: 'npc_elder_torin', factionId: 'ironhearth_guild', regionId: 'ironcrag_foothills', title: 'Torin', baseTier: 2 },
  { npcId: 'npc_class_master', factionId: 'valerian_crown', regionId: 'oakhaven_reach', title: 'Grand Arbiter', baseTier: 3 },
  ...FACTION_META.map((m) => ({
    npcId: m.npcId,
    factionId: m.factionId,
    regionId: m.regionId,
    title: m.label.split(' ')[0],
    baseTier: m.baseTier,
  })),
];

const NPC_ARC_PARTS = ['First Favor', 'Crossroads Choice', 'Sworn Compact'];

for (let nIdx = 0; nIdx < ALL_NPCS.length; nIdx++) {
  const npc = ALL_NPCS[nIdx];
  for (let p = 0; p < 3; p++) {
    const tier = Math.min(12, npc.baseTier + p);
    const ladder = T12_LADDER_TABLES[tier - 1] ?? T12_LADDER_TABLES[0];
    const id = `quest_v1_npc_${nIdx + 1}_${p + 1}`;
    const nameKey = `quest.${id}.name`;
    const descKey = `quest.${id}.desc`;
    const enemyId = pickRegionEnemy(npc.regionId, p * 5 + 2);

    V100_QUEST_STRINGS[nameKey] = `${npc.title}'s ${NPC_ARC_PARTS[p]}`;
    V100_QUEST_STRINGS[descKey] = `Aid ${npc.title} in a personal chronicle that shapes standing across the anchor realms.`;

    V100_QUESTS.push({
      id,
      nameKey,
      descriptionKey: descKey,
      questKind: p === 1 ? 'explore' : p === 2 ? 'kill' : 'gather',
      questline: 'side',
      recommendedLevel: Math.min(480, tier * 34),
      giverNpcId: npc.npcId,
      factionId: npc.factionId,
      prerequisites: p > 0 ? [{ type: 'quest_complete', targetId: `quest_v1_npc_${nIdx + 1}_${p}`, amount: 1 }] : [],
      objectives:
        p === 2
          ? [{ id: `${id}_obj`, kind: 'kill', targetId: enemyId, requiredCount: 4 + p * 2 }]
          : [{ id: `${id}_obj`, kind: 'gather', targetId: ladder.plankItem, requiredCount: 4 + p * 2 }],
      rewards: {
        xp: [{ skillId: 'diplomacy', amount: Math.round(125 * Math.pow(1.24, tier - 1)) }],
        gold: computeQuestBountyGold(tier),
        factionRep: 80 + p * 40,
        items: [],
      },
    });
  }
}

// ---------------------------------------------------------------------------
// 4. Dungeon & Raid Expeditions (27 quests covering v1.0.0 Dungeons & all 6 Raids)
// ---------------------------------------------------------------------------
const FEATURED_DUNGEONS = [
  ...V100_DUNGEONS.filter((d) => !d.isRaid).slice(0, 21),
  ...V100_DUNGEONS.filter((d) => d.isRaid),
];

for (let dIdx = 0; dIdx < FEATURED_DUNGEONS.length; dIdx++) {
  const d = FEATURED_DUNGEONS[dIdx];
  const tier = d.tierIndex ?? Math.min(12, Math.max(1, Math.ceil(d.recommendedLevel / 40)));
  const meta = FACTION_META.find((m) => m.regionId === d.regionId) ?? FACTION_META[0];
  const id = `quest_v1_delve_${String(dIdx + 1).padStart(2, '0')}`;
  const nameKey = `quest.${id}.name`;
  const descKey = `quest.${id}.desc`;

  V100_QUEST_STRINGS[nameKey] = d.isRaid
    ? `Raid Charter: Vanguard Assault ${dIdx - 20}`
    : `Delve Contract: Sector Expedition ${dIdx + 1}`;
  V100_QUEST_STRINGS[descKey] = d.isRaid
    ? 'Assemble a full party of 4 to 8 adventurers and conquer every phase of the sovereign raid stronghold.'
    : 'Breach the branching dungeon corridors, clear its guardians, and claim the completion vault.';

  V100_QUESTS.push({
    id,
    nameKey,
    descriptionKey: descKey,
    questKind: 'explore',
    questline: d.isRaid ? 'main' : 'side',
    recommendedLevel: d.recommendedLevel,
    giverNpcId: meta.npcId,
    factionId: meta.factionId,
    prerequisites: [],
    objectives: [
      { id: `${id}_clear`, kind: 'explore', targetId: d.id, requiredCount: 1 },
    ],
    rewards: {
      xp: [{ skillId: 'combat_tactics', amount: Math.round(200 * Math.pow(1.26, tier - 1)) }],
      gold: Math.round(computeQuestBountyGold(tier) * (d.isRaid ? 2.2 : 1.35)),
      factionRep: d.isRaid ? 300 : 120,
      items: [],
    },
  });
}

// ---------------------------------------------------------------------------
// 5. Daily-Reset Reputation Quests (20 daily quests — 2 per faction, rollback-guarded)
// ---------------------------------------------------------------------------
for (let fIdx = 0; fIdx < FACTION_META.length; fIdx++) {
  const meta = FACTION_META[fIdx];
  const tier = Math.min(12, meta.baseTier);
  const ladder = T12_LADDER_TABLES[tier - 1] ?? T12_LADDER_TABLES[0];
  const enemyId = pickRegionEnemy(meta.regionId, 2);

  // Daily 1: Combat Bounty
  const dKillId = `quest_v1_daily_${meta.factionId.slice(0, 6)}_bounty`;
  V100_QUEST_STRINGS[`quest.${dKillId}.name`] = `Daily Bounty: ${meta.label} Watch`;
  V100_QUEST_STRINGS[`quest.${dKillId}.desc`] = `Clear regional threats for ${meta.label}. Resets once per in-world day.`;
  V100_QUESTS.push({
    id: dKillId,
    nameKey: `quest.${dKillId}.name`,
    descriptionKey: `quest.${dKillId}.desc`,
    questKind: 'kill',
    questline: 'faction',
    isDaily: true,
    recommendedLevel: meta.minLevel,
    giverNpcId: meta.npcId,
    factionId: meta.factionId,
    prerequisites: [],
    objectives: [{ id: `${dKillId}_kill`, kind: 'kill', targetId: enemyId, requiredCount: 5 }],
    rewards: {
      xp: [{ skillId: 'attack', amount: Math.round(90 * Math.pow(1.22, tier - 1)) }],
      gold: computeQuestBountyGold(tier),
      factionRep: 100,
      items: [],
    },
  });

  // Daily 2: Artisan Provisioning
  const dMatId = `quest_v1_daily_${meta.factionId.slice(0, 6)}_supply`;
  V100_QUEST_STRINGS[`quest.${dMatId}.name`] = `Daily Requisition: ${meta.label} Stores`;
  V100_QUEST_STRINGS[`quest.${dMatId}.desc`] = `Deliver regional resources to ${meta.label} quartermasters. Resets once per in-world day.`;
  V100_QUESTS.push({
    id: dMatId,
    nameKey: `quest.${dMatId}.name`,
    descriptionKey: `quest.${dMatId}.desc`,
    questKind: 'gather',
    questline: 'faction',
    isDaily: true,
    recommendedLevel: meta.minLevel,
    giverNpcId: meta.npcId,
    factionId: meta.factionId,
    prerequisites: [],
    objectives: [{ id: `${dMatId}_gather`, kind: 'gather', targetId: ladder.ingotItem, requiredCount: 3 }],
    rewards: {
      xp: [{ skillId: meta.skillId, amount: Math.round(90 * Math.pow(1.22, tier - 1)) }],
      gold: computeQuestBountyGold(tier),
      factionRep: 100,
      items: [],
    },
  });
}
