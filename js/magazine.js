// Modo revista multipágina: 4, 8 o 12 páginas editadas por pliegos enfrentados ([Portada], [2-3]…, [Contraportada]),
// compartiendo formato, retícula, paletas y ritmo vertical. Las páginas visibles viven montadas en `state` / `state.left`
// (dejando su ranura en null en `state.magazine.pages` para evitar copias duplicadas).

const MAG_OPTIONS_KEY = 'atelier_modular_mag_options_v1';

function magazineActive() {
    return !!state.magazine;
}

function isMagPageKey(page) {
    return typeof page === 'string' && /^mag-\d+$/.test(page) && !!state.magazine;
}

function magIndexOfKey(page) {
    return parseInt(page.slice(4), 10);
}

function magazinePageKeys() {
    if (!magazineActive()) return [];
    return Array.from({ length: state.magazine.count }, (_, i) => 'mag-' + i);
}

function magCurrentSpread() {
    const m = state.magazine;
    if (!m) return null;
    const spreads = magazineSpreads(m.count);
    const idx = Math.max(0, Math.min(spreads.length - 1, m.spread || 0));
    return spreads[idx];
}

function magazineSpreadLabel() {
    const s = magCurrentSpread();
    return s ? s.label : '';
}

function magDefaultTemplateIndex(index, totalTemplates, pageCount) {
    const role = magazinePageRole(index, pageCount);
    if (role === 'cover') return 0;
    if (role === 'back') return Math.max(0, totalTemplates - 1);
    return totalTemplates > 1 ? ((index - 1) % totalTemplates) : 0;
}

function magPageData(index) {
    const m = state.magazine;
    if (!m) return state;
    const s = magCurrentSpread();
    if (s && index === s.right) return state;
    if (s && s.left !== null && index === s.left) return state.left;
    return m.pages[index] || state;
}

function magPick(source) {
    return {
        modules: source.modules,
        currentSlots: source.currentSlots,
        currentTemplateIndex: source.currentTemplateIndex,
        mirrorHorizontal: source.mirrorHorizontal,
        overprints: Array.isArray(source.overprints) ? source.overprints : []
    };
}

function magLoad(target, record) {
    target.modules = record.modules;
    target.currentSlots = record.currentSlots;
    target.currentTemplateIndex = record.currentTemplateIndex;
    target.mirrorHorizontal = record.mirrorHorizontal;
    target.overprints = Array.isArray(record.overprints) ? record.overprints : [];
}

function magBuildRecord(index, textPatch, savedPage, pageCount = 4) {
    const modules = JSON.parse(JSON.stringify(MODULES_SKELETON));
    Object.assign(modules.heroImg, defaultPhoto((index * 2) % 4));
    Object.assign(modules.secondaryImg, defaultPhoto((index * 2 + 1) % 4));
    if (textPatch) Object.keys(textPatch).forEach(k => { if (modules[k]) Object.assign(modules[k], textPatch[k]); });
    if (savedPage && savedPage.modules) {
        Object.keys(savedPage.modules).forEach(k => {
            if (!modules[k]) return;
            modules[k] = mergeModule(modules[k], savedPage.modules[k]);
        });
    }
    const templates = currentFamilyTemplates();
    const templateIndex = savedPage && savedPage.currentTemplateIndex !== undefined
        ? savedPage.currentTemplateIndex % templates.length
        : magDefaultTemplateIndex(index, templates.length, pageCount);
    const mirrorHorizontal = savedPage && savedPage.mirrorHorizontal !== undefined
        ? !!savedPage.mirrorHorizontal
        : (index % 2 === 1);
    const template = templates[templateIndex % templates.length];
    const currentSlots = savedPage && savedPage.currentSlots
        ? savedPage.currentSlots
        : computeTemplateSlots(template.slots, { cols: state.cols, rows: state.rows, mirror: mirrorHorizontal, native: !!(template && template.native) });
    const overprints = savedPage && Array.isArray(savedPage.overprints) ? savedPage.overprints : [];
    return { modules, currentSlots, currentTemplateIndex: templateIndex, mirrorHorizontal, overprints };
}

