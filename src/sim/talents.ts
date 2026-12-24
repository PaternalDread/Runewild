import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  CharacterTalentState,
  ClassDef,
  ContentId,
  DevTalentPresetId,
  Modifier,
  SimEvent,
  SkillCategory,
  TalentAllocationMap,
  TalentBlueprint,
  TalentLoadoutKey,
  TalentNodeDef,
  TalentNodeKind,
  TalentPassiveLaneTag,
  TalentPoolKind,
  TalentProcEffect,
  TalentResourceReservePerk,
  TalentTree3ScopeKey,
  TalentTreeDef,
  TalentTreeSlot,
} from '../types/schema';

// ============================================================================
// RUNEWILD v1.1.0 — PART 4 OF 6: Lv500 3-TREE TALENTS, BLUEPRINTS & RESPECS
// Pure, deterministic simulation module (0 I/O, 0 DOM, 0 timers, 0 Math.random)
// ============================================================================

export const TALENT_GRID_ROWS = 10 as const;
export const TALENT_GRID_COLS = 4 as const;
export const TALENT_POINTS_PER_ROW = 5 as const;
export const TALENT_MAX_CLASS_LEVEL = 500 as const;
export const TALENT_ACTIVE_ABILITY_SLOT_CAP = 8 as const;

export const COMBAT_TALENT_MILESTONES = [100, 200, 300, 500] as const;
export const MASTERY_TALENT_MILESTONES = [100, 200, 300, 400, 500] as const;

export const V103_TREE3_TAG_FALLBACKS: Readonly<Record<TalentTree3ScopeKey, readonly string[]>> =
  Object.freeze({
    guile_trade: Object.freeze([
      'guile',
      'trade',
      'rogue',
      'thieving',
      'bartering',
      'stealth',
      'merchandising',
      'appraisal',
      'smuggling',
    ]),
    lore_exploration: Object.freeze([
      'lore',
      'exploration',
      'social',
      'archaeology',
      'cartography',
      'diplomacy',
      'scholarship',
      'scouting',
      'navigation',
    ]),
    science_medicine: Object.freeze([
      'science',
      'medicine',
      'support',
      'first_aid',
      'herbalism',
      'alchemy',
      'anatomy',
      'apothecary',
      'surgery',
    ]),
    crafting_gathering: Object.freeze([
      'crafting',
      'gathering',
      'processing',
      'magic',
      'mining',
      'smithing',
      'woodcutting',
      'carpentry',
      'fishing',
      'cooking',
      'foraging',
      'farming',
      'tailoring',
      'leatherworking',
      'jewelcrafting',
      'runecrafting',
      'enchanting',
    ]),
    combat_utility: Object.freeze([
      'combat',
      'utility',
      'tactics',
      'survival',
      'slayer',
      'defense',
      'attack',
      'strength',
      'constitution',
      'ranged',
      'magic_combat',
    ]),
  });

export interface Tree3DynamicScopeResolution {
  scopeKey: TalentTree3ScopeKey;
  label: string;
  categories: SkillCategory[];
  skillIds: ContentId[];
  matchedTags: string[];
  usedFallbackTags: boolean;
}

export interface TalentPoolSummary {
  classLevel: number;
  combatTotal: number;
  combatSpent: number;
  combatPreservedGeneric: number;
  combatAvailable: number;
  masteryTotal: number;
  masterySpent: number;
  masteryPreservedGeneric: number;
  masteryAvailable: number;
  tree1Spent: number;
  tree2Spent: number;
  tree3Spent: number;
}

export interface TalentCombatStatBonus {
  maxHp: number;
  attack: number;
  strength: number;
  defense: number;
  armor: number;
  magicPower: number;
  luck: number;
  critChancePct: number;
  accuracyPct: number;
  evasionPct: number;
  cooldownReductionPct: number;
  lifestealPct: number;
}

export interface TalentSkillBonusSummary {
  speedPct: number;
  yieldPct: number;
  xpPct: number;
  qsBonus: number;
}

export interface SaveBlueprintResult {
  ok: boolean;
  needsOverwriteConfirm?: boolean;
  warning?: string;
  blueprint?: TalentBlueprint;
}

// ----------------------------------------------------------------------------
// 1. VERIFIED DUAL-POOL POINT MATH (Lv 1–500)
// ----------------------------------------------------------------------------

/**
 * Combat Talent Pool (Trees 1 & 2 shared; 160 total at Lv 500):
 * - Lv 1–100:   1 pt per 2 levels (50 at Lv 100)
 * - Lv 101–300: 1 pt per 3 levels above 100 (66 at Lv 300)
 * - Lv 301–500: 1 pt per 5 levels above 300 (40 at Lv 500)
 * - Milestones: [100, 200, 300, 500] grant +1 each (4 at Lv 500)
 * Verified anchors: (1)=0, (100)=51, (300)=119, (500)=160
 */
export function getCombatPoints(classLevel: number): number {
  const lv = Math.max(
    1,
    Math.min(TALENT_MAX_CLASS_LEVEL, Math.floor(Number.isFinite(classLevel) ? classLevel : 1))
  );
  const band1 = Math.floor(Math.min(lv, 100) / 2);
  const band2 = Math.floor(Math.max(0, Math.min(lv, 300) - 100) / 3);
  const band3 = Math.floor(Math.max(0, Math.min(lv, 500) - 300) / 5);
  let milestones = 0;
  for (let i = 0; i < COMBAT_TALENT_MILESTONES.length; i++) {
    if (lv >= COMBAT_TALENT_MILESTONES[i]) milestones += 1;
  }
  return band1 + band2 + band3 + milestones;
}

/**
 * Mastery Talent Pool (Tree 3 independent; 60 total at Lv 500):
 * - 1 pt per 10 levels (50 at Lv 500)
 * - Milestones: [100, 200, 300, 400, 500] grant +2 each (10 at Lv 500)
 * Verified anchor: (500)=60
 */
export function getMasteryPoints(classLevel: number): number {
  const lv = Math.max(
    1,
    Math.min(TALENT_MAX_CLASS_LEVEL, Math.floor(Number.isFinite(classLevel) ? classLevel : 1))
  );
  const base = Math.floor(lv / 10);
  let milestones = 0;
  for (let i = 0; i < MASTERY_TALENT_MILESTONES.length; i++) {
    if (lv >= MASTERY_TALENT_MILESTONES[i]) milestones += 2;
  }
  return base + milestones;
}

// ----------------------------------------------------------------------------
// 2. TREE 3 DYNAMIC LIVE-REGISTRY LOOKUP (WITH v1.0.3 TAG FALLBACKS)
// ----------------------------------------------------------------------------

const tree3ScopeCache = new WeakMap<
  ContentRegistry,
  Record<TalentTree3ScopeKey, Tree3DynamicScopeResolution>
>();

const SCOPE_CATEGORY_MAP: Readonly<
  Record<TalentTree3ScopeKey, { label: string; categories: SkillCategory[] }>
> = {
  guile_trade: { label: 'Guile & Trade', categories: ['rogue'] },
  lore_exploration: { label: 'Lore & Exploration', categories: ['social'] },
  science_medicine: { label: 'Science & Medicine', categories: ['support'] },
  crafting_gathering: {
    label: 'Crafting & Gathering',
    categories: ['gathering', 'processing', 'magic'],
  },
  combat_utility: { label: 'Combat Utility', categories: ['combat'] },
};

export function resolveTree3DynamicScopes(
  registry: ContentRegistry = contentRegistry
): Record<TalentTree3ScopeKey, Tree3DynamicScopeResolution> {
  const cached = tree3ScopeCache.get(registry);
  if (cached) return cached;

  const allSkills = registry.skills.all();
  const result = {} as Record<TalentTree3ScopeKey, Tree3DynamicScopeResolution>;
  const scopeKeys: TalentTree3ScopeKey[] = [
    'guile_trade',
    'lore_exploration',
    'science_medicine',
    'crafting_gathering',
    'combat_utility',
  ];

  for (let s = 0; s < scopeKeys.length; s++) {
    const key = scopeKeys[s];
    const meta = SCOPE_CATEGORY_MAP[key];
    const fallbackTags = V103_TREE3_TAG_FALLBACKS[key];
    const catSet = new Set<SkillCategory>(meta.categories);
    const skillIds: ContentId[] = [];
    const matchedTagSet = new Set<string>();

    // Primary live-registry lookup by category + skill id/tag tokens
    for (let i = 0; i < allSkills.length; i++) {
      const sk = allSkills[i];
      const byCat = catSet.has(sk.category);
      const idLower = sk.id.toLowerCase();
      const matchedFallback = fallbackTags.find((tag) => idLower.includes(tag));
      if (byCat || matchedFallback) {
        skillIds.push(sk.id);
        matchedTagSet.add(sk.category);
        if (matchedFallback) matchedTagSet.add(matchedFallback);
      }
    }

    // Fallback to v1.0.3 tag vocabulary if custom/mocked registry has no matching skills
    const usedFallbackTags = skillIds.length === 0;
    if (usedFallbackTags) {
      for (let t = 0; t < fallbackTags.length; t++) {
        matchedTagSet.add(fallbackTags[t]);
      }
    }

    result[key] = {
      scopeKey: key,
      label: meta.label,
      categories: [...meta.categories],
      skillIds,
      matchedTags: Array.from(matchedTagSet),
      usedFallbackTags,
    };
  }

  tree3ScopeCache.set(registry, result);
  return result;
}

// ----------------------------------------------------------------------------
// 3. DETERMINISTIC 3-TREE GENERATOR (ALL 20 CLASSES, 10 ROWS x 4 COLS)
// ----------------------------------------------------------------------------

