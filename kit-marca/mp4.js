'use strict';
// Empaquetador MP4 mínimo (sin dependencias): une las muestras H.264 y AAC que codifica Chrome (WebCodecs) en un archivo .mp4
// con el índice (moov) al principio, listo para reproducir o subir. Los cuadros se codifican uno a uno con tiempos exactos,
// por eso el video sale fluido sin depender de la velocidad del equipo.
//   muxMp4({ video: { width, height, fps, avcC, muestras: [{ size, key }], bytes }, audio: { sampleRate, canales, asc, muestras: [{ size }], bytes } })

const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b; };
const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
const caja = (tipo, ...partes) => { const cuerpo = Buffer.concat(partes.map(p => (Buffer.isBuffer(p) ? p : Buffer.from(p)))); return Buffer.concat([u32(8 + cuerpo.length), Buffer.from(tipo, 'latin1'), cuerpo]); };
const completa = (tipo, version, flags, ...partes) => caja(tipo, Buffer.from([version, (flags >> 16) & 255, (flags >> 8) & 255, flags & 255]), ...partes);
const MATRIZ = Buffer.concat([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));

/** Agrupa las muestras en trozos de ~1 s para que audio y video queden entrelazados. */
function trozos(muestras, porTrozo) { const out = []; for (let i = 0; i < muestras.length; i += porTrozo) out.push(muestras.slice(i, i + porTrozo)); return out; }
const rle = (lista) => { const out = []; lista.forEach((n, i) => { if (!out.length || out[out.length - 1].n !== n) out.push({ primero: i + 1, n }); }); return out; };

function pista({ id, tipo, timescale, duracionMs, duracionPropia, ancho, alto, stsd, delta, muestras, trozosPorMuestra, offsets, llaves }) {
    const stts = completa('stts', 0, 0, u32(1), u32(muestras.length), u32(delta));
    const stsz = completa('stsz', 0, 0, u32(0), u32(muestras.length), ...muestras.map(m => u32(m.size)));
    const stsc = completa('stsc', 0, 0, u32(rle(trozosPorMuestra).length), ...rle(trozosPorMuestra).flatMap(r => [u32(r.primero), u32(r.n), u32(1)]));
    const stco = completa('stco', 0, 0, u32(offsets.length), ...offsets.map(u32));
    const stss = llaves ? completa('stss', 0, 0, u32(llaves.length), ...llaves.map(u32)) : Buffer.alloc(0);
    const stbl = caja('stbl', stsd, stts, stss, stsc, stsz, stco);
    const dinf = caja('dinf', completa('dref', 0, 0, u32(1), completa('url ', 0, 1)));
    const medio = tipo === 'vide' ? completa('vmhd', 0, 1, u16(0), u16(0), u16(0), u16(0)) : completa('smhd', 0, 0, u16(0), u16(0));
    const minf = caja('minf', medio, dinf, stbl);
    const hdlr = completa('hdlr', 0, 0, u32(0), Buffer.from(tipo, 'latin1'), u32(0), u32(0), u32(0), Buffer.from(tipo === 'vide' ? 'KRON video\0' : 'KRON audio\0'));
    const mdhd = completa('mdhd', 0, 0, u32(0), u32(0), u32(timescale), u32(duracionPropia), u16(0x55c4), u16(0)); // idioma «und»
    const tkhd = completa('tkhd', 0, 3, u32(0), u32(0), u32(id), u32(0), u32(duracionMs), u32(0), u32(0), u16(0), u16(0), u16(tipo === 'soun' ? 0x0100 : 0), u16(0), MATRIZ, u32((ancho || 0) * 0x10000), u32((alto || 0) * 0x10000));
    return caja('trak', tkhd, caja('mdia', mdhd, hdlr, minf));
}

