// src/lib/fuel.js – current Slovenian fuel prices from AMZS ("Cene goriv po Evropi").
// The background worker fetches the page (24 h cache in chrome.storage.local as fuelCache);
// this module parses it and merges the prices into the settings used for running costs.
// LPG and electricity aren't published there, so they always come from Settings.
CDS.fuel = (() => {
  const URL = 'https://www.amzs.si/na-poti/cene-goriv-po-evropi';
  const CACHE_MS = 24 * 3600 * 1000;

  const text = html => String(html || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
  const key = s => text(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

  // "1,532 EUR" -> 1.532; "163,000 ALL (1,82 EUR)" -> 1.82 (the EUR figure). Implausible values -> null.
  function price(cell) {
    const t = text(cell);
    const eurs = [...t.matchAll(/(\d+(?:[.,]\d+)?)\s*(?:EUR|€)/gi)];
    const raw = eurs.length ? eurs[eurs.length - 1][1] : (t.match(/^(\d+[.,]\d+)$/) || [])[1];
    if (!raw) return null;
    const v = parseFloat(raw.replace(',', '.'));
    return v >= 0.5 && v <= 5 ? v : null;
  }

  // "16. 12. 2026" -> "2026-12-16"
  function date(cell) {
    const m = text(cell).match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
    if (!m) return null;
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }

  // "2026-12-16" -> "16. 12. 2026"
  function formatDate(iso) {
    const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${+m[3]}. ${+m[2]}. ${m[1]}` : '';
  }

  const cells = row => [...row.matchAll(/<t([hd])\b[^>]*>([\s\S]*?)<\/t\1>/gi)].map(m => m[2]);

  // Returns { petrol95, petrol98, diesel, changed } for Slovenia, or null if the table
  // or the row can't be found. Columns are located by their headers, so a reordered
  // table still parses; a table without the expected headers is rejected.
  function parseAmzs(html) {
    const tables = String(html || '').match(/<table\b[\s\S]*?<\/table>/gi) || [];
    for (const table of tables) {
      const rows = table.match(/<tr\b[\s\S]*?<\/tr>/gi) || [];
      if (!rows.length) continue;
      const head = cells(rows[0]).map(key);
      const col = {
        country: head.findIndex(h => /DRZAVA/.test(h)),
        petrol95: head.findIndex(h => /^(NMB )?95$|BENCIN 95/.test(h)),
        petrol98: head.findIndex(h => /^(NMB )?98$|BENCIN 98/.test(h)),
        diesel: head.findIndex(h => /DIESEL|DIZEL/.test(h)),
        changed: head.findIndex(h => /SPREMEMB|DATUM/.test(h))
      };
      if (col.country < 0 || col.petrol95 < 0 || col.diesel < 0) continue;
      for (const row of rows.slice(1)) {
        const c = cells(row);
        if (key(c[col.country] || '') !== 'SLOVENIJA') continue;
        const out = {
          petrol95: price(c[col.petrol95]),
          petrol98: col.petrol98 >= 0 ? price(c[col.petrol98]) : null,
          diesel: price(c[col.diesel]),
          changed: col.changed >= 0 ? date(c[col.changed]) : null
        };
        return out.petrol95 && out.diesel ? out : null;
      }
    }
    return null;
  }

  const usable = c => !!(c && c.petrol95 > 0 && c.diesel > 0);
  const fresh = (c, now = Date.now()) => usable(c) && now - c.t < CACHE_MS;

  // Settings with AMZS prices in place of the manual petrol/diesel ones (when enabled and
  // available). fuelSource says where the prices came from, for the panel and popup.
  function apply(settings, cache) {
    if (settings.autoFuelPrices && usable(cache)) {
      return { ...settings, petrolPrice: cache.petrol95, dieselPrice: cache.diesel, fuelSource: { name: 'AMZS', changed: cache.changed || null, t: cache.t || null } };
    }
    return { ...settings, fuelSource: { name: 'settings' } };
  }

  function sourceLabel(src) {
    if (!src || src.name !== 'AMZS') return 'your settings';
    return `AMZS${src.changed ? `, ${formatDate(src.changed)}` : ''}`;
  }

  // In the extension: asks the background worker (cached, never throws). Null when off/unavailable.
  async function load(settings) {
    if (!settings?.autoFuelPrices || typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) return null;
    try {
      const res = await chrome.runtime.sendMessage({ type: 'fuelPrices' });
      return usable(res) ? res : null;
    } catch { return null; }
  }

  return { URL, CACHE_MS, parseAmzs, price, date, formatDate, usable, fresh, apply, sourceLabel, load };
})();