const classTreesCache = new WeakMap<ContentRegistry, Map<ContentId, TalentTreeDef[]>>();
const classNodeIndexCache = new WeakMap<
  ContentRegistry,
  Map<ContentId, Map<ContentId, TalentNodeDef>>
>();

function getNodeKindAndMaxRanks(row: number, col: number): { kind: TalentNodeKind; maxRanks: number } {
  // Row 10: 2 Notables (0/3) + 2 Keystones (0/1)
  if (row === 10) {
    if (col === 2 || col === 3) {
      return { kind: 'keystone', maxRanks: 1 };
    }
    return { kind: 'notable', maxRanks: 3 };
  }
  // Row 5 & Row 8: 2 Standard (0/5) + 2 Notables (0/3)
  if ((row === 5 || row === 8) && (col === 2 || col === 3)) {
    return { kind: 'notable', maxRanks: 3 };
  }
  // Standard nodes: 0/5
  // Total capacity per tree: 32*5 + 6*3 + 2*1 = 180 >= 160 (combat) & >= 60 (mastery)
  return { kind: 'standard', maxRanks: 5 };
}

const COMBAT_ROW_THEMES: readonly {
  statA: string;
  statB: string;
  nounA: string;
  nounB: string;
}[] = [
  { statA: 'attack', statB: 'maxHp', nounA: 'Strike Precision', nounB: 'Vanguard Vitality' },
  { statA: 'strength', statB: 'defense', nounA: 'Crushing Tempo', nounB: 'Bulwark Stance' },
  { statA: 'magicPower', statB: 'armor', nounA: 'Arcane Surge', nounB: 'Tempered Guard' },
  { statA: 'critChancePct', statB: 'accuracyPct', nounA: 'Keen Edge', nounB: 'True Aim' },
  { statA: 'attack', statB: 'evasionPct', nounA: 'Battle Mastery', nounB: 'Fluid Footwork' },
  { statA: 'strength', statB: 'maxHp', nounA: 'Relentless Force', nounB: 'Iron Resolve' },
  { statA: 'magicPower', statB: 'cooldownReductionPct', nounA: 'Channeling Flow', nounB: 'Swift Cadence' },
  { statA: 'defense', statB: 'lifestealPct', nounA: 'Unyielding Ward', nounB: 'Siphoning Rhythm' },
  { statA: 'critChancePct', statB: 'luck', nounA: 'Executioner Instinct', nounB: 'Fateful Timing' },
  { statA: 'attack', statB: 'maxHp', nounA: 'Ascendant Capstone', nounB: 'Sovereign Keystone' },
];

const TREE3_ROW_SCOPES: readonly TalentTree3ScopeKey[] = [
  'crafting_gathering',
  'guile_trade',
  'lore_exploration',
  'science_medicine',
  'combat_utility',
  'crafting_gathering',
  'guile_trade',
  'lore_exploration',
  'science_medicine',
  'combat_utility',
];

