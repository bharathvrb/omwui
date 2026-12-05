'use strict';

angular.module('omwPortal', ['ngRoute'])
    .config(['$routeProvider', '$httpProvider', '$compileProvider', function($routeProvider, $httpProvider, $compileProvider) {
        $compileProvider.debugInfoEnabled(false);
        $routeProvider
            .when('/login', { templateUrl: 'app/components/login/login.html', controller: 'LoginCtrl', title: 'Sign in' })
            .when('/home', { templateUrl: 'app/components/home/home.html', controller: 'HomeCtrl', title: 'Home', reloadOnSearch: false })
            .when('/', { redirectTo: '/home' })
            .otherwise({ redirectTo: '/home' });
        $httpProvider.interceptors.push('SessionInterceptor');
    }])
    // Counts the portal's own API calls for the progress bar, and sends the person to sign-in when the
    // server says the session has ended.
    .factory('SessionInterceptor', ['$injector', '$q', function($injector, $q) {
        function isApi(config) {
            return config && typeof config.url === 'string' && config.url.indexOf('/api/') === 0;
        }
        function track(config, step) {
            if (!isApi(config) || (step < 0 && !config.omwTracked)) return;
            var root = $injector.get('$rootScope');
            root.pendingRequests = Math.max(0, (root.pendingRequests || 0) + step);
            config.omwTracked = step > 0;
        }
        return {
            request: function(config) { track(config, 1); return config; },
            response: function(response) { track(response.config, -1); return response; },
            responseError: function(error) {
                track(error && error.config, -1);
                if (error && error.status === 401 && isApi(error.config)) {
                    $injector.get('AuthService').requireLogin('session-expired');
                }
                return $q.reject(error);
            }
        };
    }])
    .run(['$rootScope', '$location', '$timeout', '$window', 'AuthService', function($rootScope, $location, $timeout, $window, AuthService) {
        var config = $window.APP_CONFIG || {};
        var toastTimer = null;
        $rootScope.appReady = true;
        $rootScope.pendingRequests = 0;
        $rootScope.team = config.team || { name: 'Orion Middleware', tagline: 'Integration Hub' };
        $rootScope.supportUrl = /^https:\/\//.test(config.supportUrl || '') ? config.supportUrl : null;
        $rootScope.shortcutKey = /Mac|iPhone|iPad/.test($window.navigator.platform || '') ? '⌘' : 'Ctrl';

        // Theme: light, dark or follow the system. theme.js applies it before the page paints.
        $rootScope.themeOptions = [
            { value: 'light', label: 'Light', icon: 'bi-sun' },
            { value: 'dark', label: 'Dark', icon: 'bi-moon-stars' },
            { value: 'system', label: 'System', icon: 'bi-circle-half' }
        ];
        $rootScope.themePreference = $window.OmwTheme ? $window.OmwTheme.getPreference() : 'system';
        $rootScope.setTheme = function(value) {
            $rootScope.themePreference = value;
            if ($window.OmwTheme) $window.OmwTheme.setPreference(value);
        };
        $rootScope.cycleTheme = function() {
            var order = ['light', 'dark', 'system'];
            $rootScope.setTheme(order[(order.indexOf($rootScope.themePreference) + 1) % order.length]);
        };
        $rootScope.themeIcon = function() {
            return { light: 'bi-sun', dark: 'bi-moon-stars', system: 'bi-circle-half' }[$rootScope.themePreference] || 'bi-circle-half';
        };

        // The toast is a popover so it shows above an open dialog (both live in the browser's top layer).
        function toastElement() { return $window.document.querySelector('.omw-toast'); }
        function setToastVisible(visible) {
            var element = toastElement();
            if (!element) return;
            element.classList.toggle('is-visible', visible);
            if (typeof element.showPopover !== 'function') return;
            try {
                if (element.matches(':popover-open')) element.hidePopover();
                if (visible) element.showPopover();
            } catch (error) { /* popover unsupported or detached: the class alone shows it */ }
        }
        $rootScope.showToast = function(message) {
            $rootScope.toast = message;
            if (toastTimer) $timeout.cancel(toastTimer);
            $timeout(function() { setToastVisible(true); }, 0, false);
            toastTimer = $timeout(function() {
                setToastVisible(false);
                $rootScope.toast = null;
            }, 2800);
        };

        // Search palette (Ctrl+K / Cmd+K, or "/" when not typing).
        $rootScope.paletteOpen = false;
        $rootScope.openPalette = function() {
            if (!$rootScope.isLoginRoute) $rootScope.paletteOpen = true;
        };
        $rootScope.closePalette = function() { $rootScope.paletteOpen = false; };
        function onKey(event) {
            var typing = /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName) || event.target.isContentEditable;
            var combo = (event.ctrlKey || event.metaKey) && !event.altKey && (event.key === 'k' || event.key === 'K');
            if ((combo || (event.key === '/' && !typing)) && !$rootScope.isLoginRoute) {
                event.preventDefault();
                // The shortcut toggles; "/" only opens, so it can still be typed inside the palette.
                $rootScope.$apply(function() { $rootScope.paletteOpen = combo ? !$rootScope.paletteOpen : true; });
            }
        }
        $window.document.addEventListener('keydown', onKey);

        $rootScope.skipToContent = function($event) {
            $event.preventDefault();
            var main = $window.document.getElementById('main-content');
            if (main) main.focus();
        };

        function initials(name) {
            var parts = String(name || '').replace(/[^\p{L}\s'-]/gu, ' ').trim().split(/\s+/).filter(Boolean);
            if (!parts.length) return '?';
            return (parts[0][0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
        }

        // Entra ID names often read "Last, First"; show the first name the way people use it.
        function displayName(user) {
            var name = String(user.name || user.username || 'Team member').trim();
            var comma = name.split(',');
            return comma.length === 2 ? (comma[1].trim() + ' ' + comma[0].trim()).trim() : name;
        }

        function updateSession() {
            var user = AuthService.getUser();
            if (user) {
                var name = displayName(user);
                $rootScope.currentUser = {
                    name: name,
                    firstName: name.split(/\s+/)[0],
                    initials: initials(name),
                    email: user.username || '',
                    authType: user.authType || 'sso'
                };
            } else {
                $rootScope.currentUser = null;
            }
            $rootScope.isLoginRoute = !user || $location.path() === '/login';
            if ($rootScope.isLoginRoute) $rootScope.paletteOpen = false;
        }

        $rootScope.$on('$routeChangeStart', function(event, next) {
            var route = next && next.$$route;
            if (!route || typeof route.redirectTo === 'string') return;
            if (route.originalPath !== '/login' && !AuthService.isAuthenticated()) {
                event.preventDefault();
                AuthService.requireLogin();
                updateSession();
            } else if (route.originalPath === '/login' && AuthService.isAuthenticated()) {
                event.preventDefault();
                $location.url(AuthService.getReturnUrl()).replace();
            }
        });
        $rootScope.$on('$routeChangeSuccess', function(event, current) {
            updateSession();
            $rootScope.pageTitle = current && current.title || 'Portal';
            $window.document.title = $rootScope.pageTitle + ' | ' + $rootScope.team.name;
            $timeout(function() {
                var main = $window.document.getElementById('main-content');
                if (main) main.focus({ preventScroll: true });
            }, 0, false);
        });
        $rootScope.$on('$routeChangeError', function() {
            $rootScope.shellError = 'This page could not load. Reload the browser to try again.';
        });

        $rootScope.logout = function() {
            if ($rootScope.signingOut) return;
            $rootScope.signingOut = true;
            AuthService.logout().catch(function() {
                $rootScope.shellError = 'Sign-out could not complete. Please try again.';
            }).finally(function() { $rootScope.signingOut = false; });
        };
        updateSession();
    }]);
