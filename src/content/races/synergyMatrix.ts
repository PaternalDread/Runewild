import type { ContentId } from '../../types/schema';

export interface RaceClassSynergyDef {
  id: string;
  raceId: ContentId;
  classId: ContentId;
  title: string;
  summary: string;
  statMods: {
    maxHp?: number;
    attack?: number;
    strength?: number;
    defense?: number;
    armor?: number;
    magicPower?: number;
    accuracyPct?: number;
    evasionPct?: number;
    critChancePct?: number;
    blockPct?: number;
    cooldownReductionPct?: number;
    lifestealPct?: number;
  };
  skillXpBonuses: { skillId: ContentId; xpPct: number; qsBonus?: number }[];
  craftingQsBonus: number;
}

// Preserved 100% verbatim from MVP so every shipped test & character preview stays identical
const MVP_SYNERGIES: readonly [string, RaceClassSynergyDef][] = [
  [
    'valeri:warrior',
    {
      id: 'syn_valeri_warrior',
      raceId: 'valeri',
      classId: 'warrior',
      title: 'Crown Vanguard',
      summary: '+4 Attack, +5% Accuracy, +4% Attack/Defense XP, +0.04 Crafting QS',
      statMods: {
        attack: 4,
        accuracyPct: 5,
      },
      skillXpBonuses: [
        { skillId: 'attack', xpPct: 4 },
        { skillId: 'defense', xpPct: 4 },
      ],
      craftingQsBonus: 0.04,
    },
  ],
  [
    'valeri:mage',
    {
      id: 'syn_valeri_mage',
      raceId: 'valeri',
      classId: 'mage',
      title: 'Academy Arcanist',
      summary: '+5 Magic Power, +8% Cooldown Reduction, +5% Attack/Cooking XP, +0.04 QS',
      statMods: {
        magicPower: 5,
        cooldownReductionPct: 8,
      },
      skillXpBonuses: [
        { skillId: 'attack', xpPct: 5 },
        { skillId: 'cooking', xpPct: 5 },
      ],
      craftingQsBonus: 0.04,
    },
  ],
  [
    'dweorg:warrior',
    {
      id: 'syn_dweorg_warrior',
      raceId: 'dweorg',
      classId: 'warrior',
      title: 'Ironcrag Bastion',
      summary: '+10 Max HP, +10 Armor, +6% Block, +5% Defense/Smithing XP',
      statMods: {
        maxHp: 10,
        armor: 10,
        blockPct: 6,
      },
      skillXpBonuses: [
        { skillId: 'defense', xpPct: 5 },
        { skillId: 'smithing', xpPct: 5 },
      ],
      craftingQsBonus: 0.03,
    },
  ],
  [
    'dweorg:mage',
    {
      id: 'syn_dweorg_mage',
      raceId: 'dweorg',
      classId: 'mage',
      title: 'Ironcrag Runesmith',
      summary: '+8 Armor, +6 Magic Power, +5% Mining/Smithing XP, +0.08 Smithing QS',
      statMods: {
        armor: 8,
        magicPower: 6,
      },
      skillXpBonuses: [
        { skillId: 'mining', xpPct: 5 },
        { skillId: 'smithing', xpPct: 5, qsBonus: 0.08 },
      ],
      craftingQsBonus: 0.04,
    },
  ],
];

interface RaceSynergyTheme {
  id: ContentId;
  epithet: string;
  stats: RaceClassSynergyDef['statMods'];
  skillId: ContentId;
  skillLabel: string;
  qs: number;
}

interface ClassSynergyTheme {
  id: ContentId;
  noun: string;
  stats: RaceClassSynergyDef['statMods'];
  skillId: ContentId;
  skillLabel: string;
}

