# Confidentialité

Cette page dit ce qui reste sur l’ordinateur du miroir, ce qui part chez le fournisseur vocal (OpenAI par défaut, Localive, serveur Live compatible, Mistral ou xAI) ou ailleurs, et à quel moment. Elle décrit aussi ce qui est enregistré, où, et comment l’effacer. Elle s’adresse aux membres du foyer comme à la personne qui installe Cornelius.

## En bref

- Par défaut, la caméra est branchée au serveur Cornelius. Avec la caméra du navigateur, les images rejoignent ce serveur par le réseau local chiffré. Les visages et la vision y sont analysés ; aucune image n’est envoyée au fournisseur vocal.
- Pour détecter « Cornelius », le son du micro va au serveur Cornelius. Depuis un autre écran ou un satellite, il traverse votre réseau local chiffré.
- Pendant la conversation, le fournisseur vocal choisi reçoit le son et le contexte. Après la conversation, le fournisseur mémoire, réglé séparément, peut recevoir le texte des paroles admissibles et les souvenirs existants.
- Cornelius ne conserve sur disque ni les images de la caméra, ni les enregistrements du micro, ni la transcription de la conversation. Les empreintes de reconnaissance, les souvenirs et les images créées sont décrits ci-dessous.

## Ce qui reste sur l’ordinateur

- **Les images de la caméra.** La perception analyse la caméra du serveur, ou les images reçues du navigateur quand cette option est choisie. Les images restent en mémoire vive sur le serveur et ne sont jamais écrites sur le disque.
- **Les visages.** L’enregistrement d’un visage garde des signatures numériques, calculées à partir des images : ce sont des nombres, pas des photos. Elles sont rangées dans la base. La reconnaissance se fait sur l’ordinateur.
- **Les voix.** La reconnaissance de la voix (facultative) garde de la même façon des empreintes numériques, calculées à partir de la parole lue près du miroir, dans l’administration : des nombres, jamais du son. Comme les signatures de visage, elles restent sur cet ordinateur, ne partent jamais chez le fournisseur vocal, et sont effacées avec le profil ou par « Oublier la voix », et retirées des sauvegardes. La voix est une donnée biométrique plus facile à imiter qu’un visage : un enregistrement peut tromper le mode « voix seule ». Avec l’option « la voix ouvre, la caméra confirme », une conversation ouverte à la voix reste au niveau du foyer tant que la caméra n’a pas reconnu le visage : la caméra s’allume alors pendant la conversation, et son voyant s’allume avec elle. Voir [La reconnaissance de la voix](../fonctionnalites/reconnaissance-de-la-voix.md).
- **La vision locale.** La description d’une image est calculée sur l’ordinateur par le modèle LFM3-VL-2B. Seul le texte de cette description rejoint la conversation, donc le fournisseur vocal. Elle n’est jamais écrite dans la mémoire. Voir [La vision locale](../fonctionnalites/vision-locale.md).
- **Le mot d’appel.** « Cornelius » est reconnu sur l’ordinateur, avec openWakeWord. Aucun service en ligne n’est appelé pour cela.
- **Les images créées.** Par défaut, la génération d’images tourne sur l’ordinateur. Si vous choisissez « Avec OpenAI » dans le module, la description de l’image (jamais une image de la caméra) part chez OpenAI, qui renvoie l’image. Dans les deux cas, les trois dernières images sont gardées dans `data/generated-images/`, puis effacées au prochain démarrage du serveur.

## Où va le son du micro

Le service de perception lit la caméra. Le navigateur qui affiche le miroir gère le micro selon les réglages de **Quand il écoute** et de **Micro et haut-parleurs**.

- **Le mot « Cornelius » ouvre la conversation.** Après **Activer la voix**, le micro reste ouvert pendant la veille. Le serveur du foyer transmet le son à la perception, qui guette le mot. La détection elle-même ne contacte aucun fournisseur.
- **Micro et haut-parleurs → Micro gardé prêt**. Le micro reste prêt sur l’ordinateur. Le son n’est envoyé à la conversation qu’une fois celle-ci ouverte, avec le début de la phrase.
- **Sans mot d’appel ni micro gardé prêt.** Le micro préparé est relâché après 15 secondes si aucune conversation ne s’ouvre.
- **Pendant une conversation.** Le son part chez le fournisseur vocal, le temps de la conversation seulement. Avec Live, le navigateur communique avec le serveur Live choisi. Avec Mistral ou xAI, le son passe par le serveur Cornelius. Il passe aussi par la détection locale de la parole. **Même si Cornelius vous a reconnu, le fournisseur peut entendre et traiter les paroles des personnes autour de vous.** L’empreinte vocale ne filtre pas le micro. Fermez la conversation avant un échange privé.

