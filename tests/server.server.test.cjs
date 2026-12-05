'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { once } = require('node:events');

// local-auth reads its settings when the server is created, so set them before loading anything.
process.env.LOCAL_LOGIN_USERNAME = 'team';
process.env.LOCAL_LOGIN_PASSWORD = 'correct horse battery staple';
delete process.env.OMW_PUBLIC_ORIGIN;
delete process.env.AZURE_CLIENT_ID;

const createServer = require('../server');
const { validReturnUrl } = require('../sso-auth');

async function start(t, options = {}) {
    const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'omw-portal-'));
    const root = path.join(parent, 'dist');
    fs.mkdirSync(root);
    fs.writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>OMW</title>');
    fs.writeFileSync(path.join(root, 'app.js'), 'window.ok = true;');
    fs.writeFileSync(path.join(root, '.env'), 'SECRET=1');
    fs.writeFileSync(path.join(parent, 'outside.txt'), 'outside');
    const app = createServer({ root, health: { services: [], warn() {} }, github: { environment: {}, warn() {} }, ...options });
    app.listen(0, '127.0.0.1');
    await once(app.server, 'listening');
    t.after(() => { app.server.close(); app.server.closeAllConnections(); fs.rmSync(parent, { recursive: true, force: true }); });
    return app.server.address().port;
}

function request(port, target, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
        const req = http.request({ hostname: '127.0.0.1', port, path: target, method, headers: { host: '127.0.0.1:' + port, ...headers }, agent: false }, res => {
            const chunks = [];
            res.on('data', chunk => chunks.push(chunk));
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString('utf8') }));
        });
        req.on('error', reject);
        req.end(body);
    });
}

test('serves the app for its own routes and nothing outside dist', async t => {
    const port = await start(t);
    for (const route of ['/', '/login', '/home', '/home/', '/tools', '/tools/monitoring', '/production', '/github/']) {
        const answer = await request(port, route);
        assert.equal(answer.status, 200, route);
        assert.match(answer.text, /<title>OMW<\/title>/);
    }
    assert.equal((await request(port, '/app.js')).status, 200);
    assert.equal((await request(port, '/.env')).status, 404);
    assert.equal((await request(port, '/../outside.txt')).status, 404);
    assert.equal((await request(port, '/%2e%2e/outside.txt')).status, 404);
    assert.equal((await request(port, '/quotes')).status, 404, 'not a portal page');
    assert.equal((await request(port, '/tools/a/b')).status, 404, 'only one level under /tools');
});

test('answers the health probe and sends the security headers', async t => {
    const port = await start(t);
    const answer = await request(port, '/health');
    assert.equal(answer.status, 200);
    assert.equal(answer.text, '{"status":"ok"}');
    assert.match(answer.headers['content-security-policy'], /script-src 'self'/);
    assert.match(answer.headers['content-security-policy'], /frame-ancestors 'none'/);
    assert.equal(answer.headers['x-frame-options'], 'DENY');
    assert.equal(answer.headers['x-content-type-options'], 'nosniff');
});

test('production health and GitHub need a session; a team account sign-in opens them', async t => {
    const port = await start(t);
    assert.equal((await request(port, '/api/health')).status, 401);
    assert.equal((await request(port, '/api/github')).status, 401);
    const origin = 'http://127.0.0.1:' + port;
    const json = { 'content-type': 'application/json', origin };
    const wrong = await request(port, '/auth/local/login', { method: 'POST', headers: json, body: JSON.stringify({ username: 'team', password: 'nope' }) });
    assert.equal(wrong.status, 401);
    const login = await request(port, '/auth/local/login', {
        method: 'POST', headers: json, body: JSON.stringify({ username: 'team', password: 'correct horse battery staple' })
    });
    assert.equal(login.status, 200);
    const cookie = login.headers['set-cookie'].map(value => value.split(';')[0]).filter(value => /=.+/.test(value)).join('; ');
    assert.match(cookie, /^omw_local_session=/);
    assert.match(login.headers['set-cookie'][0], /HttpOnly; SameSite=Strict/);
    const health = await request(port, '/api/health', { headers: { cookie } });
    assert.equal(health.status, 200);
    assert.deepEqual(JSON.parse(health.text).services, []);
    const github = await request(port, '/api/github', { headers: { cookie } });
    assert.equal(github.status, 200);
    assert.equal(JSON.parse(github.text).configured, false);
    // A request from another site is refused even with the cookie.
    const crossSite = await request(port, '/api/health', { headers: { cookie, 'sec-fetch-site': 'cross-site' } });
    assert.equal(crossSite.status, 401);
    assert.equal((await request(port, '/api/github', { headers: { cookie, 'sec-fetch-site': 'cross-site' } })).status, 401);
});

test('SSO reports itself switched off without an app registration', async t => {
    const port = await start(t);
    const session = await request(port, '/auth/sso/session');
    assert.equal(session.status, 200);
    assert.equal(JSON.parse(session.text).enabled, false);
    assert.equal((await request(port, '/auth/sso/login')).status, 404);
});

test('SSO sign-in may return only to portal pages', () => {
    assert.equal(validReturnUrl('/home'), true);
    assert.equal(validReturnUrl('/home?tab=1'), true);
    for (const url of ['/tools', '/tools/monitoring', '/production?service=orion-db', '/github?show=review']) {
        assert.equal(validReturnUrl(url), true, url);
    }
    assert.equal(validReturnUrl('/tools/../etc'), false);
    assert.equal(validReturnUrl('/production/x'), false);
    assert.equal(validReturnUrl('https://evil.example/home'), false);
    assert.equal(validReturnUrl('//evil.example'), false);
    assert.equal(validReturnUrl('/home#x'), false);
    assert.equal(validReturnUrl('/login'), false);
    assert.equal(validReturnUrl(42), false);
});

test('loadProperties skips placeholders and lets real environment variables win', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'omw-props-'));
    const file = path.join(dir, 'server.properties');
    fs.writeFileSync(file, [
        '# comment', 'OMW_PORT=9000', 'AZURE_CLIENT_SECRET=<client secret>', 'OMW_HOST=0.0.0.0', 'lower_case=1', 'LOCAL_LOGIN_USERNAME=only-half'
    ].join('\n'));
    const env = { OMW_HOST: '127.0.0.1' };
    const loaded = createServer.loadProperties(file, env);
    assert.deepEqual(loaded, ['OMW_PORT']);
    assert.equal(env.OMW_PORT, '9000');
    assert.equal(env.OMW_HOST, '127.0.0.1');
    assert.equal(env.AZURE_CLIENT_SECRET, undefined);
    assert.equal(env.LOCAL_LOGIN_USERNAME, undefined, 'a half-filled username/password pair is dropped');
    fs.rmSync(dir, { recursive: true, force: true });
});

test('listen settings follow Cloud Foundry, then OMW_HOST/OMW_PORT', () => {
    assert.deepEqual(createServer.listenSettings({}), { port: 8081, host: '127.0.0.1' });
    assert.deepEqual(createServer.listenSettings({ OMW_PORT: '9090', OMW_HOST: '0.0.0.0' }), { port: 9090, host: '0.0.0.0' });
    assert.deepEqual(createServer.listenSettings({ VCAP_APPLICATION: '{}', PORT: '8080', OMW_HOST: '127.0.0.1' }), { port: 8080, host: '0.0.0.0' });
    assert.equal(createServer.cloudOrigin({ VCAP_APPLICATION: JSON.stringify({ application_uris: ['omw-portal.apps.example'] }) }), 'https://omw-portal.apps.example');
});
