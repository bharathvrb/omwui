'use strict';

// GitHub as the server read it (see github.js): open pull requests, the build on each default branch and
// recent pushes. The browser never calls GitHub and never sees the token.
angular.module('omwPortal')
    .factory('GitHubService', ['$http', 'LiveStore', function($http, LiveStore) {
        var BUILD = {
            passing: { label: 'Passing', status: 'up' },
            failing: { label: 'Failing', status: 'down' },
            running: { label: 'Running', status: 'running' },
            waiting: { label: 'Waiting', status: 'degraded' },
            other: { label: 'Finished', status: 'unknown' }
        };
        var TONES = ['blue', 'red', 'purple', 'green', 'orange', 'yellow'];

        // A steady colour per author for their initials (no pictures: the page loads nothing from GitHub).
        function toneOf(name) {
            var hash = 0;
            String(name || '').split('').forEach(function(letter) { hash = (hash * 31 + letter.charCodeAt(0)) % 997; });
            return TONES[hash % TONES.length];
        }
        function initialsOf(name) {
            var parts = String(name || '?').replace(/\[bot\]$/, '').split(/[^A-Za-z0-9]+/).filter(Boolean);
            return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[1][0] : '')).toUpperCase();
        }

        function summarise(data) {
            data = data || {};
            var repos = Array.isArray(data.repos) ? data.repos : [];
            var pulls = Array.isArray(data.pulls) ? data.pulls : [];
            repos.forEach(function(repo) {
                var build = repo.ci && BUILD[repo.ci.status] || null;
                repo.build = build ? { label: build.label, status: build.status, url: repo.ci.url || null } : null;
            });
            pulls.forEach(function(pull) {
                pull.initials = initialsOf(pull.author);
                pull.tone = toneOf(pull.author);
                pull.bot = /\[bot\]$/.test(pull.author || '');
                pull.needsReview = !!pull.reviewers && !pull.draft;
            });
            var counts = angular.extend({ repos: repos.length, pulls: pulls.length, drafts: 0, failing: 0, running: 0, passing: 0 }, data.counts);
            counts.review = pulls.filter(function(pull) { return pull.needsReview; }).length;
            // The share of repositories in each build state, for the bar on the GitHub page.
            var withBuild = repos.filter(function(repo) { return repo.build; });
            var buildMix = ['down', 'running', 'degraded', 'up', 'unknown'].map(function(status) {
                var count = withBuild.filter(function(repo) { return repo.build.status === status; }).length;
                return { status: status, count: count, share: withBuild.length ? count / withBuild.length * 100 : 0 };
            }).filter(function(part) { return part.count; });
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
                buildMix: buildMix,
                pullsLine: counts.pulls === 0 ? 'No open pull requests'
                    : counts.pulls + ' open pull request' + (counts.pulls === 1 ? '' : 's')
            };
        }

        function load(refresh) {
            return $http.get('/api/github' + (refresh ? '?refresh=1' : ''), { cache: false }).then(function(response) {
                return summarise(response.data);
            });
        }

        return {
            load: load,
            summarise: summarise,
            // The copy the home page, the GitHub page and the navigation share.
            store: LiveStore('GitHub', load)
        };
    }]);
