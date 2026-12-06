'use strict';

// The colour side of the sign-in page: the six Comcast colours as solid, full-width bands that fill the side like
// liquid poured in from the left. Each colour flows slowly across its band with a wave on its front edge, one a moment
// after the other, and the waves run off the far edge, leaving straight, hard-edged bands. All colours come from the
// theme (--brand-*), set through tone-* classes.
//   <omw-bands></omw-bands>
angular.module('omwPortal')
    .directive('omwBands', [function() {
        // Top to bottom, in the order of the brand stripe (tests/css.server.test.cjs checks).
        var TONES = ['yellow', 'orange', 'red', 'purple', 'blue', 'green'];
        // The front edge: eight periods of an upright wave down 1200 units, so sliding it up by half its height loops
        // without a seam. Filled from the left edge to the wave.
        var WAVE = 'M0 0 H24';
        for (var y = 75; y <= 1200; y += 75) WAVE += y === 75 ? ' Q48 37.5 24 75' : ' T24 ' + y;
        WAVE += ' H0 Z';
        var BAND = '<div class="omw-band tone-{{tone}}"><span class="omw-band-fill"><span class="omw-band-wave">' +
            '<svg viewBox="0 0 48 1200" preserveAspectRatio="none" focusable="false"><path d="' + WAVE + '"></path></svg>' +
            '</span></span></div>';
        return {
            restrict: 'E',
            template: TONES.map(function(tone) { return BAND.replace('{{tone}}', tone); }).join(''),
            link: function(scope, element) {
                element[0].classList.add('omw-bands');
                element[0].setAttribute('aria-hidden', 'true');
            }
        };
    }]);
