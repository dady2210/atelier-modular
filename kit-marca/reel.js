'use strict';
// Reels animados de KRON (1080×1920, 30 fps) a partir de un guion JSON. Todo se dibuja en un canvas de Chrome sin pantalla, con los
// colores, el logo y los elementos de la marca, y se graba a MP4 (H.264 + AAC) junto con el sonido sintetizado (firma, pista y efectos).
//   node kit-marca/reel.js <guion.json> <salida.mp4> [--narracion voz.wav] [--narracion-t 1.2]
// Zonas seguras de Reels: arriba ~270 px y abajo ~670 px los tapa la interfaz de Instagram; el contenido vive entre y = 280 y 1250.
const fs = require('node:fs');
const path = require('node:path');

const RAIZ = path.resolve(__dirname, '..');
const mime = (f) => (/[.]png$/i.test(f) ? 'image/png' : 'image/jpeg');
const dataUrl = (f) => `data:${mime(f)};base64,${fs.readFileSync(path.resolve(RAIZ, f)).toString('base64')}`;

const TRANSICIONES = ['barra', 'iris', 'persianas', 'cuna', 'glitch', 'cuadricula', 'zoom'];
/** Tiempos de cada escena y de los efectos de sonido que las acompañan. */
function planificar(guion) {
    let t = 0;
    const escenas = guion.escenas.map(e => { const x = Object.assign({}, e, { t0: t }); t += e.dur; return x; });
    const sfx = [];
    // Familia de transiciones: la misma gramática (color de marca, 0,44 s, corte en el medio) con formas distintas.
    // Cada escena entra con la que le corresponde por su tipo; si coincide con la anterior, se pasa a la siguiente de la familia.
    const porTipo = { titulo: 'persianas', imagen: 'barra', barrido: 'cuna', revelar: 'glitch', cierre: 'iris', palabras: 'zoom', interfaz: 'cuna', cifras: 'cuadricula', collage: 'cuadricula', construccion: 'iris' };
    escenas.forEach((e, i) => {
        if (i > 0) {
            let n = e.transicion || porTipo[e.tipo] || 'barra';
            if (!e.transicion && n === escenas[i - 1].trans) n = TRANSICIONES[(TRANSICIONES.indexOf(n) + 1) % TRANSICIONES.length];
            e.trans = n;
        }
        if (i > 0) { sfx.push({ t: Math.max(0, e.t0 - 0.2), tipo: 'whoosh' }); sfx.push({ t: e.t0 + 0.12, tipo: 'clic' }); }
        if (e.tipo === 'revelar') sfx.push({ t: e.t0 + 0.5, tipo: 'campana' });
        if (e.tipo === 'palabras') { const n = e.palabras.split(/\s+/).filter(Boolean).length, paso = Math.max(0.14, (e.dur - 0.8) / n); for (let k = 0; k < n; k += 2) sfx.push({ t: e.t0 + 0.12 + k * paso, tipo: 'clic' }); }
        if (e.tipo === 'interfaz') (e.cursor || []).filter(c => c.click).forEach(c => sfx.push({ t: e.t0 + c.t, tipo: 'clic' }));
        if (e.tipo === 'tira') sfx.push({ t: e.t0 + 0.8, tipo: 'whoosh' });
        if (e.tipo === 'movil') (e.pasos || []).forEach(p => { if (p.toque) sfx.push({ t: e.t0 + p.t - 0.22, tipo: 'toque' }); });
        if (e.tipo === 'construccion') { sfx.push({ t: e.t0 + 0.15, tipo: 'whoosh' }); (e.clics || []).forEach(c => sfx.push({ t: e.t0 + c, tipo: e.toques ? 'toque' : 'clic' })); }
        if (e.tipo === 'secuencia') { const n = (e.imagenes || []).length; for (let k = 1; k < n; k++) if (e.etapas && e.etapas[k] !== e.etapas[k - 1]) sfx.push({ t: e.t0 + 0.5 + (e.dur - 1.1) * (k - 0.5) / (n - 1), tipo: 'clic' }); }
        if (e.tipo === 'collage') (e.imagenes || []).forEach((_, k) => sfx.push({ t: e.t0 + 0.2 + k * 0.28, tipo: 'whoosh' }));
    });
    // Voz grabada (guion.narracion): cada frase cae al inicio de su escena (o en el instante `t` de su locución, si la escena lleva varias
    // en `locuciones`) y sus tiempos reales mandan sobre los estimados.
    const nar = guion.narracion, items = [];
    escenas.forEach(e => { (e.locuciones || (e.locucion ? [{ texto: e.locucion }] : [])).forEach(l => items.push({ e, l })); });
    if (nar && nar.frases) items.forEach((it, k) => { const fr = nar.frases[k]; if (!fr) return; const rate = nar.rate || 1; it.l.voz = { t: it.e.t0 + (it.l.t === undefined ? (nar.margen === undefined ? 0.3 : nar.margen) : it.l.t), ini: fr.ini, fin: fr.fin, dur: (fr.fin - fr.ini) / rate }; });
    // Subtítulos: cada palabra del texto de locución recibe su tiempo según su largo; se muestran en páginas de hasta 3 palabras.
    escenas.forEach(e => {
        if (e.tipo === 'palabras') return;
        const ls = e.locuciones || (e.locucion ? [{ texto: e.locucion }] : []); if (!ls.length) return;
        let pagina = 0; e.tokens = [];
        ls.forEach(l => {
            const pal = l.texto.split(/\s+/).filter(Boolean), peso = pal.map(w => w.replace(/[^\p{L}\p{N}]/gu, '').length + 2), tot = peso.reduce((a, b) => a + b, 0);
            const ini = l.voz ? l.voz.t : e.t0 + 0.3, fin = l.voz ? l.voz.t + l.voz.dur : e.t0 + e.dur - 0.25; let acc = 0, n = 0;
            pal.forEach((w, i) => {
                const a = ini + (fin - ini) * acc / tot; acc += peso[i];
                e.tokens.push({ texto: w, t0: a, t1: ini + (fin - ini) * acc / tot, pagina }); n++;
                if (n >= 3 || /[.,?!;:]$/.test(w)) { pagina++; n = 0; }
            });
            if (n) pagina++;
        });
    });
    return { escenas, dur: t, sfx, colocar: items.filter(x => x.l.voz).map(x => ({ t: x.l.voz.t, ini: x.l.voz.ini, fin: x.l.voz.fin })) };
}
/** Subtítulos en formato SRT a partir de los mismos tiempos (para web y accesibilidad). */
function srt(plan) {
    const ts = (x) => { const ms = Math.round(x * 1000), p = (n, l = 2) => String(n).padStart(l, '0'); return p(Math.floor(ms / 3600000)) + ':' + p(Math.floor(ms / 60000) % 60) + ':' + p(Math.floor(ms / 1000) % 60) + ',' + p(ms % 1000, 3); };
    const out = []; plan.escenas.forEach(e => { if (!e.tokens) return; const pag = {}; e.tokens.forEach(k => { (pag[k.pagina] = pag[k.pagina] || []).push(k); }); Object.values(pag).forEach(ks => out.push(ts(ks[0].t0) + ' --> ' + ts(ks[ks.length - 1].t1) + '\n' + ks.map(k => k.texto).join(' '))); });
    return out.map((b, i) => (i + 1) + '\n' + b).join('\n\n') + '\n';
}

