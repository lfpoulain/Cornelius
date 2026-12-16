# Ouverture et présence

Cette page explique comment une conversation avec Cornelius commence, ce qui la fait durer et ce qui la termine. Elle s’adresse à la personne qui règle le miroir pour la maison. Tous les réglages cités se trouvent dans l’administration, rubrique **Quand il écoute**, sauf mention contraire.

## Deux questions pour ouvrir la conversation

La carte **Quand il écoute → Ouverture de la conversation** pose deux questions indépendantes.

**Ce qui l’ouvre :**

- **La présence** : dès qu’une personne s’arrête devant le miroir.
- **Le regard** : quand une personne regarde franchement le miroir. C’est le choix le plus discret.
- **« Cornelius »** : seulement quand on dit « Cornelius », entendu sur l’ordinateur du miroir. Ce choix demande un modèle à installer (voir [Le mot d’appel](mot-d-appel.md)).

**Qui peut l’ouvrir :**

- **Tout le monde** : un membre du foyer ou un visiteur.
- **Les membres du foyer** demande une personne reconnue. La présence et le regard utilisent le visage. Avec « Cornelius », une voix mémorisée peut également servir.

Au premier démarrage, Cornelius s’ouvre au **regard**, pour **tout le monde**.

Chaque choix est enregistré dès le clic. Sous les deux questions, un résumé dit en une phrase ce que fera Cornelius et si la caméra reste allumée en veille. Un avertissement apparaît quand le choix ne peut pas fonctionner pour l’instant : service caméra (perception) arrêté, mot « Cornelius » pas encore prêt, ou aucune personne reconnaissable avec les options choisies.

## Les six combinaisons

| Ce qui l’ouvre | Qui peut l’ouvrir | Ce que fait Cornelius | Caméra en veille |
| --- | --- | --- | --- |
| La présence | Tout le monde | Il parle à toute personne qui s’arrête devant le miroir. | Allumée |
| La présence | Les membres du foyer | Il attend de reconnaître un membre du foyer devant le miroir. | Allumée |
| Le regard | Tout le monde | Il répond quand quelqu’un regarde le miroir. | Allumée |
| Le regard | Les membres du foyer | Il répond quand un membre du foyer reconnu regarde le miroir. | Allumée |
| « Cornelius » | Tout le monde | Le mot ouvre la conversation pour toute personne. | Éteinte, ou allumée avec la reconnaissance |
| « Cornelius » | Les membres du foyer | Par défaut, il faut une personne devant la caméra et un visage ou une voix reconnus. | Allumée par défaut |

### Garder la caméra éteinte en veille

Pour simplement dire « Cornelius », choisissez **Tout le monde** et laissez la reconnaissance par caméra décochée. Aucune empreinte vocale à fournir. La caméra peut encore servir pendant la conversation pour la [vision locale](vision-locale.md) ou pour confirmer une voix.

Dans **Quand il écoute → Ouverture de la conversation**, choisissez **« Cornelius »** puis activez **Allumer la caméra seulement quand Cornelius entend son nom** pour garder la caméra éteinte en veille, même avec la reconnaissance cochée. Si vous réservez l’ouverture aux membres, une voix reconnue ouvre immédiatement la conversation. Si la voix est inconnue, le miroir cherche un visage du foyer pendant six secondes. Sans identification, il retourne en veille.

