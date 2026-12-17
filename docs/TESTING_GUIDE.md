# Runewild Testing & Verification Guide

Runewild (`v0.7.0-final`) uses **Vitest**, **TypeScript (`tsc --noEmit`)**, a custom **Content & DAG Linter**, and React server-side rendering smoke/stability tests to verify simulation determinism, Level Cap 500 pacing, 13-slot Equipment & 113-set bonuses, 100% gear obtainability, Frontier coherence, Codex duplicate-key hygiene, persistence safety, and zero-console-error UI integrity.

---

## Commands

| Command | What it verifies |
| --- | --- |
| `npm test` | Runs the complete Vitest suite across `src/sim/`, `src/registry/`, `src/persistence/`, and `src/components/`. |
| `npm run lint` | Runs `tsc --noEmit` (strict TypeScript) followed by `tsx scripts/lintContent.ts` (referential integrity + Kahn DAG cycle detection). |
| `npm run lint:content` | Runs only the Content Linter and prints registry counts + DAG node/edge stats. |
| `npm run build` | Builds the production Web/PWA bundle (`dist/`). |
| `BUILD_TARGET=desktop npm run build` | Builds the production Desktop bundle with relative (`./`) asset paths for Electron. |

---

## Test Suite Structure

### 1. Core Simulation, Skills & Crafting (`src/sim/*.test.ts`)
- **`engine.test.ts`**: Fixed `0.1s` ticks, deterministic PRNG replay, and 48h (`1,728,000` ticks) offline catch-up `< 500ms`.
- **`skills.test.ts` & `passives.test.ts`**: Long-tail XP curves past Lv 100, Mastery cap rule `min(earnedMastery, currentSkillLevel)`, Action Queue, Progressive Passive Slots (`0 -> 5`), and individual passive gating.
- **`megaBatch1.test.ts` & `megaBatch2.test.ts`**: Phase 0 generic skill mechanics, all 16 Gathering skills, 35 Processing skills, full 150-skill registry, T1–T12 material ladders, synergy edges, and 48h offline `< 500ms` with 150 skills.
- **`crafting.test.ts`, `inventory.test.ts`, `inventoryPatch.test.ts`**: Cycle-free Crafting DAG, stations, Tool Belt wear/repair/salvage, 0-durability broken penalty (`-99%`), unlimited material stacks, 10-slot equipment, Shared Account Bank, and Outfitter anti-arbitrage pricing.
- **`combat.test.ts`**: `0.1s` combat loop, 6-tick interval multiples, Combat Triangle (`±25%` dmg, `±15%` acc), 4 slotted abilities + Auto-Cast, Auto-Eat, branching dungeons, regional death penalties, and monotonic Combat Log IDs.
- **`part3aRaceClass.test.ts` & `part3bEndgame.test.ts`**: 10 races, 20 classes, 40 subclasses, 200-pairing synergy matrix, Prestige/Rebirth & Legacy Points, World Tiers I–V, Account Level & Perks, Relics, Infinite Dungeon, Party combat, Mock Arena Duels, and Calendar Events.
- **`part4aWorldAndUx.test.ts`**: 10 Factions, 10 Anchor Regions, dynamic states, Anchor quests/NPCs, Class Master NPC & Rune-gated respec, 150 unique skill icons + 20 class icons, and save migrations (`0.5.0-p4a`).
- **`part4bFrontierCodex.test.ts`**: Procedural Infinite Frontier unlock gates, deterministic seeded generation, Lore Bible & faction border constraints, `0.5.0-p4a -> 0.6.0-final` migration & RW1 persistence, Frontier travel & combat integration (kept distinct from Infinite Dungeon), Unified Master Lore Codex single-source-of-truth counts (Carried + Shared Bank + Bestiary `killCounts` + drop tables + `???` hints + unread/pin actions), save `< 2MB`, and 48h offline `< 500ms`.
- **`v070Overhaul.test.ts`**: Hard Level Cap 500 & 3-band finite XP curve, Lv 20 / Lv 40 Subclass unlocks + free subclass swapping (0 Runes) vs Rune-gated Base Class respec, 13-slot Equipment Paperdoll & zero-loss `0.6.0-final -> 0.7.0-final` migration, all 113 Equipment Sets (including 1pc 2H, 2pc paired, Subclass ability boosts, 11pc Skill Hybrid Master Bonus), 100% gear/tool obtainability audit (0 orphaned gear), `resolveRiskRewardGearDrop` scaling across difficulty tiers, all 16 expanded Dev/Cheat intents + 50× sim speed, append-only manifest verification, and 48h offline `< 500ms`.
- **`m7m8m9.test.ts` & `e2eBundle2.test.ts`**: Full end-to-end player lifecycle, dual-slot atomic saves, RW1 export/import, corrupted-save fallback, and local crash log ring buffer cap (30).

### 2. Registry & Content Linter (`src/registry/*.test.ts`)
- **`linter.test.ts`**: Validates shipped content bundle (`0` errors, `0` DAG cycles, 113 Equipment Sets) plus negative tests proving broken references, duplicate IDs, and circular crafting recipes fail fast.

### 3. UI Render Stability & Zero Console Errors (`src/components/*.test.ts`)
- **`uiStability.test.ts`, `m10Ui.test.ts`, `m11m12Ui.test.ts`, `part4aUi.test.ts`**: Verifies all views, modals, accessibility settings, Workshop/Inventory/Character/Quests/Factions/Achievements/Endgame screens, and zero enemy cooldown/intent telegraphs render with `0` console errors/warnings.
- **`part4bUi.test.ts`**: Verifies `InteractiveWorldMap`, `MasterLoreCodex`, and full `App` shell render cleanly with `0` console errors/warnings.
- **`v070Ui.test.ts`**: Codex duplicate-key regression across all 10 tabs + Bestiary Thornback Boar (`materials_item_raw_venison`), 13-slot Equipment Paperdoll & 11pc Set Bonuses UI, `/ 500` & Free Subclass Switch UI, `UpdatesPanel` (`v0.7.0`), and collapsed-by-default 8-tab `DevToolsPanel` with `0` console errors/warnings.

---

## Pure Simulation Layer Audit

To confirm zero browser, React, audio, or non-deterministic calls ever leak into `src/sim/`:
```bash
grep -rnIE "from 'react'|from \"react\"|window\.|document\.|localStorage|Date\.now|Math\.random|@capacitor|AudioContext|electron" src/sim/
```
This command must return **no matches**.

---

## Performance & Integrity Budgets

- **48-Hour Offline Catch-Up (`1,728,000` ticks)**: `< 500ms` across all offline suites.
- **Serialized Save Footprint**: `< 2 MB` (even with 12+ generated Frontier territories).
- **Content Linter**: `0` errors, `0` warnings, `0` DAG cycles.
- **Console Hygiene**: `0` React key collisions, `0` update-depth loops, `0` runtime errors or warnings.
