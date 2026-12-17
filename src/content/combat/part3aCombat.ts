import type {
  AbilityDef,
  ContentId,
  DamageType,
  Modifier,
  ResourceDef,
  ResourceId,
  StatusEffectDef,
} from '../../types/schema';

// 11 remaining canonical resources (completing all 14 with stamina, resolve, mana)
export const PART3A_RESOURCES: ResourceDef[] = [
  { id: 'rage', nameKey: 'resource.rage.name', maxBase: 100, regenPer10Ticks: 6, decayOutOfCombatPer10Ticks: 5, colorHex: '#DC2626' },
  { id: 'faith', nameKey: 'resource.faith.name', maxBase: 100, regenPer10Ticks: 7, decayOutOfCombatPer10Ticks: 0, colorHex: '#FACC15' },
  { id: 'chi', nameKey: 'resource.chi.name', maxBase: 100, regenPer10Ticks: 9, decayOutOfCombatPer10Ticks: 0, colorHex: '#2DD4BF' },
  { id: 'momentum', nameKey: 'resource.momentum.name', maxBase: 100, regenPer10Ticks: 8, decayOutOfCombatPer10Ticks: 5, colorHex: '#FB923C' },
  { id: 'focus', nameKey: 'resource.focus.name', maxBase: 100, regenPer10Ticks: 9, decayOutOfCombatPer10Ticks: 0, colorHex: '#38BDF8' },
  { id: 'pact', nameKey: 'resource.pact.name', maxBase: 100, regenPer10Ticks: 6, decayOutOfCombatPer10Ticks: 0, colorHex: '#A855F7' },
  { id: 'blood', nameKey: 'resource.blood.name', maxBase: 100, regenPer10Ticks: 6, decayOutOfCombatPer10Ticks: 4, colorHex: '#991B1B' },
  { id: 'spirit', nameKey: 'resource.spirit.name', maxBase: 100, regenPer10Ticks: 8, decayOutOfCombatPer10Ticks: 0, colorHex: '#34D399' },
  { id: 'bond', nameKey: 'resource.bond.name', maxBase: 100, regenPer10Ticks: 8, decayOutOfCombatPer10Ticks: 0, colorHex: '#A3E635' },
  { id: 'rhythm', nameKey: 'resource.rhythm.name', maxBase: 100, regenPer10Ticks: 9, decayOutOfCombatPer10Ticks: 4, colorHex: '#EC4899' },
  { id: 'charge', nameKey: 'resource.charge.name', maxBase: 100, regenPer10Ticks: 8, decayOutOfCombatPer10Ticks: 4, colorHex: '#F59E0B' },
];

// Compact builder for Part 3A racial & class status effects
function makeStatus(
  id: ContentId,
  imageKey: string,
  kind: StatusEffectDef['kind'],
  durationTicks: number,
  tickIntervalTicks: number,
  tickPower: number,
  modifiers: Modifier[],
  opts?: { damageType?: DamageType; maxStacks?: number; stackRule?: StatusEffectDef['stackRule'] }
): StatusEffectDef {
  return {
    id,
    nameKey: `status.${id.replace(/^st_/, '')}.name`,
    imageKey,
    kind,
    durationTicks,
    maxStacks: opts?.maxStacks ?? 1,
    stackRule: opts?.stackRule ?? 'refresh',
    tickIntervalTicks,
    damageType: opts?.damageType,
    tickPower,
    modifiers,
  };
}

