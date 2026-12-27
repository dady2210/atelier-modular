'use strict';
// Plantillas de marcos genéricas de KRON: PNG con ventana transparente para historias (1080×1920) y posts (1080×1350).
// Seis diseños × cinco paletas de la marca (noche, naranja, papel, herramienta = cian, obra = dorado) × dos formatos.
// Uso: node kit-marca/marcos.js [carpeta-de-salida]   (por defecto salida-atelier/marcos)
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { PROPUESTAS, esquemas, COL } = require('./generar.js');

const PALETAS = {
    noche: { nombre: 'Noche · acento naranja', bg: COL.negro, ink: COL.papel, acc: COL.naranja, sec: COL.dorado, logo: 'papel' },
    naranja: { nombre: 'Naranja · tinta negra', bg: COL.naranja, ink: COL.negro, acc: COL.papel, sec: COL.negro, logo: 'negro' },
    papel: { nombre: 'Papel · acento naranja', bg: COL.papel, ink: COL.negro, acc: COL.naranja, sec: COL.cian, logo: 'negro' },
    herramienta: { nombre: 'Herramienta · cian', bg: COL.negro, ink: COL.papel, acc: COL.cian, sec: COL.naranja, logo: 'papel' },
    obra: { nombre: 'Obra · dorado', bg: COL.negro, ink: COL.papel, acc: COL.dorado, sec: COL.naranja, logo: 'papel' }
};
// Ventana (donde va la imagen) y márgenes seguros por formato. En historias, 250 px arriba y 340 abajo quedan libres de texto.
const FORMATOS = {
    historia: { W: 1080, H: 1920, win: { x: 90, y: 330, w: 900, h: 1130 }, yTop: 280, yBase: 1530 },
    post: { W: 1080, H: 1350, win: { x: 70, y: 140, w: 940, h: 1010 }, yTop: 92, yBase: 1250 }
};
const f = (n) => Math.round(n * 10) / 10;
const rect = (x, y, w, h, r = 0) => r ? `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z` : `M${x} ${y}H${x + w}V${y + h}H${x}Z`;
const arco = (x, y, w, h) => `M${x} ${y + h}V${y + w / 2}A${w / 2} ${w / 2} 0 0 1 ${x + w} ${y + w / 2}V${y + h}Z`;
const mono = (t, x, y, size, color, anchor = 'start', extra = '') => `<text x="${x}" y="${y}" font-family="'JetBrains Mono',monospace" font-weight="700" font-size="${size}" letter-spacing="${f(size * 0.1)}" fill="${color}" text-anchor="${anchor}" ${extra}>${t}</text>`;
const logo = (p, x, y, px) => `<svg x="${x}" y="${y}" width="${px}" height="${px}" viewBox="0 0 400 400">${PROPUESTAS.A(esquemas[p.logo])}</svg>`;
const asterisco = (cx, cy, r, color, sw = 12) => `<g stroke="${color}" stroke-width="${sw}" stroke-linecap="round">${[0, 1, 2, 3].map(a => { const t = a / 4 * Math.PI; return `<line x1="${f(cx - Math.cos(t) * r)}" y1="${f(cy - Math.sin(t) * r)}" x2="${f(cx + Math.cos(t) * r)}" y2="${f(cy + Math.sin(t) * r)}"/>`; }).join('')}</g>`;
const corchetes = (x0, y0, x1, y1, l, color, sw) => `<path fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="square" d="M${x0} ${y0 + l}V${y0}H${x0 + l}M${x1 - l} ${y0}H${x1}V${y0 + l}M${x1} ${y1 - l}V${y1}H${x1 - l}M${x0 + l} ${y1}H${x0}V${y1 - l}"/>`;
function puntos(x, y, cols, rows, paso, color, rmax) { let c = ''; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const r = rmax * (1 - i / cols) * (1 - j / (rows * 1.4)); if (r > 1.3) c += `<circle cx="${x + i * paso}" cy="${y + j * paso}" r="${f(r)}"/>`; } return `<g fill="${color}">${c}</g>`; }