const RACE_THEMES: readonly RaceSynergyTheme[] = [
  { id: 'valeri', epithet: 'Crown', stats: { attack: 3, accuracyPct: 4 }, skillId: 'diplomacy', skillLabel: 'Diplomacy', qs: 0.04 },
  { id: 'dweorg', epithet: 'Ironcrag', stats: { maxHp: 12, armor: 6 }, skillId: 'smithing', skillLabel: 'Smithing', qs: 0.06 },
  { id: 'sylvani', epithet: 'Sylvan', stats: { evasionPct: 5, cooldownReductionPct: 5 }, skillId: 'herbalism', skillLabel: 'Herbalism', qs: 0.04 },
  { id: 'gruum', epithet: 'Bloodtusk', stats: { strength: 5, maxHp: 12 }, skillId: 'combat_tactics', skillLabel: 'Combat Tactics', qs: 0.03 },
  { id: 'lumen', epithet: 'Hearthbound', stats: { evasionPct: 6, critChancePct: 4 }, skillId: 'cooking', skillLabel: 'Cooking', qs: 0.06 },
  { id: 'lycanth', epithet: 'Wildhunt', stats: { attack: 4, evasionPct: 5 }, skillId: 'tracking', skillLabel: 'Tracking', qs: 0.04 },
  { id: 'drakoni', epithet: 'Wyrmblood', stats: { strength: 4, magicPower: 5, armor: 4 }, skillId: 'enchanting', skillLabel: 'Enchanting', qs: 0.05 },
  { id: 'vaelborn', epithet: 'Riftbound', stats: { magicPower: 6, cooldownReductionPct: 5 }, skillId: 'hexcraft', skillLabel: 'Hexcraft', qs: 0.04 },
  { id: 'ironbound', epithet: 'Clockwork', stats: { maxHp: 14, armor: 7 }, skillId: 'engineering', skillLabel: 'Engineering', qs: 0.06 },
  { id: 'pelagic', epithet: 'Tideborn', stats: { accuracyPct: 5, magicPower: 4 }, skillId: 'sailing', skillLabel: 'Sailing', qs: 0.04 },
];

const CLASS_THEMES: readonly ClassSynergyTheme[] = [
  { id: 'warrior', noun: 'Vanguard', stats: { attack: 4, armor: 3 }, skillId: 'melee', skillLabel: 'Melee' },
  { id: 'mage', noun: 'Arcanist', stats: { magicPower: 6, cooldownReductionPct: 4 }, skillId: 'arcana', skillLabel: 'Arcana' },
  { id: 'guardian', noun: 'Bulwark', stats: { armor: 6, blockPct: 6 }, skillId: 'shield', skillLabel: 'Shield' },
  { id: 'berserker', noun: 'Ravager', stats: { strength: 6, lifestealPct: 3 }, skillId: 'axes', skillLabel: 'Axes' },
  { id: 'paladin', noun: 'Templar', stats: { maxHp: 12, armor: 5 }, skillId: 'religion', skillLabel: 'Religion' },
  { id: 'monk', noun: 'Ascetic', stats: { evasionPct: 6, attack: 3 }, skillId: 'unarmed', skillLabel: 'Unarmed' },
  { id: 'duelist', noun: 'Fencer', stats: { critChancePct: 5, evasionPct: 5 }, skillId: 'dueling', skillLabel: 'Dueling' },
  { id: 'ranger', noun: 'Strider', stats: { accuracyPct: 6, critChancePct: 4 }, skillId: 'archery', skillLabel: 'Archery' },
  { id: 'marksman', noun: 'Deadeye', stats: { accuracyPct: 7, attack: 4 }, skillId: 'crossbow', skillLabel: 'Crossbow' },
  { id: 'lancer', noun: 'Dragoon', stats: { strength: 5, armor: 4 }, skillId: 'polearms', skillLabel: 'Polearms' },
  { id: 'warlock', noun: 'Pactbinder', stats: { magicPower: 6, lifestealPct: 3 }, skillId: 'demonology', skillLabel: 'Demonology' },
  { id: 'necromancer', noun: 'Soulbinder', stats: { magicPower: 6, maxHp: 10 }, skillId: 'necromancy', skillLabel: 'Necromancy' },
  { id: 'cleric', noun: 'Lightbearer', stats: { maxHp: 12, magicPower: 5 }, skillId: 'medicine', skillLabel: 'Medicine' },
  { id: 'druid', noun: 'Grovekeeper', stats: { magicPower: 5, evasionPct: 4 }, skillId: 'druidism', skillLabel: 'Druidism' },
  { id: 'shaman', noun: 'Stormspeaker', stats: { magicPower: 5, armor: 4 }, skillId: 'shamanism', skillLabel: 'Shamanism' },
  { id: 'spellblade', noun: 'Runeblade', stats: { attack: 4, magicPower: 5 }, skillId: 'runecrafting', skillLabel: 'Runecrafting' },
  { id: 'beastmaster', noun: 'Packcaller', stats: { attack: 4, maxHp: 12 }, skillId: 'animal_handling', skillLabel: 'Animal Handling' },
  { id: 'bard', noun: 'Skald', stats: { cooldownReductionPct: 5, critChancePct: 4 }, skillId: 'lore', skillLabel: 'Lore' },
  { id: 'artificer', noun: 'Machinist', stats: { armor: 5, cooldownReductionPct: 4 }, skillId: 'artificing', skillLabel: 'Artificing' },
  { id: 'assassin', noun: 'Shadowblade', stats: { critChancePct: 6, evasionPct: 5 }, skillId: 'stealth', skillLabel: 'Stealth' },
];

