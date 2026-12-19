// Calidad tipográfica medida sobre el texto realmente maquetado (no según los interruptores):
// huérfanas, viudas, palabras sueltas, ríos, escaleras de guiones, líneas fuera de la rejilla y texto cortado.
// El análisis puro vive en lib/quality.js; aquí solo se mide el DOM.

const QUALITY_ROLES = [
    { key: 'headline', selector: '[data-fit-role="headline"]', label: 'Titular', step: 'base', rivers: false },
    { key: 'deck', selector: '[data-fit-role="deck-copy"]', label: 'Bajada', step: 'sub', rivers: true },
    { key: 'body1', selector: '[data-fit-role="body-copy"]', label: 'Cuerpo', step: 'base', rivers: true },
    { key: 'quote', selector: '[data-fit-role="quote-copy"]', label: 'Cita', step: 'sub', rivers: true },
    { key: 'colophon', selector: '[data-fit-role="colophon-copy"]', label: 'Colofón', step: 'base', rivers: true }
];

const QUALITY_DEBOUNCE_MS = 220;
const BASELINE_TOLERANCE = 1.25;

let qualityReport = null;
let qualityTimer = null;
let qualityPrev = null;          // problemas de la medición anterior (id → problema)
let qualityPrevScope = null;     // páginas que cubría
let qualityRepaintTimer = null;
const qualityResolved = new Map(); // problemas corregidos, visibles un rato
const QUALITY_RESOLVED_MS = 30000;
const MEASURE_TOO_LONG = 80;   // caracteres por línea
const MEASURE_TOO_SHORT = 30;
const MAX_SIZES_PER_PAGE = 4;  // cuerpos distintos por página (Müller-Brockmann)
const SUGGESTIONS_KEY = 'atelier_modular_suggestions_v1';

/** ¿Se muestran las sugerencias de composición? (preferencia de la persona, no del documento; por defecto sí) */
function suggestionsEnabled() {
    try { return localStorage.getItem(SUGGESTIONS_KEY) !== 'off'; } catch (err) { return true; }
}

function toggleQualitySuggestions(on) {
    try { localStorage.setItem(SUGGESTIONS_KEY, on ? 'on' : 'off'); } catch (err) { /* sin almacenamiento */ }
    paintQuality();
}

/**
 * Sugerencias (no son errores): medida de línea fuera de lo cómodo y demasiados cuerpos distintos en una página.
 * Una composición de vanguardia puede romperlas a propósito: por eso van aparte y se pueden ocultar.
 */
function qualitySuggestions(report) {
    const out = [];
    report.blocks.forEach(b => {
        if (!b.measure || !['body1', 'deck', 'quote'].includes(b.key)) return;
        if (b.measure.median > MEASURE_TOO_LONG) {
            out.push({ id: b.tag + '|medida-larga', key: b.key, page: b.page, text: `${b.tag}: líneas de ~${b.measure.median} caracteres (lo cómodo es 45–75): estrecha el módulo o ponlo a dos columnas` });
        } else if (b.measure.median < MEASURE_TOO_SHORT) {
            out.push({ id: b.tag + '|medida-corta', key: b.key, page: b.page, text: `${b.tag}: líneas de ~${b.measure.median} caracteres, muy cortas (lo cómodo es 45–75): ensancha el módulo` });
        }
    });
    activePages().forEach(page => {
        const sheet = pageEl(page, 'sheet');
        if (!sheet) return;
        const sizes = new Set(Array.from(sheet.querySelectorAll('[data-fit-role]'))
            .filter(el => el.getAttribute('data-fit-role') !== 'deck-kicker' && (el.textContent || '').trim())
            .map(el => Math.round(parseFloat(getComputedStyle(el).fontSize) * 2) / 2));
        if (sizes.size > MAX_SIZES_PER_PAGE) {
            out.push({ id: pageTag(page) + '|tamanos', key: 'headline', page, text: `${sizes.size} cuerpos distintos en ${activePages().length > 1 ? (page === 'left' ? 'la hoja izquierda' : 'la hoja derecha') : 'la página'} (${[...sizes].sort((a, b) => b - a).join(', ')} pt): conviene no pasar de ${MAX_SIZES_PER_PAGE} para que la jerarquía se lea` });
        }
    });
    return out;
}

