# Premier démarrage

Le premier essai se fait sans créer de profil. Gardez les réglages avancés pour plus tard.

## 1. Ouvrir l’administration

Après l’installation [Linux](linux.md), [Windows](windows.md) ou [Home Assistant](home-assistant.md), démarrez Cornelius et ouvrez [l’administration](http://127.0.0.1:3000/admin) sur l’ordinateur du miroir. Si vous avez changé `PORT`, adaptez l’adresse. Pour une tablette ou un téléphone, suivez le guide [Réseau local](../utilisation/reseau-local.md).

Saisissez le mot de passe choisi à l’installation et cliquez sur **Ouvrir cet espace**. Si vous utilisez encore `cornelius`, changez-le dans **Système → Accès et sécurité → Mot de passe administrateur**. La nouvelle valeur remplace celle de `.env` sans redémarrage. La commande `npm run password` permet aussi de le changer.

## 2. Choisir qui répond

Dans **Mise en route**, cliquez sur **Choisir le fournisseur**. Si la clé est déjà renseignée, ouvrez directement **Modèle de conversation**.

- **Distant** pour OpenAI, Mistral ou xAI. Choisissez votre service dans **Fournisseur de la conversation**. Si la clé manque, collez-la et cliquez sur **Enregistrer**. Validez tout changement avec **Utiliser…**.
- **Local / personnalisé → Localive** pour votre passerelle. Si les deux programmes sont sur la même machine, gardez l’adresse proposée. Ouvrez **Jeton Localive** seulement si votre serveur exige un jeton. Cliquez sur **Vérifier la connexion**, sélectionnez une voix puis cliquez sur **Utiliser Localive**.
- **Local / personnalisé → Serveur compatible Live** pour un autre serveur vocal. Vérifiez son adresse, saisissez sa clé dédiée puis cliquez sur **Utiliser ce serveur**. [Configurer un serveur compatible](../fonctionnalites/fournisseur-vocal.md#si-vous-hébergez-un-serveur).

Un seul service vocal suffit. Les souvenirs sont facultatifs. Si vous les autorisez, vérifiez qui reçoit le texte après la conversation dans **Mémoire → Extraction des souvenirs**. Changer de voix ou de fournisseur vocal ne modifie pas ce choix.

## 3. Choisir comment l’appeler

Dans **Quand il écoute → Ouverture de la conversation**, choisissez ce qui déclenche le miroir. Gardez **Tout le monde** pour l’essai.

| Pour commencer | Option de l’installateur | Choix à l’écran |
|---|---|---|
| Regarder le miroir | Installation de base | **Le regard** (choix initial). Dans **Caméra et reconnaissance**, sélectionnez la caméra et cliquez sur **Utiliser cette caméra**. |
| Dire « Cornelius » | `--wake` sous Linux ou `-Wake` sous Windows | **« Cornelius »**. Laissez **Reconnaître la personne pendant la conversation** décoché pour démarrer sans identification par la caméra. |
| Faire reconnaître sa voix | `--voice` ou `-Voice` inclut déjà le mot d’appel | Faites d’abord l’essai « Cornelius », puis suivez l’étape 5. |

La **perception** est le programme local que les scripts lancent avec Cornelius. Il s’occupe de la caméra et de l’écoute. Vous n’avez aucun moteur à choisir pour ces deux fonctions. Installer le mot d’appel laisse le réglage d’ouverture existant en place.

## 4. Parler au miroir

Revenez dans **Mise en route** et cliquez sur **Activer et ouvrir le miroir**. Autorisez le micro dans la fenêtre du miroir. Si **Activer la voix** apparaît, touchez ce bouton pour autoriser le micro et le son. Cette action ne mémorise aucune empreinte. Conservez la même adresse dans ce navigateur, car `localhost` et `127.0.0.1` ont des autorisations distinctes.

Dites « Cornelius » ou regardez le miroir selon votre choix. Attendez que l’orbe s’allume en bleu, puis demandez « Quelle est la hauteur de la tour Eiffel ? ». Essayez de l’interrompre en parlant. Passez en plein écran avec F11 si vous le souhaitez.

**Arrêter la session** ferme la conversation. Si le mot d’appel est actif, dire « Cornelius » peut la relancer. **Bloquer les services IA** dans **Quand il écoute** suspend les conversations. **Autoriser les services IA** les rétablit.

### Si le miroir ne répond pas

| Ce que vous constatez | Où agir |
|---|---|
| **Écoute et caméra** est à faire | Relancez Cornelius. Avec systemd, utilisez `systemctl --user restart cornelius-perception`. Sinon utilisez `scripts/restart.sh` ou `powershell -ExecutionPolicy Bypass -File scripts\restart.ps1`. Ouvrez ensuite **État du système**. |
| Le mot d’appel manque | [Relancez l’installateur avec l’option du mot d’appel](../fonctionnalites/mot-d-appel.md#installer-lécoute-du-mot-dappel), puis redémarrez. |
| Le mot est prêt mais le miroir ne réagit pas | Dans **Micro et haut-parleurs**, vérifiez le micro du navigateur du miroir. Lancez le **Diagnostic du mot d’appel** et dites « Cornelius ». |
| Le miroir est sur un autre appareil | Ouvrez l’adresse indiquée par **Mise en route** sur cet appareil. Un seul miroir est actif à la fois. |
| La conversation démarre puis échoue | Vérifiez la clé et les droits du compte choisi. Consultez le **Journal** et le [dépannage](../utilisation/depannage.md). |

## 5. Personnaliser si vous le souhaitez

Dans **Membres du foyer**, ajoutez un prénom. Pour les membres suivants, ouvrez le formulaire avec **Ajouter une personne**. La case de mémoire est cochée au départ. Vous pouvez la décocher ou modifier cette autorisation dans **Mémoire**.

- **Par le visage**. Sur la fiche de la personne, cliquez sur **Visage** puis **Mémoriser le visage** et suivez les cinq positions. La caméra s’allume pendant le réglage, même si elle dort en veille. Vous pourrez compléter, refaire ou oublier les vues.
- **Par la voix**. Si vous avez installé l’option correspondante, cliquez sur **Voix** puis **Mémoriser la voix**. Lisez le texte près du micro du miroir. Un enregistrement peut imiter une voix. Dans **Quand il écoute → Reconnaissance de la voix**, activez **La voix ouvre, la caméra confirme** pour attendre la reconnaissance du visage avant de partager les données personnelles. [Détail de la reconnaissance vocale](../fonctionnalites/reconnaissance-de-la-voix.md).

Sous **Visage** et **Voix**, ouvrez **Style et repères** pour adapter les réponses à cette personne. Le ton commun se règle dans [Personnaliser Cornelius](../fonctionnalites/personnalite.md).

Pour limiter ensuite l’ouverture aux **membres du foyer**, vérifiez d’abord qu’au moins une personne est reconnue. [Ouverture et présence](../fonctionnalites/ouverture-et-presence.md) précise les cas où la caméra reste allumée.

## 6. Heure, météo et transports

Dans **Modules → Au quotidien**, vous trouverez notamment **Heure**, **Météo** et **Transports**. Cliquez sur la ligne d’un module pour la déplier, puis sur **Ajouter une source**. Remplissez le formulaire, puis cliquez sur **Ajouter**. Le bouton **Tester** vérifie ensuite que la source répond.

Champs communs :

- « Nom affiché » : son aide indique la phrase à dire pour obtenir l’information à la voix ;
- **Afficher en permanence sur le miroir** garde l’information visible quand le miroir reconnaît le visage du propriétaire. Pour le foyer, une présence suffit. Dans **Modules → Sur le miroir**, vous pouvez aussi garder les informations du foyer visibles sans présence détectée.
- **Options de la source** regroupe « Identifiant », « Propriétaire » (le foyer ou une personne) et « État ».

Champs propres à chaque module :

- **Heure** : « Fuseau horaire », choisi dans une liste (par exemple Paris), « Afficher la date », « Afficher les secondes ». Aucun réseau ni jeton nécessaire.
- **Météo** couvre la France. Collez le jeton gratuit de [Météo Concept](https://api.meteo-concept.com/) dans le module. Dans **Localiser la commune**, choisissez le code INSEE (75056 pour Paris) ou les coordonnées. Ailleurs, cherchez « Météo libre » dans **Modules → Installer**.
- **Transports** couvre l’Île-de-France. Collez le jeton PRIM gratuit d’[Île-de-France Mobilités](https://prim.iledefrance-mobilites.fr/) dans le module. Choisissez un arrêt parmi les résultats, puis une direction si nécessaire.

Un jeton requis débloque **Ajouter une source** dès son enregistrement. Pour le remplacer ou l’effacer, revenez dans ce module. Pour un module du catalogue, installez-le puis redémarrez Cornelius avant de saisir sa clé. Les fiches [Heure](../../addons/clock/README.md), [Météo](../../addons/weather/README.md) et [Transports](../../addons/transit/README.md) détaillent chaque module.

## En cas de problème

- La rubrique « État du système » montre l’état de chaque service ; la rubrique « Journal » retrace tout ce que fait Cornelius, avec un export à joindre à une demande d’aide.
- Les symptômes courants et leurs solutions sont dans [Dépannage](../utilisation/depannage.md).

## Voir aussi

- [Utiliser le miroir](../utilisation/miroir.md)
- [Administration](../utilisation/administration.md)
- [Ouverture et présence](../fonctionnalites/ouverture-et-presence.md)
- [Modules](../modules/README.md)
- [Confidentialité](../reference/confidentialite.md)
- [Dépannage](../utilisation/depannage.md)

## Caméra d’un autre appareil

Le serveur peut analyser [la caméra du navigateur qui affiche le miroir](../fonctionnalites/camera-navigateur.md), par exemple celle d’un Mac. Les scripts du serveur lancent aussi le service local de perception. Vous n’avez rien à installer sur l’appareil qui affiche le miroir.
