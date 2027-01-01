# Vérification des fournisseurs vocaux

Revue du **15 décembre 2026** sur la branche `beta`. Les documents des fournisseurs ont été comparés aux paramètres envoyés, à la gestion des outils et à la fermeture des sessions. Les tests utilisent des serveurs locaux ou des doubles. Les droits du compte, les délais réels et l’écho dans la pièce restent à mesurer.

Pour configurer le miroir, suivre [Choisir le fournisseur](../fonctionnalites/fournisseur-vocal.md#choisir-le-fournisseur). Une clé du service choisi suffit pour essayer une conversation. Localive peut aussi fonctionner sans jeton. Les réglages de mémoire et de génération d’images sont indépendants.

## OpenAI · GPT-Live

- **Modèle.** OpenAI [a déprécié `gpt-live-1` le 1er décembre 2026 et annonce son arrêt le 1er juin 2027](https://developers.openai.com/api/docs/deprecations). Le miroir, les satellites, le préchauffage et la sonde demandent [`gpt-live-1.1`](https://developers.openai.com/api/docs/models/gpt-live-1.1) à l’adresse officielle. Les autres adresses, y compris Localive et les relais vers OpenAI, conservent `gpt-live-1` pour respecter leur contrat actuel. Vérifier la correspondance des modèles sur tout relais avant l’arrêt.
- **Transport.** Le navigateur utilise [WebRTC](https://developers.openai.com/api/docs/guides/voice-webrtc). Le serveur garde la clé et exécute les outils via le [canal de contrôle](https://developers.openai.com/api/docs/guides/voice-server-controls). Les satellites utilisent [WebSocket](https://developers.openai.com/api/docs/guides/voice-websockets) et du PCM mono 16 kHz. La session demande `store: false`. Cela ne définit pas la politique de rétention de tous les services.
- **Prise de parole.** Les [consignes GPT-Live](https://developers.openai.com/api/docs/guides/live-prompting) distinguent écoute, interruption et délégation. Cornelius peut annoncer une recherche brièvement puis attendre le résultat. Les outils du miroir restent exclus sur un satellite, même lors d’une actualisation des droits.
- **Délégation.** Avec [Responses](https://developers.openai.com/api/docs/guides/live-delegation?delegation-mode=responses), un appel marqué incomplet ne doit pas lancer de commande. Une réponse échouée ou incomplète ne demande pas de suite. La validation peut arriver après l’ouverture. En cas de `responses_validation_failed`, OpenAI laisse la session ouverte avec les réglages envoyés. Cornelius la ferme pour éviter de poursuivre avec des outils incertains après un changement de profil. Vérifier le modèle, le niveau de service et les accès du projet avant de réessayer.

**À vérifier sur un compte.** Essayer le mode Normal puis Rapide avec accès à `priority`. Vérifier séparément Ultra rapide avec Astra. La [prise en charge dans Responses](https://developers.openai.com/api/docs/guides/ultrafast-mode) ne suffit pas à valider ce choix dans une délégation Live. GPT-6 Astra dans ce mode exclut la résidence des données en Europe. Le [tarif GPT-Live](https://developers.openai.com/api/docs/pricing) dépend du temps en activité et en attente, auquel s’ajoutent les recherches et actions. Fermer aussi en cours de connexion et vérifier la fin côté fournisseur. La voie normale attend `session.closed`. La [référence de hangup](https://developers.openai.com/api/reference/resources/live/subresources/sessions/methods/hangup) concerne SIP et ne garantit pas la fermeture d’une création WebRTC tardive.

## Localive · protocole GPT-Live

Le choix **Localive** garde les transports et le modèle compatible `gpt-live-1`. Les clients qui passent encore par **OpenAI → Serveur Live** gardent leur réglage. Le choix direct utilise uniquement `LOCALIVE_API_KEY` s’il existe. La vérification contrôle `owned_by: localive` sur `/v1/models`. La réponse facultative de `/health` fournit l’état du moteur et les deux noms des voix. Les identifiants transmis à `audio.output.voice` sont `male` et `female`. Un nom correspondant à un fichier privé est masqué.

**Essai d’interopérabilité.** Les routes Python du dépôt Localive voisin ont accepté la détection et trois ouvertures et fermetures WebSocket sur la boucle locale avec un jeton de test. La configuration de la session a reconnu les deux identifiants natifs et le nom GPT-Live `cedar`. Le démarrage des moteurs était neutralisé. Restent à tester le rendu de Phonon, le son réel des satellites et le WebRTC sur le réseau du foyer. Le choix direct désactive les annonces hors conversation car cette version de Localive ne propose pas `/v1/audio/speech`.

## xAI · Grok Voice

Le [guide vocal de xAI](https://docs.grok.com/developers/model-capabilities/audio/speech-to-speech) indique que `grok-voice-latest` désigne `grok-voice-3.0` à la date de la revue. Cornelius conserve cette version explicite. Le son reste en PCM 16 kHz dans les deux sens, un format accepté qui évite une conversion supplémentaire. Le serveur xAI détecte la parole et reçoit `fr` comme indication de transcription.

Un outil renvoie immédiatement son résultat. La suite attend les résultats du tour, `response.done` et la fin estimée de lecture des trames déjà transmises. Une interruption, un nouveau tour ou la fermeture annule la relance de l’ancien tour. Cette estimation ne mesure pas la sortie du haut-parleur.

**À vérifier sur le miroir.** Pendant une réponse avec outil, couper la parole avant puis après le retour de l’outil. Vérifier que la réponse interrompue ne reprend pas, que le nouveau tour est audible et que la commande n’a eu lieu qu’une fois. Refaire avec une liaison lente.

## Mistral · Voice Agents

La [configuration de l’agent](https://docs.mistral.ai/studio/audio/voice-agents/configuration) associe `voxtral-mini-transcribe-realtime-3`, [Mistral Small 4](https://docs.mistral.ai/models/mistral-small-4-0-26-03) (`mistral-small-2603`) et `voxtral-mini-tts-3` avec la voix `fr_marie_neutral`. Cornelius convertit le son du miroir pour fournir au SDK du [PCM mono 16 bits à 48 kHz](https://docs.mistral.ai/studio/audio/voice-agents/audio-interface).

Conformément au [cycle de vie des sessions](https://docs.mistral.ai/studio/audio/voice-agents/sessions#errors-and-cleanup), une erreur récupérable isolée laisse la session ouverte. Une trame refusée est abandonnée, sans rejouer la voix en retard. Cornelius journalise un avertissement par session et ferme après **trois échecs d’envoi consécutifs**, seuil choisi pour le miroir. Une trame réussie remet le compteur à zéro. Un arrêt pendant l’accueil annule l’ouverture. Une session créée trop tard est fermée. Si `connect()` est déjà en cours, la fermeture attend son retour.

**À vérifier sur un compte.** Bloquer les services IA pendant l’accueil, puis pendant la connexion. Vérifier le silence, le retour en veille et la disparition de la session distante. Refaire après une coupure réseau et contrôler la consommation côté fournisseur.

## Rejouer la vérification

Utiliser `npm test` pour les échanges simulés, notamment `tests/localive*.test.ts`, `tests/live-gateway.test.ts`, `tests/live.test.ts`, `tests/satellite-conversation.test.ts`, `tests/voice-grok.test.ts` et `tests/voice-mistral.test.ts`. Après `npm run build`, lancer `npm run test:e2e` pour le choix du fournisseur, les clés, les réglages et la persistance. Pour chaque changement d’API ou de SDK, rejouer aussi la [recette sur matériel](preparation-v1.md#recette-avant-publication) en consignant les versions et le résultat, sans clé ni transcription privée.
