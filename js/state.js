// Estado de la aplicación, persistencia (con debounce) e historial de deshacer/rehacer.

const STORAGE_KEY = 'atelier_modular_state_v1';
const STORAGE_TS_KEY = 'atelier_modular_state_ts';
const LS_SOFT_LIMIT = 4 * 1024 * 1024;
const SAVE_DEBOUNCE_MS = 350;
const HISTORY_LIMIT = 60;


// Estado transitorio de la interfaz: no se guarda ni se exporta.
const ui = {
    activeUploadTarget: 'heroImg',
    activeUploadPage: 'right',
    selected: null,   // bloque seleccionado: { page, key, panel }
    typoScope: 'block', // 'block' | 'doc': a qué afectan los ajustes tipográficos
    templateScope: 'both', // 'both' | 'left' | 'right': a qué hoja se aplica la plantilla en doble pliego
    bleedPreview: 0,   // 0 | 3 | 5 mm: vista de sangrado y marcas de corte en pantalla
    inlineSel: null,   // selección inline activa: { page, key, field, start, end, rect }
    inlinePickerSel: null,
    inlineColorPicking: false
};

// Fotos de partida: las que mejor encajan con el texto de partida entre las de la temática por defecto
// (cargadas de forma síncrona en la página). Sin enlaces externos.
const DEFAULT_PHOTOS = (() => {
    const loaded = IMAGE_BANK.filter(i => IMAGE_DATA[i.id]);
    const text = [EDITORIAL_BANKS.headlines[0], EDITORIAL_BANKS.headlines[0], EDITORIAL_BANKS.decks[0], EDITORIAL_BANKS.quotes[0].text, EDITORIAL_BANKS.bodySentences.slice(0, 6).join(' ')].join(' ');
    return pickImages(text, loaded, { theme: 'architecture', count: 4, rng: () => 0.5 }).map(p => p.image);
})();
const defaultPhoto = (i) => ({ url: IMAGE_DATA[DEFAULT_PHOTOS[i].id], bankId: DEFAULT_PHOTOS[i].id, caption: 'FIG. 0' + (i + 1) + ' — ' + DEFAULT_PHOTOS[i].title });

let state = {
    cols: 4,
    rows: 6,
    gap: 10,
    margin: 22,
    paperTheme: 'white',
    showGridGuides: false,
    lockModeActive: false,
    fontPair: 'highcontrast',
    tracking: 0,
    leading: 1.38,
    wordSpacing: 0,
    bodyAlign: 'left',
    hyphens: true,
    balance: true,
    dropCap: true,
    dropCapStyle: 'auto',
    photoTextShield: 'frosted',
    currentTemplateIndex: 0,
    mirrorHorizontal: false,

    currentTheme: 'architecture',
    accentColor: '#f59e0b',
    accentName: 'Ámbar Offset',
    imageFilter: 'normal',
    showBaselineGrid: false,
    showRulers: false,
    viewMode: 'single',

    paperFormat: 'a4',
    baselineStep: 18,
    showBaselineSubgrid: true,
    snapToBaseline: true,
    gridFamily: 'modular',
    customPaperBg: null,
    trendFonts: null,
    riso: typeof defaultRisoState === 'function' ? defaultRisoState() : { enabled: false, inks: ['fluo_pink', 'federal_blue'], offsetXMm: 0.8, offsetYMm: 0.5, opacity: 0.88, grain: true },
    overprints: [],

    modules: {
        masthead: { id: 'masthead', label: 'Cabecera', locked: false, pub: EDITORIAL_BANKS.mastheads[0].pub, issue: EDITORIAL_BANKS.mastheads[0].issue, date: EDITORIAL_BANKS.mastheads[0].date, meta: EDITORIAL_BANKS.mastheads[0].price },
        headline: { id: 'headline', label: 'Titular', locked: false, text: EDITORIAL_BANKS.headlines[0] },
        deck: { id: 'deck', label: 'Bajada', locked: false, kicker: "ENSAYO EDITORIAL", text: EDITORIAL_BANKS.decks[0] },
        heroImg: Object.assign({ id: 'heroImg', label: 'Foto Principal', locked: false }, defaultPhoto(0)),
        secondaryImg: Object.assign({ id: 'secondaryImg', label: 'Foto Secundaria', locked: false }, defaultPhoto(1)),
        body1: { id: 'body1', label: 'Cuerpo de Texto', locked: false, customEdited: false, text: EDITORIAL_BANKS.bodySentences.slice(0, 6).join(' ') },
        quote: { id: 'quote', label: 'Cita Destacada', locked: false, text: EDITORIAL_BANKS.quotes[0].text, author: EDITORIAL_BANKS.quotes[0].author },
        colophon: { id: 'colophon', label: 'Colofón', locked: false, title: EDITORIAL_BANKS.colophons[0].title, text: EDITORIAL_BANKS.colophons[0].text },
        kpiStrip: Object.assign({ id: 'kpiStrip', label: 'KPIs & Métricas', locked: false }, JSON.parse(JSON.stringify(INFOGRAPHIC_THEME_DATASETS.architecture.kpiStrip))),
        chartPrimary: Object.assign({ id: 'chartPrimary', label: 'Gráfico Principal', locked: false }, JSON.parse(JSON.stringify(INFOGRAPHIC_THEME_DATASETS.architecture.chartPrimary))),
        chartSecondary: Object.assign({ id: 'chartSecondary', label: 'Gráfico Secundario', locked: false }, JSON.parse(JSON.stringify(INFOGRAPHIC_THEME_DATASETS.architecture.chartSecondary))),
        dataTimeline: Object.assign({ id: 'dataTimeline', label: 'Cronología / Pasos', locked: false }, JSON.parse(JSON.stringify(INFOGRAPHIC_THEME_DATASETS.architecture.dataTimeline)))
    },
    currentSlots: JSON.parse(JSON.stringify(FULL_PAGE_TEMPLATES_4X6[0].slots)),

    // Modo fanzine (ver js/zine.js): null = documento normal.
    zine: null,
    // Modo revista multipágina (ver js/magazine.js): null = documento normal.
    magazine: null,
    // Modo redes sociales (ver js/social.js): null = documento normal.
    social: null,
    // Modo infografía creativa (ver js/infographic.js): null = documento normal.
    infographic: null,
    // Metadatos de Automated Art Direction Engine (DesignSpec aplicado): opcional, null en proyectos clásicos.
    artDirection: null
};

