# Waste Calendar Card

Waste collection days as a small calendar for Home Assistant dashboards. It shows a few weeks from the start of this
week, tints every collection day in its bin's colour and puts the next collection in the header.

<img src="images/preview-dark.png" alt="Waste Calendar Card, dark theme: five weeks, collection days tinted per bin" width="380"> <img src="images/preview-light.png" alt="The same card in a light theme" width="380">

<sub>The previews use made-up dates.</sub>

- Works with the common waste integrations: **Waste Collection Schedule** sensors, any sensor whose state or
  attributes hold dates, and **calendar entities** (for example an ICS calendar from your waste company).
- Any number of bins, each with its own name, icon, colour and source. Several bins on one day share the cell.
- Today is lighter with a thin border, past days fade, working days are a little lighter than the weekend, and the
  normal days of next month are darker while its collection days keep their full colour.
- When no source answers, the header says so (offline), instead of an empty calendar that looks fine.
- Hover a collection day for the bin names; click it for the entity's details.
- Follows your theme (light and dark) and Home Assistant's first day of the week.
- English and German texts built in, other languages use English. Weekday and month names follow Home Assistant's
  language.
- Visual editor for every option, in English and German.
- One JavaScript file, no build step, no dependencies.

<!-- ha-marketplace:exclude-start -->
## Installation

[![Open your Home Assistant instance and open a repository in the Marketplace.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Cataclysm&repository=waste-calendar-card&category=plugin)

### Marketplace (Home Assistant 2026.11 and later)

1. Click the button above, or go to **Settings** → **Marketplace** → **Add from link**, enter
   `Cataclysm/waste-calendar-card` and select **Add**.
2. Install **Waste Calendar Card**, then reload the browser.

The Marketplace adds the dashboard resource for you. On older Home Assistant versions with HACS, add the repository
under HACS → ⋮ → **Custom repositories** with type **Dashboard**.

### Manual

1. Copy `waste-calendar-card.js` to `/config/www/waste-calendar-card.js`.
2. Settings → Dashboards → ⋮ → **Resources** → add `/local/waste-calendar-card.js` as **JavaScript module**.
3. Reload the browser.
<!-- ha-marketplace:exclude-end -->

## Usage

### Waste Collection Schedule

With [Waste Collection Schedule](https://github.com/mampfes/hacs_waste_collection_schedule), add one sensor per bin
with **details format** `upcoming`, so the sensor lists its dates as attributes. Then:

```yaml
type: custom:waste-calendar-card
bins:
  - name: Residual waste
    entity: sensor.residual_waste
    icon: mdi:delete-empty
    color: "#ff5c8a"
    tint: 38
  - name: Recycling
    entity: sensor.recycling
    icon: mdi:recycle
    color: "#ffd54f"
  - name: Paper
    entity: sensor.paper
    icon: mdi:package-variant-remove
    color: "#40e0d0"
```

One sensor that lists every bin works too: give each bin the same `entity` and a `match` that picks its name.

### A calendar entity

Any calendar works, such as the calendar of Waste Collection Schedule or an ICS calendar from your waste company. When
all bins share one calendar, `match` picks each bin's events by their title:

```yaml
type: custom:waste-calendar-card
bins:
  - name: Residual waste
    calendar: calendar.waste_collection
    match: residual|rest
    color: "#ff5c8a"
  - name: Organic
    calendar: calendar.waste_collection
    match: organic|bio
    icon: mdi:leaf
    color: "#8bc34a"
```

The card reads the calendar for the weeks it shows plus 60 days (for the header's next collection) and reloads it
every 30 minutes, or a minute after a failed request.

### Other sensors

A bin's sensor can also have:

- a date or timestamp as its state (`device_class: date` or `timestamp`), or
- attributes whose values are dates or lists of dates, such as `next_date`.

With `match`, only the attributes whose name matches count.

## Options

| Option | Default | Description |
| --- | --- | --- |
| `bins` | required | The bins, see below. |
| `title` | "Waste collection" | Header text. `false` hides the title and the icon. |
| `icon` | `mdi:trash-can-outline` | Header icon. |
| `weeks` | `5` | Weeks to show (1 to 12), starting with this week. Five weeks show every bin collected at least every four weeks. |
| `first_day` | from your profile | `monday`, `sunday` or `saturday` (any weekday). Without it the card uses the first day of the week from your Home Assistant profile, and that setting's default follows the language. |
| `show_next` | `true` | The next collection in the header. |
| `next_entity` | the next bin's entity | The entity whose details open when you click the header's next collection. |
| `month_labels` | `true` | The short month name on the first cell and on the first of a month. A first of the month with two bins or more leaves it out, as it would not fit. |

Each bin:

| Option | Default | Description |
| --- | --- | --- |
| `entity` | | A sensor that holds the dates (see above). Either `entity` or `calendar` is needed. |
| `calendar` | | A calendar entity. |
| `match` | | A regular expression (case does not matter). Calendars: keeps the events whose title matches. Sensors: keeps the dates whose name matches. |
| `name` | the entity's name | Shown in the header and the tooltip. |
| `icon` | the entity's icon | Shown in the cell. |
| `color` | a built-in palette | Any CSS colour, including theme variables such as `var(--red-color)`. |
| `tint` | `32` | How strongly a collection day is tinted, in percent. |

### In a box

Inside a `custom:dash-stack` of [Dash Pop-up](https://github.com/Cataclysm/dash-popup) (1.2.0 or later) the box shows the
header, so the calendar and other cards can share one frame. With `title: false` the box keeps its own name and icon.

### Theme variables

| Variable | Default | Description |
| --- | --- | --- |
| `--waste-calendar-base` | the card background | The colour the day cells are mixed from. Set it to a solid colour when your theme's card background is translucent. |
| `--waste-calendar-light` | `--primary-text-color` | The colour mixed in to lighten the cells, and the hover light. |
| `--waste-calendar-later` | `.75` (light themes `.94`) | Brightness of the normal days of next month. |

## Development

```sh
npm install
npm test
```

The tests run the card in [jsdom](https://github.com/jsdom/jsdom) with a fake Home Assistant and a fixed date.

`tests/test-design.mjs` checks the design rules these cards share with the other Cataclysm cards: one type scale, colours from
the theme with a default, clickable things that light up under the pointer, nothing nudged into place by pixels.

## Licence

[MIT](LICENSE)
