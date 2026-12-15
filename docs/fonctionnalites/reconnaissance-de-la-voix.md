# La reconnaissance de la voix

Cornelius reconnaît la personne qui dit « Cornelius », sans caméra. Le profil reconnu ouvre la conversation avec sa mémoire, ses sources et ses agents, comme un visage reconnu. Tout se passe sur cet ordinateur.

## Installer

La reconnaissance de la voix accompagne le [mot d’appel](mot-d-appel.md). Son paquet (`sherpa-onnx`) et son modèle (`campplus.onnx`) s’installent **à part**, sur demande : ils ne sont pas téléchargés avec les modèles de base, ni avec le mot d’appel seul. L’installateur les ajoute avec une option, qui installe aussi le mot d’appel :

```sh
scripts/install-linux.sh --voice
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1 -Voice
```

L’application Home Assistant la reçoit à la construction de son image.

Une mise à jour (par l’administration, `scripts/update.sh` ou `scripts/update.ps1`) n’installe jamais la reconnaissance de la voix. Si elle est déjà installée, elle la garde à jour : nouvelle version de `requirements-voice.txt` et modèle vérifié.

Sur une installation déjà en place, relancez l’installateur avec l’option ci-dessus, ou ajoutez-les à la main.

Sous Linux :

```sh
.venv/bin/python -m pip install -r perception/requirements-voice.txt
.venv/bin/python perception/download_models.py --voice
```

Sous Windows :

```powershell
.venv\Scripts\python -m pip install -r perception\requirements-voice.txt
.venv\Scripts\python perception\download_models.py --voice
```

Puis relancez Cornelius. Sans ce paquet ou sans le modèle, la carte de l’administration indique la commande à lancer ; le reste fonctionne comme avant.

## Mémoriser une voix

Administration → **Le foyer et les visages** → **Reconnaissance de la voix** → **Mémoriser la voix**. La personne lit le texte affiché, près du miroir. Il faut 20 s de parole et trois « Cornelius » entendus ; un compteur suit la lecture. Pendant la lecture, « Cornelius » n’ouvre pas de conversation.

Le son vient du micro du miroir, par le flux du mot d’appel : le miroir doit être ouvert, mot d’appel activé. C’est le même micro qui sert ensuite à reconnaître la voix.

## Fonctionnement

- **Moteur** : empreinte vocale CAM++ de 3D-Speaker (entraînée sur VoxCeleb, Apache 2.0, 29 Mo), calculée par [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) sur le processeur : 17 ms pour 1,5 s de son sur un i5-9400.
- **Mémorisation** : la parole (détectée par Silero) est découpée en fenêtres de 3 s, une empreinte par fenêtre ; celles qui s’éloignent du centre sont écartées. Les « Cornelius » lus dans le texte donnent jusqu’à 4 empreintes courtes, comparables au mot d’appel. Au plus 16 empreintes par profil, dans la table `profile_voices`.
- **Au mot d’appel** : la perception garde les 2 dernières secondes de chaque flux de veille. À la détection, le passage parlé est gardé d’un seul tenant, avec 100 ms de marge, puis comparé aux empreintes des profils : score = moyenne des trois meilleures ressemblances (cosinus). Il faut dépasser le seuil (0,45 ; 0,35 sur le mot seul, qui dure moins d’une seconde) et distancer le second profil (écart 0,08). Le profil est choisi avant l’ouverture.
- **Sur la demande** : si la conversation est encore anonyme, les 3 premières secondes de parole confirment. Dans les étapes 1 et 4, le profil rejoint la conversation sans la redémarrer.
- **Priorités** : un choix explicite et un visage reconnu devant le miroir l’emportent sur la voix.
- **Miroir** : le prénom reconnu s’affiche tout de suite, avant que la caméra ne s’allume. Quand elle voit une seule personne encore inconnue, c’est la personne reconnue à la voix : le miroir garde son prénom et la mémoire lui attribue la conversation.
- **Réglage** : la carte montre les 20 dernières identifications (scores seulement) et règle le seuil et l’écart.

## Les deux modes

