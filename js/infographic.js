// Modo Infografía creativo: formatos editoriales (A4, A3, 2:3 larga) e Instagram (IG 4:5, Carrusel IG, Historia 9:16),
// 4 estilos creativos (Prensa Suiza, Cartel ISOTYPE, Data-Zine, Atlas Científico), 3 paletas de datos (incl. Okabe-Ito),
// editor interactivo de KPIs/gráficos/cronología, auditoría académica (Tufte/Cairo/Meirelles) y exportación PNG/ZIP/PDF.

function infographicActive() {
    return !!state.infographic;
}

function isInfographicPageKey(page) {
    return typeof page === 'string' && /^infog-\d+$/.test(page) && !!state.infographic;
}

function infographicIndexOfKey(page) {
    return parseInt(page.slice(6), 10);
}

let infogEditorPage = 'right';

function infographicIsSpread() {
    if (!infographicActive()) return false;
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(state.infographic.format)];
    if (!spec || spec.isIg || !spec.supportsSpread) return false;
    return !!(state.infographic.spread || state.viewMode === 'spread');
}

function infographicLeftHasContent() {
    const leftSlots = (state.left && state.left.currentSlots) || {};
    const hasInfogSlot = !!(leftSlots.kpiStrip || leftSlots.chartPrimary || leftSlots.chartSecondary || leftSlots.dataTimeline);
    const hasSeries = !!(state.left && state.left.modules && state.left.modules.chartPrimary
        && Array.isArray(state.left.modules.chartPrimary.series)
        && state.left.modules.chartPrimary.series.length > 0);
    return hasInfogSlot && hasSeries;
}

function ensureInfographicSpreadSync() {
    if (!infographicActive()) return;
    const inf = state.infographic;
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)];
    if (!spec || !spec.supportsSpread) {
        inf.spread = false;
        state.viewMode = 'single';
        return;
    }
    if (state.viewMode === 'spread' && !inf.spread) inf.spread = true;
    if (inf.spread && state.viewMode !== 'spread') state.viewMode = 'spread';
    if (inf.spread && !infographicLeftHasContent()) {
        const pair = planInfographicDataset(state.currentTheme, { format: inf.format, spread: true });
        const leftRec = infographicBuildRecord(0, pair[0], null, inf.format, { orientation: inf.orientation, spreadSide: 'left' });
        infographicLoad(state.left, leftRec);
        state.left.currentTemplateIndex = 0;
        state.left.mirrorHorizontal = false;
        const lTpl = infographicTemplatesList('left')[0];
        if (lTpl) applyTemplateSlots(lTpl.slots, state.cols, state.rows, 'left');
    }
}

function infographicPageKeys() {
    if (!infographicActive()) return [];
    if (infographicIsSpread()) return ['left', 'right'];
    return Array.from({ length: state.infographic.count }, (_, i) => 'infog-' + i);
}

function infographicPageData(index) {
    const inf = state.infographic;
    if (!inf) return state;
    if (index === inf.cur) return state;
    return inf.slides[index] || state;
}

function infographicTemplatesList(page = 'right') {
    const inf = infographicActive() ? state.infographic : null;
    const fmt = inf ? inf.format : 'poster_a4';
    const orientation = inf ? normalizeInfographicOrientation(inf.orientation, fmt) : 'portrait';
    const spreadSide = infographicIsSpread() ? (page === 'left' ? 'left' : 'right') : null;
    return infographicTemplatesFor(fmt, { orientation, spreadSide });
}

function infographicDefaultTemplateIndex(index, total, format) {
    if (format === 'ig_carousel') return index % total;
    return 0;
}

function infogEditorTargetPage() {
    return (infographicIsSpread() && infogEditorPage === 'left') ? 'left' : 'right';
}

function setInfographicEditorPage(page) {
    infogEditorPage = page === 'left' ? 'left' : 'right';
    renderInfographicDataEditor();
}

function infographicPick(source) {
    return {
        modules: source.modules,
        currentSlots: source.currentSlots,
        currentTemplateIndex: source.currentTemplateIndex,
        mirrorHorizontal: source.mirrorHorizontal,
        overprints: Array.isArray(source.overprints) ? source.overprints : []
    };
}

function infographicLoad(target, record) {
    target.modules = record.modules;
    target.currentSlots = record.currentSlots;
    target.currentTemplateIndex = record.currentTemplateIndex;
    target.mirrorHorizontal = record.mirrorHorizontal;
    target.overprints = Array.isArray(record.overprints) ? record.overprints : [];
}

function applyInfographicDatasetToModules(modules, ds, { respectLocks = false } = {}) {
    if (!modules || !ds) return;
    const set = (key, patch) => {
        if (!modules[key] || (respectLocks && modules[key].locked)) return;
        Object.assign(modules[key], JSON.parse(JSON.stringify(patch)));
    };
    if (ds.masthead) set('masthead', ds.masthead);
    if (ds.headline) set('headline', { text: ds.headline });
    if (ds.deck) set('deck', { kicker: 'INFOGRAFÍA & DATOS', text: ds.deck });
    if (ds.body1) set('body1', { text: ds.body1 });
    if (ds.quote) set('quote', ds.quote);
    if (ds.colophon) set('colophon', ds.colophon);
    if (ds.kpiStrip) set('kpiStrip', ds.kpiStrip);
    if (ds.chartPrimary) set('chartPrimary', ds.chartPrimary);
    if (ds.chartSecondary) set('chartSecondary', ds.chartSecondary);
    if (ds.dataTimeline) set('dataTimeline', ds.dataTimeline);
}

function infographicBuildRecord(index, dataset, savedSlide, format = 'poster_a4', opts = {}) {
    const modules = JSON.parse(JSON.stringify(MODULES_SKELETON));
    Object.assign(modules.heroImg, defaultPhoto((index * 2) % 4));
    Object.assign(modules.secondaryImg, defaultPhoto((index * 2 + 1) % 4));
    if (dataset) applyInfographicDatasetToModules(modules, dataset);
    if (savedSlide && savedSlide.modules) {
        Object.keys(savedSlide.modules).forEach(k => {
            if (!modules[k]) return;
            modules[k] = mergeModule(modules[k], savedSlide.modules[k]);
        });
    }
    const templates = infographicTemplatesFor(format, opts);
    const defTpl = infographicDefaultTemplateIndex(index, templates.length, format);
    const templateIndex = savedSlide && savedSlide.currentTemplateIndex !== undefined
        ? savedSlide.currentTemplateIndex % templates.length
        : defTpl;
    const mirrorHorizontal = savedSlide && savedSlide.mirrorHorizontal !== undefined ? !!savedSlide.mirrorHorizontal : false;
    const tpl = templates[templateIndex % templates.length];
    const currentSlots = savedSlide && savedSlide.currentSlots
        ? savedSlide.currentSlots
        : computeTemplateSlots(tpl.slots, { cols: state.cols, rows: state.rows, mirror: mirrorHorizontal });
    const overprints = savedSlide && Array.isArray(savedSlide.overprints) ? savedSlide.overprints : [];
    return { modules, currentSlots, currentTemplateIndex: templateIndex, mirrorHorizontal, overprints };
}

