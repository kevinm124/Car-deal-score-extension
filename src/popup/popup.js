// src/popup/popup.js – watchlist, side-by-side compare, recently viewed and settings.
// Also used as the options page and the welcome page (opened in a full tab).
(() => {
  const { esc, eur, km, timeAgo } = CDS.util;
  const S = CDS.store;
  const params = new URLSearchParams(location.search);
  const inTab = !chrome.extension?.getViews?.({ type: 'popup' })?.includes(window);
  const main = document.getElementById('main');
  let page = params.get('page') || (inTab ? 'settings' : 'saved');
  let settings;
  let picked = new Set();
  let sortBy = 'savedAt';
  let filter = '';

  const PROFILES = {
    balanced: 'Balanced', bargain: 'Bargain hunter', reliable: 'Reliability first', resale: 'Resale value'
  };

  async function init() {
    if (inTab) document.body.classList.add('page');
    settings = await S.settings();
    applyTheme();
    document.getElementById('enabled').checked = settings.enabled;
    document.getElementById('enabled').addEventListener('change', async e => {
      settings = await S.saveSettings({ enabled: e.target.checked });
    });
    document.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.page)));
    const stats = await S.compsStats();
    document.getElementById('stats').textContent = stats.listings
      ? `Learned ${CDS.util.num(stats.listings)} price${stats.listings === 1 ? '' : 's'} · ${stats.models} models`
      : 'avto.net deal analyzer';
    go(page);
  }

  function applyTheme() {
    if (settings.theme === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', settings.theme);
  }

  async function go(p) {
    page = p;
    document.querySelectorAll('.tabs button').forEach(b => b.classList.toggle('active', b.dataset.page === p));
    const list = Object.values(await S.watchlist());
    document.getElementById('saved-count').textContent = list.length || '';
    if (p === 'saved') return renderSaved(list);
    if (p === 'compare') return renderCompare(list);
    if (p === 'recent') return renderRecent();
    if (p === 'mycar') return renderMyCar();
    if (p === 'welcome') return renderWelcome();
    return renderSettings();
  }

  // Fuel-adjusted settings and the evaluated "My car" (null when not set up), for My car and Compare.
  let dataLoaded = null;
  async function myCarContext() {
    dataLoaded = dataLoaded || CDS.data.load();
    await dataLoaded;
    const cs = CDS.fuel.apply(settings, await CDS.fuel.load(settings));
    const myCar = await S.myCar();
    let mine = null;
    if (CDS.mycar.complete(myCar)) {
      const car = CDS.mycar.toCar(myCar);
      const key = CDS.data.modelKey(car.make, car.model);
      const eu = await S.myCarEu();
      mine = CDS.mycar.evaluate(myCar, { comps: key ? await S.compsFor(key) : [], eu: eu?.data || null, settings: cs });
    }
    return { cs, myCar, mine };
  }

  const signed = v => (Math.round(v) === 0 ? eur(0) : `${v > 0 ? '+' : '−'}${eur(Math.abs(v))}`);

  const thumb = src => (src ? `<img src="${esc(src)}" alt="" loading="lazy">` : '<div class="noimg">🚗</div>');

  // ---------- saved ----------
  function spark(history) {
    if (!history || history.length < 2) return '';
    const prices = history.map(h => h.price);
    const min = Math.min(...prices), max = Math.max(...prices);
    const w = 60, h = 16;
    const pts = prices.map((p, i) => `${(i / (prices.length - 1)) * w},${max === min ? h / 2 : h - ((p - min) / (max - min)) * h}`).join(' ');
    const color = prices[prices.length - 1] < prices[0] ? 'var(--great)' : 'var(--risky)';
    return `<svg class="spark" width="${w}" height="${h}" viewBox="-1 -1 ${w + 2} ${h + 2}"><polyline fill="none" stroke="${color}" stroke-width="1.6" points="${pts}"/></svg>`;
  }

  function renderSaved(list) {
    if (!list.length) {
      main.innerHTML = `<div class="empty"><div class="big">☆</div>
        <b>No saved cars yet</b><p>Open a listing on <a href="https://www.avto.net/" target="_blank">avto.net</a> and press ☆ in the DealScore panel.
        Saved cars get price-drop tracking and can be compared side by side.</p></div>`;
      return;
    }
    const sorters = {
      savedAt: (a, b) => b.savedAt - a.savedAt,
      score: (a, b) => b.score - a.score,
      price: (a, b) => a.price - b.price,
      drop: (a, b) => (a.price - a.priceHistory[0].price) - (b.price - b.priceHistory[0].price)
    };
    const shown = list
      .filter(c => !filter || `${c.title} ${c.note}`.toLowerCase().includes(filter.toLowerCase()))
      .sort(sorters[sortBy]);
    main.innerHTML = `
      <div class="toolbar">
        <input id="filter" placeholder="Filter saved cars…" value="${esc(filter)}">
        <select id="sort">
          <option value="savedAt">Newest</option><option value="score">Best score</option>
          <option value="price">Cheapest</option><option value="drop">Biggest drop</option>
        </select>
      </div>
      ${picked.size ? `<div class="toolbar"><span class="sub">${picked.size} selected</span><div class="spacer"></div><button class="btn primary" id="go-compare">Compare ${picked.size}</button></div>` : ''}
      ${shown.map(card).join('')}
      <p class="sub">Tick up to 3 cars to compare them. Prices update whenever you revisit a listing or its search results.</p>`;
    main.querySelector('#sort').value = sortBy;
    main.querySelector('#sort').addEventListener('change', e => { sortBy = e.target.value; renderSaved(list); });
    main.querySelector('#filter').addEventListener('input', e => {
      filter = e.target.value;
      const pos = e.target.selectionStart;
      renderSaved(list);
      const f = main.querySelector('#filter'); f.focus(); f.setSelectionRange(pos, pos);
    });
    main.querySelector('#go-compare')?.addEventListener('click', () => go('compare'));
    main.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', async () => {
      await S.removeListing(b.dataset.remove);
      picked.delete(b.dataset.remove);
      go('saved');
    }));
    main.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('change', () => {
      if (b.checked && picked.size >= 3) { b.checked = false; return; }
      b.checked ? picked.add(b.dataset.pick) : picked.delete(b.dataset.pick);
      renderSaved(list);
    }));
    main.querySelectorAll('[data-note]').forEach(i => i.addEventListener('change', () => S.updateListing(i.dataset.note, { note: i.value })));
  }

  function card(c) {
    const first = c.priceHistory?.[0]?.price;
    const diff = first && c.price !== first ? c.price - first : 0;
    return `<div class="card">
      ${thumb(c.image)}
      <div style="min-width:0">
        <div class="t"><a href="${esc(c.url)}" target="_blank" title="${esc(c.title)}">${esc(c.title)}</a></div>
        <div class="m">${c.year || '?'} · ${km(c.mileage)} · ${esc(c.fuel || '')}${c.location ? ` · ${esc(c.location.split(',').pop().trim())}` : ''}</div>
        <div><span class="p">${eur(c.price)}</span>${diff ? `<span class="chg ${diff < 0 ? 'down' : 'up'}">${diff < 0 ? '↓' : '↑'} ${eur(Math.abs(diff))}</span>` : ''} ${spark(c.priceHistory)}</div>
        <div class="m">Saved ${timeAgo(c.savedAt)}${c.estimate ? ` · est. ${eur(c.estimate)}` : ''}</div>
      </div>
      <div class="side">
        <div class="score tone-${c.verdict?.tone || 'fair'}" title="${esc(c.verdict?.label || '')}">${c.score}</div>
        <div><input type="checkbox" class="pick" data-pick="${c.id}" ${picked.has(c.id) ? 'checked' : ''} title="Select to compare"><button class="mini" data-remove="${c.id}" title="Remove">✕</button></div>
      </div>
      <input class="note-input" data-note="${c.id}" placeholder="Add a note (seller said…, viewing on…)" value="${esc(c.note || '')}">
    </div>`;
  }

  // ---------- compare ----------
  async function renderCompare(list) {
    let cars = list.filter(c => picked.has(c.id));
    if (cars.length < 2) cars = [...list].sort((a, b) => b.score - a.score).slice(0, 3);
    if (cars.length < 2) {
      main.innerHTML = `<div class="empty"><div class="big">⇄</div><b>Save at least two cars</b><p>Then pick them in the Saved tab to compare side by side.</p></div>`;
      return;
    }
    const best = (vals, dir) => {
      const nums = vals.map(v => (typeof v === 'number' ? v : null));
      const valid = nums.filter(v => v !== null);
      if (valid.length < 2) return [];
      const target = dir === 'max' ? Math.max(...valid) : Math.min(...valid);
      // Highlight only when the cars actually differ; ties all share the highlight.
      return valid.every(v => v === target) ? [] : nums.map((v, i) => (v === target ? i : -1)).filter(i => i >= 0);
    };
    const row = (label, values, fmt = v => v ?? '–', dir) => {
      const b = dir ? best(values, dir) : [];
      return `<tr><th>${label}</th>${values.map((v, i) => `<td class="${b.includes(i) ? 'best' : ''}">${fmt(v)}</td>`).join('')}</tr>`;
    };
    const catIds = cars[0].categories?.map(c => c.id) || [];
    const { cs, myCar, mine } = await myCarContext();
    if (page !== 'compare') return;
    // 3-year cost of each saved car, from its snapshot (likely known issues count as moderate).
    const threeYears = cars.map(c => {
      const result = { issues: (c.issues || []).map(() => ({ status: 'likely', sev: 2 })), market: { estimate: c.estimate } };
      const costs = CDS.insights.costs(c, result, cs, mine?.calib || null);
      return CDS.mycar.threeYearCost({ running: costs.running, price: c.price, estimate: c.estimate, year: c.year });
    });
    const mine3 = mine?.value ? CDS.mycar.threeYearCost({ running: mine.costs.running, price: mine.value, estimate: mine.value, year: myCar.year }) : null;
    main.innerHTML = `
      <p class="sub">${picked.size >= 2 ? 'Your selection' : 'Your top-scoring saved cars'} · best value per row in green</p>
      <table class="cmp">
        <thead><tr><th></th>${cars.map(c => `<td>${c.image ? `<img src="${esc(c.image)}" alt="">` : ''}<a href="${esc(c.url)}" target="_blank" style="color:inherit">${esc(c.title)}</a></td>`).join('')}</tr></thead>
        <tbody>
          ${row('DealScore', cars.map(c => c.score), v => `<b>${v}</b>`, 'max')}
          ${row('Price', cars.map(c => c.price), eur, 'min')}
          ${row('vs market', cars.map(c => (c.estimate ? (c.price - c.estimate) / c.estimate : null)), v => (v === null ? '–' : CDS.util.pct(v)), 'min')}
          ${row('Year', cars.map(c => c.year), v => v ?? '–', 'max')}
          ${row('Mileage', cars.map(c => c.mileage), km, 'min')}
          ${row('Owners', cars.map(c => c.owners), v => v ?? '?', 'min')}
          ${row('Power', cars.map(c => c.powerKw), v => (v ? `${v} kW` : '–'), 'max')}
          ${row('Fuel', cars.map(c => c.fuel))}
          ${row('Gearbox', cars.map(c => c.gearbox))}
          ${catIds.map(id => row(cars[0].categories.find(c => c.id === id).label, cars.map(c => c.categories?.find(x => x.id === id)?.score), v => v ?? '–', 'max')).join('')}
          ${row('Total cost, 3 years', threeYears, v => (v === null ? '–' : `${eur(v)}${mine3 !== null ? `<br><small class="sub">${signed(v - mine3)} vs my car</small>` : ''}`), 'min')}
          ${row('Known issues', cars.map(c => c.issues), v => (v?.length ? v.map(esc).join('<br>') : '<span class="down">None matched</span>'))}
        </tbody>
      </table>
      <p class="sub">Total cost, 3 years = fuel, insurance, registration and maintenance for 3 years plus the value lost between the asking price and the expected value in 3 years.
      ${mine3 !== null ? `My car (${esc(CDS.mycar.label(myCar))}): <b>${eur(mine3)}</b> over the same 3 years.` : mine ? 'My car has no price estimate yet, so it isn’t included.' : 'Set up <a href="#" id="to-mycar">My car</a> to compare against what you drive now.'}</p>`;
    main.querySelector('#to-mycar')?.addEventListener('click', e => { e.preventDefault(); go('mycar'); });
  }

  // ---------- recent ----------
  async function renderRecent() {
    const hist = await S.history();
    if (!hist.length) {
      main.innerHTML = `<div class="empty"><div class="big">◷</div><b>Nothing viewed yet</b><p>Listings you open on avto.net appear here with their score.</p></div>`;
      return;
    }
    main.innerHTML = `${hist.map(h => `<div class="card">
        ${thumb(h.image)}
        <div style="min-width:0"><div class="t"><a href="${esc(h.url)}" target="_blank" title="${esc(h.title)}">${esc(h.title)}</a></div>
          <div class="m">${h.year || '?'} · ${km(h.mileage)}</div><div class="p">${eur(h.price)}</div><div class="m">${timeAgo(h.t)}</div></div>
        <div class="side"><div class="score tone-${h.verdict?.tone || 'fair'}">${h.score}</div></div>
      </div>`).join('')}
      <button class="btn danger" id="clear-hist">Clear history</button>`;
    main.querySelector('#clear-hist').addEventListener('click', async () => { await S.clearHistory(); renderRecent(); });
  }

  // ---------- settings ----------
  async function renderSettings() {
    const stats = await S.compsStats();
    const seg = (key, opts) => `<div class="seg" data-seg="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${settings[key] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
    const toggle = key => `<label class="switch"><input type="checkbox" data-bool="${key}" ${settings[key] ? 'checked' : ''}><span></span></label>`;
    const num = (key, step) => `<input type="number" step="${step}" data-num="${key}" value="${settings[key]}">`;
    const fuel = await CDS.fuel.load(settings);
    const fuelNum = (key, amzs) => (fuel ? `<input type="number" value="${amzs}" readonly title="From AMZS – turn off “Fuel prices from AMZS” to enter your own">` : num(key, 0.01));
    const fuelNote = fuel ? `Petrol 95 and diesel from AMZS, last change ${CDS.fuel.formatDate(fuel.changed) || '?'}. LPG and electricity are yours.`
      : settings.autoFuelPrices ? 'AMZS prices aren’t available right now, so the prices below are used.'
      : 'Off: the prices below are used. When on, amzs.si is checked at most once a day.';
    main.innerHTML = `
      <div class="group"><h3>Appearance</h3>
        <div class="set"><div>Theme</div>${seg('theme', [['auto', 'Auto'], ['dark', 'Dark'], ['light', 'Light']])}</div>
        <div class="set"><div>Panel position</div>${seg('position', [['left', 'Left'], ['right', 'Right']])}</div>
        <div class="set"><div>Open panel automatically<small>Otherwise it starts minimised (Alt+Shift+D toggles)</small></div>${toggle('autoOpen')}</div>
      </div>
      <div class="group"><h3>Scoring</h3>
        <div class="set"><div>Profile<small>Changes how much each category counts</small></div>
          <select data-select="profile">${Object.entries(PROFILES).map(([v, l]) => `<option value="${v}" ${settings.profile === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
        <div class="set"><div>Badges on search results</div>${toggle('resultsBadges')}</div>
        <div class="set"><div>Compare with EU market<small>Looks up similar cars on AutoScout24 (DE, AT, IT, FR, NL, BE, ES, LU). Only make, model, year, km, fuel, gearbox and power are sent.</small></div>${toggle('euCompare')}</div>
        <div class="set"><div>Learn prices while browsing<small>${CDS.util.num(stats.listings)} listings across ${stats.models} models remembered (only on this computer)</small></div>${toggle('learnPrices')}</div>
      </div>
      <div class="group"><h3>Running-cost assumptions</h3>
        <div class="set"><div>Kilometres per year</div>${num('kmPerYear', 1000)}</div>
        <div class="set"><div>Fuel prices from AMZS<small>${fuelNote}</small></div>${toggle('autoFuelPrices')}</div>
        <div class="set"><div>Petrol €/l</div>${fuelNum('petrolPrice', fuel?.petrol95)}</div>
        <div class="set"><div>Diesel €/l</div>${fuelNum('dieselPrice', fuel?.diesel)}</div>
        <div class="set"><div>LPG €/l</div>${num('lpgPrice', 0.01)}</div>
        <div class="set"><div>Electricity €/kWh</div>${num('kwhPrice', 0.01)}</div>
        <div class="set"><div>Plug-in hybrids: % of km on electricity<small>Fuel and charging are costed separately and weighted by this share</small></div>${num('phevElectricPct', 5)}</div>
        <div class="set"><div>Casco on listings<small>“As on my car” uses your My car choice for every listing</small></div>${seg('cascoRule', [['mycar', 'As on my car'], ['age', 'Under 5 years']])}</div>
      </div>
      <div class="group"><h3>Data</h3>
        <div class="set"><div>Backup<small>Settings, My car, watchlist, checklist ticks and recently viewed as JSON</small></div>
          <div><button class="btn" id="export">Export</button> <button class="btn" id="import">Import</button><input type="file" id="import-file" accept="application/json" hidden></div></div>
        <div class="set"><div>Learned prices</div><button class="btn danger" id="clear-comps">Clear</button></div>
      </div>
      <p class="sub">DealScore runs in your browser and keeps everything on this computer. The only requests it makes are the AutoScout24 price lookup and AMZS fuel prices, and neither includes anything about you. Scores are estimates – always get a pre-purchase inspection.</p>`;

    main.querySelectorAll('[data-seg]').forEach(s => s.addEventListener('click', async e => {
      const v = e.target.closest('button')?.dataset.v;
      if (!v) return;
      settings = await S.saveSettings({ [s.dataset.seg]: v });
      applyTheme();
      renderSettings();
    }));
    main.querySelectorAll('[data-bool]').forEach(i => i.addEventListener('change', async () => {
      settings = await S.saveSettings({ [i.dataset.bool]: i.checked });
      if (i.dataset.bool === 'autoFuelPrices') renderSettings();
    }));
    main.querySelectorAll('[data-num]').forEach(i => i.addEventListener('change', async () => {
      let v = parseFloat(i.value);
      if (i.dataset.num === 'phevElectricPct') v = isNaN(v) ? NaN : CDS.util.clamp(v, 0, 100);
      if (!isNaN(v) && (v > 0 || i.dataset.num === 'phevElectricPct')) settings = await S.saveSettings({ [i.dataset.num]: v });
    }));
    main.querySelectorAll('[data-select]').forEach(i => i.addEventListener('change', async () => { settings = await S.saveSettings({ [i.dataset.select]: i.value }); }));
    main.querySelector('#clear-comps').addEventListener('click', async () => {
      if (confirm('Forget all learned prices?')) { await S.clearComps(); renderSettings(); }
    });
    main.querySelector('#export').addEventListener('click', async () => {
      const blob = new Blob([JSON.stringify(await S.exportAll(), null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `dealscore-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
    });
    main.querySelector('#import').addEventListener('click', () => main.querySelector('#import-file').click());
    main.querySelector('#import-file').addEventListener('change', async e => {
      const file = e.target.files[0];
      if (!file) return;
      try {
        await S.importAll(JSON.parse(await file.text()));
        settings = await S.settings();
        applyTheme();
        go('saved');
      } catch (err) { alert(`Could not import: ${err.message}`); }
    });
  }

  // ---------- my car ----------
  async function renderMyCar() {
    const { cs, myCar, mine } = await myCarContext();
    if (page !== 'mycar') return;
    const m = myCar || {};
    const opt = (list, v) => `<option value="">–</option>${list.map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}`;
    const input = (name, type, value, attrs = '') => `<input class="field" name="${name}" type="${type}" value="${esc(value ?? '')}" ${attrs}>`;
    const unit = m.fuel === 'electric' ? 'kWh' : 'l';
    main.innerHTML = `
      <p class="sub">The car you drive now. DealScore uses what you really pay to calibrate running costs for every listing, and compares listings with it. Stored only in your browser profile.</p>
      <form id="mycar" class="mycar">
        <label>Make${input('make', 'text', m.make, 'placeholder="Volkswagen" required')}</label>
        <label>Model${input('model', 'text', m.model, 'placeholder="Golf" required')}</label>
        <label>Year${input('year', 'number', m.year, 'min="1950" required')}</label>
        <label>Power (kW)${input('powerKw', 'number', m.powerKw, 'min="1"')}</label>
        <label>Mileage (km)${input('mileage', 'number', m.mileage, 'min="0" step="1000"')}</label>
        <label>Fuel<select class="field" name="fuel" required>${opt(CDS.mycar.FUELS, m.fuel)}</select></label>
        <label>Gearbox<select class="field" name="gearbox">${opt(CDS.mycar.GEARBOXES, m.gearbox)}</select></label>
        <label>Insurance €/year<small>Your actual premium</small>${input('premium', 'number', m.premium, 'min="0" step="10"')}</label>
        <label>Casco<select class="field" name="casco">${opt([['yes', 'Yes'], ['no', 'No']], m.casco === true ? 'yes' : m.casco === false ? 'no' : '')}</select></label>
        <label>Consumption<small><span id="unit">${unit}</span>/100 km, real</small>${input('consumption', 'number', m.consumption, 'min="0" step="0.1"')}</label>
        <label>Bonus class<small>Optional</small>${input('bonus', 'text', m.bonus, 'placeholder="e.g. 45 %"')}</label>
        <div class="actions"><button class="btn primary" type="submit">Save</button>${myCar ? ' <button class="btn danger" type="button" id="clear-mycar">Remove</button>' : ''}</div>
      </form>
      ${mine ? myCarSummary(mine, cs) : myCar ? '<p class="sub">Fill in make, model, year and fuel to use My car.</p>' : ''}`;

    const form = main.querySelector('#mycar');
    form.fuel.addEventListener('change', () => { main.querySelector('#unit').textContent = form.fuel.value === 'electric' ? 'kWh' : 'l'; });
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const data = Object.fromEntries(new FormData(form).entries());
      await S.saveMyCar(CDS.mycar.normalize(data));
      renderMyCar();
    });
    main.querySelector('#clear-mycar')?.addEventListener('click', async () => {
      if (confirm('Remove My car? Costs go back to the generic estimates.')) { await S.saveMyCar(null); renderMyCar(); }
    });
    main.querySelector('#mycar-eu')?.addEventListener('click', async e => {
      e.target.disabled = true;
      e.target.textContent = 'Checking AutoScout24…';
      try {
        const res = await chrome.runtime.sendMessage({ type: 'euMarket', queries: CDS.eu.queries(mine.car) });
        if (!res || res.error) throw new Error(res?.error || 'no response');
        await S.saveMyCarEu(res);
      } catch (err) { alert(`EU lookup failed: ${err.message}`); }
      renderMyCar();
    });
  }

  function myCarSummary(mine, cs) {
    const mk = mine.market, k = mine.calib || {}, raw = k.raw || {};
    const fx = (v, r, lo, hi) => (v ? `×${v.toFixed(2).replace('.', ',')}${r && (r < lo || r > hi) ? ` <small>(capped – measured ×${r.toFixed(2).replace('.', ',')})</small>` : ''}` : '<span class="sub">not set</span>');
    const src = [mk.comps && `${mk.comps} avto.net`, mk.eu?.count && `${mk.eu.count} EU`, /reference/.test(mk.source || '') && 'reference'].filter(Boolean).join(' + ');
    return `<div class="group"><h3>Your car</h3>
        <div class="set"><div>Estimated value<small>${mk.estimate ? `${eur(mk.low)}–${eur(mk.high)} · ${esc(mk.confidence)} confidence · ${esc(src || 'reference')}` : 'No price data yet – browse its search results on avto.net'}</small></div><b>${mk.estimate ? eur(mk.estimate) : '–'}</b></div>
        ${settings.euCompare ? `<div class="set"><div>EU prices<small>${mk.eu?.count ? `${mk.eu.count} comparable listings on AutoScout24` : 'Optional: adds AutoScout24 listings to the estimate'}</small></div><button class="btn" id="mycar-eu">${mk.eu ? 'Check again' : 'Check EU prices'}</button></div>` : ''}
      </div>
      <div class="group"><h3>Calibration</h3>
        <div class="set"><div>Insurance factor<small>Your premium vs the generic formula (${eur(raw.formula)}), limited to 0,6–1,6</small></div><div>${fx(k.insuranceFactor, raw.insurance, 0.6, 1.6)}</div></div>
        <div class="set"><div>Consumption factor<small>Your consumption vs the default for ${esc(mine.car.fuel)} (${String(CDS.insights.defaultConsumption(mine.car)).replace('.', ',')}), limited to 0,7–1,5</small></div><div>${fx(k.consumptionFactor, raw.consumption, 0.7, 1.5)}</div></div>
        <div class="set"><div>Casco on listings</div><div>${settings.cascoRule === 'age' ? 'Under 5 years' : k.casco === null || k.casco === undefined ? 'Under 5 years <small class="sub">(casco not set)</small>' : k.casco ? 'Yes' : 'No'}</div></div>
      </div>
      <div class="group"><h3>Yearly running costs</h3>
        ${mine.costs.rows.map(r => `<div class="set"><div>${esc(r.label)}<small>${esc(r.hint)}</small></div><b>${eur(r.value)}</b></div>`).join('')}
        <div class="set"><div><b>Total</b><small>${eur(mine.costs.perMonth)} / month · fuel: ${esc(CDS.fuel.sourceLabel(cs.fuelSource))}</small></div><b>${eur(mine.costs.total)}</b></div>
      </div>`;
  }

  function renderWelcome() {
    main.innerHTML = `<div class="welcome">
      <h1>Welcome to DealScore</h1>
      <p>Open any car on <a href="https://www.avto.net/" target="_blank" style="color:var(--accent)">avto.net</a> and DealScore shows you whether it’s a good deal – and what to check before you buy.</p>
      <div class="features">
        <div class="feature"><div class="ic">◎</div><b>0–100 deal score</b><span>Price, mileage, history, reliability, age and resale – weighted by the profile you choose.</span></div>
        <div class="feature"><div class="ic">€</div><b>Market price estimate</b><span>Gets sharper the more search results you browse – DealScore learns real asking prices.</span></div>
        <div class="feature"><div class="ic">⚙</div><b>Real known problems</b><span>Engine- and year-specific issues (PureTech belt, N47 chain, DSG…) with repair costs and what to check.</span></div>
        <div class="feature"><div class="ic">✓</div><b>Inspection checklist</b><span>Tailored to fuel, gearbox and mileage, plus a ready-to-send message for the seller in Slovene.</span></div>
        <div class="feature"><div class="ic">⇣</div><b>Negotiation plan</b><span>Opening offer, target and walk-away price with the arguments to back them up.</span></div>
        <div class="feature"><div class="ic">★</div><b>Watchlist & compare</b><span>Save cars, track price drops and compare up to three side by side.</span></div>
      </div>
      <p class="disclaimer"><b>DealScore is a guide, not advice.</b> It doesn’t tell you to buy or avoid any car. Scores, price estimates and known issues are automated and can be wrong, and the listing data comes from the seller. Always inspect the car, have a mechanic check it and verify its history before you decide.</p>
      <a class="btn primary" href="https://www.avto.net/" target="_blank" style="text-decoration:none;display:inline-block">Start browsing avto.net →</a>
    </div>`;
  }

  init();
})();
