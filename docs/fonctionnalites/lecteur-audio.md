# Le lecteur audio

Cette page décrit l’écoute d’une radio, d’un podcast ou d’un son sur le miroir : ce qu’il faut installer, les phrases à dire et ce que fait le son pendant une conversation. Elle s’adresse à toute la famille ; les développeurs de modules trouveront le contrat dans la [référence](../modules/reference.md#loutil-de-lecture).

## Ce qu’il faut

Pour écouter une station, ouvrez [Installer des modules](../modules/README.md#installer-des-modules), installez [Radio](https://github.com/lfpoulain/cornelius-modules/blob/main/radio/README.md) et redémarrez Cornelius. Renseignez la clé de l’annuaire et ajoutez une source. Les flux directs nécessitent Cornelius 0.4.1 ou plus récent. La lecture HLS nécessite 0.5.0 ou plus récent. Un podcast demande un module qui fournit ses épisodes.

Le son sort du haut-parleur choisi pour la voix (**Le miroir → Micro et haut-parleurs** dans l’administration). Le navigateur du miroir doit avoir été autorisé une fois avec **Activer la voix** : sans ce geste, il refuse de jouer un son, et Cornelius le dit.

## Les phrases

| Vous dites | Cornelius |
| --- | --- |
| « Mets France Inter », « lance le dernier épisode de … » | Demande le flux au module, puis le joue sur le miroir. Il ne dit que ça joue qu’une fois le son arrivé |
| « Arrête la musique », « coupe la radio » | Arrête la lecture |
| « Remets la radio », « reprends » | Relance la dernière lecture |
| « Plus fort », « moins fort », « mets le son à 4 » | Règle le volume de la lecture, de 0 à 10 (6 au départ) |

Une nouvelle demande remplace ce qui joue : il n’y a qu’une lecture à la fois.

## Sur le miroir

En haut à gauche, un bandeau montre ce qui joue : le logo s’il y en a un, l’état (« En direct », « Lecture », « Connexion… »), le titre et sa précision (pour une radio en HLS qui l’annonce, le morceau en cours : « Debussy – Clair de lune »), et un bouton **Arrêter** pour un miroir tactile. Le son continue sous l’écran de veille.

## Pendant une conversation

Pour que Cornelius vous entende, et que vous l’entendiez :

| Moment | Radio en direct | Podcast, son |
| --- | --- | --- |
| Cornelius écoute ou réfléchit | Le son descend à 15 % | En pause |
| Cornelius parle | Coupé, le flux continue (pas de retard au retour) | En pause |
| Une alarme sonne | Coupé | En pause |
| La conversation est finie | Le volume revient | La lecture reprend |

Une conversation tenue par un **satellite** dans une autre pièce ne change rien au miroir. Le mot « Cornelius » reste écouté pendant la musique : le navigateur retire du micro, par l’annulation d’écho, une partie de ce que joue le miroir. Plus la musique est forte, plus « Cornelius » risque de ne pas être entendu : gardez un volume modéré, ou approchez-vous et parlez distinctement ; la mesure est décrite dans [Mot d’appel et musique](../developpement/mesure-mot-appel-musique.md).

## Sur une enceinte de Home Assistant

Le lecteur peut jouer sur une enceinte de Home Assistant (Sonos, Google Cast…) plutôt que sur le haut-parleur du miroir :

1. Dans **Modules → Home Assistant → Médias**, cochez l’enceinte et enregistrez.
2. Dans **Enceintes du lecteur**, donnez-lui une pièce (« cuisine ») et, si vous voulez, faites-en la sortie par défaut. Sans réglage, le miroir joue, comme avant.
3. Dites « mets France Inter dans la cuisine ». Sans pièce, la lecture va sur la sortie par défaut ; « sur le miroir » ramène la lecture au miroir.

Seules les enceintes cochées sont proposées. La restriction aux personnes reconnues s’applique aussi à la lecture. Cornelius attend que Home Assistant signale la lecture avant de la confirmer. Le bandeau du miroir indique le programme et la pièce.

Pendant une conversation ou une annonce, Cornelius baisse temporairement le son de l’enceinte. Si vous demandez « Mets le volume de la cuisine à 25 % », l’enceinte conserve ce réglage une fois la conversation terminée. « Plus fort » et « moins fort » partent du volume d’avant la baisse. « Arrête la musique » arrête la lecture.

Cornelius ne suit pas l’état réel de l’enceinte : si elle s’arrête seule, ou joue autre chose depuis son application, il la croit toujours sur sa lecture, et « arrête la musique » couperait alors ce qu’elle joue.

Un flux HLS (`.m3u8`) reste sur le miroir, car la plupart des enceintes ne le lisent pas, sauf si le module donne aussi une adresse directe du même programme (`directUrl`). Cornelius le dit dans sa réponse. Une seule enceinte joue à la fois.

## Ce qui n’est pas encore possible

- Les **satellites** ne diffusent pas la musique. Demandez la lecture depuis le miroir.
- Les listes de lecture m3u et pls, ainsi que les flux HLS chiffrés ou utilisant des variables. Le miroir lit les autres flux HLS dont le chemin se termine par `.m3u8`.
- Plusieurs lectures en même temps.

## Si rien ne joue

| Ce qui se passe | Que faire |
| --- | --- |
| « Son bloqué par le navigateur » | Touchez le miroir ou utilisez **Activer la voix**, puis redemandez |
| « Flux introuvable », « Le flux est injoignable » | Le service du module ne répond pas ; réessayez plus tard ou signalez-le à l’auteur du module |
| « Liste de lecture non prise en charge » | Le module fournit une liste au lieu d’un flux : à corriger dans le module |
| « Flux chiffré (EXT-X-KEY) non pris en charge » | Ce service protège sa diffusion HLS : le miroir ne peut pas la lire |
| « Format audio illisible par le miroir » | Les morceaux du flux HLS ne se décodent pas dans ce navigateur : signalez le poste à l’auteur du module |
| « Le miroir n’est pas connecté » | Ouvrez la page du miroir |

Chaque lecture laisse une trace dans **Journal**, origine « Lecteur audio » : la demande, le début, l’échec éventuel et l’arrêt, avec le nom du service seulement.

## Confidentialité

Le serveur ouvre le flux et le transmet au miroir : le navigateur du miroir ne contacte jamais le service de la radio. Sur une enceinte de Home Assistant, c’est différent : l’adresse du flux part à Home Assistant, et c’est l’enceinte qui contacte le service de la radio, hors du relais du miroir. Seule une adresse `https` publique est envoyée : juste avant l’envoi, Cornelius applique les règles du relais (https, sans identifiants, ni réseau local ni la machine elle-même), à l’adresse du flux comme à son adresse directe. Pour un flux HLS, le serveur lit aussi la liste et chacun de ses morceaux ; le miroir ne voit que des adresses du serveur. Le service voit l’adresse de votre connexion à Internet, comme pour tout module. Rien de ce que vous écoutez n’est envoyé au modèle de langage, en dehors du titre rendu par l’outil.

## Voir aussi

- [Le miroir](../utilisation/miroir.md)
- [Les modules](../modules/README.md)
- [Le mot d’appel](mot-d-appel.md)
