// tests/mycar.test.js – "My car": calibrated running costs, comparison, plug-in hybrids and backups.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load, memoryChrome } = require('./load');

const CDS = load();
const Y = CDS.util.CURRENT_YEAR;
const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);
const row = (costs, id) => costs.rows.find(r => r.id === id).value;

const SETTINGS = { ...CDS.store.DEFAULTS, kmPerYear: 10000, petrolPrice: 1.5, dieselPrice: 1.6, kwhPrice: 0.2, phevElectricPct: 40, fuelSource: { name: 'settings' } };
const NO_ISSUES = { issues: [], market: { estimate: 15000, nextYearValue: 13500 } };
const golf = { make: 'Volkswagen', model: 'Golf', year: 2016, powerKw: 85, mileage: 150000, fuel: 'diesel', gearbox: 'manual', premium: 400, casco: false, consumption: 5.2, bonus: '' };
const listing = over => ({ make: 'SKODA', model: 'OCTAVIA', year: Y - 2, powerKw: 110, mileage: 40000, fuel: 'diesel', gearbox: 'dsg', price: 22000, ...over });

test('My car input is cleaned before saving', () => {
  const m = CDS.mycar.normalize({ make: ' Volkswagen ', model: 'Golf', year: '2016', powerKw: '85', mileage: '150000', fuel: 'diesel', gearbox: 'turbo', premium: '412,50', casco: 'yes', consumption: '5,2', bonus: '' });
  assert.equal(m.make, 'Volkswagen');
  assert.equal(m.year, 2016);
  assert.equal(m.premium, 412.5);
  assert.equal(m.consumption, 5.2);
  assert.equal(m.casco, true);
  assert.equal(m.gearbox, null, 'unknown gearbox values are dropped');
  assert.equal(CDS.mycar.normalize({ casco: '' }).casco, null);
  assert.equal(CDS.mycar.normalize({ year: '1820' }).year, null);
  assert.ok(CDS.mycar.complete(m));
  assert.ok(!CDS.mycar.complete({ ...m, fuel: null }));
});

test('calibration: premium and consumption factors vs the formulas, with limits', () => {
  const k = CDS.insights.calibration(golf, { value: 10000 });
  const formula = 230 + 85 * 1.9 + 10000 * 0.006;   // no casco
  close(k.raw.formula, formula);
  close(k.insuranceFactor, 400 / formula);
  close(k.consumptionFactor, 5.2 / 5.8);
  assert.equal(k.casco, false);

  const extreme = CDS.insights.calibration({ ...golf, premium: 3000, consumption: 2 }, { value: 10000 });
  assert.equal(extreme.insuranceFactor, 1.6, 'insurance factor capped at 1.6');
  assert.equal(extreme.consumptionFactor, 0.7, 'consumption factor floored at 0.7');
  assert.equal(CDS.insights.calibration({ ...golf, premium: 50, consumption: 20 }).insuranceFactor, 0.6);
  assert.equal(CDS.insights.calibration({ ...golf, premium: 50, consumption: 20 }).consumptionFactor, 1.5);

  const partial = CDS.insights.calibration({ ...golf, premium: null, consumption: null, casco: null });
  assert.equal(partial.insuranceFactor, null);
  assert.equal(partial.consumptionFactor, null);
  assert.equal(partial.casco, null);
  assert.equal(CDS.insights.calibration({ ...golf, casco: true }, { cascoRule: 'age' }).casco, null, '"Under 5 years" ignores My car casco');
});

