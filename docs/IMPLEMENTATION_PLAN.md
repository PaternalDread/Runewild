# Runewild — Master Implementation Plan & Final Completion Record

**Status**: **v1.0.0 — FULL RELEASE IMPLEMENTATION IN PROGRESS / COMPLETE.**
All 12 MVP milestones, Post-MVP Mega-Batches (Part 0–4B), v0.7.0–v0.9.2 QA/Overhaul releases, and the **v1.0.0 Master Release** are tracked below.

---

## Completed Milestones & Expansion Waves

| Wave | Scope | Status |
| --- | --- | --- |
| **MVP M1–M12** | Pure `0.1s` deterministic tick engine (`mulberry32`), immutable `ContentRegistry` + Kahn DAG validator + `id-manifest.lock.json`, long-tail XP & Mastery caps, 4-tier Crafting DAG & Workshop Stations, 10-slot Equipment + Tool Belt + Shared Account Bank + unlimited stacks, Melvor-style Combat + Triangle + Branching Dungeon + monotonic Combat Log, dual-slot atomic saves + `RW1:` export/import + 48h offline catch-up `< 500ms`, 5-tab mobile + widescreen desktop shell, Onboarding, Web Audio SFX/ambient, Accessibility Suite, ErrorBoundary/Crash Recovery, Electron PC wrapper + GitHub Actions Windows portable build | Complete & Approved |
| **Mega-Batch 1** | Phase 0 Generic Skill Mechanic Hooks (`node_quality_and_tool`, `passive_workshop_cycle`, `heat_or_window`, `breeding_or_crop_cycle`, `recipe_discovery`, `risk_backlash`, `tiered_tool_wear`), all 16 Gathering skills, Core Processing expansion (34 skills total), complete T1–T12 Material Ladders (8 ladders × 12 tiers = 96 materials), Stations & Tools | Complete & Approved |
| **Mega-Batch 2** | Full **150 Canonical Skills** across Gathering (16), Processing (35), Magic & Esoteric (30), Combat (25), Rogue/Exploration (14), Social/Economy (15), and Support/Synergy (15, including `Arcane Forging`, `Battle Alchemy`, `Rune-Carving`, `Beast-Bonding`, `Shadow-Weaving`) with zero-allocation `SnapshotHotPlan` keeping 48h offline `< 500ms` | Complete & Approved |
| **Part 3A** | All **10 Races** (`Valeri`, `Dweorg`, `Sylvani`, `Orkin`, `Lumen`, `Vaelborn`, `Korrath`, `Faelin`, `Drakoni`, `Ironbound`), **20 Classes / 40 Subclasses**, and complete **200-Pairing Race×Class Synergy Matrix** | Complete & Approved |
| **Part 3B** | **Endgame & Meta Systems**: Prestige/Rebirth & Legacy Points, Account Level & Perks, World Tiers I–V, Relic Crafting & Imbuing, Infinite Dungeon Escalation, Party Recruitment Combat, Async Mock Arena Duels, and Calendar-driven Seasonal World Events | Complete & Approved |
| **Part 4A + UX Overhaul (Pass 1)** | **10 Factions** (diplomacy, per-character tokens, Quartermasters), **10 Anchor Regions** (dynamic states, settlements, ladders), deep Lore Chronicles, Anchor NPCs & Quests, **150 Unique Skill Icons + 20 Class Icons**, 0-durability broken penalty (`-99%`), Station-first Workshop + Bank material pull, Achievement category tabs, expanded 8-step Onboarding, **Vaelor, Arbiter of Paths** (Class Master NPC + Rune-gated Class/Subclass respec), Auto-Cast toggle, and Dev Sandbox tools (`0.5.0-p4a`) | Complete & Approved |
| **Part 4B + Map + Codex (Pass 2)** | **Procedural Infinite Frontier** (deterministic seeded sector/ring generator obeying Lore Bible & faction border rules, unlocked via *"Beyond the Pale"* / endgame milestones, persisted in save, integrated with travel/combat/Codex, distinct from Infinite Dungeon), **Interactive World Map** (clickable SVG continent + Anchor & Frontier Sub-Maps, breadcrumb nav, pan/zoom, inspector, Frontier Survey UI), **Comprehensive 3-Pane Master Lore Codex** (unified zero-duplication registry hub with Left Spine unread badges, Middle filterable index, Right reader with Quick-Stat Strip, Tabbed Sub-Panes, live Carried + Bank counts, Bestiary `killCounts` & drop tables, `???` hints, cross-link chips + Back stack, and global **Open in Codex** shortcuts) (`0.6.0-final`) | Complete & Approved |
| **Final Overhaul (`v0.7.0`–`v0.9.2`)** | Codex Duplicate-Key Fix, Level 500 cap, Free Lv20/Lv40 Subclass Switching, Unified 12-Slot Gear + Tool Belt, T1–T12 Gathering/Crafting Ladder, Display-Name Tier Cleanup, Fresh-Save Prestige Fix, Single-Source Version Stamp & Clean Release Notes Sanitization, Dynamic `latest.yml` GitHub Actions Verification | Complete & Approved |
| **Master Release (`v1.0.0`)** | 600 New Subclass Sets (15 × 40 subclasses), 500 Enemies, 50 Dungeons + 4–8 Party Raids (10 Difficulty Tiers Novice→Abyssal), 500 Consumables, 200+ Data-Driven Quests + Rollback-Guarded Dailies, World Tiers 1–10 Rebalance (`0,0,0,1,1,1,2,3,4,5` Prestige gates + Gold/Currency Split), 3-Tier Account-Wide Rebirth + Heirloom Vault, 8-Member Persistent Combat & Cooperative Gathering Parties, Atomic Repair All + 3 Loadouts + Strict Economy Sinks, Regional Outfitters & Faction Quartermasters, MMO Achievements, Local Account Profile, Reorganized 4-Group Sidebar + Unified Tooltip/Notification Dock + Layered Biome Atlas + Strict Unique Icon Audit, Lossless `v0.9.2 -> v1.0.0` Migration | Complete |

