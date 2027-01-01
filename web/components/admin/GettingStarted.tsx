import { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  CircleCheck,
  CircleDashed,
  CircleDot,
  ExternalLink,
  Lock,
  Mic,
  ShieldCheck,
  type LucideIcon,
} from 'lucide-react';
import {
  readinessComplete,
  type ReadinessId,
  type ReadinessItem,
  type ReadinessStatus,
} from '../../../shared/readiness';
import type { NetworkStatus } from '../../../shared/types';
import { cn } from '@/lib/utils';
import { activateMirrorLabel } from './activate-mirror';
import { Badge } from '../ui/badge';
import { Button } from '../ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui/card';

/** Guides du dépôt, lus en ligne : le serveur local ne les publie pas. */
const DOCS_URL = 'https://github.com/lfpoulain/Cornelius/blob/main/';

const statuses: Record<ReadinessStatus, { label: string; icon: LucideIcon; tone: string }> = {
  done: { label: 'Fait', icon: CircleCheck, tone: 'text-primary' },
  todo: { label: 'À faire', icon: CircleDot, tone: 'text-warning' },
  blocked: { label: 'Bloqué', icon: Lock, tone: 'text-muted-foreground' },
  optional: { label: 'Facultatif', icon: CircleDashed, tone: 'text-muted-foreground' },
};

// Libellés d’action propres à chaque étape : jamais le nom d’une rubrique, que la navigation
// porte déjà.
const sectionActions: Partial<Record<ReadinessId, string>> = {
  'openai-key': 'Choisir le fournisseur',
  'admin-password': 'Changer le mot de passe',
  perception: 'Ouvrir le diagnostic',
  camera: 'Choisir la caméra',
  faces: 'Configurer le foyer',
};
const docActions: Partial<Record<ReadinessId, string>> = {
  'wake-word': 'Guide du mot d’appel',
};

/** Étapes restantes : à faire, ou bloquées par une étape précédente. */
export function remainingSteps(items: readonly ReadinessItem[]): number {
  return items.filter((item) => item.status === 'todo' || item.status === 'blocked').length;
}