function qualitySuggestionsHtml(report) {
    const on = suggestionsEnabled();
    const list = on ? qualitySuggestions(report) : [];
    const toggle = `<label class="flex items-center justify-between gap-2 text-[10px] text-zinc-500 cursor-pointer"><span>Sugerencias de medida y cuerpos</span><input type="checkbox" ${on ? 'checked' : ''} onchange="toggleQualitySuggestions(this.checked)" class="w-3.5 h-3.5 accent-amber-500 rounded cursor-pointer"></label>`;
    if (!on) return `<div class="pt-2 border-t border-zinc-800">${toggle}</div>`;
    const items = list.length
        ? `<ul class="space-y-1">${list.map(i => `<li><button type="button" onclick="locateModule('${i.key}', '${i.page}')" class="flex gap-1.5 w-full text-left text-[10.5px] text-sky-300 leading-snug hover:text-sky-200"><i class="fa-solid fa-lightbulb mt-0.5 shrink-0"></i><span class="flex-1">${escapeHtml(i.text)}</span></button></li>`).join('')}</ul>`
        : '<p class="text-[10.5px] text-zinc-500">Sin sugerencias: la medida de línea y los cuerpos están en lo habitual.</p>';
    return `<div class="pt-2 border-t border-zinc-800 space-y-1.5">${toggle}${items}</div>`;
}
let qualityZine = null;          // resumen de todo el fanzine (se mide a petición)
let qualityZineRunning = false;

let probeHost = null;
const metricsCache = new Map();

/**
 * Ascenso y descenso (px de diseño) con los que el motor de maquetación coloca una fuente. Se calibran sobre un
 * elemento oculto con la misma fuente: una sonda sin altura alineada a la línea base da la base real, sin fiarse de
 * las métricas del canvas (que pueden diferir un par de píxeles en algunas fuentes).
 */
function fontMetricsFor(element) {
    const cs = getComputedStyle(element);
    const key = [cs.fontStyle, cs.fontWeight, cs.fontStretch, cs.fontSize, cs.fontFamily, cs.fontVariationSettings, cs.fontFeatureSettings].join('|');
    let m = metricsCache.get(key);
    if (m) return m;

    if (!probeHost) {
        probeHost = document.createElement('div');
        probeHost.setAttribute('aria-hidden', 'true');
        probeHost.style.cssText = 'position:fixed;left:-10000px;top:0;visibility:hidden;white-space:nowrap;pointer-events:none;line-height:normal;';
        probeHost.innerHTML = '<span data-probe="base" style="display:inline-block;width:0;height:0"></span><span data-probe="text">Hg</span>';
        document.body.appendChild(probeHost);
    }
    Object.assign(probeHost.style, {
        fontStyle: cs.fontStyle, fontWeight: cs.fontWeight, fontStretch: cs.fontStretch, fontSize: cs.fontSize,
        fontFamily: cs.fontFamily, fontVariationSettings: cs.fontVariationSettings, fontFeatureSettings: cs.fontFeatureSettings
    });
    const base = probeHost.querySelector('[data-probe="base"]').getBoundingClientRect();
    const text = probeHost.querySelector('[data-probe="text"]').getBoundingClientRect();
    m = { a: base.bottom - text.top, d: text.bottom - base.bottom };
    // Mientras cargan las fuentes la medida corresponde a una fuente provisional: no se guarda.
    if (!document.fonts || document.fonts.status === 'loaded') {
        metricsCache.set(key, m);
        if (metricsCache.size > 200) metricsCache.clear();
    }
    return m;
}

function invalidateFontMetrics() {
    metricsCache.clear();
}

