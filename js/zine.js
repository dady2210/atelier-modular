// Modo fanzine: 8 páginas A7 en una hoja A4 apaisada (más el reverso, un cartel A4 apaisado).
//
// Reutiliza el editor tal cual: cada panel se edita en la «página derecha» de siempre. Al cambiar de panel solo se
// intercambian los datos (módulos, ranuras, plantilla y espejo) y el formato de la hoja (A7 o A4 apaisado). El panel activo
// vive en la raíz de `state`; los demás en `state.zine.panels[i]` (el activo queda en null, así no hay copias duplicadas).
//
//   state.zine = null | { cur, saved, panels[9], metrics }
//   saved: { paperFormat, baselineStep, margin, gap, cols, rows, viewMode, page } — el documento A4 anterior, para poder salir.
//   Paneles 0..7 = páginas 1..8; panel 8 = reverso.
//
// La imposición (qué página va en cada casilla y con qué giro) está en js/lib/zine.js.

const ZINE_KEYS = Array.from({ length: ZINE_PAGE_COUNT + 1 }, (_, i) => 'z' + i);
const ZINE_OPTIONS_KEY = 'atelier_modular_zine_options_v1';

function zineActive() {
    return !!state.zine;
}

function isZinePageKey(page) {
    return typeof page === 'string' && /^z[0-8]$/.test(page) && !!state.zine;
}

function zineIndexOfKey(page) {
    return parseInt(page.slice(1), 10);
}

function zinePageKeys() {
    return ZINE_KEYS;
}

/** Datos de un panel: el activo es la propia raíz del estado. */
function zinePageData(index) {
    return index === state.zine.cur ? state : state.zine.panels[index];
}

function zineTemplatesFor(index) {
    if (index === ZINE_POSTER_INDEX) return ZINE_POSTER_TEMPLATES;
    return ZINE_TEMPLATES[state.gridFamily] || ZINE_TEMPLATES.modular;
}

const zineMetricKey = (index) => (index === ZINE_POSTER_INDEX ? 'poster' : 'panel');

// ---- Registros de panel ---------------------------------------------------------------------------------
function zinePick(source) {
    return {
        modules: source.modules,
        currentSlots: source.currentSlots,
        currentTemplateIndex: source.currentTemplateIndex,
        mirrorHorizontal: source.mirrorHorizontal,
        overprints: Array.isArray(source.overprints) ? source.overprints : []
    };
}

function zineLoad(record) {
    state.modules = record.modules;
    state.currentSlots = record.currentSlots;
    state.currentTemplateIndex = record.currentTemplateIndex;
    state.mirrorHorizontal = record.mirrorHorizontal;
    state.overprints = Array.isArray(record.overprints) ? record.overprints : [];
}

/**
 * Registro completo de un panel: módulos de partida + textos de la temática + datos guardados (ya validados).
 * Las fotos del banco guardadas sin píxeles se rellenan después (zineHydrateImages).
 */
function zineBuildRecord(index, textPatch, page) {
    const modules = JSON.parse(JSON.stringify(MODULES_SKELETON));
    Object.assign(modules.heroImg, defaultPhoto((index * 2) % 4));
    Object.assign(modules.secondaryImg, defaultPhoto((index * 2 + 1) % 4));
    if (textPatch) Object.keys(textPatch).forEach(k => { if (modules[k]) Object.assign(modules[k], textPatch[k]); });
    if (page && page.modules) {
        Object.keys(page.modules).forEach(k => {
            if (!modules[k]) return;
            Object.assign(modules[k], page.modules[k]);
            if (page.modules[k].bankId && !page.modules[k].url) modules[k].url = '';
        });
    }
    const templates = zineTemplatesFor(index);
    const templateIndex = page && page.currentTemplateIndex !== undefined ? page.currentTemplateIndex : zineDefaultTemplateIndex(index, templates.length);
    const mirrorHorizontal = page && page.mirrorHorizontal !== undefined ? page.mirrorHorizontal : (index % 2 === 1 && index < ZINE_PAGE_COUNT);
    const template = templates[templateIndex % templates.length];
    const currentSlots = page && page.currentSlots
        ? page.currentSlots
        : computeTemplateSlots(template.slots, { cols: state.cols, rows: state.rows, mirror: mirrorHorizontal });
    const overprints = page && Array.isArray(page.overprints) ? page.overprints : [];
    return { modules, currentSlots, currentTemplateIndex: templateIndex, mirrorHorizontal, overprints };
}