**Les satellites audio.** Un satellite envoie le son de son micro à l’ordinateur, par le réseau local et chiffré (WebSocket sécurisé, port `3443`), seulement quand Cornelius écoute « Cornelius » ou pendant sa propre conversation. L’ordinateur y cherche le mot, puis transmet la conversation au fournisseur vocal comme pour le miroir. Un profil fixe ou identifié par la [caméra du satellite](../fonctionnalites/satellites.md#reconnaissance-avec-la-caméra-du-satellite) peut utiliser la mémoire si la personne l’autorise. Sans profil, la conversation reste celle du foyer. Les images du satellite sont analysées localement, sans enregistrement ni transmission au fournisseur vocal. La caméra s’arrête après identification, y compris en mode vie privée. En veille, un appui bref sur le bouton du satellite coupe son micro (il n’envoie plus aucun son, même après un redémarrage) ; pendant une conversation, il la ferme. Voir [Les satellites audio](../fonctionnalites/satellites.md).

Pour couper les échanges avec les services IA, y compris Localive, utilisez **Bloquer les services IA** (voir plus bas).

## Ce qui part chez le fournisseur vocal, et quand

Dans **Modèle de conversation → Voix de Cornelius**, **Distant** propose OpenAI (par défaut), Mistral ou xAI. **Local / personnalisé** propose Localive ou un serveur compatible Live. Cornelius envoie la conversation au service choisi. Un serveur personnel peut relayer vos demandes vers un service tiers selon sa configuration. Voir [Le fournisseur vocal](../fonctionnalites/fournisseur-vocal.md).

**Pendant une conversation**, le fournisseur reçoit :

- la voix et le texte de l’échange ;
- les consignes de Cornelius, le style du foyer et, si la personne est reconnue, son prénom, son style et ses repères (les consignes communes sont visibles dans **Personnaliser Cornelius → Ce que Cornelius reçoit** et les préférences personnelles dans **Membres du foyer → Style et repères**),
- les descriptions de la caméra, si la vision est active ;
- les résultats des modules, des commandes, de Home Assistant et des agents, et les souvenirs consultés quand une question porte sur eux ;
- les noms des destinataires d’e-mail et le résultat d’un envoi, jamais leurs adresses ;
- les recherches sur le web, faites par le fournisseur, si **Modules → Web → Autoriser la recherche web** est activé.

**Avec le choix Localive**, la vérification interroge le serveur configuré avec son éventuel jeton dédié, puis demande son état et ses noms de voix sans jeton. L’adresse et la voix sont enregistrées dans la base de Cornelius. La conversation utilise le protocole Live. Les règles de conservation et de recherche de Localive dépendent de sa propre configuration. Vérifiez aussi les services de mémoire et d’images si vous souhaitez tout traiter sur place.

Les conversations sont ouvertes avec l’option `store: false` d’OpenAI, qui demande de ne pas conserver la réponse pour la consulter ensuite. Cette option ne dit rien des autres règles de conservation d’OpenAI : voir les conditions de votre compte. Avec Mistral, chaque fermeture de conversation supprime la session chez Mistral ; ses autres règles de conservation dépendent aussi des conditions de votre compte. Avec xAI, la fermeture coupe la connexion : xAI ne propose pas de supprimer une session. D’après ses [conditions pour l’API](https://x.ai/legal/terms-of-service-enterprise), xAI n’entraîne pas ses modèles sur l’audio et le texte reçus, sauf réglage contraire de votre compte, et les supprime au plus tard 30 jours après la fin de la session ; une option sans conservation (« Zero Data Retention ») existe sur demande. Vérifiez ces conditions et les réglages de données de votre compte dans la console xAI. La mémoire ne passe jamais par xAI : elle garde son propre fournisseur.

**Après une conversation**, le fournisseur mémoire reçoit les paroles admissibles transcrites avec le contexte des réponses et les souvenirs existants. Sur le miroir, il faut une personne seule, reconnue à l’image au moment où elle parle, et son autorisation de mémoire. Une empreinte vocale seule ne suffit pas. Choisissez ce fournisseur dans **Mémoire → Extraction des souvenirs**, indépendamment du service vocal. Un secours OpenAI ou Mistral pour votre serveur personnalisé doit être explicitement choisi. Voir [La mémoire](../fonctionnalites/memoire.md).

**Serveurs personnalisés.** Le serveur compatible Live reçoit sa clé dédiée (`CORNELIUS_LIVE_API_KEY` dans `.env`), y compris pour demander sa liste de modèles. Un ancien accès partagé avec OpenAI est conservé uniquement si la clé et l’adresse étaient toutes deux enregistrées dans l’administration. Dans ce cas, un avertissement apparaît. [Enregistrez une clé dédiée](../fonctionnalites/fournisseur-vocal.md#si-vous-hébergez-un-serveur) avant de modifier la clé OpenAI. Le serveur mémoire reçoit `CUSTOM_OPENAI_API_KEY` dès que vous demandez la détection à l’adresse saisie. Vérifiez le destinataire et utilisez une clé qui lui est destinée. Une adresse locale pour la voix ne change pas la destination des souvenirs ou des images.

**Pour une annonce de Home Assistant** (désactivée par défaut, **Modules → Home Assistant → Annonces et déclenchement à distance**), le texte envoyé par l’automatisation part chez le fournisseur vocal choisi pour être lu, hors de toute conversation. Il n’est gardé ni dans la base ni dans le journal : seuls la source et la longueur y sont notées. Voir [Home Assistant](../fonctionnalites/home-assistant.md#faire-parler-cornelius-depuis-home-assistant).

Le fournisseur vocal ne reçoit ni les images de la caméra ni les empreintes des visages ou des voix. Le son utilisé pour détecter le mot reste dans le foyer. Avec **Micro gardé prêt**, le début de la demande peut être transmis à l’ouverture.

## Ce qui part ailleurs

- **Météo** et **Transports** interrogent leur fournisseur (Météo Concept, Île-de-France Mobilités) avec le lieu ou l’arrêt réglé dans la source, et leur jeton.
- Les **modules externes** peuvent transmettre à leur fournisseur une question, un lieu ou des réglages. Consultez la [fiche du module](https://github.com/lfpoulain/cornelius-modules#-les-modules) avant de le configurer. Par exemple, Immich contacte le serveur choisi. Les noms de fichiers et les lieux figurant dans le résultat peuvent être envoyés au fournisseur vocal.
- **Les commandes** (**Modules → Commandes HTTP**) envoient leur requête à l’adresse que vous avez saisie.
- **L’assistant de sélection Home Assistant** effectue sa première recherche localement. Seul un clic sur **Affiner avec l’IA** envoie au fournisseur de texte affiché la demande, les identifiants, noms et classes des appareils proposés hors sélection enregistrée. Les états, les mesures, les alias et le jeton Home Assistant sont exclus. Les noms personnalisés restent enregistrés dans Cornelius et servent à la conversation pour les appareils autorisés.
- **Home Assistant** reçoit les commandes des appareils autorisés et les valeurs des champs transmis aux scripts choisis, à l’adresse de votre installation. Quand le lecteur audio joue sur une enceinte de Home Assistant, l’adresse publique du flux (radio, podcast) lui est envoyée, et c’est l’enceinte qui contacte le service.
- **Les agents** (Hermes) reçoivent la demande confiée par la personne reconnue, à l’adresse de votre agent.
- **Les e-mails** (**Modules → E-mail**) partent par le serveur de messagerie réglé (Gmail, iCloud, votre fournisseur…), vers les seuls destinataires de la liste, avec l’image demandée en pièce jointe ou le court message dicté. Une photo de la caméra n’est jamais envoyée. Voir [L’envoi par e-mail](../fonctionnalites/envoi-par-e-mail.md).
- **Les modèles** sont téléchargés depuis leurs sites (GitHub, Hugging Face) lors de leur installation.
- **Les mises à jour et le catalogue de modules.** Pour savoir s’il existe une version plus récente, Cornelius interroge son propre dépôt (`git fetch` vers `origin`, GitHub pour une installation officielle) et chaque dépôt de modules listé dans **Modules → Installer** (le dépôt officiel est sur GitHub). Par défaut, il ne le fait que lorsque vous cliquez sur un bouton de l’administration (**Rechercher une mise à jour**, **Vérifier ce dépôt**…). Avec `CORNELIUS_UPDATE_CHECK=1`, il le fait aussi seul une fois par jour et à la première ouverture du catalogue (voir [Configuration](configuration.md)). Seules partent des requêtes de lecture de ces dépôts : aucun réglage, aucune donnée du foyer. Le service qui héberge le dépôt voit, comme pour toute visite, l’adresse IP de la maison et l’heure. À l’ajout d’un dépôt ou lors d’une vérification qui trouve une nouvelle révision, Cornelius télécharge une copie complète du dépôt de modules si elle manque localement. Le catalogue est lu sans exécuter les modules. Les modules sélectionnés sont chargés au redémarrage avec les mêmes droits que le serveur.
- **Les peintures de l’écran de veille** sont téléchargées depuis Wikimedia Commons, seulement quand vous cliquez sur « Télécharger les peintures ». Les photos importées dans Cornelius ne quittent jamais l’ordinateur. Avec la source facultative [Google Photos](../fonctionnalites/google-photos.md), le serveur contacte Google pour lire l’album partagé et relayer les photos au miroir, sans import sur disque. Toute personne possédant le lien peut consulter cet album. Le lien reste dans la base et ses sauvegardes ; il n’est transmis ni au miroir ni aux fournisseurs IA. La liste distante reste en mémoire jusqu’à l’actualisation ou l’arrêt du serveur.

## Les données enregistrées

Tout est sur l’ordinateur du miroir, dans le dossier `data/` (voir [Configuration](configuration.md#les-dossiers)) :

| Donnée | Où |
|---|---|
| Profils, signatures des visages, empreintes vocales, souvenirs, style et repères, sources et commandes, réglages | la base `data/cornelius.sqlite` |
| Jeton Home Assistant et jeton de connexion de chaque agent | la base, **sans chiffrement** |
| Réveils, minuteurs et rappels, avec leur texte | la base ; supprimer un profil supprime ses échéances. Le texte d’un rappel personnel n’est affiché et dit qu’à son propriétaire reconnu. |
| Réglages d’envoi d’e-mail et adresses des destinataires | la base ; jamais diffusées au miroir ni données à la conversation. Supprimer un profil supprime son adresse. |
| Temps de conversation : par jour du foyer et par fournisseur, durée et nombre de conversations, sans contenu ni personne ; prix par minute saisi | la base ; 70 jours gardés |
| Copies de sécurité de la base | à côté de la base, `cornelius.sqlite.backup-v…sqlite` |
| Journal technique | `data/logs/cornelius.log` |
| Trois dernières images créées | `data/generated-images/`, vidé à chaque démarrage |
| Images de l’écran de veille (vos photos et les peintures) | `data/screensaver/` ; leur titre dans la base |
| Source Google Photos de l’écran de veille | lien partagé et réglages dans la base et ses sauvegardes ; liste et images relayées uniquement en mémoire |
| Mot de passe de l’administration | le fichier `.env` au départ. Après un changement dans **Système → Accès et sécurité**, la base conserve uniquement une empreinte (scrypt) du nouveau mot de passe |
| Secrets des commandes (`CORNELIUS_SECRET_*`) | le fichier `.env`, jamais dans la base |
| Clés OpenAI, Mistral, xAI, du serveur compatible Live et du serveur mémoire, jetons de Localive, des modules et de déclenchement, mot de passe SMTP | la base locale s’ils sont saisis dans l’administration (ils y passent avant ceux de `.env`), sinon le fichier `.env`. Pour un module, la clé de la source est prioritaire sur la clé commune. L’administration affiche les quatre derniers caractères uniquement à partir de douze caractères. Le journal masque les valeurs. |

Sous Linux, la base, ses copies, `.env` et le journal ne sont lisibles que par leur propriétaire.

Le jeton Home Assistant et ceux des agents ne sont jamais renvoyés au navigateur, à la conversation ni au journal. Ils sont pourtant lisibles par quiconque peut lire la base. Protégez l’accès à l’ordinateur et ne copiez pas `data/` n’importe où. Voir [Home Assistant](../fonctionnalites/home-assistant.md) et [Les agents Hermes](../fonctionnalites/agents-hermes.md).

## Les copies de sécurité et l’effacement

Avant de mettre à jour la structure de la base, Cornelius en fait une copie dans le même dossier. Seules les deux copies les plus récentes sont gardées.

Quand on efface une donnée personnelle, elle disparaît aussi de ces copies :

- **Membres du foyer → Supprimer** pour effacer un profil complet,
- **Membres du foyer → Visage → Oublier** pour retirer le visage,
- **Membres du foyer → Voix → Oublier** pour retirer la voix,
- **Oublier** un souvenir ou **Tout oublier** (rubrique **Mémoire**).

La base efface vraiment les données supprimées, au lieu de seulement libérer leur place. Une copie illisible est supprimée plutôt que gardée.

Ce qui n’est pas retiré des copies : l’ancienne version d’un souvenir corrigé, un jeton Home Assistant ou d’agent supprimé par **Supprimer la connexion**, et les autres réglages. Ces copies disparaissent d’elles-mêmes au fil des mises à jour suivantes. Pour un effacement immédiat, arrêtez Cornelius et supprimez les fichiers `cornelius.sqlite.backup-v…sqlite`.

Il n’existe pas encore de sauvegarde chiffrée ni de restauration. Ne publiez jamais `data/` ni `.env`.

## Supprimer un profil

Dans **Membres du foyer**, **Supprimer** puis **Supprimer … définitivement** efface, sans retour possible :

- le profil, ses signatures de visage et ses empreintes vocales ;
- ses souvenirs, son réglage de mémoire et le résultat de ses analyses ;
- son style et ses repères ;
- ses sources et commandes personnelles, avec leurs derniers relevés, leur historique et leurs confirmations en attente ;
- la connexion à son agent et ses demandes en cours.

Tout cela est aussi retiré des copies de sécurité. Les données du foyer (style commun, sources et commandes du foyer) ne sont pas touchées.

## Le journal

Le journal (rubrique **Journal**, fichier `data/logs/cornelius.log`) ne note que des informations techniques. Avant l’écriture, il masque :

- les clés OpenAI, Mistral, xAI et du serveur compatible Live, le mot de passe, les jetons de la perception, du générateur d’images, de Météo et de Transports ;
- tout texte qui ressemble à une clé OpenAI ou à un jeton d’accès (`Bearer …`) ;
- tout champ dont le nom évoque un jeton, un secret, un mot de passe, un cookie, une clé, une transcription, du son, une image, une signature de visage ou une empreinte vocale.

Il ne contient donc ni la parole, ni les images, ni le texte des conversations. Relisez-le tout de même avant de le joindre à une demande d’aide : il peut contenir des noms de profils, de sources ou d’adresses.

## L’administration

L’administration demande le mot de passe administrateur (celui de `.env`, ou celui choisi dans **Système → Accès et sécurité**). La connexion reste ouverte une heure après la dernière action, puis il faut se reconnecter. Un redémarrage du serveur ferme toutes les connexions.

Le miroir, lui, ne demande aucun mot de passe. Le miroir et l’administration répondent à l’ordinateur lui-même et, en HTTPS, aux appareils du réseau local (désactivable avec `CORNELIUS_LAN=0`), jamais à Internet. Un autre appareil n’ouvre le miroir qu’après avoir été autorisé une fois avec le mot de passe administrateur.

## Les dépenses

**Modèle de conversation → Temps de conversation** indique les durées pour le foyer. Si vous saisissez votre tarif à la minute, Cornelius estime le coût de la voix Mistral ou xAI. Ces deux services ont une limite locale de 20 secondes sans activité et de 15 minutes par conversation.

[OpenAI facture GPT-Live à la seconde](https://developers.openai.com/api/docs/pricing) avec des tarifs distincts pour la session active et l’attente. La délégation et les outils sont facturés séparément. La durée totale affichée ne suffit donc pas pour estimer le montant. Consultez la console OpenAI et vérifiez le tarif du mode choisi dans **Réglages avancés**.

Les annonces Home Assistant utilisent la synthèse vocale à part. La carte compte les annonces et les caractères du mois sans estimer leur coût. Pour plafonner vos dépenses, utilisez les réglages du fournisseur. Cornelius ne coupe pas une conversation en fonction de son coût.

Le bouton **Bloquer les services IA**, dans le panneau **Conversation** de la rubrique **Quand il écoute** (le seul où ce panneau est complet), ferme la conversation en cours et interdit toute nouvelle connexion à OpenAI, à Mistral et à xAI, y compris pour la détection des modèles, l’extraction des souvenirs, les annonces vocales et les images OpenAI. Il s’applique aussi aux serveurs personnalisés. Les alarmes locales restent audibles. Le blocage reste après un redémarrage. **Autoriser les services IA** le lève. La caméra, la reconnaissance et la vision locale continuent de fonctionner.

## Voir aussi

- [La mémoire](../fonctionnalites/memoire.md)
- [Le mot d’appel](../fonctionnalites/mot-d-appel.md)
- [La vision locale](../fonctionnalites/vision-locale.md)
- [Home Assistant](../fonctionnalites/home-assistant.md)
- [Les agents Hermes](../fonctionnalites/agents-hermes.md)
- [Le fournisseur vocal](../fonctionnalites/fournisseur-vocal.md)
- [Configuration](configuration.md)
- [Licences](licences.md)

## Caméra du navigateur (option)

Si vous choisissez [la caméra du navigateur](../fonctionnalites/camera-navigateur.md), ses images quittent cet appareil pour rejoindre le serveur Cornelius par le réseau local chiffré. Elles sont analysées en mémoire, sans enregistrement ni envoi à OpenAI. La caméra du serveur reste le choix par défaut.
