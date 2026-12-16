# Runewild — MVP Implementation Plan & Completion Record

All 12 MVP milestones (plus the First-Run Character Creation fix, Combat Log monotonic key hotfix, React update-depth & Inventory/Auto-Equip patch, Unlimited Material Stacks tweak, Progressive Passive Slot/Activity Rework, and Free PC Packaging Prep) are **complete**.

---

## Completed MVP Milestones (M1–M12)

| Milestone | Scope | Status |
| --- | --- | --- |
| **M1** | Project skeleton, `0.1s` deterministic tick engine (`mulberry32`), dual-slot atomic save groundwork, Tailwind v4 dark/light design tokens | Complete & Approved |
| **M2** | Immutable `ContentRegistry`, Kahn topological sort DAG cycle validator, `id-manifest.lock.json`, Content Linter + negative tests | Complete & Approved |
| **M3** | Long-tail XP curves (no hard cap, soft cap > Lv 100), per-action Mastery capped at `min(earnedMastery, skillLevel)`, 8 canonical MVP skills, Passive Slots & Unlockable Action Queue | Complete & Approved |
| **M4** | 4-Tier Crafting DAG (Copper → Bronze → Iron → Steel + Cooking), global physical Workshop Stations, 4-slot Tool Belt with wear/repair/salvage, Quality Score (QS) rarity rolls | Complete & Approved |
| **M5** | Character Inventory (merge/split/sort/filter/spillover/bulk-sell/auto-equip), 10 Equipment slots + Tool Belt, race/class locks, death-safe Shared Account Bank, Outfitter anti-arbitrage shop | Complete & Approved |
| **M6** | First-run Character Creation & Delete Character modal, `0.1s` Melvor-style Combat, Combat Triangle, 4 class abilities, Auto-Eat, 5 enemies (no enemy telegraphs), Ironcrag Sunken Smeltery branching dungeon, regional death penalties, globally unique monotonic Summary Combat Log | Complete & Approved |
| **M7** | 2 Anchor NPCs, 3 playable quests, branching dialogue modal, quest rewards & shop handoff | Complete & Approved |
| **M8** | 2 MVP Races (`Valeri`, `Dweorg`), 2 MVP Classes (`Warrior`, `Mage`) + 4 Subclasses, Factions + per-character Faction Tokens, Lore Codex, 15+ Achievements | Complete & Approved |
| **M9** | Production Dual-Slot Atomic Saves (`slot_a`/`slot_b` + FNV-1a checksum), save migrations, `RW1:` base64 export/import, 48h batched offline catch-up & Offline Summary modal | Complete & Approved |
| **M10** | Unlimited material stacks (`Number.MAX_SAFE_INTEGER`) + compact formatting (`3.2K`), Portrait 5-Tab Mobile UI Shell + Overflow Sheet, Interactive Crafting DAG Viewer, hidden Dev/Engineering chrome (`Settings -> Developer Tools` collapsed by default) | Complete & Approved |
| **Part 0 (Bundle 2)** | Progressive Passive Slot unlocking (`0 -> 5`) & Individual Passive Activity gating (skill/OR/quest/gold unlocks) + pre-patch save migration + narrow header & stack value tooltip polish | Complete |
| **M11** | 5-Step Skippable/Replayable Onboarding Tour, per-tab Contextual Tips, upgraded Settings screen, synthesized Web Audio API SFX & ambient loops, opt-in haptics, full Accessibility Suite (4 colorblind modes, 4 text sizes, Reduced Motion, High Contrast, Larger Tap Targets, ARIA + `:focus-visible`), externalized `src/content/strings/en.ts` | Complete |
| **M12** | Top-level ErrorBoundary & startup Corrupted Save Recovery screen, local crash log ring buffer (`runewild_crash_log_v1`, zero telemetry), full E2E integration & performance audit (`< 2MB` save, `< 500ms` 48h offline), Electron PC desktop wrapper + native app-data JSON saves + responsive desktop sidebar + PC shortcuts + free GitHub Actions Windows build, final docs (`README.md`, `docs/*`) | Complete |

---

## Post-MVP Expansion Roadmap (Intentionally Deferred)

The data-driven architecture is ready for future content waves without touching the core simulation engine:
- Remaining 8 Races (10 total) and 18 Classes / 36 Subclasses (20 classes / 40 subclasses total).
- Expanded skill roster including the 5 canonical synergy skills (`Arcane Forging`, `Battle Alchemy`, `Rune-Carving`, `Beast-Bonding`, `Shadow-Weaving`).
- Higher-tier frontier regions pushing deeper into **The Runewild**, additional branching dungeons, and post-MVP guild/expedition systems.
- Optional localized string bundles alongside `src/content/strings/en.ts`.
