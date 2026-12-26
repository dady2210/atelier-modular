'use strict';
// Collage de placas «visual primero»: la imagen propia (lettering, retrato, captura) se compone con formas de color, tramas
// y marcas de imprenta, como en los carruseles de referencia. El texto NO se dibuja aquí: sigue siendo el titular editable de Atelier.
//
// planCollage() es puro y se prueba en Node. dibujarCollage() corre DENTRO de Chrome (se serializa con toString(): no puede usar nada
// de fuera de su cuerpo) y devuelve un JPEG por placa en data URL.

const PLANTILLAS = ['sol', 'arco', 'rejilla', 'numero'];
const MARCOS = ['ninguno', 'telefono', 'ventana'];
const MODOS = ['no', 'auto', 'panorama'];

/** Qué plantilla lleva cada placa: rotan sin repetir seguidas; con marco, todas llevan el marco. */
function planCollage(n, { marco = 'ninguno', modo = 'auto', semilla = 0 } = {}) {
    const plan = [];
    for (let i = 0; i < n; i++) {
        plan.push({ i, plantilla: marco !== 'ninguno' ? 'marco' : PLANTILLAS[(i + Math.abs(semilla | 0)) % PLANTILLAS.length], fondo: i, panorama: modo === 'panorama' });
    }
    return plan;
}

