# Historique des changements

Cette page retrace les grandes étapes de Cornelius, de la plus récente à la plus ancienne. Elle s’appuie sur l’historique Git et sur les notes datées des anciens documents. Chaque version publiée porte un tag Git (`v0.2.0`) et une release sur GitHub ; ce qui est fait depuis, sur la branche principale, se trouve sous « Non publié ».

Le fonctionnement actuel est décrit dans la [documentation](docs/README.md). Ce qui reste à faire est dans la [feuille de route](docs/developpement/feuille-de-route.md).

## Non publié

Rien pour l’instant.

## 0.6.0 · 2027-01-01

L’administration est repensée : une fiche par personne, le fournisseur vocal et sa clé sur le même écran, moins de texte et un vrai menu sur téléphone. Le miroir se lit mieux, avec des informations plus grandes et alignées et la pochette des morceaux. Cornelius peut reconnaître la personne qui parle à sa voix, et n’allumer la caméra qu’au mot « Cornelius ». Il pilote les lecteurs de Home Assistant, envoie la radio sur une enceinte et dit les annonces de la maison. Localive se choisit directement, et Windows s’installe en une commande. Le miroir, la caméra et le serveur repartent seuls après une panne.

### 2027-01-01 : stabilité et simplicité

> **Mise à jour depuis la 0.5.0 : lancez-la dans un terminal**, depuis le dossier de Cornelius. Sous Windows : `powershell -ExecutionPolicy Bypass -File scripts\update.ps1`. Sous Linux : `scripts/update.sh`. L’ancien bouton de l’administration peut ne rien lancer sous Windows, et échouer sous Linux avec les services systemd et Node.js installé par fnm ou nvm. Les mises à jour suivantes passeront par l’administration. L’application Home Assistant n’est pas concernée.

**Le miroir tient dans la durée**

- Chaque conversation laissait environ 3 Mo en mémoire et un peu de calcul, jusqu’au rechargement de la page. Le miroir les rend maintenant à la fin de chaque conversation.
- Après une coupure du Wi-Fi ou du courant, le miroir pouvait sembler normal et ne plus rien entendre. Il repère la liaison morte en dix secondes et se reconnecte.
- Une erreur d’affichage ne laisse plus un écran noir : la page le dit et se recharge seule.
- Ouvert ailleurs, par exemple avec « Voir le miroir » depuis un téléphone, il revient tout seul sur l’écran du mur quand l’autre se ferme.
- Le micro de veille, un flux radio ou une photo de l’écran de veille qui ne répondent plus sont repris ou signalés.
- Au repos, l’orbe dessine quatre images par seconde, et aucune derrière l’écran de veille. Les quatre cartes proposées dans **Modules → Cartes** s’affichent toutes.

**Cornelius repart seul**

- Le serveur se relance après une panne imprévue, de moins en moins souvent si elle persiste. Un redémarrage relit vraiment le fichier `.env`. Un port déjà pris pour les autres appareils n’empêche plus le miroir de cet ordinateur de fonctionner.
- La perception lancée par les scripts est relancée si elle s’arrête.
- Une caméra occupée, absente au démarrage ou qui change de numéro sous Linux est reprise dès qu’elle répond. Une résolution qu’elle ne fournit pas ne la bloque plus.
- À plusieurs, avec visages et voix enregistrés, la perception se reconnectait sans fin : corrigé. Un proxy du système ne la gêne plus.
- Sous Windows, le bouton de mise à jour ne lançait rien sur certains PC : corrigé. Une mise à jour qui échoue rend la version précédente avec sa base et ses dépendances. Un téléchargement de modèle coupé reprend où il s’était arrêté.

**Conversation et voix**

- Une conversation qui ne s’ouvre pas le dit sur le miroir, et l’administration donne la raison : clé refusée, crédit, réseau.
- Avec Mistral et xAI, le micro ne garde plus le retard pris pendant l’ouverture.
- Au mot d’appel, le miroir affiche un moment « Dites « Cornelius » ».
- Une réponse dont la fin n’arrive jamais ne garde plus la conversation ouverte, et facturée.

**Réveils, musique et maison**

- Une alarme s’arrête aussi en touchant **Arrêter** sur le miroir. « Annule celui de 8 h » n’annule plus un autre réveil, et deux réveils proches ne sont plus pris pour un doublon.
- Une enceinte baissée pendant la conversation retrouve son volume après « arrête la musique » ou un changement de station. Son volume ne change plus celui du miroir, et recharger le miroir ne l’arrête plus.
- « Reprends » et « plus fort » respectent la réserve aux personnes reconnues.
- Home Assistant ne reste plus affiché « connecté » sur une liaison coupée, et accepte les grandes installations.

**Visages**

- « Mémoriser le visage » fonctionne aussi quand la caméra est éteinte en veille, et ne refuse plus à la fin un visage dont toutes les étapes étaient acceptées.

**Administration**

- Arrêter la session ou bloquer les services IA n’attend plus la fin d’un réglage long. Une erreur reste affichée, et une valeur refusée revient à celle du serveur.
- Les messages nomment le bon réglage et le bon remède. Une clé manquante pour la mémoire, une sélection Home Assistant non autorisée ou un jeton à inventer sont signalés là où ils se règlent.
- Le certificat du réseau local n’est plus recréé quand la box rend une ancienne adresse : un appareil ne revoit plus l’avertissement.

**Installation**

- Un compte Windows avec un accent (« Jérôme ») ne bloque plus l’installation ni la reconnaissance des visages.
- Avec les services systemd, `start.sh` et `stop.sh` passent par eux au lieu de lancer un second serveur.
- Une installation interrompue se répare en relançant le script. Sous Linux, un échec du téléchargement de la vision n’arrête plus le reste.

**Performances**

- Personne devant la caméra, la recherche de visages demande trois fois moins de calcul. Désactiver la vision locale rend ses deux gigaoctets de mémoire. Le serveur au repos utilise près de quatre fois moins de processeur.

### 2026-12-16 : administration plus simple, Localive et Home Assistant

