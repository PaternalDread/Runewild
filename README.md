# Runewild — High-Fantasy Offline-First Idle RPG

**Runewild** is an offline-first, deterministic high-fantasy idle RPG built with **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Vite**, running a pure `0.1s` fixed-timestep simulation (`src/sim/**`) with zero cloud dependencies, dual-slot atomic persistence, and free Web, Android (Capacitor), and Windows PC (Electron + GitHub Actions) targets.

Set in the world of **Kaeldrin**, adventurers begin in **Oakhaven Reach** and the **Ironcrag Foothills**, forging gear, mastering skills and passives, braving branching dungeons, and preparing for the encroaching wild-magic frontier known as **The Runewild**.

---

## Core MVP Features (Milestones 1–12)

- **Deterministic 0.1s Fixed-Timestep Engine**: Pure simulation layer (`src/sim/**`) driven by a seeded `mulberry32` PRNG and batched offline catch-up up to **48 hours (`1,728,000` ticks)** in under `500ms`.
- **8 Canonical MVP Skills & Long-Tail XP**: Woodcutting, Mining, Smithing, Cooking, Attack, Strength, Defense, and Constitution — no hard level cap (soft-cap scaling past Lv 100), per-action Mastery tracks capped by `min(earnedMastery, currentSkillLevel)`, and skill milestones.
- **Progressive Passive Slots (0 → 5) & Unlockable Action Queue**: Earn or unlock up to 5 concurrent passive slots and 8 passive activities through skill levels, class mastery, quests, or gold; sequence active actions with stop conditions (count, target level, or resource exhaustion).
- **4-Tier Crafting DAG, Hybrid Stations & Tool Belt**: Copper → Bronze → Iron → Steel smelting/smithing/cooking DAG verified cycle-free via Kahn's topological sort, physical global Workshop stations (Forge, Smelter, Hearth), 4-slot Tool Belt with wear/repair/salvage, Quality Score (QS) rarity rolls, and an interactive Crafting Dependency Tree viewer.
- **Inventory, 10-Slot Equipment & Shared Account Bank**: Unlimited stacking for materials/consumables/junk (compact `3.2K` display with exact tooltip), pristine gear stacks up to 20, spillover bank routing, bulk-sell, Auto-Equip Best, 10 equipment slots + 4-slot Tool Belt, race/class locks, Outfitter shop with anti-arbitrage pricing, and death-safe shared Account Bank across multi-character rosters.
- **Melvor-Style 0.1s Combat, Combat Triangle & Branching Dungeon**: Auto-attack baseline (`>= 0.6s`, multiples of 6 ticks), Melee > Ranged > Magic > Melee triangle (`±25%` damage, `±15%` accuracy), 4 slotted class abilities, Auto-Eat, 5 distinct enemies (no enemy cooldown/intent telegraphs), the **Ironcrag Sunken Smeltery** branching dungeon, regional death penalties, and a deduplicated ring-buffered Summary Combat Log.
- **2 Anchor NPCs, 3 Playable Quests, Factions, Lore Codex & Achievements**: Branching dialogue trees, faction standing & per-character Faction Tokens, **Valeri / Dweorg** races and **Warrior / Mage** classes (each with 2 subclasses), 15+ Achievements, and a Lore Codex.
- **Dual-Slot Atomic Persistence, Crash Recovery & Accessibility**: Dual-slot (`slot_a` / `slot_b`) checksummed writes with automatic corruption fallback, `RW1:` base64 export/import, top-level ErrorBoundary & startup recovery screen, local crash log (`runewild_crash_log_v1`, zero telemetry), synthesized Web Audio SFX & ambient loops, opt-in haptics, 5-step onboarding tour, 4 colorblind modes, 4 text sizes, Reduced Motion, High Contrast, and Larger Tap Targets.

---

## Quick Start (Web / PWA)

### Prerequisites
- Node.js `20+` (or `22+`) and `npm`

### Run Development Server
```bash
npm install
npm run dev
```
Open `http://localhost:3000`.

### Build for Web / PWA
```bash
npm run build
npm run preview
```

### Run Verification Suite
```bash
npm test            # Full Vitest unit, simulation, UI, and E2E suite
npm run lint        # TypeScript strict typecheck (tsc --noEmit) + Content DAG Linter
npm run lint:content # Standalone Content Registry & Kahn DAG cycle validator
```

---

## PC Desktop Packaging (Windows `.exe` / Portable `.zip` — 100% Free)

Runewild ships with a zero-cost Electron wrapper (`electron/main.cjs`, `electron/preload.cjs`, `electron-builder.json`) and a ready-to-run GitHub Actions workflow (`.github/workflows/build-desktop.yml`) that builds an unsigned portable Windows `.exe` / `.zip` automatically for free on GitHub's `windows-latest` runners.

### Native Desktop Features
- **Local App-Data Saves**: Transparently persists `runewild_save_slot_a.json`, `runewild_save_slot_b.json`, and `runewild_save_meta_v2.json` via atomic write-and-rename into the OS user data directory (`%APPDATA%/Runewild/saves/` on Windows), with seamless `localStorage` mirroring and fallback.
- **Responsive Widescreen Layout**: Automatically switches to a desktop sidebar + widescreen content workspace at `>= 1024px` (`lg:`), while preserving the portrait 5-tab mobile shell on narrow viewports.
- **PC Keyboard Shortcuts**:
  - `1`–`4`: Trigger slotted combat abilities 1–4 when in Combat.
  - `Space`: Eat best carried food when in Combat.
  - `Esc`: Close open modals, dialogue boxes, or overflow menus.
  - Fullscreen toggle button in the desktop sidebar.

### Build Locally on Windows / macOS / Linux
```bash
# 1. Install Electron & electron-builder locally (dev-only)
npm install --no-save electron electron-builder

# 2. Build web bundle with relative desktop asset paths
BUILD_TARGET=desktop npm run build

# 3. Run in desktop window
npx electron .

# 4. Package portable Windows .exe / .zip into release/
npx electron-builder --win portable zip --config electron-builder.json
```

### Free Automated Windows Build via GitHub Actions
1. Push this repository to GitHub.
2. Open the **Actions** tab → select **Build Runewild Desktop (Windows Portable)** → click **Run workflow** (or push a tag like `v0.1.0`).
3. Download the `Runewild-Windows-Portable` artifact containing the portable `.exe` and `.zip`.

---

## Android Packaging (Capacitor — Free Local Build)

The web bundle in `dist/` is mobile-portrait-first (`44px+` touch targets, `pb-safe` safe-area spacing, offline `localStorage` saves, opt-in `navigator.vibrate` haptics).

```bash
npm run build
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap init Runewild com.runewild.rpg --web-dir dist
npx cap add android
npx cap sync android
npx cap open android
```
From Android Studio, generate a debug or signed release APK/AAB directly at no cost.

---

## Documentation Map

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Layer boundaries, pure simulation design, immutable ContentRegistry, dual-slot atomic persistence, offline batching, and desktop bridge.
- [`docs/CONTENT_AUTHORING_GUIDE.md`](docs/CONTENT_AUTHORING_GUIDE.md) — Step-by-step worked examples for adding skills, recipes, items, passives, enemies, quests, NPCs, races, and classes without breaking the linter or save compatibility.
- [`docs/TESTING_GUIDE.md`](docs/TESTING_GUIDE.md) — How to run unit tests, determinism checks, 48h offline benchmarks, crash-recovery tests, UI stability tests, and the content linter.
- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) — Complete milestone history (M1–M12) and post-MVP expansion checklist.
