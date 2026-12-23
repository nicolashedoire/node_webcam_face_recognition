import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import sharp from 'sharp';
import { io as connect } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { createDetector } from '../src/detector.js';

const portrait = await readFile(new URL('./fixtures/visage.jpg', import.meta.url));
const blank = await sharp({
  create: { width: 640, height: 480, channels: 3, background: '#888' },
}).jpeg().toBuffer();

let app;
let url;
const clients = [];

before(async () => {
  app = createApp(await createDetector());
  await new Promise((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${app.httpServer.address().port}`;
});

after(async () => {
  clients.forEach((client) => client.disconnect());
  await app.io.close();
});

function client() {
  const socket = connect(url);
  clients.push(socket);
  return socket;
}

const send = (socket, frame) => socket.timeout(10_000).emitWithAck('frame', frame);

test('la page est servie', async () => {
  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Détection de visages/);
});

test('un visage est trouvé au bon endroit', async () => {
  const { faces } = await send(client(), portrait);
  assert.equal(faces.length, 1);
  const [face] = faces;
  const centerX = face.x + face.width / 2;
  const centerY = face.y + face.height / 2;
  assert.ok(Math.abs(centerX - 0.43) < 0.05, `centre x : ${centerX}`);
  assert.ok(Math.abs(centerY - 0.23) < 0.05, `centre y : ${centerY}`);
});

test('une image sans visage donne une liste vide', async () => {
  assert.deepEqual(await send(client(), blank), { faces: [] });
});

test('deux clients simultanés reçoivent chacun leur résultat', async () => {
  const [first, second] = [client(), client()];
  for (let round = 0; round < 5; round += 1) {
    const [withFace, withoutFace] = await Promise.all([send(first, portrait), send(second, blank)]);
    assert.equal(withFace.faces.length, 1);
    assert.equal(withoutFace.faces.length, 0);
  }
});

test('une donnée invalide renvoie une erreur sans couper le service', async () => {
  const socket = client();
  assert.ok((await send(socket, 'pas une image')).error);
  assert.ok((await send(socket, Buffer.from('pas une image'))).error);
  assert.equal((await send(socket, portrait)).faces.length, 1);
});

test('une deuxième image envoyée trop tôt est refusée', async () => {
  const socket = client();
  const [first, second] = await Promise.all([send(socket, portrait), send(socket, portrait)]);
  assert.equal(first.faces.length, 1);
  assert.ok(second.error);
});
