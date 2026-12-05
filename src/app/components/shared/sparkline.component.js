'use strict';

// Latency over the last checks of one service, as a small line with a soft fill. Failed checks are
// marked as red ticks on the baseline, because a failed check has no meaningful latency.
angular.module('omwPortal')
    .component('omwSparkline', {
        bindings: { history: '<', status: '@' },
        template:
            '<svg class="omw-spark" ng-class="\'is-\' + $ctrl.status" viewBox="0 0 160 40" preserveAspectRatio="none" aria-hidden="true" focusable="false">' +
            '<path class="omw-spark-area" ng-attr-d="{{$ctrl.area}}" ng-if="$ctrl.area"></path>' +
            '<polyline class="omw-spark-line" ng-attr-points="{{$ctrl.points}}" ng-if="$ctrl.points"></polyline>' +
            '<line class="omw-spark-fail" ng-repeat="x in $ctrl.failures track by $index" ng-attr-x1="{{x}}" ng-attr-x2="{{x}}" y1="34" y2="40"></line>' +
            '<circle class="omw-spark-dot" ng-if="$ctrl.last" ng-attr-cx="{{$ctrl.last.x}}" ng-attr-cy="{{$ctrl.last.y}}" r="2.6"></circle>' +
            '<line class="omw-spark-empty" ng-if="!$ctrl.points" x1="0" x2="160" y1="39" y2="39"></line>' +
            '</svg>',
        controller: function() {
            var ctrl = this;
            ctrl.width = 160;   // keep in step with the viewBox in the template
            ctrl.height = 40;
            ctrl.$onChanges = function() {
                var list = Array.isArray(ctrl.history) ? ctrl.history : [];
                var slots = Math.max(list.length - 1, 1);
                var values = list.filter(function(item) { return item.status !== 'down'; }).map(function(item) { return item.latencyMs; });
                var max = Math.max.apply(null, values.concat([1]));
                var top = 4;
                var bottom = ctrl.height - 3;
                var points = [];
                ctrl.failures = [];
                list.forEach(function(item, index) {
                    var x = Math.round(index / slots * ctrl.width * 10) / 10;
                    if (item.status === 'down') {
                        ctrl.failures.push(x);
                    } else {
                        points.push({ x: x, y: Math.round((bottom - (item.latencyMs / max) * (bottom - top)) * 10) / 10 });
                    }
                });
                if (points.length === 1) points.unshift({ x: 0, y: points[0].y });
                ctrl.points = points.length ? points.map(function(p) { return p.x + ',' + p.y; }).join(' ') : '';
                ctrl.area = points.length ? 'M' + points[0].x + ',' + ctrl.height + ' L' + ctrl.points.replace(/ /g, ' L') +
                    ' L' + points[points.length - 1].x + ',' + ctrl.height + ' Z' : '';
                ctrl.last = points[points.length - 1] || null;
            };
        }
    });

// The production ring: one segment per status, from HealthService's summary.ring. What sits in the middle
// (a count, an icon) is passed in: <omw-donut ring="summary.ring"><strong>5</strong></omw-donut>.
angular.module('omwPortal')
    .component('omwDonut', {
        bindings: { ring: '<' },
        transclude: true,
        template:
            '<svg class="omw-donut" viewBox="0 0 120 120" aria-hidden="true" focusable="false">' +
            '<circle class="omw-donut-track" cx="60" cy="60" r="50" pathLength="100"></circle>' +
            '<circle class="omw-donut-seg" ng-repeat="seg in $ctrl.ring track by seg.status" ng-class="\'is-\' + seg.status" cx="60" cy="60" r="50"' +
            ' pathLength="100" ng-attr-stroke-dasharray="{{seg.length}} 100" ng-attr-stroke-dashoffset="{{seg.offset}}"></circle>' +
            '</svg>' +
            '<div class="omw-donut-center" aria-hidden="true" ng-transclude></div>'
    });
