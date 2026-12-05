'use strict';

// Production health as the server measured it (see health-checks.js). The browser never calls a service itself.
angular.module('omwPortal')
    .factory('HealthService', ['$http', 'LiveStore', function($http, LiveStore) {
        var LABELS = { up: 'Operational', degraded: 'Slow', down: 'Down', unknown: 'Not checked yet' };
        var STORE_LABELS = { up: 'Operational', degraded: 'Needs a look', down: 'Down', unknown: 'Not connected' };
        // Data stores carry an icon; web services are the default and need none.
        var ICONS = { mongodb: 'bi-database', redis: 'bi-lightning-charge' };
        var SEVERITY = { down: 0, degraded: 1, unknown: 2, up: 3 };

        function summarise(data) {
            var services = Array.isArray(data && data.services) ? data.services : [];
            var counts = { up: 0, degraded: 0, down: 0, unknown: 0 };
            services.forEach(function(service) {
                if (!LABELS[service.status]) service.status = 'unknown';
                service.store = !!ICONS[service.type];
                service.statusLabel = (service.store ? STORE_LABELS : LABELS)[service.status];
                service.icon = ICONS[service.type] || null;
                service.facts = Array.isArray(service.facts) ? service.facts : [];
                service.history = Array.isArray(service.history) ? service.history : [];
                counts[service.status]++;
            });
            // The home card shows the first few: problems first, otherwise in the order the server lists them.
            var attention = services.map(function(service, index) { return { service: service, index: index }; })
                .sort(function(a, b) {
                    var difference = (SEVERITY[a.service.status] === undefined ? 2 : SEVERITY[a.service.status]) -
                        (SEVERITY[b.service.status] === undefined ? 2 : SEVERITY[b.service.status]);
                    return difference || a.index - b.index;
                }).map(function(item) { return item.service; });
            var overall = !services.length ? 'none'
                : counts.down ? 'down' : counts.degraded ? 'degraded' : counts.unknown === services.length ? 'unknown' : 'up';
            var groups = [];
            services.forEach(function(service) {
                var group = groups.filter(function(item) { return item.name === service.group; })[0];
                if (!group) groups.push(group = { name: service.group, services: [] });
                group.services.push(service);
            });
            // Ring segments for the summary donut (pathLength 100); a small gap separates segments.
            var ring = [];
            var start = 0;
            var parts = ['up', 'degraded', 'down', 'unknown'].filter(function(key) { return counts[key]; });
            parts.forEach(function(key) {
                var share = counts[key] / services.length * 100;
                ring.push({ status: key, length: Math.max(share - (parts.length > 1 ? 1.6 : 0), .5), offset: -start });
                start += share;
            });
            return {
                configured: !!(data && data.configured),
                state: data && data.configured ? 'ready' : 'empty',
                checkedAt: data && Number.isFinite(data.checkedAt) ? data.checkedAt : null,
                intervalSeconds: data && data.intervalSeconds || 60,
                services: services,
                attention: attention,
                groups: groups,
                counts: counts,
                ring: ring,
                stores: services.filter(function(service) { return service.store; }).length,
                healthy: counts.up + counts.degraded,
                overall: overall,
                headline: {
                    none: 'Not connected',
                    up: 'All operational',
                    degraded: 'Some services slow',
                    down: counts.down + ' down',
                    unknown: 'Waiting for first check'
                }[overall]
            };
        }

        function load(refresh) {
            return $http.get('/api/health' + (refresh ? '?refresh=1' : ''), { cache: false }).then(function(response) {
                return summarise(response.data);
            });
        }

        return {
            load: load,
            summarise: summarise,
            // The copy the home page, the production page and the navigation share.
            store: LiveStore('Health', load)
        };
    }]);
