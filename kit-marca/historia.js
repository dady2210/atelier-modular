'use strict';
// Historias 9:16 de KRON (1080×1920) para anunciar un post del feed. Usa los colores, el logo y los elementos del kit.
// Uso: node kit-marca/historia.js <salida-sin-extension> <titular> <imagen-principal> [imagen-antes] [etiqueta-antes] [etiqueta-despues]
// Zonas seguras de Instagram: 250 px arriba y 340 px abajo sin texto importante.
const fs = require('node:fs');
const path = require('node:path');
const { PROPUESTAS, esquemas, COL } = require('./generar.js');

const b64 = (f) => `data:image/${/\.png$/i.test(f) ? 'png' : 'jpeg'};base64,${fs.readFileSync(f).toString('base64')}`;
const logo = (esq, px) => `<svg viewBox="0 0 400 400" width="${px}" height="${px}">${PROPUESTAS.A(esquemas[esq])}</svg>`;
const el = (n) => `data:image/svg+xml;base64,${fs.readFileSync(path.join(__dirname, 'elementos', n + '.svg')).toString('base64')}`;

const BASE = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@500;800&family=JetBrains+Mono:wght@700&display=swap');
*{box-sizing:border-box;margin:0}html,body{width:1080px;height:1920px;overflow:hidden;background:${COL.negro};color:${COL.papel};font-family:Inter,Helvetica,Arial,sans-serif}
.mono{font-family:'JetBrains Mono',ui-monospace,monospace;font-weight:700;letter-spacing:.1em;text-transform:uppercase}
.abs{position:absolute}.t{font-weight:800;text-transform:uppercase;letter-spacing:-.02em;line-height:.95}
.esq{position:absolute;width:64px;height:64px;border:0 solid ${COL.papel}}
`;

// Historia 1: anuncio. Arco con la obra, titular y sello; todo el texto dentro de las zonas seguras (250 px arriba, 340 abajo).
function anuncio({ titulo, imagen }) {
    return `<meta charset="utf-8"><style>${BASE}</style><body style="position:relative">
<img class="abs" src="${el('mancha-naranja')}" style="left:-150px;top:420px;width:700px">
<img class="abs" src="${el('puntos-semitono-naranja')}" style="left:70px;top:290px;width:260px">
<div class="mono abs" style="left:90px;top:262px;font-size:28px;color:${COL.papel};background:${COL.negro};padding:6px 14px">NUEVO EN EL FEED<span style="color:${COL.naranja}">_</span></div>
<div class="abs" style="left:190px;top:350px;width:700px;height:860px;border-radius:350px 350px 0 0;background:${COL.naranja};transform:translate(24px,24px)"></div>
<div class="abs" style="left:190px;top:350px;width:700px;height:860px;border-radius:350px 350px 0 0;overflow:hidden;background:${COL.papel};border:8px solid ${COL.negro}">
  <div style="width:100%;height:100%;background:url(${b64(imagen)}) 50% 50%/111% auto no-repeat"></div></div>
<div class="abs" style="right:90px;top:1090px;width:180px;height:180px;border-radius:50%;background:${COL.dorado};display:grid;place-items:center">${logo('negro', 160)}</div>
<div class="abs t" style="left:90px;top:1270px;width:900px;font-size:88px">${titulo}</div>
<div class="mono abs" style="left:90px;top:1500px;font-size:28px;color:${COL.naranja}">Ya está en el feed ↗</div>
</body>`;
}
// Historia 2: antes y después.
function antesDespues({ imagen, antes, etAntes, etDespues }) {
    const tarjeta = (src, et, top, borde, fondo) => `<div class="mono abs" style="left:210px;top:${top - 50}px;font-size:28px;background:${COL.negro};padding:4px 14px;color:${COL.papel}">${et}</div>
<div class="abs" style="left:210px;top:${top}px;width:660px;height:480px;background:${fondo};border:8px solid ${borde};border-radius:8px;overflow:hidden"><div style="width:100%;height:100%;background:url(${src}) 50% 50%/100% auto no-repeat"></div></div>`;
    return `<meta charset="utf-8"><style>${BASE}</style><body style="position:relative">
