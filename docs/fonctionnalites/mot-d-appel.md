# Le mot d’appel

Cette page explique comment ouvrir la conversation en disant « Cornelius » : l’activer, obtenir et installer le modèle qui reconnaît ce mot, et ce que devient le son du micro. Elle s’adresse à la personne qui installe et règle le miroir.

## Ce que fait le mot d’appel

Le service local de Cornelius (appelé **perception** dans les journaux) écoute le micro avec openWakeWord. Il reconnaît **un mot**. Pour savoir aussi **qui le dit**, vous pouvez ajouter la [reconnaissance de la voix](reconnaissance-de-la-voix.md) plus tard. Il n’y a aucune phrase à enregistrer pour commencer.

Dire « Cornelius » ouvre la conversation. C’est aussi une demande explicite : si la session avait été arrêtée depuis l’administration, le mot la relance.

## Activer le mot d’appel

Dans l’administration, choisissez **Quand il écoute → Ouverture de la conversation → Ce qui l’ouvre → « Cornelius »**. Il est désactivé au départ.

Choisissez ensuite **Qui peut l’ouvrir** :

- **Tout le monde** convient pour commencer. Par défaut, la caméra dort en veille. Cocher **Reconnaître la personne pendant la conversation** la laisse allumée en veille, sauf si vous demandez de l’allumer seulement au mot d’appel.
- **Les membres du foyer** demande une personne reconnue. Par défaut la caméra vérifie la présence. Si vous choisissez de l’allumer seulement au mot d’appel, une voix mémorisée peut ouvrir tout de suite. Sinon, le miroir attend un visage reconnu pendant six secondes.

Le détail de chaque combinaison, et la fin de la conversation sur un silence, sont décrits dans [Ouverture et présence](ouverture-et-presence.md).

Vérifiez l’étape **Mot d’appel « Cornelius »** dans **Mise en route**. Tant que le modèle manque, le choix reste enregistré, mais dire le mot ne lance aucune conversation.

## Le modèle « Cornelius »

Le dépôt fournit le modèle du mot « Cornelius » : `models/cornelius.onnx`. Il est prêt à l’emploi après un `git clone` ou un `git pull`, sans rien entraîner. openWakeWord ne livre que des modèles en anglais : celui-ci a été entraîné pour Cornelius, à partir de voix françaises de synthèse, sans aucun enregistrement de voix réelle.

