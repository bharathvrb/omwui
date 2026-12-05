# Orion Middleware portal (OMW Integration Hub)

The team's front door: **sign in once with Comcast SSO**, then launch every Orion Middleware application, find the wiki and
runbooks, and see **live production health**, all from one page.

> **In one sentence:** a sign-in page and a home page that brings together the team's tools (Quote Management / IndirectUI
> first), knowledge, on-call help and production health that the portal's own server measures.

![Sign-in page](docs/screenshots/login-light.webp)
![Home page](docs/screenshots/home-light.webp)

[Watch the sign-in animation](docs/screenshots/sign-in-painting.mp4)

<details>
<summary>More screenshots: pop-ups, dark theme, phone</summary>

![Tools pop-up](docs/screenshots/popup-tools.webp)
![Production pop-up](docs/screenshots/popup-production.webp)
![Search](docs/screenshots/popup-search.webp)
![Home, dark theme](docs/screenshots/home-dark.webp)
![Sign-in, dark theme](docs/screenshots/login-dark.webp)
![Home on a phone](docs/screenshots/home-mobile.webp)

The service names in the production screenshots are test services running on the developer's machine.
</details>

---

## What it does

| You want to… | The portal gives you… |
| --- | --- |
| Get in | **Sign in with Comcast SSO** (Microsoft Entra ID). An optional team username and password works alongside it. The sign-in sky is painted live in the six Comcast colours: ribbons pour out of the glass card's edge and flow round it, the pointer paints through the spectrum, a click splashes all six, and the paint rushes outwards when sign-in starts. The card leans toward the pointer and the brand stripe circles its rim. With reduced motion it is a still painting. |
| Open a tool fast | **Favorites**: star any tool and it joins the row at the top. Until then it shows the suggested quick links. |
| Find anything | **Search**: press **Ctrl K** (⌘ K on a Mac) or **/** anywhere. It matches titles, tags, descriptions and initials ("pd" finds Production dashboards); arrow keys and Enter open it. |
| Browse everything | **Area tiles** (Applications, Production monitoring, Wiki & knowledge, Engineering, Team & support). A tile opens a pop-up with that area's tools, area tabs and a filter box. |
| Know if production is healthy | **Production card**: a ring of service status and the first five services. **Details** opens a side panel with response time, uptime and a sparkline for each service, checked by the portal's server. |
| Get help | **Help**: on-call schedule, team channel, runbooks and access requests. The **New** pill opens team updates. |
| Work across time zones | Clocks for the team's locations, lit green during office hours. |
| Work comfortably | The home page fits on one screen; longer content opens in pop-ups. Light, dark or system theme; works on phones; keyboard and screen-reader friendly; respects reduced motion. |

## How it fits together

```mermaid
flowchart LR
    U([Team member]) -->|HTTPS| B[Browser<br/>AngularJS single-page app]
    B -->|"/auth/*, /api/health + session cookie"| S[Node server :8081<br/>sign-in, health checks, static files]
    S -->|"authorization code flow"| E[(Microsoft Entra ID<br/>Comcast SSO)]
    S -->|"GET health URL<br/>(on demand, cached)"| H[(Team services<br/>health endpoints)]
    B -.->|"links open in a new tab"| T[(Team tools:<br/>Quote Management, wiki,<br/>dashboards, pipelines…)]
```

* **Browser:** the screens. It only talks to its own server; tool links open in a new tab.
* **Node server** (`server.js`): signs people in, checks the health of the services you list, and serves the app. No backend credential ever reaches the browser.
* It is built the same way as the **Quote Management UI** ([IndirectUI](https://github.com/bharathvrb/indirectui)): the same stack, the same sign-in code (`local-auth.js`, `sso-auth.js`), the same `server.properties` and Cloud Foundry conventions, so one person can look after both.

## Run it

Node.js 20 or newer.

```bash
npm ci
```

```bash
npm start
```

`npm start` builds into `dist/` and serves http://127.0.0.1:8081/. Fill in `server.properties` first (see below) so there is a way to sign in: either the Entra ID app registration or a team username and password.

| Command | What it does |
| --- | --- |
| `npm start` | Build, load `server.properties`, serve on http://127.0.0.1:8081/ |
| `npm run dev` | Rebuild on every change under `src/` (run alongside `npm start`, then refresh) |
| `npm test` | Browser specs (Karma + Jasmine, headless Chrome). Set `CHROME_BIN` if Chrome is not found; in a container running as root add `KARMA_BROWSER=ChromeHeadlessNoSandbox` |
| `npm run test:server` | Server specs: health checks, sign-in, routing, settings (Node's test runner, no network) |

## Change the links: `src/portal-links.js`

Every tool, favorite suggestion and search result comes from this one file. Each link has an `id`, a `category`, a `title`,
a one-line `description`, a [Bootstrap Icons](https://icons.getbootstrap.com) class, a `url` and search `tags`.

* **Most links start with an empty `url`**, because their addresses differ per team. They carry a *Soon* badge.
  Paste the real `https://` address and the tool goes live. Only `https://` addresses open.
* `featured: true` lists a tool first in its area. `quickLinks` are the suggested favorites shown until someone stars a tool.
* `announcements` are the **team updates** behind the *New* pill (newest first).
* Favorites and recent items are kept in each person's browser (`localStorage`), never on the server.

## Production health: `health-checks.json`

The server checks each listed service's health URL and the home page shows the result. Start from
`health-checks.example.json`:

```json
[
    {
        "id": "quotedata",
        "name": "QuoteData API",
        "group": "Core services",
        "environment": "Production",
        "url": "https://<quotedata-host>/actuator/health",
        "dashboardUrl": "https://<dashboard-for-quotedata>"
    }
]
```

| Field | Meaning |
| --- | --- |
| `id` | Unique, lower case letters, digits and `-` |
| `name` | Shown on the card (up to 60 characters) |
| `group` | Services are grouped by it in the details panel (default *Services*) |
| `environment` | Shown when you hover the host (default *Production*) |
| `url` | Health endpoint, `https://` (plain `http://` only with `OMW_HEALTH_ALLOW_HTTP=true`). It stays on the server: the browser sees only its host |
| `dashboardUrl` | Optional `https://` link shown on the card |

How a status is decided: HTTP 2xx/3xx is **Operational**; a JSON body with `"status": "DOWN"` (Spring Boot style) or any
other answer is **Down**; no answer within `OMW_HEALTH_TIMEOUT_MS` (5 s) is **Down**; a healthy answer slower than
`OMW_HEALTH_SLOW_MS` (1.5 s) is **Slow**. Availability is the share of the last 30 checks that were not down.

Checks run **only while someone is looking**: when a signed-in person asks and the last result is older than
`OMW_HEALTH_INTERVAL_SECONDS` (60). The page asks again every `healthRefreshSeconds` while it is open and visible,
and **Check now** forces a check at most every 10 seconds. With an empty list the card says *Not connected* and its pop-up explains how to set it up.

## Settings

### Server: `server.properties`

`npm start` loads each `KEY=VALUE` line as an environment variable; real environment variables win, and
`OMW_PROPERTIES_FILE` can point elsewhere. Values written as `<...>` are ignored. After filling in real values run
`git update-index --skip-worktree server.properties` so the secrets are never committed.

| Key | Meaning |
| --- | --- |
| `AZURE_CLIENT_ID`, `AZURE_TENANT_ID` | Entra ID app registration for SSO (public identifiers) |
| `AZURE_CLIENT_SECRET` | Its client secret. Never commit it; on Cloud Foundry use `cf set-env`. Without it SSO is off and the sign-in page says so |
| `AZURE_REDIRECT_URI` | Optional override of the redirect URI (bare origin, e.g. `https://omw.example.com/`) |
| `LOCAL_LOGIN_USERNAME`, `LOCAL_LOGIN_PASSWORD` | Optional team account (set both, or neither). Five wrong attempts per address in five minutes are blocked for a while |
| `OMW_HOST`, `OMW_PORT` | Listening address, default `127.0.0.1:8081` |
| `OMW_PUBLIC_ORIGIN` | The address people open, e.g. `https://omw.example.com`. Needed for browsers on other machines; makes cookies `Secure`. Taken from the route automatically on Cloud Foundry |
| `OMW_TRUST_PROXY` | `true` behind the Cloud Foundry router, so failed sign-ins are counted per real client |
| `OMW_HEALTH_CHECKS_FILE` | Path of the health list, default `health-checks.json` next to `server.js` |
| `OMW_HEALTH_INTERVAL_SECONDS`, `OMW_HEALTH_TIMEOUT_MS`, `OMW_HEALTH_SLOW_MS`, `OMW_HEALTH_ALLOW_HTTP` | Health check tuning (see above) |
| `OMW_CSP` | Override the Content-Security-Policy (`off` removes it; not recommended) |

### Browser: `src/config.js`

Public settings only; this file is sent to every browser.

| Setting | Meaning |
| --- | --- |
| `team.name`, `team.tagline` | Shown in the header, sign-in page and footer |
| `brand.logoUrl`, `brand.logoOnDarkUrl` | Comcast logo files for light and dark backgrounds (see *Brand*) |
| `supportUrl` | Optional `https://` help link in the account menu and on the sign-in page |
| `clocks` | Time zones in the header panel (`label`, IANA `zone`) |
| `healthRefreshSeconds` | How often an open home page asks for production health (default 60) |

## Brand

**Logo.** Put the official Comcast logo files from the Comcast brand portal in `src/assets/brand/`
(`comcast-logo.svg` for light backgrounds, `comcast-logo-white.svg` for dark ones). The logo is not redrawn in this
repository: until the files are there, a plain **COMCAST** wordmark stands in, and the browser console shows a 404
for each missing file. That is expected and goes away once the files are added.

**Colours: one theme.** Every colour is a variable in one file, `src/assets/css/theme.css`, built on the six colours
of the Comcast spectrum. They are used as solid colours, one per area, and together only as the six-band brand stripe.
The component styles (`app.css`) may not contain a single colour value: a test enforces it. The values are the
widely published ones; check them against the brand portal and change them in `theme.css`. The rules are in
[docs/THEME.md](docs/THEME.md).

| Token | Hex | Used for |
| --- | --- | --- |
| `--brand-yellow` | `#FCB711` | Favorites, slow status |
| `--brand-orange` | `#F37021` | Team & support |
| `--brand-red` | `#CC004C` | Production monitoring, down status |
| `--brand-purple` | `#6460AA` | Wiki & knowledge |
| `--brand-blue` | `#0089D0` | Applications (buttons use `#0072AD` so white text passes WCAG AA) |
| `--brand-green` | `#0DB14B` | Engineering, operational status |

**Team mark.** The Orion Middleware mark is the Orion constellation with its brightest stars in the spectrum colours
(`omwOrionMark` in `src/app/components/shared/brand.components.js`, and `src/assets/favicon.svg`).

**Type.** Manrope for headings, Inter for text, JetBrains Mono for numbers, all self-hosted (same as Quote Management).

## Sign-in

* **SSO:** a server-side confidential-client authorization-code flow against Microsoft Entra ID. `GET /auth/sso/login`
  sends the browser to Microsoft; the server exchanges the code itself (the client secret never reaches the browser)
  and starts an HttpOnly, SameSite=Strict session cookie for one hour. Register the portal's address, the bare origin
  with a trailing slash (e.g. `http://127.0.0.1:8081/` locally, `https://<route>/` on Cloud Foundry), as a **Web**
  redirect URI on the app registration.
* **Team account:** `POST /auth/local/login` with the username and password from the server settings, giving the
  same kind of cookie.
* Opening `/home` without a session goes to sign-in and comes back afterwards. When a session ends, the next request
  returns the person to sign-in with a note saying why.
* Sessions live in the server's memory, so run **one instance** (as with Quote Management).

## Deploy to Cloud Foundry

```bash
cf push --no-start
```

```bash
cf set-env omw-portal AZURE_CLIENT_SECRET '<client secret from the Entra app registration>'
```

```bash
cf start omw-portal
```

`manifest.yml` holds the public settings (fill in `AZURE_CLIENT_ID` and `AZURE_TENANT_ID`), `.cfignore` keeps
`server.properties` and `node_modules` out of the upload, and the platform checks `/health`. Put the real
`health-checks.json` in the app folder before `cf push`. After the first push register `https://<route>/` as a redirect
URI (see *Sign-in*).

## Repository layout

```
server.js               HTTP server: security headers, /health, stages below, static files
local-auth.js           team account sign-in (from IndirectUI)
sso-auth.js             Entra ID sign-in (from IndirectUI; return URLs point at portal pages)
health-checks.js        production health: validates health-checks.json, checks on demand, keeps 30 results
static-files.js         serves dist/ (from IndirectUI; portal routes)
health-checks.json      services to check (empty: fill in from health-checks.example.json)
server.properties       local settings (placeholders only in git)
manifest.yml            Cloud Foundry
src/
  index.html            shell: top bar, account and theme menu, search, toast
  config.js             public settings
  portal-links.js       the catalog of links, quick links and team updates
  theme.js, bootstrap.js
  assets/css/theme.css  the theme: every colour, font, radius, shadow (light and dark)
  assets/css/app.css    components, using theme variables only
  assets/brand/         Comcast logo files go here
  app/app.js            routes, session handling, keyboard shortcuts
  app/services/         auth, portal catalog (search, pins, recents), health
  app/components/       login (with the painted sky), home, shared (brand logo, Orion mark, search, sparkline, menu, pop-ups, pointer glow, card tilt)
tests/                  *.spec.js (browser) and *.server.test.cjs (server)
docs/THEME.md           the theme rules
docs/screenshots/       images in this README
```
