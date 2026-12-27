'use strict';
// Sonido de KRON sintetizado desde cero (sin muestras ni música de terceros: sin problemas de derechos).
//  · firma: ~3 s. Rasgueo de lápiz, clic de tecla y campanilla (la mano y el código).
//  · pista: 15 s. La firma al principio y un lo-fi suave de 80 BPM (Am9, Fmaj7, Dm9, E7) con crujido de vinilo.
// Uso: node kit-marca/sonido.js
const fs = require('node:fs');
const path = require('node:path');

// Corre DENTRO de Chrome (OfflineAudioContext). Deja el WAV en base64 en window.__wavB64 y devuelve estadísticas.
async function sintetizar(modo, opts) {
    opts = opts || {};
    const SR = 44100, DUR = modo === 'firma' ? 3.4 : (opts.dur || 15);
    const ctx = new OfflineAudioContext(2, Math.round(SR * DUR), SR);
    let sem = modo === 'firma' ? 4242 : 1234;
    const rnd = () => { sem = (sem * 1664525 + 1013904223) >>> 0; return sem / 4294967296; };
    const master = ctx.createGain(); master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor(); master.connect(comp); comp.connect(ctx.destination);
    // Reverberación corta generada (ruido con caída).
    const irLen = Math.round(SR * 1.9), ir = ctx.createBuffer(2, irLen, SR);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < irLen; i++) d[i] = (rnd() * 2 - 1) * Math.pow(1 - i / irLen, 3); }
    const rev = ctx.createConvolver(); rev.buffer = ir;
    const revG = ctx.createGain(); revG.gain.value = 0.3; rev.connect(revG); revG.connect(master);
    const nb = ctx.createBuffer(1, SR * 2, SR);
    { const d = nb.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; }
    const ruido = (t, dur, f0, f1, vol, q, tipo, dest) => {
        const s = ctx.createBufferSource(); s.buffer = nb;
        const f = ctx.createBiquadFilter(); f.type = tipo || 'bandpass';
        f.frequency.setValueAtTime(f0, t); f.frequency.linearRampToValueAtTime(f1, t + dur); f.Q.value = q || 1;
        const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + Math.min(0.01, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        s.connect(f); f.connect(g); g.connect(dest || master); s.start(t, rnd() * 1.4, dur + 0.05);
    };
    const tono = (t, f0, f1, dur, vol, tipo, att, dest, enRev) => {
        const o = ctx.createOscillator(); o.type = tipo || 'sine';
        o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
        const g = ctx.createGain(); g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(vol, t + (att || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g); g.connect(dest || master); if (enRev) g.connect(rev);
        o.start(t); o.stop(t + dur + 0.05);
    };
    // ---- Firma: tres trazos de lápiz, clic de tecla y campanilla (mi y si) ----
    ruido(0.00, 0.19, 2600, 5600, 0.55, 0.8);
    ruido(0.15, 0.16, 5200, 2900, 0.5, 0.8);
    ruido(0.31, 0.22, 3100, 6200, 0.45, 0.8);
    ruido(0.68, 0.045, 2000, 900, 0.8, 2);
    tono(0.68, 190, 55, 0.14, 0.55, 'sine', 0.002);
    [[0.95, 659.25], [1.22, 987.77]].forEach(([t, f]) => {
        tono(t, f, f, 1.7, 0.2, 'sine', 0.004, master, true);
        tono(t, f * 2, f * 2, 1.1, 0.06, 'sine', 0.004, master, true);
        tono(t, f * 3, f * 3, 0.5, 0.025, 'sine', 0.004, master, true);
    });
    if (modo === 'pista') {
        // ---- Cama lo-fi: 80 BPM, 4 compases de 3 s desde t = 2.4 ----
        const beat = 0.75, ini = 2.4;
        const cama = ctx.createGain();
        cama.gain.setValueAtTime(0, ini - 0.4); cama.gain.linearRampToValueAtTime(1, ini + 0.9);
        cama.connect(master); cama.connect(rev);
        const acordes = [
            [110, [220, 261.63, 329.63, 392, 493.88]],
            [87.31, [174.61, 220, 261.63, 329.63]],
            [73.42, [146.83, 174.61, 220, 261.63, 329.63]],
            [82.41, [164.81, 207.65, 246.94, 293.66]]
        ];
        const compases = Math.max(4, Math.floor((DUR - ini - 1.2) / (4 * beat)));
        for (let c = 0; c < compases; c++) {
            const t0 = ini + c * 4 * beat, raiz = acordes[c % 4][0], notas = acordes[c % 4][1];
            const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100; lp.connect(cama);
            notas.forEach((f, k) => { tono(t0 + k * 0.012, f, f, 3.1, 0.045, 'triangle', 0.35, lp); tono(t0, f * 1.004, f * 1.004, 3.1, 0.03, 'sawtooth', 0.4, lp); });
            tono(t0, raiz, raiz, 0.9, 0.34, 'sine', 0.01, cama);
            tono(t0 + 2.5 * beat, raiz, raiz, 0.7, 0.28, 'sine', 0.01, cama);
            // batería: bombo en 1 y 2.5, caja en 2 y 4, hi-hat en corcheas con swing
            tono(t0, 130, 46, 0.22, 0.7, 'sine', 0.002, cama);
            tono(t0 + 2.5 * beat, 130, 46, 0.2, 0.6, 'sine', 0.002, cama);
            [1, 3].forEach(b => ruido(t0 + b * beat, 0.13, 1900, 1500, 0.26, 1.2, 'bandpass', cama));
            for (let h = 0; h < 8; h++) ruido(t0 + h * beat / 2 + (h % 2 ? 0.035 : 0), 0.04, 7500, 7500, h % 2 ? 0.05 : 0.08, 0.7, 'highpass', cama);
        }
        // crujido de vinilo
        for (let t = ini - 0.4; t < DUR - 0.5; t += 0.07 + rnd() * 0.35) ruido(t, 0.007, 4200, 4200, 0.06 + rnd() * 0.07, 0.8, 'bandpass', cama);
        // Efectos de sonido (por ejemplo, uno por transición de un reel): clic de tecla, barrido o campanilla.
        (opts.sfx || []).forEach(function (e) {
            if (e.tipo === 'clic') { ruido(e.t, 0.045, 2000, 900, 0.7, 2); tono(e.t, 190, 55, 0.14, 0.5, 'sine', 0.002); }
            else if (e.tipo === 'toque') ruido(e.t, 0.03, 3600, 2400, 0.12, 3);   // un tic seco y bajito, sin el golpe grave del clic: para acompañar la voz
            else if (e.tipo === 'whoosh') ruido(e.t, 0.34, 500, 4200, 0.38, 0.9);
            else if (e.tipo === 'campana') { [659.25, 987.77].forEach(function (f, k) { tono(e.t + k * 0.22, f, f, 1.5, 0.18, 'sine', 0.004, master, true); tono(e.t + k * 0.22, f * 2, f * 2, 0.9, 0.05, 'sine', 0.004, master, true); }); }
        });
        // Narración opcional (WAV en base64): la música baja mientras se habla.
        if (opts.narracion && opts.narracion.b64) {
            const bin = atob(opts.narracion.b64), bytes = new Uint8Array(bin.length);
            for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
            const nbuf = await ctx.decodeAudioData(bytes.buffer), tn = opts.narracion.t || 0.6;
            // «rate» < 1 baja el tono (y un poco el ritmo); «grave» (dB) refuerza los graves para una voz más cálida sin tocar la velocidad.
            // «colocar»: lista de frases { t, ini, fin } (segundos en el reel y en la grabación) para que cada una caiga en su escena.
            const rate = opts.narracion.rate || 1, lista = opts.narracion.colocar || [{ t: tn, ini: 0, fin: nbuf.duration }];
            lista.forEach(function (c) {
                const dur = (c.fin - c.ini) / rate, ns = ctx.createBufferSource(), ng = ctx.createGain(), bq = ctx.createBiquadFilter();
                ns.buffer = nbuf; ns.playbackRate.value = rate;
                ng.gain.setValueAtTime(0, c.t); ng.gain.linearRampToValueAtTime(1.25, c.t + 0.02); ng.gain.setValueAtTime(1.25, c.t + dur - 0.05); ng.gain.linearRampToValueAtTime(0, c.t + dur + 0.02);
                bq.type = 'lowshelf'; bq.frequency.value = 220; bq.gain.value = opts.narracion.grave || 0; ns.connect(bq); bq.connect(ng); ng.connect(master);
                ns.start(c.t, Math.max(0, c.ini - 0.02), (c.fin - c.ini) + 0.08);
                cama.gain.setTargetAtTime(0.35, Math.max(0, c.t - 0.15), 0.12); cama.gain.setTargetAtTime(1, c.t + dur + 0.15, 0.3);
            });
        }
        master.gain.setValueAtTime(0.9, DUR - 1.6); master.gain.linearRampToValueAtTime(0, DUR - 0.05);
    }
    const buf = await ctx.startRendering();
    // Normalizar a -1 dBFS de pico y medir.
    let pico = 0;
    for (let c = 0; c < 2; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) pico = Math.max(pico, Math.abs(Math.tanh(2.6 * d[i]))); }
    const k = pico > 0 ? 0.891 / pico : 1;
    let ss = 0, n = 0;
    const L = buf.getChannelData(0), R = buf.getChannelData(1), N = L.length, out = new Int16Array(N * 2);
    for (let i = 0; i < N; i++) {
        // Saturación suave (tanh): sube el volumen percibido y da calor de cinta sin recortar.
        const l = Math.max(-1, Math.min(1, Math.tanh(2.6 * L[i]) * k)), r = Math.max(-1, Math.min(1, Math.tanh(2.6 * R[i]) * k));
        out[2 * i] = l * 32767; out[2 * i + 1] = r * 32767; ss += l * l + r * r; n += 2;
    }
    const procesado = new AudioBuffer({ numberOfChannels: 2, length: N, sampleRate: SR });
    { const pl = procesado.getChannelData(0), pr = procesado.getChannelData(1); for (let i = 0; i < N; i++) { pl[i] = out[2 * i] / 32767; pr[i] = out[2 * i + 1] / 32767; } }
    window.__bufFinal = procesado;
    const wav = new DataView(new ArrayBuffer(44 + out.length * 2));
    const w = (o, s) => { for (let i = 0; i < s.length; i++) wav.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); wav.setUint32(4, 36 + out.length * 2, true); w(8, 'WAVEfmt ');
    wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 2, true);
    wav.setUint32(24, SR, true); wav.setUint32(28, SR * 4, true); wav.setUint16(32, 4, true); wav.setUint16(34, 16, true);
    w(36, 'data'); wav.setUint32(40, out.length * 2, true);
    new Int16Array(wav.buffer, 44).set(out);
    const bytes = new Uint8Array(wav.buffer);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    window.__wavB64 = btoa(bin);
    return { segundos: DUR, picoOriginal: Math.round(pico * 1000) / 1000, rmsDb: Math.round(20 * Math.log10(Math.sqrt(ss / n)) * 10) / 10 };
}

module.exports = { sintetizar };

if (require.main === module) {
    const cdp = require('../tests/e2e/cdp.js');
    (async () => {
        fs.mkdirSync(path.join(__dirname, 'sonido'), { recursive: true });
        const b = await cdp.launch({ width: 600, height: 400 });
        await b.send('Page.navigate', { url: 'about:blank' });
        await b.sleep(400);
        for (const [modo, archivo] of [['firma', 'kron-firma-sonora.wav'], ['pista', 'kron-pista-15s.wav']]) {
            const stats = JSON.parse(await b.evaluate('(async()=>JSON.stringify(await (' + sintetizar.toString() + ')(' + JSON.stringify(modo) + ')))()'));
            const len = await b.evaluate('window.__wavB64.length');
            let b64 = '';
            for (let o = 0; o < len; o += 1000000) b64 += await b.evaluate('window.__wavB64.slice(' + o + ', ' + (o + 1000000) + ')');
            const buf = Buffer.from(b64, 'base64');
            fs.writeFileSync(path.join(__dirname, 'sonido', archivo), buf);
            console.log(archivo, JSON.stringify(stats), (buf.length / 1e6).toFixed(2) + ' MB');
        }
        b.close();
    })();
}