function infographicPagePayload(record) {
    const out = {
        currentTemplateIndex: record.currentTemplateIndex,
        mirrorHorizontal: record.mirrorHorizontal,
        modules: {},
        currentSlots: {}
    };
    if (Array.isArray(record.overprints) && record.overprints.length) {
        out.overprints = record.overprints.map(o => Object.assign({}, o));
    }
    Object.keys(record.modules).forEach(k => {
        const mod = copyModuleForPayload(record.modules[k]);
        if (mod.bankId && mod.url) delete mod.url;
        out.modules[k] = mod;
    });
    Object.keys(record.currentSlots).forEach(k => { out.currentSlots[k] = Object.assign({}, record.currentSlots[k]); });
    return out;
}

function infographicPayload() {
    const inf = state.infographic;
    if (!inf) return null;
    return {
        format: inf.format,
        orientation: normalizeInfographicOrientation(inf.orientation, inf.format),
        spread: !INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)].isIg && !!inf.spread,
        style: inf.style,
        dataPalette: inf.dataPalette,
        count: inf.count,
        cur: inf.cur,
        showSafeZones: inf.showSafeZones !== false,
        saved: {
            paperFormat: inf.saved.paperFormat,
            baselineStep: inf.saved.baselineStep,
            margin: inf.saved.margin,
            gap: inf.saved.gap,
            cols: inf.saved.cols,
            rows: inf.saved.rows,
            viewMode: inf.saved.viewMode,
            pageRight: infographicPagePayload(inf.saved.pageRight),
            pageLeft: infographicPagePayload(inf.saved.pageLeft)
        },
        slides: inf.slides.map((p, i) => (i === inf.cur || !p ? null : infographicPagePayload(p)))
    };
}

function infographicBuildSavedPage(src, cols, rows, fallbackIdx) {
    const modules = JSON.parse(JSON.stringify(MODULES_SKELETON));
    if (src && src.modules) {
        Object.keys(src.modules).forEach(k => {
            if (!modules[k]) return;
            modules[k] = mergeModule(modules[k], src.modules[k]);
        });
    }
    const templates = (GRID_FAMILIES[state.gridFamily] || GRID_FAMILIES.modular).templates;
    const templateIndex = src && src.currentTemplateIndex !== undefined ? src.currentTemplateIndex % templates.length : fallbackIdx % templates.length;
    const mirrorHorizontal = !!(src && src.mirrorHorizontal);
    const tpl = templates[templateIndex % templates.length];
    const currentSlots = (src && src.currentSlots)
        ? src.currentSlots
        : computeTemplateSlots(tpl.slots, { cols, rows, mirror: mirrorHorizontal, native: !!tpl.native });
    return { modules, currentSlots, currentTemplateIndex: templateIndex, mirrorHorizontal };
}

function infographicRebuild(clean) {
    const format = normalizeInfographicFormat(clean.format);
    const spec = INFOGRAPHIC_FORMATS[format];
    const orientation = normalizeInfographicOrientation(clean.orientation, format);
    const spread = !spec.isIg && spec.supportsSpread && clean.spread === true;
    const style = normalizeInfographicStyle(clean.style);
    const dataPalette = normalizeInfographicDataPalette(clean.dataPalette);
    const count = normalizeInfographicCount(format, clean.count);
    const cur = Math.max(0, Math.min(count - 1, clean.cur || 0));
    const sv = clean.saved || {};
    const cols = sv.cols || 4, rows = sv.rows || 6;
    const saved = {
        paperFormat: sv.paperFormat || 'a4',
        baselineStep: sv.baselineStep || 18,
        margin: sv.margin || 22,
        gap: sv.gap !== undefined ? sv.gap : 10,
        cols,
        rows,
        viewMode: sv.viewMode === 'spread' ? 'spread' : 'single',
        pageRight: infographicBuildSavedPage(sv.pageRight, cols, rows, 0),
        pageLeft: infographicBuildSavedPage(sv.pageLeft, cols, rows, 1)
    };
    const datasets = planInfographicDataset(state.currentTheme, { format, count });
    const slides = Array.from({ length: count }, (_, i) => (
        i === cur ? null : infographicBuildRecord(i, clean.slides && clean.slides[i] ? null : datasets[i], clean.slides && clean.slides[i], format, { orientation })
    ));
    return {
        format,
        orientation,
        spread,
        style,
        dataPalette,
        count,
        cur,
        showSafeZones: clean.showSafeZones !== false,
        saved,
        slides
    };
}

// ---- Ciclo de vida y controles -----------------------------------------------------------------
function applyInfographicFormatMetrics(format, orientation = 'portrait') {
    const fmt = normalizeInfographicFormat(format);
    const m = INFOGRAPHIC_FORMATS[fmt];
    const ori = normalizeInfographicOrientation(orientation, fmt);
    state.paperFormat = resolveInfographicPaperFormat(fmt, ori);
    state.baselineStep = m.baselineStep;
    state.gap = m.gap;
    state.margin = m.safeInsets ? m.safeInsets.left : m.margin;
}

function infographicContentInsets() {
    const inf = state.infographic;
    if (!inf) return { top: state.margin, right: state.margin, bottom: state.margin, left: state.margin };
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)];
    if (spec.safeInsets) return Object.assign({}, spec.safeInsets);
    return { top: state.margin, right: state.margin, bottom: state.margin, left: state.margin };
}

function infographicRenderContext() {
    const tone = paperTone();
    const isLight = paperIsLight();
    const inf = state.infographic || { style: 'editorial_swiss', dataPalette: 'editorial_ink' };
    const accent = state.accentColor || '#f59e0b';
    const muted = isLight ? '#52525b' : '#a1a1aa';
    const palette = resolveInfographicPalette(inf.dataPalette, { accent, ink: tone.fg, paper: tone.bg, isLight });
    return {
        accent,
        ink: tone.fg,
        paper: tone.bg,
        muted,
        isLight,
        style: normalizeInfographicStyle(inf.style),
        dataPalette: normalizeInfographicDataPalette(inf.dataPalette),
        palette
    };
}

function enterInfographic(format = 'poster_a4') {
    if (infographicActive()) return;
    if (typeof zineActive === 'function' && zineActive()) zineExit();
    if (typeof magazineActive === 'function' && magazineActive()) exitMagazine();
    if (typeof socialActive === 'function' && socialActive()) exitSocial();
    flushSave();

    const fmt = normalizeInfographicFormat(format);
    const spec = INFOGRAPHIC_FORMATS[fmt];
    const saved = {
        paperFormat: state.paperFormat,
        baselineStep: state.baselineStep,
        margin: state.margin,
        gap: state.gap,
        cols: state.cols,
        rows: state.rows,
        viewMode: state.viewMode,
        pageRight: infographicPick(state),
        pageLeft: infographicPick(state.left)
    };

    state.cols = 4;
    state.rows = 6;
    state.viewMode = 'single';
    infogEditorPage = 'right';
    applyInfographicFormatMetrics(fmt, 'portrait');

    const count = spec.defaultCount || 1;
    const datasets = planInfographicDataset(state.currentTheme, { format: fmt, count });
    const slides = datasets.map((ds, i) => infographicBuildRecord(i, ds, null, fmt, { orientation: 'portrait' }));
    state.infographic = {
        format: fmt,
        orientation: 'portrait',
        spread: false,
        style: 'editorial_swiss',
        dataPalette: 'okabe_ito',
        count,
        cur: 0,
        showSafeZones: true,
        saved,
        slides
    };
    infographicLoad(state, slides[0]);
    slides[0] = null;

    applyAllFromState();
    saveStateToLocalStorage();
    applyBankImages({ theme: state.currentTheme });
    showToast(`Modo Infografía: ${spec.longLabel}`);
}

