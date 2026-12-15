# Confidentialité

Cette page dit ce qui reste sur l’ordinateur du miroir, ce qui part chez le fournisseur vocal (OpenAI par défaut, ou Mistral) ou ailleurs, et à quel moment. Elle décrit aussi ce qui est enregistré, où, et comment l’effacer. Elle s’adresse aux membres du foyer comme à la personne qui installe Cornelius.

## En bref

- Par défaut, la caméra est branchée au serveur Cornelius. Avec la caméra du navigateur, les images rejoignent ce serveur par le réseau local chiffré. Les visages et la vision y sont analysés ; aucune image n’est envoyée au fournisseur vocal.
- En veille, le son du micro reste sur l’ordinateur. Celui d’un satellite audio va à l’ordinateur par le réseau local, chiffré, et n’en sort pas.
- Pendant une conversation, la voix et le texte de l’échange partent chez le fournisseur vocal choisi : OpenAI par défaut, ou Mistral. Après la conversation, le texte dit par une personne reconnue peut repartir chez ce même fournisseur pour choisir les souvenirs à garder.
- Cornelius n’enregistre ni image, ni son, ni transcription de conversation sur le disque.

## Ce qui reste sur l’ordinateur

- **Les images de la caméra.** La perception analyse la caméra du serveur, ou les images reçues du navigateur quand cette option est choisie. Les images restent en mémoire vive sur le serveur et ne sont jamais écrites sur le disque.
- **Les visages.** L’enregistrement d’un visage garde des signatures numériques, calculées à partir des images : ce sont des nombres, pas des photos. Elles sont rangées dans la base. La reconnaissance se fait sur l’ordinateur.
- **Les voix.** La reconnaissance de la voix (facultative) garde de la même façon des empreintes numériques, calculées à partir de la parole lue près du miroir, dans l’administration : des nombres, jamais du son. Comme les signatures de visage, elles restent sur cet ordinateur, ne partent jamais chez le fournisseur vocal, et sont effacées avec le profil ou par « Oublier la voix », et retirées des sauvegardes. La voix est une donnée biométrique plus facile à imiter qu’un visage : un enregistrement peut tromper le mode « voix seule ». Avec l’option « la voix ouvre, la caméra confirme », une conversation ouverte à la voix reste au niveau du foyer tant que la caméra n’a pas reconnu le visage : la caméra s’allume alors pendant la conversation, et son voyant s’allume avec elle. Voir [La reconnaissance de la voix](../fonctionnalites/reconnaissance-de-la-voix.md).
- **La vision locale.** La description d’une image est calculée sur l’ordinateur par le modèle LFM2.5-VL. Seul le texte de cette description rejoint la conversation, donc le fournisseur vocal. Elle n’est jamais écrite dans la mémoire. Voir [La vision locale](../fonctionnalites/vision-locale.md).
- **Le mot d’appel.** « Cornelius » est reconnu sur l’ordinateur, avec openWakeWord. Aucun service en ligne n’est appelé pour cela.
- **Les images créées.** Par défaut, la génération d’images tourne sur l’ordinateur. Si vous choisissez « Avec OpenAI » dans le module, la description de l’image (jamais une image de la caméra) part chez OpenAI, qui renvoie l’image. Dans les deux cas, les trois dernières images sont gardées dans `data/generated-images/`, puis effacées au prochain démarrage du serveur.

## Où va le son du micro

La caméra est lue par la perception, mais le micro est lu par le navigateur qui affiche le miroir, car la conversation passe par la page. Selon les réglages de **Quand il écoute** :

- **Le mot « Cornelius » ouvre la conversation.** Après **Activer la voix**, le micro reste ouvert pendant la veille. Le son va seulement au serveur, sur l’ordinateur (`127.0.0.1`), puis à la perception qui guette le mot. Rien ne sort de la machine.
- **Micro gardé prêt** (dans **Quand il écoute → Réglages avancés**). Le micro reste prêt sur l’ordinateur. Le son n’est envoyé à la conversation qu’une fois celle-ci ouverte, avec le début de la phrase.
- **Sans mot d’appel ni micro gardé prêt.** Le micro préparé est relâché après 15 secondes si aucune conversation ne s’ouvre.
- **Pendant une conversation.** Le son part chez le fournisseur vocal, le temps de la conversation seulement. Avec OpenAI, le navigateur l’envoie directement ; avec Mistral ou xAI, il passe par le serveur Cornelius, qui le transmet. Il passe aussi par la détection locale de la parole.

