const test = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize, DataTypes } = require('sequelize');
const express = require('express');
const files = require('../modules/documents/files');
test('deal files round trip and cannot be read from another deal', async (t) => {
  const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  t.after(() => db.close());
  const key = require.resolve('../models');
  require.cache[key] = { exports: { sequelize: db } };
  t.after(() => delete require.cache[key]);
  await db.query('CREATE TABLE crm_deals(id CHAR(36) PRIMARY KEY,quotationId TEXT)');
  await db.query("INSERT INTO crm_deals(id) VALUES ('one'),('two')");
  await require('../migrations/20261219000100-document-files').up(
    db.getQueryInterface(),
    DataTypes,
  );
  await db.query(
    'CREATE TABLE quotations(quotationId TEXT,dealId TEXT,reference_number TEXT,status TEXT,createdAt TEXT)',
  );
  await db.query("INSERT INTO quotations VALUES ('q1','one','Q1','draft',CURRENT_TIMESTAMP)");
  const disk = require('node:fs/promises');
  const root = await disk.mkdtemp(
    require('node:path').join(require('node:os').tmpdir(), 'deal-docs-'),
  );
  t.after(() => disk.rm(root, { recursive: true, force: true }));
  const app = express();
  app.use(express.json(), (req, res, next) => {
    req.user = { userId: 'user' };
    next();
  });
  files.mount(
    app,
    (fn) => (req, res) =>
      fn(req, res)
        .then((out) => {
          if (!res.headersSent) res.json(out);
        })
        .catch((e) => res.status(e.status || 500).send(e.message)),
    {
      root,
      authorize: async () => {},
      generate: async (job) => {
        assert.deepEqual(job, { typeCode: 'quotation', sourceId: 'q1' });
        return { filename: 'quote.pdf', buffer: Buffer.from('%PDF-test') };
      },
    },
  );
  const server = app.listen(0, '127.0.0.1');
  t.after(() => server.close());
  await require('node:events').once(server, 'listening');
  const base = 'http://127.0.0.1:' + server.address().port + '/deals/one/documents/';

  const types = await (await fetch(new URL('/document-types', base))).json();
  assert.ok(types.data.some((t) => t.code === 'quotation'));
  const form = new FormData();
  form.append('typeCode', 'quotation');
  form.append('file', new Blob(['hello']), 'file.txt');
  const create = (sourceId) =>
    fetch(base + 'create', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ typeCode: 'quotation', sourceId }),
    });
  const upload = await fetch(base + 'upload', { method: 'POST', body: form });
  const result = await upload.text();
  assert.equal(upload.status, 201, result);
  const url = base + JSON.parse(result).id + '/download';
  assert.equal((await create('wrong')).status, 404);
  assert.equal(await (await fetch(url)).text(), 'hello');
  assert.equal((await fetch(url.replace('/one/', '/two/'))).status, 404);
  const generated = await create('q1');
  const data = await generated.text();
  assert.equal(generated.status, 201, data);
  assert.equal(await (await fetch(base + JSON.parse(data).id + '/download')).text(), '%PDF-test');
  assert.equal((await fetch(url)).status, 404);
  assert.equal((await disk.readdir(root)).length, 1);
  const docs = await require('../modules/documents').documents('one', {}, 'files');
  assert.equal(docs.files.length, 1);
  assert.equal(docs.files[0].typeName, 'Quotation');
  assert.equal(docs.files[0].sourceId, 'q1');
  assert.equal(
    (await require('../modules/documents').documents('one', { quotations: false }, 'files')).files
      .length,
    0,
  );
  assert.ok(!('content' in (await db.getQueryInterface().describeTable('deal_document_files'))));
  await files.withDealFileCleanup(
    'one',
    (transaction) => db.query("DELETE FROM crm_deals WHERE id='one'", { transaction }),
    root,
  );
  assert.equal((await disk.readdir(root)).length, 0);
  assert.throws(() => files.prepare('bad.pdf', Buffer.from('wrong'), false));
});
