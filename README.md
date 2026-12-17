# Runewild — High-Fantasy Offline-First Idle RPG

**Runewild** (`v0.7.0-final`) is a complete offline-first, deterministic high-fantasy idle RPG built with **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Vite**, powered by a pure `0.1s` fixed-timestep simulation (`src/sim/**`) with zero cloud dependencies, dual-slot atomic persistence, and free Web/PWA, Android (Capacitor), and Windows PC (Electron NSIS Auto-Updater + Portable + GitHub Actions) targets.

Set in the fractured realm of **Kaeldrin**, adventurers progress across **10 Anchor Regions** and into the **Procedural Infinite Frontier** of **The Runewild**, mastering **150 canonical skills** (Level Cap **500**), **10 races**, **20 classes (40 subclasses)**, **113 modular Equipment Sets across 13 equipment slots**, **10 factions**, deep crafting DAGs, branching dungeons, and endless endgame systems.

---

## Complete Feature Set (MVP M1–M12 + Post-MVP Parts 1–4B + Final Overhaul v0.7.0)

- **Deterministic 0.1s Fixed-Timestep Engine**: Pure simulation layer (`src/sim/**`) driven by a seeded `mulberry32` PRNG and zero-allocation hot-plan offline catch-up up to **48 hours (`1,728,000` ticks)** in under `500ms`.
- **150 Canonical Skills & Level Cap 500**: Full 150-skill registry across Gathering (16), Processing/Artisan (35), Magic & Esoteric (30), Combat (25), Rogue/Exploration (14), Social/Economy (15), and Support/Synergy (15 — including `Arcane Forging`, `Battle Alchemy`, `Rune-Carving`, `Beast-Bonding`, `Shadow-Weaving`). Hard cap **500** across all 150 skills and 20 classes with a 3-band deterministic XP curve (`1–200` Standard, `201–400` Elite, `401–500` Pinnacle), per-action Mastery capped at `min(earnedMastery, currentSkillLevel)`, and unique custom SVG crests for all 150 skills and 20 classes.
- **10 Races, 20 Classes (40 Subclasses) & Free Lv 20/40 Subclass Switching**: Full attribute mods, signature active abilities, racial passives, per-class level persistence, **Subclass 1 at Class Lv 20 & Subclass 2 at Class Lv 40**, free anytime swapping between unlocked subclasses (`0 Runes, 0 gold`), and **Vaelor, Arbiter of Paths** (Class Master NPC) for Rune-gated Base Class respec.
- **Modular 13-Slot Equipment Paperdoll, 113-Set Pool & Risk/Reward Scaling**: 13 canonical slots (`main_hand`, `off_hand` w/ 2H mutual exclusion, `head`, `chest`, `legs`, `feet`, `ring_1`, `ring_2`, `earring_1`, `earring_2`, `necklace`, `belt`, `tool`), unified `calculateActiveSetBonuses` supporting 1pc 2H Weapons, 2pc Paired Weapons, 2pc/4pc Armor, 2pc/4pc/6pc Jewelry, Subclass Armor ability boosts, and **11pc Skill Category + Matching Tool Hybrid Master Bonuses**. All **113 Equipment Sets** (40 Base Class, 20 Subclass Armor, 12 Weapon Archetype, 21 Skill Category Hybrid + 21 paired Tools, 20 Generic Filler) are 100% obtainable (0 orphaned gear/tools) with **Harder Content = Higher Quality** drop & band scaling.
- **T1–T12 Material Ladders, Hybrid Stations & Tool Belt**: 8 material ladders × 12 tiers (96 materials), cycle-free Crafting DAG verified by Kahn's topological sort, station-first Workshop pulling seamlessly from Carried Bag + Shared Bank, dedicated `tool` slot + dynamic Tool Belt with wear/0-durability broken penalty (`-99%`) & repair/salvage, Quality Score (QS) rarity rolls, and an interactive Crafting Dependency Tree viewer.
- **Inventory & Shared Account Bank**: Unlimited material/consumable stacks (`3.2K` compact display + exact tooltip), pristine gear stacks up to 20, spillover bank routing, bulk-sell/salvage, set-aware Auto-Equip Best, Outfitter shop with anti-arbitrage pricing, and death-safe Shared Account Bank across multi-character rosters.
- **Melvor-Style 0.1s Combat, Party System & Branching Dungeons**: Auto-attack baseline (`>= 0.6s`, multiples of 6 ticks), Melee > Ranged > Magic > Melee triangle (`±25%` damage, `±15%` accuracy), 4 slotted abilities + Auto-Cast toggle, Auto-Eat, multi-character Party Recruitment, branching dungeons, regional death penalties, and a deduplicated monotonic Combat Log.
- **10 Factions, 10 Anchor Regions & Deep Lore**: 10 diplomatic factions with per-character standing, tokens, and Quartermaster vendors; 10 handcrafted Anchor Regions with dynamic states (`prosperous`, `threatened`, `besieged`, `blighted`, `reclaimed`, `awakened`, `blessed`); Anchor NPCs, branching dialogues, and story quests culminating in *"Beyond the Pale"*.
- **Procedural Infinite Frontier (Part 4B)**: Post-storyline deterministic infinite frontier organized across 4 compass sectors (`North` Frozen Wastes, `East` Ash & Calderas, `South` Sunken Jungles, `West` Ancient Canopy) radiating outward in escalating Rings up to Level 500. Strictly honors Kaeldrin Lore Bible & faction borders, persists in save, integrates with travel/combat/World Tiers/Codex, and remains distinct from the Infinite Dungeon.
- **Interactive World Map**: Clickable SVG continent map with Anchor Region Sub-Maps, Frontier Sector Sub-Maps, breadcrumb navigation, Zoom/Locate/Reset controls, territory inspection, Frontier Survey & Expansion panel, and direct **Open in Codex** shortcuts.
- **Comprehensive 3-Pane Master Lore Codex**: Persistent 3-pane journal (Left Spine category tabs with unread counters, Middle Page search + tag/discovered/pinned filters, Right Page reader sheet with Quick-Stat Strip, Equipment Set badges, Tabbed Sub-Panes, live Carried + Shared Bank Vault counts, deduplicated Bestiary drop tables + `killCounts`, undiscovered `???` hints, cross-link chips with Back history stack, and global **Open in Codex** shortcuts across the UI).
- **Endgame & Meta Systems**: Prestige / Rebirth & Legacy Points, Account Level & Perks, World Tiers I–V, Relic Crafting & Imbuing, Infinite Dungeon Escalation, Asynchronous Mock Arena Duels, and Calendar-driven Seasonal World Events.
- **Expanded Developer / Cheat Menu (`Settings → Developer Tools`)**: Collapsed by default; searchable 8-section sandbox covering Simulation (`1×–50×`, tick steps, offline jump), Character (skills up to Lv 500, class/subclass/race/HP/MP), Currencies, Items & Full Set Spawner, Global Unlocks, Combat & World Cheats (`God Mode`, `One-Shot`, `Instant Actions`, `Force Transcendent`, `Ignore Requirements`), Skills & Crafting, and Save/System Diagnostics with confirmation guards on destructive actions.
- **Dual-Slot Atomic Persistence, Crash Recovery & Accessibility**: Dual-slot (`slot_a` / `slot_b`) FNV-1a checksummed writes, automatic backup fallback, `RW1:` base64 export/import, ErrorBoundary & startup recovery screen, local crash log (`runewild_crash_log_v1`, zero telemetry), synthesized Web Audio SFX & ambient loops, opt-in haptics, 8-step onboarding tour, 4 colorblind modes, 4 text sizes, Reduced Motion, High Contrast, and Larger Tap Targets.

