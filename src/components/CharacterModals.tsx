import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Lock,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { contentRegistry } from '../registry/contentRegistry';
import {
  STARTER_CLASS_IDS,
  formatClassUnlockRequirement,
  getRaceClassSynergy,
  getStarterKitForClass,
} from '../sim/raceClass';
import type {
  CharacterState,
  ClassDef,
  ContentId,
  GameIntent,
  RaceDef,
  RacialChoiceState,
} from '../types/schema';

interface CharacterCreationModalProps {
  isOpen: boolean;
  mode: 'first_run' | 'create';
  unlockedClassIds?: ContentId[];
  onClose?: () => void;
  sendIntent: (intent: GameIntent) => void;
}

const CLASS_CATEGORY_FILTERS: Array<{ id: 'all' | ClassDef['category']; label: string }> = [
  { id: 'all', label: 'All (20)' },
  { id: 'melee', label: 'Melee' },
  { id: 'ranged', label: 'Ranged' },
  { id: 'magic', label: 'Magic' },
  { id: 'support', label: 'Support' },
];

function summarizeRaceCard(race: RaceDef): string {
  const attrs = Object.entries(race.attributeMods)
    .filter(([, v]) => v !== 0)
    .slice(0, 3)
    .map(([k, v]) => `${v > 0 ? '+' : ''}${v} ${k.slice(0, 3).toUpperCase()}`);
  const firstBonus = race.skillBonuses[0];
  if (firstBonus) {
    const label = firstBonus.skillId === '*' ? 'All XP' : `${firstBonus.skillId} XP`;
    attrs.push(`+${firstBonus.xpPct}% ${label}`);
  }
  return attrs.join(' · ');
}

