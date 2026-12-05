'use strict';

describe('HealthService', function() {
    var HealthService;
    var $httpBackend;

    beforeEach(module('omwPortal'));
    beforeEach(inject(function(_HealthService_, _$httpBackend_) {
        HealthService = _HealthService_;
        $httpBackend = _$httpBackend_;
    }));
    afterEach(function() {
        $httpBackend.verifyNoOutstandingExpectation();
        $httpBackend.verifyNoOutstandingRequest();
    });

    function service(id, status, group) {
        return { id: id, name: id, group: group || 'Core', status: status, history: [] };
    }

    it('summarises an empty answer', function() {
        var summary = HealthService.summarise({ configured: false, services: [] });
        expect(summary.overall).toBe('none');
        expect(summary.configured).toBe(false);
    });

    it('reports the worst status first and counts slow services as healthy', function() {
        var summary = HealthService.summarise({ configured: true, services: [service('a', 'up'), service('b', 'degraded'), service('c', 'down', 'Apps')] });
        expect(summary.overall).toBe('down');
        expect(summary.healthy).toBe(2);
        expect(summary.headline).toBe('1 service is down');
        expect(summary.groups.map(function(group) { return group.name; })).toEqual(['Core', 'Apps']);
        expect(summary.services[1].statusLabel).toBe('Slow');
    });

    it('says all systems are operational only when every checked service is up', function() {
        expect(HealthService.summarise({ configured: true, services: [service('a', 'up')] }).headline).toBe('All systems operational');
        expect(HealthService.summarise({ configured: true, services: [service('a', 'up'), service('b', 'degraded')] }).overall).toBe('degraded');
        expect(HealthService.summarise({ configured: true, services: [service('a', 'unknown')] }).overall).toBe('unknown');
    });

    it('asks the server, adding refresh=1 for a manual check', function() {
        var result;
        $httpBackend.expectGET('/api/health?refresh=1').respond({ configured: true, checkedAt: 5, services: [service('a', 'up')] });
        HealthService.load(true).then(function(summary) { result = summary; });
        $httpBackend.flush();
        expect(result.overall).toBe('up');
        expect(result.checkedAt).toBe(5);
    });
});
