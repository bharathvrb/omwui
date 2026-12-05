'use strict';

// The home page fits on one screen: favourites, the areas of the catalog, production health and help.
// Everything longer opens in a pop-up: the tool list of an area, production details and team updates.
angular.module('omwPortal')
    .controller('HomeCtrl', ['$scope', '$rootScope', '$interval', '$window', '$document', 'PortalService', 'HealthService', 'GitHubService',
        function($scope, $rootScope, $interval, $window, $document, PortalService, HealthService, GitHubService) {
            var config = $window.APP_CONFIG || {};
            var refreshSeconds = Math.max(15, Number(config.healthRefreshSeconds) || 60);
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
            $scope.links = PortalService.links();
            $scope.announcements = PortalService.announcements();
            $scope.helpLinks = ['on-call', 'team-channel', 'runbooks', 'access-requests'].map(PortalService.get).filter(Boolean);
            $scope.countIn = function(categoryId) {
                return categoryId === 'all' ? $scope.links.length : PortalService.linksIn(categoryId).length;
            };

            // Favourites: what the person pinned; until then the suggested quick links.
            function refreshDock() {
                var pinned = PortalService.pinned();
                $scope.suggested = !pinned.length;
                $scope.dock = (pinned.length ? pinned : PortalService.quickLinks()).slice(0, MAX_DOCK);
            }
            refreshDock();

            $scope.isPinned = PortalService.isPinned;
            $scope.togglePin = function(link, $event) {
                if ($event) $event.stopPropagation();
                var pinned = PortalService.togglePin(link);
                refreshDock();
                $rootScope.showToast(pinned ? 'Added to favorites' : 'Removed from favorites');
            };
            $scope.open = function(link) {
                if (!PortalService.open(link)) $rootScope.showToast(link.title + ' is coming soon');
            };

            // ---------- Tools pop-up ----------
            $scope.tools = { open: false, category: 'all', text: '' };
            $scope.groups = [];
            function buildGroups() {
                var text = $scope.tools.text.trim();
                var matches = text ? PortalService.search(text, 200) : $scope.links;
                $scope.groups = $scope.categories.filter(function(category) {
                    return $scope.tools.category === 'all' || $scope.tools.category === category.id;
                }).map(function(category) {
                    var items = matches.filter(function(link) { return link.category === category; });
                    if (!text) items = items.slice().sort(function(a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); });
                    return { category: category, links: items };
                }).filter(function(group) { return group.links.length; });
                $scope.matchCount = $scope.groups.reduce(function(total, group) { return total + group.links.length; }, 0);
            }
            $scope.$watchGroup(['tools.category', 'tools.text'], buildGroups);
            $scope.openTools = function(categoryId) {
                $scope.tools.category = categoryId || 'all';
                $scope.tools.text = '';
                $scope.tools.open = true;
            };
            $scope.setCategory = function(id) { $scope.tools.category = id; };
            $scope.activeCategory = function() {
                return $scope.categories.filter(function(category) { return category.id === $scope.tools.category; })[0] || null;
            };

            // ---------- Production health ----------
            $scope.health = null;
            $scope.healthState = 'loading';
            $scope.pulse = { open: false, focus: null };
            var refreshing = false;

            // Ring segments for the summary donut (pathLength 100). A small gap separates segments.
            function donut(summary) {
                var total = summary.services.length;
                if (!total) return [];
                var order = ['up', 'degraded', 'down', 'unknown'];
                var parts = order.filter(function(key) { return summary.counts[key]; });
                var gap = parts.length > 1 ? 1.6 : 0;
                var start = 0;
                return parts.map(function(key) {
                    var share = summary.counts[key] / total * 100;
                    var segment = { status: key, length: Math.max(share - gap, .5), offset: -start };
                    start += share;
                    return segment;
                });
            }

            $scope.loadHealth = function(manual) {
                if (refreshing) return;
                refreshing = true;
                $scope.healthRefreshing = !!manual;
                HealthService.load(manual).then(function(summary) {
                    $scope.health = summary;
                    $scope.donut = donut(summary);
                    $scope.healthState = summary.configured ? 'ready' : 'empty';
                    $scope.healthError = null;
                }, function(error) {
                    if (error && error.status === 401) return;
                    $scope.healthError = 'Health unavailable' + (error && error.status ? ' (HTTP ' + error.status + ')' : '');
                    if (!$scope.health) $scope.healthState = 'error';
                }).finally(function() {
                    refreshing = false;
                    $scope.healthRefreshing = false;
                });
            };
            $scope.loadHealth();
            var healthTimer = $interval(function() {
                if ($document[0].hidden) return;
                $scope.loadHealth();
                // The server keeps GitHub for a few minutes, so asking as often as for health costs GitHub nothing.
                $scope.loadGitHub();
            }, refreshSeconds * 1000);

            $scope.openPulse = function(service) {
                $scope.pulse.focus = service ? service.id : null;
                $scope.pulse.open = true;
            };
            $scope.ago = function(timestamp) {
                if (!timestamp) return 'not yet';
                var seconds = Math.max(0, Math.round(($scope.now - timestamp) / 1000));
                if (seconds < 45) return 'just now';
                var minutes = Math.round(seconds / 60);
                var hours = Math.round(minutes / 60);
                return minutes < 60 ? minutes + ' min ago' : hours < 48 ? hours + ' h ago' : Math.round(hours / 24) + ' days ago';
            };
            $scope.latency = function(ms) {
                return ms === null || ms === undefined ? '—' : ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : ms + ' ms';
            };
            $scope.openDashboard = function(service) {
                if (service.dashboardUrl) $window.open(service.dashboardUrl, '_blank', 'noopener,noreferrer');
            };
            $scope.monitoringLinks = PortalService.linksIn('monitoring');

            // ---------- GitHub ----------
            $scope.github = null;
            $scope.githubState = 'loading';
            $scope.gh = { open: false, tab: 'pulls', text: '' };
            var githubLoading = false;

            $scope.loadGitHub = function(manual) {
                if (githubLoading) return;
                githubLoading = true;
                $scope.githubRefreshing = !!manual;
                GitHubService.load(manual).then(function(summary) {
                    $scope.github = summary;
                    $scope.githubState = summary.state;
                    $scope.githubError = summary.error;
                }, function(error) {
                    if (error && error.status === 401) return;
                    $scope.githubError = 'GitHub unavailable' + (error && error.status ? ' (HTTP ' + error.status + ')' : '');
                    if (!$scope.github) $scope.githubState = 'error';
                }).finally(function() {
                    githubLoading = false;
                    $scope.githubRefreshing = false;
                });
            };
            $scope.loadGitHub();

            $scope.githubLine = function() {
                return { loading: 'Loading…', empty: 'Not connected', error: 'Unavailable' }[$scope.githubState] || $scope.github.pullsLine;
            };
            $scope.openGitHub = function(tab) {
                $scope.gh.tab = tab || ($scope.github && !$scope.github.pulls.length && $scope.github.repos.length ? 'repos' : 'pulls');
                $scope.gh.text = '';
                $scope.gh.open = true;
            };
            function matches(text) {
                var words = $scope.gh.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
                return words.every(function(word) { return text.toLowerCase().indexOf(word) !== -1; });
            }
            $scope.ghPulls = function() {
                return ($scope.github ? $scope.github.pulls : []).filter(function(pull) {
                    return matches([pull.title, pull.repo, '#' + pull.number, pull.author, pull.draft ? 'draft' : ''].join(' '));
                });
            };
            $scope.ghRepos = function() {
                return ($scope.github ? $scope.github.repos : []).filter(function(repo) {
                    return matches([repo.fullName, repo.description, repo.build ? repo.build.label : ''].join(' '));
                });
            };
            $scope.engineeringLinks = ['pipelines', 'work-board'].map(PortalService.get).filter(Boolean);
            // Links from GitHub open in a new tab; the server passes on https addresses only.
            $scope.openExternal = function(url, $event) {
                if ($event) $event.stopPropagation();
                if (/^https:\/\//.test(url || '')) $window.open(url, '_blank', 'noopener,noreferrer');
            };

            // ---------- Updates pop-up ----------
            $scope.updates = { open: false };

            // The search palette's actions open these pop-ups.
            var stopOpen = $rootScope.$on('omw:open', function(event, what) {
                if (what === 'pulse') $scope.openPulse();
                if (what === 'tools') $scope.openTools('all');
                if (what === 'github') $scope.openGitHub();
            });

            $scope.$on('$destroy', function() {
                $interval.cancel(clockTimer);
                $interval.cancel(healthTimer);
                stopOpen();
            });
        }]);
