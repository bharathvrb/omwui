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
            // Most specs are about other things: GitHub answers "not connected" unless a spec says otherwise.
            $httpBackend.when('GET', '/api/github').respond({ configured: false, source: 'GitHub' });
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

    it('lists the tools of every area in the pop-up, featured first, and filters by area and text', function() {
        $httpBackend.whenGET('/api/health').respond({ configured: false, services: [] });
        scope.openTools('monitoring');
        scope.$digest();
        expect(scope.tools.open).toBe(true);
        expect(scope.groups.length).toBe(1);
        expect(scope.activeCategory().id).toBe('monitoring');
        scope.setCategory('all');
        scope.$digest();
        expect(scope.activeCategory()).toBe(null);
        expect(scope.groups.length).toBe(scope.categories.length);
        scope.groups.forEach(function(group) {
            var firstPlain = group.links.findIndex(function(link) { return !link.featured; });
            var lastFeatured = group.links.map(function(link) { return link.featured; }).lastIndexOf(true);
            if (firstPlain !== -1 && lastFeatured !== -1) expect(lastFeatured).toBeLessThan(firstPlain);
        });
        scope.tools.text = 'runbooks';
        scope.$digest();
        expect(scope.matchCount).toBeGreaterThan(0);
        expect(scope.groups[0].links[0].id).toBe('runbooks');
        scope.tools.text = 'zzzz-nothing';
        scope.$digest();
        expect(scope.groups.length).toBe(0);
        scope.openTools();
        scope.$digest();
        expect(scope.tools.text).toBe('');
        expect(scope.groups.length).toBe(scope.categories.length);
    });

    it('suggests quick links until something is a favorite, then shows the favorites', function() {
        expect(scope.suggested).toBe(true);
        expect(scope.dock.map(function(link) { return link.id; })).toEqual(window.OMW_PORTAL.quickLinks);
        var link = scope.links[0];
        scope.togglePin(link);
        expect(scope.suggested).toBe(false);
        expect(scope.dock).toEqual([link]);
        expect(scope.$root.showToast).toHaveBeenCalledWith('Added to favorites');
        scope.togglePin(link);
        expect(scope.$root.showToast).toHaveBeenCalledWith('Removed from favorites');
        expect(scope.suggested).toBe(true);
    });

    it('says "coming soon" for a tool that has no address yet', function() {
        var unlinked = scope.links.filter(function(link) { return !link.linked; })[0];
        scope.open(unlinked);
        expect(scope.$root.showToast).toHaveBeenCalledWith(unlinked.title + ' is coming soon');
    });

    it('draws one donut segment per status, in proportion', function() {
        var service = function(id, status) { return { id: id, name: id, group: 'Core', status: status, history: [] }; };
        $httpBackend.expectGET('/api/health').respond({ configured: true, checkedAt: Date.now(),
            services: [service('a', 'up'), service('b', 'up'), service('c', 'up'), service('d', 'down')] });
        $httpBackend.flush();
        expect(scope.donut.map(function(seg) { return seg.status; })).toEqual(['up', 'down']);
        expect(scope.donut[0].length).toBeCloseTo(75 - 1.6, 5);
        expect(scope.donut[1].offset).toBe(-75);
        expect(scope.health.headline).toBe('1 down');
    });

    it('opens production details on a service from the search palette', function() {
        scope.$root.$broadcast('omw:open', 'pulse');
        expect(scope.pulse.open).toBe(true);
        expect(scope.pulse.focus).toBe(null);
        scope.openPulse({ id: 'q' });
        expect(scope.pulse.focus).toBe('q');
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
        expect(scope.health.headline).toBe('All operational');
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
        expect(scope.ago(scope.now - 5 * 3600000)).toBe('5 h ago');
        expect(scope.ago(scope.now - 3 * 86400000)).toBe('3 days ago');
    });
});
