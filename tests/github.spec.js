'use strict';

describe('GitHub on the home page', function() {
    var scope;
    var $httpBackend;
    var $window;
    var GitHubService;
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
                { repo: 'quote-api', repoFullName: 'orion/quote-api', number: 41, title: 'Add retry to the billing adapter', author: 'asha', url: 'https://github.com/orion/quote-api/pull/41', updatedAt: now - 3600000, reviewers: 1 },
                { repo: 'quote-api', repoFullName: 'orion/quote-api', number: 42, title: 'New schema', author: 'ravi', draft: true, url: null, updatedAt: now - 7200000 }
            ],
            counts: { repos: 3, pulls: 3, drafts: 1, failing: 1, running: 1, passing: 0 }
        };
    }

    beforeEach(function() {
        module('omwPortal');
        inject(function($controller, $rootScope, _$httpBackend_, _$window_, _GitHubService_) {
            $httpBackend = _$httpBackend_;
            $window = _$window_;
            GitHubService = _GitHubService_;
            $rootScope.showToast = function() {};
            $httpBackend.when('GET', '/api/health').respond({ configured: false, services: [] });
            scope = $rootScope.$new();
            $controller('HomeCtrl', { $scope: scope });
        });
        spyOn($window, 'open');
    });

    it('sums up builds and pull requests for the tile', function() {
        $httpBackend.when('GET', '/api/github').respond(answer());
        $httpBackend.flush();
        expect(scope.githubState).toBe('ready');
        expect(scope.githubLine()).toBe('3 open pull requests');
        expect(scope.github.builds).toEqual({ status: 'down', text: '1 failing' });
        expect(scope.github.repos[0].build).toEqual({ label: 'Running', status: 'running', url: 'https://github.com/orion/order-sync/actions/runs/3' });
        expect(scope.github.repos[2].build).toBe(null);
    });

    it('says when GitHub is not connected, and when it cannot be reached', function() {
        $httpBackend.when('GET', '/api/github').respond({ configured: false, source: 'GitHub' });
        expect(scope.githubLine()).toBe('Loading…');
        $httpBackend.flush();
        expect(scope.githubState).toBe('empty');
        expect(scope.githubLine()).toBe('Not connected');

        var summary = GitHubService.summarise({ configured: true, repos: [], pulls: [], error: 'GitHub refused the token' });
        expect(summary.state).toBe('error');
        expect(GitHubService.summarise({ configured: true, repos: [], pulls: [], counts: { pulls: 1 } }).pullsLine).toBe('1 open pull request');
        expect(GitHubService.summarise({ configured: true, webUrl: 'javascript:alert(1)' }).webUrl).toBe(null);
    });

    it('opens on pull requests, filters by any word, and switches to repositories', function() {
        $httpBackend.when('GET', '/api/github').respond(answer());
        $httpBackend.flush();
        scope.$root.$broadcast('omw:open', 'github');
        expect(scope.gh.open).toBe(true);
        expect(scope.gh.tab).toBe('pulls');
        expect(scope.ghPulls().length).toBe(3);
        scope.gh.text = 'quote draft';
        expect(scope.ghPulls().map(function(pull) { return pull.number; })).toEqual([42]);
        scope.gh.text = '#41';
        expect(scope.ghPulls().map(function(pull) { return pull.number; })).toEqual([41]);
        scope.gh.text = 'failing';
        expect(scope.ghRepos().map(function(repo) { return repo.name; })).toEqual(['quote-api']);
        scope.openGitHub('repos');
        expect(scope.gh.tab).toBe('repos');
        expect(scope.gh.text).toBe('');
    });

    it('opens GitHub links in a new tab, https only', function() {
        $httpBackend.when('GET', '/api/github').respond(answer());
        $httpBackend.flush();
        var event = { stopPropagation: jasmine.createSpy('stopPropagation') };
        scope.openExternal(scope.github.repos[1].build.url, event);
        expect(event.stopPropagation).toHaveBeenCalled();
        expect($window.open).toHaveBeenCalledWith('https://github.com/orion/quote-api/actions/runs/9', '_blank', 'noopener,noreferrer');
        scope.openExternal(null);
        scope.openExternal('http://github.com/x');
        expect($window.open.calls.count()).toBe(1);
    });

    it('keeps the last summary when a refresh fails', function() {
        $httpBackend.when('GET', '/api/github').respond(answer());
        $httpBackend.flush();
        $httpBackend.expectGET('/api/github?refresh=1').respond(502);
        scope.loadGitHub(true);
        $httpBackend.flush();
        expect(scope.githubState).toBe('ready');
        expect(scope.githubError).toMatch(/HTTP 502/);
    });
});
