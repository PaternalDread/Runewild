# Runewild Content Authoring Guide

Runewild (`v0.7.0-final`) is **strictly data-driven**: all 150 skills (Level Cap 500), actions, Phase 0 mechanics, 96 materials (8 ladders × 12 tiers), 113 modular Equipment Sets (across 13 canonical slots), 785 crafting recipes, workshop stations, passives, 10 races, 20 classes (40 subclasses, Lv 20/40 free swap), 200 race×class synergies, enemies, dungeons, 10 factions, 10 Anchor regions, NPCs, dialogues, quests, lore entries, and achievements are authored as typed content modules under `src/content/**` and compiled into the immutable `ContentRegistry`.

Every content change is validated at build/CI time by the Content Linter (`npm run lint:content`) and automatically surfaces in the **3-Pane Master Lore Codex** without duplicating any game data.

---

## Golden Rules for Content Authors

1. **Never delete or rename shipped Content IDs.** All shipped IDs are locked in `src/content/id-manifest.lock.json` (strictly append-only) so older saves migrate cleanly on load.
2. **Never introduce circular crafting dependencies.** `lintContentBundle()` runs Kahn's topological sort over all `recipes`. Any cycle (`A -> B -> A`) fails `npm run lint` immediately.
3. **Never embed simulation logic inside content files.** Content definitions are plain serializable TypeScript objects (`src/types/schema.ts`); behavioral hooks use Phase 0 `SkillMechanicType` parameters (`src/sim/mechanics/**`).
4. **Never duplicate game data in Lore Codex entries.** The Master Lore Codex (`src/content/lore/codexUnified.ts`) pulls stats, recipes, drop tables, inventory/bank counts, and kill counts live from `contentRegistry` and `SaveState`. Add narrative flavor via `loreEntries` linked by `entityId` / `relatedIds`.
5. **Externalize player-facing copy** in `src/content/strings/en.ts`.
6. **Honor the Global Design & Lore Bible Invariants:**
   - World is **Kaeldrin**; encroaching procedural frontier is **The Runewild**.
   - Canonical combat skill IDs are `attack`, `strength`, `defense`, `constitution`.
   - Synergy skill names are fixed: `Arcane Forging`, `Battle Alchemy`, `Rune-Carving`, `Beast-Bonding`, `Shadow-Weaving`.
   - Enemy `attackIntervalTicks` must be an integer multiple of `6` (`>= 6`), and UI must never expose enemy cooldown/intent telegraphs.
   - Faction Tokens are tracked **per character** (`character.factionTokens`), never account-wide.
   - Frontier factions obey geographical Lore Bible constraints in `src/sim/frontier.ts` (`LORE_COHERENT_FACTIONS_BY_SECTOR`).
   - All equipment & tool items must use one of the **13 canonical slots** (`main_hand`, `off_hand`, `head`, `chest`, `legs`, `feet`, `ring_1`, `ring_2`, `earring_1`, `earring_2`, `necklace`, `belt`, `tool`) and must be **100% obtainable** (0 orphaned gear/tools — backed by at least one acyclic recipe, loot table, Band 1–5 risk/reward drop pool, vendor, or quest reward).

---

## Worked Example 1: Adding a Skill Action & Material

1. **Define the Material & Item** in `src/content/items/**` (or `src/content/items/materialLadders.ts`):
   - Register `MaterialDef` (`id`, `nameKey`, `ladder`, `tier`, `maxItemTierCeiling`).
   - Register `ItemDef` (`id`, `nameKey`, `kind`, `baseValue`, `stackLimit`, `imageKey`, `materialId`).
2. **Add the Action** in `src/content/skills/**`:
   - Set `id`, `skillId`, `masteryId`, `levelReq`, `durationTicks`, `xp`, `masteryXp`, `inputs`, `outputs`, optional `toolReq` / `stationReq`.
3. **Register Strings** in `src/content/strings/en.ts`.
4. **Append new IDs** to `src/content/id-manifest.lock.json` and run `npm run lint:content`.

---

## Worked Example 2: Adding a Crafting Recipe (DAG-Safe)

