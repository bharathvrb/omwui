'use strict';

const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const dataStores = require('./data-store-probes');

// Production pulse: the server checks each service listed in health-checks.json and the home page shows
// the result. Checks run on demand (when a signed-in person asks and the last result is older than the
// interval), so nothing is called while nobody is looking. The browser never calls a service itself.
//
// An entry is one of three types:
//   http (the default)  a health URL, such as Spring Boot's /actuator/health
//   mongodb, redis      a data store; "connection" names the environment variable that holds its connection
//                       string (with the monitoring user's password), set with `cf set-env`, never in the file
const MAX_SERVICES = 50;
const MAX_BODY_BYTES = 16 * 1024;
const HISTORY = 30;
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const ENV_NAME = /^[A-Z][A-Z0-9_]{2,63}$/;
const TYPES = { http: 'HTTP', mongodb: dataStores.KINDS.mongodb.label, redis: dataStores.KINDS.redis.label };

function json(res, status, value) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(value));
}

function text(value, max) {
    return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;
}

function positive(value, fallback, min, max) {
    const number = Number(value);
    return Number.isFinite(number) && number >= min && number <= max ? number : fallback;
}

// Validates the list once at startup. A bad entry is skipped with a warning; the rest still run.
function parseServices(list, { allowHttp = false, warn = console.warn, environment = process.env } = {}) {
    if (!Array.isArray(list)) {
        if (list !== undefined) warn('[health] health-checks.json must hold an array of services; none are checked.');
        return [];
    }
    const seen = new Set();
    const services = [];
    list.forEach((entry, index) => {
        const where = '[health] Entry ' + (index + 1) + ': ';
        if (services.length >= MAX_SERVICES) {
            return warn(where + 'skipped, at most ' + MAX_SERVICES + ' services are checked.');
        }
        if (!entry || typeof entry !== 'object') return warn(where + 'skipped, not an object.');
        const id = typeof entry.id === 'string' && ID.test(entry.id) ? entry.id : null;
        const name = text(entry.name, 60);
        const type = entry.type === undefined ? 'http' : entry.type;
        if (!TYPES[type]) return warn(where + 'skipped, type must be http, mongodb or redis.');
        if (type !== 'http') {
            const variable = typeof entry.connection === 'string' && ENV_NAME.test(entry.connection) ? entry.connection : null;
            if (!id || !name || !variable) {
                return warn(where + 'skipped, a ' + type + ' entry needs an id (a-z, 0-9, -), a name and "connection": ' +
                    'the NAME of an environment variable (A-Z, 0-9, _) that holds the connection string.');
            }
            if (seen.has(id)) return warn(where + 'skipped, the id "' + id + '" is used twice.');
            const connection = environment[variable];
            let missing = null;
            if (!connection) missing = 'Set ' + variable + ' on the server';
            else if (!dataStores.schemeOk(type, connection)) missing = variable + ' is not a ' + TYPES[type] + ' connection string';
            if (missing) warn(where + id + ': ' + missing + '; it shows as not connected.');
            seen.add(id);
            services.push({
                id,
                name,
                type,
                group: text(entry.group, 40) || 'Data stores',
                environment: text(entry.environment, 24) || 'Production',
                dashboardUrl: /^https:\/\//.test(entry.dashboardUrl || '') ? entry.dashboardUrl : null,
                host: missing ? null : dataStores.hostsOf(connection),
                connection: missing ? null : connection,
                missing
            });
            return;
        }
        let url = null;
        try {
            const parsed = new URL(entry.url);
            if ((parsed.protocol === 'https:' || (allowHttp && parsed.protocol === 'http:')) && !parsed.username && !parsed.password) {
                url = parsed;
            }
        } catch (error) {
            url = null;
        }
        if (!id || !name || !url) {
            return warn(where + 'skipped, it needs an id (a-z, 0-9, -), a name and an ' +
                (allowHttp ? 'http(s)' : 'https') + ' url without credentials.');
        }
        if (seen.has(id)) return warn(where + 'skipped, the id "' + id + '" is used twice.');
        seen.add(id);
        services.push({
            id,
            name,
            type,
            group: text(entry.group, 40) || 'Services',
            environment: text(entry.environment, 24) || 'Production',
            dashboardUrl: /^https:\/\//.test(entry.dashboardUrl || '') ? entry.dashboardUrl : null,
            host: url.host,
            url
        });
    });
    return services;
}

