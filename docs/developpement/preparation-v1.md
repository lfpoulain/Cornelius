# Préparation de la V1

**Avis au 15 décembre 2026.** Garder la version en bêta jusqu’à la recette sur le miroir et à un essai de mise à jour réversible. Les scénarios automatisés couvrent les décisions du logiciel. Ils ne mesurent ni la qualité du son dans une pièce, ni la fiabilité du matériel, ni les droits réels d’un compte fournisseur.

## Quelle expérience préserver ?

Au premier dépôt `a7a6cb7`, le [README](../../README.md) présentait un miroir familial qui reconnaît, écoute et répond en français. Le premier essai doit rester possible sans créer de personne, renseigner un serveur de texte ou choisir un modèle de vision. Le foyer choisit qui répond, puis comment appeler Cornelius. Le miroir explique quand il écoute et pourquoi il ne peut pas répondre.

Le point de comparaison est la branche `beta` à `71f600c`, avant les corrections de cette revue. Elle compte 220 commits. Le diff depuis le premier dépôt touche 424 fichiers, avec 54 957 lignes ajoutées et 3 297 retirées. Depuis `v0.5.0` seul, 36 commits touchent 103 fichiers, avec 6 810 ajouts et 420 retraits. Ces chiffres incluent les tests et la documentation. Pour reproduire la comparaison, utiliser `git diff --shortstat a7a6cb7 71f600c` et `git diff --shortstat v0.5.0 71f600c`.

La revue croise l’historique, les parcours utilisateur, les services, les tests et les guides. Les changements les plus risqués sont ceux qui modifient une même décision à plusieurs endroits. La portée détaillée des versions reste dans le [journal des modifications](../../CHANGELOG.md).

| Période | Ce qui apporte de la valeur au foyer | Conflit à prévenir |
| --- | --- | --- |
| Dépôt initial puis 0.2 | Reconnaissance, modules, satellites et personnalisation | Une pièce, un profil ou un micro supplémentaire ne doit jamais prendre la place de celui du miroir pendant l’apprentissage. |
| 0.3 | Alarmes, rappels, commandes Home Assistant et serveur Live compatible | Une panne ou un blocage de l’IA ne doit pas rendre muette une alarme locale. Un serveur personnalisé devient destinataire de données et de clés. |
| 0.4 et 0.4.1 | Catalogue, mise à jour depuis l’administration, mémoire sur serveur personnel, Mistral et lecteur audio | Une opération de découverte ne doit pas changer la configuration. Un redémarrage ne doit pas masquer un échec. La lecture audio doit survivre aux changements de rubrique. |
| 0.5 | Grok, voix françaises, miroir portable, flux HLS et fermeture à la voix | Un fournisseur supplémentaire ne doit pas imposer ses réglages ou sa clé aux autres fonctionnalités. Un ancien onglet doit libérer le micro et le son. |
| Bêta après 0.5 | Installation Windows, diagnostic du mot, empreinte vocale, annonces, caméra à la demande et rechargement du miroir | La parole, le mot d’appel, l’identité et les droits sur les données sont quatre décisions différentes. Une annonce, une inscription ou un réveil ne doit pas être coupé par le rechargement. |

## Décisions pour le parcours courant

1. **Une conversation sans profil.** Garder *Le regard* pour tous au premier lancement. Pour un foyer qui préfère dire « Cornelius », installer le mot d’appel puis le choisir dans *Quand il écoute*. Les scripts lancent le service local de perception, y compris si la caméra dort. [Premier démarrage](../installation/premier-demarrage.md).
2. **Un fournisseur pour répondre.** Dans *Modèle de conversation*, choisir d’abord le fournisseur. Seuls sa voix et l’accès dont il a besoin sont demandés. Localive peut fonctionner sans jeton si le serveur le permet. Une clé enregistrée reste enregistrée. Préparer un autre fournisseur ne remplace le précédent qu’après validation. Le serveur Live et la délégation restent accessibles aux installations qui en ont besoin. [Fournisseur vocal](../fonctionnalites/fournisseur-vocal.md).
3. **Les options se règlent au moment du besoin.** L’empreinte vocale est facultative. L’extraction des souvenirs a son propre destinataire et son propre secours éventuel. Les droits restent réglés par personne. La génération d’images se règle dans son module. Aucun changement de fournisseur vocal ne reconfigure ces services.
4. **Compatibilité avec les foyers déjà équipés.** Conserver les modes et réglages persistés, les URL de l’administration, les points d’entrée de scripts, la priorité des clés et les choix de modèles existants. L’index [Quelle commande lancer ?](../../scripts/README.md) classe les scripts par besoin sans déplacer les commandes utilisées par les services ou les installations existantes.

