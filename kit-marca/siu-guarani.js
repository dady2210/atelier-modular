'use strict';
// Piezas de KRON para «SIU Guaraní Móvil · UNSJ» (app independiente de Andrés): carrusel 4:5, post, historias 9:16 y portada de reel.
// La app es de celular: toda captura va en vertical a su proporción real (390×844), nunca achatada ni en horizontal.
// Las capturas salen de salida-atelier/faud/capturas/ (modo demo, datos ficticios). Uso: node kit-marca/siu-guarani.js
const fs = require('node:fs');
const path = require('node:path');
const { PROPUESTAS, esquemas, COL } = require('./generar.js');
const { svgDePagina, pdfDePagina, pdfCombinado } = require('./vectorial.js');

const RAIZ = path.join(__dirname, '..'), CAP = path.join(RAIZ, 'salida-atelier', 'faud', 'capturas'), SAL = path.join(RAIZ, 'salida-atelier', 'faud');
const b64 = (f) => `data:image/jpeg;base64,${fs.readFileSync(path.join(CAP, f)).toString('base64')}`;
const el = (n) => `data:image/svg+xml;base64,${fs.readFileSync(path.join(__dirname, 'elementos', n + '.svg')).toString('base64')}`;
const logo = (esq, px) => `<svg viewBox="0 0 400 400" width="${px}" height="${px}">${PROPUESTAS.A(esquemas[esq])}</svg>`;
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const RATIO = 390 / 844;

// Color oficial de cada facultad de la app (docs de la app: paleta por unidad académica) y su texto de contraste.
const FAC = {
    faud: { c: '#dbb846', k: '#181306', n: 'FAUD', d: 'Arq. y Diseño' }, fcefn: { c: '#e08e2d', k: '#1b1105', n: 'FCEFN', d: 'Exactas' },
    fi: { c: '#416f40', k: '#ffffff', n: 'FI', d: 'Ingeniería' }, ffha: { c: '#8e2b8a', k: '#ffffff', n: 'FFHA', d: 'Filo y Artes' },
    facso: { c: '#1e5da0', k: '#ffffff', n: 'FACSO', d: 'Sociales' }, eucs: { c: '#8c2230', k: '#ffffff', n: 'EUCS', d: 'Salud' }
};

const BASE = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@500;800&family=JetBrains+Mono:wght@700&display=swap');
*{box-sizing:border-box;margin:0}html,body{overflow:hidden;background:${COL.negro};color:${COL.papel};font-family:Inter,Helvetica,Arial,sans-serif}
.mono{font-family:'JetBrains Mono',ui-monospace,monospace;font-weight:700;letter-spacing:.1em;text-transform:uppercase}
.abs{position:absolute}.t{display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:-.02em;line-height:.95;white-space:nowrap}
.sub{font-weight:500;line-height:1.25}
.ph{position:absolute;box-sizing:content-box;border:9px solid #0a0a0c;outline:3px solid ${COL.papel};overflow:hidden;background:#000}
.ph img{display:block;width:100%;height:100%}
.chip{position:absolute;font:800 24px 'JetBrains Mono',monospace;letter-spacing:.1em;text-transform:uppercase;padding:8px 18px;border-radius:999px;white-space:nowrap}`;
const AJUSTE = `<script>document.fonts.ready.then(()=>{document.querySelectorAll('[data-fit]').forEach(e=>{const max=+e.dataset.fit;let s=parseFloat(getComputedStyle(e).fontSize);while(e.scrollWidth>max&&s>26){s-=2;e.style.fontSize=s+'px';}});document.body.dataset.listo=1;});</script>`;
const lineas = (ls, px, max, color) => `<div class="t" data-fit="${max}" style="font-size:${px}px;${color ? 'color:' + color : ''}">${ls.map(esc).join('<br>')}</div>`;

/** Teléfono con captura a proporción real: alto h, esquina superior izquierda (x, y), sombra dura del color de la facultad. */
function movil(img, h, x, y, { color = COL.naranja, rot = 0, sombra } = {}) {
    const w = Math.round(h * RATIO), r = Math.round(h * 0.065), s = sombra === undefined ? Math.round(h * 0.03) : sombra;
    return `<div class="ph" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${r}px;box-shadow:${s}px ${s}px 0 ${color};transform:rotate(${rot}deg)"><img src="${b64(img)}" alt=""></div>`;
}
const anchoMovil = (h) => Math.round(h * RATIO) + 18;

