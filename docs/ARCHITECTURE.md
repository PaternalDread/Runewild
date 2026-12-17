# Runewild Architecture

Runewild (`v0.6.0-final`) follows a strict **unidirectional, offline-first architecture** designed so the entire RPG simulation is deterministic, testable without a browser, and portable across Web/PWA, Android (Capacitor), and Windows PC (Electron).

---

## Layer Boundaries

```text
src/
├── types/          # Canonical TypeScript schemas (SaveState, CharacterState, ContentDefs, GameIntent, SimEvent)
├── content/        # Data-only game definitions (150 skills, 96 materials, recipes, 10 races, 20 classes, 10 factions, 10 Anchor regions, lore, unified Codex index builder, strings, id-manifest.lock.json)
├── registry/       # Immutable ContentRegistry + Kahn DAG validator + Content Linter
├── sim/            # 100% PURE deterministic 0.1s simulation engine (ZERO React/DOM/Audio/Date.now/Math.random)
│   ├── engine.ts       # Main tick dispatcher & intent router
│   ├── frontier.ts     # Pure deterministic Procedural Infinite Frontier generator & region resolver
│   ├── factions.ts     # Faction reputation, diplomacy, vendors, travel & Codex discovery state
│   ├── combat.ts       # 0.1s combat, party system, branching dungeons, Infinite Dungeon, Frontier hunts
│   ├── skills.ts       # 150 skills, mastery caps, action queue, zero-alloc SnapshotHotPlan
│   ├── mechanics/      # Phase 0 generic data-driven skill mechanic hooks
│   ├── crafting.ts     # Crafting DAG execution, QS rolls, tool wear/broken penalty, repair/salvage
│   ├── inventory.ts    # Carried bag, 10-slot equipment, Tool Belt, Shared Account Bank, Class Change Runes
│   ├── endgame.ts      # Prestige/Rebirth, World Tiers I-V, Account Level, Relics, Duels, Seasonal Events
│   └── migrations.ts   # Pure versioned save migrations (0.1.0 -> 0.6.0-final) & RW1 export/import
├── persistence/    # Dual-slot atomic saves, RW1 export/import, crash recovery, native Electron storage bridge
├── audio/          # Synthesized Web Audio API SFX & ambient loops + opt-in navigator.vibrate haptics
├── assets/         # Procedural SVG crest & icon registry (150 unique skill icons + 20 class crests)
├── utils/          # Pure formatting helpers (compact numbers, durations)
└── components/     # React 19 + Tailwind CSS v4 presentation views (InteractiveWorldMap, MasterLoreCodex, Skills, Combat, Workshop, Inventory/Bank, Character, Endgame, Quests/NPCs, ErrorBoundary)
```

### Strict Purity Contract (`src/sim/**`)
- `src/sim/**` imports **only** from `src/types/**`, `src/registry/**`, and sibling modules in `src/sim/**`.
- Every random roll uses the deterministic `mulberry32` PRNG stored in `SaveState.prngState` (or pure seeded hashes in `src/sim/frontier.ts`).
- Every time delta uses explicit tick counts (`TICK_MS = 100`, `10` ticks/sec) passed into `advanceState(state, ticks, registry, options)`.
- UI actions never mutate `SaveState` directly; they dispatch typed `GameIntent` objects through `dispatchIntent(state, intent, registry)`, which returns `{ state, events, ok, error }`.

---

## Key Subsystems

### 1. Immutable Content Registry & Kahn DAG Validation (`src/registry/`)
- On startup, `createContentRegistry(SHIPPED_CONTENT_BUNDLE)` freezes all lookup maps and validates the recipe dependency graph with Kahn's topological sort.
- `scripts/lintContent.ts` runs the exact same validator in CI/local lint so missing IDs, invalid slot/style links, or crafting cycles fail fast.
- Append-only `src/content/id-manifest.lock.json` locks every shipped ID to preserve forward save compatibility.

### 2. Fixed-Timestep Simulation & Batched Offline Catch-Up (`src/sim/engine.ts`, `src/sim/offlineSummary.ts`)
- Live play runs a `100ms` accumulator loop in `App.tsx`, calling `advanceState`.
- Offline catch-up caps elapsed wall time at **48 hours (`1,728,000` ticks)** and uses zero-allocation hot-plan caching (`SnapshotHotPlan`) so 150 skills, 5 passive slots, combat, dungeons, endgame hooks, and Frontier state complete a 48h catch-up in `< 500ms`.
- An explicit `OfflineSummary` modal is shown once per catch-up epoch when returning after `>= 60` seconds away.

