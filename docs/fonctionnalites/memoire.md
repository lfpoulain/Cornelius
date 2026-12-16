# La mémoire

Cette page explique ce que Cornelius retient des conversations, à quel moment, et comment consulter, corriger ou effacer ces souvenirs. Elle s’adresse aux membres du foyer et à la personne qui règle le miroir.

## Ce qui est retenu, et quand

Cornelius peut retenir des faits qu’une personne déclare elle-même et qui serviront à une prochaine conversation. Par exemple, « Je préfère des réponses courtes » ou « Mon plat préféré, ce sont les lasagnes ».

Sur le miroir, trois conditions sont nécessaires pendant que la personne parle.

- elle est **seule** devant le miroir ;
- elle est **reconnue** par la caméra ;
- sa mémoire est **autorisée**.

À plusieurs, ou si la caméra ne sait pas qui parle, rien n’est retenu. Ce qui a été dit avant que la personne soit reconnue ne lui est jamais attribué après coup. Une personne choisie à la main dans l’administration ne reçoit pas les paroles d’une autre personne présente devant le miroir. La caméra ne distingue pas une voix hors champ : l’attribution reste une estimation prudente, fondée sur qui est devant le miroir.

Dire « Cornelius » suffit pour ouvrir une conversation à tout le monde si vous le choisissez. [Une voix mémorisée](reconnaissance-de-la-voix.md) peut personnaliser la réponse, mais il faut toujours un visage seul et reconnu pour la mémoire du miroir. Pour la reconnaissance par la caméra, voir [Ouverture et présence](ouverture-et-presence.md#reconnaître-la-personne-pendant-la-conversation). Un satellite utilise le profil qui lui est associé ou celui que [sa caméra reconnaît](satellites.md#reconnaissance-avec-la-caméra-du-satellite), avec l’autorisation de mémoire de la personne.

## Avec Localive

Cornelius demande à Localive de transcrire les demandes dès que la mémoire du profil est autorisée et que les conditions de présence sont réunies. Pour un satellite, c’est le profil associé qui compte. Aucun réglage supplémentaire de Parakeet n’est nécessaire avec l’installation standard de Localive.

Realtime1 répond directement à la voix. Parakeet travaille en parallèle. Si la personne n’est plus identifiée seule devant le miroir, Cornelius suspend la transcription. Une transcription indisponible ou encore en cours à la fermeture peut manquer à la mémoire. Le fournisseur d’extraction choisi ci-dessous reste responsable de la sélection des souvenirs.

Si vous interrompez Cornelius, une déclaration autonome comme « Je préfère le thé » peut être proposée à la mémoire après filtrage de l’écho par Localive. Les mêmes conditions d’identification et d’autorisation s’appliquent. Cornelius écarte les chevauchements non vérifiés, les confirmations brèves et le contexte de la réponse interrompue.

Le **diagnostic complet** peut aussi demander la transcription pendant un test, même si la mémoire est désactivée. Il ne donne aucun droit supplémentaire pour créer des souvenirs. Quand le diagnostic se termine, la transcription continue uniquement si la mémoire l’autorise.

## Comment les souvenirs sont choisis

Pendant la conversation, le texte de ce que dit la personne reste en mémoire vive sur l’ordinateur. Il n’est jamais écrit sur le disque.

Après la conversation, ce texte et les souvenirs actuels de la personne sont envoyés au fournisseur mémoire choisi, qui propose quoi retenir, corriger ou oublier. La dernière phrase de Cornelius avant chaque réponse l’accompagne, pour comprendre une réponse courte. Cornelius vérifie ensuite que chaque proposition s’appuie bien sur des phrases de cette personne, puis l’enregistre. Le texte de la conversation est alors effacé : seul reste, pour chaque souvenir, le nombre de phrases à son origine.

## Qui lit la conversation

Dans **Mémoire**, dépliez **Extraction des souvenirs**. Ce réglage s’applique au foyer et reste facultatif pour parler au miroir. L’autorisation se règle séparément pour chaque personne dans **Mémoire de …**.

- Choisissez OpenAI (installation neuve), Mistral ou votre serveur compatible OpenAI. Une mise à jour peut avoir conservé Mistral. Choisir Grok pour la conversation ne change pas cette destination.
- Avec OpenAI ou Mistral, renseignez la clé si elle manque. Si vous utilisez déjà ce fournisseur pour la conversation, sa clé sert aux deux usages. La remplacer ou l’effacer modifie aussi l’accès de la conversation.
- Pour votre serveur, renseignez son URL de base et sa clé `CUSTOM_OPENAI_API_KEY`. **Détecter les modèles** envoie cette clé à l’adresse affichée pour demander la liste. Vérifiez-la d’abord. Vous pouvez aussi saisir le nom du modèle à la main.
- La détection ne modifie aucun choix enregistré. Un changement d’adresse retire la liste qui ne lui correspond plus. Enregistrez la configuration pour l’appliquer. La clé, elle, est enregistrée séparément dès sa validation. La conversation et les images gardent leurs propres réglages.

Une proposition reçue est vérifiée avec le même schéma avant d’être appliquée, quel que soit le fournisseur.

Le champ **Secours mémoire** décide où va l’extraction quand le serveur personnalisé ne répond pas : « Aucun » (par défaut avec ce fournisseur), OpenAI ou Mistral. Avec « Aucun », rien n’est envoyé ailleurs et la conversation concernée ne produit tout simplement aucun souvenir. Un serveur de la maison attend 55 secondes avant de céder, comme avec OpenAI.

Comme avec les autres services, **Bloquer les services IA** arrête les extractions en cours et empêche les suivantes, y compris vers un serveur local.

Ne sont pas retenus : les suppositions, les secrets et mots de passe, les questions, les citations, les faits sur d’autres personnes. Les paroles de Cornelius, ce que voit la caméra et les résultats des modules ne deviennent jamais des souvenirs. Une extraction ne modifie aucun autre réglage.

Demander à voix haute d’ajouter, de corriger ou d’oublier quelque chose est seulement une proposition, traitée après la conversation. Cornelius ne confirme pas un changement avant qu’il soit appliqué. Pour un oubli immédiat, passez par l’administration.

Bloquer les services IA, ou arrêter Cornelius, annule les extractions en cours.

## Comment Cornelius s’en sert

Aucun souvenir n’est donné à Cornelius à l’ouverture de la conversation. Quand une question porte sur un souvenir, il les consulte, par mots-clés ou parmi les plus récents, dix au plus à la fois. Sur le miroir, seul le profil de la personne reconnue seule devant la caméra peut être consulté. Sur un satellite, c’est le profil associé ou reconnu par sa caméra.

## Le consentement à la création du profil

Dans le formulaire d’ajout de **Membres du foyer**, la case **Laisser Cornelius retenir des souvenirs pour cette personne** est cochée au départ. Le fournisseur de mémoire choisi extrait les souvenirs après la conversation. Décochez cette case pour créer le profil sans mémoire. Ce choix reste modifiable à tout moment dans la rubrique **Mémoire**.

## Gérer la mémoire

Dans **Membres du foyer**, choisissez **Mémoire** à côté du prénom. Vous pouvez aussi ouvrir la rubrique **Mémoire** et choisir la personne dans **Souvenirs de**. Si vous avez commencé à corriger un souvenir, Cornelius demande confirmation avant d’abandonner la correction pour changer de personne.

La carte **Mémoire de …** propose :

- **Autoriser la mémoire** : activé, Cornelius peut retenir des faits et s’en servir quand on le lui demande. Désactivé, il ne retient plus rien et ne consulte plus ces souvenirs ; ils restent visibles dans l’administration.
- **Actualiser les souvenirs** : recharge la liste et le résultat des dernières analyses.
- **Écrire un fait permanent** ouvre le champ des repères sur la fiche de la personne dans **Membres du foyer**.
- **Tout oublier** : efface tous les souvenirs de la personne, après confirmation. C’est définitif.

Sous la carte :

- **Rechercher un souvenir** filtre la liste par sujet ou par texte.
- Chaque souvenir indique son sujet, son texte et son origine (« Retenu de … phrases dites par … » ou « Corrigé dans l’administration »). Un souvenir temporaire porte sa date d’expiration.
- **Corriger** permet de modifier le **Sujet**, le **Souvenir** et la **Durée** (**Durable** ou **Temporaire**, avec une **Expiration**).
- **Oublier** efface ce souvenir, après confirmation. C’est définitif.

Le repli **Ce que Cornelius a retenu récemment** donne le résultat de l’analyse après chaque conversation : Analyse en cours, Conversation analysée, Proposition écartée, Analyse impossible ou Analyse annulée.

Corriger, oublier ou changer l’autorisation ferme la conversation en cours avec cette personne, pour qu’elle reparte avec la mémoire à jour. Si la mémoire a changé entre-temps (par une analyse qui vient de finir, par exemple), l’administration recharge la liste et demande de recommencer.

## Conservation et effacement

- Les souvenirs sont conservés sur l’ordinateur du miroir, dans la base de Cornelius. Une personne peut en avoir 256 au plus.
- Un souvenir temporaire disparaît à son expiration.
- **Oublier** et **Tout oublier** effacent aussi le souvenir des copies de sécurité de la base, celles que Cornelius crée avant une mise à jour de la base.
- Supprimer une personne dans **Membres du foyer** efface ses souvenirs avec le reste de son profil, copies de sécurité comprises.
- Désactiver la mémoire n’efface rien.

Voir aussi [Confidentialité](../reference/confidentialite.md).

## Souvenirs et repères

Dans **Membres du foyer**, dépliez **Style et repères** sur la fiche de la personne. Le tableau compare ces informations aux souvenirs issus des conversations.

| | Souvenirs | Repères |
| --- | --- | --- |
| Qui les écrit | Cornelius, après une conversation (vous pouvez les corriger) | Vous, dans l’administration |
| Quand Cornelius les utilise | Quand une question porte sur un souvenir | Dans toute conversation où la personne est reconnue |
| Exemple | « Préfère les réponses courtes » | « Mon bureau, c’est la pièce Pivoine » |

Pour un fait qui doit toujours être connu, préférez un repère : il ne dépend pas d’une analyse. Voir [La personnalité](personnalite.md).

## Voir aussi

- [La personnalité](personnalite.md)
- [Ouverture et présence](ouverture-et-presence.md)
- [L’administration](../utilisation/administration.md)
- [Confidentialité](../reference/confidentialite.md)
- [Architecture](../developpement/architecture.md)
