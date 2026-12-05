'use strict';

const crypto = require('node:crypto');

// GitHub on the home page: open pull requests, the build on each default branch and recent pushes for the
// team's repositories. This server calls GitHub's REST API with a token that only it holds; the browser
// asks /api/github and gets a short read-only summary. Nothing here can write to GitHub.
//
// Settings (environment variables; secrets with `cf set-env`, never in a file):
//   GITHUB_REPOS          owner/name list, comma separated (at most 20); or
//   GITHUB_ORG            an organisation: its 12 most recently pushed repositories
//   GITHUB_TOKEN          a fine-grained, read-only token (Metadata, Pull requests, Actions: read); or
//   GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID, GITHUB_APP_PRIVATE_KEY   a GitHub App installation (preferred)
//   GITHUB_API_URL        https://api.github.com (default) or https://<host>/api/v3 for GitHub Enterprise Server
//   OMW_GITHUB_REFRESH_SECONDS   how old the summary may get before it is fetched again (default 300)
const MAX_REPOS = 20;
const ORG_REPOS = 12;
const MAX_PULLS = 60;
const PAGE = 30;
const REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;
const ORG = /^[A-Za-z0-9-]{1,39}$/;
const PARALLEL = 4;

function json(res, status, value) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(value));
}

function positive(value, fallback, min, max) {
    const number = Number(value);
    return Number.isFinite(number) && number >= min && number <= max ? number : fallback;
}

