'use strict';

describe('HomeCtrl', function() {
    var scope;
    var $httpBackend;
    var $interval;

    beforeEach(function() {
        window.localStorage.removeItem('omw-portal-pins');
        window.localStorage.removeItem('omw-portal-recent');
        module('omwPortal');
        inject(function($controller, $rootScope, _$httpBackend_, _$interval_) {
            $httpBackend = _$httpBackend_;
            $interval = _$interval_;
            $rootScope.showToast = jasmine.createSpy('showToast');
            scope = $rootScope.$new();
            $controller('HomeCtrl', { $scope: scope });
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

    it('groups the launchpad by area, featured cards first, and filters by area and text', function() {
        $httpBackend.whenGET('/api/health').respond({ configured: false, services: [] });
        scope.$digest();
        expect(scope.groups.length).toBe(scope.categories.length);
        scope.groups.forEach(function(group) {
            var firstPlain = group.links.findIndex(function(link) { return !link.featured; });
            var lastFeatured = group.links.map(function(link) { return link.featured; }).lastIndexOf(true);
            if (firstPlain !== -1 && lastFeatured !== -1) expect(lastFeatured).toBeLessThan(firstPlain);
        });
        scope.setCategory('monitoring');
        scope.$digest();
        expect(scope.groups.length).toBe(1);
        expect(scope.groups[0].category.id).toBe('monitoring');
        scope.setCategory('all');
        scope.filter.text = 'runbooks';
        scope.$digest();
        expect(scope.matchCount).toBeGreaterThan(0);
        expect(scope.groups[0].links[0].id).toBe('runbooks');
        scope.filter.text = 'zzzz-nothing';
        scope.$digest();
        expect(scope.groups.length).toBe(0);
        scope.clearFilter();
        scope.$digest();
        expect(scope.groups.length).toBe(scope.categories.length);
    });

    it('pins a tool into the shortcuts and says so', function() {
        var link = scope.links[0];
        scope.togglePin(link);
        expect(scope.pinned).toEqual([link]);
        expect(scope.$root.showToast).toHaveBeenCalledWith(link.title + ' pinned to your shortcuts');
    });

    it('says "coming soon" for a card that has no address yet', function() {
        var unlinked = scope.links.filter(function(link) { return !link.linked; })[0];
        scope.open(unlinked);
        expect(scope.$root.showToast).toHaveBeenCalledWith(unlinked.title + ': link coming soon');
    });

    it('loads production health, shows an empty state when nothing is configured, and refreshes on a timer', function() {
        $httpBackend.expectGET('/api/health').respond({ configured: false, services: [], intervalSeconds: 60 });
        $httpBackend.flush();
        expect(scope.healthState).toBe('empty');
        $httpBackend.expectGET('/api/health').respond({ configured: true, checkedAt: Date.now(),
            services: [{ id: 'q', name: 'QuoteData', group: 'Core', status: 'up', history: [] }] });
        $interval.flush(window.APP_CONFIG.healthRefreshSeconds * 1000);
        $httpBackend.flush();
        expect(scope.healthState).toBe('ready');
        expect(scope.health.headline).toBe('All systems operational');
    });

    it('keeps the last good result when a later check fails', function() {
        $httpBackend.expectGET('/api/health').respond({ configured: true, services: [{ id: 'q', name: 'Q', group: 'Core', status: 'up', history: [] }] });
        $httpBackend.flush();
        $httpBackend.expectGET('/api/health?refresh=1').respond(502);
        scope.loadHealth(true);
        $httpBackend.flush();
        expect(scope.healthState).toBe('ready');
        expect(scope.healthError).toMatch(/HTTP 502/);
    });

    it('formats response times and ages', function() {
        expect(scope.latency(null)).toBe('—');
        expect(scope.latency(84)).toBe('84 ms');
        expect(scope.latency(1840)).toBe('1.8 s');
        expect(scope.ago(null)).toBe('not yet');
        expect(scope.ago(scope.now - 10000)).toBe('just now');
        expect(scope.ago(scope.now - 180000)).toBe('3 min ago');
    });
});
