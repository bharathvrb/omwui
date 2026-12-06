# Orion Middleware portal (OMW Integration Hub)

The team's front door: **sign in once with Comcast SSO**, then launch every Orion Middleware application, find the wiki and
runbooks, see **live production health** (services, MongoDB and Redis) and the team's **GitHub** pull requests and builds.

> **In one sentence:** a sign-in page, a one-screen **Home** overview, and a page each for **Tools**, **Production** and
> **GitHub**, all read by the portal's own server.

![Sign-in page](docs/screenshots/login-light.webp)
![Home page](docs/screenshots/home-light.webp)
![Production page](docs/screenshots/production.webp)
![GitHub page](docs/screenshots/github.webp)

[Watch the sign-in animation](docs/screenshots/sign-in.mp4) · [Watch the full tour](docs/screenshots/ui-tour.mp4) (sign-in, Home, Tools, Production, GitHub, search, dark mode, phone)

<details>
<summary>More screenshots: Tools, service details, search, dark theme, phone</summary>

![Tools page: one area](docs/screenshots/tools.webp)
![Production: one service in the side panel](docs/screenshots/production-detail.webp)
![Search](docs/screenshots/search.webp)
![Home, dark theme](docs/screenshots/home-dark.webp)
![GitHub, dark theme](docs/screenshots/github-dark.webp)
![Sign-in, dark theme](docs/screenshots/login-dark.webp)
![Phone: Home, Tools, Production and GitHub with the tab bar](docs/screenshots/pages-mobile.webp)

The services, databases and repositories in these screenshots are test stand-ins running on the developer's machine.
</details>

---

## What it does

