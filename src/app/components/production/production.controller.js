'use strict';

// Production: every service and data store the server checks, grouped, with filters kept in the address
// (#!/production?status=down&type=stores) so a view can be shared and the back button works.
// One service opens in a side panel (#!/production?service=orders-api): the one place on this page where a
// pop-up helps, because the list stays in view behind it.
angular.module('omwPortal')
    .controller('ProductionCtrl', ['$scope', '$rootScope', '$location', '$window', 'HealthService', 'PortalService',
        function($scope, $rootScope, $location, $window, HealthService, PortalService) {
            var store = HealthService.store;
            var TYPES = ['all', 'services', 'stores'];
            // Set when this page opened the panel itself, so closing it can step back instead of adding history.
            var pushed = false;

            $scope.health = store;
            store.watch($scope);
            $scope.statuses = [
                { id: 'up', label: 'Operational', icon: 'bi-check2-circle' },
                { id: 'degraded', label: 'Slow', icon: 'bi-hourglass-split' },
                { id: 'down', label: 'Down', icon: 'bi-x-octagon' },
                { id: 'unknown', label: 'Not checked', icon: 'bi-question-circle' }
            ];
            $scope.view = { status: null, type: 'all' };
            $scope.detail = { open: false, id: null };
            $scope.monitoringLinks = PortalService.linksIn('monitoring');

            function readAddress() {
                var search = $location.search();
                $scope.view.status = $scope.statuses.some(function(item) { return item.id === search.status; }) ? search.status : null;
                $scope.view.type = TYPES.indexOf(search.type) !== -1 ? search.type : 'all';
                $scope.detail.id = typeof search.service === 'string' && search.service ? search.service : null;
                if (!$scope.detail.id) pushed = false;
            }

            function visible(service) {
                if ($scope.view.status && service.status !== $scope.view.status) return false;
                if ($scope.view.type === 'stores') return service.store;
                if ($scope.view.type === 'services') return !service.store;
                return true;
            }

            function build() {
                var summary = store.data;
                var services = summary ? summary.services : [];
                $scope.groups = (summary ? summary.groups : []).map(function(group) {
                    return { name: group.name, services: group.services.filter(visible) };
                }).filter(function(group) { return group.services.length; });
                $scope.shown = $scope.groups.reduce(function(sum, group) { return sum + group.services.length; }, 0);
                $scope.typeCounts = {
                    all: services.length,
                    services: services.filter(function(service) { return !service.store; }).length,
                    stores: services.filter(function(service) { return service.store; }).length
                };
                // The panel follows the live copy, so it updates with every check while it is open.
                $scope.selected = services.filter(function(service) { return service.id === $scope.detail.id; })[0] || null;
                $scope.recent = $scope.selected ? $scope.selected.history.slice(-12).reverse() : [];
                $scope.detail.open = !!$scope.selected;
                // A link to a service that is no longer listed: forget it once the list is known.
                if ($scope.detail.id && summary && !$scope.selected) $location.search('service', null).replace();
            }

            readAddress();
            build();
            $scope.$watch(function() { return store.data; }, function(summary, previous) {
                if (summary !== previous) build();
            });
            $scope.$on('$routeUpdate', function() {
                readAddress();
                build();
            });

            // ---------- Filters ----------
            $scope.setStatus = function(id) {
                $location.search('status', $scope.view.status === id ? null : id);
            };
            $scope.setType = function(id) {
                $location.search('type', id === 'all' ? null : id);
            };
            $scope.clearFilters = function() {
                $location.search('status', null).search('type', null);
            };
            $scope.statusLabel = function(id) {
                return ($scope.statuses.filter(function(item) { return item.id === id; })[0] || {}).label;
            };
            $scope.typeLabel = function(id) {
                return { all: 'All', services: 'Services', stores: 'Data stores' }[id];
            };

            // ---------- One service in the side panel ----------
            $scope.openService = function(service) {
                if ($scope.detail.id === service.id) return;
                pushed = !$scope.detail.id;
                $location.search('service', service.id);
                if (!pushed) $location.replace();
            };
            // The panel was closed (Escape, the backdrop, the close button): take the service out of the address.
            $scope.$watch('detail.open', function(open, was) {
                if (open || !was || !$location.search().service) return;
                if (pushed) {
                    pushed = false;
                    $window.history.back();
                } else {
                    $location.search('service', null).replace();
                }
            });
            $scope.closeService = function() { $scope.detail.open = false; };

            $scope.refresh = function() { store.refresh(true); };
            $scope.openDashboard = function(service) {
                if (/^https:\/\//.test(service.dashboardUrl || '')) $window.open(service.dashboardUrl, '_blank', 'noopener,noreferrer');
            };
            $scope.open = function(link) {
                if (!PortalService.open(link)) $rootScope.showToast(link.title + ' is coming soon');
            };
        }]);
