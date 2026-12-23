import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';
import { InvalidNameError } from './people.js';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
const MAX_FRAME_BYTES = 1_000_000;

/** Erreur dont le message peut être montré tel quel dans la page. */
class RequestError extends Error {}

export function createApp(detector, people) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.static(PUBLIC_DIR));

  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    maxHttpBufferSize: MAX_FRAME_BYTES,
    allowRequest: (request, callback) => callback(null, isSameOrigin(request)),
  });

  const publishPeople = () => io.emit('people', people.names());

  io.on('connection', (socket) => {
    let busy = false;

    async function analyze(image, options) {
      if (!Buffer.isBuffer(image)) throw new RequestError('Image attendue');
      // Une seule image à la fois par client, pour ne jamais accumuler de retard.
      if (busy) throw new RequestError('Analyse déjà en cours');
      busy = true;
      try {
        return await detector.detect(image, options);
      } catch (error) {
        console.error('Image non analysée :', error);
        throw new RequestError("L'image n'a pas pu être analysée");
      } finally {
        busy = false;
      }
    }

    function handle(event, action) {
      socket.on(event, async (...args) => {
        const reply = args.pop();
        if (typeof reply !== 'function') return;
        try {
          reply((await action(...args)) ?? {});
        } catch (error) {
          const expected = error instanceof RequestError || error instanceof InvalidNameError;
          if (!expected) console.error(`Échec de « ${event} » :`, error);
          reply({ error: expected ? error.message : 'Erreur du serveur' });
        }
      });
    }

    handle('frame', async (image) => ({ faces: await analyze(image) }));

    handle('identify', async (image) => {
      const faces = await analyze(image, { describe: true });
      // L'empreinte reste sur le serveur : la page ne reçoit que le prénom.
      return {
        faces: faces.map(({ descriptor, ...face }) => ({
          ...face,
          name: people.identify(descriptor),
        })),
      };
    });

    handle('people:add', async (name, image) => {
      const faces = await analyze(image, { describe: true });
      if (faces.length === 0) throw new RequestError('Aucun visage visible.');
      if (faces.length > 1) throw new RequestError('Une seule personne doit être devant la caméra.');
      await people.add(name, faces[0].descriptor);
      publishPeople();
    });

    handle('people:remove', async (name) => {
      await people.remove(name);
      publishPeople();
    });

    handle('people:clear', async () => {
      await people.clear();
      publishPeople();
    });

    socket.emit('people', people.names());
  });

  return { httpServer, io };
}

// Empêche un autre site ouvert dans le navigateur de se connecter à ce serveur.
function isSameOrigin({ headers }) {
  if (!headers.origin) return true;
  try {
    return new URL(headers.origin).host === headers.host;
  } catch {
    return false;
  }
}
