# Theme

One theme, built on the six Comcast colours. All colour, type, shape and motion values live in
[`src/assets/css/theme.css`](../src/assets/css/theme.css). The component stylesheet
[`app.css`](../src/assets/css/app.css) uses only those variables; `tests/css.server.test.cjs` fails the
build if a colour value is written into it.

## Colours

| Token | Value | Used for |
| --- | --- | --- |
| `--brand-yellow` | `#FCB711` | Favourites (stars), slow status |
| `--brand-orange` | `#F37021` | Team & support |
| `--brand-red` | `#CC004C` | Production monitoring, down status |
| `--brand-purple` | `#6460AA` | Wiki & knowledge |
| `--brand-blue` | `#0089D0` | Applications |
| `--brand-green` | `#0DB14B` | Engineering, operational status |
| `--primary-fill` | `#0072AD` | Buttons. Comcast blue, deepened so white text passes WCAG AA |

Rules:

- **Solid colours only.** Brand colours are never blended into each other. The six appear together only
  as the brand stripe (`--brand-stripe`, six hard-edged bands): in the footer, under the sign-in button on hover,
  and twice round the sign-in card's rim, where the bands slowly circle the edge.
- **One colour per area.** Each area of the catalog owns one tone. Add `tone-blue`, `tone-red` and so on to an
  element; it sets `--tone` (the solid colour), `--tone-text` (readable text in that colour), `--on-tone`
  (icon colour on a solid tile) and `--tone-soft` (a tint for backgrounds).
- **Status is separate from areas.** `is-up`, `is-degraded`, `is-down` and `is-unknown` set `--status`,
  `--status-text` and `--status-soft`: green, yellow, red and grey.
- **Everything else is neutral.** Surfaces, borders and text use the neutral tokens (`--surface`, `--border`,
  `--text`, `--text-muted`…), which switch for dark mode.
- **The sign-in page is a blue sky, painted live.** Its `--login-*` tokens are tints of Comcast blue only: a
  light-blue gradient, a blue dot grid and two soft blue glows (deep navy in dark mode). Over it, `omw-paint-sky`
  paints ribbons in the six brand colours, which it reads from the `--brand-*` variables at run time; the script
  itself holds no colour (a test checks).
- **The sign-in card is glass in the stream.** It is see-through frosted glass (`--login-glass`, `--login-edge`)
  with no solid colour blocks of its own. The paint pours out of its edge when the page opens, flows round it like
  water round a stone, and rushes outwards when sign-in starts. The card leans toward the pointer with a soft
  glare (`--login-glare`; off with reduced motion or touch), and the Orion constellation draws itself in
  (`--login-line`), each star in its brand colour.

## Type, shape, depth

- Inter for text, Manrope for headings, JetBrains Mono for numbers and hosts.
- Sizes: `--text-xs` 12 · `--text-sm` 13 · `--text-md` 14.5 · `--text-lg` 17 · `--text-xl` 22 · `--text-2xl` 30.
- Corners: `--radius-sm` 8 · `--radius` 12 · `--radius-lg` 18 · `--radius-xl` 24 (cards and pop-ups).
- Shadows: `--shadow-1` resting cards, `--shadow-2` hover, `--shadow-3` pop-ups.

## Layout

- The home page fits on one laptop screen. Anything longer opens in a pop-up (a native `<dialog>` with the
  `omw-dialog` directive): the tools of an area, production details (a drawer from the right), updates,
  search (Ctrl+K) and the team-account sign-in.
- Keep text short: a title and at most one short line. Descriptions belong in the tools pop-up.

## Adding something

1. Need a colour that is not in the theme? Add a variable to `theme.css`, for light and dark, then use it.
2. A new area of the catalog picks one of the six tones in `src/portal-links.js`.
3. Run `npm run test:server`. The theme test lists any colour that slipped into `app.css`.
