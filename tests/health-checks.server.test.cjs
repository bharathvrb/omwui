'use strict';

const assert = require('node:assert/strict');
const http = require('node:http');
const test = require('node:test');
const { once } = require('node:events');
const createHealthChecks = require('../health-checks');
const { parseServices, bodyStatus } = createHealthChecks;

// A local service whose answer each test decides.
async function service(t, handler) {
    const server = http.createServer(handler);
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => { server.close(); server.closeAllConnections(); });
    return 'http://127.0.0.1:' + server.address().port + '/health';
}

// Calls the route the way server.js does and collects the JSON answer.
function call(handler, url = '/api/health', method = 'GET') {
    return new Promise(resolve => {
        const headers = {};
        const res = {
            statusCode: 200,
            setHeader: (name, value) => { headers[name.toLowerCase()] = value; },
            emit: event => resolve({ next: event === 'next' }),
            end: body => resolve({ status: res.statusCode, headers, body: body ? JSON.parse(body) : null })
        };
        handler({ url, method, headers: {} }, res);
    });
}

const signedIn = () => ({ username: 'someone' });

test('parseServices keeps valid entries and skips the rest with a warning', () => {
    const warnings = [];
    const services = parseServices([
        { id: 'quotedata', name: 'QuoteData API', url: 'https://quotedata.example/health', group: 'Core', dashboardUrl: 'https://dash.example' },
        { id: 'Bad Id', name: 'x', url: 'https://a.example' },
        { id: 'plain', name: 'Plain HTTP', url: 'http://plain.example/health' },
        { id: 'creds', name: 'With credentials', url: 'https://user:pass@host.example/health' },
        { id: 'quotedata', name: 'Duplicate', url: 'https://dup.example' },
        { id: 'no-name', url: 'https://a.example' },
        { id: 'unsafe-dashboard', name: 'Unsafe dashboard', url: 'https://ok.example', dashboardUrl: 'javascript:alert(1)' }
    ], { warn: message => warnings.push(message) });
    assert.deepEqual(services.map(item => item.id), ['quotedata', 'unsafe-dashboard']);
    assert.equal(services[0].group, 'Core');
    assert.equal(services[0].environment, 'Production');
    assert.equal(services[0].dashboardUrl, 'https://dash.example');
    assert.equal(services[1].dashboardUrl, null);
    assert.equal(warnings.length, 5);
});

test('parseServices accepts http only when allowed, and caps the list', () => {
    assert.equal(parseServices([{ id: 'a', name: 'A', url: 'http://a.example' }], { allowHttp: true, warn() {} }).length, 1);
    const many = Array.from({ length: 60 }, (_, index) => ({ id: 's' + index, name: 'S' + index, url: 'https://s.example/' + index }));
    assert.equal(parseServices(many, { warn() {} }).length, 50);
    assert.deepEqual(parseServices({ not: 'a list' }, { warn() {} }), []);
});

test('bodyStatus reads Spring Boot and similar health bodies', () => {
    assert.equal(bodyStatus('{"status":"UP"}'), 'up');
    assert.equal(bodyStatus('{"status":"DOWN"}'), 'down');
    assert.equal(bodyStatus('{"status":"OUT_OF_SERVICE"}'), 'down');
    assert.equal(bodyStatus('{"status":"warn"}'), 'degraded');
    assert.equal(bodyStatus('ok'), null);
    assert.equal(bodyStatus('{"other":1}'), null);
});

test('the route needs a signed-in person and only answers GET', async () => {
    const handler = createHealthChecks({ services: [], warn() {}, getUser: () => null });
    assert.deepEqual(await call(handler, '/other'), { next: true });
    assert.equal((await call(handler)).status, 401);
    const open = createHealthChecks({ services: [], warn() {}, getUser: signedIn });
    const wrong = await call(open, '/api/health', 'POST');
    assert.equal(wrong.status, 405);
    assert.equal(wrong.headers.allow, 'GET');
});

test('with no services the answer says so and nothing is called', async () => {
    const handler = createHealthChecks({ services: [], warn() {}, getUser: signedIn });
    const answer = await call(handler);
    assert.equal(answer.status, 200);
    assert.equal(answer.headers['cache-control'], 'no-store');
    assert.deepEqual(answer.body, { configured: false, checkedAt: null, intervalSeconds: 60, services: [] });
});