// Módulos de partida: base de cada panel del fanzine.
const MODULES_SKELETON = JSON.parse(JSON.stringify(state.modules));

// Claves escalares que forman parte del documento (todo lo demás es transitorio).
const PERSIST_KEYS = [
    'cols', 'rows', 'gap', 'margin', 'paperTheme', 'showGridGuides', 'lockModeActive', 'fontPair',
    'tracking', 'leading', 'wordSpacing', 'bodyAlign', 'hyphens', 'balance', 'dropCap', 'dropCapStyle', 'photoTextShield',
    'currentTemplateIndex', 'mirrorHorizontal', 'currentTheme', 'accentColor', 'accentName',
    'imageFilter', 'showBaselineGrid', 'showRulers', 'viewMode', 'paperFormat', 'baselineStep',
    'showBaselineSubgrid', 'snapToBaseline', 'gridFamily', 'customPaperBg'
];

/**
 * Página izquierda del doble pliego: mismos módulos que la derecha pero con textos y fotos distintos,
 * otra plantilla de la familia activa y la composición en espejo.
 */
function createDefaultLeftPage() {
    const theme = EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_THEMES.architecture;
    const modules = JSON.parse(JSON.stringify(state.modules));
    const patch = buildThemeTexts(theme, () => 0, { avoid: state.modules });
    Object.keys(patch).forEach(k => Object.assign(modules[k], patch[k]));

    const sentences = theme.bodySentences;
    modules.body1.text = sentences.slice(3).concat(sentences.slice(0, 3)).slice(0, 6).join(' ');
    Object.assign(modules.heroImg, defaultPhoto(2));
    Object.assign(modules.secondaryImg, defaultPhoto(3));

    const templates = GRID_FAMILIES[state.gridFamily].templates;
    const index = templates.length > 1 ? (state.currentTemplateIndex + 1) % templates.length : 0;
    const mirrorHorizontal = true;
    const currentSlots = computeTemplateSlots(templates[index].slots, { cols: state.cols, rows: state.rows, mirror: mirrorHorizontal });
    return { modules, currentSlots, currentTemplateIndex: index, mirrorHorizontal, overprints: [] };
}

state.left = createDefaultLeftPage();

function projectCtx() {
    return {
        paperFormats: Object.keys(PAPER_FORMATS),
        gridFamilies: Object.keys(GRID_FAMILIES),
        themes: Object.keys(EDITORIAL_THEMES),
        paperTones: Object.keys(PAPER_TONES)
    };
}

