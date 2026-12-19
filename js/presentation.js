// Modo presentación: pantalla completa sin interfaz. La barra espaciadora cambia al azar el estilo tipográfico
// y el sistema de retículas; un texto breve describe la elección y se desvanece solo (reaparece con el ratón).

const CAPTION_VISIBLE_MS = 3200;
const PRESENT_TEXTURE_KEY = 'atelier_modular_present_texture_v1';
const EDITOR_TEXTURE_KEY = 'atelier_modular_editor_texture_v1';
const PRESENT_TEXTURES = ['glossy', 'newsprint', 'off'];

const TEXTURE_META = {
    glossy: {
        short: 'Satinada',
        label: 'Acabado: Revista Satinada',
        text: 'Textura de papel estucado, sangrado de tinta y descalce CMYK sutil',
        desc: 'Papel estucado de revista con micro-fibras, semitonos offset y descalce CMYK sutil.'
    },
    newsprint: {
        short: 'Prensa',
        label: 'Acabado: Prensa / Zine',
        text: 'Textura de papel prensa poroso, mayor absorción de tinta y semitonos',
        desc: 'Papel prensa / fanzine poroso con grano acentuado, mayor absorción de tinta y trama visible.'
    },
    off: {
        short: 'Digital',
        label: 'Acabado: Digital Puro',
        text: 'Visualización limpia sin grano ni defectos de imprenta',
        desc: 'Visualización digital limpia, sin grano de celulosa ni trama de imprenta.'
    }
};

function loadPresentTextureMode() {
    try {
        const v = localStorage.getItem(PRESENT_TEXTURE_KEY);
        return PRESENT_TEXTURES.includes(v) ? v : 'glossy';
    } catch (err) {
        return 'glossy';
    }
}

function savePresentTextureMode(mode) {
    try { localStorage.setItem(PRESENT_TEXTURE_KEY, PRESENT_TEXTURES.includes(mode) ? mode : 'glossy'); } catch (err) { /* sin almacenamiento */ }
}

function loadEditorTexturePref() {
    try {
        return localStorage.getItem(EDITOR_TEXTURE_KEY) === 'on';
    } catch (err) {
        return false;
    }
}

function saveEditorTexturePref(on) {
    try { localStorage.setItem(EDITOR_TEXTURE_KEY, on ? 'on' : 'off'); } catch (err) { /* sin almacenamiento */ }
}

const present = { active: false, hideTimer: null, lastLabel: '', lastText: '', lastMove: 0, textureMode: loadPresentTextureMode(), editorTexture: loadEditorTexturePref() };

/** Nombre legible de un estilo tipográfico, tomado del propio selector ("1. High-Contrast Editorial (…)" → "High-Contrast Editorial"). */
function fontPairLabel(id) {
    const option = document.querySelector(`#select-font-pair option[value="${id}"]`);
    if (!option) return id;
    return option.textContent.replace(/^\s*\d+\.\s*/, '').replace(/\s*\(.*\)\s*$/, '').trim();
}

function gridFamilyLabel(id) {
    const family = GRID_FAMILIES[id];
    return family ? family.name.replace(/\s*\(.*\)\s*$/, '').trim() : id;
}

/** Elige un elemento distinto del actual (si hay más de uno). */
function pickOther(list, current) {
    const options = list.filter(item => item !== current);
    const pool = options.length ? options : list;
    return pool[Math.floor(Math.random() * pool.length)];
}

/**
 * Cambia al azar estilo tipográfico, familia de retícula, plantilla y espejo (en ambas hojas).
 * Devuelve el texto descriptivo de la elección.
 */
