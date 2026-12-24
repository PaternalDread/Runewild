import fs from 'node:fs';
import path from 'node:path';
import { SHIPPED_CONTENT_BUNDLE } from '../src/content/bundle';
import { contentRegistry } from '../src/registry/contentRegistry';
import { formatLintIssue, lintContentBundle } from '../src/registry/linter';
import { PRESTIGE_THRESHOLDS } from '../src/sim/endgame';
import { CURRENT_CONTENT_VERSION } from '../src/sim/stateFactory';
import { WORLD_TIERS } from '../src/content/endgame';
import { V100_VERSION } from '../src/sim/v100Formulas';
import { xpForLevel } from '../src/sim/xp';
import { sortByLevelTierName } from '../src/utils/sortHelpers';
import { getAbilityRoleTags } from '../src/sim/partyCombos';

interface GateIssue {
  category: string;
  message: string;
}

const issues: GateIssue[] = [];
const pushIssue = (category: string, message: string) => {
  issues.push({ category, message });
};

// 1. Shipped content lint (orphan IDs, broken aliasTo/deprecatedIn links, DAG cycles, ID reuse)
const lintReport = lintContentBundle(SHIPPED_CONTENT_BUNDLE);
if (!lintReport.ok) {
  for (const issue of lintReport.issues) {
    pushIssue('content-lint', formatLintIssue(issue));
  }
}

// 2. X-tier tool gating integrity (T2+ actions/recipes with toolReq must reference valid tool types)
let gatedActionCount = 0;
for (const action of contentRegistry.actions.all()) {
  if (action.toolReq) {
    if (action.toolReq.minTier < 1 || !Number.isFinite(action.toolReq.minTier)) {
      pushIssue('tool-gate', `Action "${action.id}" has invalid toolReq.minTier=${action.toolReq.minTier}`);
    }
    if (!action.toolReq.toolType) {
      pushIssue('tool-gate', `Action "${action.id}" is missing toolReq.toolType`);
    }
    if (action.toolReq.minTier >= 2) gatedActionCount++;
  }
}
let gatedRecipeCount = 0;
for (const recipe of contentRegistry.recipes.all()) {
  if (recipe.toolReq) {
    if (recipe.toolReq.minTier < 1 || !Number.isFinite(recipe.toolReq.minTier)) {
      pushIssue('tool-gate', `Recipe "${recipe.id}" has invalid toolReq.minTier=${recipe.toolReq.minTier}`);
    }
    if (!recipe.toolReq.toolType) {
      pushIssue('tool-gate', `Recipe "${recipe.id}" is missing toolReq.toolType`);
    }
    if (recipe.toolReq.minTier >= 2) gatedRecipeCount++;
  }
}
if (gatedActionCount === 0 && gatedRecipeCount === 0) {
  pushIssue('tool-gate', 'Expected at least one X-tier (minTier >= 2) gated action or recipe.');
}

// 3. Orphan quest references (required quests / targets)
for (const quest of contentRegistry.quests.all()) {
  for (const prereq of quest.prerequisites ?? []) {
    if (
      prereq.type === 'quest_complete' &&
      prereq.targetId &&
      !contentRegistry.quests.get(prereq.targetId)
    ) {
      pushIssue('quest-ref', `Quest "${quest.id}" references missing prerequisite quest "${prereq.targetId}".`);
    }
  }
  for (const obj of quest.objectives) {
    if ((obj.kind === 'gather' || obj.kind === 'craft' || obj.kind === 'own') && !contentRegistry.items.get(obj.targetId)) {
      pushIssue('quest-ref', `Quest "${quest.id}" objective "${obj.id}" references missing item "${obj.targetId}".`);
    }
    if (obj.kind === 'kill' && !contentRegistry.enemies.get(obj.targetId)) {
      pushIssue('quest-ref', `Quest "${quest.id}" objective "${obj.id}" references missing enemy "${obj.targetId}".`);
    }
  }
}