function exitInfographic() {
    if (!infographicActive()) return;
    const inf = state.infographic;
    Object.assign(state, {
        paperFormat: inf.saved.paperFormat,
        baselineStep: inf.saved.baselineStep,
        margin: inf.saved.margin,
        gap: inf.saved.gap,
        cols: inf.saved.cols,
        rows: inf.saved.rows,
        viewMode: inf.saved.viewMode
    });
    infographicLoad(state, inf.saved.pageRight);
    infographicLoad(state.left, inf.saved.pageLeft);
    state.infographic = null;
    applyAllFromState();
    saveStateToLocalStorage();
    showToast('Documento editorial recuperado');
}

function toggleInfographicMode() {
    if (infographicActive()) exitInfographic();
    else enterInfographic('poster_a4');
}

function infographicGoto(index) {
    const inf = state.infographic;
    if (!inf || index < 0 || index >= inf.count || index === inf.cur) return;
    inf.slides[inf.cur] = infographicPick(state);
    inf.cur = index;
    infographicLoad(state, inf.slides[index]);
    inf.slides[index] = null;
    applyAllFromState();
}

function infographicSelect(index) {
    if (!infographicActive() || index === state.infographic.cur) return;
    infographicGoto(index);
    saveStateToLocalStorage();
}

function setInfographicFormat(format) {
    if (!infographicActive()) { enterInfographic(format); return; }
    const inf = state.infographic;
    const nextFmt = normalizeInfographicFormat(format);
    if (inf.format === nextFmt) return;
    const spec = INFOGRAPHIC_FORMATS[nextFmt];
    const nextOri = normalizeInfographicOrientation(inf.orientation, nextFmt);
    const nextSpread = !spec.isIg && spec.supportsSpread ? !!inf.spread : false;
    const nextCount = nextFmt === 'ig_carousel' ? Math.max(3, inf.count > 1 ? inf.count : spec.defaultCount) : 1;

    inf.slides[inf.cur] = infographicPick(state);
    const baseData = planInfographicDataset(state.currentTheme, { format: nextFmt, count: nextCount });
    const prevSlides = inf.slides.slice();
    const nextSlides = [];
    for (let i = 0; i < nextCount; i++) {
        nextSlides.push(i === 0 && prevSlides[0] ? prevSlides[0] : (prevSlides[i] || infographicBuildRecord(i, baseData[i], null, nextFmt, { orientation: nextOri })));
    }
    inf.format = nextFmt;
    inf.orientation = nextOri;
    inf.spread = nextSpread;
    if (!nextSpread) infogEditorPage = 'right';
    state.viewMode = nextSpread ? 'spread' : 'single';
    inf.count = nextCount;
    inf.cur = Math.min(inf.cur, nextCount - 1);
    inf.slides = nextSlides;
    infographicLoad(state, inf.slides[inf.cur]);
    inf.slides[inf.cur] = null;

    applyInfographicFormatMetrics(nextFmt, nextOri);
    infographicResetTemplates();
    relayoutAllPages();
    applyAllFromState();
    saveStateToLocalStorage();
    showToast(`Infografía: ${spec.longLabel}${nextOri === 'landscape' ? ' · Horizontal' : ''}`);
}

function toggleInfographicOrientation() {
    if (!infographicActive()) return;
    const inf = state.infographic;
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)];
    if (!spec.supportsLandscape) {
        showToast('La orientación horizontal está disponible en A4, A3 y 2:3');
        return;
    }
    inf.orientation = inf.orientation === 'landscape' ? 'portrait' : 'landscape';
    applyInfographicFormatMetrics(inf.format, inf.orientation);
    if (!inf.spread) {
        state.currentTemplateIndex = 0;
        const tpl = infographicTemplatesList('right')[0];
        if (tpl) applyTemplateSlots(tpl.slots, state.cols, state.rows, 'right');
    } else {
        relayoutAllPages();
    }
    applyAllFromState();
    saveStateToLocalStorage();
    showToast(inf.orientation === 'landscape' ? 'Infografía en formato Horizontal' : 'Infografía en formato Vertical');
}

function toggleInfographicSpread() {
    if (!infographicActive()) return;
    const inf = state.infographic;
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)];
    if (!spec.supportsSpread) {
        showToast('La doble página infográfica está disponible en A4, A3 y 2:3');
        return;
    }
    const nextSpread = !inf.spread;
    inf.spread = nextSpread;
    state.viewMode = nextSpread ? 'spread' : 'single';
    if (nextSpread) {
        if (!infographicLeftHasContent()) {
            const pair = planInfographicDataset(state.currentTheme, { format: inf.format, spread: true });
            const leftRec = infographicBuildRecord(0, pair[0], null, inf.format, { orientation: inf.orientation, spreadSide: 'left' });
            infographicLoad(state.left, leftRec);
        }
        state.left.currentTemplateIndex = 0;
        state.left.mirrorHorizontal = false;
        const lTpl = infographicTemplatesList('left')[0];
        if (lTpl) applyTemplateSlots(lTpl.slots, state.cols, state.rows, 'left');

        state.currentTemplateIndex = 0;
        state.mirrorHorizontal = false;
        const rTpl = infographicTemplatesList('right')[0];
        if (rTpl) applyTemplateSlots(rTpl.slots, state.cols, state.rows, 'right');
        infogEditorPage = 'left';
    } else {
        infogEditorPage = 'right';
        state.currentTemplateIndex = 0;
        const rTpl = infographicTemplatesList('right')[0];
        if (rTpl) applyTemplateSlots(rTpl.slots, state.cols, state.rows, 'right');
    }
    applyAllFromState();
    saveStateToLocalStorage();
    showToast(nextSpread ? 'Doble página infográfica activada (edita Pág. 1 y Pág. 2)' : 'Infografía en página simple');
}

function applyCreativeInfographicPreset() {
    if (!infographicActive()) return;
    const inf = state.infographic;
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)];
    inf.style = 'tech_press';
    inf.dataPalette = 'tech_cyan_coral';
    if (inf.spread) {
        if (state.left.modules.chartPrimary) state.left.modules.chartPrimary.chartType = 'anatomy';
        if (state.left.modules.chartSecondary) state.left.modules.chartSecondary.chartType = 'proportional';
        if (state.modules.chartPrimary) state.modules.chartPrimary.chartType = 'storyboard';
        if (state.modules.chartSecondary) state.modules.chartSecondary.chartType = 'isometric';
        state.left.currentTemplateIndex = 0;
        state.currentTemplateIndex = 0;
        applyTemplateSlots(infographicTemplatesList('left')[0].slots, state.cols, state.rows, 'left');
        applyTemplateSlots(infographicTemplatesList('right')[0].slots, state.cols, state.rows, 'right');
    } else {
        if (state.modules.chartPrimary) state.modules.chartPrimary.chartType = 'anatomy';
        if (state.modules.chartSecondary) state.modules.chartSecondary.chartType = inf.format === 'ig_carousel' ? 'proportional' : 'storyboard';
        if (!spec.isIg && inf.orientation !== 'landscape') {
            const singleList = infographicTemplatesList('right');
            const creativeIdx = singleList.findIndex(t => /Anatomía|Domestika/i.test(t.name));
            if (creativeIdx >= 0) {
                state.currentTemplateIndex = creativeIdx;
                applyTemplateSlots(singleList[creativeIdx].slots, state.cols, state.rows, 'right');
            }
        } else if (inf.orientation === 'landscape') {
            const landList = infographicTemplatesList('right');
            state.currentTemplateIndex = 0;
            if (landList[0]) applyTemplateSlots(landList[0].slots, state.cols, state.rows, 'right');
        }
    }
    applyAllFromState();
    saveStateToLocalStorage();
    showToast('Modo Creativo aplicado: Prensa Técnica · Anatomía, Viñetas e Isometría');
}