/** Registro del documento A4 anterior reconstruido desde un payload validado (sale del modo fanzine). */
function zineBuildSavedPage(page, cols, rows) {
    const modules = JSON.parse(JSON.stringify(MODULES_SKELETON));
    const src = page || {};
    if (src.modules) {
        Object.keys(src.modules).forEach(k => {
            if (!modules[k]) return;
            Object.assign(modules[k], src.modules[k]);
            if (src.modules[k].bankId && !src.modules[k].url) modules[k].url = '';
        });
    }
    const templateIndex = src.currentTemplateIndex !== undefined ? src.currentTemplateIndex : 0;
    const mirrorHorizontal = !!src.mirrorHorizontal;
    const templates = GRID_FAMILIES[state.gridFamily].templates;
    const currentSlots = src.currentSlots || computeTemplateSlots(templates[templateIndex % templates.length].slots, { cols, rows, mirror: mirrorHorizontal });
    return { modules, currentSlots, currentTemplateIndex: templateIndex, mirrorHorizontal };
}

/** Reconstruye state.zine desde un proyecto validado (carga, importación, deshacer). */
function zineRebuild(clean) {
    const sv = clean.saved || {};
    const saved = {
        paperFormat: sv.paperFormat || 'a4',
        baselineStep: sv.baselineStep || 18,
        margin: sv.margin || 22,
        gap: sv.gap !== undefined ? sv.gap : 10,
        cols: sv.cols || 4,
        rows: sv.rows || 6,
        viewMode: sv.viewMode || 'single'
    };
    saved.page = zineBuildSavedPage(sv.page, saved.cols, saved.rows);
    const texts = planZineTexts(EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture, () => 0);
    const panels = Array.from({ length: ZINE_PAGE_COUNT + 1 }, (_, i) => (i === clean.cur ? null : zineBuildRecord(i, clean.panels[i] ? null : texts[i], clean.panels[i])));
    return { cur: clean.cur, saved, panels, metrics: {} };
}

/** Copia serializable de un registro. En el fanzine las fotos del banco se guardan solo por su identificador. */
function zinePagePayload(record) {
    const out = { currentTemplateIndex: record.currentTemplateIndex, mirrorHorizontal: record.mirrorHorizontal, modules: {}, currentSlots: {} };
    if (Array.isArray(record.overprints) && record.overprints.length) out.overprints = record.overprints.map(o => Object.assign({}, o));
    Object.keys(record.modules).forEach(k => {
        const mod = copyModuleForPayload(record.modules[k]);
        if (mod.bankId && mod.url) delete mod.url;
        out.modules[k] = mod;
    });
    Object.keys(record.currentSlots).forEach(k => { out.currentSlots[k] = Object.assign({}, record.currentSlots[k]); });
    return out;
}

function zinePayload() {
    const z = state.zine;
    if (!z) return null;
    return {
        cur: z.cur,
        saved: {
            paperFormat: z.saved.paperFormat, baselineStep: z.saved.baselineStep, margin: z.saved.margin, gap: z.saved.gap,
            cols: z.saved.cols, rows: z.saved.rows, viewMode: z.saved.viewMode, page: zinePagePayload(z.saved.page)
        },
        panels: z.panels.map((p, i) => (i === z.cur || !p ? null : zinePagePayload(p)))
    };
}

