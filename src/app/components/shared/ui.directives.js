'use strict';

angular.module('omwPortal')
    // A small drop-down: <div omw-menu><button omw-menu-toggle>…</button><div class="omw-menu-panel">…</div></div>.
    // Opens on click, closes on a choice, Escape or a click elsewhere, and returns focus to its button.
    .directive('omwMenu', ['$document', function($document) {
        return {
            restrict: 'A',
            link: function(scope, element) {
                var host = element[0];
                function toggle() { return host.querySelector('[omw-menu-toggle]'); }
                function items() { return Array.prototype.slice.call(host.querySelectorAll('.omw-menu-panel [role^="menuitem"]:not([disabled])')); }
                function setOpen(open, focusToggle) {
                    host.classList.toggle('is-open', open);
                    var button = toggle();
                    if (button) button.setAttribute('aria-expanded', open ? 'true' : 'false');
                    if (open) {
                        var first = items()[0];
                        if (first) first.focus();
                    } else if (focusToggle && button) {
                        button.focus();
                    }
                }
                function onDocument(event) {
                    if (!host.contains(event.target)) setOpen(false);
                }
                function onKey(event) {
                    if (!host.classList.contains('is-open')) return;
                    var list = items();
                    var index = list.indexOf($document[0].activeElement);
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        setOpen(false, true);
                    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                        event.preventDefault();
                        var next = (index + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length;
                        if (list[next]) list[next].focus();
                    } else if (event.key === 'Tab') {
                        setOpen(false);
                    }
                }
                function onClick(event) {
                    if (event.target.closest('[omw-menu-toggle]')) {
                        setOpen(!host.classList.contains('is-open'));
                    } else if (event.target.closest('.omw-menu-panel [role^="menuitem"]')) {
                        setOpen(false, true);
                    }
                }
                var button = toggle();
                if (button) {
                    button.setAttribute('aria-haspopup', 'menu');
                    button.setAttribute('aria-expanded', 'false');
                }
                host.addEventListener('click', onClick);
                host.addEventListener('keydown', onKey);
                $document[0].addEventListener('click', onDocument, true);
                scope.$on('$destroy', function() {
                    host.removeEventListener('click', onClick);
                    host.removeEventListener('keydown', onKey);
                    $document[0].removeEventListener('click', onDocument, true);
                });
            }
        };
    }])
    // Soft light that follows the pointer over cards: publishes the pointer position as --mx / --my on the
    // hovered card and the stylesheet draws the glow. Off for touch screens and for reduced motion.
    .directive('omwPointerGlow', ['$window', function($window) {
        var TARGETS = '.omw-card, .omw-tile, .omw-pulse-card, .omw-quick';
        return {
            restrict: 'A',
            link: function(scope, element) {
                var query = $window.matchMedia;
                if (!query || query('(prefers-reduced-motion: reduce)').matches || query('(hover: none)').matches) return;
                var host = element[0];
                var frame = 0;
                var pending = null;
                function paint() {
                    frame = 0;
                    if (!pending) return;
                    var box = pending.target.getBoundingClientRect();
                    pending.target.style.setProperty('--mx', (pending.x - box.left) + 'px');
                    pending.target.style.setProperty('--my', (pending.y - box.top) + 'px');
                    pending = null;
                }
                function onMove(event) {
                    var target = event.target && event.target.closest ? event.target.closest(TARGETS) : null;
                    if (!target) return;
                    pending = { target: target, x: event.clientX, y: event.clientY };
                    if (!frame) frame = $window.requestAnimationFrame(paint);
                }
                host.addEventListener('mousemove', onMove, { passive: true });
                scope.$on('$destroy', function() {
                    host.removeEventListener('mousemove', onMove);
                    if (frame) $window.cancelAnimationFrame(frame);
                });
            }
        };
    }])
    // Fades a section in the first time it scrolls into view. Without IntersectionObserver it simply shows.
    .directive('omwReveal', ['$window', function($window) {
        return {
            restrict: 'A',
            link: function(scope, element) {
                var host = element[0];
                host.classList.add('omw-reveal');
                if (!$window.IntersectionObserver) {
                    host.classList.add('is-visible');
                    return;
                }
                var observer = new $window.IntersectionObserver(function(entries) {
                    entries.forEach(function(entry) {
                        if (entry.isIntersecting) {
                            host.classList.add('is-visible');
                            observer.disconnect();
                        }
                    });
                }, { rootMargin: '0px 0px -8% 0px' });
                observer.observe(host);
                scope.$on('$destroy', function() { observer.disconnect(); });
            }
        };
    }])
    // Moves focus into an element when it appears (used by the search palette's input).
    .directive('omwAutofocus', ['$timeout', function($timeout) {
        return {
            restrict: 'A',
            link: function(scope, element) {
                $timeout(function() { element[0].focus(); }, 0, false);
            }
        };
    }]);