function shuffleDesign() {
    const firstRects = captureModuleRects();

    state.fontPair = pickOther(FONT_PAIRS, state.fontPair);
    const palette = pickOther(PALETTES, PALETTES.find(p => p.name === currentPaletteName()));
    applyPaletteToState(palette);
    const prevMatrix = { cols: state.cols, rows: state.rows };
    state.gridFamily = pickOther(Object.keys(GRID_FAMILIES), state.gridFamily);
    ensureMatrixFor(state.gridFamily);
    syncMatrixButtons();

    const templates = currentFamilyTemplates();
    state.currentTemplateIndex = Math.floor(Math.random() * templates.length);
    state.mirrorHorizontal = Math.random() > 0.5;
    state.left.currentTemplateIndex = templates.length > 1
        ? (state.currentTemplateIndex + 1 + Math.floor(Math.random() * (templates.length - 1))) % templates.length
        : 0;
    state.left.mirrorHorizontal = !state.mirrorHorizontal;

    // Fanzine, revista y redes: cada página conserva su papel en la nueva familia y reparte plantilla al azar.
    if (zineActive()) { zineResetTemplates(); zineRandomizeLayouts(); }
    else if (typeof magazineActive === 'function' && magazineActive()) { magazineResetTemplates(); magazineRandomizeLayouts(); }
    else if (typeof socialActive === 'function' && socialActive()) { socialResetTemplates(); socialRandomizeLayouts(); }

    const select = document.getElementById('select-font-pair');
    if (select) select.value = state.fontPair;
    syncTypographyLabels();
    updateGridFamilyUI();
    relayoutAllPages(prevMatrix.cols, prevMatrix.rows);
    applyGridMetricsToDom();
    const generated = isBrockmann() && !zineActive() ? applyGeneratedLayouts() : null; // Müller-Brockmann: composición generada y puntuada
    renderA4Page(firstRects);
    renderInspectorList();
    saveStateToLocalStorage();

    syncPresetBadge();
    const template = pageTemplate('right').name;
    // En pliego se lee de izquierda a derecha.
    let pair = state.viewMode === 'spread' ? `${pageTemplate('left').name} + ${template}` : template;
    if (generated) pair = 'composición generada ' + generated.slice().reverse().map(r => `${r.score}/100`).join(' + ');
    return { label: `${fontPairLabel(state.fontPair)} · ${palette.name}`, text: `${gridFamilyLabel(state.gridFamily)} · ${pair}` };
}

// ---- Texto descriptivo con fundido ----------------------------------------------------------------
function showPresentCaption(label, text) {
    const box = document.getElementById('present-caption');
    if (!box) return;
    if (label !== undefined) { present.lastLabel = label; present.lastText = text; }
    if (!present.lastLabel && !present.lastText) return;
    document.getElementById('present-caption-label').textContent = present.lastLabel;
    document.getElementById('present-caption-text').textContent = present.lastText;
    box.classList.add('is-visible');
    document.body.classList.remove('idle-cursor');

    clearTimeout(present.hideTimer);
    present.hideTimer = setTimeout(() => {
        box.classList.remove('is-visible');
        document.body.classList.add('idle-cursor');
    }, CAPTION_VISIBLE_MS);
}

function onPresentMouseMove() {
    const now = performance.now();
    if (now - present.lastMove < 120) return; // evita reprogramar el temporizador en cada píxel
    present.lastMove = now;
    showPresentCaption();
}

async function saveFavoriteFromPresentation() {
    const res = await saveFavorite({ quiet: true });
    if (!res || !res.favorite) return;
    showPresentCaption(res.isNew ? '★ Guardado en favoritos' : '★ Ya estaba en favoritos', res.favorite.name);
}

function stepPresentFavorite(direction) {
    const favorite = stepFavorite(direction);
    if (favorite) {
        showPresentCaption('★ Favorito', favorite.name);
        if (zineActive() && zineSheetView.open) zineRefreshSheetView();
    } else {
        showPresentCaption('Sin favoritos', 'Pulsa S para guardar el diseño actual');
    }
}

function stepPresentSpreadOrFavorite(direction) {
    if (typeof magazineActive === 'function' && magazineActive()) {
        magazineStepSpread(direction);
        showPresentCaption('Revista · ' + magazineSpreadLabel(), '← →: cambiar pliego · Espacio: cambiar diseño · T: textura · Esc: salir');
        return;
    }
    if (typeof socialActive === 'function' && socialActive()) {
        socialStepSlide(direction);
        const s = state.social;
        showPresentCaption(`${SOCIAL_KINDS[s.kind].label} · Placa ${s.cur + 1}/${s.count}`, '← →: cambiar placa · Espacio: cambiar diseño · S: favorito · T: textura · Esc: salir');
        return;
    }
    stepPresentFavorite(direction);
}

