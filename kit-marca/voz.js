'use strict';
// Herramientas para la narración de los reels: detecta las frases de una grabación (por los silencios) para colocarlas en sus escenas.
//   node kit-marca/voz.js analizar <audio.mp3|wav> [silencio-mínimo-en-segundos]
// Devuelve [{ ini, fin }] en segundos. Funciona con cualquier audio que Chrome pueda decodificar (mp3, wav, webm).
const fs = require('node:fs');
const path = require('node:path');

/** Corre en Chrome: decodifica el audio y devuelve los tramos con voz, separados por silencios de al menos `minSil` segundos. */
async function detectar(b64, minSil) {
    const ac = new (window.OfflineAudioContext || window.AudioContext)(1, 1, 44100);
    const bin = atob(b64), bytes = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const buf = await ac.decodeAudioData(bytes.buffer), d = buf.getChannelData(0), sr = buf.sampleRate, ventana = Math.floor(sr * 0.02);
    const rms = []; for (let i = 0; i + ventana <= d.length; i += ventana) { let s = 0; for (let k = 0; k < ventana; k++) s += d[i + k] * d[i + k]; rms.push(Math.sqrt(s / ventana)); }
    const pico = Math.max.apply(null, rms), umbral = pico * 0.06, paso = 0.02, tramos = []; let ini = null, ultimoVoz = null;
    rms.forEach((v, i) => {
        const t = i * paso;
        if (v > umbral) { if (ini === null) ini = t; ultimoVoz = t + paso; }
        else if (ini !== null && t - ultimoVoz >= minSil) { tramos.push({ ini: Math.round(ini * 100) / 100, fin: Math.round(ultimoVoz * 100) / 100 }); ini = null; }
    });
    if (ini !== null) tramos.push({ ini: Math.round(ini * 100) / 100, fin: Math.round(ultimoVoz * 100) / 100 });
    return { duracion: Math.round(buf.duration * 100) / 100, tramos };
}

async function analizar(archivo, minSil = 0.3) {
    const cdp = require('../tests/e2e/cdp.js');
    const b64 = fs.readFileSync(path.resolve(archivo)).toString('base64');
    const b = await cdp.launch({ width: 400, height: 300 });
    try {
        await b.send('Page.navigate', { url: 'about:blank' }); await b.sleep(500);
        return JSON.parse(await b.evaluate('(async()=>JSON.stringify(await (' + detectar.toString() + ')(' + JSON.stringify(b64) + ',' + minSil + ')))()'));
    } finally { b.close(); }
}

/** Reúne los tramos en exactamente n frases cortando en los n-1 silencios más largos. */
function agrupar(tramos, n) {
    if (!n || tramos.length <= n) return tramos;
    const huecos = tramos.slice(1).map((t, i) => ({ i, h: t.ini - tramos[i].fin })).sort((a, b) => b.h - a.h).slice(0, n - 1).map(x => x.i).sort((a, b) => a - b);
    const out = []; let desde = 0; huecos.concat([tramos.length - 1]).forEach(i => { out.push({ ini: tramos[desde].ini, fin: tramos[i].fin }); desde = i + 1; }); return out;
}
module.exports = { analizar, agrupar };
if (require.main === module) {
    const [cmd, archivo, sil, nFrases] = process.argv.slice(2);
    if (cmd !== 'analizar' || !archivo) { console.error('Uso: node kit-marca/voz.js analizar <audio> [silencio-mínimo]'); process.exit(1); }
    analizar(archivo, sil ? parseFloat(sil) : 0.3).then(r => console.log(JSON.stringify(nFrases ? Object.assign(r, { frases: agrupar(r.tramos, parseInt(nFrases, 10)) }) : r)), e => { console.error(e.message); process.exit(1); });
}
