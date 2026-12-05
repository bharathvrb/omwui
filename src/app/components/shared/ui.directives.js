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
        var TARGETS = '.omw-tile, .omw-dock-item, .omw-pulse-card, .omw-help-btn';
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
    // Glass that leans toward the pointer: sets --tilt-x / --tilt-y (degrees) and --glare-x / --glare-y (where the light
    // catches it) on the element, following the pointer anywhere over its parent. Off for touch and reduced motion.
    .directive('omwTilt', ['$window', function($window) {
        var MAX_X = 5;
        var MAX_Y = 7;
        return {
            restrict: 'A',
            link: function(scope, element) {
                var card = element[0];
                var area = card.parentElement;
                var query = $window.matchMedia;
                if (!area || !query || query('(prefers-reduced-motion: reduce)').matches || query('(hover: none)').matches) return;
                var frame = 0;
                var pending = null;
                function clamp(value) { return Math.max(-1, Math.min(1, value)); }
                function paint() {
                    frame = 0;
                    if (!pending) return;
                    var box = card.getBoundingClientRect();
                    var x = clamp((pending.x - (box.left + box.width / 2)) / (area.clientWidth / 2 || 1));
                    var y = clamp((pending.y - (box.top + box.height / 2)) / (area.clientHeight / 2 || 1));
                    card.style.setProperty('--tilt-x', (-y * MAX_X).toFixed(2) + 'deg');
                    card.style.setProperty('--tilt-y', (x * MAX_Y).toFixed(2) + 'deg');
                    card.style.setProperty('--glare-x', (50 + x * 55).toFixed(1) + '%');
                    card.style.setProperty('--glare-y', (35 + y * 65).toFixed(1) + '%');
                    card.classList.add('is-tilting');
                    pending = null;
                }
                function onMove(event) {
                    pending = { x: event.clientX, y: event.clientY };
                    if (!frame) frame = $window.requestAnimationFrame(paint);
                }
                function onLeave() {
                    pending = null;
                    card.classList.remove('is-tilting');
                    ['--tilt-x', '--tilt-y', '--glare-x', '--glare-y'].forEach(function(name) { card.style.removeProperty(name); });
                }
                area.addEventListener('pointermove', onMove, { passive: true });
                area.addEventListener('pointerleave', onLeave);
                scope.$on('$destroy', function() {
                    area.removeEventListener('pointermove', onMove);
                    area.removeEventListener('pointerleave', onLeave);
                    if (frame) $window.cancelAnimationFrame(frame);
                });
            }
        };
    }])
    // A pop-up built on the native <dialog>: the browser traps focus, closes it on Escape and dims the page.
    //   <dialog class="omw-dialog" omw-dialog="state.open">…</dialog>
    // Setting the expression to true opens it; closing it any way (Escape, the backdrop, a close button that sets
    // the expression to false) sets it back to false. Focus returns to whatever opened it.
    .directive('omwDialog', ['$parse', '$document', function($parse, $document) {
        return {
            restrict: 'A',
            link: function(scope, element, attrs) {
                var dialog = element[0];
                var model = $parse(attrs.omwDialog);
                var opener = null;
                function open() {
                    if (dialog.open) return;
                    opener = $document[0].activeElement;
                    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
                    $document[0].documentElement.classList.add('omw-has-dialog');
                    raiseToast();
                    var focus = dialog.querySelector('[autofocus]');
                    if (focus) focus.focus();
                }
                // The top layer stacks in opening order: re-show a visible toast so the new dialog does not cover it.
                function raiseToast() {
                    var toast = $document[0].querySelector('.omw-toast.is-visible');
                    if (!toast || typeof toast.showPopover !== 'function') return;
                    try { toast.hidePopover(); toast.showPopover(); } catch (error) { /* not open as a popover */ }
                }
                function closed() {
                    if (!$document[0].querySelector('dialog[open]')) $document[0].documentElement.classList.remove('omw-has-dialog');
                    if (opener && opener.focus && $document[0].contains(opener)) opener.focus();
                    opener = null;
                    if (model(scope)) scope.$evalAsync(function() { model.assign(scope, false); });
                }
                function onClick(event) {
                    // A click on the dialog element itself (not its content) is a click on the backdrop.
                    if (event.target === dialog) dialog.close();
                }
                scope.$watch(function() { return !!model(scope); }, function(isOpen) {
                    if (isOpen) open();
                    else if (dialog.open) dialog.close();
                });
                dialog.addEventListener('close', closed);
                dialog.addEventListener('click', onClick);
                scope.$on('$destroy', function() {
                    dialog.removeEventListener('close', closed);
                    dialog.removeEventListener('click', onClick);
                    if (dialog.open) dialog.close();
                });
            }
        };
    }]);
