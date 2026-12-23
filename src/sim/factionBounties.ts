// Pure rotating regional Faction Bounties module (sinks surplus low-tier materials).
// Zero DOM, storage, network, or unseeded RNG usage.

import type { ContentRegistry } from '../registry/contentRegistry';
import { contentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  SaveState,
  SimEvent,
} from '../types/schema';

export interface FactionBountyDef {
  id: string;
  dayKey: number;
  factionId: ContentId;
  title: string;
  requiredItemId: ContentId;
  requiredQty: number;
  rewardRep: number;
  rewardTokens: number;
  rewardGoldFallback: number;
  rewardRecipeId?: ContentId;
}

const BOUNTY_MATERIAL_POOL: readonly { itemId: ContentId; qty: number; label: string }[] = [
  { itemId: 'item_copper_ore', qty: 15, label: 'Copper Ore' },
  { itemId: 'item_birch_log', qty: 15, label: 'Birch Logs' },
  { itemId: 'item_tin_ore', qty: 12, label: 'Tin Ore' },
  { itemId: 'item_copper_ingot', qty: 8, label: 'Copper Ingots' },
  { itemId: 'item_oak_log', qty: 12, label: 'Oak Logs' },
  { itemId: 'item_iron_ore', qty: 10, label: 'Iron Ore' },
];

export function getActiveFactionBounties(
  inWorldDay: number,
  registry: ContentRegistry = contentRegistry
): FactionBountyDef[] {
  const day = Math.max(1, Math.floor(inWorldDay));
  const factions = registry.factions.all();
  const recipes = registry.recipes.all();
  const out: FactionBountyDef[] = [];

  for (let i = 0; i < Math.min(3, factions.length); i++) {
    const fIdx = (day + i) % factions.length;
    const mIdx = (day * 2 + i) % BOUNTY_MATERIAL_POOL.length;
    const faction = factions[fIdx];
    const mat = BOUNTY_MATERIAL_POOL[mIdx];
    const rewardRecipe = recipes.length > 0 ? recipes[(day * 7 + i * 13) % recipes.length]?.id : undefined;

    out.push({
      id: `bounty_d${day}_${faction.id}_${i}`,
      dayKey: day,
      factionId: faction.id,
      title: `${registry.strings.t(faction.nameKey)}: Supply ${mat.label}`,
      requiredItemId: mat.itemId,
      requiredQty: mat.qty,
      rewardRep: 85 + (i * 15),
      rewardTokens: 12 + i * 4,
      rewardGoldFallback: 150 + i * 50,
      rewardRecipeId: rewardRecipe,
    });
  }
  return out;
}

export function isFactionBountyCompleted(state: SaveState, bountyId: string, inWorldDay: number): boolean {
  const key = String(Math.max(1, Math.floor(inWorldDay)));
  return Boolean(state.account.completedBountiesByDay?.[key]?.includes(bountyId));
}

function consumeMaterialsAcrossContainers(
  character: CharacterState,
  state: SaveState,
  itemId: ContentId,
  qty: number
): boolean {
  const totalInv = character.inventory
    .filter((i) => i.itemId === itemId)
    .reduce((sum, i) => sum + i.quantity, 0);
  const totalBank = state.sharedBank.items
    .filter((i) => i.itemId === itemId)
    .reduce((sum, i) => sum + i.quantity, 0);
  if (totalInv + totalBank < qty) return false;

  let rem = qty;
  for (let i = character.inventory.length - 1; i >= 0 && rem > 0; i--) {
    const inst = character.inventory[i];
    if (inst.itemId !== itemId || inst.locked) continue;
    const take = Math.min(inst.quantity, rem);
    inst.quantity -= take;
    rem -= take;
    if (inst.quantity <= 0) character.inventory.splice(i, 1);
  }
  for (let i = state.sharedBank.items.length - 1; i >= 0 && rem > 0; i--) {
    const inst = state.sharedBank.items[i];
    if (inst.itemId !== itemId || inst.locked) continue;
    const take = Math.min(inst.quantity, rem);
    inst.quantity -= take;
    rem -= take;
    if (inst.quantity <= 0) state.sharedBank.items.splice(i, 1);
  }
  return rem === 0;
}

export function turnInFactionBountyOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  bountyId: string;
  registry?: ContentRegistry;
  events: SimEvent[];
}): { ok: boolean; reason?: string; unlockedRecipeId?: ContentId } {
  const { state, character, bountyId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const day = Math.max(1, Math.floor(state.world.inWorldDay));
  const bounties = getActiveFactionBounties(day, registry);
  const bounty = bounties.find((b) => b.id === bountyId);
  if (!bounty) return { ok: false, reason: 'Bounty expired or not found.' };
  if (isFactionBountyCompleted(state, bounty.id, day)) {
    return { ok: false, reason: 'Already completed today.' };
  }
  if (!consumeMaterialsAcrossContainers(character, state, bounty.requiredItemId, bounty.requiredQty)) {
    return { ok: false, reason: `Need ${bounty.requiredQty} unlocked units in Bag or Bank.` };
  }

  character.factionReputation[bounty.factionId] =
    (character.factionReputation[bounty.factionId] ?? 0) + bounty.rewardRep;
  character.factionTokens[bounty.factionId] =
    (character.factionTokens[bounty.factionId] ?? 0) + bounty.rewardTokens;

  let unlockedRecipeId: ContentId | undefined;
  if (
    bounty.rewardRecipeId &&
    !state.account.discoveredRecipeIds.includes(bounty.rewardRecipeId)
  ) {
    state.account.discoveredRecipeIds.push(bounty.rewardRecipeId);
    unlockedRecipeId = bounty.rewardRecipeId;
  } else {
    state.account.currencies.gold += bounty.rewardGoldFallback;
  }

  const dayKey = String(day);
  // Keep only the current day key so saves stay compact
  state.account.completedBountiesByDay = {
    [dayKey]: [...(state.account.completedBountiesByDay?.[dayKey] ?? []), bounty.id],
  };

  events.push({ type: 'INTENT_APPLIED', intentType: 'TURN_IN_FACTION_BOUNTY' });
  return { ok: true, unlockedRecipeId };
}
