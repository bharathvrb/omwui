'use strict';

// Tools: the whole catalog as a page. Areas down the side (a row of chips on phones), the chosen area's tools as
// cards, a filter, and stars for favorites. The address keeps the area and the filter (#!/tools/monitoring?q=logs),
// so a view can be shared and the back button works.
angular.module('omwPortal')
    .controller('ToolsCtrl', ['$scope', '$rootScope', '$route', '$location', '$window', 'PortalService',
        function($scope, $rootScope, $route, $location, $window, PortalService) {
            var categories = PortalService.categories();
            var links = PortalService.links();
            var SPECIAL = {
                all: { id: 'all', label: 'All tools', icon: 'bi-grid', tone: 'neutral', description: 'Every tool, wiki page and dashboard the team uses.' },
                favorites: { id: 'favorites', label: 'Favorites', icon: 'bi-star-fill', tone: 'yellow', description: 'The tools you starred. They also sit at the top of Home.' },
                recent: { id: 'recent', label: 'Recently opened', icon: 'bi-clock-history', tone: 'neutral', description: 'What you opened last from this browser.' }
            };

            $scope.categories = categories;
            $scope.total = links.length;
            $scope.filter = { text: $location.search().q || '' };

            function poolOf(area) {
                if (area === 'favorites') return PortalService.pinned();
                if (area === 'recent') return PortalService.recent();
                if (area === 'all') return links;
                return PortalService.linksIn(area);
            }
            function areaFromRoute() {
                var id = $route.current && $route.current.params.area || 'all';
                return (SPECIAL[id] || categories.some(function(category) { return category.id === id; })) ? id : 'all';
            }

            function buildRail() {
                var rail = [SPECIAL.all, SPECIAL.favorites].concat(PortalService.recent().length ? [SPECIAL.recent] : []);
                $scope.rail = rail.map(function(item) {
                    return angular.extend({ count: poolOf(item.id).length, href: '#!/tools' + (item.id === 'all' ? '' : '/' + item.id) }, item);
                });
                $scope.areas = categories.map(function(category) {
                    return { id: category.id, label: category.label, icon: category.icon, tone: category.tone,
                        count: poolOf(category.id).length, href: '#!/tools/' + category.id };
                });
            }

            // Featured tools first inside an area; a filter orders by how well each tool matches.
            function build() {
                var text = $scope.filter.text.trim();
                var pool = poolOf($scope.area);
                var matches = text ? PortalService.search(text, 500).filter(function(link) { return pool.indexOf(link) !== -1; }) : pool;
                var featuredFirst = function(list) {
                    return text ? list : list.slice().sort(function(a, b) { return (b.featured ? 1 : 0) - (a.featured ? 1 : 0); });
                };
                if ($scope.area === 'all' && !text) {
                    $scope.groups = categories.map(function(category) {
                        return { category: category, links: featuredFirst(matches.filter(function(link) { return link.category === category; })) };
                    }).filter(function(group) { return group.links.length; });
                } else {
                    $scope.groups = matches.length ? [{ category: null, links: featuredFirst(matches) }] : [];
                }
                $scope.matchCount = matches.length;
                // Nothing here but something in another area: offer to look there.
                $scope.elsewhere = text && $scope.area !== 'all' && !matches.length ? PortalService.search(text, 500).length : 0;
                $scope.elsewhereHref = '#!/tools?q=' + encodeURIComponent(text);
                // Featured cards are drawn large only when one area is shown without a filter.
                $scope.showFeatured = !text && !!categories.filter(function(category) { return category.id === $scope.area; }).length;
            }

            function show() {
                $scope.area = areaFromRoute();
                $scope.current = SPECIAL[$scope.area] || categories.filter(function(category) { return category.id === $scope.area; })[0];
                $window.document.title = $scope.current.label + ' | ' + $rootScope.team.name;
                buildRail();
                build();
            }
            show();

            // The area or the filter changed in the address (a rail link, back/forward): the page stays, its content follows.
            $scope.$on('$routeUpdate', function() {
                var q = $location.search().q || '';
                if (q !== $scope.filter.text.trim()) $scope.filter.text = q;
                show();
            });
            $scope.$watch('filter.text', function(text, previous) {
                if (text === previous) return;
                $location.search('q', text.trim() || null).replace();
                build();
            });
            $scope.clearFilter = function() { $scope.filter.text = ''; };

            $scope.isPinned = PortalService.isPinned;
            $scope.togglePin = function(link) {
                var pinned = PortalService.togglePin(link);
                buildRail();
                if ($scope.area === 'favorites') build();
                $rootScope.showToast(pinned ? 'Added to favorites' : 'Removed from favorites');
            };
            $scope.open = function(link) {
                if (!PortalService.open(link)) {
                    $rootScope.showToast(link.title + ' is coming soon');
                    return;
                }
                buildRail();
            };
        }]);