// Corre DENTRO de Chrome: dibuja el reel en función del tiempo t (segundos).
function animacion(DATOS) {
    const W = 1080, H = 1920;
    const NEGRO = '#0e0e10', PAPEL = '#f1eee6', NARANJA = '#f26a21', DORADO = '#e0a526', CIAN = '#21a08a';
    const cv = document.getElementById('c'), g = cv.getContext('2d');
    const imgs = {};
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), c01 = (x) => clamp(x, 0, 1);
    // Lenguaje de movimiento KRON: entradas ease-out-expo, movimientos in-out, salidas ease-in y un solo rebote de marca (rebote).
    const bez = (x1, y1, x2, y2) => {
        const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx, cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by;
        const X = (t) => ((ax * t + bx) * t + cx) * t, Y = (t) => ((ay * t + by) * t + cy) * t;
        return (x) => { x = c01(x); if (x === 0 || x === 1) return x; let t = x; for (let i = 0; i < 10; i++) { const d = (3 * ax * t + 2 * bx) * t + cx, e = X(t) - x; if (Math.abs(e) < 1e-5 || Math.abs(d) < 1e-6) break; t -= e / d; } return Y(c01(t)); };
    };
    const sal = bez(0.16, 1, 0.3, 1), entra = bez(0.65, 0, 0.35, 1), sale = bez(0.7, 0, 0.84, 0);
    const rebote = (x) => { x = c01(x); const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
    const escrito = (txt, p) => txt.slice(0, Math.ceil(txt.length * c01(p)));
    const fuente = (peso, px, mono) => { g.font = peso + ' ' + px + 'px ' + (mono ? "'JetBrains Mono', ui-monospace, monospace" : "Inter, Helvetica, Arial, sans-serif"); };

    // Manchas orgánicas con semilla fija (la misma forma en cada fotograma).
    let sem = 7; const rnd = () => { sem = (sem + 0x6D2B79F5) | 0; let t = Math.imul(sem ^ (sem >>> 15), 1 | sem); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const forma = Array.from({ length: 9 }, (_, a) => ({ ang: (a / 9) * Math.PI * 2, k: 0.78 + rnd() * 0.42 }));
    const mancha = (cx, cy, r, color, giro) => {
        const pts = forma.map(f => [cx + Math.cos(f.ang + (giro || 0)) * r * f.k, cy + Math.sin(f.ang + (giro || 0)) * r * f.k]), n = pts.length;
        const med = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], ini = med(pts[n - 1], pts[0]);
        g.fillStyle = color; g.beginPath(); g.moveTo(ini[0], ini[1]);
        for (let i = 0; i < n; i++) { const m = med(pts[i], pts[(i + 1) % n]); g.quadraticCurveTo(pts[i][0], pts[i][1], m[0], m[1]); }
        g.closePath(); g.fill();
    };
    const asterisco = (cx, cy, r, color, giro, lw) => { g.strokeStyle = color; g.lineWidth = lw || 12; g.lineCap = 'round'; for (let a = 0; a < 4; a++) { const t = (a / 4) * Math.PI + (giro || 0); g.beginPath(); g.moveTo(cx - Math.cos(t) * r, cy - Math.sin(t) * r); g.lineTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r); g.stroke(); } };
    // Esquinas de corchete que se dibujan solas (p de 0 a 1).
    const esquinas = (x0, y0, x1, y1, p, color) => {
        const l = 84; g.strokeStyle = color; g.lineWidth = 12; g.lineCap = 'square';
        const lado = (ax, ay, bx, by, cx, cy) => { const a = c01(p * 2) , b = c01(p * 2 - 1); g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + (bx - ax) * a, ay + (by - ay) * a); if (b > 0) g.lineTo(bx + (cx - bx) * b, by + (cy - by) * b); g.stroke(); };
        lado(x0 + l, y0, x0, y0, x0, y0 + l); lado(x1 - l, y0, x1, y0, x1, y0 + l); lado(x0 + l, y1, x0, y1, x0, y1 - l); lado(x1 - l, y1, x1, y1, x1, y1 - l);
    };
    // Logo [K] del kit (corchetes + K gótica trazada).
    const logo = (cx, cy, tam, color) => {
        const L = DATOS.logo, t = L.kTransform, p = new Path2D(L.brackets);
        p.addPath(new Path2D(L.k), new DOMMatrix().translate(t.tx, t.ty).scale(t.s, t.s).translate(-t.cx, -t.cy));
        g.save(); g.translate(cx - tam / 2, cy - tam / 2); g.scale(tam / L.vb, tam / L.vb); g.fillStyle = color; g.fill(p, 'evenodd'); g.restore();
    };
    const sello = (cx, cy, r, aparece) => { const s = rebote(aparece); if (s <= 0) return; g.save(); g.translate(cx, cy); g.scale(s, s); g.fillStyle = DORADO; g.beginPath(); g.arc(0, 0, r, 0, 7); g.fill(); logo(0, 0, r * 1.7, NEGRO); g.restore(); };
    const texto = (lineas, x, y, px, p, color, interlinea) => {
        fuente(800, px); g.fillStyle = color; g.textBaseline = 'alphabetic'; g.letterSpacing = (-px * 0.02) + 'px';
        const total = lineas.join('').length; let usados = Math.ceil(total * c01(p)), yy = y, ult = { x, y };
        lineas.forEach((ln) => { const mostrar = ln.slice(0, Math.max(0, usados)); usados -= ln.length; g.fillText(mostrar, x, yy); ult = { x: x + g.measureText(mostrar).width, y: yy }; yy += interlinea || px * 1.02; });
        g.letterSpacing = '0px'; return ult;
    };
    const cursor = (pos, px, t, color) => { if (Math.floor(t * 2.4) % 2 === 0) { g.fillStyle = color || NARANJA; g.fillRect(pos.x + px * 0.06, pos.y - px * 0.1, px * 0.5, px * 0.11); } };
    const etiqueta = (txt, x, y, px, color) => { fuente(700, px, true); g.fillStyle = color || PAPEL; g.letterSpacing = (px * 0.1) + 'px'; g.fillText(txt, x, y); g.letterSpacing = '0px'; };
    // Imagen recortada a «cover» dentro de un marco, con zoom lento.
    const enMarco = (img, x, y, w, h, zoom, pos) => {
        g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
        const r = Math.max(w / img.naturalWidth, h / img.naturalHeight) * zoom, dw = img.naturalWidth * r, dh = img.naturalHeight * r;
        g.drawImage(img, x + (w - dw) / 2, y + (h - dh) * (pos === undefined ? 0.5 : pos), dw, dh); g.restore();
    };
    const MARCO = { x: 90, y: 560, w: 810, h: 560 };

    function escenaTitulo(e, ls, d) {
        mancha(780, 1360, 430 * sal(ls / 0.8), NARANJA, ls * 0.15);
        esquinas(70, 340, 1010, 1240, sal(ls / 1.2), NARANJA);
        etiqueta(e.etiqueta || 'NUEVO REEL', 120, 410, 34, PAPEL);
        const pos = texto(e.titulo.split('\n'), 120, 560, 118, (ls - 0.5) / (d - 1.3), PAPEL, 124);
        if (ls < d - 0.4) cursor(pos, 118, ls);
        sello(850, 360, 78, (ls - (d - 0.9)) / 0.6);
        asterisco(180, 1130, 70, DORADO, ls * 1.6, 14);
    }
    function escenaImagen(e, ls, d, idx, total) {
        const img = imgs[e.imagen];
        mancha(980, 1180, 360, NARANJA, ls * 0.2);
        etiqueta(('0' + (idx + 1)).slice(-2) + ' / ' + ('0' + total).slice(-2), 90, 350, 30, PAPEL);
        const pos = texto([e.titulo], 90, 470, 88, ls / 0.55, PAPEL);
        if (ls < d - 0.5) cursor(pos, 88, ls);
        const reveal = sal(ls / 0.5), zoom = 1 + 0.07 * (ls / d);
        g.save(); g.fillStyle = PAPEL; g.fillRect(MARCO.x - 8, MARCO.y - 8, MARCO.w + 16, MARCO.h + 16); g.restore();
        g.save(); g.beginPath(); g.rect(MARCO.x, MARCO.y, MARCO.w * reveal, MARCO.h); g.clip();
        if (e.ajuste === 'contener') { g.fillStyle = NEGRO; g.fillRect(MARCO.x, MARCO.y, MARCO.w, MARCO.h); const r = Math.min(MARCO.w / img.naturalWidth, MARCO.h / img.naturalHeight) * 0.96 * (1 + 0.03 * (ls / d)); g.drawImage(img, MARCO.x + (MARCO.w - img.naturalWidth * r) / 2, MARCO.y + (MARCO.h - img.naturalHeight * r) / 2, img.naturalWidth * r, img.naturalHeight * r); }
        else enMarco(img, MARCO.x, MARCO.y, MARCO.w, MARCO.h, zoom, e.pos);
        g.restore();
        if (reveal < 1) { g.fillStyle = NARANJA; g.fillRect(MARCO.x + MARCO.w * reveal - 14, MARCO.y - 8, 28, MARCO.h + 16); }
        esquinas(MARCO.x - 40, MARCO.y - 40, MARCO.x + MARCO.w + 40, MARCO.y + MARCO.h + 40, sal((ls - 0.1) / 0.6), NARANJA);
    }
    function escenaBarrido(e, ls, d, idx, total) {
        const a = imgs[e.imagen], b = imgs[e.imagen2];
        mancha(980, 1180, 360, NARANJA, ls * 0.2);
        etiqueta(('0' + (idx + 1)).slice(-2) + ' / ' + ('0' + total).slice(-2), 90, 350, 30, PAPEL);
        const pos = texto([e.titulo], 90, 470, 88, ls / 0.55, PAPEL);
        if (ls < d - 0.5) cursor(pos, 88, ls);
        const k = entra((ls - 0.5) / (d - 0.9));
        g.fillStyle = PAPEL; g.fillRect(MARCO.x - 8, MARCO.y - 8, MARCO.w + 16, MARCO.h + 16);
        enMarco(a, MARCO.x, MARCO.y, MARCO.w, MARCO.h, 1.03, e.pos);
        g.save(); g.beginPath(); g.rect(MARCO.x, MARCO.y, MARCO.w * k, MARCO.h); g.clip(); enMarco(b, MARCO.x, MARCO.y, MARCO.w, MARCO.h, 1.03, e.pos); g.restore();
        if (k > 0.01 && k < 0.99) { g.fillStyle = NARANJA; g.fillRect(MARCO.x + MARCO.w * k - 8, MARCO.y - 8, 16, MARCO.h + 16); }
        esquinas(MARCO.x - 40, MARCO.y - 40, MARCO.x + MARCO.w + 40, MARCO.y + MARCO.h + 40, 1, NARANJA);
    }
    function escenaRevelar(e, ls, d) {
        const img = imgs[e.imagen], s = (0.88 + 0.12 * rebote(ls / 0.7)) * 0.86;
        mancha(540, 800, 600 * sal(ls / 0.6), NARANJA, ls * 0.3);
        g.save(); g.translate(540, 690); g.scale(s, s); g.globalAlpha = c01(ls / 0.25);
        g.fillStyle = PAPEL; g.fillRect(-445, -400, 890, 800); enMarco(img, -437, -392, 874, 784, 1 + 0.04 * (ls / d), 0.5); g.restore();
        asterisco(150, 400, 64, DORADO, ls * 1.8, 14); asterisco(930, 1050, 64, PAPEL, -ls * 1.8, 14);
        fuente(800, 80); const tw = g.measureText(e.titulo).width; g.fillStyle = NEGRO; g.fillRect(70, 1130 - 82, (tw + 40) * sal((ls - 0.3) / 0.4), 108);
        const pos = texto([e.titulo], 90, 1130, 80, (ls - 0.4) / 0.8, PAPEL); if (ls < d - 0.3) cursor(pos, 80, ls);
    }
    function escenaCierre(e, ls, d) {
        mancha(900, 1470, 340 * sal(ls / 0.7), NARANJA, ls * 0.2);
        esquinas(70, 340, 1010, 1240, sal(ls / 0.9), NARANJA);
        const pos = texto(e.titulo.split('\n'), 110, 520, 96, (ls - 0.3) / (d - 1.5), PAPEL, 102);
        if (ls < d - 0.3) cursor(pos, 96, ls);
        sello(220, 1020, 105, (ls - 1.1) / 0.6);
        etiqueta(e.cuenta || '@KRONSTUDIO.AR', 370, 1010, 36, PAPEL);
        etiqueta(e.cta || 'GUARDALO', 370, 1066, 24, NARANJA);
    }
    // ---- Movimiento v2: fondo vivo, tipografía cinética, cámara sobre capturas, cifras y collage ----
    function fondoVivo(t) {
        g.save(); g.fillStyle = 'rgba(241,238,230,0.09)';
        const paso = 60, ox = (t * 22) % paso, oy = (t * 12) % paso;
        for (let y = -paso + oy; y < H; y += paso) for (let x = -paso + ox; x < W; x += paso) g.fillRect(x, y, 4, 4);
        g.restore();
        asterisco(985, 320, 44, 'rgba(224,165,38,0.6)', t * 0.9, 8); asterisco(70, 1270, 34, 'rgba(242,106,33,0.6)', -t * 1.1, 8);
    }
    const mezcla = (a, b, k) => a + (b - a) * k;
    function escenaPalabras(e, ls, d) {
        const px = e.px || 128, lineas = e.palabras.split('\n').map(l => l.split(' ').filter(Boolean)), n = lineas.reduce((t, l) => t + l.length, 0), paso = Math.max(0.14, (d - 0.8) / n);
        mancha(900, 1180, 330 * sal(ls / 0.7), NARANJA, ls * 0.25);
        esquinas(60, 330, 1020, 1250, sal(ls / 0.8), NARANJA);
        if (e.etiqueta) etiqueta(e.etiqueta, 110, 400, 32, PAPEL);
        fuente(800, px); g.letterSpacing = (-px * 0.02) + 'px';
        const espacio = g.measureText(' ').width + px * 0.06; let i = 0;
        lineas.forEach((ln, li) => {
            const anchos = ln.map(w => g.measureText(w.replace(/[*]/g, '')).width); let x = 110;
            const y = (e.y || 600) + li * px * 1.2;
            ln.forEach((w, k) => {
                const t0 = 0.12 + i * paso, a = (ls - t0) / 0.3; i++;
                const wd = anchos[k], resalta = /^[*].*[*]$/.test(w), txt = w.replace(/[*]/g, '');
                if (a > 0) {
                    const s = rebote(a), dir = (li + k) % 2 ? 1 : -1;
                    g.save(); g.translate(x + wd / 2, y - px * 0.34 + (1 - sal(a)) * 70 * dir); g.rotate((1 - sal(a)) * 0.14 * dir); g.scale(s, s);
                    if (resalta) { g.fillStyle = NARANJA; g.fillRect(-wd / 2 - 16, -px * 0.5, wd + 32, px * 0.98); }
                    fuente(800, px); g.letterSpacing = (-px * 0.02) + 'px'; g.fillStyle = resalta ? NEGRO : PAPEL; g.textAlign = 'center'; g.fillText(txt, 0, px * 0.34); g.restore();
                }
                x += wd + espacio;
            });
        });
        g.letterSpacing = '0px'; g.textAlign = 'left';
        sello(880, 360, 70, (ls - (d - 0.9)) / 0.5);
    }
    // Captura de pantalla con cámara (zoom y paneo por claves), recuadros que señalan y un cursor que hace clic.
    function escenaInterfaz(e, ls, d) {
        const img = imgs[e.imagen], VX = 60, VY = 400, VW = 960, VH = e.vh || 760, k = sal(ls / 0.45);
        if (e.titulo) { const pos = texto([e.titulo], 90, 330, 60, ls / 0.5, PAPEL); if (ls < d - 0.4) cursor(pos, 60, ls); }
        g.save(); g.translate(0, (1 - k) * 160); g.globalAlpha = k;
        g.fillStyle = NARANJA; g.fillRect(VX + 20, VY + 20, VW, VH); g.fillStyle = PAPEL; g.fillRect(VX - 6, VY - 6, VW + 12, VH + 12); g.fillStyle = NEGRO; g.fillRect(VX, VY, VW, VH);
        const cam = (e.camara && e.camara.length) ? e.camara : [{ t: 0, cx: 0.5, cy: 0.5, z: 1 }];
        let a = cam[0], b = cam[0]; for (let q = 0; q < cam.length; q++) { if (ls >= cam[q].t) { a = cam[q]; b = cam[Math.min(q + 1, cam.length - 1)]; } }
        const kk = b === a ? 0 : entra((ls - (b.t - Math.min(0.7, b.t - a.t))) / Math.min(0.7, Math.max(0.01, b.t - a.t))), z = mezcla(a.z, b.z, kk), cx = mezcla(a.cx, b.cx, kk), cy = mezcla(a.cy, b.cy, kk);
        const r = (VW / img.naturalWidth) * z, iw = img.naturalWidth * r, ih = img.naturalHeight * r, dx = VX + VW / 2 - cx * iw, dy = VY + VH / 2 - cy * ih;
        g.save(); g.beginPath(); g.rect(VX, VY, VW, VH); g.clip(); g.drawImage(img, dx, dy, iw, ih);
        (e.marcas || []).forEach(m => {
            const p = (ls - m.t) / 0.35, fin = (m.dur || 1.8); if (p <= 0 || ls > m.t + fin) return;
            const sc = sal(p), mx = dx + m.x * iw, my = dy + m.y * ih, mw = m.w * iw, mh = m.h * ih, al = c01((m.t + fin - ls) / 0.25);
            g.globalAlpha = al * k; g.strokeStyle = NARANJA; g.lineWidth = 7; g.strokeRect(mx - 8 + mw * (1 - sc) / 2, my - 8 + mh * (1 - sc) / 2, (mw + 16) * sc, (mh + 16) * sc);
            g.fillStyle = 'rgba(242,106,33,0.16)'; g.fillRect(mx - 8, my - 8, (mw + 16) * sc, (mh + 16) * sc); g.globalAlpha = k;
        });
        g.restore();
        (e.marcas || []).forEach(m => {
            const p = (ls - m.t) / 0.35; if (p <= 0 || ls > m.t + (m.dur || 1.8) || !m.texto) return;
            const mx = dx + m.x * iw, my = dy + m.y * ih; fuente(700, 30, true); g.letterSpacing = '3px';
            const tw = g.measureText(m.texto).width + 36, bx = clamp(mx, VX + 10, VX + VW - tw - 10), by = clamp(my - 74, VY + 8, VY + VH - 60), s = rebote(p);
            g.save(); g.translate(bx, by + 28); g.scale(s, s); g.fillStyle = NARANJA; g.fillRect(0, -28, tw, 56); g.fillStyle = NEGRO; g.textBaseline = 'middle'; g.fillText(m.texto, 18, 2); g.restore(); g.letterSpacing = '0px'; g.textBaseline = 'alphabetic';
        });
        const cu = e.cursor || [];
        if (cu.length) {
            let ca = cu[0], cb = cu[0]; for (let q = 0; q < cu.length; q++) { if (ls >= cu[q].t) { ca = cu[q]; cb = cu[Math.min(q + 1, cu.length - 1)]; } }
            const kc = ca === cb ? 0 : entra((ls - (cb.t - Math.min(0.55, cb.t - ca.t))) / Math.min(0.55, Math.max(0.01, cb.t - ca.t))), px_ = dx + mezcla(ca.x, cb.x, kc) * iw, py_ = dy + mezcla(ca.y, cb.y, kc) * ih;
            cu.filter(c => c.click).forEach(c => { const p = (ls - c.t) / 0.5; if (p > 0 && p < 1) { g.strokeStyle = NARANJA; g.lineWidth = 8 * (1 - p); g.beginPath(); g.arc(dx + c.x * iw, dy + c.y * ih, 14 + 70 * sal(p), 0, 7); g.stroke(); } });
            const pres = cu.some(c => c.click && ls > c.t && ls < c.t + 0.16) ? 0.88 : 1;
            g.save(); g.translate(px_, py_); g.scale(pres, pres); g.fillStyle = PAPEL; g.strokeStyle = NEGRO; g.lineWidth = 5; g.lineJoin = 'round';
            g.beginPath(); g.moveTo(0, 0); g.lineTo(0, 58); g.lineTo(15, 44); g.lineTo(27, 70); g.lineTo(39, 64); g.lineTo(27, 40); g.lineTo(46, 40); g.closePath(); g.fill(); g.stroke(); g.restore();
        }
        g.restore();
        esquinas(VX - 34, VY - 34, VX + VW + 34, VY + VH + 34, sal((ls - 0.1) / 0.6), NARANJA);
    }
    function escenaCifras(e, ls, d) {
        mancha(160, 1180, 300 * sal(ls / 0.7), NARANJA, ls * 0.2);
        if (e.titulo) { const pos = texto([e.titulo], 90, 360, 66, ls / 0.5, PAPEL); if (ls < d - 0.4) cursor(pos, 66, ls); }
        (e.items || []).forEach((it, i) => {
            const t0 = 0.3 + i * 0.4, a = (ls - t0) / 1.0, y = 560 + i * 230; if (a <= 0) return;
            const v = Math.round(it.valor * sal(a)), ancho = 880 * sal(a) * (it.barra === undefined ? 1 : it.barra);
            g.save(); g.globalAlpha = c01(a * 4); fuente(800, 150); g.fillStyle = [NARANJA, DORADO, CIAN][i % 3]; g.letterSpacing = '-3px'; g.fillText(v + (it.sufijo || ''), 90, y); g.letterSpacing = '0px';
            etiqueta(it.etiqueta, 94, y + 52, 30, PAPEL); g.fillStyle = 'rgba(241,238,230,0.25)'; g.fillRect(90, y + 78, ancho, 6); g.restore();
        });
    }
    const SITIOS = [{ x: 110, y: 410, w: 400, h: 500, r: -0.08 }, { x: 540, y: 395, w: 400, h: 500, r: 0.07 }, { x: 130, y: 665, w: 400, h: 500, r: 0.05 }, { x: 540, y: 655, w: 400, h: 500, r: -0.06 }];
    function escenaCollage(e, ls, d) {
        mancha(540, 860, 520 * sal(ls / 0.6), NARANJA, ls * 0.2);
        if (e.titulo) { const pos = texto([e.titulo], 90, 360, 64, ls / 0.5, PAPEL); if (ls < d - 0.4) cursor(pos, 64, ls); }
        (e.imagenes || []).slice(0, 4).forEach((nom, i) => {
            const st = SITIOS[i], t0 = 0.2 + i * 0.28, a = (ls - t0) / 0.55; if (a <= 0) return;
            const s = 0.82 + 0.18 * rebote(a), dir = i % 2 ? 1 : -1, flota = Math.sin(ls * 1.6 + i) * 6, tarde = ls > d - 0.5 ? 1 + 0.03 * Math.sin((ls - d + 0.5) * 12) : 1;
            g.save(); g.translate(st.x + st.w / 2 + (1 - sal(a)) * 700 * dir, st.y + st.h / 2 + flota); g.rotate(st.r + (1 - sal(a)) * 0.5 * dir); g.scale(s * tarde, s * tarde);
            g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(-st.w / 2 + 14, -st.h / 2 + 18, st.w, st.h); g.fillStyle = PAPEL; g.fillRect(-st.w / 2 - 8, -st.h / 2 - 8, st.w + 16, st.h + 16);
            const im = imgs[nom]; g.save(); g.beginPath(); g.rect(-st.w / 2, -st.h / 2, st.w, st.h); g.clip(); const r = Math.max(st.w / im.naturalWidth, st.h / im.naturalHeight); g.drawImage(im, -im.naturalWidth * r / 2, -im.naturalHeight * r / 2, im.naturalWidth * r, im.naturalHeight * r); g.restore(); g.restore();
        });
        asterisco(960, 420, 50, DORADO, ls * 1.6, 12);
    }
    // Tira continua: las placas de un carrusel pegadas sin costuras que entran con zoom y se deslizan de lado.
    function escenaTira(e, ls, d) {
        const im = (e.imagenes || []).map(n => imgs[n]).filter(Boolean); if (!im.length) return;
        mancha(540, 860, 520 * sal(ls / 0.6), NARANJA, ls * 0.2);
        if (e.titulo) { const pos = texto([e.titulo], 90, 340, 60, ls / 0.5, PAPEL); if (ls < d - 0.4) cursor(pos, 60, ls); }
        const n = im.length, Hs = 720, Ws = Hs * 0.8, y0 = 424, ini = 0.8, fin = d - 0.6;
        const suave = (u) => { u = c01(u); return u * u * (3 - 2 * u); };
        const pos = (t) => suave((t - ini) / (fin - ini)), x0 = 540 - Ws / 2, recorrido = (n - 1) * Ws;
        const off = x0 - recorrido * pos(ls);
        const esc = 0.78 + 0.22 * sal(ls / 0.7);
        g.save(); g.translate(540, y0 + Hs / 2); g.scale(esc, esc); g.translate(-540, -(y0 + Hs / 2)); g.beginPath(); g.rect(0, y0, W, Hs); g.clip();
        g.fillStyle = PAPEL; g.fillRect(0, y0, W, Hs);
        g.globalAlpha = c01(ls / 0.3);
        for (let i = 0; i < n; i++) { const x = off + i * Ws; if (x > W || x + Ws < 0) continue; g.drawImage(im[i], x, y0, Ws + 1, Hs); }
        g.restore(); g.globalAlpha = 1;
        g.fillStyle = NARANJA; g.fillRect(540 - 540 * esc, y0 - 8, W * esc, 8); g.fillRect(540 - 540 * esc, y0 + Hs, W * esc, 8);
        const idx = Math.max(0, Math.min(n - 1, Math.round((x0 - off) / Ws)));
        etiqueta(('0' + (idx + 1)).slice(-2) + ' / ' + ('0' + n).slice(-2), 800, 352, 30, DORADO);
    }
    // Secuencia: cuadros de una animación (p. ej. el plegado del fanzine) que se recorren al ritmo de la escena con fundido entre ellos.
    function escenaSecuencia(e, ls, d) {
        const fr = (e.imagenes || []).map(n => imgs[n]).filter(Boolean); if (!fr.length) return;
        mancha(540, 860, 520 * sal(ls / 0.6), NARANJA, ls * 0.2);
        if (e.titulo) { const pos = texto([e.titulo], 90, 340, 60, ls / 0.5, PAPEL); if (ls < d - 0.4) cursor(pos, 60, ls); }
        const X = 60, Y = 450, w = 960, h = 549, reveal = sal(ls / 0.5), p = c01((ls - 0.5) / (d - 1.1)), s = p * (fr.length - 1), i = Math.min(fr.length - 1, Math.floor(s)), f = s - i;
        g.save(); g.fillStyle = PAPEL; g.fillRect(X - 8, Y - 8, (w + 16) * reveal, h + 16); g.beginPath(); g.rect(X, Y, w * reveal, h); g.clip();
        g.drawImage(fr[i], X, Y, w, h);
        if (i + 1 < fr.length && f > 0) { g.globalAlpha = f * f * (3 - 2 * f); g.drawImage(fr[i + 1], X, Y, w, h); g.globalAlpha = 1; }
        g.restore();
        esquinas(X - 40, Y - 40, X + w + 40, Y + h + 40, sal((ls - 0.1) / 0.6), NARANJA);
        const et = e.etapas && e.etapas[Math.round(s)];
        if (et && reveal >= 1) { g.fillStyle = NEGRO; g.fillRect(60, Y + h + 52, 820, 62); etiqueta(et, 90, Y + h + 94, 30, DORADO); }
    }
    // Móvil: capturas de una app de celular a su proporción real (nunca achatadas ni en horizontal). Cada paso cambia de pantalla con un
    // toque (círculo + deslizamiento) y puede traer el color de su facultad: pasos [{t, imagen, color, etiqueta, toque:{x,y}}] (x, y de 0 a 1 sobre la pantalla).
    function escenaMovil(e, ls, d) {
        const pasos = e.pasos || [], PH = e.alto || 1170, PW = PH * (e.ratio || 390 / 844), PX = (W - PW) / 2, PY = e.y || 300, R = 58, B = 14;
        let q = 0; pasos.forEach((p, i) => { if (ls >= p.t) q = i; });
        const p = pasos[q], ant = pasos[q - 1], k = q ? entra((ls - p.t) / 0.42) : 1, col = (p && p.color) || NARANJA, colAnt = (ant && ant.color) || col;
        const aparece = sal(ls / 0.55);
        mancha(PX + PW + 30, 1180, 300 * aparece, col, ls * 0.2);
        g.save(); g.translate(0, (1 - aparece) * 140); g.globalAlpha = aparece;
        // Sombra de color y marco del teléfono.
        g.fillStyle = col; g.globalAlpha = aparece * 0.9; g.beginPath(); g.roundRect(PX + 18, PY + 20, PW, PH, R + B); g.fill(); g.globalAlpha = aparece;
        g.fillStyle = '#0a0a0c'; g.beginPath(); g.roundRect(PX - B, PY - B, PW + 2 * B, PH + 2 * B, R + B); g.fill();
        g.strokeStyle = PAPEL; g.lineWidth = 4; g.stroke();
        g.save(); g.beginPath(); g.roundRect(PX, PY, PW, PH, R); g.clip();
        const dib = (pp, dx, esc, al) => { const im = imgs[pp.imagen]; if (!im) return; g.save(); g.globalAlpha = al * aparece; const zz = esc; g.translate(PX + PW / 2 + dx, PY + PH / 2); g.scale(zz, zz); g.drawImage(im, -PW / 2, -PH / 2, PW, PH); g.restore(); };
        const zoom = 1 + 0.025 * (ls / d);
        if (ant && k < 1) { dib(ant, -PW * 0.28 * k, zoom, 1 - k * 0.6); dib(p, PW * (1 - k), zoom, 1); } else dib(p, 0, zoom, 1);
        // Toque del dedo justo antes de cada cambio.
        pasos.forEach(pp => { if (!pp.toque) return; const a = (ls - (pp.t - 0.3)) / 0.5; if (a <= 0 || a >= 1) return;
            const tx = PX + pp.toque.x * PW, ty = PY + pp.toque.y * PH; g.strokeStyle = col; g.lineWidth = 10 * (1 - a); g.beginPath(); g.arc(tx, ty, 18 + 84 * sal(a), 0, 7); g.stroke();
            g.fillStyle = 'rgba(241,238,230,' + (0.55 * (1 - a)) + ')'; g.beginPath(); g.arc(tx, ty, 34 * (1 - a * 0.4), 0, 7); g.fill(); });
        g.restore(); g.restore();
        // Rótulo sobre el teléfono: facultad o pantalla actual.
        if (p && p.etiqueta) {
            const cambio = q ? sal((ls - p.t) / 0.35) : sal(ls / 0.5); fuente(800, 40, true); g.letterSpacing = '3px';
            const tw = g.measureText(p.etiqueta).width + 52, bx = 540 - tw / 2, by = PY - 58;
            g.save(); g.globalAlpha = cambio; g.translate(0, (1 - cambio) * 20); g.fillStyle = col; g.beginPath(); g.roundRect(bx, by - 30, tw, 60, 30); g.fill();
            g.fillStyle = p.contraste || NEGRO; g.textBaseline = 'middle'; g.fillText(p.etiqueta, bx + 26, by + 2); g.restore(); g.textBaseline = 'alphabetic'; g.letterSpacing = '0px';
        }
        if (e.titulo) { fuente(700, 28, true); g.fillStyle = 'rgba(241,238,230,.75)'; g.letterSpacing = '4px'; g.textAlign = 'center'; g.fillText(e.titulo, 540, PY + PH + 70); g.textAlign = 'left'; g.letterSpacing = '0px'; }
    }
    // Construcción: cuadros ya renderizados de una página que se arma sola (reel-mode.js), a 30 fps, dentro de una ventana de la marca.
    // Se piden al servidor local de a pocos (ventana deslizante) para no tener cientos de imágenes decodificadas a la vez.
    function escenaConstruccion(e, ls, d) {
        const ve = e.ventana || {}, VX = ve.x === undefined ? 60 : ve.x, VY = ve.y === undefined ? 400 : ve.y, VW = ve.w || 960, VH = ve.h || 853, k = sal(ls / 0.45), fr = e.frames;
        if (e.titulo) { const pos = texto([e.titulo], 90, 330, 60, ls / 0.5, PAPEL); if (ls < d - 0.4) cursor(pos, 60, ls); }
        g.save(); g.translate(0, (1 - k) * 160); g.globalAlpha = k;
        g.fillStyle = NARANJA; g.fillRect(VX + 20, VY + 20, VW, VH); g.fillStyle = PAPEL; g.fillRect(VX - 6, VY - 6, VW + 12, VH + 12); g.fillStyle = NEGRO; g.fillRect(VX, VY, VW, VH);
        const i = clamp(Math.floor((ls - (fr.retraso || 0)) * fr.fps), 0, fr.n - 1), c = e._c || {};
        for (let q = i; q >= Math.max(0, i - 4); q--) { const x = c[q]; if (x && x.im.complete && x.im.naturalWidth) { g.drawImage(x.im, VX, VY, VW, VH); break; } }
        g.restore();
        esquinas(VX - 34, VY - 34, VX + VW + 34, VY + VH + 34, sal((ls - 0.1) / 0.6), NARANJA);
    }
    function pedirFrame(e, k) {
        const c = e._c || (e._c = {}); if (c[k]) return c[k].p;
        const im = new Image(); im.crossOrigin = 'anonymous'; c[k] = { im: im, p: new Promise(ok => { im.onload = () => ok(true); im.onerror = () => ok(false); }) };
        im.src = e.frames.url + String(k).padStart(5, '0') + '.jpg'; return c[k].p;
    }
    async function asegurar(t) {
        for (const e of DATOS.escenas) {
            if (!e.frames || t < e.t0 - 0.5 || t > e.t0 + e.dur + 0.5) continue;
            const k = clamp(Math.floor((t - e.t0 - (e.frames.retraso || 0)) * e.frames.fps), 0, e.frames.n - 1);
            await pedirFrame(e, k); for (let j = 1; j <= 8; j++) pedirFrame(e, Math.min(k + j, e.frames.n - 1));
            Object.keys(e._c).forEach(q => { if (Number(q) < k - 6) { e._c[q].im.src = ''; delete e._c[q]; } });
        }
    }
    // Subtítulos: páginas de hasta 3 palabras, cada palabra aparece con un pop en su tiempo; la activa va en dorado. Banda central baja (y ≈ 1215).
    function subtitulos(t, e) {
        if (DATOS.subtitulos === false || e.subtitulos === false || !e.tokens) return;
        const tk = e.tokens, vivo = tk.filter(k => t >= k.t0 && t < k.t1 + 0.12); if (!vivo.length) return;
        const pg = vivo[vivo.length - 1].pagina, grupo = tk.filter(k => k.pagina === pg), fin = grupo[grupo.length - 1].t1;
        if (t > fin + 0.15 || t < grupo[0].t0) return;
        const px = 68; fuente(800, px); g.letterSpacing = (-px * 0.01) + 'px'; g.textBaseline = 'alphabetic'; g.lineJoin = 'round';
        const esp = px * 0.28, ancho = grupo.map(k => g.measureText(k.texto.toUpperCase()).width), total = ancho.reduce((a, b) => a + b, 0) + esp * (grupo.length - 1);
        const salida = c01((fin + 0.15 - t) / 0.15); let x = 540 - total / 2;
        grupo.forEach((k, i) => {
            const a = (t - k.t0) / 0.22;
            if (a > 0) {
                const s = 0.7 + 0.3 * rebote(a), activa = t < k.t1;
                g.save(); g.globalAlpha = salida; g.translate(x + ancho[i] / 2, (e.subY || 1238) - px * 0.3+ (1 - sal(a)) * 26); g.scale(s, s); g.textAlign = 'center';
                g.lineWidth = 10; g.strokeStyle = NEGRO; g.strokeText(k.texto.toUpperCase(), 0, px * 0.3); g.fillStyle = activa ? DORADO : PAPEL; g.fillText(k.texto.toUpperCase(), 0, px * 0.3); g.restore();
            }
            x += ancho[i] + esp;
        });
        g.letterSpacing = '0px'; g.textAlign = 'left';
    }
    function barraProgreso(t) {
        const pasos = DATOS.escenas.filter(e => e.tipo === 'imagen' || e.tipo === 'barrido'); if (!pasos.length) return;
        const ini = pasos[0].t0, fin = DATOS.dur - 3.8;
        if (t < ini - 0.2 || t > DATOS.escenas[DATOS.escenas.length - 2].t0 + DATOS.escenas[DATOS.escenas.length - 2].dur) return;
        const p = c01((t - ini) / (fin - ini)); g.fillStyle = '#2c2c31'; g.fillRect(90, 296, 810, 8); g.fillStyle = NARANJA; g.fillRect(90, 296, 810 * p, 8);
    }
    function transicion(t) {
        DATOS.escenas.forEach((e, i) => {
            if (!i) return; const p = (t - (e.t0 - 0.22)) / 0.44; if (p < 0 || p > 1) return; const v = e.trans || 'barra';
            if (v === 'barra') { g.fillStyle = NARANJA; g.fillRect(-620 + entra(p) * (W + 620), 0, 620, H); }
            else if (v === 'iris') {
                const R = 1500; g.fillStyle = NARANJA; g.beginPath();
                if (p < 0.5) g.arc(540, 900, R * entra(p / 0.5), 0, 7); else { g.rect(0, 0, W, H); g.arc(540, 900, R * entra((p - 0.5) / 0.5), 0, 7); }
                g.fill(p < 0.5 ? 'nonzero' : 'evenodd');
            } else if (v === 'persianas') {
                const cols = [NARANJA, PAPEL, DORADO, NARANJA, CIAN], alto = H / 5;
                for (let k = 0; k < 5; k++) { const q = c01(p * 1.5 - k * 0.1), dir = k % 2 ? 1 : -1, x = q < 0.5 ? dir * W * (1 - sal(q * 2)) : -dir * W * sal((q - 0.5) * 2); if (q > 0 && q < 1) { g.fillStyle = cols[k]; g.fillRect(x, k * alto, W, alto + 1); } }
            } else if (v === 'cuna') {
                // Dos cuñas en diagonal (dorado detrás, naranja delante) que cruzan la pantalla de esquina a esquina.
                const sesgo = 520, rec = W + sesgo + 700;
                [[DORADO, 0.0], [NARANJA, 0.1]].forEach(par => {
                    const q = c01((p - par[1]) / 0.9); if (q <= 0 || q >= 1) return; const x = -700 + entra(q) * rec;
                    g.fillStyle = par[0]; g.beginPath(); g.moveTo(x + sesgo, 0); g.lineTo(x + sesgo + 640, 0); g.lineTo(x + 640, H); g.lineTo(x, H); g.closePath(); g.fill();
                });
            } else if (v === 'cuadricula') {
                // Cuadrados que se encienden en cascada desde el centro hacia afuera y se apagan igual.
                const cols = 6, filas = 11, lado = W / cols, alto = H / filas;
                for (let r = 0; r < filas; r++) for (let c = 0; c < cols; c++) {
                    const d = (Math.hypot(c - (cols - 1) / 2, (r - (filas - 1) / 2) * 0.55) / 6.2), q = c01(p * 1.9 - d * 0.9), a = q < 0.5 ? sal(q * 2) : 1 - sal((q - 0.5) * 2);
                    if (a <= 0.01) continue; g.fillStyle = (r + c) % 4 === 0 ? DORADO : NARANJA; const s = a;
                    g.fillRect(c * lado + lado * (1 - s) / 2, r * alto + alto * (1 - s) / 2, lado * s + 1, alto * s + 1);
                }
            } else if (v === 'glitch') {
                // El cuadro se corta en tiras que se desplazan; destellos de color y un fogonazo de papel justo en el corte.
                const fuerza = Math.sin(Math.PI * p), n = 14;
                for (let k = 0; k < n; k++) {
                    const y = Math.round(k * H / n), h = Math.round(H / n) + 1, sem = Math.sin(k * 12.9898 + Math.floor(p * 9) * 78.233) * 43758.5453, dx = ((sem - Math.floor(sem)) - 0.5) * 2 * 260 * fuerza;
                    g.drawImage(cv, 0, y, W, h, dx, y, W, h);
                    if (k % 3 === 0) { g.fillStyle = k % 2 ? NARANJA : CIAN; g.globalAlpha = 0.55 * fuerza; g.fillRect(dx > 0 ? 0 : W + dx, y, Math.abs(dx), h); g.globalAlpha = 1; }
                }
                g.fillStyle = PAPEL; g.globalAlpha = Math.max(0, 1 - Math.abs(p - 0.5) / 0.08) * 0.7; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
            } else if (v === 'zoom') {
                // Zoom a través: el cuadro se agranda hasta un destello naranja y la escena nueva se asienta desde grande.
                const antes = p < 0.5, q = antes ? entra(p / 0.5) : 1 - sal((p - 0.5) / 0.5), s = 1 + 0.45 * q;
                g.save(); g.translate(W / 2, 900); g.scale(s, s); g.translate(-W / 2, -900); g.drawImage(cv, 0, 0); g.restore();
                g.fillStyle = NARANJA; g.globalAlpha = (antes ? q : q * 0.9) * 0.9; g.fillRect(0, 0, W, H); g.globalAlpha = 1;
            }
        });
    }
    function dibujar(t) {
        g.fillStyle = NEGRO; g.fillRect(0, 0, W, H);
        const E = DATOS.escenas; let i = E.length - 1; while (i > 0 && t < E[i].t0) i--;
        const e = E[i], ls = t - e.t0 + (i === 0 ? (DATOS.adelanto || 0) : 0), imgIdx = E.slice(0, i + 1).filter(x => x.tipo === 'imagen' || x.tipo === 'barrido').length - 1, total = E.filter(x => x.tipo === 'imagen' || x.tipo === 'barrido').length;
        fondoVivo(t);
        const golpe = 1 + 0.06 * (1 - sal(ls / 0.4)); g.save(); g.translate(W / 2, 900); g.scale(golpe, golpe); g.translate(-W / 2, -900);
        ({ titulo: escenaTitulo, imagen: escenaImagen, barrido: escenaBarrido, revelar: escenaRevelar, cierre: escenaCierre, palabras: escenaPalabras, interfaz: escenaInterfaz, cifras: escenaCifras, collage: escenaCollage, tira: escenaTira, secuencia: escenaSecuencia, construccion: escenaConstruccion, movil: escenaMovil })[e.tipo](e, ls, e.dur, imgIdx, total);
        g.restore();
        subtitulos(t, e); barraProgreso(t); transicion(t);
    }

    async function cargar() {
        await Promise.all([document.fonts.load("800 80px Inter"), document.fonts.load("700 30px 'JetBrains Mono'")]).catch(() => {});
        await Promise.all(Object.keys(DATOS.imagenes).map(k => new Promise((ok, ko) => { const im = new Image(); im.onload = () => { imgs[k] = im; ok(); }; im.onerror = () => ko(new Error('imagen ' + k)); im.src = DATOS.imagenes[k]; })));
    }
    async function grabar() {
        await cargar();
        // Calentamiento: recorre todo el reel una vez para que las imágenes se decodifiquen y se rasterice cada escena antes de grabar
        // (sin esto, el primer cuadro de cada escena tardaba cientos de milisegundos y el video se entrecortaba).
        for (let w = 0; w < DATOS.dur; w += 0.25) dibujar(w);
        dibujar(0);
        const ac = new AudioContext({ sampleRate: 48000 }); await ac.resume();
        const dest = ac.createMediaStreamDestination(), fuente_ = ac.createBufferSource();
        fuente_.buffer = window.__bufFinal; fuente_.connect(dest);
        const flujo = cv.captureStream(30); flujo.addTrack(dest.stream.getAudioTracks()[0]);
        const tipos = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/webm;codecs=vp9,opus'], tipo = tipos.find(x => MediaRecorder.isTypeSupported(x));
        const mr = new MediaRecorder(flujo, { mimeType: tipo, videoBitsPerSecond: 7000000, audioBitsPerSecond: 192000 }), trozos = [];
        mr.ondataavailable = (ev) => { if (ev.data.size) trozos.push(ev.data); };
        const fin = new Promise((ok) => { mr.onstop = ok; });
        mr.start(250); fuente_.start(); const t0 = performance.now();
        const dif = [], lentosEn = []; let previo = performance.now();
        await new Promise((ok) => { (function paso() { const ahora = performance.now(), t = (ahora - t0) / 1000; dif.push(ahora - previo); if (ahora - previo > 50) lentosEn.push(Math.round(t * 10) / 10 + ":" + Math.round(ahora - previo)); previo = ahora; dibujar(Math.min(t, DATOS.dur - 0.001)); if (t < DATOS.dur) requestAnimationFrame(paso); else ok(); })(); });
        window.__fluidez = { cuadros: dif.length, fpsMedio: Math.round(dif.length / DATOS.dur * 10) / 10, lentos: dif.filter(x => x > 50).length, peor: Math.round(Math.max.apply(null, dif)), lentosEn: lentosEn.slice(0, 40) };
        await new Promise(r => setTimeout(r, 350)); mr.stop(); await fin;
        const blob = new Blob(trozos, { type: tipo }), lector = new FileReader();
        window.__video = await new Promise(ok => { lector.onload = () => ok(lector.result.slice(lector.result.lastIndexOf(',') + 1)); lector.readAsDataURL(blob); });
        window.__tipo = tipo; window.__tiempo = (performance.now() - t0) / 1000;
        return { tipo: tipo, bytes: blob.size, segundosReales: Math.round((performance.now() - t0) / 100) / 10, fluidez: window.__fluidez };
    }
    // Render exacto: cada cuadro se dibuja en su instante y se codifica con su marca de tiempo; no depende de la velocidad del equipo.
    async function exacto(fps) {
        await cargar();
        for (let w = 0; w < DATOS.dur; w += 0.25) dibujar(w);
        const N = Math.ceil(DATOS.dur * fps), vc = []; let avcC = null, ascd = null;
        const venc = new VideoEncoder({ output: (ch, meta) => { const d = new Uint8Array(ch.byteLength); ch.copyTo(d); vc.push({ key: ch.type === 'key', d: d }); if (!avcC && meta && meta.decoderConfig && meta.decoderConfig.description) avcC = Array.from(new Uint8Array(meta.decoderConfig.description)); }, error: (e) => { window.__errEnc = String(e); } });
        venc.configure({ codec: 'avc1.640028', width: W, height: H, bitrate: 9000000, framerate: fps, avc: { format: 'avc' }, latencyMode: 'quality' });
        const conFrames = DATOS.escenas.some(e => e.frames);
        for (let i = 0; i < N; i++) {
            if (conFrames) await asegurar(i / fps);
            dibujar(Math.min(i / fps, DATOS.dur - 0.001));
            const fr = new VideoFrame(cv, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
            venc.encode(fr, { keyFrame: i % fps === 0 }); fr.close();
            while (venc.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 2));
            if (window.__errEnc) throw new Error(window.__errEnc);
        }
        await venc.flush();
        const ab = window.__bufFinal, sr = ab.sampleRate, ac = [];
        const aenc = new AudioEncoder({ output: (ch, meta) => { const d = new Uint8Array(ch.byteLength); ch.copyTo(d); ac.push(d); if (!ascd && meta && meta.decoderConfig && meta.decoderConfig.description) ascd = Array.from(new Uint8Array(meta.decoderConfig.description)); }, error: (e) => { window.__errEnc = String(e); } });
        aenc.configure({ codec: 'mp4a.40.2', sampleRate: sr, numberOfChannels: 2, bitrate: 192000 });
        const L = ab.getChannelData(0), R = ab.getChannelData(1), total = Math.min(L.length, Math.ceil(DATOS.dur * sr));
        for (let p = 0; p < total; p += 1024) {
            const n = Math.min(1024, total - p), buf = new Float32Array(n * 2); buf.set(L.subarray(p, p + n), 0); buf.set(R.subarray(p, p + n), n);
            aenc.encode(new AudioData({ format: 'f32-planar', sampleRate: sr, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round(p / sr * 1e6), data: buf }));
            while (aenc.encodeQueueSize > 40) await new Promise(r => setTimeout(r, 2));
        }
        await aenc.flush();
        if (window.__errEnc) throw new Error(window.__errEnc);
        const unir = (lista) => { const t = lista.reduce((a, x) => a + x.length, 0), out = new Uint8Array(t); let o = 0; lista.forEach(x => { out.set(x, o); o += x.length; }); return out; };
        window.__vb = unir(vc.map(x => x.d)); window.__ab = unir(ac);
        window.__b64 = (cual, o, n) => { const u = (cual === 'v' ? window.__vb : window.__ab).subarray(o, o + n); let str = ''; for (let i = 0; i < u.length; i += 0x8000) str += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(str); };
        return { modo: 'exacto', cuadros: N, width: W, height: H, fps: fps, avcC: avcC, asc: ascd, sampleRate: sr, vlen: window.__vb.length, alen: window.__ab.length, vmuestras: vc.map(x => ({ size: x.d.length, key: x.key })), amuestras: ac.map(d => ({ size: d.length })) };
    }
    return { grabar: grabar, dibujar: dibujar, cargar: cargar, exacto: exacto, asegurar: asegurar };
}