function loadServices(file, options) {
    let raw;
    try {
        raw = fs.readFileSync(file, 'utf8');
    } catch (error) {
        if (error.code === 'ENOENT') return [];
        throw error;
    }
    try {
        return parseServices(JSON.parse(raw), options);
    } catch (error) {
        (options && options.warn || console.warn)('[health] ' + file + ' is not valid JSON; no services are checked.');
        return [];
    }
}

// Spring Boot style bodies ({"status":"UP"}) can say a service is down even with HTTP 200.
function bodyStatus(body) {
    try {
        const value = JSON.parse(body);
        const status = String(value && value.status || '').toUpperCase();
        if (['UP', 'OK', 'PASS', 'HEALTHY'].includes(status)) return 'up';
        if (['DOWN', 'FAIL', 'OUT_OF_SERVICE', 'UNHEALTHY'].includes(status)) return 'down';
        if (['WARN', 'DEGRADED'].includes(status)) return 'degraded';
    } catch (error) {
        // Not JSON: the HTTP status decides.
    }
    return null;
}

function probe(service, { timeoutMs, slowMs, now }) {
    return new Promise(resolve => {
        const started = now();
        const client = service.url.protocol === 'https:' ? https : http;
        let settled = false;
        function done(result) {
            if (settled) return;
            settled = true;
            resolve({ at: now(), latencyMs: Math.max(0, Math.round(now() - started)), ...result });
        }
        const request = client.get(service.url, {
            headers: { Accept: 'application/json, text/plain;q=0.9, */*;q=0.5', 'User-Agent': 'omw-portal-health/1.0' },
            timeout: timeoutMs
        }, response => {
            const chunks = [];
            let size = 0;
            response.on('data', chunk => {
                size += chunk.length;
                if (size <= MAX_BODY_BYTES) chunks.push(chunk);
            });
            response.on('error', () => done({ status: 'down', httpStatus: response.statusCode, detail: 'Response failed' }));
            response.on('end', () => {
                const code = response.statusCode;
                const reported = bodyStatus(Buffer.concat(chunks).toString('utf8'));
                let status = code >= 200 && code < 400 ? 'up' : 'down';
                if (status === 'up' && reported) status = reported;
                const latency = now() - started;
                if (status === 'up' && latency > slowMs) status = 'degraded';
                done({ status, httpStatus: code, detail: status === 'down' ? 'HTTP ' + code : null, facts: [{ label: 'HTTP', value: String(code) }] });
            });
        });
        request.on('timeout', () => {
            request.destroy();
            done({ status: 'down', httpStatus: null, detail: 'No answer in ' + Math.round(timeoutMs / 1000) + ' s' });
        });
        request.on('error', error => done({ status: 'down', httpStatus: null, detail: error.code || 'Connection failed' }));
    });
}

// Runs the check for one service. Data store probes can be swapped in tests (options.probes).
function check(service, settings, probes) {
    if (service.type === 'http') return probe(service, settings);
    if (service.missing) return Promise.resolve({ at: settings.now(), status: 'unknown', latencyMs: null, detail: service.missing, facts: [] });
    return Promise.resolve()
        .then(() => (probes[service.type] || dataStores[service.type])(service, settings))
        .catch(() => ({ status: 'down', latencyMs: null, detail: 'Check failed', facts: [] }))
        .then(result => ({ at: settings.now(), ...result }));
}

