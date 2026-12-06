'use strict';

describe('The colour side of the sign-in page (omw-bands)', function() {
    var $compile;
    var $rootScope;
    var holder;
    var frames;
    var now;

    beforeEach(module('omwPortal'));
    beforeEach(inject(function(_$compile_, _$rootScope_) {
        $compile = _$compile_;
        $rootScope = _$rootScope_;
        holder = document.createElement('div');
        document.body.appendChild(holder);
        frames = [];
        now = 0;
    }));
    afterEach(function() {
        holder.remove();
    });

    function motion(reduced) {
        spyOn(window, 'matchMedia').and.returnValue({ matches: reduced });
        spyOn(window, 'requestAnimationFrame').and.callFake(function(callback) {
            frames.push(callback);
            return frames.length;
        });
        spyOn(window, 'cancelAnimationFrame');
    }
    function render(scope) {
        var element = $compile('<omw-bands busy="busy"></omw-bands>')(scope);
        element.css({ display: 'block', width: '600px', height: '600px' });
        holder.appendChild(element[0]);
        scope.$digest();
        return element;
    }
    // Runs the animation up to the given time, one 16 ms frame after another.
    function playUntil(ms) {
        while (frames.length && now < ms) {
            now += 16;
            frames.shift()(now);
        }
    }
    function points(path) {
        var numbers = (path.getAttribute('d') || '').match(/-?\d+(\.\d+)?/g) || [];
        return numbers.map(Number);
    }
    // The y values of a colour's top line (the path's first points, before it turns down the right side).
    function topLine(path) {
        return path.getAttribute('d').split('V')[0].match(/(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?)/g).map(function(pair) {
            return Number(pair.split(' ')[1]);
        });
    }
    function straight(element) {
        var paths = element[0].querySelectorAll('path[class^="tone-"]');
        return Array.prototype.slice.call(paths, 1).every(function(path, index) {
            return topLine(path).every(function(y) { return Math.abs(y - (index + 1) * 100) < 0.05; });
        });
    }

    it('draws the six colours in the order of the brand stripe, then the cover', function() {
        motion(true);
        var element = render($rootScope.$new());
        var classes = Array.prototype.map.call(element[0].querySelectorAll('path'), function(path) {
            return path.getAttribute('class');
        });
        expect(classes).toEqual(['tone-yellow', 'tone-orange', 'tone-red', 'tone-purple', 'tone-blue', 'tone-green', 'omw-bands-cover']);
        expect(element.attr('aria-hidden')).toBe('true');
    });

    it('shows straight, full bands at once with reduced motion, and stays still while signing in', function() {
        motion(true);
        var scope = $rootScope.$new();
        var element = render(scope);
        expect(straight(element)).toBe(true);
        expect(element[0].querySelector('.omw-bands-cover').getAttribute('d')).toBe('');
        scope.busy = true;
        scope.$digest();
        expect(window.requestAnimationFrame).not.toHaveBeenCalled();
    });

    it('pours the colours in, sways the lines between them, then settles into straight bands', function() {
        motion(false);
        var element = render($rootScope.$new());
        var cover = element[0].querySelector('.omw-bands-cover');
        playUntil(16);
        expect(points(cover).length).toBeGreaterThan(0);   // nothing has arrived yet: all covered
        playUntil(2000);
        expect(cover.getAttribute('d')).not.toBe('');        // part way across
        expect(straight(element)).toBe(false);               // the lines sway as the colours flow
        playUntil(20000);
        expect(frames.length).toBe(0);                       // the loop has stopped
        expect(cover.getAttribute('d')).toBe('');
        expect(straight(element)).toBe(true);
    });

    it('draws the colours back and ripples them while sign-in is under way', function() {
        motion(false);
        var scope = $rootScope.$new();
        var element = render(scope);
        var cover = element[0].querySelector('.omw-bands-cover');
        playUntil(20000);
        scope.busy = true;
        scope.$digest();
        playUntil(22000);
        expect(cover.getAttribute('d')).not.toBe('');
        expect(straight(element)).toBe(false);
        scope.busy = false;
        scope.$digest();
        playUntil(26000);
        expect(frames.length).toBe(0);
        expect(cover.getAttribute('d')).toBe('');
        expect(straight(element)).toBe(true);
    });

    it('stops drawing when the page goes away', function() {
        motion(false);
        var scope = $rootScope.$new();
        render(scope);
        playUntil(500);
        scope.$destroy();
        expect(window.cancelAnimationFrame).toHaveBeenCalled();
    });
});
