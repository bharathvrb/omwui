'use strict';

// Production health as the server measured it (see health-checks.js). The browser never calls a service itself.
angular.module('omwPortal')
    .factory('HealthService', ['$http', function($http) {
        var LABELS = { up: 'Operational', degraded: 'Slow', down: 'Down', unknown: 'Not checked yet' };

        function summarise(data) {
            var services = Array.isArray(data && data.services) ? data.services : [];
            var counts = { up: 0, degraded: 0, down: 0, unknown: 0 };
            services.forEach(function(service) {
                service.statusLabel = LABELS[service.status] || LABELS.unknown;
                counts[LABELS[service.status] ? service.status : 'unknown']++;
            });
            var overall = !services.length ? 'none'
                : counts.down ? 'down' : counts.degraded ? 'degraded' : counts.unknown === services.length ? 'unknown' : 'up';
            var groups = [];
            services.forEach(function(service) {
                var group = groups.filter(function(item) { return item.name === service.group; })[0];
                if (!group) groups.push(group = { name: service.group, services: [] });
                group.services.push(service);
            });
            return {
                configured: !!(data && data.configured),
                checkedAt: data && Number.isFinite(data.checkedAt) ? data.checkedAt : null,
                intervalSeconds: data && data.intervalSeconds || 60,
                services: services,
                groups: groups,
                counts: counts,
                healthy: counts.up + counts.degraded,
                overall: overall,
                headline: {
                    none: 'No services are being checked yet',
                    up: 'All systems operational',
                    degraded: 'Operational, some services are slow',
                    down: counts.down + (counts.down === 1 ? ' service is down' : ' services are down'),
                    unknown: 'Waiting for the first check'
                }[overall]
            };
        }

        return {
            load: function(refresh) {
                return $http.get('/api/health' + (refresh ? '?refresh=1' : ''), { cache: false }).then(function(response) {
                    return summarise(response.data);
                });
            },
            summarise: summarise
        };
    }]);