function magPagePayload(record) {
    const out = {
        currentTemplateIndex: record.currentTemplateIndex,
        mirrorHorizontal: record.mirrorHorizontal,
        modules: {},
        currentSlots: {}
    };
    if (Array.isArray(record.overprints) && record.overprints.length) out.overprints = record.overprints.map(o => Object.assign({}, o));
    Object.keys(record.modules).forEach(k => {
        const mod = copyModuleForPayload(record.modules[k]);
        if (mod.bankId && mod.url) delete mod.url;
        out.modules[k] = mod;
    });
    Object.keys(record.currentSlots).forEach(k => { out.currentSlots[k] = Object.assign({}, record.currentSlots[k]); });
    return out;
}

function magazinePayload() {
    const m = state.magazine;
    if (!m) return null;
    const s = magCurrentSpread();
    return {
        count: m.count,
        spread: m.spread,
        saved: {
            viewMode: m.saved.viewMode,
            pageRight: magPagePayload(m.saved.pageRight),
            pageLeft: magPagePayload(m.saved.pageLeft)
        },
        pages: m.pages.map((p, i) => ((s && (i === s.right || i === s.left)) || !p ? null : magPagePayload(p)))
    };
}

function magazineRebuild(clean) {
    const count = normalizeMagazineCount(clean.count);
    const spreads = magazineSpreads(count);
    const spread = Math.max(0, Math.min(spreads.length - 1, clean.spread || 0));
    const active = spreads[spread];
    const sv = clean.saved || {};
    const saved = {
        viewMode: sv.viewMode === 'spread' ? 'spread' : 'single',
        pageRight: magBuildRecord(0, null, sv.pageRight, count),
        pageLeft: magBuildRecord(1, null, sv.pageLeft, count)
    };
    const pages = new Array(count).fill(null);
    for (let i = 0; i < count; i++) {
        if (i === active.right || i === active.left) continue;
        pages[i] = magBuildRecord(i, null, clean.pages && clean.pages[i], count);
    }
    return { count, spread, saved, pages };
}

async function magazineHydrateImages() {
    if (!magazineActive()) return false;
    return hydrateDocumentImages();
}

// ---- Ciclo de vida y navegación por pliegos -------------------------------------------------------
function enterMagazine(count = 4) {
    if (magazineActive()) return;
    if (typeof zineActive === 'function' && zineActive()) zineExit();
    if (typeof socialActive === 'function' && socialActive()) exitSocial();
    if (typeof infographicActive === 'function' && infographicActive()) exitInfographic();
    flushSave();
    const total = normalizeMagazineCount(count);
    const theme = EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture;
    const saved = {
        viewMode: state.viewMode,
        pageRight: magPick(state),
        pageLeft: magPick(state.left)
    };
    const texts = planMagazineTexts(theme, total, () => 0);
    const pages = texts.map((patch, i) => magBuildRecord(i, patch, null, total));
    state.magazine = { count: total, spread: 0, saved, pages };
    magLoad(state, pages[0]);
    pages[0] = null;
    state.viewMode = 'single';
    applyAllFromState();
    saveStateToLocalStorage();
    applyBankImages({ theme: state.currentTheme });
    showToast(`Modo revista: ${total} páginas`);
}

function exitMagazine() {
    if (!magazineActive()) return;
    const m = state.magazine;
    state.viewMode = m.saved.viewMode || 'single';
    magLoad(state, m.saved.pageRight);
    magLoad(state.left, m.saved.pageLeft);
    state.magazine = null;
    applyAllFromState();
    saveStateToLocalStorage();
    showToast('Documento individual recuperado');
}

function toggleMagazineMode() {
    if (magazineActive()) exitMagazine(); else enterMagazine(4);
}