function muxMp4({ video, audio }) {
    const fps = video.fps || 30, nV = video.muestras.length, nA = audio ? audio.muestras.length : 0;
    const durMs = Math.round(nV / fps * 1000);
    // Trozos de ~1 s
    const vTrozos = trozos(video.muestras, fps), aPorTrozo = audio ? Math.round(audio.sampleRate / 1024) : 0, aTrozos = audio ? trozos(audio.muestras, aPorTrozo) : [];
    // Orden en el archivo: trozo de video 1, trozo de audio 1, trozo de video 2, ...
    const orden = []; for (let i = 0; i < Math.max(vTrozos.length, aTrozos.length); i++) { if (vTrozos[i]) orden.push({ p: 'v', i }); if (aTrozos[i]) orden.push({ p: 'a', i }); }

    const construir = (base) => {
        const offV = [], offA = []; let pos = base, vByte = 0, aByte = 0; const partes = [];
        orden.forEach(o => {
            if (o.p === 'v') { offV.push(pos); const n = vTrozos[o.i].reduce((t, m) => t + m.size, 0); partes.push(video.bytes.subarray(vByte, vByte + n)); vByte += n; pos += n; }
            else { offA.push(pos); const n = aTrozos[o.i].reduce((t, m) => t + m.size, 0); partes.push(audio.bytes.subarray(aByte, aByte + n)); aByte += n; pos += n; }
        });
        const llaves = video.muestras.map((m, i) => (m.key ? i + 1 : 0)).filter(Boolean);
        const avc1 = caja('avc1', Buffer.alloc(6), u16(1), u16(0), u16(0), Buffer.alloc(12), u16(video.width), u16(video.height), u32(0x480000), u32(0x480000), u32(0), u16(1), Buffer.alloc(32), u16(0x18), u16(0xffff), caja('avcC', Buffer.from(video.avcC)));
        const trakV = pista({ id: 1, tipo: 'vide', timescale: fps * 1000, duracionMs: durMs, duracionPropia: nV * 1000, ancho: video.width, alto: video.height, stsd: completa('stsd', 0, 0, u32(1), avc1), delta: 1000, muestras: video.muestras, trozosPorMuestra: vTrozos.map(t => t.length), offsets: offV, llaves });
        let trakA = Buffer.alloc(0);
        if (audio) {
            const asc = Buffer.from(audio.asc);
            const esds = completa('esds', 0, 0, Buffer.from([0x03, 23 + asc.length, 0, 1, 0, 0x04, 15 + asc.length, 0x40, 0x15, 0, 0, 0]), u32(audio.bitrate || 192000), u32(audio.bitrate || 192000), Buffer.from([0x05, asc.length]), asc, Buffer.from([0x06, 1, 2]));
            const mp4a = caja('mp4a', Buffer.alloc(6), u16(1), u32(0), u32(0), u16(audio.canales), u16(16), u16(0), u16(0), u32(audio.sampleRate * 0x10000), esds);
            trakA = pista({ id: 2, tipo: 'soun', timescale: audio.sampleRate, duracionMs: Math.round(nA * 1024 / audio.sampleRate * 1000), duracionPropia: nA * 1024, ancho: 0, alto: 0, stsd: completa('stsd', 0, 0, u32(1), mp4a), delta: 1024, muestras: audio.muestras, trozosPorMuestra: aTrozos.map(t => t.length), offsets: offA });
        }
        const mvhd = completa('mvhd', 0, 0, u32(0), u32(0), u32(1000), u32(durMs), u32(0x10000), u16(0x0100), u16(0), u32(0), u32(0), MATRIZ, Buffer.alloc(24), u32(audio ? 3 : 2));
        return { moov: caja('moov', mvhd, trakV, trakA), partes };
    };
    const ftyp = caja('ftyp', 'isom', u32(512), 'isom', 'iso2', 'avc1', 'mp41');
    const tam = construir(0).moov.length; // el tamaño del índice no depende de los desplazamientos
    const { moov, partes } = construir(ftyp.length + tam + 8);
    const datos = Buffer.concat(partes);
    return Buffer.concat([ftyp, moov, u32(8 + datos.length), Buffer.from('mdat', 'latin1'), datos]);
}

module.exports = { muxMp4 };
