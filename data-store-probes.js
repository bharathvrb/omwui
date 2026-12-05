'use strict';

// Read-only checks of the team's data stores (MongoDB and Redis), run by the portal's server for the production
// pulse (see health-checks.js). The connection string, with its user and password, comes from an environment
// variable named in health-checks.json; it never appears in the file and never reaches the browser. Only the
// status, the round-trip time and a few facts do.
//
// Each check opens one connection, runs a few read-only commands and closes it, so nothing stays connected
// while nobody is looking at the portal. Give the portal its own monitoring user (see README, "Integrations").

const KINDS = {
    mongodb: { label: 'MongoDB', schemes: ['mongodb:', 'mongodb+srv:'] },
    redis: { label: 'Redis', schemes: ['redis:', 'rediss:'] }
};

// "user:password@host1:27017,host2:27017/db?x=y" -> "host1:27017, host2:27017". Credentials are dropped.
function hostsOf(connection) {
    const match = /^[a-z+]+:\/\/(?:[^@/?#]*@)?([^/?#]+)/i.exec(connection || '');
    if (!match) return '';
    const hosts = match[1].split(',').map(host => host.trim()).filter(Boolean);
    return hosts.length > 2 ? hosts.slice(0, 2).join(', ') + ' +' + (hosts.length - 2) : hosts.join(', ');
}

function schemeOk(type, connection) {
    const scheme = (/^([a-z+]+:)\/\//i.exec(connection || '') || [])[1];
    return !!scheme && KINDS[type].schemes.includes(scheme.toLowerCase());
}

function duration(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value < 0) return null;
    if (value < 3600) return Math.max(1, Math.round(value / 60)) + ' min';
    if (value < 172800) return Math.round(value / 3600) + ' h';
    return Math.round(value / 86400) + ' days';
}

function bytes(value) {
    const number = Number(value);
    if (!Number.isFinite(number) || number < 0) return null;
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = number;
    let unit = 0;
    while (size >= 1024 && unit < units.length - 1) {
        size /= 1024;
        unit++;
    }
    return (size >= 100 || unit === 0 ? Math.round(size) : size.toFixed(1)) + ' ' + units[unit];
}

function count(value) {
    const number = Number(value);
    if (!Number.isFinite(number)) return null;
    return number >= 1e6 ? (number / 1e6).toFixed(1) + 'M' : number >= 1e4 ? Math.round(number / 1e3) + 'k' : String(number);
}

// A short reason for the browser. Driver messages can name hosts and internals, so they are never passed on.
function reason(error, timeoutMs) {
    const text = String(error && (error.code || error.codeName || error.name) || '') + ' ' + String(error && error.message || '');
    if (/MongoParseError|Invalid URL|ERR_INVALID_URL/i.test(text)) return 'Connection string not valid';
    if (/timed? ?out|ETIMEDOUT|Server selection/i.test(text)) return 'No answer in ' + Math.round(timeoutMs / 1000) + ' s';
    if (/ECONNREFUSED/i.test(text)) return 'Connection refused';
    if (/ENOTFOUND|EAI_AGAIN|querySrv/i.test(text)) return 'Host not found';
    if (/NOPERM/.test(text)) return 'Permission denied';
    if (/Authentication|WRONGPASS|NOAUTH|AuthenticationFailed/i.test(text)) return 'Sign-in refused';
    if (/certificate|TLS|SSL/i.test(text)) return 'TLS failed';
    return 'Connection failed';
}

function withTimeout(promise, timeoutMs) {
    let timer;
    return Promise.race([
        promise,
        new Promise((resolve, reject) => {
            timer = setTimeout(() => reject(Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })), timeoutMs);
        })
    ]).finally(() => clearTimeout(timer));
}

// ---------- MongoDB ----------
function connectMongo(connection, timeoutMs) {
    const { MongoClient } = require('mongodb');
    return new MongoClient(connection, {
        appName: 'omw-portal-health',
        maxPoolSize: 1,
        serverSelectionTimeoutMS: timeoutMs,
        connectTimeoutMS: timeoutMs,
        socketTimeoutMS: timeoutMs,
        // A replica set that has lost its primary still answers, so the pulse can say "no primary".
        readPreference: 'primaryPreferred',
        retryReads: false,
        retryWrites: false
    });
}

