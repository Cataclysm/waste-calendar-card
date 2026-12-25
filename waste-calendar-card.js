/*! Waste Calendar Card 1.2.0 | MIT License | https://github.com/Cataclysm/waste-calendar-card */
// A month-style calendar of waste collection days for Home Assistant dashboards: a few weeks from the start of
// this week, every collection day tinted in its bin's colour, and the next collection in the header.
// One file, no build step, no dependencies.
(() => {
  const VERSION = '1.2.0';
  const TAG = 'waste-calendar-card';

  // ---- texts: English and German built in, every other language uses English ---------------------------------
  const TEXT = {
    en: {
      title: 'Waste collection', next: 'next: {name} {when}', today: 'today', tomorrow: 'tomorrow', inDays: 'in {n} days',
      none: 'no dates', offline: 'offline', bins: '"bins" must be a list with at least one bin',
      source: 'bin {i} needs "entity" (a sensor) or "calendar" (a calendar entity)',
      weeks: '"weeks" must be a whole number from 1 to 12', match: 'bin {i}: "match" is not a valid regular expression',
      missing: 'Entity not available: {id}', residual: 'Residual waste', recycling: 'Recycling', paper: 'Paper',
    },
    de: {
      title: 'Abfuhrtermine', next: 'nächster: {name} {when}', today: 'heute', tomorrow: 'morgen', inDays: 'in {n} Tagen',
      none: 'keine Termine', offline: 'offline', bins: '„bins“ muss eine Liste mit mindestens einer Tonne sein',
      source: 'Tonne {i} braucht „entity“ (einen Sensor) oder „calendar“ (eine Kalender-Entität)',
      weeks: '„weeks“ muss eine ganze Zahl von 1 bis 12 sein', match: 'Tonne {i}: „match“ ist kein gültiger regulärer Ausdruck',
      missing: 'Entität nicht verfügbar: {id}', residual: 'Restabfall', recycling: 'Gelbe Tonne', paper: 'Papiertonne',
    },
  };
  const baseLang = l => String(l || 'en').toLowerCase().split(/[-_]/)[0];
  const tr = (lang, key, vars = {}) => (TEXT[baseLang(lang)] || TEXT.en)[key].replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '');
  // config errors appear before hass is known: use the browser's language
  const uiLang = () => (typeof document !== 'undefined' && document.querySelector('home-assistant')?.hass?.locale?.language)
    || (typeof navigator !== 'undefined' && navigator.language) || 'en';

  // ==== visual editor: the kit ================================================================================
  // The same text in all cards of https://github.com/Cataclysm; change it in one, copy it to all.
  // It draws an option editor from a list of parts, with Home Assistant's own elements (ha-form and its selectors, ha-expansion-panel,
  // the card editors). A part is a field, {grid: fields}, {panel, icon, parts}, {list, …}, {object, parts}, {cards}, {badges} or {visibility}.
  const EditorKit = (() => {
    const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v), same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const blank = v => v == null || v === '' || (Array.isArray(v) ? !v.length : isMap(v) && !Object.values(v).some(x => x !== undefined));
    const node = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children); return e; };
    const without = (o, ...keys) => Object.fromEntries(Object.entries(o).filter(([k]) => !keys.includes(k)));

    // ---- fields: an option, the form fields that edit it (`form`), and the way from one to the other (`read`, `write`)
    const field = (key, selector, o = {}) => ({key, keep: o.keep, form: () => [{name: key, selector, ...o}], read: v => ({[key]: v}), write: f => f[key]});
    const F = {
      field,
      text: (key, o) => field(key, {text: {}}, o),
      texts: (key, o) => F.list(field(key, {text: {multiple: true}}, o)),
      icon: (key = 'icon', o) => field(key, {icon: {}}, o),
      bool: (key, on = false, o) => field(key, {boolean: {}}, {default: on, ...o}),
      number: (key, min, max, o = {}) => field(key, {number: {min, max, mode: 'box', step: o.step ?? 1, ...(o.unit ? {unit_of_measurement: o.unit} : {})}}, o),
      entity: (key, filter, o = {}) => field(key, {entity: {...(filter ? {filter} : {}), ...(o.multiple ? {multiple: true, reorder: true} : {})}}, o),
      entities: (key, filter, o) => F.list(F.entity(key, filter, {multiple: true, ...o})),
      color: (key = 'color', o = {}) => field(key, {ui_color: {...(o.extra ? {extra_options: o.extra} : {})}}, o),
      select: (key, options, o = {}) => field(key, {select: {mode: 'dropdown', options, ...(o.multiple ? {multiple: true} : {}), ...(o.custom ? {custom_value: true} : {})}}, o),
      // states of the entity in the same form
      states: (key, o) => F.list(field(key, {state: {multiple: true}}, {context: {filter_entity: 'entity', filter_attribute: 'attribute'}, ...o})),
      // one switch for one value of an option
      only: (key, value, label = key) => ({key, form: () => [{name: key, label, selector: {boolean: {}}}], read: v => ({[key]: v === value}), write: x => (x[key] ? value : undefined)}),
      action: (key = 'tap_action', o = {}) => field(key, {ui_action: o.preset ? {default_action: o.preset} : {}}, o),
      // an entity that goes under one of several keys, by its domain: {entity: 'sensor', calendar: 'calendar'}
      source: (label, keys, o = {}) => ({key: null, form: () => [{name: 'source', label, selector: {entity: {filter: Object.values(keys).map(domain => ({domain}))}}, ...o}], read: (_, all) => ({source: Object.keys(keys).map(k => all[k]).find(Boolean)}),
        apply: (x, all) => { const k = Object.keys(keys).find(k => x.source?.startsWith(`${keys[k]}.`)); return {...(k ? {[k]: x.source} : {}), ...without(all, ...Object.keys(keys))}; }}),
      // the header options most cards share: `title: false` hides title and icon
      head: (c, ...more) => ({panel: 'header', icon: 'mdi:page-layout-header', parts: [F.off(F.text('title'), 'show_title'), ...(c.title === false ? [] : [F.icon()]), ...more]}),
      // the question before an action runs; Home Assistant's action selector has no field for it
      confirm: (key = 'tap_action') => { const id = `${key}?`; return {key, form: v => (isMap(v) && v.action && v.action !== 'none' ? [{name: id, label: 'confirm', helper: 'h_confirm', selector: {text: {}}}] : []),
        read: v => ({[id]: isMap(v?.confirmation) ? v.confirmation.text : undefined}), write: (x, old) => (x[id] ? {...old, confirmation: {...(isMap(old.confirmation) ? old.confirmation : {}), text: x[id]}} : without(old, 'confirmation'))}; },
      // an option that takes one value or a list
      list: f => ({...f, read: v => f.read(v == null ? undefined : [].concat(v)), write: (x, old) => { const v = f.write(x, old); return Array.isArray(v) && v.length === 1 && typeof old === 'string' ? v[0] : v; }}),
      // two numbers, [low, high]; the second one follows while only one is given
      pair: (key, labels, o = {}) => { const [a, b] = [0, 1].map(i => `${key}${i}`); return {key, form: () => [{grid: [a, b].map((name, i) => ({name, label: labels[i], selector: {number: {mode: 'box', step: 'any', ...o}}}))}],
        read: v => ({[a]: v?.[0], [b]: v?.[1]}), write: x => (x[a] == null && x[b] == null ? undefined : [x[a] ?? x[b], x[b] ?? x[a]])}; },
      // an option that `false` (or another value) turns off: a switch in front of it
      off: (f, label, none = false) => { const on = `${f.key}?`; return {...f,
        form: v => [{name: on, label, selector: {boolean: {}}}, ...(v === none ? [] : f.form(v))], read: v => ({...f.read(v === none ? undefined : v), [on]: v !== none}), write: (x, old) => (x[on] ? f.write(x, old) : {exact: none})}; },
      // true or false, where true is "as if not set"
      flag: (key, label) => ({key, form: () => [{name: key, label: label || key, selector: {boolean: {}}}], read: v => ({[key]: v !== false}), write: x => (x[key] ? undefined : false)}),
      // a number or an entity: two fields, the one filled last counts
      either: (key, number, filter) => { const id = `${key}@`; return {key,
        form: () => [{grid: [{name: key, selector: {number: {min: 0, mode: 'box', step: 'any', ...number}}}, {name: id, label: `${key}_entity`, selector: {entity: filter ? {filter} : {}}}]}],
        read: v => (typeof v === 'string' && isNaN(v) ? {[id]: v} : {[key]: v == null ? undefined : +v}), write: (x, old) => (x[id] && (x[key] == null || typeof old !== 'string') ? x[id] : x[key])}; },
      // entity ids and patterns (`sensor.*_battery`, `/…/`): a picker and a list of texts
      patterns: (key, filter, helper = 'h_patterns') => { const more = `${key}*`, id = /^[a-z_]+\.[a-z0-9_]+$/; return {key,
        form: () => [{name: key, selector: {entity: {multiple: true, ...(filter ? {filter} : {})}}}, {name: more, label: `${key}_patterns`, helper, selector: {text: {multiple: true}}}],
        read: v => { const L = [].concat(v ?? []).map(String); return {[key]: L.filter(x => id.test(x)), [more]: L.filter(x => !id.test(x))}; }, write: x => [...(x[key] || []), ...(x[more] || []).filter(Boolean)]}; },
      // what no other field covers, as YAML
      rest: (label, ...known) => ({key: null, form: () => [{name: '*', label, selector: {object: {}}}], read: (_, all) => ({'*': without(all, ...known)}),
        apply: (x, all) => ({...Object.fromEntries(Object.entries(all).filter(([k]) => known.includes(k))), ...(isMap(x['*']) ? x['*'] : {})})}),
    };
    const flat = fields => fields.flatMap(f => f.grid || [f]);

    // ---- views: each has an element, update(part, value, set), and passes on Home Assistant's state
    const VIEWS = {
      fields(ed) {
        let fields, value, data, set;
        const el = node('ha-form', {computeLabel: s => s.label ?? '', computeHelper: s => s.helper});
        const labelled = s => (s.grid ? {type: 'grid', name: '', schema: s.grid.map(labelled)} : {...s, label: ed.t(s.label || s.name), helper: s.helper ? ed.t(s.helper) : ed.has(`h_${s.label || s.name}`) ? ed.t(`h_${s.label || s.name}`) : undefined});
        const names = f => f.form(value[f.key]).flatMap(s => s.grid || [s]).map(s => s.name);
        el.addEventListener('value-changed', ev => {
          ev.stopPropagation();
          const now = ev.detail.value; let out = {...value};
          for (const f of flat(fields)) {
            if (names(f).every(n => same(now[n], data[n]))) continue;
            if (f.apply) { out = f.apply(now, out); continue; }
            const v = f.write(now, value[f.key]), s = f.form(value[f.key])[0];
            // a switch or choice back at its default needs no line in the configuration
            if (isMap(v) && 'exact' in v) out[f.key] = v.exact;
            else if ((blank(v) && !f.keep) || (typeof v !== 'number' && v === s.default)) delete out[f.key]; else out[f.key] = v;
          }
          set(out);
        });
        return {el, hass: h => { el.hass = h; }, update(part, v, s) {
          fields = part.fields; value = v; set = s;
          data = Object.assign({}, ...flat(fields).map(f => f.read(v[f.key], v)));
          el.schema = fields.flatMap(f => (f.grid ? [{type: 'grid', name: '', schema: f.grid.flatMap(g => g.form(v[g.key])).map(labelled)}] : f.form(v[f.key]).map(labelled)));
          el.data = data; el.hass = ed.hass;
        }};
      },
      // a panel to unfold; what is in it is made when it opens
      panel(ed) {
        const box = node('div', {className: 'in'}), icon = node('ha-icon', {slot: 'leading-icon'}), el = node('ha-expansion-panel', {outlined: true}, icon, box);
        let inner, args;
        const fill = () => { inner ||= group(ed, box); inner.update(...args); };
        el.addEventListener('expanded-will-change', ev => { if (ev.target === el && ev.detail.expanded) fill(); });
        return {el, icon, hass: h => inner?.hass(h), update(part, value, set) {
          el.header = part.title ?? ed.t(part.panel); el.secondary = part.secondary || ''; icon.icon = part.icon; icon.hidden = !part.icon;
          args = [part.parts, value, set];
          if (part.open && !inner) { el.expanded = true; fill(); } else if (inner) fill();
        }};
      },
      // an option that holds options of its own
      object(ed) { const el = node('div', {className: 'in'}), inner = group(ed, el);
        return {el, hass: inner.hass, update(part, value, set) { inner.update(part.parts, isMap(value[part.object]) ? value[part.object] : {}, v => set(blank(v) ? without(value, part.object) : {...value, [part.object]: v})); }}; },
      // a list of entries, each a panel; also for maps ({id: options}), where `id` names the field with the key.
      // A new entry that is not complete yet (`need`) stays here and out of the configuration; `found`: incomplete ones that were in it already stay
      list(ed) {
        const label = node('div', {className: 'label'}), help = node('div', {className: 'help'}), rows = node('div', {className: 'rows'}), adder = node('div');
        const sort = node('ha-sortable', {handleSelector: '.handle', draggableSelector: '.row'}, rows), el = node('div', {className: 'list'}, label, help, sort, adder);
        let part, value, set, items = null, sent, panels = [], open = -1, add, found = new WeakSet();
        const wide = x => (isMap(x) ? x : {[part.main]: x}), narrow = x => (part.main && !part.id && isMap(x) && Object.keys(x).length === 1 && x[part.main] !== undefined ? x[part.main] : x);
        const load = v => (v == null ? (part.preset?.() ?? []) : part.id ? Object.entries(v).map(([k, o]) => ({[part.id]: k, ...(part.scalar ? {[part.scalar]: o} : o)})) : [].concat(v)).map(wide);
        const save = () => { const done = items.filter(x => !part.need || part.need(x) || found.has(x));
          return !part.id ? done.map(narrow) : Object.fromEntries(done.filter(x => !blank(x[part.id])).map(x => [x[part.id], part.scalar ? x[part.scalar] : without(x, part.id)])); };
        const commit = () => { const all = save(), old = value[part.list], single = !part.id && all.length === 1 && old != null && !Array.isArray(old), v = blank(all) && !part.keep ? undefined : single ? all[0] : all; sent = JSON.stringify(v); draw();
          if (!same(v, value[part.list])) set(v === undefined ? without(value, part.list) : {...value, [part.list]: v}); };
        const insert = x => { items = [...items, x]; open = items.length - 1; panels.forEach(p => { p.el.expanded = false; }); commit(); };
        sort.addEventListener('item-moved', ev => { ev.stopPropagation(); const {oldIndex, newIndex} = ev.detail, L = [...items]; L.splice(newIndex, 0, ...L.splice(oldIndex, 1)); items = L; reset(); commit(); });
        const reset = () => { panels = []; rows.replaceChildren(); open = -1; };
        function draw() {
          while (panels.length > items.length) panels.pop().row.remove();
          items.forEach((x, i) => {
            let p = panels[i];
            if (!p) {
              p = VIEWS.panel(ed);
              const drop = node('ha-icon-button', {slot: 'icons', label: ed.t('remove')}, node('ha-icon', {icon: 'mdi:delete'}));
              drop.addEventListener('click', ev => { ev.stopPropagation(); items = items.filter((_, k) => k !== i); reset(); commit(); });
              p.el.prepend(node('ha-icon', {slot: 'leading-icon', className: 'handle', icon: 'mdi:drag', title: ed.t('move')})); p.el.append(drop);
              p.row = node('div', {className: 'row'}, p.el);
              panels.push(p); rows.append(p.row);
            }
            p.update({title: part.title(x, ed.hass) || ed.t('new_entry'), secondary: part.secondary?.(x, ed.hass), icon: part.icon?.(x, ed.hass), parts: part.parts, open: i === open}, x, v => { if (found.has(x) && !part.need(v)) found.add(v); items = items.map((y, k) => (k === i ? v : y)); commit(); });
          });
          sort.disabled = items.length < 2 || !!part.id;
          rows.classList.toggle('fixed', sort.disabled);
        }
        return {el, hass: h => { for (const p of panels) p.hass(h); add?.hass(h); }, update(p, v, s) {
          part = p; value = v; set = s;
          label.textContent = ed.t(p.label || p.list); help.textContent = p.help ? ed.t(p.help) : ''; help.hidden = !p.help;
          const now = JSON.stringify(v[p.list]);
          if (!items || now !== sent || (now === undefined && p.preset && !items.length)) { const L = load(v[p.list]); if (items?.length !== L.length) reset(); items = L; sent = now; for (const x of L) if (part.need && !part.need(x)) found.add(x); }
          draw();
          if (p.types) { add ||= VIEWS.fields(ed); if (!add.el.isConnected) adder.replaceChildren(add.el); const pick = () => add.update({fields: [F.select('add', part.types, {label: part.add || 'add'})]}, {}, x => { if (x.add) { insert(part.make(x.add)); pick(); } }); pick(); }
          else if (!adder.firstChild) { const b = node('ha-button', {appearance: 'filled', size: 's'}, node('ha-icon', {slot: 'start', icon: 'mdi:plus'}), ed.t(p.add || 'add')); b.addEventListener('click', () => insert(part.make?.() ?? {})); adder.append(b); }
        }};
      },
      // cards in this card: Home Assistant's editor of the vertical stack. `single`: one card, which becomes a row when a second is added
      cards(ed) {
        const label = node('div', {className: 'label'}), el = node('div', {className: 'list'}, label);
        let part, value, set, stack;
        const cards = () => { const c = value[part.cards]; return part.single ? (c ? [c] : []) : c || []; };
        const feed = () => { if (!stack) return; stack.hass = ed.hass; stack.lovelace = ed.lovelace; if (!same(cards(), stack._shown)) { stack._shown = cards(); if (stack._selectedCard >= cards().length) stack._selectedCard = 0; stack.setConfig({type: 'vertical-stack', cards: cards()}); } };
        haEditor('vertical-stack', {cards: []}).then(e => { if (!e) return;
          stack = e; stack._schema = [];                           // without the stack's own title
          stack.addEventListener('config-changed', ev => { ev.stopPropagation(); const L = ev.detail.config.cards || [];
            if (same(L, cards())) return;
            stack._shown = part.single && L.length > 1 ? null : L;
            const v = !part.single ? L : L.length > 1 ? {type: 'horizontal-stack', cards: L} : L[0];
            set(v === undefined ? without(value, part.cards) : {...value, [part.cards]: v}); });
          el.append(stack); feed(); });
        return {el, hass: () => feed(), update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.cards); feed(); }};
      },
      // the badges of Home Assistant's heading card
      badges(ed) {
        const label = node('div', {className: 'label'}), list = node('hui-heading-badges-editor'), el = node('div', {className: 'list'}, label, list);
        let part, value, set;
        const put = L => set(L.length ? {...value, [part.badges]: L} : without(value, part.badges));
        list.addEventListener('heading-badges-changed', ev => { ev.stopPropagation(); put(ev.detail.badges); });
        list.addEventListener('edit-heading-badge', ev => { ev.stopPropagation(); const i = ev.detail.index;
          el.dispatchEvent(new CustomEvent('edit-sub-element', {bubbles: true, composed: true, detail: {type: 'heading-badge', config: value[part.badges][i], saveConfig: c => put(value[part.badges].map((b, k) => (k === i ? c : b)))}})); });
        return {el, hass: h => { list.hass = h; }, update(p, v, s) { part = p; value = v; set = s; label.textContent = ed.t(p.label || p.badges); list.hass = ed.hass; if (!same(list.badges, v[p.badges] || [])) list.badges = v[p.badges] || []; }};
      },
      // conditions, as on any card
      visibility(ed) {
        const v = node('hui-card-visibility-editor'), el = node('div', {}, v);
        let set;
        v.addEventListener('value-changed', ev => { ev.stopPropagation(); set(ev.detail.value); });
        return {el, hass: h => { v.hass = h; }, update(p, x, s) { set = s; v.hass = ed.hass; v.config = x; }};
      },
    };
    const kindOf = p => ['panel', 'object', 'list', 'cards', 'badges', 'visibility'].find(k => p[k] !== undefined) || 'fields';
    // several parts below each other; fields that follow each other share a form
    function group(ed, box) {
      let views = [];
      return {hass: h => { for (const v of views) v.hass(h); }, update(parts, value, set) {
        const runs = [];
        for (const p of (typeof parts === 'function' ? parts(value) : parts).filter(Boolean)) {
          const kind = kindOf(p), last = runs[runs.length - 1];
          if (kind !== 'fields') runs.push({kind, id: `${kind}:${p[kind]}`, part: p}); else if (last?.kind === 'fields') last.part.fields.push(p); else runs.push({kind, id: 'fields', part: {fields: [p]}});
        }
        views = runs.map((r, i) => (views[i]?.id === r.id ? views[i] : Object.assign(VIEWS[r.kind](ed), {id: r.id})));
        runs.forEach((r, i) => { if (r.kind !== 'fields' && r.kind !== 'panel') views[i].el.dataset.option = r.kind === 'visibility' ? r.kind : r.part[r.kind]; });
        views.forEach((v, i) => { if (box.children[i] !== v.el) box.insertBefore(v.el, box.children[i] || null); });
        while (box.children.length > views.length) box.lastElementChild.remove();
        views.forEach((v, i) => v.update(runs[i].part, value, set));
      }};
    }

    // Home Assistant loads its editors when they are needed: ask a card of its own for its editor
    async function haEditor(type, config) {
      try { const h = await window.loadCardHelpers(); h.createCardElement({type, ...config}); await customElements.whenDefined(`hui-${type}-card`);
        return await customElements.get(`hui-${type}-card`).getConfigElement(); } catch (e) { return null; }
    }
    let ready, loaded = false;
    const load = () => (ready ||= haEditor('heading', {heading: ''}).then(() => { loaded = true; }));

    const TEXT = {
      en: {add: 'Add', remove: 'Remove', move: 'Move', new_entry: 'New entry', name: 'Name', title: 'Title', icon: 'Icon', color: 'Colour', entity: 'Entity', entities: 'Entities', tap_action: 'Tap action', confirm: 'Ask first', h_confirm: 'The question shown before the action runs.', show_title: 'Show title', header: 'Header',
        h_patterns: '* stands for any text, /…/ is a regular expression.', h_wildcards: '* stands for any text.'},
      de: {add: 'Hinzufügen', remove: 'Entfernen', move: 'Verschieben', new_entry: 'Neuer Eintrag', name: 'Name', title: 'Titel', icon: 'Symbol', color: 'Farbe', entity: 'Entität', entities: 'Entitäten', tap_action: 'Aktion beim Tippen', confirm: 'Nachfrage', h_confirm: 'Diese Frage erscheint, bevor die Aktion ausgeführt wird.', show_title: 'Titel anzeigen', header: 'Kopf',
        h_patterns: '* steht für beliebigen Text, /…/ ist ein regulärer Ausdruck.', h_wildcards: '* steht für beliebigen Text.'},
    };
    const CSS = `:host, .in, .list { display:flex; flex-direction:column; } :host, .in { gap:24px; } .in { padding:12px 0; } .list { gap:8px; }
.label { font-size:14px; font-weight:500; color:var(--primary-text-color); } .help { font-size:12px; color:var(--secondary-text-color); } [hidden] { display:none !important; }
.rows { display:flex; flex-direction:column; gap:8px; } .handle { cursor:grab; color:var(--secondary-text-color); } .fixed .handle { display:none; } ha-icon[slot=leading-icon] { margin-inline-end:8px; color:var(--secondary-text-color); }
ha-expansion-panel { --expansion-panel-summary-padding:0 8px; --expansion-panel-content-padding:0 12px; } ha-icon-button { color:var(--secondary-text-color); } ha-icon-button ha-icon { display:flex; }`;

    // defines the editor element of a card. parts(config, t, hass) lists what it shows; texts: {en: {…}, de: {…}}
    function define(tag, parts, texts) {
      class CardEditor extends HTMLElement {
        static texts = {en: {...TEXT.en, ...texts.en}, de: {...TEXT.de, ...texts.de}};
        constructor() { super(); this.attachShadow({mode: 'open'}).append(node('style', {textContent: CSS})); this._box = this.shadowRoot; }
        has(k) { return k in texts.en || k in TEXT.en; }
        t(k) { const l = String(this._hass?.locale?.language || this._hass?.language || 'en').toLowerCase().split(/[-_]/)[0]; return texts[l]?.[k] ?? TEXT[l]?.[k] ?? texts.en[k] ?? TEXT.en[k] ?? k; }
        setConfig(c) { this._config = c; this._draw(); }
        set hass(h) { const first = !this._hass; this._hass = h; if (first) this._draw(); else this._group?.hass(h); }
        get hass() { return this._hass; }
        set lovelace(l) { this._lovelace = l; this._group?.hass(this._hass); }
        get lovelace() { return this._lovelace; }
        _draw() {
          if (!loaded) { load().then(() => this._draw()); return; }
          if (!this._config || !this._hass) return;
          if (!this._group) { const box = node('div', {className: 'in'}); box.style.padding = 0; this._box.append(box); this._group = group(this, box); }
          this._group.update(parts(this._config, k => this.t(k), this._hass), this._config, c => {
            this._config = c;
            this.dispatchEvent(new CustomEvent('config-changed', {bubbles: true, composed: true, detail: {config: c}}));
            this._draw();
          });
        }
      }
      if (!customElements.get(tag)) customElements.define(tag, CardEditor);
      return () => document.createElement(tag);
    }
    // a colour as Home Assistant's colour picker writes it ("deep-purple") or any CSS colour
    const NAMED = /^(primary|accent|red|pink|(deep-)?purple|indigo|(light-)?blue|cyan|teal|(light-)?green|lime|yellow|amber|(deep-)?orange|brown|(light-|dark-|blue-)?grey|black|white)$/;
    const color = c => (NAMED.test(c) ? `var(--${c}-color, ${c})` : c);
    return {F, define, color};
  })();
  const editor = (() => {
    const {F, define} = EditorKit;
    const days = h => [1, 2, 3, 4, 5, 6, 0].map(i => ({value: DAY_NAMES[i], label: new Intl.DateTimeFormat(h?.locale?.language || 'en', {weekday: 'long'}).format(new Date(2027, 7, 1 + i))}));
    const parts = (c, t, h) => [
      {list: 'bins', add: 'add_bin', keep: true, make: () => ({}), need: b => b.entity || b.calendar, title: (b, h) => b.name || h.states[b.entity || b.calendar]?.attributes?.friendly_name || b.entity || b.calendar,
        icon: b => b.icon || 'mdi:trash-can', parts: b => [F.source('source', {entity: 'sensor', calendar: 'calendar'}, {helper: 'h_source'}), F.text('match', {helper: b.calendar ? 'h_match_calendar' : 'h_match'}), F.text('name'),
          {grid: [F.icon(), F.color()]}, F.number('tint', 0, 100, {unit: '%', default: 32})]},
      {grid: [F.number('weeks', 1, 12, {default: 5}), F.select('first_day', days(h))]},
      {panel: 'header', icon: 'mdi:page-layout-header', parts: [F.off(F.text('title'), 'show_title'), ...(c.title === false ? [] : [F.icon()]), F.flag('show_next'), ...(c.show_next === false ? [] : [F.entity('next_entity')])]},
      F.flag('month_labels')];
    return define('waste-calendar-card-editor', parts, {
      en: {bins: 'Bins', add_bin: 'Add bin', source: 'Sensor or calendar', h_source: 'Where the collection days come from.', match: 'Only entries with this text', h_match: 'For a sensor with several bins. Regular expressions work, for example paper|cardboard.',
        h_match_calendar: 'For a calendar with several bins. Regular expressions work, for example paper|cardboard.', tint: 'Strength of the tint', weeks: 'Weeks', first_day: 'First day of the week', h_first_day: 'Empty: as in your profile.', header: 'Header', show_next: 'Show the next collection',
        next_entity: 'A tap on it opens', h_next_entity: 'Empty: the bin that is next.', month_labels: 'Show months in the calendar'},
      de: {bins: 'Tonnen', add_bin: 'Tonne hinzufügen', source: 'Sensor oder Kalender', h_source: 'Von hier kommen die Abfuhrtage.', match: 'Nur Einträge mit diesem Text', h_match: 'Für einen Sensor mit mehreren Tonnen. Reguläre Ausdrücke gehen auch, zum Beispiel Papier|Pappe.',
        h_match_calendar: 'Für einen Kalender mit mehreren Tonnen. Reguläre Ausdrücke gehen auch, zum Beispiel Papier|Pappe.', tint: 'Stärke der Tönung', weeks: 'Wochen', first_day: 'Erster Wochentag', h_first_day: 'Leer: wie in deinem Profil.', header: 'Kopf', show_next: 'Nächste Abfuhr anzeigen',
        next_entity: 'Tippen darauf öffnet', h_next_entity: 'Leer: die Tonne, die als Nächstes dran ist.', month_labels: 'Monate im Kalender anzeigen'},
    });
  })();

  // ---- helpers -----------------------------------------------------------------------------------------------
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  // colours go into style attributes: allow colour syntax only (#hex, names, rgb()/hsl()/var(), color-mix ...)
  const safeColor = c => (typeof c === 'string' && /^[#\w\s(),.%+-]+$/.test(c) ? c : null);
  const PALETTE = ['#ff5c8a', '#ffd54f', '#40e0d0', '#8bc34a', '#64b5f6', '#ba68c8', '#ffb74d', '#a1887f'];
  const pad = n => String(n).padStart(2, '0');
  const dayKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
  // a value that names a day: "2027-01-12", "2027-01-12T06:00:00+01:00" or a Date; local day key or null
  const toKey = v => {
    if (v instanceof Date) return isNaN(v) ? null : dayKey(v);
    if (typeof v !== 'string') return null;
    const s = v.trim();
    if (ISO_DAY.test(s)) return s;
    if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)) { const d = new Date(s.replace(' ', 'T')); return isNaN(d) ? null : dayKey(d); }
    return null;
  };
  const fromKey = k => { const [, y, m, d] = ISO_DAY.exec(k); return new Date(+y, +m - 1, +d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const todayStart = () => { const d = new Date(Date.now()); d.setHours(0, 0, 0, 0); return d; };
  // what a failed request says: HA rejects with {error, status_code, body: {message}}, not with an Error
  const errText = e => String((e && (e.message || e.body?.message || e.error)) || e);
  const REFRESH = 30 * 60e3, RETRY = 60e3;

  // Days of one bin from a sensor's state object. Supported shapes (all common waste integrations):
  //  - attributes whose keys are days: {"2027-01-12": "Residual waste", ...}  (Waste Collection Schedule, "upcoming")
  //  - attributes whose values are days or lists of days: {next_date: "2027-01-12T00:00:00"}, {dates: [...]}
  //  - a state that is a day or a timestamp (device_class date / timestamp)
  // `match` (a RegExp) keeps only entries whose name (the value of a day key, or the attribute's key) matches.
  // attributes that carry a time but are no collection day
  const SKIP_KEY = /^(last_|updated|refreshed|fetched|attribution|friendly_name|icon$)/i;
  function sensorDays(so, match) {
    const out = new Set();
    if (!so) return out;
    const ok = name => !match || match.test(String(name ?? ''));
    for (const [k, v] of Object.entries(so.attributes || {})) {
      if (ISO_DAY.test(k)) { if (ok(Array.isArray(v) ? v.join(', ') : v)) out.add(k); continue; }
      if (SKIP_KEY.test(k) || !ok(k)) continue;
      for (const x of Array.isArray(v) ? v : [v]) { const d = toKey(x); if (d) out.add(d); }
    }
    if (!match) { const d = toKey(so.state); if (d) out.add(d); }
    return out;
  }
  // Days from calendar events (GET /api/calendars/<entity>): all-day events by their date, timed ones by their local start day
  function eventDays(events, match) {
    const out = new Set();
    for (const e of events || []) {
      if (match && !match.test(String(e.summary ?? ''))) continue;
      const s = e.start || {};
      const d = toKey(s.date || s.dateTime || (typeof s === 'string' ? s : null));
      if (d) out.add(d);
    }
    return out;
  }

  // first day of the week: card option, else HA's profile setting, else the language's convention, else Monday.
  // JS day numbers: 0 = Sunday ... 6 = Saturday
  const DAY_NAMES = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
  function weekInfo(lang) {
    try { const l = new Intl.Locale(lang); const w = (l.getWeekInfo && l.getWeekInfo()) || l.weekInfo; if (w) return w; } catch (e) { /* old browser */ }
    return null;
  }
  function firstDay(cfg, hass) {
    const pick = v => { const i = DAY_NAMES.indexOf(String(v || '').toLowerCase()); return i < 0 ? null : i; };
    const own = pick(cfg.first_day);
    if (own !== null) return own;
    const prof = pick(hass?.locale?.first_weekday);
    if (prof !== null) return prof;
    const w = weekInfo(hass?.locale?.language || 'en');
    return w && w.firstDay ? w.firstDay % 7 : 1;
  }
  function weekendDays(hass) {
    const w = weekInfo(hass?.locale?.language || 'en');
    return new Set(w && Array.isArray(w.weekend) ? w.weekend.map(d => d % 7) : [6, 0]);
  }

  // bring the DOM below `a` in line with `b`, touching only what differs
  function morph(a, b) {
    const A = [...a.childNodes], B = [...b.childNodes];
    B.forEach((n, i) => {
      const o = A[i];
      if (!o) { a.appendChild(n); return; }
      if (o.nodeType !== n.nodeType || o.nodeName !== n.nodeName) { a.replaceChild(n, o); return; }
      if (o.nodeType !== 1) { if (o.nodeValue !== n.nodeValue) o.nodeValue = n.nodeValue; return; }
      for (const {name} of [...o.attributes]) if (!n.hasAttribute(name)) o.removeAttribute(name);
      for (const {name, value} of [...n.attributes]) if (o.getAttribute(name) !== value) o.setAttribute(name, value);
      morph(o, n);
    });
    for (const o of A.slice(B.length)) o.remove();
  }

  // ---- styles ------------------------------------------------------------------------------------------------
  // Theme variables (all optional):
  //  --waste-calendar-base   the colour the day boxes are mixed from (default: the card background)
  //  --waste-calendar-light  the colour mixed in to lighten them (default: the primary text colour)
  //  --waste-calendar-later  brightness of the normal days of a later month (default .75, light themes .94)
  const LABEL = 'font-size:11px; font-weight:700; letter-spacing:.1em; line-height:13px; text-transform:uppercase; color:color-mix(in srgb, var(--primary-text-color) 78%, transparent);';
  const CSS = `
:host { display:block; --wc-base:var(--waste-calendar-base, var(--ha-card-background, var(--card-background-color, #1c1c1c))); --wc-light:var(--waste-calendar-light, var(--primary-text-color, #fff)); }
ha-card { padding:14px 16px; -webkit-backdrop-filter:var(--ha-card-backdrop-filter, none); backdrop-filter:var(--ha-card-backdrop-filter, none); }
ha-card.in-box { padding-top:10px; --wc-base:var(--waste-calendar-base, var(--card-background-color, #1c1c1c)); }   /* the header is the box's, and the card itself has no background there */
.in-box .cal { margin-top:0; }
.hdr { display:flex; align-items:center; gap:10px; margin-bottom:10px; min-height:32px; }
.hdr ha-icon { --mdc-icon-size:22px; color:var(--secondary-text-color); }
.hdr .t { flex:1 0 auto; font-size:18px; color:var(--primary-text-color); }
.hdr .m { flex:0 1 auto; min-width:0; font-size:12px; color:var(--secondary-text-color); text-align:right; }
.hdr .m[data-e] { cursor:pointer; transition:filter .15s, color .15s; }
.hdr .m[data-e]:hover { filter:brightness(1.4); color:var(--primary-text-color); }
.warn { font-size:12px; color:var(--warning-color, #ffb74d); margin:-4px 0 8px; }
/* the calendar: a few weeks from the start of this week, collection days tinted in their bin's colour */
.cal { display:grid; grid-template-columns:repeat(7, minmax(0,1fr)); gap:2px 3px; margin-top:2px; }
.cal .wd { ${LABEL} text-align:center; padding-bottom:2px; white-space:nowrap; overflow:hidden; }
.cal .wd.we { opacity:.6; }
.cd { position:relative; height:23px; border-radius:6px; display:flex; align-items:center; justify-content:center; gap:3px;
      background:color-mix(in srgb, var(--wc-base) 91%, var(--wc-light)); }          /* working days a little lighter than the weekend */
.cd.we { background:color-mix(in srgb, var(--wc-base) 96%, var(--wc-light)); }
.cd::after { content:''; position:absolute; inset:0; border-radius:inherit; pointer-events:none; background:var(--wc-light); opacity:0; transition:opacity .15s; }   /* overlay: also lights tinted collection days */
.cd > * { position:relative; z-index:1; }
.cd .dn { font-size:13px; line-height:14px; color:var(--primary-text-color); font-variant-numeric:tabular-nums; white-space:nowrap; }
.cd .dn small { font-size:11px; margin-left:2px; color:var(--secondary-text-color); }
.cd.we .dn { color:var(--secondary-text-color); }
.cd.p { opacity:.35; }                                                                  /* past days fade */
.cd.nm { filter:brightness(var(--waste-calendar-later, .75)); }                          /* normal days of a later month: 25 % darker (collection days keep their colour) */
.light .cd.nm { filter:brightness(var(--waste-calendar-later, .94)); }                  /* light themes: a 25 % darker grey would look like a block */
.cd.t { box-shadow:inset 0 0 0 1px color-mix(in srgb, var(--primary-text-color) 55%, transparent); }
.cd.t::after { opacity:.2; }                                                            /* today: lighter, with a thin border */
.cd.x { cursor:pointer; }
.cd.x:hover::after { opacity:.16; }
.cd.t.x:hover::after { opacity:.3; }
.cd.x .dn { font-weight:500; color:var(--primary-text-color); }
.cd .bi { display:flex; gap:1px; height:11px; }
.cd .bi ha-icon { --mdc-icon-size:11px; width:11px; height:11px; display:flex; }
`;

  // ---- config ------------------------------------------------------------------------------------------------
  function normalize(config) {
    const lang = uiLang();
    if (!config || !Array.isArray(config.bins) || !config.bins.length) throw new Error(`${TAG}: ${tr(lang, 'bins')}`);
    const weeks = config.weeks ?? 5;
    if (!Number.isInteger(weeks) || weeks < 1 || weeks > 12) throw new Error(`${TAG}: ${tr(lang, 'weeks')}`);
    const bins = config.bins.map((b, i) => {
      const id = k => (b && typeof b[k] === 'string' && b[k].trim()) || null, entity = id('entity'), calendar = entity ? null : id('calendar');
      if (!entity && !calendar) throw new Error(`${TAG}: ${tr(lang, 'source', {i: i + 1})}`);
      let match = null;
      if (b.match != null && b.match !== '') {
        try { match = new RegExp(String(b.match), 'i'); } catch (e) { throw new Error(`${TAG}: ${tr(lang, 'match', {i: i + 1})}`); }
      }
      const tint = Number(b.tint ?? 32);
      return {
        name: b.name != null ? String(b.name) : null, entity, calendar, match,
        icon: typeof b.icon === 'string' ? b.icon : null, color: EditorKit.color(safeColor(b.color)) || PALETTE[i % PALETTE.length],
        tint: Math.min(100, Math.max(0, isFinite(tint) ? tint : 32)),
      };
    });
    return {
      title: config.title === false ? false : (config.title != null ? String(config.title) : null),
      icon: typeof config.icon === 'string' ? config.icon : 'mdi:trash-can-outline',
      weeks, bins, first_day: config.first_day, show_next: config.show_next !== false,
      next_entity: typeof config.next_entity === 'string' ? config.next_entity : null,
      month_labels: config.month_labels !== false,
    };
  }

  class WasteCalendarCard extends HTMLElement {
    static getConfigElement() { return editor(); }
    constructor() {
      super();
      this.attachShadow({mode: 'open'});
      this._events = {};       // calendar entity -> {from, to, at, events, busy}
      this._timer = null;
      this.shadowRoot.addEventListener('click', ev => {
        const t = ev.target.closest && ev.target.closest('[data-e]');
        if (!t) return;
        ev.stopPropagation();
        this.dispatchEvent(new CustomEvent('hass-more-info', {bubbles: true, composed: true, detail: {entityId: t.dataset.e}}));
      });
    }

    setConfig(config) {
      this._cfg = normalize(config);
      for (const id of Object.keys(this._events)) if (!this._cfg.bins.some(b => b.calendar === id)) delete this._events[id];
      if (this._hass) this._render();
    }

    set hass(hass) {
      const first = !this._hass;
      this._hass = hass;
      if (first) this._schedule();
      if (this._changed()) this._render();
    }
    get hass() { return this._hass; }

    // HA hands over a new hass with every state change of the house: go on only when something this card shows is new
    _changed() {
      const cfg = this._cfg, h = this._hass;
      if (!cfg) return false;
      const seen = [dayKey(new Date(Date.now())), h.locale, h.language, h.themes?.darkMode, cfg.next_entity && h.states[cfg.next_entity],
        ...cfg.bins.map(b => h.states[b.entity || b.calendar])];
      const same = this._seen && this._seen.length === seen.length && seen.every((v, i) => v === this._seen[i]);
      this._seen = seen;
      return !same;
    }

    connectedCallback() { this._schedule(); if (this._hass) this._render(); }
    disconnectedCallback() { clearTimeout(this._timer); this._timer = null; }

    // redraw just after midnight (today moves on) and every 30 minutes (calendar sources refresh), a minute after a failed request
    _schedule() {
      clearTimeout(this._timer);
      const cals = Object.values(this._events), wait = cals.some(c => c.err) ? RETRY : REFRESH;
      const ms = Math.max(1000, Math.min(addDays(todayStart(), 1) - Date.now() + 1000, wait));
      this._timer = setTimeout(() => {
        this._timer = null;
        if (!this.isConnected) return;
        for (const c of cals) if (c.err || Date.now() - c.at > REFRESH - RETRY) c.at = 0;
        this._render(); this._schedule();
      }, ms);
    }

    // the days of each bin within [from, to]
    _days(from, to) {
      const h = this._hass;
      return this._cfg.bins.map(b => {
        if (b.entity) return sensorDays(h.states[b.entity], b.match);
        return eventDays(this._calendar(b.calendar, from, to), b.match);
      });
    }

    _calendar(id, from, to) {
      const c = this._events[id] || (this._events[id] = {events: []});
      const f = dayKey(from), t = dayKey(to), stale = !c.at || Date.now() - c.at > REFRESH;
      if (!c.busy && (c.from !== f || c.to !== t || stale) && this._hass && this._hass.callApi) {
        c.busy = true;
        const start = from.toISOString(), end = addDays(to, 1).toISOString();
        this._hass.callApi('GET', `calendars/${encodeURIComponent(id)}?start=${encodeURIComponent(start)}&end=${encodeURIComponent(end)}`)
          .then(ev => { Object.assign(c, {events: Array.isArray(ev) ? ev : [], from: f, to: t, at: Date.now(), err: null}); })
          .catch(e => { Object.assign(c, {from: f, to: t, at: Date.now(), err: errText(e)}); })
          .finally(() => { c.busy = false; this._render(); if (this.isConnected) this._schedule(); });
      }
      return c.events;
    }

    _render() {
      const cfg = this._cfg, h = this._hass;
      if (!cfg || !h) return;
      const lang = h.locale?.language || h.language || 'en';
      const today = todayStart(), fd = firstDay(cfg, h), we = weekendDays(h);
      const start = addDays(today, -((today.getDay() - fd + 7) % 7)), end = addDays(start, cfg.weeks * 7 - 1);
      // look ahead past the grid for the header's "next" (a bin may be collected only every few weeks)
      const days = this._days(start, addDays(end, 60));

      const T = (k, v) => tr(lang, k, v);
      const name = (b, i) => b.name ?? h.states[b.entity || b.calendar]?.attributes?.friendly_name ?? (b.entity || b.calendar);
      const src = b => b.entity || b.calendar;
      const on = {};
      days.forEach((s, i) => s.forEach(k => (on[k] = on[k] || []).push(i)));
      const curMonth = today.getFullYear() * 12 + today.getMonth();
      let monthFmt, wdFmt;
      try { monthFmt = new Intl.DateTimeFormat(lang, {month: 'short'}); wdFmt = new Intl.DateTimeFormat(lang, {weekday: 'short'}); }
      catch (e) { monthFmt = new Intl.DateTimeFormat('en', {month: 'short'}); wdFmt = new Intl.DateTimeFormat('en', {weekday: 'short'}); }
      const clean = s => s.replace(/\.$/, '');

      const tint = b => `color-mix(in srgb, ${b.color} ${b.tint}%, transparent)`;
      const cells = [];
      for (let i = 0; i < cfg.weeks * 7; i++) {
        const d = addDays(start, i), k = dayKey(d), bins = on[k] || [];
        const past = d < today, isT = +d === +today;
        const later = !past && !bins.length && d.getFullYear() * 12 + d.getMonth() > curMonth;
        // the month label, except on a day with two bins or more: three items do not fit a narrow cell
        const first = cfg.month_labels && (d.getDate() === 1 || i === 0) && bins.length < 2;
        const bs = bins.map(x => cfg.bins[x]);
        const bg = !bs.length ? '' : bs.length === 1 ? `background:${tint(bs[0])};`
          : `background:linear-gradient(135deg, ${bs.map((b, j) => `${tint(b)} ${j / bs.length * 100}% ${(j + 1) / bs.length * 100}%`).join(', ')});`;
        const cls = ['cd', past && 'p', isT && 't', later && 'nm', bs.length && 'x', we.has(d.getDay()) && 'we'].filter(Boolean).join(' ');
        const ico = bs.map(b => `<ha-icon icon="${esc(b.icon || h.states[src(b)]?.attributes?.icon || 'mdi:trash-can')}" style="color:${b.color}"></ha-icon>`).join('');
        cells.push(`<div class="${cls}"${bg ? ` style="${bg}"` : ''}${bs.length ? ` title="${esc(bins.map(x => name(cfg.bins[x], x)).join(', '))}" data-e="${esc(src(bs[0]))}"` : ''}>`
          + `<span class="dn">${d.getDate()}${first ? `<small>${esc(clean(monthFmt.format(d)))}</small>` : ''}</span>${ico ? `<span class="bi">${ico}</span>` : ''}</div>`);
      }
      const heads = [...Array(7)].map((_, i) => { const d = addDays(start, i);
        return `<span class="wd${we.has(d.getDay()) ? ' we' : ''}">${esc(clean(wdFmt.format(d)))}</span>`; }).join('');

      // header: the soonest collection of any bin
      let next = null, text = '', target = null;
      if (cfg.show_next) {
        const tk = dayKey(today);
        next = cfg.bins.map((b, i) => { const k = [...days[i]].filter(x => x >= tk).sort()[0];
          return k ? {i, b, n: Math.round((fromKey(k) - today) / 864e5)} : null; }).filter(Boolean).sort((a, b) => a.n - b.n || a.i - b.i)[0];
        const when = n => n === 0 ? T('today') : n === 1 ? T('tomorrow') : T('inDays', {n});
        target = cfg.next_entity || (next && src(next.b));
        text = next ? T('next', {name: name(next.b, next.i), when: when(next.n)}) : T(cfg.bins.every(b => ['unavailable', 'unknown'].includes(h.states[src(b)]?.state)) ? 'offline' : 'none');
      }
      // inside a box with a header of its own (custom:dash-stack, https://github.com/Cataclysm/dash-popup) the box shows it: it
      // answers the event with preventDefault(). Without a box nobody answers, and the card draws the header itself
      const own = cfg.title === false, title = cfg.title ?? T('title');
      const boxed = this.isConnected && !this.dispatchEvent(new CustomEvent('dash-header', {bubbles: true, composed: true, cancelable: true, detail: {
        ...(own ? {} : {name: title, icon: cfg.icon}), text, ...(target ? {tap_action: {action: 'more-info', entity: target}} : {})}}));
      const missing = cfg.bins.map(src).filter(id => !h.states[id]);
      const errs = [...new Set(cfg.bins.filter(b => b.calendar && this._events[b.calendar]?.err).map(b => `${b.calendar}: ${this._events[b.calendar].err}`))];
      const warn = missing.length || errs.length ? `<div class="warn">${esc([missing.length ? T('missing', {id: [...new Set(missing)].join(', ')}) : '', ...errs].filter(Boolean).join(' · '))}</div>` : '';
      const hdr = boxed || (own && !text) ? ''
        : `<div class="hdr">${own ? '' : `<ha-icon icon="${esc(cfg.icon)}"></ha-icon><span class="t">${esc(title)}</span>`}${text ? `<span class="m"${target ? ` data-e="${esc(target)}"` : ''}>${esc(text)}</span>` : ''}</div>`;
      const t = document.createElement('template');
      t.innerHTML = `<style>${CSS}</style><ha-card class="${h.themes?.darkMode === false ? 'light' : 'dark'}${boxed ? ' in-box' : ''}">${hdr}${warn}<div class="cal">${heads}${cells.join('')}</div></ha-card>`;
      morph(this.shadowRoot, t.content);      // only what is new is touched: the icons do not blink
    }

    getCardSize() { return 2 + Math.ceil(this._cfg ? this._cfg.weeks / 2 : 3); }
    getGridOptions() { return {columns: 6, min_columns: 4}; }

    // the card picker: use waste sensors that are already there, else a placeholder
    static getStubConfig(hass) {
      const lang = hass?.locale?.language || 'en';
      const st = hass?.states || {}, reg = hass?.entities || {};
      const dated = id => Object.keys(st[id]?.attributes || {}).some(k => ISO_DAY.test(k));
      let ids = Object.keys(st).filter(id => id.startsWith('sensor.') && reg[id]?.platform === 'waste_collection_schedule' && dated(id));
      if (!ids.length) ids = Object.keys(st).filter(id => id.startsWith('sensor.') && dated(id));
      if (ids.length) return {type: `custom:${TAG}`, bins: ids.slice(0, 4).map(entity => ({entity}))};
      return {type: `custom:${TAG}`, bins: [
        {name: tr(lang, 'residual'), entity: 'sensor.residual_waste', icon: 'mdi:delete-empty', color: '#ff5c8a', tint: 38},
        {name: tr(lang, 'recycling'), entity: 'sensor.recycling', icon: 'mdi:recycle', color: '#ffd54f'},
        {name: tr(lang, 'paper'), entity: 'sensor.paper', icon: 'mdi:package-variant-remove', color: '#40e0d0'}]};
    }
  }

  if (!customElements.get(TAG)) customElements.define(TAG, WasteCalendarCard);
  window.customCards = window.customCards || [];
  if (!window.customCards.some(c => c.type === TAG)) {
    window.customCards.push({type: TAG, name: 'Waste Calendar Card', preview: true,
      description: 'Waste collection days as a small calendar, tinted per bin, with the next collection in the header.',
      documentationURL: 'https://github.com/Cataclysm/waste-calendar-card'});
  }
  // exported for the tests
  window.WasteCalendarCard = Object.assign(WasteCalendarCard, {VERSION, sensorDays, eventDays, toKey});
  console.info(`%c WASTE-CALENDAR-CARD %c ${VERSION} `, 'background:#ff5c8a;color:#fff;font-weight:700', 'background:#333;color:#fff');
})();
