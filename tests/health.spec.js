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
        expect(summary.headline).toBe('1 down');
        expect(summary.groups.map(function(group) { return group.name; })).toEqual(['Core', 'Apps']);
        expect(summary.services[1].statusLabel).toBe('Slow');
    });

    it('says all operational only when every checked service is up', function() {
        expect(HealthService.summarise({ configured: true, services: [service('a', 'up')] }).headline).toBe('All operational');
        expect(HealthService.summarise({ configured: true, services: [service('a', 'up'), service('b', 'degraded')] }).overall).toBe('degraded');
        expect(HealthService.summarise({ configured: true, services: [service('a', 'unknown')] }).overall).toBe('unknown');
    });

    it('puts problems first for the home card and marks data stores with their kind', function() {
        var db = { id: 'db', name: 'Orion DB', group: 'Data stores', type: 'mongodb', kind: 'MongoDB', status: 'unknown', history: [] };
        var cache = { id: 'cache', name: 'Orion cache', group: 'Data stores', type: 'redis', kind: 'Redis', status: 'degraded', history: [] };
        var summary = HealthService.summarise({ configured: true,
            services: [service('a', 'up'), db, service('b', 'down'), cache, service('c', 'up')] });
        expect(summary.attention.map(function(item) { return item.id; })).toEqual(['b', 'cache', 'db', 'a', 'c']);
        expect(summary.services.map(function(item) { return item.id; })).toEqual(['a', 'db', 'b', 'cache', 'c']);
        expect(db.icon).toBe('bi-database');
        expect(cache.icon).toBe('bi-lightning-charge');
        expect(summary.services[0].icon).toBe(null);
        expect(db.statusLabel).toBe('Not connected');
        expect(cache.statusLabel).toBe('Needs a look');
        expect(db.facts).toEqual([]);
    });

    it('draws one ring segment per status, in proportion, and counts data stores', function() {
        var db = { id: 'db', name: 'Orion DB', group: 'Data stores', type: 'mongodb', status: 'up', history: [] };
        var summary = HealthService.summarise({ configured: true,
            services: [service('a', 'up'), service('b', 'up'), db, service('d', 'down')] });
        expect(summary.ring.map(function(seg) { return seg.status; })).toEqual(['up', 'down']);
        expect(summary.ring[0].length).toBeCloseTo(75 - 1.6, 5);
        expect(summary.ring[1].offset).toBe(-75);
        expect(summary.stores).toBe(1);
        expect(db.store).toBe(true);
        expect(summary.headline).toBe('1 down');
    });

    it('treats a status it does not know as not checked', function() {
        var summary = HealthService.summarise({ configured: true, services: [service('a', 'sideways')] });
        expect(summary.services[0].status).toBe('unknown');
        expect(summary.counts.unknown).toBe(1);
        expect(summary.overall).toBe('unknown');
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