function setInfographicStyle(styleId) {
    if (!infographicActive()) return;
    state.infographic.style = normalizeInfographicStyle(styleId);
    renderA4Page();
    syncInfographicUI();
    saveStateToLocalStorage();
    showToast(`Estilo infográfico: ${INFOGRAPHIC_STYLES[state.infographic.style].label}`);
}

function setInfographicDataPalette(paletteId) {
    if (!infographicActive()) return;
    state.infographic.dataPalette = normalizeInfographicDataPalette(paletteId);
    renderA4Page();
    syncInfographicUI();
    saveStateToLocalStorage();
    showToast(`Paleta de datos: ${INFOGRAPHIC_DATA_PALETTES[state.infographic.dataPalette].label}`);
}

function toggleInfographicSafeZones() {
    if (!infographicActive()) return;
    state.infographic.showSafeZones = !state.infographic.showSafeZones;
    renderInfographicSafeOverlay();
    syncInfographicUI();
    saveStateToLocalStorage();
}

function infographicAddSlide() {
    if (!infographicActive()) return;
    const inf = state.infographic;
    if (inf.format !== 'ig_carousel') { setInfographicFormat('ig_carousel'); return; }
    if (inf.count >= 10) { showToast('Máximo 10 placas por carrusel infográfico'); return; }
    const datasets = planInfographicDataset(state.currentTheme, { format: 'ig_carousel', count: inf.count + 1 });
    inf.slides[inf.cur] = infographicPick(state);
    inf.slides.push(infographicBuildRecord(inf.count, datasets[inf.count], null, 'ig_carousel'));
    inf.count = inf.slides.length;
    applyAllFromState();
    saveStateToLocalStorage();
    showToast(`${inf.count} placas en el carrusel infográfico`);
}

function infographicRemoveSlide() {
    if (!infographicActive()) return;
    const inf = state.infographic;
    if (inf.format !== 'ig_carousel' || inf.count <= 3) { showToast('Un carrusel infográfico necesita al menos 3 placas'); return; }
    inf.slides[inf.cur] = null;
    inf.slides.splice(inf.cur, 1);
    inf.count = inf.slides.length;
    const nextCur = Math.min(inf.cur, inf.count - 1);
    inf.cur = nextCur;
    const rec = inf.slides[nextCur];
    inf.slides[nextCur] = null;
    infographicLoad(state, rec);
    applyAllFromState();
    saveStateToLocalStorage();
    showToast(`Placa eliminada (${inf.count} restantes)`);
}

function infographicResetTemplates() {
    if (!infographicActive()) return;
    const inf = state.infographic;
    infographicPageKeys().forEach((key, i) => {
        const templates = infographicTemplatesList(key);
        const rec = pageData(key);
        rec.currentTemplateIndex = infographicDefaultTemplateIndex(i, templates.length, inf.format);
        rec.mirrorHorizontal = false;
    });
}

function infographicRandomizeLayouts() {
    if (!infographicActive()) return;
    const chartPool = INFOGRAPHIC_CHART_TYPE_IDS.slice();
    infographicPageKeys().forEach((key) => {
        const templates = infographicTemplatesList(key);
        const rec = pageData(key);
        rec.currentTemplateIndex = templates.length > 1 ? (rec.currentTemplateIndex + 1 + Math.floor(Math.random() * (templates.length - 1))) % templates.length : 0;
        rec.mirrorHorizontal = false;
        if (rec.modules && rec.modules.chartPrimary && !rec.modules.chartPrimary.locked) {
            rec.modules.chartPrimary.chartType = chartPool[Math.floor(Math.random() * chartPool.length)];
        }
        if (rec.modules && rec.modules.chartSecondary && !rec.modules.chartSecondary.locked) {
            const others = chartPool.filter(t => !rec.modules.chartPrimary || t !== rec.modules.chartPrimary.chartType);
            rec.modules.chartSecondary.chartType = others[Math.floor(Math.random() * others.length)];
        }
    });
}

function infographicApplyThemeTexts(theme, opts = {}) {
    if (!infographicActive()) return;
    const inf = state.infographic;
    const datasets = planInfographicDataset(state.currentTheme, { format: inf.format, count: inf.count, spread: !!inf.spread });
    infographicPageKeys().forEach((key, i) => {
        const rec = pageData(key);
        applyInfographicDatasetToModules(rec.modules, datasets[i], { respectLocks: true });
    });
    if (opts.shuffleBody) renderInfographicDataEditor();
}

function renewInfographicDataset() {
    if (!infographicActive()) return;
    infographicApplyThemeTexts(EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture, { shuffleBody: true });
    renderA4Page();
    renderInfographicDataEditor();
    updateInfographicAudit();
    saveStateToLocalStorage();
    showToast('Datos infográficos renovados según la temática');
}

// ---- Zonas seguras IG dentro de Infografía -----------------------------------------------------
function renderInfographicSafeOverlay() {
    const host = document.getElementById('social-safe-overlay');
    if (!host) return;
    if (typeof socialActive === 'function' && socialActive()) return;
    const inf = state.infographic;
    const spec = inf ? INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)] : null;
    const show = !!(inf && spec && spec.isIg && inf.showSafeZones && !document.body.classList.contains('presenting'));
    host.classList.toggle('hidden', !show);
    if (!show) { host.innerHTML = ''; return; }

    const { w, h } = getSheetDesignSize();
    const kind = inf.format === 'ig_story' ? 'story_single' : 'carousel';
    const z = socialSafeZoneRects(kind, w, h);
    const f = (n) => Number(n).toFixed(1);
    const dangers = z.dangerZones.map(d => {
        const lx = d.x + 6;
        const ly = Math.min(d.y + 12, d.y + d.h - 4);
        const label = d.w >= 40 ? `<text x="${f(lx)}" y="${f(ly)}" fill="rgba(251,113,133,0.95)" font-size="6.5" font-family="JetBrains Mono, monospace" font-weight="700">${escapeHtml(d.label.toUpperCase())}</text>` : '';
        return `<rect x="${f(d.x)}" y="${f(d.y)}" width="${f(d.w)}" height="${f(d.h)}" fill="rgba(244,63,94,0.14)" stroke="rgba(244,63,94,0.55)" stroke-width="0.8" stroke-dasharray="3 2"/>` + label;
    }).join('');
    const crop = z.profileCropBox
        ? `<rect x="${f(z.profileCropBox.x)}" y="${f(z.profileCropBox.y)}" width="${f(z.profileCropBox.w)}" height="${f(z.profileCropBox.h)}" fill="none" stroke="rgba(6,182,212,0.88)" stroke-width="1.2" stroke-dasharray="5 3"/>` +
          `<text x="${f(z.profileCropBox.x + 6)}" y="${f(z.profileCropBox.y + 12)}" fill="rgba(34,211,238,0.95)" font-size="6.8" font-family="JetBrains Mono, monospace" font-weight="700">${escapeHtml(z.profileCropBox.label.toUpperCase())}</text>`
        : '';
    const safe = `<rect x="${f(z.safeBox.x)}" y="${f(z.safeBox.y)}" width="${f(z.safeBox.w)}" height="${f(z.safeBox.h)}" fill="none" stroke="rgba(16,185,129,0.78)" stroke-width="1" stroke-dasharray="4 3"/>`;
    host.innerHTML = `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="block w-full h-full pointer-events-none">${dangers}${crop}${safe}</svg>`;
}