function createHealthChecks(options = {}) {
    const environment = options.environment || process.env;
    const now = options.now || Date.now;
    const warn = options.warn || console.warn;
    const probes = options.probes || {};
    const services = options.services ? parseServices(options.services, { allowHttp: !!options.allowHttp, warn, environment }) :
        loadServices(options.file, { allowHttp: environment.OMW_HEALTH_ALLOW_HTTP === 'true', warn, environment });
    const settings = {
        intervalMs: positive(options.intervalSeconds || environment.OMW_HEALTH_INTERVAL_SECONDS, 60, 15, 3600) * 1000,
        timeoutMs: positive(options.timeoutMs || environment.OMW_HEALTH_TIMEOUT_MS, 5000, 500, 30000),
        slowMs: positive(options.slowMs || environment.OMW_HEALTH_SLOW_MS, 1500, 50, 30000)
    };
    const history = new Map(services.map(service => [service.id, []]));
    let checkedAt = null;
    let running = null;

    function refresh() {
        if (!running) {
            running = Promise.all(services.map(service => check(service, { ...settings, now }, probes).then(result => {
                const list = history.get(service.id);
                list.push(result);
                if (list.length > HISTORY) list.shift();
            }))).then(() => {
                checkedAt = now();
            }).finally(() => {
                running = null;
            });
        }
        return running;
    }

    function snapshot() {
        return {
            configured: services.length > 0,
            checkedAt,
            intervalSeconds: settings.intervalMs / 1000,
            services: services.map(service => {
                const list = history.get(service.id);
                const latest = list[list.length - 1] || null;
                // Checks that could not run (no connection string) count neither way.
                const known = list.filter(item => item.status !== 'unknown');
                const up = known.filter(item => item.status !== 'down').length;
                return {
                    id: service.id,
                    name: service.name,
                    type: service.type,
                    kind: TYPES[service.type],
                    group: service.group,
                    environment: service.environment,
                    host: service.host,
                    dashboardUrl: service.dashboardUrl,
                    status: latest ? latest.status : 'unknown',
                    latencyMs: latest ? latest.latencyMs : null,
                    httpStatus: latest && latest.httpStatus !== undefined ? latest.httpStatus : null,
                    detail: latest ? latest.detail : service.missing || null,
                    // What the server measured, as label/value pairs (HTTP code; role, memory, connections…).
                    facts: latest && Array.isArray(latest.facts) ? latest.facts : [],
                    version: latest && latest.version || null,
                    availability: known.length ? Math.round(up / known.length * 1000) / 10 : null,
                    history: list.map(item => ({ at: item.at, status: item.status, latencyMs: item.latencyMs }))
                };
            })
        };
    }

    async function current(force) {
        const age = checkedAt === null ? Infinity : now() - checkedAt;
        // A manual refresh is honoured at most every 10 seconds, so a busy button cannot flood the services.
        const wanted = force && age >= 10000;
        if (services.length && (age >= settings.intervalMs || wanted)) {
            // The first answer and a manual refresh wait for real results; a scheduled one answers at once.
            const pending = refresh();
            if (checkedAt === null || wanted) await pending;
        }
        return snapshot();
    }

    function healthChecks(req, res) {
        const pathname = req.url.split('?')[0];
        if (pathname !== '/api/health') {
            return res.emit('next');
        }
        if (req.method !== 'GET') {
            res.setHeader('Allow', 'GET');
            return json(res, 405, { message: 'Method not allowed.' });
        }
        if (!options.getUser || !options.getUser(req)) {
            return json(res, 401, { message: 'Sign in to see production health.' });
        }
        const force = /(?:^|&)refresh=1(?:&|$)/.test(req.url.split('?')[1] || '');
        current(force).then(value => json(res, 200, value), error => {
            console.error('[health] Check failed: ' + error.message);
            json(res, 500, { message: 'Health checks could not run.' });
        });
    }

    healthChecks.current = current;
    return healthChecks;
}

module.exports = createHealthChecks;
module.exports.parseServices = parseServices;
module.exports.bodyStatus = bodyStatus;
