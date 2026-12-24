import test from 'node:test';
import assert from 'node:assert/strict';
import { quotationListRows } from './quotationListRows.js';

test('a combined response cannot leak the opposite category into a typed list', () => {
  const data = ['sanitary', 'tiles', 'mixed', ' Tile ', 'SANITARY', null].map(
    (quotationType, id) => ({ id, quotationType }),
  );
  const ids = (type) => quotationListRows({ data }, type).map((q) => q.id);
  assert.deepEqual(ids('tiles'), [1, 2, 3]);
  assert.deepEqual(ids('sanitary'), [0, 2, 4]);
  assert.deepEqual(ids(), [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(quotationListRows(undefined, 'tiles'), []);
});
