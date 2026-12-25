// The visual editor: every option of the README, both languages, and nothing changes that you did not change
import {setup, ok, done, load} from './setup.mjs';
import {open, check, documented, same} from './editor-check.mjs';
const {hass} = setup({states: {'sensor.paper': ['5', {friendly_name: 'Paper'}], 'calendar.bins': ['off', {friendly_name: 'Bins'}]}});
await load();
const tag = 'waste-calendar-card', bins = [{entity: 'sensor.paper'}, {calendar: 'calendar.bins', match: 'glass', name: 'Glass', icon: 'mdi:glass-fragile', color: '#00ff00', tint: 40}];
const names = await check(ok, [{tag, config: {type: `custom:${tag}`, bins, title: 'Bins', icon: 'mdi:delete', weeks: 4, first_day: 'sunday', show_next: false, next_entity: 'sensor.paper', month_labels: false}},
  {tag, config: {type: `custom:${tag}`, bins, title: false}}], hass, ['entity', 'calendar']);   // one field for both
ok(!documented().some(n => !names.has(n)), 'the editor has every option of the README', documented().filter(n => !names.has(n)));

const base = {type: `custom:${tag}`, bins};
let e = await open(tag, base, hass);
ok(same(e.set('weeks', 3), {...base, weeks: 3}), 'a number');
ok(same(e.set('weeks', undefined), base), 'an emptied field leaves the configuration');
ok(same(e.set('source', 'calendar.bins', 0).bins, [{calendar: 'calendar.bins'}, bins[1]]), 'a sensor becomes a calendar, under the right key');
e.close(); e = await open(tag, base, hass);
e.add('bins'); ok(e.out.length === 0, 'an empty new bin is not in the configuration yet');
ok(same(e.set('source', 'sensor.paper', 2).bins, [...bins, {entity: 'sensor.paper'}]), 'with an entity it is');
e.close(); e = await open(tag, {...base, bins: [{name: 'Later'}, ...bins]}, hass); ok(same(e.set('weeks', 3).bins.length && e.set('tint', 9, 1).bins, [{name: 'Later'}, {entity: 'sensor.paper', tint: 9}, bins[1]]), 'an incomplete bin that was there already is not lost');
e.close(); e = await open(tag, {...base, bins: [...bins, bins[0]]}, hass); e.remove('bins', 0); ok(same(e.config.bins, [bins[1], {entity: 'sensor.paper'}]), 'a bin removed');
ok(e.set('title?', false).title === false && !e.form('icon', 2), 'title off');
done('test-editor');
