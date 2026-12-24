const express = require('express');
const { QueryTypes } = require('sequelize');

module.exports = function documentTypeRoutes(adminRoles) {
  const router = express.Router();
  const db = () => require('../../models').sequelize;
  router.use((req, res, next) => {
    if (!(req.user?.roles || []).some((role) => adminRoles.includes(role)))
      return res.status(403).json({ message: 'Only administrators can manage document types.' });
    next();
  });
  router.get('/', async (req, res, next) => {
    try {
      const data = await db().query(
        `SELECT t.code,t.name,t.sourceGroup,COUNT(f.id) AS fileCount
   FROM document_types t LEFT JOIN deal_document_files f ON f.typeCode=t.code
   GROUP BY t.code,t.name,t.sourceGroup ORDER BY t.name`,
        { type: QueryTypes.SELECT },
      );
      res.json({ data });
    } catch (error) {
      next(error);
    }
  });
  async function save(req, res, next) {
    const creating = req.method === 'POST';
    const code = creating ? req.body?.code : req.params.code;
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    if (typeof code !== 'string' || !/^[a-z][a-z0-9_]{0,39}$/.test(code))
      return res.status(400).json({
        message:
          'Use a lowercase code of up to 40 letters, digits or underscores, starting with a letter.',
      });
    if (!name || name.length > 100 || /\p{Cc}/u.test(name))
      return res.status(400).json({ message: 'Enter a name of up to 100 characters.' });
    if (
      req.body?.sourceGroup !== undefined ||
      (!creating && req.body?.code !== undefined && req.body.code !== code)
    )
      return res.status(400).json({ message: 'Codes and PDF sources are fixed.' });
    try {
      const replacements = { code, name };
      if (creating) {
        await db().query('INSERT INTO document_types (code,name) VALUES (:code,:name)', {
          replacements,
        });
      } else {
        const [type] = await db().query('SELECT code FROM document_types WHERE code=:code', {
          replacements,
          type: QueryTypes.SELECT,
        });
        if (!type) return res.status(404).json({ message: 'Document type not found.' });
        await db().query('UPDATE document_types SET name=:name WHERE code=:code', { replacements });
      }
      res.status(creating ? 201 : 200).json({ data: { code, name } });
    } catch (error) {
      if (error.name === 'SequelizeUniqueConstraintError')
        return res
          .status(409)
          .json({ message: 'A document type with this name or code already exists.' });
      next(error);
    }
  }
  router.post('/', save);
  router.put('/:code', save);
  return router;
};