function magFlushCurrentSpread() {
    const m = state.magazine;
    if (!m) return;
    const s = magCurrentSpread();
    if (!s) return;
    if (s.right !== null) m.pages[s.right] = magPick(state);
    if (s.left !== null) m.pages[s.left] = magPick(state.left);
}

function setMagazinePageCount(newCount) {
    if (!magazineActive()) return;
    const targetCount = normalizeMagazineCount(Number(newCount));
    const m = state.magazine;
    if (targetCount === m.count) return;
    flushSave();
    magFlushCurrentSpread();

    const oldPages = m.pages;
    const oldCount = m.count;
    const theme = EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture;
    const texts = planMagazineTexts(theme, targetCount, () => 0);
    const nextPages = new Array(targetCount).fill(null);

    // Conservar portada, interiores existentes hasta min-2 y la contraportada en el nuevo final.
    nextPages[0] = oldPages[0] || magBuildRecord(0, texts[0], null, targetCount);
    nextPages[targetCount - 1] = oldPages[oldCount - 1] || magBuildRecord(targetCount - 1, texts[targetCount - 1], null, targetCount);
    for (let i = 1; i < targetCount - 1; i++) {
        if (i < oldCount - 1 && oldPages[i]) nextPages[i] = oldPages[i];
        else nextPages[i] = magBuildRecord(i, texts[i], null, targetCount);
    }

    const spreads = magazineSpreads(targetCount);
    m.count = targetCount;
    m.pages = nextPages;
    m.spread = Math.max(0, Math.min(spreads.length - 1, m.spread));
    const active = spreads[m.spread];
    magLoad(state, m.pages[active.right]);
    m.pages[active.right] = null;
    if (active.left !== null) {
        magLoad(state.left, m.pages[active.left]);
        m.pages[active.left] = null;
        state.viewMode = 'spread';
    } else {
        state.viewMode = 'single';
    }
    applyAllFromState();
    saveStateToLocalStorage();
    applyBankImages({ theme: state.currentTheme });
    showToast(`Revista actualizada a ${targetCount} páginas`);
}

function magazineGotoSpread(spreadIndex) {
    const m = state.magazine;
    if (!m) return;
    const spreads = magazineSpreads(m.count);
    const nextIdx = Math.max(0, Math.min(spreads.length - 1, spreadIndex));
    if (nextIdx === m.spread) return;
    magFlushCurrentSpread();
    m.spread = nextIdx;
    const next = spreads[nextIdx];
    if (m.pages[next.right]) {
        magLoad(state, m.pages[next.right]);
        m.pages[next.right] = null;
    }
    if (next.left !== null) {
        if (m.pages[next.left]) {
            magLoad(state.left, m.pages[next.left]);
            m.pages[next.left] = null;
        }
        state.viewMode = 'spread';
    } else {
        state.viewMode = 'single';
    }
    applyAllFromState();
}

function magazineSelectSpread(spreadIndex) {
    if (!magazineActive() || spreadIndex === state.magazine.spread) return;
    magazineGotoSpread(spreadIndex);
    saveStateToLocalStorage();
}

/** Cambia al pliego que contiene la página `pageIndex` (0-based) y devuelve `'left'` o `'right'`. */
function magazineGotoPage(pageIndex) {
    const m = state.magazine;
    if (!m) return 'right';
    const spreads = magazineSpreads(m.count);
    const found = spreads.find(s => s.left === pageIndex || s.right === pageIndex);
    if (!found) return 'right';
    if (found.index !== m.spread) magazineGotoSpread(found.index);
    return found.left === pageIndex ? 'left' : 'right';
}

function magazineStepSpread(direction) {
    const m = state.magazine;
    if (!m) return;
    const total = magazineSpreads(m.count).length;
    const next = (m.spread + (direction >= 0 ? 1 : -1) + total) % total;
    magazineSelectSpread(next);
}