---

## Release Version-Bump Checklist (Single-Source Parity)

When bumping a release version (e.g. `1.0.0`):
1. `package.json` → `"version": "1.0.0"` (read automatically by `electron-builder`, `app.getVersion()`, and `APP_VERSION` in `src/components/UpdatesPanel.tsx`).
2. `electron/main.cjs` → `PKG_VERSION` fallback matches `package.json`.
3. `src/sim/stateFactory.ts` → `CURRENT_CONTENT_VERSION = '1.0.0'` (`CURRENT_SCHEMA_VERSION` remains `2` unless structural schema breaks).
4. `src/content/id-manifest.lock.json` → `"contentVersion": "1.0.0"` (strictly append-only ID lists).
5. `electron-builder.json` → `artifactName` uses `${productName}-Setup-${version}.${ext}` and `${productName}-${version}-Portable.${ext}`, `publish.owner = "paternaldread"`, `publish.repo = "runewild"`.
6. `.github/workflows/build-desktop.yml` → dynamically parses `latest.yml` (`version`, `path`, `files[].url`, `sha512`, `.blockmap`) against `package.json` version.

---

## Shipped Release Targets

- **Web / PWA**: `npm run build` (`dist/`), offline-first, dual-slot atomic `localStorage` persistence.
- **Windows PC Installer & Portable (Free)**: Electron wrapper (`electron/`) + `electron-updater` + GitHub Actions workflow (`.github/workflows/build-desktop.yml`) publishing NSIS Auto-Updating Installer (`latest.yml`/`.blockmap`), Portable `.exe`, and `.zip` via GitHub Releases.
- **Android (Free Local Build)**: Capacitor-ready mobile-portrait shell (`dist/`).
