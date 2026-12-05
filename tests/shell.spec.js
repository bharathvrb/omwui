'use strict';

describe('Sign-in and the portal shell', function() {
    var savedSso;
    var savedLocal;

    beforeEach(function() {
        savedSso = window.__ssoAuth;
        savedLocal = window.__localAuth;
    });
    afterEach(function() {
        window.__ssoAuth = savedSso;
        window.__localAuth = savedLocal;
    });

    function signedIn(user) {
        window.__ssoAuth = { enabled: true, authenticated: true, user: user, expiresAt: Date.now() + 60000 };
        window.__localAuth = { enabled: false, authenticated: false };
    }

    describe('AuthService', function() {
        it('returns only to portal pages after sign-in', function() {
            window.__ssoAuth = { enabled: true, authenticated: false };
            module('omwPortal');
            inject(function(AuthService, $location) {
                expect(AuthService.validReturnUrl('/home')).toBe(true);
                expect(AuthService.validReturnUrl('//evil.example')).toBe(false);
                expect(AuthService.validReturnUrl('/home#frag')).toBe(false);
                $location.url('/login?returnTo=https://evil.example');
                expect(AuthService.getReturnUrl()).toBe('/home');
                expect(AuthService.ssoLoginUrl('/home')).toBe('/auth/sso/login?returnTo=%2Fhome');
            });
        });

        it('treats an expired session as signed out', function() {
            window.__ssoAuth = { enabled: true, authenticated: true, user: { username: 'a@b.c' }, expiresAt: Date.now() - 1 };
            module('omwPortal');
            inject(function(AuthService) { expect(AuthService.isAuthenticated()).toBe(false); });
        });
    });

    describe('routing', function() {
        it('sends a signed-out visitor to sign-in and keeps where they were going', function() {
            window.__ssoAuth = { enabled: true, authenticated: false };
            window.__localAuth = { enabled: false, authenticated: false };
            module('omwPortal');
            inject(function($location, $rootScope, $httpBackend) {
                $httpBackend.whenGET(/\.html$/).respond('');
                $location.url('/home');
                $rootScope.$digest();
                expect($location.path()).toBe('/login');
                expect($location.search().returnTo).toBe('/home');
                expect($rootScope.isLoginRoute).toBe(true);
            });
        });

        it('shows a signed-in person their name the way people say it', function() {
            signedIn({ name: 'Rao, Bharath', username: 'bharath@example.com', authType: 'sso' });
            module('omwPortal');
            inject(function($location, $rootScope, $httpBackend) {
                $httpBackend.whenGET(/\.html$/).respond('');
                $location.url('/home');
                $rootScope.$digest();
                expect($location.path()).toBe('/home');
                expect($rootScope.currentUser.name).toBe('Bharath Rao');
                expect($rootScope.currentUser.firstName).toBe('Bharath');
                expect($rootScope.currentUser.initials).toBe('BR');
            });
        });

        it('opens the search palette with Ctrl+K and "/" once signed in', function() {
            signedIn({ name: 'Team Member', username: 'tm@example.com' });
            module('omwPortal');
            inject(function($location, $rootScope, $httpBackend) {
                $httpBackend.whenGET(/\.html$/).respond('');
                $location.url('/home');
                $rootScope.$digest();
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
                expect($rootScope.paletteOpen).toBe(true);
                document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', ctrlKey: true, bubbles: true }));
                expect($rootScope.paletteOpen).toBe(false);
                document.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true }));
                expect($rootScope.paletteOpen).toBe(true);
            });
        });
    });

    describe('LoginCtrl', function() {
        it('explains why the person is back on the sign-in page', function() {
            window.__ssoAuth = { enabled: true, authenticated: false };
            window.__localAuth = { enabled: true, authenticated: false };
            module('omwPortal');
            inject(function($controller, $rootScope, $location) {
                $location.url('/login?reason=session-expired');
                var scope = $rootScope.$new();
                $controller('LoginCtrl', { $scope: scope });
                expect(scope.notice.text).toBe('Session ended. Sign in again.');
                expect(scope.ui.localOpen).toBe(false, 'SSO is the main way in when it is set up');
            });
        });

        it('opens the team account pop-up straight away when SSO is not set up', function() {
            window.__ssoAuth = { enabled: false, authenticated: false };
            window.__localAuth = { enabled: true, authenticated: false };
            module('omwPortal');
            inject(function($controller, $rootScope) {
                var scope = $rootScope.$new();
                $controller('LoginCtrl', { $scope: scope });
                expect(scope.ssoConfigured).toBe(false);
                expect(scope.ui.localOpen).toBe(true);
            });
        });

        it('signs in with a team account, clears the password and goes home', function() {
            window.__ssoAuth = { enabled: false, authenticated: false };
            window.__localAuth = { enabled: true, authenticated: false };
            module('omwPortal');
            inject(function($controller, $rootScope, $location, $httpBackend) {
                $httpBackend.whenGET(/\.html$/).respond('');
                $httpBackend.expectPOST('/auth/local/login', { username: 'team', password: 'secret' }).respond({
                    enabled: true, authenticated: true, user: { username: 'team', name: 'team', authType: 'local' }, expiresAt: Date.now() + 60000
                });
                var scope = $rootScope.$new();
                $controller('LoginCtrl', { $scope: scope });
                scope.credentials = { username: ' team ', password: 'secret' };
                scope.signInLocal();
                expect(scope.credentials.password).toBe('');
                $httpBackend.flush();
                expect($location.path()).toBe('/home');
            });
        });

        it('says when the username and password do not match', function() {
            window.__ssoAuth = { enabled: false, authenticated: false };
            window.__localAuth = { enabled: true, authenticated: false };
            module('omwPortal');
            inject(function($controller, $rootScope, $httpBackend) {
                $httpBackend.expectPOST('/auth/local/login').respond(401, { message: 'Incorrect username or password.' });
                var scope = $rootScope.$new();
                $controller('LoginCtrl', { $scope: scope });
                scope.credentials = { username: 'team', password: 'wrong' };
                scope.signInLocal();
                $httpBackend.flush();
                expect(scope.localError).toBe('Username or password is incorrect.');
                expect(scope.localSigningIn).toBe(false);
            });
        });
    });
});
