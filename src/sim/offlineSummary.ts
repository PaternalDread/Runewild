import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  ItemTierId,
  OfflineBottleneck,
  OfflineSummary,
  SaveState,
  SimEvent,
} from '../types/schema';
import { xpForLevel } from './xp';

export const OFFLINE_MAX_TICKS = 1_728_000; // 48 hours @ 10 ticks/sec
export const OFFLINE_MIN_ELAPSED_MS = 5_000;

function totalSkillXpForChar(
  char: CharacterState,
  skillId: ContentId,
  registry: ContentRegistry
): number {
  const prog = char.skills[skillId];
  const def = registry.skills.get(skillId);
  if (!prog || !def) return prog?.xp ?? 0;
  let total = prog.xp;
  for (let lv = 1; lv < prog.level; lv++) {
    total += xpForLevel(lv, def.xpCurve);
  }
  return total;
}

function collectItemTotals(
  state: SaveState,
  char: CharacterState
): Map<string, { itemId: ContentId; tier: ItemTierId; quantity: number }> {
  const map = new Map<string, { itemId: ContentId; tier: ItemTierId; quantity: number }>();
  const lists = [char.inventory, state.sharedBank.items, state.overflowStash ?? []];
  for (const list of lists) {
    for (const inst of list) {
      const key = `${inst.itemId}::${inst.tier}`;
      const prev = map.get(key);
      if (prev) {
        prev.quantity += inst.quantity;
      } else {
        map.set(key, { itemId: inst.itemId, tier: inst.tier, quantity: inst.quantity });
      }
    }
  }
  return map;
}