/** Rellena los píxeles de las fotos del banco que se guardaron solo por identificador. Devuelve si cambió algo. */
async function zineHydrateImages() {
    if (!zineActive()) return false;
    const records = [state, state.zine.saved.page, ...state.zine.panels].filter(Boolean);
    const pending = [];
    records.forEach(rec => PHOTO_KEYS.forEach(key => {
        const mod = rec.modules[key];
        if (mod && mod.bankId && !mod.url) pending.push(mod);
    }));
    if (!pending.length) return false;
    const themes = new Set(pending.map(mod => (bankImageOf(mod) || { theme: 'architecture' }).theme));
    try { await Promise.all([...themes].map(ensureThemeImages)); } catch (err) { console.warn(err); }
    pending.forEach(mod => { mod.url = IMAGE_DATA[mod.bankId] || defaultPhoto(0).url; });
    return true;
}

// ---- Entrar, salir, cambiar de panel ---------------------------------------------------------------------
function zineApplyMetrics(index) {
    const key = zineMetricKey(index);
    const base = ZINE_METRICS[key];
    const mine = state.zine.metrics[key] || base;
    state.paperFormat = base.paperFormat;
    state.baselineStep = mine.baselineStep;
    state.margin = mine.margin;
    state.gap = mine.gap;
}

function zineEnter() {
    if (zineActive()) return;
    if (typeof magazineActive === 'function' && magazineActive()) exitMagazine();
    if (typeof socialActive === 'function' && socialActive()) exitSocial();
    if (typeof infographicActive === 'function' && infographicActive()) exitInfographic();
    flushSave();
    const theme = EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture;
    const saved = {
        paperFormat: state.paperFormat, baselineStep: state.baselineStep, margin: state.margin, gap: state.gap,
        cols: state.cols, rows: state.rows, viewMode: state.viewMode, page: zinePick(state)
    };
    // Los módulos del documento A4 pasan a `saved`; la raíz recibe los de la portada.
    // Las páginas del fanzine usan las matrices clásicas (las de 20 y 32 campos son de la familia Müller-Brockmann)
    if (!STANDARD_MATRICES.some(([c, r]) => c === state.cols && r === state.rows)) { state.cols = 4; state.rows = 6; }
    const texts = planZineTexts(theme, () => 0);
    const panels = texts.map((patch, i) => zineBuildRecord(i, patch));
    state.zine = { cur: 0, saved, panels, metrics: {} };
    zineLoad(panels[0]);
    panels[0] = null;
    state.viewMode = 'single';
    zineApplyMetrics(0);
    applyAllFromState();
    saveStateToLocalStorage();
    applyBankImages({ theme: state.currentTheme });
    showToast('Modo fanzine: 8 páginas A7 + reverso');
}

function zineExit() {
    if (!zineActive()) return;
    zineCloseSheetView();
    const z = state.zine;
    Object.assign(state, {
        paperFormat: z.saved.paperFormat, baselineStep: z.saved.baselineStep, margin: z.saved.margin, gap: z.saved.gap,
        cols: z.saved.cols, rows: z.saved.rows, viewMode: z.saved.viewMode
    });
    zineLoad(z.saved.page);
    state.zine = null;
    applyAllFromState();
    saveStateToLocalStorage();
    showToast('Documento A4 recuperado');
}

function toggleZineMode() {
    if (zineActive()) zineExit(); else zineEnter();
}

/** Cambia al panel `index` (0..8). El de partida se guarda en su registro y se carga el nuevo. */
function zineGoto(index) {
    const z = state.zine;
    if (!z || index === z.cur || index < 0 || index > ZINE_PAGE_COUNT) return;
    z.panels[z.cur] = zinePick(state);
    z.metrics[zineMetricKey(z.cur)] = { baselineStep: state.baselineStep, margin: state.margin, gap: state.gap };
    z.cur = index;
    zineLoad(z.panels[index]);
    z.panels[index] = null;
    zineApplyMetrics(index);
    applyAllFromState();
}

function zineSelect(index) {
    if (!zineActive() || index === state.zine.cur) return;
    zineGoto(index);
    saveStateToLocalStorage();
}