- **Pause du micro avec Localive.** Quand une seule conversation est ouverte, la case de Cornelius suffit. À plusieurs, la pause imposée par Localive reste prioritaire. Cette règle demande une version à jour des deux applications.
- **Pochettes Home Assistant.** Le miroir affiche la pochette et les informations du morceau quand un lecteur coché les fournit ([#97](https://github.com/lfpoulain/Cornelius/pull/97), par [cynik37](https://github.com/cynik37)).
- **Membres du foyer.** Chaque fiche réunit les boutons **Visage** et **Voix**, le style et les repères de la personne. Les fenêtres s’ouvrent sans lancer d’enregistrement. Le crayon permet de renommer la personne et la corbeille demande confirmation avant de supprimer son profil.
- **Personnalisation.** **Personnaliser Cornelius** regroupe le style et les consignes du foyer. Les réglages communs de reconnaissance vocale se trouvent dans **Quand il écoute**. Les anciens liens vers un prénom ouvrent sa fiche.
- **Conversation.** Un style personnalisé remplace le ton et la longueur par défaut. Localive reçoit un seul texte et apporte déjà ses règles pour les outils. Une règle supplémentaire est facultative et partagée avec Grok et Mistral. GPT-Live garde deux consignes pour la voix et les tâches déléguées. Les textes personnalisés sont conservés.
- **Dates.** Une question sur une date ne lance plus de calcul de durée ni de carte de décompte.
- **Home Assistant.** Les allumages et extinctions peuvent viser plusieurs appareils autorisés. Le bilan distingue les commandes transmises des états confirmés.
- **Mémoire.** Une déclaration personnelle qui interrompt le miroir peut être prise en compte après vérification de l’écho par Localive.
- **Informations permanentes.** Les modules ont des en-têtes alignés. L’heure du relevé accompagne le titre et les horaires de transport restent en face de leur destination.
- **Fournisseurs vocaux.** Dans **Modèle de conversation**, choisissez le fournisseur en cliquant sur son logo ou son nom. Le changement reste à valider avec **Utiliser**.
- **Administration simplifiée.** La mise en route affiche les étapes restantes. Le catalogue s’ouvre depuis **Modules → Installer**. Le son d’ouverture rejoint **Micro et haut-parleurs** et les délais de présence rejoignent **Caméra et reconnaissance**. Dans **Membres du foyer**, vous pouvez créer un profil sans réveiller la caméra.
- **Caméra des satellites.** Un satellite compatible peut identifier une personne pendant un échange du foyer. Fonction désactivée par défaut, testée en simulation ([#63](https://github.com/lfpoulain/Cornelius/issues/63)).
- **Sélection Home Assistant.** Recherche locale, aide IA facultative et noms personnalisables avant validation. Les appareils non cochés restent hors de portée de la voix ([#86](https://github.com/lfpoulain/Cornelius/issues/86)).
- **Recherche musicale.** Un script Home Assistant coché peut recevoir un artiste, un titre ou une playlist dans ses champs déclarés ([#83](https://github.com/lfpoulain/Cornelius/issues/83)).
- **Lecteurs Home Assistant.** Les lecteurs cochés acceptent les commandes vocales de lecture, de volume, de changement de piste et de source. En cas de nom ambigu, Cornelius demande une précision ([#89](https://github.com/lfpoulain/Cornelius/pull/89), par [cynik37](https://github.com/cynik37)).
- **Capteurs Home Assistant.** Chaque source peut lire les appareils qui lui sont confiés, sans jeton supplémentaire. La restriction aux personnes reconnues protège aussi les relevés mémorisés ([#93](https://github.com/lfpoulain/Cornelius/pull/93), par [CasaMora](https://github.com/CasaMora)).
- **Affichage sans présence.** Dans **Modules → Sur le miroir**, une option désactivée par défaut permet de laisser les informations du foyer sur le miroir quand la caméra est en veille. Les sources personnelles restent masquées tant qu’aucun visage autorisé n’est reconnu ([#91](https://github.com/lfpoulain/Cornelius/issues/91), par [CasaMora](https://github.com/CasaMora)).
- **Première conversation.** Le guide distingue le regard, le mot « Cornelius » et l’identification facultative de la personne. Le diagnostic et les prérequis suivent le mode d’ouverture. Un parcours sans inscription est documenté pour Windows et Linux.
- **Modèle de conversation.** Choisissez d’abord entre un service distant et un serveur local ou personnalisé, puis renseignez les accès du fournisseur choisi. Les serveurs compatibles Live ont leur propre clé. Si vous utilisez `.env`, renseignez `CORNELIUS_LIVE_API_KEY` avec l’adresse du serveur. La détection des modèles de mémoire ne modifie plus les choix enregistrés. Le blocage des services IA interrompt aussi la détection.
- **Localive.** Choix direct dans *Modèle de conversation*, adresse et jeton facultatif séparés d’OpenAI, découverte du moteur et des noms des voix. Les anciennes connexions Live conservent leurs réglages. La migration garde les choix précédents et compte le temps Localive séparément. [Configuration](docs/fonctionnalites/fournisseur-vocal.md#utiliser-localive).
- **Fournisseurs vocaux.** Passage à `gpt-live-1.1` chez OpenAI, sans changement de modèle sur les serveurs compatibles. Les satellites gardent leurs outils audio après une actualisation. Grok attend la fin de la lecture avant de reprendre après une commande. Une perte audio isolée ne coupe plus Mistral. Les consignes limitent le bavardage pendant les recherches.
- **Modules et clés.** Les favoris, les sources configurées et les affichages permanents ont chacun un filtre. Les brouillons gardent leur propriétaire. Modifier le nom ou l’affichage conserve le dernier relevé. Le catalogue distingue les modules indisponibles des changements en attente de redémarrage. Les jetons se règlent directement dans les modules installés.
- **Accès et sécurité.** Le groupe *Système* rassemble le mot de passe administrateur, l’accès depuis le réseau local et Cornelius portable dans [Accès et sécurité](docs/utilisation/administration.md#accès-et-sécurité). Les clés se gèrent dans [la fonction qui les utilise](docs/utilisation/administration.md#où-renseigner-une-clé-ou-un-jeton). Le fournisseur d’extraction se choisit dans *Mémoire → Extraction des souvenirs*. Les clés déjà enregistrées sont conservées.
- **Affichage.** Les modules suivent le même ordre dans l’administration et sur le miroir. Les relevés permanents s’alignent et les cartes adaptent le nombre de lignes à la place disponible en portrait et en paysage.
- **Vision locale.** LFM3-VL-2B remplace les modèles LFM2.5. La description privilégie les détails visibles, les actions et les textes lisibles. Après la mise à jour, installez les nouveaux fichiers dans *Modules → Vision* pour retrouver la description de scène.
- **Vie privée.** Le profil de conversation, l’accès aux données et les conditions pour mémoriser sont vérifiés séparément. La caméra peut confirmer la voix même sans vision locale. Le bouton de démarrage et le déclencheur Home Assistant respectent aussi l’accès réservé au foyer avec caméra au mot d’appel. Seul le micro actif du miroir sert à mémoriser une voix.
- **Son.** Le miroir attend la fin des activités avant rechargement et libère le micro quand un autre onglet prend le relais. Les alarmes locales restent audibles si l’IA est bloquée. Les annonces revérifient la disponibilité du miroir avant la lecture.
- **Installation et mise à jour.** [Index des commandes](scripts/README.md), vérification du serveur, des processus et des redémarrages, meilleure remontée des échecs et protection contre les installations concurrentes.

### 2026-12-15 : reconnaissance de la voix, option d’installation

**Ajouté**

- **Option `-Voice` (Windows) et `--voice` (Linux) des installateurs**, qui installe la [reconnaissance de la voix](docs/fonctionnalites/reconnaissance-de-la-voix.md) avec le mot d’appel. Elle reste à part : `-Wake` et `--wake` n’installent plus que le mot d’appel, et une mise à jour ne l’installe jamais. Déjà installée, elle suit la mise à jour (paquet `sherpa-onnx` et modèle `campplus.onnx`).

**Modifié**

- **La carte Reconnaissance de la voix donne la commande à lancer** quand le paquet ou le modèle manque, au lieu du nom de l’erreur (« ModuleNotFoundError »).
- **Mémoriser une voix** : la barre n’est pleine qu’avec les 20 s de parole et les trois « Cornelius », et la carte demande encore « Cornelius » quand il en manque.
- **Vision locale et génération d’images sur ce PC** : l’étape **Activer** reste verrouillée tant que le modèle n’est pas installé, au lieu de proposer des choix sans effet. Dans les listes, une option indisponible est grisée.

### 2026-12-15 : vision locale plus rapide sur le processeur

**Modifié**

- **La vision locale utilise la moitié des cœurs du processeur, entre 2 et 8**, au lieu de 2 fils de calcul quelle que soit la machine. Sur un mini-PC à 16 cœurs, une description passe de 8,1 s à 5,9 s et repasse sous le délai de 10 s. Un Raspberry Pi garde 2 fils, et rien ne change avec une carte graphique. `CORNELIUS_VISION_THREADS` impose un autre nombre (de 1 à 32), et le journal de la perception indique celui retenu ([#87](https://github.com/lfpoulain/Cornelius/issues/87), mesuré par [CasaMora](https://github.com/CasaMora)).

### 2026-12-15 : annonces vocales et lecteur sur une enceinte de Home Assistant

**Ajouté**

- **Le lecteur audio sur une enceinte de Home Assistant.** Une enceinte (`media_player`) cochée dans la sélection reçoit un nom de pièce dans **Modules → Home Assistant → Enceintes du lecteur**, avec une pièce par défaut ; « mets la radio dans la cuisine » la fait jouer là. Mêmes règles qu’une commande (sélection, personnes reconnues, confirmation par l’état relu) ; « arrête la musique » appelle `media_player.media_stop`, et l’enceinte est baissée pendant une conversation ou une annonce puis retrouve son volume. Un flux HLS reste sur le miroir, sauf si le module donne une adresse directe (`directUrl`). L’adresse du flux part à Home Assistant après les contrôles du relais (https, sans identifiants, ni réseau local ni la machine), ce que disent la documentation et la page Confidentialité ([#75](https://github.com/lfpoulain/Cornelius/issues/75), proposé par [CasaMora](https://github.com/CasaMora)).
- **Annonces vocales depuis Home Assistant.** Une automatisation fait dire une phrase au miroir par `POST /api/announce` (`{ "text", "source" }`), protégé par le jeton du déclencheur, obligatoire ici : sans `CORNELIUS_TRIGGER_TOKEN` configuré, les annonces sont refusées, et l’administration le signale. Désactivées par défaut (**Modules → Home Assistant → Annonces**), avec une longueur maximale. La voix est celle du fournisseur choisi (OpenAI ou serveur compatible, Mistral, xAI), sans appel caché à un autre ; **Bloquer les services IA** les refuse, et une annonce n’interrompt jamais une conversation (30 s d’attente au plus, file de cinq). Le texte n’est gardé ni dans la base ni dans le journal ; la carte **Temps de conversation** compte les annonces du mois ([#76](https://github.com/lfpoulain/Cornelius/issues/76), proposé par [CasaMora](https://github.com/CasaMora)).

### 2026-12-15 : reconnaissance de la voix, caméra seulement au mot d’appel

**Ajouté**

- **Reconnaissance de la voix.** Cornelius reconnaît la personne qui dit « Cornelius », sans caméra, et ouvre la conversation à son profil (mémoire, sources, agents). Chaque personne lit un court texte près du miroir (**Le foyer et les visages → Reconnaissance de la voix**) ; les « Cornelius » lus servent d’empreintes courtes, comparables au mot d’appel. Empreintes CAM++ (3D-Speaker, Apache 2.0) calculées en local par sherpa-onnx, 17 ms sur un i5-9400 ; aucun son conservé, empreintes effacées avec le profil et des sauvegardes. Une conversation encore anonyme est confirmée sur les premières secondes de la demande. Le prénom s’affiche tout de suite sur le miroir. Deux modes, au choix dans la carte : **voix seule** (la voix suffit, données personnelles comprises ; la carte prévient qu’un enregistrement peut la tromper) ou **la voix ouvre, la caméra confirme** (une conversation ouverte à la voix reste au niveau du foyer pour la mémoire, les agents, les courriels et les commandes réservées tant que la caméra n’a pas reconnu le visage ; prénom et style restent). La voix personnalise ; elle ne sert jamais à autoriser une action. Installation à part, jamais avec les modèles de base : `perception/requirements-voice.txt` puis `download_models.py --voice` (le modèle `campplus.onnx`) ; une installation déjà en place les ajoute à la main (voir la doc). Nouvelles tables `profile_voices` et `voice_recognition_preferences`. Voir [La reconnaissance de la voix](docs/fonctionnalites/reconnaissance-de-la-voix.md) ([#69](https://github.com/lfpoulain/Cornelius/issues/69), par [LucQuebec](https://github.com/LucQuebec)).
- **Caméra seulement au mot d’appel.** Option de **Caméra du miroir** quand « Cornelius » ouvre la conversation : la caméra est éteinte en veille (son voyant aussi) et s’allume pendant la conversation. Réservé aux membres du foyer, la voix reconnue ouvre tout de suite ; sinon la caméra s’allume et un visage reconnu dans les 6 s ouvre encore la conversation. Cornelius salue comme d’habitude. La mise en route indique « Éteinte en veille » au lieu de « Aucune caméra détectée ». Nouvelle table `camera_wake_preferences`. Voir [La reconnaissance de la voix](docs/fonctionnalites/reconnaissance-de-la-voix.md#caméra-seulement-au-mot-dappel) ([#69](https://github.com/lfpoulain/Cornelius/issues/69), par [LucQuebec](https://github.com/LucQuebec)).

### 2026-12-15 : visage, étapes « Vers le haut » et « Vers le bas »

**Corrigé**

- **Enregistrement du visage : le haut et le bas avec une caméra plongeante.** L’étape « Vers le haut » ne démarrait pas sans regarder le plafond, sans consigne, et la consigne alternait parfois entre « Levez » et « Baissez ». Les cinq repères de YuNet ne mesurent pas l’inclinaison (de −18° à +10° pour un même geste) : l’angle de la tête vient maintenant d’un petit modèle dédié, MobileNetV2 de yakhyo/head-pose-estimation (ONNX, 8,4 Mo, 2 ms ; code MIT, poids entraînés sur 300W-LP, usage non commercial), avec un calcul `solvePnP` sur les repères en secours. Le haut puis le bas, toujours dans cet ordre, à 5° de la position de face (la caméra plongeante est compensée) ; angle lissé sur cinq images ; « Levez le menton un peu plus » en jaune quand le geste est trop petit ; ressemblance exigée de 0,25 au lieu de 0,35 pour ces deux étapes. Les visages déjà mémorisés restent valides. L’angle n’est mesuré que pendant un enregistrement, pas sur chaque image (petite machine). Nouveau modèle `headpose.onnx` dans `perception/models.json`, installé aussi par la mise à jour (`scripts/update.sh`, `scripts/update.ps1`) pour les installations déjà en place, pas seulement à la construction de l’image ([#71](https://github.com/lfpoulain/Cornelius/issues/71), par [LucQuebec](https://github.com/LucQuebec)).

### 2026-12-15 : rechargement du miroir après une mise à jour

**Corrigé**

- **Miroir : la page se recharge seule après une mise à jour.** Un écran en mode kiosque gardait l’ancienne interface après une mise à jour ou un `npm run build`, jusqu’à un rechargement à la main : les nouveautés de l’interface n’apparaissaient pas alors que le serveur était déjà à jour. `/api/health` donne maintenant l’empreinte de l’interface servie (`webBuild`) ; le miroir la vérifie chaque minute et à chaque redémarrage du serveur, et se recharge quand elle change, au repos seulement : jamais pendant une conversation, une lecture (radio, podcast) ou l’enregistrement d’un visage, il attend qu’elle se termine ; la phase « bloqué » (services IA bloqués, Cornelius pas encore configuré) compte comme du repos. Sur une tablette dont le navigateur exige un toucher pour activer le son, le miroir rechargé redemande ce toucher, comme après un redémarrage de la tablette. Signalé et proposé par [CasaMora](https://github.com/CasaMora) ([#82](https://github.com/lfpoulain/Cornelius/pull/82)).

### 2026-12-15 : le cache du modèle tient d’une conversation à l’autre

**Corrigé**

- La description de l’outil des réveils ne donne plus que la date du jour, sans l’heure. Elle changeait chaque minute, et avec un modèle local (Localive, llama.cpp) tout le texte qui la suit devait être relu à chaque nouvelle conversation au lieu d’être repris du cache : plusieurs milliers de jetons, soit plus de 20 secondes sur une carte graphique intégrée. La date suffit pour « demain » ou « vendredi » ; une heure seule vise toujours sa prochaine occurrence (signalé dans [#70](https://github.com/lfpoulain/Cornelius/issues/70) par [andrebegue54-droidD](https://github.com/andrebegue54-droidD)).

### 2026-12-14 : installation Windows en une commande

**Ajouté**

- **`scripts\install-windows.ps1`**, l’équivalent Windows de `scripts/install-linux.sh`. Il vérifie Node.js (version de `package.json`), Python 3.12 et Git, et dit comment installer ce qui manque (`winget` ou site officiel) ; puis il installe les dépendances Node, crée `.env` s’il manque, compile l’interface, prépare la perception (`.venv`, paquets, modèles de visages et de voix) et propose de changer le mot de passe de départ. Options `-Vision`, `-Gpu auto|cpu|nvidia|directml`, `-Wake`, `-NoModels`, `-NoBuild`. Rejouable : il garde `.env`, `.venv` et les modèles, et ne refait `npm ci` que si les dépendances ont changé. Il ne touche ni au pare-feu ni au démarrage avec Windows, et le rappelle à la fin. [Installer sous Windows](docs/installation/windows.md) le présente en premier, les étapes à la main restent en alternative (suite à [#70](https://github.com/lfpoulain/Cornelius/issues/70)).

**Modifié**

- La version de Node.js demandée par les scripts Windows se lit désormais dans `package.json` (`engines`) au lieu d’être écrite en dur.

### 2026-12-14 : diagnostic du mot d’appel

**Ajouté**

- **Diagnostic du mot d’appel** dans **Micro et haut-parleurs** : pour le miroir et chaque satellite qui écoute, les trames reçues par le serveur et analysées par la perception (12,5 par seconde attendues), le niveau du son (moyenne et pic en dBFS), le meilleur score des 5 dernières secondes face au seuil `CORNELIUS_WAKE_THRESHOLD`, et les quasi-réveils (au-dessus de la moitié du seuil sans l’atteindre), avec un conseil par appareil. Plus besoin d’instrumenter `wake.py` pour voir pourquoi « Cornelius » ne réveille pas. Aucun son n’est enregistré : la perception ne mesure que tant que la carte le demande (commande `wake_debug`, 5 s), et les quasi-réveils ne vivent que dans la page ouverte. La page des satellites y renvoie. Voir [Le mot d’appel](docs/fonctionnalites/mot-d-appel.md#le-diagnostic-du-mot-dappel) ([#70](https://github.com/lfpoulain/Cornelius/issues/70), [#77](https://github.com/lfpoulain/Cornelius/issues/77), demandé par [andrebegue54-droidD](https://github.com/andrebegue54-droidD)).

### 2026-12-14 : dépendances de sécurité

**Corrigé**

- **Dépendances mises à jour pour la sécurité.** `ws` 8.23.1 corrige un épuisement de la mémoire par des réponses « pong » sans limite (GHSA-37g9-w4hg-h9qr, gravité haute) ; `fastify` 5.12.8, `@fastify/websocket` 11.3.8 et `vite` 8.4.1 suivent, avec les correctifs de `npm audit fix`. `@fastify/websocket` doit suivre `ws` : avec `ws` 8.23, l’ancienne version envoyait l’en-tête `Sec-WebSocket-Version` comme un nombre dans les tests et les connexions de test étaient refusées ([#79](https://github.com/lfpoulain/Cornelius/pull/79), par [CasaMora](https://github.com/CasaMora)).

## 0.5.0 · 2026-12-07

Grok Voice (xAI) devient le troisième fournisseur de la conversation, et les voix françaises Brise et Sillage arrivent. Cornelius se met sur les téléphones du foyer avec Cornelius portable, sans s’ouvrir à Internet. Le lecteur audio lit les radios en HLS, les modules gagnent les jetons par source, et la conversation peut se fermer sur un « merci ». Un capteur texte de Home Assistant n’est plus coupé sans le dire.

### 2026-12-07 : capteurs texte de Home Assistant

**Corrigé**

- **Home Assistant : un capteur texte n’est plus coupé à 80 caractères sans le dire.** L’état d’une entité est lu jusqu’à 255 caractères, la limite de Home Assistant ; un attribut texte garde 80 caractères. Au-delà, le texte coupé finit par « … », pour que Cornelius sache que l’information est partielle ([#74](https://github.com/lfpoulain/Cornelius/issues/74), signalé par [CasaMora](https://github.com/CasaMora)).
- **Voix Sillage avec Localive :** Sillage compte parmi les voix masculines, comme dans Localive.

### 2026-12-07 : Grok Voice (xAI), troisième fournisseur vocal

**Ajouté**

- **xAI · Grok Voice** dans **Voix et modèles → Voix de Cornelius → Fournisseur de la conversation**, avec la **Clé xAI** (`XAI_API_KEY`) dans **Clés et accès**. Même chemin que Mistral : le serveur ouvre la session chez xAI (WebSocket, PCM 16 kHz sans rééchantillonnage, modèle `grok-voice-3.0` épinglé), la clé ne quitte jamais le serveur. Outils de Cornelius en fonctions, recherche web de xAI si permise. Liste **Voix de Grok** (Eve, Ara, Sal, Rex, Leo). La voix est transmise au navigateur au rythme de la lecture (xAI l’envoie plus vite que le temps réel), abandonnée si la personne reprend la parole. Fermeture après 20 s sans activité et 15 min au plus, comme Mistral. **Temps de conversation** : prix par minute propre à Grok, estimation seulement (outils et recherche web facturés en plus). La mémoire garde son propre fournisseur : rien ne part chez xAI hors de la conversation. Connexion par le client Realtime du SDK OpenAI pointé sur xAI. Migration rejouable : les contraintes des tables du fournisseur et du temps de conversation acceptent `xai`, nouvelle table `xai_voice_preferences`. Voir [Le fournisseur vocal](docs/fonctionnalites/fournisseur-vocal.md) ([#66](https://github.com/lfpoulain/Cornelius/issues/66), par [LucQuebec](https://github.com/LucQuebec)).

### 2026-12-07 : voix françaises

**Ajouté**

- **Voix françaises GPT-Live :** Brise et Sillage sont sélectionnables et mises en avant dans l’administration ([#72](https://github.com/lfpoulain/Cornelius/issues/72), [#73](https://github.com/lfpoulain/Cornelius/pull/73), par [Thomas-870](https://github.com/Thomas-870)).

### 2026-11-25 : lecteur audio, flux HLS

**Ajouté**

- **Lecteur audio : flux HLS.** Un outil de lecture peut rendre une liste HLS (`.m3u8`) telle quelle, avec `kind: 'live'` : beaucoup de radios publiques (ICI Musique, FIP) ne diffusent qu’ainsi. Le serveur lit la liste et réécrit chaque adresse qu’elle contient en un jeton opaque `/api/player/<id>/hls/<jeton>`, valable pour la lecture en cours seulement ; chaque liste et chaque morceau passe par la voie gardée du relais (https, jamais le réseau local, redirections comprises). Le miroir lit avec hls.js 1.5.17, servi par Cornelius et chargé seulement pour un flux HLS, sans travailleur ; la CSP gagne `media-src 'self' blob:`. Refusés : les flux chiffrés (`EXT-X-KEY`) ou à variables (`EXT-X-DEFINE`), les listes de plus de 512 Kio et les morceaux de plus de 8 Mio ; retirés : variantes vidéo, images, sous-titres, balises de faible latence et toute autre balise qui nomme une adresse (`EXT-X-CONTENT-STEERING`…). Une liste HLS ne se lit que sous `/hls`, un flux direct que sous `/stream`. Le titre en cours porté par le flux (ID3) s’affiche dans le bandeau. Une maîtresse https dont les variantes sont en http (CBC Music) est lue en https ; des morceaux que le miroir ne sait pas décoder sont signalés (« Format audio illisible par le miroir. ») au lieu d’attendre sans fin. Rien ne change pour un flux direct ; les listes m3u et pls restent refusées. Voir [Les flux HLS](docs/modules/reference.md#les-flux-hls) ([#62](https://github.com/lfpoulain/Cornelius/issues/62), [#65](https://github.com/lfpoulain/Cornelius/pull/65), par [LucQuebec](https://github.com/LucQuebec)).

### 2026-11-25 : jetons par source

**Ajouté**

- **Modules : jeton par source.** Un jeton déclaré dans `secrets` peut porter `perSource: true` : il se saisit alors aussi dans le formulaire de chaque source (une clé API par personne, par exemple pour une photothèque Immich). `context.secret()` lit d’abord le jeton de la source, puis celui du module (administration, puis `.env`) : un foyer avec une seule clé n’a rien à changer. Le jeton de la source est rangé à part, jamais dans la configuration, masqué dans le journal, supprimé avec la source ou son profil ; l’administration n’en montre que « Configuré · …abcd ». Ajout compatible `apiVersion: 1`. Voir la [référence](docs/modules/reference.md#les-secrets) ([#58](https://github.com/lfpoulain/Cornelius/issues/58), par [ewan-berthomieu](https://github.com/ewan-berthomieu)).

### 2026-11-25 : attendre la réponse avant de réécouter

**Ajouté**

- **Attendre la réponse avant de réécouter** (Administration → Mise en route → Voix de Cornelius, avec Localive). Une fois la demande comprise, une voix dans la pièce ne peut plus l’interrompre ni la remplacer pendant la réflexion. Le micro se rouvre au début de la réponse, qu’on peut toujours couper. Une phrase d’attente de Localive laisse l’orbe sur « Je réfléchis ». Nécessite la version de Localive qui gère `localive.wait_for_reply`. Voir l’[administration](docs/utilisation/administration.md).

### 2026-11-20 : Cornelius portable

**Ajouté**

- **Cornelius portable** : carte de l’administration (rubrique **Clés et accès**) qui met Cornelius sur les téléphones du foyer, partout, sans l’ouvrir à Internet. Elle pilote un `tailscaled` voisin par son interface locale (`CORNELIUS_TAILSCALE_SOCKET`) : lien de connexion au compte et son code QR, publication sur le réseau privé (`serve`, jamais `funnel`) avec un certificat reconnu par les navigateurs, ce qui permet d’installer Cornelius comme application, codes QR pour ajouter un téléphone, liste des appareils, déconnexion avec confirmation. Le nom privé de Cornelius est accepté sans `CORNELIUS_ALLOWED_HOSTS`, et une requête relayée (nom privé, ou `X-Forwarded-For` posé par `tailscale serve`, quel que soit le `Host` choisi par le client) n’est jamais traitée comme venant de la machine : le téléphone passe par l’autorisation d’un appareil, comme sur le réseau local. Fonctionne aussi avec le réseau local fermé (`CORNELIUS_LAN=0`). Cornelius ne retire que la publication qu’il a créée, ne remplace jamais un port 443 déjà publié, retire une publication publique (`funnel`) restée sur son nom, et ne déconnecte que le Tailscale qu’il a lui-même relié au compte (depuis l’état « NeedsLogin »). Quand Tailscale relaie vers la machine (boucle locale, `0.0.0.0`, une adresse ou le nom de la machine), la boucle locale n’est traitée comme la machine que si `tailscaled` utilise un TUN du noyau : en espace utilisateur, ou tant que son mode est inconnu, réseau local ouvert ou fermé, tout client passe par l’autorisation d’un appareil. Sans voisin Tailscale, rien ne change. Voir [Cornelius portable](docs/fonctionnalites/cornelius-portable.md). Dépendance ajoutée : `qrcode-generator` (MIT).

### 2026-11-08 : fermer quand on dit merci

**Ajouté**

- **Fin de parole → Fermer quand on dit merci** (désactivée par défaut) : quand la personne clôt l’échange sans nouvelle demande (« merci », « c’est tout », « au revoir », « bonne nuit »), Cornelius répond d’une formule courte puis la conversation se ferme 2 s après la fin de sa réponse, au plus tard 10 s après. La parole entendue dans la pièce ne la retient pas : utile sur un satellite quand on parle ensuite à quelqu’un d’autre. La fin est reconnue par le serveur dans la transcription (une phrase faite seulement d’une formule de fin), ou par le modèle avec l’outil vocal `conversation__end`. Route `PATCH /api/admin/end-word` et champ `endWord` de l’état. **Autres formules de fin** : celles du foyer, une par ligne (20 au plus, 60 caractères), reconnues quand elles forment toute la phrase et données au modèle ; route `PATCH /api/admin/end-word/phrases`, champ `endPhrases`, table `end_word_phrases`. Le réglage vaut à partir de la conversation suivante.

## 0.4.1 · 2026-11-25

Cornelius fait écouter la radio, un podcast ou un son sur le miroir, et les modules gagnent l’outil de lecture et les jetons facultatifs. La voix Mistral fonctionne enfin, et le miroir ne se dit plus « pas configuré » avec une clé Mistral seule. L’administration suit le serveur Live (OpenAI, Localive ou un autre serveur compatible), et le miroir soigne ses cartes et ses informations permanentes.

### 2026-11-24 : informations permanentes adaptées au contenu

**Corrigé**

- **Miroir : une information permanente ne déborde plus sur ses voisines.** Une ligne à valeur longue (un titre d’actualité) élargissait sa tuile jusqu’à passer par-dessus les modules suivants. Le miroir adapte maintenant la mise en page au contenu : la valeur principale réduit sa taille pour tenir sur une ligne (« SP95-E10 1,807 € »), une ligne dont la valeur est une phrase se replie sur deux lignes dans une tuile plus large, et les lignes des cartes suivent la même règle. Aucun changement à faire dans les modules. Voir la [référence](docs/modules/reference.md#laffichage-permanent).

**Modifié**

- **Miroir : cartes retouchées.** La teinte de la famille (météo, transports, web…) revient dans le libellé, en trait sous le titre, en lueur derrière la valeur et à l’amorce des séparateurs. Le contenu se dépose ligne après ligne à l’arrivée de la carte (sans effet en mouvement réduit). Sur un écran vertical (1080 x 1920 et au-delà), les lignes de la carte principale, jusque-là masquées, s’affichent dans sa moitié droite.

### 2026-11-24 : lecteur audio du miroir

**Ajouté**

- **Lecteur audio du miroir.** Un module peut faire écouter une radio, un podcast ou un son sur le miroir (« mets France Inter ») : un bandeau montre le logo, le titre et un bouton **Arrêter**. Le son baisse quand Cornelius écoute, se coupe quand il parle (un podcast se met en pause), et revient après. « Arrête la musique », « remets la radio » et « plus fort » sont des commandes communes à tous les modules. Le serveur relaie le flux : la page du miroir ne contacte aucun service extérieur et sa politique de sécurité ne change pas. Le miroir seulement pour l’instant. Voir [Le lecteur audio](docs/fonctionnalites/lecteur-audio.md) ([#62](https://github.com/lfpoulain/Cornelius/issues/62), proposé par [LucQuebec](https://github.com/LucQuebec)).
- **Modules : outil de lecture.** Un outil déclare `play: true` ; `collect` reçoit `context.play` et rend une demande `playback` (flux https direct, titre, précision, logo, `live` ou `file`), que le cœur contrôle et joue. Ajout compatible `apiVersion: 1`, `minCoreVersion: '0.4.1'`. Voir la [référence](docs/modules/reference.md#loutil-de-lecture) ; un module de démonstration est dans `tests/e2e/modules/lecteur_demo`.
- **Mot d’appel et musique** : un banc d’essai hors ligne (`perception/wake_music_bench.py`) et un protocole d’essai dans la pièce. Voir [Mot d’appel et musique](docs/developpement/mesure-mot-appel-musique.md).

### 2026-11-24 : voix et délégation selon le serveur Live

**Modifié**

- **Voix et modèles : l’administration suit le serveur Live.** Avec OpenAI, la délégation garde ses trois modes, sans liste de modèles. Avec Localive, reconnu à sa liste de modèles, la voix devient « Voix féminine » ou « Voix masculine » (Localive parle avec ses propres voix) et la délégation affiche son cerveau, réglé dans Localive. Avec un autre serveur compatible, seule la liste de ses modèles de délégation reste, sans `gpt-live-1`. La liste se lit d’elle-même ; un modèle choisi pour un serveur personnalisé n’est plus envoyé à OpenAI.

### 2026-11-23 : jetons facultatifs, lignes lisibles sur le miroir

**Ajouté**

- **Modules : jeton facultatif.** Un jeton déclaré dans `secrets` peut porter `optional: true` quand le module fonctionne sans, avec moins de fonctions (par exemple l’horaire sans le temps réel). Absent, il est proposé dans la carte du module (« Ce module peut utiliser… ») sans badge « Jeton manquant » ni blocage de « Ajouter une source », et **Clés et jetons** le marque « Facultatif ». Voir la [référence](docs/modules/reference.md#les-secrets) ([lfpoulain/cornelius-modules#34](https://github.com/lfpoulain/cornelius-modules/pull/34)).

**Corrigé**

- **Miroir : une étiquette longue ne coupe plus la valeur.** Sur les lignes de l’affichage permanent et des cartes, la valeur (un prix, une heure) garde sa largeur ; seule l’étiquette se replie sur deux lignes, puis se termine par « … ». Les pense-bêtes du jour gardent l’heure entière et replient leur texte ([#59](https://github.com/lfpoulain/Cornelius/issues/59), signalé par [LucQuebec](https://github.com/LucQuebec)).

### 2026-11-23 : la voix Mistral enfin audible, miroir honnête

**Corrigé**

- **Voix Mistral** : la dépendance `@livekit/rtc-node` manquait. Le SDK de Mistral l’exige pour toute session vocale Node et la refuse avant même d’appeler l’API : chaque conversation Mistral échouait en silence, quelle que soit la clé. Elle s’installe maintenant avec Cornelius ([#61](https://github.com/lfpoulain/Cornelius/pull/61), par [gedar52](https://github.com/gedar52)).
- **Miroir** : avec une clé Mistral et aucune clé OpenAI, le miroir annonçait à tort « Cornelius n’est pas encore configuré ». Il suit désormais la clé du fournisseur vocal choisi, comme la liste de préparation et l’administration, et un serveur qui ne diffuse pas encore sa configuration ne bloque pas non plus.

## 0.4.0 · 2026-11-20

Cornelius s’enrichit depuis l’administration : un catalogue de modules à installer d’un clic, et la mise à jour de Cornelius lui-même. Home Assistant commande les modes, ventilateurs, scripts et scènes, et règle la consigne des thermostats. Les modules gagnent les icônes dans les cartes et la lecture binaire, un module sans source ne prend plus la place d’un module réglé, et la mémoire devient utilisable avec un modèle local. L’administration est réorganisée, et un audit complet du code apporte de nombreuses corrections.

### 2026-11-20 : modules sans source et suites de relecture

**Corrigé**

- **Modules** : un module sans source n’est plus proposé au modèle. Une Météo livrée sans source pouvait être choisie à la place d’un module réglé du même genre (Météo Canada, Météo libre…) et répondre « aucun module configuré » (#13, #53). Une personne reconnue ne voit que les modules qui ont une source active du foyer ou de son profil ; tant que personne n’est reconnu, un module est proposé dès qu’une source active existe. La consigne de délégation ne nomme plus de module précis.
- **Modules → client HTTP** : l’encodage d’une réponse est fixé à la lecture, et chaque module reçoit sa copie des en-têtes : un module qui modifiait les en-têtes d’une réponse du cache partagé changeait le texte lu par les autres. `createTestModule` décode avec l’encodage déclaré, comme le cœur.
- **Mémoire** : dans un même lot, deux corrections à identifiant inventé sur un même sujet nouveau, ou un ajout suivi d’une telle correction, ne deviennent plus deux souvenirs contradictoires. Le sujet est comparé sans casse ni espaces superflus.
- **Home Assistant → thermostats** : sans `target_temp_step`, relire l’ancienne consigne (20 °C pour 20,5 °C demandés) ne confirme plus un changement qui n’a pas eu lieu.
- **Home Assistant → modes** : les boutons d’un mode (`input_boolean`) disent « Activer » et « Désactiver ».
- **Satellites** : chaque demande d’association est liée à sa connexion, avec un identifiant temporaire ; une reconnexion invalide l’ancienne demande, et une demande en attente expire après cinq minutes. Un appareil qui se reconnecte sous le même nom ne peut plus reprendre la demande d’un autre. Le protocole reste en version 1.
- **Dépendances** : `body-parser` 2.4.0 (avis de sécurité GHSA-27r3-jxmh-p828, non exploitable dans Cornelius, qui sert son API avec Fastify).
- **Documentation** : la référence des modules ne contient plus la copie de son début insérée au milieu du tableau `AddonDefinition`.

### 2026-11-12 : la météo hors de France

**Ajouté**

- Administration : la carte « Météo » précise que Météo Concept couvre la France seulement et renvoie, ailleurs, vers Météo libre (Open-Meteo, sans jeton), avec un lien vers **Installer des modules**. Même précision dans la fiche du module et la documentation des modules (#47).

### 2026-11-12 : satellite Android

**Ajouté**

- Page [Le satellite Android](docs/fonctionnalites/satellite-android.md) : un téléphone comme satellite vocal, voix seule, mot d’appel calculé sur le téléphone. L’application est tierce, séparée du dépôt, et ne demande aucun changement du serveur ; la page l’annonce dès son en-tête.
- L’accès hors du réseau local par un tunnel WireGuard : un seul port UDP ouvert, une adresse privée présentée à Cornelius, et les quatre pièges de la double redirection.

**Modifié**

- [Les satellites audio](docs/fonctionnalites/satellites.md) et [la documentation](docs/README.md) renvoient vers la page du satellite Android.

### 2026-11-12 : icônes dans les cartes des modules

**Ajouté**

- Modules : une carte et l’affichage permanent peuvent porter des icônes, sur la valeur principale et devant chaque ligne (`icon`, facultatif). Liste fermée `cardIcons` (noms Lucide : soleil, nuages, pluie, neige, verglas, orage, brouillard, vent, thermomètre, alerte…), dessinée par le miroir à la taille du texte. Les icônes sont décoratives : le texte et l’oral ne changent pas. Aucun changement pour les modules existants.

### 2026-11-12 : lecture binaire pour les modules

**Ajouté**

- Modules : `bytes()` sur la réponse du client HTTP rend le corps brut, sans décodage. Un module peut désormais lire un format binaire, que `text()` abîmait sans retour : les flux temps réel GTFS-RT (protobuf) des transports en commun, une image, une archive. Le texte n’est plus décodé qu’à la demande, et le cache partagé compte la taille réelle en octets. Aucun changement pour les modules existants. `createTestModule` accepte une réponse simulée en `Uint8Array`.

### 2026-11-12 : mémoire avec un modèle local

**Corrigé**

- Mémoire : avec un fournisseur personnalisé (Ollama par exemple), un petit modèle propose souvent un fait nouveau sous la forme d’une correction (`update`) vers un identifiant qu’il invente. Le lot entier était rejeté, et rien n’était retenu. Une correction vers un identifiant inconnu devient désormais un ajout, mais seulement si le profil n’a aucun souvenir du même sujet : sinon le lot reste rejeté, pour ne pas garder deux faits contradictoires (« Préfère le thé. » et « Préfère le café. »). Un oubli vers un identifiant inconnu reste rejeté. Un identifiant connu, de ce profil ou d’un autre, garde la vérification stricte, et chaque fait doit toujours citer ses preuves (#45).

### 2026-11-11 : installation des modules et mises à jour

**Ajouté**

- **Installer des modules** : nouvelle rubrique de l’administration. Le dépôt officiel cornelius-modules et d’autres dépôts git publics (GitHub, GitLab, Gitea, Forgejo, Codeberg) y proposent leurs modules, à installer ou désinstaller d’un clic. Le catalogue est lu sans exécuter de code ; les dépôts sont copiés à un commit précis dans `data/modules` (`CORNELIUS_MANAGED_MODULES_DIR`), sans git. Les mises à jour des dépôts sont cherchées et appliquées à la demande (recherche quotidienne avec `CORNELIUS_UPDATE_CHECK=1`, désactivée par défaut) ; tout prend effet au redémarrage, rappelé par un bandeau.
- **Mise à jour de Cornelius** : carte dans **État du système**. Sur `main`, dernière version publiée ; sur une autre branche, la branche distante. `scripts/update.sh` et `scripts/update.ps1` arrêtent Cornelius, avancent le dépôt (avance rapide seulement, refusée sur des fichiers modifiés), mettent à jour les dépendances, recompilent et relancent, puis reviennent en arrière en cas d’échec. Sous Home Assistant, la mise à jour reste celle de l’application.

### 2026-11-11 : suites de l’audit du code

**Corrigé**

- **Administration** : Agents et Home Assistant se rétablissent quand la première lecture a échoué ; une relecture ancienne n’écrase plus un enregistrement récent d’agent ; « Tester le micro » ne se lance plus deux fois et libère le micro si l’on quitte la rubrique ; le prix par minute en cours de saisie n’est plus écrasé à la fin d’une conversation ; le compteur des commandes HTTP suit les ajouts ; les gestes des satellites non enregistrés demandent confirmation avant de quitter la rubrique ; « Annuler » est grisé pendant la vérification d’une source ; deux choix rapprochés de l’écran de veille s’enregistrent tous les deux ; le curseur de l’orbe ne revient plus en arrière pendant le glissement.
- **Accessibilité** : le focus revient au bouton d’origine après une confirmation annulée (réseau local, satellites, serveur, clés, profils, agent) ; la suppression d’un profil se ferme avec Échap ; le testeur de reconnaissance n’annonce plus ses scores en continu ; deux formulaires du même module n’ont plus d’identifiants en double.
- **Voix** : avec Mistral, un micro débranché est reconnu comme une panne de périphérique et le miroir propose de réactiver la voix.
- **Perception** : une erreur d’allumage de caméra (modèles de visages absents…) est affichée dans l’administration au lieu d’être avalée ou de couper la liaison ; une erreur d’analyse ou de commande ne fait plus tomber la détection de parole et le mot d’appel ; en caméra du navigateur, une même image n’est plus analysée ni comptée plusieurs fois ; le mot d’appel se recharge après une erreur passagère.
- **Serveur** : un minuteur de clôture resté armé après une création refusée ; des diagnostics (« Ouvrez le miroir… ») qui restaient publiés après la disparition de leur cause ; les tampons SMTP vidés après STARTTLS ; le repli de la mémoire personnalisée sur Chat Completions limité aux réponses 404, 405 et 501 ; l’heure de fin d’un capteur Home Assistant dans le fuseau du foyer ; un satellite trop lent déconnecté au lieu d’accumuler le son ; `/api/health` et les User-Agent annoncent la version réelle.
- **Scripts** : `PORT` de `.env` lu comme le fait Node (guillemets, espaces, dernière occurrence) sous Linux et Windows ; Node 25 et plus refusé au démarrage, comme le demande `package.json` ; `dev.sh` s’arrête dès que Vite meurt.

**Modifié**

- **Chargement** : l’administration ne télécharge plus three.js ni la pile audio du miroir ; les modèles de visages et du mot d’appel ne sont plus relus du disque à chaque allumage de caméra ou retour en veille ; le transport Live ne reconstruit plus l’état complet pour lire un seul champ ; le journal et la liste de l’écran de veille font moins d’accès disque.
- **Retiré** : la dépendance `@livekit/rtc-node`, jamais utilisée ; huit classes CSS, deux fonctions d’API et quelques méthodes serveur mortes.
- **Doublons** : une seule alerte « Lecture impossible · Réessayer » (`LoadError`) et un seul brouillon décimal (`useDecimalDraft`) dans l’administration ; côté serveur, les résultats d’outil passent par `toolResult` et `toolFailure`.
- **Tests** : une seule aide de connexion pour les tests navigateur (`tests/e2e/env.ts`) ; `forbidOnly` en CI ; les `push` ne lancent la CI que sur `main` et `beta`.

### 2026-11-10 : administration réorganisée

**Modifié**

- **Administration → barre latérale** : six groupes, dans l’ordre où l’on s’en sert, à la place de trois : **Pour commencer** (Mise en route, Clés et accès), **Conversation** (Quand il écoute, Voix et modèles, Personnaliser Cornelius), **Les personnes** (Le foyer et les visages, Mémoire), **Ce qu’il sait faire** (Modules, Agents), **Le miroir** (Micro et haut-parleurs, Caméra et reconnaissance, Orbe et écran de veille, Satellites audio) et **Diagnostic** (État du système, Journal).
- **Mise en route** ne porte plus que la liste des étapes. Les cartes qui la suivaient ont leur rubrique : **Clés et accès** (`#access` : Clés et jetons, Mot de passe administrateur, Accès depuis le réseau local) et **Voix et modèles** (`#assistant` : Voix de Cornelius, Délégation, Temps de conversation). Les étapes « Clé OpenAI » et « Mot de passe administrateur » y mènent par un bouton (« Saisir la clé », « Changer le mot de passe »).
- **Délégation : recherches et actions** quitte les réglages avancés de « Quand il écoute » pour « Voix et modèles », avec le fournisseur et la voix.
- **Taille de l’orbe** quitte « Personnaliser Cornelius » pour la rubrique « Écran de veille », renommée **Orbe et écran de veille**.
- Les messages du serveur et du miroir qui renvoyaient à « Mise en route → Clés et jetons » disent « Clés et accès → Clés et jetons ». Les adresses des autres rubriques ne changent pas.
- **Mise en route → Miroir ouvert** : l’étape distingue le miroir sur cet écran (bouton) du miroir sur un autre écran, dont elle donne l’adresse sur le réseau local.
- **Clés et jetons → Extraction des souvenirs** (ex-« Mémoire personnalisée ») : le fournisseur se choisit d’abord (OpenAI par défaut, Mistral, ou « Mon serveur ») ; l’adresse, le modèle et le secours ne sont demandés qu’avec « Mon serveur ». Le champ « Nom affiché », qui ne servait nulle part, n’est plus proposé.
- **Temps de conversation** : le prix par minute de Mistral n’apparaît plus quand la conversation passe par OpenAI.
- **Orbe et écran de veille** : « Revenir à 100 % » est un vrai bouton ; avec l’album Google Photos, les images locales deviennent un secours replié.

**Corrigé**

- **Sécurité, réseau local** : les contrôles d’accès lisaient l’adresse brute, alors que le routeur décode les `%xx` : `/%61pi/state` était servi comme `/api/state` à un appareil non autorisé. Ils lisent désormais le chemin décodé ; `/voice-audio` rejoint les chemins réservés aux appareils autorisés.
- **Satellites** : recharger le miroir, ou l’ouvrir dans un autre onglet, ne coupe plus la conversation en cours sur un satellite.
- **Satellites avec Mistral** : une question dite d’une traite après « Cornelius » n’est plus perdue ; le son reçu avant la fin de la connexion attend au lieu d’être jeté.
- **Caméra** : une caméra débranchée un instant, ou muette après une mise en veille, est rouverte toute seule (après 1 s, puis toutes les 2 à 15 s) et l’administration affiche « Caméra déconnectée » entre-temps. La caméra du navigateur se rouvre de même.
- **Installation Linux** : relancer l’installateur sur une machine avec carte graphique ne casse plus ONNX Runtime.
- **Tests navigateur** : le serveur de test n’écoute plus sur le réseau local et ne s’annonce plus aux satellites.
- Tests : la liste des notices se compare sans tenir compte des fins de ligne ; le dossier temporaire du test de suppression de profil s’efface après la fermeture de la base ; les specs de vision et d’images ne dépendent plus des modèles installés sur le poste.

### 2026-11-09 : suites de relecture (couleur, bouton, fin de parole, volume)

**Corrigé**

- **Home Assistant → couleur** : une teinte sombre (`[128, 0, 128]`), relue par Home Assistant à pleine intensité (`[255, 0, 255]`), est maintenant confirmée : les deux couleurs sont comparées à pleine intensité.
- **Satellites → volume à la voix** : la fiche du satellite dans l’administration suit un réglage fait à la voix. Au volume 0, Cornelius rappelle que les sonneries du satellite (réveils, minuteurs, rappels) sont muettes aussi.

**Documentation**

- Confidentialité : le bouton du satellite coupe le micro en veille et ferme la conversation pendant une conversation.
- Satellites et administration : le délai de fin de parole propre au satellite est pris à l’ouverture, un changement vaut pour la conversation suivante ; volume 0 et sonneries.
- Home Assistant et architecture : couleur et blanc de `home_assistant__control`, comparaison à pleine intensité.
- Test de la route `POST /api/admin/home-assistant/control` avec `rgbColor`.

### 2026-11-08 : consigne des thermostats

**Ajouté**

- **Home Assistant → Régler les thermostats** (désactivé par défaut) : nouvel outil `home_assistant__climate`, pour la consigne seulement (« mets le bureau à 20 degrés »). La valeur est ramenée à la plage et au pas du thermostat, envoyée par `climate/set_temperature` puis confirmée par relecture ; un thermostat arrêté est refusé, le mode n’est jamais changé. Réglage `climateControl` de `PATCH /api/admin/home-assistant/access`, table `home_assistant_climate`. Les thermostats restent lisibles par `home_assistant__read`.

### 2026-11-08 : modes, ventilateurs, scripts et scènes

**Ajouté**

- **Home Assistant** : `input_boolean.*` (modes, « passe en mode nuit »), `fan.*`, `script.*` et `scene.*` se commandent avec `home_assistant__control`. Un script se lance (`turn_on`) et s’arrête (`turn_off`), une scène s’active seulement ; leur lancement est confirmé par la mise à jour de l’état. Les ventilateurs et scènes suivent l’exposition par défaut de Home Assistant pour l’import Assist. L’administration affiche « Lancer », « Arrêter » ou « Activer » selon le type.

**Changé**

- `input_boolean.*` passe des capteurs (lecture seule) aux appareils commandables. À la mise à jour, les `input_boolean` déjà cochés sont décochés : une sélection faite pour lire un mode ne devient pas une autorisation de le changer. Recochez ceux que Cornelius doit pouvoir changer.

### 2026-11-08 : nouveaux appareils Home Assistant signalés

**Ajouté**

- **Home Assistant** : un appareil apparu dans Home Assistant depuis le dernier enregistrement de la sélection est marqué « Nouveau » dans la liste, avec un compteur ; champ `newEntities` de la vue, ligne « Nouvel appareil Home Assistant à cocher » au journal. Rien ne devient utilisable sans être coché.

### 2026-11-08 : temps de conversation

**Ajouté**

- **Mise en route → Temps de conversation** : minutes et nombre de conversations d’aujourd’hui, du mois et du mois précédent, dans le fuseau du foyer (70 jours gardés), par fournisseur vocal. Le coût n’est estimé que pour le temps passé avec Mistral, facturé à la minute, et avec un prix par minute saisi (aucun par défaut, en $ ou en €) ; OpenAI, facturé aux jetons, n’a pas d’estimation. Seule une conversation devenue prête est comptée, y compris quand la clôture n’est pas acquittée. Table `voice_usage_days`, routes `GET /api/admin/voice-usage` et `PATCH /api/admin/voice-usage/price`.

- Gestes configurables des satellites compatibles. Un geste peut couper le micro, qui se rouvre au bouton.

### Album Google Photos dans l’écran de veille

**Ajouté**

- Source expérimentale Google Photos : lien d’album partagé, aperçu, actualisation réglable et retour aux images locales. Les images sont relayées depuis Google sans import sur disque, sans clé API ni connexion au compte. Le connecteur dépend du format non officiel de la page partagée et ne lit que sa page initiale (500 entrées au maximum). Voir [les réglages et limites](docs/fonctionnalites/google-photos.md).

## 0.3.0 · 2026-11-09

Les satellites gagnent le bouton qui ferme la conversation, le volume à la voix et une fin de parole propre à chacun. Home Assistant règle la couleur et le blanc des lumières. S’y ajoutent les alarmes, minuteurs et rappels, le déclencheur Home Assistant et le serveur Live compatible.

### 2026-11-09 : réglages migrés dans le formulaire des modules

**Corrigé**

- Modules : le formulaire d’une source montre ses réglages migrés par `configMigrate` quand le module a augmenté sa `configVersion`. Les nouveaux champs n’y apparaissent plus vides ou éteints alors que la collecte, elle, les remplissait. Rien n’est écrit en base avant l’enregistrement du formulaire, et une migration qui échoue laisse voir les réglages enregistrés tels quels.

### 2026-11-08 : volume du satellite à la voix

**Ajouté**

- Outil vocal `satellite__volume`, proposé seulement dans une conversation de satellite : « parle plus fort », « moins fort » (deux crans) ou « mets le volume à 5 » (0 à 10). Le volume est enregistré comme depuis l’administration et envoyé aussitôt au satellite (`settings`).

### 2026-11-08 : couleur et blanc des lumières

**Ajouté**

- **Home Assistant → couleur des lumières** : « mets le salon en bleu », « blanc chaud au bureau ». L’outil `home_assistant__control` reçoit `rgbColor` (`[r, g, b]`, 0 à 255) et `colorTempKelvin` (1500 à 9000 K, ramené à la plage de l’ampoule), seulement pour `turn_on` et une lumière qui les accepte (`color`, `colorTemp` dans le catalogue, lus dans `supported_color_modes`). La commande n’est confirmée que si l’état relu les montre, à 40 par canal et 150 K près. Plus besoin d’une action HTTP par couleur.

### 2026-11-08 : fin de parole propre à chaque satellite

**Ajouté**

- **Satellites audio → Fin de parole sur ce satellite** : « Comme le foyer » (par défaut) ou un délai propre (5 s à 1 min dans l’administration, 3 à 300 s par l’API), pour sa conversation seulement. Champ `silenceCloseMs` des satellites (`PATCH /api/admin/satellites/:id`), table `satellite_silence`.

### 2026-11-08 : bouton du satellite pendant une conversation

**Ajouté**

- Message satellite `{"type":"session","action":"end"}` : le bouton pressé pendant une conversation de ce satellite la ferme (raison « Fin de conversation au bouton du satellite. »), sans attendre le silence. Ignoré pour la conversation d’un autre satellite ou du miroir. `welcome` annonce `features: ["session_end"]`, pour que le firmware ne change le rôle du bouton qu’avec un serveur qui le comprend.

### 2026-11-06 : démarrage depuis Home Assistant, serveur Live compatible

**Ajouté**

- Variable `CORNELIUS_LIVE_BASE_URL` : la conversation OpenAI (miroir et satellites) passe par un serveur compatible avec l’API Live, par exemple sur le réseau local, à la place de `https://api.openai.com/v1`. Création, fin de session et WebSocket Live suivent cette adresse. Voir [Configuration](docs/reference/configuration.md).
- **Mise en route → Voix de Cornelius → Serveur Live** : la même adresse se règle dans l’administration, sans redémarrage, et passe avant `.env`. Routes `GET` et `PATCH /api/admin/live-endpoint`.
- **Délégation : recherches et actions → Modèle de délégation** : liste « Selon le mode » (par défaut), `gpt-6-luna`, `gpt-6-astra`, et les modèles du serveur Live lus avec « Charger la liste » (`POST /api/admin/live-endpoint/models`). Un modèle choisi remplace celui du mode ; la vitesse et le raisonnement du mode restent. Route `PATCH /api/admin/delegation-model` et champ `delegationModel` de l’état.
- Route `POST /api/trigger/start`, ouverte au réseau local, avec un jeton facultatif `CORNELIUS_TRIGGER_TOKEN` (en-tête `Authorization: Bearer`, ou **Mise en route → Clés et jetons → Jeton de déclenchement**) ; sans jeton, un appel venant d’un navigateur est refusé : une automatisation Home Assistant (`rest_command`), par exemple au geste d’une baguette, ouvre une conversation comme le bouton **Démarrer**. Ni cookie ni en-tête `Origin` ; réseau local seulement, 30 appels par minute. La réponse donne `started`, `phase` et `reason`. Voir [Démarrer Cornelius depuis Home Assistant](docs/fonctionnalites/home-assistant.md#démarrer-cornelius-depuis-home-assistant).

### 2026-11-03 : fermeture après la première réponse

**Ajouté**

- **Fin de parole → Fermer après la première réponse** (désactivée par défaut) : la conversation se ferme dès que Cornelius a fini de répondre à la première demande, l’accueil ne comptant pas. Fonctionne dans toutes les ouvertures et sur les satellites ; après la fermeture, on rouvre comme après un silence. Réglage `PATCH /api/admin/reply-close` et champ `replyClose` de l’état.

### 2026-11-02 : alarmes, minuteurs et rappels

**Ajouté**

- Module natif **Alarmes et rappels** (Modules → Au quotidien), décrit dans [Les alarmes et les rappels](docs/fonctionnalites/alarmes-et-rappels.md) : réveils à heure fixe, répétés ou non, minuteurs et rappels, pour le foyer ou une personne. Le serveur les tient dans la base, les fait sonner même sans conversation, arrête une sonnerie sans réponse après une durée réglable (5 min par défaut) et note manquée une échéance passée de plus d’un quart d’heure pendant un arrêt. La page permet de créer, arrêter et supprimer une échéance.
- Outils vocaux `alarms__set`, `alarms__list` et `alarms__cancel` : « réveille-moi à 7 h en semaine », « mets un minuteur de 10 minutes pour les pâtes », « rappelle-moi d’appeler le garage demain à 14 h », « annule le minuteur ». Le serveur calcule l’heure et l’affiche dans une carte ; une personne non reconnue ne règle que des échéances du foyer. Activer ou couper les alarmes relance la conversation en cours.
- Sonnerie sur le miroir : carte ambrée au-dessus de l’orbe, écran de veille retiré, sonnerie au volume croissant (« Bips », « Alerte » ou l’un des six sons d’ouverture, réglable avec un bouton **Écouter**) ; un rappel sonne avec un carillon doux et ne montre son texte qu’à son propriétaire seul et reconnu. Une conversation coupe le son : Cornelius annonce ce qui sonne, « arrête » ou « encore dix minutes » y répondent (`alarms__respond`). Une échéance manquée est dite une fois à la conversation suivante, un rappel personnel seulement à son propriétaire.
- Satellites : une échéance réglée sur un satellite y sonne, si son firmware annonce `features: ["ring"]` dans `hello` (sinon, ou déconnecté, sur le miroir). Messages `ring` (start, stop) et `ring: action stop` (bouton), ajoutés au protocole version 1 sans le changer. La conversation qui s’ouvre sur ce satellite coupe la sonnerie et Cornelius l’y annonce.
- Bandeau au-dessus des informations permanentes, avec leur typographie : minuteur en cours et son compte à rebours à la seconde, prochain réveil (« 07:00, demain »), pense-bêtes du jour. Comme les informations permanentes, il ne s’affiche que devant une personne, avec les échéances du foyer et celles de la personne reconnue.

## 0.2.0 · 2026-11-02

Première version publiée : tout ce qui suit, du premier dépôt Git à la mémoire sur un serveur compatible OpenAI. C’est la version que reprend l’application [Home Assistant](https://github.com/lfpoulain/cornelius-ha).

### 2026-11-02 : mémoire sur un serveur compatible OpenAI

**Ajouté**

- Fournisseur de l’extraction mémoire au choix, dans **Mise en route → Clés et jetons → Mémoire personnalisée** : « OpenAI » (par défaut), « Mistral » ou un serveur compatible OpenAI de la maison, par exemple Ollama (contribution de thibautrey, #12). On y renseigne le nom, l’URL de base, la clé `CUSTOM_OPENAI_API_KEY` et le modèle, proposé par la détection des modèles ou choisi à la main. La demande passe par l’API Responses, puis par Chat Completions quand le serveur ne la connaît pas, et la réponse est vérifiée avec le schéma mémoire avant d’être appliquée. Le réglage de la voix et celui des images ne changent pas.
- Secours mémoire au choix, quand le fournisseur personnalisé échoue : « Aucun » (par défaut avec ce fournisseur), « OpenAI » ou « Mistral ». Avec « Aucun », une extraction qui échoue n’est envoyée à aucun autre service.

**Modifié**

- L’extraction mémoire ne suit plus le fournisseur de la conversation : elle a son propre choix. Sans réglage, elle reste chez OpenAI, et une installation qui avait choisi Mistral comme voix garde Mistral pour la mémoire.

### 2026-11-01 : add-on Home Assistant

**Ajouté**

- Cornelius tourne comme application (add-on) de Home Assistant OS, dans le dépôt séparé [cornelius-ha](https://github.com/lfpoulain/cornelius-ha), à ajouter à la boutique de Home Assistant : serveur et perception sur la box, miroir sur un autre appareil. Page [Installer dans Home Assistant](docs/installation/home-assistant.md).
- `CORNELIUS_SUPERVISED=1` : sous un superviseur autre que systemd, un redémarrage demandé par l’administration quitte simplement au lieu de relancer le serveur en arrière-plan, et un démarrage incomplet (port HTTPS déjà pris) arrête le serveur pour que le superviseur le voie.
- `CORNELIUS_TRUST_LOOPBACK=0` : une requête venue de `127.0.0.1` n’est plus traitée comme l’ordinateur du miroir (miroir sans autorisation, mot de passe par défaut accepté). L’add-on s’en sert, car sur le réseau de l’hôte la boucle locale est partagée avec Home Assistant et ses autres applications. Sans la variable, rien ne change.

**Corrigé**

- Sous Linux et macOS, l’annonce mDNS des satellites répond enfin aux recherches : la socket était liée à l’adresse de l’interface et ne recevait aucun paquet multicast, si bien qu’un satellite ne trouvait pas Cornelius seul. Windows n’est pas concerné et reste inchangé.

### 2026-10-29 : ARM64 et Raspberry Pi

**Ajouté**

- Installation sous Linux en ARM64 : `scripts/install-linux.sh` vérifie le processeur (x86-64 ou ARM64, 32 bits refusé) et n’accepte que `--gpu auto` ou `cpu` en ARM64.
- Mode petite machine, reconnu seul sur un Raspberry Pi (nom de la carte dans le device tree) ou imposé par `CORNELIUS_SMALL_MACHINE` : vision locale retirée (module **Vision** masqué), générateur d’images local retiré (seul OpenAI reste ; des images jusque-là locales restent désactivées tant que l’administration ne les réactive pas), visages cherchés sur une image de 640 pixels de large puis reconnus sur l’image entière. Les réglages enregistrés sont gardés.
- L’installateur ne télécharge pas le modèle de vision sur une petite machine (`perception/download_models.py --no-vision`).
- Page [Installer sur Raspberry Pi](docs/installation/raspberry-pi.md).
- `npm run password` choisit le mot de passe de l’administration depuis un terminal (saisie masquée, gardé en base comme celui de la **Mise en route**, sans redémarrage). L’installateur Linux le propose à la fin tant que le mot de passe de départ est en place, puis affiche l’adresse de l’administration depuis un autre appareil : une installation par SSH n’est plus bloquée par le refus du mot de passe de départ à distance.

**Corrigé**

- Avec `--systemd`, l’installateur Linux active le « linger » du compte (`sudo loginctl enable-linger`) : les services ne s’arrêtent plus à la fermeture du terminal SSH et démarrent avec l’ordinateur, sans session ouverte. Constaté sur un Raspberry Pi 5 sous Raspberry Pi OS Lite.
- Le miroir cache le pointeur de la souris quand elle ne bouge pas depuis 3 secondes, et dès l’ouverture de la page. Sous Wayland (cage, labwc), Chromium dessine son propre pointeur, qu’aucun outil du système ne cache.

### 2026-10-28 : fin au regard malgré la parole

**Modifié**

- Avec l’ouverture au regard, parler en détournant les yeux ou de loin, souvent à quelqu’un d’autre, ne garde plus la conversation ouverte : elle se ferme après « Terminer après la perte du regard ». Seule une réponse de Cornelius en cours repousse encore cette fin.

### 2026-10-27 : Mistral comme fournisseur vocal

**Ajouté**

- Fournisseur de la conversation au choix, dans **Mise en route → Voix de Cornelius** : « OpenAI · GPT Live » (par défaut) ou « Mistral · Voxtral 3 » (contribution de thibautrey, #4). Avec Mistral, Voxtral écoute et parle, Mistral Small répond, appelle les outils de Cornelius et extrait les souvenirs.
- Clé `MISTRAL_API_KEY`, dans « Clés et jetons » ou `.env`. Le changement de fournisseur exige sa clé et une conversation terminée.
- Avec Mistral, facturé à la minute : fermeture après 20 secondes sans activité, 15 minutes au plus, session supprimée chez Mistral à chaque fermeture.

**Modifié**

- « Bloquer OpenAI » devient « Bloquer les services IA » et coupe les deux fournisseurs.
- La carte « Voix de Cornelius » passe de la personnalité à « Mise en route ».
- Documentation : page [Le fournisseur vocal](docs/fonctionnalites/fournisseur-vocal.md), confidentialité, administration et configuration à jour.

### 2026-10-23 : réglages du micro

**Ajouté**

- Micro et haut-parleurs : interrupteurs « Réduction du bruit du navigateur » et « Gain automatique du micro », propres au navigateur du miroir. L’annulation d’écho reste toujours active.
- « Tester le micro » : niveau du micro pendant dix secondes, et ce que le navigateur a vraiment appliqué.

**Modifié**

- Consigne d’interruption de GPT-Live alignée sur le guide d’OpenAI : il s’arrête dès qu’on le coupe, même au milieu d’une phrase ou pendant l’attente d’un résultat.

### 2026-10-23 : envoi par e-mail

**Ajouté**

- Module natif **E-mail** (groupe « Capacités de Cornelius ») : « envoie-moi cette image », « envoie l’image du phare à Baptiste », « envoie-moi l’adresse ». L’image affichée, ou l’une des trois dernières, part en pièce jointe ; un court message part sans image.
- Compte d’envoi SMTP chiffré (TLS ou STARTTLS), avec les réglages de Gmail, iCloud, Orange, Free, SFR et OVH en un clic, « Tester la connexion » et un e-mail d’essai par destinataire. Mot de passe `CORNELIUS_SMTP_PASSWORD`, aussi dans « Clés et jetons » ; les espaces d’un mot de passe d’application sont retirés.
- Destinataires fixés dans l’administration, reliés ou non à un profil, plusieurs adresses par profil possibles (« Artus travail ») : la conversation ne connaît que leurs noms, jamais leurs adresses, qui ne sont pas diffusées au miroir. « Envoie-moi » vise la personne reconnue ; une image d’une personne ne part que pour elle ; vingt e-mails par heure au plus ; un envoi incertain n’est jamais répété.
- Client SMTP sans dépendance (`server/smtp.ts`), testé contre un faux serveur local chiffré.

**Modifié**

- Les identifiants `agents`, `home_assistant`, `http`, `image`, `mail`, `memory`, `ui`, `vision` et `web` sont réservés aux outils du cœur : un module qui en prend un est refusé.
- Les tests unitaires des modules ne chargent plus le dépôt `cornelius-modules` voisin.

### 2026-10-23 : caméra à l’envers

**Ajouté**

- Caméra : interrupteur « Caméra montée à l’envers » dans l’administration. L’image est retournée de 180° par la perception, pour la caméra du serveur comme pour celle du navigateur, avant la détection des visages et l’aperçu.

### 2026-10-22 : écran de veille

**Ajouté**

- Écran de veille du miroir : des peintures et vos photos plein écran quand personne n’est devant lui, à la façon d’un cadre d’art. Quand une personne arrive, l’orbe réapparaît devant l’image, qui se grise, s’enroule et s’effondre dans l’orbe en laissant paraître le noir.
- Rubrique « Écran de veille » de l’administration : activation, rythme des images, délai de retour, envoi de photos et sélection de 32 peintures du domaine public à télécharger (Wikimedia Commons), dont 16 verticales.
- Transitions au choix (Aspiration, Cendres, Onde, Mosaïque, Rideau, Fondu), « Au hasard » et « Sans transition », avec leur durée réglable (1 s par défaut).
- Retrait des images par sélection : cases sur les vignettes, filtres (peintures, photos, verticales, horizontales) et « Tout sélectionner ». Le sens d’une photo de téléphone tient compte de sa rotation.
- Trois affichages des images, jamais étirées : entière de bord à bord, comme une toile, ou plein écran.
- L’orbe revient au moindre mouvement, ou selon le réveil de Cornelius : selon ce qui ouvre la conversation (présence, regard, mot « Cornelius »), réservé aux personnes reconnues si l’ouverture l’est.

### 2026-10-20 : contrat des modules 0.2.0

Cornelius passe en 0.2.0. Ces ajouts restent compatibles `apiVersion: 1` ; un module qui s’en sert déclare `minCoreVersion: '0.2.0'`.

**Ajouté**

- Affichage permanent recalculé à l’heure dite (`refreshAt`), sans réseau : l’horloge à chaque minute, le compte à rebours des bus, la météo à minuit.
- Arguments typés des outils vocaux (entier borné, choix, oui-non), contrôlés par le cœur et passés aux modules : « on fait quoi samedi ? », « et le SP98 ? ».
- Fuseau horaire du foyer donné aux modules (`CORNELIUS_TIMEZONE`, Europe/Paris par défaut).
- Les modules se présentent eux-mêmes dans l’administration (`display`) : nom, description, icône, groupe, mots-clés, exemple et phrase vocale. L’aperçu de chaque source vient de sa carte.
- Formulaire des sources : listes déroulantes (`enum`, `oneOf`) et listes répétées (`type: "array"`), erreurs sous chaque case.
- Client HTTP des modules : redirections GET suivies (trois au plus, sans passage à http ni jeton renvoyé ailleurs), encodage respecté, réponse coupée signalée (`truncated`), User-Agent par défaut, cache partagé facultatif (`cacheMs`).
- `createTestModule` dans `#cornelius/testing` : un module se teste en quelques lignes, contrat vérifié par `contract()`.

**Modifié**

- Un relevé vide est présenté par le module s’il sait le dire (« Aucun passage prévu »), avec le statut « empty » ; sinon la phrase générique, comme avant.
- Fraîcheur d’un relevé bornée à 24 heures au lieu d’une.
- Modules livrés : l’horloge, la météo (jours passés écartés, changement de jour à minuit) et les bus (compte à rebours, « aucun passage ») suivent l’heure du foyer.
- `npm test` et `npm run test:modules` n’affichent plus l’avertissement de SQLite.

### 2026-10-20 : modules externes

**Ajouté**

- Modules externes : Cornelius charge aussi le dépôt `cornelius-modules` cloné à côté de lui (ou `CORNELIUS_MODULES_DIR`), mis à jour sans mettre à jour Cornelius. Un module externe ne remplace jamais un module livré. `npm run test:modules` lance leurs tests.
- Champ facultatif `minCoreVersion` du contrat v1 : un module qui demande un Cornelius plus récent est refusé avec la raison.

**Modifié**

- Client HTTP des modules : une adresse qui redirige donne « La source renvoie vers une autre adresse : utiliser son adresse finale. » au lieu de « Connexion interrompue avant la réponse. ».
- Le tutoriel « Créer un module » et le gabarit `_template` passent dans [cornelius-modules](https://github.com/lfpoulain/cornelius-modules), où s’écrivent les nouveaux modules. Cornelius garde la page d’utilisation des modules et la référence du contrat.
- Les modules importent le contrat par `#cornelius/addons` et `#cornelius/validation`, et leurs tests le cœur par `#cornelius/testing`, au lieu de chemins `../../shared/` et `../../server/`.

### 2026-10-19 : satellites audio

**Ajouté**

- Satellites audio (Waveshare ESP32-S3-AUDIO-Board, firmware ESP-IDF séparé) : « Cornelius » entendu dans une autre pièce ouvre une conversation en voix seule, relayée par l’ordinateur vers OpenAI (session Live en WebSocket, PCM 16 kHz). Une seule conversation à la fois dans la maison ; le miroir affiche « Conversation en cours : » et la pièce.
- Mot d’appel sur plusieurs flux à la fois (un état openWakeWord par appareil) et départage du miroir et des satellites au meilleur score.
- Installation sans saisie : réseau de configuration du satellite pour le Wi-Fi, annonce mDNS de Cornelius (`_cornelius._tcp`, `CORNELIUS_MDNS`), association dans **Administration → Satellites audio**.
- Réglages de chaque satellite : pièce, conversations au nom d’une personne ou du foyer, volume, couleur et luminosité de l’anneau, veilleuse, écoute attentive (couper la parole à Cornelius grâce à l’annulation d’écho du satellite).
- Protocole des satellites documenté pour le firmware ; simulateur de satellite et sonde Live (`scripts/satellite-sim.ts`, `scripts/satellite-sonde.ts`).

**Modifié**

- Certificat du réseau local signé en SHA-256, et même clé gardée quand il est recréé : les satellites retiennent l’empreinte de cette clé.
- L’extracteur de souvenirs ne prend plus « Cornelius », l’assistant qu’on interpelle, pour le sujet d’un fait.

### 2026-10-15 : préparation de la publication

**Ajouté**

- `models/cornelius.onnx.LICENSE` : licence (CC BY-NC-SA 4.0) et attributions du modèle du mot d’appel, suivies par Git avec lui.
- `perception/install_wake_features.py` vérifie l’empreinte SHA-256 des deux modèles de prétraitement d’openWakeWord, et remplace un fichier abîmé.

**Modifié**

- Le générateur du mot d’appel quitte le dépôt et devient un projet séparé, [wakeword-generator](https://github.com/lfpoulain/wakeword-generator). Cornelius garde le modèle `models/cornelius.onnx`, prêt à l’emploi.
- Exemples et données de test neutres : prénoms, pièces et arrêts de bus fictifs ou génériques.

### 2026-10-08 : réglages depuis l’administration et miroir plus lisible

**Ajouté**

- Mot de passe administrateur changé depuis **Mise en route** (empreinte scrypt en base, prioritaire sur `.env`), les autres navigateurs étant déconnectés.
- Bouton « Redémarrer le serveur » dans **État du système** (systemd, ou nouvelle instance avec les scripts).
- Caméra : choix de la résolution (640 x 480, 1280 x 720 recommandée, 1920 x 1080) et des images par seconde (15, 30 recommandée), avec un conseil et l’image réellement reçue ; aperçu plus net.
- Taille de l’orbe réglable de 50 à 150 % dans **Personnaliser Cornelius**.
- Module « Cartes » : nombre de cartes à l’écran (1 à 4), durée d’affichage et cartes raccourcies ou entières au second plan.
- Caméra plus simple à régler : elle reste allumée tant que la page Caméra ou Visages est ouverte (même quand le mode d’ouverture l’éteint en veille), la liste ne se vide plus et le choix n’est plus grisé pendant une conversation ; un visage se mémorise quel que soit le mode d’ouverture.
- « Voir le miroir » et « Activer et ouvrir le miroir » ouvrent le miroir dans sa propre fenêtre, l’administration restant ouverte ; un second clic ramène la même fenêtre sans la recharger.
- Génération d’image avec OpenAI (images 1024 × 1024 acceptées par le miroir) : choix « Sur ce PC » ou « Avec OpenAI » dans le module, avec la même clé que la conversation (GPT Image 2.5 Flare par défaut, Sunburst ou GPT Image 1 mini, trois qualités) ; le générateur local s’arrête alors.
- Voix de Cornelius au choix parmi les 22 voix de GPT-Live (Cedar par défaut, Marin conseillée aussi pour le français) ; consignes de langue renforcées pour un français de France.

**Modifié**

- Caractère par défaut : pendant l’attente d’un résultat, Cornelius réfléchit à voix haute avec des tournures à rallonge au lieu de « je vais chercher ».
- Orbe grise en veille : rien n’est envoyé à OpenAI tant qu’aucune conversation n’est ouverte.
- Pastille de regard : maintenue 1,2 s et passage vert / gris en fondu, sans clignotement.
- Cartes du miroir un cinquième plus petites sur grand écran.
- Modules : une seule liste ; les commandes HTTP sont un module comme les autres (plus d’onglets Informations et Commandes).
- Home Assistant : après une commande, le nouvel état est guetté jusqu’à 3 secondes ; un appareil lent n’est plus annoncé « non confirmé ».
- Administration : écart entre les cartes de Mise en route et d’État du système.
- Carte Transports : plus de mention « (théorique) » ; Cornelius le précise seulement à l’oral.

**Corrigé**

- « Cornelius » pour tout le monde avec reconnaissance : la conversation se coupait juste après la question, sans reconnaître la personne. L’ouverture de la caméra bloquait l’écoute du micro par la perception ; elle se fait désormais en tâche de fond, et les 8 secondes pour reconnaître la personne comptent à partir de la première image de la caméra.
- Avec la reconnaissance cochée, « Cornelius » pour tout le monde garde la caméra allumée en veille : la personne est reconnue dès le mot d’appel. La perception ouvre directement la caméra et la résolution enregistrées, au lieu de l’entrée par défaut puis de la bonne.
- Micro gardé prêt signalé « Bêta » : il reste expérimental.
- Micro gardé prêt : la phrase dite pendant l’ouverture n’est plus rejouée avec ses blancs. Les silences sont raccourcis jusqu’à rattraper le direct, et Cornelius répond plusieurs secondes plus tôt.

### 2026-10-06 : réseau local, clés dans l’administration et licence

**Ajouté**

- Accès depuis le réseau local, en HTTPS (port 3443 par défaut) : miroir et administration sur un téléphone, une tablette ou un autre ordinateur ; certificat créé par Cornelius, appareils autorisés une fois par le mot de passe administrateur. `CORNELIUS_LAN=0` revient à l’ordinateur seul.
- Carte « Clés et jetons » dans Mise en route, et champ de saisie dans les modules : clé OpenAI et jetons Météo et Transports pris en compte sans redémarrage.
- Licence PolyForm Noncommercial 1.0.0 (`LICENSE`) et notices des projets tiers (`THIRD_PARTY_NOTICES.md`, `npm run notices`).

**Modifié**

- Miroir : plus de « Je vous écoute… » ni de « Je parle… » sous l’orbe ; seul « Je réfléchis… » reste.
- Miroir : informations permanentes un quart plus petites sur grand écran (1920 x 1080 et au-delà).

**Corrigé**

- Scripts de démarrage (Windows et Linux) : des dépendances incomplètes ou périmées sont réinstallées (`npm ci`) au lieu d’échouer sur « 'tsc' n’est pas reconnu » ou « Cannot find package …tsx ».

### 2026-10-06 : premier lancement, interface et documentation

**Ajouté**

- Rubrique « Mise en route » en tête de l’administration : elle liste ce qu’il reste à faire (clé OpenAI, service caméra, caméra, miroir, voix, visages, mot d’appel, mot de passe, accès OpenAI) et mène au bon réglage.
- Le miroir affiche en langage courant la raison pour laquelle Cornelius ne répond pas, sans motif technique.
- Le miroir signale quand il est affiché dans un autre onglet et propose **Afficher ici**.
- Les modules déclarent les jetons dont ils ont besoin : le badge « Jeton manquant » apparaît avant l’ajout d’une source.
- Un identifiant de source est déduit du nom affiché, et la phrase à dire pour obtenir l’information est proposée.
- Installation de la vision et de la génération d’images en trois étapes : choisir, installer, puis activer.
- Champs décimaux avec virgule, contraste élevé, confirmations accessibles au clavier et au lecteur d’écran.

**Modifié**

- Les demandes de l’administration au serveur sont limitées à 15 s, avec des messages compréhensibles.
- La session administrateur dure une heure après la dernière action, et la plus ancienne laisse sa place au lieu de refuser une nouvelle connexion.
- « Quand il écoute » : cartes réordonnées, réglages avancés repliés, « Micro gardé prêt » au lieu de « Tampon audio avancé ».
- Une seule barre « Enregistrer » / « Annuler » pour les réglages chiffrés, avec une garde avant de quitter la page.
- Miroir lisible à distance, en portrait comme en paysage, avec une seule ligne d’état.
- « Le foyer et les visages » : membres d’abord, consentement à la mémoire dès la création, noms uniques, suppression détaillée.
- Le vocabulaire de l’interface dit « Cornelius » au lieu de « Luna », et « service caméra » au lieu de « perception ».
- `scripts/start.sh` et `start.ps1` recompilent l’interface quand le code a changé.

**Documentation**

- Documentation réécrite et rangée par thème dans `docs/`, avec un README court à la racine. Les anciens documents datés sont supprimés : leur contenu encore exact est repris dans les nouvelles pages.

### 2026-10-05 : ouverture en deux questions, Linux et navigateur ordinaire

**Ajouté**

- Ouverture de la conversation en deux questions indépendantes : « Ce qui l’ouvre » (la présence, le regard ou « Cornelius ») et « Qui peut l’ouvrir » (tout le monde ou les membres du foyer). Elles remplacent les quatre modes et les cases qui se recouvraient. Les anciens réglages sont convertis au démarrage.
- Installation Linux (Debian, Ubuntu, Arch) avec `scripts/install-linux.sh` et deux services systemd (serveur et perception).
- Scripts de cycle de vie : `dev` (développement), `start` (production), `stop` et `restart`, en `.sh` et en `.ps1`.
- Son d’ouverture facultatif, au choix parmi six sons synthétisés sur place.
- **Fin de parole** : fermeture après un silence réglable (de 3 à 300 s, désactivée par défaut), même si la personne reste devant le miroir.
- **Reconnaître la personne pendant la conversation** avec « Cornelius » pour tout le monde : la caméra s’allume le temps de la conversation.
- **Accueil à l’ouverture** réglable : « Bonjour » et le prénom, accueil libre selon la personnalité, ou aucun accueil.
- Recherche web activable ou non dans **Modules**.
- Home Assistant : lecture des capteurs, import de la sélection Assist et option **Réserver aux personnes reconnues**.
- Génération d’images : préchargement du modèle, interruption réelle, rappel des trois dernières images, placement selon la mémoire graphique libre, PyTorch choisi selon la carte graphique (NVIDIA ou AMD).
- Gabarit de module dans `addons/_template`.

**Modifié**

- Présence plus stable : une identité confirmée tient tant que le visage reste suivi (8 s par défaut, réglable).
- Ouverture vocale plus rapide : la connexion n’attend plus le micro, et la session est prête plus tôt.
- Copies de sécurité de la base : seules les deux plus récentes sont gardées, et l’effacement d’un profil, d’un visage ou d’un souvenir s’y applique aussi.
- La description d’une image vue par la vision locale n’est plus dite deux fois.
- Cartes : une carte qui répète celle d’un module n’est plus empilée ; animation née de l’orbe.
- `start.ps1` explique pourquoi le serveur ne démarre pas.
- Tests rangés par outil (`tests/e2e`, `tests/python`), intégration continue sur la version de `.nvmrc`, avec contrôle du formatage.

**Retiré**

- Le lancement automatique d’un navigateur dédié au miroir (service systemd, profil de navigateur et scripts). Le miroir s’affiche désormais dans un navigateur ordinaire, en plein écran (F11).

### 2026-09-29 : licences

- Inventaire des licences du code, des polices, des composants et des modèles, avec une liste de vérifications avant publication.

### 2026-09-23 : agents Hermes et premier dépôt Git

- Connexion d’un agent personnel Hermes par personne : délégation de demandes longues, suivi des réponses, questions et accords.
- Premier enregistrement du projet dans Git.

### 2026-09-22 : mémoire, vision et affichage permanent

- Mémoire personnelle : extraction des souvenirs après la conversation, rappel à la demande, rubrique « Mémoire » pour consulter, corriger ou oublier.
- Vision locale : un seul modèle de description de scène (LFM2.5-VL, en 450M, 1,6B ou 3B), installable depuis l’administration. Le détecteur d’objets séparé est retiré.
- Questions visuelles ciblées, par exemple « De quelle couleur est ma tasse ? ».
- Affichage permanent des sources sur le miroir, sans demande vocale.
- Recherche web native dans la délégation, avec les liens des sources sur la carte.
- Démarrage audio accéléré : confirmations de présence et de regard raccourcies, micro préparé dès le premier visage.

### 2026-09-21 : outils seulement et modules découverts

- Plus aucun fait n’est préchargé à l’ouverture de la conversation : chaque information vient d’un appel d’outil.
- Les modules du dossier `addons/` sont découverts au démarrage et validés ; un module invalide est ignoré sans bloquer les autres.
- Audit complet du fonctionnement et des priorités.

### 2026-09-18 : étapes 3 et 4 validées

- Modules Météo (Météo Concept) et Transports (PRIM) vérifiés avec de vraies données, commandes HTTP, contrat des modules figé en version 1.
- Écran de diagnostic (santé des sources, dernières commandes) et recette guidée (`npm run recette`).
- Orbe plus lisible : états de connexion, d’écoute, de réflexion et de parole distincts.
- Trois modes d’ouverture (détection, identification, regard) et mode vie privée.

### 2026-09-17 : voix et caméra

- Conversation vocale en WebRTC, contrôlée par le serveur, avec délégation des recherches et des outils.
- Reconnaissance des visages (YuNet et SFace) et détection locale de la voix (Silero), premiers essais sous Windows.
- Accueil parlé quand une personne est reconnue.

### 2026-09-15 : spécification

- Architecture et plan de développement de la première version : miroir familial pour mini-PC Linux, conversation vocale, profils, cartes et modules.