async function crear(guion, salida, opciones = {}) {
    const cdp = require('../tests/e2e/cdp.js');
    const { sintetizar } = require('./sonido.js');
    const plan = planificar(guion);
    const logo = JSON.parse(fs.readFileSync(path.join(__dirname, 'fuente', 'logo.json'), 'utf8'));
    const imagenes = {};
    plan.escenas.forEach(e => { (e.pasos || []).forEach(p => { if (p.imagen) imagenes[p.imagen] = dataUrl(p.imagen); }); ['imagen', 'imagen2'].forEach(k => { if (e[k]) imagenes[e[k]] = dataUrl(e[k]); }); (e.imagenes || []).forEach(n => { imagenes[n] = dataUrl(n); }); });
    // Escenas «construccion»: sus cuadros (JPG numerados) se sirven por HTTP local con CORS para que el canvas no quede «contaminado».
    const carpetas = []; let servidor = null;
    plan.escenas.filter(e => e.frames).forEach(e => { carpetas.push(path.resolve(RAIZ, e.frames.dir)); e.frames.idx = carpetas.length - 1; });
    if (carpetas.length) {
        servidor = require('node:http').createServer((req, res) => {
            const [, i, nombre] = /^\/(\d+)\/([\w.-]+)$/.exec(req.url.split('?')[0]) || [];
            const f = carpetas[Number(i)] && path.join(carpetas[Number(i)], path.basename(nombre || ''));
            fs.readFile(f || '', (err, buf) => { if (err) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }); res.end(buf); });
        });
        await new Promise(ok => servidor.listen(0, '127.0.0.1', ok));
        plan.escenas.filter(e => e.frames).forEach(e => { e.frames.url = 'http://127.0.0.1:' + servidor.address().port + '/' + e.frames.idx + '/'; });
    }
    const datos = { escenas: plan.escenas, dur: plan.dur, imagenes, logo, adelanto: guion.adelanto || 0, subtitulos: guion.subtitulos !== false };
    if (datos.subtitulos) fs.writeFileSync(path.resolve(salida).replace(/[.]mp4$/, '') + '-subtitulos.srt', srt(plan));
    if (plan.escenas.some(e => e.locucion)) {
        const mm = (t) => ('0' + Math.floor(t / 60)).slice(-2) + ':' + ('0' + (t % 60).toFixed(1)).slice(-4);
        fs.writeFileSync(path.resolve(salida).replace(/[.]mp4$/, '') + '-locucion.txt', plan.escenas.filter(e => e.locucion).map(e => mm(e.t0 + 0.3) + '  (cabe en ' + (e.dur - 0.3).toFixed(1) + ' s)  ' + e.locucion).join('\n') + '\n');
    }
    const html = `<meta charset="utf-8"><style>@import url('https://fonts.googleapis.com/css2?family=Inter:wght@800&family=JetBrains+Mono:wght@700&display=swap');*{margin:0}body{background:#000}canvas{display:block;width:540px;height:960px}</style><canvas id="c" width="1080" height="1920"></canvas>`;
    const tmp = path.join(path.dirname(path.resolve(salida)), '.reel-' + process.pid + '.html');
    fs.mkdirSync(path.dirname(path.resolve(salida)), { recursive: true });
    fs.writeFileSync(tmp, html);
    if (!opciones.sinGpu) process.env.CDP_GPU = '1'; // el canvas con GPU es mucho más rápido; si no hay GPU, Chrome vuelve solo al modo por software
    const b = await cdp.launch({ width: 600, height: 1000 });
    try {
        await b.send('Page.navigate', { url: 'file:///' + tmp.split(path.sep).join('/') });
        await b.sleep(1500);
        const llamar = async (expr) => { const r = await b.send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true, userGesture: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; };
        const aud = { dur: plan.dur, sfx: plan.sfx }; if (opciones.narracion) aud.narracion = opciones.narracion;
        else if (guion.narracion && guion.narracion.archivo) aud.narracion = { b64: fs.readFileSync(path.resolve(RAIZ, guion.narracion.archivo)).toString('base64'), rate: guion.narracion.rate || 1, grave: guion.narracion.grave || 0, colocar: plan.colocar };
        const stats = JSON.parse(await llamar('(async()=>JSON.stringify(await (' + sintetizar.toString() + ')("pista",' + JSON.stringify(aud) + ')))()'));
        await llamar('window.__reel = (' + animacion.toString() + ')(' + JSON.stringify(datos) + '); 1');
        const exactoOk = !opciones.tiempoReal && await llamar("typeof VideoEncoder === 'function' && typeof AudioEncoder === 'function' && typeof VideoFrame === 'function'");
        let r;
        if (exactoOk) {
            const m = JSON.parse(await llamar('(async()=>JSON.stringify(await window.__reel.exacto(30)))()'));
            const traer = async (cual, largo) => { const partes = []; for (let o = 0; o < largo; o += 700000) partes.push(Buffer.from(await llamar('window.__b64("' + cual + '",' + o + ',' + 700000 + ')'), 'base64')); return Buffer.concat(partes); };
            const { muxMp4 } = require('./mp4.js');
            fs.writeFileSync(path.resolve(salida), muxMp4({ video: { width: m.width, height: m.height, fps: m.fps, avcC: m.avcC, muestras: m.vmuestras, bytes: await traer('v', m.vlen) }, audio: { sampleRate: m.sampleRate, canales: 2, asc: m.asc, muestras: m.amuestras, bytes: await traer('a', m.alen), bitrate: 192000 } }));
            r = { modo: 'exacto', cuadros: m.cuadros, bytes: fs.statSync(path.resolve(salida)).size, tipo: 'video/mp4;codecs=avc1.640028,mp4a.40.2' };
        } else {
            r = JSON.parse(await llamar('(async()=>JSON.stringify(await window.__reel.grabar()))()'));
            const len = await llamar('window.__video.length'); let b64 = '';
            for (let o = 0; o < len; o += 1000000) b64 += await llamar('window.__video.slice(' + o + ',' + (o + 1000000) + ')');
            fs.writeFileSync(path.resolve(salida), Buffer.from(b64, 'base64'));
        }
        // Portadas candidatas: un cuadro del medio de cada escena (el primer cuadro del video casi siempre es negro).
        const base = path.resolve(salida).replace(/[.]mp4$/, ''), portadas = [];
        for (const [i, e] of plan.escenas.slice(0, 6).entries()) {
            const jpg = await llamar('(async()=>{const t=' + (e.t0 + Math.min(e.dur * 0.65, 2.2)) + "; await window.__reel.asegurar(t); window.__reel.dibujar(t); return document.getElementById('c').toDataURL('image/jpeg', 0.9)})()");
            const f = base + '-portada-' + (i + 1) + '.jpg'; fs.writeFileSync(f, Buffer.from(jpg.slice(jpg.indexOf(',') + 1), 'base64')); portadas.push(f);
        }
        // Cuadros sueltos para revisar el movimiento (opciones.cuadros = lista de segundos).
        for (const t of (opciones.cuadros || [])) {
            const jpg = await llamar('(async()=>{await window.__reel.asegurar(' + t + '); window.__reel.dibujar(' + t + "); return document.getElementById('c').toDataURL('image/jpeg', 0.85)})()");
            fs.writeFileSync(base + '-cuadro-' + String(t).replace('.', '_') + '.jpg', Buffer.from(jpg.slice(jpg.indexOf(',') + 1), 'base64'));
        }
        return Object.assign({ portadas }, { audio: stats, duracionGuion: plan.dur, salida: path.resolve(salida) }, r);
    } finally { b.close(); if (servidor) servidor.close(); try { fs.unlinkSync(tmp); } catch (e) { /* ya no está */ } }
}

module.exports = { planificar, crear, srt, TRANSICIONES };

if (require.main === module) {
    const a = process.argv.slice(2);
    if (a.length < 2) { console.error('Uso: node kit-marca/reel.js <guion.json> <salida.mp4> [--narracion voz.wav] [--narracion-t 1.2]'); process.exit(1); }
    const guion = JSON.parse(fs.readFileSync(path.resolve(a[0]), 'utf8'));
    const opciones = {};
    const ic = a.indexOf('--cuadros'); if (ic >= 0) opciones.cuadros = a[ic + 1].split(',').map(Number);
    const i = a.indexOf('--narracion');
    if (i >= 0) { const t = a.indexOf('--narracion-t'); opciones.narracion = { b64: fs.readFileSync(path.resolve(a[i + 1])).toString('base64'), t: t >= 0 ? parseFloat(a[t + 1]) : 1.0 }; }
    crear(guion, a[1], opciones).then(r => console.log(JSON.stringify(r, null, 1)), e => { console.error('Error:', e.message); process.exit(1); });
}
