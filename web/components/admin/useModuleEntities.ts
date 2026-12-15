import { useEffect, useMemo, useState } from 'react';
import { declaresHomeAssistant, HOME_ASSISTANT_ENTITY_FORMAT } from '../../../shared/addons';
import { api } from '../../api';
import type { AddonConfigField, AddonDefinitionView } from './types';

type EntityChoice = { const: string; title: string };

// Un champ d’entité reste une liste, même pendant le chargement ou sans sélection.
function withChoices(field: AddonConfigField, choices: EntityChoice[]): AddonConfigField {
  if (field.format === HOME_ASSISTANT_ENTITY_FORMAT) return { ...field, oneOf: choices };
  if (field.items) return { ...field, items: withChoices(field.items, choices) };
  if (!field.properties) return field;
  const properties = Object.fromEntries(
    Object.entries(field.properties).map(([key, child]) => [key, withChoices(child, choices)]),
  );
  return { ...field, properties };
}

export function useModuleEntities(definition: AddonDefinitionView) {
  const needed = useMemo(
    () => declaresHomeAssistant(definition.configSchema),
    [definition.configSchema],
  );
  const [selection, setSelection] = useState<{ choices: EntityChoice[]; note: string }>();
  useEffect(() => {
    if (!needed) return;
    let active = true;
    api
      .homeAssistant()
      .then((view) => {
        if (!active) return;
        const selected = new Set(view.selected);
        const choices = view.entities
          .filter((entity) => selected.has(entity.id))
          .map((entity) => ({
            const: entity.id,
            title: `${entity.name}${entity.unit ? ` (${entity.unit})` : ''} · ${entity.id}`,
          }));
        const note = !choices.length
          ? 'Cochez les appareils à partager dans Modules → Home Assistant, enregistrez puis rouvrez cette source.'
          : !view.enabled
            ? 'Home Assistant est désactivé. Réactivez-le pour lire ces appareils.'
            : view.knownPeopleOnly
              ? 'Seules les personnes reconnues pourront consulter ces données Home Assistant.'
              : 'Ce module pourra lire les appareils choisis, sans les commander.';
        setSelection({ choices, note });
      })
      .catch(() => {
        if (active)
          setSelection({
            choices: [],
            note: 'Sélection Home Assistant indisponible. Rouvrez la source pour réessayer.',
          });
      });
    return () => {
      active = false;
    };
  }, [needed]);
  return useMemo(() => {
    if (!needed) return { definition, note: null };
    const configSchema = withChoices(definition.configSchema, selection?.choices ?? []);
    return {
      definition: { ...definition, configSchema },
      note: selection?.note ?? 'Chargement des appareils Home Assistant…',
    };
  }, [definition, needed, selection]);
}
