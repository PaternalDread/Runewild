# Runewild Testing & Verification Guide

Runewild uses **Vitest**, **TypeScript (`tsc --noEmit`)**, a custom **Content & DAG Linter**, and React server-side rendering smoke/stability tests to verify simulation determinism, persistence safety, and zero-console-error UI integrity.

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

### 1. Pure Simulation & Determinism (`src/sim/*.test.ts`)
- **`engine.test.ts`**: Fixed `0.1s` ticks, deterministic PRNG replay (identical seed + intents → identical final state hash), and 48h (`1,728,000` ticks) offline performance budget (`< 500ms`).
- **`skills.test.ts`**: Long-tail XP curves past Lv 100 (no hard cap), per-action Mastery cap rule `min(earnedMastery, currentSkillLevel)`, Action Queue stop conditions, and all 8 MVP skills.
- **`passives.test.ts`**: Progressive Passive Slot unlocking (`0 -> 5`), individual passive activity gating (skill level, OR rules, quest unlocks, gold unlock), zero-mutation rejection on locked slots, 48h offline passive execution, and pre-patch save migration.
- **`crafting.test.ts`**: 4-Tier Copper → Bronze → Iron → Steel DAG, hybrid Workshop stations, tool wear/repair/salvage, Quality Score (QS) rarity ceiling bounds.
- **`inventory.test.ts` & `inventoryPatch.test.ts`**: Unlimited material stacks (`Number.MAX_SAFE_INTEGER`), pristine gear stack cap (`20`), spillover bank routing, bulk-sell, Auto-Equip Best, 10 equipment slots + 4-slot Tool Belt, class/race locks, shared death-safe Account Bank, and Outfitter anti-arbitrage pricing.
- **`combat.test.ts`**: 0.1s combat loop, integer multiple of 6 tick intervals, Combat Triangle (`±25%` dmg, `±15%` acc), 4 slotted abilities, Auto-Eat, 5 enemies, Ironcrag Sunken Smeltery branching dungeon, regional death penalties, globally unique monotonic Combat Log IDs (0 duplicate keys across 48h catch-up).
- **`m7m8m9.test.ts`**: 2 Anchor NPCs, 3 playable quests, branching dialogues, factions & per-character Faction Tokens, races/classes/subclasses, Achievements, Lore Codex, dual-slot atomic saves, RW1 export/import, and offline summary generation.
- **`e2eBundle2.test.ts`**: Full end-to-end player lifecycle (creation → gather → craft → equip → combat → dungeon boss → quest complete → death penalty → passive unlock/assign → auto-equip/bulk-sell → RW1 export/import → atomic save reload → 48h offline summary), save payload size `< 2MB`, 48h offline `< 500ms`, and corrupted-save crash recovery (`slot_a` → `slot_b` fallback, dual-slot corruption recovery, raw bundle export, local crash log ring buffer cap at 30).

### 2. Registry & Content Linter (`src/registry/*.test.ts`)
- **`linter.test.ts`**: Verifies the shipped content bundle passes with 0 errors and runs negative tests proving broken references, duplicate IDs, and cyclic crafting DAGs are caught and rejected.

### 3. UI Render Stability & Zero Console Errors (`src/components/*.test.ts`)
- **`uiStability.test.ts`**: Verifies all views and modals render cleanly without React update-depth loops or console warnings/errors.
- **`m10Ui.test.ts`**: Verifies compact number formatting (`3.2K`), portrait 5-tab shell, Crafting DAG Viewer, zero enemy cooldown/intent telegraphs, and hidden dev/engineering chrome in normal play.
- **`m11m12Ui.test.ts`**: Verifies 5-step Onboarding Tour, Contextual Tips, upgraded Settings & Accessibility Suite (4 colorblind modes, 4 text sizes, Reduced Motion, High Contrast, Larger Tap Targets, Audio/Haptics, collapsed Developer Tools), ErrorBoundary/CorruptedSaveRecoveryScreen, responsive desktop sidebar shell, and headless Web Audio / Haptics graceful no-op behavior.

---

## Pure Simulation Layer Audit

To confirm zero browser, React, audio, or non-deterministic calls ever leak into `src/sim/`:
```bash
grep -rnIE "from 'react'|from \"react\"|window\.|document\.|localStorage|Date\.now|Math\.random|@capacitor|AudioContext|electron" src/sim/
```
This command must return **no matches**.

---

## Performance Targets

- **48-Hour Offline Catch-Up (`1,728,000` ticks)**: `< 500ms` (verified in `engine.test.ts` and `e2eBundle2.test.ts`).
- **Serialized Save Footprint**: `< 2 MB` (typical active save is `< 100 KB`).
- **Live Tick Loop**: `10 Hz` (`100ms`) fixed-timestep accumulator with bounded per-frame tick drain for smooth `60fps` UI responsiveness.
- **Console Hygiene**: `0` React key collisions, `0` update-depth loops, `0` runtime errors or warnings in SSR and browser runs.