// ---- Contenido de todos los paneles -----------------------------------------------------------------------
function zineApplyThemeTexts(theme, opts = {}) {
    const patches = planZineTexts(theme, opts.shuffleBody ? Math.random : () => 0);
    zinePageKeys().forEach((key, i) => {
        const modules = pageData(key).modules;
        Object.keys(patches[i]).forEach(k => {
            if (modules[k] && !modules[k].locked) Object.assign(modules[k], patches[i][k]);
        });
    });
}

/** Plantilla y espejo al azar en cada panel, dentro de las plantillas de su papel (portada, interior, contraportada, cartel). */
function zineRandomizeLayouts() {
    zinePageKeys().forEach((key, i) => {
        const record = pageData(key);
        const allowed = zineAllowedTemplates(i, currentFamilyTemplates(key).length);
        const others = allowed.filter(t => t !== record.currentTemplateIndex);
        const pool = others.length ? others : allowed;
        record.currentTemplateIndex = pool[Math.floor(Math.random() * pool.length)];
        record.mirrorHorizontal = Math.random() > 0.5;
    });
}

/** Plantillas por defecto de cada panel (al cambiar de familia de retícula). */
function zineResetTemplates() {
    zinePageKeys().forEach((key, i) => {
        const record = pageData(key);
        record.currentTemplateIndex = zineDefaultTemplateIndex(i, currentFamilyTemplates(key).length);
        record.mirrorHorizontal = i % 2 === 1 && i < ZINE_PAGE_COUNT;
    });
}

// ---- Barra de páginas -------------------------------------------------------------------------------------
function renderZineStrip() {
    const box = document.getElementById('zine-strip');
    if (!box) return;
    box.classList.toggle('hidden', !zineActive());
    box.classList.toggle('flex', zineActive());
    const btn = document.getElementById('btn-zine');
    if (btn) {
        btn.classList.toggle('border-emerald-500', zineActive());
        btn.classList.toggle('bg-emerald-500/10', zineActive());
        btn.classList.toggle('text-emerald-400', zineActive());
    }
    if (!zineActive()) { box.innerHTML = ''; return; }

    const cur = state.zine.cur;
    const cell = (c) => {
        const idx = c.page - 1;
        const on = idx === cur;
        const tone = on ? 'bg-amber-500 text-black border-amber-400 font-bold' : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-amber-500';
        return `<button type="button" onclick="zineSelect(${idx})" data-zine-page="${c.page}" aria-label="${zinePanelLabel(idx)}" aria-pressed="${on}" title="${zinePanelLabel(idx)}${c.rot ? ' (se imprime boca abajo)' : ''}" class="w-7 h-8 rounded border text-[11px] font-mono flex items-center justify-center ${tone}" style="${c.rot ? 'transform:rotate(180deg)' : ''}">${c.page}</button>`;
    };
    const rows = [0, 1].map(r => ZINE_IMPOSITION.filter(c => c.row === r).sort((a, b) => a.col - b.col).map(cell).join('')).join('');
    const posterOn = cur === ZINE_POSTER_INDEX;
    const label = zinePanelLabel(cur) + (cur < ZINE_PAGE_COUNT ? ' de 8' : ' · cartel A4 apaisado');
    box.innerHTML =
        `<div class="grid grid-cols-4 gap-0.5" role="group" aria-label="Montaje de la hoja (así se imprime)">${rows}</div>` +
        `<button type="button" onclick="zineSelect(${ZINE_POSTER_INDEX})" data-zine-page="poster" aria-pressed="${posterOn}" class="px-2.5 h-[4.25rem] rounded border text-[11px] font-semibold ${posterOn ? 'bg-amber-500 text-black border-amber-400' : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-amber-500'}" title="Reverso de la hoja: se ve al abrir el fanzine por completo">Reverso</button>` +
        `<div class="text-[11px] text-zinc-300 leading-snug"><div id="zine-label" class="font-semibold">${label}</div><div class="text-zinc-500">Hoja tal como se imprime (la fila de arriba va boca abajo)</div></div>` +
        `<button type="button" onclick="zineToggleSheetView()" id="btn-zine-sheet" class="px-2 py-1 rounded border border-zinc-700 text-zinc-300 hover:text-white hover:border-amber-500 text-[11px]" title="Ver la hoja A4 con las 8 páginas A7 [V]">Ver hoja</button>` +
        `<button type="button" onclick="openStudio3D('zine')" id="btn-zine-3d" class="px-2 py-1 rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-[11px] font-mono" title="Plegar paso a paso el fanzine en 3D">Mesa 3D</button>` +
        `<button type="button" onclick="openInstagramPublishModal()" id="btn-zine-instagram" class="px-2 py-1 rounded border border-pink-500/50 bg-pink-500/15 text-pink-300 hover:bg-pink-500/25 text-[11px] font-mono font-bold" title="Publicar fanzine en Instagram (portada o carrusel de 8 páginas)"><i class="fa-brands fa-instagram mr-1"></i>Instagram</button>` +
        `<button type="button" onclick="zineExit()" class="px-2 py-1 rounded border border-zinc-700 text-zinc-400 hover:text-white text-[11px]">Salir</button>`;
}

