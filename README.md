# node_webcam_face_recognition

Repère en direct les visages filmés par la webcam, les entoure à l'écran et affiche le prénom des personnes enregistrées.

## Démarrer

Il faut Node.js 22 ou plus récent. OpenCV est fourni en WebAssembly : il n'y a rien à compiler.

```sh
npm install
npm start
```

Ouvrir ensuite <http://localhost:3000> et autoriser la caméra.

| Commande | Effet |
|---|---|
| `npm start` | Lance le serveur |
| `npm run dev` | Relance le serveur à chaque modification |
| `npm test` | Lance les tests |

Les variables `PORT` (3000 par défaut) et `HOST` (`localhost` par défaut) changent l'adresse d'écoute. `PEOPLE_FILE` change le fichier des personnes enregistrées (`data/people.json` par défaut). Hors de `localhost`, les navigateurs n'ouvrent la caméra que sur une page en HTTPS.

## Enregistrer une personne

1. Placer une seule personne devant la caméra, de face et bien éclairée.
2. Saisir son prénom, puis cliquer sur **Enregistrer ce visage**. La page fait trois prises.
3. Son prénom s'affiche au-dessus de l'ellipse. Les autres visages portent la mention « Inconnu ».

Si une personne est mal reconnue, l'enregistrer de nouveau avec le même prénom, par exemple avec des lunettes ou un autre éclairage : les prises s'ajoutent, et les 12 dernières sont gardées.

### Données personnelles

L'empreinte d'un visage est une donnée biométrique. Demander l'accord de chaque personne avant de l'enregistrer.

- Le serveur garde le prénom et des empreintes (128 nombres par prise), jamais les photos.
- Tout est dans `data/people.json`, un fichier non chiffré, lisible par le seul utilisateur qui lance le serveur et ignoré par git.
- Les empreintes ne sont jamais envoyées à la page.
- **Effacer** retire une personne, **Tout effacer** vide le fichier.

La reconnaissance peut se tromper, et une photo suffit à la duper. Ne pas l'utiliser pour contrôler un accès.

## Fonctionnement

1. La page réduit l'image de la webcam à 640 pixels au plus et l'envoie au serveur en JPEG par Socket.IO.
2. Le serveur cherche les visages avec OpenCV et le modèle YuNet, puis renvoie leurs positions.
3. Une fois par seconde, si des personnes sont enregistrées, il calcule aussi l'empreinte de chaque visage avec le modèle SFace et la compare aux empreintes connues.
4. La page suit chaque visage d'une analyse à l'autre, ce qui donne un tracé fluide et un prénom stable.

Les images de la caméra sont traitées en mémoire et ne sont jamais écrites sur le disque.

| Fichier | Rôle |
|---|---|
| `server.js` | Démarrage et arrêt |
| `src/app.js` | Serveur web et échanges Socket.IO |
| `src/detector.js` | Détection des visages |
| `src/recognizer.js` | Calcul des empreintes |
| `src/people.js` | Personnes enregistrées et comparaison |
| `public/app.js` | Caméra, échanges et dessin |
| `public/tracker.js` | Suivi et lissage des visages |
| `models/` | Modèles YuNet et SFace |

## Échanges entre la page et le serveur

La page envoie un événement Socket.IO et attend la réponse du serveur. Les images sont encodées en JPEG, PNG ou WebP.

```js
const { faces, error } = await socket.timeout(5000).emitWithAck('identify', image);
```

| Événement | Données | Réponse en cas de succès |
|---|---|---|
| `frame` | image | `faces`, sans les prénoms |
| `identify` | image | `faces`, avec `name` |
| `people:add` | prénom, image | objet vide |
| `people:remove` | prénom | objet vide |
| `people:clear` | aucune | objet vide |

Le serveur envoie aussi `people`, la liste des prénoms, à la connexion et après chaque changement.

`faces` contient un élément par visage, ou une liste vide :

