// Construye el banco de imágenes de las temáticas a partir de tools/image-bank.src.json.
//
//   node tools/build-image-bank.js
//
// Requisitos: Chrome (para recomprimir con canvas; ver tests/e2e/cdp.js) y conexión a Wikimedia Commons.
// Entrada:  tools/image-bank.src.json  (lista curada: archivo de Commons, título, etiquetas, licencia, autoría)
// Salida:   js/data/image-bank.js          metadatos (ligero, se carga siempre)
//           js/data/images/<temática>.js   imágenes incrustadas (data URI), se cargan bajo demanda
//
// Solo se admiten licencias que no exigen atribución (dominio público y CC0). Los datos de licencia vienen de los
// metadatos de Commons: cada entrada guarda el enlace a la página de origen para poder verificarlos.
const fs = require('node:fs');
const path = require('node:path');
const { launch } = require('../tests/e2e/cdp.js');

const ROOT = path.join(__dirname, '..');
const SRC = JSON.parse(fs.readFileSync(path.join(__dirname, 'image-bank.src.json'), 'utf8'));
const MAX_SIDE = 1000;
const JPEG_QUALITY = 0.72;
const ALLOWED = /^(cc0|cc-zero|public domain|pd|pdm)/i;

async function thumbUrls(entries) {
    const urls = new Map();
    for (let i = 0; i < entries.length; i += 25) {
        const batch = entries.slice(i, i + 25);
        const params = new URLSearchParams({
            action: 'query', titles: batch.map(e => 'File:' + e.file).join('|'), prop: 'imageinfo',
            iiprop: 'url|size|mime', iiurlwidth: '1100', format: 'json', origin: '*'
        });
        const res = await fetch('https://commons.wikimedia.org/w/api.php?' + params, { headers: { 'User-Agent': 'AtelierModularBank/1.0 (local build)' } });
        const json = await res.json();
        for (const page of Object.values((json.query && json.query.pages) || {})) {
            const info = page.imageinfo && page.imageinfo[0];
            if (info) urls.set(page.title.replace(/^File:/, '').replace(/_/g, ' '), { url: info.thumburl, w: info.thumbwidth, h: info.thumbheight });
        }
    }
    return urls;
}

(async () => {
    for (const e of SRC) {
        if (!ALLOWED.test(e.license)) throw new Error(`${e.id}: licencia no admitida (${e.license})`);
        if (!/^[a-z0-9-]+$/.test(e.id)) throw new Error(`${e.id}: id inválido`);
    }
    const urls = await thumbUrls(SRC);
    const missing = SRC.filter(e => !urls.has(e.file.replace(/_/g, ' ')));
    if (missing.length) throw new Error('Sin miniatura en Commons: ' + missing.map(m => m.file).join(', '));

    const browser = await launch({ width: 1200, height: 800 });
    const data = {};
    try {
        await browser.send('Page.navigate', { url: 'about:blank' });
        for (const e of SRC) {
            const t = urls.get(e.file.replace(/_/g, ' '));
            let result = null;
            for (let attempt = 0; attempt < 4 && !result; attempt++) {
                try {
                    result = await browser.evaluate(`(async () => {
                        const res = await fetch(${JSON.stringify(t.url)});
                        if (!res.ok) throw new Error('HTTP ' + res.status);
                        const bmp = await createImageBitmap(await res.blob());
                        const k = Math.min(1, ${MAX_SIDE} / Math.max(bmp.width, bmp.height));
                        const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
                        const c = document.createElement('canvas'); c.width = w; c.height = h;
                        const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, h);
                        ctx.imageSmoothingQuality = 'high'; ctx.drawImage(bmp, 0, 0, w, h);
                        return JSON.stringify({ w, h, url: c.toDataURL('image/jpeg', ${JPEG_QUALITY}) });
                    })()`).then(JSON.parse);
                } catch (err) {
                    await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
                }
            }
            if (!result) throw new Error('No se pudo procesar ' + e.id);
            data[e.id] = result;
            console.log(e.id.padEnd(28), result.w + '×' + result.h, Math.round(result.url.length / 1024) + ' KB');
            await new Promise(r => setTimeout(r, 400)); // cortesía con Wikimedia
        }
    } finally {
        browser.close();
    }

    // ---- metadatos ----
    const meta = SRC.map(e => ({
        id: e.id, theme: e.theme, title: e.title, tags: e.tags, w: data[e.id].w, h: data[e.id].h,
        license: /^cc0|cc-zero/i.test(e.license) ? 'CC0' : 'Dominio público', author: e.author, source: e.source
    }));
    fs.writeFileSync(path.join(ROOT, 'js/data/image-bank.js'),
`// GENERADO por tools/build-image-bank.js: no editar a mano (edita tools/image-bank.src.json y vuelve a generar).
// Banco de imágenes por temática. Todas son de dominio público o CC0 (sin obligación de atribución); la
// licencia y el enlace de origen (Wikimedia Commons) de cada una están en sus metadatos.
// Los píxeles viven en js/data/images/<temática>.js y se cargan bajo demanda.

const IMAGE_BANK = ${JSON.stringify(meta, null, 1)};

const IMAGE_DATA = {};
function registerImageData(map) {
    Object.assign(IMAGE_DATA, map);
}
`);

    // ---- imágenes por temática ----
    fs.mkdirSync(path.join(ROOT, 'js/data/images'), { recursive: true });
    for (const theme of [...new Set(SRC.map(e => e.theme))]) {
        const map = {};
        SRC.filter(e => e.theme === theme).forEach(e => { map[e.id] = data[e.id].url; });
        fs.writeFileSync(path.join(ROOT, 'js/data/images', theme + '.js'),
            `// GENERADO por tools/build-image-bank.js. Imágenes de la temática "${theme}" (JPEG incrustado).\nregisterImageData(${JSON.stringify(map)});\n`);
        console.log('→ js/data/images/' + theme + '.js', Math.round(fs.statSync(path.join(ROOT, 'js/data/images', theme + '.js')).size / 1024) + ' KB');
    }
    console.log('→ js/data/image-bank.js', meta.length, 'imágenes');
})().catch(err => { console.error(err); process.exit(1); });
