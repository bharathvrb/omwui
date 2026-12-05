'use strict';

// The link catalog from portal-links.js, plus each person's pinned and recently opened tools.
// Pins and recents stay in this browser only (localStorage); nothing about them is sent to the server.
angular.module('omwPortal')
    .factory('PortalService', ['$window', function($window) {
        var PIN_KEY = 'omw-portal-pins';
        var RECENT_KEY = 'omw-portal-recent';
        var MAX_RECENT = 8;
        var source = $window.OMW_PORTAL || {};
        var TONES = ['blue', 'red', 'purple', 'green', 'orange', 'yellow'];

        var categories = (source.categories || []).map(function(category, index) {
            return {
                id: String(category.id),
                label: String(category.label || category.id),
                icon: category.icon || 'bi-grid',
                tone: TONES.indexOf(category.tone) !== -1 ? category.tone : TONES[index % TONES.length],
                description: category.description || ''
            };
        });
        var byCategory = {};
        categories.forEach(function(category) { byCategory[category.id] = category; });

        var seen = {};
        var links = (source.links || []).filter(function(link) {
            var ok = link && typeof link.id === 'string' && !seen[link.id] && byCategory[link.category] && link.title;
            if (ok) seen[link.id] = true;
            else if (link && link.id) $window.console.warn('[portal] Link "' + link.id + '" was skipped: check its id and category.');
            return ok;
        }).map(function(link) {
            var url = /^https:\/\/[^\s]+$/i.test(link.url || '') ? link.url : null;
            return {
                id: link.id,
                title: String(link.title),
                subtitle: link.subtitle || '',
                description: link.description || '',
                icon: link.icon || byCategory[link.category].icon,
                url: url,
                linked: !!url,
                host: url ? url.replace(/^https:\/\//i, '').split(/[/?#]/)[0] : '',
                tags: Array.isArray(link.tags) ? link.tags.map(String) : [],
                featured: link.featured === true,
                category: byCategory[link.category]
            };
        });
        var byId = {};
        links.forEach(function(link) { byId[link.id] = link; });

        function read(key) {
            try {
                var value = JSON.parse($window.localStorage.getItem(key) || '[]');
                return Array.isArray(value) ? value.filter(function(id) { return typeof id === 'string' && byId[id]; }) : [];
            } catch (error) {
                return [];
            }
        }
        function write(key, value) {
            try { $window.localStorage.setItem(key, JSON.stringify(value)); } catch (error) { /* storage unavailable: kept for this visit */ }
        }

        var pins = read(PIN_KEY);
        var recent = read(RECENT_KEY);

        function normalise(value) {
            return String(value || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');
        }

        // Scores a link for the search palette: title matches first, then tags, category and description.
        // Every word typed must match somewhere. Initials also match ("pd" finds Production dashboards).
        function score(link, words) {
            var title = normalise(link.title + ' ' + link.subtitle);
            var initials = title.split(/[\s-]+/).map(function(part) { return part[0] || ''; }).join('');
            var tags = normalise(link.tags.join(' '));
            var rest = normalise(link.category.label + ' ' + link.description + ' ' + link.host);
            var total = 0;
            for (var i = 0; i < words.length; i++) {
                var word = words[i];
                var best = 0;
                if (title.indexOf(word) === 0) best = 100;
                else if (new RegExp('(^|[\\s-])' + word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(title)) best = 80;
                else if (title.indexOf(word) !== -1) best = 60;
                else if (initials.indexOf(word) === 0 && word.length > 1) best = 55;
                else if (tags.indexOf(word) !== -1) best = 45;
                else if (rest.indexOf(word) !== -1) best = 20;
                if (!best) return 0;
                total += best;
            }
            return total + (link.linked ? 5 : 0) + (pins.indexOf(link.id) !== -1 ? 8 : 0);
        }

        return {
            categories: function() { return categories; },
            links: function() { return links; },
            get: function(id) { return byId[id] || null; },
            linksIn: function(categoryId) {
                return links.filter(function(link) { return link.category.id === categoryId; });
            },
            quickLinks: function() {
                return (source.quickLinks || []).map(function(id) { return byId[id]; }).filter(Boolean);
            },
            announcements: function() {
                return (source.announcements || []).filter(function(item) { return item && item.title; }).map(function(item) {
                    var date = /^\d{4}-\d{2}-\d{2}$/.test(item.date || '') ? new Date(item.date + 'T12:00:00') : null;
                    return {
                        title: String(item.title), text: item.text || '', icon: item.icon || 'bi-megaphone',
                        tone: TONES.indexOf(item.tone) !== -1 ? item.tone : 'blue', date: date
                    };
                });
            },
            search: function(query, limit) {
                var words = normalise(query).split(/\s+/).filter(Boolean);
                if (!words.length) return [];
                return links.map(function(link) { return { link: link, score: score(link, words) }; })
                    .filter(function(entry) { return entry.score > 0; })
                    .sort(function(a, b) { return b.score - a.score || a.link.title.localeCompare(b.link.title); })
                    .slice(0, limit || 12)
                    .map(function(entry) { return entry.link; });
            },
            isPinned: function(link) { return !!link && pins.indexOf(link.id) !== -1; },
            togglePin: function(link) {
                var index = pins.indexOf(link.id);
                if (index === -1) pins.push(link.id); else pins.splice(index, 1);
                write(PIN_KEY, pins);
                return index === -1;
            },
            pinned: function() { return pins.map(function(id) { return byId[id]; }).filter(Boolean); },
            recent: function() { return recent.map(function(id) { return byId[id]; }).filter(Boolean); },
            // Opens a linked tool in a new tab and remembers it. Returns false for a card without an address.
            open: function(link) {
                if (!link || !link.linked) return false;
                recent = [link.id].concat(recent.filter(function(id) { return id !== link.id; })).slice(0, MAX_RECENT);
                write(RECENT_KEY, recent);
                var opened = $window.open(link.url, '_blank', 'noopener,noreferrer');
                if (opened) opened.opener = null;
                return true;
            }
        };
    }]);
