// Unified Registry-Driven Codex Index & Overlay Engine (Requirement #7).
// Zero duplicated game data: dynamically pulls live stats from contentRegistry + SaveState
// and merges lightweight narrative overlays from loreEntries.

import { contentRegistry, type ContentRegistry } from '../../registry/contentRegistry';
import { getAchievementProgressList } from '../../sim/achievements';
import { getAllRegions, getRegionDisplayDescription, getRegionDisplayName } from '../../sim/frontier';
import { getFactionRankInfo } from '../../sim/factions';
import type {
  CharacterState,
  ContentId,
  SaveState,
  SkillCategory,
} from '../../types/schema';

export const CODEX_SKILL_CATEGORY_LABELS: Record<SkillCategory, string> = {
  gathering: 'Gathering',
  processing: 'Processing',
  magic: 'Magic',
  combat: 'Combat',
  rogue: 'Guile & Trade',
  social: 'Lore & Exploration',
  support: 'Science & Medicine',
};

/**
 * Formats Codex filter/category tags for human display without mutating canonical internal IDs.
 * Canonical skill categories `rogue`, `social`, `support` display as `Guile & Trade`,
 * `Lore & Exploration`, and `Science & Medicine`.
 */
export function formatCodexTagLabel(tag: string): string {
  if (tag in CODEX_SKILL_CATEGORY_LABELS) {
    return CODEX_SKILL_CATEGORY_LABELS[tag as SkillCategory];
  }
  return tag
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export type CodexCategoryId =
  | 'lore'
  | 'peoples'
  | 'classes'
  | 'skills'
  | 'crafting'
  | 'materials'
  | 'synergies'
  | 'bestiary'
  | 'regions_factions'
  | 'achievements';

export interface CodexCategoryMeta {
  id: CodexCategoryId;
  label: string;
  shortLabel: string;
  description: string;
}

export const CODEX_CATEGORIES: readonly CodexCategoryMeta[] = [
  { id: 'lore', label: 'Chronicles & Lore', shortLabel: 'Lore', description: 'Cosmology, Pantheon, Calendar, Artifacts & Frontier logs' },
  { id: 'peoples', label: 'Peoples of Kaeldrin', shortLabel: 'Peoples', description: '10 playable races, traits & origins' },
  { id: 'classes', label: 'Classes & Subclasses', shortLabel: 'Classes', description: '20 classes, 40 subclasses & 200+ abilities' },
  { id: 'skills', label: 'Skills (150)', shortLabel: 'Skills', description: 'All 150 skills, actions, masteries, milestones & passives' },
  { id: 'crafting', label: 'Crafting & Stations', shortLabel: 'Crafting', description: 'Recipes, stations, outputs & ingredients' },
  { id: 'materials', label: 'Materials & Items', shortLabel: 'Materials', description: '96 material ladders, items, Sources & Used In' },
  { id: 'synergies', label: 'Skill Synergies', shortLabel: 'Synergies', description: 'Cross-skill synergy edges & discipline links' },
  { id: 'bestiary', label: 'Bestiary', shortLabel: 'Bestiary', description: 'Enemies, bosses, resistances, kill counts & drop tables' },
  { id: 'regions_factions', label: 'Regions & Factions', shortLabel: 'World', description: '10 Factions, Anchor Regions & Procedural Frontier' },
  { id: 'achievements', label: 'Achievements', shortLabel: 'Feats', description: 'Account milestones, exploration & endgame feats' },
];

export interface CodexQuickStat {
  label: string;
  value: string;
}

export interface CodexCrossLink {
  id: ContentId;
  label: string;
  category: CodexCategoryId;
}

export interface CodexEntrySummary {
  id: ContentId;
  entityId: ContentId;
  category: CodexCategoryId;
  title: string;
  subtitle: string;
  imageKey?: string;
  filterTag: string;
  tierLabel?: string;
  discovered: boolean;
  unread: boolean;
  pinned: boolean;
  unlockHint: string;
  tagline?: string;
  loreBody?: string;
  authorNote?: string;
  quickStats: CodexQuickStat[];
  relatedLinks: CodexCrossLink[];
  /** Extra count metric for Materials/Items (Carried + Bank) or Bestiary (Kill Count) */
  carriedCount?: number;
  bankCount?: number;
  killCount?: number;
  /** Numeric level/tier rank used for deterministic Codex sorting */
  sortLevel?: number;
}

export interface CodexInventoryLookup {
  carriedByItemId: Map<ContentId, number>;
  bankByItemId: Map<ContentId, number>;
}

export function buildCodexInventoryLookup(
  saveState: SaveState,
  activeChar: CharacterState
): CodexInventoryLookup {
  const carriedByItemId = new Map<ContentId, number>();
  const bankByItemId = new Map<ContentId, number>();
  for (const inst of activeChar.inventory) {
    carriedByItemId.set(inst.itemId, (carriedByItemId.get(inst.itemId) ?? 0) + inst.quantity);
  }
  for (const inst of saveState.sharedBank.items) {
    bankByItemId.set(inst.itemId, (bankByItemId.get(inst.itemId) ?? 0) + inst.quantity);
  }
  return { carriedByItemId, bankByItemId };
}

function dedupeCrossLinks(links: CodexCrossLink[]): CodexCrossLink[] {
  const seen = new Set<string>();
  const out: CodexCrossLink[] = [];
  for (let i = 0; i < links.length; i++) {
    const link = links[i]!;
    const key = `${link.category}::${link.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(link);
  }
  return out;
}

/**
 * Resolve optional lore overlay entry keyed by canonical entity ID (e.g. 'valeri' -> 'lore_race_valeri').
 */
function findLoreOverlay(
  entityId: ContentId,
  prefix: 'race' | 'faction' | 'region' | null,
  registry: ContentRegistry
) {
  const direct = registry.lore.get(entityId);
  if (direct) return direct;
  if (prefix) {
    const prefixed = registry.lore.get(`lore_${prefix}_${entityId}`);
    if (prefixed) return prefixed;
  }
  return undefined;
}

/**
 * Build the complete unified Codex index dynamically from contentRegistry + SaveState.
 */
export function buildUnifiedCodexEntries(
  saveState: SaveState,
  activeChar: CharacterState,
  registry: ContentRegistry = contentRegistry
): CodexEntrySummary[] {
  const entries: CodexEntrySummary[] = [];
  const discoveredLore = new Set<ContentId>([
    ...saveState.account.discoveredLoreIds,
    ...(saveState.account.codex?.discoveredIds ?? []),
  ]);
  const unreadSet = new Set<ContentId>(saveState.account.codex?.unreadIds ?? []);
  const pinnedSet = new Set<ContentId>(saveState.account.codex?.pinnedIds ?? []);
  const killCounts = saveState.account.codex?.killCounts ?? {};
  const discoveredRegions = new Set<ContentId>(
    saveState.world.discoveredRegionIds ?? ['oakhaven_reach']
  );
  const invLookup = buildCodexInventoryLookup(saveState, activeChar);

  // Build reverse index for items (sources & used-in) once per memo call
  const actionsProducingItem = new Map<ContentId, ContentId[]>();
  for (const act of registry.actions.all()) {
    for (const out of act.outputs) {
      const list = actionsProducingItem.get(out.itemId) ?? [];
      list.push(act.id);
      actionsProducingItem.set(out.itemId, list);
    }
  }
  const recipesUsingItem = new Map<ContentId, ContentId[]>();
  for (const rec of registry.recipes.all()) {
    for (const inp of rec.inputs) {
      const list = recipesUsingItem.get(inp.itemId) ?? [];
      list.push(rec.id);
      recipesUsingItem.set(inp.itemId, list);
    }
  }

  // 1. LORE CHRONICLES (+ Frontier local lore fragments)
  for (const lore of registry.lore.all()) {
    const discovered = discoveredLore.has(lore.id);
    const relatedLinks: CodexCrossLink[] = (lore.relatedIds ?? [])
      .map((rid): CodexCrossLink | null => {
        const targetLore = registry.lore.get(rid);
        if (!targetLore) return null;
        return {
          id: targetLore.id,
          label: registry.strings.t(targetLore.titleKey),
          category: 'lore',
        };
      })
      .filter((x): x is CodexCrossLink => x !== null);

    entries.push({
      id: lore.id,
      entityId: lore.id,
      category: 'lore',
      title: discovered ? registry.strings.t(lore.titleKey) : 'Undiscovered Chronicle',
      subtitle: `${lore.category} chronicle`,
      filterTag: lore.category,
      discovered,
      unread: unreadSet.has(lore.id),
      pinned: pinnedSet.has(lore.id),
      unlockHint: 'Explore Anchor Regions, complete regional quests, or converse with NPCs to uncover this chronicle.',
      tagline: lore.taglineKey ? registry.strings.t(lore.taglineKey) : undefined,
      loreBody: registry.strings.t(lore.bodyKey),
      authorNote: lore.authorNoteKey ? registry.strings.t(lore.authorNoteKey) : undefined,
      quickStats: [
        { label: 'Category', value: lore.category },
        { label: 'Related', value: String(relatedLinks.length) },
      ],
      relatedLinks,
    });
  }

  // Append procedural Frontier survey logs as Lore Chronicles automatically
  for (const fReg of Object.values(saveState.world.generatedFrontierRegions ?? {})) {
    if (!fReg.frontierMeta) continue;
    const logId = `lore_frontier_${fReg.id}`;
    entries.push({
      id: logId,
      entityId: fReg.id,
      category: 'lore',
      title: `Survey Log: ${getRegionDisplayName(fReg, registry)}`,
      subtitle: `Frontier ${fReg.frontierMeta.sector} · Ring ${fReg.frontierMeta.ringDepth}`,
      filterTag: 'frontier',
      discovered: true,
      unread: unreadSet.has(fReg.id),
      pinned: pinnedSet.has(logId),
      unlockHint: 'Survey this Frontier sector on the World Map.',
      tagline: `${fReg.frontierMeta.landmassName} · ${fReg.biome.replace(/_/g, ' ')}`,
      loreBody: fReg.frontierMeta.localLoreFragment,
      authorNote: `Seed Hash 0x${(fReg.frontierMeta.seedHash >>> 0).toString(16).toUpperCase()}`,
      quickStats: [
        { label: 'Sector', value: fReg.frontierMeta.sector },
        { label: 'Ring', value: String(fReg.frontierMeta.ringDepth) },
        { label: 'Level Band', value: `${fReg.levelBand[0]}–${fReg.levelBand[1]}` },
      ],
      relatedLinks: [
        { id: fReg.id, label: getRegionDisplayName(fReg, registry), category: 'regions_factions' },
        { id: fReg.controllingFactionId, label: fReg.controllingFactionId, category: 'regions_factions' },
      ],
    });
  }

  // 2. PEOPLES OF KAELDRIN (10 Races)
  for (const race of registry.races.all()) {
    const overlay = findLoreOverlay(race.id, 'race', registry);
    const sigAb = registry.abilities.get(race.signatureAbilityId);
    const relatedLinks: CodexCrossLink[] = [];
    if (overlay) {
      relatedLinks.push({
        id: overlay.id,
        label: registry.strings.t(overlay.titleKey),
        category: 'lore',
      });
    }
    for (const sb of race.skillBonuses.slice(0, 4)) {
      const sk = registry.skills.get(sb.skillId);
      if (sk) {
        relatedLinks.push({ id: sk.id, label: registry.strings.t(sk.nameKey), category: 'skills' });
      }
    }
    entries.push({
      id: race.id,
      entityId: race.id,
      category: 'peoples',
      title: registry.strings.t(race.nameKey),
      subtitle: sigAb ? `Signature: ${registry.strings.t(sigAb.nameKey)}` : 'Playable People',
      imageKey: race.imageKey,
      filterTag: 'race',
      discovered: true,
      unread: unreadSet.has(race.id),
      pinned: pinnedSet.has(race.id),
      unlockHint: 'Playable from character creation.',
      tagline: overlay?.taglineKey ? registry.strings.t(overlay.taglineKey) : undefined,
      loreBody: overlay ? registry.strings.t(overlay.bodyKey) : registry.strings.t(race.loreKey),
      authorNote: overlay?.authorNoteKey ? registry.strings.t(overlay.authorNoteKey) : undefined,
      quickStats: [
        { label: 'Skill Bonuses', value: String(race.skillBonuses.length) },
        { label: 'Passives', value: String(race.passives.length) },
        { label: 'Rep Mods', value: String(race.factionRepMods.length) },
      ],
      relatedLinks,
    });
  }

  // 3. CLASSES & SUBCLASSES (20 Classes)
  for (const cls of registry.classes.all()) {
    const unlocked = saveState.account.unlockedClassIds.includes(cls.id) || cls.isStarter;
    const charLv = activeChar.classLevels[cls.id]?.level ?? 0;
    const relatedLinks: CodexCrossLink[] = cls.skillBonuses
      .slice(0, 4)
      .map((sb): CodexCrossLink | null => {
        const sk = registry.skills.get(sb.skillId);
        return sk
          ? { id: sk.id, label: registry.strings.t(sk.nameKey), category: 'skills' }
          : null;
      })
      .filter((x): x is CodexCrossLink => x !== null);

    entries.push({
      id: cls.id,
      entityId: cls.id,
      category: 'classes',
      title: registry.strings.t(cls.nameKey),
      subtitle: `${cls.category} · ${cls.subclasses.map((s) => registry.strings.t(s.nameKey)).join(' / ')}`,
      imageKey: cls.imageKey,
      filterTag: cls.category,
      tierLabel: unlocked ? 'Unlocked' : 'Locked',
      discovered: true,
      unread: unreadSet.has(cls.id),
      pinned: pinnedSet.has(cls.id),
      unlockHint: cls.isStarter ? 'Starter class.' : 'Unlock via milestone or visit Vaelor, Arbiter of Paths.',
      tagline: `${cls.category.toUpperCase()} Discipline · Resources: ${cls.resources.join(', ')}`,
      loreBody: `Allowed weapons: ${cls.allowedWeaponClasses.join(', ')}. Armor weights: ${cls.allowedArmorWeights.join(', ')}. ${cls.allowShield ? 'May equip shields.' : 'No shield proficiency.'}`,
      quickStats: [
        { label: 'Your Level', value: charLv > 0 ? `Lv ${charLv}` : 'Untrained' },
        { label: 'Core Abilities', value: String(cls.coreAbilityIds.length) },
        { label: 'Subclasses', value: String(cls.subclasses.length) },
        { label: 'Resources', value: cls.resources.join(' / ') },
      ],
      relatedLinks,
      sortLevel: charLv,
    });
  }

  // 4. ALL 150 SKILLS
  for (const sk of registry.skills.all()) {
    const curLv = activeChar.skills[sk.id]?.level ?? 1;
    const actions = registry.actions.bySkill(sk.id);
    const passives = registry.passives.bySkill(sk.id);
    const milestones = registry.milestones.bySkill(sk.id);
    const relatedLinks: CodexCrossLink[] = sk.synergyEdges
      .slice(0, 6)
      .map((edge): CodexCrossLink | null => {
        const target = registry.skills.get(edge.targetSkillId);
        return target
          ? {
              id: target.id,
              label: `Synergy → ${registry.strings.t(target.nameKey)}`,
              category: 'skills',
            }
          : null;
      })
      .filter((x): x is CodexCrossLink => x !== null);

    const catDisplay = CODEX_SKILL_CATEGORY_LABELS[sk.category] ?? sk.category;
    entries.push({
      id: sk.id,
      entityId: sk.id,
      category: 'skills',
      title: registry.strings.t(sk.nameKey),
      subtitle: `${catDisplay} · Lv ${curLv}/500`,
      imageKey: sk.imageKey,
      filterTag: sk.category,
      tierLabel: `Lv ${curLv}`,
      discovered: true,
      unread: unreadSet.has(sk.id),
      pinned: pinnedSet.has(sk.id),
      unlockHint: 'Trainable from the Skills screen.',
      tagline: `${catDisplay} · Mechanic: ${sk.mechanicType.replace(/_/g, ' ')}`,
      loreBody: registry.strings.t(sk.descriptionKey),
      quickStats: [
        { label: 'Category', value: catDisplay },
        { label: 'Level', value: `${curLv} / 500` },
        { label: 'Base XP', value: String(sk.xpCurve.baseXp) },
        { label: 'Actions', value: String(actions.length) },
        { label: 'Passives', value: String(passives.length) },
        { label: 'Milestones', value: String(milestones.length) },
        { label: 'Synergies', value: String(sk.synergyEdges.length) },
      ],
      relatedLinks: dedupeCrossLinks(relatedLinks),
      sortLevel: curLv,
    });
  }

  // 5. CRAFTING RECIPES
  for (const rec of registry.recipes.all()) {
    const skillDef = registry.skills.get(rec.skillId);
    const stationDef = rec.stationReq ? registry.stations.get(rec.stationReq.stationId) : undefined;
    const firstOut = rec.outputs[0] ? registry.items.get(rec.outputs[0].itemId) : undefined;
    const relatedLinks: CodexCrossLink[] = [];
    if (skillDef) {
      relatedLinks.push({ id: skillDef.id, label: registry.strings.t(skillDef.nameKey), category: 'skills' });
    }
    for (const inp of rec.inputs) {
      const it = registry.items.get(inp.itemId);
      if (it) {
        relatedLinks.push({ id: it.id, label: `Needs: ${registry.strings.t(it.nameKey)}`, category: 'materials' });
      }
    }
    for (const out of rec.outputs) {
      const it = registry.items.get(out.itemId);
      if (it) {
        relatedLinks.push({ id: it.id, label: `Creates: ${registry.strings.t(it.nameKey)}`, category: 'materials' });
      }
    }
    entries.push({
      id: rec.id,
      entityId: rec.id,
      category: 'crafting',
      title: registry.strings.t(rec.nameKey),
      subtitle: `${skillDef ? registry.strings.t(skillDef.nameKey) : rec.skillId} Lv ${rec.levelReq}`,
      imageKey: firstOut?.imageKey ?? skillDef?.imageKey,
      filterTag: rec.skillId,
      tierLabel: `Lv ${rec.levelReq}`,
      discovered: true,
      unread: unreadSet.has(rec.id),
      pinned: pinnedSet.has(rec.id),
      unlockHint: `Reach ${skillDef ? registry.strings.t(skillDef.nameKey) : rec.skillId} Lv ${rec.levelReq}.`,
      tagline: stationDef
        ? `Station: ${registry.strings.t(stationDef.nameKey)} (Tier ${rec.stationReq?.minTier ?? 1}+)`
        : 'Field Craft (No Station Required)',
      loreBody: `Takes ${(rec.durationTicks / 10).toFixed(1)}s per craft and awards ${rec.xp} XP + ${rec.masteryXp} Mastery XP.`,
      quickStats: [
        { label: 'Skill Req', value: `Lv ${rec.levelReq}` },
        { label: 'XP', value: String(rec.xp) },
        { label: 'Time', value: `${(rec.durationTicks / 10).toFixed(1)}s` },
        { label: 'Station', value: stationDef ? registry.strings.t(stationDef.nameKey) : 'None' },
      ],
      relatedLinks,
      sortLevel: rec.levelReq,
    });
  }

  // 6. MATERIALS & ITEMS (with live Carried Inventory + Shared Account Bank Vault counts)
  for (const item of registry.items.all()) {
    const mat = item.materialId ? registry.materials.get(item.materialId) : undefined;
    const carried = invLookup.carriedByItemId.get(item.id) ?? 0;
    const bank = invLookup.bankByItemId.get(item.id) ?? 0;
    const producingRecs = registry.recipes.forItem(item.id);
    const usedInRecIds = recipesUsingItem.get(item.id) ?? [];
    const sourceActIds = actionsProducingItem.get(item.id) ?? [];

    const relatedLinks: CodexCrossLink[] = [];
    for (const r of producingRecs.slice(0, 3)) {
      relatedLinks.push({ id: r.id, label: `Craft: ${registry.strings.t(r.nameKey)}`, category: 'crafting' });
    }
    for (const rid of usedInRecIds.slice(0, 3)) {
      const r = registry.recipes.get(rid);
      if (r) {
        relatedLinks.push({ id: r.id, label: `Used In: ${registry.strings.t(r.nameKey)}`, category: 'crafting' });
      }
    }
    for (const aid of sourceActIds.slice(0, 2)) {
      const a = registry.actions.get(aid);
      if (a) {
        const sk = registry.skills.get(a.skillId);
        if (sk) {
          relatedLinks.push({ id: sk.id, label: `Source: ${registry.strings.t(sk.nameKey)}`, category: 'skills' });
        }
      }
    }

    const itemSet = item.setId ? registry.sets.get(item.setId) : undefined;
    const setLoreSuffix = itemSet
      ? `\n\nEquipment Set: ${registry.strings.t(itemSet.nameKey)} (${itemSet.bonuses.map((b) => `${b.requiredPieces}pc: ${b.description}`).join(' | ')})`
      : '';

    entries.push({
      id: item.id,
      entityId: item.id,
      category: 'materials',
      title: registry.strings.t(item.nameKey),
      subtitle: itemSet
        ? `${registry.strings.t(itemSet.nameKey)} · ${item.equipSlot ?? item.kind}`
        : mat
          ? `${mat.ladder} · Ceiling: ${mat.maxItemTierCeiling}`
          : `${item.kind}${item.equipSlot ? ` · ${item.equipSlot}` : ''}`,
      imageKey: item.imageKey,
      filterTag: mat ? mat.ladder : itemSet ? 'set_gear' : item.kind,
      tierLabel: mat ? mat.maxItemTierCeiling : itemSet ? `Band ${itemSet.progressionBand}` : item.kind,
      discovered: true,
      unread: unreadSet.has(item.id),
      pinned: pinnedSet.has(item.id),
      unlockHint: 'Gather, craft, or loot this item across Kaeldrin.',
      tagline: mat
        ? `${mat.ladder.toUpperCase()} Ladder · Band Lv ${mat.levelBand[0]}–${mat.levelBand[1]}`
        : itemSet
          ? `SET PIECE · ${registry.strings.t(itemSet.nameKey)} · Base Value ${item.baseValue}g`
          : `${item.kind.toUpperCase()} · Base Value ${item.baseValue}g`,
      loreBody: `${registry.strings.t(item.descriptionKey)}${setLoreSuffix}`,
      quickStats: [
        { label: 'Carried Bag', value: String(carried) },
        { label: 'Shared Bank', value: String(bank) },
        { label: 'Total Owned', value: String(carried + bank) },
        { label: 'Base Value', value: `${item.baseValue}g` },
        ...(itemSet ? [{ label: 'Equipment Set', value: registry.strings.t(itemSet.nameKey) }] : []),
        ...(mat ? [{ label: 'Tier Ceiling', value: mat.maxItemTierCeiling }] : []),
      ],
      relatedLinks,
      carriedCount: carried,
      bankCount: bank,
      sortLevel:
        mat?.levelBand[0] ??
        (itemSet ? itemSet.progressionBand * 25 : 1),
    });
  }

  // 7. SKILL SYNERGIES
  for (const sk of registry.skills.all()) {
    for (let idx = 0; idx < sk.synergyEdges.length; idx++) {
      const edge = sk.synergyEdges[idx]!;
      const target = registry.skills.get(edge.targetSkillId);
      if (!target) continue;
      const synId = `syn_${sk.id}_${target.id}_${idx}`;
      const srcName = registry.strings.t(sk.nameKey);
      const tgtName = registry.strings.t(target.nameKey);
      const catDisplay = CODEX_SKILL_CATEGORY_LABELS[sk.category] ?? sk.category;
      entries.push({
        id: synId,
        entityId: sk.id,
        category: 'synergies',
        title: `${srcName} → ${tgtName}`,
        subtitle: `${catDisplay} · Every ${edge.perLevels} levels · ${edge.effect.stat} (${edge.effect.op} ${edge.effect.value})`,
        imageKey: sk.imageKey,
        filterTag: sk.category,
        discovered: true,
        unread: false,
        pinned: pinnedSet.has(synId),
        unlockHint: 'Active automatically as you level the source skill.',
        tagline: `${srcName} (${catDisplay}) amplifies ${tgtName}`,
        loreBody: registry.strings.t(edge.descriptionKey),
        quickStats: [
          { label: 'Category', value: catDisplay },
          { label: 'Source Lv', value: String(activeChar.skills[sk.id]?.level ?? 1) },
          { label: 'Step', value: `Every ${edge.perLevels} Lv` },
          { label: 'Modifier', value: `${edge.effect.op === 'add' ? '+' : '×'}${edge.effect.value} ${edge.effect.stat}` },
        ],
        relatedLinks: [
          { id: sk.id, label: srcName, category: 'skills' },
          { id: target.id, label: tgtName, category: 'skills' },
        ],
        sortLevel: activeChar.skills[sk.id]?.level ?? 1,
      });
    }
  }

  // 8. BESTIARY (Dynamic Drop Tables + Kill Counts)
  for (const enemy of registry.enemies.all()) {
    const kills = killCounts[enemy.id] ?? 0;
    const isStarterOrKilled =
      kills > 0 ||
      enemy.level <= 10 ||
      discoveredLore.has(enemy.id) ||
      enemy.tier === 'common';
    const lootTable = registry.lootTables.get(enemy.lootTableId);
    const relatedLinks: CodexCrossLink[] = [];
    if (enemy.factionId) {
      const fac = registry.factions.get(enemy.factionId);
      if (fac) {
        relatedLinks.push({ id: fac.id, label: registry.strings.t(fac.nameKey), category: 'regions_factions' });
      }
    }
    if (lootTable) {
      for (const drop of [...lootTable.fixedDrops, ...lootTable.rollingDrops].slice(0, 4)) {
        const it = registry.items.get(drop.itemId);
        if (it) {
          relatedLinks.push({ id: it.id, label: `Drop: ${registry.strings.t(it.nameKey)}`, category: 'materials' });
        }
      }
    }
    entries.push({
      id: enemy.id,
      entityId: enemy.id,
      category: 'bestiary',
      title: isStarterOrKilled ? registry.strings.t(enemy.nameKey) : '??? (Unencountered Foe)',
      subtitle: isStarterOrKilled
        ? `Lv ${enemy.level} · ${enemy.combatStyle} · ${enemy.tier}`
        : `${enemy.tier} threat — defeat to log full dossier`,
      imageKey: enemy.imageKey,
      filterTag: enemy.tier,
      tierLabel: `Lv ${enemy.level}`,
      discovered: isStarterOrKilled,
      unread: unreadSet.has(enemy.id),
      pinned: pinnedSet.has(enemy.id),
      unlockHint: `Encounter and defeat this ${enemy.tier} foe in combat or dungeons to reveal full stats and drop tables.`,
      tagline: `${enemy.combatStyle.toUpperCase()} ${enemy.tier} · Defeated: ${kills}`,
      loreBody: `A Lv ${enemy.level} ${enemy.tier} adversary fighting with ${enemy.combatStyle} discipline.`,
      quickStats: [
        { label: 'Level', value: String(enemy.level) },
        { label: 'Max HP', value: String(enemy.maxHp) },
        { label: 'Style', value: enemy.combatStyle },
        { label: 'Kills', value: String(kills) },
        { label: 'XP Reward', value: String(enemy.xpReward) },
      ],
      relatedLinks,
      killCount: kills,
      sortLevel: enemy.level,
    });
  }

  // 9. REGIONS & FACTIONS (10 Factions + Anchor Regions + Generated Frontier Regions)
  for (const fac of registry.factions.all()) {
    const overlay = findLoreOverlay(fac.id, 'faction', registry);
    const rep = activeChar.factionReputation[fac.id] ?? 0;
    const rank = getFactionRankInfo(fac, rep);
    const homeReg = registry.regions.get(fac.homeRegionId);
    const relatedLinks: CodexCrossLink[] = [];
    if (homeReg) {
      relatedLinks.push({
        id: homeReg.id,
        label: `Home: ${getRegionDisplayName(homeReg, registry)}`,
        category: 'regions_factions',
      });
    }
    if (overlay) {
      relatedLinks.push({ id: overlay.id, label: registry.strings.t(overlay.titleKey), category: 'lore' });
    }
    entries.push({
      id: fac.id,
      entityId: fac.id,
      category: 'regions_factions',
      title: registry.strings.t(fac.nameKey),
      subtitle: `Faction · Rank ${rank.rank} (${rep} Rep)`,
      imageKey: fac.imageKey,
      filterTag: 'faction',
      tierLabel: `Rank ${rank.rank}`,
      discovered: true,
      unread: unreadSet.has(fac.id),
      pinned: pinnedSet.has(fac.id),
      unlockHint: 'Build standing through regional quests and diplomacy.',
      tagline: registry.strings.t(fac.philosophyKey),
      loreBody: overlay ? registry.strings.t(overlay.bodyKey) : registry.strings.t(fac.philosophyKey),
      authorNote: overlay?.authorNoteKey ? registry.strings.t(overlay.authorNoteKey) : undefined,
      quickStats: [
        { label: 'Standing', value: `Rank ${rank.rank}` },
        { label: 'Reputation', value: String(rep) },
        { label: 'Tokens', value: String(activeChar.factionTokens[fac.id] ?? 0) },
        { label: 'Disposition', value: fac.disposition === 'hostile_all' ? 'Hostile' : 'Political' },
      ],
      relatedLinks,
    });
  }

  for (const reg of getAllRegions(saveState.world, registry)) {
    const isFrontier = Boolean(reg.frontierMeta);
    const discovered = discoveredRegions.has(reg.id) || isFrontier || reg.id === 'oakhaven_reach';
    const overlay = findLoreOverlay(reg.id, 'region', registry);
    const dynState =
      saveState.world.anchorRegionStates?.[reg.id] ?? reg.defaultDynamicState ?? 'prosperous';
    const fac = registry.factions.get(reg.controllingFactionId);
    const relatedLinks: CodexCrossLink[] = [];
    if (fac) {
      relatedLinks.push({
        id: fac.id,
        label: `Faction: ${registry.strings.t(fac.nameKey)}`,
        category: 'regions_factions',
      });
    }
    for (const eid of reg.enemyIds.slice(0, 3)) {
      const en = registry.enemies.get(eid);
      if (en) {
        relatedLinks.push({ id: en.id, label: `Foe: ${registry.strings.t(en.nameKey)}`, category: 'bestiary' });
      }
    }
    if (overlay) {
      relatedLinks.push({ id: overlay.id, label: registry.strings.t(overlay.titleKey), category: 'lore' });
    }

    entries.push({
      id: reg.id,
      entityId: reg.id,
      category: 'regions_factions',
      title: discovered ? getRegionDisplayName(reg, registry) : '??? (Uncharted Territory)',
      subtitle: `${isFrontier ? `Frontier Ring ${reg.frontierMeta?.ringDepth}` : 'Anchor Region'} · ${reg.safetyProfile.toUpperCase()} · ${dynState}`,
      filterTag: isFrontier ? 'frontier' : 'anchor',
      tierLabel: `Lv ${reg.levelBand[0]}–${reg.levelBand[1]}`,
      discovered,
      unread: unreadSet.has(reg.id),
      pinned: pinnedSet.has(reg.id),
      unlockHint: 'Travel to this region on the Interactive World Map to chart its full dossier.',
      tagline: overlay?.taglineKey
        ? registry.strings.t(overlay.taglineKey)
        : `${reg.biome.replace(/_/g, ' ')} · ${reg.xpMult}x XP / ${reg.lootMult}x Loot`,
      loreBody: reg.frontierMeta
        ? reg.frontierMeta.localLoreFragment
        : overlay
          ? registry.strings.t(overlay.bodyKey)
          : getRegionDisplayDescription(reg, registry),
      authorNote: overlay?.authorNoteKey ? registry.strings.t(overlay.authorNoteKey) : undefined,
      quickStats: [
        { label: 'Level Band', value: `${reg.levelBand[0]}–${reg.levelBand[1]}` },
        { label: 'Safety', value: reg.safetyProfile.toUpperCase() },
        { label: 'State', value: dynState },
        { label: 'XP / Loot', value: `${reg.xpMult}x / ${reg.lootMult}x` },
      ],
      relatedLinks,
    });
  }

  // Append Dungeons & Dedicated Raids under Regions & World
  for (const dung of registry.dungeons.all()) {
    const reg = registry.regions.get(dung.regionId);
    const clears = dung.isRaid
      ? saveState.account.raidClears?.[dung.id] ?? 0
      : saveState.account.dungeonClears?.[dung.id] ?? 0;
    const relatedLinks: CodexCrossLink[] = [];
    if (reg) {
      relatedLinks.push({
        id: reg.id,
        label: `Region: ${getRegionDisplayName(reg, registry)}`,
        category: 'regions_factions',
      });
    }
    entries.push({
      id: `dungeon_codex_${dung.id}`,
      entityId: dung.id,
      category: 'regions_factions',
      title: registry.strings.t(dung.nameKey),
      subtitle: `${dung.isRaid ? 'Raid (4–8 Party)' : 'Dungeon'} · Lv ${dung.recommendedLevel} · ${dung.pacingTier ?? 'medium'}`,
      filterTag: dung.isRaid ? 'raid' : 'dungeon',
      tierLabel: `Lv ${dung.recommendedLevel}`,
      discovered: true,
      unread: unreadSet.has(dung.id),
      pinned: pinnedSet.has(`dungeon_codex_${dung.id}`),
      unlockHint: dung.isRaid
        ? 'Assemble a 4 to 8 member party in Combat → Raids to challenge.'
        : 'Challenge from Combat → Dungeons across Novice to Abyssal difficulties.',
      tagline: dung.isRaid
        ? `Dedicated ${dung.minPartySize ?? 4}–${dung.maxPartySize ?? 8} Party Raid · ${clears} Clears`
        : `${Object.keys(dung.rooms).length} Rooms · ${clears} Clears`,
      loreBody: `${registry.strings.t(dung.nameKey)} in ${reg ? getRegionDisplayName(reg, registry) : dung.regionId}. Recommended Level ${dung.recommendedLevel}.`,
      quickStats: [
        { label: 'Type', value: dung.isRaid ? 'Raid' : 'Dungeon' },
        { label: 'Rec. Level', value: String(dung.recommendedLevel) },
        { label: 'Pacing', value: dung.pacingTier ?? 'medium' },
        { label: 'Clears', value: String(clears) },
      ],
      relatedLinks,
    });
  }

  // 10. ACHIEVEMENTS & ACCOUNT FEATS (All 72 MMO-Scale Achievements)
  const achProgressList = getAchievementProgressList(saveState, registry);
  for (const row of achProgressList) {
    const progressLabel = `${row.currentValue} / ${row.targetValue}`;
    entries.push({
      id: row.def.id,
      entityId: row.def.id,
      category: 'achievements',
      title: row.def.name,
      subtitle: `${row.def.category} · ${row.unlocked ? 'Completed' : progressLabel}`,
      filterTag: row.def.category,
      tierLabel: row.unlocked ? 'Done' : progressLabel,
      discovered: true,
      unread: false,
      pinned: pinnedSet.has(row.def.id),
      unlockHint: row.def.description,
      tagline: row.unlocked
        ? `Completed (+${row.def.accountXpReward} Acc XP${row.def.titleReward ? ` · Title: ${row.def.titleReward}` : ''})`
        : `In Progress (+${row.def.accountXpReward} Acc XP)`,
      loreBody: row.def.description,
      quickStats: [
        { label: 'Status', value: row.unlocked ? 'Completed' : 'In Progress' },
        { label: 'Progress', value: progressLabel },
        { label: 'Reward', value: `+${row.def.accountXpReward} Acc XP` },
      ],
      relatedLinks: [],
    });
  }

  // Final deduplication pass across all categories & cross-links so zero React duplicate keys can ever occur
  const seenEntries = new Set<string>();
  const deduped: CodexEntrySummary[] = [];
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i]!;
    const entryKey = `${entry.category}::${entry.id}`;
    if (seenEntries.has(entryKey)) continue;
    seenEntries.add(entryKey);
    if (entry.relatedLinks.length > 1) {
      entry.relatedLinks = dedupeCrossLinks(entry.relatedLinks);
    }
    deduped.push(entry);
  }

  return deduped;
}
