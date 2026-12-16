import { CardIconView } from './card-icons';
import { addonIcon } from './admin/addon-icons';
import { rowKind, valueFit } from './fit';
import { RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import type { AmbientDisplay, CardIcon, CardItem } from '../../shared/addons';
import { ambientProfile } from '../../shared/ambient';
import type { MirrorState } from '../../shared/types';

function statusLabel(display: AmbientDisplay): string | null {
  if (display.status === 'loading') return 'Actualisation…';
  if (display.status === 'empty') return 'Aucune donnée disponible';
  if (display.status === 'error') return 'Source indisponible';
  if (display.status === 'stale') return 'Dernière donnée connue';
  return null;
}

const shortAge = new Intl.RelativeTimeFormat('fr-FR', { style: 'short', numeric: 'always' });
const longAge = new Intl.RelativeTimeFormat('fr-FR', { numeric: 'always' });
const collectedTime = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });
const collectedDate = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit' });

/** Ancienneté lisible d’un coup d’œil : « il y a 12 min », « il y a 2 h », « il y a 3 jours ». */
function ageLabel(fetchedAt: string, now: number): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(fetchedAt)) / 60_000));
  if (minutes < 1) return 'à l’instant';
  if (minutes < 60) return shortAge.format(-minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (hours < 24) return shortAge.format(-hours, 'hour');
  return longAge.format(-Math.round(hours / 24), 'day');
}

function AmbientHeading({ display, now }: { display: AmbientDisplay; now: number }) {
  const { moduleIcon, label, content, status, fetchedAt } = display;
  const Icon = addonIcon(moduleIcon);
  const collected =
    fetchedAt && status !== 'stale' && content?.showCollectedAt !== false
      ? new Date(fetchedAt)
      : null;
  return (
    <header className="ambient-header">
      {moduleIcon && <Icon aria-hidden="true" />}
      <h2 className="ambient-heading">{label}</h2>
      {collected && (
        <time
          className="ambient-time"
          dateTime={collected.toISOString()}
          aria-label={`Relevé le ${collectedDate.format(collected)} à ${collectedTime.format(collected)}`}
        >
          <RefreshCw aria-hidden="true" />
          {collected.toDateString() !== new Date(now).toDateString() &&
            `${collectedDate.format(collected)} · `}
          {collectedTime.format(collected)}
        </time>
      )}
    </header>
  );
}

function AmbientItems({ items }: { items: CardItem[] }) {
  // Les titres numérotés d’un flux sont déjà ordonnés. Un titre unique prend toute la largeur.
  if (items.every((item, index) => !item.icon && item.label === String(index + 1)))
    return (
      <ol className="ambient-items ambient-headlines">
        {items.map((item) => (
          <li key={item.label}>{item.value}</li>
        ))}
      </ol>
    );
  return (
    <dl className="ambient-items">
      {items.map((item, index) => (
        <div key={index} data-row={rowKind(item)}>
          <dt>
            {item.icon && <CardIconView name={item.icon} />}
            {item.label}
          </dt>
          <dd>{item.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Valeur principale, dont la taille suit la longueur et la largeur de la tuile (fit.ts). */
function AmbientValue({ value, icon }: { value: string; icon?: CardIcon }) {
  const fit = valueFit(value, !!icon);
  return (
    <p
      className="ambient-value"
      data-size={fit.long ? 'long' : undefined}
      style={{ '--value-chars': fit.chars } as CSSProperties}
    >
      {icon && <CardIconView name={icon} />}
      {value}
    </p>
  );
}

/** Informations présentes sur le miroir, indépendantes des cartes et de la voix. */
export function AmbientModules({ state, now }: { state: MirrorState; now: number }) {
  const profile = ambientProfile(state);
  // Quatre au plus : un miroir ne défile pas ; la feuille de style en montre moins sur un
  // petit écran.
  const displays =
    profile === undefined
      ? []
      : (state.ambientDisplays ?? [])
          .filter((display) => display.profileId === null || display.profileId === profile)
          .slice(0, 4);
  // L’ancienneté d’une donnée périmée avance même sans nouvel état du serveur : `now` (heure
  // du serveur) fixe l’écart d’horloge, une minuterie fait avancer l’affichage.
  const offset = useMemo(() => now - Date.now(), [now]);
  const stale = displays.some((display) => display.status === 'stale' && display.fetchedAt);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!stale) return;
    const timer = setInterval(() => setTick((tick) => tick + 1), 30_000);
    return () => clearInterval(timer);
  }, [stale]);
  if (displays.length === 0) return null;
  return (
    <aside className="mirror-ambient mirror-permanent" aria-label="Informations permanentes">
      {displays.map((display) => {
        const content = display.content;
        const status = statusLabel(display);
        // Réserver la même largeur aux colonnes dès qu’une destination ou un titre est long.
        const wide = content?.items.some(
          (item) => rowKind(item) === 'text' || item.label.length > 20,
        );
        return (
          <section
            key={display.instanceId}
            className="ambient-module"
            data-layout={content?.layout ?? 'metric'}
            data-status={display.status}
            data-wide={wide || undefined}
            aria-label={display.label}
          >
            <AmbientHeading display={display} now={now} />
            {content?.value && <AmbientValue value={content.value} icon={content.icon} />}
            {content?.subtitle && <p className="ambient-subtitle">{content.subtitle}</p>}
            {!!content?.items.length && <AmbientItems items={content.items} />}
            {display.status === 'stale' && display.fetchedAt ? (
              // Valeur périmée : son ancienneté reste visible, même sur un petit écran.
              <p className="ambient-status">
                {status},{' '}
                <time dateTime={display.fetchedAt}>
                  {ageLabel(display.fetchedAt, Date.now() + offset)}
                </time>
              </p>
            ) : (
              status && <p className="ambient-status">{status}</p>
            )}
          </section>
        );
      })}
    </aside>
  );
}
