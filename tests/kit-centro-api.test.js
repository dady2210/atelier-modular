'use strict';
// Pruebas de los servicios del Centro que hablan con Instagram. Todo con un cliente y un publicador falsos y carpetas temporales:
// jamás se toca la cuenta real ni los archivos reales del kit.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'centro-api-'));
process.env.CENTRO_DATOS = path.join(tmp, 'datos'); process.env.CENTRO_SALIDA = path.join(tmp, 'salida');
fs.mkdirSync(process.env.CENTRO_DATOS); fs.mkdirSync(path.join(process.env.CENTRO_SALIDA, 'lote', 'pieza'), { recursive: true });
['01-a.jpg', '02-b.jpg'].forEach(n => fs.writeFileSync(path.join(process.env.CENTRO_SALIDA, 'lote', 'pieza', n), Buffer.from([0xff, 0xd8, 0xff, 0xd9])));
const api = require('../kit-marca/centro-api.js');
const centro = require('../kit-marca/centro.js');

const cli = {
    cfg: { igUserId: '1', igAccessToken: 'TOKEN-FALSO' },
    lib: {
        resolveApiBase: () => 'https://falso',
        listMedia: async () => [
            { id: 'm1', timestamp: '2026-12-26T10:00:00+0000', media_type: 'CAROUSEL_ALBUM', caption: 'Primero\nresto', permalink: 'https://www.instagram.com/p/AAA/', like_count: 2, comments_count: 0, children: { data: [{}, {}] } },
            { id: 'm2', timestamp: '2026-11-01T10:00:00+0000', media_type: 'IMAGE', caption: 'Viejo', permalink: 'https://www.instagram.com/p/OLD/' }
        ],
        graphJson: async (url) => /insights/.test(url) ? { data: [{ name: 'reach', values: [{ value: 40 }] }, { name: 'saved', values: [{ value: 1 }] }] } : { username: 'kron', followers_count: 1000, follows_count: 5, media_count: 9 }
    }
};

test('leerResultados junta cuenta, métricas y guarda la foto del día', async () => {
    const r = await api.leerResultados(cli);
    assert.equal(r.cuenta.seguidores, 1000);
    assert.equal(r.posts[0].alcance, 40); assert.equal(r.posts[0].guardados, 1); assert.equal(r.posts[0].placas, 2); assert.equal(r.posts[0].titulo, 'Primero');
    assert.ok(fs.existsSync(path.join(process.env.CENTRO_DATOS, 'resultados.json')));
    assert.equal(JSON.stringify(r).includes('TOKEN-FALSO'), false, 'el token nunca aparece en los datos guardados');
});

test('sincronizarRegistro agrega solo lo reciente y no duplica', async () => {
    const r = await api.leerResultados(cli);
    assert.equal(api.sincronizarRegistro(r.posts, '2026-12-01'), 1);
    assert.equal(api.sincronizarRegistro(r.posts, '2026-12-01'), 0);
});

test('publicarEntrada: ensayo no registra nada; solo publica lo «listo» y una vez', async () => {
    const llamadas = [];
    const publicador = async (a) => { llamadas.push(a); return a.dryRun ? { totalBytes: 8, readyToPublish: true } : { permalink: 'https://www.instagram.com/p/NUEVO/', mediaId: 'x' }; };
    const calF = path.join(process.env.CENTRO_DATOS, 'calendario.json');
    fs.writeFileSync(calF, JSON.stringify({ '2026-12-28': { pieza: 'lote/pieza', estado: 'borrador', leyenda: 'Hola\nmundo', nota: '' } }));
    await assert.rejects(api.publicarEntrada('2026-12-28', { cli, publicador }), /Listo/);
    await assert.rejects(api.publicarEntrada('2027-01-01', { cli, publicador }), /Nada|nada/i);
    fs.writeFileSync(calF, JSON.stringify({ '2026-12-28': { pieza: 'lote/pieza', estado: 'listo', leyenda: 'Hola\nmundo', nota: '' } }));
    const ens = await api.publicarEntrada('2026-12-28', { ensayo: true, cli, publicador });
    assert.equal(ens.ensayo, true); assert.equal(ens.placas, 2); assert.equal(llamadas[0].dryRun, true); assert.equal(llamadas[0].mode, 'carousel');
    assert.equal(JSON.parse(fs.readFileSync(calF, 'utf8'))['2026-12-28'].publicado, undefined);
    const real = await api.publicarEntrada('2026-12-28', { ensayo: false, cli, publicador });
    assert.equal(real.publicado, true); assert.equal(llamadas[1].dryRun, false);
    assert.match(JSON.parse(fs.readFileSync(calF, 'utf8'))['2026-12-28'].publicado, /NUEVO/);
    await assert.rejects(api.publicarEntrada('2026-12-28', { ensayo: false, cli, publicador }), /ya se publicó/);
    assert.equal(llamadas.length, 2, 'la segunda vez ni siquiera llama al publicador');
});

