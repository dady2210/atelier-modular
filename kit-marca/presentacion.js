'use strict';
// Presentación de KRON por Andrés: carrusel (1080×1350), historias de la destacada «KRON» (1080×1920) y portadas de destacadas.
// Cada titular se escribe aquí tal cual (sin motor de texto), así nunca se corta ni se mezcla. Uso: node kit-marca/presentacion.js
// Las imágenes salen de biblioteca-kron/ (archivo propio y capturas de Atelier); la salida va a salida-atelier/presentacion-andres/.
const fs = require('node:fs');
const path = require('node:path');
const { PROPUESTAS, esquemas, COL } = require('./generar.js');
const { svgDePagina, pdfDePagina, pdfCombinado } = require('./vectorial.js');

const RAIZ = path.join(__dirname, '..'), BIB = path.join(RAIZ, 'biblioteca-kron'), SAL = path.join(RAIZ, 'salida-atelier', 'presentacion-andres');
const FOTO = {
    aguila: '2023-07-03_17986924658176648_01.jpg', boceto: '2024-01-16_17997205442399825_02.jpg', final: '2024-01-16_17997205442399825_01.jpg',
    medusa: '2024-08-15_17935291688902478_01.jpg', circulo: '2024-01-13_18082185337420668_01.jpg', atelier: 'capturas/atelier-redes-editor.png'
};
const b64 = (f) => `data:image/${/\.png$/i.test(f) ? 'png' : 'jpeg'};base64,${fs.readFileSync(path.join(BIB, f)).toString('base64')}`;
const el = (n) => `data:image/svg+xml;base64,${fs.readFileSync(path.join(__dirname, 'elementos', n + '.svg')).toString('base64')}`;
const logo = (esq, px) => `<svg viewBox="0 0 400 400" width="${px}" height="${px}">${PROPUESTAS.A(esquemas[esq])}</svg>`;
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const BASE = `
@import url('https://fonts.googleapis.com/css2?family=Inter:wght@500;800&family=JetBrains+Mono:wght@700&display=swap');
*{box-sizing:border-box;margin:0}html,body{overflow:hidden;background:${COL.negro};color:${COL.papel};font-family:Inter,Helvetica,Arial,sans-serif}
.mono{font-family:'JetBrains Mono',ui-monospace,monospace;font-weight:700;letter-spacing:.1em;text-transform:uppercase}
.abs{position:absolute}.t{display:inline-block;font-weight:800;text-transform:uppercase;letter-spacing:-.02em;line-height:.95;white-space:nowrap}
.sub{font-weight:500;line-height:1.25}`;
// Ajusta cada titular (data-fit = ancho máximo) para que ninguna línea se salga de su caja.
const AJUSTE = `<script>document.fonts.ready.then(()=>{document.querySelectorAll('[data-fit]').forEach(e=>{const max=+e.dataset.fit;let s=parseFloat(getComputedStyle(e).fontSize);while(e.scrollWidth>max&&s>30){s-=2;e.style.fontSize=s+'px';}});document.body.dataset.listo=1;});</script>`;
const lineas = (ls, px, max, color) => `<div class="t" data-fit="${max}" style="font-size:${px}px;${color ? 'color:' + color : ''}">${ls.map(esc).join('<br>')}</div>`;

// ---- Placas del carrusel (1080×1350) ---------------------------------------------------------------------------------
const MARCO = (n, total) => `
<div class="mono abs" style="left:48px;top:16px;font-size:20px;color:${COL.papel};opacity:.75">KRON</div>
<div class="abs" style="left:130px;right:150px;top:25px;height:6px;background:#2c2c31"><div style="width:${Math.round(n / total * 100)}%;height:100%;background:${COL.naranja}"></div></div>
<div class="mono abs" style="right:48px;top:16px;font-size:20px">${('0' + n).slice(-2)} / ${('0' + total).slice(-2)}</div>
<div class="mono abs" style="left:48px;bottom:14px;font-size:20px;opacity:.75">@KRONSTUDIO.AR</div>
<div class="mono abs" style="right:48px;bottom:14px;font-size:20px;color:${COL.naranja}">${n < total ? 'DESLIZÁ →' : 'GUARDALO · SEGUÍ'}</div>`;

