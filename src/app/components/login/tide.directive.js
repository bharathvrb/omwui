'use strict';

// The colour side of the sign-in page: the six Comcast colours as layers that rise from the bottom, one after another,
// like layered liquid filling a glass. Each layer is a soft tint of its colour with a thin line in the exact colour along
// its wavy top edge; the waves drift slowly. All colours come from the theme (--brand-*), set through tone-* classes.
//   <omw-tide></omw-tide>
angular.module('omwPortal')
    .directive('omwTide', [function() {
        // Top to bottom, in the order of the brand stripe (tests/css.server.test.cjs checks).
        var TONES = ['yellow', 'orange', 'red', 'purple', 'blue', 'green'];
        // Four periods of a gentle wave across 1200 units, so sliding it by half its width loops without a seam.
        var WAVE = 'M0 24 Q75 2 150 24 T300 24 T450 24 T600 24 T750 24 T900 24 T1050 24 T1200 24';
        var LAYER = '<div class="omw-tide-layer tone-{{tone}}">' +
            '<svg viewBox="0 0 1200 48" preserveAspectRatio="none" focusable="false">' +
            '<path class="omw-tide-fill" d="' + WAVE + ' V48 H0 Z"></path>' +
            '<path class="omw-tide-line" d="' + WAVE + '"></path>' +
            '</svg></div>';
        return {
            restrict: 'E',
            template: TONES.map(function(tone) { return LAYER.replace('{{tone}}', tone); }).join(''),
            link: function(scope, element) {
                element[0].classList.add('omw-tide');
                element[0].setAttribute('aria-hidden', 'true');
            }
        };
    }]);