function formatCleanLabel(raw: string): string {
  return raw
    .replace(/^class_|^subclass_|^ability_/i, '')
    .split('_')
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function buildCombatNodeModifiers(
  row: number,
  col: number,
  kind: TalentNodeKind,
  primaryAttr: string
): Modifier[] {
  const theme = COMBAT_ROW_THEMES[row - 1];
  const scale = kind === 'keystone' ? 3 : kind === 'notable' ? 1.8 : 1;
  const rowMult = 1 + (row - 1) * 0.25;
  const stat = col <= 2 ? theme.statA : theme.statB;

  const computeVal = (s: string): number => {
    switch (s) {
      case 'maxHp':
        return Math.max(4, Math.round(6 * rowMult * scale));
      case 'attack':
      case 'strength':
      case 'defense':
      case 'armor':
      case 'magicPower':
        return Math.max(1, Math.round(1.6 * rowMult * scale));
      case 'luck':
        return Math.max(1, Math.round(1.2 * rowMult * scale));
      case 'critChancePct':
      case 'accuracyPct':
      case 'evasionPct':
      case 'cooldownReductionPct':
      case 'lifestealPct':
        return Number((0.45 * rowMult * scale).toFixed(2));
      default:
        return Math.max(1, Math.round(1.5 * rowMult * scale));
    }
  };

  const mods: Modifier[] = [{ stat, op: 'add', value: computeVal(stat) }];
  if (kind === 'notable' || kind === 'keystone') {
    const secondaryStat =
      primaryAttr === 'intelligence' || primaryAttr === 'wisdom'
        ? 'magicPower'
        : primaryAttr === 'agility' || primaryAttr === 'perception'
          ? 'attack'
          : primaryAttr === 'constitution'
            ? 'maxHp'
            : 'strength';
    if (secondaryStat !== stat) {
      mods.push({ stat: secondaryStat, op: 'add', value: computeVal(secondaryStat) });
    }
  }
  return mods;
}

function buildClassTalentTreesInternal(
  classDef: ClassDef,
  registry: ContentRegistry
): TalentTreeDef[] {
  const className = registry.strings.t(classDef.nameKey) || formatCleanLabel(classDef.id);
  const subA = classDef.subclasses[0];
  const subB = classDef.subclasses[1];
  const subAName = subA ? registry.strings.t(subA.nameKey) || formatCleanLabel(subA.id) : `${className} Path I`;
  const subBName = subB ? registry.strings.t(subB.nameKey) || formatCleanLabel(subB.id) : `${className} Path II`;

  // Synergy-only weapon/armor flavor tags (NEVER hard requirements)
  const synergyWeaponTags =
    classDef.category === 'magic' || classDef.category === 'support'
      ? ['staff_synergy', 'focus_synergy', 'cloth_synergy']
      : classDef.category === 'ranged'
        ? ['bow_synergy', 'dagger_synergy', 'leather_synergy']
        : ['blade_synergy', 'shield_synergy', 'plate_synergy'];
  const primaryAttr =
    classDef.category === 'magic'
      ? 'intelligence'
      : classDef.category === 'support'
        ? 'wisdom'
        : classDef.category === 'ranged'
          ? 'agility'
          : 'strength';

  const buildCombatTree = (
    slot: 'tree1' | 'tree2',
    subclassIndex: 0 | 1,
    subDef: ClassDef['subclasses'][number] | undefined,
    subName: string
  ): TalentTreeDef => {
    const nodes: TalentNodeDef[] = [];
    const subAbilities = subDef?.abilityIds ?? [];

    const coreAbilities = classDef.coreAbilityIds ?? [];
    const nodeIdFor = (r: number, c: number) => `tal_${classDef.id}_${slot}_r${r}_c${c}`;

    const buildBranchParents = (row: number, col: number): ContentId[] => {
      if (row === 1) return [];
      if (row === 2) return col <= 2 ? [nodeIdFor(1, 1), nodeIdFor(1, 2)] : [nodeIdFor(1, 3), nodeIdFor(1, 4)];
      if (row === 5 || row === 8) {
        if (col === 2) return [nodeIdFor(row - 1, 1), nodeIdFor(row - 1, 2)];
        if (col === 3) return [nodeIdFor(row - 1, 3), nodeIdFor(row - 1, 4)];
        return [nodeIdFor(row - 1, col)];
      }
      if (row === 6 || row === 9) {
        if (col <= 2) return [nodeIdFor(row - 1, 2)];
        return [nodeIdFor(row - 1, 3)];
      }
      if (row === 10) {
        if (col === 2) return [nodeIdFor(9, 1), nodeIdFor(9, 2)];
        if (col === 3) return [nodeIdFor(9, 3), nodeIdFor(9, 4)];
        return [nodeIdFor(9, col)];
      }
      return [nodeIdFor(row - 1, col)];
    };

    for (let row = 1; row <= TALENT_GRID_ROWS; row++) {
      const theme = COMBAT_ROW_THEMES[row - 1];
      for (let col = 1; col <= TALENT_GRID_COLS; col++) {
        const { kind, maxRanks } = getNodeKindAndMaxRanks(row, col);
        const id = nodeIdFor(row, col);
        const parentNodeIds = buildBranchParents(row, col);
        const isChoiceNode = (row === 4 || row === 7) && (col === 2 || col === 3);
        const choiceGroupId = isChoiceNode ? `${classDef.id}_${slot}_choice_r${row}` : undefined;

        // Wire BOTH the 16 expanded core abilities (20-skill class kit) AND the 4 subclass abilities
        let abilityRefId: ContentId | undefined;
        let unlocksAbilityId: ContentId | undefined;
        if (subAbilities.length > 0 && (kind === 'keystone' || (kind === 'notable' && row >= 8))) {
          abilityRefId = subAbilities[(row + col) % subAbilities.length];
        } else if (coreAbilities.length > 0 && (col === 1 || col === 4 || isChoiceNode || kind === 'notable')) {
          const idx = ((row - 1) * 2 + (col - 1) + subclassIndex * 3) % coreAbilities.length;
          abilityRefId = coreAbilities[idx];
          if (row >= 2 && (isChoiceNode || kind === 'notable' || (row % 2 === 0 && col === 1))) {
            unlocksAbilityId = coreAbilities[idx];
          }
        }
        const abObj = abilityRefId ? registry.abilities.get(abilityRefId) : undefined;
        const abLabel = abObj ? registry.strings.t(abObj.nameKey) : undefined;

        const baseTitle = col <= 2 ? theme.nounA : theme.nounB;
        const name =
          kind === 'keystone'
            ? `${subName}: ${col === 2 ? 'Apex Doctrine' : 'Ascendant Oath'}`
            : kind === 'notable'
              ? `${subName} ${baseTitle}`
              : isChoiceNode
                ? `${baseTitle} (${col === 2 ? 'Aggressive' : 'Measured'})`
                : `${baseTitle} ${col % 2 === 1 ? 'I' : 'II'}`;

        const modifiersPerRank = buildCombatNodeModifiers(row, col, kind, primaryAttr);
        const modSummary = modifiersPerRank
          .map((m) => `+${m.value} ${m.stat}`)
          .join(', ');
        const synergyTag = synergyWeaponTags[(row + col) % synergyWeaponTags.length];

        let procEffect: TalentProcEffect | undefined;
        if (kind === 'keystone') {
          procEffect =
            col === 2
              ? {
                  trigger: 'on_kill',
                  summary: 'Zero-Delay Momentum: kills pulse +6% class resource and boost next burst +8%.',
                  resourcePulsePct: 6,
                  damageBonusPct: 8,
                }
              : {
                  trigger: 'on_crit',
                  summary: 'Sovereign Surge: crits restore +3% primary resource and grant a light ward.',
                  resourcePulsePct: 3,
                  shieldPct: 4,
                };
        } else if (kind === 'notable') {
          procEffect =
            row === 5
              ? {
                  trigger: 'low_resource',
                  summary: 'Measured Flow: builders/primers deal +10% bonus damage when resource is low.',
                  damageBonusPct: 10,
                }
              : row === 8
                ? {
                    trigger: 'on_interrupt',
                    summary: 'Counter-Cadence: interrupts pulse +5% resource and stagger enemy recovery.',
                    resourcePulsePct: 5,
                  }
                : {
                    trigger: 'on_block',
                    summary: 'Retaliation Guard: blocks fortify Guard Rating and feed steady resolve.',
                    shieldPct: 3,
                    resourcePulsePct: 2,
                  };
        }

        let resourceReservePerk: TalentResourceReservePerk | undefined;
        if (row === 3 && col === 2) {
          resourceReservePerk = { reserveReductionPct: 5, builderDamageBonusPct: 4 };
        } else if (row === 6 && col === 3) {
          resourceReservePerk = { onKillResourcePulsePct: 3, builderDamageBonusPct: 5 };
        } else if (row === 7 && col === 2) {
          resourceReservePerk = { reserveReductionPct: 6, onKillResourcePulsePct: 2 };
        } else if (kind === 'keystone' && col === 2) {
          resourceReservePerk = { onKillResourcePulsePct: 5, reserveReductionPct: 5, builderDamageBonusPct: 6 };
        }

        const extraNotes: string[] = [];
        if (unlocksAbilityId && abLabel) extraNotes.push(`Kit unlock/amp: ${abLabel}`);
        if (procEffect) extraNotes.push(`Proc (${procEffect.trigger.replace('_', ' ')})`);
        if (resourceReservePerk?.onKillResourcePulsePct) {
          extraNotes.push(`+${resourceReservePerk.onKillResourcePulsePct}% on-kill resource pulse/rank-scaled`);
        }

        const description = abLabel
          ? `Enhances ${abLabel} (${modSummary} per rank).${extraNotes.length ? ` ${extraNotes.join(' · ')}.` : ''} Synergy tag: ${synergyTag} (optional).`
          : `Refines ${subName} fundamentals (${modSummary} per rank).${extraNotes.length ? ` ${extraNotes.join(' · ')}.` : ''} Synergy tag: ${synergyTag} (optional).`;

        nodes.push({
          id,
          classId: classDef.id,
          treeSlot: slot,
          pool: 'combat',
          row,
          col,
          kind,
          maxRanks,
          requiredTreePoints: (row - 1) * TALENT_POINTS_PER_ROW,
          name,
          description,
          synergyTags: Array.from(
            new Set([
              synergyTag,
              subDef?.id ?? slot,
              ...(isChoiceNode ? ['choice_split'] : []),
              ...(unlocksAbilityId ? ['kit_20_link'] : []),
              'synergy_only',
            ])
          ),
          subclassIndex,
          subclassId: subDef?.id,
          abilityRefId,
          parentNodeIds,
          isChoiceNode,
          choiceGroupId,
          unlocksAbilityId,
          procEffect,
          resourceReservePerk,
          passiveLaneTag: 'combat_training',
          modifiersPerRank,
        });
      }
    }

    return {
      classId: classDef.id,
      slot,
      pool: 'combat',
      name: subName,
      subtitle: `Subclass ${subclassIndex === 0 ? 'A' : 'B'} Abilities & Passives (Unlocks Lv ${subDef?.unlockClassLevel ?? (subclassIndex === 0 ? 20 : 40)})`,
      subclassIndex,
      subclassId: subDef?.id,
      unlockClassLevel: subDef?.unlockClassLevel ?? (subclassIndex === 0 ? 20 : 40),
      rows: TALENT_GRID_ROWS,
      cols: TALENT_GRID_COLS,
      nodes,
    };
  };

  // Tree 3: Signature / Mastery (Dynamic Live-Registry Lookup across all 5 cross-loadout domains)
  const dynamicScopes = resolveTree3DynamicScopes(registry);
  const tree3Nodes: TalentNodeDef[] = [];

  const tree3IdFor = (r: number, c: number) => `tal_${classDef.id}_tree3_r${r}_c${c}`;
  const tree3PassiveLaneFor = (scopeKey: TalentTree3ScopeKey, col: number): TalentPassiveLaneTag => {
    if (scopeKey === 'guile_trade') return 'guile_trade';
    if (scopeKey === 'lore_exploration') return 'lore_exploration';
    if (scopeKey === 'science_medicine') return 'science_medicine';
    if (scopeKey === 'combat_utility') return 'combat_training';
    // In crafting_gathering, only Gathering & Magic lanes are passive-eligible; Processing/Workshop stay active-only!
    if (col === 1 || col === 2) return 'gathering';
    if (col === 4) return 'magic';
    return 'active_only';
  };

  for (let row = 1; row <= TALENT_GRID_ROWS; row++) {
    const scopeKey = TREE3_ROW_SCOPES[row - 1];
    const scope = dynamicScopes[scopeKey];
    for (let col = 1; col <= TALENT_GRID_COLS; col++) {
      const { kind, maxRanks } = getNodeKindAndMaxRanks(row, col);
      const id = tree3IdFor(row, col);
      const parentNodeIds: ContentId[] =
        row === 1
          ? []
          : row === 2
            ? col <= 2
              ? [tree3IdFor(1, 1), tree3IdFor(1, 2)]
              : [tree3IdFor(1, 3), tree3IdFor(1, 4)]
            : row === 5 || row === 8
              ? col === 2
                ? [tree3IdFor(row - 1, 1), tree3IdFor(row - 1, 2)]
                : col === 3
                  ? [tree3IdFor(row - 1, 3), tree3IdFor(row - 1, 4)]
                  : [tree3IdFor(row - 1, col)]
              : row === 6 || row === 9
                ? col <= 2
                  ? [tree3IdFor(row - 1, 2)]
                  : [tree3IdFor(row - 1, 3)]
                : row === 10
                  ? col === 2
                    ? [tree3IdFor(9, 1), tree3IdFor(9, 2)]
                    : col === 3
                      ? [tree3IdFor(9, 3), tree3IdFor(9, 4)]
                      : [tree3IdFor(9, col)]
                  : [tree3IdFor(row - 1, col)];
      const isChoiceNode = (row === 4 || row === 7) && (col === 2 || col === 3);
      const choiceGroupId = isChoiceNode ? `${classDef.id}_tree3_choice_r${row}` : undefined;
      const passiveLaneTag = tree3PassiveLaneFor(scopeKey, col);
      const scale = kind === 'keystone' ? 2.5 : kind === 'notable' ? 1.6 : 1;
      const rowScale = 1 + (row - 1) * 0.15;

      const xpPct = col === 1 || kind === 'keystone' ? Number((0.9 * rowScale * scale).toFixed(2)) : 0;
      const speedPct = col === 2 || kind === 'notable' ? Number((0.75 * rowScale * scale).toFixed(2)) : 0;
      const yieldPct = col === 3 || kind === 'keystone' ? Number((0.8 * rowScale * scale).toFixed(2)) : 0;
      const qsBonus =
        col === 4 || kind === 'notable' || kind === 'keystone'
          ? Number((0.04 * rowScale * scale).toFixed(3))
          : 0;

      const modifiersPerRank: Modifier[] = [];
      if (scopeKey === 'combat_utility' || kind === 'keystone' || col === 4) {
        modifiersPerRank.push({
          stat: col % 2 === 0 ? 'luck' : 'maxHp',
          op: 'add',
          value: col % 2 === 0 ? Math.max(1, Math.round(1.2 * scale)) : Math.max(4, Math.round(6 * scale)),
        });
      }
      if (scopeKey === 'combat_utility') {
        modifiersPerRank.push({
          stat: col <= 2 ? 'accuracyPct' : 'cooldownReductionPct',
          op: 'add',
          value: Number((0.4 * rowScale * scale).toFixed(2)),
        });
      }

      const bonusParts: string[] = [];
      if (xpPct > 0) bonusParts.push(`+${xpPct}% XP`);
      if (speedPct > 0) bonusParts.push(`+${speedPct}% Speed`);
      if (yieldPct > 0) bonusParts.push(`+${yieldPct}% Yield`);
      if (qsBonus > 0) bonusParts.push(`+${qsBonus} QS`);
      for (let m = 0; m < modifiersPerRank.length; m++) {
        bonusParts.push(`+${modifiersPerRank[m].value} ${modifiersPerRank[m].stat}`);
      }

      const colLabel =
        col === 1
          ? 'Insight'
          : col === 2
            ? 'Tempo'
            : col === 3
              ? 'Bounty'
              : 'Precision';
      const name =
        kind === 'keystone'
          ? `${className} Signature: ${scope.label}`
          : kind === 'notable'
            ? `${scope.label} Virtuoso`
            : `${scope.label} ${colLabel}`;

      const isCapstoneAllDomains = kind === 'keystone';
      const effectiveCategories: SkillCategory[] = isCapstoneAllDomains
        ? ['gathering', 'processing', 'magic', 'rogue', 'social', 'support', 'combat']
        : scope.categories;
      const effectiveSkillIds: ContentId[] = isCapstoneAllDomains
        ? Array.from(
            new Set([
              ...dynamicScopes.guile_trade.skillIds,
              ...dynamicScopes.lore_exploration.skillIds,
              ...dynamicScopes.science_medicine.skillIds,
              ...dynamicScopes.crafting_gathering.skillIds,
              ...dynamicScopes.combat_utility.skillIds,
            ])
          )
        : scope.skillIds;

      const laneNote =
        passiveLaneTag === 'active_only'
          ? 'Workshop/Crafting active-only (not passive-slot eligible).'
          : `Passive lane eligible: ${passiveLaneTag.replace('_', ' ')}.`;

      tree3Nodes.push({
        id,
        classId: classDef.id,
        treeSlot: 'tree3',
        pool: 'mastery',
        row,
        col,
        kind,
        maxRanks,
        requiredTreePoints: (row - 1) * TALENT_POINTS_PER_ROW,
        name,
        description: `${scope.label} cross-loadout mastery (${bonusParts.join(', ')} per rank; ${effectiveSkillIds.length} live skills). ${laneNote}`,
        synergyTags: Array.from(
          new Set([
            scopeKey,
            passiveLaneTag,
            ...(isChoiceNode ? ['choice_split'] : []),
            ...scope.matchedTags.slice(0, 2),
            'cross_loadout',
            'synergy_only',
          ])
        ),
        parentNodeIds,
        isChoiceNode,
        choiceGroupId,
        passiveLaneTag,
        procEffect:
          kind === 'keystone'
            ? {
                trigger: 'on_kill',
                summary: 'Omni-Discipline: keeps passive lanes humming while granting +2% resource pulse on combat kills.',
                resourcePulsePct: 2,
              }
            : undefined,
        tree3Scope: scopeKey,
        resolvedSkillIds: effectiveSkillIds,
        modifiersPerRank,
        skillBonusPerRank: {
          scopeKey,
          skillCategories: effectiveCategories,
          skillIds: effectiveSkillIds,
          xpPct,
          yieldPct,
          speedPct,
          qsBonus,
        },
      });
    }
  }

  const tree3: TalentTreeDef = {
    classId: classDef.id,
    slot: 'tree3',
    pool: 'mastery',
    name: `${className} Mastery`,
    subtitle: 'Signature Cross-Loadout Mastery (Guile & Trade, Lore, Science, Crafting & Combat Utility)',
    rows: TALENT_GRID_ROWS,
    cols: TALENT_GRID_COLS,
    nodes: tree3Nodes,
  };

  return [
    buildCombatTree('tree1', 0, subA, subAName),
    buildCombatTree('tree2', 1, subB, subBName),
    tree3,
  ];
}

export function getClassTalentTrees(
  classId: ContentId,
  registry: ContentRegistry = contentRegistry
): TalentTreeDef[] {
  let byClass = classTreesCache.get(registry);
  if (!byClass) {
    byClass = new Map();
    classTreesCache.set(registry, byClass);
  }
  const existing = byClass.get(classId);
  if (existing) return existing;

  const classDef = registry.classes.get(classId) ?? registry.classes.all()[0];
  if (!classDef) return [];
  const trees = buildClassTalentTreesInternal(classDef, registry);
  byClass.set(classId, trees);

  let idxByClass = classNodeIndexCache.get(registry);
  if (!idxByClass) {
    idxByClass = new Map();
    classNodeIndexCache.set(registry, idxByClass);
  }
  const nodeMap = new Map<ContentId, TalentNodeDef>();
  for (let t = 0; t < trees.length; t++) {
    const nodes = trees[t].nodes;
    for (let n = 0; n < nodes.length; n++) {
      nodeMap.set(nodes[n].id, nodes[n]);
    }
  }
  idxByClass.set(classId, nodeMap);

  return trees;
}

export function getTalentNodeMapForClass(
  classId: ContentId,
  registry: ContentRegistry = contentRegistry
): Map<ContentId, TalentNodeDef> {
  getClassTalentTrees(classId, registry);
  return classNodeIndexCache.get(registry)?.get(classId) ?? new Map();
}

// ----------------------------------------------------------------------------
// 4. CHARACTER TALENT STATE HELPERS & LOADOUT BINDING
// ----------------------------------------------------------------------------

export function createInitialCharacterTalentState(): CharacterTalentState {
  return {
    activeByLoadout: {
      combat: {},
      lifeskill: {},
    },
    preservedGenericByLoadout: {
      combat: { combat: 0, mastery: 0 },
      lifeskill: { combat: 0, mastery: 0 },
    },
    rebirthBlueprints: {},
    lastAutoSavedByLoadout: {},
    autoApplyBlueprintOnRebirth: true,
    pendingRebirthAutoApply: {},
  };
}

export function ensureCharacterTalentStateInPlace(
  character: CharacterState
): CharacterTalentState {
  if (!character.talents) {
    character.talents = createInitialCharacterTalentState();
  }
  const t = character.talents;
  if (!t.activeByLoadout) {
    t.activeByLoadout = { combat: {}, lifeskill: {} };
  }
  if (!t.activeByLoadout.combat) t.activeByLoadout.combat = {};
  if (!t.activeByLoadout.lifeskill) t.activeByLoadout.lifeskill = {};
  if (!t.preservedGenericByLoadout) {
    t.preservedGenericByLoadout = {
      combat: { combat: 0, mastery: 0 },
      lifeskill: { combat: 0, mastery: 0 },
    };
  }
  if (!t.preservedGenericByLoadout.combat) {
    t.preservedGenericByLoadout.combat = { combat: 0, mastery: 0 };
  }
  if (!t.preservedGenericByLoadout.lifeskill) {
    t.preservedGenericByLoadout.lifeskill = { combat: 0, mastery: 0 };
  }
  if (!t.rebirthBlueprints) {
    t.rebirthBlueprints = {};
  }
  if (!t.lastAutoSavedByLoadout) {
    t.lastAutoSavedByLoadout = {};
  }
  if (t.autoApplyBlueprintOnRebirth === undefined) {
    t.autoApplyBlueprintOnRebirth = true;
  }
  if (!t.pendingRebirthAutoApply) {
    t.pendingRebirthAutoApply = {};
  }
  return t;
}

export function getActiveTalentLoadoutKey(character: CharacterState): TalentLoadoutKey {
  return character.loadoutConfig?.activeDomain === 'lifeskill' ? 'lifeskill' : 'combat';
}

export function getTalentAllocationForLoadout(
  character: CharacterState,
  loadout?: TalentLoadoutKey
): TalentAllocationMap {
  const key = loadout ?? getActiveTalentLoadoutKey(character);
  return character.talents?.activeByLoadout?.[key] ?? {};
}

export function getCharacterClassLevel(character: CharacterState): number {
  const raw = character.classLevels?.[character.classId]?.level ?? 1;
  return Math.max(1, Math.min(TALENT_MAX_CLASS_LEVEL, Math.floor(Number.isFinite(raw) ? raw : 1)));
}

export function isTalentNodeSubclassUnlocked(
  node: TalentNodeDef,
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): boolean {
  if (node.treeSlot === 'tree3') return true;
  const classDef = registry.classes.get(character.classId);
  const sub =
    node.subclassIndex !== undefined ? classDef?.subclasses[node.subclassIndex] : undefined;
  const reqLv = sub?.unlockClassLevel ?? (node.subclassIndex === 1 ? 40 : 20);
  return getCharacterClassLevel(character) >= reqLv;
}

export function getTreePointsSpent(
  allocation: TalentAllocationMap,
  treeSlot: TalentTreeSlot,
  nodeMap: Map<ContentId, TalentNodeDef>
): number {
  let spent = 0;
  for (const [nodeId, ranks] of Object.entries(allocation)) {
    if (!Number.isFinite(ranks) || ranks <= 0) continue;
    const node = nodeMap.get(nodeId);
    if (node && node.treeSlot === treeSlot) {
      spent += Math.floor(ranks);
    }
  }
  return spent;
}

export function getTalentPoolSummary(
  character: CharacterState,
  loadout?: TalentLoadoutKey,
  registry: ContentRegistry = contentRegistry
): TalentPoolSummary {
  const key = loadout ?? getActiveTalentLoadoutKey(character);
  const classLevel = getCharacterClassLevel(character);
  const combatTotal = getCombatPoints(classLevel);
  const masteryTotal = getMasteryPoints(classLevel);
  const nodeMap = getTalentNodeMapForClass(character.classId, registry);
  const alloc = character.talents?.activeByLoadout?.[key] ?? {};
  const preserved = character.talents?.preservedGenericByLoadout?.[key] ?? {
    combat: 0,
    mastery: 0,
  };

  let tree1Spent = 0;
  let tree2Spent = 0;
  let tree3Spent = 0;

  for (const [nodeId, rawRanks] of Object.entries(alloc)) {
    const ranks = Number.isFinite(rawRanks) ? Math.max(0, Math.floor(rawRanks)) : 0;
    if (ranks <= 0) continue;
    const node = nodeMap.get(nodeId);
    if (!node) continue;
    if (node.treeSlot === 'tree1') tree1Spent += ranks;
    else if (node.treeSlot === 'tree2') tree2Spent += ranks;
    else if (node.treeSlot === 'tree3') tree3Spent += ranks;
  }

  const combatPreservedGeneric = Math.max(0, Math.floor(preserved.combat || 0));
  const masteryPreservedGeneric = Math.max(0, Math.floor(preserved.mastery || 0));
  const combatSpent = tree1Spent + tree2Spent;
  const masterySpent = tree3Spent;
  const combatAvailable = Math.max(0, combatTotal - combatSpent - combatPreservedGeneric);
  const masteryAvailable = Math.max(0, masteryTotal - masterySpent - masteryPreservedGeneric);

  return {
    classLevel,
    combatTotal,
    combatSpent,
    combatPreservedGeneric,
    combatAvailable,
    masteryTotal,
    masterySpent,
    masteryPreservedGeneric,
    masteryAvailable,
    tree1Spent,
    tree2Spent,
    tree3Spent,
  };
}

// ----------------------------------------------------------------------------
// 5. ALLOCATION, DEALLOCATION & ROW GATE ENFORCEMENT
// ----------------------------------------------------------------------------

export function canAllocateTalentNode(params: {
  character: CharacterState;
  nodeId: ContentId;
  loadout?: TalentLoadoutKey;
  registry?: ContentRegistry;
}): { ok: boolean; reason?: string } {
  const { character, nodeId } = params;
  const registry = params.registry ?? contentRegistry;
  const key = params.loadout ?? getActiveTalentLoadoutKey(character);
  const nodeMap = getTalentNodeMapForClass(character.classId, registry);
  const node = nodeMap.get(nodeId);
  if (!node) return { ok: false, reason: 'Talent node not found for active class.' };

  const alloc = character.talents?.activeByLoadout?.[key] ?? {};
  const currentRanks = Math.max(0, Math.floor(alloc[nodeId] ?? 0));
  if (currentRanks >= node.maxRanks) {
    return { ok: false, reason: 'Node is already at maximum rank.' };
  }

  // Strictly in-tree row total check (5 points per row; Row 10 requires 45 in THAT tree; zero cross-tree prereqs)
  const treeSpent = getTreePointsSpent(alloc, node.treeSlot, nodeMap);
  const required = (node.row - 1) * TALENT_POINTS_PER_ROW;
  if (treeSpent < required) {
    return {
      ok: false,
      reason: `Requires ${required} points spent in this tree (currently ${treeSpent}).`,
    };
  }

  const summary = getTalentPoolSummary(character, key, registry);
  const poolUsable =
    node.pool === 'combat'
      ? summary.combatAvailable + summary.combatPreservedGeneric
      : summary.masteryAvailable + summary.masteryPreservedGeneric;
  if (poolUsable <= 0) {
    return {
      ok: false,
      reason: `No ${node.pool === 'combat' ? 'Combat' : 'Mastery'} talent points available.`,
    };
  }

  // Pre-allocation BEFORE subclass Lv20/Lv40 unlock IS explicitly allowed;
  // weapon/armor tags are synergy-only, never hard requirements.
  return { ok: true };
}

export function allocateTalentPointOnDraft(params: {
  character: CharacterState;
  nodeId: ContentId;
  ranks?: number;
  loadout?: TalentLoadoutKey;
  registry?: ContentRegistry;
  events?: SimEvent[];
}): { ok: boolean; ranksAdded: number; reason?: string } {
  const { character, nodeId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const key = params.loadout ?? getActiveTalentLoadoutKey(character);
  const targetRanks = Math.max(1, Math.min(5, Math.floor(params.ranks ?? 1)));

  const tState = ensureCharacterTalentStateInPlace(character);
  const alloc = tState.activeByLoadout[key];
  const preserved = tState.preservedGenericByLoadout![key];
  const nodeMap = getTalentNodeMapForClass(character.classId, registry);
  const node = nodeMap.get(nodeId);
  if (!node) return { ok: false, ranksAdded: 0, reason: 'Talent node not found.' };

  let added = 0;
  let lastReason: string | undefined;
  for (let i = 0; i < targetRanks; i++) {
    const check = canAllocateTalentNode({ character, nodeId, loadout: key, registry });
    if (!check.ok) {
      lastReason = check.reason;
      break;
    }
    alloc[nodeId] = (alloc[nodeId] ?? 0) + 1;
    // Redistribute from preserved generic pool first if present
    if (node.pool === 'combat' && preserved.combat > 0) {
      preserved.combat = Math.max(0, preserved.combat - 1);
    } else if (node.pool === 'mastery' && preserved.mastery > 0) {
      preserved.mastery = Math.max(0, preserved.mastery - 1);
    }
    added += 1;
  }

  if (added === 0) {
    return { ok: false, ranksAdded: 0, reason: lastReason };
  }

  events?.push({
    type: 'TALENT_UPDATED',
    characterId: character.id,
    action: 'allocate',
    loadout: key,
    summary: `Allocated +${added} rank(s) into ${node.name} (${key} loadout).`,
  });

  return { ok: true, ranksAdded: added };
}

function isTreeRowGateValidAfterRemoval(
  allocation: TalentAllocationMap,
  treeSlot: TalentTreeSlot,
  nodeMap: Map<ContentId, TalentNodeDef>
): boolean {
  const rowTotals = new Array<number>(TALENT_GRID_ROWS + 1).fill(0);
  for (const [nodeId, rawRanks] of Object.entries(allocation)) {
    const ranks = Math.max(0, Math.floor(rawRanks || 0));
    if (ranks <= 0) continue;
    const node = nodeMap.get(nodeId);
    if (!node || node.treeSlot !== treeSlot) continue;
    rowTotals[node.row] += ranks;
  }

  let cumulativeBelow = 0;
  for (let row = 1; row <= TALENT_GRID_ROWS; row++) {
    if (rowTotals[row] > 0) {
      const req = (row - 1) * TALENT_POINTS_PER_ROW;
      if (cumulativeBelow < req) return false;
    }
    cumulativeBelow += rowTotals[row];
  }
  return true;
}

export function deallocateTalentPointOnDraft(params: {
  character: CharacterState;
  nodeId: ContentId;
  loadout?: TalentLoadoutKey;
  registry?: ContentRegistry;
  events?: SimEvent[];
}): { ok: boolean; reason?: string } {
  const { character, nodeId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const key = params.loadout ?? getActiveTalentLoadoutKey(character);
  const tState = ensureCharacterTalentStateInPlace(character);
  const alloc = tState.activeByLoadout[key];
  const nodeMap = getTalentNodeMapForClass(character.classId, registry);
  const node = nodeMap.get(nodeId);
  if (!node) return { ok: false, reason: 'Talent node not found.' };

  const cur = Math.floor(alloc[nodeId] ?? 0);
  if (cur <= 0) return { ok: false, reason: 'Node has no allocated points.' };

  const nextAlloc: TalentAllocationMap = { ...alloc };
  if (cur === 1) delete nextAlloc[nodeId];
  else nextAlloc[nodeId] = cur - 1;

  if (!isTreeRowGateValidAfterRemoval(nextAlloc, node.treeSlot, nodeMap)) {
    return {
      ok: false,
      reason: 'Cannot remove point: higher-row talents in this tree depend on this row total.',
    };
  }

  if (cur === 1) delete alloc[nodeId];
  else alloc[nodeId] = cur - 1;

  events?.push({
    type: 'TALENT_UPDATED',
    characterId: character.id,
    action: 'deallocate',
    loadout: key,
    summary: `Removed 1 rank from ${node.name} (${key} loadout).`,
  });
  return { ok: true };
}

// ----------------------------------------------------------------------------
// 6. SUBCLASS SWAP POINT PRESERVATION
// ----------------------------------------------------------------------------

/**
 * Free subclass swap preserves spent points.
 * If the new subclass/class layout differs from existing allocated nodes,
 * compatible nodes stay allocated and any incompatible spent points are preserved
 * in preservedGenericByLoadout until redistributed or Reset.
 */
export function reconcileTalentsOnSubclassSwapInPlace(params: {
  character: CharacterState;
  registry?: ContentRegistry;
  validNodeIdsOverride?: ReadonlySet<ContentId>;
  events?: SimEvent[];
}): { keptPoints: number; preservedGenericCombat: number; preservedGenericMastery: number } {
  const { character, validNodeIdsOverride, events } = params;
  const registry = params.registry ?? contentRegistry;
  const tState = ensureCharacterTalentStateInPlace(character);
  const nodeMap = getTalentNodeMapForClass(character.classId, registry);

  let totalKept = 0;
  let totalPreservedCombat = 0;
  let totalPreservedMastery = 0;

  const loadouts: TalentLoadoutKey[] = ['combat', 'lifeskill'];
  for (let l = 0; l < loadouts.length; l++) {
    const key = loadouts[l];
    const alloc = tState.activeByLoadout[key];
    const preserved = tState.preservedGenericByLoadout![key];
    const nextAlloc: TalentAllocationMap = {};

    for (const [nodeId, rawRanks] of Object.entries(alloc)) {
      const ranks = Math.max(0, Math.floor(rawRanks || 0));
      if (ranks <= 0) continue;
      const node = nodeMap.get(nodeId);
      const isCompatible =
        Boolean(node) && (!validNodeIdsOverride || validNodeIdsOverride.has(nodeId));
      if (isCompatible && node) {
        const clamped = Math.min(node.maxRanks, ranks);
        nextAlloc[nodeId] = clamped;
        totalKept += clamped;
        if (ranks > clamped) {
          const overflow = ranks - clamped;
          if (node.pool === 'mastery') {
            preserved.mastery += overflow;
            totalPreservedMastery += overflow;
          } else {
            preserved.combat += overflow;
            totalPreservedCombat += overflow;
          }
        }
      } else {
        // Incompatible node layout -> keep points in generic pool until redistributed or Reset
        const isMasteryNode = nodeId.includes('_tree3_');
        if (isMasteryNode) {
          preserved.mastery += ranks;
          totalPreservedMastery += ranks;
        } else {
          preserved.combat += ranks;
          totalPreservedCombat += ranks;
        }
      }
    }

    tState.activeByLoadout[key] = nextAlloc;
  }

  if (totalPreservedCombat > 0 || totalPreservedMastery > 0) {
    events?.push({
      type: 'TALENT_UPDATED',
      characterId: character.id,
      action: 'subclass_reconcile',
      loadout: getActiveTalentLoadoutKey(character),
      summary: `Subclass swap preserved ${totalKept} compatible and ${totalPreservedCombat + totalPreservedMastery} generic talent points.`,
    });
  }

  return {
    keptPoints: totalKept,
    preservedGenericCombat: totalPreservedCombat,
    preservedGenericMastery: totalPreservedMastery,
  };
}

// ----------------------------------------------------------------------------
// 7. MANUAL RESET, BLUEPRINTS (SAVE / OVERWRITE / CLEAR / APPLY / REBIRTH)
// ----------------------------------------------------------------------------

/**
 * Manual Reset clears ONLY currently-active spent points (and preserved generic points)
 * for the target loadout. It NEVER clears or alters any saved Rebirth Blueprint.
 */
export function resetActiveTalentsOnDraft(params: {
  character: CharacterState;
  loadout?: TalentLoadoutKey;
  pool?: 'all' | TalentPoolKind;
  registry?: ContentRegistry;
  events?: SimEvent[];
}): { ok: boolean; pointsCleared: number } {
  const { character, events } = params;
  const registry = params.registry ?? contentRegistry;
  const key = params.loadout ?? getActiveTalentLoadoutKey(character);
  const pool = params.pool ?? 'all';
  const tState = ensureCharacterTalentStateInPlace(character);
  const alloc = tState.activeByLoadout[key];
  const preserved = tState.preservedGenericByLoadout![key];
  const nodeMap = getTalentNodeMapForClass(character.classId, registry);

  let cleared = 0;
  for (const [nodeId, rawRanks] of Object.entries({ ...alloc })) {
    const ranks = Math.max(0, Math.floor(rawRanks || 0));
    if (ranks <= 0) {
      delete alloc[nodeId];
      continue;
    }
    const node = nodeMap.get(nodeId);
    const nodePool: TalentPoolKind =
      node?.pool ?? (nodeId.includes('_tree3_') ? 'mastery' : 'combat');
    if (pool === 'all' || nodePool === pool) {
      delete alloc[nodeId];
      cleared += ranks;
    }
  }

  if (pool === 'all' || pool === 'combat') {
    cleared += preserved.combat;
    preserved.combat = 0;
  }
  if (pool === 'all' || pool === 'mastery') {
    cleared += preserved.mastery;
    preserved.mastery = 0;
  }

  // IMPORTANT: Never touch tState.rebirthBlueprints!
  events?.push({
    type: 'TALENT_UPDATED',
    characterId: character.id,
    action: 'reset',
    loadout: key,
    summary: `Reset ${cleared} active talent point(s) on ${key} loadout (Rebirth Blueprint preserved).`,
  });

  return { ok: true, pointsCleared: cleared };
}

export function saveTalentBlueprintOnDraft(params: {
  character: CharacterState;
  loadout?: TalentLoadoutKey;
  confirmOverwrite?: boolean;
  label?: string;
  currentTick?: number;
  events?: SimEvent[];
}): SaveBlueprintResult {
  const { character, confirmOverwrite = false, label, currentTick = 0, events } = params;
  const key = params.loadout ?? getActiveTalentLoadoutKey(character);
  const tState = ensureCharacterTalentStateInPlace(character);
  const existing = tState.rebirthBlueprints[key];

  if (existing && !confirmOverwrite) {
    return {
      ok: false,
      needsOverwriteConfirm: true,
      warning: `A Rebirth Blueprint already exists for the ${key} loadout. Confirm overwrite or Clear Blueprint first.`,
    };
  }

  const active = tState.activeByLoadout[key];
  const snapshot: TalentAllocationMap = {};
  for (const [nodeId, rawRanks] of Object.entries(active)) {
    const ranks = Math.max(0, Math.floor(rawRanks || 0));
    if (ranks > 0) snapshot[nodeId] = ranks;
  }

  const bp: TalentBlueprint = {
    classId: character.classId,
    subclassId: character.subclassId,
    loadout: key,
    nodes: snapshot,
    savedAtTick: currentTick,
    label: label?.trim() || `${key === 'combat' ? 'Combat' : 'Lifeskill'} Rebirth Blueprint`,
  };
  tState.rebirthBlueprints[key] = bp;

  events?.push({
    type: 'TALENT_UPDATED',
    characterId: character.id,
    action: 'save_blueprint',
    loadout: key,
    summary: `Saved Rebirth Blueprint for ${key} loadout (${Object.values(snapshot).reduce((a, b) => a + b, 0)} pts).`,
  });

  return { ok: true, blueprint: bp };
}

export function clearTalentBlueprintOnDraft(params: {
  character: CharacterState;
  loadout?: TalentLoadoutKey;
  events?: SimEvent[];
}): { ok: boolean } {
  const { character, events } = params;
  const key = params.loadout ?? getActiveTalentLoadoutKey(character);
  const tState = ensureCharacterTalentStateInPlace(character);
  if (!tState.rebirthBlueprints[key]) {
    return { ok: false };
  }
  delete tState.rebirthBlueprints[key];
  if (tState.pendingRebirthAutoApply) {
    delete tState.pendingRebirthAutoApply[key];
  }

  events?.push({
    type: 'TALENT_UPDATED',
    characterId: character.id,
    action: 'clear_blueprint',
    loadout: key,
    summary: `Cleared Rebirth Blueprint for ${key} loadout.`,
  });
  return { ok: true };
}

/**
 * Auto-saves the character's current active talent allocation on panel close/exit
 * WITHOUT overwriting an existing Rebirth Blueprint.
 */
export function autoSaveTalentsOnCloseDraft(params: {
  character: CharacterState;
  loadout?: TalentLoadoutKey;
  currentTick?: number;
  events?: SimEvent[];
}): { ok: boolean; savedPoints: number } {
  const { character, currentTick = 0, events } = params;
  const key = params.loadout ?? getActiveTalentLoadoutKey(character);
  const tState = ensureCharacterTalentStateInPlace(character);
  const active = tState.activeByLoadout[key];
  const snapshot: TalentAllocationMap = {};
  let total = 0;
  for (const [nodeId, rawRanks] of Object.entries(active)) {
    const ranks = Math.max(0, Math.floor(rawRanks || 0));
    if (ranks > 0) {
      snapshot[nodeId] = ranks;
      total += ranks;
    }
  }
  tState.lastAutoSavedByLoadout![key] = {
    nodes: snapshot,
    savedAtTick: currentTick,
  };

  events?.push({
    type: 'TALENT_UPDATED',
    characterId: character.id,
    action: 'auto_save',
    loadout: key,
    summary: `Auto-saved ${total} active talent point(s) on ${key} loadout.`,
  });

  return { ok: true, savedPoints: total };
}

/**
 * Applies a saved Rebirth Blueprint to the character for the target loadout,
 * allocating nodes deterministically in strict Row 1..10 order up to the character's
 * currently available Combat and Mastery point budgets.
 */
export function applyTalentBlueprintOnDraft(params: {
  character: CharacterState;
  loadout?: TalentLoadoutKey;
  resetFirst?: boolean;
  registry?: ContentRegistry;
  events?: SimEvent[];
  reasonAction?: 'apply_blueprint' | 'rebirth_auto_apply';
}): { ok: boolean; appliedPoints: number; blueprintTotalPoints: number } {
  const {
    character,
    resetFirst = true,
    events,
    reasonAction = 'apply_blueprint',
  } = params;
  const registry = params.registry ?? contentRegistry;
  const key = params.loadout ?? getActiveTalentLoadoutKey(character);
  const tState = ensureCharacterTalentStateInPlace(character);
  const bp = tState.rebirthBlueprints[key];
  if (!bp) {
    return { ok: false, appliedPoints: 0, blueprintTotalPoints: 0 };
  }

  const nodeMap = getTalentNodeMapForClass(character.classId, registry);
  if (resetFirst) {
    tState.activeByLoadout[key] = {};
    tState.preservedGenericByLoadout![key] = { combat: 0, mastery: 0 };
  }

  // Sort blueprint entries deterministically by treeSlot -> row -> col -> nodeId
  const entries: { node: TalentNodeDef; targetRanks: number }[] = [];
  let blueprintTotalPoints = 0;
  for (const [nodeId, rawRanks] of Object.entries(bp.nodes)) {
    const targetRanks = Math.max(0, Math.floor(rawRanks || 0));
    if (targetRanks <= 0) continue;
    blueprintTotalPoints += targetRanks;
    const node = nodeMap.get(nodeId);
    if (!node) continue;
    entries.push({ node, targetRanks: Math.min(node.maxRanks, targetRanks) });
  }

  entries.sort((a, b) => {
    if (a.node.treeSlot !== b.node.treeSlot) return a.node.treeSlot.localeCompare(b.node.treeSlot);
    if (a.node.row !== b.node.row) return a.node.row - b.node.row;
    if (a.node.col !== b.node.col) return a.node.col - b.node.col;
    return a.node.id.localeCompare(b.node.id);
  });

  const alloc = tState.activeByLoadout[key];
  let appliedPoints = 0;

  for (let i = 0; i < entries.length; i++) {
    const { node, targetRanks } = entries[i];
    const current = Math.max(0, Math.floor(alloc[node.id] ?? 0));
    if (current >= targetRanks) continue;
    const needed = targetRanks - current;
    const res = allocateTalentPointOnDraft({
      character,
      nodeId: node.id,
      ranks: needed,
      loadout: key,
      registry,
    });
    appliedPoints += res.ranksAdded;
  }

  events?.push({
    type: 'TALENT_UPDATED',
    characterId: character.id,
    action: reasonAction,
    loadout: key,
    summary: `Applied Rebirth Blueprint on ${key} loadout (${appliedPoints}/${blueprintTotalPoints} pts allocated).`,
  });

  return { ok: true, appliedPoints, blueprintTotalPoints };
}

/**
 * Called during Rebirth/Prestige reset:
 * 1. Clears active talent points (because class level resets to 1).
 * 2. Preserves all saved Rebirth Blueprints intact.
 * 3. Marks pendingRebirthAutoApply=true for each loadout with a saved blueprint and
 *    immediately applies any available points (and auto-applies further points on class level-ups).
 */
export function handleTalentsOnRebirthInPlace(params: {
  character: CharacterState;
  registry?: ContentRegistry;
  events?: SimEvent[];
}): { preservedBlueprintCount: number; autoAppliedPoints: number } {
  const { character, events } = params;
  const registry = params.registry ?? contentRegistry;
  const tState = ensureCharacterTalentStateInPlace(character);

  tState.activeByLoadout.combat = {};
  tState.activeByLoadout.lifeskill = {};
  tState.preservedGenericByLoadout = {
    combat: { combat: 0, mastery: 0 },
    lifeskill: { combat: 0, mastery: 0 },
  };

  let preservedBlueprintCount = 0;
  let autoAppliedPoints = 0;
  const loadouts: TalentLoadoutKey[] = ['combat', 'lifeskill'];
  for (let i = 0; i < loadouts.length; i++) {
    const key = loadouts[i];
    const bp = tState.rebirthBlueprints[key];
    if (!bp) continue;
    preservedBlueprintCount += 1;
    if (tState.autoApplyBlueprintOnRebirth !== false) {
      tState.pendingRebirthAutoApply![key] = true;
      const res = applyTalentBlueprintOnDraft({
        character,
        loadout: key,
        resetFirst: false,
        registry,
        events,
        reasonAction: 'rebirth_auto_apply',
      });
      autoAppliedPoints += res.appliedPoints;
    }
  }

  return { preservedBlueprintCount, autoAppliedPoints };
}

/**
 * Progressively auto-applies saved Rebirth Blueprints when a character gains class levels
 * after Rebirth (so points earned Lv2..Lv500 automatically fill the saved blueprint!).
 */
export function progressRebirthTalentBlueprintOnLevelUpInPlace(params: {
  character: CharacterState;
  registry?: ContentRegistry;
  events?: SimEvent[];
}): number {
  const { character, events } = params;
  const registry = params.registry ?? contentRegistry;
  const tState = character.talents;
  if (!tState || tState.autoApplyBlueprintOnRebirth === false || !tState.pendingRebirthAutoApply) {
    return 0;
  }

  let totalApplied = 0;
  const loadouts: TalentLoadoutKey[] = ['combat', 'lifeskill'];
  for (let i = 0; i < loadouts.length; i++) {
    const key = loadouts[i];
    if (!tState.pendingRebirthAutoApply[key] || !tState.rebirthBlueprints[key]) continue;
    const res = applyTalentBlueprintOnDraft({
      character,
      loadout: key,
      resetFirst: false,
      registry,
      events,
      reasonAction: 'rebirth_auto_apply',
    });
    totalApplied += res.appliedPoints;
  }
  return totalApplied;
}

// ----------------------------------------------------------------------------
// 8. DEV SANDBOX PRESETS (5 ONE-CLICK PRESETS)
// ----------------------------------------------------------------------------

function fillTreeUpToPoints(
  character: CharacterState,
  treeSlot: TalentTreeSlot,
  budget: number,
  loadout: TalentLoadoutKey,
  registry: ContentRegistry
): number {
  const trees = getClassTalentTrees(character.classId, registry);
  const tree = trees.find((t) => t.slot === treeSlot);
  if (!tree) return 0;

  let spent = 0;
  // Pass 1: allocate row 1..10 cleanly (5+ per row so Row 10 keystones unlock deterministically)
  for (let row = 1; row <= TALENT_GRID_ROWS && spent < budget; row++) {
    const rowNodes = tree.nodes.filter((n) => n.row === row);
    if (budget <= 80 && row < 10) {
      // Spread across columns so Hybrid 80/80 & Full Mastery touch all 4 stat columns cleanly
      const startColIdx = (row - 1) % rowNodes.length;
      let rowSpent = 0;
      for (let offset = 0; offset < rowNodes.length && rowSpent < 5 && spent < budget; offset++) {
        const node = rowNodes[(startColIdx + offset) % rowNodes.length];
        const toSpend = Math.min(node.maxRanks, 5 - rowSpent, budget - spent);
        if (toSpend <= 0) continue;
        const res = allocateTalentPointOnDraft({
          character,
          nodeId: node.id,
          ranks: toSpend,
          loadout,
          registry,
        });
        rowSpent += res.ranksAdded;
        spent += res.ranksAdded;
      }
      continue;
    }
    for (let c = 0; c < rowNodes.length && spent < budget; c++) {
      const node = rowNodes[c];
      const toSpend = Math.min(node.maxRanks, budget - spent);
      if (toSpend <= 0) continue;
      const res = allocateTalentPointOnDraft({
        character,
        nodeId: node.id,
        ranks: toSpend,
        loadout,
        registry,
      });
      spent += res.ranksAdded;
    }
  }

  // Pass 2: fill remaining budget top-down starting with Row 10 keystones/notables, then rows 1..9
  if (spent < budget) {
    const prioritized = [...tree.nodes].sort((a, b) => {
      if (a.row === 10 && b.row !== 10) return -1;
      if (b.row === 10 && a.row !== 10) return 1;
      if (a.row !== b.row) return a.row - b.row;
      return a.col - b.col;
    });
    for (let i = 0; i < prioritized.length && spent < budget; i++) {
      const node = prioritized[i];
      const cur = character.talents?.activeByLoadout?.[loadout]?.[node.id] ?? 0;
      const remainingNode = node.maxRanks - cur;
      if (remainingNode <= 0) continue;
      const toSpend = Math.min(remainingNode, budget - spent);
      const res = allocateTalentPointOnDraft({
        character,
        nodeId: node.id,
        ranks: toSpend,
        loadout,
        registry,
      });
      spent += res.ranksAdded;
    }
  }

  return spent;
}

export function applyDevTalentPresetOnDraft(params: {
  character: CharacterState;
  preset: DevTalentPresetId;
  loadout?: TalentLoadoutKey;
  registry?: ContentRegistry;
  events?: SimEvent[];
}): { ok: boolean; summary: string } {
  const { character, preset, events } = params;
  const registry = params.registry ?? contentRegistry;
  const key = params.loadout ?? getActiveTalentLoadoutKey(character);
  ensureCharacterTalentStateInPlace(character);

  if (preset === 'reset_all') {
    const res = resetActiveTalentsOnDraft({
      character,
      loadout: key,
      pool: 'all',
      registry,
    });
    const summary = `Dev Sandbox: Reset All active talents (${res.pointsCleared} pts cleared on ${key}; Rebirth Blueprint preserved).`;
    events?.push({ type: 'DEV_CHEAT_APPLIED', action: 'DEV_APPLY_TALENT_PRESET', summary });
    return { ok: true, summary };
  }

  // Ensure class level is 500 so full 160 Combat + 60 Mastery pools are available
  const curLv = character.classLevels[character.classId]?.level ?? 1;
  if (curLv < TALENT_MAX_CLASS_LEVEL) {
    character.classLevels[character.classId] = { level: TALENT_MAX_CLASS_LEVEL, xp: 0 };
  }

  let summary = '';
  if (preset === 'max_sub_a') {
    resetActiveTalentsOnDraft({ character, loadout: key, pool: 'combat', registry });
    const spent = fillTreeUpToPoints(character, 'tree1', 160, key, registry);
    summary = `Dev Sandbox: Applied Max Subclass A (${spent}/160 Combat pts in Tree 1 on ${key}).`;
  } else if (preset === 'max_sub_b') {
    resetActiveTalentsOnDraft({ character, loadout: key, pool: 'combat', registry });
    const spent = fillTreeUpToPoints(character, 'tree2', 160, key, registry);
    summary = `Dev Sandbox: Applied Max Subclass B (${spent}/160 Combat pts in Tree 2 on ${key}).`;
  } else if (preset === 'hybrid_80_80') {
    resetActiveTalentsOnDraft({ character, loadout: key, pool: 'combat', registry });
    const s1 = fillTreeUpToPoints(character, 'tree1', 80, key, registry);
    const s2 = fillTreeUpToPoints(character, 'tree2', 80, key, registry);
    summary = `Dev Sandbox: Applied Hybrid 80/80 (${s1} Tree 1 + ${s2} Tree 2 = ${s1 + s2}/160 Combat pts on ${key}).`;
  } else if (preset === 'full_mastery') {
    resetActiveTalentsOnDraft({ character, loadout: key, pool: 'mastery', registry });
    const spent = fillTreeUpToPoints(character, 'tree3', 60, key, registry);
    summary = `Dev Sandbox: Applied Full Mastery (${spent}/60 Mastery pts in Tree 3 on ${key}).`;
  } else {
    return { ok: false, summary: 'Unknown dev talent preset.' };
  }

  events?.push({ type: 'DEV_CHEAT_APPLIED', action: 'DEV_APPLY_TALENT_PRESET', summary });
  return { ok: true, summary };
}

// ----------------------------------------------------------------------------
// 9. PURE STAT & SKILL BONUS AGGREGATION (HOT-PATH FRIENDLY)
// ----------------------------------------------------------------------------

const EMPTY_COMBAT_BONUS: Readonly<TalentCombatStatBonus> = Object.freeze({
  maxHp: 0,
  attack: 0,
  strength: 0,
  defense: 0,
  armor: 0,
  magicPower: 0,
  luck: 0,
  critChancePct: 0,
  accuracyPct: 0,
  evasionPct: 0,
  cooldownReductionPct: 0,
  lifestealPct: 0,
});

const EMPTY_SKILL_BONUS: Readonly<TalentSkillBonusSummary> = Object.freeze({
  speedPct: 0,
  yieldPct: 0,
  xpPct: 0,
  qsBonus: 0,
});

export function computeTalentCombatBonuses(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): TalentCombatStatBonus {
  const tState = character.talents;
  if (!tState) return EMPTY_COMBAT_BONUS;
  const key = getActiveTalentLoadoutKey(character);
  const alloc = tState.activeByLoadout?.[key];
  if (!alloc) return EMPTY_COMBAT_BONUS;

  const entries = Object.entries(alloc);
  if (entries.length === 0) return EMPTY_COMBAT_BONUS;

  const nodeMap = getTalentNodeMapForClass(character.classId, registry);
  const out: TalentCombatStatBonus = {
    maxHp: 0,
    attack: 0,
    strength: 0,
    defense: 0,
    armor: 0,
    magicPower: 0,
    luck: 0,
    critChancePct: 0,
    accuracyPct: 0,
    evasionPct: 0,
    cooldownReductionPct: 0,
    lifestealPct: 0,
  };

  for (let i = 0; i < entries.length; i++) {
    const [nodeId, rawRanks] = entries[i];
    const ranks = Math.max(0, Math.floor(rawRanks || 0));
    if (ranks <= 0) continue;
    const node = nodeMap.get(nodeId);
    if (!node) continue;
    // Tree 1 & Tree 2 pre-allocated points stay saved, and activate once their subclass unlocks!
    if (node.treeSlot !== 'tree3' && !isTalentNodeSubclassUnlocked(node, character, registry)) {
      continue;
    }

    for (let m = 0; m < node.modifiersPerRank.length; m++) {
      const mod = node.modifiersPerRank[m];
      const delta = mod.value * ranks;
      switch (mod.stat) {
        case 'maxHp':
          out.maxHp += delta;
          break;
        case 'attack':
          out.attack += delta;
          break;
        case 'strength':
          out.strength += delta;
          break;
        case 'defense':
          out.defense += delta;
          break;
        case 'armor':
          out.armor += delta;
          break;
        case 'magicPower':
          out.magicPower += delta;
          break;
        case 'luck':
          out.luck += delta;
          break;
        case 'critChancePct':
          out.critChancePct += delta;
          break;
        case 'accuracyPct':
          out.accuracyPct += delta;
          break;
        case 'evasionPct':
          out.evasionPct += delta;
          break;
        case 'cooldownReductionPct':
          out.cooldownReductionPct += delta;
          break;
        case 'lifestealPct':
          out.lifestealPct += delta;
          break;
        default:
          break;
      }
    }
  }

  return out;
}

export function computeTalentSkillBonuses(
  character: CharacterState,
  skillId: ContentId,
  registry: ContentRegistry = contentRegistry
): TalentSkillBonusSummary {
  const tState = character.talents;
  if (!tState) return EMPTY_SKILL_BONUS;
  const key = getActiveTalentLoadoutKey(character);
  const alloc = tState.activeByLoadout?.[key];
  if (!alloc) return EMPTY_SKILL_BONUS;

  const entries = Object.entries(alloc);
  if (entries.length === 0) return EMPTY_SKILL_BONUS;

  const skillDef = registry.skills.get(skillId);
  const nodeMap = getTalentNodeMapForClass(character.classId, registry);

  let speedPct = 0;
  let yieldPct = 0;
  let xpPct = 0;
  let qsBonus = 0;

  for (let i = 0; i < entries.length; i++) {
    const [nodeId, rawRanks] = entries[i];
    const ranks = Math.max(0, Math.floor(rawRanks || 0));
    if (ranks <= 0) continue;
    const node = nodeMap.get(nodeId);
    if (!node || !node.skillBonusPerRank) continue;
    const sb = node.skillBonusPerRank;
    const matchesSkill =
      (sb.skillIds && sb.skillIds.includes(skillId)) ||
      (skillDef && sb.skillCategories && sb.skillCategories.includes(skillDef.category));
    if (!matchesSkill) continue;

    if (sb.speedPct) speedPct += sb.speedPct * ranks;
    if (sb.yieldPct) yieldPct += sb.yieldPct * ranks;
    if (sb.xpPct) xpPct += sb.xpPct * ranks;
    if (sb.qsBonus) qsBonus += sb.qsBonus * ranks;
  }

  if (speedPct === 0 && yieldPct === 0 && xpPct === 0 && qsBonus === 0) {
    return EMPTY_SKILL_BONUS;
  }

  return {
    speedPct: Number(speedPct.toFixed(2)),
    yieldPct: Number(yieldPct.toFixed(2)),
    xpPct: Number(xpPct.toFixed(2)),
    qsBonus: Number(qsBonus.toFixed(3)),
  };
}

/**
 * Sanitize & normalize a character's talent state in-place (used by v1.1.0 Part 4 migration).
 * Idempotent, never produces NaN/negative/undefined values, preserves Rebirth Blueprints.
 */
export function sanitizeCharacterTalentsInPlace(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): void {
  const tState = ensureCharacterTalentStateInPlace(character);
  const nodeMap = getTalentNodeMapForClass(character.classId, registry);
  const loadouts: TalentLoadoutKey[] = ['combat', 'lifeskill'];

  for (let l = 0; l < loadouts.length; l++) {
    const key = loadouts[l];
    const alloc = tState.activeByLoadout[key];
    for (const [nodeId, rawVal] of Object.entries(alloc)) {
      const clean = Number.isFinite(rawVal) ? Math.max(0, Math.floor(rawVal)) : 0;
      const node = nodeMap.get(nodeId);
      if (clean <= 0 || !node) {
        delete alloc[nodeId];
      } else {
        alloc[nodeId] = Math.min(node.maxRanks, clean);
      }
    }

    const pres = tState.preservedGenericByLoadout![key];
    pres.combat = Number.isFinite(pres.combat) ? Math.max(0, Math.floor(pres.combat)) : 0;
    pres.mastery = Number.isFinite(pres.mastery) ? Math.max(0, Math.floor(pres.mastery)) : 0;

    const bp = tState.rebirthBlueprints[key];
    if (bp) {
      const cleanNodes: TalentAllocationMap = {};
      for (const [nodeId, rawVal] of Object.entries(bp.nodes ?? {})) {
        const clean = Number.isFinite(rawVal) ? Math.max(0, Math.floor(rawVal)) : 0;
        if (clean > 0) cleanNodes[nodeId] = clean;
      }
      bp.nodes = cleanNodes;
      bp.savedAtTick = Number.isFinite(bp.savedAtTick) ? Math.max(0, Math.floor(bp.savedAtTick)) : 0;
      bp.loadout = key;
    }
  }
}

/**
 * Pure aggregation of active talent resource-reserve, on-kill pulse, and builder-bonus perks
 * for the zero-delay full-auto rotation engine.
 */
export function computeTalentCombatResourcePerks(
  character: CharacterState,
  registry: ContentRegistry = contentRegistry
): {
  reserveReductionPct: number;
  onKillResourcePulsePct: number;
  builderDamageBonusPct: number;
} {
  const tState = character.talents;
  if (!tState) {
    return { reserveReductionPct: 0, onKillResourcePulsePct: 0, builderDamageBonusPct: 0 };
  }
  const key = getActiveTalentLoadoutKey(character);
  const alloc = tState.activeByLoadout?.[key];
  if (!alloc) {
    return { reserveReductionPct: 0, onKillResourcePulsePct: 0, builderDamageBonusPct: 0 };
  }
  const nodeMap = getTalentNodeMapForClass(character.classId, registry);
  let reserveReductionPct = 0;
  let onKillResourcePulsePct = 0;
  let builderDamageBonusPct = 0;
  for (const [nodeId, rawRanks] of Object.entries(alloc)) {
    const ranks = Math.max(0, Math.floor(rawRanks || 0));
    if (ranks <= 0) continue;
    const node = nodeMap.get(nodeId);
    if (!node) continue;
    const ratio = ranks / Math.max(1, node.maxRanks);
    if (node.resourceReservePerk) {
      reserveReductionPct += (node.resourceReservePerk.reserveReductionPct ?? 0) * ratio;
      onKillResourcePulsePct += (node.resourceReservePerk.onKillResourcePulsePct ?? 0) * ratio;
      builderDamageBonusPct += (node.resourceReservePerk.builderDamageBonusPct ?? 0) * ratio;
    }
    if (node.procEffect?.trigger === 'on_kill' && node.procEffect.resourcePulsePct) {
      onKillResourcePulsePct += node.procEffect.resourcePulsePct * ratio;
    }
  }
  return {
    reserveReductionPct: Math.min(20, Math.round(reserveReductionPct * 100) / 100),
    onKillResourcePulsePct: Math.min(25, Math.round(onKillResourcePulsePct * 100) / 100),
    builderDamageBonusPct: Math.min(30, Math.round(builderDamageBonusPct * 100) / 100),
  };
}
