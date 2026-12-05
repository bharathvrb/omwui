(function(window, angular) {
    'use strict';
    window.__authError = null;
    window.__localAuth = { enabled: false, authenticated: false, user: null, expiresAt: null };
    window.__localAuthError = null;
    window.__ssoAuth = { enabled: false, authenticated: false, user: null, expiresAt: null };

    function boot() {
        angular.bootstrap(document.documentElement, ['omwPortal']);
    }

    function initializeLocalSession() {
        var abort = new window.AbortController();
        var timeout = window.setTimeout(function() { abort.abort(); }, 5000);
        return window.fetch('/auth/local/session', { credentials: 'same-origin', cache: 'no-store', signal: abort.signal }).then(function(response) {
            if (response.status === 404) return null;
            if (!response.ok) throw new Error('Local session lookup failed.');
            return response.json();
        }).then(function(session) {
            if (!session) return;
            if (typeof session.enabled !== 'boolean' || typeof session.authenticated !== 'boolean' ||
                (session.authenticated && (!session.enabled || !session.user || typeof session.user.username !== 'string' ||
                    !Number.isFinite(session.expiresAt)))) {
                throw new Error('Local session response was invalid.');
            }
            window.__localAuth = session;
        }).catch(function(error) {
            window.__localAuthError = 'Local sign-in could not be initialized. Reload the page or check that the server is running.';
            console.error('Local session initialization failed:', error.name);
        }).finally(function() {
            window.clearTimeout(timeout);
        });
    }

    // The server verifies identity during the OAuth code exchange (see sso-auth.js) and keeps the
    // result in an HTTP-only cookie session, the same way local sign-in does. There is no browser-side
    // MSAL library or redirect handling left to do here; we just read back what the server decided.
    function initializeSsoSession() {
        var abort = new window.AbortController();
        var timeout = window.setTimeout(function() { abort.abort(); }, 5000);
        return window.fetch('/auth/sso/session', { credentials: 'same-origin', cache: 'no-store', signal: abort.signal }).then(function(response) {
            if (response.status === 404) return null;
            if (!response.ok) throw new Error('SSO session lookup failed.');
            return response.json();
        }).then(function(session) {
            if (!session) return;
            if (typeof session.enabled !== 'boolean' || typeof session.authenticated !== 'boolean' ||
                (session.authenticated && (!session.enabled || !session.user || typeof session.user.username !== 'string' ||
                    !Number.isFinite(session.expiresAt)))) {
                throw new Error('SSO session response was invalid.');
            }
            window.__ssoAuth = session;
        }).catch(function(error) {
            window.__authError = 'Single sign-on could not start. Reload the page to try again, or contact your administrator.';
            console.error('SSO session initialization failed:', error.name);
        }).finally(function() {
            window.clearTimeout(timeout);
        });
    }

    Promise.all([initializeSsoSession(), initializeLocalSession()]).then(function() {
        boot();
    });
}(window, window.angular));
