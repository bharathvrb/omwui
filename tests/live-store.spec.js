'use strict';

describe('LiveStore', function() {
    var LiveStore;
    var $q;
    var $rootScope;
    var $interval;
    var loader;
    var answers;

    beforeEach(module('omwPortal'));
    beforeEach(inject(function(_LiveStore_, _$q_, _$rootScope_, _$interval_) {
        LiveStore = _LiveStore_;
        $q = _$q_;
        $rootScope = _$rootScope_;
        $interval = _$interval_;
        answers = [];
        loader = jasmine.createSpy('loader').and.callFake(function() {
            var answer = answers.shift() || { state: 'ready' };
            return answer.status ? $q.reject(answer) : $q.resolve(answer);
        });
    }));

    it('loads once for every page that opens within a few seconds, and asks once at a time', function() {
        var store = LiveStore('Thing', loader);
        expect(store.state).toBe('loading');
        var first = $rootScope.$new();
        store.watch(first);
        store.refresh();
        expect(loader.calls.count()).toBe(1);
        $rootScope.$digest();
        expect(store.state).toBe('ready');
        store.watch($rootScope.$new());
        expect(loader.calls.count()).toBe(1);
    });

    it('keeps the last answer when a refresh fails, and says nothing about a 401', function() {
        var store = LiveStore('Thing', loader);
        answers.push({ state: 'ready', value: 1 }, { status: 502 }, { status: 401 });
        store.refresh();
        $rootScope.$digest();
        store.refresh(true);
        expect(store.refreshing).toBe(true);
        $rootScope.$digest();
        expect(store.refreshing).toBe(false);
        expect(store.state).toBe('ready');
        expect(store.data.value).toBe(1);
        expect(store.error).toBe('Thing unavailable (HTTP 502)');
        store.error = null;
        store.refresh();
        $rootScope.$digest();
        expect(store.error).toBe(null);
    });

    it('reports an error when there is nothing to show yet', function() {
        var store = LiveStore('Thing', loader);
        answers.push({ status: 500 });
        store.refresh();
        $rootScope.$digest();
        expect(store.state).toBe('error');
    });

    it('refreshes on a timer only while a page that shows it is open', function() {
        var store = LiveStore('Thing', loader);
        var page = $rootScope.$new();
        store.watch(page);
        $rootScope.$digest();
        expect(loader.calls.count()).toBe(1);
        $interval.flush(window.APP_CONFIG.healthRefreshSeconds * 1000);
        expect(loader.calls.count()).toBe(2);
        page.$destroy();
        $interval.flush(window.APP_CONFIG.healthRefreshSeconds * 3000);
        expect(loader.calls.count()).toBe(2);
    });
});
