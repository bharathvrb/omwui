'use strict';

// GitHub: open pull requests and the build on each repository's default branch, as the server read them.
// The view lives in the address (#!/github?show=review&repo=orion-mw/quote-api&q=fix), so it can be shared and the back
// button works. Everything here links out to GitHub in a new tab; nothing on this page needs a pop-up.
angular.module('omwPortal')
    .controller('GitHubCtrl', ['$scope', '$rootScope', '$location', '$window', 'GitHubService', 'PortalService',
        function($scope, $rootScope, $location, $window, GitHubService, PortalService) {
            var store = GitHubService.store;
            var SHOWS = ['all', 'review', 'drafts'];

            $scope.github = store;
            store.watch($scope);
            $scope.view = { show: 'all', repo: null, failing: false };
            $scope.filter = { text: '' };
            $scope.shows = [
                { id: 'all', label: 'All' },
                { id: 'review', label: 'Need review' },
                { id: 'drafts', label: 'Drafts' }
            ];
            $scope.buildWords = { down: 'failing', running: 'running', degraded: 'waiting', up: 'passing', unknown: 'finished' };
            $scope.engineeringLinks = ['pipelines', 'work-board'].map(PortalService.get).filter(Boolean);

            function readAddress() {
                var search = $location.search();
                $scope.view.show = SHOWS.indexOf(search.show) !== -1 ? search.show : 'all';
                $scope.view.repo = typeof search.repo === 'string' && search.repo ? search.repo : null;
                $scope.view.failing = search.builds === 'failing';
                var q = typeof search.q === 'string' ? search.q : '';
                if (q !== $scope.filter.text.trim()) $scope.filter.text = q;
            }

            function words() {
                return $scope.filter.text.trim().toLowerCase().split(/\s+/).filter(Boolean);
            }
            function matches(text, list) {
                text = text.toLowerCase();
                return list.every(function(word) { return text.indexOf(word) !== -1; });
            }

            function build() {
                var data = store.data;
                var list = words();
                var pulls = data ? data.pulls : [];
                var repos = data ? data.repos : [];
                $scope.pulls = pulls.filter(function(pull) {
                    if ($scope.view.show === 'review' && !pull.needsReview) return false;
                    if ($scope.view.show === 'drafts' && !pull.draft) return false;
                    if ($scope.view.repo && pull.repoFullName !== $scope.view.repo) return false;
                    return matches([pull.title, pull.repo, '#' + pull.number, pull.author, pull.draft ? 'draft' : ''].join(' '), list);
                });
                $scope.repos = repos.filter(function(repo) {
                    return !$scope.view.failing || repo.build && repo.build.status === 'down';
                });
                $scope.showCounts = {
                    all: pulls.length,
                    review: pulls.filter(function(pull) { return pull.needsReview; }).length,
                    drafts: pulls.filter(function(pull) { return pull.draft; }).length
                };
                // A repository named in the address that is not in the list any more: drop the filter.
                if ($scope.view.repo && data && !repos.some(function(repo) { return repo.fullName === $scope.view.repo; })) {
                    $location.search('repo', null).replace();
                }
            }

            readAddress();
            build();
            $scope.$watch(function() { return store.data; }, function(data, previous) {
                if (data !== previous) build();
            });
            $scope.$on('$routeUpdate', function() {
                readAddress();
                build();
            });
            $scope.$watch('filter.text', function(text, previous) {
                if (text === previous) return;
                $location.search('q', text.trim() || null).replace();
                build();
            });

            // ---------- Filters ----------
            $scope.setShow = function(id) {
                $location.search('show', id === 'all' || $scope.view.show === id ? null : id);
            };
            $scope.selectRepo = function(repo) {
                $location.search('repo', $scope.view.repo === repo.fullName ? null : repo.fullName);
            };
            $scope.clearRepo = function() { $location.search('repo', null); };
            $scope.repoName = function(fullName) { return String(fullName || '').split('/').pop(); };
            $scope.toggleFailing = function() {
                $location.search('builds', $scope.view.failing ? null : 'failing');
            };
            $scope.clearFilters = function() {
                $scope.filter.text = '';
                $location.search('show', null).search('repo', null).search('q', null);
            };

            $scope.refresh = function() { store.refresh(true); };
            // Links from GitHub open in a new tab; the server passes on https addresses only.
            $scope.openExternal = function(url, $event) {
                if ($event) $event.stopPropagation();
                if (/^https:\/\//.test(url || '')) $window.open(url, '_blank', 'noopener,noreferrer');
            };
            $scope.open = function(link) {
                if (!PortalService.open(link)) $rootScope.showToast(link.title + ' is coming soon');
            };
        }]);
