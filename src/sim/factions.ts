import { FACTION_VENDOR_CATALOG, type FactionVendorOffer } from '../content/factions';
import { contentRegistry, type ContentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  FactionDef,
  RegionDynamicState,
  SaveState,
  SimEvent,
} from '../types/schema';
import { routeItemWithSpillover } from './inventoryRules';
import { getRegionById } from './frontier';

export type FactionRelation = 'ally' | 'neutral' | 'hostile' | 'war';

export interface FactionRankInfo {
  rank: number;
  nameKey: string;
  reputation: number;
  nextThreshold?: number;
}

export function getFactionRankInfo(
  faction: FactionDef,
  reputation: number
): FactionRankInfo {
  const sorted = [...faction.ranks].sort((a, b) => a.repThreshold - b.repThreshold);
  let current = sorted[0] ?? { rank: 1, nameKey: 'rank.1', repThreshold: 0 };
  let nextThreshold: number | undefined;
  for (let i = 0; i < sorted.length; i++) {
    if (reputation >= sorted[i].repThreshold) {
      current = sorted[i];
      nextThreshold = sorted[i + 1]?.repThreshold;
    } else {
      if (nextThreshold === undefined) {
        nextThreshold = sorted[i].repThreshold;
      }
      break;
    }
  }
  return {
    rank: current.rank,
    nameKey: current.nameKey,
    reputation,
    nextThreshold,
  };
}

export function getFactionRelationship(
  faction: FactionDef,
  otherFactionId: ContentId
): FactionRelation {
  return faction.relationships[otherFactionId] ?? 'neutral';
}

export function getFactionVendorOffers(factionId: ContentId): readonly FactionVendorOffer[] {
  return FACTION_VENDOR_CATALOG.filter((o) => o.factionId === factionId);
}

export function discoverLoreOnDraft(params: {
  state: SaveState;
  loreId: ContentId;
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, loreId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const lore = registry.lore.get(loreId);
  if (!lore) return false;

  const codex =
    state.account.codex ??
    (state.account.codex = {
      discoveredIds: [...state.account.discoveredLoreIds],
      unreadIds: [],
      killCounts: {},
      pinnedIds: [],
    });

  let added = false;
  if (!state.account.discoveredLoreIds.includes(lore.id)) {
    state.account.discoveredLoreIds.push(lore.id);
    added = true;
  }
  if (!codex.discoveredIds.includes(lore.id)) {
    codex.discoveredIds.push(lore.id);
    added = true;
  }
  if (added && !codex.unreadIds.includes(lore.id)) {
    codex.unreadIds.push(lore.id);
  }
  if (added) {
    events.push({
      type: 'LORE_DISCOVERED',
      loreId: lore.id,
    });
  }
  return added;
}

export function buyFactionVendorItemOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  factionId: ContentId;
  itemId: ContentId;
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, factionId, itemId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const faction = registry.factions.get(factionId);
  if (!faction || faction.disposition === 'hostile_all') return false;

  const offer = FACTION_VENDOR_CATALOG.find(
    (o) => o.factionId === faction.id && o.itemId === itemId
  );
  if (!offer) return false;

  const itemDef = registry.items.get(offer.itemId);
  if (!itemDef) return false;

  const rep = character.factionReputation[faction.id] ?? 0;
  const rankInfo = getFactionRankInfo(faction, rep);
  if (rankInfo.rank < offer.minRank) return false;

  const tokens = character.factionTokens[faction.id] ?? 0;
  if (tokens < offer.tokenCost) return false;

  character.factionTokens[faction.id] = tokens - offer.tokenCost;

  routeItemWithSpillover({
    state,
    character,
    spec: {
      itemId: offer.itemId,
      tier: offer.tier,
      quantity: 1,
    },
    source: 'generic',
    registry,
    events,
  });

  events.push({
    type: 'FACTION_VENDOR_PURCHASED',
    factionId: faction.id,
    itemId: offer.itemId,
    tokensSpent: offer.tokenCost,
  });
  return true;
}

export function setRegionStateOnDraft(params: {
  state: SaveState;
  regionId: ContentId;
  dynamicState: RegionDynamicState;
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, regionId, dynamicState, events } = params;
  const registry = params.registry ?? contentRegistry;
  const region = getRegionById(regionId, state.world, registry);
  if (!region) return false;

  if (!state.world.anchorRegionStates) {
    state.world.anchorRegionStates = {};
  }
  const prevState: RegionDynamicState =
    state.world.anchorRegionStates[region.id] ?? region.defaultDynamicState ?? 'prosperous';
  state.world.anchorRegionStates[region.id] = dynamicState;

  if (prevState !== dynamicState) {
    events.push({
      type: 'REGION_STATE_CHANGED',
      regionId: region.id,
      state: dynamicState,
    });
  }
  return true;
}

export function travelToRegionOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  regionId: ContentId;
  registry?: ContentRegistry;
  events: SimEvent[];
}): boolean {
  const { state, character, regionId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const region = getRegionById(regionId, state.world, registry);
  if (!region) return false;

  if (character.activeTask.kind === 'combat' || character.activeTask.kind === 'dungeon') {
    return false;
  }

  const fromRegionId = character.currentRegionId;
  character.currentRegionId = region.id;
  const discoveredRegions =
    state.world.discoveredRegionIds ?? (state.world.discoveredRegionIds = []);
  const newlyDiscovered = !discoveredRegions.includes(region.id);
  if (newlyDiscovered) {
    discoveredRegions.push(region.id);
  }
  if (!state.world.anchorRegionStates) {
    state.world.anchorRegionStates = {};
  }
  if (!state.world.anchorRegionStates[region.id]) {
    state.world.anchorRegionStates[region.id] = region.defaultDynamicState ?? 'prosperous';
  }

  if (newlyDiscovered) {
    discoverCodexEntryOnDraft({ state, entryId: region.id });
  }

  if (region.loreIds && region.loreIds.length > 0) {
    discoverLoreOnDraft({
      state,
      loreId: region.loreIds[0],
      registry,
      events,
    });
  }

  events.push({
    type: 'REGION_TRAVELED',
    characterId: character.id,
    fromRegionId,
    toRegionId: region.id,
  });
  return true;
}

function ensureCodexState(state: SaveState) {
  return (
    state.account.codex ??
    (state.account.codex = {
      discoveredIds: [...state.account.discoveredLoreIds],
      unreadIds: [],
      killCounts: {},
      pinnedIds: [],
    })
  );
}

export function markCodexReadOnDraft(params: {
  state: SaveState;
  entryId: ContentId;
}): boolean {
  const codex = ensureCodexState(params.state);
  const idx = codex.unreadIds.indexOf(params.entryId);
  if (idx < 0) return false;
  codex.unreadIds.splice(idx, 1);
  return true;
}

export function toggleCodexPinOnDraft(params: {
  state: SaveState;
  entryId: ContentId;
}): boolean {
  const codex = ensureCodexState(params.state);
  const idx = codex.pinnedIds.indexOf(params.entryId);
  if (idx >= 0) {
    codex.pinnedIds.splice(idx, 1);
  } else {
    codex.pinnedIds.push(params.entryId);
  }
  return true;
}

export function discoverCodexEntryOnDraft(params: {
  state: SaveState;
  entryId: ContentId;
}): boolean {
  const codex = ensureCodexState(params.state);
  if (codex.discoveredIds.includes(params.entryId)) return false;
  codex.discoveredIds.push(params.entryId);
  if (!codex.unreadIds.includes(params.entryId)) {
    codex.unreadIds.push(params.entryId);
  }
  return true;
}