// ---- Carrusel y post (1080×1350) --------------------------------------------------------------------------------------
const MARCO = (n, total) => `
<div class="mono abs" style="left:48px;top:16px;font-size:20px;color:${COL.papel};opacity:.75">KRON</div>
<div class="abs" style="left:130px;right:150px;top:25px;height:6px;background:#2c2c31"><div style="width:${Math.round(n / total * 100)}%;height:100%;background:${COL.naranja}"></div></div>
<div class="mono abs" style="right:48px;top:16px;font-size:20px">${('0' + n).slice(-2)} / ${('0' + total).slice(-2)}</div>
<div class="mono abs" style="left:48px;bottom:14px;font-size:20px;opacity:.75">@KRONSTUDIO.AR</div>
<div class="mono abs" style="right:48px;bottom:14px;font-size:20px;color:${COL.naranja}">${n < total ? 'DESLIZÁ →' : 'GUARDALO · SEGUÍ'}</div>`;
const SELLO = (fondo, top, left, px = 150) => `<div class="abs" style="left:${left}px;top:${top}px;width:${px}px;height:${px}px;border-radius:50%;background:${fondo};display:grid;place-items:center">${logo('negro', Math.round(px * 0.88))}</div>`;
const PAG = (cuerpo, w = 1080, h = 1350) => `<meta charset="utf-8"><style>${BASE}html,body{width:${w}px;height:${h}px}</style><body style="position:relative">${cuerpo}${AJUSTE}</body>`;

// Placa con un teléfono: el texto va de un lado y el teléfono del otro (lado = 'izq' pone el texto a la izquierda).
function placaUna({ n, total, lado = 'izq', img, color, l, sub, chip, chipColor, contraste }) {
    const H = 1060, aM = anchoMovil(H), sh = Math.round(H * 0.03), izqLado = lado === 'izq';
    const fuera = izqLado ? 1050 - sh - aM : 40, px = fuera + 9, tx = izqLado ? 48 : fuera + aM + sh + 36, ancho = izqLado ? fuera - 30 - 48 : 1080 - 48 - tx;
    return PAG(MARCO(n, total) + `
<img class="abs" src="${el('puntos-semitono-naranja')}" style="${lado === 'izq' ? 'left:30px' : 'right:30px'};top:1020px;width:230px;opacity:.9">
${movil(img, H, px, 112, { color })}
<div class="abs" style="left:${tx}px;top:140px;width:${ancho}px">
  ${chip ? `<div class="mono" style="display:inline-block;font-size:22px;background:${chipColor || color};color:${contraste || COL.negro};padding:7px 14px;margin-bottom:26px">${esc(chip)}</div>` : ''}
  ${lineas(l, 98, ancho)}
  <div class="sub" style="font-size:34px;margin-top:26px">${esc(sub)}</div>
</div>
${SELLO(COL.dorado, 1090, lado === 'izq' ? 70 : 1080 - 70 - 140, 140)}`);
}

