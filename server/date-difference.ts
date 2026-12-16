import { toolFailure, toolResult, type ToolResult } from '../shared/addons.js';
import { compile } from '../shared/validation.js';
import type { LunaCardRequest } from '../shared/types.js';
import { parseDate, today, type LocalDate } from './alarms.js';

const date = { type: 'string', pattern: '^(today|[0-9]{4}-[0-9]{2}-[0-9]{2})$' };
export const dateDifferenceTool = {
  name: 'date__difference',
  description:
    'Calculer une durée entre deux dates (« depuis combien de temps », « combien de jours avant »). ' +
    'from et to valent AAAA-MM-JJ ou today pour aujourd’hui dans le foyer. ' +
    'Attendre le résultat avant de donner un chiffre. Reprendre days pour le total en jours ou duration pour la durée en années, mois et jours. La carte est automatique.',
  parameters: {
    type: 'object',
    additionalProperties: false,
    required: ['from', 'to'],
    properties: { from: date, to: date },
  },
};

const valid = compile<{ from: string; to: string }>(dateDifferenceTool.parameters);
const invalid = () =>
  toolFailure('Indique deux dates valides au format AAAA-MM-JJ ou today.', 'invalid_params');
const dayMs = 86_400_000;

// Minuits UTC fictifs pour comparer les jours civils, y compris au changement d’heure.
function midnight({ year, month, day }: LocalDate) {
  return Date.UTC(year, month - 1, day);
}

const dayCount = (days: number) => `${days} jour${days > 1 ? 's' : ''}`;

function calendarDuration(start: LocalDate, end: LocalDate) {
  let months = (end.year - start.year) * 12 + end.month - start.month;
  // Si le mois est trop court, l’anniversaire tombe le dernier jour du mois.
  const anniversary = (offset: number) => {
    const month = start.month - 1 + offset;
    const last = new Date(Date.UTC(start.year, month + 1, 0)).getUTCDate();
    return Date.UTC(start.year, month, Math.min(start.day, last));
  };
  if (anniversary(months) > midnight(end)) months--;
  if (!months) return null;
  const years = Math.floor(months / 12);
  const rest = (midnight(end) - anniversary(months)) / dayMs;
  const parts = [];
  if (years) parts.push(`${years} an${years > 1 ? 's' : ''}`);
  if (months % 12) parts.push(`${months % 12} mois`);
  if (rest) parts.push(dayCount(rest));
  return new Intl.ListFormat('fr-FR').format(parts);
}

export function calculateDates(
  args: unknown,
  now: number,
  timeZone: string,
): { tool: ToolResult; card?: LunaCardRequest } {
  if (!valid(args)) return { tool: invalid() };
  const resolve = (value: string) => (value === 'today' ? today(now, timeZone) : parseDate(value));
  const from = resolve(args.from);
  const to = resolve(args.to);
  if (!from || !to) return { tool: invalid() };

  const [start, end] = midnight(from) <= midnight(to) ? [from, to] : [to, from];
  const days = (midnight(end) - midnight(start)) / dayMs;
  const span = calendarDuration(start, end);
  const format = new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', dateStyle: 'long' });
  const range = `Entre le ${format.format(midnight(start))} et le ${format.format(midnight(end))}`;
  const total = dayCount(days);
  const detail = span ? `${span}, soit ${total}` : total;
  const iso = (value: LocalDate) => new Date(midnight(value)).toISOString().slice(0, 10);
  return {
    tool: toolResult('succeeded', `${range}, il y a ${detail}.`, {
      result: { from: iso(from), to: iso(to), days, duration: span ?? total },
    }),
    card: {
      schemaVersion: 1,
      cardType: 'luna',
      title: 'Durée entre deux dates',
      primaryValue: total,
      subtitle: span,
      description: range,
      items: [],
      sources: [],
    },
  };
}