test('calibrated costs: insurance and fuel scaled, casco from My car replaces the age rule', () => {
  const car = listing();
  const generic = CDS.insights.costs(car, NO_ISSUES, SETTINGS);
  assert.ok(!generic.calibrated);
  close(row(generic, 'insurance'), 230 + 110 * 1.9 + 22000 * 0.028, 0.5);   // under 5 years: casco
  close(row(generic, 'energy'), 100 * 5.8 * 1.6, 0.5);

  const k = { insuranceFactor: 0.8, consumptionFactor: 1.2, casco: false };
  const cal = CDS.insights.costs(car, NO_ISSUES, SETTINGS, k);
  assert.ok(cal.calibrated);
  close(row(cal, 'insurance'), (230 + 110 * 1.9 + 22000 * 0.006) * 0.8, 0.5);
  close(row(cal, 'energy'), 100 * 5.8 * 1.2 * 1.6, 0.5);
  assert.match(cal.rows.find(r => r.id === 'insurance').hint, /calibrated to your car/);
  assert.match(cal.rows.find(r => r.id === 'energy').hint, /calibrated to your car/);

  // Casco "yes" on My car applies to an old listing too.
  const old = listing({ year: Y - 10, price: 6000 });
  close(row(CDS.insights.costs(old, NO_ISSUES, SETTINGS, { casco: true }), 'insurance'), 230 + 110 * 1.9 + 6000 * 0.028, 0.5);
  close(row(CDS.insights.costs(old, NO_ISSUES, SETTINGS, { casco: null }), 'insurance'), 230 + 110 * 1.9 + 6000 * 0.006, 0.5);
});

test('plug-in hybrid: petrol and electricity costed separately by electric share', () => {
  const phev = listing({ fuel: 'plugin', consumption: 1.4 });   // WLTP figure is ignored
  close(row(CDS.insights.costs(phev, NO_ISSUES, SETTINGS), 'energy'), 100 * (0.6 * 6.5 * 1.5 + 0.4 * 18 * 0.2));
  close(row(CDS.insights.costs(phev, NO_ISSUES, { ...SETTINGS, phevElectricPct: 0 }), 'energy'), 100 * 6.5 * 1.5);
  close(row(CDS.insights.costs(phev, NO_ISSUES, { ...SETTINGS, phevElectricPct: 100 }), 'energy'), 100 * 18 * 0.2);
  const withFactor = CDS.insights.costs(phev, NO_ISSUES, SETTINGS, { consumptionFactor: 1.1 });
  close(row(withFactor, 'energy'), 1.1 * 100 * (0.6 * 6.5 * 1.5 + 0.4 * 18 * 0.2));
  assert.match(withFactor.rows[0].hint, /40% electric/);
});

test('My car is valued and costed with its own calibration', () => {
  const mine = CDS.mycar.evaluate(golf, { settings: SETTINGS });
  assert.ok(mine.value > 1000, 'reference data gives a value');
  assert.equal(mine.car.make, 'VOLKSWAGEN');
  close(mine.calib.raw.formula, 230 + 85 * 1.9 + mine.value * 0.006);
  close(row(mine.costs, 'insurance'), 400, 0.5);   // calibrated back to the real premium
  close(row(mine.costs, 'energy'), 100 * 5.2 * 1.6, 0.5);   // real consumption
  assert.equal(CDS.mycar.evaluate({ ...golf, fuel: null }, { settings: SETTINGS }), null);
});

test('listing vs my car: per-line differences and the net cost of switching', () => {
  const mk = (vals, total) => ({ rows: Object.entries(vals).map(([id, value]) => ({ id, label: id, value })), total });
  const mine = { value: 8000, costs: mk({ energy: 1000, insurance: 400, registration: 230, maintenance: 900, depreciation: 700 }, 3230) };
  const theirs = { price: 20000, costs: mk({ energy: 800, insurance: 700, registration: 300, maintenance: 500, depreciation: 1800 }, 4100) };
  const v = CDS.mycar.compare(theirs, mine);
  assert.equal(v.rows.find(r => r.id === 'energy').diff, -200);
  assert.equal(v.rows.find(r => r.id === 'insurance').perMonth, 25);
  assert.equal(v.yearly, 870);
  close(v.monthly, 72.5);
  assert.equal(v.netSwitch, 12000);
  assert.equal(v.after1, 12870);
  assert.equal(v.after3, 14610);
  assert.equal(CDS.mycar.compare(theirs, { ...mine, value: null }).netSwitch, null, 'no value -> no switching cost');
});