function syncZineUI() {
    renderZineStrip();
    if (zineActive()) zineHydrateImages().then(changed => { if (changed) renderA4Page(); });
}

// ---- Opciones del montaje (se recuerdan en el navegador) -----------------------------------------------------
function loadZineOptions() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(ZINE_OPTIONS_KEY) || 'null'); } catch (err) { raw = null; }
    const o = raw && typeof raw === 'object' ? raw : {};
    return { guides: o.guides !== false, poster: o.poster !== false, rotateBack: o.rotateBack === true };
}

function saveZineOptions(options) {
    try { localStorage.setItem(ZINE_OPTIONS_KEY, JSON.stringify(options)); } catch (err) { /* sin almacenamiento: no se recuerdan */ }
}

function readZineDialog() {
    return {
        guides: document.getElementById('pdf-zine-guides').checked,
        poster: document.getElementById('pdf-zine-poster').checked,
        rotateBack: document.getElementById('pdf-zine-rotate').checked
    };
}

// ---- Exportación: la hoja con las 8 páginas ya colocadas y giradas -------------------------------------------
const ZINE_SHEET_MM = { w: 297, h: 210 };

/** Recorre las casillas de la hoja visitando cada panel; al terminar vuelve al panel que estaba abierto. */
let zineWalkQueue = Promise.resolve();
function zineWithPanels(fn) {
    // Una sola visita a la vez: exportar, medir y revisar visitan los paneles y no deben mezclarse.
    const run = async () => {
        const origin = state.zine.cur;
        try {
            await zineHydrateImages();
            if (document.fonts && document.fonts.ready) await document.fonts.ready;
            await fn();
        } finally {
            if (zineActive()) zineGoto(origin);
        }
    };
    const result = zineWalkQueue.then(run, run);
    zineWalkQueue = result.catch(() => {});
    return result;
}

function drawZineGuidesPdf(pdfPage, sheet, cmyk) {
    const { folds, cut } = zineGuides(sheet);
    const color = cmyk ? PDFLib.cmyk(0, 0, 0, 0.55) : PDFLib.rgb(0.45, 0.45, 0.45);
    folds.forEach(([x1, y1, x2, y2]) => pdfPage.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.3, color, dashArray: [2, 3] }));
    const [x1, y1, x2, y2] = cut;
    pdfPage.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.6, color: cmyk ? PDFLib.cmyk(0, 0, 0, 1) : PDFLib.rgb(0, 0, 0), dashArray: [6, 3] });
}

