# Tests et recette

Cette page explique comment vérifier une modification de Cornelius : les tests automatiques à lancer sur un poste de développement, puis la recette manuelle sur le miroir réel et les critères qui décident d’une livraison. Elle s’adresse aux personnes qui modifient le code ou qui valident une installation.

## Tests automatiques

Les suites du dépôt utilisent des bases SQLite en mémoire ou temporaires, des fournisseurs de test et des périphériques simulés. Aucune clé réelle n’est nécessaire. [Préparez Node.js et Python](README.md#environnement) avant de commencer. Les essais sur les services réels relèvent de la [recette sur le matériel](#recette-sur-le-matériel).

| Commande | Ce qu’elle vérifie |
|---|---|
| `npm test` | Tests TypeScript du serveur, des règles partagées, de l’audio du navigateur et des modules (`tests/*.test.ts`, `addons/*/*.test.ts`). |
| `npm run check` | Types TypeScript, sans compiler. |
| `npm run format:check` | Formatage Prettier. Corrigez avec `npm run format`. |
| `npm run build` | Types puis compilation de l’interface dans `dist/web`. |
| `npm run test:e2e` | Parcours dans un vrai navigateur (Chromium) contre un serveur de test. |

Installez [Chromium](#tests-navigateur) une première fois. Ensuite, lancez la vérification TypeScript dans l’ordre du [workflow](../../.github/workflows/check.yml).

```sh
npm run format:check
npm test
npm run build
npm run test:e2e
```

Le workflow exécute aussi `node --import tsx --test tests/scripts.test.ts tests/module-store.test.ts` sous Windows. Ces tests vérifient les scripts PowerShell, les versions proposées et le lancement d’une mise à jour simulée. La branche de test qui utilise `/proc` s’exécute sous Linux. `tests/documentation.test.ts` contrôle les destinations locales des liens Markdown et `tests/scripts.test.ts` vérifie que chaque script figure dans l’index.

Un seul fichier de test se lance avec `npx tsx --test`, un seul parcours navigateur avec `npx playwright test` :

```sh
npx tsx --test tests/memory.test.ts
npx playwright test tests/e2e/memory.spec.ts
```

### Tests navigateur

Installez Chromium une fois pour Playwright (sous Linux, `--with-deps` ajoute les bibliothèques du système) :

```sh
npx playwright install chromium
```

`npm run test:e2e` démarre un serveur dédié (`playwright.config.ts`) sur le port 3101, avec base en mémoire et mot de passe de test. L’accès réseau local, la découverte mDNS et la recherche de mises à jour sont désactivés. Le catalogue des modules utilise un répertoire temporaire. Les tests se connectent avec `login(page, '/admin#…')` de `tests/e2e/env.ts`. **Lancez `npm run build` après chaque modification de l’interface** car ce serveur sert les fichiers compilés. Si le port est occupé, choisissez-en un autre.

```sh
CORNELIUS_E2E_PORT=3199 npm run test:e2e
```

```powershell
$env:CORNELIUS_E2E_PORT = 3199; npm run test:e2e
```

Les résultats et les captures d’écran des parcours vont dans `.local/` (ignoré par git). Ces parcours n’empruntent pas le proxy de développement. Pour vérifier ce dernier, lancez [Vite](README.md#lancer-en-développement) et contrôlez les connexions WebSocket du navigateur sur son port.

### Tests Python

Les tests de la perception, de la caméra du navigateur, de la vision, du mot d’appel, des empreintes vocales et de l’installation des modèles sont dans `tests/python`. Utilisez l’environnement Python 3.12 de la perception.

```sh
.venv/bin/python -m unittest discover -s tests/python -p "test_*.py" -v
```

```powershell
.venv\Scripts\python.exe -m unittest discover -s tests/python -p "test_*.py" -v
```

### Scripts d’installation et de mise à jour

`npm test` inclut `tests/scripts.test.ts`. Il vérifie le [guide des commandes](../../scripts/README.md), la conservation de `.env` et le contrôle de santé du serveur. Sous Windows, il vérifie aussi la sélection des processus et des versions par PowerShell. Sous Linux, il lance `tests/scripts-linux.sh` avec des commandes simulées dans un dossier temporaire. Faites la vérification ciblée sur chacun des deux systèmes.

```sh
npx tsx --test tests/scripts.test.ts
```

La vérification automatique utilise Ubuntu et contrôle les scripts shell avec `shellcheck -x scripts/*.sh tests/scripts-linux.sh`. Elle installe ShellCheck avec `python -m pip install shellcheck-py==0.11.0.1`. La tâche `windows-scripts` vérifie les scripts PowerShell et le catalogue sous Windows.

Le générateur du mot d’appel est un projet séparé, avec ses propres tests : [wakeword-generator](https://github.com/lfpoulain/wakeword-generator).

## Organisation de tests/

| Dossier ou fichier | Contenu |
|---|---|
| `tests/*.test.ts` | Un fichier par sujet : `controller`, `live`, `api`, `storage`, `backups`, `memory*`, `vision`, `image-generation*`, `home-assistant*`, `agents*`, `addons*`, `actions*`, `opening`, `readiness`, `audio*`… |
| `tests/helpers/` | Faux serveurs Home Assistant et Hermes ; `demo-addon/`, module de démonstration des tests. |
| `tests/e2e/` | Parcours Playwright (`*.spec.ts`) ; `env.ts` fixe le port et le dossier des captures. |
| `tests/e2e/modules/` | Seul dossier de modules externes des parcours. `formulaire` exerce les listes déroulantes et répétées, `lecteur_demo` le lecteur audio. Un dépôt `cornelius-modules` voisin n’intervient pas. |
| `tests/python/` | Tests `unittest` de `perception/` et `image_generation/`. |
| `tests/recette/protocol.json` | Protocole de la recette manuelle (questions, interruptions, nombre d’approches et de passages). |
| `addons/<id>/*.test.ts` | Tests propres à un module livré, lancés par `npm test`. Ceux des modules externes : `npm run test:modules`. Les deux s’écrivent avec `createTestModule` de `#cornelius/testing` ([référence](../modules/reference.md#tester-un-module)). |

Tests ciblés par fonction :

| Fonction | Tests TypeScript | Parcours navigateur |
|---|---|---|
| Mise en route et clés | `tests/readiness.test.ts`, `tests/secrets.test.ts`, `tests/admin-password.test.ts` | `tests/e2e/getting-started.spec.ts`, `tests/e2e/secrets.spec.ts` |
| Voix et serveurs | `tests/voice-provider.test.ts`, `tests/voice-grok.test.ts`, `tests/voice-mistral.test.ts`, `tests/localive-admin.test.ts`, `tests/localive-migration.test.ts`, `tests/live-endpoint.test.ts`, `tests/custom-provider.test.ts` | `tests/e2e/voice-providers.spec.ts`, `tests/e2e/localive.spec.ts`, `tests/e2e/audio-latency.spec.ts` |
| Profil autorisé et caméra du navigateur | `tests/data-profile-gating.test.ts`, `tests/browser-camera.test.ts`, `tests/controller.test.ts` | `tests/e2e/browser-camera.spec.ts`, `tests/e2e/mirror.spec.ts` |
| Catalogue et modules | `tests/module-store.test.ts`, `tests/addons-api.test.ts` | `tests/e2e/modules.spec.ts`, `tests/e2e/addons.spec.ts` |
| Mise à jour et rechargement du miroir | `tests/scripts.test.ts`, `tests/module-store.test.ts`, `tests/web-build.test.ts` | `tests/e2e/diagnostic.spec.ts`, `tests/e2e/mirror.spec.ts` |
| Lecteur et annonces | `tests/player-outputs.test.ts`, `tests/player.test.ts`, `tests/announce.test.ts` | `tests/e2e/player.spec.ts`, `tests/e2e/mirror.spec.ts` |
| Home Assistant | `tests/home-assistant.test.ts`, `tests/home-assistant-api.test.ts`, `tests/addons-live.test.ts` | `tests/e2e/home-assistant.spec.ts` |
| Agents Hermes | `tests/agents.test.ts`, `tests/agents-api.test.ts`, `tests/live.test.ts` | `tests/e2e/agents.spec.ts` |
| Mémoire | `tests/memory.test.ts`, `tests/memory-api.test.ts`, `tests/memory-extractor.test.ts` | `tests/e2e/memory.spec.ts` |
| Ouverture et écoute | `tests/opening.test.ts`, `tests/controller.test.ts`, `tests/listening-settings.test.ts` | `tests/e2e/session-mode.spec.ts`, `tests/e2e/listening-settings.spec.ts` |
| Vision | `tests/vision.test.ts` | `tests/e2e/vision.spec.ts` |
| Génération d’images | `tests/image-generation.test.ts`, `tests/image-generation-runtime.test.ts`, `tests/image-illustration.test.ts` | `tests/e2e/image-generation.spec.ts` |

## Recette sur le matériel

La [préparation de la V1](preparation-v1.md) demande de distinguer résultats automatiques et mesures réelles. Préparez le verre, la caméra, le micro, les haut-parleurs et le réseau prévus. Lancez le serveur et la perception avec [l’installation Linux](../installation/linux.md) ou [Windows](../installation/windows.md). Configurez un [fournisseur vocal](../fonctionnalites/fournisseur-vocal.md) et activez la voix sur le miroir. Les appels réels peuvent être facturés.

### Vérifications avant la recette

| Situation | Résultat à vérifier |
|---|---|
| Installation neuve puis mise à jour d’une copie de test | Comparer les réglages, profils et données avant et après redémarrage. Vérifier le refus d’une mise à jour sur fichiers suivis modifiés. Sur `main`, une préversion ne doit pas être proposée comme version stable. |
| Ouverture au regard | Tester le parcours sans modèles vocaux sur une machine avec caméra. Le mot d’appel et les empreintes doivent rester facultatifs. |
| Mot d’appel seul | Installer avec `--wake` ou `-Wake`, choisir « Cornelius » dans **Quand il écoute** et vérifier l’ouverture sans empreinte. En cas de modèle absent, vérifier l’indication d’indisponibilité. |
| Identification de la voix | Installer avec `--voice` ou `-Voice` seul. Enregistrer une voix de test, puis vérifier les [droits du profil](architecture.md#identité-et-droits) avec et sans confirmation par la caméra. |
| Autre voix dans la pièce | Avec deux volontaires et des phrases neutres, faire ouvrir la conversation par A. Faire parler B pendant une pause, puis en même temps que A. Refaire avec « oui » et « stop ». Relever ce que reçoit le serveur de test et vérifier que le profil ne bascule pas sur B. La [reconnaissance actuelle](../fonctionnalites/reconnaissance-de-la-voix.md) ne filtre pas le son de B. |
| Localive | Vérifier un serveur sans jeton puis avec jeton. Comparer les noms des deux voix au serveur et écouter chacune. Vérifier la suppression du jeton et le maintien de la mémoire choisie. Refaire avec l’ancien réglage OpenAI et un serveur Live compatible. |
| Sélection de la voix | Essayer séparément OpenAI, Mistral et xAI. Enlever la clé du fournisseur choisi dans un environnement isolé sans clé de repli dans `.env`. Vérifier le diagnostic et l’absence de bascule sur une autre voix. |
| Serveurs personnalisés | Utiliser des serveurs de test et des clés factices distinctes. Vérifier la priorité des adresses Live et la séparation entre conversation, extraction de souvenirs et images. Contrôler le secours de mémoire désactivé puis configuré. |
| Vite et interface compilée | Vérifier `/events`, `/wake-audio` pour le mot d’appel, `/audio` avec Live, `/voice-audio` avec Mistral ou xAI et `/camera-stream` avec la caméra du navigateur. Tester aussi un port serveur différent de 3000. |

### Recette guidée

```sh
npm run recette
```

Le script déroule le protocole de `tests/recette/protocol.json` et attend votre validation entre chaque étape : 20 approches, 50 questions, 20 interruptions et 50 passages de tiers. Il ne produit aucun son et ne pilote ni la caméra ni la session : c’est vous qui vous approchez et posez les questions à voix haute, le serveur ouvre et ferme la conversation selon votre présence réelle.

| Option | Effet |
|---|---|
| `--list` | Affiche le protocole sans le dérouler. |
| `--questions N` | Limite le nombre de questions. |
| `--interruptions N` | Limite le nombre d’interruptions. |
| `--approaches N` | Limite le nombre d’approches. |
| `--passages N` | Limite le nombre de passages de tiers. |

Les options passent après `--` :

```sh
npm run recette -- --list
npm run recette -- --questions 5 --interruptions 2 --approaches 3 --passages 3
```

La compréhension (question entièrement comprise ou non) se compte à la main pendant la recette.

### Mesures

Le serveur et le miroir enregistrent leurs mesures dans le journal `data/logs/cornelius.log`. Après la recette, ou après quelques conversations réelles :

```sh
npm run mesures
npm run mesures -- chemin/vers/cornelius.log
```

Le rapport donne un tableau des critères de livraison (réactivité, interruption, affichage, présence) et le détail des étapes, avec médiane et 95e centile :

| Mesure | Début → fin |
|---|---|
| `detection_admission` | Première observation reçue par le serveur → conversation admise |
| `admission_pret` | Admission → session prête (média et contrôle de session établis selon le transport) |
| `detection_pret` | Première observation → session prête |
| `wake_pret` | Mot d’appel détecté → session prête |
| `audio_microphone` | Attente du micro après le début de la préparation |
| `audio_preparation_locale` | Début de la session dans le navigateur → offre et traitement audio prêts |
| `audio_reponse_serveur` | Envoi de l’offre → réponse du serveur |
| `audio_webrtc_connecte` | Début de la session dans le navigateur → WebRTC connecté |
| `audio_openai` | Envoi de l’offre → `session.started` |
| `audio_demarrage` | Début de la session dans le navigateur → `session.started` |
| `audio_preparation_reutilisee` | Préparation locale réutilisée (1) ou non (0) |
| `vision_scene`, `vision_tool`, `vision_echec` | Durée d’une analyse d’ouverture, d’une question visuelle, ou échec et sa raison |

Les mesures `audio_*` ci-dessus proviennent du parcours WebRTC dans `web/audio/session.ts`. `audio_openai` conserve son nom historique même pour un serveur Live compatible. L’absence de ces mesures sur un flux PCM ne vaut pas une durée de zéro. Notez le fournisseur et le transport avec chaque série.

Les mesures de détection ne concernent que la première admission d’un cycle de présence. Elles comprennent les attentes d’identification, d’autorisation ou de déblocage : pour comparer des vitesses, faites les essais avec le même réglage d’ouverture.

## Critères de livraison

Une version se livre quand ces critères passent sur le matériel final :

| Domaine | Critère |
|---|---|
| Compréhension | Au moins 49 questions sur 50 comprises entièrement, prononcées après « prêt », aux distances et dans le bruit prévus. |
| Réactivité | Sans outil réseau, première information utile moins de 2 s après la fin de la question dans au moins 95 % des cas. |
| Interruption | Réponse coupée en moins de 500 ms dans au moins 19 interruptions sur 20, sans perdre la demande. |
| Présence | Au moins 19 engagements corrects sur 20 approches ; au plus 1 ouverture injustifiée sur 50 passages de tiers. |
| Affichage | 30 images par seconde visées sous charge ; la vision ne bloque pas la voix. |
| Profils et mémoire | Aucune donnée, carte ou écriture attribuée au mauvais profil dans les scénarios ci-dessous. |
| Commandes | Aucun effet en double après un événement répété ou une reconnexion ; un résultat incertain est signalé. |

Une connexion qui dépasse 5 s est arrêtée (« Connexion trop longue. Réessayez. ») et comptée à part.

**Ne pas modifier `perception/requirements.txt`** tant que des foyers sont encore en 0.5.0. C’est leur ancien script qui fait la mise à jour. Sous Windows avec une carte graphique, il s’arrête et revient en arrière dès que ce fichier a changé.

Scénarios à jouer :

1. Changement de personne pendant une réponse, une carte et une extraction de mémoire lente.
2. Deux personnes, choix explicite d’un profil, puis départ de la personne choisie.
3. Caméra ou détection de parole bloquée, miroir fermé, connexion au fournisseur vocal perdue puis rétablie. Vérifier aussi la fermeture après perte de présence dans les modes qui dépendent de la caméra.
4. Fermeture non confirmée par le fournisseur puis redémarrage. Aucune conversation ne doit rester bloquée.
5. Première collecte d’un module en erreur, cache expiré, deux sources simultanées.
6. Commande HTTP envoyée mais réponse perdue ; confirmation devenue invalide.
7. Vision lente ou périmée.
8. Suppression d’un profil : ses données, ses cartes et ses commandes ne reviennent pas.
9. Voix reconnue avec **La voix ouvre, la caméra confirme**, visage absent puis différent. Aucun accès aux données personnelles. Refaire le test après une reprise de session, puis avec le bon visage.
10. Annonce de test pendant une conversation et services IA bloqués pendant l’attente. Vérifier que le miroir garde le silence et que le lecteur retrouve son volume.
11. Satellite sans profil puis avec un profil de test. Vérifier les droits de la pièce et le refus d’un satellite anonyme quand l’ouverture est réservée aux membres.
12. Publier localement une nouvelle interface sur la copie de test pendant une lecture audio, une sonnerie ou un enregistrement de voix. Vérifier que le miroir attend la fin de l’activité pour se recharger.

L’état de la recette est suivi dans la [feuille de route](feuille-de-route.md).

## Voir aussi

- [Développer Cornelius](README.md)
- [Architecture](architecture.md)
- [Feuille de route](feuille-de-route.md)
- [Dépannage](../utilisation/depannage.md)
- [Le GPU](../installation/gpu.md)