test('3-year cost: running costs plus value lost from the price paid', () => {
  const later = 10000 * CDS.market.retained(8) / CDS.market.retained(5);
  close(CDS.mycar.threeYearCost({ running: 2000, price: 10000, estimate: 10000, year: Y - 5 }), 6000 + 10000 - later);
  // Overpaying is lost too: value in 3 years follows the estimate, not the price.
  close(CDS.mycar.threeYearCost({ running: 2000, price: 11000, estimate: 10000, year: Y - 5 }), 6000 + 11000 - later);
  assert.equal(CDS.mycar.threeYearCost({ running: 2000, price: null, estimate: null, year: Y }), null);
});

test('backup: export includes checks, history and My car; import restores them all', async () => {
  const chrome = memoryChrome();
  const A = load({ chrome }).store;
  const car = { id: '1', url: 'u', title: 'Golf', make: 'VW', model: 'GOLF', price: 9000, year: 2016 };
  const result = { score: 70, verdict: { tone: 'good' }, market: { estimate: 9500 }, categories: [], issues: [] };
  await A.saveListing(car, result);
  await A.addHistory(car, result);
  await A.setChecks('1', ['vin', 'cold']);
  await A.saveMyCar(CDS.mycar.normalize(golf));
  await A.saveMyCarEu({ listings: [], total: 0 });
  await A.saveSettings({ kmPerYear: 22000, autoFuelPrices: false });
  const backup = JSON.parse(JSON.stringify(await A.exportAll()));
  assert.equal(backup.version, 2);
  assert.deepEqual(backup.checks, { 1: ['vin', 'cold'] });
  assert.equal(backup.history.length, 1);
  assert.equal(backup.myCar.premium, 400);

  const fresh = memoryChrome();
  const B = load({ chrome: fresh }).store;
  await B.addHistory({ ...car, id: '2', title: 'Clio' }, result);
  await B.importAll(backup);
  assert.equal((await B.settings()).kmPerYear, 22000);
  assert.equal((await B.settings()).autoFuelPrices, false);
  assert.equal((await B.myCar()).model, 'Golf');
  assert.deepEqual([...await B.checks('1')], ['vin', 'cold']);
  assert.deepEqual((await B.history()).map(h => h.id).sort(), ['1', '2'], 'history is merged, not replaced');
  assert.ok((await B.watchlist())['1']);
  assert.equal(await B.myCarEu(), null, 'importing My car clears its cached EU prices');

  // A version-1 backup (no checks/history/myCar) leaves those alone.
  await B.importAll({ version: 1, settings: backup.settings, watchlist: {} });
  assert.equal((await B.myCar()).model, 'Golf');
  await assert.rejects(B.importAll(null));
});

test('manifest and popup load the new modules', () => {
  const root = path.join(__dirname, '..');
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  const details = manifest.content_scripts.find(c => c.js.includes('src/content/details.js')).js;
  assert.ok(details.indexOf('src/lib/fuel.js') > -1 && details.indexOf('src/lib/mycar.js') < details.indexOf('src/content/details.js'));
  assert.ok(manifest.host_permissions.includes('https://www.amzs.si/*'));
  const popup = fs.readFileSync(path.join(root, 'src/popup/popup.html'), 'utf8');
  ['knownIssues.js', 'scoring.js', 'insights.js', 'eu.js', 'fuel.js', 'mycar.js'].forEach(f => assert.ok(popup.includes(f), f));
  assert.ok(popup.indexOf('mycar.js') < popup.indexOf('popup.js'));
  const bg = fs.readFileSync(path.join(root, 'src/background.js'), 'utf8');
  assert.match(bg, /importScripts\([^)]*lib\/fuel\.js/);
});
