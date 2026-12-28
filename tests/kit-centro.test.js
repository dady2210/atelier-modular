'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { rutaSegura, lotes, registro, pagina, ESTADOS } = require('../kit-marca/centro.js');

test('el servidor del centro solo entrega las carpetas permitidas', () => {
    assert.ok(rutaSegura('/'), 'la raíz lleva al centro');
    assert.ok(rutaSegura('/kit-marca/logo/principal-negro.svg'));
    assert.ok(rutaSegura('/salida-atelier/historias/marco-completo.png'));
    assert.ok(rutaSegura('/plan-instagram/rumbo-kronstudio.html'));
});

test('el servidor rechaza recorridos, ocultos y carpetas privadas', () => {
    for (const mala of ['/marca.json', '/mcp-instagram/.env', '/biblioteca-kron/indice.json', '/kit-marca/../marca.json', '/kit-marca/%2e%2e/marca.json', '/kit-marca/.git/config', '/..', '/centro-kron/../.env', '/%E0%A4%A']) {
        assert.equal(rutaSegura(mala), null, mala);
    }
});

test('cada carpeta de salida se clasifica en un estado conocido', () => {
    const ids = ESTADOS.map(e => e.id);
    for (const l of lotes()) assert.ok(ids.includes(l.estado), l.carpeta + ' → ' + l.estado);
});

