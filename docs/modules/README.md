# Les modules

Les modules apportent à Cornelius des informations (l’heure, la météo, les prochains passages) et des commandes (ouvrir le portail, lancer une scène). Cette page explique comment les installer et les régler dans l’administration. Elle s’adresse à la personne qui prépare le miroir pour le foyer.

Le tableau distingue les modules livrés, ceux installés depuis le catalogue et les modules de développement.

| | Où | Mis à jour |
| --- | --- | --- |
| **Modules livrés** : Heure, Météo, Transports, Ragator | `addons/`, dans Cornelius | avec Cornelius |
| **Modules installés** : Vacances et jours fériés, Vélos… | le dépôt officiel [cornelius-modules](https://github.com/lfpoulain/cornelius-modules) ou un autre dépôt, depuis **Modules → Installer** | depuis le même catalogue (voir [Installer des modules](#installer-des-modules)) |
| **Dossier local** (développement) | un dépôt de modules cloné à côté de Cornelius | à part, par `git pull` (voir [Dossier local](#dossier-local)) |

Pour écrire un module, tout se passe dans [cornelius-modules](https://github.com/lfpoulain/cornelius-modules) : [tutoriel](https://github.com/lfpoulain/cornelius-modules/blob/main/docs/creer-un-module.md), gabarit et commandes de test. Les règles du contrat sont dans la [référence](reference.md), ici, car elles décrivent le code de Cornelius.

## Les notions

- Un **module** est une capacité installée avec Cornelius. Dans le code, on l’appelle « addon » ; c’est le même objet.
- Une **source** est un réglage d’un module pour un usage précis : « Météo à la maison », « Bus pour le travail ». Un module peut avoir plusieurs sources.
- Chaque source a un **propriétaire** : le foyer ou une personne.
- Quand Cornelius lit une source, il affiche une **carte** sur le miroir et dit l’essentiel à voix haute. Par défaut, trois cartes au plus restent visibles. Dans **Modules → Cartes**, vous pouvez régler ce nombre entre 1 et 4.

Pour un premier essai sans clé, ouvrez **Modules → Heure → Ajouter une source**. Choisissez un fuseau horaire et donnez un nom à l’horloge. Cliquez sur **Ajouter**, puis sur **Tester** pour voir l’heure. Les commandes HTTP se règlent dans la même liste, sous **Maison**.

## Le catalogue

La rubrique **Modules** range les modules en trois groupes.

| Groupe | Module | Ce qu’il fait | Détails |
| --- | --- | --- | --- |
| Au quotidien | Heure | Heure et date dans un fuseau horaire | [Fiche Heure](../../addons/clock/README.md) |
| Au quotidien | Météo | Prévisions d’une commune française (jeton Météo Concept) ; ailleurs, Météo libre à installer | [Fiche Météo](../../addons/weather/README.md) |
| Au quotidien | Transports | Prochains passages en Île-de-France (jeton PRIM) | [Fiche Transports](../../addons/transit/README.md) |
| Au quotidien | Ragator | Réponses citées tirées des vidéos des Frères Poulain (serveur Ragator) | [Fiche Ragator](../../addons/ragator/README.md) |
| Au quotidien | Alarmes et rappels | Réveils, minuteurs et rappels | [Les alarmes et les rappels](../fonctionnalites/alarmes-et-rappels.md) |
| Maison | Home Assistant | Appareils et capteurs de la maison | [Home Assistant](../fonctionnalites/home-assistant.md) |
| Maison | Commandes HTTP | Les commandes HTTP, à créer, tester et valider dans le module lui-même | [plus bas](#les-commandes-http) |
| Capacités de Cornelius | Cartes | Nombre de cartes à l’écran, durée d’affichage, cartes raccourcies au second plan | [Le miroir](../utilisation/miroir.md) |
| Capacités de Cornelius | Web | Recherche sur Internet | [L’administration](../utilisation/administration.md#modules) |
| Capacités de Cornelius | Vision | Description de ce que voit la caméra, calculée sur place | [La vision locale](../fonctionnalites/vision-locale.md) |
| Capacités de Cornelius | Génération d’image | Images créées sur cet ordinateur ou avec OpenAI | [La génération d’images](../fonctionnalites/generation-d-images.md) |
| Capacités de Cornelius | E-mail | Envoyer une image ou un message | [L’envoi par e-mail](../fonctionnalites/envoi-par-e-mail.md) |

Heure, Météo, Transports, Ragator et les modules externes reçoivent des sources. Les autres se règlent une fois pour tout le miroir.

Un module externe se présente comme un module livré : son nom, son icône, sa description et son groupe (« Au quotidien » ou « Maison ») viennent de lui. Sous chaque source, un aperçu reprend son dernier relevé (« 20 vélos · Mairie - Opéra »).

**Tous** affiche aussi les modules à configurer. L’étoile ajoute un module aux **Favoris** sur ce navigateur. Au prochain passage, il arrivera en tête de son groupe. **Avec sources** retrouve les modules qui ont au moins une source, même désactivée. **Sur le miroir** limite la liste aux sources actives pour lesquelles l’affichage permanent est demandé.

Si le foyer contient des profils, **Sources de** limite la recherche à une personne ou au foyer et propose le propriétaire des nouvelles sources. Les réglages communs restent partagés. Tapez un nom de module, de source ou un identifiant. Vous pouvez combiner les mots, par exemple « heure atelier ». Changer les filtres conserve le formulaire en cours et son propriétaire. Pour transférer la source, modifiez **Options de la source → Propriétaire**.

Un module installé mais refusé au démarrage apparaît en bas, sous « Module non chargé », avec la raison.

### Installer des modules

Dans **Modules**, cliquez sur **Installer** pour ouvrir le catalogue. Une fois la liste disponible, cherchez un module ou un dépôt et filtrez par état avec **Afficher**. **Tout afficher** efface les filtres. Les alertes et les mises à jour restent visibles. **Détails du dépôt** indique son adresse, sa branche et le commit téléchargé.

Le catalogue comprend toujours le dépôt officiel [cornelius-modules](https://github.com/lfpoulain/cornelius-modules). La première fois, cliquez sur **Afficher les modules disponibles** pour télécharger le catalogue. Avec `CORNELIUS_UPDATE_CHECK=1`, Cornelius le fait dès la première ouverture.

- **Installer** ajoute un module ; **Désinstaller** le retire. Ses sources sont gardées : une réinstallation les retrouve telles quelles.
- **Vérifier ce dépôt** ou **Rechercher des mises à jour** cherche un commit plus récent. Avec `CORNELIUS_UPDATE_CHECK=1`, Cornelius le fait aussi seul une fois par jour ; par défaut, il attend un clic. Une mise à jour prête affiche le nombre de modules modifiés ou nouveaux, et la version suivante à côté de chaque module ; **Mettre à jour le dépôt** l’applique. Un dépôt dont aucun module n’est installé avance sans rien demander.
- **Ajouter un dépôt** prend l’adresse https d’un dépôt public (GitHub, GitLab, Gitea, Forgejo, Codeberg), et une branche si ce n’est pas celle par défaut. Le dépôt doit suivre la forme de cornelius-modules : un dossier par module, avec son `index.ts`. **Retirer le dépôt** désinstalle aussi ses modules ; le dépôt officiel ne se retire pas.

Installer, désinstaller ou mettre à jour prend effet au **redémarrage** : un bandeau le rappelle en haut de la rubrique, avec le bouton **Redémarrer Cornelius**. Un module en attente porte « Actif après redémarrage », « Retiré au redémarrage » ou « 1.0.0 en service, 1.1.0 au redémarrage ».

Ce qu’il faut savoir :

- Le catalogue est lu dans les fichiers du dépôt (titre et version de chaque module), sans exécuter son code. Le code d’un module ne s’exécute qu’une fois installé, **avec les mêmes droits que Cornelius** : il peut lire vos réglages et vos clés. N’ajoutez que des dépôts dont vous connaissez l’auteur.
- Le catalogue vérifie les identifiants et la version minimale requise par chaque module. Un module ne peut pas prendre un identifiant réservé, celui d’un module livré ou celui d’un module déjà installé depuis un autre dépôt. Si la nouvelle version d’un module installé exige un cœur plus récent, mettez d’abord Cornelius à jour. [Radio](https://github.com/lfpoulain/cornelius-modules/blob/main/radio/README.md) requiert Cornelius 0.4.1 pour les flux directs et 0.5.0 pour le HLS. [Immich 1.1.0](https://github.com/lfpoulain/cornelius-modules/blob/main/immich/README.md) requiert 0.5.0 pour les clés par source.
- Les dépôts sont copiés, à un commit précis, dans `data/modules/` (`CORNELIUS_MANAGED_MODULES_DIR` pour un autre dossier). Le dépôt entier est gardé, car ses modules partagent du code (`_lib/`). git n’est pas nécessaire : Cornelius lit le dépôt en HTTPS. Les dépôts privés ne sont pas pris.

### Dossier local

Pour écrire ou essayer des modules, un dépôt de modules peut aussi être cloné **à côté** du dossier de Cornelius (ou dans le dossier de `CORNELIUS_MODULES_DIR`). Tous ses modules sont chargés tels quels, et se mettent à jour par git, hors de l’administration. Depuis le dossier de Cornelius :

```bash
git clone https://github.com/lfpoulain/cornelius-modules.git ../cornelius-modules
```

```bash
git -C ../cornelius-modules pull
```

Redémarrez ensuite Cornelius : les modules ne sont lus qu’au démarrage. Un module du dossier local est refusé, avec la raison sous « Module non chargé », s’il porte l’identifiant d’un module livré avec Cornelius ou s’il demande une version de Cornelius plus récente que celle installée. Un module installé depuis le catalogue remplace celui du même nom du dossier local.

## Ajouter une source

1. Dans le module, cliquez sur **Ajouter une source**.
2. Remplissez les réglages propres au module (voir sa fiche). Une étoile signale un champ obligatoire. Selon le module, un réglage peut être :
   - une liste déroulante (une zone scolaire, un carburant), avec « Aucun » ou « Tous » s’il est facultatif ;
   - une liste à compléter, une ligne par élément (un bac et ses jours de ramassage, par exemple) : **Ajouter** ajoute une ligne, la corbeille la retire. Une erreur s’affiche sous la case concernée.
3. Donnez un **Nom affiché**, par exemple « Heure de Paris ». Sous le champ, l’administration indique la phrase à prononcer : « Pour l’obtenir à la voix, dites : « l’heure de Paris ». »
4. Si besoin, ouvrez **Options de la source**.
   - **Identifiant** : le mot court qui désigne la source à la voix. Laissé vide, il est déduit du nom : accents retirés, minuscules, tirets à la place des espaces (« Heure de Paris » donne `heure-de-paris`). S’il est déjà pris pour ce module, un suffixe est ajouté (`maison-2`). Deux sources du même propriétaire ne peuvent pas avoir le même identifiant ;
   - **Propriétaire** : « Le foyer » ou une personne ;
   - **État** : « Activée » ou « Désactivée ».
5. Cliquez sur **Ajouter**.

Chaque source affiche ensuite son état (« À jour », « Dernier relevé », « Pas encore de données ») et trois boutons :

- **Tester** demande un nouveau relevé au module. Une réponse HTTP encore en cache peut être réutilisée. Certains modules, comme Radio, vérifient seulement la configuration locale. Le résultat apparaît sous la source.
- **Configurer** rouvre le formulaire. Modifier le nom ou l’affichage seul conserve le dernier relevé.
- La corbeille **Supprimer la source** demande confirmation avant de retirer la source et son dernier relevé.

**Configuré** signifie que les réglages sont enregistrés. **Prêt** indique que les sources actives de la sélection ont des relevés encore valides. Une donnée périmée est présentée comme **Dernier relevé**. Si le module indique une erreur, ouvrez la source concernée et cliquez sur **Tester**.

## Les jetons des fournisseurs

La fiche de chaque module indique comment obtenir sa clé ou son jeton et si vous pouvez vous en passer. Voici les variables utilisées par les deux modules livrés qui demandent un jeton.

| Module | Variable du fichier `.env` |
| --- | --- |
| Météo | `CORNELIUS_METEO_CONCEPT_TOKEN` |
| Transports | `CORNELIUS_PRIM_API_KEY` |

**Jeton requis** indique qu’il manque une clé commune pour créer la première source. **Jeton manquant** indique qu’une source active en dépend. Ouvrez le module et enregistrez le jeton. **Ajouter une source** devient disponible immédiatement.

Sous **Accès facultatifs**, vous pouvez ajouter une clé pour débloquer des fonctions supplémentaires. Par exemple, [Transports STM](https://github.com/lfpoulain/cornelius-modules/blob/main/stm/README.md) permet d’ajouter une source sans clé à partir de la version 1.0.1 du module et de Cornelius 0.4.1. La clé ajoute les avis et les passages en temps réel.

Certains modules comme **Immich** acceptent un jeton par source. Vous pouvez définir une clé commune sous **Accès facultatifs**. Dans le formulaire de la source, choisissez « pour cette source uniquement » pour utiliser une autre clé. Si la clé est obligatoire et qu’il n’existe aucune valeur commune, le champ apparaît directement.

Pour gérer une clé commune, ouvrez la carte du module installé et choisissez **Remplacer** ou **Effacer**. L’enregistrement prend effet immédiatement. Si vous effacez une clé saisie dans l’administration, la valeur du fichier `.env` reprend effet si elle existe. Après une modification de `.env`, redémarrez Cornelius.

```ini
CORNELIUS_METEO_CONCEPT_TOKEN=votre-jeton
CORNELIUS_PRIM_API_KEY=votre-jeton
```

```sh
systemctl --user restart cornelius        # avec les services systemd
scripts/restart.sh                        # sans systemd
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\restart.ps1
```

Les clés saisies dans l’administration sont enregistrées dans la base locale. Cornelius utilise en priorité la clé propre à la source, puis celle du module saisie dans l’administration, puis celle du fichier `.env`. Une valeur fournie uniquement par ce fichier y reste. L’administration montre les quatre derniers caractères des clés d’au moins douze caractères. [En savoir plus sur le stockage local](../reference/confidentialite.md).

## Lire un capteur Home Assistant

Si le module propose un champ **Home Assistant**, vous pouvez partager un capteur sans confier de jeton au module.

1. Dans **Modules → Home Assistant**, cochez les appareils autorisés et enregistrez la sélection. Activez **Autoriser Cornelius à utiliser la sélection**.
2. Ouvrez la source du module, choisissez chaque appareil dans la liste et enregistrez. Un module peut lire les valeurs choisies. Il ne peut envoyer aucune commande par ce moyen.
3. Pour retirer l’accès à un appareil, décochez-le dans **Home Assistant** et enregistrez. Si le formulaire était déjà ouvert, rouvrez-le pour actualiser la liste.

[Réserver aux personnes reconnues](../fonctionnalites/home-assistant.md#réserver-aux-personnes-reconnues) s’applique aussi aux sources du foyer. Dans ce cas, l’affichage sans présence ne donne pas accès à ces valeurs.

## Le foyer ou une personne

- Une source **du foyer** sert à tout le monde.
- En conversation, une source **personnelle** est accessible au profil autorisé à consulter ses données. Sur le miroir, la [reconnaissance de la voix](../fonctionnalites/reconnaissance-de-la-voix.md#les-deux-modes) peut suffire. Si vous avez choisi **La voix ouvre, la caméra confirme**, seules les sources du foyer sont accessibles tant que le visage n’est pas reconnu. L’[affichage permanent](#laffichage-permanent) d’une source personnelle exige toujours la reconnaissance du visage.

Quand on demande « la météo », Cornelius choisit la source ainsi :

- une seule source possible : il l’utilise ;
- plusieurs : il prend celle de la personne reconnue si elle en a une seule ;
- sinon, il demande laquelle. Prononcer la phrase de la source (« la météo de maison ») lève le doute.

Une source désactivée n’est jamais utilisée.

## L’affichage permanent

Heure, Météo, Transports et la plupart des modules externes peuvent rester affichés sur le miroir, sans rien demander. Dans la source, activez **Afficher en permanence sur le miroir** (désactivé par défaut). L’interrupteur de la ligne permet aussi de changer ce choix directement. Une source active porte alors le badge « Affichage permanent ». **Sur le miroir** liste ces sources, même si personne ne se tient devant le miroir.

Ce qui s’affiche, et quand :

- les sources du foyer s’affichent dès qu’une présence est confirmée devant le miroir ;
- une source personnelle s’affiche quand la caméra reconnaît le visage de son propriétaire, même si sa voix suffit pour ouvrir la conversation.
- le miroir montre jusqu’à quatre sources, en haut de l’écran. Le nombre de sources et le niveau de détail dépendent de la [place disponible](../utilisation/miroir.md#portrait-et-paysage).
- ni le micro, ni une conversation, ni OpenAI ne sont nécessaires. Finir une conversation en restant devant le miroir garde l’affichage.

Dans **Modules → Sur le miroir**, activez **Afficher le foyer même sans présence détectée** pour garder les sources permanentes et les échéances du foyer visibles quand la caméra est éteinte ou indisponible. Cette option est désactivée par défaut. Elle est utile si la [caméra ne s’allume qu’au mot d’appel](../fonctionnalites/reconnaissance-de-la-voix.md#caméra-seulement-au-mot-dappel).

La perte de la reconnaissance retire les sources personnelles. Le mode vie privée masque toute la zone dès que plusieurs personnes sont détectées. La fermeture de la page du miroir interrompt la collecte. L’économiseur d’écran masque la zone sans arrêter la collecte.

Les données se renouvellent seules, à la fin de leur durée de validité, tant que la source est visible. Ce qui dépend de l’heure suit l’heure sans attendre : l’horloge change à chaque minute, le compte à rebours des bus aussi, la météo passe au jour suivant à minuit, « Ce soir » apparaît à 17 h pour les poubelles. Les heures sont celles du foyer (`CORNELIUS_TIMEZONE`, Europe/Paris par défaut). Personne devant le miroir : aucune collecte, sauf pour les sources du foyer quand l’option « sans présence » est active. En cas de souci, le miroir indique « Actualisation… », « Aucune donnée disponible », « Source indisponible » ou « Dernière donnée connue » avec son ancienneté. Après une panne, les nouvelles tentatives s’espacent : 30 secondes, puis 1, 2 et 4 minutes, enfin 5 minutes au plus.

## Écouter une radio ou un podcast

Pour écouter une station, ouvrez **Modules → Installer**, installez **Radio**, puis redémarrez Cornelius. Dans **Modules → Radio**, saisissez la clé de l’annuaire et ajoutez une source. Dites « mets France Inter », « plus fort » ou « arrête la musique ». Vous pouvez aussi arrêter la lecture dans **Modules**. Le [lecteur audio](../fonctionnalites/lecteur-audio.md) utilise le miroir ou une enceinte configurée dans Home Assistant.

## Les commandes HTTP

Une commande appelle une adresse que vous enregistrez : la page d’une box domotique, un portail, un service maison. Cornelius la déclenche à la voix par son nom ; il ne choisit jamais l’adresse lui-même.

Dans **Modules**, ouvrez le module **Commandes HTTP**, puis cliquez sur **Nouvelle commande** :

| Réglage | Rôle |
| --- | --- |
| Nom affiché | Le nom de la commande, par exemple « Ouvrir le portail » |
| Identifiant | Le mot court qui la désigne à la voix (minuscules, chiffres et tirets) |
| Description (lue par Cornelius) | Quand l’utiliser, en une phrase de 200 caractères au plus |
| Adresse (http ou https) | L’adresse appelée |
| Propriétaire | Le foyer ou une personne |
| Confirmation | « Demander votre accord » (par défaut) ou « Sans accord » |
| État | Activée ou désactivée |
| Options avancées | « Méthode » (GET par défaut, ou POST), « En-têtes » et, en POST, « Corps de la requête » |

**Tester** envoie la requête une fois, sans l’inscrire dans les exécutions, et dit si la destination répond. Une adresse qui redirige ailleurs est refusée.

### La validation

Avec « Demander votre accord », Cornelius ne lance rien seul. Il annonce que la commande attend votre accord, et la demande apparaît dans **Modules → Commandes HTTP → Commandes à valider**, avec **Valider** et **Refuser**. Une demande expire au bout de deux minutes. Une fois la demande validée, Cornelius relance la commande.

L’administration ne s’ouvre que sur l’ordinateur du miroir : une commande sensible se valide donc sur place. Voir [L’administration](../utilisation/administration.md).

### Les secrets

Un mot de passe ou un jeton ne s’écrit pas en clair dans une commande. Dans un en-tête ou dans le corps, écrivez `${secret:NOM}`, puis ajoutez la variable `CORNELIUS_SECRET_NOM` dans le fichier `.env` et redémarrez. Par exemple, l’en-tête `Authorization` vaut `Bearer ${secret:PORTAIL_TOKEN}` et le fichier `.env` contient :

```ini
CORNELIUS_SECRET_PORTAIL_TOKEN=valeur-du-jeton
```

Le secret n’est jamais enregistré dans la base. Tant qu’il manque, la commande affiche « Un secret manque : ajoutez … » et ne part pas.

### Le journal des exécutions

**Dernières exécutions** liste ce que Cornelius a réellement déclenché, du plus récent au plus ancien, avec le résultat : « réussie », « échouée » ou « incertaine ». Une commande est incertaine quand la réponse s’est perdue ou que la destination a renvoyé une erreur serveur : elle a peut-être eu lieu. Cornelius ne la répète jamais de lui-même.

## Voir aussi

- [Référence du contrat des modules](reference.md)
- [cornelius-modules](https://github.com/lfpoulain/cornelius-modules) : modules externes, [tutoriel](https://github.com/lfpoulain/cornelius-modules/blob/main/docs/creer-un-module.md) et gabarit
- [L’administration](../utilisation/administration.md)
- [Le miroir](../utilisation/miroir.md)
- [Le lecteur audio](../fonctionnalites/lecteur-audio.md)
- [Home Assistant](../fonctionnalites/home-assistant.md)
- [Configuration](../reference/configuration.md)
- [Confidentialité](../reference/confidentialite.md)