// ---- Auditoría Infográfica académica -----------------------------------------------------------
function measureInfographicOverflow() {
    if (typeof pageEl !== 'function') return [];
    const labelMap = {
        masthead: 'Cabecera',
        headline: 'Titular',
        deck: 'Bajada',
        body1: 'Cuerpo',
        quote: 'Cita',
        colophon: 'Fuentes',
        kpiStrip: 'KPIs',
        chartPrimary: 'Gráfico 1',
        chartSecondary: 'Gráfico 2',
        dataTimeline: 'Pasos'
    };
    const pages = activePages();
    const isSpread = pages.length > 1;
    const overflow = new Set();
    pages.forEach(page => {
        const sheet = pageEl(page, 'sheet');
        if (!sheet || !sheet.getClientRects || !sheet.getClientRects().length) return;
        const prefix = isSpread ? (page === 'left' ? 'P1 ' : 'P2 ') : '';
        sheet.querySelectorAll('[data-mod-key]').forEach(cell => {
            const key = cell.getAttribute('data-mod-key');
            if (!key || key === 'heroImg' || key === 'secondaryImg') return;
            const name = prefix + (labelMap[key] || key);
            const roles = cell.querySelectorAll('[data-fit-role="colophon-copy"], [data-fit-role="infog-timeline"], [data-fit-role="infog-kpi"], [data-fit-role="infog-chart-title"], [data-fit-role="infog-note"], [data-fit-role="headline"], [data-fit-role="deck-copy"], [data-fit-role="body-copy"], [data-fit-role="quote-copy"]');
            roles.forEach(el => {
                const role = el.getAttribute('data-fit-role');
                const box = el.parentElement;
                const limitH = (role === 'headline' && box && box.clientHeight > 0)
                    ? (box.clientHeight - (parseFloat(getComputedStyle(box).paddingBottom) || 0))
                    : el.clientHeight;
                if (limitH > 0 && el.scrollHeight > limitH + 3) overflow.add(name);
                else if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 3) overflow.add(name);
            });
            const svg = cell.querySelector('svg.infographic-svg');
            if (svg && svg.viewBox && svg.viewBox.baseVal && svg.viewBox.baseVal.width > 0) {
                const vb = svg.viewBox.baseVal;
                svg.querySelectorAll('text').forEach(t => {
                    try {
                        const bb = t.getBBox();
                        if (bb.width <= 0 && bb.height <= 0) return;
                        if (bb.x < -1.5 || bb.y < -1.5 || bb.x + bb.width > vb.width + 1.5 || bb.y + bb.height > vb.height + 1.5) {
                            overflow.add(name);
                        }
                    } catch (e) { /* SVG oculto o no maquetado */ }
                });
            }
        });
    });
    return [...overflow];
}

function updateInfographicAudit() {
    const panel = document.getElementById('infographic-audit-panel');
    const badge = document.getElementById('infographic-qa-badge');
    if (!infographicActive()) {
        if (panel) panel.classList.add('hidden');
        return;
    }
    const tone = paperTone();
    const contrast = wcagRatio(tone.bg, tone.fg);
    const overflowModules = measureInfographicOverflow();
    const pages = activePages();
    let auditModules = state.modules;
    let auditSlots = state.currentSlots;
    if (pages.length > 1) {
        // En doble página combinamos ambos pliegos para auditar la composición como unidad editorial
        auditModules = Object.assign({}, state.left.modules, state.modules);
        auditSlots = Object.assign({}, state.left.currentSlots, state.currentSlots);
        if (state.left.currentSlots.colophon && !state.currentSlots.colophon) auditModules.colophon = state.left.modules.colophon;
        if (state.left.currentSlots.headline && !state.currentSlots.headline) auditModules.headline = state.left.modules.headline;
    }
    const res = evaluateInfographicAudit({
        modules: auditModules,
        slots: auditSlots,
        contrast,
        format: state.infographic.format,
        safeZoneOk: true,
        overflowModules
    });
    if (badge) {
        badge.textContent = `QA ${res.score}/100`;
        badge.className = res.score >= 80
            ? 'px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-300 font-mono text-[10px] font-bold hover:border-emerald-400'
            : 'px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-300 font-mono text-[10px] font-bold hover:border-amber-400';
    }
    if (panel) {
        panel.classList.remove('hidden');
        const rows = res.checks.map(c => {
            const cls = c.ok ? 'text-emerald-400' : 'text-amber-400';
            const icon = c.ok ? 'fa-check' : 'fa-triangle-exclamation';
            return `<li class="flex items-start gap-1.5 text-[10.5px] leading-snug"><i class="fa-solid ${icon} ${cls} mt-0.5 shrink-0"></i><span><b class="text-zinc-200">${escapeHtml(c.label)}:</b> <span class="text-zinc-400">${escapeHtml(c.detail)}</span></span></li>`;
        }).join('');
        panel.innerHTML = `<div class="flex items-center justify-between"><span class="text-[11px] font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5"><i class="fa-solid fa-chart-pie"></i> Auditoría Infográfica</span><span class="font-mono text-[10px] font-bold ${res.score >= 80 ? 'text-emerald-400' : 'text-amber-400'}">${res.score}/100</span></div>` +
            `<p class="text-[10px] text-zinc-500 leading-snug">Criterios académicos de E. Tufte (Data-Ink, base 0), A. Cairo (claridad perceptual), I. Meirelles y WCAG 2.2.</p>` +
            `<ul class="space-y-1">${rows}</ul>`;
    }
}