async function probeMongo(service, { timeoutMs, slowMs, now, connect = connectMongo }) {
    let client = null;
    try {
        client = connect(service.connection, timeoutMs);
        return await withTimeout((async () => {
            await client.connect();
            const admin = client.db('admin');
            const started = now();
            await admin.command({ ping: 1 });
            const latencyMs = Math.max(0, Math.round(now() - started));
            const hello = await admin.command({ hello: 1 });
            // buildInfo works for any signed-in user; serverStatus needs the clusterMonitor role and is optional.
            const build = await admin.command({ buildInfo: 1 }).catch(() => null);
            const server = await admin.command({ serverStatus: 1, repl: 0, metrics: 0, locks: 0, wiredTiger: 0, tcmalloc: 0 }).catch(() => null);

            const role = hello.msg === 'isdbgrid' ? 'Router' : hello.isWritablePrimary ? (hello.setName ? 'Primary' : 'Standalone')
                : hello.secondary ? 'Secondary' : 'Member';
            const connections = server && server.connections;
            const facts = [
                { label: 'Role', value: role },
                hello.msg === 'isdbgrid' ? { label: 'Cluster', value: 'Sharded' } : { label: 'Replica set', value: hello.setName || 'None' },
                { label: 'Connections', value: connections ? count(connections.current) + ' open' : '—' },
                { label: 'Up for', value: server ? duration(server.uptime) || '—' : '—' }
            ];
            let status = latencyMs > slowMs ? 'degraded' : 'up';
            let detail = null;
            if (hello.setName && !hello.isWritablePrimary) {
                status = 'degraded';
                detail = 'No primary';
            }
            return { status, latencyMs, detail, facts, version: build && build.version ? 'MongoDB ' + build.version : null };
        })(), timeoutMs + 500);
    } catch (error) {
        return { status: 'down', latencyMs: null, detail: reason(error, timeoutMs), facts: [], version: null };
    } finally {
        if (client) Promise.resolve().then(() => client.close()).catch(() => {});
    }
}

// ---------- Redis ----------
function parseInfo(text) {
    const info = {};
    String(text || '').split(/\r?\n/).forEach(line => {
        const index = line.indexOf(':');
        if (index > 0 && line[0] !== '#') info[line.slice(0, index)] = line.slice(index + 1).trim();
    });
    return info;
}

function connectRedis(connection, timeoutMs) {
    const { createClient } = require('redis');
    const client = createClient({
        url: connection,
        // One try per check: the next check is the retry.
        socket: { connectTimeout: timeoutMs, reconnectStrategy: false },
        // Only AUTH, PING and INFO are sent (no HELLO, CLIENT SETINFO or maintenance notices), so an ACL user
        // limited to those commands works.
        RESP: 2,
        disableClientInfo: true,
        maintNotifications: 'disabled'
    });
    // Errors also reject the pending command; this keeps them from being thrown as unhandled events.
    client.on('error', () => {});
    return client;
}

async function probeRedis(service, { timeoutMs, slowMs, now, connect = connectRedis }) {
    let client = null;
    try {
        client = connect(service.connection, timeoutMs);
        return await withTimeout((async () => {
            await client.connect();
            const started = now();
            await client.ping();
            const latencyMs = Math.max(0, Math.round(now() - started));
            const info = parseInfo(await client.info());

            const used = Number(info.used_memory);
            const max = Number(info.maxmemory);
            const hits = Number(info.keyspace_hits);
            const misses = Number(info.keyspace_misses);
            const lookups = hits + misses;
            const memoryFull = max > 0 && used / max;
            const facts = [
                { label: 'Role', value: info.role === 'master' ? 'Primary' : info.role ? 'Replica' : '—' },
                { label: 'Memory', value: max > 0 ? Math.round(memoryFull * 100) + '% of ' + bytes(max) : bytes(used) || '—' },
                { label: 'Hit rate', value: lookups > 0 ? (hits / lookups * 100).toFixed(1) + '%' : '—' },
                { label: 'Clients', value: count(info.connected_clients) || '—' }
            ];
            let status = latencyMs > slowMs ? 'degraded' : 'up';
            let detail = null;
            if (memoryFull >= 0.9) {
                status = 'degraded';
                detail = 'Memory ' + Math.round(memoryFull * 100) + '% full';
            }
            if (info.role && info.role !== 'master' && info.master_link_status === 'down') {
                status = 'degraded';
                detail = 'Replica lost its primary';
            }
            return { status, latencyMs, detail, facts, version: info.redis_version ? 'Redis ' + info.redis_version : null };
        })(), timeoutMs + 500);
    } catch (error) {
        return { status: 'down', latencyMs: null, detail: reason(error, timeoutMs), facts: [], version: null };
    } finally {
        if (client) Promise.resolve().then(() => client.destroy()).catch(() => {});
    }
}

module.exports = { KINDS, hostsOf, schemeOk, parseInfo, reason, probeMongo, probeRedis, mongodb: probeMongo, redis: probeRedis };
