'use strict';

// The sign-in background, painted live in the six Comcast colours.
//  * When the page opens, ribbons of paint pour out from the card's edges, then settle into a slow current
//    that flows around the card like water around a stone.
//  * They keep flowing and twisting like silk, then thin out and re-appear somewhere else.
//  * The pointer is a brush: moving it paints a trail through the spectrum and swirls the ribbons around it.
//  * A click or tap on the sky splashes all six colours from that point.
//  * omw-paint-sky="expression": when it turns true (signing in), the paint rushes outwards.
// Colours come from the theme (--brand-*), never from this file. With reduced motion it paints one still picture.
angular.module('omwPortal')
    .directive('omwPaintSky', ['$window', function($window) {
        var TONES = ['yellow', 'orange', 'red', 'purple', 'blue', 'green'];
        var STEP_MS = 1000 / 60;

        return {
            restrict: 'A',
            link: function(scope, element, attrs) {
                var canvas = element[0];
                var ctx = canvas.getContext ? canvas.getContext('2d') : null;
                var host = canvas.parentElement;
                if (!ctx || !host) return;
                var doc = $window.document;
                var root = doc.documentElement;
                var reduce = $window.matchMedia ? $window.matchMedia('(prefers-reduced-motion: reduce)') : null;
                var still = !!(reduce && reduce.matches);

                var width = 1;
                var height = 1;
                var ratio = 1;
                var unit = 1;
                var colours = [];
                var sheen = '';
                var ink = '';
                var edges = null;      // fades under the logo bar and the footer
                var dark = false;
                var ribbons = [];      // the current: always the same number, re-launched when they fade
                var marks = [];        // splashes and finished brush strokes, fading away
                var brush = null;      // the stroke under the pointer
                var brushTone = 0;
                var travelled = 0;
                var pointer = { x: 0, y: 0, inside: false, movedAt: -1e9 };
                var clock = 0;
                var lastFrame = 0;
                var handle = null;
                var card = null;       // the sign-in panel (mark, name and card), as an obstacle in the current
                var frames = 0;
                var rushing = 0;       // 1 when sign-in starts, easing back to 0

                // ---------- Theme and size ----------
                function readTheme() {
                    var style = $window.getComputedStyle(root);
                    colours = TONES.map(function(tone) { return style.getPropertyValue('--brand-' + tone).trim(); });
                    sheen = style.getPropertyValue('--white').trim();
                    ink = style.getPropertyValue('--brand-ink').trim();
                    dark = root.getAttribute('data-theme') === 'dark';
                    edges = null;
                }

                function resize() {
                    var box = host.getBoundingClientRect();
                    // Soft paint needs no more than 1.5 canvas pixels per CSS pixel; more only costs frames.
                    ratio = Math.min($window.devicePixelRatio || 1, 1.5);
                    width = Math.max(1, box.width);
                    height = Math.max(1, box.height);
                    canvas.width = Math.round(width * ratio);
                    canvas.height = Math.round(height * ratio);
                    unit = Math.max(0.65, Math.min(1.3, Math.min(width, height) / 820));
                    edges = null;
                    measureCard();
                }

                function measureCard() {
                    var element = host.querySelector('.omw-login-panel');
                    var rect = element ? element.getBoundingClientRect() : null;
                    if (!rect || !rect.width) {
                        card = null;
                        return;
                    }
                    var box = host.getBoundingClientRect();
                    card = { x: rect.left - box.left + rect.width / 2, y: rect.top - box.top + rect.height / 2,
                        hw: rect.width / 2 + 10, hh: rect.height / 2 + 10 };
                }

                // How far a point is from the card's edge: negative inside it.
                function gapToCard(x, y) {
                    var ex = Math.abs(x - card.x) - card.hw;
                    var ey = Math.abs(y - card.y) - card.hh;
                    return ex > 0 && ey > 0 ? Math.sqrt(ex * ex + ey * ey) : Math.max(ex, ey);
                }

                // ---------- The current: a smooth angle field that drifts over time ----------
                function flow(x, y) {
                    var nx = x / 540;
                    var ny = y / 540;
                    return Math.sin(nx * 1.7 + clock * 0.00012) * 1.8 +
                        Math.cos(ny * 2.1 - clock * 0.0001) * 1.6 +
                        Math.sin((nx + ny) * 0.9 + clock * 0.00007) * 1.4;
                }

                // ---------- Ribbons ----------
                function ribbon(tone, kind) {
                    return { tone: tone, kind: kind, xs: [], ys: [], x: 0, y: 0, vx: 0, vy: 0, age: 0, wait: 0, hold: 0,
                        life: 0, length: 0, width: 0, speed: 0, twist: 0, phase: 0, dying: false };
                }

                function launch(r, x, y, angle, burst) {
                    var splash = r.kind === 'splash';
                    r.x = x;
                    r.y = y;
                    r.xs = [x];
                    r.ys = [y];
                    r.speed = (0.85 + Math.random() * 0.85) * unit;
                    r.vx = Math.cos(angle) * r.speed * (1 + (burst || 0));
                    r.vy = Math.sin(angle) * r.speed * (1 + (burst || 0));
                    r.age = 0;
                    r.life = splash ? 70 + Math.random() * 50 : 340 + Math.random() * 520;
                    r.length = splash ? 46 + Math.random() * 20 : 90 + Math.random() * 120;
                    r.width = (splash ? 6 + Math.random() * 5 : 4 + Math.random() * 9) * unit;
                    r.twist = 0.6 + Math.random() * 1.4;
                    r.phase = Math.random() * Math.PI * 2;
                    r.dying = false;
                }

                function outside(x, y) {
                    var margin = 140;
                    return x < -margin || y < -margin || x > width + margin || y > height + margin;
                }

                function ribbonCount() {
                    return width < 720 ? 8 : width < 1100 ? 11 : 14;
                }

                // Where a ray from the card's centre leaves the card.
                function cardEdge(angle) {
                    var c = Math.cos(angle);
                    var n = Math.sin(angle);
                    if (!card) return { x: width / 2 + c * 160, y: height / 2 + n * 160 };
                    var t = Math.min(card.hw / Math.max(Math.abs(c), 1e-6), card.hh / Math.max(Math.abs(n), 1e-6));
                    return { x: card.x + c * t, y: card.y + n * t };
                }

                // Opening: every ribbon starts at the card's edge and pours outwards, a moment apart.
                function burstFromCard() {
                    var count = ribbonCount();
                    ribbons = [];
                    for (var i = 0; i < count; i++) {
                        var angle = i / count * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
                        var edge = cardEdge(angle);
                        var r = ribbon(i % TONES.length, 'current');
                        launch(r, edge.x, edge.y, angle, 1.6);
                        r.wait = i * 2.4;
                        ribbons.push(r);
                    }
                }

                // Signing in: the whole painting rushes outwards from the card, with a splash from every side.
                function rush() {
                    rushing = 1;
                    for (var i = 0; i < 8; i++) {
                        var angle = i / 8 * Math.PI * 2;
                        var edge = cardEdge(angle);
                        var r = ribbon(i % TONES.length, 'splash');
                        launch(r, edge.x, edge.y, angle, 3.5);
                        marks.push(r);
                    }
                }

                // A new ribbon starts somewhere in the sky already at full length (run ahead without drawing),
                // and fades in, so the sky never thins out after the opening burst.
                function relaunch(r) {
                    for (var attempt = 0; attempt < 4; attempt++) {
                        var x = Math.random() * width;
                        var y = Math.random() * height;
                        if (card && gapToCard(x, y) < 90 * unit && attempt < 3) continue;
                        launch(r, x, y, flow(x, y), 0);
                        for (var s = 0; s < r.length && !r.dying; s++) step(r, 1);
                        if (!r.dying) break;
                    }
                    r.age = 0;
                }

                function splash(x, y) {
                    var turn = Math.random() * Math.PI;
                    for (var i = 0; i < TONES.length; i++) {
                        var r = ribbon(i, 'splash');
                        launch(r, x, y, turn + i / TONES.length * Math.PI * 2, 3.6);
                        marks.push(r);
                    }
                }

                // Moves one ribbon. Returns false once it has faded completely.
                function step(r, k) {
                    if (r.wait > 0) {
                        r.wait -= k;
                        return true;
                    }
                    r.age += k;
                    if (r.kind !== 'stroke') {
                        var angle = flow(r.x, r.y);
                        var tx = Math.cos(angle) * r.speed;
                        var ty = Math.sin(angle) * r.speed;
                        var swirl = pointer.inside ? Math.max(0, 1 - (clock - pointer.movedAt) / 2500) : 0;
                        if (swirl) {
                            var dx = r.x - pointer.x;
                            var dy = r.y - pointer.y;
                            var distance = Math.sqrt(dx * dx + dy * dy) || 1;
                            var reach = 250 * unit;
                            if (distance < reach) {
                                var force = Math.pow(1 - distance / reach, 2) * 2.2 * r.speed * swirl;
                                tx += -dy / distance * force;
                                ty += dx / distance * force;
                            }
                        }
                        // The card is a stone in the stream: near it, the part of the current heading into it is
                        // turned along its edge, and anything that strays inside is pushed back out.
                        var grip = 0;
                        if (card) {
                            var gap = gapToCard(r.x, r.y);
                            var room = 90 * unit;
                            if (gap < room) {
                                var ox = r.x - card.x;
                                var oy = r.y - card.y;
                                var ex = Math.abs(ox) - card.hw;
                                var ey = Math.abs(oy) - card.hh;
                                var nx = 0;
                                var ny = 0;
                                if (ex > 0 && ey > 0) {
                                    nx = ex * (ox < 0 ? -1 : 1) / gap;
                                    ny = ey * (oy < 0 ? -1 : 1) / gap;
                                } else if (ex > ey) {
                                    nx = ox < 0 ? -1 : 1;
                                } else {
                                    ny = oy < 0 ? -1 : 1;
                                }
                                grip = Math.pow(1 - Math.max(0, gap) / room, 2);
                                var into = tx * nx + ty * ny;
                                if (into < 0) {
                                    tx -= into * nx * grip * 1.4;
                                    ty -= into * ny * grip * 1.4;
                                }
                                var lift = grip * r.speed * (gap < 0 ? 2.5 : 0.7);
                                tx += nx * lift;
                                ty += ny * lift;
                            }
                        }
                        // Signing in: every ribbon curves away from the card and speeds off the page.
                        if (rushing) {
                            var centre = card || { x: width / 2, y: height / 2 };
                            var away = Math.atan2(r.y - centre.y, r.x - centre.x);
                            tx += Math.cos(away) * r.speed * 6 * rushing;
                            ty += Math.sin(away) * r.speed * 6 * rushing;
                        }
                        var steer = Math.min(1, (0.035 + grip * 0.12 + rushing * 0.06) * k);
                        r.vx += (tx - r.vx) * steer;
                        r.vy += (ty - r.vy) * steer;
                        r.x += r.vx * k;
                        r.y += r.vy * k;
                        r.xs.push(r.x);
                        r.ys.push(r.y);
                        if (!r.dying && (r.age > r.life || outside(r.x, r.y))) r.dying = true;
                    }
                    // A finished brush stroke stays a moment, then dries away from its tail.
                    if (r.dying && r.hold > 0) r.hold -= k;
                    else if (r.dying) r.length -= (r.kind === 'stroke' ? 0.9 : 1.8) * k;
                    var keep = Math.max(0, Math.round(r.length));
                    if (r.xs.length > keep) {
                        r.xs.splice(0, r.xs.length - keep);
                        r.ys.splice(0, r.ys.length - keep);
                    }
                    return !(r.dying && !r.xs.length);
                }

                // ---------- The brush under the pointer ----------
                function lift() {
                    if (!brush) return;
                    brush.dying = true;
                    brush.hold = 55;
                    brush.length = brush.xs.length;
                    marks.push(brush);
                    brush = null;
                }

                function paintTo(x, y) {
                    if (!brush) {
                        brush = ribbon(brushTone, 'stroke');
                        brush.xs = [x];
                        brush.ys = [y];
                        brush.width = 11 * unit;
                        brush.length = 70;
                        travelled = 0;
                        return;
                    }
                    var lastX = brush.xs[brush.xs.length - 1];
                    var lastY = brush.ys[brush.ys.length - 1];
                    var distance = Math.sqrt((x - lastX) * (x - lastX) + (y - lastY) * (y - lastY));
                    var steps = Math.floor(distance / 4);
                    for (var i = 1; i <= steps; i++) {
                        brush.xs.push(lastX + (x - lastX) * i / steps);
                        brush.ys.push(lastY + (y - lastY) * i / steps);
                    }
                    if (brush.xs.length > brush.length) {
                        brush.xs.splice(0, brush.xs.length - brush.length);
                        brush.ys.splice(0, brush.ys.length - brush.length);
                    }
                    travelled += steps * 4;
                    // Every short stretch the brush picks up the next colour of the spectrum.
                    if (travelled > 170 * unit) {
                        lift();
                        brushTone = (brushTone + 1) % TONES.length;
                        paintTo(x, y);
                    }
                }

                // ---------- Drawing ----------
                // A ribbon is a filled outline that tapers at both ends; "current" ribbons also twist like silk.
                function outline(r, scale) {
                    var n = r.xs.length;
                    var grow = Math.min(1, r.age / 26);
                    var lefts = [];
                    var rights = [];
                    for (var i = 0; i < n; i++) {
                        var u = i / (n - 1);
                        var half = r.width * scale * grow * 0.5 * Math.pow(Math.sin(Math.PI * u), 0.7);
                        if (r.kind === 'current') {
                            half *= 0.3 + 0.7 * Math.abs(Math.cos(u * Math.PI * r.twist + r.phase + clock * 0.0006));
                        }
                        var a = Math.max(0, i - 1);
                        var b = Math.min(n - 1, i + 1);
                        var tx = r.xs[b] - r.xs[a];
                        var ty = r.ys[b] - r.ys[a];
                        var length = Math.sqrt(tx * tx + ty * ty) || 1;
                        var nx = -ty / length * half;
                        var ny = tx / length * half;
                        lefts.push(r.xs[i] + nx, r.ys[i] + ny);
                        rights.push(r.xs[i] - nx, r.ys[i] - ny);
                    }
                    ctx.beginPath();
                    ctx.moveTo(lefts[0], lefts[1]);
                    for (var j = 2; j < lefts.length; j += 2) ctx.lineTo(lefts[j], lefts[j + 1]);
                    for (var m = rights.length - 2; m >= 0; m -= 2) ctx.lineTo(rights[m], rights[m + 1]);
                    ctx.closePath();
                    return { lefts: lefts };
                }

                function drawRibbon(r) {
                    if (r.wait > 0 || r.xs.length < 3) return;
                    var colour = colours[r.tone];
                    if (!colour) return;
                    ctx.fillStyle = colour;
                    ctx.globalAlpha = dark ? 0.16 : 0.1;
                    outline(r, 2.6);
                    ctx.fill();
                    ctx.globalAlpha = dark ? 0.92 : 0.86;
                    var shape = outline(r, 1);
                    ctx.fill();
                    // A thin highlight along one edge reads as the sheen of wet paint.
                    if (!sheen || r.kind === 'stroke') return;
                    ctx.globalAlpha = dark ? 0.28 : 0.45;
                    ctx.strokeStyle = sheen;
                    ctx.lineWidth = Math.max(1, r.width * 0.12);
                    ctx.beginPath();
                    for (var i = 0; i < shape.lefts.length; i += 2) {
                        var x = (shape.lefts[i] * 2 + r.xs[i / 2]) / 3;
                        var y = (shape.lefts[i + 1] * 2 + r.ys[i / 2]) / 3;
                        if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
                    }
                    ctx.stroke();
                }

                function render() {
                    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
                    ctx.globalAlpha = 1;
                    ctx.clearRect(0, 0, width, height);
                    ctx.lineCap = 'round';
                    ctx.lineJoin = 'round';
                    ribbons.forEach(drawRibbon);
                    marks.forEach(drawRibbon);
                    if (brush) drawRibbon(brush);
                    fadeEdges();
                }

                // Rubs the paint out towards the top and bottom so the logo bar and the footer stay readable.
                // (Done here rather than with a CSS mask, which costs a lot more per frame.)
                function fadeEdges() {
                    if (!ink) return;
                    if (!edges) {
                        var top = ctx.createLinearGradient(0, 0, 0, 130);
                        top.addColorStop(0, ink);
                        top.addColorStop(0.5, ink);
                        top.addColorStop(1, 'transparent');
                        var bottom = ctx.createLinearGradient(0, height - 110, 0, height);
                        bottom.addColorStop(0, 'transparent');
                        bottom.addColorStop(0.5, ink);
                        bottom.addColorStop(1, ink);
                        edges = { top: top, bottom: bottom };
                    }
                    ctx.globalAlpha = 1;
                    ctx.globalCompositeOperation = 'destination-out';
                    ctx.fillStyle = edges.top;
                    ctx.fillRect(0, 0, width, 130);
                    ctx.fillStyle = edges.bottom;
                    ctx.fillRect(0, height - 110, width, 110);
                    ctx.globalCompositeOperation = 'source-over';
                }

                function update(k) {
                    if (rushing) rushing = Math.max(0, rushing - 0.011 * k);
                    ribbons.forEach(function(r) {
                        if (!step(r, k)) relaunch(r);
                    });
                    marks = marks.filter(function(r) { return step(r, k); });
                    if (brush) brush.age += k;
                    // The brush lifts when the pointer rests.
                    if (brush && clock - pointer.movedAt > 140) lift();
                }

                function loop(now) {
                    handle = $window.requestAnimationFrame(loop);
                    // The card rises into place, so look at where it is now and then.
                    if (++frames % 45 === 0) measureCard();
                    var k = lastFrame ? Math.min(2.5, (now - lastFrame) / STEP_MS) : 1;
                    lastFrame = now;
                    clock += k * STEP_MS;
                    update(k);
                    render();
                }

                // A still painting: let the current run for a while, then draw it once.
                function paintStill() {
                    ribbons = [];
                    var count = ribbonCount();
                    for (var i = 0; i < count; i++) {
                        var r = ribbon(i % TONES.length, 'current');
                        relaunch(r);
                        r.life = 1e9;
                        ribbons.push(r);
                    }
                    for (var s = 0; s < 220; s++) {
                        clock += STEP_MS;
                        ribbons.forEach(function(item) { step(item, 1); });
                    }
                    render();
                }

                // ---------- Pointer ----------
                function local(event) {
                    var box = host.getBoundingClientRect();
                    return { x: event.clientX - box.left, y: event.clientY - box.top };
                }
                function onSky(event) {
                    return !(event.target && event.target.closest &&
                        event.target.closest('.omw-login-panel, .omw-login-top, dialog, button, a, input'));
                }
                function onMove(event) {
                    // Over the card (or the top bar, or a pop-up) the brush lifts and the paint stops swirling.
                    if (!onSky(event)) {
                        if (pointer.inside) onLeave();
                        return;
                    }
                    var point = local(event);
                    pointer.x = point.x;
                    pointer.y = point.y;
                    pointer.inside = true;
                    pointer.movedAt = clock;
                    if (event.pointerType === 'mouse' || event.buttons) paintTo(point.x, point.y);
                }
                function onLeave() {
                    pointer.inside = false;
                    lift();
                }
                function onDown(event) {
                    if (!onSky(event)) return;
                    var point = local(event);
                    splash(point.x, point.y);
                }
                function onResize() {
                    resize();
                    if (still) paintStill();
                }

                readTheme();
                resize();
                var observer = $window.MutationObserver ? new $window.MutationObserver(function() {
                    readTheme();
                    if (still) render();
                }) : null;
                if (observer) observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
                $window.addEventListener('resize', onResize);

                if (still) {
                    paintStill();
                } else {
                    burstFromCard();
                    if (attrs.omwPaintSky) {
                        scope.$watch(attrs.omwPaintSky, function(on, was) {
                            if (on && !was) rush();
                        });
                    }
                    host.addEventListener('pointermove', onMove, { passive: true });
                    host.addEventListener('pointerleave', onLeave);
                    host.addEventListener('pointerdown', onDown);
                    handle = $window.requestAnimationFrame(loop);
                }

                scope.$on('$destroy', function() {
                    if (handle !== null) $window.cancelAnimationFrame(handle);
                    if (observer) observer.disconnect();
                    $window.removeEventListener('resize', onResize);
                    host.removeEventListener('pointermove', onMove);
                    host.removeEventListener('pointerleave', onLeave);
                    host.removeEventListener('pointerdown', onDown);
                });
            }
        };
    }]);