function focusInfographicDataEditor() {
    if (typeof switchPanelTab === 'function') switchPanelTab('content');
    const drawer = document.getElementById('settings-drawer');
    if (drawer && drawer.classList.contains('translate-x-full')) toggleSettingsDrawer();
    const card = document.getElementById('infographic-editor-card');
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ---- Editor interactivo de datos (panel lateral) -----------------------------------------------
function renderInfographicDataEditor() {
    const card = document.getElementById('infographic-editor-card');
    if (!card) return;
    if (!infographicActive()) {
        card.classList.add('hidden');
        card.innerHTML = '';
        return;
    }
    card.classList.remove('hidden');

    const chartOptions = (selected) => INFOGRAPHIC_CHART_TYPE_IDS.map(id => {
        const c = INFOGRAPHIC_CHART_TYPES[id];
        return `<option value="${id}" ${selected === id ? 'selected' : ''}>${escapeHtml(c.label)}</option>`;
    }).join('');

    const targetPage = infogEditorTargetPage();
    const targetRec = pageData(targetPage);
    const kpi = targetRec.modules.kpiStrip || { title: '', items: [] };
    const c1 = targetRec.modules.chartPrimary || { chartType: 'bars', title: '', unit: '%', note: '', series: [] };
    const c2 = targetRec.modules.chartSecondary || { chartType: 'isotype', title: '', unit: '%', note: '', series: [] };
    const tl = targetRec.modules.dataTimeline || { title: '', steps: [] };
    const spreadSwitch = state.infographic.spread
        ? `<div class="grid grid-cols-2 gap-1 bg-zinc-950 p-0.5 rounded-lg border border-zinc-800">` +
            `<button type="button" onclick="setInfographicEditorPage('left')" class="py-1 rounded text-[10px] font-mono ${targetPage === 'left' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold' : 'text-zinc-400 hover:text-zinc-200 border border-transparent'}">Pág. 1 (Izq)</button>` +
            `<button type="button" onclick="setInfographicEditorPage('right')" class="py-1 rounded text-[10px] font-mono ${targetPage === 'right' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-bold' : 'text-zinc-400 hover:text-zinc-200 border border-transparent'}">Pág. 2 (Der)</button>` +
          `</div>`
        : '';

    const chartBlock = (key, label, c) => `
        <div class="space-y-1.5 border-t border-zinc-800 pt-2.5">
            <div class="flex items-center justify-between gap-2">
                <span class="text-[10px] font-mono uppercase text-cyan-300 font-bold">${label}</span>
                <select id="infog-${key}-type" onchange="applyInfographicEditorChange()" class="bg-zinc-950 border border-bordercol rounded px-1.5 py-0.5 text-[10.5px] text-zinc-100 outline-none focus:border-cyan-500">${chartOptions(c.chartType)}</select>
            </div>
            <input id="infog-${key}-title" type="text" value="${escapeHtml(c.title || '')}" onchange="applyInfographicEditorChange()" placeholder="Título del gráfico" class="w-full bg-zinc-950 border border-bordercol rounded px-2 py-1 text-[11px] text-zinc-100 outline-none focus:border-cyan-500"/>
            <div class="grid grid-cols-3 gap-1.5">
                <input id="infog-${key}-unit" type="text" value="${escapeHtml(c.unit || '')}" onchange="applyInfographicEditorChange()" placeholder="Unidad (%)" class="bg-zinc-950 border border-bordercol rounded px-2 py-1 text-[10.5px] font-mono text-zinc-200 outline-none focus:border-cyan-500"/>
                <input id="infog-${key}-note" type="text" value="${escapeHtml(c.note || '')}" onchange="applyInfographicEditorChange()" placeholder="Nota / fuente breve" class="col-span-2 bg-zinc-950 border border-bordercol rounded px-2 py-1 text-[10.5px] text-zinc-300 outline-none focus:border-cyan-500"/>
            </div>
            <div class="flex items-center gap-1.5">
                <button type="button" onclick="openSvgLibrary({ kind: 'chart', key: '${key}' })" class="flex-1 py-1 px-2 rounded border border-cyan-500/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-[9.5px] font-mono truncate text-left" title="Elegir pictograma local (180), Iconify o subir .svg"><i class="fa-solid fa-icons mr-1"></i>Icono / SVG: ${escapeHtml(c.customSvg ? (c.customSvg.name || 'SVG propio') : (c.iconId || 'Auto'))}</button>
                ${(c.customSvg || c.iconId) ? `<button type="button" onclick="clearInfographicChartIcon('${key}')" class="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 hover:text-amber-300 text-zinc-400 text-[9.5px] font-mono" title="Volver al icono automático por palabras clave">Auto</button>` : ''}
            </div>
            <textarea id="infog-${key}-series" rows="4" onchange="applyInfographicEditorChange()" placeholder="Etiqueta = 80" class="w-full bg-zinc-950 border border-bordercol rounded p-1.5 font-mono text-[10.5px] text-zinc-200 outline-none focus:border-cyan-500">${escapeHtml(formatSeriesLines(c.series, c.chartType))}</textarea>
        </div>`;

    card.innerHTML =
        `<div class="flex items-center justify-between gap-2">` +
            `<span class="text-[11px] font-semibold uppercase tracking-wider text-cyan-400 flex items-center gap-1.5"><i class="fa-solid fa-database"></i> Editor de Datos</span>` +
            `<button type="button" onclick="renewInfographicDataset()" class="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[10px] text-zinc-200">Renovar tema</button>` +
        `</div>` +
        spreadSwitch +
        `<p class="text-[10px] text-zinc-500 leading-snug">Editá valores en vivo (en <code>slope</code> y <code>scatter</code> usá <code>Etiqueta = x &gt; y</code>; añadí <code>*</code> para destacar).</p>` +
        `<div class="space-y-1.5 border-t border-zinc-800 pt-2">` +
            `<span class="text-[10px] font-mono uppercase text-amber-300 font-bold">KPIs (valor | etiqueta | delta)</span>` +
            `<input id="infog-kpi-title" type="text" value="${escapeHtml(kpi.title || '')}" onchange="applyInfographicEditorChange()" placeholder="Subtítulo de KPIs" class="w-full bg-zinc-950 border border-bordercol rounded px-2 py-1 text-[11px] text-zinc-100 outline-none focus:border-cyan-500"/>` +
            `<textarea id="infog-kpi-items" rows="3" onchange="applyInfographicEditorChange()" class="w-full bg-zinc-950 border border-bordercol rounded p-1.5 font-mono text-[10.5px] text-zinc-200 outline-none focus:border-cyan-500">${escapeHtml(formatKpiLines(kpi.items))}</textarea>` +
        `</div>` +
        chartBlock('chartPrimary', 'Gráfico Principal', c1) +
        chartBlock('chartSecondary', 'Gráfico Secundario', c2) +
        `<div class="space-y-1.5 border-t border-zinc-800 pt-2.5">` +
            `<span class="text-[10px] font-mono uppercase text-emerald-300 font-bold">Cronología / Pasos (hito | título | detalle)</span>` +
            `<input id="infog-tl-title" type="text" value="${escapeHtml(tl.title || '')}" onchange="applyInfographicEditorChange()" placeholder="Título de la línea de tiempo" class="w-full bg-zinc-950 border border-bordercol rounded px-2 py-1 text-[11px] text-zinc-100 outline-none focus:border-cyan-500"/>` +
            `<textarea id="infog-tl-steps" rows="3" onchange="applyInfographicEditorChange()" class="w-full bg-zinc-950 border border-bordercol rounded p-1.5 font-mono text-[10.5px] text-zinc-200 outline-none focus:border-cyan-500">${escapeHtml(formatTimelineLines(tl.steps))}</textarea>` +
        `</div>` +
        `<button type="button" onclick="applyInfographicEditorChange()" class="w-full py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/40 text-cyan-200 font-semibold text-[11px]">Aplicar cambios a la infografía</button>`;
}

function applyInfographicEditorChange() {
    if (!infographicActive()) return;
    const targetRec = pageData(infogEditorTargetPage());
    const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };

    const kpiParsed = parseAiKpiField(val('infog-kpi-items'));
    if (targetRec.modules.kpiStrip) {
        targetRec.modules.kpiStrip.title = val('infog-kpi-title').trim().slice(0, 80);
        if (kpiParsed) targetRec.modules.kpiStrip.items = kpiParsed.items;
    }

    ['chartPrimary', 'chartSecondary'].forEach(key => {
        const mod = targetRec.modules[key];
        if (!mod) return;
        const nextType = val(`infog-${key}-type`) || mod.chartType;
        mod.chartType = INFOGRAPHIC_CHART_TYPES[nextType] ? nextType : 'bars';
        mod.title = val(`infog-${key}-title`).trim().slice(0, 80);
        mod.unit = val(`infog-${key}-unit`).trim().slice(0, 32);
        mod.note = val(`infog-${key}-note`).trim().slice(0, 180);
        const parsed = parseSeriesLines(val(`infog-${key}-series`), mod.chartType);
        if (parsed.length) mod.series = parsed;
    });

    const tlParsed = parseAiTimelineField(val('infog-tl-steps'));
    if (targetRec.modules.dataTimeline) {
        targetRec.modules.dataTimeline.title = val('infog-tl-title').trim().slice(0, 80);
        if (tlParsed) targetRec.modules.dataTimeline.steps = tlParsed.steps;
    }

    renderA4Page();
    updateInfographicAudit();
    saveStateToLocalStorage();
}

