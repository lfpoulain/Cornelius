# Développer Cornelius

Cette page s’adresse aux personnes qui modifient le code de Cornelius. Elle décrit l’environnement de travail, le lancement en développement, les scripts, l’organisation du dépôt, les conventions et la vérification automatique. Pour installer le miroir et s’en servir au quotidien, voir plutôt [l’installation sous Linux](../installation/linux.md) ou [sous Windows](../installation/windows.md).

Pour préparer une livraison, consultez la [préparation de la V1](preparation-v1.md) et les [critères de recette](tests-et-recette.md#critères-de-livraison).

## Environnement

Cornelius assemble trois environnements, chacun dans son dossier :

| Partie | Outil | Où | Créé par |
|---|---|---|---|
| Serveur et interface | Node.js 24, version exacte dans `.nvmrc` (24.2 ou plus récent, moins de 25) | `node_modules/` | `npm ci` |
| Perception (caméra, visages, parole, vision) | Python 3.12 | `.venv/` | [Installateur Windows ou Linux](../../scripts/README.md), ou à la main |
| Génération d’images (facultative) | Python, PyTorch et Diffusers | `.venv-image/` | l’administration, **Modules → Génération d’image → Installer** (`image_generation/install.py`) |

Les dépendances Node sont verrouillées dans `package-lock.json`, celles de Python dans `perception/requirements*.txt` et `image_generation/requirements.txt`. Les modèles téléchargés vont dans `models/`, la base et les journaux dans `data/`. Ces dossiers, `.env`, `.venv/` et `.venv-image/` restent hors du dépôt (voir `.gitignore`), sauf `models/cornelius.onnx` et sa licence, fournis avec le code.

Pour tester le miroir avec le mot d’appel, utilisez [la commande d’installation de votre système](../../scripts/README.md). Sous Linux, omettez `--systemd` sur le poste de développement pour laisser les ports libres à `scripts/dev.sh`. L’option `--wake` ou `-Wake` permet de dire « Cornelius ». Remplacez-la par `--voice` ou `-Voice` pour identifier aussi la personne qui parle.

<details>
<summary>Préparer à la main un environnement CPU pour les tests, sans mot d’appel ni téléchargement de modèles</summary>

Sous Linux

```sh
npm ci
npm run setup
python3.12 -m venv .venv
.venv/bin/python -m pip install -r perception/requirements.txt
```

Sous Windows

```powershell
npm ci
npm run setup
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r perception\requirements.txt
```

Pour tester la présence sur une vraie caméra, lancez ensuite `perception/download_models.py --no-vision` avec le Python de `.venv`. Avec le même interpréteur, `perception/worker.py --check` vérifie la caméra et les modèles sans serveur.

</details>

`npm run setup` crée ou complète `.env`. Les tests automatiques ne demandent aucune clé. Pour une conversation réelle, configurez le [fournisseur vocal](../fonctionnalites/fournisseur-vocal.md) dans **Modèle de conversation**. Les autres variables sont décrites dans [la configuration](../reference/configuration.md).

## Lancer en développement

Le script de développement lance le serveur, l’interface Vite (rechargement à chaud) et la perception :

```sh
scripts/dev.sh
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\dev.ps1
```

L’interface de développement sert le miroir sur `http://127.0.0.1:5173` et l’administration sur `http://127.0.0.1:5173/admin`. Si une autre application occupe un port, choisissez une autre valeur de `CORNELIUS_DEV_PORT` (Vite, 5173) ou de `PORT` (serveur, 3000) dans `.env`. Une valeur exportée dans le terminal est prioritaire. Arrêtez les processus de cette installation avec `scripts/stop.sh` ou `scripts\stop.ps1`.

Options : `--no-frontend`, `--no-perception` et `--timeout SECONDES` sous Linux ; `-NoFrontend`, `-NoPerception` et `-TimeoutSeconds` sous Windows.

Sans les scripts, lancez le serveur puis Vite dans deux terminaux, et la perception à part si vous en avez besoin :

```sh
npm start
npm run dev:web
.venv/bin/python perception/worker.py
```

Le proxy de `vite.config.ts` relaie les routes HTTP `/api/` et les WebSocket du navigateur `/events`, `/audio`, `/wake-audio`, `/voice-audio` et `/camera-stream`, paramètres de requête compris. Conservez les correspondances exactes pour éviter d’intercepter les imports de `web/api.ts` et `web/audio/`. Vous pouvez tester le mot d’appel directement sur le port de Vite. La perception Python se connecte au port du serveur.

## Scripts

Scripts npm (`package.json`) :

| Commande | Effet |
|---|---|
| `npm start` | Lance le serveur (`server/index.ts`) avec `.env`. Il sert `dist/web` en HTTP local et, par défaut, en HTTPS sur le réseau local. |
| `npm run dev:web` | Lance Vite sur `127.0.0.1:5173` (ou `CORNELIUS_DEV_PORT`). |
| `npm run build` | Vérifie les types (`tsc --noEmit`) puis compile l’interface dans `dist/web`. |
| `npm run check` | Vérifie les types seulement. |
| `npm test` | Tests TypeScript (`tests/*.test.ts` et `addons/*/*.test.ts`). |
| `npm run test:e2e` | Tests navigateur Playwright (`tests/e2e`). |
| `npm run test:modules` | Tests du dépôt de modules externe. |
| `npm run format` | Formate le code avec Prettier. |
| `npm run format:check` | Vérifie le formatage sans rien modifier (lancé par la vérification automatique). |
| `npm run setup` | Crée ou complète `.env`. |
| `npm run password` | Change le mot de passe de l’administration. |
| `npm run notices` | Met à jour les notices npm dans `THIRD_PARTY_NOTICES.md`. |
| `npm run recette` | Guide la recette manuelle sur le matériel. |
| `npm run mesures` | Résume les mesures enregistrées dans le journal. |

Le [guide du dossier scripts](../../scripts/README.md) regroupe les commandes d’installation, d’arrêt, de mise à jour et de test des [satellites](satellites-protocole.md). Les scripts de lancement écrivent leur état dans `data/run/` et leurs journaux dans `data/run/logs/`. Ajoutez les nouveaux scripts à ce guide pour que `tests/scripts.test.ts` les retrouve.

## Organisation du dépôt

```text
server/              serveur Fastify : état, sessions, outils, données
  index.ts           point d’entrée HTTP local et HTTPS du réseau local
  app.ts             routes HTTP, WebSocket, sécurité, assemblage des services
  controller.ts      contrôleur : présence, profil actif, ouverture et fermeture
  live/              session, outils, transport partagé et passerelle Live
  voice/             choix du fournisseur, routes de réglage, adaptateurs Mistral et xAI
  hardware.ts        média, liaison à la perception et commandes des périphériques
  module-store/      catalogue et mises à jour des modules
  core-update.ts     mise à jour du cœur et lecture du résultat des scripts
  web-build.ts       empreinte de l’interface servie au miroir
  addons/            chargement des modules, exécution, cache, affichage permanent
  storage.ts         base SQLite et migrations ; backups.ts : copies avant migration
  memory*.ts         mémoire personnelle ; vision.ts ; image-generation*.ts
  home-assistant*.ts, agents*.ts, hermes-client.ts, actions.ts
shared/              types, validations et règles communes au serveur et à l’interface
  opening.ts         ouverture de la conversation en deux questions
  readiness.ts       liste « Mise en route » et raisons affichées sur le miroir
web/                 interface React (miroir et administration)
  components/        Mirror.tsx, Orb.tsx, Admin.tsx
    admin/           une carte ou un réglage par fichier
    ui/              composants de base shadcn/ui
  audio/             micro, WebRTC, flux PCM, mot d’appel, annonces et mesures
perception/          worker Python : caméra, visages, parole, vision, mot d’appel, empreintes vocales
image_generation/    worker Python de génération d’images et son installateur
addons/              modules livrés : clock, weather, transit, ragator (les autres : cornelius-modules)
schemas/             contrats JSON ; examples/ : un exemple valide par contrat
scripts/             lancement, arrêt, installation, recette et mesures
tests/               tests TypeScript ; e2e/ navigateur ; python/ ; recette/protocol.json
models/              cornelius.onnx (mot d’appel) et sa licence ; le reste est téléchargé
docs/                documentation
```

Hors dépôt : `data/` (base, journaux, images générées), `models/` (sauf `cornelius.onnx` et sa licence), `dist/`, `.env`, `.venv/`, `.venv-image/` et `.local/` (sorties jetables des tests, comme les captures d’écran).

## Rubriques de l’administration et composants

L’administration (`web/components/Admin.tsx`) range ses rubriques dans l’adresse : `/admin#voice` ouvre directement **Quand il écoute**. Le panneau **Conversation** (`SessionControls.tsx`) reste en haut de toutes les rubriques. Les fichiers ci-dessous sont dans `web/components/admin/`.

| Rubrique | Ancre | Composants principaux |
|---|---|---|
| **Pour commencer** | | |
| Mise en route | `#start` | `GettingStarted.tsx`, d’après `shared/readiness.ts` : les étapes seulement |
| Accès et sécurité | `#access` | `Secrets.tsx`, `ServerControls.tsx` (`AdminPasswordCard`), `NetworkAccess.tsx`, `PortableAccess.tsx` |
| **Conversation** | | |
| Quand il écoute | `#voice` | `Devices.tsx` → `SessionMode.tsx`, `SilenceCloseSettings.tsx`, `PrivacyMode.tsx`, `GreetingSettings.tsx`, `AdmissionSoundSettings.tsx` ; dans **Réglages avancés** : `AdvancedAudioBuffer.tsx`, `PresenceTimingSettings.tsx` |
| Modèle de conversation | `#assistant` | `VoiceSettings.tsx`, `LiveEndpointSettings.tsx`, `DelegationSettings.tsx`, `MemoryProviderSettings.tsx`, `VoiceUsage.tsx` |
| Personnaliser Cornelius | `#personality` | `Personality.tsx` |
| **Les personnes** | | |
| Membres du foyer | `#profiles` | `Profiles.tsx`, `FaceEnrollment.tsx`, `VoiceEnrollment.tsx` |
| Mémoire | `#memory` | `Memory.tsx` |
| **Ce qu’il sait faire** | | |
| Modules | `#modules` | `Addons.tsx`, `ModuleToolbar.tsx`, `AddonForm.tsx`, `WebSearchSettings.tsx`, `VisionSettings.tsx`, `ImageGenerationSettings.tsx`, `ModelInstall.tsx`, `AlarmSettings.tsx`, `MailSettings.tsx`, `CardSettings.tsx` |
| Modules → Commandes HTTP | `#modules/commandes` | `Actions.tsx`, `ActionForm.tsx` |
| Modules → Home Assistant | `#modules` | `HomeAssistant.tsx`, `PlayerOutputsSettings.tsx`, `AnnounceSettings.tsx` |
| Installer des modules | `#catalogue` | `ModuleStore.tsx` |
| Agents | `#agents` | `Agents.tsx` |
| **Le miroir** | | |
| Micro et haut-parleurs | `#audio` | `Devices.tsx`, `AudioDevices.tsx`, `WakeDiagnostic.tsx` |
| Caméra et reconnaissance | `#camera` | `Devices.tsx` → `Camera.tsx`, `RecognitionSettings.tsx`, `RecognitionTester.tsx`, `EngagementSettings.tsx` |
| Orbe et écran de veille | `#screensaver` | `OrbScaleSettings.tsx`, `ScreensaverSettings.tsx`, `GooglePhotosSettings.tsx` |
| Satellites audio | `#satellites` | `Satellites.tsx`, `SatelliteGestureSettings.tsx` |
| **Diagnostic** | | |
| État du système | `#diagnostic` | `CoreUpdate.tsx`, `ServerControls.tsx` (`RestartServerCard`), `Diagnostics.tsx` |
| Journal | `#logs` | `Logs.tsx`, `log-view.ts` |

Les groupes et leur ordre sont la liste `sections` de `admin/navigation.ts` : une rubrique ne porte que ce que dit son titre. Un réglage nouveau rejoint la rubrique dont il partage le sujet, pas « Mise en route ».

`shared.tsx`, `FineTuning.tsx` et `FormOptions.tsx` regroupent les éléments communs (sections repliables, sélecteur de personne, règle d’enregistrement des réglages). Le miroir lui-même est `web/components/Mirror.tsx`, avec l’orbe (`Orb.tsx`) et les informations permanentes (`AmbientModules.tsx`).

## Conventions

- **TypeScript strict** (`tsconfig.json` : `strict`, `noUncheckedIndexedAccess`, `noUnusedLocals`, `noUnusedParameters`). `npm run check` doit passer.
- **Formatage** : `npm run format` avant de valider ; la vérification automatique lance `npm run format:check`. Prettier ne touche ni `docs/` ni `schemas/` (`.prettierignore`).
- **Textes en français**, pour l’interface, les messages d’erreur, les journaux lisibles et la documentation. Phrases courtes, sans tiret long. Le miroir est visible de tous : les raisons qu’il affiche quand il ne répond pas ne citent jamais de prénom (`shared/readiness.ts`).
- **Noms des outils vocaux** : `<module>__<outil>`, avec deux tirets bas (par exemple `weather__read`, `vision__look`, `memory__recall`). L’identifiant d’un module respecte `^[a-z][a-z0-9_]{0,31}$`. Voir [la référence des modules](../modules/reference.md).
- **Migrations SQLite** : la liste `migrations` de `server/storage.ts` est définitive. Une migration publiée n’est jamais modifiée ; la suivante s’ajoute à la fin. Écrivez-la rejouable (`CREATE TABLE IF NOT EXISTS`, `INSERT OR IGNORE`) et donnez des valeurs par défaut qui gardent le comportement existant. Le serveur copie la base avant de migrer (`server/backups.ts`).
- **Contrats** : un format échangé entre parties a son schéma dans `schemas/` et un exemple dans `schemas/examples/`. Le serveur valide toujours ce qu’il reçoit, même si le modèle est déjà contraint.
- **Secrets.** Ne renvoyez aucune clé complète au client et ne la journalisez pas. Les valeurs de `SecretStore` saisies dans l’administration passent avant l’environnement. Le mot de passe défini dans l’administration ou avec `npm run password` est conservé sous forme d’empreinte. Voir [Accès et secrets](architecture.md#sécurité).
- **Droits.** Pour les outils et les données personnelles, utilisez `controller.dataProfile()` et les contrôles du service concerné. Le prénom visible peut correspondre à une voix encore en attente de confirmation. Voir [Identité et droits](architecture.md#identité-et-droits).

## Vérification automatique

Le [workflow de vérification](../../.github/workflows/check.yml) s’exécute pour les demandes de fusion et les envois sur `main` ou `beta`. Il comprend trois tâches.

- **check** exécute sous Ubuntu `npm ci`, `npm run format:check`, `npm test`, `npm run build`, l’installation de Chromium et `npm run test:e2e`.
- **windows-scripts** vérifie sous Windows les scripts PowerShell et la gestion du catalogue avec `node --import tsx --test tests/scripts.test.ts tests/module-store.test.ts`.
- **perception** installe les dépendances Python 3.12 sous Ubuntu, lance les tests de `tests/python` et vérifie les scripts avec `shellcheck -x scripts/*.sh tests/scripts-linux.sh`.

Les mêmes commandes se lancent en local : voir [Tests et recette](tests-et-recette.md).

## Mettre à jour la documentation

La documentation cite les libellés de l’interface tels qu’ils s’affichent, sous la forme « Rubrique → Carte → Réglage ». Quand vous renommez une rubrique, une carte, un réglage ou un bouton :

- cherchez l’ancien libellé dans `docs/` et dans les fiches `addons/*/README.md`, puis corrigez chaque page, en particulier [l’administration](../utilisation/administration.md) ;
- vérifiez aussi les chemins de documentation cités par le code (`shared/readiness.ts`, les scripts, `.env.example`) ;
- notez le changement visible dans `CHANGELOG.md`.

Une page décrit l’état actuel, sans date ni historique. Une valeur par défaut ou une plage se recopie depuis le code qui la définit (`shared/*.ts`, `server/config.ts`, `server/storage.ts`).

## Voir aussi

- [Architecture](architecture.md)
- [Tests et recette](tests-et-recette.md)
- [Les prompts](prompts.md)
- [Vérification de GPT-Live, Grok et Mistral](fournisseurs-vocaux.md)
- [Feuille de route](feuille-de-route.md)
- [Référence des modules](../modules/reference.md)
- [Configuration](../reference/configuration.md)
- [Contribuer](../../CONTRIBUTING.md)
