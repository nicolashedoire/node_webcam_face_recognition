import assert from 'node:assert/strict';
import { once } from 'node:events';
import { test } from 'node:test';
import sharp from 'sharp';
import {
  armstrong1958, armstrong1964, blank, collins, send, startServer,
} from './helpers.js';

test('reconnaissance', async (t) => {
  const server = await startServer(t);
  const socket = server.client();
  const [initial] = await once(socket, 'people');
  assert.deepEqual(initial, []);

  await t.test('un visage est inconnu tant que personne n’est enregistré', async () => {
    const { faces } = await send(socket, 'identify', collins);
    assert.equal(faces[0].name, null);
  });

  await t.test('une personne enregistrée est reconnue sur une autre photo', async () => {
    const update = once(socket, 'people');
    assert.deepEqual(await send(socket, 'people:add', ' Neil ', armstrong1958), {});
    assert.deepEqual(await update, [['Neil']]);
    const { faces } = await send(socket, 'identify', armstrong1964);
    assert.equal(faces.length, 1);
    assert.equal(faces[0].name, 'Neil');
  });

  await t.test('une autre personne reste inconnue', async () => {
    const { faces } = await send(socket, 'identify', collins);
    assert.equal(faces[0].name, null);
  });

  await t.test('l’empreinte ne sort jamais du serveur', async () => {
    const { faces } = await send(socket, 'identify', armstrong1964);
    assert.deepEqual(Object.keys(faces[0]).sort(), ['height', 'name', 'score', 'width', 'x', 'y']);
  });

  await t.test('l’enregistrement demande exactement un visage et un prénom', async () => {
    const pair = await sharp(collins)
      .extend({ right: 512 })
      .composite([{ input: collins, left: 512, top: 0 }])
      .jpeg()
      .toBuffer();
    assert.match((await send(socket, 'people:add', 'Eileen', blank)).error, /Aucun visage/);
    assert.match((await send(socket, 'people:add', 'Eileen', pair)).error, /Une seule personne/);
    assert.match((await send(socket, 'people:add', '  ', collins)).error, /prénom/);
  });

  await t.test('une personne effacée n’est plus reconnue', async () => {
    await send(socket, 'people:remove', 'Neil');
    const { faces } = await send(socket, 'identify', armstrong1964);
    assert.equal(faces[0].name, null);
  });

  await t.test('un autre site ne peut pas se connecter', async () => {
    const headers = { origin: 'https://exemple.test' };
    const foreign = server.client({ transports: ['websocket'], extraHeaders: headers, reconnection: false });
    const [error] = await once(foreign, 'connect_error');
    assert.ok(error);
  });

  await t.test('la page du serveur peut se connecter', async () => {
    const own = server.client({ transports: ['websocket'], extraHeaders: { origin: server.url } });
    await once(own, 'connect');
  });
});