```json
{ "faces": [{ "x": 0.35, "y": 0.12, "width": 0.18, "height": 0.22, "score": 0.93, "name": "Ana" }] }
```

`x` et `y` désignent le coin supérieur gauche du visage. Les positions et les tailles sont des proportions de l'image : multiplier par sa largeur ou sa hauteur donne des pixels. Un visage coupé par le bord peut dépasser légèrement de l'intervalle 0 à 1. `score` est la confiance du modèle, de 0 à 1. `name` vaut `null` pour un inconnu.

En cas d'échec, la réponse contient seulement `error`, avec un message. Le serveur analyse une image à la fois par client et refuse celles qui arrivent avant la fin de l'analyse. Un message de plus de 1 Mo coupe la connexion.

## Réglages

| Constante | Fichier | Valeur | Effet |
|---|---|---|---|
| `SCORE_THRESHOLD` | `src/detector.js` | 0,8 | Plus haut : moins de fausses détections, mais plus de visages manqués |
| `SAME_PERSON_THRESHOLD` | `src/people.js` | 0,363 | Plus haut : moins de confusions entre personnes, mais plus d'« Inconnu » |
| `MAX_SIDE` | `src/detector.js` et `public/app.js` | 640 | Plus bas : plus rapide, mais les petits visages sont moins bien vus |
| `MIN_INTERVAL_MS` | `public/app.js` | 100 | Délai minimal entre deux images envoyées |
| `IDENTIFY_INTERVAL_MS` | `public/app.js` | 1000 | Délai entre deux reconnaissances |
| `SMOOTHING_MS` | `public/tracker.js` | 80 | Plus haut : tracé plus doux, mais plus en retard |
| `JPEG_QUALITY` | `public/app.js` | 0,7 | Qualité des images envoyées |

L'analyse occupe le serveur pendant toute sa durée, soit environ 70 ms par image de 640 × 480 sur un Mac M4 Pro. La reconnaissance ajoute environ 115 ms par visage. Les visiteurs simultanés se partagent donc cette capacité.

## Utiliser depuis un autre appareil

`HOST=0.0.0.0 npm start` rend le serveur accessible sur le réseau. Pour que la caméra s'ouvre, il faut aussi placer devant lui un proxy HTTPS qui laisse passer les WebSockets. Le serveur n'a pas d'authentification : toute personne qui connaît l'adresse peut l'utiliser, voir les prénoms et effacer la liste. Le proxy doit transmettre l'en-tête `Host` d'origine, sinon le serveur refuse la connexion.

## En cas de problème

| Symptôme | Solution |
|---|---|
| « L'accès à la caméra a été refusé » | Autoriser la caméra dans les réglages du site, puis cliquer sur Démarrer. Sur macOS, vérifier aussi Réglages Système > Confidentialité et sécurité > Caméra |
| « La caméra est déjà utilisée » | Fermer l'autre application qui s'en sert |
| « La caméra demande une adresse en https:// » | Ouvrir la page sur `http://localhost:3000` |
| « Connexion au serveur… » reste affiché | Vérifier que `npm start` tourne toujours |
| « Le port 3000 est déjà utilisé » | Lancer `PORT=3001 npm start` |
| « Le fichier … est illisible » au démarrage | Corriger `data/people.json`, ou le supprimer pour repartir d'une liste vide |
| Avertissement `setPreferableTarget` au démarrage | Message d'OpenCV 5, sans effet sur la détection |

## Sources

- Détection : [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet), licence MIT (`models/LICENSE-yunet`).
- Reconnaissance : [SFace](https://github.com/opencv/opencv_zoo/tree/main/models/face_recognition_sface), licence Apache 2.0 (`models/LICENSE-sface`).
- Photos de test : portraits des astronautes Eileen Collins et Neil Armstrong (1958 et 1964), domaine public, NASA et Wikimedia Commons.