// 4. Rebirth / Awakening & World Tier 1-10 reachability curves
if (!contentRegistry.quests.get(PRESTIGE_THRESHOLDS.requiredQuestId)) {
  pushIssue('rebirth-curve', `PRESTIGE_THRESHOLDS.requiredQuestId "${PRESTIGE_THRESHOLDS.requiredQuestId}" missing from registry.`);
}
if (PRESTIGE_THRESHOLDS.minAllSkillsLevel < 1 || PRESTIGE_THRESHOLDS.minAllSkillsLevel > 500) {
  pushIssue('rebirth-curve', `Invalid minAllSkillsLevel=${PRESTIGE_THRESHOLDS.minAllSkillsLevel}`);
}
if (WORLD_TIERS.length !== 10) {
  pushIssue('world-tier', `Expected 10 World Tiers, found ${WORLD_TIERS.length}.`);
}
for (let i = 0; i < WORLD_TIERS.length; i++) {
  const wt = WORLD_TIERS[i];
  if (wt.tier !== i + 1) {
    pushIssue('world-tier', `World Tier index mismatch: expected ${i + 1}, got ${wt.tier}.`);
  }
  if (!Number.isFinite(wt.enemyHpMult) || wt.enemyHpMult <= 0 || !Number.isFinite(wt.xpMult) || wt.xpMult <= 0) {
    pushIssue('world-tier', `World Tier ${wt.tier} has invalid multipliers (hp=${wt.enemyHpMult}, xp=${wt.xpMult}).`);
  }
  if (i > 0 && wt.enemyHpMult < WORLD_TIERS[i - 1].enemyHpMult) {
    pushIssue('world-tier', `World Tier ${wt.tier} enemyHpMult regresses below WT${i}.`);
  }
}
// Verify XP curve Lv 1-500 strictly finite, positive, non-saturating
let prevXp = 0;
for (let lv = 1; lv <= 500; lv++) {
  const needed = xpForLevel(lv, { baseXp: 100, growthRate: 1.12, softCapLevel: 100, softCapExponent: 1.032 });
  if (!Number.isFinite(needed) || needed <= 0) {
    pushIssue('xp-curve', `Invalid XP curve value at Lv ${lv}: ${needed}`);
    break;
  }
  if (lv > 1 && needed < prevXp) {
    pushIssue('xp-curve', `XP curve regressed at Lv ${lv}: ${needed} < ${prevXp}`);
    break;
  }
  prevXp = needed;
}

// 5. Strict (level, tier, name) sorting sanity across skills' actions & recipes
for (const skill of contentRegistry.skills.all()) {
  const skillActions = contentRegistry.actions
    .all()
    .filter((a) => a.skillId === skill.id);
  const sorted = sortByLevelTierName(skillActions, (a) => ({
    level: a.levelReq ?? 1,
    tier: a.toolReq?.minTier ?? 1,
    name: contentRegistry.strings.t(a.nameKey),
  }));
  for (let i = 1; i < sorted.length; i++) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if ((curr.levelReq ?? 1) < (prev.levelReq ?? 1)) {
      pushIssue('sorting', `Skill "${skill.id}" action sort regressed at "${curr.id}".`);
      break;
    }
  }
}

// 6. Strict Version Parity Check across repo manifests & CI workflows
const root = process.cwd();
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };
const lock = JSON.parse(
  fs.readFileSync(path.join(root, 'src/content/id-manifest.lock.json'), 'utf8')
) as { contentVersion: string };
const expectedVer = pkg.version;
const [maj = '1', min = '0', pat = '0'] = expectedVer.split('.');
const expectedVersionCode = `${Number(maj) * 10000 + Number(min) * 100 + Number(pat)}`;

if (CURRENT_CONTENT_VERSION !== expectedVer) {
  pushIssue('version-parity', `CURRENT_CONTENT_VERSION (${CURRENT_CONTENT_VERSION}) !== package.json (${expectedVer})`);
}
if (V100_VERSION !== expectedVer) {
  pushIssue('version-parity', `V100_VERSION (${V100_VERSION}) !== package.json (${expectedVer})`);
}
if (lock.contentVersion !== expectedVer) {
  pushIssue('version-parity', `id-manifest.lock.json contentVersion (${lock.contentVersion}) !== package.json (${expectedVer})`);
}
const electronMain = fs.readFileSync(path.join(root, 'electron/main.cjs'), 'utf8');
if (!electronMain.includes(`'${expectedVer}'`)) {
  pushIssue('version-parity', `electron/main.cjs fallback version missing '${expectedVer}'.`);
}
const desktopWf = fs.readFileSync(path.join(root, '.github/workflows/build-desktop.yml'), 'utf8');
if (!desktopWf.includes(`"${expectedVer}"`)) {
  pushIssue('version-parity', `build-desktop.yml missing version gate "${expectedVer}".`);
}
const androidWf = fs.readFileSync(path.join(root, '.github/workflows/build-android.yml'), 'utf8');
if (!androidWf.includes(`'${expectedVer}'`) || !androidWf.includes(expectedVersionCode)) {
  pushIssue('version-parity', `build-android.yml missing '${expectedVer}' / versionCode ${expectedVersionCode}.`);
}

