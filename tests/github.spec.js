'use strict';

describe('GitHub', function() {
    var now = Date.now();

    function answer() {
        return {
            configured: true, source: 'GitHub', webUrl: 'https://github.com/orion', fetchedAt: now - 60000, error: null,
            repos: [
                { fullName: 'orion/order-sync', name: 'order-sync', url: 'https://github.com/orion/order-sync', defaultBranch: 'develop',
                    openPulls: 1, ci: { status: 'running', url: 'https://github.com/orion/order-sync/actions/runs/3' } },
                { fullName: 'orion/quote-api', name: 'quote-api', url: 'https://github.com/orion/quote-api', description: 'Quote APIs',
                    openPulls: 2, ci: { status: 'failing', url: 'https://github.com/orion/quote-api/actions/runs/9' } },
                { fullName: 'orion/docs', name: 'docs', url: 'https://github.com/orion/docs', openPulls: 0, ci: null }
            ],
            pulls: [
                { repo: 'order-sync', repoFullName: 'orion/order-sync', number: 7, title: 'Bump Spring Boot', author: 'dependabot[bot]', url: 'https://github.com/orion/order-sync/pull/7', updatedAt: now },
                { repo: 'quote-api', repoFullName: 'orion/quote-api', number: 41, title: 'Add retry to the billing adapter', author: 'asha-k', url: 'https://github.com/orion/quote-api/pull/41', updatedAt: now - 3600000, reviewers: 1 },
                { repo: 'quote-api', repoFullName: 'orion/quote-api', number: 42, title: 'New schema', author: 'ravi', draft: true, reviewers: 1, url: null, updatedAt: now - 7200000 }
            ],
            counts: { repos: 3, pulls: 3, drafts: 1, failing: 1, running: 1, passing: 0 }
        };
    }

    describe('GitHubService', function() {
        beforeEach(module('omwPortal'));

        it('sums up builds and pull requests', inject(function(GitHubService) {
            var summary = GitHubService.summarise(answer());
            expect(summary.state).toBe('ready');
            expect(summary.pullsLine).toBe('3 open pull requests');
            expect(summary.builds).toEqual({ status: 'down', text: '1 failing' });
            expect(summary.repos[0].build).toEqual({ label: 'Running', status: 'running', url: 'https://github.com/orion/order-sync/actions/runs/3' });
            expect(summary.repos[2].build).toBe(null);
            expect(summary.buildMix.map(function(part) { return part.status; })).toEqual(['down', 'running']);
            expect(summary.buildMix[0].share).toBe(50);
            expect(summary.counts.review).toBe(1, 'a draft does not wait for review');
        }));

        it('marks authors with initials, a steady colour, and bots', inject(function(GitHubService) {
            var pulls = GitHubService.summarise(answer()).pulls;
            expect(pulls[0].bot).toBe(true);
            expect(pulls[0].initials).toBe('D');
            expect(pulls[1].initials).toBe('AK');
            expect(pulls[1].tone).toBe(GitHubService.summarise(answer()).pulls[1].tone);
        }));

        it('says when GitHub is not connected or cannot be read, and keeps only https links', inject(function(GitHubService) {
            expect(GitHubService.summarise({ configured: false }).state).toBe('empty');
            expect(GitHubService.summarise({ configured: true, repos: [], pulls: [], error: 'GitHub refused the token' }).state).toBe('error');
            expect(GitHubService.summarise({ configured: true, repos: [], pulls: [], counts: { pulls: 1 } }).pullsLine).toBe('1 open pull request');
            expect(GitHubService.summarise({ configured: true, webUrl: 'javascript:alert(1)' }).webUrl).toBe(null);
        }));
    });

    describe('GitHubCtrl', function() {
        var scope;
        var $controller;
        var $rootScope;
        var $location;
        var $httpBackend;
        var $window;
        var savedSso;

        function numbers() { return scope.pulls.map(function(pull) { return pull.number; }); }
        function openGitHub(url) {
            $location.url(url || '/github');
            $rootScope.$digest();
            scope = $rootScope.$new();
            $controller('GitHubCtrl', { $scope: scope });
            $httpBackend.flush();
            return scope;
        }

        beforeEach(function() {
            savedSso = window.__ssoAuth;
            window.__ssoAuth = { enabled: true, authenticated: true, user: { username: 'a@b.c', name: 'A B' }, expiresAt: Date.now() + 60000 };
            module('omwPortal');
            inject(function(_$controller_, _$rootScope_, _$location_, _$httpBackend_, _$window_) {
                $controller = _$controller_;
                $rootScope = _$rootScope_;
                $location = _$location_;
                $httpBackend = _$httpBackend_;
                $window = _$window_;
                $rootScope.showToast = jasmine.createSpy('showToast');
                $httpBackend.whenGET('/api/github').respond(answer());
            });
            spyOn($window, 'open');
        });
        afterEach(function() { window.__ssoAuth = savedSso; });

        it('lists every open pull request and counts each kind', function() {
            openGitHub();
            expect(numbers()).toEqual([7, 41, 42]);
            expect(scope.showCounts).toEqual({ all: 3, review: 1, drafts: 1 });
            expect(scope.repos.length).toBe(3);
        });

        it('shows only those that need review, or drafts, and a second click shows all again', function() {
            openGitHub();
            scope.setShow('review');
            $rootScope.$digest();
            expect($location.search().show).toBe('review');
            expect(numbers()).toEqual([41]);
            scope.setShow('drafts');
            $rootScope.$digest();
            expect(numbers()).toEqual([42]);
            scope.setShow('drafts');
            $rootScope.$digest();
            expect(numbers()).toEqual([7, 41, 42]);
        });

        it('filters by any word and by repository, from the address too', function() {
            openGitHub('/github?q=quote%20draft');
            expect(scope.filter.text).toBe('quote draft');
            expect(numbers()).toEqual([42]);
            scope.filter.text = '#41';
            scope.$digest();
            expect($location.search().q).toBe('#41');
            expect(numbers()).toEqual([41]);
            scope.clearFilters();
            $rootScope.$digest();
            scope.selectRepo(scope.repos[1]);
            $rootScope.$digest();
            expect($location.search().repo).toBe('orion/quote-api');
            expect(numbers()).toEqual([41, 42]);
            expect(scope.repoName(scope.view.repo)).toBe('quote-api');
            scope.selectRepo(scope.repos[1]);
            $rootScope.$digest();
            expect(scope.view.repo).toBe(null);
        });

        it('shows only repositories with a failing build, and drops a repository that is gone', function() {
            openGitHub('/github?builds=failing&repo=orion/gone');
            expect(scope.repos.map(function(repo) { return repo.name; })).toEqual(['quote-api']);
            expect($location.search().repo).toBeUndefined();
            scope.toggleFailing();
            $rootScope.$digest();
            expect(scope.repos.length).toBe(3);
        });

        it('opens GitHub links in a new tab, https only', function() {
            openGitHub();
            var event = { stopPropagation: jasmine.createSpy('stopPropagation') };
            scope.openExternal(scope.repos[1].build.url, event);
            expect(event.stopPropagation).toHaveBeenCalled();
            expect($window.open).toHaveBeenCalledWith('https://github.com/orion/quote-api/actions/runs/9', '_blank', 'noopener,noreferrer');
            scope.openExternal(null);
            scope.openExternal('http://github.com/x');
            expect($window.open.calls.count()).toBe(1);
        });

        it('keeps the last answer when a refresh fails', function() {
            openGitHub();
            $httpBackend.expectGET('/api/github?refresh=1').respond(502);
            scope.refresh();
            $httpBackend.flush();
            expect(scope.github.state).toBe('ready');
            expect(scope.github.error).toMatch(/HTTP 502/);
            expect(numbers()).toEqual([7, 41, 42]);
        });
    });
});