test('leerComentarios: junta los comentarios ajenos, ordenados, y falla si ninguna lectura funciona', async () => {
    const comentarios = { m1: [{ id: 'c1', text: 'Qué trazo', username: 'ana', timestamp: '2026-12-27T10:00:00+0000' }, { id: 'c2', text: 'gracias', username: 'KRONSTUDIO.AR', timestamp: '2026-12-27T11:00:00+0000' }], m2: [{ id: 'c3', text: 'Genial', username: 'beto', timestamp: '2026-12-28T09:00:00+0000' }] };
    const mk = (falla) => ({ cfg: { igUserId: '1', igAccessToken: 'T' }, lib: {
        resolveApiBase: () => 'https://falso',
        listMedia: async () => [{ id: 'm1', caption: 'Primero\nx', permalink: 'https://www.instagram.com/p/A/' }, { id: 'm2', caption: 'Segundo', permalink: 'https://www.instagram.com/p/B/' }],
        graphJson: async (url) => { if (/comments/.test(url)) { if (falla) throw new Error('(#10) Permission denied (código 10)'); return { data: comentarios[/\/(m\d)\//.exec(url)[1]] }; } return { username: 'kronstudio.ar' }; }
    } });
    const r = await api.leerComentarios(mk(false));
    assert.deepEqual(r.map(c => c.usuario), ['beto', 'ana'], 'más nuevo primero y sin tus propios comentarios');
    assert.equal(r[1].post, 'Primero');
    await assert.rejects(api.leerComentarios(mk(true)), /Permission denied/);
});

test('programador: publica a su hora una sola vez, no reintenta si falla y no sale si llega tarde', async () => {
    const llamadas = [];
    const publicador = async (a) => { llamadas.push(a); return a.dryRun ? { totalBytes: 8, readyToPublish: true } : { permalink: 'https://www.instagram.com/p/AUTO/', mediaId: 'x' }; };
    const calF = path.join(process.env.CENTRO_DATOS, 'calendario.json'), leer = () => JSON.parse(fs.readFileSync(calF, 'utf8'));
    const e = (hora, extra) => Object.assign({ pieza: 'lote/pieza', estado: 'listo', leyenda: 'Hola', nota: '', hora, programar: true }, extra);
    fs.writeFileSync(calF, JSON.stringify({ '2027-02-01': e('12:30'), '2027-02-02': e('12:30'), '2027-02-03': e('09:00'), '2027-02-04': e('12:30', { programar: false }) }));
    // antes de la hora: no hace nada
    assert.deepEqual(await api.tickProgramador({ ahora: new Date('2027-02-01T12:29:00'), cli, publicador }), []);
    assert.equal(llamadas.length, 0);
    // a la hora: ensaya y publica, queda desarmado y registrado
    const h = await api.tickProgramador({ ahora: new Date('2027-02-01T12:30:30'), cli, publicador });
    assert.equal(h.length, 1); assert.equal(h[0].ok, true);
    assert.deepEqual(llamadas.map(l => l.dryRun), [true, false]);
    assert.match(leer()['2027-02-01'].publicado, /AUTO/); assert.equal(leer()['2027-02-01'].programar, false);
    // otra vuelta: no vuelve a publicar nada
    assert.deepEqual(await api.tickProgramador({ ahora: new Date('2027-02-01T12:31:00'), cli, publicador }), []);
    assert.equal(llamadas.length, 2);
    // si el publicador falla: no reintenta y deja el motivo
    const roto = async () => { throw new Error('token vencido'); };
    const f = await api.tickProgramador({ ahora: new Date('2027-02-02T12:31:00'), cli, publicador: roto });
    assert.equal(f[0].ok, false); assert.match(leer()['2027-02-02'].errorProg, /token vencido/); assert.equal(leer()['2027-02-02'].programar, false);
    assert.deepEqual(await api.tickProgramador({ ahora: new Date('2027-02-02T12:32:00'), cli, publicador: roto }), []);
    // la hora quedó muy atrás (Centro apagado): no publica y avisa
    const t = await api.tickProgramador({ ahora: new Date('2027-02-03T18:00:00'), cli, publicador });
    assert.equal(t[0].motivo, 'tarde'); assert.match(leer()['2027-02-03'].errorProg, /apagado/); assert.equal(llamadas.length, 2);
    // lo no armado nunca se publica
    assert.equal(leer()['2027-02-04'].publicado, undefined);
});

test('el servidor exige código de seguridad y solo publica con confirmar:true', async () => {
    const llamadas = [];
    const publicador = async (a) => { llamadas.push(a.dryRun); return a.dryRun ? { totalBytes: 1 } : { permalink: 'https://www.instagram.com/p/Z/' }; };
    fs.writeFileSync(path.join(process.env.CENTRO_DATOS, 'calendario.json'), JSON.stringify({ '2026-12-30': { pieza: 'lote/pieza', estado: 'listo', leyenda: 'x', nota: '' } }));
    const puerto = 4800 + Math.floor(Math.random() * 300), srv = centro.servir({ puerto, cliente: cli, publicador });
    await new Promise(r => setTimeout(r, 300));
    try {
        const sin = await fetch(`http://127.0.0.1:${puerto}/api/publicar`, { method: 'POST', body: '{"fecha":"2026-12-30","confirmar":true}' });
        assert.equal(sin.status, 403);
        assert.equal((await fetch(`http://127.0.0.1:${puerto}/api/resultados`)).status, 403);
        const pag = await (await fetch(`http://127.0.0.1:${puerto}/`)).text(), tok = /CENTRO_TOKEN="([0-9a-f]+)"/.exec(pag)[1];
        const h = { 'Content-Type': 'application/json', 'X-Centro-Token': tok };
        const ens = await (await fetch(`http://127.0.0.1:${puerto}/api/publicar`, { method: 'POST', headers: h, body: '{"fecha":"2026-12-30"}' })).json();
        assert.equal(ens.ok, true); assert.equal(ens.resultado.ensayo, true); assert.deepEqual(llamadas, [true]);
        const res = await (await fetch(`http://127.0.0.1:${puerto}/api/resultados`, { headers: h })).json();
        assert.equal(res.ok, true); assert.equal(res.resultados.posts.length, 2);
    } finally { srv.close(); }
});

test('portada: se elige entre las candidatas y se rechazan nombres raros', () => {
    const d = path.join(process.env.CENTRO_SALIDA, 'reels'); fs.mkdirSync(d, { recursive: true });
    fs.writeFileSync(path.join(d, 'r1-portada-2.jpg'), 'x');
    assert.deepEqual(api.elegirPortada('r1', 2), { portada: 'r1-portada.jpg' });
    assert.ok(fs.existsSync(path.join(d, 'r1-portada.jpg')));
    assert.throws(() => api.elegirPortada('../r1', 2), /inválido/);
    assert.throws(() => api.elegirPortada('r1', 5), /no existe/);
});

test('voz: valida el audio, conserva la versión muda y re-renderiza con la narración', async () => {
    const d = path.join(process.env.CENTRO_SALIDA, 'reels');
    fs.writeFileSync(path.join(d, 'bluebird-proceso.mp4'), 'mudo');
    const b64 = Buffer.alloc(2000, 7).toString('base64'); let recibido;
    assert.throws(() => api.reelConVoz('../x', b64, 1, async () => {}), /inválido/);
    assert.throws(() => api.reelConVoz('bluebird-proceso', 'corto', 1, async () => {}), /audio/);
    const id = api.reelConVoz('bluebird-proceso', b64, 1.5, async (g, salida, o) => { recibido = { salida, t: o.narracion.t, b64: o.narracion.b64 === b64 }; });
    await new Promise(r => setTimeout(r, 30));
    assert.equal(api.estadoTrabajo(id).estado, 'listo'); assert.equal(recibido.t, 1.5); assert.ok(recibido.b64);
    assert.equal(fs.readFileSync(path.join(d, 'bluebird-proceso-sin-voz.mp4'), 'utf8'), 'mudo');
});

test('nueva pieza: valida los datos y solo acepta imágenes de la biblioteca', async () => {
    const bib = path.join(tmp, 'bib'); fs.mkdirSync(bib); process.env.CENTRO_BIBLIOTECA = bib;
    fs.writeFileSync(path.join(bib, 'a.jpg'), 'x'); fs.writeFileSync(path.join(bib, 'indice.json'), JSON.stringify([{ id: '1', fecha: '2026-01-01', texto: 'Hola', archivos: ['a.jpg', '../../.env', 'b.txt'] }]));
    assert.deepEqual(api.bibliotecaLista()[0].archivos, ['a.jpg']);
    assert.equal(api.bibliotecaImagen('../a.jpg'), null); assert.equal(api.bibliotecaImagen('nada.jpg'), null); assert.ok(api.bibliotecaImagen('a.jpg'));
    assert.throws(() => api.crearPiezaDesdeCentro({ titulo: 'x', texto: 'y' }, async () => {}), /título/);
    assert.throws(() => api.crearPiezaDesdeCentro({ titulo: 'Titulo', texto: 'corto' }, async () => {}), /30/);
    assert.throws(() => api.crearPiezaDesdeCentro({ titulo: 'Titulo', texto: 'a'.repeat(40), imagenes: ['../../.env'] }, async () => {}), /Imagen inválida/);
    let args, listo = false;
    const id = api.crearPiezaDesdeCentro({ titulo: 'Titulo', texto: 'a'.repeat(40), placas: 6, imagenes: ['a.jpg'], pilar: 'obra' }, async (a) => { args = a; }, () => { listo = true; });
    await new Promise(r => setTimeout(r, 30));
    assert.equal(api.estadoTrabajo(id).estado, 'listo'); assert.ok(listo);
    assert.equal(args.piezas[0].visual, true); assert.equal(args.piezas[0].placas, 1); assert.equal(args.carpeta, 'nuevas-centro');
});

test('un día con solo un reel no se publica desde el Centro', async () => {
    fs.writeFileSync(path.join(process.env.CENTRO_DATOS, 'calendario.json'), JSON.stringify({ '2027-01-04': { estado: 'listo', leyenda: '', nota: '', reel: { id: 'atelier-fanzine', estado: 'listo', leyenda: '' } } }));
    await assert.rejects(() => api.publicarEntrada('2027-01-04', { ensayo: true, cli: { cfg: {} }, publicador: async () => ({}) }), /reel/i);
});

test('historias: ensayo no publica; se publica una vez, en orden, sin leyenda, y el programador también las sube', async () => {
    const dir = path.join(process.env.CENTRO_SALIDA, 'lote', 'historias');
    fs.mkdirSync(dir, { recursive: true });
    ['historia-10.jpg', 'historia-2.jpg', 'historia-1.jpg', 'sticker-1.png'].forEach(n => fs.writeFileSync(path.join(dir, n), Buffer.from([0xff, 0xd8, 0xff, 0xd9])));
    assert.deepEqual(api.archivosHistorias('lote/historias').map(f => path.basename(f)), ['historia-1.jpg', 'historia-2.jpg', 'historia-10.jpg'], 'orden natural y solo imágenes de historia');
    assert.throws(() => api.archivosHistorias('../fuera'), /inválido/);
    const calF = path.join(process.env.CENTRO_DATOS, 'calendario.json'), leer = () => JSON.parse(fs.readFileSync(calF, 'utf8'));
    const llamadas = [];
    const publicador = async (a) => { llamadas.push(a); return a.dryRun ? { totalBytes: 12, readyToPublish: true } : { ok: true, mode: 'story', postIds: ['1', '2', '3'] }; };
    fs.writeFileSync(calF, JSON.stringify({
        '2027-03-01': { estado: 'borrador', historias: { set: 'lote/historias', estado: 'borrador' } },
        '2027-03-02': { estado: 'borrador', historias: { set: 'lote/historias', estado: 'listo' } },
        '2027-03-03': { estado: 'borrador', historias: { set: 'lote/historias', estado: 'listo', hora: '19:00', programar: true } }
    }));
    await assert.rejects(api.publicarHistorias('2027-03-01', { ensayo: true, cli, publicador }), /Listo/);
    const ens = await api.publicarHistorias('2027-03-02', { ensayo: true, cli, publicador });
    assert.equal(ens.ensayo, true); assert.equal(ens.historias, 3);
    assert.equal(llamadas[0].mode, 'story'); assert.equal(llamadas[0].caption, ''); assert.equal(llamadas[0].slides[0].name, 'historia-1.jpg');
    assert.equal(leer()['2027-03-02'].historias.publicado, undefined, 'el ensayo no marca nada');
    const real = await api.publicarHistorias('2027-03-02', { ensayo: false, cli, publicador });
    assert.equal(real.publicado, true); assert.equal(leer()['2027-03-02'].historias.estado, 'publicado');
    await assert.rejects(api.publicarHistorias('2027-03-02', { ensayo: false, cli, publicador }), /ya se publicaron/);
    // programador: a la hora ensaya y publica una sola vez
    const antes = llamadas.length;
    assert.deepEqual(await api.tickProgramador({ ahora: new Date('2027-03-03T18:59:00'), cli, publicador }), []);
    const h = await api.tickProgramador({ ahora: new Date('2027-03-03T19:00:30'), cli, publicador });
    assert.equal(h.length, 1); assert.equal(h[0].tipo, 'historias'); assert.equal(h[0].ok, true);
    assert.equal(llamadas.length - antes, 2); assert.equal(leer()['2027-03-03'].historias.estado, 'publicado'); assert.equal(leer()['2027-03-03'].historias.programar, false);
    assert.deepEqual(await api.tickProgramador({ ahora: new Date('2027-03-03T19:05:00'), cli, publicador }), []);
});
