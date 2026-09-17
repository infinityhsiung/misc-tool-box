const assert = require('node:assert/strict');
const { parseCSV, toCSV, numericValue, recordSignature } = require('../body-metrics.js');
const sample = { timestamp: '2026-09-18T01:30:00.000Z', metric: 'grip_strength', value: 46.2, unit: 'kg', side: 'L', condition: 'max', device: '握力器', note: '训练后, 休息\r\n他说 "再试一次"' };
assert.deepEqual(parseCSV(toCSV([sample])), [sample]);
assert.deepEqual(parseCSV(toCSV([])), []);
for (const value of [1e21, 1e-7]) assert.equal(parseCSV(toCSV([{ ...sample, value }]))[0].value, value);
assert.deepEqual(parseCSV(toCSV([sample]).replace(/^\uFEFF/, '')), [sample]);
assert.equal(numericValue('32,5'), 32.5);
assert.equal(numericValue('.5'), .5);
assert.equal(numericValue('0'), 0);
for (const bad of ['', ' ', '-1', 'NaN', 'Infinity', '2.3.4', '3kg']) assert.throws(() => numericValue(bad));
const badRecords = [
  { ...sample, timestamp: 'yesterday' },
  { ...sample, timestamp: '2026-09-18T01:30:00' },
  { ...sample, side: 'left' },
  { ...sample, unit: '' },
  { ...sample, value: -5 }
];
for (const record of badRecords) assert.throws(() => parseCSV(toCSV([sample, record])));
assert.throws(() => parseCSV('wrong,header\n1,2'));
assert.throws(() => parseCSV(toCSV([sample]).replace('"再试一次"""', '"再试一次')));
assert.throws(() => parseCSV(toCSV([sample]) + '\n"unclosed'));
assert.equal(recordSignature(sample), recordSignature({ ...sample, timestamp: '2026-09-18T09:30:00+08:00' }));
const fields = ['note', 'device', 'condition', 'side', 'unit', 'value', 'metric', 'timestamp'];
const reordered = fields.join(',') + '\n' + fields.map(key => JSON.stringify(String({ ...sample, note: '' }[key]))).join(',');
assert.deepEqual(parseCSV(reordered), [{ ...sample, note: '' }]);
console.log('CSV quoting, BOM, reordered columns, decimals, validation, and duplicate identities passed.');
