// tests/fixtures/chrome-stub.js – minimal chrome.* API so the content scripts run in a plain page.
// Seed storage for UI work: localStorage.dealscoreSeed = JSON.stringify({ sync: { myCar: {...} },
// local: {...}, fuelPrices: { t, petrol95, diesel, changed } }) and reload.
(() => {
  const ROOT = new URL('../../', document.currentScript.src).href;
  let seed = {};
  try { seed = JSON.parse(localStorage.getItem('dealscoreSeed') || '{}'); } catch {}
  const mem = { sync: { ...(seed.sync || {}) }, local: { ...(seed.local || {}) } };
  const replies = { fuelPrices: () => seed.fuelPrices || null };
  const area = name => ({
    get: async keys => {
      const ks = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(mem[name]);
      return Object.fromEntries(ks.filter(k => k in mem[name]).map(k => [k, structuredClone(mem[name][k])]));
    },
    set: async obj => { Object.assign(mem[name], structuredClone(obj)); }
  });
  window.chrome = {
    runtime: { getURL: p => ROOT + p, sendMessage: async msg => replies[msg?.type]?.(), onMessage: { addListener() {} } },
    storage: { sync: area('sync'), local: area('local'), onChanged: { addListener() {} } },
    extension: { getViews: () => [] }
  };
  window.__dealscoreMem = mem;
})();