function placa({ n, total, modo, foto, pos = '50% 50%', l, sub, acento = COL.naranja }) {
    const marco = MARCO(n, total);
    const pie = `<div class="abs" style="left:48px;right:48px;bottom:70px">${lineas(l, 104, 984)}<div class="sub" style="font-size:36px;margin-top:22px;max-width:900px;color:${COL.papel}">${esc(sub)}</div></div>`;
    let cuerpo = '';
    if (modo === 'pleno') {
        cuerpo = `<div class="abs" style="left:48px;top:52px;width:984px;height:1220px;background:url(${b64(foto)}) ${pos}/cover no-repeat"></div>
<div class="abs" style="left:48px;top:620px;width:984px;height:652px;background:linear-gradient(180deg,rgba(14,14,16,0) 0%,rgba(14,14,16,.92) 78%)"></div>
<img class="abs" src="${el('asterisco-papel')}" style="right:80px;top:100px;width:120px">
<div class="abs" style="right:80px;top:1050px;width:150px;height:150px;border-radius:50%;background:${COL.dorado};display:grid;place-items:center">${logo('negro', 132)}</div>` + pie;
    } else if (modo === 'arco') {
        cuerpo = `<img class="abs" src="${el('puntos-semitono-naranja')}" style="left:70px;top:100px;width:260px">
<div class="abs" style="left:190px;top:110px;width:700px;height:760px;border-radius:350px 350px 0 0;background:${acento};transform:translate(24px,24px)"></div>
<div class="abs" style="left:190px;top:110px;width:700px;height:760px;border-radius:350px 350px 0 0;overflow:hidden;background:${COL.papel};border:8px solid ${COL.negro}"><div style="width:100%;height:100%;background:url(${b64(foto)}) ${pos}/cover no-repeat"></div></div>
<div class="abs" style="right:90px;top:760px;width:170px;height:170px;border-radius:50%;background:${COL.papel};display:grid;place-items:center">${logo('negro', 150)}</div>` +
            `<div class="abs" style="left:48px;right:48px;top:930px">${lineas(l, 96, 984)}<div class="sub" style="font-size:34px;margin-top:20px;max-width:900px">${esc(sub)}</div></div>`;
    } else { // ventana: captura de la herramienta dentro de una ventana de escritorio
        cuerpo = `<div class="abs" style="left:48px;right:48px;top:90px">${lineas(l, 104, 984)}</div>
<div class="abs" style="left:70px;top:420px;width:940px;border-radius:20px;overflow:hidden;background:${COL.papel};box-shadow:26px 26px 0 ${COL.naranja}">
  <div style="height:44px;background:${COL.papel};display:flex;align-items:center;gap:10px;padding:0 18px"><i style="width:14px;height:14px;border-radius:50%;background:#f26a21"></i><i style="width:14px;height:14px;border-radius:50%;background:#e0a526"></i><i style="width:14px;height:14px;border-radius:50%;background:#21a08a"></i></div>
  <img src="${b64(foto)}" style="display:block;width:940px"></div>
<div class="abs sub" style="left:48px;right:48px;top:1130px;font-size:38px">${esc(sub)}</div>
<div class="abs" style="right:70px;top:340px;width:130px;height:130px;border-radius:50%;background:${COL.cian};display:grid;place-items:center">${logo('negro', 112)}</div>`;
    }
    return `<meta charset="utf-8"><style>${BASE}html,body{width:1080px;height:1350px}</style><body style="position:relative">${marco}${cuerpo}${AJUSTE}</body>`;
}

const PLACAS = [
    { modo: 'pleno', foto: FOTO.aguila, l: ['SOY ANDRÉS,', 'DE SAN JUAN.'], sub: 'Dibujo letras a mano.' },
    { modo: 'arco', foto: FOTO.boceto, l: ['LETRAS DESDE', 'DISEÑO GRÁFICO.'], sub: 'Empecé a letrear cuando empecé a estudiar la carrera.', acento: COL.naranja },
    { modo: 'pleno', foto: FOTO.medusa, pos: '50% 35%', l: ['LETTERING Y', 'CALLIGRAFFITI.'], sub: 'Letra por letra, a mano.' },
    { modo: 'ventana', foto: FOTO.atelier, l: ['HERRAMIENTAS', 'CON IA.'], sub: 'Atelier Modular: pegás un texto y sale un carrusel, una revista o un fanzine.' },
    { modo: 'arco', foto: FOTO.circulo, l: ['TRES COSAS', 'POR SEMANA.'], sub: 'Lunes herramientas · miércoles obra · viernes proceso.', acento: COL.dorado },
    { modo: 'arco', foto: FOTO.final, l: ['¿UN LETTERING', 'PARA VOS?'], sub: 'Escribime desde el botón de contacto del perfil.', acento: COL.naranja }
];