| You want to… | The portal gives you… |
| --- | --- |
| Get in | **Sign in with Comcast SSO** (Microsoft Entra ID). An optional team username and password works alongside it. The sign-in page is split in two, like the Quote Management UI: one side is the six Comcast colours, one solid full-width band each, which pour in from the left as one smooth body of liquid (a soft wavy front, the lines between the colours swaying as they flow) and settle into straight bands. The other side is white with the sign-in box. While sign-in is under way the colours draw back a little and ripple gently. On phones the colours sit on top. With reduced motion the colours are simply there. |
| See the day at a glance | **Home**: favorites, the areas of the catalog, production and GitHub at a glance, help and clocks, on one screen. Each card leads to its page. |
| Open a tool fast | **Favorites**: star any tool and it joins the row at the top of Home. Until then it shows the suggested quick links. |
| Find anything | **Search**: press **Ctrl K** (⌘ K on a Mac) or **/** anywhere. It finds tools, wiki pages and dashboards (titles, tags, descriptions, initials: "pd" finds Production dashboards) and the portal's pages; arrow keys and Enter open it. |
| Browse everything | **Tools** page: every area down the side (a row of chips on phones), the area's tools as cards with the main ones drawn large, a filter, favorites and recently opened. `#!/tools/monitoring?q=logs` opens exactly that view. |
| Know if production is healthy | **Production** page: a status ring and one tile per status (click one to show only those), services and data stores in their groups with response time, availability and a sparkline. Click a service for a side panel with its recent checks, every measurement (MongoDB role and replica set, Redis memory and hit rate…), version and dashboard. The **Production** tab carries a red or yellow dot when something needs a look. |
| Follow the code | **GitHub** page: open pull requests (all, need review, drafts, filter by any word), each repository's latest build, open pull requests and last push, and a bar of how the builds stand. Click a repository to see only its pull requests. |
| Get help | **Help** on Home: on-call schedule, team channel, runbooks and access requests. The **New** pill opens team updates. |
| Work across time zones | Clocks for the team's locations, lit green during office hours. |
| Work comfortably | Pages in the top bar (a tab bar at the bottom on phones); every view has its own address, so it can be shared and the back button works. Pop-ups only where they help: search, one service's details, team updates, the account menu. Light, dark or system theme; keyboard and screen-reader friendly; respects reduced motion. |

## How it fits together

```mermaid
flowchart LR
    U([Team member]) -->|HTTPS| B[Browser<br/>AngularJS single-page app]
    B -->|"/auth/*, /api/health, /api/github<br/>+ session cookie"| S[Node server :8081<br/>sign-in, health, GitHub, static files]
    S -->|"authorization code flow"| E[(Microsoft Entra ID<br/>Comcast SSO)]
    S -->|"GET health URL<br/>(on demand, cached)"| H[(Team services<br/>health endpoints)]
    S -->|"ping, hello / PING, INFO<br/>read-only monitoring user"| D[(MongoDB, Redis)]
    S -->|"REST API, read-only token<br/>ETags, cached 5 min"| G[(GitHub)]
    B -.->|"links open in a new tab"| T[(Team tools:<br/>Quote Management, wiki,<br/>dashboards, pipelines…)]
```

* **Browser:** the screens. It only talks to its own server; tool links open in a new tab.
* **Node server** (`server.js`): signs people in, checks the services and data stores you list, reads GitHub, and serves the app. No token, password or connection string ever reaches the browser (see *Integrations*).
* It is built the same way as the **Quote Management UI** ([IndirectUI](https://github.com/bharathvrb/indirectui)): the same stack, the same sign-in code (`local-auth.js`, `sso-auth.js`), the same `server.properties` and Cloud Foundry conventions, so one person can look after both.

## Run it

Node.js 20.19 or newer.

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
| `npm run test:server` | Server specs: health checks, MongoDB and Redis checks, GitHub, sign-in, routing, settings (Node's test runner, no network) |

## Change the links: `src/portal-links.js`

Every tool, favorite suggestion and search result comes from this one file. Each link has an `id`, a `category`, a `title`,
a one-line `description`, a [Bootstrap Icons](https://icons.getbootstrap.com) class, a `url` and search `tags`.

* **Most links start with an empty `url`**, because their addresses differ per team. They carry a *Soon* badge.
  Paste the real `https://` address and the tool goes live. Only `https://` addresses open.
* `featured: true` lists a tool first in its area. `quickLinks` are the suggested favorites shown until someone stars a tool.
* `announcements` are the **team updates** behind the *New* pill (newest first).
* Favorites and recent items are kept in each person's browser (`localStorage`), never on the server.

## Production health: `health-checks.json`

The server checks each listed service's health URL, MongoDB and Redis, and the home page shows the result. Start from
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
| `type` | `http` (the default), `mongodb` or `redis` (see *Integrations*) |
| `connection` | For `mongodb` and `redis`: the **name** of the environment variable that holds the connection string, e.g. `ORION_MONGODB_URI`. The string itself never goes in the file |

How a status is decided: HTTP 2xx/3xx is **Operational**; a JSON body with `"status": "DOWN"` (Spring Boot style) or any
other answer is **Down**; no answer within `OMW_HEALTH_TIMEOUT_MS` (5 s) is **Down**; a healthy answer slower than
`OMW_HEALTH_SLOW_MS` (1.5 s) is **Slow**. Availability is the share of the last 30 checks that were not down.

Checks run **only while someone is looking**: when a signed-in person asks and the last result is older than
`OMW_HEALTH_INTERVAL_SECONDS` (60). The page asks again every `healthRefreshSeconds` while it is open and visible,
and **Check now** forces a check at most every 10 seconds. With an empty list Home says *Not connected* and the Production page explains how to set it up.

## Integrations: GitHub, MongoDB, Redis

### Do we need a backend, or can the page connect directly?

**Use a backend. The portal already has one:** its own Node server (`server.js`) is the *backend for the frontend*.
The browser asks only that server (`/api/health`, `/api/github`); the server talks to GitHub, MongoDB and Redis and sends
back a small, read-only summary. No new service is needed.

Connecting straight from the browser does not work, and would not be safe if it did:

| Reason | Detail |
| --- | --- |
| Browsers cannot speak the protocols | MongoDB and Redis use their own TCP protocols. A web page can only make HTTP(S) and WebSocket requests, so there is no way to open those connections from the page. |
| Credentials would leak | Whatever the page uses is readable by everyone who opens it (dev tools, the JavaScript bundle). A GitHub token or a database password in the browser is a published password. |
| The data stores are private | Production databases sit on private networks or behind IP access lists that allow known servers, not every laptop. |
| Control lives on the server | One monitoring user with the least rights, timeouts, caching, rate limits and an audit trail: one place to manage, instead of every browser hitting production. |

GitHub does have an HTTPS API, but the same rules apply: its token stays on the server, which also caches the answers
(five minutes, refreshed with ETags) so twenty people looking at the portal cost GitHub the same as one.

**When would a separate backend service make sense?** When the portal needs to *change* things (write to a database,
retry a quote, merge a pull request), run heavy queries, or share the data with other applications. Then build a proper
API service (for example a Spring Boot service like the team's others) with its own authorisation, and let this server
call it the same way it calls GitHub today. Summaries and health need nothing more than what is here.

### What the browser sees

Status, response time, availability, a few facts (role, replica set, connections, memory, hit rate, build state,
pull request titles) and links to open in GitHub. Never a token, password, connection string or driver error. Both
routes need a signed-in person and answer `GET` only.

### GitHub

1. **Give the portal its own read-only identity.**
   * *Preferred:* a **GitHub App** owned by the organisation, installed on the team's repositories, with the repository
     permissions **Metadata**, **Pull requests** and **Actions** set to *Read-only*. Not tied to a person, its tokens
     last one hour, and its rate limit is its own. Set `GITHUB_APP_ID`, `GITHUB_APP_INSTALLATION_ID` and
     `GITHUB_APP_PRIVATE_KEY` (the PEM file's text; `\n` for line breaks works).
   * *Simpler:* a **fine-grained personal access token** limited to those repositories and the same three read-only
     permissions, as `GITHUB_TOKEN`. Give it an expiry and an owner who renews it.
2. **Choose the repositories:** `GITHUB_REPOS=orion-mw/quote-data-api,orion-mw/indirect-ui` (up to 20), or
   `GITHUB_ORG=orion-mw` for the organisation's 12 most recently pushed repositories.
3. **GitHub Enterprise Server:** `GITHUB_API_URL=https://<host>/api/v3`. The page is then called *GitHub Enterprise*.

```bash
cf set-env omw-portal GITHUB_ORG 'orion-mw'
```

```bash
cf set-env omw-portal GITHUB_TOKEN '<fine-grained read-only token>'
```

The card refreshes every `OMW_GITHUB_REFRESH_SECONDS` (300) while someone is looking; **Refresh** forces it at most
every 30 seconds. If GitHub's rate limit is reached the last summary stays on screen and the server waits for the reset.
A repository the token cannot see shows *Not found, or the token cannot see it* instead of breaking the rest.

### MongoDB

1. **Create a monitoring user** that can only run the checks. In `mongosh`, on the `admin` database:

   ```js
   db.createUser({ user: "omw-portal", pwd: passwordPrompt(), roles: [{ role: "clusterMonitor", db: "admin" }] })
   ```

   `clusterMonitor` is read-only and lets the portal show connections and uptime. Any user that can sign in is
   enough for the status alone (`ping`, `hello`, `buildInfo`). On Atlas, use a database user with the
   *clusterMonitor* built-in role, and add the app's outbound addresses to the project's IP access list.
2. **Put the connection string in an environment variable** and name it in `health-checks.json`
   (`"type": "mongodb", "connection": "ORION_MONGODB_URI"`). Use TLS: `mongodb+srv://…` or `?tls=true`.

```bash
cf set-env omw-portal ORION_MONGODB_URI 'mongodb+srv://omw-portal:<password>@<cluster-host>/admin'
```

Each check opens one connection (pool size 1), runs `ping`, `hello`, `buildInfo` and `serverStatus`, and closes it.
A replica set without a primary shows as *Needs a look* with *No primary*.

### Redis

1. **Create an ACL user** that can do nothing but answer the checks:

   ```
   ACL SETUSER omw-portal on ">your-password" -@all +ping +info
   ```

   (Managed Redis, such as ElastiCache or Azure Cache for Redis, has the same ACLs or an access-key equivalent.)
   Leave the database number off the URL: the check needs no `SELECT`.
2. **Put the URL in an environment variable** and name it in `health-checks.json`
   (`"type": "redis", "connection": "ORION_REDIS_URL"`). Use TLS: `rediss://`.

```bash
cf set-env omw-portal ORION_REDIS_URL 'rediss://omw-portal:<password>@<redis-host>:6380'
```

Each check signs in, sends `PING` and `INFO`, and disconnects. Memory at 90 % of `maxmemory` or more, or a replica
that lost its primary, shows as *Needs a look*.

### Network

The **server** must be able to reach GitHub (or your GitHub Enterprise host) and the data stores; the browsers never
need to. On Cloud Foundry that means an **application security group** allowing the app's space to reach the database
and cache ports, and an access list on the data store side allowing the platform's outbound addresses. A data store
whose variable is missing shows as *Not connected* with the variable to set, and the rest of the portal keeps working.

After `cf set-env`, run `cf restage omw-portal`.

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
| The variables named in `health-checks.json` (e.g. `ORION_MONGODB_URI`, `ORION_REDIS_URL`) | MongoDB and Redis connection strings for the monitoring users. Secrets: `cf set-env` |
| `GITHUB_REPOS` or `GITHUB_ORG` | Which repositories the GitHub card shows |
| `GITHUB_TOKEN`, or `GITHUB_APP_ID` + `GITHUB_APP_INSTALLATION_ID` + `GITHUB_APP_PRIVATE_KEY` | How the server signs in to GitHub, read-only. Secrets: `cf set-env` |
| `GITHUB_API_URL` | `https://api.github.com` (default) or `https://<host>/api/v3` for GitHub Enterprise Server |
| `OMW_GITHUB_REFRESH_SECONDS` | How old the GitHub summary may get, default 300 (60 to 3600) |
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

Set the GitHub and data store secrets the same way (see *Integrations*).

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
data-store-probes.js    read-only MongoDB and Redis checks (one connection per check, closed after)
github.js               /api/github: pull requests, builds and pushes, read with a server-held token
static-files.js         serves dist/ (from IndirectUI; portal routes)
health-checks.json      services to check (empty: fill in from health-checks.example.json)
server.properties       local settings (placeholders only in git)
manifest.yml            Cloud Foundry
src/
  index.html            shell: top bar with the page links, tab bar for phones, account and theme menu, search, toast
  config.js             public settings
  portal-links.js       the catalog of links, quick links and team updates
  theme.js, bootstrap.js
  assets/css/theme.css  the theme: every colour, font, radius, shadow (light and dark)
  assets/css/app.css    components, using theme variables only
  assets/brand/         Comcast logo files go here
  app/app.js            routes (home, tools/:area, production, github), navigation, session handling, keyboard shortcuts
  app/services/         auth, portal catalog (search, pins, recents), health, GitHub, live-store (one shared, live copy per source)
  app/components/       login (split screen with the colour bands), home, tools, production, github,
                        shared (brand logo, Orion mark, pull request glyph, search, sparkline and ring, formats, menu, pop-ups, pointer glow)
tests/                  *.spec.js (browser) and *.server.test.cjs (server)
docs/THEME.md           the theme rules
docs/screenshots/       images in this README
```
