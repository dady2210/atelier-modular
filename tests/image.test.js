const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const {
    fitWithin, coverRect, hexToRgbArray, processPixels, crc32, setPngDpi, computeExportScale
} = require('../js/lib/image.js');

test('fitWithin reduce manteniendo la proporción y nunca amplía', () => {
    assert.deepEqual(fitWithin(4000, 3000, 1600), { w: 1600, h: 1200 });
    assert.deepEqual(fitWithin(3000, 4000, 1600), { w: 1200, h: 1600 });
    assert.deepEqual(fitWithin(800, 600, 1600), { w: 800, h: 600 });
    assert.deepEqual(fitWithin(1600, 1600, 1600), { w: 1600, h: 1600 });
});

test('coverRect recorta centrado para llenar el destino', () => {
    // Imagen apaisada 200×100 en destino cuadrado 50×50: se recorta a 100×100 centrado.
    const r = coverRect(200, 100, 50, 50);
    assert.equal(r.sw, 100);
    assert.equal(r.sh, 100);
    assert.equal(r.sx, 50);
    assert.equal(r.sy, 0);
    // Misma proporción: sin recorte.
    const same = coverRect(300, 200, 150, 100);
    assert.deepEqual([same.sx, same.sy, same.sw, same.sh], [0, 0, 300, 200]);
});

test('coverRect aplica punto focal (0..1) y zoom (>=1) dentro de los límites de la imagen', () => {
    const left = coverRect(200, 100, 50, 50, 0, 0.5, 1);
    assert.deepEqual(left, { sx: 0, sy: 0, sw: 100, sh: 100 });
    const right = coverRect(200, 100, 50, 50, 1, 0.5, 1);
    assert.deepEqual(right, { sx: 100, sy: 0, sw: 100, sh: 100 });
    const zoomed = coverRect(200, 100, 50, 50, 1, 1, 2);
    assert.deepEqual(zoomed, { sx: 150, sy: 50, sw: 50, sh: 50 });
    const edge = coverRect(200, 100, 50, 50, 5, -2, 0.4); // fuera de rango: se acotan
    assert.deepEqual(edge, { sx: 100, sy: 0, sw: 100, sh: 100 });
});

test('hexToRgbArray soporta #rgb y #rrggbb', () => {
    assert.deepEqual(hexToRgbArray('#f59e0b'), [245, 158, 11]);
    assert.deepEqual(hexToRgbArray('#fff'), [255, 255, 255]);
});

test('processPixels en modo normal no modifica nada', () => {
    const px = new Uint8ClampedArray([10, 200, 30, 255]);
    processPixels(px, 'normal');
    assert.deepEqual(Array.from(px), [10, 200, 30, 255]);
});

test('processPixels bw produce grises (R=G=B), conserva alfa y sube el contraste', () => {
    const px = new Uint8ClampedArray([200, 60, 60, 128, 40, 40, 200, 255]);
    processPixels(px, 'bw');
    assert.equal(px[0], px[1]); assert.equal(px[1], px[2]);
    assert.equal(px[4], px[5]); assert.equal(px[5], px[6]);
    assert.equal(px[3], 128);
    assert.equal(px[7], 255);
    // gris medio de entrada ~127.5 se mantiene; valores claros se aclaran y oscuros se oscurecen
    const mid = new Uint8ClampedArray([128, 128, 128, 255]);
    processPixels(mid, 'bw');
    assert.ok(Math.abs(mid[0] - 128) <= 2);
    const light = new Uint8ClampedArray([200, 200, 200, 255]);
    processPixels(light, 'bw');
    assert.ok(light[0] > 200);
});

test('processPixels duotone sobre papel blanco multiplica por la tinta', () => {
    const accent = [245, 158, 11];
    const black = new Uint8ClampedArray([0, 0, 0, 255]);
    processPixels(black, 'duotone', accent, false);
    assert.deepEqual(Array.from(black.slice(0, 3)), [0, 0, 0], 'negro se mantiene negro');
    const white = new Uint8ClampedArray([255, 255, 255, 255]);
    processPixels(white, 'duotone', accent, false);
    // blanco * brillo 0.95 * tinta/255
    for (let k = 0; k < 3; k++) assert.ok(Math.abs(white[k] - accent[k] * 0.95) <= 2, `canal ${k}`);
});

