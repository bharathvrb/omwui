'use strict';

// One shared, live copy of something the server summarises (production health, GitHub). Every page that shows it
// reads the same copy, so moving between pages shows the last answer at once instead of a spinner.
// A page calls store.watch($scope): while at least one such page is open and the browser tab is visible, the copy
// is refreshed every healthRefreshSeconds. Nothing is asked for while no page needs it.
angular.module('omwPortal')
    .factory('LiveStore', ['$interval', '$document', '$window', function($interval, $document, $window) {
        var config = $window.APP_CONFIG || {};
        var seconds = Math.max(15, Number(config.healthRefreshSeconds) || 60);

        // name: shown in errors ("Health unavailable"); loader(manual) resolves to a summary with a "state".
        return function createStore(name, loader) {
            var store = { state: 'loading', data: null, error: null, refreshing: false, loadedAt: 0 };
            var pending = null;
            var users = 0;
            var timer = null;

            store.refresh = function(manual) {
                if (pending) return pending;
                store.refreshing = !!manual;
                pending = loader(manual).then(function(data) {
                    store.data = data;
                    store.state = data.state;
                    store.error = data.error || null;
                    store.loadedAt = Date.now();
                }, function(error) {
                    // A 401 sends the person to sign-in (SessionInterceptor); there is nothing to show here.
                    if (error && error.status === 401) return;
                    store.error = name + ' unavailable' + (error && error.status ? ' (HTTP ' + error.status + ')' : '');
                    if (!store.data) store.state = 'error';
                }).finally(function() {
                    pending = null;
                    store.refreshing = false;
                });
                return pending;
            };

            store.watch = function(scope) {
                users++;
                // A page opened right after another one reuses an answer that is only seconds old.
                if (!store.data || Date.now() - store.loadedAt > 5000) store.refresh();
                if (!timer) {
                    timer = $interval(function() {
                        if (!$document[0].hidden) store.refresh();
                    }, seconds * 1000);
                }
                scope.$on('$destroy', function() {
                    users--;
                    if (!users && timer) {
                        $interval.cancel(timer);
                        timer = null;
                    }
                });
            };

            return store;
        };
    }]);
