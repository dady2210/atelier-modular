'use strict';
// Reel «Modo construcción»: la landing de Atelier se arma sola, con cursores de colores que van revelando cada capa (reel-mode.js).
//   node kit-marca/reel-construccion.js [salida.mp4] [--dur 11] [--hasta "#funciones .fun"]
// 1) abre index.html?reel=true&grab=1 en Chrome (600×534 css a 1,8×, tema oscuro) y saca un JPG por cada 1/30 s;
// 2) arma el guion (intro, construcción, cierre) y lo renderiza con reel.js, que le suma la música y un clic por cada capa.
const fs = require('node:fs');
const path = require('node:path');
const RAIZ = path.resolve(__dirname, '..');

async function capturar(carpeta, { dur, hasta, fps, app }) {
    const cdp = require('../tests/e2e/cdp.js');
    const b = await cdp.launch({ width: 900, height: 900 });
    try {
        await b.send('Emulation.setDeviceMetricsOverride', app ? { width: 1200, height: 1067, deviceScaleFactor: 0.9, mobile: false } : { width: 600, height: 534, deviceScaleFactor: 1.8, mobile: false });
        await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
        const url = require('node:url').pathToFileURL(path.join(RAIZ, app ? 'Grilla.html' : 'index.html')).href + '?reel=true&grab=1&dur=' + dur + (app ? '&esperar=' + encodeURIComponent('#editorial-grid .module-cell') : (hasta ? '&hasta=' + encodeURIComponent(hasta) : ''));
        await b.send('Page.navigate', { url });
        for (let i = 0; ; i++) {
            await b.sleep(500);
            try { if (await b.evaluate('!!(window.ReelMode && ReelMode.listo)')) break; } catch (e) { /* cargando */ }
            if (i > 120) throw new Error('reel-mode.js no arrancó (¿falta el <script> en index.html?)');
        }
        const info = await b.evaluate('({ dur: ReelMode.dur, capas: ReelMode.capas, agentes: ReelMode.agentes, llegadas: ReelMode.llegadas })');
        const total = info.dur + 0.9, n = Math.ceil(total * fps);   // se deja un respiro con todo armado
        fs.rmSync(carpeta, { recursive: true, force: true }); fs.mkdirSync(carpeta, { recursive: true });
        for (let i = 0; i < n; i++) {
            await b.evaluate('(async()=>{ReelMode.seek(' + (i / fps) + '); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));})()');
            const r = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 92 });
            fs.writeFileSync(path.join(carpeta, String(i).padStart(5, '0') + '.jpg'), Buffer.from(r.data, 'base64'));
        }
        const errores = b.errors();
        return { info, n, errores };
    } finally { b.close(); }
}

/** Modo --pieza: la hoja del editor sola, a pantalla completa. En cada ronda se aprieta «Aleatorio» (nuevo layout) y los cursores
 *  agarran los módulos, que aparecen fuera de lugar, y los arrastran a su sitio. */
async function capturarPieza(carpeta, { rondas, dur, fps }) {
    const cdp = require('../tests/e2e/cdp.js');
    const b = await cdp.launch({ width: 1300, height: 1400 });
    try {
        await b.send('Emulation.setDeviceMetricsOverride', { width: 1200, height: 1300, deviceScaleFactor: 1, mobile: false });
        await b.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] });
        const q = 'reel=true&grab=1&hud=0&arrastre=1&agentes=8&solo=' + encodeURIComponent('#a4-sheet') + '&capas=' + encodeURIComponent('#a4-sheet .module-cell') + '&esperar=' + encodeURIComponent('#editorial-grid .module-cell');
        await b.send('Page.navigate', { url: require('node:url').pathToFileURL(path.join(RAIZ, 'Grilla.html')).href + '?' + q });
        for (let i = 0; ; i++) {
            await b.sleep(500);
            try { if (await b.evaluate('!!(window.ReelMode && ReelMode.listo)')) break; } catch (e) { /* cargando */ }
            if (i > 160) throw new Error('reel-mode.js no arrancó en Grilla.html');
        }
        const hoja = await b.evaluate('(()=>{const s=document.getElementById("a4-sheet").getBoundingClientRect(); return {x:s.left,y:s.top,width:s.width,height:s.height}})()');
        const esc = 1150 / hoja.height;
        fs.rmSync(carpeta, { recursive: true, force: true }); fs.mkdirSync(carpeta, { recursive: true });
        let n = 0; const llegadas = [];
        for (let r = 0; r < rondas; r++) {
            await b.evaluate('randomizeEditorialLayout()'); await b.sleep(1600);   // deja terminar la animación propia de la app
            const info = await b.evaluate('ReelMode.rearmar(' + dur + ')');
            const base = n / fps, cuadros = Math.ceil((info.dur + 0.9) * fps);
            info.llegadas.forEach(t => llegadas.push(base + t));
            for (let i = 0; i < cuadros; i++, n++) {
                await b.evaluate('(async()=>{ReelMode.seek(' + (i / fps) + '); await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));})()');
                const c = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, clip: Object.assign({}, hoja, { scale: esc }) });
                fs.writeFileSync(path.join(carpeta, String(n).padStart(5, '0') + '.jpg'), Buffer.from(c.data, 'base64'));
            }
        }
        return { n, llegadas, ancho: Math.round(hoja.width * esc), alto: Math.round(hoja.height * esc), errores: b.errors() };
    } finally { b.close(); }
}