// ---- Barra superior #infographic-strip ---------------------------------------------------------
function syncInfographicUI() {
    const box = document.getElementById('infographic-strip');
    const btn = document.getElementById('btn-infographic');
    const on = infographicActive();
    if (btn) {
        btn.classList.toggle('border-cyan-500', on);
        btn.classList.toggle('bg-cyan-500/10', on);
        btn.classList.toggle('text-cyan-300', on);
    }
    if (!box) {
        updateInfographicAudit();
        renderInfographicDataEditor();
        return;
    }
    box.classList.toggle('hidden', !on);
    box.classList.toggle('flex', on);
    if (!on) {
        box.innerHTML = '';
        renderInfographicSafeOverlay();
        updateInfographicAudit();
        renderInfographicDataEditor();
        return;
    }

    const inf = state.infographic;
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)];
    const fmtBtns = INFOGRAPHIC_FORMAT_IDS.map(id => {
        const f = INFOGRAPHIC_FORMATS[id];
        const active = inf.format === id;
        const cls = active ? 'bg-cyan-500 text-black border-cyan-400 font-bold' : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-cyan-500';
        return `<button type="button" onclick="setInfographicFormat('${id}')" title="${escapeHtml(f.desc)}" aria-pressed="${active}" class="px-1.5 py-0.5 rounded border text-[10px] font-mono whitespace-nowrap ${cls}">${escapeHtml(f.label)}</button>`;
    }).join('');

    const slideNav = inf.format === 'ig_carousel'
        ? `<div class="flex items-center gap-0.5 pr-1.5 border-r border-zinc-700/70">` +
            Array.from({ length: inf.count }, (_, i) => {
                const active = i === inf.cur;
                const cls = active ? 'bg-amber-500 text-black border-amber-400 font-bold' : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-amber-500';
                return `<button type="button" onclick="infographicSelect(${i})" data-infog-slide="${i}" class="w-5 h-5 rounded border text-[10px] font-mono flex items-center justify-center ${cls}">${i + 1}</button>`;
            }).join('') +
            `<button type="button" onclick="infographicAddSlide()" title="Añadir placa" class="px-1 py-0.5 rounded border border-zinc-700 bg-zinc-900 hover:border-cyan-500 text-zinc-200 text-[10px] font-mono">+</button>` +
            (inf.count > 3 ? `<button type="button" onclick="infographicRemoveSlide()" title="Quitar placa" class="px-1 py-0.5 rounded border border-zinc-700 bg-zinc-900 hover:border-red-500 text-zinc-400 hover:text-red-300 text-[10px] font-mono">−</button>` : '') +
          `</div>`
        : '';

    const oriBtn = !spec.isIg
        ? `<button type="button" id="btn-infog-orientation" onclick="toggleInfographicOrientation()" title="Alternar orientación Vertical / Horizontal" class="px-1.5 py-0.5 rounded border text-[10px] font-mono whitespace-nowrap ${inf.orientation === 'landscape' ? 'border-cyan-400 bg-cyan-500/20 text-cyan-200 font-bold' : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-cyan-500'}"><i class="fa-solid ${inf.orientation === 'landscape' ? 'fa-left-right' : 'fa-up-down'} mr-1"></i>${inf.orientation === 'landscape' ? 'Horizontal' : 'Vertical'}</button>`
        : '';
    const spreadBtn = !spec.isIg
        ? `<button type="button" id="btn-infog-spread" onclick="toggleInfographicSpread()" title="Activar o desactivar Doble Página en Infografía" class="px-1.5 py-0.5 rounded border text-[10px] font-mono whitespace-nowrap ${inf.spread ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200 font-bold' : 'border-zinc-700 bg-zinc-900 text-zinc-300 hover:border-emerald-500'}"><i class="fa-solid fa-book-open mr-1"></i>${inf.spread ? 'Doble Pág.' : 'Simple'}</button>`
        : '';
    const creativeBtn = `<button type="button" id="btn-infog-creative" onclick="applyCreativeInfographicPreset()" title="Aplicar composición creativa tipo prensa técnica (anatomía, viñetas e isometría)" class="px-1.5 py-0.5 rounded border border-fuchsia-500/50 bg-fuchsia-500/15 text-fuchsia-200 hover:bg-fuchsia-500/25 text-[10px] font-mono font-bold whitespace-nowrap"><i class="fa-solid fa-sparkles mr-1"></i>Creativa</button>`;

    const styleOpts = INFOGRAPHIC_STYLE_IDS.map(id => `<option value="${id}" ${inf.style === id ? 'selected' : ''}>${escapeHtml(INFOGRAPHIC_STYLES[id].label)}</option>`).join('');
    const palOpts = INFOGRAPHIC_DATA_PALETTE_IDS.map(id => `<option value="${id}" ${inf.dataPalette === id ? 'selected' : ''}>${escapeHtml(INFOGRAPHIC_DATA_PALETTES[id].label)}</option>`).join('');
    const safeBtn = spec.isIg
        ? `<button type="button" onclick="toggleInfographicSafeZones()" class="px-2 py-0.5 rounded border text-[10px] font-mono ${inf.showSafeZones ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300' : 'border-zinc-700 bg-zinc-900 text-zinc-400'}">Zonas IG</button>`
        : '';
    const exportLabel = inf.format === 'ig_carousel' ? `ZIP (${inf.count})` : (spec.isIg ? `PNG ${spec.wPx}×${spec.hPx}` : (inf.spread ? 'PNG Doble' : 'PNG 300DPI'));

    box.innerHTML =
        `<div class="flex items-center gap-1 pr-2 border-r border-zinc-700/70" role="group" aria-label="Formato infográfico">${fmtBtns}</div>` +
        oriBtn +
        spreadBtn +
        creativeBtn +
        slideNav +
        `<select id="select-infog-style" onchange="setInfographicStyle(this.value)" title="Estilo visual creativo" class="bg-zinc-900 border border-zinc-700 hover:border-cyan-500 text-zinc-200 rounded px-1.5 py-0.5 text-[10px] font-mono outline-none">${styleOpts}</select>` +
        `<select id="select-infog-palette" onchange="setInfographicDataPalette(this.value)" title="Paleta de datos" class="bg-zinc-900 border border-zinc-700 hover:border-cyan-500 text-zinc-200 rounded px-1.5 py-0.5 text-[10px] font-mono outline-none">${palOpts}</select>` +
        safeBtn +
        `<button type="button" onclick="focusInfographicDataEditor()" class="px-2 py-0.5 rounded border border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 text-[10px] font-mono" title="Editar KPIs, gráficos y pasos"><i class="fa-solid fa-database mr-1"></i>Datos</button>` +
        `<button type="button" onclick="openAiDialog()" class="px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20 text-[10px] font-mono" title="Rellenar datos infográficos con IA"><i class="fa-solid fa-wand-magic-sparkles mr-1"></i>IA</button>` +
        `<button type="button" onclick="updateInfographicAudit(); if (typeof switchPanelTab==='function') switchPanelTab('typo');" id="infographic-qa-badge" title="Auditoría académica Tufte/Cairo/WCAG">QA --/100</button>` +
        `<button type="button" onclick="exportInfographicPNG()" id="btn-infog-export" class="px-2 py-0.5 rounded border border-amber-500/50 bg-amber-500/15 text-amber-300 hover:bg-amber-500/25 text-[10px] font-mono font-bold">${exportLabel}</button>` +
        `<button type="button" onclick="openInstagramPublishModal()" id="btn-infog-instagram" class="px-2 py-0.5 rounded border border-pink-500/50 bg-pink-500/15 text-pink-300 hover:bg-pink-500/25 text-[10px] font-mono font-bold" title="Publicar infografía en Instagram mediante el puente local / MCP"><i class="fa-brands fa-instagram mr-1"></i>Instagram</button>` +
        `<button type="button" onclick="exitInfographic()" class="px-2 py-0.5 rounded border border-zinc-700 text-zinc-400 hover:text-white text-[10.5px]">Salir</button>`;

    renderInfographicSafeOverlay();
    updateInfographicAudit();
    renderInfographicDataEditor();
}

