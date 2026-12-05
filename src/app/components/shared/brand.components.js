'use strict';

angular.module('omwPortal')
    // The Comcast logo slot. It shows the official files named in config.js (brand.logoUrl, and
    // brand.logoOnDarkUrl on dark backgrounds). Until a file is there it falls back to a text wordmark,
    // so the header never shows a broken image. tone="dark" always uses the version for dark backgrounds.
    .directive('omwBrandLogo', ['$window', function($window) {
        return {
            restrict: 'E',
            link: function(scope, element, attrs) {
                var brand = ($window.APP_CONFIG && $window.APP_CONFIG.brand) || {};
                var name = brand.name || 'Comcast';
                var host = element[0];
                host.classList.add('omw-brand-logo');
                host.setAttribute('role', 'img');
                host.setAttribute('aria-label', name);

                function wordmark() {
                    var mark = $window.document.createElement('span');
                    mark.className = 'omw-wordmark';
                    mark.setAttribute('aria-hidden', 'true');
                    mark.textContent = name.toUpperCase();
                    return mark;
                }

                function variant(className, src) {
                    var slot = $window.document.createElement('span');
                    slot.className = className;
                    if (!src || !/^(?:assets\/|\/|https:\/\/)/.test(src)) {
                        slot.appendChild(wordmark());
                    } else {
                        var image = $window.document.createElement('img');
                        image.alt = '';
                        image.decoding = 'async';
                        image.addEventListener('error', function() {
                            if (image.parentNode) slot.replaceChild(wordmark(), image);
                        }, { once: true });
                        image.src = src;
                        slot.appendChild(image);
                    }
                    host.appendChild(slot);
                }

                if (attrs.tone === 'dark') {
                    variant('omw-logo-any', brand.logoOnDarkUrl || brand.logoUrl);
                } else {
                    variant('omw-logo-on-light', brand.logoUrl);
                    variant('omw-logo-on-dark', brand.logoOnDarkUrl || brand.logoUrl);
                }
            }
        };
    }])
    // The Orion Middleware mark: the Orion constellation, its six brightest stars in the six Comcast colours.
    // variant="paint" (sign-in) has no tile: the lines trace themselves in and each star pops in with a glow.
    .directive('omwOrionMark', [function() {
        var STARS = [
            { id: 'meissa', x: 50, y: 12, r: 2.6, tone: 'yellow' },
            { id: 'betelgeuse', x: 27, y: 30, r: 4.4, tone: 'orange' },
            { id: 'bellatrix', x: 73, y: 33, r: 3.3, tone: 'purple' },
            { id: 'alnitak', x: 41, y: 62, r: 2.7, tone: 'white' },
            { id: 'alnilam', x: 50, y: 59, r: 3.1, tone: 'red' },
            { id: 'mintaka', x: 59, y: 56, r: 2.7, tone: 'white' },
            { id: 'saiph', x: 33, y: 98, r: 3.1, tone: 'green' },
            { id: 'rigel', x: 75, y: 95, r: 4.2, tone: 'blue' }
        ];
        var LINES = [
            ['meissa', 'betelgeuse'], ['meissa', 'bellatrix'], ['betelgeuse', 'alnitak'], ['bellatrix', 'mintaka'],
            ['alnitak', 'alnilam'], ['alnilam', 'mintaka'], ['alnitak', 'saiph'], ['mintaka', 'rigel']
        ];
        var byId = {};
        STARS.forEach(function(star) { byId[star.id] = star; });

        function svg(paint) {
            return '<svg viewBox="0 0 100 120" focusable="false" aria-hidden="true">' +
                LINES.map(function(pair, index) {
                    var a = byId[pair[0]];
                    var b = byId[pair[1]];
                    return '<line class="omw-orion-line" x1="' + a.x + '" y1="' + a.y + '" x2="' + b.x + '" y2="' + b.y + '"' +
                        (paint ? ' pathLength="1" style="--i:' + index + '"' : '') + '/>';
                }).join('') +
                STARS.map(function(star, index) {
                    var r = star.r * 1.6;
                    var at = ' cx="' + star.x + '" cy="' + star.y + '"';
                    var order = paint ? ' style="--i:' + index + '"' : '';
                    return (paint ? '<circle class="omw-orion-halo tone-' + star.tone + '"' + at + ' r="' + (r * 2.4).toFixed(1) + '"' + order + '/>' : '') +
                        '<circle class="omw-orion-core tone-' + star.tone + '"' + at + ' r="' + r.toFixed(1) + '"' + order + '/>';
                }).join('') +
                '</svg>';
        }

        return {
            restrict: 'E',
            link: function(scope, element, attrs) {
                var paint = attrs.variant === 'paint';
                element[0].classList.add('omw-orion-mark');
                if (paint) element[0].classList.add('omw-orion-paint');
                element[0].innerHTML = svg(paint);
            }
        };
    }]);