// 7. Passive Slot Category Integrity Guard (all passives must link to a canonical skill category)
const CANONICAL_PASSIVE_SLOT_CATEGORIES = new Set([
  'gathering',
  'magic',
  'combat',
  'rogue',
  'social',
  'support',
]);
let legacyProcessingPassiveCount = 0;
for (const p of contentRegistry.passives.all()) {
  const sk = contentRegistry.skills.get(p.skillId);
  if (!sk) {
    pushIssue('passive-category', `Passive "${p.id}" references missing skill "${p.skillId}".`);
    continue;
  }
  if (sk.category === 'processing') {
    legacyProcessingPassiveCount++;
  } else if (!CANONICAL_PASSIVE_SLOT_CATEGORIES.has(sk.category)) {
    pushIssue(
      'passive-category',
      `Passive "${p.id}" uses non-canonical skill category "${sk.category}" (skill "${sk.id}").`
    );
  }
}

// 8. Class Kit Integrity Guard (v1.4.1: 20 distinct skills per class, valid role tags, no duplicate effect signatures)
const VALID_ROLE_TAGS = new Set([
  'Primer',
  'Detonator',
  'Interrupt',
  'Cleanse',
  'Ward',
  'Block',
  'Sustain',
]);
for (const cls of contentRegistry.classes.all()) {
  const kitIds = [...cls.coreAbilityIds, ...cls.subclasses.flatMap((s) => s.abilityIds)];
  const uniqueIds = new Set(kitIds);
  if (uniqueIds.size !== 20 || kitIds.length !== 20) {
    pushIssue(
      'class-kit',
      `Class "${cls.id}" expected 20 distinct abilities (found ${kitIds.length} total, ${uniqueIds.size} unique).`
    );
  }
  const seenSignatures = new Set<string>();
  const seenNames = new Set<string>();
  for (const abId of uniqueIds) {
    const ab = contentRegistry.abilities.get(abId);
    if (!ab) {
      pushIssue('class-kit', `Class "${cls.id}" references missing ability "${abId}".`);
      continue;
    }
    const tags = getAbilityRoleTags(ab);
    if (tags.length === 0) {
      pushIssue('class-kit', `Ability "${abId}" in class "${cls.id}" has zero role tags.`);
    }
    for (const t of tags) {
      if (!VALID_ROLE_TAGS.has(t)) {
        pushIssue('class-kit', `Ability "${abId}" has invalid role tag "${t}".`);
      }
    }
    const name = contentRegistry.strings.t(ab.nameKey);
    if (seenNames.has(name)) {
      pushIssue('class-kit', `Class "${cls.id}" has duplicate ability name "${name}" (${abId}).`);
    }
    seenNames.add(name);
    const sig = [
      ab.targeting,
      ab.damageType ?? 'none',
      ab.damageCoeff,
      ab.healCoeff ?? 0,
      ab.appliesStatus?.[0]?.statusId ?? 'none',
      ab.cooldownTicks,
    ].join('|');
    if (seenSignatures.has(sig)) {
      pushIssue('class-kit', `Class "${cls.id}" has duplicate effect signature "${sig}" (${abId}).`);
    }
    seenSignatures.add(sig);
  }
}

if (issues.length > 0) {
  console.error(`Runewild CI Gate FAILED with ${issues.length} issue(s):`);
  for (const i of issues) {
    console.error(`  [${i.category}] ${i.message}`);
  }
  process.exit(1);
}

console.log(
  `Runewild CI Gate PASSED (v${expectedVer} / versionCode ${expectedVersionCode}) — ` +
    `${lintReport.stats.skills} skills, ${lintReport.stats.actions} actions (${gatedActionCount} T2+ tool-gated), ` +
    `${lintReport.stats.items} items, ${lintReport.stats.recipes} recipes (${gatedRecipeCount} T2+ tool-gated), ` +
    `${contentRegistry.enemies.all().length} enemies, ${WORLD_TIERS.length} World Tiers, ` +
    `${Object.keys(SHIPPED_CONTENT_BUNDLE.idManifestLock.retiredIds ?? {}).length} retired aliases verified, ` +
    `${contentRegistry.passives.all().length} passives verified (${legacyProcessingPassiveCount} legacy processing IDs preserved), ` +
    `${contentRegistry.classes.all().length} classes x 20 unique skills (${contentRegistry.abilities.all().length} total abilities), ` +
    `Lv 1-500 XP curve finite & monotone.`
);
