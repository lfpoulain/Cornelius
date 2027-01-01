# Architecture

Cette page décrit comment Cornelius est construit aujourd’hui : les parties qui tournent sur la machine, le déroulement d’une conversation, l’état partagé, les données gardées et la façon dont le système résiste aux pannes. Elle s’adresse aux personnes qui lisent ou modifient le code. Les fonctions vues par l’utilisateur sont expliquées dans les pages [Fonctionnalités](../README.md).

## Vue d’ensemble

```mermaid
flowchart LR
  P[Perception Python : caméra, visages, parole, vision] <-->|WebSocket /perception| S[Serveur Node : état, droits, outils]
  B[Navigateur : miroir et administration] <-->|HTTP et WebSocket /events| S
  B -->|/audio, /wake-audio, /camera-stream| S
  B <-->|WebRTC| L[OpenAI GPT Live, Localive ou serveur Live compatible]
  S <-->|contrôle de la session| L
  L <-->|délégation de recherches et actions| S
  B <-->|PCM /voice-audio| S
  S <-->|WebSocket vocal| V[Mistral Voxtral 3 ou xAI Grok Voice]
  S <-->|/satellite| A[Satellite audio]
  S <-->|WebSocket /image-generation| I[Worker d’images Python]
  S <--> D[(SQLite)]
  S <--> E[Services externes : météo, transports, Home Assistant, Hermes, commandes HTTP]
```

| Partie | Code | Rôle |
|---|---|---|
| Serveur | `server/` (Node.js, Fastify) | Décide de l’ouverture, du profil autorisé et des outils. Sert le miroir et l’administration en HTTP local et, par défaut, en HTTPS sur le réseau local. |
| Miroir | `web/components/Mirror.tsx` | Orbe, cartes, informations permanentes, micro, haut-parleurs et éventuellement caméra du navigateur. |
| Administration | `web/components/Admin.tsx` | Page protégée par mot de passe : réglages, personnes, modules, diagnostic. |
| Perception | `perception/worker.py` | Processus Python lancé par les scripts ou par systemd. Il traite la caméra, les visages (YuNet et SFace), la parole (Silero) et, en option, le mot d’appel (openWakeWord), les empreintes vocales (CAM++) et la description de la scène (LFM3-VL-2B). |
| Worker d’images | `image_generation/worker.py` | Processus Python facultatif pour la génération locale, lancé et surveillé par `server/image-generation-runtime.ts`. |

Le contrôleur applique les règles d’accès à chaque interaction. Les observations de la caméra et du micro arrivent de la perception. Les demandes d’outil viennent du modèle. Le serveur peut refuser une demande même si l’outil figurait dans la configuration de la session.

## Cycle d’une conversation

