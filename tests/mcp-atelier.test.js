const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { createHandler } = require('../mcp-atelier/lib/mcp-core.js');
const { createTools, assertPublicUrl } = require('../mcp-atelier/lib/tools.js');
const { normalizePiece, resolveOutDir } = require('../mcp-atelier/lib/render-pieces.js');

const RSS = `<rss version="2.0"><channel><title>Ciencia Abierta</title><copyright>CC BY 4.0</copyright>
<item><title>El Niño y la pesca</title><link>https://c.example/n</link><guid>n1</guid><pubDate>Tue, 10 Mar 2026 09:00:00 GMT</pubDate><description>${'Texto de la nota sobre pesca y clima. '.repeat(6)}</description></item></channel></rss>`;

const mk = (over = {}) => createHandler({ serverInfo: { name: 't', version: '1' }, tools: createTools(over) });
const call = (h, name, args) => h.handleMessage({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } });
const body = (res) => JSON.parse(res.result.content[0].text);

test('protocolo: initialize, ping, tools/list y notificaciones sin respuesta', async () => {
    const h = mk();
    const init = await h.handleMessage({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05' } });
    assert.equal(init.result.protocolVersion, '2024-11-05');
    assert.ok(init.result.capabilities.tools);
    assert.deepEqual((await h.handleMessage({ jsonrpc: '2.0', id: 2, method: 'ping' })).result, {});
    const list = await h.handleMessage({ jsonrpc: '2.0', id: 3, method: 'tools/list' });
    assert.deepEqual(list.result.tools.map(t => t.name), ['leer_feed', 'analizar', 'guardar_marca', 'leer_marca', 'crear_piezas']);
    list.result.tools.forEach(t => assert.equal(t.inputSchema.type, 'object'));
    assert.equal(await h.handleMessage({ jsonrpc: '2.0', method: 'notifications/initialized' }), null);
    assert.equal((await h.handleMessage({ jsonrpc: '2.0', id: 4, method: 'nada' })).error.code, -32601);
    assert.equal((await h.handleMessage({ id: 5 })).error.code, -32600);
});

test('herramienta desconocida o con fallo: resultado isError, la sesión sigue', async () => {
    const h = mk();
    assert.equal((await call(h, 'no_existe', {})).result.isError, true);
    const r = await call(h, 'leer_feed', {});
    assert.equal(r.result.isError, true);
    assert.match(body(r).error, /url|xml/);
});

test('leer_feed con XML: notas limpias, licencia y aviso de resumen', async () => {
    const r = body(await call(mk(), 'leer_feed', { xml: RSS, incluir_texto: true }));
    assert.equal(r.ok, true);
    assert.equal(r.feed.titulo, 'Ciencia Abierta');
    assert.equal(r.feed.licencia, 'CC BY 4.0');
    assert.equal(r.notas.length, 1);
    assert.equal(r.notas[0].titulo, 'El Niño y la pesca');
    assert.equal(r.notas[0].solo_resumen, true);
    assert.ok(r.notas[0].texto.length > 100);
    assert.match(r.aviso, /licencia/i);
});

test('leer_feed por URL usa fetch y rechaza lo que no es un feed', async () => {
    const seen = [];
    const fetchImpl = async (url) => { seen.push(url); return { ok: true, status: 200, text: async () => RSS }; };
    const ok = body(await call(mk({ fetchImpl }), 'leer_feed', { url: 'https://c.example/feed' }));
    assert.equal(ok.notas.length, 1);
    assert.deepEqual(seen, ['https://c.example/feed']);
    const html = await call(mk({ fetchImpl: async () => ({ ok: true, status: 200, text: async () => '<html><body>hola</body></html>' }) }), 'leer_feed', { url: 'https://c.example/' });
    assert.match(body(html).error, /página web/);
    const e404 = await call(mk({ fetchImpl: async () => ({ ok: false, status: 404, text: async () => '' }) }), 'leer_feed', { url: 'https://c.example/x' });
    assert.match(body(e404).error, /404/);
});

test('las URLs que apuntan a la red local o no son http(s) se rechazan', () => {
    ['http://localhost/feed', 'http://127.0.0.1/', 'http://192.168.1.5/f', 'http://10.0.0.2/', 'http://172.20.1.1/', 'http://169.254.169.254/latest', 'http://[::1]/', 'ftp://x.com/f', 'file:///etc/passwd', 'http://mi.servidor.local/f', 'no es url']
        .forEach(u => assert.throws(() => assertPublicUrl(u), undefined, u));
    assert.equal(assertPublicUrl('https://sitio.com/feed.xml'), 'https://sitio.com/feed.xml');
});

test('analizar: limpia, saca cifras y dice si cabe', async () => {
    const texto = 'Titular de prueba\n\nCompartir\n\nEl desempleo llegó al 8,3% y la brecha fue de 29,3% según el informe oficial del trimestre. ' + 'Un párrafo más para dar cuerpo al texto. '.repeat(8);
    const r = body(await call(mk(), 'analizar', { texto, placas: 2 }));
    assert.equal(r.ok, true);
    assert.ok(r.limpieza.lineasQuitadas >= 1);
    assert.ok(r.cifras.some(c => c.value === '8,3%'));
    assert.equal(r.propuestas.length, 3);
});

test('crear_piezas delega en el render con los argumentos y encola las llamadas', async () => {
    const calls = [];
    let active = 0, maxActive = 0;
    const render = async (args) => { active++; maxActive = Math.max(maxActive, active); calls.push(args); await new Promise(r => setTimeout(r, 20)); active--; return { ok: true, n: calls.length }; };
    const h = mk({ render });
    const [a, b] = await Promise.all([call(h, 'crear_piezas', { piezas: [{ texto: 'x'.repeat(40) }] }), call(h, 'crear_piezas', { piezas: [{ texto: 'y'.repeat(40) }] })]);
    assert.equal(maxActive, 1, 'nunca dos sesiones de Chrome a la vez');
    assert.equal(body(a).n, 1);
    assert.equal(body(b).n, 2);
});

test('normalizePiece: valida texto, formato, placas y estilo; deriva id y título', () => {
    const p = normalizePiece({ texto: 'Titular\n\nCuerpo de la pieza con bastante texto.', direccion: { papel: 'black', acento: '#ff0000' } }, 0, { placas: 6 });
    assert.equal(p.titulo, 'Titular');
    assert.equal(p.id, '01-titular');
    assert.equal(p.placas, 6);
    assert.deepEqual(p.direccion, { paperTheme: 'black', accentColor: '#ff0000' });
    assert.throws(() => normalizePiece({ texto: 'corto' }, 0), /texto/);
    assert.throws(() => normalizePiece({ texto: 'x'.repeat(40), placas: 12 }, 0), /1 a 10/);
    assert.throws(() => normalizePiece({ texto: 'x'.repeat(40), formato: 'a4' }, 0), /formato/);
    assert.throws(() => normalizePiece({ texto: 'x'.repeat(40), direccion: { color: 'rojo' } }, 0), /no existe/);
});

test('resolveOutDir nunca sale de la carpeta de salida', () => {
    const base = path.resolve('/tmp/atelier-salida');
    assert.equal(resolveOutDir('semana 1', base), path.join(base, 'semana-1'));
    assert.equal(resolveOutDir('a/b', base), path.join(base, 'a', 'b'));
    assert.throws(() => resolveOutDir('../fuera', base), /sin rutas/);
    assert.throws(() => resolveOutDir('a/../../x', base), /sin rutas/);
    assert.throws(() => resolveOutDir(path.resolve('/etc'), base), /absolutas/);
    assert.match(resolveOutDir('', base), /semana-\d{4}-\d{2}-\d{2}$/);
});