// Cada plantilla devuelve { hueco, base, deco, sobre }: el trazo de la ventana, lo que se pinta fuera de ella (recortado),
// y lo que va encima de todo (cinta, etiquetas).
const PLANTILLAS = {
    corchetes: { nombre: 'Corchetes', d: 'Esquinas de corchete, logo y @usuario. El más versátil.', hacer(F, p) {
        const w = F.win, m = 30;
        return { hueco: rect(w.x, w.y, w.w, w.h, 6), deco: corchetes(w.x - m, w.y - m, w.x + w.w + m, w.y + w.h + m, 90, p.acc, 12),
            sobre: mono('KRON_', 90, F.yTop, 34, p.ink) + logo(p, F.W - 90 - 96, F.yTop - 64, 96) + mono('@KRONSTUDIO.AR', 90, F.yBase, 28, p.ink) + mono('01 / 05', F.W - 90, F.yBase, 28, p.acc, 'end') };
    } },
    banda: { nombre: 'Banda', d: 'Dos bandas de color arriba y abajo con texto en mono.', hacer(F, p) {
        const w = F.win, bh = 84;
        return { hueco: rect(w.x, w.y, w.w, w.h), deco: `<rect x="0" y="${w.y - bh - 14}" width="${F.W}" height="${bh}" fill="${p.acc}"/><rect x="0" y="${w.y + w.h + 14}" width="${F.W}" height="${bh}" fill="${p.acc}"/>`,
            sobre: mono('KRON · LETRAS A MANO', 90, w.y - bh / 2 - 14 + 12, 30, p.bg === p.acc ? p.ink : p.bg) + mono('@KRONSTUDIO.AR', F.W - 90, w.y + w.h + 14 + bh / 2 + 12, 30, p.bg === p.acc ? p.ink : p.bg, 'end') + logo(p, F.W - 90 - 80, F.yTop - 70, 80) };
    } },
    arco: { nombre: 'Arco', d: 'Ventana en arco con una mancha detrás; para obras y retratos.', hacer(F, p) {
        const w = F.win, ancho = Math.min(w.w, 760), x = (F.W - ancho) / 2, alto = Math.min(w.h, ancho + 420);
        const y = w.y + (w.h - alto) / 2;
        return { hueco: arco(x, y, ancho, alto), deco: `<circle cx="${x + ancho + 40}" cy="${y + alto - 120}" r="250" fill="${p.acc}"/><circle cx="${x - 20}" cy="${y + 120}" r="120" fill="${p.sec}"/>${puntos(60, y + alto - 40, 6, 6, 26, p.ink, 9)}`,
            sobre: `<path d="${arco(x, y, ancho, alto)}" fill="none" stroke="${p.ink}" stroke-width="8"/>` + mono('KRON_', 90, F.yTop, 34, p.ink) + mono('@KRONSTUDIO.AR', F.W / 2, F.yBase + 6, 28, p.ink, 'middle') + logo(p, F.W - 90 - 96, F.yTop - 64, 96) };
    } },
    ficha: { nombre: 'Ficha', d: 'Marco tipo ficha de archivo con muestras de la paleta.', hacer(F, p) {
        const w = { x: 90, y: F.win.y, w: F.W - 180, h: F.win.h - 90 }, bx = 90, by = w.y + w.h + 34;
        const sw = [COL.naranja, COL.dorado, COL.cian, COL.papel, COL.negro].map((c, i) => `<rect x="${bx + i * 62}" y="${by}" width="46" height="46" fill="${c}" stroke="${p.ink}" stroke-width="3"/>`).join('');
        return { hueco: rect(w.x, w.y, w.w, w.h), deco: `<rect x="${w.x - 14}" y="${w.y - 14}" width="${w.w + 28}" height="${w.h + 28}" fill="none" stroke="${p.acc}" stroke-width="10"/>`,
            sobre: mono('FICHA Nº ____', 90, F.yTop, 30, p.ink) + mono('KRON / ARCHIVO', F.W - 90, F.yTop, 30, p.acc, 'end') + sw + mono('PALETA KRON', bx + 330, by + 34, 26, p.ink) + mono('@KRONSTUDIO.AR', F.W - 90, by + 34, 26, p.ink, 'end') };
    } },
    semitono: { nombre: 'Semitono', d: 'Trama de puntos y asterisco: más gráfico, para herramientas y proceso.', hacer(F, p) {
        const w = F.win;
        return { hueco: rect(w.x, w.y, w.w, w.h), deco: puntos(40, F.H - 300, 14, 10, 30, p.acc, 13) + puntos(F.W - 40, 60, 12, 10, -28, p.sec, 11) + asterisco(F.W - 150, F.yTop + 10, 52, p.acc, 12),
            sobre: `<rect x="${w.x - 5}" y="${w.y - 5}" width="${w.w + 10}" height="${w.h + 10}" fill="none" stroke="${p.acc}" stroke-width="10"/>` + mono('KRON_', 90, F.yTop + 12, 34, p.ink) + mono('@KRONSTUDIO.AR', 90, F.yBase, 28, p.ink) };
    } },
    cinta: { nombre: 'Cinta', d: 'Foto pegada con cinta y esquinas levantadas; tono de bitácora.', hacer(F, p) {
        const w = F.win, cx = w.x + w.w / 2, cy = w.y + w.h / 2, rot = -1.4;
        const cinta = (x, y, a) => `<rect x="${x - 110}" y="${y - 30}" width="220" height="60" fill="${p.sec === p.bg ? COL.dorado : p.sec}" opacity=".9" transform="rotate(${a} ${x} ${y})"/>`;
        return { hueco: rect(w.x, w.y, w.w, w.h), rot: `${rot} ${cx} ${cy}`, deco: asterisco(110, F.H - 200, 50, p.acc, 12) + mono('NOTAS_', F.W - 90, F.yBase, 28, p.acc, 'end'),
            sobre: cinta(w.x + 40, w.y + 8, -35) + cinta(w.x + w.w - 40, w.y + w.h - 8, -35) + mono('KRON · BITÁCORA', 90, F.yTop, 30, p.ink) + mono('@KRONSTUDIO.AR', 90, F.yBase, 28, p.ink) };
    } }
};

