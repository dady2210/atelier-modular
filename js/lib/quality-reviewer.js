// Quality Reviewer (Fase 6). Puro: sin DOM; se prueba con Node.
//
// Auditoría a nivel de PUBLICACIÓN (no solo de línea): jerarquía, legibilidad y contraste, colisiones, equilibrio, densidad,
// coherencia con la dirección artística, continuidad entre páginas y producción. Trabaja sobre un modelo común de páginas que sale
// de un DesignSpec o de un documento del editor, y suma las mediciones reales del navegador (texto cortado, resolución, contraste
// medido, módulos fuera de caja) cuando existen. Cada hallazgo puede llevar una corrección CONCRETA expresada como datos:
//   style · slot · mirror · overprintPatch · overprintRemove · content · crop · delegate
// Las correcciones se aplican de forma determinista sobre un DesignSpec (antes de compilar) o sobre el documento vivo (con Ctrl+Z
// en el editor). Solo se aplican solas las marcadas `auto`; el resto son sugerencias que decide el diseñador.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(
        isNode ? require('./chameleon.js') : root,
        isNode ? require('./layoutgen.js') : root,
        isNode ? require('./narrative-continuity.js') : root
    );
    if (isNode) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function (chamLib, layoutLib, contLib) {
    const contrastRatioHex = (chamLib && chamLib.contrastRatioHex) || (() => 21);
    const ensureContrast = (chamLib && chamLib.ensureContrast) || ((c) => c);
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const round2 = (n) => Math.round(n * 100) / 100;
    const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
    const clone = (v) => JSON.parse(JSON.stringify(v));

    const CATEGORIES = [
        { id: 'hierarchy', label: 'Jerarquía visual', weight: 0.16 },
        { id: 'legibility', label: 'Legibilidad y contraste', weight: 0.2 },
        { id: 'collisions', label: 'Colisiones y solapes', weight: 0.17 },
        { id: 'balance', label: 'Equilibrio y peso gráfico', weight: 0.09 },
        { id: 'density', label: 'Densidad y saturación', weight: 0.1 },
        { id: 'consistency', label: 'Coherencia con la dirección', weight: 0.12 },
        { id: 'continuity', label: 'Continuidad entre páginas', weight: 0.08 },
        { id: 'production', label: 'Texto, imagen y márgenes', weight: 0.08 }
    ];
    const SEVERITY_PENALTY = { error: 22, warn: 9, info: 2.5 };

    const PAPER_TONES = {
        white: { bg: '#ffffff', fg: '#09090b' }, cream: { bg: '#f5efe3', fg: '#1c1917' }, blush: { bg: '#fbe7e3', fg: '#1c1917' },
        sage: { bg: '#e3eadc', fg: '#14201a' }, black: { bg: '#09090b', fg: '#f4f4f5' }, navy: { bg: '#0b1426', fg: '#f1f5f9' }
    };
    /** Tamaño de hoja en puntos (1 pt = 1 px de diseño). */
    const PAPER_PT = {
        a4: [595, 842], a3: [842, 1191], a5: [420, 595], a7: [210, 298], letter: [612, 792], tabloid: [792, 1224], square: [595, 595],
        ig_portrait: [540, 675], ig_story: [540, 960], a4l: [842, 595], a3l: [1191, 842]
    };
    const PHOTO_KEYS = ['heroImg', 'secondaryImg'];
    const TEXT_KEYS = ['masthead', 'headline', 'deck', 'body1', 'quote', 'colophon'];
    const DATA_KEYS = ['kpiStrip', 'chartPrimary', 'chartSecondary', 'dataTimeline'];
    /** Prioridad al decidir cuál de dos módulos que se pisan se mueve (el de menor prioridad). */
    const MOVE_PRIORITY = { headline: 9, heroImg: 8, chartPrimary: 8, body1: 7, kpiStrip: 7, dataTimeline: 6, deck: 6, secondaryImg: 5, chartSecondary: 5, quote: 4, masthead: 3, colophon: 2 };
    const WEIGHT = { heroImg: 1.7, secondaryImg: 1.3, headline: 1.35, body1: 1, deck: 0.9, quote: 1, masthead: 0.5, colophon: 0.4, kpiStrip: 1.2, chartPrimary: 1.5, chartSecondary: 1.2, dataTimeline: 1.1 };
    /** Decoración de baja prioridad: lo primero que se quita cuando una página se satura. */
    const DECOR_REMOVAL_ORDER = ['sticker', 'tape', 'serial', 'scrap', 'marker', 'barcode', 'qr', 'target', 'arrow'];
    const GRAPHIC_KINDS = ['rule', 'shape', 'band', 'folio'];

    // ---- Modelo común de páginas -------------------------------------------------------------------------------------
    function elementOf(type, slot, style, content, extra = {}) {
        return Object.assign({ type, slot: slot && isObj(slot) ? { c: slot.c, cs: slot.cs, r: slot.r, rs: slot.rs } : null, style: isObj(style) ? style : {}, content: isObj(content) ? content : {}, locked: false }, extra);
    }

    /** DesignSpec → páginas del modelo común (los overprint salen de elementos `type: 'overprint'`). */
    function pagesFromSpec(spec) {
        const src = isObj(spec) ? spec : {};
        return (Array.isArray(src.pages) ? src.pages : []).map((pg, i) => {
            const elements = [], overprints = [];
            (pg.elements || []).forEach(el => {
                if (!isObj(el)) return;
                if (el.type === 'overprint') { if (el.overprint) overprints.push(Object.assign({}, el.overprint, el.bridge ? { bridge: el.bridge } : {})); }
                else elements.push(elementOf(el.type, el.slot, el.style, el.content, { locked: !!el.locked, crop: el.crop || null }));
            });
            return { number: pg.number || i + 1, role: pg.role || 'feature', density: pg.density || null, variantId: (String(pg.continuityNote || '').split('· ')[1] || null), elements, overprints };
        });
    }

    /** Registros de página de un documento del editor (referencias vivas a modules / currentSlots / overprints). */
    function resolvePageRecords(doc) {
        const d = isObj(doc) ? doc : {};
        const rootRec = d; // modules, currentSlots y overprints cuelgan de la raíz
        const out = [];
        if (isObj(d.magazine) && Array.isArray(d.magazine.pages)) {
            const count = clamp(d.magazine.count || d.magazine.pages.length, 1, 16);
            for (let i = 0; i < count; i++) out.push({ number: i + 1, record: (i === 0 && !d.magazine.pages[0]) ? rootRec : (d.magazine.pages[i] || rootRec) });
        } else if (isObj(d.zine)) {
            for (let i = 0; i < 9; i++) out.push({ number: i + 1, record: (i === (d.zine.cur || 0)) ? rootRec : ((d.zine.panels && d.zine.panels[i]) || rootRec) });
        } else if (isObj(d.social)) {
            const count = clamp(d.social.count || 1, 1, 10);
            for (let i = 0; i < count; i++) out.push({ number: i + 1, record: (i === (d.social.cur || 0)) ? rootRec : ((d.social.slides && d.social.slides[i]) || rootRec) });
        } else if (d.viewMode === 'spread' && isObj(d.left)) {
            out.push({ number: 1, record: d.left });
            out.push({ number: 2, record: rootRec });
        } else out.push({ number: 1, record: rootRec });
        return out;
    }

    function pagesFromDocument(doc) {
        return resolvePageRecords(doc).map(({ number, record }) => {
            const slots = isObj(record.currentSlots) ? record.currentSlots : {};
            const mods = isObj(record.modules) ? record.modules : {};
            const elements = Object.keys(slots).filter(k => isObj(slots[k]) && isObj(mods[k])).map(k => elementOf(k, slots[k], mods[k].style, mods[k], { locked: !!mods[k].locked, crop: mods[k].crop || null }));
            return { number, role: null, density: null, variantId: null, elements, overprints: Array.isArray(record.overprints) ? record.overprints : [] };
        });
    }

    function designSystemFromDocument(doc) {
        const d = isObj(doc) ? doc : {};
        return { gridFamily: d.gridFamily || 'modular', cols: d.cols || 4, rows: d.rows || 6, gap: d.gap, margin: d.margin, paperTheme: d.paperTheme || 'white', customPaperBg: d.customPaperBg || null, accentColor: d.accentColor || null, imageFilter: d.imageFilter || 'normal', decoratives: (d.artDirection && d.artDirection.decoratives) || [], density: d.artDirection && d.artDirection.density, photoTextShield: d.photoTextShield || 'frosted', paperFormat: d.paperFormat || 'a4', mode: d.magazine ? 'magazine' : (d.social ? 'social' : (d.zine ? 'zine' : 'editorial')) };
    }

    /** Acerca un color al negro (fondo claro) o al blanco (fondo oscuro) hasta cumplir el contraste, conservando su tono. */
    function adjustForContrast(fg, bg, minRatio = 4.5) {
        const parse = (h) => { const m = /^#([0-9a-f]{6})$/i.exec(h || ''); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null; };
        const f = parse(fg), b = parse(bg);
        if (!f || !b) return fg;
        const lum = (c) => { const l = c.map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * l[0] + 0.7152 * l[1] + 0.0722 * l[2]; };
        const target = lum(b) > 0.4 ? [0, 0, 0] : [255, 255, 255];
        const hex = (c) => '#' + c.map(v => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, '0')).join('');
        for (let t = 0.05; t <= 1.0001; t += 0.05) {
            const c = f.map((v, i) => v + (target[i] - v) * t);
            if (contrastRatioHex(hex(c), bg) >= minRatio) return hex(c);
        }
        return hex(target);
    }

    // ---- Geometría ---------------------------------------------------------------------------------------------------
    function gridMetrics(ds) {
        const cols = ds.cols || 4, rows = ds.rows || 6;
        const [W, H] = PAPER_PT[ds.paperFormat] || PAPER_PT.a4;
        const margin = Number.isFinite(ds.margin) ? ds.margin : 22;
        const gap = Number.isFinite(ds.gap) ? ds.gap : 10;
        const colW = (W - 2 * margin - (cols - 1) * gap) / cols;
        const fieldH = (H - 2 * margin - (rows - 1) * gap) / rows;
        return { W, H, margin, gap, cols, rows, colW, fieldH };
    }

    /** Rectángulo normalizado 0..1 de una ranura de la retícula. */
    function slotRect(slot, g) {
        const x = g.margin + (slot.c - 1) * (g.colW + g.gap);
        const y = g.margin + (slot.r - 1) * (g.fieldH + g.gap);
        const w = slot.cs * g.colW + (slot.cs - 1) * g.gap;
        const h = slot.rs * g.fieldH + (slot.rs - 1) * g.gap;
        return { x0: x / g.W, y0: y / g.H, x1: (x + w) / g.W, y1: (y + h) / g.H };
    }

    function overprintRect(it) {
        if (!isObj(it) || !Number.isFinite(it.w) || !Number.isFinite(it.h)) return null;
        const cx = (it.x || 0) / 100, cy = (it.y || 0) / 100;
        return { x0: cx - it.w / 200, y0: cy - it.h / 200, x1: cx + it.w / 200, y1: cy + it.h / 200 };
    }

    function rectArea(r) { return Math.max(0, r.x1 - r.x0) * Math.max(0, r.y1 - r.y0); }
    function rectOverlap(a, b) {
        const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        return w > 0 && h > 0 ? w * h : 0;
    }
    const slotsOverlap = (a, b) => a.c < b.c + b.cs && a.c + a.cs > b.c && a.r < b.r + b.rs && a.r + a.rs > b.r;

    /** Mejor hueco libre para un módulo de tamaño cs×rs (o menor): el más cercano a su posición actual. */
    function findFreeSlot(slot, others, cols, rows) {
        const taken = Array.from({ length: rows }, () => new Array(cols).fill(false));
        others.forEach(o => { for (let r = o.r; r < o.r + o.rs; r++) for (let c = o.c; c < o.c + o.cs; c++) if (taken[r - 1] && taken[r - 1][c - 1] !== undefined) taken[r - 1][c - 1] = true; });
        let best = null;
        for (let cs = slot.cs; cs >= Math.max(1, Math.ceil(slot.cs / 2)); cs--) {
            for (let rs = slot.rs; rs >= Math.max(1, Math.ceil(slot.rs / 2)); rs--) {
                for (let r = 1; r + rs - 1 <= rows; r++) for (let c = 1; c + cs - 1 <= cols; c++) {
                    let free = true;
                    for (let y = r; y < r + rs && free; y++) for (let x = c; x < c + cs; x++) if (taken[y - 1][x - 1]) { free = false; break; }
                    if (!free) continue;
                    const shrink = (slot.cs - cs) + (slot.rs - rs);
                    const dist = Math.abs(c - slot.c) + Math.abs(r - slot.r);
                    const cost = shrink * 3 + dist;
                    if (!best || cost < best.cost) best = { cost, slot: { c, cs, r, rs } };
                }
            }
            if (best && best.slot.cs === slot.cs) break;
        }
        return best ? best.slot : null;
    }

    // ---- Estimación de capacidad de texto ---------------------------------------------------------------------------
    /** Caracteres que caben en una ranura con tipografía de `size` pt: aproximación para avisar antes de renderizar. */
    function estimateTextCapacity(slot, ds, size = 10, lineHeight = 1.38) {
        const g = gridMetrics(ds);
        const w = slot.cs * g.colW + (slot.cs - 1) * g.gap;
        const h = slot.rs * g.fieldH + (slot.rs - 1) * g.gap;
        const perLine = Math.max(8, w / (size * 0.5));
        const lines = Math.max(1, Math.floor(h / (size * lineHeight)));
        return Math.floor(perLine * lines * 0.82);
    }

    function trimToSentences(text, maxChars) {
        const t = String(text || '');
        if (t.length <= maxChars) return t;
        const sentences = t.match(/[^.!?]+[.!?]+["»”)]*\s*|[^.!?]+$/g) || [t];
        let out = '';
        for (const s of sentences) { if ((out + s).length > maxChars) break; out += s; }
        if (out.trim().length >= Math.min(40, maxChars * 0.4)) return out.trim();
        const cut = t.slice(0, maxChars);
        const sp = cut.lastIndexOf(' ');
        return (sp > maxChars * 0.6 ? cut.slice(0, sp) : cut).replace(/[\s,;:]+$/, '') + '…';
    }

    // ---- Comprobaciones por página ---------------------------------------------------------------------------------
    function makeCollector() {
        const issues = [], fixes = [];
        let n = 0;
        return {
            issues, fixes,
            add(category, severity, page, element, message, suggestion, fix) {
                const id = `q${++n}`;
                const issue = { id, category, severity, page, element: element || null, message, suggestion: suggestion || '', fixId: null };
                if (fix) { const f = Object.assign({ id: `f${fixes.length + 1}`, issueId: id, page, auto: false }, fix); fixes.push(f); issue.fixId = f.id; }
                issues.push(issue);
                return issue;
            }
        };
    }

    function checkHierarchy(page, ds, col) {
        const mods = page.elements.filter(e => e.slot);
        if (mods.length < 2 || page.role === 'rest') return;
        const g = gridMetrics(ds);
        const slots = {};
        mods.forEach(e => { slots[e.type] = e.slot; });
        if (layoutLib && layoutLib.scoreLayout) {
            const res = layoutLib.scoreLayout(slots, ds.cols || 4, ds.rows || 6, { colW: g.colW, fieldH: g.fieldH, gap: g.gap });
            const jer = res.criteria.find(c => c.id === 'jerarquia');
            if (jer && jer.value < 0.3 && mods.some(e => e.type === 'headline')) {
                col.add('hierarchy', 'warn', page.number, 'headline', 'Ningún elemento domina la página: la jerarquía es débil', 'Agranda el titular o la imagen principal para que haya un protagonista claro');
            }
        }
        const areas = mods.filter(e => e.type !== 'masthead' && e.type !== 'colophon').map(e => ({ type: e.type, a: e.slot.cs * e.slot.rs })).sort((a, b) => b.a - a.a);
        if (areas.length >= 2 && areas[0].a > 0 && areas[1].a / areas[0].a >= 0.92 && areas[0].a >= 4 && TEXT_KEYS.includes(areas[0].type) && TEXT_KEYS.includes(areas[1].type)) {
            col.add('hierarchy', 'info', page.number, areas[1].type, `«${areas[0].type}» y «${areas[1].type}» tienen casi el mismo peso y compiten`, 'Reduce uno de los dos para marcar el orden de lectura');
        }
        const headline = mods.find(e => e.type === 'headline');
        const body = mods.find(e => e.type === 'body1');
        if (headline && body && headline.slot.cs * headline.slot.rs < body.slot.cs * body.slot.rs * 0.35 && page.role !== 'data_spread') {
            col.add('hierarchy', 'info', page.number, 'headline', 'El titular es mucho menor que el cuerpo de texto', 'Ampliar el titular mejora el orden de lectura');
        }
    }

    function checkLegibility(page, ds, col, paper) {
        const photos = page.elements.filter(e => PHOTO_KEYS.includes(e.type) && e.slot);
        const shieldDoc = ds.photoTextShield || 'frosted';
        page.elements.forEach(e => {
            if (!TEXT_KEYS.includes(e.type)) return;
            const st = e.style || {};
            // texto minúsculo
            if (Number.isFinite(st.size) && st.size < 6.5) col.add('legibility', 'warn', page.number, e.type, `«${e.type}»: cuerpo de ${st.size} pt, demasiado pequeño`, 'Usa 7 pt como mínimo', { type: 'style', element: e.type, patch: { size: 7 }, label: `Subir «${e.type}» a 7 pt`, auto: true });
            // contraste de colores propios (si el texto va sobre una foto, el fondo real lo da el escudo y lo mide el navegador)
            if (st.fg && !(photos.some(p => e.slot && slotsOverlap(p.slot, e.slot)) && !st.bg)) {
                const bg = st.bg || paper.bg;
                const ratio = contrastRatioHex(st.fg, bg);
                if (ratio < 4.5) {
                    const fixed = adjustForContrast(st.fg, bg, 4.5);
                    col.add('legibility', ratio < 3 ? 'error' : 'warn', page.number, e.type, `«${e.type}»: contraste ${round2(ratio)}:1 entre texto y fondo (mín. 4,5:1)`, 'Oscurece o aclara el color del texto', { type: 'style', element: e.type, patch: { fg: fixed }, label: `Ajustar el color del texto de «${e.type}» (${fixed})`, auto: true });
                }
            }
            // texto sobre foto sin protección
            if (e.slot && !st.bg && st.backdrop !== undefined || (e.slot && photos.some(p => slotsOverlap(p.slot, e.slot)))) {
                const overPhoto = photos.some(p => slotsOverlap(p.slot, e.slot));
                const shield = st.backdrop && st.backdrop !== 'auto' ? st.backdrop : (overPhoto ? shieldDoc : 'none');
                if (overPhoto && shield === 'none' && !st.bg) {
                    col.add('legibility', 'error', page.number, e.type, `«${e.type}» está sobre una foto sin fondo de legibilidad`, 'Añade cristal, velo o degradado detrás del texto', { type: 'style', element: e.type, patch: { backdrop: 'frosted' }, label: `Poner cristal esmerilado tras «${e.type}»`, auto: true });
                }
            }
        });
        // tinta y acento frente al papel
        const inkRatio = contrastRatioHex(paper.fg, paper.bg);
        if (inkRatio < 7 && page.number === 1) col.add('legibility', 'warn', 1, null, `Tinta y papel con contraste ${round2(inkRatio)}:1 (se recomienda 7:1)`, 'Elige una tinta más oscura sobre papel claro (o al revés)');
        const accent = ds.accentColor && /^#[0-9a-f]{6}$/i.test(ds.accentColor) ? ds.accentColor : null;
        if (accent && page.number === 1) {
            const r = contrastRatioHex(accent, paper.bg);
            if (r < 3) {
                const fixed = adjustForContrast(accent, paper.bg, 4.5);
                col.add('legibility', 'warn', 1, null, `El color de acento tiene solo ${round2(r)}:1 sobre el papel`, 'Un acento con poco contraste se pierde en filetes, folios y titulares', { type: 'accent', color: fixed, label: `Reforzar el acento (${fixed})`, auto: true });
            }
        }
    }

    function checkCollisions(page, ds, col) {
        const g = gridMetrics(ds);
        const mods = page.elements.filter(e => e.slot);
        for (let i = 0; i < mods.length; i++) for (let j = i + 1; j < mods.length; j++) {
            const a = mods[i], b = mods[j];
            if (!slotsOverlap(a.slot, b.slot)) continue;
            const aPhoto = PHOTO_KEYS.includes(a.type), bPhoto = PHOTO_KEYS.includes(b.type);
            if (aPhoto && bPhoto) {
                // Una foto contenida por completo en otra es un recuadro intencionado; el solape parcial es el problema.
                const inside = (x, y) => x.c >= y.c && x.r >= y.r && x.c + x.cs <= y.c + y.cs && x.r + x.rs <= y.r + y.rs;
                if (!inside(a.slot, b.slot) && !inside(b.slot, a.slot)) col.add('collisions', 'warn', page.number, b.type, 'Dos fotografías se solapan solo en parte', 'Separa las fotos o haz que una quede dentro de la otra');
                continue;
            }
            if (aPhoto !== bPhoto) continue; // texto sobre foto: lo resuelve el fondo de legibilidad (comprobado en Legibilidad)
            // texto sobre texto o datos sobre texto: se mueve el de menor prioridad
            const mover = (MOVE_PRIORITY[a.type] || 5) <= (MOVE_PRIORITY[b.type] || 5) ? a : b;
            const keep = mover === a ? b : a;
            const others = mods.filter(e => e !== mover).map(e => e.slot);
            const free = findFreeSlot(mover.slot, others, ds.cols || 4, ds.rows || 6);
            col.add('collisions', 'error', page.number, mover.type, `«${mover.type}» pisa a «${keep.type}»`, 'Mueve uno de los dos a un campo libre', free
                ? { type: 'slot', element: mover.type, slot: free, label: `Mover «${mover.type}» a un campo libre`, auto: !mover.locked }
                : null);
        }
        // Elementos gráficos delante del texto
        const rects = mods.filter(e => TEXT_KEYS.includes(e.type)).map(e => ({ e, r: slotRect(e.slot, g) }));
        page.overprints.forEach(it => {
            const r = overprintRect(it);
            if (!r || it.layer !== 'front' || rectArea(r) < 0.004) return;
            if (it.kind === 'rule') return;
            const covered = rects.filter(({ r: tr }) => rectOverlap(r, tr) / Math.max(1e-6, rectArea(tr)) > 0.12).map(x => x.e.type);
            if (!covered.length) return;
            const what = it.kind === 'image' ? 'recuadro de foto' : it.kind;
            col.add('collisions', 'error', page.number, covered[0], `Un ${what} delante cubre ${covered.map(t => `«${t}»`).join(', ')}`, 'Envía el elemento detrás del texto', { type: 'overprintPatch', id: it.id, patch: { layer: 'back' }, label: `Enviar el ${what} detrás del texto`, auto: true });
        });
    }

    function checkBalance(page, ds, col, mode) {
        const mods = page.elements.filter(e => e.slot && page.role !== 'rest');
        if (mods.length < 3) return;
        const cols = ds.cols || 4, rows = ds.rows || 6;
        let sx = 0, sy = 0, sw = 0;
        mods.forEach(e => {
            const w = (WEIGHT[e.type] || 1) * e.slot.cs * e.slot.rs;
            sx += w * ((e.slot.c - 1 + e.slot.cs / 2) / cols);
            sy += w * ((e.slot.r - 1 + e.slot.rs / 2) / rows);
            sw += w;
        });
        const cx = sx / sw, cy = sy / sw;
        const dx = Math.abs(cx - 0.5), dy = Math.abs(cy - 0.5);
        if (dx > 0.3 || dy > 0.3) {
            const side = dx > dy ? (cx < 0.5 ? 'izquierda' : 'derecha') : (cy < 0.5 ? 'arriba' : 'abajo');
            const canMirror = dx > dy && mode !== 'social' && dx > 0.3;
            col.add('balance', 'warn', page.number, null, `El peso gráfico se concentra en el lado ${side} (${Math.round(Math.max(dx, dy) * 100)} % del centro)`, 'Reparte los módulos o refleja la página', canMirror ? { type: 'mirror', cols, label: 'Reflejar la página horizontalmente', auto: false } : null);
        }
    }

    function checkDensity(page, ds, col) {
        const mods = page.elements.filter(e => e.slot);
        const cols = ds.cols || 4, rows = ds.rows || 6;
        const taken = new Set();
        mods.forEach(e => { for (let r = e.slot.r; r < e.slot.r + e.slot.rs; r++) for (let c = e.slot.c; c < e.slot.c + e.slot.cs; c++) taken.add(`${r}:${c}`); });
        const coverage = taken.size / (cols * rows);
        if (mods.length >= 9 || (mods.length >= 7 && coverage > 0.92)) col.add('density', 'warn', page.number, null, `Página saturada: ${mods.length} módulos ocupan el ${Math.round(coverage * 100)} % de la retícula`, 'Quita un módulo secundario para dejar respirar la composición');
        if (page.role !== 'rest' && page.role !== 'cover' && mods.length > 0 && coverage < 0.16) col.add('density', 'info', page.number, null, `Página casi vacía (${Math.round(coverage * 100)} % de la retícula)`, 'Si no es un descanso intencionado, añade contenido o aumenta la escala');
        const ov = page.overprints;
        if (ov.length > 6) {
            const removable = ov.filter(o => DECOR_REMOVAL_ORDER.includes(o.kind)).sort((a, b) => DECOR_REMOVAL_ORDER.indexOf(a.kind) - DECOR_REMOVAL_ORDER.indexOf(b.kind));
            const extra = removable[0];
            col.add('density', 'warn', page.number, null, `${ov.length} elementos decorativos en una página: demasiado ornamento`, 'Deja solo los que tienen una función', extra
                ? { type: 'overprintRemove', id: extra.id, label: `Quitar un ${extra.kind} decorativo`, auto: true } : null);
        }
        if (ds.density === 'airy' && coverage > 0.85 && mods.length >= 6) col.add('density', 'info', page.number, null, 'La dirección es aireada y esta página está muy llena', 'Revisa si encaja con el resto de la publicación');
    }

    function checkConsistency(page, ds, col, doc) {
        const accent = ds.accentColor && /^#[0-9a-f]{6}$/i.test(ds.accentColor) ? ds.accentColor.toLowerCase() : null;
        if (accent) {
            page.overprints.forEach(it => {
                if (!GRAPHIC_KINDS.includes(it.kind) || !it.color) return;
                if (String(it.color).toLowerCase() !== accent) {
                    col.add('consistency', 'warn', page.number, null, `Un ${it.kind} usa ${it.color}, distinto del acento de la dirección (${accent})`, 'El lenguaje gráfico usa un solo color de acento', { type: 'overprintPatch', id: it.id, patch: { color: accent }, label: `Pasar el ${it.kind} al color de acento`, auto: true });
                }
            });
        }
        if (page.number > 1 && Array.isArray(ds.decoratives) && ds.decoratives.includes('folios') && !page.overprints.some(o => o.kind === 'folio') && page.role !== 'cover') {
            doc.missingFolios.push(page.number);
        }
    }

    // ---- Producción: estimación de desborde y mediciones reales ----------------------------------------------------
    function checkProduction(page, ds, col) {
        page.elements.forEach(e => {
            if (!TEXT_KEYS.includes(e.type) || !e.slot || e.type === 'masthead' || e.type === 'headline') return;
            const text = typeof e.content.text === 'string' ? e.content.text : '';
            if (!text) return;
            const size = Number.isFinite(e.style.size) ? e.style.size : (e.type === 'body1' ? 9.5 : 10);
            const columns = e.type === 'body1' && Number.isInteger(e.style.columns) ? e.style.columns : 1;
            const cap = estimateTextCapacity(e.slot, ds, size, Number.isFinite(e.style.lineHeight) ? e.style.lineHeight : 1.38);
            const capacity = Math.floor(cap * (columns > 1 ? 0.96 : 1));
            if (text.length > capacity * 1.25) {
                const trimmed = trimToSentences(text, Math.floor(capacity * 1.05));
                col.add('production', 'warn', page.number, e.type, `«${e.type}»: ${text.length} caracteres para una caja de unos ${capacity} (riesgo de texto cortado)`, 'Acorta el texto o amplía la caja', trimmed.length < text.length && !e.locked
                    ? { type: 'content', element: e.type, field: 'text', text: trimmed, label: `Acortar «${e.type}» por frases (${trimmed.length} car.)`, auto: false } : null);
            }
        });
        page.elements.forEach(e => {
            if (PHOTO_KEYS.includes(e.type) && !(e.content && e.content.url)) col.add('production', 'info', page.number, e.type, `«${e.type}» aún no tiene foto (marcador de posición)`, 'Sube una imagen antes de exportar');
        });
    }

    const MEASURED_RULES = {
        corte: { category: 'production', severity: 'error', fix: { type: 'delegate', name: 'autoFixOverflowEverywhere', label: 'Acortar los textos cortados', auto: true } },
        ppp: { category: 'production', severity: 'error', fix: null },
        'ppp-imprenta': { category: 'production', severity: 'info', fix: null },
        contraste: { category: 'legibility', severity: 'warn', fix: null },
        fuentes: { category: 'production', severity: 'info', fix: null },
        'fuera-hoja': { category: 'production', severity: 'error', fix: null },
        'fuera-caja': { category: 'production', severity: 'warn', fix: null }
    };

    /** Número de página (1-based) de un aviso medido por collectExportChecks(). */
    function measuredPageNumber(item) {
        if (Number.isInteger(item.magPage)) return item.magPage + 1;
        if (Number.isInteger(item.socSlide)) return item.socSlide + 1;
        if (Number.isInteger(item.infogSlide)) return item.infogSlide + 1;
        if (Number.isInteger(item.panel)) return item.panel + 1;
        return item.pageKey === 'right' && /izquierda|derecha/i.test(item.pageLabel || '') ? 2 : 1;
    }

    function addMeasured(measured, col, pages) {
        const seenDelegate = new Set();
        (Array.isArray(measured) ? measured : []).forEach(item => {
            if (!isObj(item)) return;
            const rule = MEASURED_RULES[item.kind];
            if (!rule) return;
            const page = measuredPageNumber(item);
            let fix = rule.fix ? Object.assign({}, rule.fix) : null;
            if (fix && fix.type === 'delegate') { if (seenDelegate.has(fix.name)) fix = null; else seenDelegate.add(fix.name); }
            // Foto de baja resolución con zoom: volver al encuadre completo gana resolución
            if (item.kind === 'ppp') {
                const pg = pages.find(p => p.number === page);
                const el = pg && pg.elements.find(e => e.type === item.key);
                if (el && el.crop && el.crop.zoom > 1) fix = { type: 'crop', element: item.key, patch: { zoom: 1 }, label: `Quitar el zoom de «${item.key}» para ganar resolución`, auto: true };
            }
            // Contraste medido: se conoce el color real del texto y del fondo, así que se puede proponer el color exacto que cumple.
            if (item.kind === 'contraste' && item.key && /^#[0-9a-f]{6}$/i.test(item.fgHex || '') && /^#[0-9a-f]{6}$/i.test(item.bgHex || '') && (!item.field || item.field === 'text')) {
                // Margen sobre el mínimo: la medición real mezcla transparencias que el cálculo con colores planos no ve.
                const target = adjustForContrast(item.fgHex, item.bgHex, Math.max(4.5, Number(item.minRatio) || 4.5) + 0.4);
                const pg = pages.find(p => p.number === page);
                const el = pg && pg.elements.find(e => e.type === item.key);
                if (el && !el.locked && !(el.style && el.style.bg)) {
                    const need = Math.max(4.5, Number(item.minRatio) || 4.5);
                    // Si ni el blanco ni el negro alcanzan sobre ese fondo (un velo gris medio), hay que oscurecer el fondo, no el texto.
                    if (contrastRatioHex(target, item.bgHex) < need + 0.4) {
                        fix = { type: 'style', element: item.key, patch: { fg: '#fafafa', backdrop: 'scrim', backdropOpacity: 0.85 }, label: `Oscurecer el fondo de «${item.key}» (velo al 85 %) para cumplir el contraste`, auto: true };
                    } else {
                        fix = { type: 'style', element: item.key, patch: { fg: target }, label: `Ajustar el color del texto de «${item.key}» (${target}) para cumplir el contraste`, auto: true };
                    }
                }
            }
            col.add(rule.category, rule.severity, page, item.key || null, String(item.text || item.kind), item.kind === 'ppp' ? 'Usa una foto de mayor resolución o reduce el tamaño del marco' : '', fix);
        });
    }

    // ---- Continuidad -----------------------------------------------------------------------------------------------
    function layoutSignature(page, cols, rows) {
        const by = (t) => (page.elements.find(e => e.type === t) || {}).slot;
        const quad = (s) => s ? `${s.c + (s.cs - 1) / 2 <= (cols + 1) / 2 ? 'L' : 'R'}${s.r + (s.rs - 1) / 2 <= (rows + 1) / 2 ? 'T' : 'B'}` : '-';
        const wide = (s) => (s && s.cs >= cols ? 'W' : 'n');
        const h = by('heroImg'), t = by('headline'), b = by('body1');
        return `${quad(h)}${wide(h)}|${quad(t)}${wide(t)}|${quad(b)}`;
    }

    function checkContinuity(pages, ds, col, mode) {
        if (!contLib || !contLib.auditContinuity || pages.length < 2) return null;
        const cols = ds.cols || 4, rows = ds.rows || 6;
        const forAudit = pages.map(p => ({
            role: p.role, variantId: p.variantId || layoutSignature(p, cols, rows), signature: layoutSignature(p, cols, rows), density: p.density,
            tension: null,
            elements: p.elements.map(e => ({ type: e.type })).concat(p.overprints.map(o => ({ type: 'overprint', overprintKind: o.kind, color: o.color, text: o.text, bridge: o.bridge })))
        }));
        const expect = { motif: Array.isArray(ds.decoratives) && ds.decoratives.includes('geometric_blocks'), folio: Array.isArray(ds.decoratives) && ds.decoratives.includes('folios') };
        const audit = contLib.auditContinuity(forAudit, { mode, expect });
        // Sin curva de tensión en documentos del editor: solo se atienden la variedad y la coherencia gráfica.
        const relevant = ['variety', 'folioFormat', 'accent', 'densityRun', 'folio', 'motif'];
        audit.checks.filter(c => !c.ok && relevant.includes(c.id)).forEach(c => col.add('continuity', c.id === 'variety' ? 'warn' : 'info', null, null, `${c.label}: ${c.detail}`, 'Revisa la secuencia de páginas'));
        return audit;
    }

    // ---- Revisión completa -------------------------------------------------------------------------------------------
    /**
     * Revisa un conjunto de páginas del modelo común.
     * opts: { designSystem, mode, measured }
     * Devuelve { score, grade, categories, issues, fixes, autoFixes, summary, continuity }.
     */
    function reviewPages(pages, opts = {}) {
        const ds = Object.assign({ cols: 4, rows: 6, paperTheme: 'white', paperFormat: 'a4' }, opts.designSystem || {});
        const mode = opts.mode || ds.mode || 'magazine';
        const paper = ds.customPaperBg && /^#[0-9a-f]{6}$/i.test(ds.customPaperBg) ? { bg: ds.customPaperBg, fg: (PAPER_TONES[ds.paperTheme] || PAPER_TONES.white).fg } : (PAPER_TONES[ds.paperTheme] || PAPER_TONES.white);
        const col = makeCollector();
        const doc = { missingFolios: [] };
        pages.forEach(page => {
            checkHierarchy(page, ds, col);
            checkLegibility(page, ds, col, paper);
            checkCollisions(page, ds, col);
            checkBalance(page, ds, col, mode);
            checkDensity(page, ds, col);
            checkConsistency(page, ds, col, doc);
            checkProduction(page, ds, col);
        });
        if (doc.missingFolios.length) col.add('consistency', 'info', null, null, `Faltan folios en ${doc.missingFolios.length} página(s): ${doc.missingFolios.slice(0, 6).join(', ')}${doc.missingFolios.length > 6 ? '…' : ''}`, 'La dirección declara folios y no aparecen en todas las páginas');
        // variedad y coherencia a nivel de publicación (hojas independientes no tienen continuidad que medir)
        const continuity = (mode === 'editorial' || pages.length < 3) ? null : checkContinuity(pages, ds, col, mode);
        addMeasured(opts.measured, col, pages);

        const categories = CATEGORIES.map(c => {
            const list = col.issues.filter(i => i.category === c.id);
            const penalty = list.reduce((s, i) => s + (SEVERITY_PENALTY[i.severity] || 0), 0);
            return { id: c.id, label: c.label, weight: c.weight, score: Math.round(clamp(100 - penalty, 0, 100)), errors: list.filter(i => i.severity === 'error').length, warnings: list.filter(i => i.severity === 'warn').length, infos: list.filter(i => i.severity === 'info').length };
        });
        const avg = categories.reduce((s, c) => s + c.score * c.weight, 0) / categories.reduce((s, c) => s + c.weight, 0);
        // Un error pesa más que su categoría: una publicación con fallos graves no puede puntuar como buena por la media.
        const errorCount = col.issues.filter(i => i.severity === 'error').length;
        const warnCount = col.issues.filter(i => i.severity === 'warn').length;
        const score = Math.round(clamp(avg - Math.min(30, errorCount * 4) - Math.min(10, warnCount * 0.5), 0, 100));
        const grade = score >= 90 ? 'excelente' : score >= 75 ? 'buena' : score >= 55 ? 'mejorable' : 'insuficiente';
        const order = { error: 0, warn: 1, info: 2 };
        const issues = col.issues.slice().sort((a, b) => order[a.severity] - order[b.severity] || (a.page || 0) - (b.page || 0));
        return {
            score, grade, categories, issues, fixes: col.fixes,
            autoFixes: col.fixes.filter(f => f.auto),
            summary: { errors: issues.filter(i => i.severity === 'error').length, warnings: issues.filter(i => i.severity === 'warn').length, infos: issues.filter(i => i.severity === 'info').length, pages: pages.length },
            continuity
        };
    }

    function reviewSpec(spec, opts = {}) {
        const s = isObj(spec) ? spec : {};
        const d = isObj(s.designSystem) ? s.designSystem : {};
        const docInfo = isObj(s.document) ? s.document : {};
        const ds = Object.assign({}, d, { paperFormat: docInfo.paperFormat || 'a4', mode: docInfo.mode });
        return reviewPages(pagesFromSpec(s), Object.assign({ designSystem: ds, mode: docInfo.mode }, opts));
    }

    function reviewDocument(doc, opts = {}) {
        const ds = designSystemFromDocument(doc);
        return reviewPages(pagesFromDocument(doc), Object.assign({ designSystem: ds, mode: ds.mode }, opts));
    }

    // ---- Aplicación de correcciones ---------------------------------------------------------------------------------
    function applyStylePatch(target, patch) {
        Object.keys(patch).forEach(k => { if (patch[k] === null || patch[k] === undefined) delete target[k]; else target[k] = patch[k]; });
    }

    /** Adaptador de una página de DesignSpec (elementos con slot/style/content/crop; overprint con `.overprint`). */
    function specAdapter(page) {
        const el = (type) => (page.elements || []).find(e => e && e.type === type);
        return {
            style(type, patch) { const e = el(type); if (!e) return false; e.style = e.style || {}; applyStylePatch(e.style, patch); if (!Object.keys(e.style).length) delete e.style; return true; },
            slot(type, slot) { const e = el(type); if (!e) return false; e.slot = { c: slot.c, cs: slot.cs, r: slot.r, rs: slot.rs }; delete e.rect; return true; },
            content(type, field, value) { const e = el(type); if (!e) return false; e.content = e.content || {}; e.content[field] = value; return true; },
            crop(type, patch) { const e = el(type); if (!e) return false; e.crop = Object.assign({ x: 50, y: 50, zoom: 1 }, e.crop || {}, patch); return true; },
            overprint(id, patch) { const e = (page.elements || []).find(x => x && x.type === 'overprint' && (x.id === id || (x.overprint && x.overprint.id === id))); if (!e) return false; e.overprint = Object.assign({}, e.overprint, patch); return true; },
            removeOverprint(id) { const i = (page.elements || []).findIndex(x => x && x.type === 'overprint' && (x.id === id || (x.overprint && x.overprint.id === id))); if (i < 0) return false; page.elements.splice(i, 1); return true; },
            slots() { return (page.elements || []).filter(e => e && e.type !== 'overprint' && e.slot); }
        };
    }

    /** Adaptador de un registro del editor (modules / currentSlots / overprints). */
    function recordAdapter(rec) {
        return {
            style(type, patch) { const m = rec.modules && rec.modules[type]; if (!m) return false; m.style = m.style || {}; applyStylePatch(m.style, patch); if (!Object.keys(m.style).length) delete m.style; return true; },
            slot(type, slot) { if (!rec.currentSlots || !rec.currentSlots[type]) return false; rec.currentSlots[type] = { c: slot.c, cs: slot.cs, r: slot.r, rs: slot.rs }; return true; },
            content(type, field, value) { const m = rec.modules && rec.modules[type]; if (!m) return false; m[field] = value; if (m.rich && m.rich[field]) { delete m.rich[field]; if (!Object.keys(m.rich).length) delete m.rich; } return true; },
            crop(type, patch) { const m = rec.modules && rec.modules[type]; if (!m) return false; m.crop = Object.assign({ x: 50, y: 50, zoom: 1 }, m.crop || {}, patch); return true; },
            overprint(id, patch) { const it = (rec.overprints || []).find(o => o.id === id); if (!it) return false; Object.assign(it, patch); return true; },
            removeOverprint(id) { const i = (rec.overprints || []).findIndex(o => o.id === id); if (i < 0) return false; rec.overprints.splice(i, 1); return true; },
            slots() { return Object.keys(rec.currentSlots || {}).map(k => ({ type: k, slot: rec.currentSlots[k] })); }
        };
    }

    /** Aplica una corrección a una página mediante su adaptador. Devuelve true si cambió algo. */
    function applyFix(adapter, fix, ds = {}) {
        if (!fix || !isObj(fix)) return false;
        switch (fix.type) {
            case 'style': return isObj(fix.patch) && adapter.style(fix.element, fix.patch);
            case 'slot': return isObj(fix.slot) && adapter.slot(fix.element, fix.slot);
            case 'content': return typeof fix.text === 'string' && adapter.content(fix.element, fix.field || 'text', fix.text);
            case 'crop': return isObj(fix.patch) && adapter.crop(fix.element, fix.patch);
            case 'overprintPatch': return isObj(fix.patch) && adapter.overprint(fix.id, fix.patch);
            case 'overprintRemove': return adapter.removeOverprint(fix.id);
            case 'mirror': {
                const cols = fix.cols || ds.cols || 4;
                let changed = false;
                adapter.slots().forEach(s => {
                    const slot = s.slot, type = s.type;
                    if (!slot) return;
                    if (adapter.slot(type, { c: cols + 1 - (slot.c + slot.cs - 1), cs: slot.cs, r: slot.r, rs: slot.rs })) changed = true;
                });
                return changed;
            }
            default: return false;
        }
    }

    /** Copia del DesignSpec con las correcciones aplicadas (solo `auto` salvo que se pida otra cosa). */
    function applyFixesToSpec(spec, fixes, opts = {}) {
        const out = clone(spec);
        const applied = [], skipped = [];
        const ds = Object.assign({}, out.designSystem || {});
        (Array.isArray(fixes) ? fixes : []).forEach(fix => {
            if (!fix || fix.type === 'delegate') { if (fix) skipped.push(fix); return; }
            if (!opts.all && !fix.auto) { skipped.push(fix); return; }
            if (fix.type === 'accent') {
                if (out.designSystem && /^#[0-9a-f]{6}$/i.test(fix.color || '')) { out.designSystem.accentColor = fix.color; applied.push(fix); } else skipped.push(fix);
                return;
            }
            const page = (out.pages || []).find(p => p.number === fix.page);
            if (!page) { skipped.push(fix); return; }
            (applyFix(specAdapter(page), fix, ds) ? applied : skipped).push(fix);
        });
        return { spec: out, applied, skipped };
    }

    /** Copia del documento del editor con las correcciones aplicadas a sus registros de página. */
    function applyFixesToDocument(doc, fixes, opts = {}) {
        const out = clone(doc);
        const records = resolvePageRecords(out);
        const ds = designSystemFromDocument(out);
        const applied = [], skipped = [];
        (Array.isArray(fixes) ? fixes : []).forEach(fix => {
            if (!fix || fix.type === 'delegate') { if (fix) skipped.push(fix); return; }
            if (!opts.all && !fix.auto) { skipped.push(fix); return; }
            if (fix.type === 'accent') {
                if (/^#[0-9a-f]{6}$/i.test(fix.color || '')) { out.accentColor = fix.color; applied.push(fix); } else skipped.push(fix);
                return;
            }
            const entry = records.find(r => r.number === fix.page);
            if (!entry) { skipped.push(fix); return; }
            (applyFix(recordAdapter(entry.record), fix, ds) ? applied : skipped).push(fix);
        });
        return { doc: out, applied, skipped };
    }

    /** Textos legibles del plan: agrupa las correcciones automáticas por tipo para mostrarlas al usuario. */
    function describeFixPlan(report) {
        const auto = report && report.autoFixes ? report.autoFixes : [];
        const manual = report && report.fixes ? report.fixes.filter(f => !f.auto) : [];
        return { auto: auto.map(f => ({ id: f.id, page: f.page, label: f.label })), manual: manual.map(f => ({ id: f.id, page: f.page, label: f.label })) };
    }

    return {
        CATEGORIES,
        PAPER_TONES,
        PAPER_PT,
        pagesFromSpec,
        pagesFromDocument,
        resolvePageRecords,
        designSystemFromDocument,
        findFreeSlot,
        estimateTextCapacity,
        trimToSentences,
        measuredPageNumber,
        reviewPages,
        reviewSpec,
        reviewDocument,
        applyFix,
        specAdapter,
        recordAdapter,
        applyFixesToSpec,
        applyFixesToDocument,
        adjustForContrast,
        describeFixPlan
    };
});
