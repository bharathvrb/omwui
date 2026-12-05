'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
const test = require('node:test');
const { once } = require('node:events');
const createGitHub = require('../github');
const { ciOf, readSettings } = createGitHub;

const DAY = 86400000;
const NOW = Date.parse('2026-12-05T12:00:00Z');
const iso = ms => new Date(ms).toISOString();

// A small GitHub: three repositories, their pull requests and their latest workflow runs.
function fakeData() {
    return {
        'orion/quote-api': {
            repo: { name: 'quote-api', full_name: 'orion/quote-api', html_url: 'https://github.com/orion/quote-api', default_branch: 'main', pushed_at: iso(NOW - 2 * 3600000), private: true, description: 'Quote APIs' },
            pulls: [
                { number: 41, title: 'Add retry to the billing adapter', html_url: 'https://github.com/orion/quote-api/pull/41', user: { login: 'asha' }, draft: false, created_at: iso(NOW - 3 * DAY), updated_at: iso(NOW - 3600000), requested_reviewers: [{}] },
                { number: 42, title: 'WIP: new schema', html_url: 'javascript:alert(1)', user: { login: 'ravi' }, draft: true, created_at: iso(NOW - DAY), updated_at: iso(NOW - 4 * 3600000) }
            ],
            runs: { workflow_runs: [{ name: 'CI', status: 'completed', conclusion: 'failure', html_url: 'https://github.com/orion/quote-api/actions/runs/9', updated_at: iso(NOW - 2 * 3600000) }] }
        },
        'orion/order-sync': {
            repo: { name: 'order-sync', full_name: 'orion/order-sync', html_url: 'https://github.com/orion/order-sync', default_branch: 'develop', pushed_at: iso(NOW - 600000) },
            pulls: [{ number: 7, title: 'Bump Spring Boot', html_url: 'https://github.com/orion/order-sync/pull/7', user: { login: 'dependabot[bot]' }, created_at: iso(NOW - 5 * DAY), updated_at: iso(NOW - 600000) }],
            runs: { workflow_runs: [{ name: 'Build', status: 'in_progress', conclusion: null, html_url: 'https://github.com/orion/order-sync/actions/runs/3', updated_at: iso(NOW - 600000) }] }
        },
        'orion/docs': {
            repo: { name: 'docs', full_name: 'orion/docs', html_url: 'https://github.com/orion/docs', default_branch: 'main', pushed_at: iso(NOW - 9 * DAY) },
            pulls: [],
            runs: null
        }
    };
}

