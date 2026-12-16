# Runewild Content Authoring Guide

Runewild is **strictly data-driven**: skills, actions, materials, items, crafting recipes, workshop stations, passives, races, classes, subclasses, enemies, dungeons, NPCs, dialogues, quests, factions, regions, lore entries, and achievements are all authored as typed content modules under `src/content/**` and compiled into the immutable `ContentRegistry`.

Every content change is validated at build/CI time by the Content Linter (`npm run lint:content`).

---

## Golden Rules for Content Authors

1. **Never delete or rename shipped Content IDs.** All shipped IDs are tracked in `src/content/id-manifest.lock.json` so older saves never break on load. Add new IDs instead, or mark deprecated definitions rather than removing them.
2. **Never introduce circular crafting dependencies.** `lintContentBundle()` runs Kahn's topological sort over all `recipes`. Any cycle (`A -> B -> A`) fails `npm run lint` immediately.
3. **Never embed simulation logic inside content files.** Content definitions are plain serializable TypeScript objects (`src/types/schema.ts`).
4. **Externalize player-facing copy when adding UI labels.** Put reusable UI strings in `src/content/strings/en.ts`.
5. **Honor the 5 Global Design Corrections:**
   - World lore is **Kaeldrin**, encroaching frontier is **The Runewild**.
   - Canonical combat skill IDs are `attack`, `strength`, `defense`, `constitution`.
   - Synergy skill names (post-MVP) are fixed: `Arcane Forging`, `Battle Alchemy`, `Rune-Carving`, `Beast-Bonding`, `Shadow-Weaving`.
   - Offline death penalty shifts equipment durability/inventory loss unambiguously by region safety tier.
   - Faction Tokens are stored **per character** (`character.factionTokens`), never account-wide.

---

## Worked Example 1: Adding a New Skill Action & Material

1. **Define the Material & Item** in `src/content/items/index.ts`:
```ts
// Inside MATERIALS:
{
  id: 'mat_oak_log',
  name: 'Oak Log',
  tier: 2,
  category: 'wood',
  baseValue: 6,
  description: 'Dense heartwood harvested from Ironcrag oaks.',
}

// Inside ITEMS:
{
  id: 'item_oak_log',
  name: 'Oak Log',
  category: 'material',
  tier: 2,
  stackable: true,
  baseValue: 6,
  materialId: 'mat_oak_log',
  description: 'Sturdy timber for reinforced hafts and workshop upgrades.',
}
```

2. **Add the Action** in `src/content/skills/index.ts`:
```ts
// Inside ACTIONS:
{
  id: 'act_chop_oak',
  skillId: 'woodcutting',
  name: 'Chop Oak Trees',
  requiredLevel: 15,
  durationTicks: 30, // 3.0s at 0.1s/tick
  xpReward: 42,
  masteryXpReward: 18,
  toolCategory: 'axe',
  outputs: [{ itemId: 'item_oak_log', minQty: 1, maxQty: 1, chance: 1 }],
  description: 'Fell mature Ironcrag oaks for dense lumber.',
}
```

3. **Register the Action on its Skill** (`SKILLS` → `woodcutting.actionIds.push('act_chop_oak')`).
4. **Update `src/content/id-manifest.lock.json`** with the new IDs (`mat_oak_log`, `item_oak_log`, `act_chop_oak`) and run `npm run lint:content`.

---

## Worked Example 2: Adding a Crafting Recipe (DAG-Safe)

Add the recipe in `src/content/recipes/index.ts`:
```ts
{
  id: 'rec_oak_shield',
  skillId: 'smithing',
  name: 'Reinforced Oak Buckler',
  requiredLevel: 18,
  durationTicks: 40, // 4.0s
  xpReward: 95,
  masteryXpReward: 30,
  stationId: 'station_forge',
  requiredStationTier: 2,
  toolCategory: 'hammer',
  inputs: [
    { itemId: 'item_oak_log', qty: 4 },
    { itemId: 'item_bronze_ingot', qty: 2 },
  ],
  outputs: [{ itemId: 'item_oak_buckler', qty: 1, chance: 1 }],
  byproducts: [{ itemId: 'item_slag_scrap', qty: 1, chance: 0.15 }],
  description: 'Iron-banded oak shield offering reliable early defense.',
}
```
- Make sure every `itemId` in `inputs`, `outputs`, and `byproducts` exists in `ITEMS`.
- Make sure `stationId` exists in `STATIONS`.
- The DAG viewer (`CraftingDagViewer`) automatically discovers and visualizes the new recipe chain.

