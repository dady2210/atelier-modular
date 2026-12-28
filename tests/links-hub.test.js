'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(path.join(__dirname, '..', 'links.html'), 'utf8');

test('la página de enlaces trae los tres destinos, el aviso de proyecto independiente y nada de correo', () => {
    ['https://dady2210.github.io/atelier-modular/', 'https://guarani-unsj-mobile.onrender.com', 'https://www.instagram.com/kronstudio.ar/'].forEach(u => assert.ok(html.includes('href="' + u + '"'), u));
    assert.match(html, /independiente/); assert.match(html, /no oficial/);
    assert.equal(/@gmail|mailto:/i.test(html), false, 'el correo de contacto va solo en las opciones de contacto de Instagram');
});

test('el script de medición es JavaScript válido y toma el medio desde la dirección', () => {
    const scripts = html.match(/<script>[\s\S]*?<\/script>/g);
    const js = scripts[scripts.length - 1].replace(/<\/?script>/g, '');
    assert.doesNotThrow(() => new Function(js));
    assert.match(js, /utm_medium/); assert.match(js, /utm_campaign/); assert.match(js, /utm_source/);
});