// Seis facultades, seis paletas: cuadrícula de 3×2 teléfonos (post) o tres teléfonos inclinados (placa del carrusel).
const ORDEN6 = ['faud', 'fcefn', 'fi', 'ffha', 'facso', 'eucs'];
const chips6 = (top) => `<div class="abs" style="left:0;right:0;top:${top}px;display:flex;justify-content:center;gap:14px;flex-wrap:wrap;padding:0 40px">${ORDEN6.map(k => `<span class="mono" style="font-size:22px;background:${FAC[k].c};color:${FAC[k].k};padding:7px 14px">${FAC[k].n}</span>`).join('')}</div>`;
function placaTres({ n, total }) {
    const H = 660, w = anchoMovil(H), sep = 30, x0 = (1080 - (3 * w + 2 * sep)) / 2;
    return PAG(MARCO(n, total) + `
<div class="abs" style="left:48px;top:74px;width:984px">${lineas(['SEIS FACULTADES.', 'SEIS PALETAS.'], 104, 984)}</div>
${['fcefn', 'ffha', 'fi'].map((k, i) => movil('inicio-' + k + '.jpg', H - (i === 1 ? 0 : 36), x0 + i * (w + sep), 360 + (i === 1 ? 0 : 36), { color: FAC[k].c, rot: i === 1 ? 0 : (i ? 3 : -3), sombra: 14 })).join('')}
${chips6(1150)}
<div class="mono abs" style="left:0;right:0;top:1222px;text-align:center;font-size:19px;color:${COL.papel};opacity:.8">LA APP TOMA EL COLOR OFICIAL DE TU FACULTAD</div>`);
}
function postSeis() {
    const H = 440, w = anchoMovil(H), sx = 34, sy = 36, x0 = (1080 - (3 * w + 2 * sx)) / 2;
    return PAG(`
<div class="mono abs" style="left:48px;top:30px;font-size:20px;opacity:.75">KRON · SIU GUARANÍ MÓVIL · UNSJ</div>
<div class="abs" style="left:48px;top:80px;width:984px">${lineas(['SEIS FACULTADES.', 'SEIS PALETAS.'], 100, 984)}</div>
${ORDEN6.map((k, i) => movil('inicio-' + k + '.jpg', H, x0 + (i % 3) * (w + sx), 290 + Math.floor(i / 3) * (H + sy + 22), { color: FAC[k].c, sombra: 12 })).join('')}
${ORDEN6.map((k, i) => `<span class="mono abs" style="left:${x0 + (i % 3) * (w + sx)}px;top:${290 + Math.floor(i / 3) * (H + sy + 22) + H + 26}px;font-size:19px;color:${FAC[k].c}">${FAC[k].n}</span>`).join('')}
<div class="mono abs" style="left:48px;bottom:14px;font-size:20px;opacity:.75">@KRONSTUDIO.AR</div>
<div class="mono abs" style="right:48px;bottom:14px;font-size:20px;color:${COL.naranja}">PROYECTO INDEPENDIENTE · NO OFICIAL</div>`);
}

const T = 7;
const PLACAS = [
    ({ n }) => placaUna({ n, total: T, lado: 'izq', img: 'inicio-faud.jpg', color: FAC.faud.c, l: ['TU', 'CARRERA', 'EN EL', 'CELULAR.'], sub: 'Rediseñé SIU Guaraní para usarlo bien desde el celular.', chip: 'SIU GUARANÍ MÓVIL', chipColor: COL.naranja }),
    ({ n }) => placaTres({ n, total: T }),
    ({ n }) => placaUna({ n, total: T, lado: 'der', img: 'mapa-foco-faud-top.jpg', color: FAC.faud.c, l: ['EL PLAN,', 'COMO', 'MAPA.'], sub: 'Las correlatividades se ven como flechas: cumplidas, faltantes y las que habilita cada materia.', chip: 'MAPA VISUAL', chipColor: FAC.faud.c, contraste: FAC.faud.k }),
    ({ n }) => placaUna({ n, total: T, lado: 'izq', img: 'mapa-foco-faud.jpg', color: FAC.faud.c, l: ['¿QUÉ TE', 'FALTA PARA', 'CURSARLA?'], sub: 'Tocás una materia y el panel te muestra qué necesitás para cursar y para rendir.', chip: 'CORRELATIVIDADES', chipColor: FAC.faud.c, contraste: FAC.faud.k }),
    ({ n }) => placaUna({ n, total: T, lado: 'der', img: 'plan-simular.jpg', color: FAC.faud.c, l: ['SIMULÁ UN', 'FINAL', 'APROBADO.'], sub: 'Mirá qué materias se destraban antes de anotarte a rendir.', chip: 'SIMULADOR', chipColor: FAC.faud.c, contraste: FAC.faud.k }),
    ({ n }) => placaUna({ n, total: T, lado: 'izq', img: 'historia-sim-1.jpg', color: FAC.faud.c, l: ['TU PROMEDIO,', 'A LA VISTA.'], sub: 'Promedio con y sin aplazos, y la evolución de tus notas año por año.', chip: 'HISTORIA ACADÉMICA', chipColor: FAC.faud.c, contraste: FAC.faud.k }),
    ({ n }) => placaUna({ n, total: T, lado: 'der', img: 'login-demo.jpg', color: COL.naranja, l: ['PROBALO', 'EN MODO', 'DEMO.'], sub: 'Datos ficticios, sin usuario real. Proyecto independiente y de solo lectura: no es la app oficial de la UNSJ.', chip: 'LINK EN LA BIO', chipColor: COL.naranja })
];

