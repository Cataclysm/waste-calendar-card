// Fake Home Assistant page for the tests (jsdom), a fixed clock and a tiny test runner.
// The tests run in UTC (set below, before any Date is made), so day keys are the same on every machine.
process.env.TZ = 'UTC';
import {JSDOM} from 'jsdom';

// "now" for every test: Wednesday, 17 March 2027, 10:00
export const NOW = Date.UTC(2027, 2, 17, 10, 0, 0);
Date.now = () => NOW;

export function setup({lang = 'en', states = {}, entities = {}, firstWeekday = 'monday', callApi} = {}) {
  // one page for all tests of a file: the element is defined once
  const w = globalThis.window || new JSDOM('<!doctype html><html><body></body></html>', {url: 'http://ha.test/lovelace/home', pretendToBeVisual: true}).window;
  Object.assign(globalThis, {window: w, document: w.document, HTMLElement: w.HTMLElement, customElements: w.customElements,
    CustomEvent: w.CustomEvent});
  Object.defineProperty(globalThis, 'navigator', {configurable: true, value: {language: lang}});
  const S = {};
  for (const [id, v] of Object.entries(states)) {
    const [state, attributes = {}] = Array.isArray(v) ? v : [v];
    S[id] = {entity_id: id, state: String(state), attributes};
  }
  const apiCalls = [];
  const hass = {states: S, entities, locale: {language: lang, first_weekday: firstWeekday},
    callApi: async (method, path) => { apiCalls.push([method, path]); if (!callApi) throw new Error('no api'); return callApi(method, path); }};
  console.info = () => {};
  return {w, hass, apiCalls};
}

export async function card(config, hass) {
  const c = document.createElement('waste-calendar-card');
  document.body.appendChild(c);
  c.setConfig(config);
  c.hass = hass;
  return c;
}
export const cells = c => [...c.shadowRoot.querySelectorAll('.cd')];
export const sleep = ms => new Promise(r => setTimeout(r, ms));

let failed = 0, passed = 0;
export function ok(cond, name, detail) {
  if (cond) { passed++; console.log('PASS ' + name); return; }
  failed++; process.exitCode = 1;
  console.log('FAIL ' + name + (detail === undefined ? '' : '\n     ' + JSON.stringify(detail)));
}
export function done(file) { console.log(`${file}: ${passed} passed, ${failed} failed`); process.exit(); }
export const load = () => import(new URL('../waste-calendar-card.js', import.meta.url));
// the cell of a day, counted from the grid's first day (Monday 15 March 2027 for a Monday start)
export const at = (c, i) => cells(c)[i];
