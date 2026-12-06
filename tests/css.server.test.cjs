'use strict';

// The theme rule: every colour lives in src/assets/css/theme.css. The component stylesheet may only
// use theme variables (plus transparent, currentColor and the system colours of forced-colours mode).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const css = (file) => fs.readFileSync(path.join(__dirname, '..', 'src', 'assets', 'css', file), 'utf8');
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '');

const NAMED = ['white', 'black', 'red', 'green', 'blue', 'yellow', 'orange', 'purple', 'gray', 'grey', 'silver', 'navy', 'pink'];

test('app.css holds no colour values, only theme variables', () => {
    const lines = withoutComments(css('app.css')).split('\n');
    const problems = [];
    lines.forEach((line, index) => {
        const declarations = line.replace(/var\(--[\w-]+/g, 'var(');
        if (/#[0-9a-f]{3,8}\b/i.test(declarations)) problems.push(index + 1 + ': hex colour');
        if (/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(/i.test(declarations)) problems.push(index + 1 + ': colour function');
        const named = new RegExp(':[^;{}]*\\b(?:' + NAMED.join('|') + ')\\b', 'i');
        if (named.test(declarations)) problems.push(index + 1 + ': named colour');
    });
    assert.deepStrictEqual(problems, [], 'Move these colours to theme.css as variables:\n' + problems.join('\n'));
});

test('every variable app.css uses is defined', () => {
    const theme = css('theme.css') + css('app.css');
    const defined = new Set([...theme.matchAll(/(--[\w-]+)\s*:/g)].map((match) => match[1]));
    // Set at run time by the pointer-glow directive (with fallbacks in the stylesheet).
    ['--mx', '--my'].forEach((name) => defined.add(name));
    const used = new Set([...withoutComments(css('app.css')).matchAll(/var\((--[\w-]+)/g)].map((match) => match[1]));
    const missing = [...used].filter((name) => !defined.has(name));
    assert.deepStrictEqual(missing, []);
});

test('the brand palette is the six Comcast colours', () => {
    const theme = css('theme.css');
    const brand = Object.fromEntries([...theme.matchAll(/--brand-(yellow|orange|red|purple|blue|green):\s*(#[0-9a-f]{6})/gi)]
        .map((match) => [match[1], match[2].toLowerCase()]));
    assert.deepStrictEqual(brand, {
        yellow: '#fcb711', orange: '#f37021', red: '#cc004c', purple: '#6460aa', blue: '#0089d0', green: '#0db14b'
    });
});

test('the sign-in side shows the six Comcast colours in the order of the brand stripe', () => {
    const page = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'components', 'login', 'login.html'), 'utf8');
    assert.ok(page.includes('<omw-bands></omw-bands>'), 'login.html has the colour side');
    const bands = fs.readFileSync(path.join(__dirname, '..', 'src', 'app', 'components', 'login', 'bands.directive.js'), 'utf8');
    const tones = bands.match(/var TONES = \[([^\]]*)\]/);
    assert.ok(tones, 'bands.directive.js lists its colours');
    assert.deepStrictEqual([...tones[1].matchAll(/'(\w+)'/g)].map((match) => match[1]),
        ['yellow', 'orange', 'red', 'purple', 'blue', 'green']);
    const theme = css('theme.css');
    const stripe = theme.match(/--brand-stripe:([\s\S]*?);/)[1];
    assert.deepStrictEqual([...stripe.matchAll(/--brand-(\w+)/g)].map((match) => match[1]).filter((name, index, all) => all.indexOf(name) === index),
        ['yellow', 'orange', 'red', 'purple', 'blue', 'green']);
});