async function buildZinePdfBytes(opts, zo) {
    const { PDFDocument } = PDFLib;
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const theme = EDITORIAL_THEMES[state.currentTheme] ? EDITORIAL_THEMES[state.currentTheme].name : 'Atelier Modular';
    doc.setTitle(`Atelier Modular — Fanzine · ${theme}`);
    doc.setCreator('Atelier Modular');
    doc.setProducer('Atelier Modular · pdf-lib');
    doc.setCreationDate(new Date());

    const trimPt = { w: mmToPt(ZINE_SHEET_MM.w), h: mmToPt(ZINE_SHEET_MM.h) };
    const layout = bleedLayout(trimPt.w, trimPt.h, mmToPt(opts.bleedMm), opts.marks);
    const cmyk = opts.color === 'cmyk';
    const ctx = { doc, fonts: new Map(), warnings: new Set(), failedImages: 0 };
    const sheet = { x: layout.offset.x, y: layout.offset.y, w: trimPt.w, h: trimPt.h };
    const trimMm = { w: ZINE_SHEET_MM.w, h: ZINE_SHEET_MM.h };
    const newPage = () => {
        const page = doc.addPage([layout.pageW, layout.pageH]);
        page.setMediaBox(...layout.mediaBox);
        page.setCropBox(...layout.mediaBox);
        page.setBleedBox(...layout.bleedBox);
        page.setTrimBox(...layout.trimBox);
        return page;
    };
    const bleedFor = (matrix) => mmToPt(opts.bleedMm) / Math.abs(matrix[0]);
    let pages = 0;

    await zineWithPanels(async () => {
        // Cara 1: las 8 páginas colocadas según la tabla de imposición.
        const front = newPage();
        pages++;
        for (const cell of ZINE_IMPOSITION) {
            zineGoto(cell.page - 1);
            const size = getSheetDesignSize();
            const placed = zinePlacement(cell, sheet, size);
            front.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...placed.matrix));
            await drawSheetToPdf(ctx, front, pageEl('right', 'sheet'), size, { bleedPt: bleedFor(placed.matrix), cmyk, edgeMask: zineOuterEdges(cell) });
            front.pushOperators(PDFLib.popGraphicsState());
        }
        if (zo.guides) drawZineGuidesPdf(front, sheet, cmyk);
        if (opts.marks) await drawPrintMarks(ctx, front, layout, 'Fanzine · cara 1', { bleedMm: opts.bleedMm, cmyk }, trimMm);

        // Cara 2: el reverso (cartel), visible al abrir el fanzine por completo.
        if (zo.poster) {
            zineGoto(ZINE_POSTER_INDEX);
            const size = getSheetDesignSize();
            const sx = trimPt.w / size.w, sy = trimPt.h / size.h;
            const matrix = zo.rotateBack ? [-sx, 0, 0, -sy, sheet.x + sheet.w, sheet.y + sheet.h] : [sx, 0, 0, sy, sheet.x, sheet.y];
            const back = newPage();
            pages++;
            back.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(...matrix));
            await drawSheetToPdf(ctx, back, pageEl('right', 'sheet'), size, { bleedPt: bleedFor(matrix), cmyk });
            back.pushOperators(PDFLib.popGraphicsState());
            if (opts.marks) await drawPrintMarks(ctx, back, layout, 'Fanzine · reverso', { bleedMm: opts.bleedMm, cmyk }, trimMm);
        }
    });
    return { bytes: await doc.save({ useObjectStreams: false }), ctx, pages, options: opts, layout };
}

function drawZineGuidesCanvas(g, w, h) {
    const { folds, cut } = zineGuides({ x: 0, y: 0, w, h });
    g.save();
    g.strokeStyle = 'rgba(110,110,110,0.9)';
    g.lineWidth = Math.max(1, w / 2800);
    g.setLineDash([w / 400, w / 270]);
    folds.forEach(([x1, y1, x2, y2]) => { g.beginPath(); g.moveTo(x1, h - y1); g.lineTo(x2, h - y2); g.stroke(); });
    g.strokeStyle = '#000';
    g.lineWidth = Math.max(2, w / 1400);
    g.setLineDash([w / 140, w / 280]);
    g.beginPath(); g.moveTo(cut[0], h - cut[1]); g.lineTo(cut[2], h - cut[3]); g.stroke();
    g.restore();
}