/** Un clic por capa, pero nunca más de uno cada 0,2 s y no más de 24 en total (si no, suena a ametralladora). */
function clics(llegadas) {
    const out = []; let ult = -1;
    llegadas.forEach(t => { if (t - ult >= 0.2 && out.length < 24) { out.push(Math.round(t * 100) / 100); ult = t; } });
    return out;
}

async function main() {
    const a = process.argv.slice(2), val = (f, def) => { const i = a.indexOf(f); return i >= 0 ? a[i + 1] : def; };
    const pieza = a.includes('--pieza');   // --pieza: la hoja sola, con layouts aleatorios armados por los cursores
    const app = a.includes('--app');   // --app: el editor real (Grilla.html) se arma solo y después se muestra cómo se usa
    const salida = path.resolve(a[0] && !a[0].startsWith('--') ? a[0] : path.join(RAIZ, 'salida-atelier', 'reels', pieza ? (val('--voz', 'marco') === 'atelier' ? 'atelier-pieza-atelier-voice.mp4' : 'atelier-pieza.mp4') : app ? 'atelier-uso.mp4' : 'atelier-construccion.mp4'));
    const dur = Number(val('--dur', app ? 7 : 11)), hasta = val('--hasta', '#funciones .fun'), fps = 30, RETRASO = 0.35;
    const carpeta = path.join(path.dirname(salida), '.construccion-frames');
    fs.mkdirSync(path.dirname(salida), { recursive: true });
    if (pieza) return mainPieza(salida, carpeta, { voz: val('--voz', 'marco'), rondas: Number(val('--rondas', 4)), dur: Number(val('--dur', 3.4)), fps, RETRASO });
    const { info, n, errores } = await capturar(carpeta, { dur, hasta, fps, app });
    if (errores.length) console.error('Avisos de la página:', errores.slice(0, 5));
    console.log(`Capturados ${n} cuadros · ${info.capas} capas · ${info.agentes} agentes`);
    const uso = app ? JSON.parse(fs.readFileSync(path.join(__dirname, 'reels', 'atelier-carruseles.json'), 'utf8')).escenas.filter(e => e.tipo === 'interfaz' || e.tipo === 'tira') : [];
    const guion = {
        titulo: 'Atelier Modular · modo construcción',
        escenas: app ? [
            { tipo: 'palabras', dur: 2.8, etiqueta: 'ATELIER MODULAR', px: 116, y: 640, palabras: 'ASÍ SE\n*USA* LA\nHERRAMIENTA.' },
            { tipo: 'construccion', dur: RETRASO + n / fps + 0.25, titulo: 'EL EDITOR, CAPA POR CAPA', frames: { dir: path.relative(RAIZ, carpeta), n, fps, retraso: RETRASO }, clics: clics(info.llegadas).map(t => t + RETRASO) },
            ...uso,
            { tipo: 'cierre', dur: 3.6, titulo: 'PROBALO.\nLINK EN\nLA BIO.', cuenta: '@KRONSTUDIO.AR', cta: 'SIN REGISTRO · ABRÍS Y PROBÁS' }
        ] : [
            { tipo: 'palabras', dur: 2.8, etiqueta: 'MODO CONSTRUCCIÓN', px: 116, y: 640, palabras: 'ASÍ SE ARMA\n*UNA PÁGINA*\nDE ATELIER.' },
            { tipo: 'construccion', dur: RETRASO + n / fps + 0.25, titulo: '12 CURSORES · 1 PÁGINA', frames: { dir: path.relative(RAIZ, carpeta), n, fps, retraso: RETRASO }, clics: clics(info.llegadas).map(t => t + RETRASO) },
            { tipo: 'cierre', dur: 3.6, titulo: 'PROBALO.\nLINK EN\nLA BIO.', cuenta: '@KRONSTUDIO.AR', cta: 'SIN REGISTRO · ABRÍS Y PROBÁS' }
        ]
    };
    const { crear } = require('./reel.js');
    const r = await crear(guion, salida, {});
    fs.writeFileSync(salida.replace(/[.]mp4$/, '') + '-leyenda.txt',
        'Así se arma una página de Atelier. Los cursores son un efecto: una animación para mostrar cómo va tomando forma, capa por capa.\n' +
        'Atelier convierte un texto en carrusel, revista o fanzine, y no pide registro. El link está en mi bio.\n\n' +
        'KRON · Letras a mano. Herramientas con IA.\n#diseñográfico #diseñoeditorial #kronstudio #lettering\n');
    fs.rmSync(carpeta, { recursive: true, force: true });
    console.log(JSON.stringify({ salida: r.salida, bytes: r.bytes, modo: r.modo, duracion: r.duracionGuion }, null, 1));
}
// Frases de cada toma de voz ([ini, fin] en segundos, detectadas con voz.js): MARCO (biblioteca) y «Atelier Voice» (voz propia, diseñada).
const frasesDe = (l) => l.map(([ini, fin]) => ({ ini, fin }));
const VOCES = {
    marco: { archivo: 'kit-marca/sonido/voz-pieza-marco.mp3', frases: frasesDe([[0.04, 1.94], [2.36, 5.5], [5.94, 8.14], [8.7, 9.9], [10.36, 12.24], [12.58, 14.66]]) },
    atelier: { archivo: 'kit-marca/sonido/voz-pieza-av.mp3', frases: frasesDe([[0.02, 2.14], [2.52, 5.78], [6.16, 8.36], [8.8, 10.06], [10.44, 12.5], [12.86, 15.24]]) }
};
async function mainPieza(salida, carpeta, { voz, rondas, dur, fps, RETRASO }) {
    const r = await capturarPieza(carpeta, { rondas, dur, fps });
    if (r.errores.length) console.error('Avisos de la página:', r.errores.slice(0, 5));
    console.log(`Capturados ${r.n} cuadros · ${rondas} layouts · hoja ${r.ancho}×${r.alto}`);
    const ventana = { x: Math.round((1080 - r.ancho) / 2), y: 260, w: r.ancho, h: r.alto };
    const guion = {
        titulo: 'Atelier Modular · aleatorio',
        // Voz de MARCO (ElevenLabs v4, con indicaciones de tono en el texto). Sin cambiar la velocidad (cambiarla también cambia el timbre y suena a robot).
        narracion: Object.assign({ rate: 1, grave: 2, margen: 0.3 }, VOCES[voz] || VOCES.marco),
        escenas: [
            { tipo: 'palabras', dur: 2.6, etiqueta: 'ATELIER MODULAR', px: 116, y: 640, palabras: 'UNA HOJA.\n*MUCHAS*\nFORMAS.', locucion: 'Una hoja. Muchas formas.' },
            { tipo: 'construccion', dur: RETRASO + r.n / fps + 0.25, ventana, frames: { dir: path.relative(RAIZ, carpeta), n: r.n, fps, retraso: RETRASO }, clics: clics(r.llegadas).map(t => t + RETRASO), subtitulos: false, toques: true,
              // La voz sigue a las rondas: cada layout dura n/rondas cuadros y arranca RETRASO después del inicio de la escena.
              locuciones: ['Le das a aleatorio, y cada módulo busca su lugar.', 'Otra composición. Otra jerarquía.', 'Otro orden de lectura.', 'Y así, hasta que uno te convence.']
                  .map((texto, k) => ({ texto, t: Math.round((RETRASO + k * (r.n / rondas) / fps + (k === 0 ? 0.25 : 0.3)) * 100) / 100 })) },
            { tipo: 'cierre', dur: 3.6, locucion: 'Probá Atelier. El link está en mi bio.', titulo: 'DALE A\n*ALEATORIO.*\nLINK EN LA BIO.', cuenta: '@KRONSTUDIO.AR', cta: 'SIN REGISTRO · ABRÍS Y PROBÁS' }
        ]
    };
    const { crear } = require('./reel.js');
    const out = await crear(guion, salida, {});
    fs.writeFileSync(salida.replace(/[.]mp4$/, '') + '-leyenda.txt',
        '¿Cuántas formas hay de armar una misma hoja? Dale a «Aleatorio» y fijate. Cada módulo busca su lugar y vos elegís la composición que te convence. Los cursores son un efecto de animación; el layout lo genera la herramienta.\n' +
        'Probala sin registro: el link está en mi bio.\n\nKRON · Letras a mano. Herramientas con IA.\n#diseñográfico #diseñoeditorial #kronstudio #lettering\n');
    fs.rmSync(carpeta, { recursive: true, force: true });
    console.log(JSON.stringify({ salida: out.salida, bytes: out.bytes, modo: out.modo, duracion: out.duracionGuion }, null, 1));
}
main().catch(e => { console.error('Error:', e.message); process.exit(1); });
