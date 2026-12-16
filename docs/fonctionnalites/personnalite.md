# La personnalité

Cette page explique comment régler le caractère de Cornelius pour toute la maison, sa façon de parler à chaque personne, et les repères qui l’aident à comprendre les demandes de chacun. Elle s’adresse à la personne qui règle le miroir.

## Où se trouve le réglage

Dans l’administration, ouvrez **Personnaliser Cornelius**. Dans **Membres du foyer**, ouvrez la fiche de la personne et cliquez sur **Personnaliser**. Pour le style commun, choisissez **Personnaliser Cornelius pour le foyer**.

En haut de la page, sélectionnez **Tout le foyer** pour le style commun ou un **prénom** pour les réglages de cette personne. Une coche indique votre choix. Si vous n’avez pas encore de profil, **Ajouter une personne au foyer** ouvre la rubrique **Membres du foyer**.

Changer de sélection affiche les réglages enregistrés. Pour éviter de perdre une saisie, Cornelius verrouille la sélection tant que vous n’avez pas choisi **Enregistrer** ou **Annuler**.

## Le caractère par défaut

Par défaut, Cornelius parle français avec chaleur et concision. Si vous personnalisez le style du foyer ou celui d’une personne, vos préférences remplacent ce ton par défaut. Il peut ponctuer l’échange d’un « mmh » ou d’un « d’accord ». Si une recherche prend du temps, il peut l’annoncer brièvement puis attendre en silence. Il doit recevoir le résultat avant de donner un chiffre ou de confirmer une action.

Cornelius prononce les heures, les dates et les nombres à la française. Il change de langue si vous le lui demandez clairement. Choisissez sa voix dans **Modèle de conversation → Voix de Cornelius**. Avec OpenAI, la voix par défaut est Cedar. Brise et Sillage sont proposées pour le français.

## Le style du foyer

Sélectionnez **Tout le foyer**. Dans **Style du foyer**, décrivez le ton, l’humour et la longueur des réponses. Ce style concerne aussi les visiteurs. Si vous laissez le champ vide, Cornelius garde son caractère par défaut.

Les boutons sous le texte ajoutent une idée au brouillon. Choisir **Tutoiement** remplace **Vouvoiement**, et inversement. Pour effacer le style commun, choisissez **Revenir au caractère par défaut**, puis **Enregistrer**.

## Le style d’une personne

Sélectionnez un prénom, par exemple Camille. **Style de Camille** permet de personnaliser ses réponses. Le style du foyer reste visible en lecture seule si vous en avez défini un. Vous pouvez déplier le texte s’il est long.

Les préférences de Camille complètent le style commun et sont prioritaires en cas de désaccord. Si le foyer demande le tutoiement, vous pouvez écrire « Vouvoie-moi » pour Camille. Les autres personnes continueront d’être tutoyées. **Revenir au style du foyer** efface uniquement le style personnel.

Cornelius applique ce style lorsque la caméra reconnaît la personne, lorsque [sa voix est reconnue au mot d’appel](reconnaissance-de-la-voix.md) ou lorsqu’elle utilise un satellite associé à son profil. Mémoriser un visage reste facultatif pour le style.

## Ce qu’il faut savoir sur une personne

Dans **Repères de Camille**, indiquez les noms, lieux et expressions qui aideront Cornelius à comprendre ses demandes. Voici deux exemples.

- « Mon bureau est la pièce appelée Pivoine. »
- « J’appelle mon fils Noé le grand. »

Cornelius utilise ces repères seulement lorsqu’il a accès aux données du profil. Avec **La voix ouvre, la caméra confirme**, le style peut s’appliquer dès le mot d’appel, mais les repères attendent la confirmation du visage.

Les repères ne donnent accès à aucun appareil supplémentaire. Pour piloter la maison, Cornelius choisit parmi les appareils déjà autorisés dans Home Assistant ou demande une précision.

Le bouton **Effacer les repères** vide le champ ; enregistrez ensuite pour confirmer. Le bouton **Voir ce que Cornelius a retenu** mène à la mémoire de la personne.

## Priorités et limites

- Chaque champ accepte 4 000 caractères au plus. Un compteur l’indique sous le champ.
- Le style règle la manière de parler. Il ne change jamais les règles de silence, la confidentialité ni les confirmations demandées avant une action.
- Ces textes sont des préférences déclarées, pas des faits observés ni des souvenirs.
- Cornelius les transmet au modèle de conversation et, si la délégation est active, au modèle chargé des recherches et des actions.

## Enregistrer et effet sur une conversation en cours

La barre d’enregistrement apparaît dès qu’un champ change. L’enregistrement s’applique aussitôt.

Si une conversation est en cours avec la personne concernée (ou avec n’importe qui, pour le style du foyer), elle se ferme puis se rouvre tout de suite avec les nouveaux réglages.

## Ce que Cornelius reçoit

Pour changer le ton, le tutoiement ou la longueur des réponses, utilisez **Style du foyer** ou le style d’une personne. Vous n’avez rien à recopier dans **Ce que Cornelius reçoit**. Cette section permet de lire le texte envoyé et, avec **Tout le foyer**, d’ajuster l’utilisation des outils.

- Avec **Localive**, le même modèle dialogue et appelle les outils. Cornelius envoie un seul texte avec le style applicable. Localive apporte ses règles pour clarifier une cible, appeler un outil et en attendre le résultat. Si vous avez une préférence supplémentaire, choisissez **Ajouter une règle pour les outils**. Par exemple, « Pour un trajet, vérifie aussi les perturbations. » Pour revenir au fonctionnement habituel, cliquez sur **Retirer la règle**, puis **Enregistrer**.
- Avec **Grok et Mistral**, la **Consigne pour les outils** contient des indications par défaut. Une règle personnalisée est partagée avec Localive.
- Avec **GPT-Live** et les serveurs Live à délégation, la **Consigne de conversation** guide la voix. La **Consigne de recherche et d’action** guide le second modèle, qui consulte les outils et renvoie le résultat à la voix.

Les deux modes gardent leurs propres textes. Lors de la mise à jour, Cornelius reprend vos anciennes consignes personnalisées dans la consigne pour les outils, dans l’ordre conversation puis actions. Si vous aviez écrit des instructions pour deux modèles, relisez ce champ pour retirer les éventuels doublons.

Pour les champs avec un texte par défaut, cliquez sur **Rétablir par défaut** puis **Enregistrer** pour retrouver le texte fourni par Cornelius et ses futures mises à jour. Le style, les repères personnels et les consignes de l’autre mode restent en place. **Annuler** abandonne les changements en attente.

L’aperçu montre ce que le miroir envoie pour le profil sélectionné, avec les consignes enregistrées et les outils autorisés. Cornelius garde le contrôle des autorisations et confirmations. [Localive](fournisseur-vocal.md#utiliser-localive) ajoute ses règles et le contexte du moment. La reconnaissance d’une personne et les résultats des outils peuvent ensuite modifier le contexte.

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
