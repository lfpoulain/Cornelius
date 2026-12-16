# La vision locale

Vous pouvez montrer une tasse au miroir, demander sa couleur ou faire lire l’étiquette d’une boîte à Cornelius. **Modules → Vision** règle cette fonction pour tout le foyer.

## Le principe

Le modèle [LFM3-VL-2B de Liquid AI](https://huggingface.co/LiquidAI/LFM3-VL-2B-ONNX) analyse l’image sur l’ordinateur du miroir. L’image reste locale. Le texte de la description rejoint la conversation et peut donc être transmis au [fournisseur de conversation](fournisseur-vocal.md).

La reconnaissance des personnes fonctionne séparément. La caméra d’un satellite compatible sert uniquement à l’identification. Sur un [Raspberry Pi](../installation/raspberry-pi.md), la reconnaissance des personnes reste disponible et le module **Vision** est masqué.

## Installer et activer le modèle

1. Dans **Modules → Vision**, cliquez sur **Installer la vision…** si le modèle manque.
2. Vérifiez la taille à télécharger et le réglage qui sera appliqué à tous les profils. Cliquez sur **Installer**. Vous pouvez quitter la page pendant le téléchargement.
3. Une fois le modèle installé, réglez **Quand regarder**. Le service caméra charge le modèle automatiquement lorsque la vision est activée.

En cas d’échec, **Réessayer** reprend l’installation en conservant les fichiers déjà vérifiés. Utilisez **Détails techniques → Vérifier les fichiers** pour contrôler une installation existante.

**Après une mise à jour depuis LFM2.5**, Cornelius conserve la caméra, le mode de vision et le choix de calcul. Si LFM3 n’est pas encore installé, cliquez sur **Installer la vision…**. En attendant, Cornelius ne demande aucune description. Les anciens fichiers restent sur le disque et ne sont plus chargés.

## Quand Cornelius regarde

- **Au début et sur demande** est le réglage par défaut. Cornelius regarde une seconde après le début de la conversation, puis à chaque nouvelle question visuelle. Vous pouvez tourner la tête pour lui montrer quelque chose.
- **Uniquement sur demande** réserve la capture aux questions sur ce que voit le miroir.
- **Jamais** désactive la description de scène tout en conservant la reconnaissance des personnes.

Au début de la conversation, Cornelius reçoit en silence deux ou trois phrases sur le premier plan, les vêtements, les gestes, les objets montrés et les textes lisibles. Il utilise ces détails quand ils aident à répondre. La description ne sert pas à déterminer l’identité des personnes.

Vous pouvez changer de mode sans interrompre une conversation. Si le nouveau choix nécessite de charger le modèle, le module l’indique et attend la fin de la conversation. La vision sera alors disponible pour la prochaine demande une fois le modèle prêt.

## Calcul sur la carte graphique ou le processeur

Laissez **Modules → Vision → Détails techniques → Calcul** sur **Automatique** pour privilégier la carte graphique si elle est compatible. Vous pouvez aussi imposer un mode de calcul.

| Calcul | Fichiers à télécharger | Conditions |
| --- | --- | --- |
| **Processeur** | Environ 1,7 Go | Encodeur q8 et décodeur q4 |
| **Carte graphique** | Environ 3,9 Go | Encodeur et décodeur fp16, avec un [moteur GPU compatible](../installation/gpu.md) |

Changer ce réglage ne télécharge rien. Si les fichiers de la version choisie manquent, revenez en haut de la carte **Vision** et cliquez sur **Installer la vision…**. Vous pouvez aussi revenir à la version déjà installée.

Sur le processeur, la vision utilise par défaut la moitié des cœurs, avec un minimum de 2 fils de calcul et un maximum de 8. La variable `CORNELIUS_VISION_THREADS` permet d’en choisir de 1 à 32.

### Installation en ligne de commande

Les fichiers et leur licence se trouvent dans `models/lfm3-vl-2b/`. Depuis le dossier de Cornelius, vous pouvez les préparer avant de démarrer le serveur. Si celui-ci est déjà lancé, redémarrez-le après l’installation manuelle. Le réglage fait dans l’administration reste prioritaire. Remplacez `auto` par `cpu` ou `gpu` si vous avez imposé un calcul.

Sous Linux

```sh
.venv/bin/python perception/download_models.py --vision-only --device auto
```

Sous Windows

```powershell
.venv\Scripts\python perception\download_models.py --vision-only --device auto
```

## Poser une question sur ce qu’il voit

Demandez « De quelle couleur est ma tasse ? » ou « Tu peux lire ce qui est écrit sur cette boîte ? ». Cornelius prend alors une nouvelle image et transmet au modèle une question précise. Si vous demandez « Et sa couleur ? », il reformule la question en précisant que vous parlez de la tasse. Une demande générale comme « Regarde » devient « Que vois-tu devant le miroir ? ».

Le modèle ne répond qu’à la question posée, sans inventaire de toute la scène. Si le détail est absent, caché, illisible ou ambigu, il le dit au lieu d’inventer. Cornelius peut alors demander de montrer l’objet plus clairement.

Pour une question de suivi sur la même image, Cornelius peut répondre avec ce qu’il a déjà reçu. Pour vérifier un changement ou un détail manquant, il reprend une image.

Une question posée pendant l’analyse du début de la conversation la remplace. Une seule question visuelle est traitée à la fois.

## Les délais

Ces délais sont fixés dans `server/vision.ts` :

- **1 seconde** : délai avant l’analyse du début de la conversation, une fois par conversation. C’est le moment où elle part, pas sa durée.
- **10 secondes** : durée de validité d’une description. Plus ancienne, elle est écartée.
- **10 secondes** : attente maximale d’une réponse à une question. Au-delà, Cornelius dit que la vision n’a pas pu répondre.
- **3 secondes** : avec « Cornelius » pour tout le monde, temps laissé à la caméra pour s’allumer et donner sa première image (voir la section suivante).

Une description est aussi écartée si la conversation change entre-temps : autre personne reconnue, regard perdu quand c’est le regard qui ouvre la conversation, fin de la conversation. Une analyse lente ne bloque ni la présence ni la voix.

## Avec « Cornelius » pour tout le monde

Quand la conversation s’ouvre au mot « Cornelius » pour tout le monde, la caméra reste éteinte en veille (voir [Ouverture et présence](ouverture-et-presence.md)). Si la vision est active, la caméra s’allume seulement pendant la conversation, puis s’éteint à sa fin. Avec **Jamais** et sans reconnaissance de la personne, elle reste éteinte même pendant la conversation.

La rubrique **Mise en route** demande donc de choisir une caméra dès que la vision est active, même dans ce cas.

## Vérifier que la vision fonctionne

La carte **État du système → Description de la scène** montre, sans rien modifier :

- l’état de l’installation ou, une fois le modèle installé, le réglage **Quand regarder**, l’état du modèle et celui du service caméra ;
- le moteur de calcul réellement utilisé, par exemple « GPU CUDA » ou « CPU » ;
- la durée de la dernière analyse, l’heure de la dernière demande et de la dernière image ;
- la dernière description, et les dix dernières analyses avec leur question, leur durée et leur résultat (« réussie », « échouée », « indisponible », « remplacée »).

Cet historique reste en mémoire et disparaît au redémarrage. Il n’est pas enregistré dans la base.

La carte **Modules → Vision → Détails techniques** reprend l’état du modèle, la version installée (GPU fp16 ou CPU q4 / q8) et le dernier message du service caméra.

Chaque analyse est aussi notée dans le journal des mesures, avec sa durée ou la raison de son échec, jamais la question ni la description. La commande suivante en donne la médiane, le p95 et les causes d’échec les plus fréquentes, séparément pour l’analyse du début et les questions :

```sh
npm run mesures
```

Pour vérifier la caméra et les modèles sans lancer le serveur, `perception/worker.py --check` contrôle les fichiers ; ajoutez `--with-vision` pour charger vraiment le modèle (plus lent).

```sh
.venv/bin/python perception/worker.py --check --with-vision
```

```powershell
.venv\Scripts\python perception\worker.py --check --with-vision
```

Si une question échoue souvent par dépassement du délai, vérifiez le moteur réellement utilisé et essayez la [carte graphique](../installation/gpu.md) si votre ordinateur le permet.

## Limites

- La qualité dépend de la lumière, de la distance et du modèle. Les petits textes restent difficiles à lire.
- Le modèle peut se tromper. Cornelius doit dire quand il n’est pas sûr, mais une erreur reste possible.
- La description de scène sert pendant la conversation vocale.

## Voir aussi

- [Ouverture et présence](ouverture-et-presence.md)
- [La carte graphique](../installation/gpu.md)
- [L’administration](../utilisation/administration.md)
- [Dépannage](../utilisation/depannage.md)
- [Confidentialité](../reference/confidentialite.md)
- [Licences](../reference/licences.md)