// Links go to the browser, which opens them in a new tab: only https.
function link(value) {
    return typeof value === 'string' && /^https:\/\/[^\s"<>]+$/.test(value) ? value : null;
}

function clip(value, max) {
    return typeof value === 'string' ? (value.length > max ? value.slice(0, max - 1) + '…' : value) : null;
}

function time(value) {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
}

// The newest workflow run on the default branch, in four words.
function ciOf(run) {
    if (!run) return null;
    const conclusion = run.conclusion;
    const status = run.status !== 'completed' ? 'running'
        : conclusion === 'success' ? 'passing'
            : ['failure', 'timed_out', 'startup_failure'].includes(conclusion) ? 'failing'
                : conclusion === 'action_required' ? 'waiting' : 'other';
    return { status, name: clip(run.name, 60), url: link(run.html_url), at: time(run.updated_at || run.created_at) };
}

function readSettings(environment, warn) {
    const api = (environment.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, '');
    let apiUrl = null;
    try {
        const parsed = new URL(api);
        const allowHttp = environment.OMW_GITHUB_ALLOW_HTTP === 'true';
        if ((parsed.protocol === 'https:' || (allowHttp && parsed.protocol === 'http:')) && !parsed.username && !parsed.password) {
            apiUrl = parsed.href.replace(/\/+$/, '');
        }
    } catch (error) {
        apiUrl = null;
    }
    if (!apiUrl) warn('[github] GITHUB_API_URL must be an https URL; GitHub is not connected.');

    const repos = String(environment.GITHUB_REPOS || '').split(/[\s,]+/).filter(Boolean);
    const valid = repos.filter(name => REPO.test(name));
    if (valid.length !== repos.length) warn('[github] GITHUB_REPOS holds names that are not owner/name; they are skipped.');
    if (valid.length > MAX_REPOS) warn('[github] GITHUB_REPOS lists more than ' + MAX_REPOS + ' repositories; the first ' + MAX_REPOS + ' are shown.');
    const org = ORG.test(environment.GITHUB_ORG || '') ? environment.GITHUB_ORG : null;
    if (environment.GITHUB_ORG && !org) warn('[github] GITHUB_ORG is not an organisation name; it is ignored.');

    const app = environment.GITHUB_APP_ID && environment.GITHUB_APP_INSTALLATION_ID && environment.GITHUB_APP_PRIVATE_KEY ? {
        id: String(environment.GITHUB_APP_ID),
        installation: String(environment.GITHUB_APP_INSTALLATION_ID),
        // cf set-env and .env files often carry the key on one line with \n escapes.
        key: String(environment.GITHUB_APP_PRIVATE_KEY).replace(/\\n/g, '\n')
    } : null;
    const token = environment.GITHUB_TOKEN || null;

    const host = apiUrl ? new URL(apiUrl).hostname : '';
    const enterprise = host && host !== 'api.github.com';
    const web = enterprise ? 'https://' + host : 'https://github.com';
    return {
        apiUrl,
        repos: [...new Set(valid)].slice(0, MAX_REPOS),
        org: valid.length ? null : org,
        app,
        token,
        source: enterprise ? 'GitHub Enterprise' : 'GitHub',
        webUrl: org && !valid.length ? web + '/' + org : web,
        refreshMs: positive(environment.OMW_GITHUB_REFRESH_SECONDS, 300, 60, 3600) * 1000,
        timeoutMs: positive(environment.OMW_GITHUB_TIMEOUT_MS, 8000, 1000, 30000)
    };
}

class GitHubError extends Error {
    constructor(status, message, retryAt) {
        super(message);
        this.status = status;
        this.retryAt = retryAt || null;
    }
}

// What the person sees when a call fails. GitHub's own messages are not passed on.
function explain(error) {
    if (error instanceof GitHubError) {
        if (error.status === 401) return 'GitHub refused the token';
        if (error.status === 403 || error.status === 429) return error.retryAt ? 'GitHub rate limit reached' : 'The token cannot read this';
        if (error.status === 404) return 'Not found, or the token cannot see it';
        return 'GitHub answered ' + error.status;
    }
    const text = String(error && (error.name + ' ' + error.message + ' ' + (error.cause && error.cause.message)));
    if (/redirect/i.test(text)) return 'Moved or renamed: update GITHUB_REPOS';
    return /timeout|abort/i.test(text) ? 'GitHub did not answer in time' : 'GitHub could not be reached';
}

function createGitHub(options = {}) {
    const environment = options.environment || process.env;
    const warn = options.warn || console.warn;
    const now = options.now || Date.now;
    const request = options.fetch || globalThis.fetch;
    const settings = readSettings(environment, warn);
    const configured = !!(settings.apiUrl && (settings.repos.length || settings.org) && (settings.token || settings.app));
    if ((settings.repos.length || settings.org) && !settings.token && !settings.app) {
        warn('[github] GITHUB_REPOS or GITHUB_ORG is set but no GITHUB_TOKEN or GitHub App; GitHub is not connected.');
    }

    // Conditional requests: GitHub answers 304 for unchanged data, which does not count against the rate limit.
    const etags = new Map();
    let installation = null;
    let installationPending = null;
    let summary = null;
    let fetchedAt = null;
    let running = null;
    let lastError = null;
    let pausedUntil = 0;

    function appJwt() {
        const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
        const issued = Math.floor(now() / 1000) - 60;
        const body = encode({ alg: 'RS256', typ: 'JWT' }) + '.' + encode({ iat: issued, exp: issued + 540, iss: settings.app.id });
        return body + '.' + crypto.sign('RSA-SHA256', Buffer.from(body), settings.app.key).toString('base64url');
    }

    // A GitHub App installation token lasts an hour; a new one is asked for five minutes before it ends.
    async function authorization() {
        if (!settings.app) return 'Bearer ' + settings.token;
        if (!installation || installation.expiresAt - now() < 5 * 60 * 1000) {
            // Requests running side by side share one exchange.
            installationPending = installationPending || call('/app/installations/' + encodeURIComponent(settings.app.installation) +
                '/access_tokens', { method: 'POST', auth: 'Bearer ' + appJwt(), cache: false }).then(answer => {
                installation = { token: answer.token, expiresAt: time(answer.expires_at) || now() + 50 * 60 * 1000 };
            }).finally(() => {
                installationPending = null;
            });
            await installationPending;
        }
        return 'Bearer ' + installation.token;
    }

    async function call(path, { method = 'GET', auth = null, cache = true } = {}) {
        const url = settings.apiUrl + path;
        const headers = {
            Accept: 'application/vnd.github+json',
            'X-GitHub-Api-Version': '2022-11-28',
            'User-Agent': 'omw-portal',
            Authorization: auth || await authorization()
        };
        const known = cache && etags.get(url);
        if (known) headers['If-None-Match'] = known.etag;
        const response = await request(url, { method, headers, redirect: 'error', signal: AbortSignal.timeout(settings.timeoutMs) });
        if (response.status === 304 && known) return known.body;
        if (!response.ok) {
            const remaining = response.headers.get('x-ratelimit-remaining');
            const reset = Number(response.headers.get('x-ratelimit-reset'));
            const retryAfter = Number(response.headers.get('retry-after'));
            const limited = response.status === 429 || (response.status === 403 && (remaining === '0' || retryAfter > 0));
            const retryAt = !limited ? null : retryAfter > 0 ? now() + retryAfter * 1000 : reset > 0 ? reset * 1000 : now() + 60000;
            await response.body?.cancel().catch(() => {});
            if (response.status === 401 && !auth) installation = null;
            throw new GitHubError(response.status, 'GitHub answered ' + response.status, retryAt);
        }
        const body = await response.json();
        const etag = response.headers.get('etag');
        if (cache && etag) etags.set(url, { etag, body });
        return body;
    }

    // Runs the work a few at a time, keeping GitHub's secondary rate limits happy.
    async function inBatches(items, work) {
        const results = new Array(items.length);
        let next = 0;
        await Promise.all(Array.from({ length: Math.min(PARALLEL, items.length) }, async () => {
            while (next < items.length) {
                const index = next++;
                results[index] = await work(items[index]);
            }
        }));
        return results;
    }

    async function loadRepo(fullName) {
        const path = '/repos/' + fullName.split('/').map(encodeURIComponent).join('/');
        try {
            const repo = await call(path);
            const [pulls, runs] = await Promise.all([
                call(path + '/pulls?state=open&sort=updated&direction=desc&per_page=' + PAGE),
                // Actions may be off, or the token may not read them: then there is no build to show.
                call(path + '/actions/runs?branch=' + encodeURIComponent(repo.default_branch || 'main') +
                    '&per_page=1&exclude_pull_requests=true').catch(error => {
                    if (error instanceof GitHubError && [403, 404].includes(error.status) && !error.retryAt) return null;
                    throw error;
                })
            ]);
            const list = Array.isArray(pulls) ? pulls : [];
            return {
                fullName: repo.full_name || fullName,
                name: repo.name || fullName.split('/')[1],
                url: link(repo.html_url),
                description: clip(repo.description, 120),
                defaultBranch: repo.default_branch || null,
                private: !!repo.private,
                archived: !!repo.archived,
                pushedAt: time(repo.pushed_at),
                openPulls: list.length,
                morePulls: list.length >= PAGE,
                ci: ciOf(runs && Array.isArray(runs.workflow_runs) ? runs.workflow_runs[0] : null),
                error: null,
                pulls: list.map(pull => ({
                    repo: repo.name || fullName.split('/')[1],
                    repoFullName: repo.full_name || fullName,
                    number: pull.number,
                    title: clip(pull.title, 140),
                    url: link(pull.html_url),
                    author: clip(pull.user && pull.user.login, 40),
                    draft: !!pull.draft,
                    createdAt: time(pull.created_at),
                    updatedAt: time(pull.updated_at),
                    reviewers: Array.isArray(pull.requested_reviewers) ? pull.requested_reviewers.length : 0
                }))
            };
        } catch (error) {
            if (error instanceof GitHubError && (error.status === 401 || error.retryAt)) throw error;
            return { fullName, name: fullName.split('/')[1], url: null, pulls: [], openPulls: 0, ci: null, error: explain(error) };
        }
    }

    async function refresh() {
        let names = settings.repos;
        if (!names.length) {
            const listed = await call('/orgs/' + encodeURIComponent(settings.org) + '/repos?sort=pushed&direction=desc&type=all&per_page=' + PAGE);
            names = (Array.isArray(listed) ? listed : []).filter(repo => !repo.archived).slice(0, ORG_REPOS).map(repo => repo.full_name);
        }
        const repos = await inBatches(names, loadRepo);
        const pulls = repos.flatMap(repo => repo.pulls)
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, MAX_PULLS);
        repos.forEach(repo => { delete repo.pulls; });
        // Most recently pushed first, so the active work leads.
        repos.sort((a, b) => (b.pushedAt || 0) - (a.pushedAt || 0));
        // "Open in GitHub" goes to the site the repositories live on, as GitHub itself reports it.
        const sample = repos.find(repo => repo.url);
        const site = sample ? new URL(sample.url).origin : null;
        summary = {
            source: site ? (site === 'https://github.com' ? 'GitHub' : 'GitHub Enterprise') : settings.source,
            webUrl: site ? site + (settings.org && !settings.repos.length ? '/' + settings.org : '') : settings.webUrl,
            repos,
            pulls,
            counts: {
                repos: repos.length,
                pulls: repos.reduce((total, repo) => total + repo.openPulls, 0),
                drafts: pulls.filter(pull => pull.draft).length,
                failing: repos.filter(repo => repo.ci && repo.ci.status === 'failing').length,
                running: repos.filter(repo => repo.ci && repo.ci.status === 'running').length,
                passing: repos.filter(repo => repo.ci && repo.ci.status === 'passing').length
            }
        };
        fetchedAt = now();
        lastError = null;
    }

    function start() {
        if (!running) {
            running = refresh().catch(error => {
                lastError = explain(error);
                if (error instanceof GitHubError && error.retryAt) pausedUntil = error.retryAt;
                if (!(error instanceof GitHubError)) console.warn('[github] ' + lastError + '.');
            }).finally(() => {
                running = null;
            });
        }
        return running;
    }

    async function current(force) {
        if (!configured) return { configured: false, source: settings.source };
        const age = fetchedAt === null ? Infinity : now() - fetchedAt;
        // A manual refresh is honoured at most every 30 seconds; a rate limit pauses everything until it resets.
        const wanted = force && age >= 30000;
        if (now() >= pausedUntil && (age >= settings.refreshMs || wanted)) {
            const pending = start();
            if (fetchedAt === null || wanted) await pending;
        }
        return {
            configured: true,
            source: settings.source,
            webUrl: settings.webUrl,
            fetchedAt,
            refreshSeconds: settings.refreshMs / 1000,
            error: lastError,
            ...(summary || { repos: [], pulls: [], counts: null })
        };
    }

    function github(req, res) {
        const pathname = req.url.split('?')[0];
        if (pathname !== '/api/github') return res.emit('next');
        if (req.method !== 'GET') {
            res.setHeader('Allow', 'GET');
            return json(res, 405, { message: 'Method not allowed.' });
        }
        if (!options.getUser || !options.getUser(req)) {
            return json(res, 401, { message: 'Sign in to see GitHub.' });
        }
        const force = /(?:^|&)refresh=1(?:&|$)/.test(req.url.split('?')[1] || '');
        current(force).then(value => json(res, 200, value), error => {
            console.error('[github] ' + error.message);
            json(res, 500, { message: 'GitHub could not be loaded.' });
        });
    }

    github.current = current;
    return github;
}

module.exports = createGitHub;
module.exports.ciOf = ciOf;
module.exports.readSettings = readSettings;
