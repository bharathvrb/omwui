'use strict';

// The search palette: Ctrl+K / Cmd+K (or "/") from anywhere in the portal. Finds any tool, wiki page or
// dashboard in the catalog, and offers a few actions. Arrow keys move, Enter opens, Escape closes.
angular.module('omwPortal')
    .component('omwCommandPalette', {
        templateUrl: 'app/components/shared/command-palette.html',
        controller: ['$rootScope', '$scope', '$document', '$location', '$timeout', 'PortalService',
            function($rootScope, $scope, $document, $location, $timeout, PortalService) {
                var ctrl = this;
                var returnFocus = null;
                ctrl.query = '';
                ctrl.active = 0;
                ctrl.sections = [];
                ctrl.total = 0;

                function linkItem(link) {
                    return { kind: 'link', link: link, id: 'pal-' + link.id };
                }

                var ACTIONS = [
                    { id: 'act-pulse', label: 'Go to production pulse', icon: 'bi-activity', keywords: 'health status monitoring pulse services',
                        run: function() { $rootScope.$broadcast('omw:scroll-to', 'pulse'); } },
                    { id: 'act-launchpad', label: 'Browse all tools', icon: 'bi-grid-3x3-gap', keywords: 'launchpad apps tools links all',
                        run: function() { $rootScope.$broadcast('omw:scroll-to', 'launchpad'); } },
                    { id: 'act-theme', label: 'Switch theme (light, dark, system)', icon: 'bi-circle-half', keywords: 'theme dark light mode appearance',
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
                        if (recent.length) sections.push({ title: 'Recently opened', items: recent.map(linkItem) });
                        if (!pinned.length && !recent.length) {
                            sections.push({ title: 'Suggested', items: PortalService.quickLinks().map(linkItem) });
                        }
                        sections.push({ title: 'Actions', items: ACTIONS });
                    } else {
                        var links = PortalService.search(query, 10);
                        if (links.length) sections.push({ title: 'Tools & pages', items: links.map(linkItem) });
                        var actions = ACTIONS.filter(function(action) {
                            return query.split(/\s+/).every(function(word) {
                                return (action.label + ' ' + action.keywords).toLowerCase().indexOf(word) !== -1;
                            });
                        });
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
                    if (item.kind === 'action') {
                        $rootScope.closePalette();
                        if ($location.path() !== '/home' && /^act-(pulse|launchpad)$/.test(item.id)) $location.path('/home');
                        $timeout(item.run, 0);
                        return;
                    }
                    if (PortalService.open(item.link)) {
                        $rootScope.closePalette();
                    } else {
                        $rootScope.showToast(item.link.title + ': link coming soon');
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
                    } else if (event.key === 'Escape') {
                        event.preventDefault();
                        $rootScope.closePalette();
                    } else if (event.key === 'Tab') {
                        // Keep the keyboard inside the dialog while it is open.
                        event.preventDefault();
                    }
                };

                $scope.$watch(function() { return $rootScope.paletteOpen; }, function(open, was) {
                    if (open) {
                        returnFocus = $document[0].activeElement;
                        ctrl.query = '';
                        build();
                    } else if (was && returnFocus && returnFocus.focus) {
                        returnFocus.focus();
                        returnFocus = null;
                    }
                });
            }]
    });
