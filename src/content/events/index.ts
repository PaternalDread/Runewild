import type { WorldEventDef } from '../../types/schema';

/**
 * Seasonal & Holiday World Events (Part 3B):
 * - device_holiday: real-world calendar date triggers (offline single-player friendly, unpoliced clock)
 * - in_world_calendar: Aurelian 12x30 calendar triggers derived from world.inWorldDay
 * - quest_flag: world/story milestone triggers
 */
export const WORLD_EVENTS: WorldEventDef[] = [
  {
    id: 'evt_winter_solstice',
    nameKey: 'event.winter_solstice.name',
    trigger: { kind: 'device_holiday', month: 12, dayRange: [15, 31] },
    globalModifiers: [
      { stat: 'allXpPct', op: 'add', value: 15 },
      { stat: 'yieldPct', op: 'add', value: 10 },
    ],
    exclusiveEnemyIds: [],
    exclusiveRecipeIds: [],
  },
  {
    id: 'evt_spring_bloom',
    nameKey: 'event.spring_bloom.name',
    trigger: { kind: 'device_holiday', month: 4, dayRange: [1, 20] },
    globalModifiers: [
      { stat: 'yieldPct', op: 'add', value: 15 },
      { stat: 'craftingQs', op: 'add', value: 0.1 },
    ],
    exclusiveEnemyIds: [],
    exclusiveRecipeIds: [],
  },
  {
    id: 'evt_harvest_moon',
    nameKey: 'event.harvest_moon.name',
    trigger: { kind: 'device_holiday', month: 10, dayRange: [15, 31] },
    globalModifiers: [
      { stat: 'currencyPct', op: 'add', value: 20 },
      { stat: 'allXpPct', op: 'add', value: 10 },
    ],
    exclusiveEnemyIds: [],
    exclusiveRecipeIds: [],
  },
  {
    id: 'evt_aurelian_foundry_week',
    nameKey: 'event.aurelian_foundry_week.name',
    trigger: { kind: 'in_world_calendar', month: 1, dayRange: [1, 10] },
    globalModifiers: [
      { stat: 'craftingQs', op: 'add', value: 0.1 },
      { stat: 'yieldPct', op: 'add', value: 8 },
    ],
    exclusiveEnemyIds: [],
    exclusiveRecipeIds: [],
  },
  {
    id: 'evt_ley_convergence',
    nameKey: 'event.ley_convergence.name',
    trigger: { kind: 'in_world_calendar', month: 6, dayRange: [10, 25] },
    globalModifiers: [
      { stat: 'currencyPct', op: 'add', value: 25 },
      { stat: 'allXpPct', op: 'add', value: 12 },
    ],
    exclusiveEnemyIds: [],
    exclusiveRecipeIds: [],
  },
  {
    id: 'evt_smeltery_reclaimed_festival',
    nameKey: 'event.smeltery_reclaimed_festival.name',
    trigger: { kind: 'quest_flag', flag: 'sunken_smeltery_cleared' },
    globalModifiers: [
      { stat: 'allXpPct', op: 'add', value: 10 },
      { stat: 'currencyPct', op: 'add', value: 10 },
    ],
    exclusiveEnemyIds: [],
    exclusiveRecipeIds: [],
  },
];
