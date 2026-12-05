# Orion Middleware portal (OMW Integration Hub)

The team's front door: **sign in once with Comcast SSO**, then launch every Orion Middleware application, find the wiki and
runbooks, and see **live production health**, all from one page.

> **In one sentence:** a sign-in page and a home page that brings together the team's tools (Quote Management / IndirectUI
> first), knowledge, on-call help and a production pulse that the portal's own server measures.

![Sign-in page](docs/screenshots/login-light.webp)
![Home page](docs/screenshots/home-light.webp)

<details>
<summary>More screenshots: dark theme, production pulse, launchpad, search palette, phone</summary>

![Sign-in, dark theme](docs/screenshots/login-dark.webp)
![Home, dark theme](docs/screenshots/home-dark.webp)
![Production pulse](docs/screenshots/home-pulse-light.webp)
![Launchpad](docs/screenshots/home-launchpad-light.webp)
![Search palette](docs/screenshots/palette.webp)
![Home on a phone](docs/screenshots/home-mobile.webp)

The service names in the production pulse screenshots are test services running on the developer's machine.
</details>

---

## What it does

| You want to… | The portal gives you… |
| --- | --- |
| Get in | **Continue with Comcast SSO** (Microsoft Entra ID). An optional team username and password works alongside it. |
| Open a tool fast | **Quick links** in the header panel, **your shortcuts** (star any tool to pin it), and **recently opened** tools. |
| Find anything | **Search palette**: press **Ctrl K** (⌘ K on a Mac) or **/** anywhere. It matches titles, tags, descriptions and initials ("pd" finds Production dashboards); arrow keys and Enter open it. |
| Browse everything | **Launchpad**: every tool by area (Applications, Production monitoring, Wiki & knowledge, Engineering, Team & support), with a filter box and area tabs. |
| Know if production is healthy | **Production pulse**: status, response time, availability and a sparkline for each service, checked by the portal's server. |
| Get help | **Need a hand?**: on-call schedule, team channel, runbooks and access requests. **Team updates** carries notices. |
| Work across time zones | Clocks for the team's locations, lit green during office hours. |
| Work comfortably | Light, dark or system theme; works on phones; keyboard and screen-reader friendly; respects reduced motion. |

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

Every card, quick link and search result comes from this one file. Each link has an `id`, a `category`, a `title`,
a one-line `description`, a [Bootstrap Icons](https://icons.getbootstrap.com) class, a `url` and search `tags`.

* **Most links start with an empty `url`**, because their addresses differ per team. Their cards say *Link coming soon*.
  Paste the real `https://` address and the card goes live. Only `https://` addresses open.
* `featured: true` shows a card large at the top of its area. `quickLinks` picks the buttons in the header panel.
* `announcements` are the **Team updates** (newest first).
* Pins and recent items are kept in each person's browser (`localStorage`), never on the server.

## Production pulse: `health-checks.json`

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
| `group` | Cards are grouped by it (default *Services*) |
| `environment` | Shown as a chip (default *Production*) |
| `url` | Health endpoint, `https://` (plain `http://` only with `OMW_HEALTH_ALLOW_HTTP=true`). It stays on the server: the browser sees only its host |
| `dashboardUrl` | Optional `https://` link shown on the card |

How a status is decided: HTTP 2xx/3xx is **Operational**; a JSON body with `"status": "DOWN"` (Spring Boot style) or any
other answer is **Down**; no answer within `OMW_HEALTH_TIMEOUT_MS` (5 s) is **Down**; a healthy answer slower than
`OMW_HEALTH_SLOW_MS` (1.5 s) is **Slow**. Availability is the share of the last 30 checks that were not down.

Checks run **only while someone is looking**: when a signed-in person asks and the last result is older than
`OMW_HEALTH_INTERVAL_SECONDS` (60). The page asks again every `healthRefreshSeconds` while it is open and visible,
and **Check now** forces a check at most every 10 seconds. With an empty list the panel explains how to set it up.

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

**Colours.** The theme is built on the six colours of the Comcast spectrum, used for accents, icons, status and the
gradient hairline at the top of every page. Text uses darker shades of each so it stays readable (WCAG AA).
These values are the widely published ones; check them against the brand portal and change them in one place,
the `:root` block of `src/assets/css/app.css`.

| Token | Hex | Used for |
| --- | --- | --- |
| `--omw-yellow` | `#FCB711` | Pins, highlights |
| `--omw-orange` | `#F37021` | Team & support |
| `--omw-red` | `#CC004C` | Production monitoring |
| `--omw-purple` | `#6460AA` | Wiki & knowledge |
| `--omw-blue` | `#0089D0` | Applications, primary actions (`#0072AD` for text) |
| `--omw-green` | `#0DB14B` | Engineering, healthy status |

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
health-checks.js        production pulse: validates health-checks.json, checks on demand, keeps 30 results
static-files.js         serves dist/ (from IndirectUI; portal routes)
health-checks.json      services to check (empty: fill in from health-checks.example.json)
server.properties       local settings (placeholders only in git)
manifest.yml            Cloud Foundry
src/
  index.html            shell: top bar, account and theme menus, search palette, toast
  config.js             public settings
  portal-links.js       the catalog of links, quick links and team updates
  theme.js, bootstrap.js
  assets/css/app.css    the design system: tokens, light/dark, every component
  assets/brand/         Comcast logo files go here
  app/app.js            routes, session handling, keyboard shortcuts
  app/services/         auth, portal catalog (search, pins, recents), health
  app/components/       login, home, shared (brand logo, Orion mark, palette, sparkline, menus, reveal, pointer glow)
tests/                  *.spec.js (browser) and *.server.test.cjs (server)
docs/screenshots/       images in this README
```