Avec **La voix ouvre, la caméra confirme**, le prénom peut servir à l’accueil. Les données personnelles restent indisponibles jusqu’à la reconnaissance du visage. Voir [La reconnaissance de la voix](reconnaissance-de-la-voix.md#les-deux-modes).

## Reconnaître la personne pendant la conversation

Avec « Cornelius » pour tout le monde, une case supplémentaire apparaît : **Reconnaître la personne pendant la conversation**. Elle est décochée au départ.

Sauf avec le démarrage de la caméra au mot d’appel, cocher cette case laisse la caméra allumée en veille. Les images restent sur cet ordinateur. Le miroir cherche un seul visage connu pendant les 8 secondes qui suivent la première image valide, au plus tard 15 secondes après l’ouverture. Une caméra qui se reconnecte une minute plus tard ne peut donc plus rattacher un profil à cette conversation.

Si une personne est reconnue à temps, ses sources, sa mémoire, ses agents et Home Assistant quand il est réservé aux personnes reconnues rejoignent la conversation. Sinon, la conversation reste celle du foyer. À la fin de la conversation, le profil est retiré.

Avec la présence pour tout le monde, la reconnaissance se fait aussi en cours de route : la conversation s’ouvre pour une personne inconnue, puis les informations de la personne s’ajoutent dès qu’elle est reconnue, sans rouvrir la conversation.

Avec le regard, la personne est en général reconnue avant l’ouverture. Si une autre personne est reconnue pendant la conversation, celle-ci se ferme puis se rouvre pour la nouvelle personne, selon les règles d’ouverture habituelles.

Pour vérifier un visage mémorisé, choisissez **Tester la reconnaissance** dans **Membres du foyer**. Le lien mène à **Caméra et reconnaissance → Exigence de la reconnaissance**. Cliquez sur **Tester en direct** pour allumer la caméra si nécessaire et voir les scores de ressemblance sans afficher la vidéo. **Arrêter le test** masque les scores. Réglez la sensibilité au regard dans **Caméra et reconnaissance → Détection du regard** (voir [L’administration](../utilisation/administration.md)).

## Ce qui termine la conversation

Selon ce qui l’a ouverte :

- **La présence** : la conversation reste ouverte tant que la personne est là, même sans regarder le miroir. Elle se ferme quand le départ est confirmé.
- **Le regard** : la conversation se ferme aussi quand la personne ne regarde plus le miroir pendant le délai **Terminer après la perte du regard**. Une réponse de Cornelius en cours repousse cette fin, pour ne pas le couper au milieu d’une phrase ; la parole de la personne, elle, ne la repousse pas : parler à quelqu’un d’autre en détournant les yeux, ou de loin, laisse la conversation se fermer. La personne reste reconnue ; un nouveau regard confirmé rouvre la conversation.
- **« Cornelius » pour les membres du foyer** : avec la caméra en veille allumée, la conversation se ferme au départ confirmé. Avec la caméra démarrée au mot d’appel, elle suit la fin sur silence.
- **« Cornelius » pour tout le monde** : la caméra ne sert pas à voir la personne partir, même allumée pour la reconnaissance. Seul un silence termine la conversation (voir « Fin de parole » plus bas). L’écoute du mot « Cornelius » reprend aussitôt pour la prochaine demande.

Si la présence ou le regard est nécessaire, la conversation se ferme aussi quand la caméra tombe en panne plus d’une seconde. Le [mode vie privée](#mode-vie-privée) peut également fermer la conversation.

## Délais de présence

Ouvrez **Caméra et reconnaissance → Délais de présence**. Les durées s’expriment en secondes. Saisissez 0 pour supprimer l’attente. Le bouton **Valeurs par défaut** rétablit les durées d’origine. Les valeurs s’appliquent dès l’enregistrement.

| Réglage | Par défaut | Plage | Effet |
| --- | --- | --- | --- |
| Confirmer une présence | 0,4 s | 0 à 5 s | Durée de détection continue avant de considérer qu’une personne est là. Évite de réagir à un passage très court. |
| Confirmer le regard | 0,35 s | 0 à 5 s | Durée du regard vers le miroir, une fois la présence établie, avant de considérer que la personne le regarde. |
| Confirmer un départ | 1,5 s | 0 à 30 s | Temps sans personne détectée avant de confirmer le départ. Un retour avant ce délai annule le départ. C’est aussi le temps laissé à la reconnaissance pour retrouver une personne dont le visage a été perdu. |
| Terminer après la perte du regard | 8 s | 0 à 60 s | Pendant une conversation, temps toléré sans visage détecté, et sans regard quand c’est le regard qui ouvre la conversation. S’il est plus long que la confirmation du départ, c’est lui qui compte pendant la conversation. |
| Garder l’identité sans nouvelle preuve | 8 s | 0 à 60 s | Temps pendant lequel une personne reconnue garde son profil quand son visage reste suivi sans être identifiable : tête tournée, trop loin, flou, ressemblance avec un proche. Une autre personne reconnue retire le profil tout de suite. |

Un délai de départ plus long évite les coupures quand la caméra perd brièvement un visage.

## Fin de parole

La carte **Quand il écoute → Fin de parole** ferme la conversation après un silence, même si la personne reste devant le miroir.

- Choix proposés : **Jamais**, 10 s, 20 s, 30 s, 1 min, 2 min et 5 min.
- Un autre délai se saisit dans **Réglage fin → Délai de silence (s)**, de 3 à 300 s. Enregistrer ce délai active la fin de parole.
- Par défaut, la fin de parole est désactivée (**Jamais**) et le délai préparé est de 20 s.
- Le délai repart chaque fois que la personne parle. Il attend aussi la fin de la réponse de Cornelius.

Avec « Cornelius » pour tout le monde, la fin de parole est toujours active : **Jamais** n’est pas disponible, puisque rien d’autre ne peut terminer la conversation.

La case **Fermer après la première réponse** (désactivée par défaut) donne une question et une réponse : la conversation se ferme 2 secondes après la fin de la première réponse de Cornelius. L’accueil (« Bonjour Prénom ») ne compte pas, seule une réponse à ce que la personne a dit ferme. Une réponse qui passe par un outil ou un agent attend la fin de la réponse complète. Si personne ne parle, seul le silence réglé au-dessus ferme la conversation.

La case **Fermer quand on dit merci** (désactivée par défaut) ferme la conversation quand la personne la clôt sans nouvelle demande : « merci », « merci, c’est tout », « c’est bon », « au revoir », « bonne nuit », « tu peux arrêter ». Cornelius répond d’une formule courte (« avec plaisir »), puis la conversation se ferme 2 secondes après la fin de sa réponse, et au plus tard 10 secondes après le mot de fin si Cornelius ne parle plus (une réponse qui tarde). Une réponse audible en cours n’est jamais coupée, et un outil ou une délégation en cours garde la conversation ouverte jusqu’à 30 secondes après le mot de fin. Sur un satellite, la fin de sa réponse est celle de la lecture : l’audio reçu plus vite qu’il n’est joué est compté, car la fermeture vide la file du satellite. Un bruit, une hésitation (« euh ») ou une confirmation (« non, c’est bon », « d’accord », « non merci », « non, rien d’autre », « très bien, merci », « ça marche ») entendus ensuite ne retiennent pas la conversation. Un « oui » qui répond à « Autre chose ? » la retient : la personne cherche sa demande. Quand le modèle ferme avec `conversation__end` avant que la phrase qui l’y a conduit ne soit transcrite, cette phrase, arrivée en retard, n’annule pas la fin. De même, une réponse à une question de Cornelius reste une réponse même si la transcription arrive après le début de la réponse suivante. Une vraie demande après le mot de fin (« merci… ah, et la météo de demain ? ») l’annule, même dite très vite : dès que Cornelius appelle un autre outil que `conversation__end`, la fin est oubliée, quel que soit le retard de la transcription. Cornelius y répond, et la conversation se termine ensuite comme d’habitude (silence, ou fin après la réponse si elle est cochée). Une phrase adressée à quelqu’un d’autre dans la pièce l’annule aussi ; c’est alors le silence réglé au-dessus qui ferme.

Le serveur reconnaît la fin dans la transcription de la phrase, quand elle n’est faite que d’une formule de fin ; le modèle peut aussi la reconnaître et appeler l’outil `conversation__end`. Le serveur laisse décider le modèle, qui a le contexte, dans trois cas : la phrase répond à une question de Cornelius (« ça va bien, merci » après « comment ça va ? », « oui merci »), une alarme sonne (« arrête », « c’est bon » l’arrêtent par `alarms__respond`), ou la phrase contient « ça va » (sauf « ça va aller »). Le réglage vaut à partir de la conversation suivante. Une fois la case cochée, le champ **Autres formules de fin** ajoute celles du foyer, une par ligne, 20 au plus, de 60 caractères au plus (« c’est bon Jarvis », « ciao ») : la phrase entière doit correspondre, à la ponctuation et à la casse près. La case est le champ `endWord` de l’état, réglé par `PATCH /api/admin/end-word` ; les formules sont le champ `endPhrases`, réglé par `PATCH /api/admin/end-word/phrases`.

Après une fin sur silence ou après la réponse, la conversation ne se rouvre pas toute seule devant la même personne. Pour reprendre : regarder à nouveau le miroir après avoir détourné les yeux, s’éloigner puis revenir, ou dire « Cornelius » si c’est lui qui ouvre la conversation.

## Mode vie privée

Le **Mode vie privée** de **Quand il écoute** est désactivé au départ. Activez-le pour bloquer l’ouverture d’une conversation quand la caméra du miroir détecte plusieurs personnes. Si la présence ou le regard est nécessaire, Cornelius termine aussi la conversation en cours.

Avec **« Cornelius »** pour tout le monde ou la caméra allumée seulement au mot d’appel, la conversation en cours se ferme si elle est associée à un profil et que la caméra voit plusieurs personnes. La caméra doit être allumée pour détecter le groupe. Ce mode ne filtre pas les voix et ne ferme pas la conversation d’un satellite.

## Arrêter et reprendre à la main

Le panneau **Conversation**, en haut de chaque page de l’administration, propose **Arrêter la session** pendant une conversation. L’arrêt suspend le démarrage automatique : plus aucune conversation ne s’ouvre, même après un redémarrage de Cornelius.

Pour reprendre :

- **Démarrer la session** dans le même panneau réactive le démarrage automatique, selon l’ouverture choisie ;
- dire « Cornelius », quand le mot d’appel est prêt, vaut aussi une demande explicite et lève l’arrêt.

**Bloquer les services IA**, dans ce même panneau quand il est affiché en entier (rubrique **Quand il écoute**), coupe et interdit toute conversation tant qu’il n’est pas levé (voir [L’administration](../utilisation/administration.md)).

## Micro gardé prêt (bêta)

Dans **Micro et haut-parleurs → Micro gardé prêt**, activez **Garder le micro prêt** pour dire « Cornelius, allume la lumière » d’une traite, ou pour parler dès que la caméra vous voit. Cette fonction expérimentale est désactivée au départ. La réponse peut arriver plus tard que si vous attendez l’ouverture pour parler.

Le navigateur du miroir garde alors en mémoire, sur l’ordinateur, la seconde qui précède l’ouverture et ce qui est dit pendant l’ouverture (16 secondes au plus). Ce son n’est envoyé à la conversation qu’une fois celle-ci ouverte. Si la conversation ne s’ouvre pas, rien ne part. Sans ce réglage, ce qui est dit avant que la conversation soit prête n’est pas entendu. Pour ne pas laisser la conversation en retard sur vous, les blancs de cet enregistrement (l’attente de l’ouverture, les pauses longues) sont raccourcis à 0,15 seconde jusqu’à rattraper le direct ; la parole, elle, n’est jamais accélérée.

## Accueil et son d’ouverture

**Quand il écoute → Accueil à l’ouverture** choisit ce que Cornelius dit en premier quand il reconnaît la personne :

- **« Bonjour » et le prénom** (par défaut) : toujours la même phrase, par exemple « Bonjour Sacha. » ;
- **Accueil libre** : une courte salutation dans le ton choisi dans « Personnaliser Cornelius » (voir [La personnalité](personnalite.md)) ;
- **Pas d’accueil** : Cornelius attend que la personne parle la première.

Sans personne reconnue, il ne salue jamais. Quand la conversation s’ouvre avec « Cornelius », la personne a déjà formulé sa demande : reconnue, elle est appelée par son prénom, sans salutation.

Dans **Micro et haut-parleurs → Son d’ouverture**, choisissez un son dans la liste pour l’enregistrer et l’entendre sur l’appareil qui affiche l’administration. **Écouter** le rejoue. Sur le miroir, après activation de la voix, ce son marque l’ouverture de chaque conversation, avant même que Cornelius soit prêt à écouter. Choisissez **Aucun son** pour retrouver le réglage d’origine.

## Voir aussi

- [Le mot d’appel](mot-d-appel.md)
- [La mémoire](memoire.md)
- [La vision locale](vision-locale.md)
- [Le miroir](../utilisation/miroir.md)
- [L’administration](../utilisation/administration.md)
- [Premier démarrage](../installation/premier-demarrage.md)
- [Confidentialité](../reference/confidentialite.md)