export function CharacterCreationModal({
  isOpen,
  mode,
  unlockedClassIds,
  onClose,
  sendIntent,
}: CharacterCreationModalProps) {
  const races = contentRegistry.races.all();
  const classes = contentRegistry.classes.all();
  const unlockedSet = new Set<ContentId>(unlockedClassIds ?? STARTER_CLASS_IDS);

  const [name, setName] = useState(mode === 'first_run' ? 'Aelindor' : '');
  const [selectedRaceId, setSelectedRaceId] = useState<ContentId>(races[0]?.id ?? 'valeri');
  const [selectedClassId, setSelectedClassId] = useState<ContentId>(classes[0]?.id ?? 'warrior');
  const [classCategory, setClassCategory] = useState<'all' | ClassDef['category']>('all');
  const [racialChoice, setRacialChoice] = useState<RacialChoiceState>({
    drakoniElement: 'fire',
    vaelbornResist: 'fire',
    ironboundCore: 'plating',
  });

  if (!isOpen) return null;

  const selectedRace = races.find((r) => r.id === selectedRaceId) ?? races[0];
  const selectedClass = classes.find((c) => c.id === selectedClassId) ?? classes[0];
  const visibleClasses =
    classCategory === 'all'
      ? classes
      : classes.filter((c) => c.category === classCategory);
  const starterKit = getStarterKitForClass(selectedClassId);
  const sigAbility = selectedRace
    ? contentRegistry.abilities.get(selectedRace.signatureAbilityId)
    : undefined;
  const activeSynergy =
    selectedRace && selectedClass
      ? getRaceClassSynergy(selectedRace.id, selectedClass.id)
      : undefined;
  const isSelectedClassUnlocked = selectedClass ? unlockedSet.has(selectedClass.id) : false;

  const trimmedName = name.trim();
  const canConfirm =
    trimmedName.length > 0 && !!selectedRace && !!selectedClass && isSelectedClassUnlocked;

  const buildChoicePayload = (): RacialChoiceState | undefined => {
    if (selectedRace?.id === 'drakoni') {
      return { drakoniElement: racialChoice.drakoniElement ?? 'fire' };
    }
    if (selectedRace?.id === 'vaelborn') {
      return { vaelbornResist: racialChoice.vaelbornResist ?? 'fire' };
    }
    if (selectedRace?.id === 'ironbound') {
      return { ironboundCore: racialChoice.ironboundCore ?? 'plating' };
    }
    return undefined;
  };

  const handleConfirm = () => {
    if (!canConfirm) return;
    const choicePayload = buildChoicePayload();
    if (mode === 'first_run') {
      sendIntent({
        type: 'COMPLETE_FIRST_RUN_CREATION',
        name: trimmedName,
        raceId: selectedRace.id,
        classId: selectedClass.id,
        racialChoice: choicePayload,
      });
    } else {
      sendIntent({
        type: 'CREATE_CHARACTER',
        name: trimmedName,
        raceId: selectedRace.id,
        classId: selectedClass.id,
        grantStarterKit: true,
        racialChoice: choicePayload,
      });
      setName('');
      onClose?.();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="char-creation-title"
    >
      <div className="w-full max-w-5xl rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden my-auto">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {mode === 'first_run' ? (
              <Shield className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            ) : (
              <UserPlus className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            )}
            <div>
              <h2 id="char-creation-title" className="font-display text-lg font-bold">
                {mode === 'first_run' ? 'Forge Your First Adventurer' : 'Create New Character'}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {mode === 'first_run'
                  ? 'Choose from 10 lineages and 6 starter callings (14 more unlock via progression or gold).'
                  : 'Any race can pair with any unlocked class. Every pairing grants a unique Race×Class Synergy.'}
              </p>
            </div>
          </div>

          {mode === 'create' && onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close character creation"
              className="min-h-[36px] min-w-[36px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center hover:border-[var(--accent-gold)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-5 max-h-[82vh] overflow-y-auto">
          {/* Left Form */}
          <div className="lg:col-span-7 space-y-4">
            {/* Name */}
            <div className="space-y-1.5">
              <label
                htmlFor="char-create-name"
                className="block text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]"
              >
                Adventurer Name
              </label>
              <input
                id="char-create-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={mode === 'first_run' ? 'Aelindor' : 'e.g., Thorek Ironvein'}
                maxLength={24}
                className="w-full min-h-[42px] px-3.5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] text-sm focus:outline-none focus:border-[var(--accent-gold)]"
              />
            </div>

            {/* Race Selector (10 Races) */}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Lineage (10 Races)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[220px] overflow-y-auto pr-1">
                {races.map((race) => {
                  const selected = race.id === selectedRaceId;
                  return (
                    <button
                      key={race.id}
                      type="button"
                      onClick={() => setSelectedRaceId(race.id)}
                      className={`text-left rounded-xl border p-2.5 transition-colors ${
                        selected
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <AssetCrest
                          imageKey={race.imageKey}
                          alt={contentRegistry.strings.t(race.nameKey)}
                          sizeClass="w-9 h-9"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-sm font-bold truncate">
                              {contentRegistry.strings.t(race.nameKey)}
                            </span>
                            {selected && <Check className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate">
                            {summarizeRaceCard(race)}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Lineage-specific choice for Drakoni, Vaelborn, Ironbound */}
              {selectedRace?.id === 'drakoni' && (
                <div className="rounded-xl border border-[var(--accent-gold)]/35 bg-[var(--bg-elevated)] p-3 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                    Drakoni Elemental Bloodline (+25% Resist &amp; Breath Element)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['fire', 'ice', 'lightning'] as const).map((el) => (
                      <button
                        key={el}
                        type="button"
                        onClick={() =>
                          setRacialChoice((prev) => ({ ...prev, drakoniElement: el }))
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold capitalize ${
                          (racialChoice.drakoniElement ?? 'fire') === el
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {el}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedRace?.id === 'vaelborn' && (
                <div className="rounded-xl border border-[var(--accent-gold)]/35 bg-[var(--bg-elevated)] p-3 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                    Vaelborn Planar Ward (+20% Resistance)
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(['fire', 'shadow'] as const).map((el) => (
                      <button
                        key={el}
                        type="button"
                        onClick={() =>
                          setRacialChoice((prev) => ({ ...prev, vaelbornResist: el }))
                        }
                        className={`px-3 py-1.5 rounded-lg border text-xs font-semibold capitalize ${
                          (racialChoice.vaelbornResist ?? 'fire') === el
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {el}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {selectedRace?.id === 'ironbound' && (
                <div className="rounded-xl border border-[var(--accent-gold)]/35 bg-[var(--bg-elevated)] p-3 space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--accent-gold)]">
                    Ironbound Modular Frame Attunement
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(
                      [
                        { id: 'plating', label: 'Heavy Plating (+10 Armor, +20 HP)' },
                        { id: 'servo', label: 'Servo Joint (+8% Evasion, +6% Crit)' },
                        { id: 'arcane_core', label: 'Arcane Core (+10 Magic, +8% CDR)' },
                      ] as const
                    ).map((core) => (
                      <button
                        key={core.id}
                        type="button"
                        onClick={() =>
                          setRacialChoice((prev) => ({ ...prev, ironboundCore: core.id }))
                        }
                        className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold ${
                          (racialChoice.ironboundCore ?? 'plating') === core.id
                            ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                            : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {core.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Class Selector (20 Classes with Category Filter) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  Calling (Class)
                </span>
                <div className="flex flex-wrap gap-1">
                  {CLASS_CATEGORY_FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setClassCategory(f.id)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                        classCategory === f.id
                          ? 'bg-[var(--accent-gold)] text-[var(--accent-gold-fg)]'
                          : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] border border-[var(--border-hairline)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[240px] overflow-y-auto pr-1">
                {visibleClasses.map((cls) => {
                  const selected = cls.id === selectedClassId;
                  const unlocked = unlockedSet.has(cls.id);
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => setSelectedClassId(cls.id)}
                      className={`text-left rounded-xl border p-2.5 transition-colors ${
                        selected
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/50'
                      } ${!unlocked ? 'opacity-75' : ''}`}
                    >
                      <div className="flex items-center gap-2.5">
                        <AssetCrest
                          imageKey={cls.imageKey}
                          alt={contentRegistry.strings.t(cls.nameKey)}
                          sizeClass="w-9 h-9"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-sm font-bold truncate">
                              {contentRegistry.strings.t(cls.nameKey)}
                            </span>
                            {unlocked ? (
                              selected && <Check className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />
                            ) : (
                              <Lock className="h-3.5 w-3.5 text-amber-400 shrink-0" />
                            )}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] capitalize truncate">
                            {cls.category} · {cls.resources.join(' + ')}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right Live Preview */}
          <div className="lg:col-span-5 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] p-4 space-y-3.5">
            <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-2.5">
              <div>
                <div className="text-[11px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Character Preview
                </div>
                <div className="font-display text-base font-bold">
                  {trimmedName || 'Unnamed'}{' '}
                  <span className="text-[var(--accent-gold)]">
                    · {selectedRace ? contentRegistry.strings.t(selectedRace.nameKey) : ''}{' '}
                    {selectedClass ? contentRegistry.strings.t(selectedClass.nameKey) : ''}
                  </span>
                </div>
              </div>
              <Swords className="h-5 w-5 text-[var(--accent-gold)] shrink-0" />
            </div>

            {activeSynergy && (
              <div className="rounded-lg border border-[var(--accent-gold)]/40 bg-[var(--accent-gold)]/10 p-2.5 text-xs space-y-1">
                <div className="font-bold text-[var(--accent-gold)]">
                  Synergy: {activeSynergy.title}
                </div>
                <div className="text-[11px] text-[var(--text-secondary)]">
                  {activeSynergy.summary}
                </div>
              </div>
            )}

            {selectedClass && !isSelectedClassUnlocked && (
              <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-xs text-amber-200 space-y-1">
                <div className="font-bold flex items-center gap-1.5">
                  <Lock className="h-3.5 w-3.5 shrink-0" />
                  Advanced Class Locked
                </div>
                <div className="text-[11px]">
                  Unlock in-game via {formatClassUnlockRequirement(selectedClass)}, then create a
                  new hero or respec into it. Select one of your unlocked classes to begin now.
                </div>
              </div>
            )}

            {selectedRace && (
              <div className="space-y-1.5 text-xs">
                <p className="text-[var(--text-secondary)] leading-relaxed">
                  {contentRegistry.strings.t(selectedRace.loreKey)}
                </p>
                <div className="font-semibold text-[var(--text-primary)] pt-1">
                  Racial Attributes &amp; Passives
                </div>
                <div className="flex flex-wrap gap-1.5 font-mono-num text-[11px]">
                  {Object.entries(selectedRace.attributeMods).map(([stat, val]) => (
                    <span
                      key={stat}
                      className="px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)]"
                    >
                      {val > 0 ? `+${val}` : val} {stat}
                    </span>
                  ))}
                  {selectedRace.skillBonuses.slice(0, 4).map((sb, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                    >
                      +{sb.xpPct}% {sb.skillId === '*' ? 'All Skills' : sb.skillId} XP
                      {sb.qsBonus ? ` · +${sb.qsBonus.toFixed(2)} QS` : ''}
                    </span>
                  ))}
                </div>
                <ul className="space-y-0.5 text-[11px] text-[var(--text-secondary)] pt-1">
                  {selectedRace.passives.map((p) => (
                    <li key={p.id}>• {contentRegistry.strings.t(p.nameKey)}</li>
                  ))}
                </ul>
                {sigAbility && (
                  <div className="text-[11px] text-[var(--text-secondary)]">
                    Signature Ability:{' '}
                    <span className="text-[var(--accent-gold)] font-medium">
                      {contentRegistry.strings.t(sigAbility.nameKey)}
                    </span>
                  </div>
                )}
              </div>
            )}

            {selectedClass && (
              <div className="space-y-1.5 text-xs border-t border-[var(--border-hairline)] pt-2.5">
                <div className="font-semibold text-[var(--text-primary)]">
                  Class Gear Rules &amp; Subclasses
                </div>
                <div className="text-[11px] text-[var(--text-secondary)] space-y-1">
                  <div>
                    Weapons:{' '}
                    <span className="text-[var(--text-primary)] capitalize">
                      {selectedClass.allowedWeaponClasses.join(', ')}
                    </span>{' '}
                    · Shields: {selectedClass.allowShield ? 'Yes' : 'No'}
                  </div>
                  <div>
                    Armor Weights:{' '}
                    <span className="text-[var(--text-primary)] capitalize">
                      {selectedClass.allowedArmorWeights.join(', ')}
                    </span>
                    {selectedClass.disallowMetalArmor ? ' (No Metal Armor)' : ''}
                  </div>
                  <div>
                    Subclasses (Lv 20):{' '}
                    <span className="text-[var(--accent-gold)]">
                      {selectedClass.subclasses
                        .map((s) => contentRegistry.strings.t(s.nameKey))
                        .join(' / ')}
                    </span>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5 text-xs border-t border-[var(--border-hairline)] pt-2.5">
              <div className="font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent-gold)]" />
                Starting Kit (Oakhaven Reach)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {starterKit.map((item) => {
                  const def = contentRegistry.items.get(item.itemId);
                  return (
                    <span
                      key={item.itemId}
                      className="text-[11px] px-2 py-0.5 rounded bg-[var(--bg-surface)] border border-[var(--border-hairline)] font-mono-num"
                    >
                      {item.quantity}× {def ? contentRegistry.strings.t(def.nameKey) : item.itemId}
                    </span>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-end gap-2.5">
          {mode === 'create' && onClose && (
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold hover:border-[var(--accent-gold)]"
            >
              Cancel
            </button>
          )}
          <button
            type="button"
            disabled={!canConfirm}
            onClick={handleConfirm}
            className="min-h-[40px] px-5 rounded-xl bg-[var(--accent-gold)] text-[var(--accent-gold-fg)] text-xs font-bold disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {mode === 'first_run' ? 'Begin Adventure' : 'Create & Switch Character'}
          </button>
        </div>
      </div>
    </div>
  );
}

interface DeleteCharacterModalProps {
  character: CharacterState | null;
  totalCharacters: number;
  onClose: () => void;
  sendIntent: (intent: GameIntent) => void;
}

export function DeleteCharacterModal({
  character,
  totalCharacters,
  onClose,
  sendIntent,
}: DeleteCharacterModalProps) {
  if (!character) return null;

  const isLastCharacter = totalCharacters <= 1;

  const handleDelete = () => {
    if (isLastCharacter) return;
    sendIntent({ type: 'DELETE_CHARACTER', characterId: character.id });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="delete-char-title"
    >
      <div className="w-full max-w-xl rounded-2xl border border-red-500/40 bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] bg-red-500/10 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-5 w-5 text-red-400 shrink-0" />
            <div>
              <h2 id="delete-char-title" className="font-display text-base font-bold">
                Delete {character.name}?
              </h2>
              <p className="text-xs text-[var(--text-secondary)] capitalize">
                {character.raceId} {character.classId} · {character.carriedGold}g carried ·{' '}
                {character.inventory.length} carried stacks
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close delete confirmation"
            className="min-h-[34px] min-w-[34px] rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {isLastCharacter ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200">
              At least one character must remain on the account. Create another adventurer before
              deleting {character.name}.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl border border-red-500/35 bg-red-500/5 p-3 space-y-1.5">
                <div className="font-bold text-red-300 uppercase tracking-wider text-[11px]">
                  Will Be Lost Forever
                </div>
                <ul className="space-y-1 text-[var(--text-secondary)] list-disc list-inside">
                  <li>All character skill &amp; class levels</li>
                  <li>Carried gold ({character.carriedGold}g) &amp; bag items</li>
                  <li>Equipped gear &amp; Tool Belt items</li>
                  <li>Active tasks, action queue &amp; passive slots</li>
                  <li>Character faction standing &amp; quests</li>
                </ul>
              </div>

              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-3 space-y-1.5">
                <div className="font-bold text-emerald-300 uppercase tracking-wider text-[11px]">
                  Will Remain Safe
                </div>
                <ul className="space-y-1 text-[var(--text-secondary)] list-disc list-inside">
                  <li>Shared Account Bank items</li>
                  <li>Account Vault Gold &amp; currencies</li>
                  <li>Workshop Stations &amp; unlocked automations</li>
                  <li>Mastery tracks &amp; unlocked milestones</li>
                  <li>All other roster characters</li>
                </ul>
              </div>
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-elevated)] flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-xs font-semibold"
          >
            Keep Character
          </button>
          <button
            type="button"
            disabled={isLastCharacter}
            onClick={handleDelete}
            className="min-h-[38px] px-4 rounded-xl bg-red-600 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-red-500"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Permanently Delete
          </button>
        </div>
      </div>
    </div>
  );
}
