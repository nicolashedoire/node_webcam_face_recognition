# node_webcam_face_recognition

Détecte en direct les visages filmés par la webcam et les entoure à l'écran.

Le projet repère la présence de visages. Il n'identifie pas les personnes.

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

Les variables `PORT` (3000 par défaut) et `HOST` (`localhost` par défaut) changent l'adresse d'écoute. Hors de `localhost`, les navigateurs n'ouvrent la caméra que sur une page en HTTPS.

## Fonctionnement

1. La page réduit l'image de la webcam à 640 pixels au plus et l'envoie au serveur en JPEG par Socket.IO.
2. Le serveur cherche les visages avec OpenCV et le modèle YuNet, puis renvoie leurs positions.
3. La page dessine une ellipse sur chaque visage, puis envoie l'image suivante.

Les images sont traitées en mémoire et ne sont jamais écrites sur le disque.

| Fichier | Rôle |
|---|---|
| `server.js` | Démarrage et arrêt |
| `src/app.js` | Serveur web et échanges Socket.IO |
| `src/detector.js` | Détection des visages |
| `public/` | Page web |
| `models/` | Modèle YuNet |

## Échanges entre la page et le serveur

La page envoie l'événement Socket.IO `frame` avec une image encodée (JPEG, PNG ou WebP) et attend la réponse du serveur :

```js
const { faces, error } = await socket.timeout(5000).emitWithAck('frame', image);
```

En cas de succès, `faces` contient un élément par visage, ou une liste vide :

```json
{ "faces": [{ "x": 0.35, "y": 0.12, "width": 0.18, "height": 0.22, "score": 0.93 }] }
```

`x` et `y` désignent le coin supérieur gauche du visage. Les positions et les tailles sont des proportions de l'image : multiplier par sa largeur ou sa hauteur donne des pixels. Un visage coupé par le bord peut dépasser légèrement de l'intervalle 0 à 1. `score` est la confiance du modèle, de 0 à 1.

En cas d'échec, la réponse contient seulement `error`, avec un message. Le serveur analyse une image à la fois par client et refuse celles qui arrivent avant la fin de l'analyse. Un message de plus de 1 Mo coupe la connexion.

## Réglages

| Constante | Fichier | Valeur | Effet |
|---|---|---|---|
| `SCORE_THRESHOLD` | `src/detector.js` | 0,8 | Plus haut : moins de fausses détections, mais plus de visages manqués |
| `MAX_SIDE` | `src/detector.js` et `public/app.js` | 640 | Plus bas : plus rapide, mais les petits visages sont moins bien vus |
| `MIN_INTERVAL_MS` | `public/app.js` | 100 | Délai minimal entre deux images envoyées |
| `JPEG_QUALITY` | `public/app.js` | 0,7 | Qualité des images envoyées |

L'analyse occupe le serveur pendant toute sa durée, soit environ 70 ms par image de 640 × 480 sur un Mac récent. Les visiteurs simultanés se partagent donc cette capacité.

## Utiliser depuis un autre appareil

`HOST=0.0.0.0 npm start` rend le serveur accessible sur le réseau. Pour que la caméra s'ouvre, il faut aussi placer devant lui un proxy HTTPS qui laisse passer les WebSockets. Le serveur n'a pas d'authentification : toute personne qui connaît l'adresse peut l'utiliser.

## En cas de problème

| Symptôme | Solution |
|---|---|
| « L'accès à la caméra a été refusé » | Autoriser la caméra dans les réglages du site, puis cliquer sur Démarrer. Sur macOS, vérifier aussi Réglages Système > Confidentialité et sécurité > Caméra |
| « La caméra est déjà utilisée » | Fermer l'autre application qui s'en sert |
| « La caméra demande une adresse en https:// » | Ouvrir la page sur `http://localhost:3000` |
| « Connexion au serveur… » reste affiché | Vérifier que `npm start` tourne toujours |
| « Le port 3000 est déjà utilisé » | Lancer `PORT=3001 npm start` |
| Avertissement `setPreferableTarget` au démarrage | Message d'OpenCV 5, sans effet sur la détection |

## Sources

- Modèle : [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet), licence MIT (`models/LICENSE`).
- Photo de test : portrait de l'astronaute Eileen Collins, NASA, domaine public.