Add a `RecipeDef` in `src/content/recipes/**`:
- Every `itemId` in `inputs`, `outputs`, and `byproducts` must exist in `ITEMS`.
- Every `stationReq.stationId` must exist in `STATIONS`.
- The Workshop (`WorkshopView.tsx`), Crafting DAG Viewer (`CraftingDagViewer.tsx`), and Master Lore Codex (`crafting` & `materials` tabs) automatically discover and cross-link the new recipe.

---

## Worked Example 3: Adding a Lore Codex Chronicle or Entity Narrative

In `src/content/lore/part4aLore.ts` (or a new lore module wired into `src/content/bundle.ts`):
```ts
{
  id: 'lore_example_chronicle',
  titleKey: 'lore.example.title',
  taglineKey: 'lore.example.tagline',
  bodyKey: 'lore.example.body',
  authorNoteKey: 'lore.example.note',
  category: 'frontier',
  entityId: 'oakhaven_reach', // optional link to region/faction/race/class/skill/enemy
  discoveryHintKey: 'lore.example.hint',
  relatedIds: ['valerian_crown', 'oakhaven_reach'],
}
```
- Do not repeat numeric stats in `bodyKey`; the Master Lore Codex renders the Quick-Stat Strip and Tabbed Sub-Panes directly from the live registry definition.
- Append `'lore_example_chronicle'` to `src/content/id-manifest.lock.json`.

---

## Worked Example 4: Adding a Region, Faction, NPC, or Quest

- **Regions** (`src/content/world/regions.ts` / `part4aRegions.ts`): Include `mapCoords` (`x`, `y` on the `1000×640` continent SVG), `settlements`, `dominantLadders`, `safetyProfile`, `controllingFactionId`, `defaultDynamicState`, `enemyIds`, and `dungeonIds`. `InteractiveWorldMap.tsx` renders it automatically on the continent map and sub-map.
- **Factions** (`src/content/world/part4aFactions.ts`): Define `ranks`, `relationships`, `philosophyKey`, `disposition`, and vendor offers in `src/sim/factions.ts`.
- **Quests & NPCs** (`src/content/quests/part4aQuests.ts`): Reference valid `giverNpcId`, `objectives`, `rewards`, and optional `worldStateEffects` (such as `anchor_spine_complete` or `beyond_the_pale_complete`).
- **Frontier Geography Rules** (`src/sim/frontier.ts`): When adding new factions or biomes, update `FRONTIER_SECTOR_CONFIGS` and `LORE_COHERENT_FACTIONS_BY_SECTOR` so generated territories stay lore-coherent.

---

## Worked Example 5: Adding an Equipment Set (`src/content/sets/index.ts`)

1. Choose an `archetypeTag` (`weapon_2h`, `weapon_pair`, `armor_4pc`, `jewelry_6pc`, `skill_category_hybrid`, `subclass_armor`, or `generic_filler`) and a `progressionBand` (`1`–`5`).
2. Author each piece as an `ItemDef` with `setId`, canonical `equipSlot`, and optional `isTwoHanded`, `classId`, `subclassId`, or `skillCategoryTag`.
3. Add an acyclic crafting recipe (using strictly raw/refined materials so Kahn's DAG sort remains cycle-free) and register the item in `SET_DROP_POOLS_BY_BAND[band]` so harder content yields higher-band, higher-tier drops.
4. Register the `EquipmentSetDef` with `bonuses` (`1pc`, `2pc`, `4pc`, `6pc`, or `11pc` with `requiresMatchingTool: true` for Skill Category Hybrids), add strings to `SET_STRINGS`, and append all new item, recipe, and set IDs to `src/content/id-manifest.lock.json`.

---

## Verification Checklist After Authoring Content

Always run both commands before committing content updates:
```bash
npm run lint
npm test
```
A green run guarantees:
- Zero TypeScript errors (`tsc --noEmit`).
- Zero broken cross-references or duplicate IDs in `ContentRegistry`.
- Zero circular dependencies in the Crafting DAG.
- Full compatibility with `id-manifest.lock.json`, save migrations, Interactive World Map, and Master Lore Codex.