**Les satellites audio.** Un satellite envoie le son de son micro à l’ordinateur, par le réseau local et chiffré (WebSocket sécurisé, port `3443`), seulement quand Cornelius écoute « Cornelius » ou pendant sa propre conversation. L’ordinateur y cherche le mot, puis transmet la conversation au fournisseur vocal comme pour le miroir. Une conversation de satellite rattaché à une personne nourrit la mémoire de cette personne ; sinon, elle ne laisse aucun souvenir. En veille, un appui bref sur le bouton du satellite coupe son micro (il n’envoie plus aucun son, même après un redémarrage) ; pendant une conversation, il la ferme. Voir [Les satellites audio](../fonctionnalites/satellites.md).

Pour couper tout envoi vers OpenAI, Mistral et xAI, utilisez **Bloquer les services IA** (voir plus bas).

## Ce qui part chez le fournisseur vocal, et quand

Le fournisseur vocal est OpenAI par défaut, ou Mistral ou xAI s’il est choisi dans **Voix et modèles → Voix de Cornelius**. Un seul reçoit une conversation donnée. Voir [Le fournisseur vocal](../fonctionnalites/fournisseur-vocal.md).

**Pendant une conversation**, le fournisseur reçoit :

- la voix et le texte de l’échange ;
- les consignes de Cornelius, le style du foyer et, si la personne est reconnue, son prénom, son style et ses repères (**Personnaliser Cornelius → Ce que Cornelius reçoit** montre ce texte) ;
- les descriptions de la caméra, si la vision est active ;
- les résultats des modules, des commandes, de Home Assistant et des agents, et les souvenirs consultés quand une question porte sur eux ;
- les noms des destinataires d’e-mail et le résultat d’un envoi, jamais leurs adresses ;
- les recherches sur le web, faites par le fournisseur, si **Modules → Web → Autoriser la recherche web** est activé.