const PEAK_PAIRINGS: Record<
  string,
  { title: string; bonusStat: Partial<RaceClassSynergyDef['statMods']>; bonusQs?: number }
> = {
  'valeri:paladin': { title: 'Oathsworn Sovereign', bonusStat: { armor: 4, maxHp: 10 } },
  'valeri:duelist': { title: 'Court Blade', bonusStat: { critChancePct: 4, evasionPct: 3 } },
  'valeri:bard': { title: 'Imperial Chronicler', bonusStat: { cooldownReductionPct: 4 } },
  'dweorg:guardian': { title: 'Deephold Aegis', bonusStat: { blockPct: 6, armor: 5 }, bonusQs: 0.04 },
  'dweorg:berserker': { title: 'Anvilbreaker', bonusStat: { strength: 5, maxHp: 10 } },
  'dweorg:artificer': { title: 'Forge-Architect', bonusStat: { armor: 4, cooldownReductionPct: 4 }, bonusQs: 0.06 },
  'sylvani:ranger': { title: 'Silverleaf Archer', bonusStat: { accuracyPct: 5, critChancePct: 4 } },
  'sylvani:druid': { title: 'Starwood Archdruid', bonusStat: { magicPower: 6, cooldownReductionPct: 4 } },
  'sylvani:mage': { title: 'Highborne Weaver', bonusStat: { magicPower: 6, cooldownReductionPct: 5 } },
  'sylvani:spellblade': { title: 'Moonveil Bladesinger', bonusStat: { evasionPct: 4, magicPower: 4 } },
  'gruum:berserker': { title: 'Warchief Ravager', bonusStat: { strength: 6, lifestealPct: 3 } },
  'gruum:warrior': { title: 'Ironjaw Warlord', bonusStat: { strength: 5, maxHp: 12 } },
  'gruum:shaman': { title: 'Ash-Speaker', bonusStat: { magicPower: 5, strength: 4 } },
  'lumen:assassin': { title: 'Whisperfoot Cutthroat', bonusStat: { evasionPct: 5, critChancePct: 4 } },
  'lumen:bard': { title: 'Tavern Virtuoso', bonusStat: { cooldownReductionPct: 5, evasionPct: 4 }, bonusQs: 0.04 },
  'lumen:ranger': { title: 'Bramble Scout', bonusStat: { accuracyPct: 5, evasionPct: 4 } },
  'lycanth:beastmaster': { title: 'Alpha Packmaster', bonusStat: { attack: 5, maxHp: 12 } },
  'lycanth:ranger': { title: 'Apex Stalker', bonusStat: { critChancePct: 5, accuracyPct: 4 } },
  'lycanth:druid': { title: 'Moonfang Shifter', bonusStat: { strength: 5, evasionPct: 4 } },
  'drakoni:spellblade': { title: 'Dragonfire Runeblade', bonusStat: { magicPower: 5, strength: 4 } },
  'drakoni:paladin': { title: 'Draconic Exemplar', bonusStat: { armor: 5, maxHp: 12 } },
  'drakoni:lancer': { title: 'Skyscale Dragoon', bonusStat: { strength: 5, accuracyPct: 4 } },
  'vaelborn:warlock': { title: 'Rift Sovereign', bonusStat: { magicPower: 7, lifestealPct: 3 } },
  'vaelborn:necromancer': { title: 'Void Lichborn', bonusStat: { magicPower: 6, cooldownReductionPct: 4 } },
  'vaelborn:assassin': { title: 'Umbral Phantom', bonusStat: { critChancePct: 5, cooldownReductionPct: 4 } },
  'ironbound:artificer': { title: 'Prime Automaton', bonusStat: { armor: 6, cooldownReductionPct: 4 }, bonusQs: 0.06 },
  'ironbound:guardian': { title: 'Living Bastion', bonusStat: { armor: 7, blockPct: 6 } },
  'ironbound:marksman': { title: 'Siege-Engine', bonusStat: { accuracyPct: 6, armor: 4 } },
  'pelagic:shaman': { title: 'Abyssal Tidecaller', bonusStat: { magicPower: 6, cooldownReductionPct: 4 } },
  'pelagic:marksman': { title: 'Harpoon Deadeye', bonusStat: { accuracyPct: 6, critChancePct: 4 } },
  'pelagic:cleric': { title: 'Coral Cantor', bonusStat: { maxHp: 12, magicPower: 5 } },
};

