'use strict';

const crypto = require('node:crypto');
const https = require('node:https');
const { isLocalRequest, publicOrigin, isSecure } = require('./local-auth');

const SESSION_COOKIE = 'omw_sso_session';
const STATE_COOKIE = 'omw_sso_state';
const SESSION_SECONDS = 3600;
const STATE_SECONDS = 600;
const MAX_ENTRIES = 256;
const MAX_TOKEN_RESPONSE_BYTES = 64 * 1024;
const SCOPE = 'openid profile email User.Read';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Same shape server.js's loadProperties ignores, plus the reference app's literal placeholder text.
const PLACEHOLDER = /^<.*>$|^REPLACE_WITH_SECRET_VALUE_FROM_AZURE_PORTAL$/;
// Same shape as AuthService.validReturnUrl() in src/app/services/auth.service.js.
// Portal pages a sign-in may return to. Add new top-level pages here and in auth.service.js.
const RETURN_URL = /^\/(?:home|tools(?:\/[a-z0-9-]{1,40})?|production|github)(?:\?.*)?$/;

function validReturnUrl(url) {
    if (typeof url !== 'string' || url.length > 2048 || /[\\#]/.test(url)) {
        return false;
    }
    return RETURN_URL.test(url);
}

// Mirrors the old sso-identity.js configuration guard, but for the confidential-client secret too.
// Logs loudly (like the reference server.js) only when sign-in was actually attempted to be configured.
function ssoConfiguration(environment) {
    const clientId = environment.AZURE_CLIENT_ID;
    const tenantId = environment.AZURE_TENANT_ID;
    const secret = environment.AZURE_CLIENT_SECRET;
    const idsPresent = UUID.test(clientId || '') && UUID.test(tenantId || '');
    const secretOk = typeof secret === 'string' && secret.length > 0 && secret.length <= 4096 && !PLACEHOLDER.test(secret);
    if (idsPresent && !secretOk) {
        console.error('[SSO] AZURE_CLIENT_SECRET is not set or still has a placeholder value.');
        console.error('[SSO] Single sign-on will fail. Set the real secret with `cf set-env` (never in manifest.yml).');
    }
    return idsPresent && secretOk ? { clientId, tenantId, secret } : null;
}

// Redirect URI must be the bare origin root (no path), matching what must be registered in Entra
// (see CF_DEPLOY.md). Prefers an explicit override, then the platform/public origin, then the request host.
function redirectUri(request, environment, external) {
    if (environment.AZURE_REDIRECT_URI) {
        return environment.AZURE_REDIRECT_URI;
    }
    if (external) {
        return external.origin + '/';
    }
    const protocol = request.socket.encrypted ? 'https:' : 'http:';
    return protocol + '//' + request.headers.host + '/';
}

function json(res, status, value) {
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.end(JSON.stringify(value));
}

function redirect(res, location, cookies) {
    if (cookies) {
        res.setHeader('Set-Cookie', cookies);
    }
    res.statusCode = 302;
    res.setHeader('Location', location);
    res.setHeader('Cache-Control', 'no-store');
    res.end();
}

function cookie(req, name, token, maxAge, sameSite) {
    return name + '=' + token + '; Path=/; Max-Age=' + maxAge +
        '; HttpOnly; SameSite=' + sameSite + (isSecure(req) ? '; Secure' : '');
}

// The session cookie never leaves this origin, so Strict matches local-auth's convention. The state
// cookie must survive Azure's cross-site top-level redirect back to us, so it needs Lax instead.
function sessionCookie(req, token, maxAge) {
    return cookie(req, SESSION_COOKIE, token, maxAge, 'Strict');
}

function stateCookie(req, value, maxAge) {
    return cookie(req, STATE_COOKIE, value, maxAge, 'Lax');
}

function readCookie(req, name) {
    const values = (req.headers.cookie || '').split(';')
        .map(part => part.trim())
        .filter(part => part.startsWith(name + '='))
        .map(part => part.slice(name.length + 1));
    return values.length === 1 ? values[0] : null;
}

function sessionHash(req) {
    const token = readCookie(req, SESSION_COOKIE);
    return token && /^[A-Za-z0-9_-]{43}$/.test(token) ?
        crypto.createHash('sha256').update(token).digest('hex') : null;
}

function tokenRequest(tenantId, body) {
    return new Promise((resolve, reject) => {
        const payload = body.toString();
        const request = https.request({
            hostname: 'login.microsoftonline.com',
            path: '/' + encodeURIComponent(tenantId) + '/oauth2/v2.0/token',
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'Content-Length': Buffer.byteLength(payload)
            }
        }, response => {
            let size = 0;
            const chunks = [];
            response.on('data', chunk => {
                size += chunk.length;
                if (size > MAX_TOKEN_RESPONSE_BYTES) {
                    request.destroy();
                    reject(new Error('Token response too large'));
                } else {
                    chunks.push(chunk);
                }
            });
            response.on('error', reject);
            response.on('end', () => {
                try {
                    resolve({ status: response.statusCode, body: JSON.parse(Buffer.concat(chunks).toString('utf8')) });
                } catch (error) {
                    reject(new Error('Invalid token endpoint response'));
                }
            });
        });
        request.on('error', reject);
        request.setTimeout(10000, () => request.destroy(new Error('Token request timed out')));
        request.end(payload);
    });
}

