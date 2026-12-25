'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { elegirMotivo, MOTIVOS, IDS } = require('../mcp-atelier/lib/figuras.js');

test('cada tema de las placas recibe su figura', () => {
    assert.strictEqual(elegirMotivo('La retícula ordena los márgenes y las columnas'), 'reticula');
    assert.strictEqual(elegirMotivo('Elegir la tipografía: kerning e interlineado'), 'tipografia');
    assert.strictEqual(elegirMotivo('Usamos IA y un buen prompt para explorar'), 'ia');
    assert.strictEqual(elegirMotivo('Primer paso: el brief. Después, la revisión'), 'proceso');
    assert.strictEqual(elegirMotivo('La paleta de color y el acento'), 'color');
    assert.strictEqual(elegirMotivo('Hola'), null);
});

test('los motivos son datos serializables y sus identificadores únicos', () => {
    assert.strictEqual(new Set(IDS).size, MOTIVOS.length);
    assert.doesNotThrow(() => JSON.parse(JSON.stringify(MOTIVOS)));
    for (const m of MOTIVOS) assert.doesNotThrow(() => new RegExp(m.re, 'g'));
});

test('el medidor de píxeles detecta un hueco en medio de la placa (y no cuenta los filetes finos como contenido)', () => {
    const zlib = require('node:zlib');
    const { measurePlate } = require('../mcp-atelier/lib/png-measure.js');
    const W = 100, H = 200;
    const png = (pintar) => {
        const raw = Buffer.alloc((W * 3 + 1) * H, 255);
        for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; for (let x = 0; x < W; x++) if (x >= 20 && x < 80 && pintar(x, y)) { const i = y * (W * 3 + 1) + 1 + x * 3; raw[i] = raw[i + 1] = raw[i + 2] = 20; } }
        const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const out = Buffer.alloc(b.length + 8); out.writeUInt32BE(d.length, 0); b.copy(out, 4); out.writeUInt32BE(zlib.crc32(b), b.length + 4); return out; };
        const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
        return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
    };
    // Contenido arriba (filas 10-40) y abajo (150-190), un filete de 1 fila a mitad: el hueco sigue siendo de ~55 %.
    const hueco = measurePlate(png((x, y) => (y >= 10 && y < 40) || (y >= 150 && y < 190) || y === 100));
    assert.ok(hueco.vacioMedio >= 40, 'vacioMedio ' + hueco.vacioMedio);
    const lleno = measurePlate(png((x, y) => y >= 10 && y < 190));
    assert.strictEqual(lleno.vacioMedio, 0);
});
