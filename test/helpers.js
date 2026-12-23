import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { io as connect } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { createDetector } from '../src/detector.js';
import { openPeople } from '../src/people.js';

const fixture = (name) => readFile(new URL(`./fixtures/${name}.jpg`, import.meta.url));

export const collins = await fixture('collins');
export const armstrong1958 = await fixture('armstrong-1958');
export const armstrong1964 = await fixture('armstrong-1964');
export const blank = await sharp({
  create: { width: 640, height: 480, channels: 3, background: '#888' },
}).jpeg().toBuffer();

export async function temporaryFile(t) {
  const directory = await mkdtemp(join(tmpdir(), 'visages-'));
  t.after(() => rm(directory, { recursive: true }));
  return join(directory, 'data', 'people.json');
}

/** Démarre un vrai serveur sur un port libre, avec une liste de personnes temporaire. */
export async function startServer(t) {
  const app = createApp(await createDetector(), await openPeople(await temporaryFile(t)));
  await new Promise((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.httpServer.address().port}`;
  const clients = [];
  t.after(async () => {
    clients.forEach((client) => client.disconnect());
    await app.io.close();
  });
  return {
    url,
    client(options) {
      const socket = connect(url, options);
      clients.push(socket);
      return socket;
    },
  };
}

export const send = (socket, ...args) => socket.timeout(10_000).emitWithAck(...args);
