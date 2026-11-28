import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHandler, lambdaSource } from '../dev/harness.mjs';

const call = (h, routeKey, { body, key } = {}) =>
  h(({ routeKey, body: body && JSON.stringify(body), headers: key ? { 'x-admin-key': key } : {} }))
    .then((r) => ({ status: r.statusCode, data: JSON.parse(r.body) }));

test('el codigo inline cabe en el limite de 4096 caracteres de CloudFormation', () => {
  assert.ok(lambdaSource.length < 4096, `ocupa ${lambdaSource.length}`);
});

test('registro valida y evita duplicados (sin importar mayusculas ni tildes)', async () => {
  const { handler } = createHandler();
  assert.equal((await call(handler, 'POST /api/registro', { body: { nombre: 'A', apellidos: '' } })).status, 400);
  assert.equal((await call(handler, 'POST /api/registro', { body: { nombre: ' José ', apellidos: 'Pérez  Ruiz' } })).status, 201);
  assert.equal((await call(handler, 'POST /api/registro', { body: { nombre: 'jose', apellidos: 'perez ruiz' } })).status, 409);
});

test('rutas admin piden la clave', async () => {
  const { handler } = createHandler({ adminKey: 'secreta123' });
  assert.equal((await call(handler, 'GET /api/admin/participantes')).status, 401);
  assert.equal((await call(handler, 'GET /api/admin/participantes', { key: 'otra' })).status, 401);
  assert.equal((await call(handler, 'GET /api/admin/participantes', { key: 'secreta123' })).status, 200);
});

test('sorteo no repite ganadores y avisa cuando no quedan', async () => {
  const key = 'secreta123';
  const { handler } = createHandler({ adminKey: key });
  for (const n of ['Ana', 'Luis', 'Rosa']) await call(handler, 'POST /api/registro', { body: { nombre: n, apellidos: 'Test' } });
  const ganadores = new Set();
  for (let i = 0; i < 3; i++) {
    const r = await call(handler, 'POST /api/admin/sorteo', { key });
    assert.equal(r.status, 200);
    ganadores.add(r.data.ganador.id);
    assert.equal(r.data.restantes, 2 - i);
  }
  assert.equal(ganadores.size, 3);
  assert.equal((await call(handler, 'POST /api/admin/sorteo', { key })).status, 404);
  assert.equal((await call(handler, 'DELETE /api/admin/participantes', { key })).status, 200);
  assert.equal((await call(handler, 'GET /api/admin/participantes', { key })).data.participantes.length, 0);
});
