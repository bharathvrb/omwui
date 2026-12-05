'use strict';

const assert = require('node:assert/strict');
const net = require('node:net');
const test = require('node:test');
const { once } = require('node:events');
const createHealthChecks = require('../health-checks');
const stores = require('../data-store-probes');
const { parseServices } = createHealthChecks;

const quiet = { warn() {} };
const settings = { timeoutMs: 1000, slowMs: 500, now: Date.now };

// ---------- A tiny Redis: enough of the RESP protocol for AUTH, PING and INFO ----------
function respServer(t, { password = null, info = '', commands = [] } = {}) {
    const server = net.createServer(socket => {
        let buffer = '';
        socket.on('data', chunk => {
            buffer += chunk.toString('utf8');
            for (;;) {
                const parsed = readCommand(buffer);
                if (!parsed) break;
                buffer = buffer.slice(parsed.length);
                const [name, ...args] = parsed.words;
                commands.push(name.toUpperCase());
                socket.write(answer(name.toUpperCase(), args));
            }
        });
        socket.on('error', () => {});
    });
    function answer(name, args) {
        if (name === 'AUTH') return args[args.length - 1] === password ? '+OK\r\n' : '-WRONGPASS invalid username-password pair\r\n';
        if (name === 'PING') return '+PONG\r\n';
        if (name === 'INFO') return '$' + Buffer.byteLength(info) + '\r\n' + info + '\r\n';
        return '-NOPERM this user has no permissions to run the \'' + name.toLowerCase() + '\' command\r\n';
    }
    server.listen(0, '127.0.0.1');
    t.after(() => server.close());
    return once(server, 'listening').then(() => server.address().port);
}

function readCommand(buffer) {
    const header = /^\*(\d+)\r\n/.exec(buffer);
    if (!header) return null;
    let offset = header[0].length;
    const words = [];
    for (let index = 0; index < Number(header[1]); index++) {
        const size = /^\$(\d+)\r\n/.exec(buffer.slice(offset));
        if (!size) return null;
        offset += size[0].length;
        if (buffer.length < offset + Number(size[1]) + 2) return null;
        words.push(buffer.slice(offset, offset + Number(size[1])));
        offset += Number(size[1]) + 2;
    }
    return { words, length: offset };
}

const INFO = [
    '# Server', 'redis_version:7.2.4', '# Clients', 'connected_clients:42',
    '# Memory', 'used_memory:536870912', 'maxmemory:1073741824',
    '# Stats', 'keyspace_hits:950', 'keyspace_misses:50', '# Replication', 'role:master', ''
].join('\r\n');

// ---------- A stand-in MongoDB client that answers admin commands ----------
function mongoClient(answers, log = []) {
    return {
        closed: false,
        connect() { return answers.connectError ? Promise.reject(answers.connectError) : Promise.resolve(); },
        db(name) {
            log.push('db:' + name);
            return {
                command(command) {
                    const name = Object.keys(command)[0];
                    log.push(name);
                    const value = answers[name];
                    return value instanceof Error ? Promise.reject(value) : Promise.resolve(value || { ok: 1 });
                }
            };
        },
        close() { this.closed = true; return Promise.resolve(); }
    };
}

test('data store entries name an environment variable; the string never leaves the server', () => {
    const warnings = [];
    const environment = {
        ORION_MONGODB_URI: 'mongodb://monitor:s3cret@db1.example:27017,db2.example:27017,db3.example:27017/admin?replicaSet=rs0',
        ORION_REDIS_URL: 'rediss://portal:s3cret@cache.example:6380',
        WRONG_KIND_URL: 'https://not-a-store.example'
    };
    const services = parseServices([
        { id: 'orion-db', name: 'Orion DB', type: 'mongodb', connection: 'ORION_MONGODB_URI' },
        { id: 'orion-cache', name: 'Orion cache', type: 'redis', connection: 'ORION_REDIS_URL', group: 'Caches' },
        { id: 'not-set', name: 'Not set', type: 'redis', connection: 'NOT_SET_URL' },
        { id: 'wrong-kind', name: 'Wrong kind', type: 'mongodb', connection: 'WRONG_KIND_URL' },
        { id: 'inline', name: 'Inline string', type: 'mongodb', connection: 'mongodb://user:pass@db.example' },
        { id: 'oracle', name: 'Unknown type', type: 'oracle', connection: 'ORACLE_URL' }
    ], { warn: message => warnings.push(message), environment });

    assert.deepEqual(services.map(item => item.id), ['orion-db', 'orion-cache', 'not-set', 'wrong-kind']);
    assert.equal(services[0].group, 'Data stores');
    assert.equal(services[0].host, 'db1.example:27017, db2.example:27017 +1');
    assert.equal(services[1].host, 'cache.example:6380');
    assert.equal(services[1].group, 'Caches');
    assert.equal(services[2].missing, 'Set NOT_SET_URL on the server');
    assert.equal(services[3].missing, 'WRONG_KIND_URL is not a MongoDB connection string');
    // Two skipped entries and two that show as not connected.
    assert.equal(warnings.length, 4);
    assert.ok(warnings.every(message => !/s3cret|user:pass/.test(message)));
});