### Ce que voit et entend le miroir

| Besoin | Installation | Contrôle à effectuer |
| --- | --- | --- |
| Parler au regard ou à la présence | Base et caméra | Un visiteur peut parler avec *Tout le monde*. Une personne inconnue ne passe pas si l’accès est réservé au foyer. |
| Dire « Cornelius » sans identification | `-Wake` ou `--wake` | Le mot seul suffit pour tous. L’étape du visage reste facultative. Aucun enregistrement de voix à réaliser. |
| Savoir qui parle | `-Voice` ou `--voice` inclut le mot | Seul le micro actif du miroir sert à mémoriser une voix. En cas de déconnexion, interrompre l’apprentissage. |
| Réserver l’ouverture au foyer avec caméra éteinte en veille | Mot d’appel, caméra au réveil, visage ou voix mémorisés | Si la voix manque, laisser six secondes au visage. Sans identification, revenir en veille. Le bouton Démarrer et Home Assistant ne doivent pas ouvrir de conversation anonyme dans ce mode. |
| Exiger le visage après la voix | *La voix ouvre, la caméra confirme* | Avant confirmation, prénom et style possibles, données du foyer seulement. Vérifier ce cas même avec la vision locale désactivée. |

Le mode **voix seule** reste disponible pour compatibilité. Une voix imitée ou enregistrée peut donner accès aux sources personnelles dans ce mode. Pour les foyers qui partagent un espace ou des commandes sensibles, privilégier la confirmation par caméra. Sur le miroir, la mémoire exige en plus un visage seul, reconnu et récent, et l’autorisation du profil. Un satellite rattaché à un profil utilise l’identité de sa pièce. [Confidentialité](../reference/confidentialite.md).

## Défauts à ne pas réintroduire

La [vérification de GPT-Live, Grok et Mistral](fournisseurs-vocaux.md) détaille les modèles retenus, les recommandations officielles et les essais à refaire sur compte réel.

