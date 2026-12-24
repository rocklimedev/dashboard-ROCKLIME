const test = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize, DataTypes, Op } = require('sequelize');
const { createListScope } = require('../modules/quotations/quotation-list-scope');

test('typed lists, pagination and pipeline totals agree for stored and legacy quotations', async () => {
  const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
  const Quotation = db.define(
    'Quotation',
    {
      quotationId: { type: DataTypes.STRING, primaryKey: true },
      quotationType: DataTypes.STRING,
      products: DataTypes.JSON,
      status: DataTypes.STRING,
      createdBy: DataTypes.STRING,
      finalAmount: DataTypes.INTEGER,
      nextFollowUp: DataTypes.DATEONLY,
    },
    { tableName: 'quotations', timestamps: false },
  );
  const models = require.resolve('../models');
  const settings = require.resolve('../modules/settings/settings.service');
  const previous = [require.cache[models], require.cache[settings]];
  try {
    await db.sync();
    const records = [
      ['a', 'sanitary', []],
      ['b', 'tiles', []],
      ['c', 'mixed', []],
      ['d', null, [{ productId: 'tap' }, { productId: 'tile', isOption: true }]],
      ['e', null, []],
      ['f', null, [{ productId: 'unknown' }]],
      ['g', 'tiles', []],
      ['h', ' Tile ', []],
      ['i', 'SANITARY', []],
      ['j', null, [{ productId: 'tile' }, { productId: 'tap' }]],
    ];
    await Quotation.bulkCreate(
      records.map(([quotationId, quotationType, products]) => ({
        quotationId,
        quotationType,
        products,
        status: 'DRAFT',
        finalAmount: 100,
        createdBy: quotationId === 'g' ? 'other' : 'me',
        nextFollowUp: '2020-01-01',
      })),
    );
    const getScope = createListScope({
      Quotation,
      QuotationItem: {
        find: () => ({ lean: async () => [{ quotationId: 'e', items: [{ id: 'tile' }] }] }),
      },
      Product: {
        findAll: async () => [
          { productId: 'tap', brand_parentcategories: { slug: 'cp_fittings_and_sanitary' } },
          { productId: 'tile', brand_parentcategories: { slug: 'tiles' } },
        ],
      },
    });
    require.cache[settings] = { loaded: true, exports: { getSetting: async () => ({}) } };
    require.cache[models] = {
      loaded: true,
      exports: {
        sequelize: {
          query: async (sql, opts) => {
            if (sql.startsWith('UPDATE')) return [{ affectedRows: 0 }];
            return db.query(sql.replaceAll('CURDATE()', "date('now')"), opts);
          },
        },
      },
    };
    const pipeline = require('../modules/quotations/pipeline');
    for (const [type, expected] of [
      ['sanitary', ['a', 'c', 'd', 'i', 'j']],
      ['tiles', ['b', 'c', 'e', 'h', 'j']],
    ]) {
      const scope = await getScope(type);
      const where = { [Op.and]: [scope.where], createdBy: 'me', [Op.or]: [{ status: 'DRAFT' }] };
      const all = await Quotation.findAll({ where, order: [['quotationId', 'ASC']] });
      assert.deepEqual(
        all.map((q) => q.quotationId),
        expected,
      );
      assert.deepEqual(all.map(scope.resolve), [type, 'mixed', type, type, 'mixed']);
      const { rows, count } = await Quotation.findAndCountAll({
        where,
        limit: 2,
        offset: 1,
        order: [['quotationId', 'ASC']],
      });
      assert.equal(count, expected.length);
      assert.deepEqual(
        rows.map((r) => r.quotationId),
        expected.slice(1, 3),
      );
      const summary = await pipeline.summary({ createdBy: 'me', scope });
      assert.deepEqual(summary.open, { count: 5, value: 500 });
      assert.equal(summary.followUpsDue, 5);
      assert.equal(summary.byStatus.DRAFT.count, 5);
    }
    assert.equal((await pipeline.summary({ scope: await getScope('tiles') })).open.count, 6);
    assert.equal((await pipeline.summary()).open.count, 10);
    assert.equal(await getScope(), null);
    await assert.rejects(getScope('unsupported'), { status: 400 });
  } finally {
    for (const [index, id] of [models, settings].entries()) {
      if (previous[index]) require.cache[id] = previous[index];
      else delete require.cache[id];
    }
    await db.close();
  }
});
