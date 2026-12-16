# La reconnaissance de la voix

Dire « Cornelius » ouvre la conversation si vous avez choisi le [mot d’appel](mot-d-appel.md). Mémoriser une voix permet en plus de reconnaître **qui** vient de parler. Cette étape est facultative et ne change pas la voix avec laquelle Cornelius vous répond.

La reconnaissance se fait sur l’ordinateur de Cornelius. Une voix reconnue permet d’utiliser le prénom et le style de la personne avant même que la caméra s’allume. L’accès aux données dépend du [mode choisi](#les-deux-modes). Sur le miroir, la [mémoire des conversations](memoire.md) exige toujours que la caméra reconnaisse une personne seule.

## Installer

Choisissez le niveau dont vous avez besoin. Pour le mot d’appel seul, utilisez `--wake` sous Linux ou `-Wake` sous Windows. Pour reconnaître aussi la personne, la commande suivante installe les deux fonctions. Lancez uniquement celle de votre système depuis le dossier de Cornelius.

```sh
scripts/install-linux.sh --voice
```

```powershell
powershell -ExecutionPolicy Bypass -File scripts\install-windows.ps1 -Voice
```

L’application Home Assistant intègre la reconnaissance de la voix lors de sa construction.

Si Cornelius est déjà installé, vous pouvez relancer cette même commande. Les mises à jour depuis l’administration ou les scripts de mise à jour entretiennent la reconnaissance de la voix si elle est déjà installée. Elles ne l’ajoutent pas automatiquement.

<details>
<summary>Installation manuelle du paquet et du modèle</summary>

Ces commandes ajoutent `sherpa-onnx` et `campplus.onnx` à une installation où le mot d’appel fonctionne déjà.

**Linux**

```sh
.venv/bin/python -m pip install -r perception/requirements-voice.txt
.venv/bin/python perception/download_models.py --voice
```

**Windows**

```powershell
.venv\Scripts\python -m pip install -r perception\requirements-voice.txt
.venv\Scripts\python perception\download_models.py --voice
```

</details>

Relancez Cornelius. Si un élément manque, ouvrez **Quand il écoute → Reconnaissance de la voix** pour retrouver la commande adaptée à votre installation.

## Mémoriser une voix

1. Dans **Quand il écoute**, choisissez le mot d’appel « Cornelius ». Ouvrez le miroir, touchez **Activer la voix** si le bouton apparaît et attendez la fin de toute conversation.
2. Gardez le miroir ouvert. Dans **Membres du foyer**, cliquez sur **Voix** sur la fiche de la personne. La fenêtre indique ce qui manque si le micro ou la reconnaissance sont indisponibles. Cliquez sur **Mémoriser la voix** pour démarrer la lecture.
3. Lisez le texte à voix haute, seul, près du **micro du miroir**. Le compteur vise 20 secondes de parole et trois « Cornelius ». Continuez à lire si des mots manquent. Après 35 secondes de parole, Cornelius essaie de mémoriser la voix même sans les trois appels. La lecture prend fin au bout de deux minutes au maximum.

Pendant cette étape, le mot d’appel ne déclenche aucune conversation. Les micros des satellites ne participent pas à la lecture. Si le miroir perd son micro ou si un autre onglet prend la main, réactivez le micro sur le miroir voulu et recommencez. Une lecture interrompue garde l’ancienne empreinte. Vous pouvez ensuite **Refaire** ou **Oublier** la voix dans la même fenêtre, sans modifier le visage.

## Les deux modes

Dans **Quand il écoute → Reconnaissance de la voix**, l’option **La voix ouvre, la caméra confirme** détermine quelles données Cornelius peut utiliser quand il reconnaît votre voix. Modifiez cette option entre deux conversations pour qu’elle s’applique dès la suivante.

- **Voix seule** (par défaut). Une voix reconnue peut donner accès aux sources, rappels, courriels et commandes réservées à un membre. Un enregistrement de la voix peut tromper ce mode.
- **La voix ouvre, la caméra confirme.** Cornelius utilise le prénom et le style de la personne. Seules les données du **foyer** sont disponibles tant que la caméra n’a pas confirmé le visage. Cette vérification allume la caméra pendant la conversation. La reconnaissance du visage donne accès aux données sans avoir à redémarrer la conversation. Sans caméra ou sans visage reconnu, la conversation reste au niveau du foyer.

Dans les deux modes, la consultation et la création de souvenirs sur le miroir exigent aussi le consentement de la personne et la reconnaissance de son visage par la caméra pendant qu’elle est seule. Un prénom à l’écran ne prouve pas l’identité de la personne qui parle.

## Caméra seulement au mot d’appel

Dans **Quand il écoute → Ouverture de la conversation**, choisissez **« Cornelius »** puis activez **Allumer la caméra seulement quand Cornelius entend son nom**.

- En veille, la caméra est éteinte : le miroir libère la caméra, et son voyant s’éteint.
- Elle s’allume pendant chaque conversation, pour reconnaître le visage et pour la vision locale, puis s’éteint à la fin.
- Cornelius salue comme d’habitude : on dit « Cornelius », puis on attend son bonjour.
- Réservé aux membres du foyer : une voix reconnue ouvre tout de suite. Sinon (aucune voix mémorisée, voix trop basse, reconnaissance non installée), la caméra s’allume et un visage reconnu dans les 6 s ouvre encore la conversation, après le temps de démarrage de la caméra. Ni voix ni visage reconnu : rien ne s’ouvre, et l’administration affiche « Mot d’appel sans suite ».

Ouvrir **Membres du foyer** ou suivre le lien **Tester la reconnaissance** ne réveille pas la caméra. Elle s’allume quand vous lancez l’enregistrement d’un visage ou choisissez **Tester en direct**. Ouvrir directement **Caméra et reconnaissance** la maintient allumée pour les réglages. Pour vérifier le comportement en veille, arrêtez le test, quittez cette rubrique et attendez jusqu’à une minute.

## Si plusieurs personnes parlent

**L’empreinte aide à choisir le profil à l’ouverture. Elle ne filtre pas le son de la conversation.** Si Alice dit « Cornelius » puis que Paul pose une question à côté, le service vocal peut entendre Paul et lui répondre dans la conversation d’Alice. Lorsque les deux parlent ensemble, le micro peut capter les deux voix.

La confirmation par le visage limite l’accès aux données avant confirmation. Elle ne détermine pas qui prononce chaque phrase. Avec **Attendre la réponse avant de réécouter**, Localive ignore toutes les voix entre la fin de votre demande et la fin de la lecture. Si une conversation privée commence à côté du miroir, terminez la session. Augmenter le seuil de reconnaissance ne supprimera pas les voix voisines.

## Limites

- La voix **personnalise** ; elle ne prouve pas l’identité. Une voix s’imite et s’enregistre : aucune action sensible ne doit en dépendre.
- Satellites : pas encore. Un satellite garde le profil qui lui est rattaché.
- Une voix plus basse, la distance ou un rhume font baisser le score : refaire la mémorisation au besoin, avec un « Cornelius » dit comme au quotidien.

## Vie privée

Aucun son n’est conservé ni journalisé. Les empreintes restent sur cet ordinateur. Elles sont effacées avec le profil, ou par **Oublier la voix**, et retirées aussi des sauvegardes de la base.

## Fonctionnement

Dans **Quand il écoute → Reconnaissance de la voix → Réglages avancés**, les scores des 20 dernières identifications aident à comprendre pourquoi un profil a été retenu. Gardez les valeurs par défaut pour commencer.

| Réglage | Valeur par défaut | Rôle |
|---|---|---|
| Seuil | 0,45 | Ressemblance minimale avec un profil. Pour le mot d’appel seul, le seuil est réduit de 0,10. |
| Écart avec le second | 0,08 | Différence minimale entre les deux meilleurs profils. En dessous, Cornelius ne choisit personne. |

Le service de perception garde en mémoire vive les deux dernières secondes de chaque flux de veille. Au mot d’appel, il isole le passage parlé avec 100 ms de marge et le compare aux empreintes des profils. Le score est la moyenne des trois meilleures ressemblances cosinus. Si la conversation reste anonyme, les trois premières secondes de parole peuvent encore permettre l’identification sans redémarrer la conversation.

L’empreinte vocale CAM++ de 3D-Speaker est calculée sur le processeur par [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx). Lors de la mémorisation, Silero repère la parole. Chaque fenêtre de trois secondes donne une empreinte et les plus éloignées du centre sont écartées. Les « Cornelius » lus dans le texte donnent jusqu’à quatre empreintes courtes, pour un maximum de seize empreintes par profil dans `profile_voices`.

## Mesures

Sur un i5-9400 sans GPU, au seuil par défaut (0,45 ; 0,35 sur le mot d’appel), avec **quatre voix mémorisées** tenant lieu de membres du foyer et **deux voix étrangères** (une en anglais) :

| Extrait du mot d’appel | Membre reconnu | Refus d’une bonne voix | Faux rattachement entre membres | Étrangers refusés |
| ---------------------- | -------------- | ---------------------- | ------------------------------- | ----------------- |
| 0,8 s (mot seul)       | 107 sur 111    | 4                      | **0**                           | 17 sur 17         |
| 3 s (confirmation)     | 29 sur 29      | 0                      | **0**                           | 4 sur 4           |

Aucun faux rattachement entre membres à tous les seuils essayés (0,35 à 0,50). Les quelques refus à 0,8 s sont rattrapés par la confirmation sur les premières secondes de la demande. Une voix étrangère obtient de 0,17 à 0,28, bien sous le seuil. Sur un vrai miroir (micro intégré à la webcam), la voix d’un membre mémorisé obtient de 0,41 à 0,49, et une autre personne présente dans la pièce n’ouvre pas la conversation à sa place.

Ces voix de démonstration sont des adultes bien distincts : chaque foyer peut resserrer le seuil et l’écart dans les réglages avancés si des proches se ressemblent.
