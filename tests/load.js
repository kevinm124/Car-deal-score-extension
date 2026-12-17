// tests/load.js – loads the extension's lib files into a Node VM context (no browser needed).
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const FILES = ['src/lib/util.js', 'src/lib/data.js', 'src/data/knownIssues.js', 'src/lib/market.js', 'src/lib/scoring.js', 'src/lib/insights.js', 'src/lib/parser.js', 'src/lib/store.js', 'src/lib/eu.js', 'src/lib/fuel.js', 'src/lib/mycar.js'];

// In-memory chrome.storage, for testing store.js (pass load({ chrome: memoryChrome() })).
function memoryChrome() {
  const mem = { sync: {}, local: {} };
  const area = name => ({
    get: async keys => {
      const ks = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(mem[name]);
      return Object.fromEntries(ks.filter(k => k in mem[name]).map(k => [k, structuredClone(mem[name][k])]));
    },
    set: async obj => { Object.assign(mem[name], structuredClone(obj)); }
  });
  return { storage: { sync: area('sync'), local: area('local') }, mem };
}

function load({ chrome } = {}) {
  const ctx = vm.createContext({ console, URL, URLSearchParams, Intl, Date, Math, ...(chrome && { chrome }) });
  ctx.globalThis = ctx;
  for (const f of FILES) vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f });
  const json = f => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
  ctx.CDS.data.ingest({ issues: json('issues.json'), prices: json('marketPrices.json'), popularity: json('popularity.json') });
  return ctx.CDS;
}

module.exports = { load, memoryChrome };