/** Copia de un módulo para el documento: omite píxeles si es foto del banco (se rehidrata por bankId) y clona crop/style/fieldStyles. */
function copyModuleForPayload(mod) {
    const copy = Object.assign({}, mod);
    if (mod.crop) copy.crop = Object.assign({}, mod.crop);
    if (mod.overhang) copy.overhang = Object.assign({}, mod.overhang);
    if (mod.style) copy.style = Object.assign({}, mod.style);
    if (mod.fieldStyles) {
        const fs = {};
        Object.keys(mod.fieldStyles).forEach(f => {
            if (mod.fieldStyles[f] && Object.keys(mod.fieldStyles[f]).length) fs[f] = Object.assign({}, mod.fieldStyles[f]);
        });
        if (Object.keys(fs).length) copy.fieldStyles = fs;
        else delete copy.fieldStyles;
    }
    if (mod.rich) {
        const rich = {};
        Object.keys(mod.rich).forEach(f => {
            if (Array.isArray(mod.rich[f]) && mod.rich[f].length) rich[f] = mod.rich[f].map(r => Object.assign({}, r));
        });
        if (Object.keys(rich).length) copy.rich = rich;
        else delete copy.rich;
    }
    if (mod.credit) copy.credit = Object.assign({}, mod.credit);
    if (mod.customSvg) copy.customSvg = Object.assign({}, mod.customSvg);
    if (mod.bankId && copy.url && typeof bankImageOf === 'function' && bankImageOf(mod)) delete copy.url;
    return copy;
}

/** Mezcla un módulo guardado sobre el actual. Si lo guardado no tiene estilo/encuadre/crédito propios, los actuales se quitan. */
function mergeModule(current, saved) {
    const merged = Object.assign({}, current, saved);
    if (saved.style === undefined) delete merged.style;
    if (saved.fieldStyles === undefined) delete merged.fieldStyles;
    else {
        const fs = {};
        Object.keys(saved.fieldStyles).forEach(f => {
            if (saved.fieldStyles[f] && Object.keys(saved.fieldStyles[f]).length) fs[f] = Object.assign({}, saved.fieldStyles[f]);
        });
        if (Object.keys(fs).length) merged.fieldStyles = fs;
        else delete merged.fieldStyles;
    }
    if (saved.rich === undefined) delete merged.rich;
    else {
        const rich = {};
        Object.keys(saved.rich).forEach(f => {
            if (Array.isArray(saved.rich[f]) && saved.rich[f].length) rich[f] = saved.rich[f].map(r => Object.assign({}, r));
        });
        if (Object.keys(rich).length) merged.rich = rich;
        else delete merged.rich;
    }
    if (saved.crop === undefined) delete merged.crop;
    if (saved.overhang === undefined) delete merged.overhang;
    else merged.overhang = Object.assign({}, saved.overhang);
    if (saved.credit === undefined) delete merged.credit;
    else merged.credit = Object.assign({}, saved.credit);
    if (saved.iconId === undefined) delete merged.iconId;
    if (saved.customSvg === undefined) delete merged.customSvg;
    else merged.customSvg = Object.assign({}, saved.customSvg);
    if ((saved.url !== undefined || saved.bankId !== undefined) && saved.bankId === undefined) delete merged.bankId;
    if (saved.bankId && !saved.url) {
        merged.url = (typeof IMAGE_DATA !== 'undefined' && IMAGE_DATA[saved.bankId]) || '';
    }
    return merged;
}