// ---- Contenido y plantillas en todo el ejemplar ---------------------------------------------------
function magazineApplyThemeTexts(theme, opts = {}) {
    if (!magazineActive()) return;
    const m = state.magazine;
    const patches = planMagazineTexts(theme, m.count, opts.shuffleBody ? Math.random : () => 0);
    magazinePageKeys().forEach((key, i) => {
        const modules = pageData(key).modules;
        Object.keys(patches[i]).forEach(k => {
            if (modules[k] && !modules[k].locked) Object.assign(modules[k], patches[i][k]);
        });
    });
}

function magazineRandomizeLayouts() {
    if (!magazineActive()) return;
    const m = state.magazine;
    const total = currentFamilyTemplates().length;
    magazinePageKeys().forEach((key, i) => {
        const rec = pageData(key);
        const cur = rec.currentTemplateIndex;
        rec.currentTemplateIndex = total > 1 ? (cur + 1 + Math.floor(Math.random() * (total - 1))) % total : 0;
        rec.mirrorHorizontal = i % 2 === 1;
    });
}

function magazineResetTemplates() {
    if (!magazineActive()) return;
    const m = state.magazine;
    const total = currentFamilyTemplates().length;
    magazinePageKeys().forEach((key, i) => {
        const rec = pageData(key);
        rec.currentTemplateIndex = magDefaultTemplateIndex(i, total, m.count);
        rec.mirrorHorizontal = i % 2 === 1;
    });
}

// ---- Barra superior de pliegos --------------------------------------------------------------------
function syncMagazineUI() {
    const box = document.getElementById('magazine-strip');
    const btn = document.getElementById('btn-magazine');
    const on = magazineActive();
    if (btn) {
        btn.classList.toggle('border-emerald-500', on);
        btn.classList.toggle('bg-emerald-500/10', on);
        btn.classList.toggle('text-emerald-400', on);
    }
    if (!box) return;
    box.classList.toggle('hidden', !on);
    box.classList.toggle('flex', on);
    if (!on) { box.innerHTML = ''; return; }

    const m = state.magazine;
    const spreads = magazineSpreads(m.count);
    const presets = (typeof MAGAZINE_PRESET_COUNTS !== 'undefined' ? MAGAZINE_PRESET_COUNTS : MAGAZINE_PAGE_COUNTS);
    const countBtns = presets.map(n => {
        const active = m.count === n;
        const cls = active ? 'bg-amber-500 text-black border-amber-400 font-bold' : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-amber-500';
        return `<button type="button" onclick="setMagazinePageCount(${n})" aria-pressed="${active}" class="px-1.5 py-0.5 rounded border text-[10px] font-mono ${cls}">${n}p</button>`;
    }).join('');
    const minP = typeof MAGAZINE_MIN_PAGES !== 'undefined' ? MAGAZINE_MIN_PAGES : 2;
    const maxP = typeof MAGAZINE_MAX_PAGES !== 'undefined' ? MAGAZINE_MAX_PAGES : 16;
    const countOpts = Array.from({ length: maxP - minP + 1 }, (_, i) => minP + i).map(n =>
        `<option value="${n}"${m.count === n ? ' selected' : ''}>${n} pág.</option>`
    ).join('');
    const countSelect = `<select id="magazine-count-select" aria-label="Cantidad de páginas de la revista" onchange="setMagazinePageCount(this.value)" class="bg-zinc-900 border border-zinc-700 rounded px-1 py-0.5 text-[10px] font-mono text-zinc-200 focus:outline-none focus:border-amber-500">${countOpts}</select>`;
    const spreadBtns = spreads.map(s => {
        const active = s.index === m.spread;
        const cls = active ? 'bg-amber-500 text-black border-amber-400 font-bold' : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-amber-500';
        return `<button type="button" onclick="magazineSelectSpread(${s.index})" data-mag-spread="${s.index}" aria-pressed="${active}" class="px-2 py-1 rounded border text-[11px] font-mono whitespace-nowrap ${cls}">${escapeHtml(s.label)}</button>`;
    }).join('');
    box.innerHTML =
        `<div class="flex items-center gap-1 pr-2 border-r border-zinc-700/70" role="group" aria-label="Extensión de la revista">${countBtns}${countSelect}</div>` +
        `<div class="flex items-center gap-1 overflow-x-auto max-w-[46vw]" role="group" aria-label="Pliegos de la revista">${spreadBtns}</div>` +
        `<span id="magazine-spread-label" class="hidden md:inline text-[11px] font-mono text-zinc-400 pl-1">Pliego: ${escapeHtml(magazineSpreadLabel())}</span>` +
        `<button type="button" onclick="openStudio3D('magazine')" id="btn-mag-3d" class="px-2 py-1 rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-[11px] font-mono shrink-0" title="Abrir revista en Mesa de Corte 3D">Mesa 3D</button>` +
        `<button type="button" onclick="exitMagazine()" class="px-2 py-1 rounded border border-zinc-700 text-zinc-400 hover:text-white text-[11px] shrink-0">Salir</button>`;
}