export function GettingStarted({
  items,
  perceptionDiagnostic,
  network,
  defaultPassword,
  openaiBlocked,
  onGo,
  onActivateMirror,
  onAllowOpenAI,
}: {
  items: ReadinessItem[];
  /** Dernière erreur du service caméra, affichée sous son étape. */
  perceptionDiagnostic: string | null;
  /** Accès depuis les autres appareils de la maison ; absent tant que le serveur n’a pas répondu. */
  network: NetworkStatus | undefined;
  /** Mot de passe de départ : refusé depuis un autre appareil. */
  defaultPassword: boolean;
  openaiBlocked: boolean;
  onGo: (section: string) => void;
  /** « Activer et ouvrir le miroir », le même geste que dans le panneau de session. */
  onActivateMirror: () => void;
  onAllowOpenAI: () => void;
}) {
  const [showAll, setShowAll] = useState(false);
  const complete = readinessComplete(items);
  const done = items.filter((item) => item.status === 'done').length;
  const required = done + remainingSteps(items);
  const canExpand = !complete && (done > 0 || items.length > required);
  const next = items.find((item) => item.status === 'todo');
  return (
    <Card className="shadow-none">
      <CardHeader>
        <CardTitle>{complete ? 'Tout est prêt' : 'Avant la première conversation'}</CardTitle>
        <CardDescription>
          {complete
            ? 'Cornelius est prêt pour votre première conversation.'
            : `${done} ${done > 1 ? 'étapes terminées' : 'étape terminée'} sur ${required}`}
        </CardDescription>
        {!complete && (
          <progress
            className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted accent-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
            aria-label="Mise en route"
            value={done}
            max={required}
          />
        )}
      </CardHeader>
      <CardContent>
        {!complete &&
          items.some((item) => item.id === 'wake-word' && item.status === 'optional') && (
            <p className="mb-4 text-sm text-muted-foreground">
              Pour démarrer la conversation en disant « Cornelius »,{' '}
              <button
                type="button"
                className="text-primary underline underline-offset-4"
                onClick={() => onGo('voice')}
              >
                choisissez le mot d’appel
              </button>
              . Aucune empreinte vocale n’est nécessaire.
            </p>
          )}
        <ol id="setup-steps" className="divide-y" aria-label="Étapes de la mise en route">
          {items.map((item) => {
            if (canExpand && !showAll && (item.status === 'done' || item.status === 'optional'))
              return null;
            const status = statuses[item.status];
            const Icon = status.icon;
            // Une étape facultative ne propose d’agir que si cela apporte quelque chose.
            const showAction =
              item.status === 'todo' || (item.status === 'optional' && item.id === 'faces');
            // L’autorisation des services IA se donne à l’étape même.
            const allowOpenAI = item.id === 'openai-blocked' && item.status === 'todo';
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-start gap-x-4 gap-y-3 py-4 first:pt-0 last:pb-0"
                data-status={item.status}
              >
                <Icon className={cn('mt-0.5 size-5 shrink-0', status.tone)} aria-hidden="true" />
                <div className="min-w-0 flex-[1_1_16rem] space-y-1">
                  <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <strong
                      className={cn(
                        'text-sm font-medium',
                        item.status === 'done' && 'text-muted-foreground',
                      )}
                    >
                      {item.title}
                    </strong>
                    {/* Mêmes couleurs d’état qu’ailleurs : ambre pour ce qui reste à faire (comme
                        « Configuration à terminer »), vert pour ce qui est prêt. */}
                    <Badge
                      variant={item.status === 'done' ? 'secondary' : 'outline'}
                      className={
                        item.status === 'todo'
                          ? 'border-warning/40 bg-warning/10 text-warning'
                          : undefined
                      }
                    >
                      {status.label}
                    </Badge>
                  </p>
                  <p className="text-sm leading-relaxed text-muted-foreground">{item.detail}</p>
                  {item.id === 'mirror' && item.status === 'todo' && (
                    // Le miroir n’est pas forcément sur cet appareil : sans cela, l’étape laisse
                    // croire qu’il faut l’ouvrir ici.
                    <details className="text-sm leading-relaxed text-muted-foreground">
                      <summary className="cursor-pointer text-primary py-1">
                        Utiliser un autre écran
                      </summary>
                      {network?.lan && network.urls[0] ? (
                        <>
                          Sur l’autre écran, ouvrez{' '}
                          <code className="break-all font-mono text-xs text-foreground">
                            {network.urls[0]}/
                          </code>
                          . Le navigateur affiche un avertissement la première fois : continuez
                          quand même, le certificat vient de Cornelius. Saisissez ensuite le mot de
                          passe de l’administration.
                          {defaultPassword &&
                            ' Changez d’abord le mot de passe de départ : il est refusé depuis un autre appareil.'}
                        </>
                      ) : network && !network.lan ? (
                        'L’accès depuis les autres appareils est coupé. Retirez CORNELIUS_LAN=0 du fichier .env, puis redémarrez Cornelius.'
                      ) : (
                        'Aucune adresse de réseau local trouvée : vérifiez le câble ou le Wi-Fi de l’ordinateur de Cornelius.'
                      )}
                    </details>
                  )}
                  {item.id === 'perception' && perceptionDiagnostic && (
                    <p className="text-sm leading-relaxed text-destructive">
                      {perceptionDiagnostic}
                    </p>
                  )}
                </div>
                {showAction && item.action && (
                  <div className="ml-9 sm:ml-0">
                    <StepAction
                      item={item}
                      primary={item === next}
                      openaiBlocked={openaiBlocked}
                      onGo={onGo}
                      onActivateMirror={onActivateMirror}
                    />
                  </div>
                )}
                {allowOpenAI && (
                  <div className="ml-9 sm:ml-0">
                    <Button
                      variant={item === next ? 'default' : 'outline'}
                      size="sm"
                      className="max-[760px]:min-h-11"
                      onClick={onAllowOpenAI}
                    >
                      <ShieldCheck aria-hidden="true" />
                      Autoriser les services IA
                    </Button>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        {canExpand && (
          <button
            type="button"
            className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border text-sm text-primary hover:bg-muted"
            aria-controls="setup-steps"
            aria-expanded={showAll}
            onClick={() => setShowAll(!showAll)}
          >
            {showAll ? 'Voir seulement les étapes restantes' : 'Voir toutes les étapes et options'}
            <ChevronDown aria-hidden="true" className={cn('size-4', showAll && 'rotate-180')} />
          </button>
        )}
      </CardContent>
    </Card>
  );
}

function StepAction({
  item,
  primary,
  openaiBlocked,
  onGo,
  onActivateMirror,
}: {
  item: ReadinessItem;
  primary: boolean;
  openaiBlocked: boolean;
  onGo: (section: string) => void;
  onActivateMirror: () => void;
}) {
  const action = item.action;
  const variant = primary ? 'default' : 'outline';
  // Sur téléphone, une zone tactile d’au moins 44 px.
  const touch = 'max-[760px]:min-h-11';
  if (!action) return null;
  if (action.kind === 'doc')
    return (
      <Button asChild variant={variant} size="sm" className={touch}>
        <a href={DOCS_URL + action.path} target="_blank" rel="noreferrer" title={action.path}>
          {docActions[item.id] ?? 'Lire le guide'}
          <ExternalLink aria-hidden="true" />
          <span className="sr-only"> (nouvel onglet)</span>
        </a>
      </Button>
    );
  // Même geste et même libellé que le panneau de session : la voix est préparée, puis le miroir
  // s’ouvre dans cet onglet.
  if (action.kind === 'mirror')
    return (
      <Button variant={variant} size="sm" className={touch} onClick={onActivateMirror}>
        <Mic aria-hidden="true" />
        {activateMirrorLabel(openaiBlocked)}
        <ArrowRight aria-hidden="true" />
      </Button>
    );
  return (
    <Button variant={variant} size="sm" className={touch} onClick={() => onGo(action.section)}>
      {sectionActions[item.id] ?? 'Ouvrir la rubrique'}
      <ArrowRight aria-hidden="true" />
    </Button>
  );
}