test('a store without a connection string is listed as not connected and nothing is called', async () => {
    let called = false;
    const checks = createHealthChecks({
        services: [{ id: 'orion-cache', name: 'Orion cache', type: 'redis', connection: 'ORION_REDIS_URL' }],
        environment: {},
        probes: { redis: () => { called = true; } },
        warn() {}
    });
    const snapshot = await checks.current();
    const [store] = snapshot.services;
    assert.equal(called, false);
    assert.equal(store.status, 'unknown');
    assert.equal(store.detail, 'Set ORION_REDIS_URL on the server');
    assert.equal(store.kind, 'Redis');
    assert.equal(store.availability, null);
});

test('the snapshot carries kind, host, facts and version, never the connection string', async () => {
    const checks = createHealthChecks({
        services: [
            { id: 'orion-db', name: 'Orion DB', type: 'mongodb', connection: 'ORION_MONGODB_URI' },
            { id: 'broken', name: 'Broken probe', type: 'redis', connection: 'ORION_REDIS_URL' }
        ],
        environment: {
            ORION_MONGODB_URI: 'mongodb+srv://monitor:s3cret@cluster0.example/admin',
            ORION_REDIS_URL: 'redis://:s3cret@cache.example:6379'
        },
        probes: {
            mongodb: () => Promise.resolve({ status: 'up', latencyMs: 4, detail: null, facts: [{ label: 'Role', value: 'Primary' }], version: 'MongoDB 7.0.12' }),
            redis: () => { throw new Error('driver blew up with redis://:s3cret@cache.example'); }
        },
        warn() {}
    });
    const snapshot = await checks.current();
    const text = JSON.stringify(snapshot);
    assert.ok(!/s3cret|monitor/.test(text), 'credentials must not reach the browser');
    const [db, broken] = snapshot.services;
    assert.equal(db.type, 'mongodb');
    assert.equal(db.kind, 'MongoDB');
    assert.equal(db.host, 'cluster0.example');
    assert.equal(db.version, 'MongoDB 7.0.12');
    assert.deepEqual(db.facts, [{ label: 'Role', value: 'Primary' }]);
    assert.equal(db.httpStatus, null);
    assert.equal(broken.status, 'down');
    assert.equal(broken.detail, 'Check failed');
});

test('MongoDB: a primary answers with role, replica set, connections and uptime', async () => {
    const log = [];
    let client;
    const result = await stores.probeMongo({ connection: 'mongodb://db.example' }, {
        ...settings,
        connect: () => (client = mongoClient({
            hello: { isWritablePrimary: true, setName: 'rs0' },
            buildInfo: { version: '7.0.12' },
            serverStatus: { uptime: 3 * 86400, connections: { current: 15230 } }
        }, log))
    });
    assert.equal(result.status, 'up');
    assert.equal(result.version, 'MongoDB 7.0.12');
    assert.deepEqual(result.facts, [
        { label: 'Role', value: 'Primary' },
        { label: 'Replica set', value: 'rs0' },
        { label: 'Connections', value: '15k open' },
        { label: 'Up for', value: '3 days' }
    ]);
    // Read-only commands against admin only.
    assert.deepEqual(log.filter(item => !item.startsWith('db:')), ['ping', 'hello', 'buildInfo', 'serverStatus']);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(client.closed, true);
});

test('MongoDB: no primary is degraded; without clusterMonitor the extra facts are blank', async () => {
    const denied = Object.assign(new Error('not authorized on admin to execute command { serverStatus: 1 }'), { codeName: 'Unauthorized' });
    const result = await stores.probeMongo({ connection: 'mongodb://db.example' }, {
        ...settings,
        connect: () => mongoClient({ hello: { isWritablePrimary: false, secondary: true, setName: 'rs0' }, serverStatus: denied })
    });
    assert.equal(result.status, 'degraded');
    assert.equal(result.detail, 'No primary');
    assert.deepEqual(result.facts.map(fact => fact.value), ['Secondary', 'rs0', '—', '—']);
});

