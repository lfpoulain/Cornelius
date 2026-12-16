import {
  Activity,
  AudioLines,
  Blocks,
  Bot,
  Brain,
  ListChecks,
  LogsIcon,
  MessagesSquare,
  Mic,
  Orbit,
  PackagePlus,
  RadioTower,
  ScanFace,
  ShieldCheck,
  SlidersHorizontal,
  Users,
} from 'lucide-react';

// L’ordre et les intitulés sont communs à la barre latérale et au menu mobile.
export const sections = [
  {
    id: 'start',
    icon: ListChecks,
    group: 'Pour commencer',
    label: 'Mise en route',
    description: 'Préparez votre première conversation avec Cornelius.',
  },
  {
    id: 'voice',
    icon: AudioLines,
    group: 'Conversation',
    label: 'Quand il écoute',
    description:
      'Choisissez qui peut parler à Cornelius et comment ouvrir ou terminer une conversation.',
  },
  {
    id: 'assistant',
    icon: MessagesSquare,
    group: 'Conversation',
    label: 'Modèle de conversation',
    description:
      'Choisissez un service distant ou votre propre serveur, puis la voix de Cornelius.',
  },
  {
    id: 'personality',
    icon: SlidersHorizontal,
    group: 'Conversation',
    label: 'Personnaliser Cornelius',
    description: 'Réglez le style et les consignes de conversation pour tout le foyer.',
  },
  {
    id: 'profiles',
    icon: Users,
    group: 'Les personnes',
    label: 'Membres du foyer',
    description: 'Réglez la reconnaissance, le style et les repères de chaque personne.',
  },
  {
    id: 'memory',
    icon: Brain,
    group: 'Les personnes',
    label: 'Mémoire',
    description: 'Choisissez le fournisseur de mémoire et gérez les souvenirs de chaque personne.',
  },
  {
    id: 'modules',
    icon: Blocks,
    group: 'Ce qu’il sait faire',
    label: 'Modules',
    description: 'Configurez les modules du miroir ou installez-en de nouveaux.',
  },
  {
    id: 'catalogue',
    icon: PackagePlus,
    group: 'Ce qu’il sait faire',
    label: 'Installer des modules',
    description: 'Parcourez le catalogue et gérez les mises à jour de vos modules.',
  },
  {
    id: 'agents',
    icon: Bot,
    group: 'Ce qu’il sait faire',
    label: 'Agents',
    description: 'Les agents personnels reliés au miroir, et vos demandes en cours.',
  },
  {
    id: 'audio',
    icon: Mic,
    group: 'Le miroir',
    label: 'Micro et haut-parleurs',
    description: 'Réglez le son et vérifiez que le miroir vous entend.',
  },
  {
    id: 'camera',
    icon: ScanFace,
    group: 'Le miroir',
    label: 'Caméra et reconnaissance',
    description: 'Choisissez la caméra et ajustez la détection des visages et du regard.',
  },
  {
    id: 'screensaver',
    icon: Orbit,
    group: 'Le miroir',
    label: 'Orbe et écran de veille',
    description:
      'La taille de l’orbe, et les images affichées quand personne n’est devant le miroir.',
  },
  {
    id: 'satellites',
    icon: RadioTower,
    group: 'Le miroir',
    label: 'Satellites audio',
    description:
      'Parlez à Cornelius dans les autres pièces. Une seule conversation à la fois dans la maison.',
  },
  {
    id: 'access',
    icon: ShieldCheck,
    group: 'Système',
    label: 'Accès et sécurité',
    description: 'Gérez le mot de passe administrateur, le réseau local et l’accès à distance.',
  },
  {
    id: 'diagnostic',
    icon: Activity,
    group: 'Système',
    label: 'État du système',
    description: 'À consulter quand quelque chose ne répond pas.',
  },
  {
    id: 'logs',
    icon: LogsIcon,
    group: 'Système',
    label: 'Journal',
    description: 'Consultez les événements récents ou exportez-les pour une demande d’aide.',
  },
] as const;
export type Section = (typeof sections)[number]['id'];
export type SectionView = 'commandes' | 'annonces' | 'openai' | 'test' | null;
// Le catalogue se consulte depuis Modules. Son adresse reste valable en lien direct.
const entries = sections.filter(({ id }) => id !== 'catalogue');
export const groups = [...new Set(entries.map(({ group }) => group))].map((name) => ({
  name,
  items: entries.filter(({ group }) => group === name),
}));
// Rubriques de lecture seule : hors connexion, leurs filtres, leur recherche et leur export
// restent utilisables. Ailleurs, les réglages sont grisés tant que le serveur ne répond pas.
export const readingSections: ReadonlySet<Section> = new Set(['diagnostic', 'logs']);

// La rubrique vit dans l’adresse (#modules, #modules/commandes) : un rechargement, une
// reconnexion ou le bouton Précédent ramènent au même endroit. Sans rubrique dans l’adresse,
// l’arrivée attend l’état du miroir (voir landing).
export function readLocation(address = location.hash) {
  // Les identifiants sont en ASCII. Un lien tronqué ne doit pas faire échouer le rendu.
  let hash = address.slice(1);
  try {
    hash = decodeURIComponent(hash);
  } catch {
    hash = '';
  }
  // Les anciens favoris ouvrent le formulaire correspondant.
  const redirect = hash.startsWith('personality/personne-')
    ? 'profiles/' + address.slice('#personality/'.length)
    : hash === 'access/annonces'
      ? 'modules/annonces'
      : hash === 'access/openai'
        ? 'assistant/openai'
        : null;
  const [id, view] = (redirect ?? hash).split('/');
  const match = sections.find((item) => item.id === id)?.id;
  const section = match ?? 'start';
  const target: SectionView =
    (section === 'modules' && (view === 'commandes' || view === 'annonces')) ||
    (section === 'assistant' && view === 'openai') ||
    (section === 'camera' && view === 'test')
      ? view
      : null;
  return {
    known: !!match,
    section,
    target,
    redirect,
  };
}
export function hashOf(section: Section): string {
  return '#' + section;
}