1. **Déclenchement.** Pour la caméra, la perception vise dix observations par seconde. Le contrôleur (`server/controller.ts`) confirme la présence, l’identité et le regard avec les délais de `shared/presence-timings.ts`. Avec le mot d’appel, la détection locale signale « Cornelius » au serveur.
2. **Admission.** Pour une ouverture automatique sur le miroir, le contrôleur vérifie les conditions d’ouverture, la disponibilité du fournisseur choisi et le signal `media_ready` du navigateur. Les satellites ont [leur propre admission](#satellites-audio).
3. **Connexion.** Le serveur ouvre la session chez le [fournisseur vocal](../fonctionnalites/fournisseur-vocal.md) choisi. Le navigateur du miroir ne reçoit pas la clé. Les deux transports possibles sont détaillés ci-dessous.
4. **Écoute.** Avec WebRTC, le serveur attend `session.started` et le signal de connexion du média. Dans le transport PCM, `session.started` valide à la fois le canal et le média. L’orbe passe alors à l’écoute. Le micro traité sert aussi à la détection locale de parole.
5. **Réponses.** La configuration initiale (`server/live/configuration.ts`) décrit la personnalité, le contexte et les outils autorisés. Pour une météo, un souvenir ou une commande, le serveur vérifie les droits et la conversation avant d’exécuter l’outil. `server/live/transport.ts` peut actualiser le contexte pendant la session. Une délégation Live accepte au plus 32 appels d’outil.
6. **Fermeture.** Le contrôleur ferme la session au départ dans les modes qui suivent la présence, en fin de conversation, à l’arrêt manuel ou en cas de panne bloquante. Il borne l’attente de confirmation, retire les cartes temporaires et invalide les résultats tardifs.
7. **Après.** Quand le profil et les réglages l’autorisent, l’[extraction de mémoire](#mémoire) s’effectue après la conversation, sans bloquer la voix.

Chaque conversation porte un identifiant d’interaction, une époque de profil et une version de contexte. Un résultat d’outil, une capture ou une carte qui ne correspond plus à ces trois valeurs est ignoré.

### Transport de la voix sur le miroir

| Fournisseur | Liaison | Clé lue par le serveur |
|---|---|---|
| OpenAI GPT Live ou serveur Live compatible | Le navigateur transmet l’offre WebRTC par `POST /api/media/offer`. Le serveur ouvre son canal de contrôle (`server/live/gateway.ts`). Le navigateur échange le son directement avec le serveur Live et confirme sa connexion par `POST /api/media/status`. | `OPENAI_API_KEY` |
| Localive | Même contrat Live sur WebRTC ou WebSocket. La voix utilise l’identifiant natif `female` ou `male`. | `LOCALIVE_API_KEY` facultatif |
| Mistral Voxtral 3 ou xAI Grok Voice | Le navigateur échange le son PCM avec Cornelius sur `/voice-audio`. `server/hardware.ts` et `server/voice/` relaient le flux et les appels d’outils. Ces fournisseurs appellent directement les outils, sans délégation Live. | `MISTRAL_API_KEY` ou `XAI_API_KEY` |

`server/voice/selection.ts` choisit la passerelle et la clé. Avec l’option OpenAI, l’adresse enregistrée dans l’administration prévaut sur `CORNELIUS_LIVE_BASE_URL`, puis sur l’adresse OpenAI par défaut. Cette destination reçoit `OPENAI_API_KEY`. Avec Localive, l’adresse, le jeton et la voix sont indépendants. Mémoire et images gardent leurs propres services.

`server/voice/admin.ts` expose les routes de réglage. Sur `/api/admin/localive`, GET lit le réglage, POST vérifie une adresse sans l’enregistrer et PUT vérifie puis enregistre le fournisseur, l’adresse et la voix ensemble. Le contrôle utilise `GET /v1/models` et, si possible, `GET /health` sans jeton. L’administration ne reçoit jamais la clé ni la réponse brute. Le blocage IA, un changement de jeton ou de fournisseur invalide une vérification en cours.

## Identité et droits

- `controller.activeProfile()` fournit le prénom et le style de la conversation. Une voix reconnue peut déjà donner ce prénom à l’écran.
- `controller.dataProfile()` détermine à quel profil les outils personnels peuvent accéder. L’état publié expose `dataProfileId`. Avec **La voix ouvre, la caméra confirme**, ce profil reste nul tant que le visage correspondant n’est pas confirmé. Sans cette option, une voix reconnue peut donner accès au profil.
- `controller.memoryProfileId()` exige en plus, sur le miroir, une observation brute de moins de 2 s, une caméra en bon état, une présence et une seule personne dont le visage correspond au profil. Un prénom ajouté pour l’affichage ou la voix seule ne suffit pas. Sur un satellite, le profil est celui rattaché à sa pièce. Le service de mémoire vérifie encore le consentement et la version des données.

Les tests `tests/data-profile-gating.test.ts`, `tests/controller.test.ts` et `tests/memory.test.ts` couvrent ces distinctions. Vérifiez le profil autorisé aussi lors d’un changement de personne et au retour d’un outil lent.

## Ouverture de la conversation

Dans **Quand il écoute**, on choisit le déclencheur et les personnes admises. `shared/opening.ts` traduit les réponses en réglages internes et relit les anciennes combinaisons. Ce tableau décrit le fonctionnement sans l’option `cameraOnWake`.

| Ce qui ouvre | Qui | Étape interne | Champ `knownPeopleOnly` | Mot d’appel | Caméra en veille |
|---|---|---|---|---|---|
| présence | tout le monde | 1 | non | non | allumée |
| présence | membres | 2 | non | non | allumée |
| regard | tout le monde | 3 | non | non | allumée |
| regard | membres | 3 | oui | non | allumée |
| « Cornelius » | tout le monde | 4 | non | oui | allumée si `recognizeVoice` est actif, éteinte sinon |
| « Cornelius » | membres | 2 | non | oui | allumée |

Avec `cameraOnWake`, le mot d’appel utilise l’étape 4 et la caméra est éteinte en veille, pour les deux publics. En accès réservé aux membres, `knownPeopleOnly` est activé. Si la voix n’est pas reconnue, le contrôleur laisse 6 s à la caméra pour identifier un membre avant d’ouvrir.

Le champ historique `recognizeVoice` (`voiceRecognition` dans les réglages et l’état) commande la recherche d’un **visage** en mode vocal. Les empreintes vocales sont facultatives et se gèrent dans **Membres du foyer**. Le [guide des scripts](../../scripts/README.md) distingue l’installation du mot d’appel et celle de la reconnaissance de la voix.

Les quatre étapes correspondent à `SessionMode` dans `shared/types.ts` et à `session_mode` en base.

| Étape | Nom interne | Ouverture |
|---|---|---|
| 1 | dès la détection | Dès qu’une personne est présente, même inconnue. Si elle est reconnue ensuite, le serveur met à jour les outils de la session sans la recréer et peut ajouter l’accueil par le prénom. Passer ensuite à une autre personne ferme la session. |
| 2 | à l’identification | Quand une personne reconnue est présente de façon stable, avec le mot d’appel si celui-ci est exigé. |
| 3 | à l’engagement | Quand la personne regarde le miroir et satisfait la restriction éventuelle aux membres. Sans profil reconnu, seuls les droits du foyer s’appliquent. |
| 4 | au mot d’appel | « Cornelius » ouvre sous les conditions ci-dessus. Avec `voiceRecognition`, une personne seule reconnue dans les 8 s suivant la première image valide peut rejoindre une conversation encore sans profil. |

Par défaut, le regard ouvre la conversation pour tout le monde (étape 3). En mode vie privée, un groupe détecté empêche l’admission. Deux images consécutives avec plusieurs personnes ferment la conversation. À l’étape 4, cette fermeture concerne une conversation rattachée à un profil. Un arrêt manuel reste actif jusqu’à **Démarrer** ou au mot d’appel. Voir [Ouverture et présence](../fonctionnalites/ouverture-et-presence.md).

## État diffusé et WebSocket

Les commandes et les réglages passent par HTTP (`/api/...`, `/api/admin/...` pour l’administration). Les changements d’état passent par le WebSocket `/events` :

- le serveur envoie l’état complet à la connexion, puis chaque changement, avec un numéro de séquence ; un trou dans la séquence impose de relire l’état complet (`GET /api/state`) ;
- un signal léger part chaque seconde pour confirmer que le serveur vit ;
- l’administration (`/events?role=admin`) reçoit en plus l’état des périphériques (`devices`) ; le miroir ne reçoit jamais de réglage réservé ni de secret.

Dans le code, le rôle `kiosk` désigne la page du miroir. Un seul miroir pilote la présence du navigateur : ouvrir le miroir dans un autre onglet ferme le WebSocket du précédent (« Miroir ouvert dans un autre onglet »). Une reconnexion de la même page, reconnue par son identifiant envoyé avec `media_ready`, garde la conversation en cours ; le média ne passe pas par ce WebSocket. Le miroir prouve qu’il vit par des pings ; s’il disparaît plus de 5 s, la conversation du miroir se ferme. Une conversation sur un satellite continue.

Le [proxy de développement](README.md#lancer-en-développement) relaie `/events` et les quatre flux du navigateur.

| WebSocket | Usage |
|---|---|
| `/wake-audio` | Micro du miroir en veille pour chercher « Cornelius » localement. |
| `/audio` | Copie du micro d’une conversation WebRTC pour la perception. |
| `/voice-audio` | Micro et retour audio de Mistral ou xAI. Cornelius transmet aussi le micro à la perception. |
| `/camera-stream` | Images du miroir autorisé et actif quand la caméra du navigateur est sélectionnée. |

Les processus Python se connectent directement au serveur HTTP local. `/perception` exige `CORNELIUS_PERCEPTION_TOKEN` et `/image-generation` utilise son propre jeton. Les satellites utilisent `/satellite`.

## Contrats

Les formats échangés entre les parties ont leur schéma JSON dans `schemas/` (cartes, instantanés de modules, observations de présence et de vision, outils de vision et d’images, propositions de mémoire, informations permanentes) et un exemple valide dans `schemas/examples/`. `shared/validation.ts` compile ces schémas ; le serveur valide ce qu’il reçoit du navigateur, de la perception, des modules et du modèle, même quand le modèle est déjà contraint par le schéma de l’outil. Les types partagés par le serveur et l’interface sont dans `shared/`.

## Persistance et sauvegardes

`server/storage.ts` ouvre la base SQLite (`data/cornelius.sqlite` par défaut, variable `CORNELIUS_DATABASE`) avec les clés étrangères, le journal WAL et `secure_delete`. Elle contient notamment les profils, les signatures faciales et vocales, les préférences, la personnalité, la mémoire, les alarmes, les sources et leurs résultats, les commandes HTTP et leur journal, les connexions aux services et les secrets saisis dans l’administration.

Les migrations forment une liste unique et ordonnée dans `server/storage.ts` ; la version appliquée est `PRAGMA user_version`. Avant de migrer une base existante, le serveur en fait une copie à côté d’elle. `server/backups.ts` ne garde que les deux copies les plus récentes. Supprimer un profil, oublier un visage, une voix ou un souvenir retire aussi la donnée de ces copies (une copie illisible est supprimée) et vide le journal WAL. Il n’existe pas encore de sauvegarde chiffrée ni de restauration (voir la [feuille de route](feuille-de-route.md)).

Hors base, protégez aussi `.env`, les journaux (`data/logs/` par défaut), les images générées (`data/generated-images/`, trois au plus), les dépôts des modules installés (`data/modules/` par défaut) et les modèles (`models/`). Les images de la caméra et les trames audio sont traitées en mémoire.

## Mise à jour du cœur et du miroir

Sur une installation Git, `server/core-update.ts` vérifie les versions, l’état des fichiers suivis et la possibilité d’avancer sans fusion. Sur `main` ou un commit détaché, il cherche un tag stable `vX.Y.Z`. Sur `beta`, il suit la branche distante. L’application Home Assistant suit son propre mécanisme de mise à jour.

L’administration lance [le script du système](../../scripts/README.md) hors du serveur. L’opération laisse un journal dans `data/run/logs/update.log`. Le script écrit le résultat dans `data/run/update-result.json` (`ok`, `message`, `at` en secondes Unix, `from`, `to`). Le retour à un ancien commit ne restaure pas la base SQLite. Pour les essais de migration et de récupération, voir la [préparation de la V1](preparation-v1.md#recette-avant-publication).

`server/web-build.ts` calcule l’empreinte de l’interface compilée. `web/useReloadOnNewBuild.ts` la relit via `/api/health` chaque minute et après un redémarrage. Si elle a changé, le miroir attend la fin de la conversation, de la lecture audio, de l’annonce, de la sonnerie ou de l’enregistrement d’un visage ou d’une voix avant de recharger la page.

## Perception

`perception/worker.py` traite la caméra locale ou les images du navigateur, compare les visages (`vision.py`, `recognition.py`) et guide l’enregistrement d’un visage en cinq positions (`enrollment.py`). `vad.py` mesure la parole. `wake.py` détecte le mot d’appel (`--wake` ou `-Wake`). `speaker.py` peut en plus identifier la personne d’après une empreinte vocale (`--voice` ou `-Voice`, mot d’appel inclus). Ces deux options sont facultatives pour une ouverture au regard.

La boucle vise dix observations par seconde, temps de traitement compris, sans rattrapage en rafale. Le contrôleur vérifie les dates. À partir de 2 s sans observation valide, la présence devient indisponible et les conversations dépendantes de la caméra se ferment.

Les modèles listés dans le manifeste sont téléchargés et vérifiés (empreintes SHA-256 de `perception/models.json`) par `perception/download_models.py`. L’administration lance ce même script pour installer un modèle de vision (`server/model-downloads.ts`), un téléchargement à la fois.

## Satellites audio

Un satellite (firmware ESP-IDF, dépôt séparé) se connecte à `/satellite` (`server/satellites.ts`) après une association par `/satellite/pair` (`server/satellites-pairing.ts`). La découverte utilise mDNS (`server/discovery.ts`). En veille, la perception reçoit un flux par micro. `server/wake-arbiter.ts` départage les appareils qui entendent le même appel.

`controller.satelliteWake()` décide de l’admission sans caméra ni navigateur. Une ouverture réservée aux membres exige un profil rattaché à l’appareil. Le serveur relaie le son entre le [satellite](satellites-protocole.md) (PCM 16 kHz) et le fournisseur vocal. Le miroir n’affiche pas les cartes de cette conversation.

## Vision

La description de la scène est séparée de la reconnaissance des visages. `perception/scene.py` exécute LFM3-VL-2B dans un fil dédié, isolé de la présence et de la parole ; `server/vision.ts` (`VisionBridge`) décide quand demander une description :

- mode `scene` : une analyse 1 s après que la conversation est prête, ajoutée au contexte silencieux du modèle vocal ;
- mode `tool` : seulement quand le modèle appelle `vision__look` avec une question (schéma `schemas/vision-look.schema.json`) ;
- mode `off` : l’outil est retiré, la reconnaissance continue.

Une description vaut 10 s ; l’outil attend au plus 10 s une capture fraîche, sinon il répond que la vision est indisponible. Le modèle vocal ne reçoit que le texte de la description. Les images de la caméra restent sur l’installation. Chaque analyse est journalisée comme mesure, sans son contenu. Voir [Vision locale](../fonctionnalites/vision-locale.md).

## Génération d’images

`server/image-generation.ts` publie les outils `image__generate` et `image__recall`. Le choix du fournisseur d’images est indépendant de la voix. En local, `server/image-generation-runtime.ts` installe `.venv-image` à la demande de l’administration (`image_generation/install.py`) et supervise le worker. Avec OpenAI, la génération utilise `OPENAI_API_KEY` et l’API d’images.

Une seule image se calcule à la fois. Une demande explicite annule celle en cours. Pendant le calcul, l’état du miroir porte `imageGeneration` pour afficher « Image en création ». `server/image-illustration.ts` peut illustrer automatiquement une carte. Voir [Génération d’images](../fonctionnalites/generation-d-images.md).

## Envoi par e-mail

`server/mail.ts` publie l’outil `mail__send` quand l’envoi est prêt (serveur, adresse, mot de passe, au moins un destinataire). Le modèle choisit un nom de la liste ou « moi », jamais une adresse ; le serveur résout la personne qui parle, l’image affichée (carte image de la conversation) ou celle demandée parmi les trois gardées (`ImageGeneration.attachment`), puis envoie par `server/smtp.ts`, un client SMTP sans dépendance (TLS ou STARTTLS obligatoire, AUTH PLAIN ou LOGIN, MIME en base64). Les réglages et les destinataires vivent dans `server/mail-store.ts`, hors de la table des profils diffusée au miroir ; le mot de passe est le secret `CORNELIUS_SMTP_PASSWORD`. Un appel rejoué ne renvoie pas, un envoi coupé après le message est `unknown`, vingt envois par heure au plus. Voir [L’envoi par e-mail](../fonctionnalites/envoi-par-e-mail.md).

## Alarmes, minuteurs et rappels

`server/alarms.ts` tient le planificateur : tout son état est dans la table `alarms` (`next_at`, `state`), lue par `server/alarms-store.ts`, si bien qu’un redémarrage ne perd rien. `tick()`, appelé par l’horloge de `server/app.ts`, fait passer une échéance arrivée à `ringing`, arrête une sonnerie sans réponse après la durée réglée et note `missed` une échéance passée de plus de `ALARM_CATCH_UP_MS` (serveur arrêté, veille) ; une échéance répétée repart pour sa prochaine occurrence et garde la trace dans `missed_at`. Les heures sont murales, dans le fuseau du foyer (`zonedTime`, `nextOccurrence`), changements d’heure compris. `server/alarms-tools.ts` publie `alarms__set`, `alarms__list` et `alarms__cancel` : le modèle donne une heure, une date, un délai ou une durée, le serveur calcule l’échéance et rend `atLocal` et `inWords`, à redire tels quels ; la carte de confirmation vient du serveur. Une personne non reconnue ne crée que des échéances du foyer ; une demande faite sur un satellite garde son identifiant dans `target` : elle y sonne (message `ring`) si ce satellite annonce `features: ["ring"]` et reste connecté, sinon sur le miroir (`Alarms.ringTarget`, `SatelliteHub.syncRing`). `Alarms.mirrorView` projette ce qui sonne dans `MirrorState.alarms` (le texte d’un rappel personnel seulement pour son propriétaire seul et reconnu) ; `web/components/AlarmRinging.tsx` affiche la carte et fait sonner le miroir par `web/audio/alarm-sound.ts`, dans le contexte audio activé par « Activer la voix », volume croissant, et se tait pendant une conversation. Dans une conversation du miroir, `AlarmTools.notices` et `LiveTransport.deliverAlarmNotice` font dire ce qui sonne puis les échéances manquées, une fois chacune (`missed_at` effacé après l’annonce) ; `alarms__respond` arrête ou repousse. La même projection donne les minuteurs, le prochain réveil et les pense-bêtes du jour, filtrés comme les informations permanentes (`ambientProfile`) ; `web/components/AlarmBand.tsx` les affiche au-dessus d’elles et fait défiler le compte à rebours sur l’horloge du serveur. `tick()` republie l’état à minuit, quand « aujourd’hui » change.

## Mémoire

Après une conversation, `server/memory.ts` assemble les paroles autorisées pour la [mémoire du profil](#identité-et-droits) et `server/memory-extractor.ts` demande à un modèle séparé une proposition d’ajouts, de corrections et d’oublis (schéma `schemas/memory-changes.schema.json`). Le serveur vérifie le propriétaire, les preuves et la version, puis applique le lot une seule fois, dans une transaction (`server/memory-store.ts`). L’extraction est abandonnée après 60 s et n’est pas rejouée après un redémarrage. La restitution passe par l’outil `memory__recall`, jamais par un contexte préchargé. Les transcriptions ne sont pas écrites sur disque.

L’extraction se configure indépendamment de la voix dans `custom_provider_preferences` (`server/custom-provider.ts`, `shared/custom-provider.ts`). Elle utilise OpenAI, Mistral ou un serveur de texte compatible. Ce dernier utilise sa propre adresse, son modèle et `CUSTOM_OPENAI_API_KEY`. Il essaie l’API Responses, puis Chat Completions si la première est inconnue.

Le secours du serveur personnalisé est facultatif, désactivé par défaut. Si l’adresse, la clé ou le modèle manquent, `configuredMemoryExtractor()` utilise directement le secours configuré et disponible. Si la requête échoue, `withMemoryFallback` peut y recourir. Une annulation ne déclenche pas ce second envoi. Voir [Qui lit la conversation](../fonctionnalites/memoire.md#qui-lit-la-conversation).

## Modules

Au démarrage, `server/addons/registry.ts` découvre les modules du cœur (`addons/<id>/`), du dépôt externe (`CORNELIUS_MODULES_DIR`) et du catalogue géré par `server/module-store/` (`CORNELIUS_MANAGED_MODULES_DIR`). Voir [les modules](../modules/README.md).

Chaque module importe le contrat par l’alias `#cornelius/addons`, que le registre résout toujours vers le cœur. Son contrat (`shared/addons.ts`, version 1) sépare la collecte réseau (`collect`) de la présentation sans réseau (`present`, et `ambient.present` pour l’affichage permanent). Le cœur (`server/addons/runtime.ts`) garde l’enveloppe : instance et propriétaire, cache du dernier succès, fraîcheur, regroupement des requêtes identiques, annulation. Un module invalide est ignoré sans empêcher les autres de charger. Les outils d’un module s’appellent `<id>__<outil>`. Les commandes HTTP (`server/actions.ts`) sont enregistrées dans l’administration, jamais fournies par le modèle. Détails : [référence des modules](../modules/reference.md).

## Home Assistant et Hermes

`server/home-assistant.ts` se connecte à Home Assistant par son API WebSocket (`server/home-assistant-socket.ts`), lit le catalogue des appareils et publie `home_assistant__control` (lumières et prises autorisées : marche, arrêt, luminosité, couleur et blanc ; modes `input_boolean`, ventilateurs, scripts et scènes autorisés, d’après `HOME_ASSISTANT_CONTROL_DOMAINS`) et `home_assistant__read` (capteurs autorisés), plus `home_assistant__climate` (consigne des thermostats cochés) quand **Régler les thermostats** est activé. Les autorisations et le jeton sont dans `server/home-assistant-store.ts` ; le jeton ne sort jamais du serveur.

Le [lecteur audio](../fonctionnalites/lecteur-audio.md) diffuse sur le miroir ou sur une enceinte `media_player` de Home Assistant autorisée. `server/app.ts` vérifie que la sortie demandée fait toujours partie des enceintes cochées.

`POST /api/announce` permet à une automatisation de faire lire un texte sur le miroir. `server/announce-api.ts` exige le jeton `CORNELIUS_TRIGGER_TOKEN`. `server/announce.ts` vérifie l’activation, le blocage des services IA, la disponibilité du miroir et la prise en charge par le fournisseur. Une annonce attend jusqu’à 30 s la fin d’une conversation puis est abandonnée si celle-ci continue. Le texte ne rejoint pas le contexte de la conversation.

`server/agents.ts` relie un profil à son agent Hermes par HTTP authentifié (`server/hermes-client.ts`). Hermes exécute les tâches, garde ses permissions et leur cycle de vie ; Cornelius ne conserve que la connexion et les références des tâches (`server/agents-store.ts`), pas les messages ni les résultats. Les outils `agents__*` ne sont proposés qu’au profil connecté. Voir [Home Assistant](../fonctionnalites/home-assistant.md) et [Agents Hermes](../fonctionnalites/agents-hermes.md).

## Sécurité

- **Écoute locale et réseau local.** HTTP n’écoute que sur `127.0.0.1` (navigateur de la machine, perception, générateur d’images). Sauf avec `CORNELIUS_LAN=0`, `server/index.ts` ouvre en plus un serveur HTTPS sur toutes les interfaces (`CORNELIUS_HTTPS_PORT`, par défaut `PORT + 443`, soit 3443). Il passe chaque requête et chaque WebSocket au même routage Fastify (`app.routing`, événement `upgrade`). Le crochet `onRequest` de `server/app.ts` refuse une adresse IP publique, un nom d’hôte inconnu (`server/network.ts`, contre le DNS rebinding), la perception et le générateur d’images venus d’ailleurs que la machine, et, pour un autre appareil, l’état, le son et les événements tant qu’il n’a ni session d’administration ni autorisation de miroir (`server/trusted-devices.ts`). Les modifications et les WebSocket exigent une origine connue ou celle de la page elle-même. Les cookies sont `Secure` sur HTTPS.
- **Mot de passe.** Au démarrage, `CORNELIUS_ADMIN_PASSWORD` doit contenir au moins 4 caractères. Le mot de passe initial `cornelius` est refusé à distance. Le mot de passe défini dans **Accès et sécurité** ou avec `npm run password` (8 caractères minimum) est conservé sous forme d’empreinte en base et prévaut sur le fichier. `CORNELIUS_LOGIN_RATE_LIMIT` limite les tentatives (10 par minute par défaut). La session dure une heure, prolongée à chaque requête, et disparaît au redémarrage.
- **Miroir.** La machine est autorisée par défaut. Avec `CORNELIUS_TRUST_LOOPBACK=0`, la boucle locale suit les règles d’accès d’un appareil du réseau. L’autorisation du miroir ne donne aucun droit d’administration.
- **Secrets.** `SecretStore` conserve en base les valeurs enregistrées dans l’administration, prioritaires sur l’environnement. Leur suppression rétablit la valeur de l’environnement si elle existe. Pour reconnaître une valeur déjà stockée, l’administration reçoit ses quatre derniers caractères si elle en compte au moins douze. Une commande HTTP référence un secret par `${secret:NOM}`, lu dans `CORNELIUS_SECRET_<NOM>` au moment de l’envoi. Les journaux masquent les clés et n’enregistrent ni audio, ni image, ni transcription, ni corps de requête.
- **En-têtes.** Le serveur envoie une politique de sécurité du contenu stricte, interdit l’affichage dans un cadre et désactive le cache des réponses d’API.

Voir [Confidentialité](../reference/confidentialite.md).

## Pannes et reprises

| Panne | Comportement |
|---|---|
| Perception arrêtée ou sans observation depuis 2 s | Fermeture aux étapes 1 à 3. À l’étape 4 et sur satellite, la perte de présence seule ne ferme pas la session. Le worker tente de se reconnecter. Processus disparu : le serveur relance celui des scripts (`server/perception-keeper.ts`), systemd et l’add-on relancent le leur. |
| Panne imprévue du serveur | Journalisée, puis relance (`server/lifecycle.ts`), de plus en plus espacée si elle se répète. |
| Lecture caméra ratée | Tolérée 1 s, puis caméra déclarée indisponible et rouverte d’elle-même, toutes les 2 à 15 s. |
| Miroir fermé ou injoignable | Conversation du miroir fermée après 5 s sans signe de vie. |
| Liaison du miroir muette | Aucun message depuis 10 s : la page remplace son WebSocket (`web/useMirror.ts`). |
| Erreur d’affichage | Message, puis rechargement de la page après 15 s (`web/components/ErrorBoundary.tsx`). |
| Coupure WebRTC brève | Tolérée 5 s. |
| Connexion vocale trop longue ou refusée | Abandon après 5 s. `session.failure` garde la raison jusqu’à l’ouverture suivante : une phrase sur le miroir, le détail dans l’administration. |
| Fermeture non confirmée par le fournisseur | Après 5 s, le contrôleur revient au repos ; une nouvelle conversation peut s’ouvrir. |
| Vision lente ou en panne | La conversation continue ; l’outil répond que la vision est indisponible. |
| Service externe en panne | Dernier résultat gardé, daté et signalé périmé ; une erreur ne vaut jamais « aucune donnée ». |
| Commande HTTP sans réponse | État `unknown`, jamais répétée automatiquement. |
| Redémarrage du serveur | Sessions d’administration fermées, cartes et images effacées, fraîcheur recalculée ; l’arrêt manuel et le blocage des services IA sont conservés. |

Une modification du contexte actif (par exemple, la personnalité, les repères, la mémoire ou les autorisations Home Assistant) peut déclencher `controller.restart()`. Le contrôleur ferme la conversation du miroir puis tente de la reprendre avec la nouvelle configuration, même si le mot d’appel est exigé. Le profil provisoire garde ses restrictions. Les satellites demandent un nouvel appel. Modifier une source de module ou une commande HTTP ne force pas cette reprise (voir la [feuille de route](feuille-de-route.md#mise-à-jour-des-outils-pendant-une-conversation)).

## Voir aussi

- [Développer Cornelius](README.md)
- [Préparation de la V1](preparation-v1.md)
- [Tests et recette](tests-et-recette.md)
- [Les prompts](prompts.md)
- [Feuille de route](feuille-de-route.md)
- [Référence des modules](../modules/reference.md)
- [Configuration](../reference/configuration.md)
- [Glossaire](../reference/glossaire.md)
