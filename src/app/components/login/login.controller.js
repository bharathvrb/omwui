'use strict';

angular.module('omwPortal')
    .controller('LoginCtrl', ['$scope', '$location', 'AuthService', function($scope, $location, AuthService) {
        var NOTICES = {
            'session-expired': { icon: 'bi-hourglass-split', text: 'Your session has ended. Sign in again to continue where you left off.' },
            'signed-out': { icon: 'bi-check2-circle', text: 'You have signed out. See you soon.' },
            'sso-failed': { icon: 'bi-exclamation-circle', text: 'Microsoft sign-in did not complete. Try again, or ask the team if it keeps happening.' },
            'sso-unavailable': { icon: 'bi-info-circle', text: 'Single sign-on is not available on this server right now.' }
        };
        $scope.notice = NOTICES[$location.search().reason] || null;
        $scope.ssoConfigured = AuthService.isSsoConfigured();
        $scope.localEnabled = AuthService.isLocalLoginEnabled();
        $scope.authError = AuthService.getInitializationError();
        $scope.localError = AuthService.getLocalInitializationError();
        // Without SSO the team account form is the only way in, so show it straight away.
        // ui holds the toggles the template changes from inside ng-if blocks (child scopes).
        $scope.ui = { showLocal: $scope.localEnabled && !$scope.ssoConfigured, passwordVisible: false };
        $scope.credentials = { username: '', password: '' };
        $scope.signingIn = false;
        $scope.localSigningIn = false;

        $scope.signIn = function() {
            if ($scope.signingIn || $scope.localSigningIn) return;
            $scope.authError = null;
            $scope.signingIn = true;
            AuthService.login().catch(function() {
                $scope.signingIn = false;
                $scope.authError = 'Sign-in could not start. Reload the page and try again.';
            });
        };

        $scope.signInLocal = function() {
            if ($scope.signingIn || $scope.localSigningIn) return;
            var username = ($scope.credentials.username || '').trim();
            if (!username || !$scope.credentials.password) {
                $scope.localError = 'Enter your username and password.';
                return;
            }
            var destination = AuthService.getReturnUrl();
            var request = AuthService.loginLocal(username, $scope.credentials.password);
            $scope.credentials.password = '';
            $scope.ui.passwordVisible = false;
            $scope.localSigningIn = true;
            $scope.localError = null;
            request.then(function() {
                $location.url(destination).replace();
            }, function(error) {
                $scope.localError = error.status === 429 ? 'Too many attempts. Wait a few minutes and try again.'
                    : error.status === 401 ? 'That username and password do not match.'
                    : error.data && error.data.message || 'Sign-in could not complete. Please try again.';
            }).finally(function() {
                $scope.localSigningIn = false;
            });
        };

        $scope.$on('$destroy', function() { $scope.credentials.password = ''; });
    }]);
