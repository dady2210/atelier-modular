const test = require('node:test');
const assert = require('node:assert/strict');
const zlib = require('node:zlib');
const { buildZip, zipCrc32, safeZipName } = require('../js/lib/zip.js');

/** Lector mínimo del ZIP generado: recorre el directorio central y comprueba cada entrada contra su cabecera local. */
function readZip(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const endAt = bytes.length - 22;
    assert.equal(view.getUint32(endAt, true), 0x06054b50, 'fin de directorio');
    const count = view.getUint16(endAt + 10, true);
    let pos = view.getUint32(endAt + 16, true);
    const files = [];
    for (let i = 0; i < count; i++) {
        assert.equal(view.getUint32(pos, true), 0x02014b50);
        const crc = view.getUint32(pos + 16, true), size = view.getUint32(pos + 24, true);
        const nameLen = view.getUint16(pos + 28, true), offset = view.getUint32(pos + 42, true);
        const name = new TextDecoder().decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
        assert.equal(view.getUint32(offset, true), 0x04034b50);
        const localNameLen = view.getUint16(offset + 26, true);
        const data = bytes.subarray(offset + 30 + localNameLen, offset + 30 + localNameLen + size);
        files.push({ name, crc, data });
        pos += 46 + nameLen;
    }
    return files;
}

test('zipCrc32 coincide con el de zlib', () => {
    const data = new TextEncoder().encode('Atelier Modular · fanzine ñ');
    assert.equal(zipCrc32(data), zlib.crc32(Buffer.from(data)));
    assert.equal(zipCrc32(new Uint8Array(0)), 0);
});

test('buildZip: las entradas se leen de vuelta con su contenido y su CRC', () => {
    const a = new Uint8Array([1, 2, 3, 4, 5]);
    const b = new TextEncoder().encode('%PDF-1.7 contenido de prueba');
    const files = readZip(buildZip([{ name: 'pieza-final.pdf', bytes: a }, { name: 'informe ñ.pdf', bytes: b }]));
    assert.deepEqual(files.map(f => f.name), ['pieza-final.pdf', 'informe ñ.pdf']);
    assert.deepEqual([...files[0].data], [...a]);
    assert.equal(Buffer.from(files[1].data).toString(), '%PDF-1.7 contenido de prueba');
    files.forEach(f => assert.equal(f.crc, zlib.crc32(Buffer.from(f.data))));
});

test('buildZip: zip vacío válido y nombres repetidos o peligrosos', () => {
    assert.equal(readZip(buildZip([])).length, 0);
    const files = readZip(buildZip([{ name: '../../x.pdf', bytes: new Uint8Array(1) }, { name: 'a.pdf', bytes: new Uint8Array(1) }, { name: 'a.pdf', bytes: new Uint8Array(1) }]));
    assert.deepEqual(files.map(f => f.name), ['..-..-x.pdf'.replace(/^\.+/, ''), 'a.pdf', 'a-2.pdf']);
    assert.equal(safeZipName('a/b' + String.fromCharCode(92) + 'c:d.pdf'), 'a-b-c-d.pdf');
    assert.equal(safeZipName('   '), 'archivo');
});
