import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server } from 'socket.io';

const PUBLIC_DIR = fileURLToPath(new URL('../public', import.meta.url));
const MAX_FRAME_BYTES = 1_000_000;

export function createApp(detector) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.static(PUBLIC_DIR));

  const httpServer = createServer(app);
  const io = new Server(httpServer, { maxHttpBufferSize: MAX_FRAME_BYTES });

  io.on('connection', (socket) => {
    let busy = false;

    socket.on('frame', async (frame, reply) => {
      if (typeof reply !== 'function') return;
      if (!Buffer.isBuffer(frame)) return reply({ error: 'Image attendue' });
      // Une seule image à la fois par client, pour ne jamais accumuler de retard.
      if (busy) return reply({ error: 'Analyse déjà en cours' });

      busy = true;
      try {
        reply({ faces: await detector.detect(frame) });
      } catch (error) {
        console.error('Image non analysée :', error);
        reply({ error: "L'image n'a pas pu être analysée" });
      } finally {
        busy = false;
      }
    });
  });

  return { httpServer, io };
}
