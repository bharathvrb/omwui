'use strict';

// Small formats used on every page.
angular.module('omwPortal')
    // {{ timestamp | omwAgo:now }} (milliseconds or an ISO date): "just now", "5 min ago", "3 h ago", "2 days ago". Pass $root.now (or a page clock)
    // so the label moves on as time passes.
    .filter('omwAgo', [function() {
        return function(timestamp, now) {
            var time = typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp;
            if (!time || !Number.isFinite(time)) return 'not yet';
            var seconds = Math.max(0, Math.round(((now || Date.now()) - time) / 1000));
            if (seconds < 45) return 'just now';
            var minutes = Math.round(seconds / 60);
            var hours = Math.round(minutes / 60);
            return minutes < 60 ? minutes + ' min ago' : hours < 48 ? hours + ' h ago' : Math.round(hours / 24) + ' days ago';
        };
    }])
    // {{ ms | omwLatency }}: "84 ms", "1.8 s", or "—" when there is no measurement.
    .filter('omwLatency', [function() {
        return function(ms) {
            return ms === null || ms === undefined ? '—' : ms >= 1000 ? (ms / 1000).toFixed(1) + ' s' : ms + ' ms';
        };
    }]);
