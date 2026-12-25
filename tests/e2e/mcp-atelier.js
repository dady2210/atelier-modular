'use strict';

// Prueba E2E del MCP de producción: se arranca el servidor real por stdio y se le pide una semana de piezas de Redes.
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let pass = 0, fail = 0;
const check = (n, c, x = '') => { (c ? pass++ : fail++); console.log((c ? 'PASS ' : 'FAIL ') + n + (c ? '' : '  → ' + x)); };

const out = fs.mkdtempSync(path.join(os.tmpdir(), 'atelier-mcp-'));
const server = spawn(process.execPath, [path.join(__dirname, '..', '..', 'mcp-atelier', 'server.js')], { env: Object.assign({}, process.env, { ATELIER_OUT_DIR: out }), stdio: ['pipe', 'pipe', 'pipe'] });
let buf = '';
const waiting = new Map();
server.stdout.on('data', (d) => {
    buf += d;
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        const msg = JSON.parse(line);
        if (waiting.has(msg.id)) { waiting.get(msg.id)(msg); waiting.delete(msg.id); }
    }
});
let nextId = 0;
const rpc = (method, params) => new Promise((resolve) => { const id = ++nextId; waiting.set(id, resolve); server.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n'); });
const pngSize = (file) => { const b = fs.readFileSync(file); return { sig: b.slice(0, 8).toString('hex') === '89504e470d0a1a0a', w: b.readUInt32BE(16), h: b.readUInt32BE(20) }; };

const CARRUSEL = [
    'Por qué el mar manda en la lluvia',
    'Un océano más caliente cambia el clima de todo un continente.',
    '',
    'Cuando el Pacífico se calienta, la atmósfera reorganiza sus corrientes y las lluvias se desplazan hacia la costa norte.',
    '',
    'Los equipos de alerta temprana miden la temperatura del agua cada semana y avisan a los pueblos costeros.',
    '',
    'Inundaciones: 2 veces',
    'Duración: 6 meses',
    '«Medir a tiempo salva cosechas enteras» — ANA PÉREZ',
    '',
    'Fuente: Ciencia Abierta, El Niño y la pesca'
].join('\n');

(async () => {
    try {
        const init = await rpc('initialize', { protocolVersion: '2025-03-26' });
        check('el servidor real responde a initialize por stdio', !!init.result && init.result.serverInfo.name === 'atelier-produccion-mcp', JSON.stringify(init));
        const list = await rpc('tools/list', {});
        check('anuncia las 5 herramientas', list.result.tools.map(t => t.name).join() === 'leer_feed,analizar,guardar_marca,leer_marca,crear_piezas');

        const res = await rpc('tools/call', {
            name: 'crear_piezas',
            arguments: {
                carpeta: 'semana-prueba',
                direccion: { papel: 'cream', acento: '#2563eb' },
                piezas: [
                    { id: 'lunes-carrusel', texto: CARRUSEL, placas: 4, leyenda: 'El mar manda en la lluvia.', fuentes: ['Ciencia Abierta'] },
                    { id: 'martes-placa', texto: 'El mar manda en la lluvia\n\nUn océano más caliente cambia el clima de todo un continente.', placas: 1, formato: 'ig_story' },
                    { id: 'miercoles-malo', texto: 'corto' }
                ]
            }
        });
        const body = JSON.parse(res.result.content[0].text);
        check('la llamada con una pieza inválida falla entera con un mensaje claro (no exporta a medias)', res.result.isError === true && /Pieza 3/.test(body.error), JSON.stringify(body).slice(0, 300));

        const res2 = await rpc('tools/call', {
            name: 'crear_piezas',
            arguments: {
                carpeta: 'semana-prueba',
                direccion: { papel: 'cream', acento: '#2563eb' },
                piezas: [
                    { id: 'lunes-carrusel', texto: CARRUSEL, placas: 4, leyenda: 'El mar manda en la lluvia.', fuentes: ['Ciencia Abierta'] },
                    { id: 'martes-placa', texto: 'El mar manda en la lluvia\n\nUn océano más caliente cambia el clima de todo un continente.', placas: 1, formato: 'ig_story' }
                ]
            }
        });
        const r = JSON.parse(res2.result.content[0].text);
        console.log(JSON.stringify(r, null, 1).slice(0, 1800));
        check('crear_piezas devuelve ok con las dos piezas', r.ok === true && r.piezas.length === 2, JSON.stringify(r).slice(0, 400));
        const [a, b] = r.piezas;
        check('el carrusel trae 4 placas, PNG y JPG de cada una', a && a.placas === 4 && a.archivos.filter(f => f.endsWith('.png')).length === 4 && a.archivos.filter(f => f.endsWith('.jpg')).length === 4, JSON.stringify(a && a.archivos));
        check('la carpeta de salida está dentro de la zona permitida', a && a.carpeta.startsWith(out), a && a.carpeta);
        if (a && a.ok) {
            const sizes = a.archivos.filter(f => f.endsWith('.png')).map(f => pngSize(path.join(a.carpeta, f)));
            check('los PNG son válidos y de 1080×1350', sizes.every(s => s.sig && s.w === 1080 && s.h === 1350), JSON.stringify(sizes));
            const jpg = fs.readFileSync(path.join(a.carpeta, a.archivos.find(f => f.endsWith('.jpg'))));
            check('los JPG son válidos', jpg[0] === 0xff && jpg[1] === 0xd8 && jpg.length > 20000, String(jpg.length));
            const proj = JSON.parse(fs.readFileSync(path.join(a.carpeta, 'proyecto.json'), 'utf8'));
            check('proyecto.json es un proyecto reabrible en modo Redes', proj.generator && proj.state && proj.state.social, Object.keys(proj.state || {}).join());
            check('fuentes.txt lista las fuentes declaradas y las detectadas', /Ciencia Abierta/.test(fs.readFileSync(path.join(a.carpeta, 'fuentes.txt'), 'utf8')));
            check('leyenda.txt guarda el texto del post', /manda en la lluvia/.test(fs.readFileSync(path.join(a.carpeta, 'leyenda.txt'), 'utf8')));
            check('informa calidad, propuesta y escuela', typeof a.calidad.puntaje === 'number' && !!a.propuesta && !!a.escuela, JSON.stringify(a.calidad));
        }
        if (b && b.ok) {
            const s = pngSize(path.join(b.carpeta, b.archivos.find(f => f.endsWith('.png'))));
            check('la placa suelta en formato historia mide 1080×1920', s.w === 1080 && s.h === 1920 && b.placas === 1, JSON.stringify(s));
        } else check('la placa suelta se creó', false, JSON.stringify(b));

        // Marca, respaldo de cada dato, imagen propia y salida solo JPG.
        if (a && a.ok) {
            const propia = path.join(a.carpeta, a.archivos.find(f => f.endsWith('.png')));
            const res3 = await rpc('tools/call', {
                name: 'crear_piezas',
                arguments: {
                    carpeta: 'semana-prueba-b', salida: 'jpg', marca: { nombre: 'Taller Sur', hashtags: ['sur'], acento: '#aa00ff' },
                    piezas: [{
                        id: 'p-datos', placas: 2, leyenda: 'Hola',
                        texto: 'El 88% usa IA\nDato central del estudio anual.\n\nEl 88% de los estudios usa IA según la encuesta anual y el 12% no.\n\nFuente: Estudio X',
                        respaldo: [{ dato: '88%', fuente: 'Estudio X', url: 'https://example.com/e', evidencia: 'Nearly nine in ten (88%) of studios use AI tools.' }],
                        imagenes: [{ ruta: propia, credito: 'Propia', licencia: 'CC0' }]
                    }]
                }
            });
            const r3 = JSON.parse(res3.result.content[0].text);
            const c = r3.piezas && r3.piezas[0];
            check('con marca, respaldo e imagen propia la pieza sale ok', r3.ok === true && c && c.ok, JSON.stringify(r3).slice(0, 400));
            if (c && c.ok) {
                check('salida «jpg» no deja PNG pero sí JPG', !c.archivos.some(f => f.endsWith('.png')) && c.archivos.filter(f => f.endsWith('.jpg')).length === 2, c.archivos.join());
                check('el registro de verificación marca el 88% como respaldado y el 12% sin respaldo', c.verificacion.respaldadas >= 1 && c.verificacion.sinRespaldo >= 1 && c.listoParaPublicar === false, JSON.stringify(c.verificacion));
                const html = fs.readFileSync(r3.hojaDeRevision, 'utf8');
                check('hay hoja de revisión con la pieza, su estado y sus imágenes', /p-datos/.test(html) && /Respaldada/.test(html) && /Sin respaldo/.test(html) && /01-hook\.jpg|01-hero\.jpg/.test(html), html.slice(0, 200));
                check('la leyenda lleva los hashtags de la marca', /#sur/.test(fs.readFileSync(path.join(c.carpeta, 'leyenda.txt'), 'utf8')));
                check('fuentes.txt incluye el crédito de la imagen propia', /Imagen: Propia — CC0/.test(fs.readFileSync(path.join(c.carpeta, 'fuentes.txt'), 'utf8')));
                check('la cabecera de las placas lleva el nombre de la marca', /TALLER SUR/i.test(fs.readFileSync(path.join(c.carpeta, 'proyecto.json'), 'utf8')));
            }
            const bad = await rpc('tools/call', { name: 'crear_piezas', arguments: { piezas: [{ texto: 'x'.repeat(50), imagenes: [path.join(out, 'no-existe.png')] }] } });
            check('una imagen inexistente falla con un mensaje claro', bad.result.isError === true && /no existe la imagen/.test(bad.result.content[0].text), bad.result.content[0].text.slice(0, 200));
        }

        const esc = await rpc('tools/call', { name: 'crear_piezas', arguments: { carpeta: '../../fuera', piezas: [{ texto: 'x'.repeat(50) }] } });
        check('una carpeta que intenta salir de la zona de salida se rechaza', esc.result.isError === true && /sin rutas|zona/.test(esc.result.content[0].text), esc.result.content[0].text);
    } catch (e) {
        check('la prueba terminó sin excepción', false, e.stack || e.message);
    } finally {
        server.kill();
        try { fs.rmSync(out, { recursive: true, force: true }); } catch (e) { /* ya no existe */ }
    }
    console.log(`RESULTADO: ${pass} ok, ${fail} fallos`);
    process.exit(fail ? 1 : 0);
})();
