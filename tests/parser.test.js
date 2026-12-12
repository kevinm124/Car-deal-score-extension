// tests/parser.test.js – runs the page parser on saved avto.net HTML, so a markup change shows
// up as a failing test instead of quietly empty fields.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { parseHTML } = require('linkedom');
const { load } = require('./load');

const CDS = load();
const BASE = 'https://www.avto.net/Ads/results_100.asp';
const page = file => parseHTML(fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8')).document;
const rows = doc => [...doc.querySelectorAll('.GO-Results-Row')].map(r => CDS.parser.parseResultRow(r, BASE));

test('results rows in the old label | value layout parse fully', () => {
  const cars = rows(page('results.html'));
  assert.ok(cars.length >= 5);
  for (const c of cars) assert.ok(c.price && c.year && c.mileage && c.fuel && c.ccm, `${c.title} is missing data`);
  assert.ok(CDS.parser.health(cars).ok);
});

test('results rows in the Dec 2026 icon | label | value layout parse fully', () => {
  const [used, fresh, ev] = rows(page('results-2026-12.html'));
  assert.deepEqual([used.price, used.year, used.mileage, used.fuel, used.gearbox, used.ccm, used.powerKw],
    [9150, 2015, 230000, 'diesel', 'manual', 1598, 96]);
  assert.equal(used.make, 'RENAULT');

  assert.equal(fresh.condition, 'new');
  assert.equal(fresh.year, new Date().getFullYear());
  assert.equal(fresh.mileage, 0);
  assert.equal(fresh.price, 29114, 'sale price');

  assert.equal(ev.fuel, 'electric');
  assert.equal(ev.powerKw, 150);
  assert.ok(CDS.parser.health([used, fresh, ev]).ok);
});

test('health check flags a results page where the data cells are gone', () => {
  const doc = page('results-2026-12.html');
  // Simulate avto.net renaming its data block: the parser then finds no fields at all.
  doc.querySelectorAll('.GO-Results-Data').forEach(d => d.remove());
  const cars = [...rows(doc), ...rows(doc)];   // 6 rows: enough to judge
  const h = CDS.parser.health(cars);
  assert.equal(h.ok, false);
  assert.deepEqual([...h.missing], ['year', 'km', 'fuel', 'engine']);
});

test('health check tolerates one missing field but not a broken listing page', () => {
  const doc = page('details.html');
  const car = CDS.parser.parseDetails(doc, 'https://www.avto.net/Ads/details.asp?id=1');
  assert.ok(car.price && car.year && car.mileage && car.fuel && car.ccm);
  assert.ok(CDS.parser.health([car]).ok);
  assert.ok(CDS.parser.health([{ ...car, mileage: null }]).ok, 'a seller can leave km out');

  doc.querySelectorAll('tr, .media-body').forEach(el => el.remove());
  const broken = CDS.parser.parseDetails(doc, 'https://www.avto.net/Ads/details.asp?id=1');
  assert.equal(CDS.parser.health([broken]).ok, false);
});

test('a few rows are not enough to call a results page broken', () => {
  assert.ok(CDS.parser.health([{ price: 1000 }, { price: 2000 }]).ok);
});
