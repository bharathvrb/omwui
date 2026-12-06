'use strict';

// The colour side of the sign-in page: the six Comcast colours as solid, full-width bands that fill the side like
// liquid poured into a glass. Each colour rises from the bottom with a wave on its surface, one after another, and once
// the side is full the waves calm into straight, hard-edged bands. All colours come from the theme (--brand-*), set
// through tone-* classes.
//   <omw-bands></omw-bands>
angular.module('omwPortal')
    .directive('omwBands', [function() {
        // Top to bottom, in the order of the brand stripe (tests/css.server.test.cjs checks).
        var TONES = ['yellow', 'orange', 'red', 'purple', 'blue', 'green'];
        // Four periods of a wave across 1200 units, so sliding it by half its width loops without a seam.
        var WAVE = 'M0 24 Q75 0 150 24 T300 24 T450 24 T600 24 T750 24 T900 24 T1050 24 T1200 24 V48 H0 Z';
        var BAND = '<div class="omw-band tone-{{tone}}"><span class="omw-band-wave">' +
            '<svg viewBox="0 0 1200 48" preserveAspectRatio="none" focusable="false"><path d="' + WAVE + '"></path></svg>' +
            '</span></div>';
        return {
            restrict: 'E',
            template: TONES.map(function(tone) { return BAND.replace('{{tone}}', tone); }).join(''),
            link: function(scope, element) {
                element[0].classList.add('omw-bands');
                element[0].setAttribute('aria-hidden', 'true');
            }
        };
    }]);
