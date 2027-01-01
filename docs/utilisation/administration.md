# L’administration

Ce guide suit les [six groupes de réglages](#les-rubriques) de Cornelius. Sur ordinateur, choisissez une rubrique dans la barre latérale. Sur téléphone, ouvrez **Menu**.

## Ouvrir l’administration

L’administration est une page web servie par Cornelius, à l’adresse `http://127.0.0.1:3000/admin` (le port est celui de `PORT` dans le fichier `.env`, 3000 par défaut).

- **Depuis la maison seulement.** Sur cet ordinateur, à `http://127.0.0.1:3000/admin` ; depuis un téléphone ou un autre ordinateur du réseau local, à `https://<adresse de l’ordinateur>:3443/admin` (voir [Accès depuis le réseau local](reseau-local.md)). Une adresse Internet est toujours refusée.
- **Mot de passe.** L’écran « Espace administration » demande le « Mot de passe administrateur », défini au départ par `CORNELIUS_ADMIN_PASSWORD` dans le fichier `.env` (`cornelius` après `npm run setup`). Changez-le dans **Système → Accès et sécurité → Mot de passe administrateur** (8 caractères au moins). Il remplace aussitôt celui de `.env`, sans redémarrage, et les autres navigateurs connectés doivent se reconnecter. Tant que le mot de passe de départ reste en place, la rubrique « Mise en route » le signale.
- **Tentatives limitées.** Dix essais par minute au plus, réglables avec `CORNELIUS_LOGIN_RATE_LIMIT` dans `.env`.
- **Durée de la session.** Une connexion reste valable une heure, et chaque action la prolonge d’une heure. Elle se perd aussi quand le serveur redémarre. L’écran de connexion revient alors avec « Votre session a expiré ou le serveur a redémarré. Reconnectez cet espace. ».

Vous pouvez [ouvrir le miroir](miroir.md) sur son ordinateur sans mot de passe. Sur un autre appareil, suivez le guide [Accès depuis le réseau local](reseau-local.md).

## L’en-tête

En haut de chaque rubrique :

- le nom du groupe, le titre de la rubrique et une phrase qui dit à quoi elle sert ;
- une pastille « Serveur connecté », ou « Reconnexion… » quand le serveur ne répond plus ;
- **Voir le miroir** : ouvre le miroir dans sa propre fenêtre, à la taille de l’écran, et laisse l’administration ouverte. Un second clic ramène cette fenêtre au premier plan sans la recharger. Un miroir ouvert dans un autre onglet passe alors en attente (voir [Le miroir](miroir.md#miroir-ouvert-dans-un-autre-onglet)) ;
- **Se déconnecter** : ferme la session sur ce navigateur.

Quand la connexion au serveur se perd plus d’une seconde et demie, un bandeau « Connexion au serveur perdue. » s’affiche et les réglages sont grisés. Les rubriques « État du système » et « Journal » restent lisibles.

## Le panneau de conversation

Le bandeau indique l’état de la conversation et ce qui empêche éventuellement Cornelius de démarrer. **Voir la mise en route** indique combien d’étapes restent à faire. La page de mise en route affiche directement les étapes quand le démarrage est bloqué.

Le bandeau propose **Démarrer la session** ou **Arrêter la session** quand l’action est possible. Dans **Quand il écoute**, le panneau complet donne accès aux commandes suivantes.

- **Démarrer la session** : lève un arrêt manuel et réactive le démarrage automatique. Il reste grisé tant qu’un motif bloque le démarrage (clé absente, miroir fermé, caméra indisponible…), et le motif est écrit à côté.
- **Arrêter la session** : ferme la conversation en cours et suspend le démarrage automatique jusqu’au prochain « Démarrer la session ». Si le mot « Cornelius » ouvre la conversation, le dire suffit aussi pour reprendre.
- **Activer et ouvrir le miroir** : présent tant que le miroir n’est pas ouvert ou que la voix n’y est pas autorisée. En un seul clic, il ouvre le miroir dans sa propre fenêtre et réactive le démarrage ; le micro et le son se préparent dans la fenêtre du miroir (« Activer la voix » si le navigateur demande un clic). Quand les services IA sont bloqués, il devient « Autoriser les services IA et ouvrir le miroir ».
- **Bloquer les services IA** : suspend les conversations, les annonces vocales, la détection des modèles des fournisseurs, l’extraction des souvenirs et les images OpenAI, y compris si un serveur personnalisé est configuré. Plus aucune conversation ne s’ouvre et le miroir affiche « Accès aux services IA bloqué depuis l’administration. ». Le bouton devient « Autoriser les services IA » pour revenir en arrière. Le blocage est conservé après un redémarrage.
- Dépliez **État du micro et de la caméra** pour vérifier le micro, le nombre de personnes présentes, le nom reconnu et le regard. Si la caméra dort, vous y trouverez l’état du mot d’appel.

## La règle d’enregistrement

Une même règle vaut dans toutes les rubriques :

- **Les choix s’enregistrent tout de suite.** Un bouton d’option, un interrupteur ou un préréglage (« Souple », « Équilibrée », « Stricte »…) est enregistré au clic. Un message en bas de l’écran le confirme.
- **Les valeurs chiffrées attendent votre confirmation.** Elles se trouvent dans un repli « Réglage fin ». Dès qu’une valeur change, une barre « 1 modification non enregistrée » apparaît, avec **Enregistrer** et **Annuler**. Une valeur hors limites est expliquée sous la barre, et « Enregistrer » reste grisé.
- **Les textes** (personnalité, repères, sources, commandes) s’enregistrent de la même façon, avec Enregistrer et Annuler.

Si vous quittez une rubrique avec des modifications non enregistrées, l’administration demande : « Des modifications ne sont pas enregistrées. Quitter cette rubrique sans les enregistrer ? ».

Le serveur conserve les réglages après un redémarrage. Le navigateur mémorise le choix du micro et des haut-parleurs, la réduction du bruit, le gain automatique et les favoris des modules.

## Les rubriques

Les quinze rubriques sont réparties en six groupes.

| Groupe | Rubriques | Ce qu’on y fait |
|---|---|---|
| **Pour commencer** | Mise en route | Préparer la première conversation |
| **Conversation** | Quand il écoute · Modèle de conversation · Personnaliser Cornelius | Régler quand Cornelius parle, avec quelle voix et sur quel ton |
| **Les personnes** | Membres du foyer · Mémoire | Régler la reconnaissance, le style, les repères et les souvenirs de chaque personne |
| **Ce qu’il sait faire** | Modules · Agents | Installer et régler les modules, connecter la maison et les agents personnels |
| **Le miroir** | Micro et haut-parleurs · Caméra et reconnaissance · Orbe et écran de veille · Satellites audio | Le matériel et l’affichage |
| **Système** | [Accès et sécurité](#accès-et-sécurité) · État du système · Journal | Gérer le mot de passe et les appareils autorisés, accéder à Cornelius à distance et diagnostiquer un problème |

### Où renseigner une clé ou un jeton

Ouvrez directement la fonction qui demande la clé.

| Pour | Ouvrez |
|---|---|
| Parler à Cornelius | [Modèle de conversation](#modèle-de-conversation) → Voix de Cornelius, puis choisissez le fournisseur |
| Extraire les souvenirs | [Mémoire](#mémoire) → Extraction des souvenirs |
| Générer une image avec OpenAI | [Modules](#modules) → Génération d’image → Avec OpenAI |
| Déclencher une conversation ou une annonce depuis Home Assistant | Modules → Home Assistant → Annonces et déclenchement à distance |
| Envoyer un e-mail | Modules → E-mail |
| Configurer une source | Modules → [module installé](../modules/README.md#les-jetons-des-fournisseurs) |

**Clés partagées.** Si vous utilisez OpenAI pour la conversation, la mémoire et les images, la même clé sert aux trois fonctions. Mistral partage aussi sa clé entre la conversation et la mémoire. Remplacer ou effacer une clé partagée concerne tous ses usages.

La clé enregistrée dans l’administration a priorité sur celle de `.env`. Pour reconnaître une clé d’au moins douze caractères, vous pouvez en voir les quatre derniers. **Effacer** retire la valeur enregistrée dans l’administration après confirmation. Si la clé existe aussi dans `.env`, celle du fichier reprend effet. Pour la retirer du fichier, modifiez celui-ci puis redémarrez Cornelius.

## Mise en route

L’administration s’ouvre sur **Mise en route** tant qu’une étape nécessaire reste à faire. Ensuite, elle s’ouvre sur **Quand il écoute**.

La barre de progression compte les étapes nécessaires à votre configuration. La liste montre d’abord celles qui restent à faire ou qui attendent une étape précédente. **Voir toutes les étapes et options** affiche aussi les étapes terminées et les choix facultatifs.

1. **Fournisseur vocal**. **Choisir le fournisseur** ouvre **Modèle de conversation**. Choisissez un seul service, puis vérifiez son fonctionnement à la première conversation.
2. **Écoute et caméra**. Le service local (perception) gère la caméra et entend « Cornelius » même caméra éteinte. S’il s’arrête, Cornelius le relance tout seul. Si l’alerte dure plus d’une minute, relancez Cornelius avec `scripts/start.sh` (`scripts/start.ps1` sous Windows). La raison d’un échec est dans `data/run/logs/perception.err.log`. Bouton « Ouvrir le diagnostic ».
3. **Caméra choisie**. Elle est facultative pour le mot d’appel ouvert à tous sans reconnaissance par caméra ni vision. Pour les membres, une voix mémorisée peut suffire si la caméra démarre seulement au mot d’appel.
4. **Miroir ouvert**. Cliquez sur **Activer et ouvrir le miroir** sur cet écran. Pour une tablette ou un mini-PC, dépliez **Utiliser un autre écran** pour trouver l’adresse et la marche à suivre.
5. **Micro et son du miroir**. Le micro et le son autorisés dans le navigateur du miroir.
6. **Visage enregistré** ou **Visage ou voix du foyer**. Cliquez sur **Configurer le foyer** si vous réservez l’ouverture à certaines personnes. Pour simplement répondre à « Cornelius », cette étape est facultative.
7. **Mot d’appel « Cornelius »** : seulement si le mot « Cornelius » ouvre la conversation. Le modèle doit se trouver dans `models/cornelius.onnx`. Bouton « Guide du mot d’appel ».
8. **Mot de passe administrateur**. Si vous utilisez encore le mot de passe de départ, cliquez sur **Changer le mot de passe** pour ouvrir **Système → Accès et sécurité**.
9. **Accès aux services IA** : bouton « Autoriser les services IA » s’il a été bloqué.

La liste se met à jour d’elle-même. Le parcours complet est décrit dans [Premier démarrage](../installation/premier-demarrage.md).

## Quand il écoute

*Conversation.* Ce qui ouvre la conversation, qui peut l’ouvrir et quand elle se termine. C’est la rubrique d’arrivée une fois la mise en route terminée, et la seule où le panneau de conversation est complet.

- **Ouverture de la conversation**, en deux questions :
  - « Ce qui l’ouvre » : « La présence », « Le regard » (par défaut) ou « « Cornelius » » ;
  - « Qui peut l’ouvrir » : « Tout le monde » (par défaut) ou « Les membres du foyer » ;
  - avec le mot d’appel, **Allumer la caméra seulement quand Cornelius entend son nom** garde la caméra éteinte en veille. Si tout le monde peut lancer une conversation, **Reconnaître la personne pendant la conversation** permet d’utiliser le profil du seul visage reconnu. Sans ces deux options, la caméra peut rester éteinte.
  
  Un résumé dit ce que fait Cornelius et si la caméra reste allumée en veille. Un avertissement apparaît quand le choix ne peut pas fonctionner aujourd’hui (service caméra arrêté, mot d’appel pas prêt, aucun profil reconnaissable). Voir [Ouverture et présence](../fonctionnalites/ouverture-et-presence.md) et [Le mot d’appel](../fonctionnalites/mot-d-appel.md).
- **Reconnaissance de la voix** regroupe les réglages du foyer. Ouvrez cette section pour activer **La voix ouvre, la caméra confirme**, consulter les dernières identifications ou modifier les seuils. Pour mémoriser une voix, ouvrez la fiche de la personne dans **Membres du foyer**.
- **Fin de parole** : « Fermer après un silence de » « Jamais » (par défaut), 10 s, 20 s, 30 s, 1 min, 2 min ou 5 min, même si la personne reste devant le miroir. Un autre délai, de 3 à 300 s, se règle dans « Réglage fin ». Avec « Cornelius » pour tout le monde, « Jamais » n’est pas disponible : la présence ne termine pas la conversation dans ce mode. La case « Fermer après la première réponse » ferme la conversation dès que Cornelius a répondu à la première demande. La case « Fermer quand on dit merci » la ferme quand on clôt l’échange (« merci », « c’est tout », « au revoir ») ; une vraie demande dite juste après l’annule. Cochée, elle montre le champ « Autres formules de fin » : les formules du foyer, une par ligne, 20 au plus (« c’est bon Jarvis »), enregistrées par le bouton du champ. Voir [Ouverture et présence](../fonctionnalites/ouverture-et-presence.md).
- **Mode vie privée**. Quand la caméra voit plusieurs personnes, elle empêche une nouvelle conversation et interrompt celle en cours. Avec le mot d’appel ouvert à tous, elle interrompt seulement les échanges associés à un profil. Ce mode ne distingue pas les voix et ne ferme pas les conversations des satellites. Voir [Le miroir](miroir.md#plusieurs-personnes-et-vie-privée).
- **Accueil à l’ouverture** : ce que Cornelius dit en premier quand il reconnaît la personne. « « Bonjour » et le prénom » (par défaut), « Accueil libre » (dans le ton choisi dans « Personnaliser Cornelius ») ou « Pas d’accueil ». Sans personne reconnue, il ne salue jamais.

Pour changer le [son d’ouverture](#micro-et-haut-parleurs) ou les [délais de présence](#caméra-et-reconnaissance), ouvrez le groupe **Le miroir**.

## Modèle de conversation

*Conversation.* Le fournisseur de la conversation, la voix de Cornelius, le modèle de ses recherches et le temps passé à converser.

Dans la carte **Voix de Cornelius**, terminez la conversation en cours avant de changer de service. Le fournisseur précédent reste actif jusqu’à la validation du nouveau choix. Une clé enregistrée reste disponible si vous annulez le changement. Voir [Le fournisseur vocal](../fonctionnalites/fournisseur-vocal.md).

- **Distant**. Choisissez OpenAI · GPT Live (au départ), Mistral · Voxtral 3 ou xAI · Grok Voice. Enregistrez la clé si nécessaire, puis validez le changement avec **Utiliser…**. Avec Grok, choisissez **Voix de Grok**.
- **Local / personnalisé → Localive**. Vérifiez l’adresse, choisissez une des voix de votre serveur et cliquez sur **Utiliser Localive**. Le jeton est facultatif et indépendant d’OpenAI. Les noms et le moteur s’affichent si Localive les fournit. Voir [Utiliser Localive](../fonctionnalites/fournisseur-vocal.md#utiliser-localive).
- **Local / personnalisé → Serveur compatible Live**. Saisissez l’adresse et la clé dédiée à ce serveur. Cliquez sur **Utiliser ce serveur**, ou sur **Enregistrer** pour un serveur actif. Si une ancienne installation partageait la clé OpenAI, un avertissement vous invite à fournir une clé dédiée. Voir [Configurer un serveur compatible](../fonctionnalites/fournisseur-vocal.md#si-vous-hébergez-un-serveur).
- **Voix** (OpenAI seulement) : l’une des 24 voix proposées pour GPT-Live. Brise (féminine) et Sillage (masculine) sont les voix françaises du [catalogue OpenAI](https://developers.openai.com/api/docs/guides/live-conversations#voice-options). Cedar reste la voix par défaut. Le rendu et l’accent varient selon la voix : écoutez un essai pour choisir le timbre. La nouvelle voix s’entend à la conversation suivante. Avec Mistral, la voix est Marie. L’ancienne connexion à Localive via une adresse personnalisée conserve son réglage par genre.
- **Attendre la réponse avant de réécouter** règle la pause du micro dans Localive dès la conversation suivante. Si le miroir est seul en conversation, cette case suffit. Cochée, elle empêche toute interruption, même « stop », pendant la réflexion et la lecture. Décochée, elle permet d’interrompre Cornelius. Si plusieurs conversations sont ouvertes, Localive peut imposer la pause à tous les clients. Sous l’orbe, « Écoute en pause » puis « À l’écoute » indiquent quand reprendre la parole. Voir [Utiliser Localive](../fonctionnalites/fournisseur-vocal.md#utiliser-localive).

Le ton se règle dans **Style du foyer**. Avec Localive, le modèle reçoit un seul texte et Localive gère déjà les appels aux outils. Dans [Personnaliser Cornelius → Ce que Cornelius reçoit](../fonctionnalites/personnalite.md#ce-que-cornelius-reçoit), vous pouvez ajouter une règle pour les outils, également utilisée par Grok et Mistral. **GPT-Live** conserve deux consignes séparées pour la voix et les tâches déléguées.

Avec un serveur Live, ouvrez **Réglages avancés** pour consulter ou choisir le modèle des recherches, des cartes et des commandes.

- **OpenAI** : « Normal », « Rapide » (par défaut) ou « Ultra rapide » (GPT-6 Luna, ou GPT-6 Astra en ultra rapide). Changer de mode pendant une conversation la termine, après confirmation. Le mode « Ultra rapide » utilise Astra et exclut la [résidence des données en Europe](https://developers.openai.com/api/docs/guides/ultrafast-mode). Si OpenAI refuse la délégation, vérifiez les droits du projet et essayez « Normal ».
- **Localive** utilise le même modèle pour la voix et le choix des outils. Le moteur se règle dans **Cerveau** chez Localive. L’ancienne connexion par adresse personnalisée indique le modèle dans cette carte.
- **Autre serveur compatible** : la liste « Modèle de délégation » propose les modèles du serveur, sans ses modèles de conversation (`gpt-live-…`) ; « Non choisi » envoie `gpt-6-luna`. « Relire la liste » la met à jour. Changer de modèle pendant une conversation la termine, après confirmation.

Un modèle choisi pour un serveur personnalisé n’est jamais envoyé à OpenAI : en revenant à OpenAI, le mode reprend la main. Cette carte est masquée avec Mistral, Grok et le choix direct Localive.

Pour choisir qui reçoit les transcriptions après la conversation, ouvrez [Mémoire → Extraction des souvenirs](#mémoire).

**Temps de conversation** résume la journée, le mois en cours et le précédent. Les prix saisis pour Mistral et Grok servent à estimer leurs minutes, hors outils et recherches. Les annonces de Home Assistant sont comptées séparément.

## Personnaliser Cornelius

*Conversation.* Cette rubrique concerne tout le foyer. La voix se choisit dans **Modèle de conversation**.

- Décrivez le ton et la longueur des réponses dans **Style du foyer**. Les idées sous le champ ajoutent une phrase au brouillon.
- Dépliez **Ce que Cornelius reçoit** pour consulter les textes communs et ajuster les consignes du modèle.

Pour personnaliser les réponses d’une seule personne, ouvrez sa fiche dans [Membres du foyer](#membres-du-foyer). Voir [La personnalité](../fonctionnalites/personnalite.md).

## Membres du foyer

*Les personnes.* Un prénom suffit pour créer un profil. Vous pouvez ajouter un visage, une voix ou les deux plus tard.

Pour la première personne, le formulaire est déjà ouvert. Pour les suivantes, cliquez sur **Ajouter une personne**. Entrez le prénom puis cliquez sur **Ajouter au foyer**. La case **Laisser Cornelius retenir des souvenirs pour cette personne** est cochée par défaut. Vous pouvez la décocher ou modifier ce choix dans **Mémoire**.

Chaque fiche indique si le visage et la voix sont mémorisés. Cliquez sur **Visage** ou **Voix** sous le prénom pour ouvrir la fenêtre correspondante. Aucune capture ne démarre à l’ouverture. Pendant un enregistrement, la croix ou la touche Échap demande son annulation avant de fermer la fenêtre.

- **Visage**. Cliquez sur **Mémoriser le visage**. Seul devant le miroir, regardez la caméra de face, d’un côté, de l’autre, puis légèrement vers le haut et vers le bas. Seules les empreintes restent sur cet ordinateur. Aucune photo n’est conservée. **Compléter** ajoute des vues, par exemple avec des lunettes. **Refaire** remplace les anciennes vues si l’enregistrement aboutit. **Tester la reconnaissance** mène à **Caméra et reconnaissance**. L’ouverture de la fenêtre ne réveille pas la caméra. La mémorisation et le test en direct la réveillent.
- **Voix**. Hors conversation, cliquez sur **Mémoriser la voix** et lisez le texte près du micro du miroir. L’empreinte sert à identifier qui dit « Cornelius ». Les autres voix peuvent être entendues pendant la conversation. Les réglages communs sont dans **Quand il écoute → Reconnaissance de la voix**. Voir [La reconnaissance de la voix](../fonctionnalites/reconnaissance-de-la-voix.md).
- **Style et repères** s’ouvre sur la fiche. Le style personnel est prioritaire sur celui du foyer. Les repères décrivent les lieux, les surnoms ou les noms de pièces utiles à cette personne. Chaque champ accepte 4 000 caractères. **Enregistrer** applique les deux champs et redémarre la conversation si la personne est en train de parler avec Cornelius. **Voir la mémoire** ouvre ses souvenirs.
- Le crayon permet de **Renommer** la personne. Dans les fenêtres Visage et Voix, **Oublier** retire uniquement l’empreinte choisie. La corbeille **Supprimer** demande confirmation avant d’effacer le profil, son visage, sa voix, ses souvenirs, son style et ses repères, ses sources et commandes personnelles et la connexion à son agent, copies de sécurité comprises.

Si deux proches se ressemblent, un conseil s’affiche. Les étapes vers le haut et le bas demandent un geste léger, d’environ 5° par rapport à la position de face. Cornelius mesure cet angle avec `headpose.onnx`, même si la caméra est inclinée. Sur une installation existante, `perception/download_models.py --no-vision` ajoute ce modèle. En son absence, Cornelius s’appuie sur les repères du visage, moins précis.

## Mémoire

*Les personnes.* Choisissez le service chargé de l’extraction pour le foyer et gérez les souvenirs de chaque personne.

Ouvrez **Extraction des souvenirs** pour choisir OpenAI, Mistral ou votre serveur et renseigner la clé du fournisseur. Ce choix est indépendant du service de conversation. Pour votre serveur, **Détecter les modèles** envoie sa clé à l’adresse indiquée sans modifier le choix enregistré. Vérifiez l’adresse avant de lancer la détection. Vous pouvez aussi autoriser un service de secours. Voir [Qui lit la conversation](../fonctionnalites/memoire.md#qui-lit-la-conversation).

- **Souvenirs de** : la personne à afficher.
- **Mémoire de …** : l’interrupteur « Autoriser la mémoire », la recherche « Rechercher un souvenir », la liste des souvenirs (« Sujet », « Souvenir », « Durée », « Expiration ») avec « Oublier » pour chacun et « Tout oublier ».
- **Ce que Cornelius a retenu récemment** : le résultat de l’analyse après chaque conversation. Le texte de la conversation n’est pas conservé.

Sur le miroir, la mémoire exige une personne seule, reconnue par la caméra. Un satellite utilise le profil qui lui est associé ou celui que sa caméra reconnaît. Dans les deux cas, la personne doit avoir autorisé la mémoire. Voir [La mémoire](../fonctionnalites/memoire.md).

## Modules

*Ce qu’il sait faire.* Les sources de ses réponses et les commandes qu’il peut lancer.

Chaque module indique son état et, pour les sources concernées, combien sont configurées pour s’afficher sur le miroir. Dépliez sa carte pour accéder aux réglages. **Favoris** retrouve les modules marqués d’une étoile dans ce navigateur. **Avec sources** montre ceux qui ont déjà des sources. **Sur le miroir** retrouve les sources actives configurées pour un affichage permanent. **Tous** rétablit les trois groupes.

Dans **Sur le miroir**, activez **Afficher le foyer même sans présence détectée** pour conserver les informations du foyer quand la caméra est en veille. Par défaut, il faut une présence. Les sources personnelles exigent un visage reconnu. Voir [L’affichage permanent](../modules/README.md#laffichage-permanent).

Quand il existe des profils, **Sources de** filtre les sources et propose le propriétaire d’un nouvel ajout. La recherche combine le module et le nom ou l’identifiant d’une source. Un formulaire ouvert garde ses valeurs et son propriétaire quand le filtre change.

- **Au quotidien** regroupe notamment Heure, Météo, Transports, Ragator et Alarmes et rappels. Cliquez sur **Ajouter une source** pour créer par exemple une horloge ou un arrêt de bus. **Configurer** permet de la modifier. **Options de la source** donne accès à l’identifiant, au propriétaire et à l’état. Pour les sources compatibles, un interrupteur règle l’affichage permanent directement sur la ligne. Les jetons nécessaires se saisissent dans le module. Les autres figurent sous **Accès facultatifs**.
  « Alarmes et rappels » : « Activer les alarmes et rappels » (activé par défaut), « Durée de la sonnerie » (5 minutes par défaut), « Sonnerie des réveils et minuteurs » avec « Écouter », « Nouvelle échéance » (« Réveil », « Minuteur » ou « Rappel », « Pour », « Heure », « Date », « Répéter ») et la liste des « Échéances » (« Arrêter », « Supprimer »). Voir [Les alarmes et les rappels](../fonctionnalites/alarmes-et-rappels.md).
- **Maison** :
  - « Home Assistant » : « Adresse Home Assistant », « Jeton longue durée », « Connecter Home Assistant », puis le choix des appareils autorisés. Une fois connecté, dépliez **Modifier la connexion** pour changer l’adresse ou remplacer le jeton. « Autoriser Cornelius à utiliser la sélection », « Réserver aux personnes reconnues » et « Régler les thermostats » (désactivés par défaut). Le réglage des thermostats apparaît si un thermostat est disponible ou si vous avez déjà donné cette autorisation. Pour faire parler le miroir, utilisez **Annonces** et son **Jeton de déclenchement**, distinct du jeton longue durée. Voir [Home Assistant](../fonctionnalites/home-assistant.md) ;
  - « Commandes HTTP » : les adresses que Cornelius déclenche à la voix (ouvrir le portail, lancer une scène…), avec « Nouvelle commande », les « Commandes à valider » qui attendent votre accord, et les « Dernières exécutions ». Le badge du module compte les demandes à valider.
- **Capacités de Cornelius** :
  - **Cartes** permet de choisir combien de réponses conserver à l’écran (1 à 4, 3 par défaut) et leur durée (30 secondes, 1 minute par défaut, 2 ou 5 minutes). **Raccourcir les cartes au second plan** est activé par défaut. La quantité de détails s’adapte à la place disponible en [portrait et paysage](miroir.md#portrait-et-paysage).
  - « Web » : « Autoriser la recherche web » (activé par défaut). Les sources s’affichent sur la carte ;
  - **Vision** décrit la scène avec LFM3-VL-2B sur cet ordinateur. Cliquez sur **Installer la vision…** si nécessaire. Sous **Quand regarder**, choisissez **Jamais**, **Au début et sur demande** ou **Uniquement sur demande**. Le calcul reste automatique par défaut. Voir [La vision locale](../fonctionnalites/vision-locale.md).
  - « Génération d’image » : « Où créer les images », sur ce PC (quatre modèles, de « Léger » à « Très précis », installés sur cet ordinateur en trois étapes) ou avec OpenAI (la clé OpenAI, même si la conversation passe par un autre service, un modèle GPT Image et une qualité au choix, rien à installer). « Autoriser la création d’images », « Charger le modèle dès le démarrage » et « Illustrer automatiquement les cartes », tous trois désactivés par défaut. Voir [La génération d’images](../fonctionnalites/generation-d-images.md) ;
  - « E-mail » : le compte d’envoi (boutons Gmail, iCloud, Orange, Free, SFR, OVH, puis « Serveur SMTP », « Port », « Chiffrement », « Adresse d’envoi », « Mot de passe »), « Tester la connexion », les « Destinataires » (nom à dire, adresse, profil relié, plusieurs adresses par profil possibles, « Envoyer un essai ») et « Autoriser l’envoi par e-mail » (désactivé par défaut). Voir [L’envoi par e-mail](../fonctionnalites/envoi-par-e-mail.md).

Voir [Les modules](../modules/README.md).

## Installer des modules

Ouvrez **Modules → Installer**. Le lien **Retour aux modules** vous ramène à la liste des modules installés. Recherchez un module ou un dépôt et choisissez l’état qui vous intéresse. **Détails du dépôt** donne les informations techniques. Un redémarrage applique les installations et les retraits. La désinstallation conserve les sources. Voir [Le catalogue](../modules/README.md#installer-des-modules).

## Agents

*Ce qu’il sait faire.* Les agents personnels reliés au miroir, et vos demandes en cours.

Un agent Hermes est un assistant personnel installé à part, à qui Cornelius peut confier des demandes longues. « Agent de » choisit la personne. Trois onglets :

- **Connexion** : carte « Connexion et délégation », avec « Adresse de Hermes », « Jeton de connexion » et « À quoi sert cet agent ? » ;
- **Capacités** : « Capacités transmises à Cornelius », avec une recherche ;
- **Demandes** : « Échanger avec Hermes » et le suivi des demandes.

Un badge résume l’état : « À configurer », « Désactivé », « Connexion à vérifier », « Connexion indisponible » ou « Disponible pour Cornelius ». Voir [Les agents Hermes](../fonctionnalites/agents-hermes.md).

## Micro et haut-parleurs

Pour vérifier le mot « Cornelius », choisissez-le dans **Quand il écoute**, puis utilisez [Diagnostic du mot d’appel](../fonctionnalites/mot-d-appel.md#le-diagnostic-du-mot-dappel). Aucune empreinte vocale n’est nécessaire.

*Le miroir.* Par où Cornelius vous entend, et par où il vous répond.

Carte « Audio de ce navigateur » :

- **Autoriser et vérifier le microphone** : demande l’autorisation au navigateur, puis affiche « Micro autorisé ». Le micro n’est allumé que le temps de la vérification, qui attend la fin d’une conversation en cours.
- **Microphone** et **Haut-parleurs** : « Périphérique par défaut » au départ. Un appareil débranché reste proposé comme « Périphérique enregistré (à reconnecter) ».
- **Réduction du bruit du navigateur** (activée par défaut) : GPT-Live ignore déjà le bruit ambiant. Si Cornelius vous comprend mal, essayez sans : ce filtre peut abîmer la voix.
- **Gain automatique du micro** (activé par défaut) : relève le micro dans les silences, et avec lui la voix de Cornelius qui revient par le haut-parleur. S’il s’entend lui-même ou se laisse mal couper, essayez sans, et réglez le volume du micro dans le système.
- **Tester le haut-parleur** : joue le son « Carillon ».
- **Tester le micro** : ouvre le micro dix secondes avec ces réglages et montre son niveau. La barre doit bien bouger quand vous parlez à votre distance habituelle, sans rester collée au bout. Dessous, « Appliqué par le navigateur » dit si l’annulation d’écho, la réduction du bruit et le gain automatique sont vraiment actifs.

L’annulation d’écho reste toujours active : Cornelius écoute pendant qu’il parle, et c’est elle qui retire sa propre voix du micro. Elle retire seulement le son joué par ce navigateur, et le retire mieux quand les haut-parleurs sont la sortie par défaut du système, à distance du micro et pas tournés vers lui. GPT-Live n’a, de son côté, aucun réglage d’écoute : il décide seul quand la personne parle, a fini ou le coupe.

Ce choix appartient au navigateur où il est fait, et à l’adresse utilisée. Faites-le dans le navigateur qui affiche le miroir.

- **Son d’ouverture**. Choisissez **Aucun son** ou l’un des six sons. La sélection est enregistrée et jouée sur cet appareil. **Écouter** rejoue le son choisi. Sur le miroir, le son marque l’ouverture d’une conversation après activation de la voix.
- **Micro gardé prêt** (bêta). Pour dire « Cornelius, allume la lumière » d’une traite, dépliez cette option et activez **Garder le micro prêt**. Le début de la phrase reste sur l’ordinateur jusqu’à l’ouverture de la conversation.

Carte « Diagnostic du mot d’appel » : **Lancer le diagnostic** montre en direct, pour le miroir et chaque satellite qui écoute, les trames reçues et analysées par seconde (12,5 attendues), le niveau du son (moyenne et pic en dBFS), le meilleur score des 5 dernières secondes face au seuil `CORNELIUS_WAKE_THRESHOLD`, et les quasi-réveils (score au-dessus de la moitié du seuil sans l’atteindre). Un conseil sous chaque appareil dit ce qui cloche en premier. Aucun son n’est enregistré, et rien n’est calculé ni gardé une fois le diagnostic arrêté. Voir [Le mot d’appel](../fonctionnalites/mot-d-appel.md#le-diagnostic-du-mot-dappel).

## Caméra et reconnaissance

*Le miroir.* La caméra du miroir, la reconnaissance des visages et le regard.

- **Caméra du miroir** : choisissez la « Caméra », puis « Utiliser cette caméra ». « Actualiser la liste » cherche une caméra qui vient d’être branchée, « Afficher l’aperçu » montre l’image en direct (rien n’est enregistré). « Résolution » (640 x 480, 1280 x 720 recommandée, 1920 x 1080) et « Images par seconde » (15, ou 30 recommandée) règlent l’image de la caméra ; un conseil s’affiche sous chaque liste, et « Image reçue » dit ce que la caméra a réellement accepté. « Caméra montée à l’envers » retourne l’image de 180° avant la détection des visages et l’aperçu, pour une caméra fixée tête en bas ; la caméra n’est pas rouverte. Quand vous ouvrez cette rubrique depuis le menu, la caméra reste allumée pour le réglage, même si le mode d’ouverture l’éteint en veille ; elle reprend son fonctionnement habituel moins d’une minute après. Le choix n’est impossible que si le service caméra est arrêté ou pendant un enregistrement de visage. Pendant une conversation, il reste possible : la conversation peut seulement perdre la présence un instant. La raison ou la remarque est écrite sous la liste.
- **Exigence de la reconnaissance** : la ressemblance demandée avant de reconnaître une personne. « Très souple », « Souple », « Équilibrée » (par défaut) ou « Stricte ». Le chiffre exact se règle dans « Réglage fin », de 0,20 (souple) à 0,65 (stricte), 0,42 par défaut. « Tester en direct » montre le score de chaque personne face à l’exigence.
- **Détection du regard** : quand Cornelius estime que vous le regardez, d’après l’orientation et la taille du visage, sans suivre les yeux. « Souple », « Équilibrée » (par défaut, le réglage conseillé) ou « Stricte ». Dans « Réglage fin » : « Orientation de la tête acceptée », de 10 à 50 (30 par défaut), et « Taille minimale du visage (%) », de 5 à 30 (14 par défaut).
- **Délais de présence** : cinq délais en secondes, avec un bouton « Valeurs par défaut ». « Confirmer un départ » (1,5 s, de 0 à 30), « Terminer après la perte du regard » (8 s, de 0 à 60), « Garder l’identité sans nouvelle preuve » (8 s, de 0 à 60), « Confirmer une présence » (0,4 s, de 0 à 5) et « Confirmer le regard » (0,35 s, de 0 à 5).

Voir [Ouverture et présence](../fonctionnalites/ouverture-et-presence.md).

## Orbe et écran de veille

*Le miroir.* La taille de l’orbe, et les images affichées quand personne n’est devant le miroir. Voir [L’écran de veille](miroir.md#lécran-de-veille).

- **Taille de l’orbe** : de 50 à 150 % de sa taille d’origine, appliquée en direct sur le miroir ; « Revenir à 100 % » la remet à l’origine.
- **Source des images** permet de choisir les images locales ou un [album Google Photos partagé](../fonctionnalites/google-photos.md). Collez le lien obtenu par **Partager → Créer un lien**, réglez la fréquence et enregistrez pour vérifier l’accès et afficher l’aperçu. Cette connexion expérimentale ne nécessite ni clé API ni accès à votre compte Google ; les photos restent sur Google. Les grands albums peuvent être incomplets. Avec l’album, la carte des images devient « Images locales de secours », repliée : elles ne s’affichent que si l’album est indisponible.
- **Afficher des images au repos** est désactivé par défaut. Vous pouvez préparer les photos avant d’activer la veille. Dépliez ensuite **Affichage et transitions** pour régler les effets.
- **L’orbe revient** permet de choisir **Au moindre mouvement** ou **Selon le réveil de Cornelius** quand les deux comportements sont possibles. Quand la caméra dort ou que la présence de toute personne réveille Cornelius, une phrase explique le réveil prévu.
- **Transition** : « Aspiration » (par défaut), « Cendres », « Onde », « Mosaïque », « Rideau », « Fondu », « Au hasard » ou « Sans transition ».
- **Affichage des images** : « Entière, de bord à bord » (l’image entière, des bandes noires complètent), « Comme une toile » (par défaut : posée sur son propre flou, ou plein écran si ses proportions sont proches de celles de l’écran) ou « Plein écran » (bords coupés). Une image n’est jamais étirée.
- **Durée de l’effet** : 0,5, 1 (par défaut), 1,5, 2 ou 3 secondes pour la disparition de l’image ; son retour prend 1,6 fois plus longtemps.
- **Changer d’image toutes les** : 30 s, 1, 5 (par défaut) ou 15 minutes, ou 1 heure.
- **Revenir aux images après** : 5 s, 30 s (par défaut), 1 ou 5 minutes sans personne devant le miroir.
- **Images** : « Ajouter des photos » (JPEG, PNG ou WebP, 25 Mo au plus chacune, plusieurs à la fois) et « Télécharger 32 peintures » : une sélection de peintures célèbres du domaine public (Van Gogh, Monet, Hokusai, Vermeer, Léonard de Vinci…), dont 16 verticales pour un miroir en portrait, prises sur Wikimedia Commons. Pour en retirer, cochez les images (un clic sur la vignette), puis « Retirer (n) » et confirmez. Les filtres « Peintures », « Vos photos », « Verticales » et « Horizontales » limitent la grille, et « Tout sélectionner » coche ce qu’elle montre : retirer toutes les horizontales d’un miroir en portrait se fait en trois clics. Une peinture retirée revient avec « Compléter les peintures ».

## Satellites audio

*Le miroir.* Les micros et haut-parleurs des autres pièces. Voir [Les satellites audio](../fonctionnalites/satellites.md).

- **Nouveaux satellites** (quand un satellite neuf attend) : « Faire clignoter », une pièce, puis « Associer » ; ou « Refuser ».
- Une fiche par satellite : en ligne ou non, firmware, micro coupé ; la pièce et « Conversations au nom de » (« Le foyer » par défaut), avec « Enregistrer » ; puis, enregistrés aussitôt, le volume (0 à 10), la couleur et la luminosité de l’anneau, la veilleuse, l’écoute attentive et la fin de parole propre au satellite (« Comme le foyer » par défaut, ou 5 s à 1 min, valable à partir de la conversation suivante) ; à 0, le volume rend aussi muettes les sonneries du satellite ; enfin « Nouveau jeton » et « Retirer ».
- Un satellite qui entend mal « Cornelius » se vérifie dans le diagnostic du mot d’appel, rubrique **Micro et haut-parleurs**.
- **Ajouter un satellite manuellement** sert uniquement si vous devez saisir un jeton sur le satellite. Renseignez la pièce et cliquez sur **Ajouter**. Le jeton s’affiche une seule fois avec les adresses et l’empreinte de la clé.

## Accès et sécurité

*Système.* Gérez l’accès à l’administration et au miroir.

- **Mot de passe administrateur**. Choisissez un mot de passe d’au moins huit caractères. Tant que vous gardez celui de départ, aucun autre appareil ne peut se connecter.
- **[Accès depuis le réseau local](reseau-local.md)**. Retrouvez l’adresse HTTPS à ouvrir depuis un téléphone ou un autre ordinateur de la maison, vérifiez l’empreinte du certificat ou retirez les autorisations des appareils.
- **[Cornelius portable](../fonctionnalites/cornelius-portable.md)** apparaît uniquement si Tailscale est configuré pour Cornelius. Connectez vos téléphones pour accéder à Cornelius hors de la maison.

## État du système

*Système.* À consulter quand quelque chose ne répond pas.

La rubrique montre, sans rien modifier : l’« État des services » (connexion de l’administration, navigateur du miroir, session, microphone, caméra, présence, cartes en cours), le « Dernier signal » du serveur, l’état de la génération d’image et de la description de la scène, les « Sources et modules » avec leur dernier relevé, et les « Dernières exécutions d’actions ». « Actualiser » relit les sources et les actions. Hors connexion, la rubrique reste lisible et dit de quelle heure datent les valeurs.

Les diagnostics précèdent les commandes de mise à jour et de redémarrage. La génération d’images indique l’état du service choisi. Avec OpenAI, aucun modèle local n’est requis.

La carte **Serveur** porte « Redémarrer le serveur », après confirmation : le serveur relit le fichier `.env`, la conversation en cours est coupée, le miroir et l’administration se reconnectent en quelques secondes et il faut se reconnecter à l’administration. Sous systemd, le service redémarre seul ; avec les scripts `start`, une nouvelle instance prend la place de l’ancienne.

Voir [Dépannage](depannage.md).

## Journal

*Système.* Tout ce que fait Cornelius, dans l’ordre, à joindre à une demande d’aide.

La carte « Journal détaillé » montre les 1 000 derniers événements depuis le démarrage, mis à jour toutes les 2 secondes. On peut filtrer par origine, cocher « Problèmes seulement », chercher un mot, mettre en « Pause » et « Exporter le journal filtré ». Le détail est dans [Dépannage](depannage.md#lire-et-exporter-le-journal).

Pour retrouver une demande mal comprise, activez le [débogage complet](depannage.md#débogage-complet) avant une nouvelle conversation. Les traces privées sont effacées après 15 minutes ou dès que vous arrêtez la capture.

## Dans une fenêtre étroite

À 760 pixels de large ou moins, le bouton **Menu** en haut de la page ouvre les mêmes groupes que la barre latérale. Une coche indique la rubrique en cours. Sur un téléphone en portrait, le menu reste à portée de main pendant le défilement. Les boutons s’agrandissent pour le toucher.

Sur un téléphone du réseau local, l’administration s’ouvre par l’adresse HTTPS : voir [Accès depuis le réseau local](reseau-local.md).

Chaque rubrique a sa propre adresse. À la fin de `http://127.0.0.1:3000/admin`, ajoutez `#access` pour « Accès et sécurité », `#assistant` pour « Modèle de conversation », `#memory` pour « Mémoire » ou `#catalogue` pour installer des modules. Utilisez `#modules/commandes` pour « Commandes HTTP ». Un rechargement ou le bouton Précédent ramène au même endroit.

## Voir aussi

- [Le miroir](miroir.md)
- [Dépannage](depannage.md)
- [Premier démarrage](../installation/premier-demarrage.md)
- [Ouverture et présence](../fonctionnalites/ouverture-et-presence.md)
- [Les modules](../modules/README.md)
- [Configuration](../reference/configuration.md)
- [Confidentialité](../reference/confidentialite.md)