/** Nodos de texto de lectura (se omiten la capitular flotante y las etiquetas decorativas). */
function* flowTextNodes(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
        if (!node.nodeValue.trim()) continue;
        const parent = node.parentElement;
        if (!parent || getComputedStyle(parent).float !== 'none') continue;
        if (parent.closest('.maximalist-pill')) continue; // etiqueta decorativa: no es texto de lectura ni sigue la rejilla
        yield node;
    }
}

/** Línea base (px de diseño, relativa a la hoja) de la primera línea de texto de un bloque, medida con el layout real. */
function measureFirstBaseline(el, sheetRect) {
    const range = document.createRange();
    for (const node of flowTextNodes(el)) {
        const text = node.nodeValue;
        const start = text.search(/[^\s\u00a0\u00ad]/);
        if (start < 0) continue;
        range.setStart(node, start);
        range.setEnd(node, start + 1);
        const rect = Array.from(range.getClientRects()).find(r => r.width > 0.2 && r.height > 0.2);
        if (!rect) continue;
        return (rect.top - sheetRect.top) / view.scale + fontMetricsFor(node.parentElement).a;
    }
    return null;
}

/** Fragmentos de palabra (uno por línea que ocupa la palabra) con coordenadas de diseño relativas a la hoja. */
function collectFragments(el, sheetRect) {
    const k = 1 / view.scale;
    const frags = [];
    const range = document.createRange();
    const re = /[^\s\u00a0]+/g;
    for (const node of flowTextNodes(el)) {
        const m = fontMetricsFor(node.parentElement);
        const text = node.nodeValue;
        re.lastIndex = 0;
        let w;
        while ((w = re.exec(text))) {
            range.setStart(node, w.index);
            range.setEnd(node, w.index + w[0].length);
            const rects = Array.from(range.getClientRects()).filter(r => r.width > 0.5 && r.height > 0.5);
            rects.forEach((r, i) => frags.push({
                x1: (r.left - sheetRect.left) * k,
                x2: (r.right - sheetRect.left) * k,
                top: (r.top - sheetRect.top) * k + m.a, // línea base: agrupa bien aunque haya tamaños mezclados
                bottom: (r.bottom - sheetRect.top) * k,
                len: w[0].replace(/\u00ad/g, '').length, // sin los guiones blandos (no se ven)
                cont: i < rects.length - 1,
                ref: { node, start: w.index, end: w.index + w[0].length }
            }));
        }
    }
    return frags;
}

function measureBlock(el, role, page, sheetRect) {
    const cell = el.closest('.module-cell');
    const base = { page, role: role.label, key: role.key, tag: moduleTag(role.key, page), lines: 0, orphans: 0, widows: 0, looseLast: 0, rivers: [], ladders: [], maxHyphenRun: 0, overflow: false, baseline: null, skipped: false };
    if (cell && cell.style.rotate) { base.skipped = true; return base; } // módulo inclinado: las cajas del navegador no sirven

    const frags = collectFragments(el, sheetRect);
    if (!frags.length) return base;

    const k = 1 / view.scale;
    const fontSize = parseFloat(getComputedStyle(el).fontSize) || 10;
    const colCount = parseInt(el.style.columnCount, 10) || 1;
    const colGap = parseFloat(el.style.columnGap) || 0;
    const er = el.getBoundingClientRect();
    const left = (er.left - sheetRect.left) * k;
    const colWidth = (er.width * k - colGap * (colCount - 1)) / colCount;
    const colOf = colCount > 1
        ? (x) => Math.max(0, Math.min(colCount - 1, Math.floor((x - left + 0.5) / (colWidth + colGap))))
        : () => 0;

    const lines = groupLines(frags, colOf, fontSize * 0.45);
    const opts = { em: fontSize };
    if (!role.rivers) { opts.riverMinRun = Infinity; opts.riverLongRun = Infinity; }
    Object.assign(base, analyzeBlock(lines, opts));

    // ¿Se sale de su caja? (texto cortado por overflow)
    const container = el.parentElement;
    if (container) {
        const cr = container.getBoundingClientRect();
        const bottom = (cr.bottom - sheetRect.top) * k;
        const right = (cr.right - sheetRect.left) * k;
        const maxBottom = Math.max(...frags.map(f => f.bottom));
        const maxRight = Math.max(...frags.map(f => f.x2));
        base.overflow = maxBottom > bottom + 1.5 || maxRight > right + 1.5;
    }

    if (state.snapToBaseline) {
        if ((role.key === 'colophon' && el.style.lineHeight === '1.16') || (cell && cell.hasAttribute('data-lh'))) {
            base.baseline = null;
        } else {
            const useSub = (role.step === 'sub' || (role.key === 'colophon' && typeof infographicActive === 'function' && infographicActive())) && state.showBaselineSubgrid;
            const step = useSub ? state.baselineStep / 2 : state.baselineStep;
            base.baseline = misalignedBaselines(lines.map(l => l.y), step, getContentInsets(page).top, BASELINE_TOLERANCE);
        }
    }
    return base;
}

