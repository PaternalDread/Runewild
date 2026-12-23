// Pure calendar-linked Traveling Caravan Merchant module.
// Zero DOM, storage, network, or unseeded RNG usage.

import type { ContentRegistry } from '../registry/contentRegistry';
import { contentRegistry } from '../registry/contentRegistry';
import type {
  CharacterState,
  ContentId,
  SaveState,
  SimEvent,
} from '../types/schema';
import { routeItemWithSpillover } from './inventoryRules';

export interface CaravanOfferDef {
  id: string;
  label: string;
  kind: 'recipe' | 'catalyst' | 'trinket';
  costGold: number;
  maxStock: number;
  itemId?: ContentId;
  recipeId?: ContentId;
}

export interface CaravanStatus {
  windowKey: string;
  present: boolean;
  regionId: ContentId;
  regionName: string;
  nextArrivalDay: number;
  departsDay: number;
  offers: (CaravanOfferDef & { remainingStock: number })[];
}

export function getCaravanStatus(
  state: SaveState,
  registry: ContentRegistry = contentRegistry
): CaravanStatus {
  const day = Math.max(1, Math.floor(state.world.inWorldDay));
  const cyclePos = (day - 1) % 7;
  // Caravan visits days 1..4 of every 7-day Aurelian week
  const present = cyclePos < 4;
  const weekIdx = Math.floor((day - 1) / 7);
  const windowKey = `week_${weekIdx}`;
  const regions = registry.regions.all();
  const region = regions[weekIdx % Math.max(1, regions.length)];
  const recipes = registry.recipes.all();
  const items = registry.items.all();

  const trinket =
    items.find(
      (i) =>
        i.equipSlot === 'ring_1' ||
        i.equipSlot === 'ring_2' ||
        i.equipSlot === 'earring_1' ||
        i.equipSlot === 'earring_2' ||
        i.equipSlot === 'necklace' ||
        i.equipSlot === 'belt'
    ) ?? items[0];
  const catalyst =
    items.find((i) => i.kind === 'component' || i.kind === 'refined') ?? items[0];
  const recipe = recipes.length > 0 ? recipes[(weekIdx * 11) % recipes.length] : undefined;

  const baseOffers: CaravanOfferDef[] = [
    ...(recipe
      ? [
          {
            id: `${windowKey}_recipe_${recipe.id}`,
            label: `Recipe Scroll: ${registry.strings.t(recipe.nameKey)}`,
            kind: 'recipe' as const,
            costGold: 450,
            maxStock: 1,
            recipeId: recipe.id,
          },
        ]
      : []),
    ...(catalyst
      ? [
          {
            id: `${windowKey}_catalyst_${catalyst.id}`,
            label: `Caravan Catalyst: ${registry.strings.t(catalyst.nameKey)}`,
            kind: 'catalyst' as const,
            costGold: 180,
            maxStock: 5,
            itemId: catalyst.id,
          },
        ]
      : []),
    ...(trinket
      ? [
          {
            id: `${windowKey}_trinket_${trinket.id}`,
            label: `Wandering Trinket: ${registry.strings.t(trinket.nameKey)}`,
            kind: 'trinket' as const,
            costGold: 620,
            maxStock: 1,
            itemId: trinket.id,
          },
        ]
      : []),
  ];

  const purchases = state.account.caravanPurchasesByWindow?.[windowKey] ?? {};
  return {
    windowKey,
    present,
    regionId: region?.id ?? 'sunhaven_meadows',
    regionName: region ? registry.strings.t(region.nameKey) : 'Sunhaven Meadows',
    nextArrivalDay: present ? day : weekIdx * 7 + 8,
    departsDay: weekIdx * 7 + 4,
    offers: baseOffers.map((o) => ({
      ...o,
      remainingStock: Math.max(0, o.maxStock - (purchases[o.id] ?? 0)),
    })),
  };
}

export function buyCaravanOfferOnDraft(params: {
  state: SaveState;
  character: CharacterState;
  offerId: string;
  registry?: ContentRegistry;
  events: SimEvent[];
}): { ok: boolean; reason?: string } {
  const { state, character, offerId, events } = params;
  const registry = params.registry ?? contentRegistry;
  const status = getCaravanStatus(state, registry);
  if (!status.present) return { ok: false, reason: 'The caravan has departed.' };

  const offer = status.offers.find((o) => o.id === offerId);
  if (!offer) return { ok: false, reason: 'Offer not available this week.' };
  if (offer.remainingStock <= 0) return { ok: false, reason: 'Out of stock.' };

  const totalGold = character.carriedGold + state.account.currencies.gold;
  if (totalGold < offer.costGold) return { ok: false, reason: 'Insufficient gold.' };

  // Spend carried gold first, then shared bank gold
  const fromCarried = Math.min(character.carriedGold, offer.costGold);
  character.carriedGold -= fromCarried;
  const rem = offer.costGold - fromCarried;
  if (rem > 0) state.account.currencies.gold = Math.max(0, state.account.currencies.gold - rem);

  if (offer.kind === 'recipe' && offer.recipeId) {
    if (!state.account.discoveredRecipeIds.includes(offer.recipeId)) {
      state.account.discoveredRecipeIds.push(offer.recipeId);
    }
  } else if (offer.itemId) {
    routeItemWithSpillover({
      state,
      character,
      spec: {
        itemId: offer.itemId,
        tier: offer.kind === 'trinket' ? 'rare' : 'uncommon',
        quantity: 1,
      },
      source: 'generic',
      registry,
      events,
    });
  }

  const prevWindow = state.account.caravanPurchasesByWindow?.[status.windowKey] ?? {};
  state.account.caravanPurchasesByWindow = {
    [status.windowKey]: {
      ...prevWindow,
      [offer.id]: (prevWindow[offer.id] ?? 0) + 1,
    },
  };

  events.push({ type: 'INTENT_APPLIED', intentType: 'BUY_CARAVAN_ITEM' });
  return { ok: true };
}
