const SMOOTHING_MS = 80;
const MAX_MISSES = 3;
const MAX_UNKNOWN = 3;
const BOX = ['x', 'y', 'width', 'height'];

/** Suit chaque visage d'une image à l'autre, pour un tracé fluide et un prénom stable. */
export function createTracker() {
  let tracks = [];

  return {
    /** Prend les visages d'une nouvelle analyse. `name` n'est présent qu'après une identification. */
    update(faces) {
      const free = new Set(tracks);
      const pairs = tracks
        .flatMap((track) => faces.map((face) => ({ track, face, gap: distance(track.target, face) })))
        .filter(({ gap }) => gap < 1)
        .sort((a, b) => a.gap - b.gap);

      const matches = new Map();
      for (const { track, face } of pairs) {
        if (!free.has(track) || matches.has(face)) continue;
        free.delete(track);
        matches.set(face, track);
      }

      for (const track of free) track.misses += 1;
      for (const face of faces) {
        let track = matches.get(face);
        if (!track) {
          track = { shown: pickBox(face), name: undefined, unknown: 0 };
          tracks.push(track);
        }
        track.target = pickBox(face);
        track.misses = 0;
        if (face.name !== undefined) rename(track, face.name);
      }
      tracks = tracks.filter((track) => track.misses < MAX_MISSES);
    },

    /** Fait avancer le tracé vers la dernière position connue et renvoie les visages à dessiner. */
    advance(elapsedMs) {
      const ratio = 1 - Math.exp(-elapsedMs / SMOOTHING_MS);
      return tracks.map(({ shown, target, name }) => {
        for (const key of BOX) shown[key] += (target[key] - shown[key]) * ratio;
        return { ...shown, name };
      });
    },

    forgetNames() {
      for (const track of tracks) Object.assign(track, { name: undefined, unknown: 0 });
    },

    clear() {
      tracks = [];
    },
  };
}

// Un visage reconnu garde son prénom si une ou deux images isolées sont trop floues.
function rename(track, name) {
  track.unknown = name === null ? track.unknown + 1 : 0;
  if (name !== null || !track.name || track.unknown >= MAX_UNKNOWN) track.name = name;
}

// Écart entre les centres, en proportion de la taille du visage.
function distance(a, b) {
  const dx = (a.x + a.width / 2 - b.x - b.width / 2) / Math.max(a.width, b.width);
  const dy = (a.y + a.height / 2 - b.y - b.height / 2) / Math.max(a.height, b.height);
  return Math.hypot(dx, dy);
}

const pickBox = (face) => Object.fromEntries(BOX.map((key) => [key, face[key]]));