// ---- Opciones de exportación y PDF multipágina -----------------------------------------------------
function loadMagazinePdfOptions() {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(MAG_OPTIONS_KEY) || 'null'); } catch (err) { raw = null; }
    const o = raw && typeof raw === 'object' ? raw : {};
    return { order: o.order === 'booklet' ? 'booklet' : 'reading', foldMarks: o.foldMarks !== false };
}

function saveMagazinePdfOptions(mo) {
    try { localStorage.setItem(MAG_OPTIONS_KEY, JSON.stringify({ order: mo.order === 'booklet' ? 'booklet' : 'reading', foldMarks: mo.foldMarks !== false })); } catch (err) { /* sin almacenamiento */ }
}

function readMagazineDialog() {
    const orderEl = document.getElementById('pdf-mag-order');
    const foldEl = document.getElementById('pdf-mag-folds');
    return {
        order: orderEl && orderEl.value === 'booklet' ? 'booklet' : 'reading',
        foldMarks: foldEl ? foldEl.checked : true
    };
}

let magazineWalkQueue = Promise.resolve();
function magazineWithSpreads(fn) {
    const run = async () => {
        const origin = state.magazine.spread;
        try {
            await hydrateDocumentImages();
            if (document.fonts && document.fonts.ready) await document.fonts.ready;
            await fn();
        } finally {
            if (magazineActive()) magazineGotoSpread(origin);
        }
    };
    const res = magazineWalkQueue.then(run, run);
    magazineWalkQueue = res.catch(() => {});
    return res;
}

function drawBookletFoldMarks(pdfPage, layout, sheetTrimW, sheetTrimH, cmyk) {
    const foldX = layout.offset.x + sheetTrimW / 2;
    const color = cmyk ? PDFLib.cmyk(0, 0, 0, 0.7) : PDFLib.rgb(0.35, 0.35, 0.35);
    const botY0 = Math.max(2, layout.offset.y - 14);
    const botY1 = layout.offset.y - 2;
    const topY0 = layout.offset.y + sheetTrimH + 2;
    const topY1 = Math.min(layout.pageH - 2, layout.offset.y + sheetTrimH + 14);
    if (botY1 > botY0) pdfPage.drawLine({ start: { x: foldX, y: botY0 }, end: { x: foldX, y: botY1 }, thickness: 0.4, color, dashArray: [2, 2] });
    if (topY1 > topY0) pdfPage.drawLine({ start: { x: foldX, y: topY0 }, end: { x: foldX, y: topY1 }, thickness: 0.4, color, dashArray: [2, 2] });
}