// ---- Recorrido, exportación PNG/ZIP y PDF vectorial --------------------------------------------
let infogWalkQueue = Promise.resolve();
function infographicWithSlides(fn) {
    const run = async () => {
        const origin = state.infographic.cur;
        try {
            if (typeof hydrateDocumentImages === 'function') await hydrateDocumentImages();
            if (document.fonts && document.fonts.ready) await document.fonts.ready;
            await fn();
        } finally {
            if (infographicActive()) infographicGoto(origin);
        }
    };
    const res = infogWalkQueue.then(run, run);
    infogWalkQueue = res.catch(() => {});
    return res;
}

async function captureInfographicSlidePngBytes() {
    const isSpread = infographicIsSpread();
    const size = isSpread ? getStageDesignSize() : getSheetDesignSize();
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(state.infographic.format)];
    const scale = spec.isIg
        ? ((spec.wPx || 1080) / size.w)
        : computeExportScale(size.w, size.h, EXPORT_DPI, MAX_EXPORT_DIMENSION);
    const { canvas, failedImages } = await captureStageCanvas(scale);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('No se pudo generar el PNG de la infografía');
    return {
        bytes: new Uint8Array(await blob.arrayBuffer()),
        width: canvas.width,
        height: canvas.height,
        failedImages
    };
}

async function exportInfographicPNG({ singleOnly = false } = {}) {
    if (!infographicActive() || exporting) return null;
    exporting = true;
    const inf = state.infographic;
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)];
    try {
        const stamp = Date.now();
        if (inf.count === 1 || singleOnly) {
            const shot = await captureInfographicSlidePngBytes();
            const finalBytes = spec.isIg ? shot.bytes : setPngDpi(shot.bytes, EXPORT_DPI);
            downloadBlob(new Blob([finalBytes], { type: 'image/png' }), `atelier-infografia-${inf.format}-${state.currentTheme}-${stamp}.png`);
            showToast(`PNG infográfico ${shot.width}×${shot.height} px exportado`);
            return { kind: 'png', files: 1, width: shot.width, height: shot.height, failedImages: shot.failedImages };
        }
        const entries = [];
        let totalFailed = 0;
        await infographicWithSlides(async () => {
            for (let i = 0; i < inf.count; i++) {
                infographicGoto(i);
                const shot = await captureInfographicSlidePngBytes();
                totalFailed += shot.failedImages;
                entries.push({ name: `${String(i + 1).padStart(2, '0')}-infografia.png`, bytes: shot.bytes });
            }
        });
        const zipBytes = buildZip(entries);
        downloadBlob(new Blob([zipBytes], { type: 'application/zip' }), `atelier-infografia-${state.currentTheme}-${inf.count}placas-${stamp}.zip`);
        showToast(`ZIP descargado: ${entries.length} placas infográficas`);
        return { kind: 'zip', files: entries.length, width: spec.wPx || 1080, height: spec.hPx || 1350, failedImages: totalFailed, bytes: zipBytes };
    } catch (err) {
        console.error('Error exportando infografía:', err);
        showToast('Error al exportar la infografía');
        return null;
    } finally {
        exporting = false;
    }
}

async function buildInfographicPdfBytes(opts) {
    const { PDFDocument } = PDFLib;
    const doc = await PDFDocument.create();
    doc.registerFontkit(fontkit);
    const inf = state.infographic;
    const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)];
    const theme = EDITORIAL_THEMES[state.currentTheme] ? EDITORIAL_THEMES[state.currentTheme].name : 'Atelier Modular';
    doc.setTitle(`Atelier Modular — Infografía ${spec.label} · ${theme}`);
    doc.setCreator('Atelier Modular');
    doc.setProducer('Atelier Modular · pdf-lib');
    doc.setCreationDate(new Date());

    const size = getSheetDesignSize();
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;
    const trimPt = { w: mmToPt(fmt.wMm), h: mmToPt(fmt.hMm) };
    const sx = trimPt.w / size.w, sy = trimPt.h / size.h;
    const cmyk = opts.color === 'cmyk';
    const print = { bleedMm: opts.bleedMm, bleedPt: mmToPt(opts.bleedMm) / ((sx + sy) / 2), marks: opts.marks, cmyk };
    const layout = bleedLayout(trimPt.w, trimPt.h, mmToPt(opts.bleedMm), print.marks);
    const trimMm = { w: fmt.wMm, h: fmt.hMm };
    const ctx = { doc, fonts: new Map(), warnings: new Set(), failedImages: 0 };

    if (infographicIsSpread()) {
        const sheets = ['left', 'right'];
        for (let i = 0; i < sheets.length; i++) {
            const pdfPage = doc.addPage([layout.pageW, layout.pageH]);
            pdfPage.setMediaBox(...layout.mediaBox);
            pdfPage.setCropBox(...layout.mediaBox);
            pdfPage.setBleedBox(...layout.bleedBox);
            pdfPage.setTrimBox(...layout.trimBox);

            pdfPage.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, layout.offset.x, layout.offset.y));
            await drawSheetToPdf(ctx, pdfPage, pageEl(sheets[i], 'sheet'), size, print);
            pdfPage.pushOperators(PDFLib.popGraphicsState());

            if (opts.marks) await drawPrintMarks(ctx, pdfPage, layout, `Infografía ${i + 1}/2`, print, trimMm);
        }
    } else {
        await infographicWithSlides(async () => {
            for (let i = 0; i < inf.count; i++) {
                infographicGoto(i);
                const pdfPage = doc.addPage([layout.pageW, layout.pageH]);
                pdfPage.setMediaBox(...layout.mediaBox);
                pdfPage.setCropBox(...layout.mediaBox);
                pdfPage.setBleedBox(...layout.bleedBox);
                pdfPage.setTrimBox(...layout.trimBox);

                pdfPage.pushOperators(PDFLib.pushGraphicsState(), PDFLib.concatTransformationMatrix(sx, 0, 0, sy, layout.offset.x, layout.offset.y));
                await drawSheetToPdf(ctx, pdfPage, pageEl('right', 'sheet'), size, print);
                pdfPage.pushOperators(PDFLib.popGraphicsState());

                if (opts.marks) await drawPrintMarks(ctx, pdfPage, layout, `Infografía ${i + 1}/${inf.count}`, print, trimMm);
            }
        });
    }

    return { bytes: await doc.save({ useObjectStreams: false }), ctx, pages: doc.getPageCount(), size, layout, options: opts };
}
