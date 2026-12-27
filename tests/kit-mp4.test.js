'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { muxMp4 } = require('../kit-marca/mp4.js');

// Lee las cajas de primer nivel y busca una caja anidada por ruta.
const cajas = (buf, ini = 0, fin = buf.length) => { const out = []; let p = ini; while (p + 8 <= fin) { const n = buf.readUInt32BE(p); out.push({ tipo: buf.toString('latin1', p + 4, p + 8), ini: p, fin: p + n }); p += n; } return out; };
const hijo = (buf, c, tipo, saltar = 8) => cajas(buf, c.ini + saltar, c.fin).find(x => x.tipo === tipo);

test('el empaquetador MP4 arma ftyp, moov al principio y mdat con todas las muestras', () => {
    const fps = 30, nV = 65, nA = 100;
    const vm = Array.from({ length: nV }, (_, i) => ({ size: 10 + (i % 5), key: i % 30 === 0 })), am = Array.from({ length: nA }, () => ({ size: 7 }));
    const vb = Buffer.alloc(vm.reduce((t, m) => t + m.size, 0), 1), ab = Buffer.alloc(nA * 7, 2);
    const mp4 = muxMp4({ video: { width: 1080, height: 1920, fps, avcC: [1, 100, 0, 40, 255, 225, 0, 0, 1, 0, 0], muestras: vm, bytes: vb }, audio: { sampleRate: 48000, canales: 2, asc: [17, 144], muestras: am, bytes: ab } });
    const top = cajas(mp4);
    assert.deepEqual(top.map(c => c.tipo), ['ftyp', 'moov', 'mdat']);
    assert.equal(top[2].fin - top[2].ini - 8, vb.length + ab.length, 'mdat contiene todas las muestras');
    const moov = top[1], trak = cajas(mp4, moov.ini + 8, moov.fin).filter(c => c.tipo === 'trak');
    assert.equal(trak.length, 2);
    const stbl = (t) => hijo(mp4, hijo(mp4, hijo(mp4, hijo(mp4, t, 'mdia'), 'minf'), 'stbl'), 'stbl');
    const vstbl = hijo(mp4, hijo(mp4, hijo(mp4, trak[0], 'mdia'), 'minf'), 'stbl');
    const stsz = hijo(mp4, vstbl, 'stsz'), n = mp4.readUInt32BE(stsz.ini + 8 + 8);
    assert.equal(n, nV, 'una entrada de tamaño por cuadro');
    // Los desplazamientos apuntan dentro del mdat
    const stco = hijo(mp4, vstbl, 'stco'), primero = mp4.readUInt32BE(stco.ini + 8 + 8);
    assert.ok(primero >= top[2].ini + 8 && primero < top[2].fin);
});
