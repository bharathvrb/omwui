'use strict';

describe('omwPaintSky (the painted sign-in sky)', function() {
    // The theme stylesheet is not loaded in these tests, so give the painting its colours here.
    var THEME = {
        '--brand-yellow': '#fcb711', '--brand-orange': '#f37021', '--brand-red': '#cc004c',
        '--brand-purple': '#6460aa', '--brand-blue': '#0089d0', '--brand-green': '#0db14b',
        '--white': '#ffffff', '--brand-ink': '#0b0d12'
    };
    var host;

    beforeEach(module('omwPortal'));
    beforeEach(function() {
        Object.keys(THEME).forEach(function(name) { document.documentElement.style.setProperty(name, THEME[name]); });
    });
    afterEach(function() {
        Object.keys(THEME).forEach(function(name) { document.documentElement.style.removeProperty(name); });
        if (host) host.remove();
        host = null;
    });

    function compile($compile, $rootScope, expression) {
        host = angular.element('<div class="omw-login" style="position:relative;width:480px;height:600px">' +
            '<section class="omw-login-card" style="width:200px;height:160px"></section>' +
            '<canvas omw-paint-sky="' + (expression || '') + '"></canvas></div>');
        document.body.appendChild(host[0]);
        var scope = $rootScope.$new();
        $compile(host)(scope);
        return scope;
    }

    function paintedPixels() {
        var canvas = host[0].querySelector('canvas');
        var pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
        var painted = 0;
        for (var i = 3; i < pixels.length; i += 4) if (pixels[i]) painted++;
        return painted;
    }

    it('animates while the sign-in page is open and stops when it closes', inject(function($compile, $rootScope, $window) {
        spyOn($window, 'requestAnimationFrame').and.returnValue(42);
        spyOn($window, 'cancelAnimationFrame');
        var scope = compile($compile, $rootScope);
        expect($window.requestAnimationFrame).toHaveBeenCalledTimes(1);
        scope.$destroy();
        expect($window.cancelAnimationFrame).toHaveBeenCalledWith(42);
    }));

    it('paints one still picture, with no animation, when the person prefers reduced motion', inject(function($compile, $rootScope, $window) {
        spyOn($window, 'matchMedia').and.returnValue({ matches: true });
        spyOn($window, 'requestAnimationFrame');
        compile($compile, $rootScope);
        expect($window.requestAnimationFrame).not.toHaveBeenCalled();
        expect(paintedPixels()).toBeGreaterThan(0);
    }));

    it('keeps painting, and rushes outwards, when sign-in starts', inject(function($compile, $rootScope, $window) {
        var frames = [];
        var now = 0;
        spyOn($window, 'requestAnimationFrame').and.callFake(function(callback) { frames.push(callback); return frames.length; });
        var scope = compile($compile, $rootScope, 'signingIn');
        function run(count) {
            for (var i = 0; i < count; i++) frames.shift()(now += 16);
        }
        run(40);
        scope.signingIn = true;
        expect(function() { scope.$digest(); run(20); }).not.toThrow();
        expect(paintedPixels()).toBeGreaterThan(0);
        scope.$destroy();
    }));
});

describe('omwTilt (the sign-in card leaning towards the pointer)', function() {
    var host;

    beforeEach(module('omwPortal'));
    afterEach(function() {
        if (host) host.remove();
        host = null;
    });

    it('leans the card towards the pointer and settles it again when the pointer leaves', inject(function($compile, $rootScope, $window) {
        spyOn($window, 'matchMedia').and.returnValue({ matches: false });
        spyOn($window, 'requestAnimationFrame').and.callFake(function(callback) { callback(0); return 1; });
        host = angular.element('<div style="position:relative;width:600px;height:400px">' +
            '<section omw-tilt style="position:absolute;left:200px;top:100px;width:200px;height:200px"></section></div>');
        document.body.appendChild(host[0]);
        $compile(host)($rootScope.$new());
        var card = host[0].querySelector('section');
        var box = host[0].getBoundingClientRect();

        host[0].dispatchEvent(new MouseEvent('pointermove', { clientX: box.left + 590, clientY: box.top + 200 }));
        expect(parseFloat(card.style.getPropertyValue('--tilt-y'))).toBeGreaterThan(0);
        expect(card.classList).toContain('is-tilting');

        host[0].dispatchEvent(new MouseEvent('pointerleave'));
        expect(card.style.getPropertyValue('--tilt-y')).toBe('');
        expect(card.classList).not.toContain('is-tilting');
    }));

    it('stays still for people who prefer reduced motion', inject(function($compile, $rootScope, $window) {
        spyOn($window, 'matchMedia').and.returnValue({ matches: true });
        host = angular.element('<div style="width:600px;height:400px"><section omw-tilt></section></div>');
        document.body.appendChild(host[0]);
        $compile(host)($rootScope.$new());
        host[0].dispatchEvent(new MouseEvent('pointermove', { clientX: 590, clientY: 200 }));
        expect(host[0].querySelector('section').style.getPropertyValue('--tilt-y')).toBe('');
    }));
});
