'use strict';

// Home: the overview that fits on one screen. Favorites, the areas of the catalog, production at a glance,
// GitHub at a glance and help. Each area, production and GitHub have a page of their own; the team updates
// are short, so they open in a pop-up.
angular.module('omwPortal')
    .controller('HomeCtrl', ['$scope', '$rootScope', '$interval', '$window', 'PortalService', 'HealthService', 'GitHubService',
        function($scope, $rootScope, $interval, $window, PortalService, HealthService, GitHubService) {
            var config = $window.APP_CONFIG || {};
            var MAX_DOCK = 8;

            // ---------- Greeting and clocks ----------
            function greeting(hour) {
                return hour < 5 ? 'Working late' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
            }
            var clockZones = (Array.isArray(config.clocks) ? config.clocks : []).filter(function(clock) {
                try {
                    new Intl.DateTimeFormat('en-US', { timeZone: clock.zone });
                    return !!clock.label;
                } catch (error) {
                    $window.console.warn('[portal] Clock "' + clock.label + '" has an unknown time zone and is hidden.');
                    return false;
                }
            }).slice(0, 4);

            function tick() {
                var now = new Date();
                $scope.now = now.getTime();
                $scope.greeting = greeting(now.getHours());
                $scope.dateLabel = now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
                $scope.clocks = clockZones.map(function(clock) {
                    var hour = Number(new Intl.DateTimeFormat('en-US', { timeZone: clock.zone, hour: 'numeric', hour12: false }).format(now)) % 24;
                    return {
                        label: clock.label,
                        name: clock.name || clock.zone,
                        time: new Intl.DateTimeFormat(undefined, { timeZone: clock.zone, hour: 'numeric', minute: '2-digit' }).format(now),
                        // 9:00–18:00 local time counts as office hours.
                        working: hour >= 9 && hour < 18
                    };
                });
            }
            tick();
            var clockTimer = $interval(tick, 15000);

            // ---------- Catalog ----------
            $scope.categories = PortalService.categories();
            $scope.announcements = PortalService.announcements();
            $scope.helpLinks = ['on-call', 'team-channel', 'runbooks', 'access-requests'].map(PortalService.get).filter(Boolean);
            $scope.countIn = function(categoryId) {
                return PortalService.linksIn(categoryId).length;
            };

            // Favorites: what the person starred; until then the suggested quick links.
            function refreshDock() {
                var pinned = PortalService.pinned();
                $scope.suggested = !pinned.length;
                $scope.dock = (pinned.length ? pinned : PortalService.quickLinks()).slice(0, MAX_DOCK);
            }
            refreshDock();
            $scope.open = function(link) {
                if (!PortalService.open(link)) $rootScope.showToast(link.title + ' is coming soon');
            };

            // ---------- Production and GitHub at a glance (the same live copies the pages use) ----------
            $scope.health = HealthService.store;
            $scope.github = GitHubService.store;
            HealthService.store.watch($scope);
            GitHubService.store.watch($scope);

            $scope.githubLine = function() {
                var store = GitHubService.store;
                return { loading: 'Loading…', empty: 'Not connected', error: 'Unavailable' }[store.state] || store.data.pullsLine;
            };
            $scope.serviceHref = function(service) {
                return '#!/production?service=' + encodeURIComponent(service.id);
            };

            // ---------- Updates pop-up ----------
            $scope.updates = { open: false };

            $scope.$on('$destroy', function() {
                $interval.cancel(clockTimer);
            });
        }]);
