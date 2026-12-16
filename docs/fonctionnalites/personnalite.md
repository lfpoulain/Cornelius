# La personnalité

Cette page explique comment régler le caractère de Cornelius pour toute la maison, sa façon de parler à chaque personne, et les repères qui l’aident à comprendre les demandes de chacun. Elle s’adresse à la personne qui règle le miroir.

## Où se trouve le réglage

Dans l’administration, ouvrez **Personnaliser Cornelius**. Depuis **Membres du foyer**, le lien **Personnaliser** ouvre directement les réglages d’une personne. Pour le style commun, choisissez **Personnaliser Cornelius pour le foyer**.

En haut de la rubrique, la liste **Personnaliser pour** choisit ce que vous réglez :

- **Tout le foyer** pour le style commun et les consignes de conversation et d’action.
- le prénom d’une personne : ses préférences et ses repères.

Changer de personne affiche ses réglages, sans rien modifier. Tant que des modifications ne sont pas enregistrées, la liste est verrouillée : enregistrez ou annulez d’abord.

## Le caractère par défaut

Par défaut, Cornelius parle français avec chaleur et concision. Il peut ponctuer l’échange d’un « mmh » ou d’un « d’accord ». Si une recherche prend du temps, il peut l’annoncer brièvement puis attendre en silence. Il doit recevoir le résultat avant de donner un chiffre ou de confirmer une action.

Cornelius prononce les heures, les dates et les nombres à la française. Il change de langue si vous le lui demandez clairement. Choisissez sa voix dans **Modèle de conversation → Voix de Cornelius**. Avec OpenAI, la voix par défaut est Cedar. Brise et Sillage sont proposées pour le français.

## Le style du foyer

Avec **Tout le foyer**, la carte **Style commun du foyer** propose le champ **Comment parler à tout le monde** : le ton, l’humour, le tutoiement ou le vouvoiement, la longueur des réponses.

Ce style s’applique à toute la maison, y compris aux personnes que Cornelius ne reconnaît pas. Laissé vide, Cornelius garde son caractère par défaut ; le bouton **Revenir au caractère par défaut** vide le champ.

Des **Idées** ajoutent une consigne d’un clic : Tutoiement, Vouvoiement, Réponses courtes, Humour léger, Sans répétitions. Choisir Tutoiement remplace Vouvoiement, et inversement.

## Le style d’une personne

Avec le prénom d’une personne, la carte **Réglages de …** propose deux champs. Le premier, **Comment parler à …**, règle le style pour cette personne : tutoiement ou vouvoiement, longueur des réponses, ton, humour. Les idées proposées sont Tutoiement, Vouvoiement, Réponse courte d’abord, Plus de détails et Ton direct.

Le style d’une personne s’ajoute à celui du foyer. En cas de désaccord, il l’emporte.

Tant que rien n’est enregistré pour elle, l’encadré **Hérité du foyer** montre le style qu’elle reçoit : celui du foyer, ou le caractère par défaut s’il n’y a pas de style commun. Le bouton **Revenir au style du foyer** vide le champ.

Cornelius applique ce style lorsque la caméra reconnaît la personne, lorsque [sa voix est reconnue au mot d’appel](reconnaissance-de-la-voix.md) ou lorsqu’elle utilise un satellite associé à son profil. Mémoriser un visage reste facultatif pour le style.

## Ce qu’il faut savoir sur une personne

Le second champ, **Ce qu’il faut savoir sur …**, contient des repères : des faits, pas des consignes. Par exemple :

- « Quand je dis « mon bureau », je parle de la pièce appelée Pivoine. »
- « « Le grand » désigne mon fils Noé. »

Cornelius utilise ces repères seulement lorsqu’il a accès aux données du profil. Avec **La voix ouvre, la caméra confirme**, le style peut s’appliquer dès le mot d’appel, mais les repères attendent la confirmation du visage.

Les repères ne donnent accès à aucun appareil supplémentaire. Pour piloter la maison, Cornelius choisit parmi les appareils déjà autorisés dans Home Assistant ou demande une précision.

Le bouton **Effacer les repères** vide le champ ; enregistrez ensuite pour confirmer. Le bouton **Voir ce que Cornelius a retenu** mène à la mémoire de la personne.

## Priorités et limites

- Chaque champ accepte 4 000 caractères au plus. Un compteur l’indique sous le champ.
- Le style règle la manière de parler. Il ne change jamais les règles de silence, la confidentialité ni les confirmations demandées avant une action.
- Ces textes sont des préférences déclarées, pas des faits observés ni des souvenirs.
- Ils sont transmis à la conversation et au modèle qui fait les recherches et les actions pour Cornelius.

## Enregistrer et effet sur une conversation en cours

La barre d’enregistrement apparaît dès qu’un champ change. L’enregistrement s’applique aussitôt.

Si une conversation est en cours avec la personne concernée (ou avec n’importe qui, pour le style du foyer), elle se ferme puis se rouvre tout de suite avec les nouveaux réglages.

## Ce que Cornelius reçoit

Pour régler uniquement le ton ou la longueur des réponses, utilisez le style du foyer ou celui d’une personne. Pour modifier le comportement général, choisissez **Tout le foyer** puis dépliez **Ce que Cornelius reçoit**.

- **Consigne de conversation** guide la compréhension des demandes et la réponse orale. Vous pouvez demander à Cornelius de poser une question courte quand deux sujets sont possibles.
- **Consigne de recherche et d’action** précise comment présenter un résultat. Vous pouvez lui demander de commencer par l’horaire du prochain départ et de détailler les suivants sur demande.

Chaque champ accepte 1 200 caractères. **Rétablir par défaut** ou vider un champ puis **Enregistrer** permet de suivre à nouveau les consignes fournies par Cornelius avec les prochaines mises à jour. Le style et les repères personnels restent en place. **Annuler** abandonne les changements en attente.

**Textes envoyés par le miroir** montre la version enregistrée avec les outils disponibles pour la sélection. Les règles techniques, les autorisations et les confirmations restent gérées par Cornelius. En conversation, la reconnaissance d’une personne et les informations reçues des outils peuvent faire évoluer ce contexte.

Avec [Localive](fournisseur-vocal.md#utiliser-localive), un seul modèle reçoit les deux parties et les préférences du profil. Localive y ajoute ses règles et le contexte du moment. Le modèle choisi dans Localive assure aussi les recherches et les actions. Avec GPT-Live, le modèle vocal peut déléguer ces tâches à un second modèle.

Les fichiers qui construisent ces textes sont décrits dans [Les prompts](../developpement/prompts.md).

## Conservation

Les consignes, le style et les repères sont conservés dans la base du miroir et transmis au fournisseur vocal choisi pour la conversation. Localive peut garder les consignes et les définitions des outils de la dernière session dans son cache de démarrage. N’y inscrivez aucune clé ni aucun mot de passe. Supprimer une personne dans **Membres du foyer** efface son style et ses repères de la base de Cornelius.

Les repères sont distincts de la mémoire. Vous les écrivez vous-même et ils restent tels quels. La mémoire, elle, est retenue après les conversations (voir [La mémoire](memoire.md)).

## Voir aussi

- [La mémoire](memoire.md)
- [Ouverture et présence](ouverture-et-presence.md)
- [Home Assistant](home-assistant.md)
- [L’administration](../utilisation/administration.md)
- [Les prompts](../developpement/prompts.md)
- [Confidentialité](../reference/confidentialite.md)
