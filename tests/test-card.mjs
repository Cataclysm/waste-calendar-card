// The calendar grid, its look classes, the header and the texts (sensor sources)
import fs from 'fs';
import {setup, card, cells, at, ok, done, load} from './setup.mjs';

const WCS = {  // Waste Collection Schedule "upcoming" sensors: one attribute per day; made-up dates
  'sensor.residual': ['2', {'2027-03-18': 'Residual waste', '2027-04-01': 'Residual waste', friendly_name: 'Residual', icon: 'mdi:delete-empty', attribution: 'Last update: 03/17/27 06:00:00'}],
  'sensor.recycling': ['5', {'2027-03-22': 'Recycling', '2027-04-05': 'Recycling', '2027-03-16': 'Recycling'}],
  'sensor.paper': ['12', {'2027-03-29': 'Paper', '2027-04-01': 'Paper'}],
};
const BINS = [
  {name: 'Restabfall', entity: 'sensor.residual', icon: 'mdi:delete-empty', color: '#ff5c8a', tint: 38},
  {name: 'Gelbe Tonne', entity: 'sensor.recycling', icon: 'mdi:recycle', color: '#ffd54f'},
  {name: 'Papiertonne', entity: 'sensor.paper', icon: 'mdi:package-variant-remove', color: '#40e0d0'}];

let {hass} = setup({lang: 'de', states: WCS});
await load();
const C = customElements.get('waste-calendar-card');
ok(!!C && C.VERSION === JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version, 'element is defined, one version number everywhere');

let c = await card({type: 'custom:waste-calendar-card', bins: BINS}, hass);
const sr = c.shadowRoot;
ok(cells(c).length === 35, 'five weeks by default', cells(c).length);
ok([...sr.querySelectorAll('.wd')].map(e => e.textContent).join(' ') === 'Mo Di Mi Do Fr Sa So', 'German weekday heads, Monday first', [...sr.querySelectorAll('.wd')].map(e => e.textContent));
ok(at(c, 0).textContent.startsWith('15') && /^Mär/.test(at(c, 0).querySelector('small').textContent), 'grid starts on this week\'s Monday with the month label', at(c, 0).textContent);
ok(at(c, 0).classList.contains('p') && at(c, 1).classList.contains('p') && !at(c, 2).classList.contains('p'), 'past days fade');
ok(at(c, 2).classList.contains('t') && sr.querySelectorAll('.cd.t').length === 1, 'today is marked once');
ok(at(c, 5).classList.contains('we') && at(c, 6).classList.contains('we') && !at(c, 4).classList.contains('we'), 'weekend days are marked');
const d18 = at(c, 3);
ok(d18.classList.contains('x') && d18.getAttribute('style').includes('#ff5c8a') && d18.getAttribute('style').includes('38%'), 'collection day tinted in its bin colour with its own tint', d18.getAttribute('style'));
ok(d18.title === 'Restabfall' && d18.querySelector('ha-icon').getAttribute('icon') === 'mdi:delete-empty', 'tooltip and icon of the bin');
ok(at(c, 1).classList.contains('x') && at(c, 1).classList.contains('p'), 'a past collection day stays tinted and fades');
// 1 April: residual + paper on one day
const a1 = at(c, 17);
ok(a1.querySelector('.dn').textContent === '1', 'a first of the month with two bins leaves the month label out (it would not fit)');
ok(at(c, 0).querySelector('small') && at(c, 1).querySelector('small') === null, 'month label on the first cell');
ok(a1.getAttribute('style').includes('linear-gradient') && a1.querySelectorAll('ha-icon').length === 2 && a1.title === 'Restabfall, Papiertonne', 'two bins on one day: split colour, both icons', a1.getAttribute('style'));
ok(!a1.classList.contains('nm'), 'collection days of next month keep their full colour');
ok(at(c, 18).classList.contains('nm') && !at(c, 16).classList.contains('nm'), 'normal days of next month are darker, this month\'s are not');
ok(!at(c, 15).classList.contains('x') && !at(c, 15).hasAttribute('data-e'), 'a day without collection opens nothing');
ok(sr.querySelector('ha-card').className === 'dark', 'dark look unless HA says the theme is light');
ok(sr.querySelector('.hdr .t').textContent === 'Abfuhrtermine', 'German default title');
ok(sr.querySelector('.hdr .m').textContent === 'nächster: Restabfall morgen', 'header: the next collection', sr.querySelector('.hdr .m').textContent);