function changePresentDesign() {
    const { label, text } = shuffleDesign();
    showPresentCaption(label, text);
    if (zineActive() && zineSheetView.open) zineRefreshSheetView();
}

/** Clases de previsualización de textura en el editor (nunca usa print-finish-* para no interferir con presentación). */
function applyEditorTextureClasses() {
    const active = !present.active && !!present.editorTexture && present.textureMode !== 'off';
    document.body.classList.toggle('editor-tex-on', active);
    document.body.classList.toggle('editor-tex-newsprint', active && present.textureMode === 'newsprint');
}

function syncTextureUI() {
    const mode = PRESENT_TEXTURES.includes(present.textureMode) ? present.textureMode : 'glossy';
    const meta = TEXTURE_META[mode];
    const onCls = 'py-1.5 px-2 rounded-lg border border-amber-500 bg-amber-500/10 text-amber-400 font-medium text-center text-[10.5px]';
    const offCls = 'py-1.5 px-2 rounded-lg border border-bordercol bg-zinc-900 text-zinc-300 font-medium text-center text-[10.5px]';
    PRESENT_TEXTURES.forEach(m => {
        const btn = document.getElementById('btn-tex-' + m);
        if (btn) btn.className = m === mode ? onCls : offCls;
    });
    const lbl = document.getElementById('lbl-texture-mode');
    if (lbl) lbl.textContent = meta.short;
    const desc = document.getElementById('texture-mode-desc');
    if (desc) desc.textContent = meta.desc;
    const chk = document.getElementById('chk-editor-texture');
    if (chk) chk.checked = !!present.editorTexture && mode !== 'off';

    const editorActive = !!present.editorTexture && mode !== 'off';
    const menuBtn = document.getElementById('btn-texture-menu');
    if (menuBtn) menuBtn.classList.toggle('border-amber-500', editorActive);
    const badge = document.getElementById('hdr-texture-badge');
    if (badge) {
        badge.textContent = editorActive ? meta.short : 'OFF';
        badge.className = editorActive
            ? 'text-[9px] font-mono uppercase bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded'
            : 'text-[9px] font-mono uppercase bg-zinc-900 px-1.5 py-0.5 rounded text-zinc-400';
    }
}

/** Selecciona el acabado de textura de papel/imprenta desde el editor o en presentación. */
function setTextureFinish(mode, opts = {}) {
    if (!PRESENT_TEXTURES.includes(mode)) return;
    present.textureMode = mode;
    savePresentTextureMode(mode);
    if (!present.active && opts.autoPreview !== false) {
        present.editorTexture = mode !== 'off';
        saveEditorTexturePref(present.editorTexture);
    }
    if (present.active) {
        document.body.classList.remove('print-finish-glossy', 'print-finish-newsprint', 'print-finish-off');
        document.body.classList.add('print-finish-' + mode);
        if (zineActive() && zineSheetView.open) zineRefreshSheetView();
    }
    applyEditorTextureClasses();
    syncTextureUI();
    const meta = TEXTURE_META[mode];
    if (present.active) showPresentCaption(meta.label, meta.text);
    else if (!opts.quiet && typeof showToast === 'function') showToast(mode === 'off' ? 'Textura: Digital puro (desactivada en editor)' : `Textura en editor: ${meta.short}`);
}

function toggleEditorTexturePreview(checked) {
    present.editorTexture = !!checked;
    if (present.editorTexture && present.textureMode === 'off') {
        present.textureMode = 'glossy';
        savePresentTextureMode('glossy');
    }
    saveEditorTexturePref(present.editorTexture);
    applyEditorTextureClasses();
    syncTextureUI();
    if (typeof showToast === 'function') {
        showToast(present.editorTexture ? `Textura en editor: ${TEXTURE_META[present.textureMode].short}` : 'Textura oculta en editor (solo pantalla completa)');
    }
}

function cycleEditorTexture() {
    if (!present.editorTexture || present.textureMode === 'off') setTextureFinish('glossy');
    else if (present.textureMode === 'glossy') setTextureFinish('newsprint');
    else setTextureFinish('off');
}

