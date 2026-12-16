# Runewild Architecture

Runewild follows a strict **unidirectional, offline-first architecture** designed so the entire RPG simulation is deterministic, testable without a browser, and portable across Web/PWA, Android (Capacitor), and Windows PC (Electron).

---

## Layer Boundaries

```text
src/
├── types/          # Canonical TypeScript schemas (SaveState, CharacterState, ContentDefs, GameIntent, SimEvent)
├── content/        # Data-only game definitions (skills, items, recipes, combat, quests, characters, world, strings)
├── registry/       # Immutable ContentRegistry + Kahn DAG validator + Content Linter
├── sim/            # 100% PURE deterministic 0.1s simulation engine (ZERO React/DOM/Audio/Date.now/Math.random)
├── persistence/    # Dual-slot atomic saves, RW1 export/import, crash recovery, native Electron storage bridge
├── audio/          # Synthesized Web Audio API SFX & ambient loops + opt-in navigator.vibrate haptics
├── utils/          # Pure formatting helpers (compact numbers, durations)
└── components/     # React 19 + Tailwind CSS v4 presentation views, modals, accessibility shell, ErrorBoundary
```

### Strict Purity Contract (`src/sim/**`)
- `src/sim/**` imports **only** from `src/types/**`, `src/registry/**`, and sibling modules in `src/sim/**`.
- Every random roll uses the deterministic `mulberry32` PRNG stored in `SaveState.prngState`.
- Every time delta uses explicit tick counts (`TICK_MS = 100`, `10` ticks/sec) passed into `advanceState(state, ticks, registry, options)`.
- UI actions never mutate `SaveState` directly; they dispatch typed `GameIntent` objects through `dispatchIntent(state, intent, registry)`, which returns `{ state, events, ok, error }`.

---

## Key Subsystems

### 1. Immutable Content Registry & Kahn DAG Validation (`src/registry/`)
- On startup, `createContentRegistry(SHIPPED_CONTENT_BUNDLE)` freezes all lookup maps and validates the recipe dependency graph with Kahn's topological sort.
- `scripts/lintContent.ts` runs the exact same validator in CI/local lint so missing IDs, invalid slot/style links, or crafting cycles fail fast.

### 2. Fixed-Timestep Simulation & Batched Offline Catch-Up (`src/sim/engine.ts`, `src/sim/offlineSummary.ts`)
- Live play runs a `100ms` accumulator loop in `App.tsx`, calling `advanceState`.
- Offline catch-up caps elapsed wall time at **48 hours (`1,728,000` ticks)** and advances skill gathering, crafting, passive slots, tool wear, action queues, combat, dungeon progression, and offline death penalties in batched passes so a full 48h catch-up completes in `< 500ms`.
- An explicit `OfflineSummary` modal is shown once per catch-up epoch when returning after `>= 60` seconds away.

### 3. Progressive Passives & Action Queue (`src/sim/passives.ts`, `src/sim/skills.ts`)
- Characters start with `0/5` passive slots unlocked and progressively unlock slots (`1 -> 5`) via Total Skill Level, Class Level, Quests (`Ironcrag Cull`, `Sunken Smeltery`), or gold.
- Individual passive activities are gated by skill level (or OR-conditions such as `Attack Lv 5 OR Strength Lv 5`) with an optional gold unlock path.
- Earned slots and passives sync automatically after `advanceState` and `COMPLETE_QUEST`, and pre-patch saves migrate cleanly without losing existing assignments.

### 4. Dual-Slot Atomic Persistence & Crash Recovery (`src/persistence/`)
- **`atomicSave.ts`**: Alternates writes between `runewild_save_slot_a` and `runewild_save_slot_b`. Each write embeds an FNV-1a checksum (`computeSaveChecksum`), verifies read-back equality, and only then updates `runewild_save_meta_v2`.
- **`migrations.ts`**: Migrates older save schemas forward cleanly and validates `RW1:` base64 export/import strings with checksum checks.
- **`nativeSaveBridge.ts`**: Abstracts storage behind `StorageLike`. In browsers/Android, it uses `localStorage`. Inside Electron (`window.runewildDesktop`), it reads and writes atomic temp-and-rename JSON files in OS app data while mirroring to `localStorage`.
- **`crashRecovery.ts` & `ErrorBoundary.tsx`**: If a primary slot is corrupted, startup automatically falls back to the alternate slot. If both slots are corrupted or a fatal render exception occurs, `CorruptedSaveRecoveryScreen` / `ErrorBoundary` presents Retry, Load Backup Slot, Export Raw Save Bundle, and confirmed Reset options, recording diagnostics strictly locally in `runewild_crash_log_v1` (ring buffer capped at 30 entries, zero network transmission).

### 5. Audio, Haptics, Onboarding & Accessibility (`src/audio/`, `src/components/`, `src/index.css`)
- **`soundEngine.ts`**: Synthesizes 13 distinct SFX and 3 low-volume ambient soundscapes (`town`, `wilderness`, `dungeon`) using pure Web Audio oscillators/filters — zero external audio file bloat and safe no-op in headless/node environments.
- **Accessibility**: Applies `data-colorblind` (backed by inline SVG `<feColorMatrix>` filters for Protanopia, Deuteranopia, Tritanopia, plus Monochrome), `data-text-size` (`sm`/`md`/`lg`/`xl`), `.high-contrast`, `.reduced-motion`, `.large-taps`, `:focus-visible` gold focus rings, and semantic ARIA roles/labels.
- **Responsive Layout**: Portrait-first 5-tab mobile shell (`< 1024px`) seamlessly upgrades to a widescreen desktop sidebar + workspace (`>= 1024px`) with `1-4`, `Space`, and `Esc` keyboard shortcuts.

### 6. Desktop Packaging (`electron/`, `electron-builder.json`, `.github/workflows/build-desktop.yml`)
- `electron/main.cjs` loads `dist/index.html`, enforces `contextIsolation: true` and `nodeIntegration: false`, and exposes the minimal `window.runewildDesktop` save/fullscreen bridge via `electron/preload.cjs`.
- `vite.config.ts` uses `base: './'` when `BUILD_TARGET=desktop` so local `file://` loads resolve assets cleanly while web builds retain `base: '/'`.