c.hass = {...hass, themes: {darkMode: false}};
ok(sr.querySelector('ha-card').className === 'light', 'light themes get the light variant');
c.hass = hass;
// clicks open more-info
let opened = null;
c.addEventListener('hass-more-info', e => { opened = e.detail.entityId; });
at(c, 3).dispatchEvent(new window.MouseEvent('click', {bubbles: true, composed: true}));
ok(opened === 'sensor.residual', 'click on a collection day opens its entity', opened);
sr.querySelector('.hdr .m').dispatchEvent(new window.MouseEvent('click', {bubbles: true, composed: true}));
ok(opened === 'sensor.residual', 'click on the header opens the next bin');

// no redraw for a hass object that changes nothing the card shows
const before = sr.querySelector('ha-card');
c.hass = {...hass, states: {...hass.states, 'light.other': {state: 'on', attributes: {}}}};
ok(sr.querySelector('ha-card') === before, 'unrelated state changes do not redraw');
let reads = 0;
const watched = {...hass, states: {...hass.states, 'sensor.residual': {state: '2', get attributes() { reads++; return WCS['sensor.residual'][1]; }}}};
c.hass = watched; const first = reads;
for (let i = 0; i < 100; i++) c.hass = {...watched, states: {...watched.states, 'light.other': {state: String(i), attributes: {}}}};
ok(first > 0 && reads === first, 'unrelated state changes do not even read the schedule', [first, reads]);
c.hass = {...hass, states: {...hass.states, 'sensor.recycling': {...hass.states['sensor.recycling'], attributes: {...hass.states['sensor.recycling'].attributes, icon: 'mdi:x'}}}};
ok(sr.querySelector('.hdr .m').textContent === 'nächster: Restabfall morgen', 'back to the first schedule', sr.querySelector('.hdr .m').textContent);
c.hass = {...hass, states: {...hass.states, 'sensor.residual': {state: '1', attributes: {'2027-03-17': 'x'}}}};
ok(sr.querySelector('ha-card') !== before && sr.querySelector('.hdr .m').textContent === 'nächster: Restabfall heute', 'a schedule change redraws ("heute")');

// English, Sunday first, custom title, next_entity, three weeks
({hass} = setup({lang: 'en', states: WCS, firstWeekday: 'sunday'}));
c = await card({title: 'Bins', weeks: 3, next_entity: 'sensor.residual', bins: BINS.slice(1)}, hass);
ok(cells(c).length === 21 && c.shadowRoot.querySelector('.wd').textContent === 'Sun', 'English, Sunday first from the HA profile, 3 weeks', c.shadowRoot.querySelector('.wd').textContent);
ok(at(c, 0).textContent.startsWith('14') && at(c, 0).querySelector('small').textContent === 'Mar', 'grid starts on Sunday 14 March');
ok(at(c, 0).classList.contains('we') && at(c, 6).classList.contains('we'), 'weekend at both ends');
ok(c.shadowRoot.querySelector('.hdr .t').textContent === 'Bins' && c.shadowRoot.querySelector('.hdr .m').textContent === 'next: Gelbe Tonne in 5 days', 'English header', c.shadowRoot.querySelector('.hdr .m').textContent);
ok(c.shadowRoot.querySelector('.hdr .m').dataset.e === 'sensor.residual', 'next_entity is what the header opens');
c.setConfig({first_day: 'monday', month_labels: false, show_next: false, bins: [{entity: 'sensor.paper'}]});
ok(c.shadowRoot.querySelector('.wd').textContent === 'Mon' && !c.shadowRoot.querySelector('small') && !c.shadowRoot.querySelector('.hdr .m'), 'first_day, month_labels and show_next options');
ok(at(c, 14).title === 'sensor.paper', 'a bin without name or friendly name shows its entity id', at(c, 14).title);
ok(at(c, 14).getAttribute('style').includes('#ff5c8a'), 'a bin without colour gets the first palette colour');
c.setConfig({title: false, show_next: false, bins: [{entity: 'sensor.paper'}]});
ok(!c.shadowRoot.querySelector('.hdr'), 'title: false and show_next: false leave no header');
c.setConfig({bins: [{entity: 'sensor.gone'}]});
ok(c.shadowRoot.querySelector('.warn').textContent === 'Entity not available: sensor.gone' && c.shadowRoot.querySelector('.hdr .m').textContent === 'no dates', 'missing entity: warning, no dates');

