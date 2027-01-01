# Dépannage

Cette page aide à comprendre pourquoi Cornelius ne répond pas, ne démarre pas ou répond lentement, et à demander de l’aide. Elle s’adresse à la personne qui a installé le miroir.

## Par où commencer

1. **Regardez la ligne d’état du miroir.** Sous le nom « cornelius / », une phrase dit ce qui empêche Cornelius de répondre. Leur liste est dans [Le miroir](miroir.md#la-ligne-détat).
2. **Ouvrez l’administration** (`http://127.0.0.1:3000/admin`) **et suivez la rubrique « Mise en route ».** Chaque étape « À faire » dit quoi faire et porte un bouton pour agir. La liste se met à jour seule.
3. **Lisez le panneau de conversation**, en haut de chaque rubrique : il donne le premier motif qui bloque le démarrage.
4. **Consultez « État du système », puis « Journal »** si la cause n’est toujours pas claire.

## Problèmes courants

| Ce que vous voyez | Cause probable | Que faire |
|---|---|---|
| Localive refuse la connexion ou les noms des voix manquent | Le jeton peut manquer, le moteur démarre ou le serveur ne publie pas son état. | Dans **Modèle de conversation → Local / personnalisé → Localive**, vérifiez l’adresse et le **Jeton Localive** éventuel, puis cliquez sur **Vérifier la connexion**. Si seul `/health` est indisponible, les choix par genre restent utilisables. |
| « Cornelius n’est pas encore configuré » ou « Clé du fournisseur vocal absente » | Le service sélectionné n’a pas de clé. | Dans **Modèle de conversation**, choisissez **Distant** ou **Local / personnalisé**, puis le service, enregistrez sa clé et validez le changement avec **Utiliser**. Une clé OpenAI n’est nécessaire que pour les fonctions qui l’utilisent. |
| « Service caméra arrêté. Si cela dure, redémarrez Cornelius. » ou « Écoute du mot « Cornelius » arrêtée » | Le service caméra (perception) ne tourne pas. Il lit la caméra et entend aussi le mot « Cornelius ». | Attendez une minute : Cornelius relance ce service quand il s’arrête. Si le message reste, redémarrez Cornelius avec `scripts/start.sh` (`scripts\start.ps1` sous Windows), qui démarre aussi ce service. S’il s’arrête encore, lisez `data/run/logs/perception.err.log`. Si le script dit « Python de perception introuvable », l’environnement Python n’est pas installé : voir [Installation sous Linux](../installation/linux.md) ou [Installation sous Windows](../installation/windows.md). |
| Un réveil ou un minuteur s’affiche mais ne sonne pas | La voix n’est pas activée sur le miroir : le navigateur bloque le son tant qu’on n’a pas touché la page. | Touchez **Activer la voix** sur le miroir, et autorisez durablement le son pour ce site (voir la ligne sur « Activer la voix »). Vérifiez aussi la sortie audio dans **Micro et haut-parleurs**, et **Modules → Alarmes et rappels → Écouter**. |
| « Caméra du miroir indisponible : vérifiez-la dans l’administration. » | Aucune caméra choisie, caméra débranchée ou utilisée par un autre logiciel. | Administration → Caméra et reconnaissance → Caméra du miroir : « Actualiser la liste », choisissez la caméra, puis « Utiliser cette caméra ». Fermez une visioconférence qui l’occuperait. |
| « Microphone refusé. Autorisez-le pour ce site dans le navigateur, puis réessayez. » | Le navigateur a bloqué le micro pour cette adresse. | Dans les réglages du site (icône à gauche de l’adresse), autorisez le micro, puis touchez « Activer la voix ». |
| « Micro occupé par une autre application. » ou « Aucun micro détecté. » | Un autre logiciel tient le micro, ou aucun micro n’est branché. | Fermez l’autre logiciel ou branchez un micro, puis réessayez. Le choix du micro se fait dans Administration → Micro et haut-parleurs. |
| « Le micro choisi dans l’administration est introuvable. » | Le micro enregistré a été débranché. | Rebranchez-le, ou choisissez-en un autre dans Micro et haut-parleurs → Audio de ce navigateur → Microphone. |
| Cornelius vous comprend mal, s’entend lui-même ou se laisse mal couper | Sa voix revient dans le micro par le haut-parleur, ou le micro est trop faible ou trop traité. | Dans Micro et haut-parleurs → Audio de ce navigateur : essayez sans « Gain automatique du micro », puis sans « Réduction du bruit du navigateur », et vérifiez avec « Tester le micro ». Dans le système, mettez le micro vers 70 % et coupez ses « améliorations audio ». Prenez comme haut-parleurs la sortie par défaut du système, baissez-les et éloignez-les du micro. Un micro de conférence avec annulation d’écho intégrée règle souvent le problème. |
| « Micro inaccessible depuis cette adresse » | Le miroir est ouvert par une adresse que le navigateur juge non sûre (`http://` avec une adresse IP). | Sur l’ordinateur de Cornelius, ouvrez `http://127.0.0.1:3000/` ; depuis un autre appareil, l’adresse en `https://…:3443/` (voir [Accès depuis le réseau local](reseau-local.md)). |
| Le bouton « Activer la voix » revient à chaque rechargement, à chaque ouverture de la fenêtre du miroir ou redémarrage du navigateur | Le navigateur ne garde pas l’autorisation du micro, ou bloque le son tant qu’on n’a pas touché la page (Brave et Firefox le font par défaut). | Autorisez durablement le micro et la lecture automatique pour ce site. Brave : cadenas à gauche de l’adresse, « Paramètres du site », puis « Microphone » et « Lecture automatique » sur « Autoriser » (ou `brave://settings/content/autoplay`, ajouter l’adresse du miroir dans « Autorisé »). Chrome et Edge : « Son » et « Microphone » sur « Autoriser » dans les paramètres du site. Firefox : « Lecture automatique : Autoriser l’audio et la vidéo ». Le miroir réactive alors la voix seul après un rechargement. Gardez toujours la même adresse : `127.0.0.1` et `localhost` sont deux sites différents. |
| « Le son a été coupé par le navigateur. Activez à nouveau la voix. » | Le navigateur a suspendu le son de la page. | Touchez « Activer la voix ». |
| Badge « Jeton requis » ou « Jeton manquant » sur Météo ou Transports | Le jeton du service manque. | Ouvrez **Modules → Météo** ou **Modules → Transports** et enregistrez le jeton dans la carte. Si vous utilisez `.env`, renseignez `CORNELIUS_METEO_CONCEPT_TOKEN` ou `CORNELIUS_PRIM_API_KEY`, puis redémarrez. Les deux jetons sont gratuits. Voir [Configuration](../reference/configuration.md). |
| Le miroir reconnaît les visages mais ne décrit plus la scène après une mise à jour | La reconnaissance des personnes et la description de scène utilisent des modèles différents. | Sur un ordinateur compatible, ouvrez **Modules → Vision**. Si **Installer la vision…** apparaît, installez LFM3-VL-2B. Vérifiez ensuite **Quand regarder**. [Vérifier la vision locale](../fonctionnalites/vision-locale.md). |
| « Node.js v… détecté : Cornelius demande Node.js 24.2 ou plus récent » | Le Node.js installé est trop ancien. | Installez la dernière version 24 de Node.js, puis relancez. |
| « Port 3000 déjà occupé (PID …). Choisissez un autre PORT dans .env. » | Un autre programme utilise déjà le port du serveur. Les scripts n’arrêtent que Cornelius, jamais un autre logiciel. | Fermez ce programme, ou choisissez un autre `PORT` dans `.env` (de 1024 à 65535), puis relancez. |
| « Le miroir est affiché sur un autre écran. » | Le miroir a été ouvert dans un autre onglet ou sur un autre appareil, qui a pris la main. | Fermez l’autre écran : le miroir revient seul en une dizaine de secondes. « Afficher ici » le reprend tout de suite. |
| « La conversation n’a pas pu s’ouvrir » ou « La conversation a été interrompue » | Le service de conversation a refusé ou coupé l’échange. | Ouvrez l’administration : le panneau Conversation donne la raison (clé refusée, crédit épuisé, serveur injoignable) et un lien vers **Modèle de conversation**. |
| « Accès aux services IA bloqué depuis l’administration. » | « Bloquer les services IA » a été utilisé. Le blocage reste après un redémarrage. | Administration → Quand il écoute → panneau de conversation → « Autoriser les services IA », ou l’étape « Accès aux services IA » de la Mise en route. |
| « Conversation arrêtée depuis l’administration. » | « Arrêter la session » a été utilisé. | « Démarrer la session » dans le panneau de conversation. Si le mot « Cornelius » ouvre la conversation, le dire suffit. |
| « Mot d’appel indisponible » | Le mot, openWakeWord ou ses fichiers de préparation manquent. | Relancez l’installateur avec `-Wake` sous Windows ou `--wake` sous Linux, puis redémarrez Cornelius. Voir [Le mot d’appel](../fonctionnalites/mot-d-appel.md). |
| « Cornelius » fonctionne mais le miroir ne sait pas qui parle | Le mot seul réveille le miroir. | Pour le prénom, choisissez la reconnaissance par caméra ou [mémorisez une voix](../fonctionnalites/reconnaissance-de-la-voix.md). Pour la mémoire sur le miroir, présentez-vous seul devant la caméra. |
| Le bouton pour mémoriser ma voix est grisé | Le micro du miroir n’est pas prêt, une conversation est active ou la reconnaissance manque. | Vérifiez **Mise en route**, ouvrez le miroir, activez son micro et terminez la conversation. Si l’option manque, installez avec `-Voice` ou `--voice`. |
| « Cornelius » ne réveille pas (ou réveille trop), alors que le modèle est prêt | Son trop faible ou en pointillés (tablette en économie d’énergie, Wi-Fi d’un satellite), ou seuil mal adapté. | **Micro et haut-parleurs → Diagnostic du mot d’appel** : trames par seconde, niveau du son, meilleur score et quasi-réveils de chaque appareil. Voir [Le diagnostic du mot d’appel](../fonctionnalites/mot-d-appel.md#le-diagnostic-du-mot-dappel). |
| « Connexion au serveur perdue, nouvelle tentative… » | Le serveur s’est arrêté ou redémarre. | Attendez quelques secondes : le miroir se reconnecte seul. Sinon, relancez Cornelius et lisez son journal de démarrage (ci-dessous). |
| Le script de démarrage dit « Le serveur s’est arrêté au démarrage » ou « Serveur non confirmé » (sous Windows : « Le backend s'est arrêté au démarrage » ou « Backend non confirmé ») | Une erreur empêche le serveur de démarrer. | Lisez la fin de `data/run/logs/backend.err.log` (voir ci-dessous). |
| « Hôte non autorisé. » | La page est ouverte sous un nom que Cornelius ne connaît pas. | Utilisez l’adresse IP de l’ordinateur, son nom suivi de `.local`, ou ajoutez le nom à `CORNELIUS_ALLOWED_HOSTS`. |
| « Accès réservé au réseau local. » | La demande vient d’Internet, ou `CORNELIUS_LAN=0` et elle vient d’un autre appareil. | Ouvrez Cornelius depuis la maison. Ne redirigez pas le port 3443 sur votre box. |
| Un autre appareil n’arrive pas à ouvrir `https://…:3443/` | Pare-feu, réseau Windows classé « Public », ou adresse de l’ordinateur changée. | Voir [Le pare-feu](reseau-local.md#le-pare-feu). Vérifiez l’adresse dans la carte **Accès depuis le réseau local**. |
| « Mot de passe par défaut : changez-le d’abord dans l’administration… » | La connexion vient d’un autre appareil alors que le mot de passe vaut encore `cornelius`. | Sur l’ordinateur de Cornelius, changez-le dans **Système → Accès et sécurité → Mot de passe administrateur**. Sans écran (installation par SSH), lancez `npm run password` dans le dossier de Cornelius. |

## Le serveur ne démarre pas

Les scripts `start`, `restart` et `dev` lancent le serveur et le service caméra en arrière-plan. Chaque service écrit dans `data/run/logs/` : `backend.err.log` et `backend.out.log` pour le serveur, `perception.err.log` et `perception.out.log` pour le service caméra, `frontend.*.log` pour l’interface en développement. Quand le serveur s’arrête au démarrage, le script affiche déjà la fin de son journal.

Pour relire la fin du journal du serveur :

```sh
tail -n 50 data/run/logs/backend.err.log
```

```powershell
Get-Content data\run\logs\backend.err.log -Tail 50
```

Messages les plus fréquents :

- « Définissez CORNELIUS_ADMIN_PASSWORD (4 caractères minimum) dans .env, ou lancez npm run setup. » : le mot de passe manque ou fait moins de 4 caractères ;
- « PORT invalide. » : `PORT` doit être un nombre entier de 1024 à 65535 ;
- « listen EADDRINUSE » : le port est occupé (voir le tableau) ;
- « L’installation des dépendances a échoué (npm ci) » : fermez ce qui utilise le dossier du projet, supprimez `node_modules`, puis relancez le script de démarrage, qui réinstalle les dépendances tout seul ;
- « Fichier .env absent : lancez « npm run setup » à la racine du projet. » : l’installation n’est pas terminée.

### Redémarrer Cornelius

Après une modification du fichier `.env`, redémarrez Cornelius :

```sh
scripts/restart.sh
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\restart.ps1
```

Pour tout arrêter : `scripts/stop.sh`, ou `scripts\stop.ps1` sous Windows.

## Lire et exporter le journal

Le journal raconte, dans l’ordre, tout ce que fait Cornelius : connexion au fournisseur vocal, ouverture et fermeture des conversations, micro, caméra, modules, commandes, erreurs.

Dans l’administration, rubrique **Journal**, carte « Journal détaillé » :

- les 1 000 derniers événements depuis le démarrage du serveur, mis à jour toutes les 2 secondes ;
- un filtre par origine (« Toutes les origines », « Conversation », « OpenAI », « Navigateur », « Périphériques », « Modules », « Commandes », « Mémoire »…). Les requêtes réussies au serveur sont masquées par défaut : choisissez l’origine « Requêtes au serveur » pour les voir ;
- la case « Problèmes seulement », pour ne garder que les avertissements et les erreurs ;
- une recherche (« OpenAI, microphone, interaction… ») ;
- « Pause » pour figer la liste pendant la lecture, puis « Reprendre » ;
- **Exporter le journal filtré**, qui télécharge les événements affichés dans un fichier `cornelius-journal.jsonl`. Le journal technique reste exportable hors connexion. L’export de traces privées nécessite une connexion à l’administration.

Une copie est aussi écrite sur le disque, dans `data/logs/cornelius.log`. Au-delà de 5 Mo, le fichier est archivé en `cornelius.log.1`, `.2` puis `.3` : les démarrages précédents restent consultables.

Le journal technique masque les clés et jetons connus et ne conserve ni enregistrement sonore, ni image, ni signature de visage, ni transcription de la conversation. Pour chaque appel Home Assistant, il indique le type d’action, le statut, la durée et un identifiant d’appel.

La rubrique **État du système** complète le journal : état des services, dernier signal, santé de chaque source et dernières exécutions de commandes.

## Débogage complet

1. Prévenez les personnes présentes. Dans **Administration → Journal → Débogage complet**, choisissez **Activer pour 15 min** avant d’ouvrir une nouvelle conversation.
2. Reproduisez le problème, puis recherchez le texte entendu ou l’identifiant de conversation (`interactionId`). Le journal rassemble les transcriptions disponibles, les réponses, les paramètres et résultats des outils, ainsi que l’état du micro. Les champs `turn` et `callId` relient les étapes d’un même tour ou appel.
3. Si nécessaire, choisissez **Exporter le journal filtré** avant l’expiration. Relisez le fichier avant de le partager. Il peut contenir des noms, des messages, des informations sur votre maison et des secrets prononcés à voix haute. Le masquage automatique ne peut pas tout détecter.
4. Choisissez **Arrêter et effacer**. Les traces détaillées restent uniquement en mémoire sur le serveur pendant 15 minutes au maximum. La pause de l’affichage ne suspend pas la capture. L’arrêt, l’expiration ou le redémarrage du serveur effacent ces traces. Les fichiers déjà exportés restent sur votre appareil.

Les administrateurs connectés peuvent consulter ces traces. La capture ne modifie pas les préférences de mémoire du profil. Avec Localive, elle demande à Parakeet de transcrire les demandes même si la mémoire est désactivée. Le modèle de conversation écoute l’audio directement. Une transcription peut être approximative, tardive ou absente. La version récente de Localive fournit aussi les délais de fin de parole, de calcul et de préparation du premier son.

## Mesurer la latence

Quand Cornelius semble lent à répondre, la commande suivante lit les mesures écrites dans le journal (`data/logs/cornelius.log` et ses archives) et les résume en tableau : délai de réponse, interruption, ouverture de la conversation, images par seconde de l’orbe, vision locale, fermetures.

```sh
npm run mesures
```

```powershell
npm run mesures
```

Les mesures viennent de conversations réelles : tenez-en quelques-unes devant le miroir avant de lancer la commande. Pour lire un autre fichier, donnez son chemin : `npm run mesures -- chemin/vers/cornelius.log`. Le protocole de recette complet est décrit dans [Tests et recette](../developpement/tests-et-recette.md).

## Demander de l’aide

Décrivez ce que vous faisiez, ce que vous attendiez et ce qui s’est passé. Joignez :

- le système (Linux et sa distribution, ou Windows), le navigateur du miroir, et la version de Node.js (`node --version`) ;
- l’état des étapes de la Mise en route (une capture de la rubrique suffit) ;
- l’export du journal, de préférence filtré avec « Problèmes seulement » autour du moment du problème ;
- en cas d’échec au démarrage, la fin de `data/run/logs/backend.err.log` ou de `data/run/logs/perception.err.log` ;
- pour une lenteur, le tableau de `npm run mesures`.

Avant d’envoyer quoi que ce soit, relisez-le. Le journal masque les clés et les mots de passe, mais il peut contenir des prénoms, des noms de sources, des adresses de votre réseau (Home Assistant, commandes) ou des traces techniques de votre ordinateur. Remplacez-les par des valeurs neutres. N’envoyez jamais le fichier `.env`, le dossier `data/` ni une capture de la caméra.

Pour signaler un problème ou proposer une correction, voir [Contribuer](../../CONTRIBUTING.md).

## Voir aussi

- [Le miroir](miroir.md)
- [L’administration](administration.md)
- [Premier démarrage](../installation/premier-demarrage.md)
- [Configuration](../reference/configuration.md)
- [Confidentialité](../reference/confidentialite.md)