/** Copia independiente del documento. Los strings (p. ej. imágenes base64) se comparten por referencia. */
function buildPayload() {
    const payload = {};
    PERSIST_KEYS.forEach(k => { payload[k] = state[k]; });
    payload.trendFonts = state.trendFonts ? JSON.parse(JSON.stringify(state.trendFonts)) : null;
    payload.modules = {};
    Object.keys(state.modules).forEach(k => { payload.modules[k] = copyModuleForPayload(state.modules[k]); });
    payload.currentSlots = {};
    Object.keys(state.currentSlots).forEach(k => { payload.currentSlots[k] = Object.assign({}, state.currentSlots[k]); });
    payload.zine = typeof zinePayload === 'function' ? zinePayload() : null;
    payload.magazine = typeof magazinePayload === 'function' ? magazinePayload() : null;
    payload.social = typeof socialPayload === 'function' ? socialPayload() : null;
    payload.infographic = typeof infographicPayload === 'function' ? infographicPayload() : null;
    payload.artDirection = state.artDirection ? JSON.parse(JSON.stringify(state.artDirection)) : null;
    payload.riso = state.riso ? Object.assign({}, state.riso, { inks: Array.isArray(state.riso.inks) ? state.riso.inks.slice() : ['fluo_pink', 'federal_blue'] }) : undefined;
    payload.overprints = Array.isArray(state.overprints) ? state.overprints.map(o => Object.assign({}, o, o.customSvg ? { customSvg: Object.assign({}, o.customSvg) } : {})) : [];
    payload.left = {
        currentTemplateIndex: state.left.currentTemplateIndex,
        mirrorHorizontal: state.left.mirrorHorizontal,
        modules: {},
        currentSlots: {},
        overprints: Array.isArray(state.left.overprints) ? state.left.overprints.map(o => Object.assign({}, o, o.customSvg ? { customSvg: Object.assign({}, o.customSvg) } : {})) : []
    };
    Object.keys(state.left.modules).forEach(k => { payload.left.modules[k] = copyModuleForPayload(state.left.modules[k]); });
    Object.keys(state.left.currentSlots).forEach(k => { payload.left.currentSlots[k] = Object.assign({}, state.left.currentSlots[k]); });
    return payload;
}

/** Aplica un documento ya validado (sanitizeProject) sobre el estado actual. */
function mergeIntoState(clean) {
    const { modules, currentSlots, left, zine, magazine, social, infographic, overprints, riso, trendFonts, artDirection, ...scalars } = clean;
    if (modules) {
        Object.keys(modules).forEach(k => {
            if (state.modules[k]) state.modules[k] = mergeModule(state.modules[k], modules[k]);
        });
    }
    Object.assign(state, scalars);
    if (Object.prototype.hasOwnProperty.call(clean, 'trendFonts')) state.trendFonts = trendFonts ? JSON.parse(JSON.stringify(trendFonts)) : null;
    if (Object.prototype.hasOwnProperty.call(clean, 'artDirection')) state.artDirection = artDirection ? JSON.parse(JSON.stringify(artDirection)) : null;
    if (riso) state.riso = riso;
    else if (!Object.prototype.hasOwnProperty.call(clean, 'riso') && typeof defaultRisoState === 'function') state.riso = state.riso || defaultRisoState();
    state.overprints = Array.isArray(overprints) ? overprints : [];
    if (zine === null) state.zine = null;
    else if (zine) state.zine = zineRebuild(zine);
    if (magazine === null) state.magazine = null;
    else if (magazine && typeof magazineRebuild === 'function') state.magazine = magazineRebuild(magazine);
    if (social === null) state.social = null;
    else if (social && typeof socialRebuild === 'function') state.social = socialRebuild(social);
    if (infographic === null) state.infographic = null;
    else if (infographic && typeof infographicRebuild === 'function') state.infographic = infographicRebuild(infographic);
    if (currentSlots) state.currentSlots = currentSlots;
    if (left) {
        if (left.modules) {
            Object.keys(left.modules).forEach(k => {
                if (state.left.modules[k]) state.left.modules[k] = mergeModule(state.left.modules[k], left.modules[k]);
            });
        }
        if (left.currentSlots) state.left.currentSlots = left.currentSlots;
        if (left.currentTemplateIndex !== undefined) state.left.currentTemplateIndex = left.currentTemplateIndex;
        if (left.mirrorHorizontal !== undefined) state.left.mirrorHorizontal = left.mirrorHorizontal;
        state.left.overprints = Array.isArray(left.overprints) ? left.overprints : [];
    } else {
        state.left.overprints = [];
    }
}

// ---- Historial ---------------------------------------------------------------------------------
const docHistory = createHistory(HISTORY_LIMIT);
let lastCommittedJson = null;
let saveTimer = null;
let quotaWarned = false;

function updateHistoryButtons() {
    const undoBtn = document.getElementById('btn-undo');
    const redoBtn = document.getElementById('btn-redo');
    if (undoBtn) undoBtn.disabled = !docHistory.canUndo();
    if (redoBtn) redoBtn.disabled = !docHistory.canRedo();
}

