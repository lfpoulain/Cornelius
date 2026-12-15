# Le fournisseur vocal

Pour une première conversation, choisissez un seul service dans **Voix et modèles → Voix de Cornelius**. La détection du [mot d’appel](mot-d-appel.md) fonctionne sur l’ordinateur du miroir. Elle ne demande ni service vocal supplémentaire ni empreinte.

## Choisir le fournisseur

1. Terminez la conversation en cours. Dans **Fournisseur de la conversation**, choisissez le service à utiliser.
2. Avec **Localive**, suivez [les étapes ci-dessous](#utiliser-localive). Pour les autres services, si la clé manque, saisissez-la dans la même carte et cliquez sur **Enregistrer**. Une clé enregistrée reste disponible même si vous annulez le changement de fournisseur. Pour la remplacer ou l’effacer, ouvrez **Clés et accès → Clés et jetons**.
3. En cas de changement, cliquez sur **Utiliser** suivi du nom du service. Le choix précédent reste actif jusqu’à cette validation. Sélectionnez ensuite la voix si le service le permet.

| Service | Clé à renseigner | Voix |
| --- | --- | --- |
| OpenAI · GPT Live (au départ) | Clé OpenAI | Brise, Sillage ou une autre voix de la liste |
| Mistral · Voxtral 3 | Clé Mistral avec accès à Voice Agents | Marie |
| xAI · Grok Voice | Clé xAI | Au choix dans **Voix de Grok** |
| Localive | Jeton Localive si le serveur le demande | Les deux voix choisies sur votre serveur |

Les choix s’appliquent à la prochaine conversation. Cornelius ne change jamais de fournisseur vocal tout seul. **Bloquer les services IA** suspend la conversation, les annonces vocales, la détection des modèles de ces services et les extractions de souvenirs, y compris vers un serveur personnalisé.

Chez OpenAI, Cornelius demande désormais `gpt-live-1.1`. Vous gardez votre clé et votre choix de voix. Les autres adresses Live conservent le modèle qu’elles recevaient déjà. Si votre serveur relaie les appels vers OpenAI, vérifiez avec son administrateur qu’il accepte la nouvelle version [avant le 1er juin 2027](https://developers.openai.com/api/docs/deprecations).

## Utiliser Localive

1. Dans **Fournisseur de la conversation**, choisissez directement **Localive**. L’adresse proposée est `http://127.0.0.1:8787/v1`. Si Localive se trouve sur un autre ordinateur, utilisez son adresse réseau, accessible depuis Cornelius et le navigateur du miroir. Le suffixe `/v1` est facultatif.
2. Si le serveur exige une authentification, ouvrez **Jeton Localive** et enregistrez son jeton dédié. Sinon, laissez ce volet fermé. Cornelius utilise uniquement `LOCALIVE_API_KEY` pour ce choix. Vérifiez l’adresse avant de tester ou d’enregistrer, car ces deux opérations lui envoient le jeton configuré. En HTTP il circule en clair.
3. **Vérifier la connexion** lit les informations du serveur sans ouvrir de conversation. Choisissez une voix par son nom, par exemple Ninon ou Lucien. Si le serveur ne publie pas les noms, choisissez la voix féminine ou masculine. Les deux voix se règlent dans Localive.
4. Cliquez sur **Utiliser Localive**. Si le serveur refuse l’accès ou annonce que son moteur démarre, le fournisseur précédent reste actif. Vous pourrez ensuite modifier l’adresse ou la voix avec **Enregistrer**.

**Attendre la réponse avant de réécouter** évite qu’une conversation voisine remplace votre question pendant la recherche. Dès que la réponse commence, vous pouvez l’interrompre. Cette option ne filtre pas les personnes par leur voix.

Les [annonces de Home Assistant](home-assistant.md) sont indisponibles avec ce choix. La version vérifiée de Localive fournit la conversation Live sans route de synthèse de texte seul. Cornelius ne transfère pas ces annonces à un autre service.

**Vous utilisiez déjà Localive via OpenAI → Serveur Live ?** L’ancienne adresse et sa clé restent en place. Pour séparer les accès, choisissez **Localive** et renseignez son adresse et son jeton si nécessaire. Avant de revenir à OpenAI, contrôlez **Serveur Live** et la destination de sa clé. Les réglages de mémoire et d’images sont indépendants.

## Si vous hébergez un serveur

- **Pour parler**, ouvrez le choix Live puis **Serveur Live**. Ce réglage avancé concerne les autres serveurs compatibles avec le protocole Live. Il s’applique aussi à la délégation et à la synthèse des annonces avec ce fournisseur. **Réglages avancés** permet de choisir comment déléguer les recherches et les actions. Les anciennes connexions Localive conservent le choix par genre.
- **Pour extraire des souvenirs**, ouvrez **Extraction des souvenirs** et choisissez le serveur personnalisé. Il utilise sa propre adresse, son modèle et la clé `CUSTOM_OPENAI_API_KEY`. Un serveur de texte compatible OpenAI ne suffit pas pour la voix. Voir [La mémoire](memoire.md#qui-lit-la-conversation).

**Vérifiez l’adresse avant d’enregistrer.** Dans le réglage **Serveur Live** d’OpenAI, l’adresse choisie reçoit le son et la valeur de `OPENAI_API_KEY`. Utilisez une clé destinée à ce serveur ou une valeur factice d’au moins huit caractères s’il n’en exige aucune. Les fonctions mémoire et images réglées sur OpenAI continuent de contacter OpenAI avec cette même clé. Pour une installation locale, vérifiez ces choix séparément.

L’adresse enregistrée dans l’administration passe avant `CORNELIUS_LIVE_BASE_URL` du fichier `.env`. Vider le champ rétablit celle du fichier ou, à défaut, OpenAI. Pour utiliser OpenAI malgré une adresse dans le fichier, enregistrez `https://api.openai.com/v1`. Voir [Configuration](../reference/configuration.md).

## Ce que change Mistral

- **Voix et écoute.** Voxtral transcrit et parle en français, avec la voix Marie. Le choix de la voix GPT-Live ne s’applique pas.
- **Réponses et outils.** Mistral Small répond et appelle les mêmes outils que GPT-Live : modules, commandes, Home Assistant, agents Hermes, cartes, mémoire, e-mail. Ces outils restent exécutés par Cornelius, avec les mêmes autorisations et confirmations.
- **Mémoire.** Changer de voix laisse intact le choix dans **Voix et modèles → Extraction des souvenirs**. Une installation mise à jour peut avoir conservé Mistral. Voir [La mémoire](memoire.md).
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

La carte **Voix et modèles → Temps de conversation** compte les minutes passées avec Mistral et, si vous saisissez son prix par minute, en estime le coût. Les estimations excluent les outils, les recherches et les services OpenAI. Fixez vos limites sur le compte du fournisseur.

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
- [L’administration](../utilisation/administration.md) : les cartes **Clés et jetons** et **Voix de Cornelius**.
- [Configuration](../reference/configuration.md) : `OPENAI_API_KEY`, `MISTRAL_API_KEY` et `XAI_API_KEY`.
