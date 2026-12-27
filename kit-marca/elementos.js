'use strict';
// Biblioteca de elementos gráficos de KRON (vectores SVG en los colores de la marca). Son los mismos que usa el collage de Atelier.
// Uso: node kit-marca/elementos.js
const fs = require('node:fs');
const path = require('node:path');
const { COL } = require('./generar.js');

const RAIZ = __dirname;
const f = (v) => Math.round(v * 10) / 10;
let sem = 7;
const rnd = () => { sem = (sem + 0x6D2B79F5) | 0; let t = Math.imul(sem ^ (sem >>> 15), 1 | sem); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

const envolver = (inner, vb = '0 0 400 400') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" width="400" height="${vb.split(' ')[3]}">${inner}</svg>\n`;

function mancha(color, k = 9, r = 150) {
    const pts = Array.from({ length: k }, (_, a) => { const ang = (a / k) * Math.PI * 2, rr = r * (0.78 + rnd() * 0.42); return [200 + Math.cos(ang) * rr, 200 + Math.sin(ang) * rr]; });
    const med = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const ini = med(pts[k - 1], pts[0]);
    let d = `M${f(ini[0])} ${f(ini[1])}`;
    for (let a = 0; a < k; a++) { const m = med(pts[a], pts[(a + 1) % k]); d += `Q${f(pts[a][0])} ${f(pts[a][1])} ${f(m[0])} ${f(m[1])}`; }
    return envolver(`<path fill="${color}" d="${d}Z"/>`);
}
function garabato(color) {
    let d = '';
    for (let x = 20; x <= 380; x += 6) d += (x === 20 ? 'M' : 'L') + x + ' ' + f(200 + Math.sin(((x - 20) / 90) * Math.PI * 2) * 34);
    return envolver(`<path fill="none" stroke="${color}" stroke-width="16" stroke-linecap="round" d="${d}"/>`);
}
const asterisco = (color) => envolver([0, 1, 2, 3].map(a => { const t = (a / 4) * Math.PI; return `<line x1="${f(200 - Math.cos(t) * 140)}" y1="${f(200 - Math.sin(t) * 140)}" x2="${f(200 + Math.cos(t) * 140)}" y2="${f(200 + Math.sin(t) * 140)}" stroke="${color}" stroke-width="30" stroke-linecap="round"/>`; }).join(''));
const flecha = (color) => envolver(`<path fill="none" stroke="${color}" stroke-width="26" stroke-linecap="round" stroke-linejoin="round" d="M40 200H350M250 110L350 200L250 290"/>`);
const registro = (color) => envolver(`<g fill="none" stroke="${color}" stroke-width="8"><circle cx="200" cy="200" r="78"/><path d="M40 200H360M200 40V360"/></g>`);
const cursor = (color) => envolver(`<rect x="60" y="150" width="280" height="100" fill="${color}"/>`);
const barras = (color) => envolver(`<g fill="none" stroke="${color}" stroke-width="30" stroke-linecap="round"><path d="M120 330L210 70M230 330L320 70"/></g>`);
function puntos(color) {
    let c = '';
    for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) { const r = 12 * (1 - i / 14); if (r > 1.4) c += `<circle cx="${20 + i * 27}" cy="${20 + j * 27}" r="${f(r)}" fill="${color}"/>`; }
    return envolver(c);
}
const rejilla = (color) => envolver(`<g stroke="${color}" stroke-width="2">${Array.from({ length: 9 }, (_, i) => `<path d="M${i * 50} 0V400M0 ${i * 50}H400"/>`).join('')}</g>`);
// Marca de esquina: cuatro ángulos de corchete que enmarcan una pieza (sustituye a las cruces de registro).
const esquinas = (color) => envolver(`<g fill="none" stroke="${color}" stroke-width="14" stroke-linecap="square"><path d="M30 100V30H100M300 30H370V100M370 300V370H300M100 370H30V300"/></g>`);
const sello = (fondo, tinta, K) => envolver(`<circle cx="200" cy="200" r="190" fill="${fondo}"/>${K}`);

function escribir() {
    const dir = path.join(RAIZ, 'elementos');
    fs.mkdirSync(dir, { recursive: true });
    const archivos = {
        'asterisco-naranja': asterisco(COL.naranja), 'asterisco-papel': asterisco(COL.papel),
        'mancha-naranja': mancha(COL.naranja), 'mancha-negro': mancha(COL.negro, 8, 160), 'mancha-papel': mancha(COL.papel, 10, 150), 'mancha-dorado': mancha(COL.dorado, 9, 140), 'mancha-cian': mancha(COL.cian, 9, 140),
        'garabato-papel': garabato(COL.papel), 'garabato-naranja': garabato(COL.naranja), 'garabato-negro': garabato(COL.negro),
        'flecha-papel': flecha(COL.papel), 'flecha-negro': flecha(COL.negro),
        'registro-papel': registro(COL.papel), 'registro-negro': registro(COL.negro),
        'cursor-naranja': cursor(COL.naranja), 'barras-naranja': barras(COL.naranja),
        'puntos-semitono-naranja': puntos(COL.naranja), 'puntos-semitono-papel': puntos(COL.papel),
        'rejilla-papel': rejilla('rgba(241,238,230,0.35)'), 'rejilla-negro': rejilla('rgba(14,14,16,0.3)'),
        'esquinas-corchete-papel': esquinas(COL.papel), 'esquinas-corchete-naranja': esquinas(COL.naranja)
    };
    Object.assign(archivos, require('./elementos-mas.js')({ envolver, COL, rnd }));
    for (const [n, s] of Object.entries(archivos)) fs.writeFileSync(path.join(dir, n + '.svg'), s);
    return Object.keys(archivos).length;
}
module.exports = { escribir, envolver, sello };
if (require.main === module) console.log(escribir(), 'elementos escritos en kit-marca/elementos/');