function measureQuality(pages = activePages()) {
    const blocks = [];
    pages.forEach(page => {
        const sheet = pageEl(page, 'sheet');
        if (!sheet || sheet.clientHeight === 0) return;
        const sheetRect = sheet.getBoundingClientRect();
        QUALITY_ROLES.forEach(role => {
            const el = sheet.querySelector(role.selector);
            if (el) blocks.push(measureBlock(el, role, page, sheetRect));
        });
    });

    const sum = (f) => blocks.reduce((n, b) => n + f(b), 0);
    return {
        blocks,
        spread: state.viewMode === 'spread',
        snap: state.snapToBaseline,
        totals: {
            lines: sum(b => b.lines),
            orphansWidows: sum(b => b.orphans + b.widows + b.looseLast),
            rivers: sum(b => b.rivers.length),
            ladders: sum(b => b.ladders.length),
            overflow: sum(b => (b.overflow ? 1 : 0)),
            baselineTotal: sum(b => (b.baseline ? b.baseline.total : 0)),
            baselineOff: sum(b => (b.baseline ? b.baseline.off : 0)),
            skipped: sum(b => (b.skipped ? 1 : 0))
        }
    };
}

/**
 * Problemas de un bloque como datos: { id, kind, text, key, page, pageTag, tag }.
 * El id (módulo + tipo de problema) permite comparar dos mediciones y saber qué se corrigió y qué es nuevo.
 */
function blockIssueList(b) {
    const where = b.tag || b.role;
    const out = [];
    const add = (kind, text, suffix = '') => out.push({ id: where + '|' + kind + suffix, kind, text: where + ': ' + text, key: b.key, page: b.page, pageTag: pageTag(b.page), tag: where });
    if (b.orphans) add('huerfana', 'huérfana, la primera línea queda sola al pie de la columna');
    if (b.widows) add('viuda', 'viuda, la última línea queda sola al inicio de una columna');
    if (b.looseLast) add('suelta', 'la última línea es una palabra suelta');
    b.rivers.forEach((r, i) => add('rio', `río de ${r.len} líneas (líneas ${r.from + 1}–${r.to + 1})`, '|' + i));
    b.ladders.forEach((l, i) => add('escalera', `${l.len} líneas seguidas terminan en guion`, '|' + i));
    if (b.overflow) add('corte', 'el texto no cabe y queda cortado');
    if (b.baseline && b.baseline.off) add('base', `${b.baseline.off} de ${b.baseline.total} líneas fuera de la línea base (hasta ${b.baseline.maxDev.toFixed(1)} px)`);
    return out;
}

/** Frases legibles de los problemas de un bloque. */
function describeBlockIssues(b) {
    return blockIssueList(b).map(i => i.text);
}

function qualityChip(ok, icon, text, warn = false) {
    const tone = ok ? 'text-emerald-400' : (warn ? 'text-amber-400' : 'text-red-400');
    const mark = ok ? 'fa-check-double' : 'fa-triangle-exclamation';
    return `<span class="flex items-center gap-1 ${tone}"><i class="fa-solid ${icon || mark}"></i> ${text}</span>`;
}