// ---- Historias de la destacada «KRON» (1080×1920; 250 px libres arriba y 340 abajo) ---------------------------------------
const HIST = (cuerpo) => `<meta charset="utf-8"><style>${BASE}html,body{width:1080px;height:1920px}</style><body style="position:relative">${cuerpo}${AJUSTE}</body>`;
const sello = (esq, fondo, top, right) => `<div class="abs" style="right:${right}px;top:${top}px;width:170px;height:170px;border-radius:50%;background:${fondo};display:grid;place-items:center">${logo(esq, 150)}</div>`;
const HISTORIAS = [
    // 1. Hola
    HIST(`<img class="abs" src="${el('mancha-naranja')}" style="left:-150px;top:520px;width:720px">
<div class="mono abs" style="left:90px;top:262px;font-size:28px;background:${COL.negro};padding:6px 14px">HOLA<span style="color:${COL.naranja}">_</span></div>
<div class="abs" style="left:190px;top:350px;width:700px;height:800px;border-radius:350px 350px 0 0;background:${COL.naranja};transform:translate(24px,24px)"></div>
<div class="abs" style="left:190px;top:350px;width:700px;height:800px;border-radius:350px 350px 0 0;overflow:hidden;border:8px solid ${COL.negro}"><div style="width:100%;height:100%;background:url(${b64(FOTO.aguila)}) 50% 50%/cover"></div></div>
${sello('negro', COL.dorado, 1000, 90)}
<div class="abs" style="left:90px;top:1230px;width:900px">${lineas(['SOY ANDRÉS,', 'DE SAN JUAN.'], 120, 900)}<div class="sub" style="font-size:40px;margin-top:24px">Dibujo letras a mano.</div></div>`),
    // 2. Cómo empecé: boceto y pieza final
    HIST(`<div class="mono abs" style="left:90px;top:262px;font-size:28px;background:${COL.negro};padding:6px 14px">CÓMO EMPECÉ<span style="color:${COL.naranja}">_</span></div>
<div class="abs" style="left:90px;top:350px;width:430px;height:560px;overflow:hidden;border:8px solid ${COL.papel};transform:rotate(-3deg)"><div style="width:100%;height:100%;background:url(${b64(FOTO.boceto)}) 50% 50%/cover"></div></div>
<div class="abs" style="left:560px;top:520px;width:430px;height:560px;overflow:hidden;border:8px solid ${COL.papel};transform:rotate(3deg);background:${COL.negro}"><div style="width:100%;height:100%;background:url(${b64(FOTO.final)}) 50% 50%/cover"></div></div>
<div class="mono abs" style="left:110px;top:935px;font-size:26px;color:${COL.naranja}">BOCETO</div><div class="mono abs" style="left:590px;top:1105px;font-size:26px;color:${COL.dorado}">PIEZA</div>
<div class="abs" style="left:90px;top:1190px;width:900px">${lineas(['EMPECÉ CON EL', 'LETTERING AL ESTUDIAR', 'DISEÑO GRÁFICO.'], 78, 900)}</div>`),
    // 3. Qué hago
    HIST(`<div class="mono abs" style="left:90px;top:262px;font-size:28px;background:${COL.negro};padding:6px 14px">QUÉ HAGO<span style="color:${COL.naranja}">_</span></div>
<div class="abs" style="left:90px;top:390px;width:900px;display:grid;gap:64px">
${[['01', ['LETTERING Y', 'CALLIGRAFFITI'], 'Letras dibujadas a mano, una por una.', COL.dorado], ['02', ['HERRAMIENTAS', 'CON IA'], 'Atelier Modular: del texto al carrusel, la revista o el fanzine.', COL.cian], ['03', ['TRABAJOS', 'POR ENCARGO'], 'Un lettering para vos, tu marca o tu local.', COL.naranja]].map(([n, t, d, c]) => `<div style="border-left:12px solid ${c};padding-left:36px"><div class="mono" style="font-size:30px;color:${c};margin-bottom:10px">${n}</div>${lineas(t, 92, 800)}<div class="sub" style="font-size:38px;margin-top:16px">${esc(d)}</div></div>`).join('')}
</div>`),
    // 4. Trabajemos
    HIST(`<img class="abs" src="${el('mancha-naranja')}" style="right:-200px;top:560px;width:760px">
<div class="mono abs" style="left:90px;top:262px;font-size:28px;background:${COL.negro};padding:6px 14px">TRABAJEMOS<span style="color:${COL.naranja}">_</span></div>
<div class="abs" style="left:90px;top:400px;width:900px">${lineas(['¿UN LETTERING', 'PARA VOS?'], 128, 900)}<div class="sub" style="font-size:44px;margin-top:34px">Escribime desde el botón <b>Contacto</b> del perfil y lo charlamos.</div></div>
<div class="abs" style="left:190px;top:960px;width:700px;height:430px;overflow:hidden;border:8px solid ${COL.papel}"><div style="width:100%;height:100%;background:url(${b64(FOTO.final)}) 50% 50%/cover"></div></div>
${sello('negro', COL.dorado, 1330, 90)}
<div class="mono abs" style="left:90px;top:1480px;font-size:30px;color:${COL.naranja}">@KRONSTUDIO.AR</div>`)
];

