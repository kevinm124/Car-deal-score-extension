// src/lib/mycar.js – "My car": the car the user drives now (saved in chrome.storage.sync as myCar).
// It calibrates the running-cost estimates (insurance premium, consumption, casco) and is the
// baseline listings are compared against: running costs, its market value and the net cost of
// switching. Needs scoring.js + insights.js (and market.js for the 3-year cost).
CDS.mycar = (() => {
  const { CURRENT_YEAR } = CDS.util;

  const FUELS = [['petrol', 'Petrol'], ['diesel', 'Diesel'], ['hybrid', 'Hybrid'], ['plugin', 'Plug-in hybrid'], ['electric', 'Electric'], ['lpg', 'LPG']];
  const GEARBOXES = [['manual', 'Manual'], ['automatic', 'Automatic'], ['dsg', 'DSG / dual-clutch'], ['cvt', 'CVT']];

  const num = v => {
    const n = parseFloat(String(v ?? '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  // Cleans form input into the stored shape. Unknown fuel/gearbox values are dropped.
  function normalize(input = {}) {
    const year = num(input.year);
    return {
      make: String(input.make || '').trim(),
      model: String(input.model || '').trim(),
      year: year && year >= 1950 && year <= CURRENT_YEAR + 1 ? Math.round(year) : null,
      powerKw: num(input.powerKw) ? Math.round(num(input.powerKw)) : null,
      mileage: num(input.mileage) ? Math.round(num(input.mileage)) : null,
      fuel: FUELS.some(([v]) => v === input.fuel) ? input.fuel : null,
      gearbox: GEARBOXES.some(([v]) => v === input.gearbox) ? input.gearbox : null,
      premium: num(input.premium),
      casco: input.casco === true || input.casco === 'yes' ? true : input.casco === false || input.casco === 'no' ? false : null,
      consumption: num(input.consumption),
      bonus: String(input.bonus ?? '').trim()
    };
  }

  const complete = m => !!(m && m.make && m.model && m.year && m.fuel);
  const label = m => (m ? [m.make, m.model, m.year].filter(Boolean).join(' ') : '');

  // The car in the shape the scoring/market/cost code expects.
  function toCar(m) {
    const make = CDS.data.normMake ? CDS.data.normMake(m.make) : m.make.toUpperCase();
    return {
      id: 'my-car', url: '', title: label(m), make, model: String(m.model).toUpperCase(), variant: '',
      year: m.year, month: null, mileage: m.mileage, owners: null, fuel: m.fuel, gearbox: m.gearbox,
      powerKw: m.powerKw, ccm: null, price: null, description: '', condition: 'used'
    };
  }

  // Value, known issues and calibrated yearly costs of the user's car.
  // settings: already merged with fuel prices (CDS.fuel.apply).
  function evaluate(myCar, { comps = [], eu = null, settings }) {
    if (!complete(myCar)) return null;
    const car = toCar(myCar);
    const result = CDS.scoring.evaluate(car, { comps, eu, profile: settings.profile });
    const value = result.market.estimate || null;
    car.price = value;   // insurance and value loss are based on what it's worth
    const calib = CDS.insights.calibration(myCar, { value, cascoRule: settings.cascoRule });
    const costs = CDS.insights.costs(car, result, settings, calib);
    return { myCar, car, result, market: result.market, value, calib, costs };
  }

  // A listing vs the user's car. listing: { price, costs }; mine: evaluate() output.
  // Positive differences mean the listing costs more.
  function compare(listing, mine) {
    if (!listing?.costs || !mine?.costs) return null;
    const rows = listing.costs.rows.map(r => {
      const m = mine.costs.rows.find(x => x.id === r.id);
      const diff = r.value - (m?.value || 0);
      return { id: r.id, label: r.label, listing: r.value, mine: m?.value || 0, diff, perMonth: diff / 12 };
    });
    const yearly = listing.costs.total - mine.costs.total;
    const netSwitch = listing.price && mine.value ? listing.price - mine.value : null;
    return {
      rows, yearly, monthly: yearly / 12,
      netSwitch,
      after1: netSwitch === null ? null : netSwitch + yearly,
      after3: netSwitch === null ? null : netSwitch + 3 * yearly
    };
  }

  // Everything a car costs over the next 3 years: running costs (fuel, insurance, registration,
  // maintenance) plus what is lost on value – the gap between what you pay (or what your car is
  // worth today) and what it should be worth in 3 years.
  function threeYearCost({ running, price, estimate, year }) {
    const base = estimate || price;
    if (!base || !Number.isFinite(running)) return null;
    const age = year ? Math.max(CURRENT_YEAR - year, 0) : 8;
    const later = base * CDS.market.retained(age + 3) / CDS.market.retained(age);
    return 3 * running + Math.max((price || base) - later, 0);
  }

  return { FUELS, GEARBOXES, normalize, complete, label, toCar, evaluate, compare, threeYearCost };
})();