test('la página trae todas las secciones y el post publicado del registro', () => {
    const html = pagina();
    for (const s of ['inicio', 'piezas', 'historias', 'marca', 'elementos', 'sonido', 'herramientas']) assert.match(html, new RegExp('id="' + s + '"'), s);
    const pub = registro();
    assert.ok(pub.length >= 1 && /^https:\/\/www[.]instagram[.]com\//.test(pub[0].permalink));
    assert.ok(html.includes(pub[0].permalink));
});

const { validarEntrada, autorizado } = require('../kit-marca/centro.js');

test('el calendario solo acepta fechas válidas, piezas que existen y campos conocidos', () => {
    assert.equal(validarEntrada('2027-01-04', null), null);
    assert.throws(() => validarEntrada('04/01/2027', null), /Fecha/);
    assert.throws(() => validarEntrada('2027-01-04', { pieza: '../../x/y' }), /pieza/);
    assert.throws(() => validarEntrada('2027-01-04', { pieza: 'no-existe/nada' }), /pieza/);
    const lote = lotes().find(l => l.piezas.length);
    if (!lote) return;
    const e = validarEntrada('2027-01-04', { pieza: lote.carpeta + '/' + lote.piezas[0].id, estado: 'raro', leyenda: 'x'.repeat(5000), nota: 'n', extra: 'ignorado' });
    assert.equal(e.estado, 'borrador');
    assert.equal(e.leyenda.length, 2200);
    assert.ok(!('extra' in e));
});

test('comunidad: usuarios válidos sin repetir, grupo conocido y hashtags simples', () => {
    const { validarComunidad } = require('../kit-marca/centro.js');
    const r = validarComunidad({ cuentas: [{ usuario: '@Ana.Letras', grupo: 'raro', nota: 'n'.repeat(500), ultimo: '2027-01-02' }, { usuario: 'ana.letras' }, { usuario: 'otra_cuenta', grupo: 'lettering', ultimo: 'ayer' }], hashtags: ['#Lettering', 'lettering', 'a', 'con espacio', 'diseñografico'] });
    assert.equal(r.cuentas.length, 2); assert.equal(r.cuentas[0].usuario, 'Ana.Letras'); assert.equal(r.cuentas[0].grupo, 'diseñadores');
    assert.equal(r.cuentas[0].nota.length, 120); assert.equal(r.cuentas[1].ultimo, '');
    assert.deepEqual(r.hashtags, ['lettering', 'diseñografico']);
    assert.throws(() => validarComunidad({ cuentas: [{ usuario: 'no válido!' }] }), /Usuario inválido/);
    assert.throws(() => validarComunidad(null), /inválidos/);
});

test('programar exige pieza «Lista», hora válida, leyenda y una fecha futura', () => {
    const lote = lotes().find(l => l.piezas.length);
    if (!lote) return;
    const pieza = lote.carpeta + '/' + lote.piezas[0].id, ahora = new Date('2027-01-03T10:00:00');
    const base = { pieza, estado: 'listo', leyenda: 'Hola', hora: '12:30', programar: true };
    const e = validarEntrada('2027-01-04', base, ahora);
    assert.equal(e.programar, true); assert.equal(e.hora, '12:30');
    assert.throws(() => validarEntrada('2027-01-04', Object.assign({}, base, { estado: 'borrador' }), ahora), /Listo/);
    assert.throws(() => validarEntrada('2027-01-04', Object.assign({}, base, { hora: '25:99' }), ahora), /hora/i);
    assert.throws(() => validarEntrada('2027-01-03', Object.assign({}, base, { hora: '09:00' }), ahora), /pasaron/);
    assert.equal(validarEntrada('2027-01-04', Object.assign({}, base, { programar: false }), ahora).programar, undefined);
});

test('solo se acepta escribir desde el modo local, con el código y con Host y Origin de localhost', () => {
    const base = { headers: { 'x-centro-token': 'abc', host: '127.0.0.1:4190' } };
    assert.equal(autorizado(base, 'abc', true), true);
    assert.equal(autorizado(base, 'abc', false), false, 'en modo red nunca se escribe');
    assert.equal(autorizado(base, 'otro', true), false, 'código distinto');
    assert.equal(autorizado({ headers: { 'x-centro-token': 'abc', host: 'evil.example' } }, 'abc', true), false, 'Host ajeno');
    assert.equal(autorizado({ headers: { 'x-centro-token': 'abc', host: 'localhost:4190', origin: 'https://malo.example' } }, 'abc', true), false, 'Origin ajeno');
    assert.equal(autorizado({ headers: { 'x-centro-token': 'abc', host: 'localhost:4190', origin: 'http://localhost:4190' } }, 'abc', true), true);
});

test('la página incluye el calendario, el código de seguridad por sustituir y los datos escapados', () => {
    const html = pagina();
    assert.match(html, /id="calendario"/);
    assert.match(html, /CENTRO_TOKEN="__CENTRO_TOKEN__"/);
    assert.ok(!/<\/script><script>window\.CENTRO/.test(html.replace(/<script>window\.CENTRO=[\s\S]*?<\/script>/, '')), 'un solo bloque de datos');
    const bloque = html.match(/<script>window\.CENTRO=([\s\S]*?);window\.CENTRO_TOKEN/)[1];
    assert.ok(!bloque.includes('</script'), 'el JSON no puede cerrar el script');
    JSON.parse(bloque.split('\u003c').join('<'));
});

test('un día puede llevar solo un reel: debe existir y su estado se limpia', () => {
    const fs = require('node:fs'), path = require('node:path');
    const SAL = path.join(__dirname, '..', 'salida-atelier', 'reels');
    assert.throws(() => validarEntrada('2027-01-04', { reel: { id: '../x' } }), /reel/);
    assert.throws(() => validarEntrada('2027-01-04', { reel: { id: 'no-existe-este-reel' } }), /reel/);
    const mp4 = fs.existsSync(SAL) ? fs.readdirSync(SAL).find(f => /[.]mp4$/i.test(f)) : null;
    if (!mp4) return;
    const id = mp4.replace(/[.]mp4$/i, '');
    const e = validarEntrada('2027-01-04', { estado: 'listo', reel: { id, estado: 'raro', leyenda: 'y'.repeat(5000), extra: 1 } });
    assert.ok(!('pieza' in e), 'sin pieza si solo hay reel');
    assert.equal(e.reel.id, id);
    assert.equal(e.reel.estado, 'borrador');
    assert.equal(e.reel.leyenda.length, 2200);
    assert.ok(!('extra' in e.reel));
    assert.equal(validarEntrada('2027-01-04', { reel: { id, estado: 'publicado' } }).reel.estado, 'publicado');
});

test('un día puede llevar historias: el conjunto debe existir y programar exige «Listo», hora y futuro', () => {
    const fs = require('node:fs'), path = require('node:path');
    const { validarEntrada } = require('../kit-marca/centro.js');
    assert.throws(() => validarEntrada('2027-01-18', { historias: { set: '../x' } }), /inválido|existe/);
    assert.throws(() => validarEntrada('2027-01-18', { historias: { set: 'no-existe/historias' } }), /existe|imágenes/);
    const SAL = path.join(__dirname, '..', 'salida-atelier');
    const lote = fs.existsSync(SAL) ? fs.readdirSync(SAL).find(n => fs.existsSync(path.join(SAL, n, 'historias')) && fs.readdirSync(path.join(SAL, n, 'historias')).some(f => /^historia-[0-9]+[.]jpe?g$/i.test(f))) : null;
    if (!lote) return;
    const set = lote + '/historias', ahora = new Date('2027-01-01T10:00:00');
    const e = validarEntrada('2027-01-18', { historias: { set, estado: 'raro', extra: 1 } }, ahora);
    assert.ok(!('pieza' in e)); assert.equal(e.historias.set, set); assert.equal(e.historias.estado, 'borrador'); assert.ok(!('extra' in e.historias));
    assert.throws(() => validarEntrada('2027-01-18', { historias: { set, estado: 'borrador', hora: '19:00', programar: true } }, ahora), /Listo/);
    assert.throws(() => validarEntrada('2027-01-18', { historias: { set, estado: 'listo', programar: true } }, ahora), /hora/);
    assert.throws(() => validarEntrada('2027-01-18', { historias: { set, estado: 'listo', hora: '19:00', programar: true } }, new Date('2027-01-19T10:00:00')), /pasaron/);
    assert.equal(validarEntrada('2027-01-18', { historias: { set, estado: 'listo', hora: '19:00', programar: true } }, ahora).historias.programar, true);
});