// config errors (texts in the browser's language) and unsafe input
const err = cfg => { try { document.createElement('waste-calendar-card').setConfig(cfg); return ''; } catch (e) { return e.message; } };
ok(err({}) === 'waste-calendar-card: "bins" must be a list with at least one bin', 'error: no bins', err({}));
ok(err({bins: [{name: 'x'}]}) === 'waste-calendar-card: bin 1 needs "entity" (a sensor) or "calendar" (a calendar entity)', 'error: bin without source');
ok(err({bins: [{entity: ''}]}).includes('bin 1 needs') && err({bins: [{entity: 'sensor.a', calendar: 'calendar.b'}]}) === '', 'error: an empty source; an entity wins over a calendar');
ok(err({weeks: 0, bins: [{entity: 'sensor.a'}]}).includes('"weeks"'), 'error: weeks out of range');
ok(err({bins: [{entity: 'sensor.a', match: '('}]}).includes('"match"'), 'error: bad regular expression');
c.setConfig({bins: [{name: '<b>x</b>', entity: 'sensor.paper', color: 'red;}</style><script>', icon: '"><img>'}]});
ok(!c.shadowRoot.querySelector('b,script,img') && !c.shadowRoot.innerHTML.includes('red;}'), 'names, colours and icons cannot inject markup or CSS');

// card picker
ok(window.customCards.some(x => x.type === 'waste-calendar-card'), 'listed in the card picker');
const stub = C.getStubConfig({states: hass.states, entities: {'sensor.paper': {platform: 'waste_collection_schedule'}}, locale: {language: 'en'}});
ok(stub.bins.length === 1 && stub.bins[0].entity === 'sensor.paper', 'stub config prefers Waste Collection Schedule sensors', stub);
const stub2 = C.getStubConfig({states: {}, entities: {}, locale: {language: 'de'}});
ok(stub2.bins.length === 3 && stub2.bins[0].name === 'Restabfall', 'stub config without sensors: German placeholders');
ok(c.getGridOptions().columns === 6 && c.getCardSize() > 2, 'size hints for sections and masonry');

// inside a box that shows headers (custom:dash-stack): the box gets the header, the card draws none
const box = document.body.appendChild(document.createElement('div'));
let head = null, answer = true;
box.addEventListener('dash-header', ev => { head = ev.detail; if (answer) ev.preventDefault(); });
const inBox = document.createElement('waste-calendar-card');
inBox.setConfig({title: 'Bins', bins: [{name: 'Paper', entity: 'sensor.paper'}], next_entity: 'sensor.next'}); inBox.hass = hass;
ok(!!inBox.shadowRoot.querySelector('.hdr'), 'not on the page yet: its own header');
box.append(inBox);
ok(head?.name === 'Bins' && head.icon === 'mdi:trash-can-outline' && /Paper/.test(head.text) && head.tap_action.entity === 'sensor.next', 'in a box: the box gets title, icon and the next collection', head);
ok(!inBox.shadowRoot.querySelector('.hdr') && !!inBox.shadowRoot.querySelector('ha-card.in-box .cal'), 'and the card draws no header of its own');
inBox.setConfig({title: false, show_next: false, bins: [{entity: 'sensor.paper'}]});
ok(!('name' in head) && !('icon' in head) && head.text === '', 'title off: the box keeps its own title', head);
answer = false; inBox.setConfig({title: 'Bins', bins: [{entity: 'sensor.paper'}]});
ok(!!inBox.shadowRoot.querySelector('.hdr') && !inBox.shadowRoot.querySelector('.in-box'), 'nobody answers: its own header again');
done('test-card');
