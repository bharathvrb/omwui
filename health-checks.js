'use strict';

const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');

// Production pulse: the server checks each service listed in health-checks.json and the home page shows
// the result. Checks run on demand (when a signed-in person asks and the last result is older than the
// interval), so nothing is called while nobody is looking. The browser never calls a service itself.
const MAX_SERVICES = 50;
const MAX_BODY_BYTES = 16 * 1024;
const HISTORY = 30;
const ID = /^[a-z0-9][a-z0-9-]{0,47}$/;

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
function parseServices(list, { allowHttp = false, warn = console.warn } = {}) {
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
            group: text(entry.group, 40) || 'Services',
            environment: text(entry.environment, 24) || 'Production',
            dashboardUrl: /^https:\/\//.test(entry.dashboardUrl || '') ? entry.dashboardUrl : null,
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
                done({ status, httpStatus: code, detail: status === 'down' ? 'HTTP ' + code : null });
            });
        });
        request.on('timeout', () => {
            request.destroy();
            done({ status: 'down', httpStatus: null, detail: 'No answer in ' + Math.round(timeoutMs / 1000) + ' s' });
        });
        request.on('error', error => done({ status: 'down', httpStatus: null, detail: error.code || 'Connection failed' }));
    });
}

function createHealthChecks(options = {}) {
    const environment = options.environment || process.env;
    const now = options.now || Date.now;
    const warn = options.warn || console.warn;
    const services = options.services ? parseServices(options.services, { allowHttp: !!options.allowHttp, warn }) :
        loadServices(options.file, { allowHttp: environment.OMW_HEALTH_ALLOW_HTTP === 'true', warn });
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
            running = Promise.all(services.map(service => probe(service, { ...settings, now }).then(result => {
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
                const up = list.filter(item => item.status !== 'down').length;
                return {
                    id: service.id,
                    name: service.name,
                    group: service.group,
                    environment: service.environment,
                    host: service.url.host,
                    dashboardUrl: service.dashboardUrl,
                    status: latest ? latest.status : 'unknown',
                    latencyMs: latest ? latest.latencyMs : null,
                    httpStatus: latest ? latest.httpStatus : null,
                    detail: latest ? latest.detail : null,
                    availability: list.length ? Math.round(up / list.length * 1000) / 10 : null,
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
