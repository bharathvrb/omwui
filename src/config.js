// Public deployment settings only. Never put client secrets or access tokens here: this file is sent to every browser.
window.APP_CONFIG = Object.assign({
    team: {
        name: 'Orion Middleware',
        shortName: 'OMW',
        tagline: 'Integration Hub'
    },
    // Brand slot in the header and on the sign-in page. Put the official logo files from the Comcast brand
    // portal at these paths (see src/assets/brand/README.md). While a file is missing the portal shows a
    // plain "COMCAST" wordmark instead, so nothing looks broken.
    brand: {
        name: 'Comcast',
        logoUrl: 'assets/brand/comcast-logo.svg',
        // Version for dark backgrounds (sign-in artwork, dark theme). Leave blank to use logoUrl everywhere.
        logoOnDarkUrl: 'assets/brand/comcast-logo-white.svg'
    },
    // Optional HTTPS help link shown in the account menu and on the sign-in page.
    supportUrl: '',
    // Team clocks on the home page: a short label, the full name (shown on hover) and an IANA zone.
    clocks: [
        { label: 'ET', name: 'US Eastern', zone: 'America/New_York' },
        { label: 'MT', name: 'US Mountain', zone: 'America/Denver' },
        { label: 'IST', name: 'India', zone: 'Asia/Kolkata' }
    ],
    // How often the home page asks the server for production health while it is open.
    healthRefreshSeconds: 60
}, window.APP_CONFIG || {});

// Clean paths such as /home and /login are turned into the hash URLs the AngularJS router uses.
if (/^\/(?:home|login|tools(?:\/[a-z0-9-]{1,40})?|production|github)\/?$/.test(window.location.pathname)) {
    window.history.replaceState(null, '', '/#!' + window.location.pathname.replace(/\/$/, '') + window.location.search);
}
