'use strict';

angular.module('omwPortal')
    .controller('HomeCtrl', ['$scope', '$rootScope', '$interval', '$timeout', '$window', '$document', 'PortalService', 'HealthService',
        function($scope, $rootScope, $interval, $timeout, $window, $document, PortalService, HealthService) {
            var config = $window.APP_CONFIG || {};
            var refreshSeconds = Math.max(15, Number(config.healthRefreshSeconds) || 60);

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
                    var parts = new Intl.DateTimeFormat('en-US', { timeZone: clock.zone, hour: 'numeric', minute: '2-digit', hour12: false, weekday: 'short' })
                        .formatToParts(now).reduce(function(all, part) { all[part.type] = part.value; return all; }, {});
                    var hour = Number(parts.hour) % 24;
                    return {
                        label: clock.label,
                        time: new Intl.DateTimeFormat(undefined, { timeZone: clock.zone, hour: 'numeric', minute: '2-digit' }).format(now),
                        day: parts.weekday,
                        // Office hours tint: 9:00–18:00 local time counts as "working".
                        working: hour >= 9 && hour < 18,
                        zone: new Intl.DateTimeFormat('en-US', { timeZone: clock.zone, timeZoneName: 'short' })
                            .formatToParts(now).filter(function(part) { return part.type === 'timeZoneName'; }).map(function(part) { return part.value; })[0] || ''
                    };
                });
            }
            tick();
            var clockTimer = $interval(tick, 15000);

            // ---------- Catalog ----------
            $scope.categories = PortalService.categories();
            $scope.links = PortalService.links();
            $scope.quickLinks = PortalService.quickLinks();
            $scope.announcements = PortalService.announcements();
            $scope.linkedCount = $scope.links.filter(function(link) { return link.linked; }).length;
            $scope.monitoringLinks = PortalService.linksIn('monitoring');
            $scope.helpLinks = ['on-call', 'team-channel', 'runbooks', 'access-requests'].map(PortalService.get).filter(Boolean);
            $scope.filter = { category: 'all', text: '' };

            function refreshShortcuts() {
                $scope.pinned = PortalService.pinned();
                $scope.recent = PortalService.recent().filter(function(link) { return $scope.pinned.indexOf(link) === -1; }).slice(0, 6);
            }
            refreshShortcuts();

            $scope.countIn = function(categoryId) {
                return categoryId === 'all' ? $scope.links.length : PortalService.linksIn(categoryId).length;
            };

            // The groups the launchpad shows for the chosen category and the text filter.
            $scope.groups = [];
            function buildGroups() {
                var text = $scope.filter.text.trim();
                var matches = text ? PortalService.search(text, 200) : $scope.links;
                $scope.groups = $scope.categories.filter(function(category) {
                    return $scope.filter.category === 'all' || $scope.filter.category === category.id;
                }).map(function(category) {
                    var items = matches.filter(function(link) { return link.category === category; });
                    if (!text) {
                        items = items.slice().sort(function(a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); });
                    }
                    return { category: category, links: items };
                }).filter(function(group) { return group.links.length; });
                $scope.matchCount = $scope.groups.reduce(function(total, group) { return total + group.links.length; }, 0);
            }
            $scope.$watchGroup(['filter.category', 'filter.text'], buildGroups);
            $scope.setCategory = function(id) { $scope.filter.category = id; };
            $scope.clearFilter = function() { $scope.filter.text = ''; $scope.filter.category = 'all'; };

            $scope.isPinned = PortalService.isPinned;
            $scope.togglePin = function(link, $event) {
                if ($event) $event.stopPropagation();
                var pinned = PortalService.togglePin(link);
                refreshShortcuts();
                $rootScope.showToast(pinned ? link.title + ' pinned to your shortcuts' : link.title + ' removed from your shortcuts');
            };
            $scope.open = function(link) {
                if (PortalService.open(link)) {
                    refreshShortcuts();
                } else {
                    $rootScope.showToast(link.title + ': link coming soon');
                }
            };

            // ---------- Production pulse ----------
            $scope.health = null;
            $scope.healthState = 'loading';
            var refreshing = false;
            $scope.loadHealth = function(manual) {
                if (refreshing) return;
                refreshing = true;
                $scope.healthRefreshing = !!manual;
                HealthService.load(manual).then(function(summary) {
                    $scope.health = summary;
                    $scope.healthState = summary.configured ? 'ready' : 'empty';
                    $scope.healthError = null;
                }, function(error) {
                    if (error && error.status === 401) return;
                    $scope.healthError = 'Health could not be loaded' + (error && error.status ? ' (HTTP ' + error.status + ')' : '') + '. It will try again shortly.';
                    if (!$scope.health) $scope.healthState = 'error';
                }).finally(function() {
                    refreshing = false;
                    $scope.healthRefreshing = false;
                });
            };
            $scope.loadHealth();
            var healthTimer = $interval(function() {
                if (!$document[0].hidden) $scope.loadHealth();
            }, refreshSeconds * 1000);

            $scope.ago = function(timestamp) {
                if (!timestamp) return 'not yet';
                var seconds = Math.max(0, Math.round(($scope.now - timestamp) / 1000));
                if (seconds < 45) return 'just now';
                var minutes = Math.round(seconds / 60);
                return minutes < 60 ? minutes + ' min ago' : Math.round(minutes / 60) + ' h ago';
            };
            $scope.latency = function(ms) {
                return ms === null || ms === undefined ? '—' : ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : ms + ' ms';
            };
            $scope.openDashboard = function(service) {
                if (service.dashboardUrl) $window.open(service.dashboardUrl, '_blank', 'noopener,noreferrer');
            };

            // ---------- Scrolling from the palette or the hero ----------
            $scope.scrollTo = function(id) {
                var target = $document[0].getElementById(id);
                if (!target) return;
                var reduce = $window.matchMedia && $window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
                target.focus({ preventScroll: true });
            };
            var stopScroll = $rootScope.$on('omw:scroll-to', function(event, id) {
                $timeout(function() { $scope.scrollTo(id); }, 50);
            });

            $scope.$on('$destroy', function() {
                $interval.cancel(clockTimer);
                $interval.cancel(healthTimer);
                stopScroll();
            });
        }]);
