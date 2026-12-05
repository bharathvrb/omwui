'use strict';

// GitHub as the server read it (see github.js): open pull requests, the build on each default branch and
// recent pushes. The browser never calls GitHub and never sees the token.
angular.module('omwPortal')
    .factory('GitHubService', ['$http', function($http) {
        var BUILD = {
            passing: { label: 'Passing', status: 'up' },
            failing: { label: 'Failing', status: 'down' },
            running: { label: 'Running', status: 'running' },
            waiting: { label: 'Waiting', status: 'degraded' },
            other: { label: 'Finished', status: 'unknown' }
        };

        function summarise(data) {
            data = data || {};
            var repos = Array.isArray(data.repos) ? data.repos : [];
            var pulls = Array.isArray(data.pulls) ? data.pulls : [];
            repos.forEach(function(repo) {
                var build = repo.ci && BUILD[repo.ci.status] || null;
                repo.build = build ? { label: build.label, status: build.status, url: repo.ci.url || null } : null;
            });
            var counts = data.counts || { repos: repos.length, pulls: pulls.length, drafts: 0, failing: 0, running: 0, passing: 0 };
            // One line for the home tile: the worst build state wins.
            var builds = counts.failing ? { status: 'down', text: counts.failing + ' failing' }
                : counts.running ? { status: 'running', text: counts.running + ' running' }
                    : counts.passing ? { status: 'up', text: 'Builds passing' } : null;
            return {
                configured: !!data.configured,
                state: !data.configured ? 'empty' : !repos.length && data.error ? 'error' : 'ready',
                source: data.source || 'GitHub',
                webUrl: /^https:\/\//.test(data.webUrl || '') ? data.webUrl : null,
                fetchedAt: Number.isFinite(data.fetchedAt) ? data.fetchedAt : null,
                error: data.error || null,
                repos: repos,
                pulls: pulls,
                counts: counts,
                builds: builds,
                pullsLine: counts.pulls === 0 ? 'No open pull requests'
                    : counts.pulls + ' open pull request' + (counts.pulls === 1 ? '' : 's')
            };
        }

        return {
            load: function(refresh) {
                return $http.get('/api/github' + (refresh ? '?refresh=1' : ''), { cache: false }).then(function(response) {
                    return summarise(response.data);
                });
            },
            summarise: summarise
        };
    }]);
