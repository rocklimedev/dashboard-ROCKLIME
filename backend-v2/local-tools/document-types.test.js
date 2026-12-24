const test = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { Sequelize, DataTypes } = require('sequelize');
const { once } = require('node:events');
test('only administrators can list, add and rename document types without changing PDF sources', async (t) => {
  const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  const key = require.resolve('../models');
  require.cache[key] = { exports: { sequelize: db } };
  t.after(async () => {
    delete require.cache[key];
    await db.close();
  });
  await db.query('CREATE TABLE crm_deals(id CHAR(36) PRIMARY KEY)');
  await require('../migrations/20261219000100-document-files').up(
    db.getQueryInterface(),
    DataTypes,
  );
  const app = express();
  app.use(express.json(), (req, res, next) => {
    req.user = { roles: [req.get('role')] };
    next();
  });
  app.use('/settings/document-types', require('../modules/documents/types.route')(['ADMIN']));
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port + '/settings/document-types';
  const request = (method = 'GET', path = '', body, role = 'ADMIN') =>
    fetch(url + path, {
      method,
      headers: { role, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  assert.equal((await request('GET', '', undefined, 'STAFF')).status, 403);
  const entry = { code: 'site_survey', name: 'Site survey' };
  assert.equal((await request('POST', '', entry, 'STAFF')).status, 403);
  assert.equal((await request('POST', '', entry)).status, 201);
  assert.equal((await request('POST', '', entry)).status, 409);
  assert.equal((await request('POST', '', { ...entry, code: 'Bad code' })).status, 400);
  assert.equal(
    (await request('PUT', '/quotation', { name: 'Quote', sourceGroup: 'orders' })).status,
    400,
  );
  assert.equal((await request('PUT', '/quotation', { name: 'Quote' })).status, 200);
  const { data } = await (await request()).json();
  assert.deepEqual(
    data.find((t) => t.code === 'site_survey'),
    { ...entry, sourceGroup: null, fileCount: 0 },
  );
  assert.equal(data.find((t) => t.code === 'quotation').name, 'Quote');
  assert.equal(data.find((t) => t.code === 'quotation').sourceGroup, 'quotations');
});
