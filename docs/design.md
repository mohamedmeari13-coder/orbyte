# Orbyte storefront: design plan

**Subject.** An independent electronics retailer in Israel with three branches (Nazareth, Haifa,
Tel Aviv in the demo), a repair lab and a PC assembly bench. Its promise: *technology, tested and
explained*.
**Audience.** Shoppers who read Arabic, Hebrew or English: a parent choosing a phone, a student
choosing a laptop, a gamer choosing every part of a PC.
**The page's main job.** Help people pick the right device with honest figures. They then buy
online, or reserve it and collect it at a branch.

## Concept: the bench

The store shows products the way its own test bench sees them:

- **Devices are drawn to scale.** Each device is a precise front elevation in its colour, with
  dimension lines. The drawing uses the product's measured height and width. Until real
  photographs are uploaded, this replaces fake product photos.
- **Figures are set like instrument readouts.** They use condensed, tabular numerals.
- **Category colours come from a 24-patch colour-calibration chart**, the chart used to test
  cameras and screens. The colours are muted and specific, never neon.

## Colour

| Token | Light (default) | Dark | Use |
|---|---|---|---|
| sweep | `#E4E6E3` | `#1E2328` | page ground. Light: the grey paper sweep of a product studio. Dark: anodised slate. |
| plate | `#F7F7F4` | `#272D33` | panels and product plates |
| graphite | `#24282C` | `#E6E8E4` | text, device outlines |
| rule | `#B9BDB8` | `#48505A` | dimension lines, table rules, borders |
| probe | `#E9B714` | `#F2C230` | the single accent, a test-instrument yellow. Used for the main action, focus, and measurement markers. Never body text on light. |
| signal / fault | `#2F7D4A` / `#B43C3C` | `#5FBF7F` / `#E06C6C` | in stock / errors and incompatibility (only for meaning) |

Category patches (calibration chart):

| Category | Colour | Hex |
|---|---|---|
| phones | purplish blue | `#505BA6` |
| tablets | blue sky | `#627A9D` |
| watches | moderate red | `#C15A63` |
| laptops | neutral 5 | `#7A7A79` |
| gaming PCs | purple | `#5E3C6C` |
| consoles | blue | `#383D96` |
| GPUs | green | `#469449` |
| CPUs | orange yellow | `#E0A32E` |
| headphones | dark skin | `#735244` |
| screens | cyan | `#0885A1` |
| charging | yellow | `#E7C71F` |

The full mapping is in `packages/shared/src/categories.ts`.

## Type

One family per script, all neo-grotesque or engineering in feel, so the three languages sit together:

- **Latin:** Archivo, variable in width and weight.
  - Headlines: wide (`wdth` 118), weight 720.
  - Body text: normal width, weight 400.
  - Readouts (specifications, prices): condensed (`wdth` 75), weight 600, tabular.
- **Arabic:** Noto Kufi Arabic for headlines. Noto Sans Arabic for body text and readouts, with its
  width axis.
- **Hebrew:** Noto Sans Hebrew for headlines, body text and readouts, with its width axis.

Scale (classical): 13 · 14 · 16 · 18 · 21 · 24 · 36 · 48 · 72 px. Body text is 16 px with
1.55 line height (Arabic: 1.7). Lines stay under 72 characters.

## Layout

- The content is at most 1320 px wide on a 12-column grid.
- Everything aligns to the start edge, so it mirrors correctly in Arabic and Hebrew. Nothing is
  centred except the empty states.
- **Hero, the measurement stage.**
  - The start side has the headline and two actions.
  - The end side has the featured device, drawn to scale between dimension lines, with three
    measured readouts under it.
  - Three specimen tabs switch the stage between the hero slides.
  - The page's one orchestrated motion happens here: the dimension lines draw in once on load.
    It is skipped when the visitor asks for reduced motion.

  ```
  ┌────────────────────────────────────────────────────────────┐
  │ Technology, tested            ├────── 77.6 mm ──────┤      │
  │ and explained.                ┌─────────────────────┐ ┬    │
  │ subtitle                      │   device elevation  │ 163  │
  │ [Explore the Nova X Pro]      │                     │ mm   │
  │ [Build a PC]                  └─────────────────────┘ ┴    │
  │                               5000 mAh  2600 nits  221 g   │
  │ ▸ Nova X Pro  ▸ Forge G7  ▸ Halo Max   (specimen tabs)     │
  └────────────────────────────────────────────────────────────┘
  ```

- **Categories: the calibration chart.** Square patches with no radius: 5 columns on desktop,
  2 on a phone. Each patch has the category's colour, its name and number of products, and a small
  line drawing of the device.
- **Product plate.** The device drawing on a plate (radius 18, like a device corner). Under it
  come the name, two readouts, the price, and the branches that have it today. No shadows.
- **Radius by hierarchy:**
  - plates: 18
  - inputs and buttons: 10
  - chips: 6
  - calibration patches: 0

## Principles

1. Show measurements, not adjectives. Wherever a figure exists, set it as a readout.
2. Draw devices, never fake them. Real photographs replace the drawings once staff upload them.
3. Use one accent, probe yellow, only for the main action and measurement markers.
4. Show branch stock: cards and product pages say which branches have the item today.
5. Use motion only in answer to the shopper, plus the one hero moment.

## What changed after reviewing the plan

- The API's stored default theme was dark slate, a periwinkle accent and a lime second accent,
  set in Unbounded and IBM Plex. That is the generic "neon on near-black" look. It was replaced:
  the default follows the visitor's system setting, on the grey sweep, with the probe accent and
  Archivo.
- The first idea was monospace readouts. They became condensed Archivo numerals, which belong to
  the same family as the rest of the page.
- Category accents moved from neon hues to calibration-chart patches, which carry meaning.