La reconnaissance de la voix est désactivée tant qu’aucune voix n’est mémorisée, et une voix ne se mémorise que depuis l’administration, par la personne. Ensuite, un choix dans la carte **Reconnaissance de la voix** :

- **Voix seule** (défaut) : la voix suffit à reconnaître la personne, données personnelles comprises (mémoire, rappels, courriels, commandes réservées à un membre). C’est le plus simple. La carte prévient qu’un enregistrement de la voix peut tromper ce mode.
- **La voix ouvre, la caméra confirme** : une conversation ouverte à la voix s’ouvre bien au nom de la personne (prénom et style), mais reste au niveau du **foyer** pour les données personnelles tant que la caméra n’a pas confirmé le visage. La caméra s’allume alors pendant la conversation (son voyant aussi) ; dès qu’elle reconnaît le visage, les données personnelles rejoignent la conversation, sans la redémarrer. Sans caméra, ou si le visage n’est pas reconnu, la conversation reste au foyer.

La voix sert à personnaliser, jamais à autoriser une action sensible.

## Caméra seulement au mot d’appel

**Caméra et reconnaissance** → **Caméra du miroir** → **Allumer la caméra seulement quand Cornelius entend son nom**. L’option est proposée quand « Cornelius » ouvre la conversation.

- En veille, la caméra est éteinte : le miroir libère la caméra, et son voyant s’éteint.
- Elle s’allume pendant chaque conversation, pour reconnaître le visage et pour la vision locale, puis s’éteint à la fin.
- Cornelius salue comme d’habitude : on dit « Cornelius », puis on attend son bonjour.
- Réservé aux membres du foyer : une voix reconnue ouvre tout de suite. Sinon (aucune voix mémorisée, voix trop basse, reconnaissance non installée), la caméra s’allume et un visage reconnu dans les 6 s ouvre encore la conversation, après le temps de démarrage de la caméra. Ni voix ni visage reconnu : rien ne s’ouvre, et l’administration affiche « Mot d’appel sans suite ».

Techniquement, l’option est l’étape 4 ; réservée aux membres, elle garde « personnes reconnues » (voir `shared/opening.ts`). Les pages **Caméra et reconnaissance** et **Le foyer et les visages** gardent la caméra allumée tant qu’elles sont ouvertes, le temps des réglages.

## Limites

- La voix **personnalise** ; elle ne prouve pas l’identité. Une voix s’imite et s’enregistre : aucune action sensible ne doit en dépendre.
- Satellites : pas encore. Un satellite garde le profil qui lui est rattaché.
- Une voix plus basse, la distance ou un rhume font baisser le score : refaire la mémorisation au besoin, avec un « Cornelius » dit comme au quotidien.

## Vie privée

Aucun son n’est conservé ni journalisé. Les empreintes restent sur cet ordinateur. Elles sont effacées avec le profil, ou par **Oublier la voix**, et retirées aussi des sauvegardes de la base.

## Mesures

Sur un i5-9400 sans GPU, au seuil par défaut (0,45 ; 0,35 sur le mot d’appel), avec **quatre voix mémorisées** tenant lieu de membres du foyer et **deux voix étrangères** (une en anglais) :

| Extrait du mot d’appel | Membre reconnu | Refus d’une bonne voix | Faux rattachement entre membres | Étrangers refusés |
| ---------------------- | -------------- | ---------------------- | ------------------------------- | ----------------- |
| 0,8 s (mot seul)       | 107 sur 111    | 4                      | **0**                           | 17 sur 17         |
| 3 s (confirmation)     | 29 sur 29      | 0                      | **0**                           | 4 sur 4           |

Aucun faux rattachement entre membres à tous les seuils essayés (0,35 à 0,50). Les quelques refus à 0,8 s sont rattrapés par la confirmation sur les premières secondes de la demande. Une voix étrangère obtient de 0,17 à 0,28, bien sous le seuil. Sur un vrai miroir (micro intégré à la webcam), la voix d’un membre mémorisé obtient de 0,41 à 0,49, et une autre personne présente dans la pièce n’ouvre pas la conversation à sa place.

Ces voix de démonstration sont des adultes bien distincts : chaque foyer peut resserrer le seuil et l’écart dans la carte si des proches se ressemblent.
