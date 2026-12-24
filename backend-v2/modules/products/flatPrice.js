// null clears the suggestion, undefined signals an invalid input.
function normalizeFlatPrice(value) {
  if (value === null || value === '') return null;
  if (typeof value !== 'number' && typeof value !== 'string') return undefined;
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(String(value))) return undefined;
  return Number(value);
}

module.exports = { normalizeFlatPrice };