async function buildMagazinePdfBytes(opts, magOptions) {
    const { PDFDocument } = PDFLib;
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const mo = magOptions || loadMagazinePdfOptions();
    const theme = EDITORIAL_THEMES[state.currentTheme] ? EDITORIAL_THEMES[state.currentTheme].name : 'Atelier Modular';
    const count = state.magazine.count;
    doc.setTitle(`Atelier Modular — Revista (${count} pág.) · ${theme}`);
    doc.setCreator('Atelier Modular');
    doc.setProducer('Atelier Modular · pdf-lib');
    doc.setCreationDate(new Date());

    const size = getSheetDesignSize();
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;
    const trimPt = { w: mmToPt(fmt.wMm), h: mmToPt(fmt.hMm) };
    const sx = trimPt.w / size.w, sy = trimPt.h / size.h;
    const cmyk = opts.color === 'cmyk';
    const print = { bleedMm: opts.bleedMm, bleedPt: mmToPt(opts.bleedMm) / ((sx + sy) / 2), marks: opts.marks, cmyk };
    const ctx = { doc, fonts: new Map(), warnings: new Set(), failedImages: 0 };

    let layout;
    await magazineWithSpreads(async () => {
        if (mo.order === 'booklet') {
            const sheetTrim = { w: trimPt.w * 2, h: trimPt.h };
            layout = bleedLayout(sheetTrim.w, sheetTrim.h, mmToPt(opts.bleedMm), opts.marks);
            const trimMm = { w: fmt.wMm * 2, h: fmt.hMm };
            for (const s of saddleStitchSheets(count)) {
                const pdfPage = doc.addPage([layout.pageW, layout.pageH]);
                pdfPage.setMediaBox(...layout.mediaBox);
                pdfPage.setCropBox(...layout.mediaBox);
                pdfPage.setBleedBox(...layout.bleedBox);
                pdfPage.setTrimBox(...layout.trimBox);

                if (s.left !== null) {
                    const leftSlot = magazineGotoPage(s.left);
                    pdfPage.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, layout.offset.x, layout.offset.y));
                    await drawSheetToPdf(ctx, pdfPage, pageEl(leftSlot, 'sheet'), size, Object.assign({}, print, { edgeMask: { l: true, t: true, r: false, b: true } }));
                    pdfPage.pushOperators(PDFLib.popGraphicsState());
                }

                if (s.right !== null) {
                    const rightSlot = magazineGotoPage(s.right);
                    pdfPage.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, layout.offset.x + trimPt.w, layout.offset.y));
                    await drawSheetToPdf(ctx, pdfPage, pageEl(rightSlot, 'sheet'), size, Object.assign({}, print, { edgeMask: { l: false, t: true, r: true, b: true } }));
                    pdfPage.pushOperators(PDFLib.popGraphicsState());
                }

                if (mo.foldMarks) drawBookletFoldMarks(pdfPage, layout, sheetTrim.w, sheetTrim.h, cmyk);
                if (opts.marks) {
                    const leftLbl = s.left !== null ? String(s.left + 1) : '—';
                    const rightLbl = s.right !== null ? String(s.right + 1) : '—';
                    const label = `Pliego ${s.sheet} · ${s.side === 'front' ? 'tiro' : 'retiro'} [${leftLbl}|${rightLbl}]`;
                    await drawPrintMarks(ctx, pdfPage, layout, label, print, trimMm);
                }
            }
        } else {
            layout = bleedLayout(trimPt.w, trimPt.h, mmToPt(opts.bleedMm), opts.marks);
            const trimMm = { w: fmt.wMm, h: fmt.hMm };
            for (let i = 0; i < count; i++) {
                const side = magazineGotoPage(i);
                const pdfPage = doc.addPage([layout.pageW, layout.pageH]);
                pdfPage.setMediaBox(...layout.mediaBox);
                pdfPage.setCropBox(...layout.mediaBox);
                pdfPage.setBleedBox(...layout.bleedBox);
                pdfPage.setTrimBox(...layout.trimBox);

                pdfPage.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, layout.offset.x, layout.offset.y));
                await drawSheetToPdf(ctx, pdfPage, pageEl(side, 'sheet'), size, print);
                pdfPage.pushOperators(PDFLib.popGraphicsState());

                if (opts.marks) await drawPrintMarks(ctx, pdfPage, layout, `Revista · Pág. ${i + 1} de ${count}`, print, trimMm);
            }
        }
    });

    return { bytes: await doc.save({ useObjectStreams: false }), ctx, pages: doc.getPageCount(), size, layout, options: opts };
}