<img class="abs" src="${el('mancha-naranja')}" style="right:-230px;top:760px;width:700px">
<img class="abs" src="${el('asterisco-naranja')}" style="left:830px;top:262px;width:130px">
${tarjeta(b64(antes), etAntes, 340, COL.papel, '#c9c8c4')}
<img class="abs" src="${el('flecha-papel')}" style="left:470px;top:858px;width:130px;transform:rotate(90deg)">
${tarjeta(b64(imagen), etDespues, 990, COL.naranja, COL.papel)}
<div class="abs t" style="left:90px;top:1490px;width:900px;font-size:72px">Del lápiz a la tinta</div>
<div class="mono abs" style="left:90px;top:1555px;font-size:26px;color:${COL.naranja}">Proceso completo en el feed</div>
</body>`;
}

// Fondo para el sticker nativo «Ver publicación» (se añade desde la app: avión de papel → Añadir a tu historia).
// El sticker mide ~704×880 y se coloca en la zona libre (x 188–892, y 420–1300); las esquinas de corchete marcan dónde va.
const ZONA = { x: 188, y: 420, w: 704, h: 880 };
function fondoSticker({ titulo, variante = 'negro', maqueta }) {
    const bg = variante === 'naranja' ? COL.naranja : COL.negro;
    const tinta = variante === 'naranja' ? COL.negro : COL.papel;
    const acento = variante === 'naranja' ? COL.negro : COL.naranja;
    const m = 28, l = 70, x0 = ZONA.x - m, y0 = ZONA.y - m, x1 = ZONA.x + ZONA.w + m, y1 = ZONA.y + ZONA.h + m;
    const esquinas = `<svg class="abs" style="left:0;top:0" width="1080" height="1920"><g fill="none" stroke="${variante === 'naranja' ? COL.negro : COL.naranja}" stroke-width="12" stroke-linecap="square"><path d="M${x0} ${y0 + l}V${y0}H${x0 + l}M${x1 - l} ${y0}H${x1}V${y0 + l}M${x1} ${y1 - l}V${y1}H${x1 - l}M${x0 + l} ${y1}H${x0}V${y1 - l}"/></g></svg>`;
    const sticker = maqueta ? `<div class="abs" style="left:${ZONA.x}px;top:${ZONA.y}px;width:${ZONA.w}px;height:${ZONA.h}px;border-radius:36px;overflow:hidden;box-shadow:0 18px 50px rgba(0,0,0,.45);background:url(${b64(maqueta)}) 50% 50%/cover"></div>` : '';
    return `<meta charset="utf-8"><style>${BASE}html,body{background:${bg};color:${tinta}}</style><body style="position:relative">
<img class="abs" src="${el(variante === 'naranja' ? 'mancha-negro' : 'mancha-naranja')}" style="left:-210px;top:520px;width:720px">
<div class="abs" style="left:862px;top:258px;width:128px;height:128px">${logo(variante === 'naranja' ? 'negro' : 'papel', 128)}</div>
<div class="mono abs" style="left:90px;top:262px;font-size:28px;color:${tinta}">NUEVO EN EL FEED<span style="color:${acento}">_</span></div>
${esquinas}${sticker}
<div class="abs t" style="left:90px;top:1370px;width:900px;font-size:76px;color:${tinta}">${titulo}</div>
<div class="mono abs" style="left:90px;top:1548px;font-size:26px;color:${acento}">Tocá el post y miralo completo</div>
</body>`;
}

module.exports = { anuncio, antesDespues, fondoSticker, ZONA };

if (require.main === module) {
    const cdp = require('../tests/e2e/cdp.js');
    const [salida, titulo, imagen, antes, etAntes, etDespues] = process.argv.slice(2);
    if (salida === '--fondo') {
        const [, out, tit, maqueta] = process.argv.slice(2);
        const pag = { 'fondo-negro': fondoSticker({ titulo: tit, variante: 'negro' }), 'fondo-naranja': fondoSticker({ titulo: tit, variante: 'naranja' }), 'vista-previa': fondoSticker({ titulo: tit, variante: 'negro', maqueta }) };
        (async () => { for (const [n, html] of Object.entries(pag)) { const fh = out + '-' + n + '.html'; fs.writeFileSync(fh, html); const b = await cdp.launch({ width: 1096, height: 2060 }); await b.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false }); await b.send('Page.navigate', { url: 'file:///' + path.resolve(fh).split(path.sep).join('/') }); await b.sleep(2500); await b.evaluate('document.fonts.ready.then(() => 1)'); const r = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 93 }); fs.writeFileSync(out + '-' + n + '.jpg', Buffer.from(r.data, 'base64')); b.close(); fs.unlinkSync(fh); console.log('historia', n); } })();
        return;
    }
    const paginas = { '1-anuncio': anuncio({ titulo, imagen }) };
    if (antes) paginas['2-antes-despues'] = antesDespues({ imagen, antes, etAntes: etAntes || 'ANTES', etDespues: etDespues || 'DESPUÉS' });
    (async () => {
        for (const [n, html] of Object.entries(paginas)) {
            const f = salida + '-' + n + '.html';
            fs.writeFileSync(f, html);
            const b = await cdp.launch({ width: 1096, height: 2060 }); await b.send('Emulation.setDeviceMetricsOverride', { width: 1080, height: 1920, deviceScaleFactor: 1, mobile: false });
            await b.send('Page.navigate', { url: 'file:///' + path.resolve(f).replace(/\\/g, '/') });
            await b.sleep(2500); await b.evaluate('document.fonts.ready.then(() => 1)');
            const r = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 93 });
            fs.writeFileSync(salida + '-' + n + '.jpg', Buffer.from(r.data, 'base64'));
            b.close(); fs.unlinkSync(f);
            console.log('historia', n);
        }
    })();
}