// ---- Historias (1080×1920; 250 px libres arriba y 340 abajo) -------------------------------------------------------------
const HIST = (cuerpo) => PAG(cuerpo, 1080, 1920);
const rotulo = (txt, y = 262) => `<div class="mono abs" style="left:90px;top:${y}px;font-size:28px;background:${COL.negro};padding:6px 14px">${esc(txt)}<span style="color:${COL.naranja}">_</span></div>`;
const aviso = `<div class="mono abs" style="left:90px;right:90px;top:1552px;font-size:21px;opacity:.8">PROYECTO INDEPENDIENTE · NO OFICIAL · SOLO LECTURA</div>`;
function historiaUna({ chip, l, img, color, sub, h = 820, top = 690, manchaColor = COL.naranja, lado = 'der' }) {
    const w = anchoMovil(h), x = lado === 'der' ? 1080 - w - 110 : 110, tx = 90;
    return HIST(`<img class="abs" src="${el('mancha-naranja')}" style="${lado === 'der' ? 'left:-200px' : 'right:-220px'};top:930px;width:700px">
${rotulo(chip)}
<div class="abs" style="left:${tx}px;top:352px;width:900px">${lineas(l, 112, 900)}${sub ? `<div class="sub" style="font-size:38px;margin-top:22px;max-width:760px">${esc(sub)}</div>` : ''}</div>
${movil(img, h, x, top, { color, sombra: 24 })}
${aviso}`);
}
const HISTORIAS = [
    historiaUna({ chip: 'NUEVA HERRAMIENTA', l: ['TU CARRERA', 'EN EL', 'CELULAR.'], img: 'inicio-faud.jpg', color: FAC.faud.c, h: 800 }),
    HIST(`${rotulo('SEIS FACULTADES')}
<div class="abs" style="left:90px;top:352px;width:900px">${lineas(['CADA UNA CON', 'SUS COLORES.'], 100, 900)}</div>
${ORDEN6.map((k, i) => { const H = 420, w = anchoMovil(H), sx = 40, x0 = (1080 - (3 * w + 2 * sx)) / 2; return movil('inicio-' + k + '.jpg', H, x0 + (i % 3) * (w + sx), 600 + Math.floor(i / 3) * (H + 78), { color: FAC[k].c, sombra: 12 }); }).join('')}
${aviso}`),
    historiaUna({ chip: 'PLAN DE ESTUDIOS', l: ['TOCÁS UNA', 'MATERIA.', 'VES QUÉ', 'TE FALTA.'], img: 'mapa-foco-faud-top.jpg', color: FAC.faud.c, h: 700, top: 810, lado: 'der' }),
    historiaUna({ chip: 'PROBALO', l: ['MODO', 'DEMO.'], img: 'login-demo.jpg', color: COL.naranja, h: 760, sub: 'Datos ficticios. Sin usuario real.', lado: 'der' })
];

