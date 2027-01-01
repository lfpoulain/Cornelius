# Feuille de route

Cette page suit les essais sur le miroir final et les chantiers encore ouverts. Pour distinguer ce qui conditionne la livraison des idées à plus long terme, voir la [préparation de la V1](preparation-v1.md). L’historique des changements reste dans [CHANGELOG.md](../../CHANGELOG.md).

## Fait, à valider sur le matériel

Les fonctions ci-dessous sont en place. Les tests automatiques en couvrent une partie. Pour valider le matériel final, utilisez la [recette guidée](tests-et-recette.md#recette-guidée) sur le mini-PC, le verre, la caméra, le micro et les haut-parleurs prévus.

- **Critères de livraison.** Le registre ci-dessous attend les mesures en conditions réelles.
- **Alarmes et rappels.** Réglage, liste et annulation à la voix avec de vraies formulations (« demain », « en semaine », « dans 20 minutes ») ; sonnerie audible du miroir, montée du volume, coupure à l’ouverture d’une conversation, « arrête » et « encore dix minutes » ; annonce d’un rappel manqué à son propriétaire.
- **Conversation et modules.** Météo, transports, heure et commandes HTTP à la voix, avec l’affichage de la carte du module et la même information à l’oral.
- **Fournisseurs vocaux.** Vérifier le son, les interruptions, les outils et les reconnexions avec OpenAI GPT Live, un serveur Live compatible, Mistral Voxtral 3 et xAI Grok Voice. Contrôler que la clé du fournisseur choisi suffit pour parler et que son absence est signalée sans bascule vers un autre fournisseur.
- **Ouverture et présence.** Vérifier les trois déclencheurs pour les deux publics, le mode vie privée, la fin de parole, le maintien de l’identité et la réouverture après un départ. Mesurer les délais avec `npm run mesures`. Relever les faux déclenchements et la charge du processeur sur la machine.
- **Mot d’appel.** Dire « Cornelius » sans empreinte vocale avec le modèle fourni. Tester séparément l’identification par la voix, la confirmation du visage et l’option de caméra éteinte en veille. Refaire les essais avec la caméra du navigateur.
- **Mémoire.** Retrouver un souvenir à la conversation suivante sans changer de propriétaire. Vérifier le cas d’une identité vocale provisoire et l’absence d’extraction sur le miroir quand le visage n’a pas été reconnu. Tester le fournisseur de mémoire séparément de la voix.
- **Vision locale.** Qualité des descriptions sur de vraies scènes ; délais de LFM3-VL-2B, sur processeur et sur GPU. Une installation réussie ne prouve pas que l’analyse tient dans le délai de 10 s.
- **Génération d’images.** Demande, interruption et réaffichage à la voix ; mémoire GPU des différents modèles.
- **Home Assistant.** Commandes, lectures et repères personnels avec les vrais noms des appareils. Vérifier aussi les annonces hors conversation, l’interruption du lecteur et la restitution du volume sur les enceintes autorisées.
- **Agents Hermes.** Une tâche lancée à la voix, suivie après le départ du miroir, puis restituée à son propriétaire.
- **Informations permanentes.** Affichage dès la reconnaissance, masquage en mode vie privée, sur le miroir réel.
- **GPU.** NVIDIA, Radeon avec ROCm et Ryzen AI à mémoire partagée, pour la vision comme pour les images.
- **Installation et mise à jour.** Tester [les deux installateurs](../../scripts/README.md) sur des machines neuves, puis le passage d’une bêta à la version visée sur une copie de test. Vérifier la conservation des réglages et des données, le redémarrage, l’accès depuis le réseau local, le certificat, les pare-feu Windows et `ufw` et la tablette en miroir.
- **Développement.** Le proxy Vite relaie désormais le mot d’appel, le son de Mistral et de xAI et la caméra du navigateur. Vérifier ces parcours sur le port de développement et sur l’interface compilée.

### Registre de recette

| Domaine | Seuil | Résultat |
|---|---|---|
| Compréhension | au moins 49 sur 50 | à mesurer |
| Réactivité | première information en moins de 2 s dans au moins 95 % des cas | à mesurer |
| Interruption | moins de 500 ms sur au moins 19 sur 20 | à mesurer |
| Présence | au moins 19 engagements sur 20 ; au plus 1 ouverture injustifiée sur 50 | à mesurer |
| Affichage | 30 images par seconde sous charge | à mesurer |

Les critères complets et les scénarios à jouer sont dans [Tests et recette](tests-et-recette.md#critères-de-livraison). Reportez ici chaque résultat mesuré, avec le matériel utilisé.

## À faire

### Connexion officielle Google Photos Ambient

Remplacer à terme la lecture expérimentale des albums partagés de l’écran de veille par
une intégration Google Photos Ambient API, avec choix des albums dans Google et autorisation
du compte. Le connecteur actuel impose un lien consultable par toute personne qui le possède.

Prérequis : admission au [programme partenaire Google Photos](https://developers.google.com/photos/partner-program/overview),
puis vérification OAuth et revue de l’intégration avant lancement. Cet accès n’est pas acquis ;
la fonctionnalité reste conditionnée à la validation de Google. Il faudra ensuite développer
l’association de l’écran, le choix des albums, la gestion des autorisations et leur révocation.

### Interpellation

Les alarmes et les [annonces de Home Assistant](../fonctionnalites/home-assistant.md) sont déjà disponibles. L’interpellation envisagée consisterait à choisir automatiquement une information utile et fraîche, par exemple un bus qui arrive, quand une personne regarde le miroir et que la conversation est prête.

- une annonce au plus par engagement, jamais en boucle ;
- renoncer si la personne a déjà commencé à parler, et rester interruptible ;
- plages horaires, délai minimal entre deux annonces et désactivation dans l’administration ;
- seulement des informations du foyer ou du profil reconnu.

Le canal existe déjà : le serveur sait demander une parole au modèle (c’est ainsi que part l’accueil). Il reste à choisir l’information, à fixer les règles et à les tester.

### Sauvegarde et restauration

Aujourd’hui, seules les deux copies faites avant une migration de la base existent (`server/backups.ts`). Il manque :

- des sauvegardes régulières et chiffrées, avec une durée de conservation ;
- une restauration documentée et testée, sans réactiver les données d’un profil supprimé ni rejouer de commande ;
- une durée de conservation des journaux : ils tournent aujourd’hui par taille (5 Mo, trois archives), pas par ancienneté.

### Mise à jour des outils pendant une conversation

Un changement du contexte actif (personnalité, repères, mémoire, profil, recherche web, génération d’images, Home Assistant ou agent) peut faire reprendre la conversation du miroir avec de nouveaux outils. Modifier une **source de module** ou une **commande HTTP** provoque aujourd’hui une actualisation de l’affichage (`registerAddons` dans `server/app.ts`). La liste d’outils de la session peut rester ancienne jusqu’à la conversation suivante. Étudier une actualisation immédiate en conservant la vérification des droits à chaque appel.

### Types partagés de l’administration

Les vues de l’administration recopient encore plusieurs types du serveur (`web/components/admin/types.ts`). Les partager dans `shared/`, ou les dériver des schémas, éviterait qu’un champ ajouté côté serveur soit oublié côté interface.

### Démarrage avec la session Windows

[L’installateur Windows](../installation/windows.md) vérifie Node.js et Python, prépare l’environnement, installe les dépendances et télécharge les modèles choisis. Le démarrage automatique à l’ouverture de session reste à étudier.

### Tests Windows

La vérification automatique s’exécute sous Ubuntu ; un travail séparé lance sous Windows les tests PowerShell de `tests/scripts.test.ts`. La recette sur une vraie machine Windows reste à faire à la main.

### Idées pour plus tard

Agenda, état du trafic routier, outils MCP, diagnostic guidé dans l’administration. Aucune ne conditionne une livraison.

**Messages en direct pendant une session** (idée gardée de côté). Aujourd’hui, `POST /api/announce` met un texte en attente pour le lire sur le miroir hors conversation. Un éventuel `POST /api/messages` ou un événement Home Assistant `cornelius_message` pourrait aussi fournir du contexte silencieux, annoncer une information à la prochaine pause ou afficher une carte. Aucune de ces deux interfaces n’est implémentée.

Il resterait à tester l’ajout de contexte et la demande de parole avec chaque fournisseur. Prévoir un jeton dédié, une restriction au réseau local, un traitement du texte comme donnée, des limites de fréquence et un historique. Tenir compte de la présence, des heures calmes, des doublons, du mode vie privée et de la personne autorisée. Définir aussi le sort d’un message en l’absence de conversation, le coût d’une annonce et le caractère interruptible de la lecture.

## Voir aussi

- [Tests et recette](tests-et-recette.md)
- [Architecture](architecture.md)
- [Développer Cornelius](README.md)
- [Contribuer](../../CONTRIBUTING.md)