export const PART3A_STATUS_EFFECTS: StatusEffectDef[] = [
  makeStatus('st_verdant_step', 'status_buff', 'buff', 70, 20, 0, [
    { stat: 'evasionPct', op: 'add', value: 18 },
    { stat: 'accuracyPct', op: 'add', value: 10 },
  ]),
  makeStatus('st_battle_fury', 'status_buff', 'buff', 70, 20, 0, [
    { stat: 'damagePct', op: 'add', value: 50 },
    { stat: 'armorPctPenalty', op: 'add', value: 30 },
  ]),
  makeStatus('st_lucky_dodge', 'status_shield', 'buff', 80, 20, 0, [
    { stat: 'guaranteedEvade', op: 'override', value: 1 },
  ]),
  makeStatus('st_feral_shift', 'status_buff', 'buff', 80, 20, 0, [
    { stat: 'feralShiftActive', op: 'override', value: 1 },
    { stat: 'attackIntervalAddTicks', op: 'add', value: -6 },
    { stat: 'damagePct', op: 'add', value: 22 },
  ]),
  makeStatus('st_vaelborn_pact', 'status_buff', 'buff', 120, 20, 0, [
    { stat: 'damagePct', op: 'add', value: 40 },
    { stat: 'critChancePct', op: 'add', value: 15 },
  ]),
  makeStatus('st_overclock', 'status_buff', 'buff', 60, 20, 0, [
    { stat: 'attackIntervalAddTicks', op: 'add', value: -6 },
    { stat: 'damagePct', op: 'add', value: 25 },
  ]),
  makeStatus('st_overclock_cooling', 'status_debuff', 'debuff', 50, 20, 0, [
    { stat: 'attackIntervalAddTicks', op: 'add', value: 6 },
    { stat: 'damagePct', op: 'add', value: -15 },
  ]),
  makeStatus('st_tidal_call', 'status_heal', 'hot', 60, 10, 9, [
    { stat: 'evasionPct', op: 'add', value: 8 },
  ], { damageType: 'ice' }),
  makeStatus('st_bulwark_aegis', 'status_shield', 'shield', 80, 20, 36, [
    { stat: 'armor', op: 'add', value: 16 },
    { stat: 'blockPct', op: 'add', value: 18 },
  ]),
  makeStatus('st_shadow_curse', 'status_debuff', 'dot', 70, 10, 7, [
    { stat: 'magicDamageTakenPct', op: 'add', value: 15 },
  ], { damageType: 'shadow', maxStacks: 3, stackRule: 'stack' }),
  makeStatus('st_holy_radiance', 'status_heal', 'hot', 60, 10, 11, [
    { stat: 'armor', op: 'add', value: 8 },
  ], { damageType: 'holy' }),
  makeStatus('st_hunter_mark', 'status_debuff', 'debuff', 80, 20, 0, [
    { stat: 'armor', op: 'add', value: -12 },
  ]),
  makeStatus('st_storm_surge', 'status_buff', 'buff', 70, 20, 0, [
    { stat: 'damagePct', op: 'add', value: 18 },
    { stat: 'critChancePct', op: 'add', value: 12 },
  ]),
  makeStatus('st_bardic_tempo', 'status_buff', 'buff', 80, 20, 0, [
    { stat: 'accuracyPct', op: 'add', value: 12 },
    { stat: 'damagePct', op: 'add', value: 14 },
  ]),
  makeStatus('st_summon_spirit', 'status_buff', 'buff', 100, 20, 0, [
    { stat: 'damagePct', op: 'add', value: 16 },
  ]),
];

// Compact ability builder
type AbTuple = [
  id: ContentId,
  unlockLv: number,
  cost: [ResourceId, number][],
  cooldownTicks: number,
  targeting: AbilityDef['targeting'],
  damageCoeff: number,
  damageType: DamageType | undefined,
  healCoeff: number | undefined,
  applies: Array<[ContentId, number, 'self' | 'enemy']> | undefined,
  summonId?: ContentId,
  imageKey?: string,
];

function buildAbility(t: AbTuple): AbilityDef {
  const [
    id,
    unlockClassLevel,
    cost,
    cooldownTicks,
    targeting,
    damageCoeff,
    damageType,
    healCoeff,
    applies,
    summonId,
    imageKey,
  ] = t;
  const slug = id.replace(/^ab_/, '');
  return {
    id,
    nameKey: `ability.${slug}.name`,
    descriptionKey: `ability.${slug}.desc`,
    imageKey: imageKey ?? id,
    unlockClassLevel,
    resourceCost: cost.map(([resourceId, amount]) => ({ resourceId, amount })),
    cooldownTicks,
    targeting,
    damageCoeff,
    damageType,
    healCoeff,
    appliesStatus: applies?.map(([statusId, chance, target]) => ({ statusId, chance, target })),
    summonId,
  };
}

