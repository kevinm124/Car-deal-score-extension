// tests/fuel.test.js – AMZS fuel price parsing (tests/fixtures/amzs.html is the real page, 16. 12. 2026).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load } = require('./load');

const CDS = load();
const same = (a, b) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b);
const page = fs.readFileSync(path.join(__dirname, 'fixtures', 'amzs.html'), 'utf8');

const table = (head, rows) => `<table><thead><tr>${head.map(h => `<th><strong>${h}</strong></th>`).join('')}</tr></thead>
  <tbody>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
const HEAD = ['Država', '95', '98', 'Diesel', 'Zadnja sprememba'];

test('AMZS: reads the Slovenia row from the saved page', () => {
  same(CDS.fuel.parseAmzs(page), { petrol95: 1.532, petrol98: 1.844, diesel: 1.678, changed: '2026-12-16' });
});

test('AMZS: decimal commas, foreign currencies and dates', () => {
  assert.equal(CDS.fuel.price('1,532 EUR'), 1.532);
  assert.equal(CDS.fuel.price('163,000 ALL (1,82 EUR)'), 1.82);
  assert.equal(CDS.fuel.price('1,61'), 1.61);
  assert.equal(CDS.fuel.price(''), null);
  assert.equal(CDS.fuel.price('163,000 ALL'), null, 'a non-EUR price is not mistaken for euros');
  assert.equal(CDS.fuel.date('16. 12. 2026'), '2026-12-16');
  assert.equal(CDS.fuel.date('7.1.2027'), '2027-01-07');
  assert.equal(CDS.fuel.formatDate('2026-12-16'), '16. 12. 2026');
});

test('AMZS: missing Slovenia row or missing prices give null', () => {
  assert.equal(CDS.fuel.parseAmzs(table(HEAD, [['Avstrija', '1,540 EUR', '1,756 EUR', '1,800 EUR', '12. 12. 2026']])), null);
  assert.equal(CDS.fuel.parseAmzs(table(HEAD, [['Slovenija', '', '', '', '16. 12. 2026']])), null);
  assert.equal(CDS.fuel.parseAmzs(''), null);
  assert.equal(CDS.fuel.parseAmzs(null), null);
});

test('AMZS: changed HTML – columns found by header, unknown layouts rejected', () => {
  // Reordered columns and extra markup still parse.
  const reordered = table(['Zadnja sprememba', 'Diesel', 'Država', '95'],
    [['3. 1. 2027', '<b>1,701 EUR</b>', '<span class="flag-icon flag-icon-si"></span> Slovenija ', '1,555&nbsp;EUR']]);
  same(CDS.fuel.parseAmzs(reordered), { petrol95: 1.555, petrol98: null, diesel: 1.701, changed: '2027-01-03' });
  // Headers renamed beyond recognition -> null instead of guessing which column is which.
  assert.equal(CDS.fuel.parseAmzs(table(['Country', 'A', 'B', 'C'], [['Slovenija', '1,5', '1,6', '1,7']])), null);
  // Implausible values (a unit change, say €/1000 l) are rejected.
  assert.equal(CDS.fuel.parseAmzs(table(HEAD, [['Slovenija', '1532 EUR', '1844 EUR', '1678 EUR', '16. 12. 2026']])), null);
});

test('AMZS prices replace petrol/diesel only when enabled and available', () => {
  const s = { ...CDS.store.DEFAULTS, petrolPrice: 1.4, dieselPrice: 1.45 };
  const cache = { t: Date.now(), petrol95: 1.532, petrol98: 1.844, diesel: 1.678, changed: '2026-12-16' };
  const on = CDS.fuel.apply(s, cache);
  assert.equal(on.petrolPrice, 1.532);
  assert.equal(on.dieselPrice, 1.678);
  assert.equal(on.lpgPrice, s.lpgPrice, 'LPG stays manual');
  assert.equal(CDS.fuel.sourceLabel(on.fuelSource), 'AMZS, 16. 12. 2026');
  assert.equal(CDS.fuel.apply({ ...s, autoFuelPrices: false }, cache).petrolPrice, 1.4);
  assert.equal(CDS.fuel.apply(s, null).dieselPrice, 1.45, 'falls back to settings silently');
  assert.equal(CDS.fuel.apply(s, { failedAt: Date.now() }).petrolPrice, 1.4);
  assert.equal(CDS.fuel.sourceLabel(CDS.fuel.apply(s, null).fuelSource), 'your settings');
  assert.ok(CDS.fuel.fresh(cache));
  assert.ok(!CDS.fuel.fresh({ ...cache, t: Date.now() - 25 * 3600 * 1000 }), 'cache expires after 24 h');
});

test('running costs use the AMZS diesel price', () => {
  const car = { make: 'VOLKSWAGEN', model: 'GOLF', fuel: 'diesel', year: 2018, powerKw: 85, price: 12000, mileage: 120000 };
  const result = { issues: [], market: { estimate: 12000, nextYearValue: 11000 } };
  const s = CDS.fuel.apply({ ...CDS.store.DEFAULTS, kmPerYear: 10000 }, { t: Date.now(), petrol95: 1.5, diesel: 2 });
  const c = CDS.insights.costs({ ...car, consumption: 5 }, result, s);
  assert.equal(Math.round(c.rows.find(r => r.id === 'energy').value), 1000);
  assert.equal(c.fuelSource.name, 'AMZS');
});
