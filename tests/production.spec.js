'use strict';

describe('ProductionCtrl', function() {
    var scope;
    var $controller;
    var $rootScope;
    var $location;
    var $httpBackend;
    var $window;
    var savedSso;

    function service(id, status, extra) {
        return angular.extend({ id: id, name: id, group: 'Core', status: status, latencyMs: 80,
            history: [{ at: 1, status: status, latencyMs: 80 }, { at: 2, status: status, latencyMs: 90 }] }, extra);
    }
    function answer() {
        return { configured: true, checkedAt: Date.now(), intervalSeconds: 60, services: [
            service('quote-api', 'up'),
            service('quote-ui', 'down', { group: 'Apps', detail: 'HTTP 503' }),
            service('orion-db', 'up', { group: 'Data stores', type: 'mongodb', facts: [{ label: 'Role', value: 'Primary' }],
                dashboardUrl: 'https://ops.example.com/db' }),
            service('orion-cache', 'degraded', { group: 'Data stores', type: 'redis' })
        ] };
    }
    // Signed in and on the Production page, so a change of address reaches the page as $routeUpdate.
    function openProduction(url) {
        $location.url(url || '/production');
        $rootScope.$digest();
        scope = $rootScope.$new();
        $controller('ProductionCtrl', { $scope: scope });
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
            $httpBackend.whenGET('/api/health').respond(answer());
        });
        spyOn($window, 'open');
        spyOn($window.history, 'back');
    });
    afterEach(function() { window.__ssoAuth = savedSso; });

    it('groups every service and data store and counts each kind', function() {
        openProduction();
        expect(scope.groups.map(function(group) { return group.name; })).toEqual(['Core', 'Apps', 'Data stores']);
        expect(scope.shown).toBe(4);
        expect(scope.typeCounts).toEqual({ all: 4, services: 2, stores: 2 });
        expect(scope.health.data.headline).toBe('1 down');
    });

    it('filters by status and type through the address, and clears both', function() {
        openProduction();
        scope.setStatus('down');
        $rootScope.$digest();
        expect($location.search().status).toBe('down');
        expect(scope.view.status).toBe('down');
        expect(scope.shown).toBe(1);
        expect(scope.statusLabel('down')).toBe('Down');
        scope.setStatus('down');
        $rootScope.$digest();
        expect(scope.view.status).toBe(null, 'a second click on the same tile shows everything again');
        scope.setType('stores');
        $rootScope.$digest();
        expect(scope.groups.map(function(group) { return group.name; })).toEqual(['Data stores']);
        scope.setStatus('down');
        $rootScope.$digest();
        expect(scope.shown).toBe(0);
        scope.clearFilters();
        $rootScope.$digest();
        expect(scope.shown).toBe(4);
        expect($location.search()).toEqual({});
    });

    it('opens one service in the side panel from the address, and keeps it up to date', function() {
        openProduction('/production?service=orion-db');
        expect(scope.detail.open).toBe(true);
        expect(scope.selected.name).toBe('orion-db');
        expect(scope.recent.map(function(check) { return check.at; })).toEqual([2, 1]);
        scope.openDashboard(scope.selected);
        expect($window.open).toHaveBeenCalledWith('https://ops.example.com/db', '_blank', 'noopener,noreferrer');
        // Closing a panel that came from a link takes the service out of the address without adding history.
        scope.closeService();
        $rootScope.$digest();
        expect($location.search().service).toBeUndefined();
        expect($window.history.back).not.toHaveBeenCalled();
    });

    it('steps back in history when it closes a panel it opened', function() {
        openProduction();
        scope.openService(scope.groups[0].services[0]);
        $rootScope.$digest();
        expect($location.search().service).toBe('quote-api');
        expect(scope.detail.open).toBe(true);
        scope.closeService();
        $rootScope.$digest();
        expect($window.history.back).toHaveBeenCalled();
    });

    it('forgets a service that is no longer listed', function() {
        openProduction('/production?service=gone');
        expect(scope.detail.open).toBe(false);
        expect($location.search().service).toBeUndefined();
    });

    it('refreshes on request and opens only https dashboards', function() {
        openProduction();
        $httpBackend.expectGET('/api/health?refresh=1').respond(answer());
        scope.refresh();
        $httpBackend.flush();
        scope.openDashboard({ dashboardUrl: 'http://plain.example.com' });
        expect($window.open).not.toHaveBeenCalled();
    });
});
