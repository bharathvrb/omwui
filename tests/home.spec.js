'use strict';

describe('HomeCtrl', function() {
    var scope;
    var $httpBackend;
    var $interval;
    var $controller;
    var $rootScope;
    var PortalService;

    function createHome() {
        scope = $rootScope.$new();
        $controller('HomeCtrl', { $scope: scope });
        return scope;
    }

    beforeEach(function() {
        window.localStorage.removeItem('omw-portal-pins');
        window.localStorage.removeItem('omw-portal-recent');
        module('omwPortal');
        inject(function(_$controller_, _$rootScope_, _$httpBackend_, _$interval_, _PortalService_) {
            $controller = _$controller_;
            $rootScope = _$rootScope_;
            $httpBackend = _$httpBackend_;
            $interval = _$interval_;
            PortalService = _PortalService_;
            $rootScope.showToast = jasmine.createSpy('showToast');
            // Most specs are about other things: GitHub answers "not connected" unless a spec says otherwise.
            $httpBackend.when('GET', '/api/github').respond({ configured: false, source: 'GitHub' });
            createHome();
        });
    });
    afterEach(function() {
        window.localStorage.removeItem('omw-portal-pins');
        window.localStorage.removeItem('omw-portal-recent');
    });

    it('greets by time of day and shows the configured clocks', function() {
        expect(scope.greeting).toMatch(/^(Good morning|Good afternoon|Good evening|Working late)$/);
        expect(scope.clocks.length).toBe(window.APP_CONFIG.clocks.length);
        expect(scope.clocks[0].time).toBeTruthy();
    });

    it('suggests quick links until something is a favorite, then shows the favorites', function() {
        expect(scope.suggested).toBe(true);
        expect(scope.dock.map(function(link) { return link.id; })).toEqual(window.OMW_PORTAL.quickLinks);
        var link = PortalService.links()[0];
        PortalService.togglePin(link);
        createHome();
        expect(scope.suggested).toBe(false);
        expect(scope.dock).toEqual([link]);
    });

    it('links each area to its page on the Tools page', function() {
        expect(scope.categories.length).toBeGreaterThan(0);
        expect(scope.countIn(scope.categories[0].id)).toBe(PortalService.linksIn(scope.categories[0].id).length);
    });

    it('says "coming soon" for a tool that has no address yet', function() {
        var unlinked = PortalService.links().filter(function(link) { return !link.linked; })[0];
        scope.open(unlinked);
        expect(scope.$root.showToast).toHaveBeenCalledWith(unlinked.title + ' is coming soon');
    });

    it('shows production from the shared live copy and refreshes it on a timer', inject(function(HealthService) {
        expect(scope.health).toBe(HealthService.store);
        $httpBackend.expectGET('/api/health').respond({ configured: false, services: [], intervalSeconds: 60 });
        $httpBackend.flush();
        expect(scope.health.state).toBe('empty');
        $httpBackend.expectGET('/api/health').respond({ configured: true, checkedAt: Date.now(),
            services: [{ id: 'q', name: 'QuoteData', group: 'Core', status: 'up', history: [] }] });
        $httpBackend.expectGET('/api/github').respond({ configured: false });
        $interval.flush(window.APP_CONFIG.healthRefreshSeconds * 1000);
        $httpBackend.flush();
        expect(scope.health.state).toBe('ready');
        expect(scope.health.data.headline).toBe('All operational');
        expect(scope.serviceHref({ id: 'quote data' })).toBe('#!/production?service=quote%20data');
    }));

    it('sums up GitHub in one line for its tile', function() {
        $httpBackend.whenGET('/api/health').respond({ configured: false, services: [] });
        expect(scope.githubLine()).toBe('Loading…');
        $httpBackend.flush();
        expect(scope.githubLine()).toBe('Not connected');
    });
});

describe('Format filters', function() {
    beforeEach(module('omwPortal'));

    it('says how long ago something happened', inject(function($filter) {
        var ago = $filter('omwAgo');
        var now = Date.now();
        expect(ago(null, now)).toBe('not yet');
        expect(ago(now - 10000, now)).toBe('just now');
        expect(ago(now - 180000, now)).toBe('3 min ago');
        expect(ago(now - 5 * 3600000, now)).toBe('5 h ago');
        expect(ago(now - 3 * 86400000, now)).toBe('3 days ago');
        expect(ago(new Date(now - 180000).toISOString(), now)).toBe('3 min ago');
    }));

    it('formats response times', inject(function($filter) {
        var latency = $filter('omwLatency');
        expect(latency(null)).toBe('—');
        expect(latency(84)).toBe('84 ms');
        expect(latency(1840)).toBe('1.8 s');
    }));
});
