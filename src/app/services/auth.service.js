'use strict';

// Sign-in state. The server decides who is signed in (SSO through Microsoft Entra ID, or a team username
// and password) and keeps it in an HttpOnly cookie; bootstrap.js reads that answer before the app starts.
angular.module('omwPortal')
    .factory('AuthService', ['$q', '$window', '$location', '$http', function($q, $window, $location, $http) {
        var ssoSession = $window.__ssoAuth || { enabled: false, authenticated: false };
        var localSession = $window.__localAuth || { enabled: false, authenticated: false };
        var mode = localSession.authenticated ? 'local' : 'sso';
        var expired = false;
        // Pages a sign-in may return to. Keep in step with RETURN_URL in sso-auth.js.
        var RETURN_URL = /^\/(?:home|tools(?:\/[a-z0-9-]{1,40})?|production|github)(?:\?.*)?$/;
        var DEFAULT_PAGE = '/home';

        function active(session) {
            return session.authenticated && session.user && session.expiresAt > Date.now();
        }

        function getUser() {
            if (expired) return null;
            if (mode === 'local') return active(localSession) ? localSession.user : null;
            return active(ssoSession) ? ssoSession.user : null;
        }

        function validReturnUrl(url) {
            return typeof url === 'string' && url.length <= 2048 && !/[\\#]/.test(url) && RETURN_URL.test(url);
        }

        function requireLogin(reason) {
            expired = true;
            var destination = $location.path() === '/login' ? $location.search().returnTo : $location.url();
            var query = {};
            if (validReturnUrl(destination)) query.returnTo = destination;
            if (reason) query.reason = reason;
            $location.path('/login').search(query).replace();
        }

        function ssoLoginUrl(returnTo) {
            return '/auth/sso/login' + (returnTo ? '?returnTo=' + encodeURIComponent(returnTo) : '');
        }

        function getReturnUrl() {
            var target = $location.search().returnTo;
            return validReturnUrl(target) ? target : DEFAULT_PAGE;
        }

        return {
            getUser: getUser,
            isAuthenticated: function() { return !!getUser(); },
            isSsoConfigured: function() { return ssoSession.enabled === true; },
            isLocalLoginEnabled: function() { return localSession.enabled === true; },
            getInitializationError: function() { return $window.__authError; },
            getLocalInitializationError: function() { return $window.__localAuthError; },
            validReturnUrl: validReturnUrl,
            getReturnUrl: getReturnUrl,
            requireLogin: requireLogin,
            ssoLoginUrl: ssoLoginUrl,
            // Full-page redirect: the server builds the Entra ID authorize URL and finishes the code exchange itself.
            login: function() {
                if (ssoSession.enabled !== true) {
                    return $q.reject(new Error('Single sign-on is not configured on this server.'));
                }
                $window.location.assign(ssoLoginUrl(getReturnUrl()));
                return $q.when();
            },
            loginLocal: function(username, password) {
                if (localSession.enabled !== true) {
                    return $q.reject({ data: { message: 'Team account sign-in is not enabled on this server.' } });
                }
                return $http.post('/auth/local/login', { username: username, password: password }).then(function(response) {
                    var session = response.data;
                    if (!session || !session.authenticated || !session.user || typeof session.user.username !== 'string' ||
                        !Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now()) {
                        return $q.reject({ data: { message: 'The server did not start a valid session.' } });
                    }
                    localSession = session;
                    mode = 'local';
                    expired = false;
                    return session.user;
                });
            },
            logout: function() {
                var local = mode === 'local';
                return $http.post(local ? '/auth/local/logout' : '/auth/sso/logout', {}).then(function() {
                    if (local) {
                        localSession = { enabled: localSession.enabled, authenticated: false, user: null, expiresAt: null };
                    } else {
                        ssoSession = { enabled: ssoSession.enabled, authenticated: false, user: null, expiresAt: null };
                    }
                    requireLogin('signed-out');
                });
            }
        };
    }]);