/** Alterna entre los acabados de textura de revista e imprenta en pantalla completa. */
function cyclePresentTexture() {
    const modes = PRESENT_TEXTURES;
    const current = present.textureMode || loadPresentTextureMode();
    const next = modes[(modes.indexOf(current) + 1) % modes.length];
    present.textureMode = next;
    savePresentTextureMode(next);
    document.body.classList.remove('print-finish-glossy', 'print-finish-newsprint', 'print-finish-off');
    document.body.classList.add('print-finish-' + next);
    syncTextureUI();
    const desc = TEXTURE_META[next];
    showPresentCaption(desc.label, desc.text);
    if (zineActive() && zineSheetView.open) zineRefreshSheetView(); // la hoja del fanzine es una imagen: se vuelve a dibujar con el nuevo acabado
}

// ---- Entrar / salir -------------------------------------------------------------------------------
function setPresentationUI(active) {
    present.active = active;
    document.body.classList.toggle('presenting', active);
    document.body.classList.remove('idle-cursor');
    const btn = document.getElementById('btn-present');
    if (btn) btn.classList.toggle('border-amber-500', active);

    if (active) {
        applyEditorTextureClasses();
        if (!PRESENT_TEXTURES.includes(present.textureMode)) present.textureMode = loadPresentTextureMode();
        document.body.classList.remove('print-finish-glossy', 'print-finish-newsprint', 'print-finish-off');
        document.body.classList.add('print-finish-' + present.textureMode);

        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        const drawer = document.getElementById('settings-drawer');
        if (drawer) drawer.classList.add('translate-x-full');
        document.addEventListener('mousemove', onPresentMouseMove);
        if (zineActive()) {
            zineSheetView.imposed = false;
            zineOpenSheetView();
            showPresentCaption('Fanzine: la hoja A4 con sus 8 páginas A7', 'Espacio: cambiar diseño · S: favorito · T: textura · O: montaje / lectura · V: una página · Esc: salir');
        } else if (typeof magazineActive === 'function' && magazineActive()) {
            showPresentCaption('Revista · ' + magazineSpreadLabel(), '← →: cambiar pliego · Espacio: cambiar diseño · T: textura · Esc: salir');
        } else if (typeof socialActive === 'function' && socialActive()) {
            if (typeof socialCloseStripView === 'function') socialCloseStripView();
            const s = state.social;
            showPresentCaption(`${SOCIAL_KINDS[s.kind].label} · Placa ${s.cur + 1}/${s.count}`, '← →: cambiar placa · Espacio: cambiar diseño · S: favorito · T: textura · Esc: salir');
        } else {
            showPresentCaption('Modo presentación', 'Espacio: cambiar · S: guardar favorito · T: textura de revista · ← →: favoritos · Esc: salir');
        }
    } else {
        document.body.classList.remove('print-finish-glossy', 'print-finish-newsprint', 'print-finish-off');
        applyEditorTextureClasses();
        syncTextureUI();
        document.removeEventListener('mousemove', onPresentMouseMove);
        zineCloseSheetView();
        clearTimeout(present.hideTimer);
        const box = document.getElementById('present-caption');
        if (box) box.classList.remove('is-visible');
        present.lastLabel = present.lastText = '';
    }
    layoutStage();
    // El tamaño disponible cambia al ocultar la interfaz: se vuelve a medir tras el reflujo.
    requestAnimationFrame(layoutStage);
}

async function enterPresentation() {
    if (present.active) return;
    setPresentationUI(true);
    try {
        await document.documentElement.requestFullscreen();
    } catch (err) {
        // Sin pantalla completa (iframe o permiso denegado): el modo funciona igualmente sin interfaz.
        console.warn('No se pudo activar la pantalla completa:', err);
    }
}

async function exitPresentation() {
    if (!present.active) return;
    setPresentationUI(false);
    if (document.fullscreenElement) {
        try { await document.exitFullscreen(); } catch (err) { /* ya salió */ }
    }
}

function togglePresentation() {
    return present.active ? exitPresentation() : enterPresentation();
}

// Salir con Esc desde la pantalla completa del navegador también cierra el modo.
document.addEventListener('fullscreenchange', () => {
    if (present.active && !document.fullscreenElement) setPresentationUI(false);
});
