<div align="center">

# Runewild

**A deterministic, offline-first high-fantasy idle RPG set in the fractured realm of Kaeldrin.**

![Version](https://img.shields.io/badge/version-v1.4.1-c9a227?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Web%20%7C%20Windows%20%7C%20Android-2b5c8f?style=flat-square)
![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-38bdf8?style=flat-square&logo=tailwindcss&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-build-646cff?style=flat-square&logo=vite&logoColor=white)

Offline-first · Pure `0.1s` fixed-timestep simulation · Dual-slot atomic saves · Universal SHA-256 JSON file export/import

[Quick Start](#quick-start-web--pwa) · [v1.4.1 Changes](#v141-changelog) · [Save Backups](#universal-file-based-save-backups) · [Desktop Build](#windows-desktop-release-electron) · [Android CI](#android-packaging-capacitor--github-actions)

</div>

---

## Overview

**Runewild** (`v1.4.1`) is a fully offline-first, deterministic high-fantasy idle RPG built with **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Vite**. Its pure simulation engine (`src/sim/**`) runs at `0.1s` fixed ticks with zero network, auth, or DOM dependencies, paired with dual-slot atomic persistence and portable **UTF-8 JSON file backups** (`runewild-save-YYYY-MM-DD.json`) across **Web/PWA**, **Windows PC** (Electron NSIS Auto-Updater + Portable), and **Android** (Capacitor).

Master **150 skills across 7 categories** (Level Cap `500`, 3-tree talents), **10 races**, **20 classes (40 subclasses)**, **252 equipment sets**, **216 consumables**, **189 enemy archetypes**, **10 factions**, **22 Workshop stations (66 tiers)**, **13 regions**, **50 dungeons**, **6 raids**, **8-member parties**, **World Tiers 1–10**, **Rebirth & Legacy**, **Shared Bank**, **Overflow Stash**, **Heirloom Vault**, and the **Procedural Infinite Frontier**.

---

## v1.4.1 Verified Baseline

| Metric | Verified Spec |
| :--- | :--- |
| **App / Content Version** | `1.4.1` (`package.json`, `APP_VERSION`, `CURRENT_CONTENT_VERSION`, `SAVE_MIGRATION_TARGET_VERSION`, `V100_VERSION`, `id-manifest.lock.json`) |
| **Android Version Parity** | `versionName "1.4.1"` / `versionCode 10401` (`com.runewild.app`) |
| **Content Registry** | `150` skills, `659` actions, `96` materials, `4,189` items (`252` sets, `216` consumables), `189` enemy archetypes, `4,083` recipes (`4,064` displayed after view-layer dedup), `22` stations (`66` tiers), `13` regions, `10` factions, `50` dungeons, `6` raids |
| **Crafting DAG** | `4,171` nodes / `7,984` edges, **0 cycles** |
| **Skill XP Ceiling** | **150 / 150 skills** `>= 200,000` base XP/hr |
| **Manifest Lock** | Append-only `id-manifest.lock.json` (`7,566` retired IDs preserved) |
| **48h Offline Catch-Up** | `< 500 ms` budget (`1,728,000` ticks) · fresh save `<< 2 MB` |
| **Simulation Purity** | `0` violations in `src/sim/**` (no network, auth, DOM, storage, or unseeded RNG) |

---

## v1.4.1 Changelog

- **8 Active Combat Ability Slots & Role Tags**: Raised active combat ability bars from `4` to `8` slots across simulation, presets, Rebirth Blueprints, hotkeys (`1–8`), and UI, with idempotent `4 → 8` save migration, Flex cross-class slot compatibility, and deterministic `Primer / Detonator / Interrupt / Cleanse / Block / Sustain` ability role tags.
- **Full 8-Hero Encounter DPS Meter**: Attributed party member damage, healing, overcap %, and casts across all 8 party slots; zero-activity heroes accurately report `0%` uptime and `"—"` top ability instead of `100%` / `"Auto-Attack"`.
- **Procedural Frontier Combat & World Atlas Sub-Map**: Routed surveyed Frontier territories directly into Hunt / Dungeon combat via deterministic biome/level/threat pools (`resolveFrontierCombatPool`), persisted across reloads, and fixed overlapping R9/R10+ sector labels with dynamic horizontal scroll spacing.
- **Combat Balance & Diminishing Returns**: Applied diminishing-returns stacking (`100% / 60% / 35%`) across overlapping combat equipment sets, soft caps (`lifestealPct <= 25`, `cooldownReductionPct <= 40`, `blockPct <= 55`), level-delta attenuation, and World Tier armor/mitigation scaling.
- **CI Passive Category Guard & Offline Catch-Up Cleanup**: Enforced active-only `processing` workshop rules in `npm run ci:gate` and added abort/generation guards canceling in-flight chunked offline catch-up on character switch, reset, import, or unmount.

## v1.4.0 Baseline

- **CI Registry, Alias & Sorting Gate (`npm run ci:gate`)**: Validates orphan item/recipe/quest references, v1.1.0 `aliasTo`/`deprecatedIn` integrity, X-tier tool gating, World Tier 1–10 and Rebirth/XP curve monotonicity, strict `(level, tier, name)` sorting, and repo-wide version parity. Added anonymized migration fixtures (`legacy RW1:`, mid-tier party, high-floor bank) verifying idempotent schema migrations.
- **Offline Debrief & Bottleneck Telemetry**: Upgraded the catch-up modal into an **Offline Debrief** with Time Simulated, Net Gains, Bottlenecks Hit (Storage Capacity, Missing X-Tier Tool, Food Supplies Empty, Repair Wear), and one-tap recovery actions (`Jump to Bank`, `Open Workshop`, `Refill Food`, `Repair All`).
- **Rule-Based Salvage Presets & Dry-Run Preview**: Added named salvage rulesets protecting affixed/enchanted gear, matching class gear, and lifeskill gear (always preserving pinned locks, equipped items, Heirloom Vault, and quest items), plus a Dry-Run Preview Modal showing Salvaged, Kept/Safe, Est. Value/Shards, and Salvaging XP.
- **Inventory, Bank & Navigation QoL**: Added `Auto-Stack Merge`, `Auto-Repair Durability Threshold` with live repair cost preview, `Compact Density Mode`, optional mobile `Keep Screen Awake` (Wake Lock API), subtle `Jump-to-Active-Task` pill, and a 5-second `Undo` toast on accidental single item sales/salvages.
- **Tooltip Polish & Privacy-Safe Debug Snapshot**: Hardened `ItemTooltipCard` to enforce `tabular-nums` and strip filler openers/clichés, and added a zero-PII `Copy Debug Snapshot` button in Settings.

---

## v1.1.2 Changelog

- **Zero External Cloud/Auth Dependencies**: Removed all Firebase Auth, Firestore, and cloud save code, configs, rules, docs, and `VITE_FIREBASE_*` environment variables. Runewild is 100% self-contained and offline-first.
- **Universal File-Based Save Export & Import**: Replaced the large read-only `RW1:` textarea with portable UTF-8 JSON file envelopes (`runewild-save-YYYY-MM-DD.json`) verified with SHA-256 checksums, BOM/CRLF normalization, legacy `RW1:` fallback import, pre-import summary confirmation modal, local `runewild_pre_import_backup` rollback snapshot, and future clock-skew clamping across Web Blob download, Electron native IPC dialogs (`save:exportFile` / `save:importFile`), and Capacitor Android (`Directory.Cache` + Share sheet).
- **Open-World Combat Respawn Delay (5–10s RNG)**: Added seeded `5.0–10.0s` (`50–100` ticks) respawn countdowns between standard open-world/zone hunts (excluded from Dungeons, Infinite Dungeon floors, and Raids), keeping HP regen, cooldowns, and auto-eat running while displaying `"Searching for next enemy..."`.
- **Leader-Follow Auto Mode + Manual Override**: Added `leaderFollowAuto` (default `true`) to automatically map party mode to the leader's task (`combat`, `dungeon`, `raid`, `infinite`, `gathering`, `crafting`) with safe-boundary deferral during bosses/dungeons, manual lock override on the 6 mode cards, and a `"Resume Auto"` pill.
- **Enhanced Mobile Combat UI & Micro-Juice**: Kept the 8-hero party roster expanded with tighter rows and role/status micro-tags, added a 1-tap stance pill (`Aggressive` / `Balanced` / `Defensive`), enemy intent/cast bar with counter tags (`Interruptible`, `Cleanse`, `Block`), narrow-screen enemy name wrapping, trailing ghost HP bars, floating damage/heal numbers, `80ms` impact pulses (honoring `prefers-reduced-motion`), and coalesced combat/loot notifications.
- **Tool-Tier Gating & Strict Level Sorting**: Enforced X-tier tool gates across simulation and UI for manual starts, action queue enqueueing, and passive slot assignment; standardized `(level, tier, name)` sorting helpers.
- **QoL & Polish**: Added `"Deposit All Materials"` (protecting locked items, gear, tools, and consumables), per-tab scroll memory, and the standardized 3-layer tooltip card format (`Header/Tags -> Mechanics -> 1 italicized Kaeldrin flavor line`).
- **Workshop & Mobile Parity Preserved**: All **22 stations / 66 tiers** keep visible upgrade costs, Bag + Bank counts, explicit `"No extra materials required"` fallback, and view-layer recipe dedup (`4,083 → 4,064`, preserving the `7` non-exact variants).

---

## Universal File-Based Save Backups

Open **Settings → Save Management** to manage portable backups:

- **Export Save (.json)**: Downloads or shares a formatted `runewild-save-YYYY-MM-DD.json` envelope containing `{ format: "runewild-save", schemaVersion: 2, contentVersion, exportedAt, checksum, meta, payload }`. `pendingActivityFeedEntries` is trimmed on the exported copy only (live state is untouched).
- **Import Save File**: Validates UTF-8 BOM/CRLF, verifies the SHA-256 checksum (or legacy `RW1:` FNV-1a checksum), clamps clock-skew timestamps, displays a **Pre-Import Summary Modal**, and writes a local `runewild_pre_import_backup` rollback snapshot before overwriting.

> **Upgrade & Reinstall Tip:** Always export a `.json` backup before reinstalling, clearing app data, or switching between debug and signed release Android APKs (different signing keys cannot overwrite each other).

---

## Quick Start (Web / PWA)

**Prerequisites:** Node.js `22+` (`24` recommended to match Capacitor 9 CLI) and `npm`.

```bash
npm install
npm run dev            # http://localhost:3000
npm run lint           # tsc --noEmit + Content DAG Linter (0 cycles)
npm test               # Full Vitest suite
npm run build          # Production web bundle -> dist/
```

---

## Windows Desktop Release (Electron)

`.github/workflows/build-desktop.yml` verifies strict `1.4.1` parity and packages/validates all 4 release artifacts (`latest.yml`, `*.exe`, `.blockmap`, `*.zip`, SHA-512 exact match) on `windows-latest`.

```bash
npm install --no-save electron electron-builder electron-updater
BUILD_TARGET=desktop npm run build
npx electron-builder --win nsis portable zip --config electron-builder.json
```

---

## Android Packaging (Capacitor & GitHub Actions)

`capacitor.config.ts` targets `appId: "com.runewild.app"`, `appName: "Runewild"`, `webDir: "dist"`.

- **Automated CI (`.github/workflows/build-android.yml`)**: Runs on `ubuntu-latest` with **Node 24** and **JDK 21**, verifies `1.4.1` / `versionCode 10401`, installs pinned matching Capacitor 9.x packages (`@capacitor/core@9.2.0`, `@capacitor/app@9.0.3`, `@capacitor/cli@9.2.0`, `@capacitor/android@9.2.0`), runs `BUILD_TARGET=desktop npm run build && ./node_modules/.bin/cap sync android`, always uploads the **Debug APK** (`assembleDebug`), and builds/uploads a **Signed Release APK** (`assembleRelease`) when all 4 secrets are set:
  - `ANDROID_KEYSTORE_BASE64`
  - `ANDROID_KEYSTORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`

---

## Manual Release Tag & Push (`V1.4.1`)

Git commit, tag, and push are manual maintainer steps:

```bash
git status
git add -A
git commit -m "release: Runewild v1.4.1"
git tag -a V1.4.1 -m "Runewild v1.4.1"
git push origin main
git push origin V1.4.1
```

### Container-Blocked Steps
Native `android/` SDK/Gradle APK builds (`assembleDebug` / `assembleRelease`), signed APK keystore provisioning, Windows NSIS binary packaging (`windows-latest`), and `git commit`/`tag`/`push` cannot run inside this Linux container and execute via your local machine or GitHub Actions.

---

## Documentation Map

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Pure simulation engine, ContentRegistry, Frontier, Codex, and persistence design.
- [`docs/CONTENT_AUTHORING_GUIDE.md`](docs/CONTENT_AUTHORING_GUIDE.md) — Adding skills, recipes, items, quests, factions, and regions safely.
- [`docs/TESTING_GUIDE.md`](docs/TESTING_GUIDE.md) — Determinism, 48h offline benchmarks, crash-recovery tests, and linter usage.
