# Colour Palette

The web app uses a light and a dark theme built from the "Tranquil Academic Study Sanctuary" palette. Values live in `web/app/assets/css/main.css`: the light ones under `/* ---- Colour */`, the dark ones under `/* ---- Dark theme */`. Those blocks are the single source of truth, so read the exact steps there.

| Source | Role |
|---|---|
| `#1F2A44` navy | ink: headings, body text, feature blocks |
| `#6C757D` grey | muted text |
| `#F3F4F6` light grey | page ground under white cards |
| `#4B8BBE` blue | accent fills: focus ring, progress, borders of the current item |
| `#A3C6E8` pale blue | soft tints: the student's bubble, selected chips |

## Choosing a class

Every colour class comes from these palettes:

- **`paper`**: card and panel surfaces (white).
- **`ink-50`…`ink-950`**: neutrals. 50–100 sit below paper (page ground, tracks, wells). 200–300 are borders. 400 is dimmed meta text, 500 is muted text, and 700–900 are body and heading text.
- **`brand-50`…`brand-950`**: the blues. 50–200 are tints and tinted borders, 500 is the palette blue, and 600+ is blue text and links.
- **Role tokens** name a surface with a fixed job. Pair each background with its `on-` text:
  - `bg-accent text-on-accent hover:bg-accent-hover`: every filled button.
  - `bg-self text-on-self`: the student's own chat bubble.
  - `bg-code text-on-code` (code cited in a sentence) and `bg-code-block text-on-code` (a code block), both with `border-code-line`.
  - `bg-feature text-on-feature`, with `text-feature-muted`, `text-feature-accent` and `border-feature-line`: navy highlight blocks.
  - `roadmap-line`: connector strokes and locked-node borders on the roadmap canvas.
- **Status colours** stay Tailwind's: `emerald` (mastered, success), `amber` (the Co-learner, warnings), `rose`/`red` (errors), `sky` and `purple` (code highlighting, decoration).
- **Nuxt UI semantics** (`bg-default`, `text-muted`, `border-default`, `text-highlighted`, …) are pinned to the same ink steps, so they mix freely with the classes above.

Write new UI with these names. `slate-*`, `indigo-*`, `white`, `black` and raw hex values were all migrated away. Reintroducing them splits the palette.

## Contrast

Text must reach WCAG AA, 4.5:1. The palette blue `#4B8BBE` is only 3.7:1 with white text, so filled buttons use `accent` (`#36719F`, 5.2:1). Keep `#4B8BBE` for fills, rings and borders. `ink-400` is about 2.6:1 on white, so reserve it for non-essential meta text such as timestamps and counters.

## Dark mode

The app follows the system until the reader presses `ColorModeToggle`, which every page header carries (the staff phone menus and the workspace course menu on a phone); Nuxt's color mode remembers the choice under `colearner-theme`.

`.dark` in `main.css` gives the same token names new values, so write classes once and don't add `dark:` variants for colours the tokens already cover.

- Every scale is reversed (`ink`, `brand`, `emerald`, `amber`, `rose`, `sky`, `purple`): 50 is the darkest step. A pair such as `bg-rose-50 text-rose-700`, or `bg-emerald-600 text-paper`, stays readable in both.
- `accent`, `feature` and their `on-` text do not change, because white text sits on them.
- `white` does not change. Use it only for something drawn for paper (the logos, material images, PDF pages).

| Token | Light | Dark |
|---|---|---|
| `paper` (cards) | `#ffffff` | `#1b2335` |
| `ink-50` | `#f7f8fa` | `#161d2c` |
| `ink-100` (ground) | `#f3f4f6` | `#101624` |
| `ink-200` (borders) | `#dce3ea` | `#2d374d` |
| `ink-300` | `#cdd5de` | `#414d66` |
| `ink-400` | `#98a1ab` | `#808ca1` |
| `ink-500` (muted) | `#6c757d` | `#9da8ba` |
| `ink-700` (body) | `#3b4559` | `#cbd3e0` |
| `ink-900` (headings) | `#1f2a44` | `#edf1f7` |
| `brand-50` | `#eef5fb` | `#182a41` |
| `brand-600` (links) | `#36719f` | `#82b4de` |
| `brand-700` | `#2c5d84` | `#9dc6ea` |
| `self` / `on-self` | `#cce0f2` / `#1f2a44` | `#24476c` / `#f1f5fa` |
| `code` / `on-code` | `#dbe6f1` / `#141b2d` | `#2f4263` / `#f1f5fa` |
| `code-block` / `code-line` | `#eef2f7` / `#b9c9dc` | `#0b101b` / `#465777` |

`web/tests/app/dark-mode.test.ts` holds the main text and surface pairs to 4.5:1 in both themes.