async function canvasToPngBlob(canvas) {
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No se pudo generar el PNG');
    const bytes = setPngDpi(new Uint8Array(await blob.arrayBuffer()), EXPORT_DPI);
    return new Blob([bytes], { type: 'image/png' });
}

/**
 * Compone la hoja A4 apaisada con los 8 paneles en un canvas de W×H.
 *   imposed = true: como se imprime (casillas de la imposición, fila superior boca abajo).
 *   imposed = false: en orden de lectura (1 2 3 4 / 5 6 7 8), todo del derecho.
 */
async function zineComposeSheet(W, H, { imposed = true, guides = false, onPanel = null, keepFinish = false } = {}) {
    const sheet = document.createElement('canvas');
    sheet.width = W; sheet.height = H;
    const g = sheet.getContext('2d');
    let failed = 0;
    await zineWithPanels(async () => {
        g.fillStyle = paperTone().bg;
        g.fillRect(0, 0, W, H);
        const cw = W / ZINE_COLS, ch = H / ZINE_ROWS;
        for (const cell of ZINE_IMPOSITION) {
            zineGoto(cell.page - 1);
            const size = getSheetDesignSize();
            const { canvas, failedImages } = await captureStageCanvas(cw / size.w, { keepFinish });
            failed += failedImages;
            const slot = imposed ? cell : { row: Math.floor((cell.page - 1) / ZINE_COLS), col: (cell.page - 1) % ZINE_COLS, rot: 0 };
            g.save();
            g.translate(slot.col * cw + cw / 2, slot.row * ch + ch / 2);
            if (slot.rot === 180) g.rotate(Math.PI);
            g.drawImage(canvas, -cw / 2, -ch / 2, cw, ch);
            g.restore();
            if (onPanel) await onPanel({ canvas, slot, cw, ch });
        }
        if (guides) drawZineGuidesCanvas(g, W, H);
    });
    return { canvas: sheet, failed };
}

/** PNG de la hoja del fanzine (cara 1 lista para imprimir) y, si se pide, otro con el reverso. */
async function exportZinePNG() {
    const zo = loadZineOptions();
    const W = Math.round(ZINE_SHEET_MM.w / 25.4 * EXPORT_DPI), H = Math.round(ZINE_SHEET_MM.h / 25.4 * EXPORT_DPI);
    const stamp = Date.now();
    const front = await zineComposeSheet(W, H, { imposed: true, guides: zo.guides });
    let failed = front.failed;
    downloadBlob(await canvasToPngBlob(front.canvas), `atelier-fanzine-cara1-${state.currentTheme}-${stamp}.png`);
    if (zo.poster) {
        await zineWithPanels(async () => {
            zineGoto(ZINE_POSTER_INDEX);
            const size = getSheetDesignSize();
            const { canvas, failedImages } = await captureStageCanvas(computeExportScale(size.w, size.h, EXPORT_DPI, MAX_EXPORT_DIMENSION));
            failed += failedImages;
            const back = document.createElement('canvas');
            back.width = W; back.height = H;
            const b = back.getContext('2d');
            if (zo.rotateBack) { b.translate(W, H); b.rotate(Math.PI); }
            b.drawImage(canvas, 0, 0, W, H);
            downloadBlob(await canvasToPngBlob(back), `atelier-fanzine-reverso-${state.currentTheme}-${stamp}.png`);
        });
    }
    return { width: W, height: H, poster: zo.poster, failed };
}

// ---- Vista de la hoja completa (también en el modo presentación) ----------------------------------------------
const zineSheetView = { open: false, imposed: false, busy: false, again: false, drawnImposed: null };
const ZINE_VIEW_WIDTH = 1900; // px del canvas de pantalla (la hoja A4 apaisada con sus 8 páginas)

function zineSheetViewCaption() {
    return zineSheetView.imposed ? 'Hoja como se imprime (fila superior boca abajo)' : 'Hoja en orden de lectura: 1 2 3 4 / 5 6 7 8';
}

