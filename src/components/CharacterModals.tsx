import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { AssetCrest } from './AssetCrest';
import { contentRegistry } from '../registry/contentRegistry';
import { getStarterKitForClass } from '../sim/raceClass';
import type { CharacterState, ContentId, GameIntent } from '../types/schema';

interface CharacterCreationModalProps {
  isOpen: boolean;
  mode: 'first_run' | 'create';
  onClose?: () => void;
  sendIntent: (intent: GameIntent) => void;
}

export function CharacterCreationModal({
  isOpen,
  mode,
  onClose,
  sendIntent,
}: CharacterCreationModalProps) {
  const races = contentRegistry.races.all();
  const classes = contentRegistry.classes.all();

  const [name, setName] = useState(mode === 'first_run' ? 'Aelindor' : '');
  const [selectedRaceId, setSelectedRaceId] = useState<ContentId>(races[0]?.id ?? 'valeri');
  const [selectedClassId, setSelectedClassId] = useState<ContentId>(classes[0]?.id ?? 'warrior');

  if (!isOpen) return null;

  const selectedRace = races.find((r) => r.id === selectedRaceId) ?? races[0];
  const selectedClass = classes.find((c) => c.id === selectedClassId) ?? classes[0];
  const starterKit = getStarterKitForClass(selectedClassId);
  const sigAbility = selectedRace
    ? contentRegistry.abilities.get(selectedRace.signatureAbilityId)
    : undefined;

  const trimmedName = name.trim();
  const canConfirm = trimmedName.length > 0 && !!selectedRace && !!selectedClass;

  const handleConfirm = () => {
    if (!canConfirm) return;
    if (mode === 'first_run') {
      sendIntent({
        type: 'COMPLETE_FIRST_RUN_CREATION',
        name: trimmedName,
        raceId: selectedRace.id,
        classId: selectedClass.id,
      });
    } else {
      sendIntent({
        type: 'CREATE_CHARACTER',
        name: trimmedName,
        raceId: selectedRace.id,
        classId: selectedClass.id,
        grantStarterKit: true,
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
      <div className="w-full max-w-4xl rounded-2xl border border-[var(--accent-gold)]/45 bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-2xl overflow-hidden my-auto">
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
                  ? 'Choose your lineage, calling, and name before entering Oakhaven Reach.'
                  : 'New characters begin at Level 1 in Oakhaven Reach with access to your Shared Account Bank.'}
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

            {/* Race Selector */}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Lineage (Race)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {races.map((race) => {
                  const selected = race.id === selectedRaceId;
                  return (
                    <button
                      key={race.id}
                      type="button"
                      onClick={() => setSelectedRaceId(race.id)}
                      className={`text-left rounded-xl border p-3 transition-colors space-y-2 ${
                        selected
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <AssetCrest
                          imageKey={race.imageKey}
                          alt={contentRegistry.strings.t(race.nameKey)}
                          sizeClass="w-10 h-10"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-sm font-bold">
                              {contentRegistry.strings.t(race.nameKey)}
                            </span>
                            {selected && <Check className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] truncate">
                            {race.id === 'valeri'
                              ? '+5% All XP · +0.05 QS · +2% Crit'
                              : '+15 HP · +10% Mining/Smithing'}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Class Selector */}
            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Calling (Class)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {classes.map((cls) => {
                  const selected = cls.id === selectedClassId;
                  return (
                    <button
                      key={cls.id}
                      type="button"
                      onClick={() => setSelectedClassId(cls.id)}
                      className={`text-left rounded-xl border p-3 transition-colors space-y-2 ${
                        selected
                          ? 'border-[var(--accent-gold)] bg-[var(--accent-gold)]/12'
                          : 'border-[var(--border-hairline)] bg-[var(--bg-elevated)] hover:border-[var(--accent-gold)]/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <AssetCrest
                          imageKey={cls.imageKey}
                          alt={contentRegistry.strings.t(cls.nameKey)}
                          sizeClass="w-10 h-10"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-display text-sm font-bold">
                              {contentRegistry.strings.t(cls.nameKey)}
                            </span>
                            {selected && <Check className="h-4 w-4 text-[var(--accent-gold)] shrink-0" />}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)] capitalize">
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
                      +{val} {stat}
                    </span>
                  ))}
                  {selectedRace.skillBonuses.map((sb, i) => (
                    <span
                      key={i}
                      className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300"
                    >
                      +{sb.xpPct}% {sb.skillId === '*' ? 'All Skills' : sb.skillId} XP
                      {sb.yieldPct ? ` · +${sb.yieldPct}% yield` : ''}
                      {sb.qsBonus ? ` · +${sb.qsBonus.toFixed(2)} QS` : ''}
                    </span>
                  ))}
                </div>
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
