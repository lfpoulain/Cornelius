# Le fournisseur vocal

Pour une première conversation, ouvrez **Modèle de conversation → Voix de Cornelius**. Un seul service suffit. La détection du [mot d’appel](mot-d-appel.md) fonctionne sur l’ordinateur du miroir. Elle ne demande ni service vocal supplémentaire ni empreinte.

## Choisir le fournisseur

1. Terminez la conversation en cours. Choisissez **Distant** pour un service tiers ou **Local / personnalisé** pour votre serveur.
2. Dans **Fournisseur de la conversation**, choisissez le service à utiliser. Cornelius affiche uniquement les accès de ce service.
3. Pour un service distant, saisissez sa clé et cliquez sur **Enregistrer**. En cas de changement, validez avec **Utiliser** suivi du nom du service. Pour votre serveur, suivez les étapes [Localive](#utiliser-localive) ou [Serveur compatible Live](#si-vous-hébergez-un-serveur).
4. Sélectionnez la voix si le service le permet.

Pour remplacer ou effacer la clé d’un service distant, sélectionnez-le dans **Voix de Cornelius**. S’il s’agit d’un ancien fournisseur, vous pouvez modifier sa clé puis cliquer sur **Annuler** pour conserver le fournisseur actuel. La modification de la clé reste enregistrée et concerne aussi les autres fonctions qui utilisent [la même clé](../utilisation/administration.md#où-renseigner-une-clé-ou-un-jeton).

| Service | Clé à renseigner | Voix |
| --- | --- | --- |
| OpenAI · GPT Live (au départ) | Clé OpenAI | Brise, Sillage ou une autre voix de la liste |
| Mistral · Voxtral 3 | Clé Mistral avec accès à Voice Agents | Marie |
| xAI · Grok Voice | Clé xAI | Au choix dans **Voix de Grok** |
| Localive | Jeton Localive si le serveur le demande | Les deux voix choisies sur votre serveur |
| Serveur compatible Live | Clé dédiée au serveur | Voix demandée au serveur, selon son catalogue |

Les choix s’appliquent à la prochaine conversation. Cornelius ne change jamais de fournisseur vocal tout seul. **Bloquer les services IA** suspend la conversation, les annonces vocales, la détection des modèles de ces services et les extractions de souvenirs, y compris vers un serveur personnalisé.

Chez OpenAI, Cornelius demande désormais `gpt-live-1.1`. Vous gardez votre clé et votre choix de voix. Les autres adresses Live conservent le modèle qu’elles recevaient déjà. Si votre serveur relaie les appels vers OpenAI, vérifiez avec son administrateur qu’il accepte la nouvelle version [avant le 1er juin 2027](https://developers.openai.com/api/docs/deprecations).

## Utiliser Localive

Avec le moteur local, un seul modèle comprend la demande vocale et choisit les outils. Cornelius vérifie les autorisations, exécute les actions du miroir et renvoie le résultat à Localive, qui prépare la réponse et la fait prononcer par la voix choisie. Le modèle se règle dans **Cerveau** chez Localive. Il n’y a pas de second modèle de délégation à choisir dans Cornelius.

Le **Style du foyer** suffit pour choisir le ton et la longueur des réponses. Pour lire le texte envoyé à Localive et ajouter une règle facultative pour les outils, ouvrez [Personnaliser Cornelius → Ce que Cornelius reçoit](personnalite.md#ce-que-cornelius-reçoit). Cette règle s’applique aussi à Grok et à Mistral. Les modules gardent leurs propres connexions. Une recherche web ou la création d’une image peut donc utiliser un service externe même si la voix fonctionne en local.

1. Dans **Local / personnalisé**, choisissez **Localive**. L’adresse proposée est `http://127.0.0.1:8787/v1`. Si Localive se trouve sur un autre ordinateur, utilisez son adresse réseau, accessible depuis Cornelius et le navigateur du miroir. Le suffixe `/v1` est facultatif.
2. Si le serveur exige une authentification, ouvrez **Jeton Localive** et saisissez son jeton dédié. Sinon, laissez ce volet fermé. Vérifiez l’adresse avant de tester ou d’enregistrer, car ces deux opérations lui envoient le jeton saisi. En HTTP il circule en clair.
3. **Vérifier la connexion** lit les informations du serveur sans ouvrir de conversation. Choisissez une voix par son nom, par exemple Ninon ou Lucien. Si le serveur ne publie pas les noms, choisissez la voix féminine ou masculine. Les deux voix se règlent dans Localive.
4. Cliquez sur **Utiliser Localive**. Si le serveur refuse l’accès ou annonce que son moteur démarre, le fournisseur précédent garde son adresse et son jeton. Vous pourrez ensuite modifier l’adresse, la voix ou le jeton avec **Enregistrer**.

**Changer de serveur.** Saisissez d’abord la nouvelle adresse puis son jeton si nécessaire. Modifier l’adresse efface la saisie du jeton. Le nouveau serveur ne reçoit jamais celui du précédent. Vous pouvez vérifier la connexion puis annuler sans modifier la configuration enregistrée. Après validation, la nouvelle adresse et son accès remplacent les précédents. Si vous avez défini `LOCALIVE_API_KEY` dans le fichier `.env`, ce jeton reste réservé à l’adresse de Localive enregistrée à sa première lecture.

Dans **Modèle de conversation**, **Attendre la réponse avant de réécouter** règle la pause du miroir. Cornelius transmet ce choix à Localive au début de chaque conversation, sans modifier la configuration du serveur.

- **Une seule conversation**. La case de Cornelius décide. Décochez-la pour pouvoir interrompre la réponse, même si la pause est activée dans Localive.
- **Plusieurs conversations sur le même serveur**. Si la pause est activée dans **Localive → Conversation**, elle s’impose à tous. Sinon, chaque client conserve son choix. Dès qu’il reste une seule conversation, son réglage reprend la main. Un miroir au repos ne compte pas.

Micro ouvert, vous pouvez poser une nouvelle question pendant la lecture. Localive baisse le volume puis attend environ une demi-seconde de silence pour valider l’interruption. Si Parakeet est déjà actif et reconnaît à temps un « stop » isolé, la lecture s’arrête sans réponse supplémentaire.

Pendant la pause, Localive ignore les voix, même « stop », jusqu’à la fin de la lecture. Le miroir affiche « Écoute en pause » puis « À l’écoute » si Localive lui indique l’état du micro. Les anciennes versions de Cornelius ou de Localive conservent la priorité du serveur même avec une seule conversation. Mettez les deux applications à jour pour bénéficier du choix automatique.

Lorsque la recherche Web est autorisée, Localive peut vérifier une date de naissance ou de décès d’une personnalité publique dans les résultats. Si la date reste invérifiable, il peut le signaler. Une fois la réponse donnée, l’accusé de réception de la carte ne déclenche plus de deuxième réponse.

Les [annonces de Home Assistant](home-assistant.md) sont indisponibles avec ce choix. La version vérifiée de Localive fournit la conversation Live sans route de synthèse de texte seul. Cornelius ne transfère pas ces annonces à un autre service.

**Vous utilisiez déjà Localive via OpenAI → Serveur Live ?** L’ancienne adresse apparaît dans **Serveur compatible Live**. Pour récupérer les noms des voix et séparer les accès, choisissez **Localive** et renseignez son adresse et son jeton si nécessaire. Vérifiez la clé OpenAI avant de revenir au service distant.

## Si vous hébergez un serveur

1. Dans **Local / personnalisé**, choisissez **Serveur compatible Live**. Le serveur doit comprendre le protocole vocal GPT Live. Une API de texte seule ne suffit pas.
2. Dans **Serveur Live**, indiquez son adresse complète avec `/v1`. Vérifiez l’adresse, car ce serveur reçoit le son, les demandes et la clé de conversation. En HTTP, la clé circule en clair.
3. Saisissez une **Clé du serveur Live** dédiée à cette adresse. Si le serveur accepte les connexions sans authentification, saisissez une valeur fictive d’au moins huit caractères. Cliquez sur **Utiliser ce serveur**, ou sur **Enregistrer** pour modifier un serveur actif. Changer d’adresse demande une nouvelle clé.
4. Vérifiez la voix. **Réglages avancés** permet de choisir le modèle chargé des recherches et des actions. Le serveur reçoit aussi les demandes de synthèse des annonces.

Pour revenir au service officiel, choisissez **Distant → OpenAI · GPT Live** et vérifiez sa clé avant de cliquer sur **Utiliser OpenAI**. Cette sélection prime sur l’adresse du fichier `.env`. Cornelius garde l’adresse du serveur personnel pour un retour ultérieur.

**Installations existantes.** Si vous aviez enregistré à la fois l’adresse du serveur et la clé OpenAI dans l’administration, un avertissement signale l’accès partagé conservé après la mise à jour. Enregistrez une clé dédiée dans **Clé du serveur Live** avant de modifier la clé OpenAI. Une nouvelle clé OpenAI ne sera jamais transmise automatiquement à l’ancienne adresse. Si vous utilisez `.env`, renseignez `CORNELIUS_LIVE_BASE_URL` et `CORNELIUS_LIVE_API_KEY` ensemble. La clé `OPENAI_API_KEY` du fichier reste réservée à OpenAI. Voir [Configuration](../reference/configuration.md).

**Pour extraire des souvenirs**, ouvrez **Mémoire → Extraction des souvenirs** et choisissez le serveur personnalisé. Il utilise sa propre adresse, son modèle et la clé `CUSTOM_OPENAI_API_KEY`. Vérifiez aussi les réglages des images si vous souhaitez tout traiter en local. Voir [La mémoire](memoire.md#qui-lit-la-conversation).

## Ce que change Mistral

- **Voix et écoute.** Voxtral transcrit et parle en français, avec la voix Marie. Le choix de la voix GPT-Live ne s’applique pas.
- **Réponses et outils.** Mistral Small répond et appelle les mêmes outils que GPT-Live : modules, commandes, Home Assistant, agents Hermes, cartes, mémoire, e-mail. Ces outils restent exécutés par Cornelius, avec les mêmes autorisations et confirmations.
- **Mémoire.** Changer de voix laisse intact le choix dans **Mémoire → Extraction des souvenirs**. Une installation mise à jour peut avoir conservé Mistral. Voir [La mémoire](memoire.md).
- **Images.** La génération d’images « Avec OpenAI » garde la clé OpenAI.
- **Recherche web.** Elle est faite par Mistral. Les sources s’affichent sur la carte quand Mistral les renvoie ; aucun lien n’est déduit du texte de sa réponse.
- **Délégation.** La délégation des recherches et actions, dans **Réglages avancés**, ne concerne que le choix Live.
- **Son.** Le navigateur envoie le son du micro au serveur Cornelius, par une connexion liée à la conversation, et le serveur le transmet à Mistral. La clé ne quitte jamais le serveur. Les satellites audio gardent leur fonctionnement.

## Coût et durée des conversations

Vérifiez la [tarification de votre compte Mistral](https://docs.mistral.ai/inference/pricing#voice-agents). Pour limiter la durée d’une conversation oubliée, Cornelius applique les règles suivantes.

- la conversation se ferme après 20 secondes sans parole, réponse ni outil, dans tous les modes d’ouverture ;
- elle dure 15 minutes au plus ;
- si une trame audio se perd, la conversation continue. Après trois échecs d’envoi consécutifs, Cornelius ferme la session. Vérifiez la connexion avant de recommencer.
- à la fermeture, Cornelius demande la suppression de la session chez Mistral, y compris pour une ouverture interrompue.

La carte **Modèle de conversation → Temps de conversation** compte les minutes passées avec Mistral et, si vous saisissez son prix par minute, en estime le coût. Les estimations excluent les outils, les recherches et les services OpenAI. Fixez vos limites sur le compte du fournisseur.

## Limites de Mistral

- **L’écho.** Le son de Mistral est joué hors de l’annulation d’écho du navigateur. Avec un haut-parleur, Cornelius peut entendre sa propre voix et s’interrompre seul. Un casque, ou un micro de conférence avec annulation d’écho intégrée, évite ce problème.
- **L’interruption.** Elle attend la transcription de ce que vous dites, donc arrive plus tard qu’avec GPT-Live.
- **Micro gardé prêt.** Dire « Cornelius, allume la lumière » d’une traite ne fonctionne qu’avec GPT-Live.
- **Accueil.** Le salut d’ouverture suit le réglage (phrase imposée, phrase libre, ou silence). Une personne reconnue après l’ouverture est appelée par son prénom au tour suivant, sans nouveau salut.
- **Interventions spontanées.** Une information ajoutée pendant la conversation, comme la fin d’une tâche Hermes, est prise en compte au tour suivant. Elle ne déclenche pas forcément une prise de parole.
- **Certificats.** Sous Linux, le paquet `ca-certificates` doit être installé : la connexion audio à Mistral en a besoin.

## Ce que change xAI (Grok Voice)

Grok Voice suit le même chemin que Mistral : le son passe par le serveur Cornelius, qui ouvre la session chez xAI (`wss://api.x.ai/v1/realtime`, modèle `grok-voice-3.0`). La clé ne quitte jamais le serveur.

- **Voix.** La liste **Voix de Grok**, sous le choix du fournisseur, propose Eve, Ara, Sal, Rex et Leo. Elle s’applique à la conversation suivante. Le choix de la voix GPT-Live ne s’applique pas.
- **Réponses et outils.** Grok répond et appelle les mêmes outils que GPT-Live, exécutés par Cornelius avec les mêmes autorisations et confirmations. La délégation de Live est masquée.
- **Recherche web.** Elle est faite par xAI, si elle est autorisée.
- **Son.** PCM 16 kHz dans les deux sens, sans rééchantillonnage. xAI envoie la voix d’une réponse plus vite qu’elle ne se joue : le serveur la transmet au navigateur au rythme de la lecture, et l’abandonne si vous reprenez la parole. Après une commande, Cornelius attend la fin estimée de la phrase en cours avant de demander la suite.
- **Détection de la parole.** Faite par xAI, avec un seuil de 0,6 (0,85 par défaut chez xAI, trop strict pour un micro à distance).
- **Coût et durée.** Le modèle demandé est `grok-voice-3.0`. La limite est de 20 secondes sans activité et de 15 minutes au total. Dans **Temps de conversation**, indiquez votre [tarif xAI](https://docs.x.ai/developers/pricing) pour estimer les minutes. Vérifiez séparément le coût des outils et de la recherche web.
- **Données.** xAI ne permet pas de supprimer une session : à la fermeture, la connexion est simplement coupée. Ce que xAI conserve est décrit dans [Confidentialité](../reference/confidentialite.md).
- **Limites.** Comme avec Mistral : l’écho avec un haut-parleur, le micro gardé prêt (GPT-Live seulement), les informations ajoutées en cours de conversation prises en compte au tour suivant. La mémoire et les images gardent leur propre fournisseur. Une annonce demandée depuis Home Assistant peut utiliser xAI hors conversation.

## Vérifier avec un vrai compte

Les tests automatiques simulent les fournisseurs. Ils ne prouvent ni l’accès de votre compte, ni le comportement de votre micro. Après avoir ajouté la clé :

1. Choisissez le fournisseur à vérifier, ouvrez le miroir et activez la voix.
2. Attendez que la conversation soit ouverte, puis demandez « Quelle heure est-il ? ». Vérifiez la réponse parlée et la carte du module.
3. Posez une autre question, puis coupez la réponse à voix haute.
4. Essayez une lecture Home Assistant et une demande Hermes autorisées.
5. Fermez la conversation, vérifiez le retour en veille, puis vérifiez le fournisseur sélectionné après rechargement.

## Voir aussi

- [Confidentialité](../reference/confidentialite.md) : ce qui part chez chaque fournisseur.
- [Modèle de conversation dans l’administration](../utilisation/administration.md#modèle-de-conversation).
- [Configuration](../reference/configuration.md) : `OPENAI_API_KEY`, `MISTRAL_API_KEY` et `XAI_API_KEY`.
