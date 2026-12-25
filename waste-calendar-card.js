/*! Waste Calendar Card 1.0.1 | MIT License | https://github.com/Cataclysm/waste-calendar-card */
// A month-style calendar of waste collection days for Home Assistant dashboards: a few weeks from the start of
// this week, every collection day tinted in its bin's colour, and the next collection in the header.
// One file, no build step, no dependencies.
(() => {
  const VERSION = '1.1.0';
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
        icon: typeof b.icon === 'string' ? b.icon : null, color: safeColor(b.color) || PALETTE[i % PALETTE.length],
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
