'use strict';
// Publicación de reels: todo con Instagram y Cloudinary simulados (fetch falso). Jamás se toca la cuenta real ni la red.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'reel-pub-'));
process.env.CENTRO_DATOS = path.join(tmp, 'datos'); process.env.CENTRO_SALIDA = path.join(tmp, 'salida');
fs.mkdirSync(process.env.CENTRO_DATOS); fs.mkdirSync(path.join(process.env.CENTRO_SALIDA, 'reels'), { recursive: true });
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypmp42'), Buffer.alloc(32)]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const reelDir = path.join(process.env.CENTRO_SALIDA, 'reels');
fs.writeFileSync(path.join(reelDir, 'mi-reel.mp4'), MP4);
fs.writeFileSync(path.join(reelDir, 'mi-reel-portada.jpg'), JPG);
fs.writeFileSync(path.join(reelDir, 'mi-reel-leyenda.txt'), 'Leyenda del reel\n#kron');
const api = require('../kit-marca/centro-api.js');
const hosting = require('../mcp-instagram/lib/hosting.js');
const { publishReelToInstagram } = require('../mcp-instagram/lib/instagram.js');

const cfg = { igAccessToken: 'TOKEN-FALSO-123', igUserId: '99', mediaHost: 'cloudinary', cloudinary: { cloudName: 'x', apiKey: 'k', apiSecret: 's', autoDelete: true } };
const respuesta = (obj, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => obj });
/** fetch falso: registra cada llamada y contesta como Cloudinary / Graph API. */
function fetchFalso(opts = {}) {
    const llamadas = []; let estados = opts.estados || ['IN_PROGRESS', 'FINISHED'];
    const f = async (url, init = {}) => {
        const u = String(url); llamadas.push({ url: u, method: init.method || 'GET', body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body });
        if (/cloudinary/.test(u) && /video\/upload/.test(u)) return respuesta({ secure_url: 'https://res.cloudinary.com/x/video/upload/v1/reel.mp4', public_id: 'reel-1' });
        if (/cloudinary/.test(u) && /image\/upload/.test(u)) return respuesta({ secure_url: 'https://res.cloudinary.com/x/image/upload/v1/p.jpg', public_id: 'p-1' });
        if (/cloudinary/.test(u) && /destroy/.test(u)) return respuesta({ result: 'ok' });
        if (/status_code/.test(u)) return respuesta({ status_code: estados.length > 1 ? estados.shift() : estados[0] });
        if (/media_publish/.test(u)) return respuesta({ id: '555' });
        if (/permalink/.test(u)) return respuesta({ id: '555', permalink: 'https://www.instagram.com/reel/REEL1/' });
        if (/\/99\/media$/.test(u)) return opts.falloContenedor ? respuesta({ error: { message: 'Invalid OAuth access token', code: 190 } }, false) : respuesta({ id: '777' });
        return respuesta({});
    };
    f.llamadas = llamadas; return f;
}

test('hosting: acepta MP4 y rechaza lo que no es video', () => {
    assert.doesNotThrow(() => hosting.assertValidMp4Buffer(MP4));
    assert.throws(() => hosting.assertValidMp4Buffer(Buffer.from('no soy un video, soy texto largo')), /MP4/);
    assert.throws(() => hosting.assertValidMp4Buffer(Buffer.alloc(0)), /vacío/);
    return assert.rejects(hosting.stageVideoBuffer(MP4, 'a.mp4', { mediaHost: 'imgbb' }), /Cloudinary/);
});

test('publishReelToInstagram: ensayo no llama a la red; real aloja, crea contenedor REELS, espera y publica', async () => {
    const ens = await publishReelToInstagram({ video: { buffer: MP4 }, caption: 'hola', dryRun: true, cfg, fetchImpl: async () => { throw new Error('no debe tocar la red'); } });
    assert.equal(ens.dryRun, true); assert.equal(ens.readyToPublish, true);
    const f = fetchFalso();
    const r = await publishReelToInstagram({ video: { buffer: MP4, name: 'mi-reel.mp4' }, cover: { buffer: JPG }, caption: 'hola', cfg, fetchImpl: f, sleepImpl: async () => {} });
    assert.equal(r.permalink, 'https://www.instagram.com/reel/REEL1/');
    const cont = f.llamadas.find(c => /\/99\/media$/.test(c.url));
    assert.equal(cont.body.media_type, 'REELS'); assert.match(cont.body.video_url, /cloudinary/); assert.ok(cont.body.cover_url); assert.equal(cont.body.share_to_feed, true);
    assert.ok(f.llamadas.filter(c => /status_code/.test(c.url)).length >= 2, 'espera a que termine de procesar');
    assert.ok(f.llamadas.some(c => /video\/destroy/.test(c.url)), 'borra el video temporal de Cloudinary');
    assert.equal(JSON.stringify(f.llamadas).includes('TOKEN-FALSO-123'), false, 'el token nunca viaja en los cuerpos');
});