/** Vuelve a dibujar la hoja (si hay un cambio mientras se dibuja, repite una vez al terminar). */
async function zineRefreshSheetView() {
    const host = document.getElementById('zine-sheet-view');
    if (!zineSheetView.open || !host) return;
    if (zineSheetView.busy) { zineSheetView.again = true; return; }
    zineSheetView.busy = true;
    try {
        const W = ZINE_VIEW_WIDTH, H = Math.round(W * ZINE_SHEET_MM.h / ZINE_SHEET_MM.w);
        // Se dibuja panel a panel sobre la hoja que ya se ve, con un fundido en cada uno: se aprecia cómo cada página
        // se adapta al nuevo diseño (en vez de un cambio brusco al final).
        const shown = document.getElementById('zine-sheet-canvas');
        const g = shown.getContext('2d');
        if (shown.width !== W || shown.height !== H || zineSheetView.drawnImposed !== zineSheetView.imposed) {
            shown.width = W; shown.height = H;
            g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
        }
        zineSheetView.drawnImposed = zineSheetView.imposed;
        await zineComposeSheet(W, H, {
            imposed: zineSheetView.imposed,
            guides: false,
            keepFinish: true, // en la presentación la hoja del fanzine se ve con el acabado de imprenta
            onPanel: async ({ canvas, slot, cw, ch }) => {
                if (!zineSheetView.open) return;
                const frames = 7;
                for (let f = 1; f <= frames; f++) {
                    g.save();
                    g.globalAlpha = f === frames ? 1 : 0.38;
                    g.translate(slot.col * cw + cw / 2, slot.row * ch + ch / 2);
                    if (slot.rot === 180) g.rotate(Math.PI);
                    g.drawImage(canvas, -cw / 2, -ch / 2, cw, ch);
                    g.restore();
                    await new Promise(r => requestAnimationFrame(r));
                }
            }
        });
        if (zineSheetView.open && zineSheetView.imposed) drawZineGuidesCanvas(g, W, H);
        const label = document.getElementById('zine-sheet-label');
        if (label) label.textContent = zineSheetViewCaption();
    } catch (err) {
        console.error('Vista de la hoja:', err);
        showToast('No se pudo dibujar la hoja');
    } finally {
        zineSheetView.busy = false;
        if (zineSheetView.again) { zineSheetView.again = false; zineRefreshSheetView(); }
    }
}

function zineOpenSheetView() {
    if (!zineActive() || zineSheetView.open) return;
    zineSheetView.open = true;
    const host = document.createElement('div');
    host.id = 'zine-sheet-view';
    host.className = 'fixed inset-0 z-[55] bg-black flex flex-col items-center justify-center p-3 gap-2';
    host.innerHTML =
        '<canvas id="zine-sheet-canvas" class="max-w-full min-h-0 shadow-2xl bg-white" style="max-height:calc(100% - 44px);aspect-ratio:297/210"></canvas>' +
        '<div class="zine-sheet-bar flex items-center gap-3 text-xs text-zinc-300">' +
        '<span id="zine-sheet-label" class="font-mono"></span>' +
        '<button type="button" onclick="zineToggleSheetOrder()" class="px-2.5 py-1 rounded border border-zinc-700 hover:border-amber-500">Montaje / lectura (O)</button>' +
        '<button type="button" onclick="zineCloseSheetView()" class="px-2.5 py-1 rounded border border-zinc-700 hover:border-amber-500">Cerrar (V)</button></div>';
    document.body.appendChild(host);
    zineRefreshSheetView();
}

function zineCloseSheetView() {
    zineSheetView.open = false;
    const host = document.getElementById('zine-sheet-view');
    if (host) host.remove();
}

function zineToggleSheetView() {
    if (zineSheetView.open) zineCloseSheetView(); else zineOpenSheetView();
}

function zineToggleSheetOrder() {
    zineSheetView.imposed = !zineSheetView.imposed;
    zineRefreshSheetView();
}
