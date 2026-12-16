# Home Assistant

Cornelius peut allumer et éteindre les lumières et les prises de la maison, activer des modes, lancer des scripts et des scènes, et lire les capteurs, à travers Home Assistant. Cette page explique comment le connecter, choisir les appareils autorisés, qui peut s’en servir, et ce que deviennent le jeton et les données. Elle s’adresse à la personne qui règle le miroir pour la maison.

## Ce que fait le connecteur

Home Assistant est un logiciel de domotique installé à part. Cornelius s’y connecte directement : aucun module complémentaire, blueprint ni intégration n’est à installer dans Home Assistant. Cornelius peut aussi tourner lui-même sur la box, comme add-on (voir [Installer dans Home Assistant](../installation/home-assistant.md)) : la connexion décrite ici reste la même.

- **Lumières et prises** (`light.*` et `switch.*`) : allumer, éteindre, lire l’état, et régler la luminosité des lumières qui le permettent (de 1 à 100 %), leur couleur (« mets le bureau en violet ») et leur blanc (« blanc chaud », de 1500 à 9000 K, ramené à la plage de l’ampoule). La couleur n’est confirmée que si Home Assistant la relit (à pleine intensité : une teinte sombre comme [128, 0, 128] est comparée à [255, 0, 255], et à une marge près, l’ampoule l’arrondissant à sa teinte).
- **Modes et ventilateurs** (`input_boolean.*`, `fan.*`) : activer, désactiver, lire l’état (« passe en mode nuit »).
- **Scripts et scènes** (`script.*`, `scene.*`). Cornelius peut lancer ou arrêter un script et activer une scène. Pour les scripts simples et les scènes, il attend une mise à jour de l’état. Pour un [script avec des champs](#demander-un-morceau-ou-un-artiste), il confirme seulement le lancement.
- **Lecteurs média** (`media_player.*`) pour mettre en pause, reprendre, changer de piste, régler le volume, activer la lecture aléatoire ou choisir une source proposée par le lecteur. Cornelius peut aussi dire ce qui joue.
- **Capteurs**, en lecture seule : capteurs et détecteurs, minuteries, dates et heures, nombres, listes de choix, compteurs, thermostats, volets et serrures. Un capteur n’est jamais commandé : Cornelius peut dire si une serrure est fermée, pas l’ouvrir.

Un appareil ajouté ensuite dans Home Assistant apparaît tout seul dans la liste, marqué **Nouveau**, avec un compteur au-dessus de la liste, jusqu’au prochain enregistrement de la sélection. Seul ce choix des appareils vaut examen : changer les autorisations ou reconnecter la même adresse ne fait pas disparaître le repère, et les nouveaux appareils restent affichés avec « Afficher uniquement la sélection ». Un appareil déjà coché n’est jamais nouveau. Il n’est jamais utilisable avant d’être coché. Le journal note une fois chaque nouvel appareil, « Nouvel appareil Home Assistant à cocher », y compris ceux ajoutés pendant une coupure ou un arrêt de Cornelius.

Vous pouvez dire « Éteins la lampe du salon et la prise du bureau ». Cornelius peut grouper jusqu’à dix lumières ou prises autorisées pour le même allumage ou la même extinction. Nommez les cibles si leur emplacement prête à confusion. Le réglage de la couleur et de la luminosité reste individuel.

Cornelius vérifie la liste avant d’envoyer les commandes puis relit chaque état. Le changement peut être partiel si un appareil ne répond pas. Vérifiez son état dans Home Assistant avant de réessayer.

Avec Localive, si Parakeet transcrit déjà la demande pour la mémoire ou le débogage, il permet aussi de vérifier le sens de l’ordre avant l’envoi. En cas de contradiction entre « éteindre » et « allumer », Localive demande une précision. Cette vérification supplémentaire ne démarre pas la transcription.

Dans Home Assistant, un « switch » peut piloter autre chose qu’une prise, et un script peut faire n’importe quoi. Ne cochez que les appareils et scripts que Cornelius doit vraiment commander.

La configuration est commune au foyer. La carte **Home Assistant** se trouve dans la rubrique **Modules**, groupe « Maison ». Elle s’affiche quand **Sources de** vaut « Tout le monde » ou « Le foyer ».

## Se connecter

1. Dans Home Assistant, ouvrez votre profil, onglet **Sécurité**, rubrique **Jetons d’accès longue durée**, et créez un jeton pour Cornelius. De préférence, faites-le depuis un compte réservé à Cornelius, sans droits d’administrateur (voir [Réduire le risque](#réduire-le-risque)).
2. Dans **Modules → Home Assistant**, renseignez **Adresse Home Assistant**, par exemple `http://homeassistant.local:8123`. Donnez l’adresse de base, sans chemin ni paramètres.
3. Collez le jeton dans **Jeton longue durée**.
4. Cliquez sur **Connecter Home Assistant**.

Une fois connecté, vous voyez le badge « Connecté » et l’adresse du serveur. Utilisez **Modifier la connexion** pour changer l’adresse ou le jeton. En cas de coupure, le formulaire réapparaît automatiquement. Une reconnexion à la même adresse avec le jeton enregistré conserve votre sélection en cours.

Pour un contrôle local, choisissez l’adresse locale de Home Assistant plutôt qu’une adresse d’accès à distance.

## Choisir les appareils

Sous la connexion, la liste montre les appareils, lecteurs et capteurs trouvés, avec leur état. Cochez ceux que Cornelius peut utiliser, puis cliquez sur **Enregistrer** dans la barre qui compte les modifications non enregistrées (**Annuler** revient à la sélection enregistrée).

Pour s’y retrouver :

- **Rechercher un appareil** cherche dans les noms, les identifiants et les autres noms ;
- les boutons **Tout**, **Lumières et prises**, **Médias** et **Capteurs** filtrent par type ;
- **Afficher uniquement la sélection** ne montre que les appareils cochés, même avant l’enregistrement ;
- **Actualiser les appareils** relit la liste dans Home Assistant ;
- **Retirer les appareils disparus de la sélection** apparaît quand un appareil coché n’existe plus.

La sélection est limitée à 100 appareils, capteurs compris.

**Reprendre la sélection Assist** coche les appareils que vous exposez déjà à Assist, l’assistant vocal de Home Assistant. Il faut un jeton d’un compte administrateur Home Assistant. Home Assistant expose par défaut les lumières, prises, ventilateurs, scènes, thermostats et volets : les ventilateurs et les scènes sont donc précochés, comme les lumières. Les scripts et les modes (`input_boolean`) ne le sont que s’ils sont exposés explicitement. Cette reprise prépare seulement les cases : vérifiez-les, puis enregistrez. Elle ne modifie rien dans Home Assistant, et elle ne suit pas les changements faits ensuite dans Assist : relancez-la si besoin. Au-delà de 100 appareils exposés, seuls les 100 premiers sont cochés et un message le signale.

Les autres noms (alias) définis dans Home Assistant sont lus automatiquement et suivis quand ils changent. Ils apparaissent sous chaque appareil (« Autres noms ») et aident Cornelius à comprendre « la lampe du salon ». Un alias ne donne jamais accès à un appareil non coché.

Les boutons de la liste commandent réellement les appareils, même non cochés. Ils ne modifient pas les autorisations vocales. **Lancer** est réservé aux scripts vérifiés sans champ.

### Ajouter avec l’assistant

1. Dans **Modules → Home Assistant**, cliquez sur **Ajouter avec l’assistant**. Décrivez votre besoin, par exemple « les sondes de température du salon, les batteries Zendure et le cumulus ».
2. Cliquez sur **Chercher en local**. Cornelius compare les mots aux noms, identifiants, alias et types du catalogue. Il tient compte des accents, des pluriels et de quelques synonymes. Il affiche au plus 60 propositions et signale les appareils déjà sélectionnés.
3. Si besoin, avant de cocher les résultats, cliquez sur **Affiner avec l’IA**. Ce bouton apparaît quand un modèle texte est disponible et que des appareils restent à choisir. Lisez le nom du fournisseur affiché avant de continuer. [Voir les données transmises](../reference/confidentialite.md#ce-qui-part-ailleurs).
4. Cochez les résultats à retenir. Vérifiez le nom et les autres noms que Cornelius doit comprendre. Cliquez sur **Appliquer au brouillon**, relisez la sélection puis cliquez sur **Enregistrer**. **Annuler** abandonne le brouillon.

Les noms personnalisés sont propres à Cornelius. **Noms d’origine** permet de reprendre les noms de Home Assistant. Décochez un appareil et enregistrez pour lui retirer l’accès et effacer ses noms personnalisés. À la voix, seuls les appareils enregistrés dans la sélection sont accessibles.

## Autoriser Cornelius

Trois interrupteurs règlent l’accès :

- **Autoriser Cornelius à utiliser la sélection** : Cornelius commande les appareils cochés (lumières, prises, modes, ventilateurs, lecteurs média, scripts et scènes) et lit les capteurs cochés. Sans cette autorisation, il n’utilise pas Home Assistant.
- **Réserver aux personnes reconnues** (désactivé par défaut) : voir la section suivante.
- **Régler les thermostats** apparaît si Home Assistant signale un thermostat ou si cette autorisation est déjà activée. Elle est désactivée par défaut. Quand vous l’activez, Cornelius peut changer la consigne des thermostats cochés (« mets le bureau à 20 degrés »). La valeur est ramenée à la plage (`min_temp`, `max_temp`) et au pas (`target_temp_step`, 0,5 °C sinon) du thermostat, puis confirmée par relecture. Un thermostat arrêté n’est pas rallumé, et le mode (chauffage, arrêt) n’est jamais changé. Désactivé, les thermostats cochés sont seulement lus. Les bornes de 5 à 35 de l’outil sont des degrés Celsius : une installation Home Assistant réglée en °F n’est pas prise en charge. Un thermostat réglé par une plage (minimum et maximum, `target_temp_low` et `target_temp_high`) est refusé avec un message clair. Sans pas annoncé par le thermostat, la consigne est arrondie au demi-degré et la valeur relue, éventuellement arrondie par le thermostat, est celle annoncée.

Une modification des autorisations ou de la sélection s’applique aussi aux demandes en cours : elles sont annulées. Une commande déjà envoyée à Home Assistant ne peut pas être annulée.

## Réserver aux personnes reconnues

Désactivé, toute personne qui parle au miroir, même inconnue, peut commander la sélection et lire ses capteurs, une serrure par exemple.

Activé, Home Assistant n’est proposé que pendant une conversation avec une personne reconnue, ou avec une personne choisie dans l’administration. Une demande arrivée trop tard, après la perte de la reconnaissance, est refusée.

Ce choix dépend de la façon dont la conversation s’ouvre (voir [Ouverture et présence](ouverture-et-presence.md)) :

- avec la présence ou le regard, la personne est reconnue par la caméra ;
- avec « Cornelius » pour tout le monde, la caméra est éteinte en veille : il faut cocher **Reconnaître la personne pendant la conversation**. Sinon, personne n’est reconnu et Home Assistant reste indisponible.

Quand une personne est reconnue en cours de conversation, Home Assistant devient disponible sans rouvrir la conversation.

## Commander un lecteur média

Dans **Modules → Home Assistant → Médias**, cochez le lecteur voulu et enregistrez. Si vous aviez déjà coché une enceinte pour diffuser la radio, vérifiez la sélection après la mise à jour. Les lecteurs cochés peuvent maintenant aussi recevoir des commandes vocales.

Essayez « Mets le lecteur du salon en pause », « Passe au morceau suivant » ou « Mets le volume du salon à 25 % ». Pour changer de sortie, demandez d’abord quelles sources le lecteur propose. Si plusieurs noms correspondent, précisez le nom complet. Sans liste fournie par le lecteur, Cornelius ne choisit pas de source.

Certaines intégrations ne prennent en charge qu’une partie de ces commandes. Cornelius relit l’état du lecteur avant de confirmer un changement.

Demandez « Qu’est-ce qui joue dans le salon ? ». Si le lecteur fournit ces informations, le miroir affiche le titre, l’artiste, l’album et la pochette. Le serveur de Cornelius récupère l’image pour le miroir. Si elle est indisponible ou dépasse 2 Mo, le titre reste visible.

### Demander un morceau ou un artiste

Pour « Mets Daft Punk dans le salon », utilisez un [script Home Assistant](https://www.home-assistant.io/integrations/script/) avec un champ de recherche. Le script choisit le service musical et l’enceinte. Cornelius ne demande aucun jeton Spotify.

Par exemple, dans `scripts.yaml`, adaptez `media_player.salon` à votre enceinte [Music Assistant](https://www.home-assistant.io/integrations/music_assistant/). Précisez dans la description de chaque champ ce qu’il doit contenir.

```yaml
musique_salon:
  alias: Musique du salon
  fields:
    recherche:
      name: Recherche musicale
      description: Artiste, titre, album ou playlist à écouter
      required: true
      selector:
        text: {}
  sequence:
    - action: music_assistant.play_media
      target:
        entity_id: media_player.salon
      data:
        media_id: "{{ recherche }}"
```

Rechargez les scripts dans Home Assistant et testez le vôtre. Dans Cornelius, cliquez sur **Actualiser les appareils**, cochez le script puis enregistrez. Pour interroger la lecture en cours, cochez aussi l’enceinte. « Script lancé » signifie que Home Assistant a accepté la demande. Seul l’état du lecteur permet de confirmer la lecture.

Cornelius accepte le texte sur une ligne de 100 caractères au plus, les listes à choix unique fermé, les nombres avec minimum et maximum et les valeurs oui/non. Si un champ demande une cible, un appareil, une entité ou un autre format incompatible, le script entier reste indisponible à la voix. Les champs obligatoires doivent être renseignés. Définissez les appareils cibles dans le script, sans transformer le texte dicté en commande.

## Lire un appareil depuis un module

Les modules compatibles peuvent [lire les appareils choisis dans une source](../modules/README.md#lire-un-capteur-home-assistant). Ils utilisent la connexion de Cornelius sans recevoir le jeton. L’accès réservé aux personnes reconnues vaut aussi pour ces relevés, y compris si la source appartient au foyer.

## Pendant la conversation

Une fois les appareils autorisés, on peut demander par exemple :

- « Allume la lampe du salon à 40 % » ;
- « Éteins la prise du bureau » ;
- « Quelle température dans la chambre ? » ;
- « Dans combien de temps se termine le lave-linge ? ».

Pour une commande directe sur un appareil, Cornelius relit l’état de l’appareil, vérifie qu’il est autorisé, envoie l’ordre puis guette le nouvel état pendant 3 secondes au plus (beaucoup d’appareils Zigbee, Z-Wave ou Wi-Fi le remontent avec un léger retard). Il ne dit que l’appareil a changé d’état que si Home Assistant le confirme. Sinon, il dit que la commande est acceptée mais pas encore confirmée. Cette confirmation est celle que donne Home Assistant, pas une vérification physique. Une commande interrompue n’est jamais renvoyée automatiquement.

Pour un capteur, Cornelius relit toujours l’état actuel, jamais une valeur gardée en mémoire. Pour une minuterie, la fin d’un programme (lave-linge, lave-vaisselle…) ou une date, le serveur calcule lui-même l’heure de fin et le temps restant. Un capteur « indisponible » ou « inconnu » est signalé comme tel. L’état est lu jusqu’à 255 caractères, la limite de Home Assistant, et un attribut texte jusqu’à 80 ; au-delà, le texte coupé finit par « … », pour que Cornelius sache que l’information est partielle.

Cornelius ne peut utiliser que les actions marche et arrêt (activer et désactiver un mode, lancer et arrêter un script, activer une scène), la luminosité, la couleur et le blanc, et, si **Régler les thermostats** est activé, la consigne de température. Pour les lecteurs média (`media_player`) cochés : lecture, pause, arrêt, piste suivante ou précédente, volume, mode aléatoire, choix de la source ou de l’enceinte, et lecture du titre en cours. Pour les scripts cochés, Cornelius peut aussi transmettre les valeurs des champs déclarés.

## Connexion et coupures

Cornelius reste connecté à Home Assistant et suit les changements d’état en direct. La liste de l’administration indique « États suivis en direct », ou « Derniers états connus » quand la connexion est perdue.

En cas de coupure, Cornelius se reconnecte seul, en espaçant les essais de 1 à 30 secondes. Un jeton refusé arrête les essais : il faut le corriger.

## Le jeton et les données

- Le jeton est enregistré sur l’ordinateur du miroir, dans la base de Cornelius (`data/cornelius.sqlite` par défaut). Il n’y est **pas chiffré**. Les copies de la base faites avant une mise à jour peuvent aussi le contenir.
- Il n’est jamais renvoyé au navigateur, à la conversation ni au journal. Le champ **Jeton longue durée** affiche seulement « Jeton enregistré (masqué) ».
- Laissez le champ vide pour garder le jeton enregistré. Ce n’est possible qu’à la même adresse : une nouvelle adresse demande un nouveau jeton.
- Changer d’adresse efface le jeton en cours de saisie. Enregistrer une autre adresse ou un autre jeton vide la sélection et retire l’autorisation de Cornelius. Enregistrez ou annulez les modifications de votre sélection avant de changer de connexion.
- **Supprimer la connexion** efface le jeton, la sélection et l’autorisation. Les réglages **Réserver aux personnes reconnues** et **Régler les thermostats** sont conservés. Révoquez aussi le jeton dans Home Assistant pour l’invalider.
- Le jeton garde les droits du compte Home Assistant qui l’a créé. C’est Cornelius qui limite ce que la conversation peut faire, pas le jeton.
- Cornelius refuse les redirections vers une autre adresse. Les réglages de Home Assistant ne sont accessibles que depuis l’administration.
- La base et ses copies ne sont lisibles que par le compte système qui fait tourner Cornelius (fichiers en `0600`, dossier `data/` en `0700`). Une sauvegarde de `data/` contient le jeton : gardez-la à l’abri comme un mot de passe.

## Réduire le risque

Home Assistant ne permet pas de limiter un jeton à quelques appareils. Quiconque lit la base, ou une copie de `data/`, peut utiliser le jeton avec tous les droits du compte qui l’a créé, hors de Cornelius. Deux précautions réduisent ce risque.

**Un compte dédié, sans droits d’administrateur.**

1. Dans Home Assistant, **Paramètres → Personnes**, ajoutez une personne « Cornelius » et autorisez-la à se connecter. Laissez **Administrateur** désactivé et, si l’option est proposée, cochez **Connexion depuis le réseau local uniquement**.
2. Connectez-vous une fois avec ce compte, créez le jeton dans son profil, puis collez-le dans Cornelius.

Ce que ce compte limite : sans droits d’administrateur, le jeton ne donne pas accès à la configuration de Home Assistant (intégrations, utilisateurs, automatisations, modules complémentaires, sauvegardes). Ce qu’il ne limite pas : le jeton peut toujours lire tous les états et commander tous les appareils de la maison, y compris ceux que Cornelius n’a pas le droit d’utiliser, comme une serrure ou une alarme. Seule **Reprendre la sélection Assist** demande un compte administrateur : cochez alors les appareils à la main.

**Changer de jeton.** Un jeton longue durée reste valable dix ans. Pour le changer, après une fuite possible ou simplement de temps en temps :

1. Créez un nouveau jeton dans Home Assistant.
2. Collez-le dans **Jeton longue durée** et cliquez sur **Connecter Home Assistant**, puis recochez la sélection et l’autorisation.
3. Dans Home Assistant, supprimez l’ancien jeton : c’est ce qui l’invalide, y compris dans les copies et sauvegardes qui le contiennent encore.

## Démarrer Cornelius depuis Home Assistant

Une automatisation Home Assistant peut ouvrir une conversation sur le miroir, au geste d’une baguette, à l’appui d’un bouton ou à tout autre événement. L’effet est celui du bouton **Démarrer** de l’administration.

1. **Le jeton est facultatif.** Sans jeton, toute machine du réseau local peut appeler la route (sauf un navigateur : voir plus bas). Pour la protéger, choisissez un jeton long et aléatoire (32 caractères ou plus) dans **Modules → Home Assistant → Annonces et déclenchement à distance → Jeton de déclenchement**, ou écrivez `CORNELIUS_TRIGGER_TOKEN=…` dans `.env` puis redémarrez. Les appels doivent alors l’envoyer.
2. Dans Home Assistant, ajoutez une commande REST à `configuration.yaml` :

   ```yaml
   rest_command:
     cornelius_start:
       url: "https://192.168.1.20:3443/api/trigger/start"
       method: post
       verify_ssl: false
   ```

   Avec un jeton, ajoutez `headers: { authorization: !secret cornelius_trigger }`, et dans `secrets.yaml` : `cornelius_trigger: "Bearer votre-jeton"`. Remplacez l’adresse par celle du miroir. `verify_ssl: false` est nécessaire avec le certificat créé par Cornelius. Quand Cornelius tourne dans l’application Home Assistant, sur le même appareil, `http://127.0.0.1:3000/api/trigger/start` convient aussi.

3. Dans l’automatisation de la baguette, appelez l’action `rest_command.cornelius_start`.

La réponse est un objet JSON : `started` (vrai si la conversation s’ouvre ou est déjà ouverte), `phase` (état de la session) et `reason` (pourquoi rien ne s’est ouvert, sinon `null`).

Les conditions du bouton **Démarrer** s’appliquent :

- Le miroir doit être ouvert, et la voix activée dessus (**Activer la voix**).
- Dans les modes avec caméra (1 à 3), une personne doit être visible devant le miroir ; dans le mode 3, elle doit le regarder. Avec le mot d’appel et la caméra éteinte en veille, le démarrage sans personne visible est possible si la conversation est ouverte à tout le monde.
- Le mode vie privée et le choix **Les membres du foyer** restent appliqués. Un déclencheur ne reconnaît personne à lui seul. Si la caméra dort et qu’aucun profil n’est identifié, dites « Cornelius » pour que le miroir vérifie la voix ou le visage.

La route n’accepte que le réseau local et limite les appels à 30 par minute. Avec un jeton, un jeton absent ou faux est refusé (`401`). Sans jeton, un appel venant d’un navigateur (en-tête `Origin`) est refusé (`403`), pour qu’une page web visitée ne puisse pas ouvrir une conversation à votre insu ; Home Assistant n’envoie pas cet en-tête. Le jeton n’est jamais écrit au journal.

## Faire parler Cornelius depuis Home Assistant

Une automatisation Home Assistant peut faire dire une phrase au miroir : « Quelqu’un sonne au portail », « Le lave-linge a terminé ». Cornelius la lit avec la voix du fournisseur choisi dans **Modèle de conversation → Voix de Cornelius**, sur le haut-parleur du miroir, et l’orbe parle le temps de la lecture.

1. **Activez les annonces** dans **Modules → Home Assistant → Annonces et déclenchement à distance** (désactivées par défaut) et réglez la longueur maximale du texte (200 caractères par défaut, de 20 à 500).
2. **Enregistrez le jeton de déclenchement** dans cette même section. Les annonces exigent ce jeton même sur le réseau local, car elles peuvent faire lire un texte libre et entraîner des frais de synthèse vocale. Sans ce jeton, Cornelius refuse l’annonce (`403`). Si vous avez déjà protégé le déclenchement de conversation, utilisez le même jeton dans `configuration.yaml`.

   ```yaml
   rest_command:
     cornelius_announce:
       url: "https://192.168.1.20:3443/api/announce"
       method: post
       verify_ssl: false
       headers:
         authorization: !secret cornelius_trigger
       content_type: "application/json"
       payload: '{"text": {{ text | tojson }}, "source": {{ source | default("home-assistant") | tojson }}}'
   ```

   et dans `secrets.yaml` : `cornelius_trigger: "Bearer votre-jeton"`.

3. Dans une automatisation, appelez l’action `rest_command.cornelius_announce` avec `text` et, si vous voulez, `source` (« Portail », « Buanderie ») :

   ```yaml
   action: rest_command.cornelius_announce
   data:
     text: "Quelqu’un sonne au portail."
     source: "Portail"
   ```

La réponse `202` dit que l’annonce est en file (`position`). Sinon, un message clair : `401` jeton absent ou faux, `403` aucun jeton configuré ou annonces désactivées, `413` texte trop long, `409` miroir fermé, `503` services IA bloqués ou fournisseur vocal sans clé.

**Les règles de Cornelius s’appliquent :**

- **Bloquer les services IA** refuse les annonces, y compris celles déjà en file.
- Une annonce **ne coupe jamais une conversation** : elle attend 30 secondes au plus qu’elle se termine, puis elle est abandonnée et le journal le note. Les annonces passent une à une, dans l’ordre ; cinq au plus attendent, la plus ancienne part quand une sixième arrive.
- **La voix du fournisseur choisi**, sans appel caché à un autre : OpenAI (ou un serveur compatible avec la synthèse), Mistral (Voxtral) ou xAI (Grok). Avec le choix direct **Localive**, les annonces sont indisponibles. Un serveur compatible qui ne sait pas lire un texte seul refuse l’annonce, et le journal le dit.
- Le texte n’est gardé **ni dans la base ni dans le journal** : seuls la source et la longueur y sont notées. Il part chez le fournisseur vocal pour être lu (voir [Confidentialité](../reference/confidentialite.md)).
- Pendant l’annonce, le lecteur audio du miroir se tait, comme quand Cornelius parle, et une enceinte de Home Assistant qui joue baisse, puis retrouve son volume.

Le choix de l’appareil (miroir ou satellite d’une pièce) viendra plus tard.

## Limites

- Ne sont pas pris en charge : la commande des volets et des serrures, le mode des thermostats (chauffage, arrêt) et leur plage (minimum et maximum), et des droits différents selon la personne.
- Une intégration Home Assistant qui dépend d’un service en ligne en dépend toujours.
- Les commandes réelles peuvent varier selon la version de Home Assistant et l’intégration de chaque appareil. Essayez-les avec les boutons de la liste avant de les confier à Cornelius.

## Voir aussi

- [Ouverture et présence](ouverture-et-presence.md)
- [L’administration](../utilisation/administration.md)
- [Les modules](../modules/README.md)
- [Confidentialité](../reference/confidentialite.md)
- [Dépannage](../utilisation/depannage.md)
