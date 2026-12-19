// Acciones del usuario: tinta, imagen, retícula, temáticas, aleatorizado, arrastre y carga de fotos.

const IMAGE_MAX_DIM = 1600;
const IMAGE_MAX_FILE_BYTES = 40 * 1024 * 1024;
const CLS_MATRIX_ON = "p-2.5 rounded-lg border border-amber-500 bg-amber-500/10 text-amber-400 font-mono text-center";
const CLS_MATRIX_OFF = "p-2.5 rounded-lg border border-bordercol bg-zinc-900 text-zinc-300 font-mono text-center";
const CLS_FILTER_ON = "py-1.5 px-2 rounded-lg border border-amber-500 bg-amber-500/10 text-amber-400 font-medium text-center text-[10.5px]";
const CLS_FILTER_OFF = "py-1.5 px-2 rounded-lg border border-bordercol bg-zinc-900 text-zinc-300 font-medium text-center text-[10.5px]";

// ---- Tinta e imagen -----------------------------------------------------------------------------
function hexToRgb(hex) {
    return hexToRgbArray(hex).join(', ');
}

function setAccentColor(hex, name) {
    const safe = normalizeHex(hex);
    if (!safe) return;
    state.accentColor = safe;
    state.accentName = name || 'Personalizado';
    applyAccentColor(state.accentColor, state.accentName, true);
    showToast(`Tinta: ${state.accentName}`);
}

function applyAccentColor(hex, name, save = true) {
    const rgb = hexToRgbArray(hex);
    const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    document.documentElement.style.setProperty('--ed-accent', hex);
    document.documentElement.style.setProperty('--ed-accent-rgb', rgb.join(', '));
    document.documentElement.style.setProperty('--ed-accent-contrast', luma > 150 ? '#09090b' : '#fafafa');
    const lbl = document.getElementById('ink-name-label');
    if (lbl) lbl.innerText = name || hex;
    const picker = document.getElementById('custom-accent-picker');
    if (picker) picker.value = hex;
    if (save) saveStateToLocalStorage();
}

function setImageFilter(mode) {
    state.imageFilter = mode;
    applyImageFilter(mode, true);
    renderA4Page();
    showToast(`Tratamiento: ${mode === 'bw' ? 'B&W Puro' : (mode === 'duotone' ? 'Duotono 2T' : 'Original')}`);
}

function applyImageFilter(mode, save = true) {
    ['normal', 'bw', 'duotone'].forEach(m => {
        const btn = document.getElementById(`btn-filter-${m}`);
        if (btn) btn.className = m === mode ? CLS_FILTER_ON : CLS_FILTER_OFF;
    });
    if (save) saveStateToLocalStorage();
}

// ---- Retícula -----------------------------------------------------------------------------------
function syncPresetBadge() {
    const chosen = pageTemplate('right');
    const pBadge = document.getElementById('preset-badge');
    if (!pBadge || !chosen) return;
    if (isBrockmann() && !zineActive()) {
        // Müller-Brockmann: la composición se puntúa; si ya no es la de la plantilla (generada o editada a mano), se dice.
        const data = pageData('right');
        const expected = computeTemplateSlots(chosen.slots, { cols: state.cols, rows: state.rows, mirror: data.mirrorHorizontal, native: !!chosen.native });
        const same = stableStringify(expected) === stableStringify(data.currentSlots);
        pBadge.innerText = `${same ? chosen.name : 'Composición propia'} · ${evaluateBrockmannPage('right').score}/100`;
        return;
    }
    if (state.viewMode === 'spread' && !zineActive()) {
        const leftTpl = pageTemplate('left');
        if (leftTpl && leftTpl.name !== chosen.name) {
            pBadge.innerText = `${leftTpl.name} / ${chosen.name}`;
            return;
        }
    }
    pBadge.innerText = chosen.name;
}

