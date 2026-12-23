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

## Sources

- Modèle : [YuNet](https://github.com/opencv/opencv_zoo/tree/main/models/face_detection_yunet), licence MIT (`models/LICENSE`).
- Photo de test : portrait de l'astronaute Eileen Collins, NASA, domaine public.
