'use strict';
// Generador del kit de marca de KRON: a partir del trazo vectorizado de la K gótica (fuente/trazo-bruto.json) construye el logo
// en varias propuestas, sus variantes de color y la hoja comparativa. Uso: node kit-marca/generar.js
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = __dirname;
const COL = { negro: '#0e0e10', papel: '#f1eee6', naranja: '#f26a21', dorado: '#e0a526', cian: '#21a08a' };

// ---- Trazo → ruta SVG suave -------------------------------------------------------------------------------------------
function simplificar(pts, eps) {
    const n = pts.length;
    if (n < 4) return pts;
    const dist = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1e-9; const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l)); return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy)); };
    const rec = (i, j, out) => { let m = 0, k = -1; for (let q = i + 1; q < j; q++) { const d = dist(pts[q], pts[i], pts[j]); if (d > m) { m = d; k = q; } } if (m > eps && k > 0) { rec(i, k, out); out.push(pts[k]); rec(k, j, out); } };
    const out = [pts[0]]; rec(0, n - 1, out); out.push(pts[n - 1]);
    return out;
}
function rutaSuave(loop, eps = 0.22) {
    const p = simplificar(loop.concat([loop[0]]), eps).slice(0, -1);
    const f = (v) => (Math.round(v * 100) / 100).toString();
    const med = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const ini = med(p[p.length - 1], p[0]);
    let d = 'M' + f(ini[0]) + ' ' + f(ini[1]);
    for (let i = 0; i < p.length; i++) { const m = med(p[i], p[(i + 1) % p.length]); d += 'Q' + f(p[i][0]) + ' ' + f(p[i][1]) + ' ' + f(m[0]) + ' ' + f(m[1]); }
    return d + 'Z';
}
const bbox = (l) => { const xs = l.map(p => p[0]), ys = l.map(p => p[1]); return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }; };

const bruto = JSON.parse(fs.readFileSync(path.join(RAIZ, 'fuente', 'trazo-bruto.json'), 'utf8'));
const cajas = bruto.loops.map(bbox);
const esK = (b) => { const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; return cx > 100 && cx < 220 && cy > 100 && cy < 225 && (b.x1 - b.x0) < 110 && (b.y1 - b.y0) < 150; };
const loopsK = bruto.loops.filter((l, i) => esK(cajas[i]));
const loopsCorchetes = bruto.loops.filter((l, i) => !esK(cajas[i]));
const bK = loopsK.map(bbox).reduce((a, b) => ({ x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) }));
const K = { cx: (bK.x0 + bK.x1) / 2, cy: (bK.y0 + bK.y1) / 2, w: bK.x1 - bK.x0, h: bK.y1 - bK.y0 };
// La gota diminuta (2 px) se pierde a tamaño de avatar: se conserva solo en la versión grande.
const rutaK = (conGota) => loopsK.filter(l => conGota || (bbox(l).x1 - bbox(l).x0) > 4).map(l => rutaSuave(l)).join('');
const colocarK = (escala, x, y, fill, conGota = true) => `<path transform="translate(${x} ${y}) scale(${escala}) translate(${-K.cx} ${-K.cy})" fill="${fill}" fill-rule="evenodd" d="${rutaK(conGota)}"/>`;
const espejo = (x) => 400 - x;
const poli = (pts, fill) => `<polygon fill="${fill}" points="${pts.map(p => p.join(',')).join(' ')}"/>`;
const lado = (pts, fill, espejar) => poli(espejar ? pts.map(([x, y]) => [espejo(x), y]) : pts, fill);

// ---- Logo actual vectorizado (línea base) ------------------------------------------------------------------------------
function logoActual(c) {
    const e = 400 / 322;
    const g = loopsCorchetes.map(l => rutaSuave(l)).join('') + rutaK(true);
    return `<g transform="scale(${e}) translate(0 0)" fill="${c.tinta}" fill-rule="evenodd"><path d="${g}"/></g>`;
}
// ---- A · Ajuste: mismos corchetes, pero con el peso del asta de la K, terminales cortados al ángulo de la pluma y K más grande -
function logoA(c) {
    const par = (esp) => lado([[54, 70], [136, 70], [118, 94], [82, 94], [82, 306], [118, 306], [136, 330], [54, 330]], c.tinta, esp);
    return par(false) + par(true) + colocarK(1.5, 200, 200, c.tinta);
}
// ---- B · Pluma: los corchetes se dibujan como la K: asta gruesa con corte de pluma y remates finos terminados en rombo ---------
function logoB(c) {
    const par = (esp) => lado([[56, 88], [74, 70], [92, 70], [92, 330], [74, 330], [56, 312]], c.tinta, esp)
        + lado([[92, 70], [142, 70], [142, 76], [92, 76]], c.tinta, esp) + lado([[92, 324], [142, 324], [142, 330], [92, 330]], c.tinta, esp)
        + lado([[142, 73], [150, 65], [158, 73], [150, 81]], c.tinta, esp) + lado([[142, 327], [150, 319], [158, 327], [150, 335]], c.tinta, esp);
    return par(false) + par(true) + colocarK(1.55, 200, 200, c.tinta);
}
// ---- C · Cursor: como A, con un cursor de terminal naranja junto a la K (el código y la letra a mano en la misma pieza) -------
function logoC(c) {
    const par = (esp) => lado([[40, 70], [120, 70], [102, 94], [66, 94], [66, 306], [102, 306], [120, 330], [40, 330]], c.tinta, esp);
    const k = 1.4, kw = K.w * k, kh = K.h * k, kx = 186 - 14, ky = 200;
    const derecha = kx + kw / 2;
    return par(false) + par(true) + colocarK(k, kx, ky, c.tinta) + `<rect x="${derecha + 14}" y="${ky + kh / 2 - 14}" width="38" height="14" fill="${c.acento}"/>`;
}
const PROPUESTAS = { actual: logoActual, A: logoA, B: logoB, C: logoC };