test('up, slow, down by status, down by body and unreachable services are told apart', async t => {
    const up = await service(t, (req, res) => res.end('{"status":"UP"}'));
    const slow = await service(t, (req, res) => setTimeout(() => res.end('ok'), 150));
    const failing = await service(t, (req, res) => { res.statusCode = 503; res.end('busy'); });
    const reportsDown = await service(t, (req, res) => res.end('{"status":"DOWN"}'));
    const handler = createHealthChecks({
        allowHttp: true, slowMs: 100, timeoutMs: 2000, warn() {}, getUser: signedIn,
        services: [
            { id: 'up', name: 'Up', url: up, group: 'Core' },
            { id: 'slow', name: 'Slow', url: slow, group: 'Core' },
            { id: 'failing', name: 'Failing', url: failing, group: 'Apps' },
            { id: 'reports-down', name: 'Reports down', url: reportsDown },
            { id: 'unreachable', name: 'Unreachable', url: 'http://127.0.0.1:1/health' }
        ]
    });
    const answer = await call(handler);
    assert.equal(answer.status, 200);
    assert.equal(answer.body.configured, true);
    assert.ok(Number.isFinite(answer.body.checkedAt));
    const byId = Object.fromEntries(answer.body.services.map(item => [item.id, item]));
    assert.equal(byId.up.status, 'up');
    assert.equal(byId.up.httpStatus, 200);
    assert.equal(byId.up.availability, 100);
    assert.equal(byId.up.history.length, 1);
    assert.equal(byId.up.host, new URL(up).host);
    assert.equal(byId.slow.status, 'degraded');
    assert.ok(byId.slow.latencyMs >= 100);
    assert.equal(byId.failing.status, 'down');
    assert.equal(byId.failing.detail, 'HTTP 503');
    assert.equal(byId.failing.availability, 0);
    assert.equal(byId['reports-down'].status, 'down');
    assert.equal(byId.unreachable.status, 'down');
    assert.equal(byId.unreachable.httpStatus, null);
    assert.equal(byId.unreachable.group, 'Services');
    assert.equal('url' in byId.up, false, 'the full health URL is not sent to the browser');
});

test('a service that does not answer in time is reported down', async t => {
    const hangs = await service(t, () => {});
    const handler = createHealthChecks({
        allowHttp: true, timeoutMs: 500, warn() {}, getUser: signedIn,
        services: [{ id: 'hangs', name: 'Hangs', url: hangs }]
    });
    const answer = await call(handler);
    assert.equal(answer.body.services[0].status, 'down');
    assert.equal(answer.body.services[0].detail, 'No answer in 1 s');
});

test('results are reused within the interval; a manual refresh runs at most every 10 seconds', async t => {
    let calls = 0;
    const url = await service(t, (req, res) => { calls++; res.end('{"status":"UP"}'); });
    let clock = 1000000;
    const handler = createHealthChecks({
        allowHttp: true, intervalSeconds: 60, warn() {}, getUser: signedIn, now: () => clock,
        services: [{ id: 'svc', name: 'Svc', url }]
    });
    await call(handler);
    assert.equal(calls, 1);
    clock += 5000;
    await call(handler);
    await call(handler, '/api/health?refresh=1');
    assert.equal(calls, 1, 'cached within the interval and the refresh window');
    clock += 6000;
    const refreshed = await call(handler, '/api/health?refresh=1');
    assert.equal(calls, 2);
    assert.equal(refreshed.body.services[0].history.length, 2);
    clock += 61000;
    await call(handler);
    // A scheduled check answers at once with the last results and runs in the background.
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(calls, 3);
});

test('history keeps the last 30 checks and availability follows it', async t => {
    let n = 0;
    const url = await service(t, (req, res) => { n++; res.statusCode = n % 2 ? 200 : 500; res.end(); });
    let clock = 0;
    const handler = createHealthChecks({
        allowHttp: true, warn() {}, getUser: signedIn, now: () => clock,
        services: [{ id: 'flaky', name: 'Flaky', url }]
    });
    for (let i = 0; i < 34; i++) {
        clock += 11000;
        await handler.current(true);
    }
    const snapshot = await handler.current(false);
    assert.equal(snapshot.services[0].history.length, 30);
    assert.equal(snapshot.services[0].availability, 50);
});