| Risque observé | Comportement attendu après correction | Où le vérifier |
| --- | --- | --- |
| Un changement de modèle touche aussi les serveurs compatibles. Une actualisation des outils d’un satellite y propose soudain un écran. | Réserver le modèle 1.1 à l’adresse officielle, conserver le volume du satellite et refuser les commandes réservées au miroir. | `tests/live-gateway.test.ts`, `tests/live.test.ts`, `tests/satellite-conversation.test.ts` |
| Un résultat coupe la réponse de Grok ou une trame perdue interrompt la conversation chez Mistral. | Attendre la fin estimée de la lecture, écarter le son interrompu, tolérer un envoi isolé en échec et fermer toute session créée après un arrêt. | `tests/voice-grok.test.ts`, `tests/voice-mistral.test.ts` |
| Un nouveau service ajoute des champs pour tout le monde. Une recherche peut faire ressortir la source d’une autre personne. | Une seule clé à ajouter à la fois. Les filtres conservent les brouillons et respectent le propriétaire. Un changement de nom ou d’affichage conserve le relevé. | `tests/e2e/secrets.spec.ts`, `tests/e2e/module-filters.spec.ts`, `tests/e2e/module-form.spec.ts` |
| Un dépôt peut signaler une installation refusée comme prête au prochain démarrage. | Les refus restent expliqués et le catalogue distingue le dépôt actuellement chargé de celui choisi pour le prochain démarrage. | `tests/module-store.test.ts`, `tests/e2e/catalogue.spec.ts` |
| Le guide demande OpenAI même avec une autre clé. L’état « prêt » diverge du vrai démarrage. | Les conditions suivent le fournisseur choisi et le mode d’ouverture. Un défaut de détection est distinct d’un service local arrêté. | `shared/readiness.ts`, `tests/readiness.test.ts`, `tests/e2e/getting-started.spec.ts` |
| Changer d’URL ou détecter des modèles modifie la mémoire, conserve une liste périmée ou contacte encore un serveur bloqué. | La détection utilise l’adresse affichée et sa clé, sans valider le formulaire. L’ancien résultat ne change pas la nouvelle adresse. Le blocage interrompt les demandes et refuse les suivantes. | `server/provider-models.ts`, `tests/secrets.test.ts`, `tests/live-endpoint.test.ts`, `tests/e2e/secrets.spec.ts` |
| Le nom affiché est pris pour une autorisation, y compris lors d’une identification tardive ou d’une image de groupe. | Distinguer profil d’accueil, profil autorisé et observation nécessaire à la mémoire. Refuser la modification de la confirmation pendant une conversation. En mode vie privée, un groupe ne confirme aucune voix. | `server/controller.ts`, `tests/controller.test.ts`, `tests/live.test.ts`, `tests/memory.test.ts`, `tests/e2e/ambient.spec.ts` |
| Une annonce arrive après le départ du miroir, une alarme disparaît ou deux onglets jouent le même son. | Revérifier les conditions après la synthèse, préserver l’alarme locale, rendre le micro au nouvel onglet et attendre la fin d’une activité pour recharger. | `tests/announce.test.ts`, `tests/e2e/mirror.spec.ts`, `tests/web-build.test.ts` |
| L’état local de la machine change les résultats. Les cartes d’installation et leurs tests ne décrivent plus la même étape. | Simuler les modèles absents et présents. Avant installation, afficher le prérequis. Après installation, rendre les commandes accessibles. | `tests/python/test_recognition.py`, `tests/e2e/vision.spec.ts`, `tests/e2e/image-generation.spec.ts` |
| Port occupé, processus étranger, tag de préversion, échec de mise à jour ou chemins différents entre poste et service. | Vérifier le service attendu avant de le déclarer prêt, préserver les autres processus, filtrer les versions stables, faire remonter les erreurs et éviter deux installations en parallèle. | `tests/scripts.test.ts`, `tests/scripts-linux.sh`, `tests/module-store.test.ts`, `tests/e2e/diagnostic.spec.ts` |

## Où intervenir dans le code ?

La sélection du fournisseur et la création des sessions passent par `server/voice/selection.ts`. Les routes d’administration sont dans `server/voice/admin.ts`. La découverte de Localive est isolée dans `server/localive.ts`. Une vérification tardive ne doit pas activer un serveur après un changement d’adresse ou de fournisseur. Les choix communs au serveur et au navigateur se trouvent dans `shared/voice-provider.ts` et les règles de saisie des clés dans `shared/secrets.ts`.

Côté administration, `VoiceFields.tsx` regroupe les champs réutilisés, `LocaliveSettings.tsx` porte la vérification du serveur et `ModuleToolbar.tsx` la recherche et les filtres. Les éditeurs conservent leurs brouillons pendant le filtrage. Les prochains découpages utiles concernent l’exécution des outils dans `server/live/transport.ts` et les éditeurs spécialisés dans `AddonForm.tsx`. Pour préserver les installations actives, les extraire séparément, avec des tests sur les droits du miroir et des satellites, puis sur l’enregistrement de chaque formulaire.

Le nettoyage est partiel. Trois fichiers du serveur dépassent encore 2 300 lignes. Pour éviter de mêler plusieurs risques dans une même version, procéder dans cet ordre après la recette.

| Fichier | Prochaine extraction | Comportement à préserver |
| --- | --- | --- |
| `server/app.ts` | Déplacer les groupes de routes administratives restants, comme pour les fournisseurs vocaux | Autorisations, masquage des secrets et diffusion de l’état |
| `server/live/transport.ts` | Séparer l’exécution des outils du cycle de vie de la connexion | Pas de double commande, respect des droits par profil et par satellite |
| `server/controller.ts` | Isoler les règles de fin de conversation et leurs délais | Un changement de profil, une reprise ou un refus n’ouvre jamais la mauvaise conversation |

## Vérifications de cette revue

