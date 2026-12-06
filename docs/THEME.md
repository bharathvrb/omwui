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
  as the brand stripe (`--brand-stripe`, six hard-edged bands) at the top of every page, in the sign-in
  footer, and as the bands of the sign-in page.
- **One colour per area.** Each area of the catalog owns one tone. Add `tone-blue`, `tone-red` and so on to an
  element; it sets `--tone` (the solid colour), `--tone-text` (readable text in that colour), `--on-tone`
  (icon colour on a solid tile) and `--tone-soft` (a tint for backgrounds). `tone-ink` is for outside brands that are
  black and white, such as GitHub: it follows the text colour, so it flips with the theme.
- **Status is separate from areas.** `is-up`, `is-degraded`, `is-down` and `is-unknown` set `--status`,
  `--status-text` and `--status-soft`: green, yellow, red and grey. `is-running` (a build in progress) uses the
  primary blue.
- **Everything else is neutral.** Surfaces, borders and text use the neutral tokens (`--surface`, `--border`,
  `--text`, `--text-muted`…), which switch for dark mode.
- **The sign-in page is split in two.** One side holds the six brand colours as solid, full-width horizontal bands, in
  the order of the brand stripe (a test checks), and nothing else. When the page opens they pour in from the left as
  one smooth body of liquid: a soft wavy front, leaning so the top colour leads, and lines between the colours that
  sway as they flow (most near the front), then calm down like settling water into straight, hard-edged bands. While
  sign-in is under way the colours draw back a little and ripple gently. With reduced motion the bands are simply there.
- **How the motion is made.** The bands are drawn as SVG, one frame at a time (`bands.directive.js`). The motion is
  worked out from the clock, so it runs at the same speed at any frame rate and a slow frame never makes it jump; the
  pour eases in slowly and out gently (a cubic-bezier curve), and the swaying dies away exponentially, like a damped
  spring. Only the bands are redrawn, and the drawing stops once they are still.
- **The other side is white** (`--login-bg`: `--surface` in light mode, the page background `--bg` in dark mode) and
  holds the sign-in box: the same surface, border, corner radius, type and buttons as the home page's cards, with a
  soft shadow (`--login-shadow`). On phones the colours sit on top and the box below.

## Type, shape, depth

- Inter for text, Manrope for headings, JetBrains Mono for numbers and hosts.
- Sizes: `--text-xs` 12 · `--text-sm` 13 · `--text-md` 14.5 · `--text-lg` 17 · `--text-xl` 22 · `--text-2xl` 30.
- Corners: `--radius-sm` 8 · `--radius` 12 · `--radius-lg` 18 · `--radius-xl` 24 (cards and pop-ups).
- Shadows: `--shadow-1` resting cards, `--shadow-2` hover, `--shadow-3` pop-ups.
- Cards lift by 2–3 px on hover; a thin bar in the card's tone grows along the top.

## Layout

- **Pages, not pop-ups.** Home is the overview and fits on one laptop screen. Tools, Production and GitHub are
  pages of their own (`.omw-page`: a heading with one short line, actions on the right, then the content).
  Each view has its own address, so filters survive a reload and the back button works.
- **Pop-ups only where they help** (a native `<dialog>` with the `omw-dialog` directive): search (Ctrl+K), one
  production service (a side panel from the right, a sheet from the bottom on phones), team updates and the
  team-account sign-in. The account menu is a small drop-down.
- **Navigation:** the pages sit in the top bar, the current one underlined in the primary blue. On phones
  (760 px and narrower) they move to a tab bar at the bottom. A page with a problem carries a status dot.
- **Counts that filter:** a row of `.omw-stat` tiles; a tile with `is-active` is the filter in use. Click it again
  to show everything.
- Keep text short: a title and at most one short line. Descriptions belong on the tool cards.

## Adding something

1. Need a colour that is not in the theme? Add a variable to `theme.css`, for light and dark, then use it.
2. A new area of the catalog picks one of the six tones in `src/portal-links.js`.
3. Run `npm run test:server`. The theme test lists any colour that slipped into `app.css`.