async function fakeGitHub(t, { data = fakeData(), token = 'ghp_test', hook = () => false, log = [] } = {}) {
    const server = http.createServer((req, res) => {
        const url = new URL(req.url, 'http://x');
        log.push({ method: req.method, path: url.pathname + url.search, auth: req.headers.authorization, etag: req.headers['if-none-match'] });
        if (hook(req, res, url)) return;
        const send = (status, body, headers = {}) => {
            res.writeHead(status, { 'Content-Type': 'application/json', ...headers });
            res.end(body === undefined ? undefined : JSON.stringify(body));
        };
        if (req.headers.authorization !== 'Bearer ' + token) return send(401, { message: 'Bad credentials' });
        const org = /^\/orgs\/([^/]+)\/repos$/.exec(url.pathname);
        if (org) {
            return send(200, Object.values(data).map(item => item.repo).concat([{ full_name: 'orion/old', archived: true }]));
        }
        const match = /^\/repos\/([^/]+\/[^/]+)(\/pulls|\/actions\/runs)?$/.exec(url.pathname);
        const item = match && data[decodeURIComponent(match[1])];
        if (!item) return send(404, { message: 'Not Found' });
        const body = !match[2] ? item.repo : match[2] === '/pulls' ? item.pulls : item.runs;
        if (body === null) return send(404, { message: 'Not Found' });
        const etag = '"' + crypto.createHash('sha1').update(JSON.stringify(body)).digest('hex') + '"';
        if (req.headers['if-none-match'] === etag) return send(304);
        send(200, body, { ETag: etag });
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { server.close(); server.closeAllConnections(); });
    return 'http://127.0.0.1:' + server.address().port;
}

function call(handler, url = '/api/github', method = 'GET', user = true) {
    return new Promise(resolve => {
        const headers = {};
        const res = {
            statusCode: 200,
            setHeader: (name, value) => { headers[name.toLowerCase()] = value; },
            emit: event => resolve({ next: event === 'next' }),
            end: body => resolve({ status: res.statusCode, headers, body: body ? JSON.parse(body) : null })
        };
        handler({ url, method, headers: {}, user }, res);
    });
}

function github(api, environment = {}, extra = {}) {
    let clock = NOW;
    const instance = createGitHub({
        environment: { GITHUB_API_URL: api, OMW_GITHUB_ALLOW_HTTP: 'true', GITHUB_TOKEN: 'ghp_test', GITHUB_REPOS: 'orion/quote-api, orion/order-sync, orion/docs', ...environment },
        now: () => clock,
        warn() {},
        getUser: req => req.user,
        ...extra
    });
    instance.advance = ms => { clock += ms; };
    return instance;
}

test('without a token or repositories GitHub is not connected and nothing is called', async () => {
    const warnings = [];
    let called = false;
    const handler = createGitHub({
        environment: { GITHUB_REPOS: 'orion/quote-api' },
        fetch: () => { called = true; },
        warn: message => warnings.push(message),
        getUser: () => ({})
    });
    const answer = await call(handler);
    assert.deepEqual(answer.body, { configured: false, source: 'GitHub' });
    assert.equal(called, false);
    assert.match(warnings[0], /no GITHUB_TOKEN or GitHub App/);
});

test('the route needs a signed-in person, only answers GET and leaves other paths alone', async () => {
    const handler = github('http://127.0.0.1:9');
    assert.equal((await call(handler, '/api/github', 'GET', null)).status, 401);
    const post = await call(handler, '/api/github', 'POST');
    assert.equal(post.status, 405);
    assert.equal(post.headers.allow, 'GET');
    assert.deepEqual(await call(handler, '/api/health'), { next: true });
});

test('the summary lists repositories, builds and pull requests; the token stays on the server', async t => {
    const log = [];
    const api = await fakeGitHub(t, { log });
    const answer = await call(github(api));
    assert.equal(answer.status, 200);
    assert.equal(answer.headers['cache-control'], 'no-store');
    const body = answer.body;
    assert.ok(!JSON.stringify(body).includes('ghp_test'));
    assert.equal(body.configured, true);
    assert.equal(body.webUrl, 'https://github.com');
    assert.equal(body.source, 'GitHub', 'named after where the repositories live, not the API address');
    assert.equal(body.error, null);
    // Most recently pushed first.
    assert.deepEqual(body.repos.map(repo => repo.name), ['order-sync', 'quote-api', 'docs']);
    assert.deepEqual(body.repos.map(repo => repo.ci && repo.ci.status), ['running', 'failing', null]);
    assert.deepEqual(body.repos.map(repo => repo.openPulls), [1, 2, 0]);
    assert.equal(body.repos[1].private, true);
    // Newest activity first; links other than https are dropped.
    assert.deepEqual(body.pulls.map(pull => pull.number), [7, 41, 42]);
    assert.equal(body.pulls[2].url, null);
    assert.equal(body.pulls[2].draft, true);
    assert.equal(body.pulls[1].reviewers, 1);
    assert.deepEqual(body.counts, { repos: 3, pulls: 3, drafts: 1, failing: 1, running: 1, passing: 0 });
    // The build is read for each default branch.
    assert.ok(log.some(entry => entry.path === '/repos/orion/order-sync/actions/runs?branch=develop&per_page=1&exclude_pull_requests=true'));
    assert.ok(log.every(entry => entry.method === 'GET'));
});

test('answers are reused for the refresh interval; refreshing asks with ETags', async t => {
    const log = [];
    const api = await fakeGitHub(t, { log });
    const handler = github(api, { OMW_GITHUB_REFRESH_SECONDS: '120' });
    await call(handler);
    const first = log.length;
    handler.advance(60000);
    await call(handler);
    assert.equal(log.length, first, 'within the interval nothing is fetched');
    // A manual refresh waits for fresh data and sends If-None-Match; the 304s reuse what was stored.
    const refreshed = await call(handler, '/api/github?refresh=1');
    assert.equal(log.length, first * 2);
    // Every answer that carried an ETag is asked for with it (the docs repository has no build: a 404, no ETag).
    assert.equal(log.slice(first).filter(entry => entry.etag).length, first - 1);
    assert.equal(refreshed.body.pulls.length, 3);
    // A second manual refresh within 30 s is not honoured.
    handler.advance(10000);
    await call(handler, '/api/github?refresh=1');
    assert.equal(log.length, first * 2);
});

test('a rate limit keeps the last summary and pauses calls until GitHub resets', async t => {
    let limited = false;
    const log = [];
    const api = await fakeGitHub(t, {
        log,
        hook: (req, res) => {
            if (!limited) return false;
            res.writeHead(403, { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(Math.floor((NOW + 20 * 60000) / 1000)) });
            res.end('{"message":"API rate limit exceeded"}');
            return true;
        }
    });
    const handler = github(api, { OMW_GITHUB_REFRESH_SECONDS: '60' });
    await call(handler);
    limited = true;
    handler.advance(61000);
    const answer = await call(handler, '/api/github?refresh=1');
    assert.equal(answer.body.error, 'GitHub rate limit reached');
    assert.equal(answer.body.repos.length, 3, 'the last summary is kept');
    const calls = log.length;
    handler.advance(5 * 60000);
    await call(handler, '/api/github?refresh=1');
    assert.equal(log.length, calls, 'paused until the reset time');
    limited = false;
    handler.advance(16 * 60000);
    const later = await call(handler, '/api/github?refresh=1');
    assert.equal(later.body.error, null);
});

test('a refused token and a repository the token cannot see are told apart', async t => {
    const api = await fakeGitHub(t, { token: 'something-else' });
    const refused = await call(github(api));
    assert.equal(refused.body.error, 'GitHub refused the token');
    assert.deepEqual(refused.body.repos, []);

    const api2 = await fakeGitHub(t);
    const partly = await call(github(api2, { GITHUB_REPOS: 'orion/quote-api,orion/secret' }));
    const missing = partly.body.repos.find(repo => repo.fullName === 'orion/secret');
    assert.equal(missing.error, 'Not found, or the token cannot see it');
    assert.equal(partly.body.repos.length, 2);
    assert.equal(partly.body.error, null);
});

test('GITHUB_ORG shows the organisation\'s recently pushed, unarchived repositories', async t => {
    const log = [];
    const api = await fakeGitHub(t, { log });
    const answer = await call(github(api, { GITHUB_REPOS: '', GITHUB_ORG: 'orion' }));
    assert.equal(answer.body.repos.length, 3);
    assert.equal(answer.body.webUrl, 'https://github.com/orion');
    assert.equal(log[0].path, '/orgs/orion/repos?sort=pushed&direction=desc&type=all&per_page=30');
});

test('a GitHub App signs a JWT, trades it for an installation token and reuses it', async t => {
    const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs1', format: 'pem' }).toString().replace(/\n/g, '\\n');
    const issued = [];
    const api = await fakeGitHub(t, {
        token: 'ghs_installation',
        hook: (req, res, url) => {
            if (url.pathname !== '/app/installations/77/access_tokens') return false;
            const [head, body, signature] = String(req.headers.authorization).replace('Bearer ', '').split('.');
            const valid = crypto.verify('RSA-SHA256', Buffer.from(head + '.' + body), publicKey, Buffer.from(signature, 'base64url'));
            const claims = JSON.parse(Buffer.from(body, 'base64url'));
            issued.push(claims);
            res.writeHead(valid && req.method === 'POST' && claims.iss === '1234' ? 201 : 401, { 'Content-Type': 'application/json' });
            // An hour from the portal's clock (the JWT is issued a minute in the past).
            res.end(JSON.stringify({ token: 'ghs_installation', expires_at: iso((claims.iat + 60) * 1000 + 3600000) }));
            return true;
        }
    });
    const handler = github(api, { GITHUB_TOKEN: '', GITHUB_APP_ID: '1234', GITHUB_APP_INSTALLATION_ID: '77', GITHUB_APP_PRIVATE_KEY: pem });
    const answer = await call(handler);
    assert.equal(answer.body.error, null);
    assert.equal(answer.body.repos.length, 3);
    assert.equal(issued.length, 1);
    assert.ok(issued[0].exp - issued[0].iat <= 600, 'GitHub accepts app JWTs of at most 10 minutes');
    handler.advance(6 * 60000);
    await call(handler, '/api/github?refresh=1');
    assert.equal(issued.length, 1, 'the installation token is reused while it is valid');
    handler.advance(52 * 60000);
    await call(handler, '/api/github?refresh=1');
    assert.equal(issued.length, 2, 'a new one is asked for before it expires');
});

test('settings: GitHub Enterprise, https only, and bad repository names', () => {
    const warnings = [];
    const enterprise = readSettings({ GITHUB_API_URL: 'https://github.example.com/api/v3/', GITHUB_REPOS: 'orion/a, bad name,orion/a' }, message => warnings.push(message));
    assert.equal(enterprise.apiUrl, 'https://github.example.com/api/v3');
    assert.equal(enterprise.source, 'GitHub Enterprise');
    assert.equal(enterprise.webUrl, 'https://github.example.com');
    assert.deepEqual(enterprise.repos, ['orion/a']);
    assert.equal(readSettings({ GITHUB_API_URL: 'http://github.example.com' }, () => {}).apiUrl, null);
    assert.equal(readSettings({ GITHUB_API_URL: 'https://user:pw@github.example.com' }, () => {}).apiUrl, null);
    assert.equal(readSettings({ OMW_GITHUB_REFRESH_SECONDS: '5' }, () => {}).refreshMs, 300000);
    assert.equal(warnings.length, 1);
});

test('build states', () => {
    assert.equal(ciOf(null), null);
    assert.equal(ciOf({ status: 'queued' }).status, 'running');
    assert.equal(ciOf({ status: 'completed', conclusion: 'success' }).status, 'passing');
    assert.equal(ciOf({ status: 'completed', conclusion: 'timed_out' }).status, 'failing');
    assert.equal(ciOf({ status: 'completed', conclusion: 'action_required' }).status, 'waiting');
    assert.equal(ciOf({ status: 'completed', conclusion: 'cancelled' }).status, 'other');
    assert.equal(ciOf({ status: 'completed', conclusion: 'success', html_url: 'http://x' }).url, null);
});