// 8 Racial Signature Abilities
const RACIAL_ABILITY_TUPLES: readonly AbTuple[] = [
  ['ab_sylvani_verdant_step', 1, [], 90, 'self', 0, undefined, 0.12, [['st_verdant_step', 1, 'self']]],
  ['ab_gruum_battle_fury', 1, [], 100, 'self', 0, undefined, undefined, [['st_battle_fury', 1, 'self']]],
  ['ab_lumen_lucky_dodge', 1, [], 120, 'self', 0, undefined, undefined, [['st_lucky_dodge', 1, 'self']]],
  ['ab_lycanth_feral_shift', 1, [], 110, 'self', 0, undefined, undefined, [['st_feral_shift', 1, 'self']]],
  ['ab_drakoni_breath_weapon', 1, [], 120, 'single_enemy', 1.85, 'fire', undefined, [['st_burn', 0.85, 'enemy']]],
  ['ab_vaelborn_pact', 1, [], 160, 'self', 0, undefined, undefined, [['st_vaelborn_pact', 1, 'self']]],
  ['ab_ironbound_overclock', 1, [], 120, 'self', 0, undefined, undefined, [['st_overclock', 1, 'self']]],
  ['ab_pelagic_tidal_call', 1, [], 100, 'single_enemy', 1.25, 'ice', 0.12, [['st_chilled', 0.85, 'enemy'], ['st_tidal_call', 1, 'self']]],
];

