'use strict';

angular.module('omwPortal')
    .controller('LoginCtrl', ['$scope', '$location', 'AuthService', function($scope, $location, AuthService) {
        var NOTICES = {
            'session-expired': { icon: 'bi-hourglass-split', text: 'Session ended. Sign in again.' },
            'signed-out': { icon: 'bi-check2-circle', text: 'Signed out.' },
            'sso-failed': { icon: 'bi-exclamation-circle', text: 'Sign-in did not complete. Try again.' },
            'sso-unavailable': { icon: 'bi-info-circle', text: 'SSO is unavailable right now.' }
        };
        $scope.notice = NOTICES[$location.search().reason] || null;
        $scope.ssoConfigured = AuthService.isSsoConfigured();
        $scope.localEnabled = AuthService.isLocalLoginEnabled();
        $scope.authError = AuthService.getInitializationError();
        $scope.localError = AuthService.getLocalInitializationError();
        // ui holds the toggles the template changes from inside child scopes. The team account form is a pop-up;
        // without SSO it is the only way in, so it opens straight away.
        $scope.ui = { localOpen: $scope.localEnabled && !$scope.ssoConfigured, passwordVisible: false };
        $scope.credentials = { username: '', password: '' };
        $scope.signingIn = false;
        $scope.localSigningIn = false;

        $scope.signIn = function() {
            if ($scope.signingIn || $scope.localSigningIn) return;
            $scope.authError = null;
            $scope.signingIn = true;
            AuthService.login().catch(function() {
                $scope.signingIn = false;
                $scope.authError = 'Sign-in could not start. Reload and try again.';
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
                $scope.localError = error.status === 429 ? 'Too many attempts. Try again in a few minutes.'
                    : error.status === 401 ? 'Username or password is incorrect.'
                    : error.data && error.data.message || 'Sign-in failed. Try again.';
            }).finally(function() {
                $scope.localSigningIn = false;
            });
        };

        $scope.$on('$destroy', function() { $scope.credentials.password = ''; });
    }]);