export function computeOfflineSummary(params: {
  beforeState: SaveState;
  afterState: SaveState;
  events: readonly SimEvent[];
  elapsedTicks: number;
  elapsedMs?: number;
  wasCapped48h?: boolean;
  registry?: ContentRegistry;
}): OfflineSummary {
  const {
    beforeState,
    afterState,
    events,
    elapsedTicks,
    wasCapped48h = false,
  } = params;
  const registry = params.registry ?? contentRegistry;
  const elapsedMs = params.elapsedMs ?? elapsedTicks * 100;

  const charId = afterState.activeCharacterId;
  const beforeChar = beforeState.characters[charId] ?? beforeState.characters[beforeState.activeCharacterId];
  const afterChar = afterState.characters[charId];

  const xpBySkill: OfflineSummary['xpBySkill'] = [];
  const levelUps: OfflineSummary['levelUps'] = [];
  const itemsGained: OfflineSummary['itemsGained'] = [];
  const offlineDeathShifts: OfflineSummary['offlineDeathShifts'] = [];
  const questsSet = new Set<ContentId>();

  if (beforeChar && afterChar) {
    for (const skill of registry.skills.all()) {
      const xpBefore = totalSkillXpForChar(beforeChar, skill.id, registry);
      const xpAfter = totalSkillXpForChar(afterChar, skill.id, registry);
      const delta = xpAfter - xpBefore;
      if (delta > 0) {
        xpBySkill.push({ skillId: skill.id, xp: delta });
      }
      const oldLv = beforeChar.skills[skill.id]?.level ?? 1;
      const newLv = afterChar.skills[skill.id]?.level ?? 1;
      if (newLv > oldLv) {
        levelUps.push({ skillId: skill.id, oldLevel: oldLv, newLevel: newLv });
      }
    }

    const beforeItems = collectItemTotals(beforeState, beforeChar);
    const afterItems = collectItemTotals(afterState, afterChar);
    for (const [key, entry] of afterItems.entries()) {
      const prevQty = beforeItems.get(key)?.quantity ?? 0;
      const gained = entry.quantity - prevQty;
      if (gained > 0) {
        itemsGained.push({ itemId: entry.itemId, tier: entry.tier, quantity: gained });
      }
    }
    itemsGained.sort((a, b) => b.quantity - a.quantity);

    for (const [qId, afterProg] of Object.entries(afterChar.activeQuests)) {
      const beforeProg = beforeChar.activeQuests[qId];
      if (!beforeProg) {
        questsSet.add(qId);
        continue;
      }
      for (const [objId, count] of Object.entries(afterProg)) {
        if ((beforeProg[objId] ?? 0) < count) {
          questsSet.add(qId);
          break;
        }
      }
    }
  }

  let craftsCompleted = 0;
  let spilledToBankCount = 0;
  let overflowStashAddedCount = 0;
  const pausedLabelsSet = new Set<string>();

  for (const ev of events) {
    if (ev.type === 'ITEM_CRAFTED') {
      craftsCompleted += 1;
    } else if (ev.type === 'ITEM_SPILLED') {
      if (ev.destination === 'bank') {
        spilledToBankCount += ev.quantity;
      } else if (ev.destination === 'overflow') {
        overflowStashAddedCount += ev.quantity;
      }
    } else if (ev.type === 'TASK_PAUSED' && ev.reason === 'inventory_full') {
      pausedLabelsSet.add(ev.label);
    } else if (
      ev.type === 'PLAYER_DIED' &&
      ev.isOffline &&
      ev.safetyProfile !== 'safe'
    ) {
      offlineDeathShifts.push({
        severityTier: ev.severityTier,
        goldLost: ev.goldLost,
      });
    } else if (ev.type === 'QUEST_PROGRESSED' || ev.type === 'QUEST_COMPLETED') {
      questsSet.add(ev.questId);
    }
  }

  const sumQty = (list: readonly { quantity: number }[] | undefined): number => {
    if (!list) return 0;
    let total = 0;
    for (let i = 0; i < list.length; i++) total += list[i].quantity;
    return total;
  };
  const bankQtyDelta = Math.max(0, sumQty(afterState.sharedBank.items) - sumQty(beforeState.sharedBank.items));
  const overflowQtyDelta = Math.max(0, sumQty(afterState.overflowStash) - sumQty(beforeState.overflowStash));
  spilledToBankCount = Math.max(spilledToBankCount, bankQtyDelta);
  overflowStashAddedCount = Math.max(overflowStashAddedCount, overflowQtyDelta);

  if (afterChar) {
    if (afterChar.activeTask.pausedReason === 'inventory_full') {
      pausedLabelsSet.add(afterChar.activeTask.label ?? afterChar.activeTask.targetId ?? 'Active Task');
    }
    for (const slot of afterChar.passiveSlots) {
      if (slot.passiveId && slot.pausedReason === 'inventory_full') {
        const pDef = registry.passives.get(slot.passiveId);
        const label = pDef ? registry.strings.t(pDef.nameKey) : slot.passiveId;
        pausedLabelsSet.add(`Passive Slot ${slot.slotIndex + 1}: ${label}`);
      }
    }
  }

  if (
    craftsCompleted === 0 &&
    beforeChar &&
    afterChar &&
    afterChar.activeTask.kind === 'craft' &&
    beforeChar.activeTask.kind === 'craft'
  ) {
    craftsCompleted = Math.max(
      0,
      afterChar.activeTask.cyclesCompleted - beforeChar.activeTask.cyclesCompleted
    );
  }

  const combatKills =
    beforeChar && afterChar
      ? Math.max(
          0,
          (afterChar.combatState?.kills ?? 0) - (beforeChar.combatState?.kills ?? 0)
        )
      : 0;

  const deaths =
    beforeChar && afterChar
      ? Math.max(
          0,
          (afterChar.combatState?.deaths ?? 0) - (beforeChar.combatState?.deaths ?? 0)
        )
      : 0;

  const goldBefore =
    (beforeChar?.carriedGold ?? 0) + (beforeState.account.currencies.gold ?? 0);
  const goldAfter =
    (afterChar?.carriedGold ?? 0) + (afterState.account.currencies.gold ?? 0);

  const bottlenecks: OfflineBottleneck[] = [];
  if (
    overflowStashAddedCount > 0 ||
    pausedLabelsSet.size > 0 ||
    afterState.sharedBank.items.length >= afterState.sharedBank.maxSlots
  ) {
    bottlenecks.push({
      id: 'bank_cap',
      label: 'Storage Capacity',
      detail:
        overflowStashAddedCount > 0
          ? `${overflowStashAddedCount} items spilled into Overflow Stash (Bag & Bank full).`
          : pausedLabelsSet.size > 0
            ? `Paused tasks waiting for free space: ${[...pausedLabelsSet].slice(0, 3).join(', ')}.`
            : `Shared Bank at capacity (${afterState.sharedBank.items.length}/${afterState.sharedBank.maxSlots}).`,
    });
  }

  if (afterChar) {
    const missingToolSlots: string[] = [];
    if (afterChar.activeTask.pausedReason?.includes('tool')) {
      missingToolSlots.push(afterChar.activeTask.label ?? afterChar.activeTask.targetId ?? 'Active Task');
    }
    for (const slot of afterChar.passiveSlots) {
      if (slot.passiveId && slot.pausedReason?.includes('tool')) {
        missingToolSlots.push(`Passive Slot ${slot.slotIndex + 1}`);
      }
    }
    if (missingToolSlots.length > 0) {
      bottlenecks.push({
        id: 'missing_tool',
        label: 'Missing X-Tier Tool',
        detail: `Upgrade or equip required tools for: ${missingToolSlots.join(', ')}.`,
      });
    }

    const hasFoodInBag = afterChar.inventory.some((inst) => {
      const def = registry.items.get(inst.itemId);
      return def?.kind === 'consumable' && (def.consumeEffect?.healHp ?? 0) > 0;
    });
    if ((combatKills > 0 || deaths > 0) && !hasFoodInBag) {
      bottlenecks.push({
        id: 'empty_food',
        label: 'Food Supplies Empty',
        detail:
          deaths > 0
            ? `Ran out of healing food during combat (${deaths} offline death${deaths === 1 ? '' : 's'}).`
            : 'No healing food left in your Carried Bag for auto-eat.',
      });
    }

    let wornCount = 0;
    const gearLists = [
      Object.values(afterChar.equipment),
      Object.values(afterChar.toolBelt ?? {}),
      Object.values(afterChar.lifeskillEquipment ?? {}),
    ];
    for (const list of gearLists) {
      for (const inst of list) {
        if (
          inst &&
          inst.maxDurability &&
          inst.maxDurability > 0 &&
          (inst.durability ?? inst.maxDurability) / inst.maxDurability <= 0.25
        ) {
          wornCount += 1;
        }
      }
    }
    if (wornCount > 0) {
      bottlenecks.push({
        id: 'repair_wear',
        label: 'Repair Wear',
        detail: `${wornCount} equipped gear/tool piece${wornCount === 1 ? '' : 's'} at or below 25% durability.`,
      });
    }
  }

  return {
    elapsedTicks,
    elapsedMs,
    wasCapped48h,
    xpBySkill,
    levelUps,
    itemsGained,
    craftsCompleted,
    combatKills,
    deaths,
    offlineDeathShifts,
    goldDelta: goldAfter - goldBefore,
    questsProgressed: [...questsSet],
    spilledToBankCount,
    overflowStashAddedCount,
    pausedSlotLabels: [...pausedLabelsSet],
    bottlenecks,
  };
}
