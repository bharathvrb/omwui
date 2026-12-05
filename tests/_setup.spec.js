'use strict';

// Runs before every spec (the file name sorts first). Route changes would otherwise fetch the page
// templates through $httpBackend; specs here test controllers and services, so templates are empty.
beforeEach(module(function($provide) {
    $provide.decorator('$templateRequest', ['$delegate', '$q', function($delegate, $q) {
        return function(url) {
            return /\.html$/.test(url) ? $q.resolve('') : $delegate.apply(null, arguments);
        };
    }]);
}));