test('MongoDB: failures give a short reason without driver details', async () => {
    const auth = Object.assign(new Error('Authentication failed. user=monitor host=db.example'), { name: 'MongoServerError', codeName: 'AuthenticationFailed' });
    const selection = Object.assign(new Error('Server selection timed out after 1000 ms'), { name: 'MongoServerSelectionError' });
    const parse = Object.assign(new Error('Invalid scheme'), { name: 'MongoParseError' });
    const cases = [
        [() => mongoClient({ connectError: auth }), 'Sign-in refused'],
        [() => mongoClient({ connectError: selection }), 'No answer in 1 s'],
        [() => { throw parse; }, 'Connection string not valid'],
        [() => mongoClient({ connectError: new Error('kaput') }), 'Connection failed']
    ];
    for (const [connect, detail] of cases) {
        const result = await stores.probeMongo({ connection: 'mongodb://db.example' }, { ...settings, connect });
        assert.equal(result.status, 'down');
        assert.equal(result.detail, detail);
        assert.equal(result.latencyMs, null);
    }
});

test('MongoDB: a router reports a sharded cluster; a slow ping is degraded', async () => {
    let tick = 0;
    const result = await stores.probeMongo({ connection: 'mongodb://router.example' }, {
        ...settings,
        now: () => (tick += 600),
        connect: () => mongoClient({ hello: { msg: 'isdbgrid', isWritablePrimary: true } })
    });
    assert.equal(result.status, 'degraded');
    assert.deepEqual(result.facts.slice(0, 2), [{ label: 'Role', value: 'Router' }, { label: 'Cluster', value: 'Sharded' }]);
});

test('Redis: the real client signs in, pings and reads INFO only', async t => {
    const commands = [];
    const port = await respServer(t, { password: 's3cret', info: INFO, commands });
    const result = await stores.probeRedis({ connection: 'redis://portal:s3cret@127.0.0.1:' + port }, settings);
    assert.equal(result.status, 'up', result.detail);
    assert.equal(result.version, 'Redis 7.2.4');
    assert.deepEqual(result.facts, [
        { label: 'Role', value: 'Primary' },
        { label: 'Memory', value: '50% of 1.0 GB' },
        { label: 'Hit rate', value: '95.0%' },
        { label: 'Clients', value: '42' }
    ]);
    assert.deepEqual(commands, ['AUTH', 'PING', 'INFO']);
});

test('Redis: nearly full memory and a lost primary are degraded', async t => {
    const full = INFO.replace('used_memory:536870912', 'used_memory:1020054732');
    const port = await respServer(t, { info: full });
    const result = await stores.probeRedis({ connection: 'redis://127.0.0.1:' + port }, settings);
    assert.equal(result.status, 'degraded');
    assert.equal(result.detail, 'Memory 95% full');

    const replica = INFO.replace('role:master', 'role:slave\r\nmaster_link_status:down');
    const replicaPort = await respServer(t, { info: replica });
    const lost = await stores.probeRedis({ connection: 'redis://127.0.0.1:' + replicaPort }, settings);
    assert.equal(lost.status, 'degraded');
    assert.equal(lost.detail, 'Replica lost its primary');
    assert.equal(lost.facts[0].value, 'Replica');
});

test('Redis: a wrong password, a closed port and silence are told apart', async t => {
    const port = await respServer(t, { password: 'right', info: INFO });
    const wrong = await stores.probeRedis({ connection: 'redis://portal:wrong@127.0.0.1:' + port }, settings);
    assert.equal(wrong.status, 'down');
    assert.equal(wrong.detail, 'Sign-in refused');

    const closed = net.createServer();
    closed.listen(0, '127.0.0.1');
    await once(closed, 'listening');
    const closedPort = closed.address().port;
    await new Promise(resolve => closed.close(resolve));
    const refused = await stores.probeRedis({ connection: 'redis://127.0.0.1:' + closedPort }, settings);
    assert.equal(refused.detail, 'Connection refused');

    // Accepts the connection and never answers.
    const silent = net.createServer(socket => socket.on('error', () => {}));
    silent.listen(0, '127.0.0.1');
    await once(silent, 'listening');
    t.after(() => { silent.close(); });
    const started = Date.now();
    const quietResult = await stores.probeRedis({ connection: 'redis://127.0.0.1:' + silent.address().port }, { ...settings, timeoutMs: 600 });
    assert.equal(quietResult.status, 'down');
    assert.match(quietResult.detail, /^No answer in/);
    assert.ok(Date.now() - started < 2500);
});

test('host lists drop credentials; INFO parsing skips headers', () => {
    assert.equal(stores.hostsOf('mongodb://a:b@h1:1,h2:2/db'), 'h1:1, h2:2');
    assert.equal(stores.hostsOf('rediss://:pw@cache.example:6380/0'), 'cache.example:6380');
    assert.equal(stores.hostsOf('not a url'), '');
    assert.equal(stores.schemeOk('mongodb', 'MONGODB+SRV://x'), true);
    assert.equal(stores.schemeOk('redis', 'mongodb://x'), false);
    assert.deepEqual(stores.parseInfo('# Server\r\nredis_version:7.2.4\r\nrole:master\r\n'), { redis_version: '7.2.4', role: 'master' });
    assert.equal(quiet.warn(), undefined);
});