test('publicarReel: solo «listo», con portada y leyenda; registra y no publica dos veces', async () => {
    const calF = path.join(process.env.CENTRO_DATOS, 'calendario.json'), leer = () => JSON.parse(fs.readFileSync(calF, 'utf8'));
    const llamadas = [], cli = { cfg };
    const publicador = async (a) => { llamadas.push(a); return a.dryRun ? { totalBytes: 40, readyToPublish: true, missing: [] } : { permalink: 'https://www.instagram.com/reel/NUEVO/', postId: '1' }; };
    fs.writeFileSync(calF, JSON.stringify({ '2027-03-01': { estado: 'listo', leyenda: '', nota: '', reel: { id: 'mi-reel', estado: 'borrador', leyenda: '' } } }));
    await assert.rejects(api.publicarReel('2027-03-01', { cli, publicador }), /Listo/);
    await assert.rejects(api.publicarReel('2027-03-09', { cli, publicador }), /ningún reel/);
    const c = leer(); c['2027-03-01'].reel.estado = 'listo'; fs.writeFileSync(calF, JSON.stringify(c));
    const ens = await api.publicarReel('2027-03-01', { ensayo: true, cli, publicador });
    assert.equal(ens.portada, true); assert.equal(ens.caracteresLeyenda, 'Leyenda del reel\n#kron'.length); assert.ok(llamadas[0].cover && llamadas[0].video);
    const real = await api.publicarReel('2027-03-01', { ensayo: false, cli, publicador });
    assert.equal(real.publicado, true); assert.match(leer()['2027-03-01'].reel.publicado, /NUEVO/); assert.equal(leer()['2027-03-01'].reel.estado, 'publicado');
    await assert.rejects(api.publicarReel('2027-03-01', { ensayo: false, cli, publicador }), /ya se publicó/);
});

test('programador: publica el reel a su hora, aparte del post del mismo día, y explica los errores', async () => {
    const calF = path.join(process.env.CENTRO_DATOS, 'calendario.json'), leer = () => JSON.parse(fs.readFileSync(calF, 'utf8'));
    const cli = { cfg }, llamadasReel = [];
    const publicadorReel = async (a) => { llamadasReel.push(a.dryRun); return a.dryRun ? { totalBytes: 40, readyToPublish: true } : { permalink: 'https://www.instagram.com/reel/AUTO/', postId: '2' }; };
    const publicador = async () => { throw new Error('el post no debe publicarse'); };
    const reel = (extra) => Object.assign({ id: 'mi-reel', estado: 'listo', leyenda: 'x', hora: '18:00', programar: true }, extra);
    fs.writeFileSync(calF, JSON.stringify({ '2027-03-02': { estado: 'borrador', leyenda: '', nota: '', reel: reel() }, '2027-03-03': { estado: 'borrador', leyenda: '', nota: '', reel: reel() } }));
    assert.deepEqual(await api.tickProgramador({ ahora: new Date('2027-03-02T17:59:00'), cli, publicador, publicadorReel }), []);
    const h = await api.tickProgramador({ ahora: new Date('2027-03-02T18:00:30'), cli, publicador, publicadorReel });
    assert.equal(h.length, 1); assert.equal(h[0].tipo, 'reel'); assert.equal(h[0].ok, true);
    assert.deepEqual(llamadasReel, [true, false]); assert.match(leer()['2027-03-02'].reel.publicado, /AUTO/);
    const roto = async () => { throw new Error('Invalid OAuth access token (código 190)'); };
    const f = await api.tickProgramador({ ahora: new Date('2027-03-03T18:01:00'), cli, publicador, publicadorReel: roto });
    assert.equal(f[0].ok, false); assert.match(leer()['2027-03-03'].reel.errorProg, /token de Instagram venció/); assert.equal(leer()['2027-03-03'].reel.programar, false);
    assert.deepEqual(await api.tickProgramador({ ahora: new Date('2027-03-03T18:02:00'), cli, publicador, publicadorReel: roto }), [], 'no reintenta');
});