---

## Quick Start (Web / PWA)

### Prerequisites
- Node.js `22+` (or `20+`) and `npm`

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
npm test             # Full Vitest unit, simulation, UI, and E2E suite
npm run lint         # TypeScript strict typecheck (tsc --noEmit) + Content DAG Linter
npm run lint:content # Standalone Content Registry & Kahn DAG cycle validator
```

---

## PC Desktop Packaging & Auto-Update (Windows NSIS Installer + Portable `.exe` / `.zip` — 100% Free)

Runewild ships with an Electron wrapper (`electron/main.cjs`, `electron/preload.cjs`, `electron-builder.json`) wired to `electron-updater` and a GitHub Actions workflow (`.github/workflows/build-desktop.yml`) that builds an **NSIS Auto-Updating Windows Installer** (`latest.yml` + `.blockmap`), plus unsigned portable `.exe` and `.zip` packages automatically on `windows-latest`.

### Native Desktop Features
- **GitHub Releases Auto-Updater (`Settings → Updates`)**: Automatically checks GitHub Releases on launch (configurable toggle + manual "Check for Updates" + download progress bar + one-click "Restart & Install"). Fails silently when offline and always preserves `%APPDATA%/Runewild/saves/` across updates and uninstalls (`deleteAppDataOnUninstall: false`).
- **Local App-Data Saves**: Transparently persists `runewild_save_slot_a.json`, `runewild_save_slot_b.json`, and `runewild_save_meta_v2.json` via atomic write-and-rename into the OS user data directory (`%APPDATA%/Runewild/saves/` on Windows), with seamless `localStorage` mirroring and fallback.
- **Responsive Widescreen Layout**: Automatically switches to a desktop sidebar + widescreen content workspace at `>= 1024px` (`lg:`), while preserving the portrait 5-tab mobile shell on narrow viewports.
- **PC Keyboard Shortcuts**:
  - `1`–`4`: Trigger slotted combat abilities 1–4 when in Combat.
  - `Space`: Pause / Resume live simulation.
  - `Esc`: Close open modals, dialogue boxes, or overflow menus.
  - Fullscreen toggle button in the desktop sidebar.

### Build Locally on Windows / macOS / Linux
```bash
# 1. Install Electron, electron-builder & electron-updater locally (dev-only)
npm install --no-save electron electron-builder electron-updater

