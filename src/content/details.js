// src/content/details.js – the DealScore panel on avto.net listing pages.
(() => {
  const { esc, eur, km, pct, clamp, timeAgo } = CDS.util;

  const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'issues', label: 'Known issues' },
    { id: 'inspect', label: 'Checklist' },
    { id: 'negotiate', label: 'Negotiate' },
    { id: 'costs', label: 'Costs' }
  ];

  const state = {
    car: null, result: null, settings: null, saved: false, priceChange: null,
    tab: 'overview', checks: [], openCats: new Set(), overrides: {}
  };
  let root, shadow;

  async function init() {
    state.settings = await CDS.store.settings();
    if (!state.settings.enabled) return;
    await CDS.data.load();

    state.car = CDS.parser.parseDetails(document, location.href);
    if (!state.car.price && !state.car.make) return;   // not a listing we understand

    // Learn from the listing itself, then track price on saved cars.
    if (state.settings.learnPrices && CDS.parser.health([state.car]).ok) await CDS.store.learn([state.car]);
    const tracked = await CDS.store.trackPrice(state.car.id, state.car.price);
    state.saved = !!tracked;
    if (tracked?.item) {
      const first = tracked.item.priceHistory[0];
      if (first && first.price !== state.car.price) state.priceChange = { diff: state.car.price - first.price, since: first.t };
    }
    state.checks = await CDS.store.checks(state.car.id);
    await loadMyCar();
    await score();
    await CDS.store.addHistory(state.car, state.result);
    if (state.saved) await CDS.store.saveListing(state.car, state.result);

    mount();
    render();
    if (!state.settings.autoOpen) minimize();
    chrome.runtime.sendMessage({ type: 'score', score: state.result.score, tone: state.result.verdict.tone }).catch(() => {});
    if (state.settings.euCompare) loadEu();
    loadFuel();
  }

  // AMZS fuel prices (cached by the background worker); only the Costs tab changes.
  async function loadFuel() {
    const fuel = await CDS.fuel.load(state.settings);
    if (!fuel || !root) return;
    state.fuel = fuel;
    await score();
    render();
  }

  // Settings as used for running costs: AMZS petrol/diesel prices when enabled and available.
  const costSettings = () => CDS.fuel.apply(state.settings, state.fuel);

  // EU comparison from AutoScout24 arrives after the first render, then the score is refreshed.
  async function loadEu() {
    const queries = CDS.eu.queries(state.car);
    if (!queries.length) return;
    state.euStatus = 'loading';
    render();
    try {
      const res = await chrome.runtime.sendMessage({ type: 'euMarket', queries });
      if (!res || res.error) throw new Error(res?.error || 'no response');
      state.eu = res;
      state.euStatus = 'done';
    } catch (err) {
      console.warn('[DealScore] EU lookup failed', err);
      state.euStatus = 'error';
    }
    await score();
    render();
    chrome.runtime.sendMessage({ type: 'score', score: state.result.score, tone: state.result.verdict.tone }).catch(() => {});
  }

  async function loadMyCar() {
    state.myCar = await CDS.store.myCar();
    state.myCarEu = await CDS.store.myCarEu();
  }

  async function score() {
    const car = { ...state.car, ...state.overrides };
    const key = CDS.data.modelKey(car.make, car.model);
    const comps = key ? await CDS.store.compsFor(key) : [];
    state.result = CDS.scoring.evaluate(car, { comps, eu: state.eu, profile: state.settings.profile });
    state.highlights = CDS.insights.listingHighlights(car, state.result);
    state.nego = CDS.insights.negotiation(car, state.result);
    const cs = costSettings();
    state.mine = null;
    if (CDS.mycar.complete(state.myCar)) {
      const mine = CDS.mycar.toCar(state.myCar);
      const myKey = CDS.data.modelKey(mine.make, mine.model);
      const myComps = myKey ? await CDS.store.compsFor(myKey) : [];
      state.mine = CDS.mycar.evaluate(state.myCar, { comps: myComps, eu: state.myCarEu?.data || null, settings: cs });
    }
    state.costs = CDS.insights.costs(car, state.result, cs, state.mine?.calib || null);
    state.vsMine = state.mine ? CDS.mycar.compare({ price: car.price, costs: state.costs }, state.mine) : null;
    state.checklist = CDS.insights.checklist(car, state.result);
    state.message = CDS.insights.sellerMessage(car, state.result);
  }

  // ---------- mounting ----------
  function mount() {
    root = document.createElement('div');
    root.id = 'dealscore-root';
    shadow = root.attachShadow({ mode: 'open' });
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = chrome.runtime.getURL('src/ui/panel.css');
    shadow.appendChild(link);
    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.style.visibility = 'hidden';
    link.addEventListener('load', () => { panel.style.visibility = ''; });
    const pill = document.createElement('div');
    pill.className = 'pill';
    shadow.append(panel, pill);
    document.documentElement.appendChild(root);
    applyTheme();
    window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', applyTheme);

    shadow.addEventListener('click', onClick);
    shadow.addEventListener('change', onChange);
    makeDraggable(panel);
    document.addEventListener('keydown', e => {
      if (e.altKey && e.shiftKey && e.code === 'KeyD') { e.preventDefault(); toggle(); }
    });
  }

  function applyTheme() {
    const t = state.settings.theme;
    const light = t === 'light' || (t === 'auto' && window.matchMedia('(prefers-color-scheme: light)').matches);
    root.setAttribute('data-theme', light ? 'light' : 'dark');
  }

  const $ = sel => shadow.querySelector(sel);

  // ---------- rendering ----------
  function render() {
    const { car, result } = state;
    const panel = $('.panel');
    const left = state.settings.position === 'left';
    panel.classList.toggle('left', left);
    $('.pill').classList.toggle('left', left);
    const tone = result.verdict.tone;
    const issuesHot = result.issues.filter(i => i.status === 'likely' && i.sev === 3).length;

    panel.innerHTML = `
      <div class="head">
        <div class="logo">D</div>
        <div class="brand">DealScore<small>avto.net</small></div>
        <div class="spacer"></div>
        <button class="icon-btn ${state.saved ? 'on' : ''}" data-act="save" title="${state.saved ? 'Saved – click to remove' : 'Save to watchlist'}">${state.saved ? '★' : '☆'}</button>
        <button class="icon-btn" data-act="copy" title="Copy report">⧉</button>
        <button class="icon-btn" data-act="settings" title="Settings">⚙</button>
        <button class="icon-btn" data-act="min" title="Minimize (Alt+Shift+D)">–</button>
      </div>
      <div class="hero">
        ${ring(result.score, tone)}
        <div class="hero-right">
          <div class="verdict tone-${tone}">${esc(result.verdict.label)}</div>
          <div class="title" title="${esc(car.title)}">${esc(car.title || `${car.make} ${car.model}`)}</div>
          <div class="summary">${esc(result.summary || '')}</div>
        </div>
      </div>
      ${banners()}
      ${priceBand()}
      <div class="tabs">
        ${TABS.map(t => `<button class="tab ${state.tab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}${
          t.id === 'issues' && result.issues.length ? `<span class="count ${issuesHot ? 'hot' : ''}">${result.issues.length}</span>` : ''}${
''}</button>`).join('')}
      </div>
      <div class="body">${tabBody()}</div>
      <div class="foot">
        <span>${sourceNote()}</span>
        <span title="DealScore doesn't recommend buying or avoiding any car. Scores, prices and known issues are estimates and can be wrong. Always inspect the car and check its history before you decide.">Guide only – not advice</span>
      </div>`;

    const pill = $('.pill');
    pill.innerHTML = `<div class="dot tone-${tone}">${result.score}</div><span>${esc(result.verdict.label)}</span>`;

    // Animate ring, meters and marker from zero.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      shadow.querySelectorAll('[data-w]').forEach(el => { el.style.width = el.dataset.w; });
      const arc = $('.arc');
      if (arc) arc.style.strokeDashoffset = arc.dataset.offset;
      const marker = $('.marker');
      if (marker) marker.style.left = marker.dataset.left;
    }));
  }

  function ring(score, tone) {
    const r = 46, c = 2 * Math.PI * r;
    return `<div class="ring tone-${tone}">
      <svg width="104" height="104" viewBox="0 0 104 104">
        <circle class="track" cx="52" cy="52" r="${r}" fill="none" stroke-width="9"/>
        <circle class="arc" cx="52" cy="52" r="${r}" fill="none" stroke-width="9" stroke="var(--tone)"
          stroke-dasharray="${c}" stroke-dashoffset="${c}" data-offset="${c * (1 - score / 100)}"/>
      </svg>
      <div class="num"><div><b>${score}</b><span>/ 100</span></div></div>
    </div>`;
  }

  function banners() {
    const out = [];
    const health = CDS.parser.health([state.car]);
    if (!health.ok) out.push(`<div class="banner amber">⚠ <div>Couldn't read <b>${esc(health.missing.join(', '))}</b> from this page. avto.net has probably changed its layout, so this score is less reliable until DealScore is updated.</div></div>`);
    const reds = state.result.flags.filter(f => f.kind === 'red');
    if (reds.length) out.push(`<div class="banner red">⚠ <div>${reds.map(f => `${esc(f.text)}${f.quote ? `<span class="quote">„${esc(f.quote)}“</span>` : ''}`).join('<br>')}${state.result.capped ? `<br><small>Score capped at ${state.result.capped}.</small>` : ''}</div></div>`);
    if (state.priceChange) {
      const d = state.priceChange.diff;
      out.push(`<div class="banner ${d < 0 ? 'green' : 'red'}">${d < 0 ? '↓' : '↑'} <div>Price ${d < 0 ? 'dropped' : 'rose'} by <b>${eur(Math.abs(d))}</b> since you saved it (${timeAgo(state.priceChange.since)}).</div></div>`);
    }
    if (state.car.condition === 'new') out.push(`<div class="banner blue">ℹ <div>New car – mileage and owner checks matter less; compare dealer offers.</div></div>`);
    return out.join('');
  }

  function priceBand() {
    const { car, result } = state;
    const m = result.market;
    if (!m.estimate || !car.price) {
      return `<div class="band"><div class="band-top"><div class="ask">${eur(car.price)}</div>
        <div class="est">No market estimate yet<br><span class="small">Browse this model's search results to teach DealScore prices.</span></div></div></div>`;
    }
    // Scale: estimate ±40%
    const lo = m.estimate * 0.6, hi = m.estimate * 1.4;
    const pos = v => `${clamp((v - lo) / (hi - lo) * 100, 2, 98)}%`;
    return `<div class="band">
      <div class="band-top">
        <div><div class="ask">${eur(car.price)}</div><div class="small muted">${m.delta !== null ? `${pct(m.delta)} vs market` : ''}</div></div>
        <div class="est">Est. market <b>${eur(m.estimate)}</b><span class="conf">${m.confidence}</span><br><span class="small">${eur(m.low)} – ${eur(m.high)}</span></div>
      </div>
      <div class="bar">
        <div class="range" style="left:${pos(m.low)};right:calc(100% - ${pos(m.high)})"></div>
        <div class="marker" style="left:50%" data-left="${pos(car.price)}" title="Asking price"></div>
      </div>
      <div class="band-labels"><span>Bargain</span><span>Fair</span><span>Overpriced</span></div>
      ${euRow()}
    </div>`;
  }

  function euRow() {
    if (!state.settings.euCompare) return '';
    if (state.euStatus === 'loading') return '<div class="eu"><span class="eu-flag">EU</span><span class="muted">Checking similar cars across the EU…</span></div>';
    if (state.euStatus === 'error') return '<div class="eu"><span class="eu-flag">EU</span><span class="muted">EU comparison unavailable right now.</span></div>';
    const e = state.result.market.eu;
    if (!e) return '';
    if (!e.count) return `<div class="eu"><span class="eu-flag">EU</span><span class="muted">No comparable EU listings found.</span></div>`;
    const d = (state.car.price - e.estimate) / e.estimate;
    const basis = [state.car.ccm ? `${state.car.ccm} ccm ±3%` : '', state.car.gearboxRaw ? (state.car.gearbox === 'manual' ? 'manual' : 'automatic') : '', `${state.car.year - 1}–${state.car.year + 1}`].filter(Boolean).join(', ');
    return `<div class="eu" title="Same model, ${esc(basis)}${e.level ? '; search widened for km/power, each listing re-checked for engine and gearbox' : ', similar km and power'}">
      <span class="eu-flag">EU</span>
      <span><b>${eur(e.estimate)}</b> typical for this year/km · ${e.count} comparable cars${e.countries?.length ? ` (${e.countries.slice(0, 5).join(', ')})` : ''}
        <span class="${d < 0 ? 'eu-down' : 'eu-up'}">${pct(d)}</span>
        <span class="small muted" style="display:block">Same model · ${esc(basis)}${e.level ? ' · wider km/power range' : ''}</span></span>
      <a href="${esc(e.url)}" target="_blank" rel="noopener">View ↗</a>
    </div>`;
  }

  function sourceNote() {
    const m = state.result.market;
    const parts = [];
    if (m.comps) parts.push(`${m.comps} avto.net listing${m.comps === 1 ? '' : 's'}`);
    if (m.eu?.count) parts.push(`${m.eu.count} EU listings`);
    if (!parts.length) return m.estimate ? 'Price from rough reference data' : 'No price reference';
    return `Price based on ${parts.join(' + ')}`;
  }

  function tabBody() {
    switch (state.tab) {
      case 'issues': return issuesTab();
      case 'inspect': return inspectTab();
      case 'negotiate': return negotiateTab();
      case 'costs': return costsTab();
      default: return overviewTab();
    }
  }

  function toneFor(score) { return CDS.scoring.verdictFor(score).tone; }

  function overviewTab() {
    const { car, result } = state;
    const cats = result.categories.map(c => `
      <div class="cat ${state.openCats.has(c.id) ? 'open' : ''}" data-cat="${c.id}">
        <div class="cat-row" data-act="cat" data-id="${c.id}">
          <div class="cat-icon">${c.icon}</div>
          <div class="cat-label">${esc(c.label)}<small>${c.weight}%</small></div>
          <div class="meter tone-${toneFor(c.score)}"><i data-w="${c.score}%"></i></div>
          <div class="cat-score">${c.score}</div>
        </div>
        <div class="cat-notes">${c.notes.map(n => `<div class="note ${n.kind}">${esc(n.text)}</div>`).join('') || '<div class="note">No notes.</div>'}</div>
      </div>`).join('');

    const hl = state.highlights;
    const fromListing = hl.items.map(h => `<div class="note ${h.kind}"><div>${esc(h.text)}${h.quote && h.quote !== h.text ? `<span class="quote">„${esc(h.quote)}“</span>` : ''}</div></div>`).join('');
    const equipment = hl.equipment.length
      ? `<div class="chips">${hl.equipment.map(e => `<span class="chip-eq">${esc(e)}</span>`).join('')}</div>
         <div class="small muted">${hl.equipmentCount} equipment items listed in total</div>` : '';

    const ownersVal = state.overrides.owners ?? car.owners;
    return `
      <div class="section-title">Score breakdown <span class="muted small">· tap a row for details</span></div>
      ${cats}
      <div class="section-title">From the listing</div>
      ${fromListing || '<div class="note">The seller didn’t tick any condition boxes or add a comment.</div>'}
      ${equipment ? `<div class="section-title">Notable equipment</div>${equipment}` : ''}
      <div class="section-title">Detected data</div>
      <div class="facts">
        ${fact('Year', car.year ? `${car.month ? car.month + '/' : ''}${car.year}` : '–')}
        ${fact('Mileage', km(car.mileage))}
        <div class="fact"><span>Owners${car.owners ? '' : ' (not listed – set it)'}</span>
          <b><select data-override="owners">
            <option value="">?</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}" ${ownersVal === n ? 'selected' : ''}>${n}${n === 5 ? '+' : ''}</option>`).join('')}
          </select></b></div>
        ${fact('Fuel', car.fuelRaw || car.fuel || '–')}
        ${fact('Gearbox', car.gearboxRaw ? `${car.gearboxRaw}${car.gearbox === 'dsg' ? ' (DSG)' : ''}` : '–')}
        ${fact('Engine', [car.ccm ? `${car.ccm} ccm` : '', car.powerKw ? `${car.powerKw} kW` : ''].filter(Boolean).join(' · ') || '–')}
        ${fact('Inspection until', car.inspection ? `${car.inspection.month ? car.inspection.month + '/' : ''}${car.inspection.year}` : '–')}
        ${fact('Seller', car.sellerType === 'dealer' ? 'Dealer' : 'Private')}
      </div>
      <div class="section-title">Scoring profile</div>
      <div class="row">${Object.entries(CDS.scoring.PROFILES).map(([id, p]) =>
        `<button class="btn ${state.settings.profile === id ? 'primary' : ''}" data-act="profile" data-id="${id}">${p.label}</button>`).join('')}</div>`;
  }

  const fact = (label, value) => `<div class="fact"><span>${esc(label)}</span><b title="${esc(value)}">${esc(value)}</b></div>`;

  function issuesTab() {
    const r = state.result;
    const engine = [state.car.ccm ? `${state.car.ccm} ccm` : '', state.car.fuelRaw || state.car.fuel || '', state.car.year || ''].filter(Boolean).join(' · ');
    if (r.issuesSource === 'none') {
      return `<div class="good-pill">✓ No documented problems on file for ${esc(state.car.make)} ${esc(state.car.model)} (${esc(engine)}).</div>
        <p class="muted small">DealScore only lists problems that are well documented for a specific engine, gearbox or model year. This car isn’t in that list – that is not a guarantee, so still use the checklist and get an inspection.</p>`;
    }
    const positives = (r.categories.find(c => c.id === 'reliability').notes || []).filter(n => n.kind === 'good' && !/^No well-known problems/.test(n.text));
    const items = r.issues.map(i => `
      <div class="issue">
        <div class="issue-top">
          <h4>${esc(i.title)}</h4>
          <span class="chip ${i.status}" title="${i.status === 'likely' ? 'Matches this car’s year, fuel and engine' : 'Applies if this car has that engine/gearbox – not confirmed from the listing'}">${i.status}</span>
        </div>
        ${i.sev ? `<div class="sev s${i.sev}" title="Severity ${i.sev}/3"><i></i><i></i><i></i></div>` : ''}
        ${i.detail ? `<p>${esc(i.detail)}</p>` : ''}
        <div class="meta">${i.cost ? `<span>Repair: <b>${esc(i.cost)}</b></span>` : ''}${i.y ? `<span>Affects ${i.y[0]}${i.y[1] >= CDS.util.CURRENT_YEAR ? ' onwards' : `–${i.y[1]}`}</span>` : ''}</div>
        ${i.fixed ? `<div class="fixed">✓ ${esc(i.fixed.text)}</div>` : ''}
        ${i.check ? `<div class="check">${esc(i.check)}</div>` : ''}
      </div>`).join('');
    return `
      ${positives.map(p => `<div class="good-pill">✓ ${esc(p.text)}</div>`).join('')}
      ${items || `<div class="good-pill">✓ No well-known problems for this engine and year (${esc(engine)}).</div>`}
      <p class="muted small">From DealScore’s curated database of documented problems, matched by year, fuel, engine and gearbox. Common problems – not confirmed on this car.</p>`;
  }

  function inspectTab() {
    const groups = {};
    state.checklist.forEach(it => { (groups[it.group] = groups[it.group] || []).push(it); });
    const done = state.checks.length;
    const total = state.checklist.length;
    return `
      <div class="section-title">Viewing checklist · ${done}/${total}</div>
      <div class="progress"><i style="width:${total ? done / total * 100 : 0}%"></i></div>
      ${Object.entries(groups).map(([g, items]) => `
        <div class="section-title">${esc(g)}</div>
        ${items.map(it => `<label class="check-item ${state.checks.includes(it.id) ? 'done' : ''}">
          <input type="checkbox" data-check="${esc(it.id)}" ${state.checks.includes(it.id) ? 'checked' : ''}>
          <span class="txt">${esc(it.text)}${it.why ? `<span class="why">${esc(it.why)}</span>` : ''}</span>
        </label>`).join('')}`).join('')}
      <div class="section-title">Ask the seller</div>
      <div class="msg">${esc(state.message.text)}</div>
      <div class="row">
        <button class="btn primary" data-act="copy-msg">Copy message (Slovene)</button>
        <button class="btn" data-act="toggle-en">${state.showEn ? 'Hide' : 'Show'} English</button>
      </div>
      ${state.showEn ? `<div class="section-title">In English</div>${state.message.questions.map(q => `<div class="note">${esc(q[1])}</div>`).join('')}` : ''}`;
  }

  function negotiateTab() {
    const n = state.nego;
    if (!n) return '<div class="muted">No price to negotiate on.</div>';
    return `
      <div class="offers">
        <div class="offer"><span>Open with</span><b>${eur(n.opening)}</b></div>
        <div class="offer target"><span>Target</span><b>${eur(n.target)}</b></div>
        <div class="offer"><span>Walk away</span><b>&gt; ${eur(n.walkAway)}</b></div>
      </div>
      <p class="small muted">Potential saving: <b>${eur(Math.max(n.saving, 0))}</b> off the asking price of ${eur(state.car.price)}.</p>
      <div class="section-title">Your leverage</div>
      ${n.leverage.length ? n.leverage.map(l => `<div class="lev"><span>${esc(l.text)}</span>${l.amount ? `<b>−${eur(l.amount)}</b>` : ''}</div>`).join('')
        : '<div class="note good">Few weak points – this car is priced fairly; negotiate on extras (tyres, service, warranty).</div>'}
      <div class="section-title">Tips</div>
      <div class="note info">Mention concrete costs (e.g. timing belt, tyres) rather than "can you do better?".</div>
      <div class="note info">Cash and a quick decision are worth 2–5% to most private sellers.</div>
      <div class="note info">Dealers in Slovenia must give a 1-year warranty on used cars to consumers – ask what it covers.</div>`;
  }

  const price = v => (v ?? 0).toFixed(3).replace('.', ',');
  const signed = v => (Math.round(v) === 0 ? eur(0) : `${v > 0 ? '+' : '−'}${eur(Math.abs(v))}`);
  const factor = v => `×${v.toFixed(2).replace('.', ',')}`;

  function calibText(k) {
    const parts = [];
    if (k.insuranceFactor) parts.push(`insurance ${factor(k.insuranceFactor)}`);
    if (k.consumptionFactor) parts.push(`consumption ${factor(k.consumptionFactor)}`);
    if (k.casco !== null && k.casco !== undefined) parts.push(k.casco ? 'casco on every car' : 'no casco');
    return parts.join(', ');
  }

  // "Vs my car": yearly/monthly difference per cost line, the user's car value and the net cost of switching.
  function vsMineSection() {
    const v = state.vsMine, mine = state.mine;
    if (!v) {
      return `<div class="section-title">Vs my car</div>
        <p class="small muted">Add <b>My car</b> in the DealScore popup to calibrate these costs to what you really pay and compare this car with yours.</p>`;
    }
    const tone = d => (Math.round(d) === 0 ? '' : d > 0 ? 'worse' : 'better');
    const m = mine.market;
    return `<div class="section-title">Vs my car · ${esc(CDS.mycar.label(state.myCar))}</div>
      <table class="vs">
        <thead><tr><th></th><th>This car</th><th>Mine</th><th>Per year</th><th>Per month</th></tr></thead>
        <tbody>
          ${v.rows.map(r => `<tr><th>${esc(r.label)}</th><td>${eur(r.listing)}</td><td>${eur(r.mine)}</td><td class="${tone(r.diff)}">${signed(r.diff)}</td><td class="${tone(r.diff)}">${signed(r.perMonth)}</td></tr>`).join('')}
          <tr class="total"><th>Total</th><td>${eur(state.costs.total)}</td><td>${eur(mine.costs.total)}</td><td class="${tone(v.yearly)}">${signed(v.yearly)}</td><td class="${tone(v.yearly)}">${signed(v.monthly)}</td></tr>
        </tbody>
      </table>
      ${mine.value ? `
        <div class="cost-row"><span>Your car is worth about</span><b>${eur(mine.value)}</b>
          <small>${eur(m.low)}–${eur(m.high)} · ${esc(m.confidence)} confidence · ${esc(myValueSource(m))}</small></div>
        <div class="cost-row"><span>Net cost of switching</span><b>${eur(v.netSwitch)}</b><small>Asking price ${eur(state.car.price)} − your car's value</small></div>
        <div class="cost-row"><span>After 1 year</span><b>${eur(v.after1)}</b><small>Net cost ${signed(v.yearly)} in yearly costs</small></div>
        <div class="cost-row"><span>After 3 years</span><b>${eur(v.after3)}</b><small>Net cost ${signed(3 * v.yearly)} in yearly costs</small></div>`
      : `<p class="small muted">No price data for your car yet, so the switching cost can't be worked out. Browse its search results on avto.net or check EU prices in the popup.</p>`}`;
  }

  function myValueSource(m) {
    const parts = [];
    if (m.comps) parts.push(`${m.comps} avto.net listing${m.comps === 1 ? '' : 's'}`);
    if (m.eu?.count) parts.push(`${m.eu.count} EU listings`);
    if (/reference/.test(m.source || '') || !parts.length) parts.push('reference data');
    return parts.join(' + ');
  }

  function costsTab() {
    const c = state.costs;
    const max = Math.max(...c.rows.map(r => r.value));
    return `
      <div class="cost-total"><b>${eur(c.total)}</b><span class="muted">per year</span></div>
      <div class="small muted">${eur(c.perMonth)} / month · ${(c.perKm).toFixed(2).replace('.', ',')} € / km</div>
      <div class="section-title">Breakdown</div>
      ${c.rows.map(r => `<div class="cost-row"><span>${esc(r.label)}</span><b>${eur(r.value)}</b>
        <div class="meter"><i data-w="${r.value / max * 100}%"></i></div><small>${esc(r.hint)}</small></div>`).join('')}
      ${c.calibrated ? `<p class="small muted">Calibrated to your car (${esc(CDS.mycar.label(state.myCar))}): ${calibText(state.mine.calib)}.</p>` : ''}
      ${vsMineSection()}
      <div class="section-title">Assumptions</div>
      <div class="row small" style="align-items:center">
        I drive <input class="inline-input" type="number" step="1000" min="1000" data-setting="kmPerYear" value="${state.settings.kmPerYear}"> km / year
      </div>
      <p class="small muted">Fuel: ${esc(CDS.fuel.sourceLabel(c.fuelSource))} (petrol ${price(c.prices.petrol)}, diesel ${price(c.prices.diesel)} € / l). Other assumptions can be changed in Settings. Insurance and maintenance are rough averages.</p>`;
  }

  // ---------- interaction ----------
  async function onClick(e) {
    const tab = e.target.closest('[data-tab]');
    if (tab) { state.tab = tab.dataset.tab; render(); return; }
    const el = e.target.closest('[data-act]');
    if (el) {
      const act = el.dataset.act;
      if (act === 'min') return minimize();
      if (act === 'cat') {
        const id = el.dataset.id;
        state.openCats.has(id) ? state.openCats.delete(id) : state.openCats.add(id);
        el.parentElement.classList.toggle('open');
        return;
      }
      if (act === 'save') {
        if (state.saved) { await CDS.store.removeListing(state.car.id); state.saved = false; toast('Removed from watchlist'); }
        else { await CDS.store.saveListing({ ...state.car, ...state.overrides }, state.result); state.saved = true; toast('Saved – DealScore will track its price'); }
        return render();
      }
      if (act === 'copy') {
        await copy(CDS.insights.report({ ...state.car, ...state.overrides }, state.result, state.nego));
        return toast('Report copied to clipboard');
      }
      if (act === 'copy-msg') { await copy(state.message.text); return toast('Message copied – paste it into the seller form'); }
      if (act === 'toggle-en') { state.showEn = !state.showEn; return render(); }
      if (act === 'settings') { chrome.runtime.sendMessage({ type: 'openOptions' }).catch(() => {}); return; }
      if (act === 'profile') {
        state.settings = await CDS.store.saveSettings({ profile: el.dataset.id });
        await score();
        return render();
      }
    }
    if (e.target.closest('.pill')) restore();
  }

  async function onChange(e) {
    const t = e.target;
    if (t.dataset.check) {
      const id = t.dataset.check;
      state.checks = t.checked ? [...new Set([...state.checks, id])] : state.checks.filter(x => x !== id);
      await CDS.store.setChecks(state.car.id, state.checks);
      const scrollTop = $('.body').scrollTop;
      render();
      $('.body').scrollTop = scrollTop;
    } else if (t.dataset.override) {
      state.overrides[t.dataset.override] = t.value ? parseInt(t.value, 10) : null;
      await score();
      render();
    } else if (t.dataset.setting) {
      state.settings = await CDS.store.saveSettings({ [t.dataset.setting]: Number(t.value) || CDS.store.DEFAULTS[t.dataset.setting] });
      await score();
      render();
    }
  }

  function minimize() { $('.panel').classList.add('hidden'); $('.pill').classList.add('show'); }
  function restore() { $('.panel').classList.remove('hidden'); $('.pill').classList.remove('show'); }
  function toggle() { $('.panel').classList.contains('hidden') ? restore() : minimize(); }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const ta = document.createElement('textarea');
      ta.value = text; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove();
    }
  }

  function toast(text) {
    const t = document.createElement('div');
    t.className = 'toast';
    t.textContent = text;
    shadow.appendChild(t);
    setTimeout(() => t.remove(), 2200);
  }

  function makeDraggable(panel) {
    let start = null;
    panel.addEventListener('pointerdown', e => {
      if (!e.target.closest('.head') || e.target.closest('button')) return;
      const r = panel.getBoundingClientRect();
      start = { x: e.clientX, y: e.clientY, left: r.left, top: r.top };
      panel.setPointerCapture(e.pointerId);
    });
    panel.addEventListener('pointermove', e => {
      if (!start) return;
      const left = clamp(start.left + e.clientX - start.x, 0, window.innerWidth - panel.offsetWidth);
      const top = clamp(start.top + e.clientY - start.y, 0, window.innerHeight - 60);
      Object.assign(panel.style, { left: `${left}px`, top: `${top}px`, right: 'auto' });
    });
    panel.addEventListener('pointerup', () => { start = null; });
  }

  // Settings changed in the popup -> re-render live.
  chrome.storage.onChanged.addListener(async (changes, area) => {
    if (!root) return;
    const mineChanged = (area === 'sync' && 'myCar' in changes) || (area === 'local' && 'myCarEu' in changes);
    if (!(area === 'sync' && changes.settings) && !mineChanged) return;
    if (mineChanged) await loadMyCar();
    state.settings = await CDS.store.settings();
    if (!state.settings.enabled) { root.remove(); root = null; return; }
    applyTheme();
    if (!state.settings.autoFuelPrices) state.fuel = null;
    else if (!state.fuel) loadFuel();
    await score();
    render();
  });

  chrome.runtime.onMessage.addListener(msg => { if (msg?.type === 'togglePanel' && root) toggle(); });

  init().catch(err => console.error('[DealScore]', err));
})();
