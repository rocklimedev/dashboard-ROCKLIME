const { randomUUID } = require('node:crypto');
const { isUtf8 } = require('node:buffer');
const fs = require('node:fs/promises');
const path = require('node:path');
const multer = require('multer');
const upload = multer({
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 1, fieldSize: 100 },
}).single('file');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const formats = {
  pdf: ['application/pdf', (b) => b.subarray(0, 5).toString() === '%PDF-'],
  png: ['image/png', (b) => b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a'],
  jpg: ['image/jpeg', (b) => b.subarray(0, 3).toString('hex') === 'ffd8ff'],
  txt: ['text/plain', (b) => isUtf8(b) && !b.includes(0)],
};
const db = () => require('../../models').sequelize;
const select = (sql, replacements, transaction) =>
  db().query(sql, { replacements, transaction, type: require('sequelize').QueryTypes.SELECT });
const access = async (user, group) => {
  if (
    !(await require('../../middleware/permission').can(
      user,
      group === 'quotations' ? 'quotations' : 'orders',
      'view',
    ))
  )
    throw fail('Document access required', 403);
};
function prepare(filename, buffer, generated) {
  const ext = generated
    ? 'pdf'
    : path
        .extname(filename || '')
        .slice(1)
        .toLowerCase()
        .replace(/^jpeg$/, 'jpg');
  if (!buffer?.length || !Object.hasOwn(formats, ext) || !formats[ext][1](buffer))
    throw fail('Expected a valid PDF, PNG, JPEG or UTF-8 text file');
  const stem = path
    .parse(filename || 'document')
    .name.replace(/[\\/:*?"<>|]|\p{Cc}/gu, '_')
    .slice(0, 180);
  return {
    filename: (stem || 'document') + '.' + ext,
    mimeType: formats[ext][0],
    sizeBytes: buffer.length,
  };
}
const storageRoot = () =>
  process.env.DEAL_DOCUMENT_DIR || path.resolve(__dirname, '../../storage/deal-documents');
async function removeStoredFile(root, key) {
  if (!/^[a-f0-9-]{36}$/i.test(key)) return;
  await fs
    .rm(path.join(root, key), { force: true })
    .catch((err) => console.warn('Deal file cleanup failed', err.code));
}
async function withDealFileCleanup(dealId, removeDeal, root = storageRoot()) {
  const files = await db().transaction(async (transaction) => {
    const lock = db().getDialect() === 'sqlite' ? '' : ' FOR UPDATE';
    await select('SELECT id FROM crm_deals WHERE id=:dealId' + lock, { dealId }, transaction);
    const rows = await select(
      'SELECT storageKey FROM deal_document_files WHERE dealId=:dealId',
      { dealId },
      transaction,
    );
    await removeDeal(transaction);
    return rows;
  });
  await Promise.all(files.map((file) => removeStoredFile(root, file.storageKey)));
}
async function persist(root, row, buffer, authorizeReplacement) {
  await fs.mkdir(root, { recursive: true });
  const location = path.join(root, row.storageKey);
  let previous;
  try {
    await fs.writeFile(location, buffer, { flag: 'wx', mode: 0o600 });
    await db().transaction(async (transaction) => {
      const lock = db().getDialect() === 'sqlite' ? '' : ' FOR UPDATE';
      const [deal] = await select(
        'SELECT id FROM crm_deals WHERE id=:dealId' + lock,
        row,
        transaction,
      );
      if (!deal) throw fail('Deal not found', 404);
      [previous] = await select(
        'SELECT storageKey,origin FROM deal_document_files WHERE dealId=:dealId AND typeCode=:typeCode',
        row,
        transaction,
      );
      if (previous?.origin === 'generated' && row.origin === 'upload') await authorizeReplacement();
      if (previous)
        await db().query(
          'DELETE FROM deal_document_files WHERE dealId=:dealId AND typeCode=:typeCode',
          { replacements: row, transaction },
        );
      await db().getQueryInterface().bulkInsert('deal_document_files', [row], { transaction });
    });
  } catch (error) {
    if (error.code !== 'EEXIST') await fs.rm(location, { force: true });
    throw error;
  }
  if (previous) await removeStoredFile(root, previous.storageKey);
}
function mount(
  router,
  wrap,
  { root = storageRoot(), generate = require('./generate'), authorize = access } = {},
) {
  const base = '/deals/:id/documents';
  router.get(
    '/document-types',
    wrap(async () => ({
      data: await select('SELECT code,name,sourceGroup FROM document_types ORDER BY name'),
    })),
  );
  const save = (generated) =>
    wrap(async (req, res) => {
      const { typeCode, sourceId } = req.body || {};
      const dealId = req.params.id;
      if (typeof typeCode !== 'string') throw fail('Choose a document type');
      const [type] = await select(
        'SELECT code,sourceGroup FROM document_types WHERE code=:typeCode',
        { typeCode },
      );
      if (!type || type.code !== typeCode) throw fail('Unknown document type');
      const [deal] = await select('SELECT id FROM crm_deals WHERE id=:dealId', { dealId });
      if (!deal) throw fail('Deal not found', 404);
      let buffer = req.file?.buffer,
        filename = req.file?.originalname;
      if (generated) {
        if (!type.sourceGroup || typeof sourceId !== 'string')
          throw fail('Choose a linked source document');
        await authorize(req.user, type.sourceGroup);
        const docs = await require('./index').documents(dealId, {}, type.sourceGroup);
        if (!docs[type.sourceGroup]?.some((doc) => doc.id === sourceId))
          throw fail('Source not linked to this deal', 404);
        const pdf = await generate({ typeCode, sourceId });
        buffer = Buffer.from(pdf.buffer);
        filename = pdf.filename;
      }
      const row = {
        ...prepare(filename, buffer, generated),
        id: randomUUID(),
        dealId,
        typeCode,
        sourceId: generated ? sourceId : null,
        origin: generated ? 'generated' : 'upload',
        storageKey: randomUUID(),
        createdBy: req.user.userId,
        createdAt: new Date(),
      };
      await persist(root, row, buffer, () => authorize(req.user, type.sourceGroup));
      res.status(201).json({ id: row.id, typeCode, filename: row.filename });
    });
  router.post(base + '/create', save(true));
  router.post(
    base + '/upload',
    (req, res, next) =>
      upload(req, res, (err) =>
        err
          ? res
              .status(err.code === 'LIMIT_FILE_SIZE' ? 413 : 400)
              .json({ message: 'Upload one file up to 5 MB' })
          : next(),
      ),
    save(false),
  );
  router.get(
    base + '/:fileId/download',
    wrap(async (req, res) => {
      const [file] = await select(
        'SELECT f.filename,f.storageKey,f.origin,t.sourceGroup FROM deal_document_files f JOIN document_types t ON t.code=f.typeCode WHERE f.id=:fileId AND f.dealId=:id',
        req.params,
      );
      if (!file) throw fail('Document not found', 404);
      if (file.origin === 'generated') await authorize(req.user, file.sourceGroup);
      res.set({ 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
      await new Promise((resolve, reject) =>
        res.download(path.resolve(root, file.storageKey), file.filename, (err) =>
          err ? reject(fail('File unavailable', 404)) : resolve(),
        ),
      );
    }),
  );
}
module.exports = { mount, prepare, withDealFileCleanup };