function paintQuality() {
    const bar = document.getElementById('quality-inspector-bar');
    const report = qualityReport;
    if (!bar || !report) return;
    const t = report.totals;
    const sep = '<span class="text-zinc-600">•</span>';

    const chips = [
        qualityChip(t.orphansWidows === 0, null, `${t.orphansWidows} Huérfanas/viudas`),
        qualityChip(t.rivers === 0, null, `${t.rivers} Ríos`, true),
        qualityChip(t.ladders === 0, null, `${t.ladders} Escaleras`, true)
    ];
    if (!report.snap) {
        chips.push('<span class="flex items-center gap-1 text-zinc-400"><i class="fa-solid fa-unlock"></i> Base libre</span>');
    } else {
        const pct = t.baselineTotal ? Math.round(100 * (t.baselineTotal - t.baselineOff) / t.baselineTotal) : 100;
        chips.push(qualityChip(t.baselineOff === 0, 'fa-lock', `Base ${pct}%`, true));
    }
    if (t.overflow) chips.push(qualityChip(false, null, `${t.overflow} Cortes`));

    const list = report.blocks.flatMap(blockIssueList);
    const issues = list.map(i => i.text);
    bar.innerHTML = chips.join(sep);
    bar.title = issues.length ? issues.join('\n') : `Sin problemas en ${t.lines} líneas medidas`;

    // Comparación con la medición anterior (solo de las mismas páginas): qué se corrigió y qué es nuevo.
    const now = Date.now();
    const scope = new Set(report.blocks.map(b => pageTag(b.page)));
    const current = new Map(list.map(i => [i.id, i]));
    const fresh = new Set();
    if (qualityPrev) {
        qualityPrev.forEach((issue, id) => {
            if (scope.has(issue.pageTag) && !current.has(id)) qualityResolved.set(id, { text: issue.text, at: now });
        });
        current.forEach((issue, id) => {
            if (qualityResolved.has(id)) qualityResolved.delete(id);
            if (scope.has(issue.pageTag) && qualityPrevScope && qualityPrevScope.has(issue.pageTag) && !qualityPrev.has(id)) fresh.add(id);
        });
    }
    qualityPrev = current;
    qualityPrevScope = scope;
    qualityResolved.forEach((r, id) => { if (now - r.at > QUALITY_RESOLVED_MS) qualityResolved.delete(id); });
    if (qualityResolved.size) {
        clearTimeout(qualityRepaintTimer);
        qualityRepaintTimer = setTimeout(paintQuality, QUALITY_RESOLVED_MS + 300);
    }

    const panel = document.getElementById('quality-report');
    if (panel) {
        const time = new Date(report.at || now).toLocaleTimeString('es-ES');
        const skipped = t.skipped ? `<p class="text-[10px] text-zinc-500">${t.skipped} bloque(s) inclinado(s) sin medir.</p>` : '';
        const head = `<div class="flex items-center justify-between gap-2 text-[10px] text-zinc-500"><span>Actualizado a las ${time} · se mide solo al cambiar algo</span><button type="button" onclick="runQualityMeasure()" class="px-1.5 py-0.5 rounded border border-zinc-700 hover:border-amber-500 text-zinc-300">Medir ahora</button></div>${list.length ? '<button type="button" id="btn-autofix" onclick="autoFixQuality()" class="w-full py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black text-[11px] font-bold flex items-center justify-center gap-1.5" style="background-color: var(--ed-accent)" title="Prueba pequeños ajustes de espaciado y recorta lo que no cabe; se puede deshacer con Ctrl+Z"><i class="fa-solid fa-wand-magic-sparkles"></i> Corregir automáticamente</button>' : ''}`;
        const item = (i) => `<li><button type="button" onclick="locateModule('${i.key}', '${i.page}')" title="Ver dónde está" class="flex gap-1.5 w-full text-left text-[10.5px] text-amber-300 leading-snug hover:text-amber-200"><i class="fa-solid fa-triangle-exclamation mt-0.5 shrink-0"></i><span class="flex-1 underline decoration-dotted underline-offset-2">${escapeHtml(i.text)}</span>${fresh.has(i.id) ? '<span class="shrink-0 text-[9px] font-mono uppercase text-red-300 border border-red-400/50 rounded px-1">nuevo</span>' : ''}</button></li>`;
        const body = list.length
            ? `<ul class="space-y-1">${list.map(item).join('')}</ul>`
            : `<p class="text-[10.5px] text-emerald-400 flex items-center gap-1.5"><i class="fa-solid fa-check-double"></i> Sin problemas en ${t.lines} líneas medidas.</p>`;
        const fixed = qualityResolved.size
            ? `<ul class="space-y-1 pt-1 border-t border-zinc-800">${[...qualityResolved.values()].map(r => `<li class="flex gap-1.5 text-[10.5px] text-emerald-400 leading-snug"><i class="fa-solid fa-circle-check mt-0.5 shrink-0"></i><span class="line-through decoration-emerald-500/50">${escapeHtml(r.text)}</span><span class="shrink-0 text-[9px] font-mono uppercase">corregido</span></li>`).join('')}</ul>`
            : '';
        const advice = typeof brockmannAdviceHtml === 'function' ? brockmannAdviceHtml() : '';
        panel.innerHTML = '<div class="space-y-2">' + head + body + fixed + skipped + advice + qualitySuggestionsHtml(report) + qualityZineHtml() + '</div>';
    }
}