const STAT_LABELS: Record<keyof RaceClassSynergyDef['statMods'], [string, string]> = {
  maxHp: ['Max HP', ''],
  attack: ['Attack', ''],
  strength: ['Strength', ''],
  defense: ['Defense', ''],
  armor: ['Armor', ''],
  magicPower: ['Magic Power', ''],
  accuracyPct: ['Accuracy', '%'],
  evasionPct: ['Evasion', '%'],
  critChancePct: ['Crit', '%'],
  blockPct: ['Block', '%'],
  cooldownReductionPct: ['CDR', '%'],
  lifestealPct: ['Lifesteal', '%'],
};

function mergeStats(
  ...parts: Partial<RaceClassSynergyDef['statMods']>[]
): RaceClassSynergyDef['statMods'] {
  const out: RaceClassSynergyDef['statMods'] = {};
  for (const part of parts) {
    for (const key of Object.keys(part) as (keyof RaceClassSynergyDef['statMods'])[]) {
      const val = part[key];
      if (val && val > 0) {
        out[key] = (out[key] ?? 0) + val;
      }
    }
  }
  return out;
}

function formatSynergySummary(
  stats: RaceClassSynergyDef['statMods'],
  skills: { skillLabel: string; xpPct: number }[],
  qs: number
): string {
  const parts: string[] = [];
  for (const key of Object.keys(stats) as (keyof RaceClassSynergyDef['statMods'])[]) {
    const val = stats[key];
    if (!val) continue;
    const [label, suffix] = STAT_LABELS[key];
    parts.push(`+${val}${suffix} ${label}`);
  }
  for (const sk of skills) {
    parts.push(`+${sk.xpPct}% ${sk.skillLabel} XP`);
  }
  if (qs > 0) {
    parts.push(`+${qs.toFixed(2)} Crafting QS`);
  }
  return parts.join(', ');
}

export function buildRaceClassSynergies(): Record<string, RaceClassSynergyDef> {
  const map: Record<string, RaceClassSynergyDef> = {};
  for (const [key, def] of MVP_SYNERGIES) {
    map[key] = def;
  }

  for (const race of RACE_THEMES) {
    for (const cls of CLASS_THEMES) {
      const key = `${race.id}:${cls.id}`;
      if (map[key]) continue;

      const peak = PEAK_PAIRINGS[key];
      const stats = mergeStats(race.stats, cls.stats, peak?.bonusStat ?? {});
      const qs = Math.round((race.qs + (peak?.bonusQs ?? 0)) * 100) / 100;
      const xpBoost = peak ? 6 : 5;

      const skillXpBonuses: { skillId: ContentId; xpPct: number; qsBonus?: number }[] =
        race.skillId === cls.skillId
          ? [{ skillId: race.skillId, xpPct: xpBoost + 3 }]
          : [
              { skillId: race.skillId, xpPct: xpBoost },
              { skillId: cls.skillId, xpPct: xpBoost },
            ];
      const skillLabels =
        race.skillId === cls.skillId
          ? [{ skillLabel: race.skillLabel, xpPct: xpBoost + 3 }]
          : [
              { skillLabel: race.skillLabel, xpPct: xpBoost },
              { skillLabel: cls.skillLabel, xpPct: xpBoost },
            ];

      map[key] = {
        id: `syn_${race.id}_${cls.id}`,
        raceId: race.id,
        classId: cls.id,
        title: peak ? peak.title : `${race.epithet} ${cls.noun}`,
        summary: formatSynergySummary(stats, skillLabels, qs),
        statMods: stats,
        skillXpBonuses,
        craftingQsBonus: qs,
      };
    }
  }

  return map;
}