// 18 Classes × 4 Core Abilities (72) + 36 Subclass Abilities = 108 Class Abilities
const CLASS_ABILITY_TUPLES: readonly AbTuple[] = [
  // Guardian (resolve/stamina)
  ['ab_guardian_aegis_slam', 1, [['stamina', 16]], 40, 'single_enemy', 1.25, 'physical', undefined, [['st_stunned', 0.45, 'enemy']]],
  ['ab_guardian_iron_wall', 1, [['resolve', 20]], 70, 'self', 0, undefined, undefined, [['st_bulwark_aegis', 1, 'self']]],
  ['ab_guardian_taunting_roar', 5, [['resolve', 18]], 60, 'single_enemy', 0.85, 'physical', undefined, [['st_hunter_mark', 1, 'enemy']]],
  ['ab_guardian_stalwart_vow', 10, [['resolve', 26], ['stamina', 12]], 90, 'self', 0, undefined, 0.24, [['st_regeneration', 1, 'self']]],
  ['ab_bastion_fortress', 20, [['resolve', 35]], 110, 'self', 0, undefined, 0.15, [['st_bulwark_aegis', 1, 'self'], ['st_stone_guard', 1, 'self']]],
  ['ab_crusader_judgement_bash', 20, [['resolve', 24], ['stamina', 16]], 90, 'single_enemy', 2.05, 'holy', 0.12, [['st_stunned', 0.65, 'enemy']]],

  // Berserker (rage/blood)
  ['ab_berserker_savage_hew', 1, [['rage', 18]], 30, 'single_enemy', 1.5, 'physical', undefined, [['st_bleed', 0.75, 'enemy']]],
  ['ab_berserker_blood_frenzy', 1, [['blood', 18]], 60, 'self', 0, undefined, undefined, [['st_battle_fervor', 1, 'self']]],
  ['ab_berserker_reckless_cleave', 5, [['rage', 28]], 50, 'single_enemy', 1.95, 'physical', undefined, [['st_bleed', 1, 'enemy']]],
  ['ab_berserker_crimson_roar', 10, [['blood', 24]], 80, 'single_enemy', 1.35, 'physical', 0.18, [['st_battle_fervor', 1, 'self']]],
  ['ab_bloodletter_exsanguinate', 20, [['blood', 32]], 90, 'single_enemy', 2.2, 'physical', 0.22, [['st_bleed', 1, 'enemy']]],
  ['ab_reaver_skullsplitter', 20, [['rage', 36]], 90, 'single_enemy', 2.45, 'physical', undefined, [['st_stunned', 0.5, 'enemy']]],

  // Paladin (faith/resolve)
  ['ab_paladin_smite', 1, [['faith', 18]], 40, 'single_enemy', 1.45, 'holy', undefined, [['st_hunter_mark', 0.6, 'enemy']]],
  ['ab_paladin_lay_of_light', 1, [['faith', 22]], 70, 'self', 0, undefined, 0.26, [['st_holy_radiance', 1, 'self']]],
  ['ab_paladin_shield_of_oaths', 5, [['resolve', 22]], 70, 'self', 0, undefined, undefined, [['st_bulwark_aegis', 1, 'self']]],
  ['ab_paladin_consecrate', 10, [['faith', 26], ['resolve', 14]], 80, 'single_enemy', 1.65, 'holy', 0.14, [['st_burn', 0.85, 'enemy']]],
  ['ab_templar_solar_lance', 20, [['faith', 34]], 90, 'single_enemy', 2.3, 'holy', undefined, [['st_burn', 1, 'enemy']]],
  ['ab_justiciar_sanctuary', 20, [['faith', 24], ['resolve', 24]], 100, 'self', 0, undefined, 0.3, [['st_bulwark_aegis', 1, 'self'], ['st_holy_radiance', 1, 'self']]],

  // Monk (chi/stamina)
  ['ab_monk_palm_strike', 1, [['chi', 15]], 30, 'single_enemy', 1.35, 'physical', undefined, [['st_stunned', 0.35, 'enemy']]],
  ['ab_monk_flurry_blows', 1, [['stamina', 18]], 40, 'single_enemy', 1.6, 'physical', undefined, undefined],
  ['ab_monk_inner_breath', 5, [['chi', 20]], 70, 'self', 0, undefined, 0.22, [['st_regeneration', 1, 'self']]],
  ['ab_monk_iron_stance', 10, [['chi', 22], ['stamina', 14]], 80, 'self', 0, undefined, undefined, [['st_stone_guard', 1, 'self']]],
  ['ab_way_of_the_fist_dragon_palm', 20, [['chi', 32]], 80, 'single_enemy', 2.35, 'physical', undefined, [['st_stunned', 0.6, 'enemy']]],
  ['ab_way_of_the_mountain_stillness', 20, [['chi', 24], ['stamina', 18]], 100, 'self', 0, undefined, 0.25, [['st_stone_guard', 1, 'self'], ['st_bulwark_aegis', 1, 'self']]],

  // Duelist (momentum/stamina)
  ['ab_duelist_riposte', 1, [['momentum', 16]], 30, 'single_enemy', 1.4, 'physical', undefined, [['st_bleed', 0.6, 'enemy']]],
  ['ab_duelist_feint_lunge', 1, [['stamina', 16]], 40, 'single_enemy', 1.45, 'physical', undefined, [['st_hunter_mark', 0.8, 'enemy']]],
  ['ab_duelist_en_garde', 5, [['momentum', 20]], 60, 'self', 0, undefined, undefined, [['st_verdant_step', 1, 'self']]],
  ['ab_duelist_crimson_flourish', 10, [['momentum', 26], ['stamina', 12]], 70, 'single_enemy', 1.9, 'physical', undefined, [['st_bleed', 1, 'enemy']]],
  ['ab_swashbuckler_gambit', 20, [['momentum', 30]], 80, 'single_enemy', 2.15, 'physical', undefined, [['st_verdant_step', 1, 'self']]],
  ['ab_swordmaster_blade_dance', 20, [['momentum', 26], ['stamina', 20]], 90, 'single_enemy', 2.4, 'physical', undefined, [['st_bleed', 1, 'enemy']]],

  // Ranger (focus/bond)
  ['ab_ranger_aimed_shot', 1, [['focus', 18]], 40, 'single_enemy', 1.5, 'physical', undefined, [['st_hunter_mark', 0.85, 'enemy']]],
  ['ab_ranger_briar_snare', 1, [['focus', 16]], 50, 'single_enemy', 1.15, 'poison', undefined, [['st_chilled', 0.85, 'enemy'], ['st_slag_poison', 0.7, 'enemy']]],
  ['ab_ranger_hawk_strike', 5, [['bond', 22]], 60, 'single_enemy', 1.6, 'physical', undefined, [['st_bleed', 0.7, 'enemy']], 'summon_ranger_hawk'],
  ['ab_ranger_wild_stride', 10, [['bond', 20]], 70, 'self', 0, undefined, 0.16, [['st_verdant_step', 1, 'self']]],
  ['ab_sharpshooter_heartseeker', 20, [['focus', 34]], 90, 'single_enemy', 2.45, 'physical', undefined, [['st_hunter_mark', 1, 'enemy']]],
  ['ab_windrunner_gale_volley', 20, [['focus', 22], ['bond', 18]], 80, 'single_enemy', 2.1, 'physical', undefined, [['st_verdant_step', 1, 'self']]],

  // Marksman (focus/charge)
  ['ab_marksman_heavy_bolt', 1, [['focus', 18]], 40, 'single_enemy', 1.55, 'physical', undefined, [['st_hunter_mark', 0.75, 'enemy']]],
  ['ab_marksman_blast_quarrel', 1, [['charge', 20]], 50, 'single_enemy', 1.65, 'fire', undefined, [['st_burn', 0.85, 'enemy']]],
  ['ab_marksman_lock_on', 5, [['focus', 20]], 60, 'self', 0, undefined, undefined, [['st_storm_surge', 1, 'self']]],
  ['ab_marksman_shrapnel_mine', 10, [['charge', 28]], 70, 'single_enemy', 1.9, 'fire', undefined, [['st_bleed', 0.8, 'enemy'], ['st_burn', 0.8, 'enemy']]],
  ['ab_siege_marksman_ballista_shot', 20, [['focus', 24], ['charge', 24]], 100, 'single_enemy', 2.55, 'physical', undefined, [['st_stunned', 0.55, 'enemy']]],
  ['ab_skirmisher_flash_salvo', 20, [['charge', 30]], 80, 'single_enemy', 2.15, 'fire', undefined, [['st_verdant_step', 1, 'self']]],

  // Lancer (momentum/stamina)
  ['ab_lancer_piercing_thrust', 1, [['stamina', 16]], 30, 'single_enemy', 1.45, 'physical', undefined, [['st_hunter_mark', 0.7, 'enemy']]],
  ['ab_lancer_javelin_toss', 1, [['momentum', 18]], 40, 'single_enemy', 1.5, 'physical', undefined, [['st_bleed', 0.65, 'enemy']]],
  ['ab_lancer_phalanx_brace', 5, [['stamina', 20]], 70, 'self', 0, undefined, undefined, [['st_bulwark_aegis', 1, 'self']]],
  ['ab_lancer_skyward_dive', 10, [['momentum', 28]], 70, 'single_enemy', 1.95, 'physical', undefined, [['st_stunned', 0.5, 'enemy']]],
  ['ab_dragoon_meteor_lance', 20, [['momentum', 34]], 90, 'single_enemy', 2.45, 'fire', undefined, [['st_burn', 0.85, 'enemy']]],
  ['ab_sentinel_halberd_ward', 20, [['stamina', 24], ['momentum', 18]], 90, 'single_enemy', 1.85, 'physical', 0.14, [['st_bulwark_aegis', 1, 'self']]],

  // Warlock (pact/blood)
  ['ab_warlock_eldritch_hex', 1, [['pact', 18]], 30, 'single_enemy', 1.45, 'shadow', undefined, [['st_shadow_curse', 0.9, 'enemy']]],
  ['ab_warlock_siphon_life', 1, [['blood', 18]], 50, 'single_enemy', 1.25, 'shadow', 0.2, [['st_shadow_curse', 0.6, 'enemy']]],
  ['ab_warlock_imp_familiar', 5, [['pact', 24]], 70, 'single_enemy', 1.5, 'fire', undefined, [['st_burn', 0.85, 'enemy'], ['st_summon_spirit', 1, 'self']], 'summon_warlock_imp'],
  ['ab_warlock_rift_torment', 10, [['pact', 24], ['blood', 14]], 70, 'single_enemy', 1.95, 'shadow', undefined, [['st_arcane_vulnerability', 1, 'enemy']]],
  ['ab_demonologist_abyssal_fiend', 20, [['pact', 34]], 100, 'single_enemy', 2.3, 'fire', undefined, [['st_burn', 1, 'enemy'], ['st_summon_spirit', 1, 'self']], 'summon_abyssal_fiend'],
  ['ab_hexblade_cursed_edge', 20, [['pact', 22], ['blood', 20]], 80, 'single_enemy', 2.25, 'shadow', 0.15, [['st_shadow_curse', 1, 'enemy']]],

  // Necromancer (mana/spirit)
  ['ab_necro_grave_bolt', 1, [['mana', 18]], 30, 'single_enemy', 1.4, 'shadow', undefined, [['st_shadow_curse', 0.75, 'enemy']]],
  ['ab_necro_raise_skeleton', 1, [['spirit', 22]], 60, 'single_enemy', 1.45, 'shadow', undefined, [['st_summon_spirit', 1, 'self']], 'summon_necro_skeleton'],
  ['ab_necro_bone_armor', 5, [['mana', 20]], 70, 'self', 0, undefined, undefined, [['st_frost_barrier', 1, 'self']]],
  ['ab_necro_soul_harvest', 10, [['spirit', 26]], 70, 'single_enemy', 1.75, 'shadow', 0.2, [['st_shadow_curse', 1, 'enemy']]],
  ['ab_bone_lord_skeletal_legion', 20, [['spirit', 34]], 100, 'single_enemy', 2.35, 'shadow', undefined, [['st_summon_spirit', 1, 'self'], ['st_frost_barrier', 1, 'self']], 'summon_skeletal_legion'],
  ['ab_reaper_death_scythe', 20, [['mana', 24], ['spirit', 22]], 90, 'single_enemy', 2.4, 'shadow', 0.18, [['st_bleed', 1, 'enemy']]],

  // Cleric (faith/mana)
  ['ab_cleric_radiant_bolt', 1, [['faith', 16]], 30, 'single_enemy', 1.35, 'holy', undefined, [['st_arcane_vulnerability', 0.65, 'enemy']]],
  ['ab_cleric_mending_prayer', 1, [['mana', 20]], 60, 'self', 0, undefined, 0.28, [['st_holy_radiance', 1, 'self']]],
  ['ab_cleric_ward_of_dawn', 5, [['faith', 22]], 70, 'self', 0, undefined, 0.1, [['st_frost_barrier', 1, 'self']]],
  ['ab_cleric_purifying_flame', 10, [['faith', 24], ['mana', 16]], 70, 'single_enemy', 1.8, 'holy', 0.14, [['st_burn', 0.85, 'enemy']]],
  ['ab_priest_divine_chorus', 20, [['faith', 26], ['mana', 22]], 100, 'self', 0, undefined, 0.38, [['st_holy_radiance', 1, 'self'], ['st_frost_barrier', 1, 'self']]],
  ['ab_warpriest_dawnbreaker', 20, [['faith', 32]], 90, 'single_enemy', 2.25, 'holy', 0.16, [['st_stunned', 0.55, 'enemy']]],

  // Druid (spirit/mana)
  ['ab_druid_thorn_lash', 1, [['mana', 16]], 30, 'single_enemy', 1.35, 'poison', undefined, [['st_slag_poison', 0.85, 'enemy']]],
  ['ab_druid_grove_mend', 1, [['spirit', 20]], 60, 'self', 0, undefined, 0.25, [['st_regeneration', 1, 'self']]],
  ['ab_druid_treant_call', 5, [['spirit', 24]], 70, 'single_enemy', 1.5, 'physical', undefined, [['st_summon_spirit', 1, 'self']], 'summon_druid_treant'],
  ['ab_druid_wild_aspect', 10, [['spirit', 22], ['mana', 16]], 80, 'self', 0, undefined, 0.12, [['st_storm_surge', 1, 'self'], ['st_stone_guard', 1, 'self']]],
  ['ab_shapeshifter_dire_maul', 20, [['spirit', 32]], 80, 'single_enemy', 2.35, 'physical', 0.14, [['st_bleed', 1, 'enemy']]],
  ['ab_grove_warden_worldtree_bloom', 20, [['spirit', 24], ['mana', 24]], 100, 'self', 0, undefined, 0.35, [['st_regeneration', 1, 'self'], ['st_summon_spirit', 1, 'self']], 'summon_elder_treant'],

  // Shaman (spirit/charge)
  ['ab_shaman_lightning_jolt', 1, [['charge', 18]], 30, 'single_enemy', 1.45, 'lightning', undefined, [['st_arcane_vulnerability', 0.7, 'enemy']]],
  ['ab_shaman_earth_totem', 1, [['spirit', 20]], 60, 'single_enemy', 1.25, 'physical', 0.12, [['st_summon_spirit', 1, 'self']], 'summon_earth_totem'],
  ['ab_shaman_frost_shock', 5, [['charge', 20]], 50, 'single_enemy', 1.55, 'ice', undefined, [['st_chilled', 0.9, 'enemy']]],
  ['ab_shaman_ancestral_storm', 10, [['spirit', 22], ['charge', 20]], 80, 'single_enemy', 1.9, 'lightning', 0.14, [['st_storm_surge', 1, 'self']]],
  ['ab_stormcaller_tempest', 20, [['charge', 34]], 90, 'single_enemy', 2.45, 'lightning', undefined, [['st_storm_surge', 1, 'self'], ['st_stunned', 0.45, 'enemy']]],
  ['ab_ancestral_spirit_ward', 20, [['spirit', 32]], 90, 'single_enemy', 1.75, 'lightning', 0.25, [['st_holy_radiance', 1, 'self'], ['st_summon_spirit', 1, 'self']], 'summon_ancestral_totem'],

  // Spellblade (mana/charge)
  ['ab_spellblade_rune_slash', 1, [['mana', 16]], 30, 'single_enemy', 1.45, 'arcane', undefined, [['st_arcane_vulnerability', 0.75, 'enemy']]],
  ['ab_spellblade_aether_guard', 1, [['charge', 18]], 60, 'self', 0, undefined, undefined, [['st_frost_barrier', 1, 'self']]],
  ['ab_spellblade_blink_strike', 5, [['charge', 22]], 50, 'single_enemy', 1.75, 'lightning', undefined, [['st_verdant_step', 1, 'self']]],
  ['ab_spellblade_overload_edge', 10, [['mana', 22], ['charge', 18]], 70, 'single_enemy', 2.0, 'arcane', undefined, [['st_storm_surge', 1, 'self']]],
  ['ab_runeblade_aether_cleave', 20, [['mana', 26], ['charge', 22]], 90, 'single_enemy', 2.45, 'arcane', undefined, [['st_arcane_vulnerability', 1, 'enemy']]],
  ['ab_spellbreaker_null_ward', 20, [['charge', 30]], 90, 'single_enemy', 1.95, 'arcane', 0.15, [['st_frost_barrier', 1, 'self'], ['st_stunned', 0.55, 'enemy']]],

  // Beastmaster (bond/stamina)
  ['ab_beastmaster_pack_strike', 1, [['bond', 18]], 30, 'single_enemy', 1.45, 'physical', undefined, [['st_bleed', 0.7, 'enemy'], ['st_summon_spirit', 1, 'self']], 'summon_timber_wolf'],
  ['ab_beastmaster_lash_command', 1, [['stamina', 16]], 40, 'single_enemy', 1.35, 'physical', undefined, [['st_hunter_mark', 0.85, 'enemy']]],
  ['ab_beastmaster_mend_companion', 5, [['bond', 20]], 60, 'self', 0, undefined, 0.22, [['st_regeneration', 1, 'self']]],
  ['ab_beastmaster_stampede', 10, [['bond', 26], ['stamina', 14]], 80, 'single_enemy', 1.95, 'physical', undefined, [['st_stunned', 0.5, 'enemy'], ['st_summon_spirit', 1, 'self']], 'summon_stampede_pack'],
  ['ab_pack_leader_howl', 20, [['bond', 32]], 90, 'single_enemy', 2.15, 'physical', 0.14, [['st_battle_fervor', 1, 'self'], ['st_summon_spirit', 1, 'self']], 'summon_dire_wolf_pack'],
  ['ab_alpha_apex_pounce', 20, [['bond', 22], ['stamina', 22]], 90, 'single_enemy', 2.45, 'physical', undefined, [['st_bleed', 1, 'enemy']], 'summon_alpha_stalker'],

  // Bard (rhythm/focus)
  ['ab_bard_discordant_chord', 1, [['rhythm', 16]], 30, 'single_enemy', 1.35, 'arcane', undefined, [['st_arcane_vulnerability', 0.8, 'enemy']]],
  ['ab_bard_ballad_of_valor', 1, [['rhythm', 20]], 60, 'self', 0, undefined, 0.15, [['st_bardic_tempo', 1, 'self']]],
  ['ab_bard_soothing_lullaby', 5, [['focus', 20]], 60, 'single_enemy', 0.95, 'arcane', 0.2, [['st_chilled', 0.9, 'enemy']]],
  ['ab_bard_crescendo', 10, [['rhythm', 24], ['focus', 16]], 70, 'single_enemy', 1.85, 'arcane', undefined, [['st_bardic_tempo', 1, 'self']]],
  ['ab_lorekeeper_saga_of_kings', 20, [['rhythm', 24], ['focus', 24]], 100, 'self', 0, undefined, 0.28, [['st_bardic_tempo', 1, 'self'], ['st_holy_radiance', 1, 'self']]],
  ['ab_virtuoso_sonic_finale', 20, [['rhythm', 34]], 90, 'single_enemy', 2.35, 'arcane', undefined, [['st_stunned', 0.6, 'enemy']]],

  // Artificer (charge/focus)
  ['ab_artificer_arc_bolt', 1, [['charge', 16]], 30, 'single_enemy', 1.4, 'lightning', undefined, [['st_hunter_mark', 0.7, 'enemy']]],
  ['ab_artificer_clockwork_turret', 1, [['charge', 22]], 60, 'single_enemy', 1.5, 'physical', undefined, [['st_summon_spirit', 1, 'self']], 'summon_clockwork_turret'],
  ['ab_artificer_aether_tonic', 5, [['focus', 20]], 70, 'self', 0, undefined, 0.24, [['st_frost_barrier', 1, 'self']]],
  ['ab_artificer_volatile_flask', 10, [['charge', 22], ['focus', 18]], 70, 'single_enemy', 1.9, 'fire', undefined, [['st_burn', 0.9, 'enemy'], ['st_slag_poison', 0.8, 'enemy']]],
  ['ab_engineer_automaton_cannon', 20, [['charge', 34]], 90, 'single_enemy', 2.4, 'lightning', undefined, [['st_summon_spirit', 1, 'self'], ['st_stunned', 0.45, 'enemy']], 'summon_siege_automaton'],
  ['ab_alchemist_grand_elixir', 20, [['focus', 26], ['charge', 20]], 90, 'single_enemy', 2.05, 'poison', 0.24, [['st_slag_poison', 1, 'enemy'], ['st_regeneration', 1, 'self']]],

  // Assassin (momentum/focus)
  ['ab_assassin_shadow_stab', 1, [['momentum', 16]], 30, 'single_enemy', 1.5, 'physical', undefined, [['st_bleed', 0.75, 'enemy']]],
  ['ab_assassin_venom_coat', 1, [['focus', 18]], 50, 'single_enemy', 1.3, 'poison', undefined, [['st_slag_poison', 1, 'enemy']]],
  ['ab_assassin_smoke_vanish', 5, [['focus', 20]], 60, 'self', 0, undefined, undefined, [['st_verdant_step', 1, 'self']]],
  ['ab_assassin_eviscerate', 10, [['momentum', 26], ['focus', 14]], 70, 'single_enemy', 2.05, 'physical', undefined, [['st_bleed', 1, 'enemy']]],
  ['ab_nightblade_umbral_ambush', 20, [['momentum', 26], ['focus', 22]], 90, 'single_enemy', 2.5, 'shadow', undefined, [['st_shadow_curse', 1, 'enemy']]],
  ['ab_bounty_hunter_marked_kill', 20, [['focus', 32]], 80, 'single_enemy', 2.4, 'physical', undefined, [['st_hunter_mark', 1, 'enemy'], ['st_bleed', 1, 'enemy']]],
];

export const PART3A_ABILITIES: AbilityDef[] = [
  ...RACIAL_ABILITY_TUPLES.map(buildAbility),
  ...CLASS_ABILITY_TUPLES.map(buildAbility),
];