function runQualityMeasure() {
    qualityTimer = null;
    if (typeof present !== 'undefined' && present.active) return;
    // Durante la animación de módulos las cajas están transformadas: se vuelve a intentar al terminar.
    if (document.querySelector('.module-cell[style*="transform"]')) {
        qualityTimer = setTimeout(runQualityMeasure, 300);
        return;
    }
    try {
        qualityReport = measureQuality();
        qualityReport.at = Date.now();
        if (qualityZine && !qualityZineRunning) qualityZine.stale = true; // el resumen del fanzine ya no corresponde al documento
        paintQuality();
    } catch (err) {
        console.warn('No se pudo medir la calidad tipográfica:', err);
    }
}

/** Programa una medición (agrupa ráfagas: sliders, escritura, redimensionado). */
function scheduleQualityMeasure() {
    if (qualityTimer) clearTimeout(qualityTimer);
    qualityTimer = setTimeout(runQualityMeasure, QUALITY_DEBOUNCE_MS);
}

// Compatibilidad con el resto del código: "actualizar el inspector" = volver a medir.
function updateQualityInspector() {
    scheduleQualityMeasure();
}

/** Líneas de lectura de un bloque (con referencias a los nodos de texto de cada palabra). */
function readBlockLines(el, sheetRect) {
    const k = 1 / view.scale;
    const frags = collectFragments(el, sheetRect);
    if (!frags.length) return [];
    const fontSize = parseFloat(getComputedStyle(el).fontSize) || 10;
    const colCount = parseInt(el.style.columnCount, 10) || 1;
    const colGap = parseFloat(el.style.columnGap) || 0;
    const er = el.getBoundingClientRect();
    const left = (er.left - sheetRect.left) * k;
    const colWidth = (er.width * k - colGap * (colCount - 1)) / colCount;
    const colOf = colCount > 1
        ? (x) => Math.max(0, Math.min(colCount - 1, Math.floor((x - left + 0.5) / (colWidth + colGap))))
        : () => 0;
    return groupLines(frags, colOf, fontSize * 0.45);
}

/**
 * Limita los guiones consecutivos al final de línea (como "hyphenate-limit-lines" de InDesign, que los
 * navegadores no implementan): si hay más de maxRun líneas seguidas con guion, la palabra que provoca la
 * escalera deja de poder partirse. Solo toca el texto mostrado, no el documento.
 */
