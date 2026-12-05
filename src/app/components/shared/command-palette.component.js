'use strict';

// The search palette: Ctrl+K / Cmd+K (or "/") from anywhere in the portal. Finds any tool, wiki page or
// dashboard in the catalog, and offers a few actions. Arrow keys move, Enter opens, Escape closes.
angular.module('omwPortal')
    .component('omwCommandPalette', {
        templateUrl: 'app/components/shared/command-palette.html',
        controller: ['$rootScope', '$scope', '$document', '$location', '$timeout', 'PortalService',
            function($rootScope, $scope, $document, $location, $timeout, PortalService) {
                var ctrl = this;
                ctrl.query = '';
                ctrl.active = 0;
                ctrl.sections = [];
                ctrl.total = 0;

                function linkItem(link) {
                    return { kind: 'link', link: link, id: 'pal-' + link.id };
                }

                // Pages of the portal, and each area of the catalog as its own page.
                var PAGES = [
                    { id: 'go-home', label: 'Home', icon: 'bi-house', keywords: 'start overview dashboard', go: '/home' },
                    { id: 'go-tools', label: 'All tools', icon: 'bi-grid', keywords: 'launchpad apps tools links all browse catalog', go: '/tools' },
                    { id: 'go-production', label: 'Production', icon: 'bi-activity',
                        keywords: 'health status monitoring pulse services databases mongodb redis uptime', go: '/production' },
                    { id: 'go-github', label: 'GitHub', icon: 'bi-github',
                        keywords: 'git pull requests prs reviews builds ci actions repositories repos code', go: '/github' }
                ].concat(PortalService.categories().map(function(category) {
                    return { id: 'go-area-' + category.id, label: category.label, icon: category.icon, tone: category.tone, hint: 'Tools area',
                        keywords: 'area tools ' + category.description, go: '/tools/' + category.id };
                })).map(function(page) { page.kind = 'page'; return page; });

                var ACTIONS = [
                    { id: 'act-theme', label: 'Switch theme', icon: 'bi-circle-half', keywords: 'theme dark light mode appearance',
                        run: function() { $rootScope.cycleTheme(); $rootScope.showToast('Theme: ' + $rootScope.themePreference); } },
                    { id: 'act-signout', label: 'Sign out', icon: 'bi-box-arrow-right', keywords: 'logout sign out exit',
                        run: function() { $rootScope.logout(); } }
                ].map(function(action) { action.kind = 'action'; return action; });

                function build() {
                    var query = ctrl.query.trim().toLowerCase();
                    var sections = [];
                    if (!query) {
                        var pinned = PortalService.pinned();
                        var recent = PortalService.recent().filter(function(link) { return pinned.indexOf(link) === -1; }).slice(0, 5);
                        if (pinned.length) sections.push({ title: 'Pinned', items: pinned.map(linkItem) });
                        if (recent.length) sections.push({ title: 'Recent', items: recent.map(linkItem) });
                        if (!pinned.length && !recent.length) {
                            sections.push({ title: 'Suggested', items: PortalService.quickLinks().map(linkItem) });
                        }
                        sections.push({ title: 'Go to', items: PAGES.slice(0, 4) });
                        sections.push({ title: 'Actions', items: ACTIONS });
                    } else {
                        var links = PortalService.search(query, 10);
                        if (links.length) sections.push({ title: 'Tools', items: links.map(linkItem) });
                        var matches = function(item) {
                            return query.split(/\s+/).every(function(word) {
                                return (item.label + ' ' + item.keywords).toLowerCase().indexOf(word) !== -1;
                            });
                        };
                        var pages = PAGES.filter(matches);
                        if (pages.length) sections.push({ title: 'Go to', items: pages });
                        var actions = ACTIONS.filter(matches);
                        if (actions.length) sections.push({ title: 'Actions', items: actions });
                    }
                    var index = 0;
                    sections.forEach(function(section) {
                        section.items = section.items.map(function(item) {
                            return angular.extend({}, item, { index: index++ });
                        });
                    });
                    ctrl.sections = sections;
                    ctrl.total = index;
                    ctrl.active = 0;
                }

                function itemAt(index) {
                    for (var i = 0; i < ctrl.sections.length; i++) {
                        for (var j = 0; j < ctrl.sections[i].items.length; j++) {
                            if (ctrl.sections[i].items[j].index === index) return ctrl.sections[i].items[j];
                        }
                    }
                    return null;
                }

                ctrl.activeId = function() {
                    var item = itemAt(ctrl.active);
                    return item ? item.id : null;
                };
                ctrl.onQuery = build;
                ctrl.isPinned = PortalService.isPinned;
                ctrl.hover = function(item) { ctrl.active = item.index; };

                ctrl.choose = function(item) {
                    if (!item) return;
                    if (item.kind === 'page') {
                        $rootScope.closePalette();
                        $location.url(item.go);
                        return;
                    }
                    if (item.kind === 'action') {
                        $rootScope.closePalette();
                        $timeout(item.run, 0);
                        return;
                    }
                    if (PortalService.open(item.link)) {
                        $rootScope.closePalette();
                    } else {
                        $rootScope.showToast(item.link.title + ' is coming soon');
                    }
                };

                function scrollActive() {
                    $timeout(function() {
                        var element = $document[0].getElementById(ctrl.activeId());
                        if (element && element.scrollIntoView) element.scrollIntoView({ block: 'nearest' });
                    }, 0, false);
                }

                ctrl.onKey = function(event) {
                    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        if (!ctrl.total) return;
                        ctrl.active = (ctrl.active + (event.key === 'ArrowDown' ? 1 : -1) + ctrl.total) % ctrl.total;
                        scrollActive();
                    } else if (event.key === 'Enter') {
                        event.preventDefault();
                        ctrl.choose(itemAt(ctrl.active));
                    }
                };

                $scope.$watch(function() { return $rootScope.paletteOpen; }, function(open) {
                    if (open) {
                        ctrl.query = '';
                        build();
                    }
                });
            }]
    });