Les conversations sont ouvertes avec l’option `store: false` d’OpenAI, qui demande de ne pas conserver la réponse pour la consulter ensuite. Cette option ne dit rien des autres règles de conservation d’OpenAI : voir les conditions de votre compte. Avec Mistral, chaque fermeture de conversation supprime la session chez Mistral ; ses autres règles de conservation dépendent aussi des conditions de votre compte. Avec xAI, la fermeture coupe la connexion : xAI ne propose pas de supprimer une session. D’après ses [conditions pour l’API](https://x.ai/legal/terms-of-service-enterprise), xAI n’entraîne pas ses modèles sur l’audio et le texte reçus, sauf réglage contraire de votre compte, et les supprime au plus tard 30 jours après la fin de la session ; une option sans conservation (« Zero Data Retention ») existe sur demande. Vérifiez ces conditions et les réglages de données de votre compte dans la console xAI. La mémoire ne passe jamais par xAI : elle garde son propre fournisseur.

**Après une conversation**, si la personne était seule, reconnue, et que sa mémoire est autorisée, le texte de ce qu’elle a dit et ses souvenirs actuels sont envoyés au fournisseur mémoire choisi, qui propose quoi retenir. Ce choix est indépendant de celui de la conversation : il peut revenir à une API compatible OpenAI tenue à la maison, et alors aucun secours ne l’envoie ailleurs par défaut. Ce texte est ensuite effacé. Voir [La mémoire](../fonctionnalites/memoire.md).

**Pour une annonce de Home Assistant** (désactivée par défaut, **Modules → Home Assistant → Annonces**), le texte envoyé par l’automatisation part chez le fournisseur vocal choisi pour être lu, hors de toute conversation. Il n’est gardé ni dans la base ni dans le journal : seuls la source et la longueur y sont notées. Voir [Home Assistant](../fonctionnalites/home-assistant.md#faire-parler-cornelius-depuis-home-assistant).

**À aucun moment** le fournisseur vocal ne reçoit d’image de la caméra, de signature de visage, ni empreinte vocale, ni le son de la veille.

## Ce qui part ailleurs

- **Météo** et **Transports** interrogent leur fournisseur (Météo Concept, Île-de-France Mobilités) avec le lieu ou l’arrêt réglé dans la source, et leur jeton.
- Les **modules externes** peuvent transmettre à leur fournisseur une question, un lieu ou des réglages. Consultez la [fiche du module](https://github.com/lfpoulain/cornelius-modules#-les-modules) avant de le configurer. Par exemple, Immich contacte le serveur choisi. Les noms de fichiers et les lieux figurant dans le résultat peuvent être envoyés au fournisseur vocal.
- **Les commandes** (**Modules → Commandes HTTP**) envoient leur requête à l’adresse que vous avez saisie.
- **Home Assistant** reçoit les commandes des appareils autorisés, à l’adresse de votre installation. Quand le lecteur audio joue sur une enceinte de Home Assistant, l’adresse publique du flux (radio, podcast) lui est envoyée, et c’est l’enceinte qui contacte le service.
- **Les agents** (Hermes) reçoivent la demande confiée par la personne reconnue, à l’adresse de votre agent.
- **Les e-mails** (**Modules → E-mail**) partent par le serveur de messagerie réglé (Gmail, iCloud, votre fournisseur…), vers les seuls destinataires de la liste, avec l’image demandée en pièce jointe ou le court message dicté. Une photo de la caméra n’est jamais envoyée. Voir [L’envoi par e-mail](../fonctionnalites/envoi-par-e-mail.md).
- **Les modèles** sont téléchargés depuis leurs sites (GitHub, Hugging Face) lors de leur installation.
- **Les mises à jour et le catalogue de modules.** Pour savoir s’il existe une version plus récente, Cornelius interroge son propre dépôt (`git fetch` vers `origin`, GitHub pour une installation officielle) et chaque dépôt de modules listé dans **Installer des modules** (le dépôt officiel est sur GitHub). Par défaut, il ne le fait que lorsque vous cliquez sur un bouton de l’administration (**Rechercher une mise à jour**, **Vérifier ce dépôt**…). Avec `CORNELIUS_UPDATE_CHECK=1`, il le fait aussi seul une fois par jour et à la première ouverture du catalogue (voir [Configuration](configuration.md)). Seules partent des requêtes de lecture de ces dépôts : aucun réglage, aucune donnée du foyer. Le service qui héberge le dépôt voit, comme pour toute visite, l’adresse IP de la maison et l’heure. À l’ajout d’un dépôt ou lors d’une vérification qui trouve une nouvelle révision, Cornelius télécharge une copie complète du dépôt de modules si elle manque localement. Le catalogue est lu sans exécuter les modules. Les modules sélectionnés sont chargés au redémarrage avec les mêmes droits que le serveur.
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
| Mot de passe de l’administration | le fichier `.env` au départ ; s’il est changé dans **Clés et accès**, une empreinte (scrypt) dans la base, jamais le mot de passe lui-même |
| Secrets des commandes (`CORNELIUS_SECRET_*`) | le fichier `.env`, jamais dans la base |
| Clés OpenAI, Mistral et xAI, jetons des modules, mot de passe SMTP | la base locale s’ils sont saisis dans l’administration (ils y passent avant ceux de `.env`), sinon le fichier `.env`. Pour un module, la clé de la source est prioritaire sur la clé commune. L’administration montre les quatre derniers caractères des clés d’au moins douze caractères. Le journal masque les valeurs. |

Sous Linux, la base, ses copies, `.env` et le journal ne sont lisibles que par leur propriétaire.

Le jeton Home Assistant et ceux des agents ne sont jamais renvoyés au navigateur, à la conversation ni au journal. Ils sont pourtant lisibles par quiconque peut lire la base. Protégez l’accès à l’ordinateur et ne copiez pas `data/` n’importe où. Voir [Home Assistant](../fonctionnalites/home-assistant.md) et [Les agents Hermes](../fonctionnalites/agents-hermes.md).

## Les copies de sécurité et l’effacement

Avant de mettre à jour la structure de la base, Cornelius en fait une copie dans le même dossier. Seules les deux copies les plus récentes sont gardées.

Quand on efface une donnée personnelle, elle disparaît aussi de ces copies :

- **supprimer un profil** ;
- **Oublier le visage** (**Le foyer et les visages → Reconnaissance des visages**) ;
- **Oublier la voix** (**Le foyer et les visages → Reconnaissance de la voix**) ;
- **Oublier** un souvenir ou **Tout oublier** (rubrique **Mémoire**).

La base efface vraiment les données supprimées, au lieu de seulement libérer leur place. Une copie illisible est supprimée plutôt que gardée.

Ce qui n’est pas retiré des copies : l’ancienne version d’un souvenir corrigé, un jeton Home Assistant ou d’agent supprimé par **Supprimer la connexion**, et les autres réglages. Ces copies disparaissent d’elles-mêmes au fil des mises à jour suivantes. Pour un effacement immédiat, arrêtez Cornelius et supprimez les fichiers `cornelius.sqlite.backup-v…sqlite`.

Il n’existe pas encore de sauvegarde chiffrée ni de restauration. Ne publiez jamais `data/` ni `.env`.

## Supprimer un profil

Dans **Le foyer et les visages**, **Supprimer** puis **Supprimer … définitivement** efface, sans retour possible :

- le profil, ses signatures de visage et ses empreintes vocales ;
- ses souvenirs, son réglage de mémoire et le résultat de ses analyses ;
- son style et ses repères ;
- ses sources et commandes personnelles, avec leurs derniers relevés, leur historique et leurs confirmations en attente ;
- la connexion à son agent et ses demandes en cours.

Tout cela est aussi retiré des copies de sécurité. Les données du foyer (style commun, sources et commandes du foyer) ne sont pas touchées.

## Le journal

Le journal (rubrique **Journal**, fichier `data/logs/cornelius.log`) ne note que des informations techniques. Avant l’écriture, il masque :

- les clés OpenAI, Mistral et xAI, le mot de passe, les jetons de la perception, du générateur d’images, de Météo et de Transports ;
- tout texte qui ressemble à une clé OpenAI ou à un jeton d’accès (`Bearer …`) ;
- tout champ dont le nom évoque un jeton, un secret, un mot de passe, un cookie, une clé, une transcription, du son, une image, une signature de visage ou une empreinte vocale.

Il ne contient donc ni la parole, ni les images, ni le texte des conversations. Relisez-le tout de même avant de le joindre à une demande d’aide : il peut contenir des noms de profils, de sources ou d’adresses.

## L’administration

L’administration demande le mot de passe administrateur (celui de `.env`, ou celui choisi dans **Clés et accès**). La connexion reste ouverte une heure après la dernière action, puis il faut se reconnecter. Un redémarrage du serveur ferme toutes les connexions.

Le miroir, lui, ne demande aucun mot de passe. Le miroir et l’administration répondent à l’ordinateur lui-même et, en HTTPS, aux appareils du réseau local (désactivable avec `CORNELIUS_LAN=0`), jamais à Internet. Un autre appareil n’ouvre le miroir qu’après avoir été autorisé une fois avec le mot de passe administrateur.

## Les dépenses

Cornelius ne bloque jamais une conversation pour son coût. La carte **Voix et modèles → Temps de conversation** compte la durée des conversations par jour et par fournisseur ; elle n’estime un coût que pour le temps passé avec Mistral ou xAI, facturés à la minute, et seulement si vous saisissez leur prix. OpenAI facture aux jetons (voix, délégation, recherche web, images) : aucun coût n’est estimé pour lui, consultez sa console. Les annonces de Home Assistant sont lues par la synthèse vocale du fournisseur, facturée à part, au caractère : la carte en donne le nombre et les caractères du mois, sans estimer de coût. Fixez vos limites de dépense dans votre compte OpenAI, Mistral ou xAI. Avec Mistral ou xAI, facturés à la minute, une conversation se ferme après 20 secondes sans activité et dure 15 minutes au plus. Les modes **Rapide** et **Ultra rapide** de **Voix et modèles → Délégation : recherches et actions** coûtent plus cher que **Normal**.

Le bouton **Bloquer les services IA**, dans le panneau **Conversation** de la rubrique **Quand il écoute** (le seul où ce panneau est complet), ferme la conversation en cours et interdit toute nouvelle connexion à OpenAI, à Mistral et à xAI, extraction de souvenirs et images OpenAI comprises. Le blocage reste après un redémarrage. **Autoriser les services IA** le lève. La caméra, la reconnaissance et la vision locale continuent de fonctionner.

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
