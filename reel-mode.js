'use strict';
/* Modo Reel / Construcción. Se activa con ?reel=true en la URL y no toca el resto de la página.
 *   index.html?reel=true                 → se arma en vivo, con barra de control (Espacio, R reinicia, H oculta la barra).
 *   index.html?reel=true&dur=11          → fija cuánto dura la construcción (segundos).
 *   index.html?reel=true&hasta=%23como   → construye solo hasta ese elemento (el resto de la página se oculta).
 *   index.html?reel=true&grab=1          → para grabar cuadro a cuadro: no corre solo, se maneja con ReelMode.seek(t).
 * Para una pieza sola (p. ej. la hoja del editor): &solo=#a4-sheet (limita la zona), &capas=<selector> (qué elementos son capas),
 * &arrastre=1 (cada capa aparece fuera de lugar y el cursor la arrastra a su sitio), &hud=0 (sin barra) y &agentes=N.
 * ReelMode.rearmar(dur) vuelve a detectar y planificar (útil tras cambiar el contenido de la página).
 * Todo es función del tiempo: seek(t) deja la página y los cursores exactamente como estarían en t, así que se puede
 * reproducir en vivo o grabar con cualquier ritmo. Para desactivarlo, quitar el <script> que lo carga. */
(function () {
    const Q = new URLSearchParams(location.search);
    if (Q.get('reel') !== 'true' && Q.get('reel') !== '1') return;
    const GRAB = Q.get('grab') === '1', SOLO = Q.get('solo'), CAPAS = Q.get('capas'), ARR = Q.get('arrastre') === '1', HUD = Q.get('hud') !== '0';
    const clamp = (x, a, b) => Math.max(a, Math.min(b, x)), c01 = (x) => clamp(x, 0, 1);
    const salida = (x) => 1 - Math.pow(1 - c01(x), 3);                                        // ease-out cúbico: la capa aparece rápido y se asienta
    const viaje = (x) => { x = c01(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; }; // cubic-bezier in-out del cursor
    const AGENTES = [
        ['UI', '#f26a21'], ['Layout', '#e0a526'], ['Type', '#21a08a'], ['Color', '#ff4d8d'], ['Imágenes', '#7c5cff'], ['Copy', '#2f9bff'],
        ['Grid', '#5ad66f'], ['Motion', '#ff7a59'], ['QA', '#f1eee6'], ['Export', '#00d1c1'], ['Logo', '#c15bff'], ['A11y', '#ffd23f']
    ];
    const NO = new Set(['SCRIPT', 'STYLE', 'LINK', 'META', 'NOSCRIPT', 'BR', 'TITLE', 'HEAD']);
    const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    let capas = [], agentes = [], T = 0, tabla = null, DT = 1 / 120, maxScroll = 0, vh = 0, vw = 0, raiz, chip, barra;

    /* ---- 1. Detección de capas: elementos visibles y significativos, sin wrappers vacíos ---- */
    function detectar() {
        const lista = [], sy = window.scrollY, zona = SOLO && document.querySelector(SOLO);
        if (CAPAS) {
            document.querySelectorAll(CAPAS).forEach(el => { const r = el.getBoundingClientRect(); if (r.width >= 4 && r.height >= 4) lista.push({ el, top: r.top + sy, left: r.left + window.scrollX, w: r.width, h: r.height, prof: 0, madre: -1, bloque: true }); });
            return lista;
        }
        const alfa = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c); if (!m) return 0; const p = m[1].split(',').map(parseFloat); return p.length > 3 ? p[3] : 1; };
        (function visita(el, dentroTexto, profundidad) {
            if (NO.has(el.tagName) || el.closest('[data-reel-ignore]')) return;
            const cs = getComputedStyle(el), r = el.getBoundingClientRect();
            if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.02 || cs.position === 'fixed') return;
            const visible = r.width >= 4 && r.height >= 4;
            const media = /^(IMG|SVG|VIDEO|CANVAS)$/i.test(el.tagName);
            const texto = Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
            const borde = ['Top', 'Right', 'Bottom', 'Left'].some(l => parseFloat(cs['border' + l + 'Width']) > 0 && cs['border' + l + 'Style'] !== 'none' && alfa(cs['border' + l + 'Color']) > 0.05);
            const caja = alfa(cs.backgroundColor) > 0.04 || borde || (cs.boxShadow !== 'none' && cs.backgroundColor !== 'rgba(0, 0, 0, 0)') || cs.backgroundImage !== 'none';
            const envoltorio = el === document.body || el === document.documentElement || (r.width > innerWidth * 0.98 && !borde && !media && !texto);
            let esCapa = false;
            if (visible && !envoltorio) esCapa = media || (texto && !dentroTexto) || (caja && !dentroTexto);
            if (esCapa) lista.push({ el, top: r.top + sy, left: r.left + window.scrollX, w: r.width, h: r.height, prof: profundidad, madre: -1, bloque: !/^inline$/.test(cs.display) });
            Array.from(el.children).forEach(h => visita(h, dentroTexto || (esCapa && texto), profundidad + 1));
        })(zona || document.body, false, 0);
        // Capa madre más cercana (para no revelar un hijo dentro de una madre todavía invisible).
        lista.forEach(c => { let p = c.el.parentElement; while (p) { const k = lista.findIndex(x => x.el === p); if (k >= 0) { c.madre = k; break; } p = p.parentElement; } });
        return lista;
    }

    /* ---- 2. Orden de construcción y reparto entre los agentes ---- */
    function planificar(duracion) {
        const viejo = capas.map((c, i) => ({ c, i }));
        // Primero estructura y navegación (franja de arriba), después el resto en cascada por posición.
        viejo.sort((a, b) => {
            const ea = a.c.top < 130 ? 0 : 1, eb = b.c.top < 130 ? 0 : 1;
            return ea - eb || (ea === 0 ? a.c.left - b.c.left : (Math.round(a.c.top / 6) - Math.round(b.c.top / 6)) || a.c.prof - b.c.prof || a.c.left - b.c.left);
        });
        const orden = viejo.map(x => x.i), pos = new Map(orden.map((i, k) => [i, k]));
        capas.forEach(c => { c.madre = c.madre >= 0 ? c.madre : -1; });
        const N = clamp(Math.round(Number(Q.get('agentes')) || 12), 4, 12);
        const zr = SOLO && document.querySelector(SOLO) ? document.querySelector(SOLO).getBoundingClientRect() : { left: 0, top: 0, width: vw, height: vh, right: vw, bottom: vh };
        agentes = AGENTES.slice(0, N).map((a, i) => ({ nombre: a[0], color: a[1], x: zr.left + zr.width * (i + 0.5) / N, y: zr.top + window.scrollY - 30 - (i % 3) * 20, libre: 0.15 + i * 0.06, ev: [], giro: i % 2 ? 1 : -1 }));
        let prev = 0;
        orden.forEach(i => {
            const c = capas[i], hx = c.left + Math.min(c.w * 0.45, 170), hy = c.top + Math.min(c.h * 0.5, ARR ? 1e9 : 36);
            let px = hx, py = hy;
            if (ARR) {   // la capa nace fuera de lugar: el cursor la agarra ahí y la arrastra a su sitio
                const ang = hash(i + 1) * Math.PI * 2, mag = 150 + hash(i + 50) * 170;
                px = clamp(hx + Math.cos(ang) * mag, zr.left + 24, zr.right - 24); py = clamp(hy + Math.sin(ang) * mag, zr.top + window.scrollY + 24, zr.bottom + window.scrollY - 24);
                if (Math.hypot(px - hx, py - hy) < 90) { px = clamp(hx + 120, zr.left + 24, zr.right - 24); py = clamp(hy - 120, zr.top + window.scrollY + 24, zr.bottom + window.scrollY - 24); }
                c.off = { x: px - hx, y: py - hy };
            }
            const minimo = Math.max(prev - 0.3, c.madre >= 0 && capas[c.madre].llega !== undefined ? capas[c.madre].llega + 0.12 : 0);
            let mejor = null;
            agentes.forEach(a => { const d = Math.hypot(px - a.x, py - a.y), llega = Math.max(a.libre + 0.2 + d / 1500, minimo); if (!mejor || llega < mejor.llega) mejor = { a, llega, d }; });
            const a = mejor.a, ev = { sale: Math.max(a.libre, mejor.llega - (0.2 + mejor.d / 1500)), llega: mejor.llega, de: { x: a.x, y: a.y }, a: { x: px, y: py }, casa: { x: hx, y: hy }, capa: i };
            a.ev.push(ev); a.x = hx; a.y = hy; a.libre = ev.llega + 0.22 + (ARR ? 0.7 : 0); c.llega = ev.llega; prev = Math.max(prev, ev.llega);
        });
        // Se ajusta todo el reloj para que la construcción dure exactamente lo pedido.
        const fin = Math.max.apply(null, capas.map(c => c.llega)), k = duracion ? (duracion - 0.35 - (ARR ? 0.7 : 0)) / fin : 1;
        agentes.forEach(a => a.ev.forEach(e => { e.sale *= k; e.llega *= k; }));
        capas.forEach(c => { c.llega *= k; });
        const dd = 0.5 * Math.min(1, k);
        agentes.forEach(a => a.ev.forEach(e => { e.d0 = e.llega + 0.12 * Math.min(1, k); e.d1 = e.d0 + dd; capas[e.capa].d0 = e.d0; capas[e.capa].d1 = e.d1; }));
        T = Math.max.apply(null, capas.map(c => c.llega)) + 0.35 + (ARR ? dd + 0.2 : 0);
        // Cámara: el scroll acompaña el frente de obra con un resorte amortiguado (tabla precalculada, así es reproducible).
        const orden2 = capas.map(c => ({ t: c.llega, y: c.top })).sort((a, b) => a.t - b.t);
        const n = Math.ceil((T + 1.5) / DT); tabla = new Float32Array(n + 1);
        let s = 0, v = 0, foco = 0, objMax = 0;
        for (let i = 0; i <= n; i++) {
            const t = i * DT, cerca = orden2.filter(q => q.t > t - 0.2 && q.t < t + 0.8);
            if (cerca.length) foco = cerca.reduce((a, q) => a + q.y, 0) / cerca.length;
            objMax = Math.max(objMax, clamp(foco - vh * 0.6, 0, maxScroll));
            const w = 7; v += (w * w * (objMax - s) - 2 * w * v) * DT; s += v * DT; tabla[i] = s;
        }
    }
    const scrollEn = (t) => { const x = clamp(t / DT, 0, tabla.length - 1), i = Math.floor(x); return tabla[i] + (tabla[Math.min(i + 1, tabla.length - 1)] - tabla[i]) * (x - i); };

    /* ---- 3. Cursores, cuadro de selección y contador ---- */
    function montar() {
        const css = document.getElementById('rm-estilo') || document.createElement('style'); css.id = 'rm-estilo';
        css.textContent = `#rm-raiz{position:fixed;inset:0;pointer-events:none;z-index:2147483000;overflow:hidden}
#rm-raiz .cur{position:absolute;left:0;top:0;will-change:transform,opacity}
#rm-raiz .cur svg{display:block;width:26px;height:26px;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}
#rm-raiz .cur .et{position:absolute;left:20px;top:22px;padding:2px 8px;border-radius:10px 10px 10px 2px;font:800 12px/16px Inter,system-ui,sans-serif;color:#0e0e10;white-space:nowrap}
#rm-raiz .sel{position:absolute;left:0;top:0;border:2px dashed;border-radius:4px;will-change:transform,opacity}
#rm-raiz .pulso{position:absolute;left:0;top:0;width:34px;height:34px;margin:-17px 0 0 -17px;border:3px solid;border-radius:50%;will-change:transform,opacity}
#rm-chip{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:2147483001;display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:999px;background:rgba(14,14,16,.88);color:#f1eee6;font:700 13px/1 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.04em;border:1px solid #2a2a30;backdrop-filter:blur(6px);pointer-events:auto;white-space:nowrap}
#rm-chip .pto{width:8px;height:8px;border-radius:50%;background:#f26a21}
#rm-chip button{all:unset;cursor:pointer;padding:4px 8px;border-radius:8px;color:#f1eee6;font:inherit}
#rm-chip button:hover,#rm-chip button.on{background:#f26a21;color:#0e0e10}
#rm-chip.oculta{display:none}`;
        if (!css.parentNode) document.head.appendChild(css);
        raiz = document.createElement('div'); raiz.id = 'rm-raiz'; raiz.setAttribute('data-reel-ignore', ''); document.body.appendChild(raiz);
        agentes.forEach(a => {
            a.nodoSel = document.createElement('div'); a.nodoSel.className = 'sel'; a.nodoSel.style.borderColor = a.color; a.nodoSel.style.background = a.color + '22';
            a.nodoPulso = document.createElement('div'); a.nodoPulso.className = 'pulso'; a.nodoPulso.style.borderColor = a.color;
            a.nodo = document.createElement('div'); a.nodo.className = 'cur';
            a.nodo.innerHTML = `<svg viewBox="0 0 24 24"><path d="M3 2 L3 19.5 L7.8 15 L11.4 22.5 L14.6 21 L11.1 13.7 L17.6 13.2 Z" fill="${a.color}" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg><span class="et" style="background:${a.color}">${a.nombre}</span>`;
            raiz.append(a.nodoSel, a.nodoPulso, a.nodo);
        });
        if (!HUD || document.getElementById('rm-chip')) return;
        chip = document.createElement('div'); chip.id = 'rm-chip'; chip.setAttribute('data-reel-ignore', '');
        chip.innerHTML = (GRAB ? '' : '<button id="rm-play" title="Play / Pausa (Espacio)">❚❚</button><button id="rm-r" title="Reiniciar (R)">↺ R</button>' + [0.5, 1, 1.5, 2].map(v => `<button class="vel" data-v="${v}">${v}×</button>`).join(''))
            + '<span class="pto"></span><span id="rm-cuenta"></span>' + (GRAB ? '' : '<button id="rm-h" title="Ocultar barra (H)">H</button>');
        document.body.appendChild(chip);
    }

    /* ---- 4. Estado completo en el instante t ---- */
    let ultimo = -1;
    function seek(t) {
        t = clamp(t, 0, T + 1.5); ultimo = t;
        const sy = scrollEn(t); window.scrollTo({ top: sy, behavior: 'instant' });
        let hechas = 0;
        capas.forEach(c => {
            const e = c.el.style;
            if (ARR) {   // aparece fuera de lugar y el cursor la arrastra a su sitio
                const p = salida((t - c.llega) / 0.22), q = t <= c.d0 ? 0 : t >= c.d1 ? 1 : viaje((t - c.d0) / (c.d1 - c.d0));
                if (q >= 1 && p >= 1) hechas++;
                e.opacity = String(p); e.transform = q >= 1 ? '' : `translate(${(c.off.x * (1 - q)).toFixed(1)}px,${(c.off.y * (1 - q)).toFixed(1)}px)`;
                return;
            }
            const p = salida((t - c.llega) / 0.34);
            if (p >= 1) hechas++;
            e.opacity = String(p); if (c.bloque) e.transform = p >= 1 ? '' : `translateY(${(1 - p) * 12}px) scale(${0.96 + 0.04 * p})`;
        });
        const desv = c01((t - (T - 0.1)) / 0.5);
        agentes.forEach(a => {
            let x = a.ev.length ? a.ev[0].de.x : 0, y = a.ev.length ? a.ev[0].de.y : 0, sel = null, clic = -1;
            for (const e of a.ev) {
                if (t >= e.llega) {
                    x = e.a.x; y = e.a.y;
                    if (ARR) { const q = t <= e.d0 ? 0 : t >= e.d1 ? 1 : viaje((t - e.d0) / (e.d1 - e.d0)); x = e.a.x + (e.casa.x - e.a.x) * q; y = e.a.y + (e.casa.y - e.a.y) * q; if (t < e.d1 + 0.2) sel = e; if (t < e.llega + 0.34) clic = (t - e.llega) / 0.34; }
                    else if (t < e.llega + 0.34) { sel = e; clic = (t - e.llega) / 0.34; }
                    continue;
                }
                if (t > e.sale) {
                    const k = viaje((t - e.sale) / (e.llega - e.sale)), dx = e.a.x - e.de.x, dy = e.a.y - e.de.y, d = Math.hypot(dx, dy) || 1, arco = Math.sin(Math.PI * k) * Math.min(48, d * 0.14) * a.giro;
                    x = e.de.x + dx * k - dy / d * arco; y = e.de.y + dy * k + dx / d * arco;
                    if (e.llega - t < 0.1) sel = e;       // el recuadro punteado aparece un instante antes de que llegue
                } else { x = e.de.x; y = e.de.y; }
                break;
            }
            const vx = x - window.scrollX, vy = y - sy, ent = c01(t / 0.25);
            a.nodo.style.opacity = String(ent * (1 - desv)); a.nodo.style.transform = `translate(${vx.toFixed(1)}px,${vy.toFixed(1)}px) scale(${clic >= 0 && clic < 0.25 ? 0.86 : 1})`;
            if (sel) { const c = capas[sel.capa], fin = ARR ? sel.d1 + 0.06 : sel.llega + 0.14, q = t < sel.llega ? (t - (sel.llega - 0.1)) / 0.1 : 1 - c01((t - fin) / 0.2);
                const qa = ARR ? (t <= sel.d0 ? 0 : t >= sel.d1 ? 1 : viaje((t - sel.d0) / (sel.d1 - sel.d0))) : 1, ox = ARR ? c.off.x * (1 - qa) : 0, oy = ARR ? c.off.y * (1 - qa) : 0;
                a.nodoSel.style.opacity = String(c01(q) * (1 - desv)); a.nodoSel.style.width = (c.w + 8) + 'px'; a.nodoSel.style.height = (c.h + 8) + 'px'; a.nodoSel.style.transform = `translate(${(c.left + ox - window.scrollX - 4).toFixed(1)}px,${(c.top + oy - sy - 4).toFixed(1)}px)`; }
            else a.nodoSel.style.opacity = '0';
            if (clic >= 0) { a.nodoPulso.style.opacity = String((1 - clic) * (1 - desv)); a.nodoPulso.style.transform = `translate(${vx.toFixed(1)}px,${vy.toFixed(1)}px) scale(${0.5 + clic * 1.6})`; } else a.nodoPulso.style.opacity = '0';
        });
        const cuenta = document.getElementById('rm-cuenta'); if (cuenta) cuenta.textContent = `${agentes.length} agentes • ${hechas}/${capas.length} capas`;
    }

    /* ---- 5. Reproducción en vivo y barra de control ---- */
    let vel = 1, corre = !GRAB, reloj = 0, antes = 0;
    function lazo(ahora) { if (corre) { reloj += (ahora - antes) / 1000 * vel; if (reloj > T + 1.5) corre = false; seek(reloj); sync(); } antes = ahora; requestAnimationFrame(lazo); }
    const sync = () => { const b = document.getElementById('rm-play'); if (b) b.textContent = corre ? '❚❚' : '▶'; document.querySelectorAll('#rm-chip .vel').forEach(x => x.classList.toggle('on', Number(x.dataset.v) === vel)); };
    function reiniciar() { reloj = 0; corre = true; seek(0); sync(); }
    function atar() {
        const b = (id, fn) => { const x = document.getElementById(id); if (x) x.addEventListener('click', fn); };
        b('rm-play', () => { if (reloj > T + 1.4) reloj = 0; corre = !corre; sync(); }); b('rm-r', reiniciar); b('rm-h', () => chip.classList.add('oculta'));
        document.querySelectorAll('#rm-chip .vel').forEach(x => x.addEventListener('click', () => { vel = Number(x.dataset.v); sync(); }));
        addEventListener('keydown', (e) => {
            if (e.code === 'Space') { e.preventDefault(); if (reloj > T + 1.4) reloj = 0; corre = !corre; sync(); }
            else if (e.key === 'r' || e.key === 'R') reiniciar();
            else if (e.key === 'h' || e.key === 'H') chip.classList.toggle('oculta');
        });
    }

    async function iniciar() {
        // ?esperar=<selector>: en aplicaciones que dibujan después de cargar, espera a que ese elemento exista.
        if (Q.get('esperar')) { for (let i = 0; i < 60 && !document.querySelector(Q.get('esperar')); i++) await new Promise(r => setTimeout(r, 250)); await new Promise(r => setTimeout(r, 800)); }
        document.querySelectorAll('img[loading="lazy"]').forEach(i => { i.loading = 'eager'; });
        await Promise.all([document.fonts && document.fonts.ready, ...Array.from(document.images).map(i => (i.decode ? i.decode().catch(() => {}) : null))]);
        const corte = Q.get('hasta') && document.querySelector(Q.get('hasta'));
        if (corte) for (let n = corte; n && n !== document.body; n = n.parentElement) for (let s = n.nextElementSibling; s; s = s.nextElementSibling) if (!NO.has(s.tagName)) s.style.display = 'none';
        document.documentElement.style.scrollBehavior = 'auto';
        if (!preparar(Number(Q.get('dur')) || 0)) return;
        if (!GRAB) { atar(); sync(); requestAnimationFrame((t) => { antes = t; lazo(t); }); }
    }
    function preparar(dur) {
        vh = innerHeight; vw = innerWidth;
        capas = detectar();
        if (!capas.length) return false;
        maxScroll = SOLO ? 0 : Math.max(0, document.documentElement.scrollHeight - vh);
        planificar(dur);
        capas.forEach(c => { c.el.style.setProperty('transition', 'none', 'important'); c.el.style.willChange = 'opacity, transform'; });
        montar(); seek(0);
        window.ReelMode = { seek, rearmar, dur: T, capas: capas.length, agentes: agentes.length, llegadas: capas.map(c => c.llega).sort((a, b) => a - b), listo: true };
        return true;
    }
    /** Suelta las capas actuales y vuelve a detectar y planificar (la página pudo cambiar de contenido). */
    function rearmar(dur) {
        capas.forEach(c => { const s = c.el.style; s.opacity = ''; s.transform = ''; s.removeProperty('transition'); s.willChange = ''; });
        if (raiz) raiz.remove(); capas = []; agentes = [];
        return preparar(dur) ? { dur: T, capas: capas.length, agentes: agentes.length, llegadas: window.ReelMode.llegadas } : null;
    }
    window.ReelMode = { listo: false };
    const arrancar = () => iniciar().catch(e => { console.error('reel-mode:', e); });
    if (document.readyState === 'complete') arrancar(); else addEventListener('load', arrancar);
})();