test('processPixels duotone sobre papel negro usa screen (el negro adopta la tinta)', () => {
    const accent = [245, 158, 11];
    const black = new Uint8ClampedArray([0, 0, 0, 255]);
    processPixels(black, 'duotone', accent, true);
    assert.deepEqual(Array.from(black.slice(0, 3)), accent);
});

test('crc32 coincide con el valor de referencia de "123456789"', () => {
    assert.equal(crc32(new TextEncoder().encode('123456789')), 0xCBF43926);
});

// PNG mínimo válido de 1×1 px (rojo)
function buildPng(extraChunks = []) {
    const chunk = (type, data) => {
        const out = Buffer.alloc(12 + data.length);
        out.writeUInt32BE(data.length, 0);
        out.write(type, 4, 'ascii');
        data.copy(out, 8);
        const crc = crc32(new Uint8Array(out.subarray(4, 8 + data.length)));
        out.writeUInt32BE(crc, 8 + data.length);
        return out;
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(1, 0); ihdr.writeUInt32BE(1, 4);
    ihdr[8] = 8; ihdr[9] = 2;
    const idat = zlib.deflateSync(Buffer.from([0, 255, 0, 0]));
    return new Uint8Array(Buffer.concat([
        Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
        chunk('IHDR', ihdr), ...extraChunks.map(([t, d]) => chunk(t, d)), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))
    ]));
}

function readChunks(png) {
    const buf = Buffer.from(png);
    const chunks = [];
    let pos = 8;
    while (pos < buf.length) {
        const len = buf.readUInt32BE(pos);
        const type = buf.toString('ascii', pos + 4, pos + 8);
        const data = buf.subarray(pos + 8, pos + 8 + len);
        const crc = buf.readUInt32BE(pos + 8 + len);
        chunks.push({ type, data, crcOk: crc === crc32(new Uint8Array(buf.subarray(pos + 4, pos + 8 + len))) });
        pos += 12 + len;
    }
    return chunks;
}

test('setPngDpi añade un chunk pHYs válido de 300 DPI justo tras IHDR', () => {
    const out = setPngDpi(buildPng(), 300);
    const chunks = readChunks(out);
    assert.deepEqual(chunks.map(c => c.type), ['IHDR', 'pHYs', 'IDAT', 'IEND']);
    assert.ok(chunks.every(c => c.crcOk), 'todos los CRC deben ser válidos');
    const phys = chunks[1].data;
    assert.equal(phys.readUInt32BE(0), 11811);
    assert.equal(phys.readUInt32BE(4), 11811);
    assert.equal(phys[8], 1);
});

test('setPngDpi es idempotente y sustituye un pHYs previo', () => {
    const withOld = buildPng([['pHYs', Buffer.from([0, 0, 0x0B, 0x13, 0, 0, 0x0B, 0x13, 1])]]);
    const once = setPngDpi(withOld, 300);
    const twice = setPngDpi(once, 300);
    assert.deepEqual(Array.from(twice), Array.from(once));
    assert.equal(readChunks(twice).filter(c => c.type === 'pHYs').length, 1);
});

test('setPngDpi deja intacto un archivo que no es PNG', () => {
    const junk = new Uint8Array(64).fill(7);
    assert.equal(setPngDpi(junk, 300), junk);
});

test('computeExportScale: A4 a 300 DPI = 4,1667 y los pliegos enormes se limitan', () => {
    assert.ok(Math.abs(computeExportScale(595, 842) - 300 / 72) < 1e-9);
    const a4w = Math.round(595 * computeExportScale(595, 842));
    const a4h = Math.round(842 * computeExportScale(595, 842));
    assert.deepEqual([a4w, a4h], [2479, 3508], 'A4 a 300 DPI ≈ 2480×3508');
    const big = computeExportScale(5000, 3000, 300, 8000);
    assert.ok(5000 * big <= 8000 + 1e-6);
});
