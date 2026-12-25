'use strict';

// Mide la placa ya exportada (píxeles reales), sin dependencias: cuánta hoja queda sin tinta y dónde.
// Sirve de segundo revisor: el de la app mide composición; este mide lo que de verdad se ve.
const zlib = require('node:zlib');

function decodePng(buf) {
    if (!Buffer.isBuffer(buf) || buf.length < 33 || buf.readUInt32BE(0) !== 0x89504e47) throw new Error('No es un PNG.');
    let pos = 8, w = 0, h = 0, depth = 0, color = 0, interlace = 0;
    const idat = [];
    while (pos + 8 <= buf.length) {
        const len = buf.readUInt32BE(pos);
        const type = buf.toString('ascii', pos + 4, pos + 8);
        const data = buf.subarray(pos + 8, pos + 8 + len);
        if (type === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); depth = data[8]; color = data[9]; interlace = data[12]; }
        else if (type === 'IDAT') idat.push(data);
        else if (type === 'IEND') break;
        pos += 12 + len;
    }
    if (depth !== 8 || interlace !== 0 || (color !== 2 && color !== 6)) throw new Error('PNG no soportado (se esperan 8 bits RGB o RGBA sin entrelazado).');
    const bpp = color === 6 ? 4 : 3;
    const stride = w * bpp;
    const raw = zlib.inflateSync(Buffer.concat(idat));
    const out = Buffer.alloc(h * stride);
    for (let y = 0; y < h; y++) {
        const f = raw[y * (stride + 1)];
        const src = y * (stride + 1) + 1;
        const dst = y * stride;
        for (let x = 0; x < stride; x++) {
            const a = x >= bpp ? out[dst + x - bpp] : 0;
            const b = y > 0 ? out[dst - stride + x] : 0;
            const c = x >= bpp && y > 0 ? out[dst - stride + x - bpp] : 0;
            let v = raw[src + x];
            if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1;
            else if (f === 4) { const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
            out[dst + x] = v & 255;
        }
    }
    return { w, h, bpp, px: out };
}

/**
 * Devuelve { tinta, bandas, vacioInferior, vacioSuperior }:
 *  · tinta: fracción de píxeles que se distinguen del fondo del papel.
 *  · bandas: tinta por cada décima parte de la altura.
 *  · vacioInferior / vacioSuperior: % de altura sin tinta contado desde el borde (ignora el 4 % de cada borde, donde van barras y folios).
 */
function measurePlate(pngBuffer) {
    const { w, h, bpp, px } = decodePng(pngBuffer);
    const at = (x, y) => (y * w + x) * bpp;
    // Fondo: el color más frecuente entre una muestra de puntos del borde del papel.
    const votes = new Map();
    const sample = [[0.03, 0.12], [0.97, 0.12], [0.03, 0.5], [0.97, 0.5], [0.03, 0.88], [0.97, 0.88], [0.5, 0.97], [0.5, 0.03]];
    for (const [fx, fy] of sample) { const i = at(Math.floor(fx * (w - 1)), Math.floor(fy * (h - 1))); const k = `${px[i] >> 3},${px[i + 1] >> 3},${px[i + 2] >> 3}`; votes.set(k, (votes.get(k) || 0) + 1); }
    const [bgKey] = [...votes.entries()].sort((a, b) => b[1] - a[1])[0];
    const bg = bgKey.split(',').map(n => (+n << 3) + 4);
    const rowInk = new Array(h).fill(0);
    let total = 0;
    for (let y = 0; y < h; y++) {
        let n = 0;
        for (let x = 0; x < w; x += 2) {
            const i = at(x, y);
            if (Math.abs(px[i] - bg[0]) + Math.abs(px[i + 1] - bg[1]) + Math.abs(px[i + 2] - bg[2]) > 10) n++;
        }
        rowInk[y] = n / Math.ceil(w / 2);
        total += rowInk[y];
    }
    const bands = [];
    for (let b = 0; b < 10; b++) {
        const a = Math.floor(b * h / 10), z = Math.floor((b + 1) * h / 10);
        let s = 0; for (let y = a; y < z; y++) s += rowInk[y];
        bands.push(Math.round((s / (z - a)) * 1000) / 1000);
    }
    const edge = Math.round(h * 0.04);
    const isEmpty = (y) => rowInk[y] < 0.004;
    let bottom = 0; for (let y = h - 1 - edge; y >= edge && isEmpty(y); y--) bottom++;
    let top = 0; for (let y = edge; y < h - edge && isEmpty(y); y++) top++;
    // Hueco en medio: la franja vacía más alta entre dos zonas con contenido. Los filetes finos (menos de 6 filas) no cuentan como contenido.
    let mid = 0, run = 0, seen = false, lastInk = 0;
    for (let y = edge; y < h - edge; y++) {
        let k = 0; while (y + k < h - edge && !isEmpty(y + k)) k++;
        if (k >= 6) { if (seen && run > mid) mid = run; seen = true; run = 0; y += k - 1; } else if (seen) run++;
    }
    return { ancho: w, alto: h, vacioMedio: Math.round(mid / h * 100), tinta: Math.round((total / h) * 1000) / 1000, bandas: bands, vacioInferior: Math.round(bottom / h * 100), vacioSuperior: Math.round(top / h * 100) };
}

/** Avisos legibles a partir de la medición (vacío = nada que avisar). */
function plateWarnings(m, numero) {
    const out = [];
    if (m.vacioInferior >= 18) out.push(`Placa ${numero}: el ${m.vacioInferior}% inferior de la hoja está vacío.`);
    if (m.vacioSuperior >= 25) out.push(`Placa ${numero}: el ${m.vacioSuperior}% superior de la hoja está vacío.`);
    if (m.vacioMedio >= 30) out.push(`Placa ${numero}: hay un hueco de ${m.vacioMedio}% de la altura en medio de la hoja.`);
    if (m.tinta < 0.04) out.push(`Placa ${numero}: casi no hay contenido visible (${Math.round(m.tinta * 100)}% de la hoja).`);
    return out;
}

module.exports = { decodePng, measurePlate, plateWarnings };