function svgDe(plantilla, paleta, formato) {
    const F = FORMATOS[formato], p = PALETAS[paleta], t = PLANTILLAS[plantilla].hacer(F, p), rot = t.rot ? ' transform="rotate(' + t.rot + ')"' : '';
    // Una máscara abre la ventana (puede ir rotada) tanto en el fondo como en la decoración: nada tapa la imagen.
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + F.W + '" height="' + F.H + '" viewBox="0 0 ' + F.W + ' ' + F.H + '"><defs><mask id="m"><rect width="' + F.W + '" height="' + F.H + '" fill="#fff"/><path d="' + t.hueco + '" fill="#000"' + rot + '/></mask></defs>' +
        '<rect width="' + F.W + '" height="' + F.H + '" fill="' + p.bg + '" mask="url(#m)"/><g mask="url(#m)">' + t.deco + '</g><g>' + t.sobre + '</g></svg>';
}

/** Página HTML con la fuente de la marca y el SVG; el hueco queda transparente. */
function paginaDe(plantilla, paleta, formato) {
    const F = FORMATOS[formato];
    return `<meta charset="utf-8"><style>@import url('https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@700&display=swap');*{margin:0}html,body{width:${F.W}px;height:${F.H}px;background:transparent;overflow:hidden}svg{display:block}</style><body>${svgDe(plantilla, paleta, formato)}</body>`;
}

async function generarTodo(salida) {
    const cdp = require('../tests/e2e/cdp.js');
    fs.mkdirSync(salida, { recursive: true });
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'marcos-')), hechos = [];
    const b = await cdp.launch({ width: 1080, height: 1920 });
    try {
        await b.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } });
        for (const formato of Object.keys(FORMATOS)) {
            const F = FORMATOS[formato];
            await b.send('Emulation.setDeviceMetricsOverride', { width: F.W, height: F.H, deviceScaleFactor: 1, mobile: false });
            for (const pl of Object.keys(PLANTILLAS)) for (const pa of Object.keys(PALETAS)) {
                const html = path.join(tmp, 'm.html'); fs.writeFileSync(html, paginaDe(pl, pa, formato));
                await b.send('Page.navigate', { url: 'file:///' + html.split(path.sep).join('/') });
                await b.sleep(hechos.length ? 450 : 2500); await b.evaluate("document.fonts.load(\"700 30px 'JetBrains Mono'\").then(() => document.fonts.ready).then(() => 1)");
                const r = await b.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false, clip: { x: 0, y: 0, width: F.W, height: F.H, scale: 1 } });
                const nombre = `marco-${pl}-${pa}-${formato}.png`;
                fs.writeFileSync(path.join(salida, nombre), Buffer.from(r.data, 'base64')); hechos.push(nombre);
            }
        }
    } finally { b.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
    return hechos;
}

module.exports = { PALETAS, PLANTILLAS, FORMATOS, svgDe, paginaDe, generarTodo };
if (require.main === module) {
    const salida = path.resolve(process.argv[2] || path.join(__dirname, '..', 'salida-atelier', 'marcos'));
    generarTodo(salida).then(h => console.log(h.length + ' marcos en ' + salida), e => { console.error(e); process.exit(1); });
}