async function dibujarCollage(cfg) {
    const W = 1200, H = 1250;
    const n = cfg.fuentes.length;
    const ACC = cfg.acento || '#f26a21', INK = '#0e0e10', PAPER = '#f1eee6';
    let sem = ((cfg.semilla | 0) + 20241) | 0;
    const rnd = () => { sem = (sem + 0x6D2B79F5) | 0; let t = Math.imul(sem ^ (sem >>> 15), 1 | sem); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const cargar = (src) => new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ko(new Error('imagen ilegible')); im.src = src; });
    const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
    // Color de apoyo del kit de marca (dorado en obra, cian en herramientas): luce sobre negro; sobre naranja o papel pierde contraste.
    const APO = /^#[0-9a-f]{6}$/i.test(cfg.apoyo || '') ? cfg.apoyo : null;
    const paleta = [{ bg: ACC, a: INK, b: PAPER }, { bg: INK, a: ACC, b: APO || PAPER }, { bg: PAPER, a: INK, b: ACC }];

    // Cómo se funde la imagen con el fondo: lettering claro sobre negro → «screen» (el negro desaparece); boceto sobre papel → «multiply»;
    // PNG con transparencia → recorte; el resto (fotos) va dentro de una forma.
    const analizar = (im) => {
        const c = lienzo(40, 40), g = c.getContext('2d');
        g.drawImage(im, 0, 0, 40, 40);
        const d = g.getImageData(0, 0, 40, 40).data;
        let suma = 0, cuenta = 0, transp = 0;
        for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
            if (x > 3 && x < 36 && y > 3 && y < 36) continue;
            const i = (y * 40 + x) * 4;
            if (d[i + 3] < 200) transp++;
            suma += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]; cuenta++;
        }
        const lum = suma / cuenta;
        return transp / cuenta > 0.3 ? 'recorte' : lum < 75 ? 'screen' : lum > 185 ? 'multiply' : 'foto';
    };
    // El fondo se elige para que la mezcla se vea: «screen» necesita base oscura o de color; «multiply», clara o de color.
    // Con «multiply» las formas de debajo tienen que ser claras o de color: una mancha negra se tragaría las líneas del boceto.
    const fondoPara = (modo, k) => {
        const ok = modo === 'screen' ? [0, 1] : modo === 'multiply' ? [0, 2] : [0, 1, 2];
        const base = paleta[ok[k % ok.length]];
        return modo === 'multiply' ? { bg: base.bg, a: base.bg === ACC ? PAPER : ACC, b: INK } : base;
    };

    const cubrir = (g, im, x, y, w, h) => { const r = Math.max(w / im.naturalWidth, h / im.naturalHeight); const dw = im.naturalWidth * r, dh = im.naturalHeight * r; g.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); };
    // Imagen fundida con el fondo: los negros se aplastan (el negro «casi negro» de un JPG no debe verse como cuadro) y el borde se difumina.
    const poner = (g, im, modo, cx, cy, tam) => {
        const fusion = modo === 'screen' || modo === 'multiply';
        const t = lienzo(tam, tam), tg = t.getContext('2d');
        if (modo === 'screen') tg.filter = 'brightness(0.78) contrast(1.4)';
        cubrir(tg, im, 0, 0, tam, tam); tg.filter = 'none';
        if (fusion) {
            const m = lienzo(tam, tam), mg = m.getContext('2d');
            mg.filter = 'blur(26px)'; mg.fillStyle = '#fff'; mg.fillRect(54, 54, tam - 108, tam - 108);
            tg.globalCompositeOperation = 'destination-in'; tg.drawImage(m, 0, 0);
        }
        g.save(); if (fusion) g.globalCompositeOperation = modo;
        g.drawImage(t, cx - tam / 2, cy - tam / 2); g.restore();
    };
    const circulo = (g, im, cx, cy, r, borde) => {
        g.fillStyle = borde; g.beginPath(); g.arc(cx + 18, cy + 18, r, 0, 7); g.fill();
        g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip(); cubrir(g, im, cx - r, cy - r, r * 2, r * 2); g.restore();
    };
    const mancha = (g, cx, cy, r, color) => {
        const k = 9, pts = [];
        for (let a = 0; a < k; a++) { const ang = (a / k) * Math.PI * 2, rr = r * (0.78 + rnd() * 0.42); pts.push([cx + Math.cos(ang) * rr, cy + Math.sin(ang) * rr]); }
        const med = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
        g.fillStyle = color; g.beginPath();
        const ini = med(pts[k - 1], pts[0]); g.moveTo(ini[0], ini[1]);
        for (let a = 0; a < k; a++) { const m = med(pts[a], pts[(a + 1) % k]); g.quadraticCurveTo(pts[a][0], pts[a][1], m[0], m[1]); }
        g.closePath(); g.fill();
    };
    const garabato = (g, x0, x1, y, amp, onda, color, lw) => {
        g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.beginPath();
        for (let x = x0; x <= x1; x += 6) { const yy = y + Math.sin(((x - x0) / onda) * Math.PI * 2) * amp; if (x === x0) g.moveTo(x, yy); else g.lineTo(x, yy); }
        g.stroke();
    };
    const asterisco = (g, cx, cy, r, color, lw) => {
        g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round';
        for (let a = 0; a < 4; a++) { const t = (a / 4) * Math.PI; g.beginPath(); g.moveTo(cx - Math.cos(t) * r, cy - Math.sin(t) * r); g.lineTo(cx + Math.cos(t) * r, cy + Math.sin(t) * r); g.stroke(); }
    };
    const registro = (g, cx, cy, r, color) => {
        g.strokeStyle = color; g.lineWidth = 3;
        g.beginPath(); g.arc(cx, cy, r * 0.6, 0, 7); g.stroke();
        g.beginPath(); g.moveTo(cx - r, cy); g.lineTo(cx + r, cy); g.moveTo(cx, cy - r); g.lineTo(cx, cy + r); g.stroke();
    };
    const flecha = (g, x, y, len, ang, color, lw) => {
        g.save(); g.translate(x, y); g.rotate(ang); g.strokeStyle = color; g.lineWidth = lw; g.lineCap = 'round'; g.lineJoin = 'round';
        g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.moveTo(len * 0.72, -len * 0.28); g.lineTo(len, 0); g.lineTo(len * 0.72, len * 0.28); g.stroke(); g.restore();
    };
    const reja = (g, w, h, paso, color) => {
        g.strokeStyle = color; g.lineWidth = 2; g.beginPath();
        for (let i = 0; i <= w; i += paso) { g.moveTo(i, 0); g.lineTo(i, h); }
        for (let j = 0; j <= h; j += paso) { g.moveTo(0, j); g.lineTo(w, j); }
        g.stroke();
    };
    const puntos = (g, x, y, w, h, paso, color) => {
        g.fillStyle = color;
        for (let j = 0; j * paso < h; j++) for (let i = 0; i * paso < w; i++) { const r = paso * 0.5 * (1 - (i * paso) / w); if (r > 0.8) { g.beginPath(); g.arc(x + i * paso + paso / 2, y + j * paso + paso / 2, r, 0, 7); g.fill(); } }
    };
    const arcoPath = (g, x, y, w, h) => { const r = w / 2; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + r); g.arc(x + r, y + r, r, Math.PI, 0); g.lineTo(x + w, y + h); g.closePath(); };
    // Con el kit de marca, las esquinas son ángulos de corchete (la idea del logo); sin él, las cruces de registro de imprenta.
    const marcasEsquinas = (g, color) => {
        if (cfg.marcas !== 'corchetes') { [[60, 60], [W - 60, 60], [60, H - 60], [W - 60, H - 60]].forEach(([x, y]) => registro(g, x, y, 26, color)); return; }
        g.strokeStyle = color; g.lineWidth = 9; g.lineCap = 'square'; g.lineJoin = 'miter';
        const m = 44, l = 54;
        [[m, m, 1, 1], [W - m, m, -1, 1], [m, H - m, 1, -1], [W - m, H - m, -1, -1]].forEach(([x, y, sx, sy]) => { g.beginPath(); g.moveTo(x + sx * l, y); g.lineTo(x, y); g.lineTo(x, y + sy * l); g.stroke(); });
    };
    // El logo del kit de marca ([K] gótica entre corchetes) dibujado desde sus datos vectoriales.
    const dibujarLogo = (g, cx, cy, tam, color) => {
        const L = cfg.logo;
        if (!L) return false;
        const p = new Path2D(L.brackets), t = L.kTransform;
        p.addPath(new Path2D(L.k), new DOMMatrix().translate(t.tx, t.ty).scale(t.s, t.s).translate(-t.cx, -t.cy));
        g.save(); g.translate(cx - tam / 2, cy - tam / 2); g.scale(tam / L.vb, tam / L.vb); g.fillStyle = color; g.fill(p, 'evenodd'); g.restore();
        return true;
    };
    const dibujarImagen = (g, im, modo, p) => { if (modo === 'foto') circulo(g, im, W / 2, H / 2, 470, p.b); else poner(g, im, modo, W / 2, H / 2, 1100); };

    const plantillas = {
        sol: (g, im, modo, p) => {
            g.fillStyle = p.bg; g.fillRect(0, 0, W, H);
            mancha(g, W * 0.5, H * 0.5, 540, p.a); mancha(g, W * 0.16, H * 0.14, 150, p.b);
            garabato(g, 40, 560, H * 0.9, 22, 120, p.b, 10); asterisco(g, W * 0.86, H * 0.14, 62, p.b, 14);
            dibujarImagen(g, im, modo, p); marcasEsquinas(g, p.b);
        },
        arco: (g, im, modo, p) => {
            g.fillStyle = p.bg; g.fillRect(0, 0, W, H);
            puntos(g, 40, 40, 440, 320, 26, p.b);
            const x = 170, y = 150, w = W - 340, h = H - 300;
            g.save(); g.translate(26, 26); arcoPath(g, x, y, w, h); g.fillStyle = p.a; g.fill(); g.restore();
            g.save(); arcoPath(g, x, y, w, h); g.clip();
            g.fillStyle = modo === 'multiply' ? PAPER : INK; g.fillRect(x, y, w, h);
            if (modo === 'screen') g.filter = 'brightness(0.78) contrast(1.4)';
            if (modo === 'screen' || modo === 'multiply') g.globalCompositeOperation = modo;
            cubrir(g, im, x, y, w, h); g.restore();
            arcoPath(g, x, y, w, h); g.strokeStyle = p.b; g.lineWidth = 8; g.stroke(); // el contorno mantiene la forma aunque el fondo sea del mismo color
            g.fillStyle = p.b; g.beginPath(); g.arc(W - 170, H - 200, 115, 0, 7); g.fill();
            const tintaSello = p.b === INK ? PAPER : INK;
            if (!dibujarLogo(g, W - 170, H - 200, 168, tintaSello)) { g.save(); g.translate(W - 170, H - 200); g.rotate(-0.2); g.fillStyle = tintaSello; g.font = '800 46px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(cfg.etiqueta || 'KRON', 0, 0); g.restore(); }
            asterisco(g, 120, H - 170, 56, p.a, 12);
        },
        rejilla: (g, im, modo, p) => {
            g.fillStyle = p.bg; g.fillRect(0, 0, W, H);
            reja(g, W, H, 100, p.bg === PAPER ? 'rgba(14,14,16,0.22)' : 'rgba(241,238,230,0.24)');
            mancha(g, W * 0.55, H * 0.55, 480, p.a);
            g.strokeStyle = p.b; g.lineWidth = 10; g.beginPath(); g.arc(W * 0.18, H * 0.82, 110, 0, 7); g.stroke();
            g.fillStyle = p.b; g.beginPath(); g.arc(W * 0.84, H * 0.2, 58, 0, 7); g.fill();
            dibujarImagen(g, im, modo, p); flecha(g, W * 0.64, H * 0.91, 230, -0.3, p.b, 16);
        },
        numero: (g, im, modo, p, i) => {
            g.fillStyle = p.bg; g.fillRect(0, 0, W, H);
            g.fillStyle = p.a; g.font = '900 880px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
            g.fillText(String(i + 1).padStart(2, '0'), W / 2, H * 0.52);
            garabato(g, 60, 500, H * 0.9, 20, 110, p.b, 9);
            dibujarImagen(g, im, modo, p); marcasEsquinas(g, p.b);
        },
        marco: (g, im, modo, p) => {
            g.fillStyle = p.bg; g.fillRect(0, 0, W, H);
            mancha(g, W / 2, H / 2, 560, p.a); asterisco(g, W * 0.12, H * 0.12, 54, p.b, 13);
            const rr = (x, y, w, h, r) => { g.beginPath(); if (g.roundRect) g.roundRect(x, y, w, h, r); else g.rect(x, y, w, h); };
            if (cfg.marco === 'telefono') {
                const w = 500, h = 1010, x = (W - w) / 2, y = (H - h) / 2;
                rr(x + 24, y + 24, w, h, 70); g.fillStyle = p.b; g.fill();
                rr(x, y, w, h, 70); g.fillStyle = INK; g.fill();
                g.save(); rr(x + 20, y + 20, w - 40, h - 40, 52); g.clip(); g.fillStyle = PAPER; g.fillRect(x, y, w, h); cubrir(g, im, x + 20, y + 20, w - 40, h - 40); g.restore();
                rr(x + w / 2 - 70, y + 34, 140, 30, 15); g.fillStyle = INK; g.fill();
            } else {
                const w = 1020, h = 760, x = (W - w) / 2, y = (H - h) / 2;
                g.fillStyle = p.b; g.fillRect(x + 26, y + 26, w, h);
                g.fillStyle = INK; g.fillRect(x, y, w, h);
                [ACC, PAPER, p.b].forEach((c, k) => { g.fillStyle = c; g.beginPath(); g.arc(x + 34 + k * 36, y + 30, 11, 0, 7); g.fill(); });
                g.save(); g.beginPath(); g.rect(x + 10, y + 60, w - 20, h - 70); g.clip(); g.fillStyle = PAPER; g.fillRect(x, y, w, h); cubrir(g, im, x + 10, y + 60, w - 20, h - 70); g.restore();
            }
            marcasEsquinas(g, p.b);
        }
    };

    const ims = await Promise.all(cfg.fuentes.map(cargar));
    const modos = ims.map(analizar);
    const salida = [];

    if (cfg.panorama) {
        // Una sola tira continua: fondos por placa, manchas y un garabato que cruzan las costuras, y cada imagen desbordando a su vecina.
        const cv = lienzo(W * n, H), g = cv.getContext('2d');
        for (let i = 0; i < n; i++) { g.fillStyle = fondoPara(modos[i], i).bg; g.fillRect(i * W, 0, W, H); }
        for (let j = 1; j < n; j++) mancha(g, j * W, H * (j % 2 ? 0.32 : 0.7), 300, [PAPER, ACC, INK][j % 3]);
        garabato(g, 0, W * n, H * 0.9, 26, 150, PAPER, 12);
        for (let i = 0; i < n; i++) {
            const cx = (i + 0.5) * W + (i % 2 ? 170 : -170);
            if (modos[i] === 'foto') circulo(g, ims[i], cx, H / 2, 430, [ACC, PAPER, INK][i % 3]); else poner(g, ims[i], modos[i], cx, H / 2, 1150);
        }
        for (let j = 1; j < n; j++) { flecha(g, j * W - 130, H * 0.1, 220, 0, PAPER, 18); asterisco(g, j * W + 120, H * 0.86, 46, ACC, 12); }
        marcasEsquinas(g, PAPER);
        for (let i = 0; i < n; i++) { const c = lienzo(W, H); c.getContext('2d').drawImage(cv, i * W, 0, W, H, 0, 0, W, H); salida.push(c.toDataURL('image/jpeg', 0.92)); }
        return salida;
    }

    for (let i = 0; i < n; i++) {
        const c = lienzo(W, H), g = c.getContext('2d');
        const plan = (cfg.plan && cfg.plan[i]) || { plantilla: 'sol', fondo: i };
        plantillas[plan.plantilla](g, ims[i], modos[i], fondoPara(modos[i], plan.fondo), i);
        salida.push(c.toDataURL('image/jpeg', 0.92));
    }
    return salida;
}

module.exports = { planCollage, dibujarCollage, PLANTILLAS, MARCOS, MODOS };
