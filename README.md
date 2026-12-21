<div align="center">

# ⚔️ Runewild

**A deterministic, offline-first high-fantasy idle RPG set in the fractured realm of Kaeldrin.**

![Version](https://img.shields.io/badge/version-v1.1.0-c9a227?style=flat-square)
![Platform](https://img.shields.io/badge/platform-Web%20%7C%20Windows%20%7C%20Android-2b5c8f?style=flat-square)
![React](https://img.shields.io/badge/React-19-61dafb?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-v4-38bdf8?style=flat-square&logo=tailwindcss&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-build-646cff?style=flat-square&logo=vite&logoColor=white)
![Tests](https://img.shields.io/badge/Vitest-291%20passing-4caf50?style=flat-square)

Zero cloud dependencies · Pure `0.1s` fixed-timestep simulation · Dual-slot atomic saves

[Quick Start](#-quick-start-web--pwa) · [Features](#-features) · [Desktop Build](#-windows-desktop--auto-update) · [Android Build](#-android-packaging-capacitor) · [Documentation](#-documentation-map)

</div>

---

## 📖 Overview

**Runewild** (`v1.1.0`) is an offline-first, deterministic high-fantasy idle RPG built with React 19, TypeScript, Tailwind CSS v4, and Vite. Powered by a pure `0.1s` fixed-timestep simulation engine (`src/sim/**`) with dual-slot atomic persistence, it targets **Web/PWA**, **Windows PC** (Electron NSIS Auto-Updater + Portable), and **Android** (Capacitor) at zero hosting cost.

Master **150 canonical skills** (Level Cap 500), **10 races**, **20 classes (40 subclasses)**, **252 equipment sets**, **10 factions**, deep crafting DAGs, branching dungeons, and endless endgame systems across the **12 Anchor Regions** of Kaeldrin and the **Procedural Infinite Frontier**.

---

## 📊 At a Glance

| System | Count / Spec |
| :--- | :--- |
| **Canonical Skills** | 150 skills across 7 categories (Level Cap `500`, unique SVG crests) |
| **Races & Classes** | 10 races · 20 base classes · 40 subclasses |
| **Equipment Sets** | 252 sets (240 Base Class + 12 Pathfinder Artisan) · 13 gear slots + Tool Belt |
| **Consumables** | 216 consumables (18 families × 12 tiers) |
| **World & Content** | 12 Anchor Regions · 10 Factions · 50 Dungeons · 6 Raids · 189 enemy archetypes |
| **Simulation** | `0.1s` fixed-timestep · seeded `mulberry32` PRNG · 48h offline catch-up in `<500ms` |
| **Persistence** | Dual-slot (`slot_a` / `slot_b`) FNV-1a checksummed saves · `RW1:` base64 export |

---

## ✨ Features

### ⚙️ Deterministic Simulation Engine
- Pure simulation layer (`src/sim/**`) driven by a seeded `mulberry32` PRNG with zero side effects.
- Zero-allocation hot-plan offline catch-up supporting up to **48 hours (`1,728,000` ticks)** in under `500ms`.
- Smooth piecewise Lv `1–500` XP curve (`1.12 → 1.032 → 1.018 → 1.012`) with zero premature saturation cliffs.

### 🗡️ 150 Skills, 10 Races & 20 Classes (40 Subclasses)
- **7 Skill Categories:** Gathering, Processing/Artisan, Magic & Esoteric, Combat, Rogue/Exploration, Social/Economy (including *Guile & Trade*, *Lore & Exploration*, *Science & Medicine*), and Support/Synergy.
- **Level Cap `500`:** Unified curve across all 150 skills and 20 classes, per-action Mastery capped at `min(earnedMastery, currentSkillLevel)`, and `T6` / `T12` endgame mastery training coverage across all 150 skills.
- **Subclasses & Respec:** Free anytime switching between unlocked Subclass 1 (`Lv 20`) and Subclass 2 (`Lv 40`), plus Rune-gated Base Class respec via **Vaelor, Arbiter of Paths**.

### 🛡️ Equipment, Crafting DAGs & Codex Workshop
- **13-Slot Paperdoll & Domain-Isolated Auto-Equip:** Strict Combat vs. Artisan/Lifeskill loadout separation with Tool Belt automation, zero armor-weight locks, and combat lifeskill-stat isolation.
- **252 Sets & 216 Consumables:** `calculateActiveSetBonuses` supports 1pc 2H Weapons, 2pc Paired Weapons, 2pc/4pc Armor, 2pc/4pc/6pc Jewelry, and Pathfinder Artisan sets.
- **3-Column Codex-Style Workshop:** Organized into *Processing Skills* (13 collapsible `Lv 1–500` level-banded groups), *Stations & Recipes*, *Passives*, and an interactive *Crafting DAG* viewer (cycle-free via Kahn's topological sort).
- **Bulk Salvage & Shared Bank:** Unlimited material/consumable stacks, death-safe Shared Account Bank, read-only dry-run **Salvage All Legacy Gear** modal, and spillover protection.

### ⚔️ Combat, Parties, Dungeons & Raids
- **Melvor-Style `0.1s` Combat:** Melee > Ranged > Magic triangle (`±25%` damage, `±15%` accuracy), 4 slotted abilities + Auto-Cast, Auto-Eat, Role Priority, and Auto-Follow.
- **Re-Anchored Enemy Curve (`v1.1.0`):** 189 canonical enemy archetypes (preserving all 50 Dungeon bosses, 6 Raid bosses, and regional elites) with `15–25s` parity TTK targets in Hunting Grounds.
- **Multi-Character Parties:** Recruit up to an 8-member party across your roster to assist in combat and lifeskills.

### 🗺️ World Map, Lore Codex & Endgame
- **12 Anchor Regions & Procedural Infinite Frontier:** Handcrafted continent map with region sub-maps, faction diplomacy across 10 factions, and 4 endless compass sectors radiating up to Level `500`.
- **3-Pane Master Lore Codex:** Searchable journal with category spine, unread counters, Bestiary drop tables & kill counts, live Carried + Bank counts, and back-history navigation.
- **Endgame Progression:** World Tiers **I–X** (`1.5×` Awakening benchmark at WT9–10), **3-Tier Rebirth / Prestige** (*Soft Awakening*, *Standard Rebirth*, *True Paragon*) with multiplicative Legacy × Rebirth XP scaling (`+20%` per Prestige up to `2.0×` at P5), Infinite Dungeon, Relic Crafting, and Seasonal Events.

### 🛠️ Developer Tools & Accessibility
- **Collapsed-by-Default Developer Menu** (`Settings → Developer Tools`): Searchable 8-section sandbox with `1×–20×` unified simulation speed control, offline jumps, skill/currency/item spawners, combat cheats, and diagnostics.
- **Crash Recovery & Accessibility:** Dual-slot FNV-1a checksummed writes, `ErrorBoundary` recovery screen, local crash log (zero telemetry), Web Audio SFX, opt-in haptics, 4 colorblind modes, 4 text sizes, Reduced Motion, High Contrast, and Larger Tap Targets.

---

## 🚀 Quick Start (Web / PWA)

**Prerequisites:** Node.js `20+` (recommended `22+`) and `npm`.

```bash
# Install dependencies and start the dev server (http://localhost:3000)
npm install
npm run dev

# Build for production & preview locally
npm run build
npm run preview