function limitHyphenLadders(el, sheetRect, maxRun = 2) {
    for (let pass = 0; pass < 8; pass++) {
        const lines = readBlockLines(el, sheetRect);
        let target = null;
        const cols = [...new Set(lines.map(l => l.col))];
        for (const c of cols) {
            let run = 0;
            for (const line of lines.filter(l => l.col === c)) {
                const last = line.words[line.words.length - 1];
                run = last && last.cont ? run + 1 : 0;
                if (run > maxRun) { target = last; break; }
            }
            if (target) break;
        }
        if (!target || !target.ref) return;
        const { node, start, end } = target.ref;
        const text = node.nodeValue;
        const word = text.slice(start, end);
        if (!word.includes('\u00AD')) return; // el corte no viene de un guion blando: no se puede evitar aquí
        node.nodeValue = text.slice(0, start) + word.replace(/\u00AD/g, '') + text.slice(end);
    }
}

// ---- Fanzine: todas las páginas ---------------------------------------------------------------------------
/** Mide las 9 hojas del fanzine (visita cada una y vuelve a la que estaba abierta). */
async function measureZineQuality() {
    if (!zineActive() || qualityZineRunning) return;
    qualityZineRunning = true;
    try {
        const rows = [];
        await zineWithPanels(async () => {
            for (let i = 0; i <= ZINE_PAGE_COUNT; i++) {
                zineGoto(i);
                const q = measureQuality();
                rows.push({ index: i, title: zinePanelLabel(i), lines: q.totals.lines, issues: q.blocks.flatMap(blockIssueList) });
            }
        });
        qualityZine = { at: Date.now(), rows, stale: false };
    } finally {
        qualityZineRunning = false;
    }
    runQualityMeasure();
}

function qualityZineHtml() {
    if (!zineActive()) return '';
    const btn = `<button type="button" onclick="measureZineQuality()" class="px-1.5 py-0.5 rounded border border-zinc-700 hover:border-amber-500 text-zinc-300 text-[10px]">${qualityZine ? 'Volver a medir' : 'Medir las 9 páginas'}</button>`;
    if (!qualityZine) return `<div class="pt-2 border-t border-zinc-800 flex items-center justify-between gap-2 text-[10px] text-zinc-500"><span>Esto mide la página abierta.</span>${btn}</div>`;
    const total = qualityZine.rows.reduce((n, r) => n + r.issues.length, 0);
    const rows = qualityZine.rows.map(r => r.issues.length
        ? `<li><button type="button" onclick="zineSelect(${r.index})" class="flex w-full justify-between gap-2 text-left text-[10.5px] text-amber-300 hover:text-amber-200"><span>${escapeHtml(r.title)}</span><span>${r.issues.length} problema${r.issues.length === 1 ? '' : 's'}</span></button></li>`
        : `<li class="flex justify-between text-[10.5px] text-emerald-400"><span>${escapeHtml(r.title)}</span><span>sin problemas</span></li>`).join('');
    return `<div class="pt-2 border-t border-zinc-800 space-y-1"><div class="flex items-center justify-between gap-2 text-[10px] ${qualityZine.stale ? 'text-amber-400' : 'text-zinc-500'}"><span>Fanzine completo · ${new Date(qualityZine.at).toLocaleTimeString('es-ES')} · ${total} problema${total === 1 ? '' : 's'}${qualityZine.stale ? ' (desactualizado)' : ''}</span>${btn}</div><ul class="space-y-0.5">${rows}</ul></div>`;
}

// ---- Localizar un módulo desde el informe -----------------------------------------------------------------
function locateModule(key, page) {
    const grid = pageEl(page, 'grid');
    const cell = grid && grid.querySelector('[data-mod-key="' + key + '"]');
    if (!cell) return;
    cell.scrollIntoView({ block: 'center', inline: 'center', behavior: 'smooth' });
    cell.classList.add('is-locating');
    setTimeout(() => cell.classList.remove('is-locating'), 2200);
}

// ---- Medir mientras se escribe -------------------------------------------------------------------------------
document.addEventListener('input', (e) => {
    const t = e.target;
    if (!t || !t.isContentEditable || !t.closest || !t.closest('.module-cell')) return;
    if (qualityTimer) clearTimeout(qualityTimer);
    qualityTimer = setTimeout(runQualityMeasure, 450);
});
