'use strict';

describe('Pop-ups (omw-dialog) and the page scroll lock', function() {
    var $compile;
    var $rootScope;
    var root = document.documentElement;
    var holder;

    beforeEach(module('omwPortal'));
    beforeEach(inject(function(_$compile_, _$rootScope_) {
        $compile = _$compile_;
        $rootScope = _$rootScope_;
        holder = document.createElement('div');
        document.body.appendChild(holder);
    }));
    afterEach(function() {
        holder.remove();
        root.classList.remove('omw-has-dialog');
    });

    function dialog(scope) {
        var element = $compile('<dialog omw-dialog="ui.open"><button type="button">OK</button></dialog>')(scope);
        holder.appendChild(element[0]);
        scope.$digest();
        return element[0];
    }

    it('locks scrolling while open and lifts the lock when closed', function(done) {
        var scope = $rootScope.$new();
        scope.ui = { open: true };
        var element = dialog(scope);
        expect(element.open).toBe(true);
        expect(root.classList.contains('omw-has-dialog')).toBe(true);
        // The browser sends the close event a moment after the dialog closes.
        element.addEventListener('close', function() {
            expect(root.classList.contains('omw-has-dialog')).toBe(false);
            done();
        });
        scope.ui.open = false;
        scope.$digest();
        expect(element.open).toBe(false);
    });

    it('lifts the lock when an open pop-up goes away with its page (as after the team-account sign-in)', function() {
        var scope = $rootScope.$new();
        scope.ui = { open: true };
        dialog(scope);
        expect(root.classList.contains('omw-has-dialog')).toBe(true);
        scope.$destroy();
        expect(root.classList.contains('omw-has-dialog')).toBe(false);
    });

    it('keeps the lock while another pop-up is still open', function() {
        var first = $rootScope.$new();
        var second = $rootScope.$new();
        first.ui = { open: true };
        second.ui = { open: true };
        dialog(first);
        var other = dialog(second);
        first.$destroy();
        expect(other.open).toBe(true);
        expect(root.classList.contains('omw-has-dialog')).toBe(true);
        second.$destroy();
        expect(root.classList.contains('omw-has-dialog')).toBe(false);
    });
});
