const { createHash } = require('node:crypto');

const conflict = (message) => Object.assign(new Error(message), { status: 409 });
const fields = [
  'productId',
  'id',
  'product_id',
  'parentProductId',
  'isOptionFor',
  'masterProductId',
];

function collections() {
  const mongoose = require('mongoose');
  if (mongoose.connection.readyState !== 1)
    throw Object.assign(
      new Error('MongoDB is unavailable. Product reference checks could not complete.'),
      { status: 503 },
    );
  return [
    ['Cart', require('../cart/models/carts.model')],
    ['OrderItem', require('../orders/models/order-item.model')],
    ['QuotationItem', require('../quotations/models/quotation-item.model')],
    [
      'QuotationVersion',
      require('../quotations/models/quotation-version.model'),
      ['quotationItems', 'quotationData.products', 'quotationData.items'],
    ],
    ['PoItem', require('../purchase-order/models/po-item.model')],
    ['FgsItem', require('../purchase-order/models/fgs-item.model')],
  ].map(([model, entry, roots = ['items']]) => ({ model, collection: entry.collection, roots }));
}

// Restrict changes to identifier paths. Never replace whole documents or re-save
// through Mongoose: old versions may contain fields omitted from today's schema.
async function planMongoReferences(sourceId, keeperId, registry = collections()) {
  const groups = [];
  for (const { model, collection, roots } of registry) {
    const filter = {
      $or: roots.flatMap((root) =>
        [root, ...fields.map((field) => root + '.' + field)].map((path) => ({ [path]: sourceId })),
      ),
    };
    const projection = Object.fromEntries(roots.map((root) => [root, 1]));
    const docs = await collection
      .find(filter, { projection, maxTimeMS: 10000 })
      .sort({ _id: 1 })
      .limit(10001)
      .toArray();
    if (docs.length > 10000)
      throw conflict('Too many ' + model + ' references for an interactive merge.');
    const updates = [];
    for (const doc of docs) {
      const before = { _id: doc._id },
        after = { _id: doc._id },
        set = {},
        undo = {};
      for (const root of roots) {
        const list = root.split('.').reduce((value, key) => value?.[key], doc);
        if (list == null) continue;
        const change = (line, path) => {
          if (line === sourceId) {
            set[path] = keeperId;
            undo[path] = sourceId;
            return keeperId;
          }
          if (!line || typeof line !== 'object') return line;
          const copy = { ...line };
          for (const field of fields)
            if (line[field] === sourceId) {
              set[path + '.' + field] = keeperId;
              undo[path + '.' + field] = sourceId;
              copy[field] = keeperId;
            }
          return copy;
        };
        before[root] = list;
        after[root] = Array.isArray(list)
          ? list.map((line, i) => change(line, root + '.' + i))
          : change(list, root);
      }
      if (!Object.keys(set).length)
        throw conflict('Unsupported product reference in ' + model + '.');
      updates.push({ before, after, set, undo });
    }
    if (!updates.length) continue;
    const digest = createHash('sha256')
      .update(JSON.stringify(updates.map((u) => u.before)))
      .digest('hex');
    groups.push({ model, records: updates.length, digest, collection, updates });
  }
  return groups;
}

// MongoDB and SQL do not share a transaction. Apply guarded writes last and
// compensate only the exact lines changed by this merge if SQL rolls back.
async function transferMongoReferences(groups, applied) {
  for (const { model, collection, updates } of groups) {
    for (const update of updates) {
      let result;
      try {
        result = await collection.updateOne(update.before, { $set: update.set });
      } catch (cause) {
        // A lost acknowledgement can occur after MongoDB accepted the write.
        applied.push({ model, collection, update, uncertain: true });
        throw cause;
      }
      if (result.modifiedCount !== 1)
        throw conflict(model + ' changed during the merge. Refresh the preview.');
      applied.push({ model, collection, update });
    }
  }
}
async function restoreMongoReferences(applied) {
  const failures = [];
  for (const { model, collection, update, uncertain } of applied.reverse()) {
    try {
      const result = await collection.updateOne(update.after, { $set: update.undo });
      if (result.modifiedCount === 1) continue;
      if (uncertain && (await collection.findOne(update.before, { projection: { _id: 1 } })))
        continue;
    } catch (err) {
      console.error('Merge compensation failed', err);
    }
    failures.push(model + ' ' + update.before._id);
  }
  if (failures.length) {
    console.error('Product merge requires reconciliation', failures);
    throw Object.assign(
      new Error(
        'Merge recovery incomplete. Check these records before retrying: ' +
          failures.slice(0, 10).join(', '),
      ),
      { status: 503 },
    );
  }
}
module.exports = { planMongoReferences, transferMongoReferences, restoreMongoReferences };
