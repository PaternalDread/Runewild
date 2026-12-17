import type { LoreEntryDef } from '../../types/schema';
import { PART4A_LORE_ENTRIES } from './part4aLore';

export const LORE_ENTRIES: LoreEntryDef[] = [
  {
    id: 'lore_kaeldrin_anchor',
    titleKey: 'lore.kaeldrin_anchor.title',
    taglineKey: 'lore.kaeldrin_anchor.tagline',
    category: 'region',
    bodyKey: 'lore.kaeldrin_anchor.body',
    authorNoteKey: 'lore.kaeldrin_anchor.note',
    relatedIds: ['lore_region_valerion_crownlands', 'lore_the_sundering'],
    unlockConditions: [],
  },
  {
    id: 'lore_the_runewild',
    titleKey: 'lore.the_runewild.title',
    taglineKey: 'lore.the_runewild.tagline',
    category: 'cosmology',
    bodyKey: 'lore.the_runewild.body',
    authorNoteKey: 'lore.the_runewild.note',
    relatedIds: ['lore_the_sundering', 'lore_region_umbra_reach'],
    unlockConditions: [],
  },
  ...PART4A_LORE_ENTRIES,
];