/** Guarda ya: registra una entrada de historial si el documento cambió y lo persiste en IndexedDB + localStorage (si cabe). */
function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    const payload = buildPayload();
    let json;
    try {
        json = JSON.stringify(payload);
    } catch (e) {
        console.warn('No se pudo serializar el estado:', e);
        return;
    }
    if (json !== lastCommittedJson) {
        docHistory.push(payload);
        lastCommittedJson = json;
        updateHistoryButtons();
    }
    const now = Date.now();
    const hasIdb = typeof idbAvailable === 'function' && idbAvailable();
    if (hasIdb && typeof idbSaveAutosave === 'function') {
        idbSaveAutosave(payload, now, json.length).then(ok => {
            if (!ok && !quotaWarned) {
                quotaWarned = true;
                showToast('Almacenamiento local lleno: exporta el proyecto en .JSON');
            }
        });
    }
    if (json.length < LS_SOFT_LIMIT) {
        try {
            localStorage.setItem(STORAGE_KEY, json);
            localStorage.setItem(STORAGE_TS_KEY, String(now));
            quotaWarned = false;
        } catch (e) {
            if (!hasIdb) {
                console.warn('Error al guardar en localStorage:', e);
                if (!quotaWarned) {
                    quotaWarned = true;
                    showToast('Almacenamiento local lleno: exporta el proyecto en .JSON');
                }
            }
        }
    }
    if (typeof syncProjectStorageBadge === 'function') syncProjectStorageBadge(json.length);
}

/** Todas las mutaciones llaman a esta función; agrupa ráfagas (sliders, escritura) en un único guardado. */
function saveStateToLocalStorage() {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, SAVE_DEBOUNCE_MS);
}

function flushSave() {
    if (saveTimer) saveNow();
}

function restoreSnapshot(snap) {
    mergeIntoState(JSON.parse(JSON.stringify(snap)));
    const payload = buildPayload();
    lastCommittedJson = JSON.stringify(payload);
    const now = Date.now();
    if (typeof idbSaveAutosave === 'function') idbSaveAutosave(payload, now, lastCommittedJson.length);
    if (lastCommittedJson.length < LS_SOFT_LIMIT) {
        try {
            localStorage.setItem(STORAGE_KEY, lastCommittedJson);
            localStorage.setItem(STORAGE_TS_KEY, String(now));
        } catch (e) { /* cuota: IndexedDB respalda el estado */ }
    }
    applyAllFromState();
    updateHistoryButtons();
    if (typeof hydrateDocumentImages === 'function') hydrateDocumentImages();
    if (typeof syncProjectStorageBadge === 'function') syncProjectStorageBadge(lastCommittedJson.length);
}

function undo() {
    flushSave();
    const snap = docHistory.undo();
    if (!snap) { showToast('Nada que deshacer'); updateHistoryButtons(); return; }
    restoreSnapshot(snap);
    showToast('Deshacer');
}

function redo() {
    flushSave();
    const snap = docHistory.redo();
    if (!snap) { showToast('Nada que rehacer'); updateHistoryButtons(); return; }
    restoreSnapshot(snap);
    showToast('Rehacer');
}

function loadStateFromLocalStorage() {
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return false;
        const result = sanitizeProject(JSON.parse(raw), projectCtx());
        if (!result.ok) return false;
        if (result.warnings.length) console.warn('Sesión guardada con datos descartados:', result.warnings);
        mergeIntoState(result.state);
        return true;
    } catch (e) {
        console.warn('Error al leer de localStorage:', e);
    }
    return false;
}

function resetToDefaultLayout() {
    if (confirm("¿Deseas restablecer el pliego al diseño y configuración originales? Se perderán las modificaciones locales.")) {
        try {
            localStorage.removeItem(STORAGE_KEY);
            localStorage.removeItem(STORAGE_TS_KEY);
        } catch (e) { /* ignorar */ }
        if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
        const clear = typeof idbClearAutosave === 'function' ? idbClearAutosave() : Promise.resolve();
        clear.finally(() => location.reload());
    }
}

function showToast(msg) {
    const toast = document.getElementById('toast');
    if (!toast) return;
    document.getElementById('toast-msg').innerText = msg;
    toast.classList.remove('-translate-y-12', 'opacity-0');
    toast.classList.add('translate-y-0', 'opacity-100');
    clearTimeout(window._toastTimer);
    window._toastTimer = setTimeout(() => {
        toast.classList.remove('translate-y-0', 'opacity-100');
        toast.classList.add('-translate-y-12', 'opacity-0');
    }, 2400);
}

window.addEventListener('pagehide', flushSave);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushSave(); });