---

## Worked Example 3: Adding a Passive Activity with Progression & Gold Unlock

In `src/content/skills/index.ts` under `PASSIVES`:
```ts
{
  id: 'passive_oak_sawmill',
  skillId: 'woodcutting',
  name: 'Ironcrag Sawmill',
  description: 'Automated waterwheel mill slowly produces timber.',
  slotCost: 1,
  intervalTicks: 240, // 24s per pulse
  xpPerPulse: 20,
  outputs: [{ itemId: 'item_oak_log', qty: 1 }],
  unlockConditions: [{ type: 'skill_level', targetId: 'woodcutting', value: 15 }],
  goldUnlockCost: 300,
}
```
- Use `altUnlockConditions` if an OR condition is desired (e.g., Sparring Dummy accepts `Attack Lv 5` OR `Strength Lv 5`).
- Both `src/sim/passives.ts` and `SkillsView.tsx` automatically enforce and render the unlock rule.

---

## Worked Example 4: Adding an Enemy & Loot Table

In `src/content/combat/index.ts` under `ENEMIES`:
```ts
{
  id: 'enemy_crag_boar',
  name: 'Ironcrag Tusker',
  regionId: 'ironcrag_foothills',
  combatStyle: 'melee', // 'melee' | 'ranged' | 'magic'
  level: 10,
  maxHp: 195,
  attackIntervalTicks: 24, // integer multiple of 6 ticks (>= 6)
  minHit: 10,
  maxHit: 18,
  accuracy: 68,
  evasion: 36,
  armor: 14,
  xpReward: 78,
  goldMin: 12,
  goldMax: 24,
  lootTable: [
    { itemId: 'item_raw_venison', minQty: 1, maxQty: 2, chance: 0.65 },
    { itemId: 'item_iron_ore', minQty: 1, maxQty: 2, chance: 0.35 },
  ],
  description: 'Armored highland boar territorial around mine entrances.',
}
```
- Remember: `attackIntervalTicks` must be an integer multiple of `6` (`>= 6`, i.e., `>= 0.6s`).
- Never expose enemy cooldowns or intent telegraphs in UI components.

---

## Worked Example 5: Adding an Anchor NPC, Dialogue Tree & Quest

In `src/content/quests/index.ts`:
1. **Define the Quest** (`QUESTS`): specify `id`, `giverNpcId`, `regionId`, `steps` (with `kind: 'gather' | 'craft' | 'kill' | 'dungeon_clear' | 'talk'`), and `rewards` (gold, XP, items, faction standing, faction tokens, lore unlock IDs).
2. **Define the Dialogue Tree** (`DIALOGUES`): specify `rootNodeId` and `nodes` with branching `choices` that can `accept_quest`, `complete_quest`, `open_shop`, `goto`, or `close`.
3. **Attach to an NPC** (`NPCS`): reference `dialogueId`, `questIds`, and optional `shopStock`.

---

## Worked Example 6: Adding a Race or Class / Subclass

In `src/content/characters/index.ts`:
- **Races (`RACES`)**: define `id`, `name`, `homeland`, `lore`, `statModifiers`, `skillBonuses`, and `passiveTraits`.
- **Classes (`CLASSES`)**: define `id`, `name`, `combatStyle`, `resourceType`, `allowedWeaponTypes`, `allowedArmorWeights`, `abilityIds` (matching `ABILITIES` in `src/content/combat/index.ts`), and `subclassIds`.
- **Subclasses (`SUBCLASSES`)**: set `classId`, `unlockClassLevel` (typically `15`), `statBonuses`, and signature passive/ability bonuses.

---

## Verification Checklist After Authoring Content

Always run both commands before committing content updates:
```bash
npm run lint:content
npm test
```
A green run guarantees:
- Zero broken cross-references (`itemId`, `skillId`, `stationId`, `enemyId`, `questId`, `npcId`, `dialogueId`, `regionId`, `factionId`).
- Zero duplicate IDs.
- Zero circular dependencies in the Crafting DAG.
- Full compatibility with `id-manifest.lock.json` and existing save migrations.