// ---- Leyendas ------------------------------------------------------------------------------------------------------------
const NL = String.fromCharCode(10);
const LEY_REEL = ['Rediseñé SIU Guaraní para usarlo bien desde el celular. Entrás con tu usuario y la app toma los colores de tu facultad; el plan de estudios se ve como un mapa y simulás qué materias se habilitan si aprobás un final.', '', 'Es un proyecto independiente y de solo lectura: no es la app oficial de la UNSJ y los datos de la demo son ficticios. Los cursores que ves son un efecto de animación.', '', 'Probalo en modo demo: el link está en mi bio.', '', 'KRON · Letras a mano. Herramientas con IA.', '#kronstudio #unsj #sanjuan #estudiantes'].join(NL) + NL;
const LEY_CARRUSEL = ['Tu carrera, en el celular. Rediseñé SIU Guaraní para que se use bien desde el teléfono:', '→ Cada facultad con su color oficial', '→ El plan de estudios como mapa de correlatividades', '→ Simulador de finales aprobados', '→ Promedio y evolución de tus notas', '', 'Es un proyecto independiente y de solo lectura (no es la app oficial de la UNSJ). Podés probarlo en modo demo, con datos ficticios: el link está en mi bio.', '', 'KRON · Letras a mano. Herramientas con IA.', '#kronstudio #unsj #sanjuan #estudiantes'].join(NL) + NL;
const LEY_POST = ['Seis facultades, seis paletas. La app toma el color oficial de la facultad de cada estudiante de la UNSJ: FAUD, FCEFN, FI, FFHA, FACSO y EUCS.', '', 'Proyecto independiente, de solo lectura y no oficial. Probalo en modo demo: el link está en mi bio.', '', 'KRON · Letras a mano. Herramientas con IA.', '#kronstudio #unsj #sanjuan #estudiantes'].join(NL) + NL;

module.exports = { PLACAS, HISTORIAS, postSeis, placaTres };

if (require.main === module) {
    const cdp = require('../tests/e2e/cdp.js');
    const trabajos = [];
    PLACAS.forEach((p, i) => trabajos.push(['carrusel', ('0' + (i + 1)).slice(-2) + '-placa', p({ n: i + 1 }), 1080, 1350]));
    trabajos.push(['post', '01-post-seis-facultades', postSeis(), 1080, 1350]);
    HISTORIAS.forEach((h, i) => trabajos.push(['historias', 'historia-' + (i + 1), h, 1080, 1920]));
    (async () => {
        const tmp = path.join(SAL, '_html'); fs.mkdirSync(tmp, { recursive: true });
        for (const [carpeta, nombre, html, w, h] of trabajos) {
            fs.mkdirSync(path.join(SAL, carpeta), { recursive: true });
            const fh = path.join(tmp, nombre + '.html'); fs.writeFileSync(fh, html);
            const b = await cdp.launch({ width: w + 16, height: h + 140 });
            try {
                await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
                await b.send('Page.navigate', { url: 'file:///' + fh.split(path.sep).join('/') });
                for (let k = 0; k < 80 && !(await b.evaluate("document.body && document.body.dataset.listo === '1'")); k++) await b.sleep(250);
                await b.sleep(400);
                const r = await b.send('Page.captureScreenshot', { format: 'jpeg', quality: 93 });
                fs.writeFileSync(path.join(SAL, carpeta, nombre + '.jpg'), Buffer.from(r.data, 'base64'));
                const vd = path.join(SAL, 'vectorial', carpeta); fs.mkdirSync(vd, { recursive: true });
                fs.writeFileSync(path.join(vd, nombre + '.svg'), await svgDePagina(b, w, h));
                fs.writeFileSync(path.join(vd, nombre + '.pdf'), await pdfDePagina(b, w, h));
                console.log(carpeta + '/' + nombre + '.jpg');
            } finally { b.close(); }
        }
        const htmlCarrusel = trabajos.filter(t => t[0] === 'carrusel').map(t => path.join(tmp, t[1] + '.html'));
        fs.writeFileSync(path.join(SAL, 'vectorial', 'carrusel', 'carrusel-completo.pdf'), await pdfCombinado(cdp, htmlCarrusel, 1080, 1350, tmp));
        fs.rmSync(tmp, { recursive: true, force: true });
        fs.writeFileSync(path.join(SAL, 'carrusel', 'leyenda.txt'), LEY_CARRUSEL);
        fs.writeFileSync(path.join(SAL, 'post', 'leyenda.txt'), LEY_POST);
        fs.writeFileSync(path.join(SAL, 'reel-leyenda.txt'), LEY_REEL);
        fs.mkdirSync(path.join(RAIZ, 'salida-atelier', 'reels'), { recursive: true });
        fs.writeFileSync(path.join(RAIZ, 'salida-atelier', 'reels', 'siu-guarani-movil-leyenda.txt'), LEY_REEL);
    })().catch(e => { console.error(e.message); process.exit(1); });
}