# 2. Build web bundle with relative desktop asset paths
BUILD_TARGET=desktop npm run build

# 3. Run in desktop window
npx electron .

# 4. Package NSIS auto-updating installer + portable Windows .exe / .zip into release/
npx electron-builder --win nsis portable zip --config electron-builder.json
```

### Free Automated Windows Release via GitHub Actions
1. Push this repository to GitHub (`https://github.com/paternaldread/runewild`).
2. Push a version tag like `v0.7.0` (or trigger **Build Runewild Desktop (Windows NSIS Auto-Update + Portable)** manually in the **Actions** tab).
3. GitHub Actions builds and publishes the NSIS installer, `latest.yml`, `.blockmap`, portable `.exe`, and `.zip` directly to [GitHub Releases](https://github.com/paternaldread/runewild/releases) so installed desktop clients receive seamless auto-updates.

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

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Layer boundaries, pure simulation design, immutable ContentRegistry, Procedural Frontier, Unified Codex engine, dual-slot atomic persistence, and desktop bridge.
- [`docs/CONTENT_AUTHORING_GUIDE.md`](docs/CONTENT_AUTHORING_GUIDE.md) — Step-by-step guide for adding skills, recipes, materials, factions, Anchor Regions, Lore Codex entries, quests, NPCs, races, and classes without breaking the linter or save compatibility.
- [`docs/TESTING_GUIDE.md`](docs/TESTING_GUIDE.md) — How to run unit tests, determinism checks, Frontier & Codex tests, 48h offline benchmarks, crash-recovery tests, UI stability tests, and the content linter.
- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md) — Complete milestone & expansion record from M1–M12 through Final Overhaul (`0.7.0-final`).