/** Refleja la familia de retícula en la interfaz sin tocar la composición. */
function updateGridFamilyUI() {
    const family = currentFamily();
    const badge = document.getElementById('grid-family-badge');
    if (badge) badge.innerText = family.tag;
    const sel = document.getElementById('select-grid-family');
    if (sel) sel.value = family.id;
    const desc = document.getElementById('grid-family-desc');
    if (desc) desc.innerText = family.desc;
    const modControls = document.getElementById('modular-controls-block');
    if (modControls) modControls.classList.toggle('hidden', family.id !== 'modular');
    const brockControls = document.getElementById('brockmann-controls-block');
    if (brockControls) brockControls.classList.toggle('hidden', family.id !== 'brockmann');
    // En Brockmann el canal es una línea (lo fija la línea base): el deslizador no se usa
    const gapRange = document.getElementById('rng-gap');
    if (gapRange) { gapRange.disabled = family.id === 'brockmann'; gapRange.classList.toggle('opacity-40', family.id === 'brockmann'); }
    syncPresetBadge();
    syncBrockmannInfo();
    renderTemplatePicker();
}

function templatePreviewSvg(tpl) {
    const cols = 12, rows = 12;
    const gridCols = tpl.native ? state.cols : 4;
    const gridRows = tpl.native ? state.rows : 6;
    const rects = Object.keys(tpl.slots || {}).map(k => {
        const s = tpl.slots[k];
        if (!s) return '';
        const x = ((s.c - 1) / gridCols) * cols;
        const y = ((s.r - 1) / gridRows) * rows;
        const w = Math.max(1, (s.cs / gridCols) * cols - 0.5);
        const h = Math.max(1, (s.rs / gridRows) * rows - 0.5);
        const isImg = k === 'heroImg' || k === 'secondaryImg';
        const isHead = k === 'headline';
        const fill = isHead ? 'currentColor' : (isImg ? 'var(--ed-accent)' : 'rgba(255,255,255,0.28)');
        const opacity = isHead ? '0.9' : (isImg ? '0.65' : '0.8');
        return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="0.4" fill="${fill}" fill-opacity="${opacity}"/>`;
    }).join('');
    return `<svg viewBox="0 0 ${cols} ${rows}" class="w-6 h-8 shrink-0 rounded-sm bg-zinc-950/90 border border-white/10 p-0.5">${rects}</svg>`;
}

function setTemplateScope(scope) {
    ui.templateScope = ['both', 'left', 'right'].includes(scope) ? scope : 'both';
    renderTemplatePicker();
}

function renderTemplatePicker() {
    const box = document.getElementById('template-picker');
    if (!box) return;
    const list = currentFamilyTemplates(ui.templateScope === 'left' ? 'left' : 'right');
    const isSpread = state.viewMode === 'spread' && !zineActive();
    const scopeBar = document.getElementById('template-scope-bar');
    if (scopeBar) {
        scopeBar.classList.toggle('hidden', !isSpread);
        ['both', 'left', 'right'].forEach(s => {
            const btn = document.getElementById(`btn-tpl-scope-${s}`);
            if (btn) {
                const active = ui.templateScope === s;
                btn.className = active
                    ? 'px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-semibold transition-colors'
                    : 'px-1.5 py-0.5 rounded text-zinc-400 hover:text-zinc-200 transition-colors';
            }
        });
    }
    const rIdx = pageData('right').currentTemplateIndex % list.length;
    const lIdx = isSpread ? (pageData('left').currentTemplateIndex % list.length) : rIdx;
    box.innerHTML = list.map((tpl, i) => {
        let on = i === rIdx;
        let badge = '';
        if (isSpread) {
            if (ui.templateScope === 'left') {
                on = i === lIdx;
                if (on && lIdx !== rIdx) badge = 'Izq';
            } else if (ui.templateScope === 'right') {
                on = i === rIdx;
                if (on && lIdx !== rIdx) badge = 'Der';
            } else {
                const onL = i === lIdx, onR = i === rIdx;
                on = onL || onR;
                if (lIdx !== rIdx && on) badge = onL ? 'Izq' : 'Der';
            }
        }
        const badgeHtml = badge ? `<span class="text-[8px] font-mono uppercase px-1 rounded bg-amber-500/20 text-amber-300 leading-tight">${badge}</span>` : '';
        return `<button type="button" onclick="selectTemplate(${i})" title="${escapeHtml(tpl.name)}" class="relative flex flex-col items-center gap-1 p-1.5 rounded-lg border text-center transition-colors ${on ? 'border-amber-500 bg-amber-500/10 text-amber-300' : 'border-bordercol bg-zinc-900 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200'}">${templatePreviewSvg(tpl)}<span class="text-[9px] leading-tight truncate w-full">${escapeHtml(tpl.name)}</span>${badgeHtml}</button>`;
    }).join('');
}

function selectTemplate(index) {
    const list = currentFamilyTemplates(ui.templateScope === 'left' ? 'left' : 'right');
    if (!list[index]) return;
    const firstRects = captureModuleRects();
    const isSpread = state.viewMode === 'spread' && !zineActive();
    const targets = isSpread
        ? (ui.templateScope === 'left' ? ['left'] : ui.templateScope === 'right' ? ['right'] : ['left', 'right'])
        : ['right'];
    if (targets.length === 2 && !(typeof infographicActive === 'function' && infographicActive())) {
        pageData('left').mirrorHorizontal = !pageData('right').mirrorHorizontal;
    }
    let adapted = false;
    targets.forEach(page => {
        const pageList = currentFamilyTemplates(page);
        const tpl = pageList[index] || list[index];
        if (!tpl) return;
        pageData(page).currentTemplateIndex = index % pageList.length;
        if (applyTemplateSlots(tpl.slots, state.cols, state.rows, page)) adapted = true;
    });
    applyGridMetricsToDom();
    syncPresetBadge();
    renderTemplatePicker();
    renderA4Page(firstRects);
    renderInspectorList();
    saveStateToLocalStorage();
    const baseLabel = targets.length === 2
        ? `Plantilla (ambas páginas): ${list[index].name}`
        : targets[0] === 'left'
            ? `Plantilla (pág. izquierda): ${list[index].name}`
            : (isSpread ? `Plantilla (pág. derecha): ${list[index].name}` : `Plantilla: ${list[index].name}`);
    showToast(adapted ? `${baseLabel} (adaptada a la foto puente)` : baseLabel);
}

/** Texto de la retícula derivada de la tipografía: líneas por campo, canal y medida de línea. */
function syncBrockmannInfo() {
    const box = document.getElementById('brockmann-info');
    if (!box) return;
    const scoreBox = document.getElementById('brockmann-score');
    if (!isBrockmann()) { box.textContent = ''; if (scoreBox) scoreBox.innerHTML = ''; return; }
    if (scoreBox) scoreBox.innerHTML = brockmannScoreHtml();
    syncPresetBadge();
    const g = brockmannGrid();
    // Medida real del cuerpo ya maquetado (cuerpo elegido por el ajuste y ancho de su columna de texto); si aún no está, la nominal.
    const bodyEl = document.querySelector('#a4-sheet [data-fit-role="body-copy"]');
    let body = Math.max(7, snapToScale(getBodyFontBase()));
    let real = null;
    if (bodyEl && bodyEl.clientWidth > 0) {
        const cs = getComputedStyle(bodyEl);
        body = parseFloat(cs.fontSize) || body;
        const n = parseInt(cs.columnCount, 10) || 1;
        const colWidth = (bodyEl.clientWidth - (n - 1) * (parseFloat(cs.columnGap) || 0)) / n;
        real = lineMeasureChars(colWidth, body);
    }
    const columnChars = lineMeasureChars(g.colW, body);
    const twoColumns = lineMeasureChars(g.colW * 2 + g.gap, body);
    box.innerHTML = [
        `<b>Campo:</b> ${g.linesPerField} líneas (${Math.round(g.fieldH)} pt) · <b>canal:</b> 1 línea (${g.gap} pt)`,
        `<b>Campos:</b> ${state.cols} × ${state.rows} = ${state.cols * state.rows} · márgenes ${Math.round(g.top)} / ${Math.round(g.right)} / ${Math.round(g.bottom)} / ${Math.round(g.left)} pt`,
        `<b>Cuerpo:</b> ${body} pt (de la serie) · una columna de campo ~${columnChars} caracteres, dos ~${twoColumns} (cómodo: 45–75)`,
        real !== null ? `<b>Medida real del texto principal:</b> ~${real} caracteres por línea` : ''
    ].filter(Boolean).map(l => `<div>${l}</div>`).join('');
}

// ---- Matrices admitidas por familia ---------------------------------------------------------------------------
// Las familias clásicas usan 4×6 y 6×8 (plantillas escaladas); Müller-Brockmann, sus matrices de 20, 24 y 32 campos.
const STANDARD_MATRICES = [[4, 6], [6, 8]];

function matrixAllowed(familyId, cols, rows) {
    const fixed4x6 = zineActive() || (typeof socialActive === 'function' && socialActive());
    const list = familyId === 'brockmann' && !fixed4x6 ? BROCKMANN_MATRICES : (familyId === 'brockmann' ? [[4, 6]] : STANDARD_MATRICES);
    return list.some(([c, r]) => c === cols && r === rows);
}

/** Si la matriz actual no vale para la familia, pasa a 4×6. Devuelve la matriz anterior si cambió, o null. */
function ensureMatrixFor(familyId) {
    if (matrixAllowed(familyId, state.cols, state.rows)) return null;
    const prev = { cols: state.cols, rows: state.rows };
    state.cols = 4;
    state.rows = 6;
    return prev;
}

function setGridFamily(familyId) {
    const family = GRID_FAMILIES[familyId] || GRID_FAMILIES.modular;
    state.gridFamily = family.id;
    const prevMatrix = ensureMatrixFor(family.id);
    if (family.id === 'brockmann') {
        // La retícula nace de la tipografía: la línea base se ajusta al cuerpo de texto (~1,35 veces su tamaño).
        state.baselineStep = clampStep(recommendedBaselineStep(getBodyFontBase()));
        deriveLeadingFromStep();
        syncRhythmUI();
    }
    state.currentTemplateIndex = 0;
    state.left.currentTemplateIndex = currentFamilyTemplates().length > 1 ? 1 : 0;
    state.left.mirrorHorizontal = !state.mirrorHorizontal;
    if (zineActive()) zineResetTemplates();
    else if (typeof magazineActive === 'function' && magazineActive()) magazineResetTemplates();
    else if (typeof socialActive === 'function' && socialActive()) socialResetTemplates();
    syncMatrixButtons();
    updateGridFamilyUI();
    relayoutAllPages(prevMatrix ? prevMatrix.cols : state.cols, prevMatrix ? prevMatrix.rows : state.rows);
    applyGridMetricsToDom(); // márgenes, canal y columnas dependen de la familia
    renderA4Page();
    renderInspectorList();
    saveStateToLocalStorage();
    showToast(`Retícula: ${family.name}`);
}

function syncMatrixButtons() {
    const mat4x6 = document.getElementById('mat-4x6');
    const mat6x8 = document.getElementById('mat-6x8');
    if (mat4x6) mat4x6.className = state.cols === 4 ? CLS_MATRIX_ON : CLS_MATRIX_OFF;
    if (mat6x8) mat6x8.className = state.cols === 6 ? CLS_MATRIX_ON : CLS_MATRIX_OFF;
    BROCKMANN_MATRICES.forEach(([c, r]) => {
        const btn = document.getElementById(`mat-b-${c}x${r}`);
        if (btn) btn.className = state.cols === c && state.rows === r ? CLS_MATRIX_ON : CLS_MATRIX_OFF;
    });
}

function setGridMatrix(cols, rows) {
    if (!matrixAllowed(state.gridFamily, cols, rows)) { showToast('Esa matriz no está disponible para esta retícula'); return; }
    const firstRects = captureModuleRects();
    const prevCols = state.cols;
    const prevRows = state.rows;
    state.cols = cols;
    state.rows = rows;
    syncMatrixButtons();
    relayoutAllPages(prevCols, prevRows);
    applyGridMetrics(firstRects);
    renderTemplatePicker();
}

/** Coloca una plantilla en la matriz activa para una página (los módulos bloqueados conservan su sitio). */
function applyTemplateSlots(baseSlots, prevCols = state.cols, prevRows = state.rows, page = 'right') {
    const data = pageData(page);
    const template = pageTemplate(page);
    const isLocked = (key) => !!(data.modules[key] && data.modules[key].locked);
    const computed = computeTemplateSlots(baseSlots, {
        cols: state.cols,
        rows: state.rows,
        mirror: data.mirrorHorizontal,
        native: !!(template && template.native),
        isLocked,
        prevSlots: data.currentSlots,
        prevCols,
        prevRows
    });
    if (typeof socialActive === 'function' && socialActive() && typeof socialIsContinuous === 'function' && socialIsContinuous()) {
        const slideIdx = isSocialPageKey(page) ? socialIndexOfKey(page) : state.social.cur;
        const zones = typeof socialCurrentBridgeZones === 'function'
            ? socialCurrentBridgeZones(slideIdx)
            : socialBridgeGridSlots(slideIdx, state.social.count, state.social.kind, true, state.social.bridgeOverrides);
        if (zones.length) {
            const res = adaptSlotsToAvoidZones(computed, zones, state.cols, state.rows, isLocked);
            data.currentSlots = res.slots;
            return res.adapted;
        }
    }
    data.currentSlots = computed;
    return false;
}

/** Recoloca ambas páginas con la plantilla que tienen asignada. */
function relayoutAllPages(prevCols = state.cols, prevRows = state.rows) {
    const keys = zineActive()
        ? zinePageKeys()
        : (typeof magazineActive === 'function' && magazineActive()
            ? magazinePageKeys()
            : (typeof socialActive === 'function' && socialActive()
                ? socialPageKeys()
                : (typeof infographicActive === 'function' && infographicActive() ? infographicPageKeys() : PAGES)));
    keys.forEach(page => applyTemplateSlots(pageTemplate(page).slots, prevCols, prevRows, page));
}

function slotsConflict(a, b) {
    return a.c < b.c + b.cs && a.c + a.cs > b.c && a.r < b.r + b.rs && a.r + a.rs > b.r;
}

function findFreeSlot(occupiedSlots, preferred, cols, rows) {
    const used = Object.values(occupiedSlots).filter(Boolean);
    if (preferred && preferred.c >= 1 && preferred.r >= 1 && preferred.c + preferred.cs - 1 <= cols && preferred.r + preferred.rs - 1 <= rows) {
        if (!used.some(s => slotsConflict(s, preferred))) return preferred;
    }
    const candidates = [[2, 2], [2, 1], [1, 2], [1, 1]];
    for (const [cs, rs] of candidates) {
        if (cs > cols || rs > rows) continue;
        for (let r = 1; r <= rows - rs + 1; r++) {
            for (let c = 1; c <= cols - cs + 1; c++) {
                const probe = { c, cs, r, rs };
                if (!used.some(s => slotsConflict(s, probe))) return probe;
            }
        }
    }
    return null;
}

function toggleModuleVisibility(key, page = 'right') {
    const data = pageData(page);
    const mod = data.modules[key];
    if (!mod) return;
    if (mod.locked) { showToast(`Desbloquea ${mod.label} antes de ocultarlo o mostrarlo`); return; }
    const firstRects = captureModuleRects();
    if (data.currentSlots[key]) {
        if (Object.keys(data.currentSlots).length <= 1) { showToast('Debe quedar al menos un módulo visible en la página'); return; }
        delete data.currentSlots[key];
    } else {
        const tpl = pageTemplate(page);
        const raw = tpl && tpl.slots && tpl.slots[key];
        const preferred = raw ? computeTemplateSlots({ [key]: raw }, { cols: state.cols, rows: state.rows, mirror: data.mirrorHorizontal, native: !!(tpl && tpl.native) })[key] : null;
        const occupied = Object.assign({}, data.currentSlots);
        if (typeof socialActive === 'function' && socialActive() && typeof socialIsContinuous === 'function' && socialIsContinuous()) {
            const slideIdx = isSocialPageKey(page) ? socialIndexOfKey(page) : state.social.cur;
            const zones = typeof socialCurrentBridgeZones === 'function'
                ? socialCurrentBridgeZones(slideIdx)
                : socialBridgeGridSlots(slideIdx, state.social.count, state.social.kind, true, state.social.bridgeOverrides);
            zones.forEach((z, idx) => {
                occupied['__bridge_' + idx] = z;
            });
        }
        const placed = findFreeSlot(occupied, preferred, state.cols, state.rows);
        if (!placed) { showToast('No hay celdas libres en la retícula para mostrar este módulo'); return; }
        data.currentSlots[key] = placed;
    }
    saveStateToLocalStorage();
    renderA4Page(firstRects);
    renderInspectorList();
}

/** Padding, canal, columnas y fondo de cada página a partir del estado (sin render). */
function applyGridMetricsToDom() {
    const gap = getGridGap();
    const brutalist = state.gridFamily === 'brutalist';
    PAGES.forEach(page => {
        const inset = getContentInsets(page);
        [pageEl(page, 'grid'), pageEl(page, 'guides')].forEach(el => {
            if (!el) return;
            el.style.padding = '' + inset.top + 'px ' + inset.right + 'px ' + inset.bottom + 'px ' + inset.left + 'px';
            el.style.gap = gap + 'px';
            el.style.gridTemplateColumns = getColumnTemplate(page);
            el.style.gridTemplateRows = 'repeat(' + state.rows + ', minmax(0, 1fr))';
        });
        const grid = pageEl(page, 'grid');
        if (grid) {
            grid.setAttribute('data-grid-family', state.gridFamily);
            grid.style.background = brutalist ? paperColors().ink : '';
        }
    });
    document.documentElement.style.setProperty('--ed-margin', getContentInsets('right').top + 'px');
    document.documentElement.style.setProperty('--ed-gap', gap + 'px');
    document.getElementById('lbl-gap').innerText = isBrockmann() ? gap + ' px (1 línea)' : state.gap + ' px';
    syncBrockmannInfo();
    document.getElementById('lbl-margin').innerText = state.margin + ' px';
}

/** Handler de los sliders de canal y margen (y de cambios de matriz). */
function applyGridMetrics(firstRects = null) {
    state.gap = parseInt(document.getElementById('rng-gap').value, 10);
    state.margin = parseInt(document.getElementById('rng-margin').value, 10);
    applyGridMetricsToDom();
    applyBaselineGrid(state.showBaselineGrid, false);
    saveStateToLocalStorage();
    renderA4Page(firstRects);
}

function applyGuidesVisibility() {
    PAGES.forEach(page => {
        const guides = pageEl(page, 'guides');
        if (!guides) return;
        guides.classList.toggle('opacity-0', !state.showGridGuides);
        guides.classList.toggle('opacity-100', state.showGridGuides);
    });
    const btn = document.getElementById('btn-grid-toggle');
    if (btn) btn.classList.toggle('border-cyan-500', state.showGridGuides);
}

function toggleGridOverlay() {
    state.showGridGuides = !state.showGridGuides;
    applyGuidesVisibility();
    saveStateToLocalStorage();
}

// ---- Temáticas y textos -------------------------------------------------------------------------
/** Aplica a los módulos no bloqueados los textos de una temática; la página izquierda recibe otros distintos. */
function applyThemeTexts(theme, opts = {}) {
    if (zineActive()) { zineApplyThemeTexts(theme, opts); return; }
    if (typeof magazineActive === 'function' && magazineActive()) { magazineApplyThemeTexts(theme, opts); return; }
    if (typeof socialActive === 'function' && socialActive()) { socialApplyThemeTexts(theme, opts); return; }
    if (typeof infographicActive === 'function' && infographicActive()) { infographicApplyThemeTexts(theme, opts); return; }
    const rightPatch = buildThemeTexts(theme, Math.random, opts);
    const leftPatch = buildThemeTexts(theme, Math.random, Object.assign({}, opts, { avoid: rightPatch }));
    [['right', rightPatch], ['left', leftPatch]].forEach(([page, patch]) => {
        const modules = pageData(page).modules;
        Object.keys(patch).forEach(key => {
            if (modules[key] && !modules[key].locked) Object.assign(modules[key], patch[key]);
        });
    });
}

function switchEditorialTheme(themeKey, applyTexts = true) {
    const theme = EDITORIAL_THEMES[themeKey];
    if (!theme) return;
    state.currentTheme = themeKey;

    const badge = document.getElementById('theme-badge');
    if (badge) badge.innerText = theme.badge;
    const sel = document.getElementById('select-editorial-theme');
    if (sel) sel.value = themeKey;

    if (theme.accent) {
        state.accentColor = theme.accent;
        state.accentName = theme.accentName || 'Personalizado';
        applyAccentColor(state.accentColor, state.accentName, false);
    }
    if (applyTexts) applyThemeTexts(theme);

    saveStateToLocalStorage();
    renderA4Page();
    showToast(`Temática: ${theme.name}`);
    // Las fotos acompañan al texto: se eligen del banco de la temática según lo que ahora dice la hoja.
    if (applyTexts) applyBankImages({ theme: themeKey });
}

function applyThematicTextsToCurrentLayout() {
    switchEditorialTheme(state.currentTheme, true);
}

function shuffleLoremText() {
    const theme = EDITORIAL_THEMES[state.currentTheme] || EDITORIAL_BANKS;
    applyThemeTexts(theme, { shuffleBody: true });
    saveStateToLocalStorage();
    renderA4Page();
    showToast("Textos editoriales renovados");
    applyBankImages({ theme: state.currentTheme });
}

// ---- Aleatorizado -------------------------------------------------------------------------------
function pickDifferentIndex(length, current) {
    let next = Math.floor(Math.random() * length);
    if (length > 1 && next === current) next = (next + 1) % length;
    return next;
}

function randomizeEditorialLayout() {
    const firstRects = captureModuleRects();
    const templates = currentFamilyTemplates();

    if (zineActive()) {
        zineRandomizeLayouts();
    } else if (typeof magazineActive === 'function' && magazineActive()) {
        magazineRandomizeLayouts();
    } else if (typeof socialActive === 'function' && socialActive()) {
        socialRandomizeLayouts();
    } else if (typeof infographicActive === 'function' && infographicActive()) {
        infographicRandomizeLayouts();
    } else {
        state.currentTemplateIndex = pickDifferentIndex(templates.length, state.currentTemplateIndex);
        state.mirrorHorizontal = Math.random() > 0.5;
        // La izquierda toma otra plantilla y la composición contraria, como en un pliego real.
        state.left.currentTemplateIndex = pickDifferentIndex(templates.length, state.currentTemplateIndex);
        if (templates.length > 1 && state.left.currentTemplateIndex === state.currentTemplateIndex) {
            state.left.currentTemplateIndex = (state.currentTemplateIndex + 1) % templates.length;
        }
        state.left.mirrorHorizontal = !state.mirrorHorizontal;
    }

    syncPresetBadge();
    relayoutAllPages();
    applyGridMetricsToDom();
    // Müller-Brockmann: en vez de una plantilla al azar, se genera la mejor de muchas composiciones puntuadas
    const isSingleOrSpread = !zineActive() && !(typeof magazineActive === 'function' && magazineActive()) && !(typeof socialActive === 'function' && socialActive()) && !(typeof infographicActive === 'function' && infographicActive());
    const generated = isBrockmann() && isSingleOrSpread ? applyGeneratedLayouts() : null;
    if (isBrockmann() && isSingleOrSpread && !generated) showToast('No hay manera de componer respetando los módulos bloqueados: se usa la plantilla');
    renderA4Page(firstRects);
    renderInspectorList();
    syncPresetBadge();
    if (typeof socialActive === 'function' && socialActive() && typeof syncSocialUI === 'function') syncSocialUI();
    renderTemplatePicker();
    saveStateToLocalStorage();
    if (generated) { showToast('Composición generada: ' + generated.map(r => `${r.score}/100`).join(' + ')); return; }
    if (zineActive()) { showToast('Layout aleatorio en las 9 hojas del fanzine'); return; }
    if (typeof magazineActive === 'function' && magazineActive()) { showToast('Layout aleatorio en las ' + state.magazine.count + ' páginas de la revista'); return; }
    if (typeof socialActive === 'function' && socialActive()) { showToast('Layout aleatorio en ' + (state.social.count > 1 ? 'las ' + state.social.count + ' placas sociales' : 'la placa social')); return; }
    if (typeof infographicActive === 'function' && infographicActive()) { showToast('Layout aleatorio de infografía'); return; }
    const names = state.viewMode === 'spread' ? pageTemplate('right').name + ' + ' + pageTemplate('left').name : pageTemplate('right').name;
    showToast('Layout aleatorio: ' + names);
}

// ---- Carga de fotos -----------------------------------------------------------------------------
function triggerImageUpload(targetKey, page = 'right') {
    ui.activeUploadPage = page;
    ui.activeUploadTarget = pageData(page).modules[targetKey] ? targetKey : 'heroImg';
    document.getElementById('global-image-input').click();
}

function triggerImageUploadForSelected() {
    const sel = typeof selectedTarget === 'function' ? selectedTarget() : null;
    if (sel && (sel.key === 'heroImg' || sel.key === 'secondaryImg')) {
        triggerImageUpload(sel.key, sel.page);
        return;
    }
    triggerImageUploadForPrimary();
}

function triggerImageUploadForPrimary() {
    if (typeof socialActive === 'function' && socialActive() && typeof socialIsContinuous === 'function' && socialIsContinuous() && !state.currentSlots.heroImg && typeof socialBridgesOnSlide === 'function') {
        const bridges = socialBridgesOnSlide(state.social.cur, { includeHidden: false });
        if (bridges.length) {
            triggerImageUpload(bridges[0].photoSlot, 'soc-' + bridges[0].photoSlide);
            return;
        }
    }
    triggerImageUpload('heroImg');
}

async function processImageUpload(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > IMAGE_MAX_FILE_BYTES) {
        showToast('La imagen supera 40 MB');
        return;
    }
    const target = pageData(ui.activeUploadPage || 'right').modules[ui.activeUploadTarget];
    if (!target) return;

    try {
        showToast('Optimizando imagen…');
        const url = await downscaleImageFile(file, IMAGE_MAX_DIM, 0.85);
        target.url = url;
        delete target.bankId; // ya es una foto del usuario
        delete target.credit;
        delete target.crop;
        saveStateToLocalStorage();
        renderA4Page();
        if (typeof renderInspectorList === 'function') renderInspectorList();
        if (typeof syncTypoControls === 'function') syncTypoControls();
        if (typeof renderImageCredits === 'function') renderImageCredits();
        if (typeof maybeAutoChameleon === 'function') maybeAutoChameleon(url);
        showToast(`Imagen actualizada (${Math.round(url.length * 0.75 / 1024)} KB)`);
    } catch (err) {
        console.error('Error al procesar la imagen:', err);
        showToast('No se pudo leer la imagen');
    }
}