### 3. Procedural Infinite Frontier (`src/sim/frontier.ts`, `src/components/InteractiveWorldMap.tsx`)
- Unlocked after reaching the post-storyline milestone (`quest_beyond_the_pale`, `anchor_spine_complete`, World Tier II+, Account Lv 5+, or Skill/Class Lv 20+).
- Organizes procedural expansion across 4 compass sectors (`north` Frozen Wastes, `east` Ash & Calderas, `south` Sunken Jungles, `west` Ancient Canopy) radiating outward in Rings (`Ring 1, 2, ...`).
- Deterministic generation derives a pure sector-ring-index seed from `world.frontierSeed`, computes coherent level bands (`[35 + ring*15, 50 + ring*15]`), scales XP/Loot multipliers, filters controlling factions strictly by Kaeldrin Lore Bible geography rules (e.g., `blightborn_swarm` only advances from corrupted/blighted borders; `verdant_circle` remains in western canopies), and persists generated `RegionDef` records in `world.generatedFrontierRegions`.
- `getRegionById(regionId, world, registry)` and `getAllRegions(world, registry)` allow travel, solo/party combat, Interactive World Map rendering, and the Master Lore Codex to treat Anchor and Frontier regions seamlessly while keeping Frontier exploration completely distinct from the Infinite Dungeon.

### 4. Unified 3-Pane Master Lore Codex (`src/content/lore/codexUnified.ts`, `src/components/MasterLoreCodex.tsx`)
- **Zero-Duplication Single Source of Truth**: `buildUnifiedCodexEntries(saveState, activeChar, registry)` derives every entry dynamically from `contentRegistry` + live `SaveState` across 10 categories (`lore`, `peoples`, `classes`, `skills`, `crafting`, `materials`, `synergies`, `bestiary`, `regions_factions`, `achievements`).
- Merges `loreEntries` narrative overlays, Frontier Survey logs, live Carried Inventory + Shared Account Bank Vault counts, dynamic Bestiary drop tables + `account.killCounts`, undiscovered `???` silhouettes with discovery hints, unread/pinned state (`CODEX_MARK_READ`, `CODEX_TOGGLE_PIN`, `CODEX_DISCOVER_ENTRY`), cross-link chips with Back navigation stack, and global **Open in Codex** shortcuts from every major game view.

### 5. Dual-Slot Atomic Persistence & Crash Recovery (`src/persistence/`)
- **`atomicSave.ts`**: Alternates writes between `runewild_save_slot_a` and `runewild_save_slot_b` with FNV-1a checksums (`computeSaveChecksum`) and read-back verification before updating `runewild_save_meta_v2`.
- **`migrations.ts`**: Purely migrates saves across `0.1.0` → `0.5.0-p4a` → `0.6.0-final` without losing characters, items, stations, endgame progress, or Frontier territories, and validates `RW1:` base64 export/import strings.
- **`nativeSaveBridge.ts`**: Uses `localStorage` on Web/Android and atomic temp-and-rename JSON files in OS app data inside Electron (`window.runewildDesktop`).
- **`crashRecovery.ts` & `ErrorBoundary.tsx`**: Automatic backup-slot recovery, local crash log ring buffer (`runewild_crash_log_v1`, max 30 entries, zero telemetry), and manual recovery screen.

### 6. Audio, Accessibility & Desktop Packaging
- **`soundEngine.ts`**: Synthesizes 13 Web Audio SFX and 3 low-volume ambient soundscapes (`town`, `wilderness`, `dungeon`) with headless no-op safety.
- **Accessibility**: Inline SVG `<feColorMatrix>` colorblind filters, 4 text sizes, `.high-contrast`, `.reduced-motion`, `.large-taps`, ARIA roles, and `:focus-visible` outlines.
- **Desktop Packaging**: `electron/main.cjs` (`contextIsolation: true`, `nodeIntegration: false`), `electron/preload.cjs`, `electron-builder.json`, and `.github/workflows/build-desktop.yml`.