// ---- Portadas de destacadas (1080×1920; el círculo central es lo que se ve) -------------------------------------------------
const PORTADA = (fondo, contenido) => `<meta charset="utf-8"><style>${BASE}html,body{width:1080px;height:1920px;background:${fondo}}</style><body style="position:relative;background:${fondo}">
<div class="abs" style="left:140px;top:610px;width:800px;height:800px;border-radius:50%;display:grid;place-items:center">${contenido}</div>${AJUSTE}</body>`;
const PORTADAS = {
    kron: PORTADA(COL.naranja, logo('negro', 560)),
    atelier: PORTADA(COL.cian, `<svg viewBox="0 0 40 56" width="330"><path d="M3 3 V45 L14 35 L22 53 L30 49 L22 32 L36 32 Z" fill="${COL.negro}" stroke="${COL.papel}" stroke-width="3" stroke-linejoin="round"/></svg>`),
    obra: PORTADA(COL.dorado, `<div style="font:800 380px Inter;letter-spacing:-.04em;color:${COL.negro}">Aa</div>`),
    proceso: PORTADA(COL.papel, `<img src="${el('espiral-naranja')}" style="width:520px">`),
    trabajemos: PORTADA(COL.negro, `<div style="width:640px;height:640px;border-radius:50%;border:16px solid ${COL.naranja};display:grid;place-items:center">${logo('papel', 380)}</div>`)
};

const LEYENDA = ['Soy Andrés, de San Juan, y esto es KRON.', '', 'Dibujo letras a mano: lettering y calligraffiti. Empecé cuando empecé a estudiar Diseño Gráfico y desde entonces no paré: primero el boceto a lápiz, después la pieza.', '', 'También construyo herramientas con IA para diseñadores. La principal es Atelier Modular: pegás un texto y sale un carrusel, una revista o un fanzine. Podés probarla desde el link de mi bio.', '', 'Qué vas a ver por acá:', '→ Lunes: herramientas', '→ Miércoles: obra', '→ Viernes: proceso', '', '¿Un lettering para vos, tu marca o tu local? Hago trabajos por encargo: escribime desde el botón de contacto del perfil.', '', 'KRON · Letras a mano. Herramientas con IA.', '#lettering #calligraffiti #diseñográfico #kronstudio'].join(String.fromCharCode(10)) + String.fromCharCode(10);
module.exports = { placa, LEYENDA, PLACAS, HISTORIAS, PORTADAS };

if (require.main === module) {
    const cdp = require('../tests/e2e/cdp.js');
    const trabajos = [];
    PLACAS.forEach((p, i) => trabajos.push(['carrusel', ('0' + (i + 1)).slice(-2) + '-placa', placa(Object.assign({ n: i + 1, total: PLACAS.length }, p)), 1080, 1350]));
    HISTORIAS.forEach((h, i) => trabajos.push(['historias', 'historia-' + (i + 1), h, 1080, 1920]));
    Object.keys(PORTADAS).forEach(k => trabajos.push(['portadas', 'portada-' + k, PORTADAS[k], 1080, 1920]));
    (async () => {
        const tmp = path.join(SAL, '_html'); fs.mkdirSync(tmp, { recursive: true });
        for (const [carpeta, nombre, html, w, h] of trabajos) {
            fs.mkdirSync(path.join(SAL, carpeta), { recursive: true });
            const fh = path.join(tmp, nombre + '.html'); fs.writeFileSync(fh, html);
            const b = await cdp.launch({ width: w + 16, height: h + 140 });
            try {
                await b.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
                await b.send('Page.navigate', { url: 'file:///' + fh.replace(/\\/g, '/') });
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
        fs.writeFileSync(path.join(SAL, 'carrusel', 'leyenda.txt'), LEYENDA);
    })().catch(e => { console.error(e.message); process.exit(1); });
}
