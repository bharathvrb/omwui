'use strict';

describe('Portal catalog (src/portal-links.js)', function() {
    var catalog = window.OMW_PORTAL;

    it('has unique ids, known categories and only https or empty urls', function() {
        var categories = catalog.categories.map(function(category) { return category.id; });
        var ids = {};
        catalog.links.forEach(function(link) {
            expect(ids[link.id]).toBeUndefined('duplicate id ' + link.id);
            ids[link.id] = true;
            expect(link.id).toMatch(/^[a-z0-9-]+$/);
            expect(categories).toContain(link.category);
            expect(link.title).toBeTruthy();
            expect(link.icon).toMatch(/^bi-[a-z0-9-]+$/);
            expect(link.url === '' || /^https:\/\//.test(link.url)).toBe(true, link.id + ' url');
        });
    });

    it('names only existing links as quick links', function() {
        var ids = catalog.links.map(function(link) { return link.id; });
        catalog.quickLinks.forEach(function(id) { expect(ids).toContain(id); });
    });
});

describe('PortalService', function() {
    var original = window.OMW_PORTAL;
    var PortalService;
    var opened;

    beforeEach(function() {
        window.localStorage.removeItem('omw-portal-pins');
        window.localStorage.removeItem('omw-portal-recent');
        window.OMW_PORTAL = {
            categories: [
                { id: 'apps', label: 'Applications', tone: 'blue' },
                { id: 'monitoring', label: 'Production monitoring', tone: 'not-a-tone' }
            ],
            links: [
                { id: 'quote-management', category: 'apps', title: 'Quote Management', description: 'Quotes', url: 'https://quotes.example/home', tags: ['IndirectUI'] },
                { id: 'prod-dashboards', category: 'monitoring', title: 'Production dashboards', description: 'Metrics', url: '' },
                { id: 'log-search', category: 'monitoring', title: 'Log search', description: 'Search logs by tracking ID', url: 'http://insecure.example', tags: ['splunk'] },
                { id: 'orphan', category: 'missing', title: 'Orphan' },
                { id: 'quote-management', category: 'apps', title: 'Duplicate' }
            ],
            quickLinks: ['quote-management', 'does-not-exist'],
            announcements: [{ title: 'Hello', date: '2026-12-05', tone: 'green' }, { text: 'no title' }]
        };
        opened = [];
        spyOn(window, 'open').and.callFake(function(url, target, features) { opened.push([url, target, features]); return null; });
        spyOn(console, 'warn');
        module('omwPortal');
        inject(function(_PortalService_) { PortalService = _PortalService_; });
    });

    afterEach(function() {
        window.OMW_PORTAL = original;
        window.localStorage.removeItem('omw-portal-pins');
        window.localStorage.removeItem('omw-portal-recent');
    });

    it('skips links with an unknown category or a repeated id', function() {
        expect(PortalService.links().map(function(link) { return link.id; })).toEqual(['quote-management', 'prod-dashboards', 'log-search']);
        expect(PortalService.categories()[1].tone).toBe('red', 'an unknown tone falls back to the palette order');
    });

    it('treats anything but an https address as not linked yet', function() {
        expect(PortalService.get('quote-management').linked).toBe(true);
        expect(PortalService.get('quote-management').host).toBe('quotes.example');
        expect(PortalService.get('prod-dashboards').linked).toBe(false);
        expect(PortalService.get('log-search').linked).toBe(false);
    });

    it('resolves quick links and announcements, dropping unknown entries', function() {
        expect(PortalService.quickLinks().map(function(link) { return link.id; })).toEqual(['quote-management']);
        var news = PortalService.announcements();
        expect(news.length).toBe(1);
        expect(news[0].date instanceof Date).toBe(true);
    });

    it('ranks title matches above tag and description matches, and needs every word to match', function() {
        expect(PortalService.search('log')[0].id).toBe('log-search');
        expect(PortalService.search('splunk').map(function(link) { return link.id; })).toEqual(['log-search']);
        expect(PortalService.search('indirectui').map(function(link) { return link.id; })).toEqual(['quote-management']);
        expect(PortalService.search('pd')[0].id).toBe('prod-dashboards', 'initials match');
        expect(PortalService.search('quote logs')).toEqual([]);
        expect(PortalService.search('   ')).toEqual([]);
        expect(PortalService.search('(unbalanced')).toEqual([]);
    });

    it('pins and unpins, and keeps pins in this browser', function() {
        var link = PortalService.get('prod-dashboards');
        expect(PortalService.togglePin(link)).toBe(true);
        expect(PortalService.isPinned(link)).toBe(true);
        expect(JSON.parse(window.localStorage.getItem('omw-portal-pins'))).toEqual(['prod-dashboards']);
        expect(PortalService.togglePin(link)).toBe(false);
        expect(PortalService.pinned()).toEqual([]);
    });

    it('opens a linked tool in a new tab without an opener and remembers it', function() {
        expect(PortalService.open(PortalService.get('quote-management'))).toBe(true);
        expect(opened).toEqual([['https://quotes.example/home', '_blank', 'noopener,noreferrer']]);
        expect(PortalService.recent().map(function(link) { return link.id; })).toEqual(['quote-management']);
    });

    it('does not open a card that has no address yet', function() {
        expect(PortalService.open(PortalService.get('prod-dashboards'))).toBe(false);
        expect(opened).toEqual([]);
        expect(PortalService.recent()).toEqual([]);
    });
});
