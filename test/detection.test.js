import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blank, collins, send, startServer } from './helpers.js';

test('détection', async (t) => {
  const server = await startServer(t);

  await t.test('la page est servie', async () => {
    const response = await fetch(server.url);
    assert.equal(response.status, 200);
    assert.match(await response.text(), /Reconnaissance de visages/);
  });

  await t.test('un visage est trouvé au bon endroit', async () => {
    const { faces } = await send(server.client(), 'frame', collins);
    assert.equal(faces.length, 1);
    const [face] = faces;
    const centerX = face.x + face.width / 2;
    const centerY = face.y + face.height / 2;
    assert.ok(Math.abs(centerX - 0.43) < 0.05, `centre x : ${centerX}`);
    assert.ok(Math.abs(centerY - 0.23) < 0.05, `centre y : ${centerY}`);
  });

  await t.test('une image sans visage donne une liste vide', async () => {
    assert.deepEqual(await send(server.client(), 'frame', blank), { faces: [] });
  });

  await t.test('deux clients simultanés reçoivent chacun leur résultat', async () => {
    const [first, second] = [server.client(), server.client()];
    for (let round = 0; round < 5; round += 1) {
      const [withFace, withoutFace] = await Promise.all([send(first, 'frame', collins), send(second, 'frame', blank)]);
      assert.equal(withFace.faces.length, 1);
      assert.equal(withoutFace.faces.length, 0);
    }
  });

  await t.test('une donnée invalide renvoie une erreur sans couper le service', async () => {
    const socket = server.client();
    assert.ok((await send(socket, 'frame', 'pas une image')).error);
    assert.ok((await send(socket, 'frame', Buffer.from('pas une image'))).error);
    assert.equal((await send(socket, 'frame', collins)).faces.length, 1);
  });

  await t.test('une deuxième image envoyée trop tôt est refusée', async () => {
    const socket = server.client();
    const [first, second] = await Promise.all([send(socket, 'frame', collins), send(socket, 'frame', collins)]);
    assert.equal(first.faces.length, 1);
    assert.ok(second.error);
  });
});
