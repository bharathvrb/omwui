'use strict';

describe('ToolsCtrl', function() {
    var scope;
    var $controller;
    var $rootScope;
    var $location;
    var PortalService;

    function openTools(area, query) {
        $location.url('/tools' + (area ? '/' + area : '') + (query ? '?q=' + encodeURIComponent(query) : ''));
        scope = $rootScope.$new();
        $controller('ToolsCtrl', { $scope: scope, $route: { current: { params: { area: area } } } });
        scope.$digest();
        return scope;
    }

    beforeEach(function() {
        window.localStorage.removeItem('omw-portal-pins');
        window.localStorage.removeItem('omw-portal-recent');
        module('omwPortal');
        inject(function(_$controller_, _$rootScope_, _$location_, _PortalService_) {
            $controller = _$controller_;
            $rootScope = _$rootScope_;
            $location = _$location_;
            PortalService = _PortalService_;
            $rootScope.showToast = jasmine.createSpy('showToast');
        });
    });
    afterEach(function() {
        window.localStorage.removeItem('omw-portal-pins');
        window.localStorage.removeItem('omw-portal-recent');
    });

    it('shows every area as its own group, featured tools first', function() {
        openTools();
        expect(scope.area).toBe('all');
        expect(scope.current.label).toBe('All tools');
        expect(scope.groups.length).toBe(scope.categories.length);
        expect(scope.matchCount).toBe(PortalService.links().length);
        scope.groups.forEach(function(group) {
            var firstPlain = group.links.findIndex(function(link) { return !link.featured; });
            var lastFeatured = group.links.map(function(link) { return link.featured; }).lastIndexOf(true);
            if (firstPlain !== -1 && lastFeatured !== -1) expect(lastFeatured).toBeLessThan(firstPlain);
        });
        expect(scope.showFeatured).toBe(false, 'featured cards are drawn large only inside one area');
        expect(scope.rail.map(function(item) { return item.id; })).toEqual(['all', 'favorites']);
        expect(scope.areas[0].href).toBe('#!/tools/' + scope.categories[0].id);
    });

    it('opens one area from the address and falls back to all tools for an unknown one', function() {
        openTools('monitoring');
        expect(scope.area).toBe('monitoring');
        expect(scope.groups.length).toBe(1);
        expect(scope.groups[0].links.length).toBe(PortalService.linksIn('monitoring').length);
        expect(scope.showFeatured).toBe(true);
        expect(document.title).toContain(scope.current.label);
        openTools('nope');
        expect(scope.area).toBe('all');
    });

    it('filters by every word, keeps the filter in the address, and offers to clear it', function() {
        openTools(null, 'runbooks');
        expect(scope.filter.text).toBe('runbooks');
        expect(scope.groups[0].links[0].id).toBe('runbooks');
        scope.filter.text = 'zzzz-nothing';
        scope.$digest();
        expect($location.search().q).toBe('zzzz-nothing');
        expect(scope.groups.length).toBe(0);
        scope.clearFilter();
        scope.$digest();
        expect($location.search().q).toBeUndefined();
        expect(scope.groups.length).toBe(scope.categories.length);
    });

    it('points to other areas when a filter finds nothing in this one', function() {
        openTools('engineering', 'runbooks');
        expect(scope.groups.length).toBe(0);
        expect(scope.elsewhere).toBeGreaterThan(0);
        expect(scope.elsewhereHref).toBe('#!/tools?q=runbooks');
        openTools('engineering', 'zzzz-nothing');
        expect(scope.elsewhere).toBe(0);
    });

    it('follows the address when the area changes without reloading the page', function() {
        openTools();
        $location.search('q', 'log');
        scope.$broadcast('$routeUpdate');
        expect(scope.filter.text).toBe('log');
        expect(scope.matchCount).toBeGreaterThan(0);
    });

    it('stars a tool, lists it under favorites and says so', function() {
        var link = PortalService.linksIn('monitoring')[0];
        openTools('favorites');
        expect(scope.groups.length).toBe(0);
        scope.togglePin(link);
        expect(scope.isPinned(link)).toBe(true);
        expect(scope.groups[0].links).toEqual([link]);
        expect(scope.rail[1].count).toBe(1);
        expect(scope.$root.showToast).toHaveBeenCalledWith('Added to favorites');
        scope.togglePin(link);
        expect(scope.groups.length).toBe(0);
        expect(scope.$root.showToast).toHaveBeenCalledWith('Removed from favorites');
    });

    it('says "coming soon" for a tool that has no address yet', function() {
        openTools();
        var unlinked = PortalService.links().filter(function(link) { return !link.linked; })[0];
        scope.open(unlinked);
        expect(scope.$root.showToast).toHaveBeenCalledWith(unlinked.title + ' is coming soon');
    });
});