const svg = (inner, fondo) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">${fondo ? `<rect width="400" height="400" fill="${fondo}"/>` : ''}${inner}</svg>\n`;
const esquemas = {
    negro: { tinta: COL.negro, acento: COL.naranja },
    papel: { tinta: COL.papel, acento: COL.naranja },
    naranja: { tinta: COL.naranja, acento: COL.negro }
};

/** Logo A como datos para dibujar en un canvas (Path2D): corchetes y K por separado + la transformación de la K. */
function datosLogo() {
    const pts = (a) => 'M' + a.map(p => p.join(' ')).join('L') + 'Z';
    const brazo = [[54, 70], [136, 70], [118, 94], [82, 94], [82, 306], [118, 306], [136, 330], [54, 330]];
    const brackets = pts(brazo) + pts(brazo.map(([x, y]) => [espejo(x), y]));
    return { vb: 400, brackets, k: rutaK(true), kTransform: { s: 1.5, tx: 200, ty: 200, cx: K.cx, cy: K.cy }, kW: K.w, kH: K.h };
}

// Logo horizontal: marca + «KRON STUDIO». El texto usa la tipografía de titulares (Inter, peso 800); si no está instalada cae a Helvetica/Arial.
const lockup = (c) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1100 400" width="1100" height="400">${logoA(c)}<text x="430" y="238" font-family="Inter, Helvetica, Arial, sans-serif" font-weight="800" font-size="150" letter-spacing="-4" fill="${c.tinta}">KRON</text><text x="436" y="306" font-family="'JetBrains Mono', ui-monospace, monospace" font-weight="700" font-size="46" letter-spacing="10" fill="${c.acento}">STUDIO</text></svg>\n`;

function escribir() {
    for (const dir of ['logo', 'logo/propuestas']) fs.mkdirSync(path.join(RAIZ, dir), { recursive: true });
    fs.writeFileSync(path.join(RAIZ, 'fuente', 'logo.json'), JSON.stringify(datosLogo()));
    // Archivos del kit: principal (A), herramienta (C, con cursor) y ornamental (B, solo tamaños grandes).
    const sets = { principal: logoA, herramienta: logoC, ornamental: logoB };
    for (const [nombre, fn] of Object.entries(sets)) {
        for (const [col, c] of Object.entries(esquemas)) {
            if (nombre === 'herramienta' && col === 'naranja') continue; // el cursor naranja no se ve sobre naranja
            fs.writeFileSync(path.join(RAIZ, 'logo', `${nombre}-${col}.svg`), svg(fn(c)));
        }
    }
    fs.writeFileSync(path.join(RAIZ, 'logo', 'horizontal-negro.svg'), lockup(esquemas.negro));
    fs.writeFileSync(path.join(RAIZ, 'logo', 'horizontal-papel.svg'), lockup(esquemas.papel).replace('<svg ', '<svg style="background:#0e0e10" '));
    fs.writeFileSync(path.join(RAIZ, 'fuente', 'k-gotica.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${K.cx - K.w / 2 - 4} ${K.cy - K.h / 2 - 4} ${K.w + 8} ${K.h + 8}"><path fill="${COL.negro}" fill-rule="evenodd" d="${rutaK(true)}"/></svg>\n`);
    for (const [id, fn] of Object.entries(PROPUESTAS)) {
        for (const [col, c] of Object.entries(esquemas)) fs.writeFileSync(path.join(RAIZ, 'logo/propuestas', `${id}-${col}.svg`), svg(fn(c)));
    }
    return K;
}

module.exports = { PROPUESTAS, esquemas, COL, K, svg, colocarK, rutaK, escribir, rutaSuave };
if (require.main === module) { const k = escribir(); console.log('K: ancho', k.w.toFixed(1), 'alto', k.h.toFixed(1), '· archivos escritos en kit-marca/'); }