async function exchangeCode(config, code, uri) {
    const body = new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.secret,
        code,
        redirect_uri: uri,
        grant_type: 'authorization_code',
        scope: SCOPE
    });
    const result = await tokenRequest(config.tenantId, body);
    if (result.status < 200 || result.status >= 300 || !result.body || result.body.error) {
        const reason = (result.body && (result.body.error_description || result.body.error)) || ('HTTP ' + result.status);
        throw new Error('Token exchange failed: ' + reason);
    }
    return result.body;
}

// Trusted because it comes straight from Microsoft's token endpoint over TLS to this server (never
// forwarded through the browser), so no separate JWT signature check is needed, unlike a bearer token.
function userFromIdToken(idToken) {
    try {
        const payload = JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString('utf8'));
        return {
            id: payload.oid || payload.sub || 'sso-user',
            username: payload.preferred_username || payload.email || payload.upn || 'SSO User',
            name: payload.name || payload.preferred_username || 'SSO User',
            authType: 'sso'
        };
    } catch (error) {
        console.warn('[SSO] Could not decode id_token: ' + error.message);
        return { id: 'sso-user', username: 'SSO User', name: 'SSO User', authType: 'sso' };
    }
}

function createSsoAuth(options = {}) {
    const environment = options.environment || process.env;
    const config = ssoConfiguration(environment);
    const now = options.now || Date.now;
    const sessions = new Map();

    function cleanup() {
        const timestamp = now();
        for (const [hash, entry] of sessions) {
            if (entry.expiresAt <= timestamp) {
                sessions.delete(hash);
            }
        }
    }

    function state(expiresAt = null, user = null) {
        return {
            enabled: !!config,
            authenticated: expiresAt !== null,
            user: expiresAt === null ? null : user,
            expiresAt
        };
    }

    function session(req) {
        cleanup();
        const entry = sessions.get(sessionHash(req));
        return entry && entry.expiresAt > now() ? entry : null;
    }

    function external() {
        return publicOrigin();
    }

    function login(req, res, query) {
        if (!config) {
            return json(res, 404, { message: 'Single sign-on is not configured on this server.' });
        }
        const returnTo = validReturnUrl(query.returnTo) ? query.returnTo : '';
        const stateToken = crypto.randomBytes(16).toString('hex');
        const value = stateToken + '.' + Buffer.from(returnTo, 'utf8').toString('base64url');
        const uri = redirectUri(req, environment, external());
        const authorizeUrl = 'https://login.microsoftonline.com/' + encodeURIComponent(config.tenantId) +
            '/oauth2/v2.0/authorize?' + new URLSearchParams({
                client_id: config.clientId,
                response_type: 'code',
                redirect_uri: uri,
                scope: SCOPE,
                response_mode: 'query',
                state: stateToken
            }).toString();
        redirect(res, authorizeUrl, [stateCookie(req, value, STATE_SECONDS)]);
    }

    function logout(req, res) {
        const hash = sessionHash(req);
        if (hash) {
            sessions.delete(hash);
        }
        res.setHeader('Set-Cookie', sessionCookie(req, '', 0));
        json(res, 200, state());
    }

    async function callback(req, res, query) {
        const clearState = stateCookie(req, '', 0);
        if (!config) {
            return redirect(res, '/login?reason=sso-unavailable', [clearState]);
        }
        if (query.error) {
            console.error('[SSO] Azure AD error: ' + query.error + ' - ' + (query.error_description || ''));
            return redirect(res, '/login?reason=sso-failed', [clearState]);
        }
        const code = query.code;
        if (typeof code !== 'string' || !code.length || code.length > 8192) {
            return redirect(res, '/login?reason=sso-failed', [clearState]);
        }
        const cookieValue = readCookie(req, STATE_COOKIE) || '';
        const dot = cookieValue.indexOf('.');
        const cookieState = dot === -1 ? cookieValue : cookieValue.slice(0, dot);
        const returnToEncoded = dot === -1 ? '' : cookieValue.slice(dot + 1);
        const queryState = typeof query.state === 'string' ? query.state : '';
        const validState = !!cookieState && cookieState.length === queryState.length &&
            crypto.timingSafeEqual(Buffer.from(cookieState), Buffer.from(queryState));
        if (!validState) {
            console.error('[SSO] State mismatch on callback; rejecting to stop cross-site request forgery.');
            return redirect(res, '/login?reason=sso-failed', [clearState]);
        }
        let returnTo = '/home';
        try {
            const decoded = Buffer.from(returnToEncoded, 'base64url').toString('utf8');
            if (validReturnUrl(decoded)) {
                returnTo = decoded;
            }
        } catch (error) {
            // Keep the default destination for a malformed cookie value.
        }
        const uri = redirectUri(req, environment, external());
        let tokenResponse;
        try {
            tokenResponse = await exchangeCode(config, code, uri);
        } catch (error) {
            console.error('[SSO] ' + error.message);
            return redirect(res, '/login?reason=sso-failed', [clearState]);
        }
        const user = userFromIdToken(tokenResponse.id_token);
        cleanup();
        if (sessions.size >= MAX_ENTRIES) {
            sessions.delete(sessions.keys().next().value);
        }
        const token = crypto.randomBytes(32).toString('base64url');
        const hash = crypto.createHash('sha256').update(token).digest('hex');
        const expiresAt = now() + SESSION_SECONDS * 1000;
        sessions.set(hash, { expiresAt, user });
        console.log('[SSO] Sign-in successful for ' + user.username);
        redirect(res, returnTo, [clearState, sessionCookie(req, token, SESSION_SECONDS)]);
    }

    function ssoAuth(req, res) {
        const request = req.request || req;
        const response = res.response || res;
        const pathname = request.url.split('?')[0];
        let query;
        try {
            query = Object.fromEntries(new URL(request.url, 'http://ssoauth.invalid').searchParams);
        } catch (error) {
            query = {};
        }

        // Azure redirects back to the bare root with ?code= or ?error=; must run before the SPA fallback.
        if (pathname === '/' && request.method === 'GET' && (query.code !== undefined || query.error !== undefined)) {
            req.buffer = false;
            callback(request, response, query).catch(error => {
                console.error('[SSO] Callback failed: ' + error.message);
                if (!response.headersSent) {
                    redirect(response, '/login?reason=sso-failed');
                }
            });
            return;
        }

        if (pathname !== '/auth/sso' && !pathname.startsWith('/auth/sso/')) {
            return res.emit('next');
        }
        req.buffer = false;

        const method = {
            '/auth/sso/login': 'GET',
            '/auth/sso/session': 'GET',
            '/auth/sso/logout': 'POST'
        }[pathname];
        if (!method) {
            return json(response, 404, { message: 'Not found.' });
        }
        // The callback above is the one SSO request that legitimately arrives cross-site; everything
        // else is the same-origin/loopback browser request local-auth already protects.
        if (!isLocalRequest(request)) {
            return json(response, 403, { message: 'Single sign-on request is not allowed.' });
        }
        if (request.method !== method) {
            response.setHeader('Allow', method);
            return json(response, 405, { message: 'Method not allowed.' });
        }
        if (pathname === '/auth/sso/login') {
            return login(request, response, query);
        }
        if (pathname === '/auth/sso/logout') {
            return logout(request, response);
        }
        const entry = session(request);
        return json(response, 200, state(entry ? entry.expiresAt : null, entry ? entry.user : null));
    }

    ssoAuth.getUser = function(req) {
        const request = req.request || req;
        if (!config || !isLocalRequest(request)) {
            return null;
        }
        const entry = session(request);
        return entry ? entry.user : null;
    };

    return ssoAuth;
}

module.exports = createSsoAuth;
module.exports.validReturnUrl = validReturnUrl;
