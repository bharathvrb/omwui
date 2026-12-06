'use strict';

// The colour side of the sign-in page: the six Comcast colours as solid, full-width bands that fill the side like
// liquid poured in from the left. The six flow in together as one smooth body: its front edge is a soft wave, leaning
// so the top colour leads, and the lines between the colours sway as they flow (most near the front), then calm down
// like settling water until the bands are straight and hard-edged. While sign-in is under way (busy) the colours draw
// back a little from the far edge and ripple gently, as a progress sign.
//
// Drawn as SVG, one frame at a time with requestAnimationFrame: the motion is worked out from the clock (so it runs at
// the same speed at any frame rate, and a slow frame never makes it jump), with a soft start and a damped settle.
// With reduced motion the bands are simply there. All colours come from the theme (--brand-*), set through tone-*
// classes; the cover over the part not yet filled uses the page background.
//   <omw-bands busy="signingIn"></omw-bands>
angular.module('omwPortal')
    .directive('omwBands', ['$window', function($window) {
        // Top to bottom, in the order of the brand stripe (tests/css.server.test.cjs checks).
        var TONES = ['yellow', 'orange', 'red', 'purple', 'blue', 'green'];
        var SVG = 'http://www.w3.org/2000/svg';
        var TURN = Math.PI * 2;
        var DELAY = 0.15;   // seconds before the colours start to flow
        var FLOW = 4.4;     // seconds for the front to cross the side
        var SETTLE = 0.7;   // seconds: how quickly the swaying dies away once the side is full (time constant)

        function clamp(value, low, high) { return Math.min(high, Math.max(low, value)); }
        function smoothstep(t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); }
        // A CSS-style cubic-bezier easing curve, worked out by halving (accurate well below a pixel).
        function bezier(x1, y1, x2, y2) {
            function at(a, b, t) { return 3 * a * t * (1 - t) * (1 - t) + 3 * b * t * t * (1 - t) + t * t * t; }
            return function(x) {
                x = clamp(x, 0, 1);
                var low = 0;
                var high = 1;
                var t = x;
                for (var i = 0; i < 22; i++) {
                    t = (low + high) / 2;
                    if (at(x1, x2, t) < x) low = t; else high = t;
                }
                return at(y1, y2, t);
            };
        }
        // The pour: a slow, soft start, a steady flow and a long, gentle finish.
        var pour = bezier(0.42, 0, 0.18, 1);
        function round(n) { return Math.round(n * 10) / 10; }

        // Sizes that scale with the side, so a phone and a wide screen look alike.
        function measure(width, height) {
            return {
                w: width, h: height, band: height / 6,
                lean: 0.32 * width,
                frontAmp: clamp(0.05 * width, 8, 38),
                frontWave: Math.max(0.8 * height, 150),
                lineAmp: height / 6 * 0.22,
                lineWave: Math.max(1.05 * width, 240),
                reach: 0.45 * width,
                pull: clamp(0.06 * width, 14, 46),
                stepX: Math.max(4, width / 140),
                stepY: Math.max(4, height / 140)
            };
        }

        return {
            restrict: 'E',
            link: function(scope, element, attrs) {
                var host = element[0];
                var doc = host.ownerDocument;
                host.classList.add('omw-bands');
                host.setAttribute('aria-hidden', 'true');

                var svg = doc.createElementNS(SVG, 'svg');
                svg.setAttribute('preserveAspectRatio', 'none');
                svg.setAttribute('focusable', 'false');
                var paths = TONES.map(function(tone) {
                    var path = doc.createElementNS(SVG, 'path');
                    path.setAttribute('class', 'tone-' + tone);
                    svg.appendChild(path);
                    return path;
                });
                var cover = doc.createElementNS(SVG, 'path');
                cover.setAttribute('class', 'omw-bands-cover');
                svg.appendChild(cover);
                host.appendChild(svg);

                var reduce = !!($window.matchMedia && $window.matchMedia('(prefers-reduced-motion: reduce)').matches);
                var raf = $window.requestAnimationFrame ? $window.requestAnimationFrame.bind($window) : null;
                var frame = null;
                var start = null;
                var last = null;
                var phase = 0;
                var busy = false;
                var busyness = 0;

                // The front edge at height y: where the colours have reached.
                function frontAt(m, s, y) {
                    var lean = (1 - s.busyness) * (s.base - m.lean * y / m.h) + s.busyness * (m.w - m.pull);
                    return lean + s.frontAmp * (Math.sin(TURN * y / m.frontWave - s.phase * 1.25) +
                        0.32 * Math.sin(TURN * y / (m.frontWave * 0.47) + s.phase * 0.85 + 1.7));
                }
                // The line between colour k - 1 and colour k at x: it sways most just behind the front.
                function lineAt(m, s, k, x) {
                    var level = k * m.band;
                    if (s.lineAmp < 0.05) return level;
                    var behind = Math.max(0, frontAt(m, s, level) - x);
                    var near = 0.35 + 0.65 * Math.exp(-behind / m.reach);
                    return level + s.lineAmp * near * (0.8 * Math.sin(TURN * x / m.lineWave - s.phase + k * 1.15) +
                        0.2 * Math.sin(TURN * x / (m.lineWave * 0.41) + s.phase * 0.7 + k * 2.3));
                }

                function draw(m, s) {
                    svg.setAttribute('viewBox', '0 0 ' + round(m.w) + ' ' + round(m.h));
                    var right = m.w + 2;
                    var bottom = m.h + 2;
                    // Each colour fills from its top line to the bottom; the next one is drawn over it, so the colours
                    // meet without a seam.
                    paths.forEach(function(path, k) {
                        var d;
                        if (k === 0) {
                            d = 'M-2 -2H' + round(right) + 'V' + round(bottom) + 'H-2Z';
                        } else {
                            d = 'M-2 ' + round(lineAt(m, s, k, -2));
                            for (var x = 0; x < right; x += m.stepX) d += 'L' + round(x) + ' ' + round(lineAt(m, s, k, x));
                            d += 'L' + round(right) + ' ' + round(lineAt(m, s, k, right)) + 'V' + round(bottom) + 'H-2Z';
                        }
                        path.setAttribute('d', d);
                    });
                    // The page background over the part the colours have not reached yet.
                    var edge = '';
                    var reached = true;
                    for (var y = -2; y < bottom; y += m.stepY) {
                        var at = frontAt(m, s, y);
                        if (at < right) reached = false;
                        edge += 'L' + round(clamp(at, -2, right)) + ' ' + round(y);
                    }
                    var atBottom = frontAt(m, s, bottom);
                    if (atBottom < right) reached = false;
                    edge += 'L' + round(clamp(atBottom, -2, right)) + ' ' + round(bottom);
                    cover.setAttribute('d', reached ? '' : 'M' + round(right) + ' -2' + edge + 'L' + round(right) + ' ' + round(bottom) + 'Z');
                }

                // The bands at rest: straight and full.
                function still() {
                    var m = measure(host.clientWidth || 600, host.clientHeight || 600);
                    draw(m, { base: m.w * 3, busyness: 0, frontAmp: 0, lineAmp: 0, phase: 0 });
                }

                function tick(now) {
                    frame = null;
                    var width = host.clientWidth;
                    var height = host.clientHeight;
                    if (!width || !height) {
                        frame = raf(tick);
                        return;
                    }
                    if (start === null) start = last = now;
                    // Seconds since the last frame, capped so a hidden tab or a slow frame never makes the motion jump.
                    var dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
                    last = now;
                    var t = (now - start) / 1000 - DELAY;
                    var m = measure(width, height);

                    busyness += ((busy ? 1 : 0) - busyness) * Math.min(1, dt * 3.2);
                    phase += dt * (1.5 + 2.6 * busyness);

                    var from = -1.5 * m.frontAmp - 4;
                    var to = m.w + m.lean + 1.5 * m.frontAmp + 4;
                    // Swaying builds up as the pour starts, holds while it flows, then dies away like settling water.
                    var sway = t < FLOW ? smoothstep(t / 0.9) : Math.exp(-(t - FLOW) / SETTLE);
                    var state = {
                        base: from + (to - from) * pour(t / FLOW),
                        busyness: busyness,
                        frontAmp: m.frontAmp * (1 - busyness) + 0.4 * m.frontAmp * busyness,
                        lineAmp: m.lineAmp * Math.max(sway, 0.4 * busyness),
                        phase: phase
                    };
                    draw(m, state);

                    var settled = t > FLOW + 6 * SETTLE && !busy && busyness < 0.002;
                    if (settled) still();
                    else frame = raf(tick);
                }

                function run() {
                    if (frame === null && raf) frame = raf(tick);
                }

                if (reduce || !raf) {
                    still();
                } else {
                    run();
                }

                if (attrs.busy) {
                    scope.$watch(attrs.busy, function(value) {
                        busy = !!value && !reduce;
                        if (busy) run();
                    });
                }
                scope.$on('$destroy', function() {
                    if (frame !== null && $window.cancelAnimationFrame) $window.cancelAnimationFrame(frame);
                    frame = null;
                });
            }
        };
    }]);