Sa licence et ses attributions sont dans `models/cornelius.onnx.LICENSE`, à garder avec lui : il est diffusé sous CC BY-NC-SA 4.0, pour un usage non commercial (voir [Licences](../reference/licences.md#le-mot-dappel)).

`models/cornelius.onnx` et sa licence sont les seuls fichiers du dossier `models/` suivis par Git ; tous les autres modèles sont téléchargés.

### Entraîner votre propre version, ou un autre mot

Le modèle a été fabriqué avec [wakeword-generator](https://github.com/lfpoulain/wakeword-generator), un projet séparé. Il tourne dans Docker, demande environ 40 Go d’espace libre et profite d’un GPU NVIDIA. Sa configuration d’exemple vise déjà « Cornelius » et produit `output/cornelius.onnx`. Il contient aussi un testeur au micro, utile pour régler le seuil. Toutes les étapes sont dans son README.

Il est aussi possible d’entraîner un modèle compatible avec [la méthode décrite par openWakeWord](https://github.com/dscripka/openWakeWord#training-new-models).

Pour l’utiliser, copiez le fichier obtenu à la place de `models/cornelius.onnx` (votre version apparaît alors dans `git status` tant qu’elle n’est pas validée), ou indiquez son chemin dans la variable `CORNELIUS_WAKE_MODEL` du fichier `.env` (voir [Configuration](../reference/configuration.md)). Relancez ensuite Cornelius.

## Installer l’écoute du mot d’appel

Choisissez la commande de votre système dans le dossier du projet. Elle installe aussi le service local et les modèles nécessaires. Les options `-Voice` et `--voice` incluent déjà le mot d’appel si vous voulez également reconnaître les personnes à la voix.

### Linux

```sh
scripts/install-linux.sh --wake
```

Voir [Installation sous Linux](../installation/linux.md).

### Windows

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1 -Wake
```

Voir [Installation sous Windows](../installation/windows.md).

En cas d’échec du téléchargement des modèles openWakeWord, vous pouvez terminer l’installation sans l’option du mot d’appel et utiliser **Le regard** avec une caméra en attendant. Relancez la commande avec l’option quand le téléchargement est possible.

### Composants installés

openWakeWord est installé avec `--no-deps` : sa version publiée réclame un composant (TFLite) que Cornelius n’utilise pas. Les composants vraiment nécessaires sont dans `perception/requirements-wake.txt`.

`perception/install_wake_features.py` télécharge les deux modèles de prétraitement partagés depuis [la version v0.5.1 d’openWakeWord](https://github.com/dscripka/openWakeWord/releases/tag/v0.5.1) vers `models/openwakeword/`. Il vérifie leur empreinte SHA-256 et ne télécharge aucun modèle de mot d’appel.

`perception/worker.py --check` affiche l’état du mot d’appel parmi ses vérifications.

### Après l’installation

Relancez Cornelius pour que la perception charge le modèle : `scripts/restart.sh` sous Linux (ou `systemctl --user restart cornelius-perception` avec les services systemd), `powershell -ExecutionPolicy Bypass -File scripts\restart.ps1` sous Windows.

## Régler la sensibilité

Un score est calculé pour chaque instant d’écoute. Le mot est reconnu quand ce score atteint le seuil, 0,5 par défaut. La variable `CORNELIUS_WAKE_THRESHOLD` du fichier `.env` le change ; elle doit être strictement comprise entre 0 et 1, sinon 0,5 est utilisé. Un seuil plus bas déclenche plus facilement, un seuil plus haut évite les faux déclenchements.

Avant de changer cette valeur, essayez le modèle avec plusieurs voix, à plusieurs distances, avec du bruit et la télévision allumée. Comptez les déclenchements involontaires et les appels manqués. Le [diagnostic du mot d’appel](#le-diagnostic-du-mot-dappel) montre le score en direct, appareil par appareil ; le testeur de [wakeword-generator](https://github.com/lfpoulain/wakeword-generator) aussi, sur l’ordinateur où il tourne.

## Le diagnostic du mot d’appel

Dans l’administration, **Micro et haut-parleurs → Diagnostic du mot d’appel → Lancer le diagnostic** montre, pour chaque appareil qui écoute en ce moment (le miroir, puis chaque satellite par sa pièce), ce que la perception reçoit, sur les 5 dernières secondes :

- **Trames reçues** et **Analysées** : le son arrive par morceaux de 80 ms, soit 12,5 par seconde. « Reçues » compte ce qui arrive au serveur, « Analysées » ce que le modèle a vraiment écouté. En dessous de 11, des syllabes manquent et « Cornelius » passe inaperçu. Un écart entre les deux veut dire que la perception prend du retard (ordinateur trop chargé).
- **Niveau du son** : moyenne et pic, en dBFS (0 au maximum, -96 pour le silence). Quand vous parlez, le pic doit monter vers -30 à -10 dBFS sans rester collé à 0.
- **Meilleur score** : le plus haut des dernières secondes, face au seuil (trait orange) et à la moitié du seuil (pointillé). Un score qui reste vers 0,001 quand vous dites « Cornelius » veut dire que le modèle n’entend pas le mot : son trop faible, trames manquantes, ou prononciation trop éloignée.
- **Quasi-réveils** : les appels presque reconnus, au-dessus de la moitié du seuil sans l’atteindre, du plus récent au plus ancien. S’il y en a souvent quand vous appelez, baissez un peu `CORNELIUS_WAKE_THRESHOLD` ; si Cornelius se réveille tout seul, montez-le. Un redémarrage applique la nouvelle valeur.

Sous chaque appareil, un conseil dit ce qui cloche en premier : son en pointillés (tablette en économie d’énergie, Wi-Fi faible du satellite), modèle en retard, son très faible ou saturé.

Rien n’est enregistré : ni son, ni historique. Les chiffres ne sont calculés que pendant le diagnostic, et la perception s’arrête de mesurer quelques secondes après la fermeture de la carte. Les quasi-réveils affichés vivent dans la page ouverte et disparaissent avec elle. Pendant une conversation, l’appareil qui parle n’écoute plus le mot d’appel : il quitte la liste, puis revient.

## Où va le son

- Après **Activer la voix** sur le miroir, le navigateur garde le micro ouvert pendant la veille.
- En veille, le micro du miroir ou du satellite envoie le son au serveur Cornelius sur votre réseau. La détection du mot se fait chez vous.
- Quand « Cornelius » est reconnu et que la conversation s’ouvre, le même micro sert à la conversation, et le son est transmis au [fournisseur vocal choisi](fournisseur-vocal.md).
- Si la conversation ne s’ouvre pas (personne non reconnue alors que l’ouverture est réservée aux membres du foyer, par exemple), rien n’est envoyé.
- Avec **Micro et haut-parleurs → Micro gardé prêt**, le début de la phrase dite avec « Cornelius » est gardé sur l’ordinateur puis transmis à la conversation une fois ouverte (voir [Ouverture et présence](ouverture-et-presence.md#micro-gardé-prêt-bêta)).

Les [satellites audio](satellites.md) écoutent aussi « Cornelius » : ils envoient le son de leur micro à l’ordinateur, par le réseau local, et c’est l’ordinateur qui cherche le mot, avec le même modèle. Quand le miroir et un satellite entendent le même appel, l’appareil au meilleur score l’emporte.

Pour couper toute écoute, choisissez une autre ouverture que « Cornelius », ou utilisez **Bloquer les services IA** dans le panneau **Conversation** de la rubrique **Quand il écoute**.

## Quand il ne répond pas

- Le service caméra doit tourner : c’est lui qui entend « Cornelius ». S’il s’arrête, le miroir affiche « Écoute du mot « Cornelius » arrêtée : relancez Cornelius sur cet ordinateur. » (ou « Service caméra arrêté : relancez Cornelius sur cet ordinateur. » quand l’ouverture est réservée aux membres du foyer). Si le modèle manque, il affiche « Mot d’appel indisponible : son modèle n’est pas prêt sur cet ordinateur. ».
- Si le navigateur perd l’autorisation du micro, le bouton **Activer la voix** réapparaît sur le miroir.
- La rubrique **Mise en route** indique ce qui manque : modèle absent, prétraitement absent ou modèle illisible.
- Le modèle est prêt mais « Cornelius » ne réveille pas, ou réveille trop : lancez le [diagnostic du mot d’appel](#le-diagnostic-du-mot-dappel).

Voir [Dépannage](../utilisation/depannage.md).

## Licences

Le code d’openWakeWord est sous licence Apache 2.0. Ses modèles prêts à l’emploi, sous une licence non commerciale, ne sont pas installés. Le modèle « Cornelius » fourni est sous CC BY-NC-SA 4.0, à cause des données utilisées pour l’entraîner ; un modèle que vous entraînez vous-même dépend aussi de ses données. La licence des deux modèles de prétraitement reste à clarifier. Le détail est dans [Licences](../reference/licences.md).

## Voir aussi

- [Ouverture et présence](ouverture-et-presence.md)
- [wakeword-generator](https://github.com/lfpoulain/wakeword-generator), le générateur du modèle
- [Installation sous Linux](../installation/linux.md)
- [Installation sous Windows](../installation/windows.md)
- [Configuration](../reference/configuration.md)
- [Licences](../reference/licences.md)
- [Confidentialité](../reference/confidentialite.md)