Sur le poste Windows de développement, 1 050 tests Node ont réussi sur 1 051. Le test spécifique à Linux a été joué séparément avec Git Bash et des services simulés, sans la vérification native de `/proc`. Les 152 tests Python et les 155 parcours Chromium de la suite complète ont réussi. Les parcours audio ont aussi été rejoués de façon ciblée, ainsi qu’un cas supplémentaire sur la suppression du jeton Localive. La compilation, les types, Prettier, ShellCheck et les liens locaux des guides ont été contrôlés.

Les tests utilisent des comptes fictifs, des périphériques simulés et des données temporaires. Le chargement séparé des éditeurs de modules ramène le fichier JavaScript principal d’administration d’environ 588 à 473 Ko après minification sur ce poste. Ce chiffre mesure le fichier, pas le temps nécessaire au miroir pour répondre.

## Recette avant publication

Exécuter les [tests automatisés et la recette guidée](tests-et-recette.md) sur le commit candidat. Consigner le commit, le matériel, le système, le mode d’ouverture, le fournisseur et le résultat. Écarter les clés et identités réelles de tout rapport partagé.

| Priorité | Essai sur installation isolée | Quand suspendre la publication |
| --- | --- | --- |
| 1. Confidentialité | Deux profils et un visiteur. Essayer avec une personne seule, en groupe, voix imitée, visage absent, différent puis confirmé. Tester une coupure caméra et l’arrivée d’un second visage. Avec un satellite connecté, interrompre l’enregistrement au miroir. | Une donnée personnelle, un rappel ou un souvenir rejoint la mauvaise personne, ou le miroir enregistre le mauvais micro. |
| 1. Installation et retour arrière | Windows et Linux neufs, avec et sans mot d’appel. Refaire depuis une copie de 0.5.0 puis d’une bêta, avec espace dans le chemin, port occupé, panne de téléchargement et redémarrage. Vérifier serveur et perception sous systemd. Essayer la restauration hors production. | Effacement, réinitialisation d’un choix, perte d’une clé ou de l’accès administrateur, succès annoncé à tort, restauration non démontrée. |
| 1. Conversation et son | Un vrai compte pour chaque fournisseur annoncé, un serveur Live compatible et un serveur mémoire distinct. Essayer interruption, blocage pendant une requête, reprise, lecture, alarme, annonce et passage d’un écran à l’autre. | Envoi au mauvais service, accès maintenu malgré le blocage, son manquant ou doublé, conversation impossible à fermer. |
| 2. Matériel et intégrations | Miroir derrière son verre, bruit ambiant, lumière variable, micro de conférence, caméra lente, reconnexion réseau. Puis Raspberry Pi, Home Assistant, satellites, navigateur mobile, GPU et modules actifs selon le matériel pris en charge. | Écart aux critères publiés ou parcours présenté comme pris en charge mais non reproductible. |

Les [cinq seuils du projet](feuille-de-route.md) restent à mesurer sur le matériel cible. Compréhension d’au moins **49 demandes sur 50**, première information en moins de **2 secondes dans 95 %** des cas, interruption en moins de **500 ms sur 19 essais sur 20**, au moins **19 engagements sur 20** et au plus **1 ouverture injustifiée sur 50**, affichage à **30 images par seconde** sous charge.

### Garder une bêta utilisable pendant la recette

- Identifier le commit testé et conserver une copie vérifiée des données, des réglages et de la version qui démarrait avant l’essai. Tester la restauration sur une copie. Le retour à une version antérieure du code ne restaure ni les paquets Python ni les données. Voir [Sauvegarde et restauration](feuille-de-route.md#sauvegarde-et-restauration) et [Les données enregistrées](../reference/confidentialite.md#les-données-enregistrées).
- Pour chaque modification du démarrage, des droits ou des fournisseurs, ajouter le cas de panne à côté du cas nominal. Vérifier à la fois la valeur affichée, la valeur persistée après rechargement et la destination réellement contactée.
- Rejouer les parcours touchés après chaque fusion. Avant un tag, relancer la suite complète sur le même état que la recette matérielle. Reporter les nouvelles options qui ne réparent aucun de ces parcours.
- Les éditeurs de modules se chargent à l’ouverture de la rubrique. Poursuivre la simplification des autres écrans et le partage des types entre serveur et interface par petites étapes. Le découpage physique du dossier de scripts peut attendre tant que des installations dépendent des chemins actuels.
