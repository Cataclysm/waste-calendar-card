// Data sources: sensor shapes, calendar entities (with match), the midnight redraw
import {setup, card, cells, at, ok, done, load, sleep, NOW} from './setup.mjs';

const {sensorDays, eventDays, toKey} = (await (async () => { setup(); await load(); return window.WasteCalendarCard; })());
const s = (state, attributes = {}) => ({state, attributes});
ok([...sensorDays(s('3', {'2027-03-20': 'Bio', '2027-03-27': 'Paper'}))].join() === '2027-03-20,2027-03-27', 'day-key attributes');
ok([...sensorDays(s('3', {'2027-03-20': 'Bio', '2027-03-27': 'Paper'}), /paper/i)].join() === '2027-03-27', 'match on the value of a day key');
ok([...sensorDays(s('2027-03-21'))].join() === '2027-03-21', 'a date state (device_class date)');
ok([...sensorDays(s('2027-03-21T05:00:00+00:00'))].join() === '2027-03-21', 'a timestamp state');
ok([...sensorDays(s('2', {next_date: '2027-03-19T00:00:00', last_updated: '2027-03-17T06:00:00'}))].join() === '2027-03-19', 'next_date attribute; last_updated is ignored');
ok([...sensorDays(s('on', {dates: ['2027-03-19', '2027-04-02', 'soon']}))].join() === '2027-03-19,2027-04-02', 'a list of dates');
ok([...sensorDays(s('x', {Bio: '2027-03-19', Paper: '2027-03-23'}), /bio/i)].join() === '2027-03-19', 'match on attribute names ("generic" shape)');
ok(sensorDays(undefined).size === 0 && toKey('in 3 days') === null && toKey('2027-13-45T') === null, 'nothing from junk');
ok([...eventDays([{summary: 'Paper', start: {date: '2027-03-23'}}, {summary: 'Bio', start: {dateTime: '2027-03-24T07:00:00Z'}}])].join() === '2027-03-23,2027-03-24', 'calendar events: all-day and timed');

// a calendar shared by all bins, split by match
const EV = [{summary: 'Residual waste', start: {date: '2027-03-18'}, end: {date: '2027-03-19'}},
  {summary: 'Paper', start: {date: '2027-03-18'}, end: {date: '2027-03-19'}},
  {summary: 'Organic', start: {dateTime: '2027-03-25T06:00:00Z'}, end: {dateTime: '2027-03-25T07:00:00Z'}}];
const {hass, apiCalls} = setup({lang: 'en', firstWeekday: 'monday', states: {'calendar.waste': ['off', {friendly_name: 'Waste'}]}, callApi: async () => EV});
const c = await card({bins: [{name: 'Residual', calendar: 'calendar.waste', match: 'residual'}, {name: 'Paper', calendar: 'calendar.waste', match: '^paper$'},
  {name: 'Organic', calendar: 'calendar.waste', match: 'organic', color: 'var(--green-color)'}]}, hass);
await sleep(10);
ok(apiCalls.length === 1 && apiCalls[0][0] === 'GET' && apiCalls[0][1].startsWith('calendars/calendar.waste?start=2027-03-15T00%3A00%3A00.000Z'), 'one request per calendar, from the grid\'s first day', apiCalls);
ok(at(c, 3).title === 'Residual, Paper' && at(c, 3).dataset.e === 'calendar.waste', 'events split into bins by match; click opens the calendar');
ok(at(c, 10).title === 'Organic' && at(c, 10).getAttribute('style').includes('var(--green-color)'), 'timed event on its day, theme colour variable allowed', at(c, 10).getAttribute('style'));
ok(c.shadowRoot.querySelector('.hdr .m').textContent === 'next: Residual tomorrow', 'header from calendar data');
c.hass = {...hass}; await sleep(10);
ok(apiCalls.length === 1, 'no new request within 30 minutes');

// failing calendar: a warning, no crash
const f = setup({lang: 'de', states: {'calendar.x': ['off', {}]}, callApi: async () => { throw new Error('Boom'); }});
const c2 = await card({bins: [{calendar: 'calendar.x'}]}, f.hass);
await sleep(10);
ok(c2.shadowRoot.querySelector('.warn')?.textContent === 'calendar.x: Boom' && c2.shadowRoot.querySelector('.hdr .m').textContent === 'keine Termine', 'calendar error shown, German "no dates"', c2.shadowRoot.querySelector('.warn')?.textContent);

// midnight: the timer is set to just after midnight, and today moves on
const g = setup({lang: 'en', firstWeekday: 'monday', states: {'sensor.p': ['1', {'2027-03-18': 'Paper'}]}});
let delay = 0; const realST = globalThis.setTimeout;
globalThis.setTimeout = (fn, ms) => { delay = ms; return realST(() => {}, 0); };
const c3 = await card({bins: [{name: 'Paper', entity: 'sensor.p'}]}, g.hass);
globalThis.setTimeout = realST;
ok(delay === Math.min(14 * 3600e3 + 1000, 30 * 60e3), 'redraw timer: next midnight or 30 minutes, whichever comes first', delay);
Date.now = () => NOW + 14 * 3600e3 + 2000;   // 00:00:02 on 18 March
c3._sig = null; c3._render();
ok(at(c3, 3).classList.contains('t') && c3.shadowRoot.querySelector('.hdr .m').textContent === 'next: Paper today', 'after midnight: today moved on');
c3.remove();
done('test-sources');
