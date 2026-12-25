// Tipografía: ritmo vertical (línea base ⇄ interlineado), ajuste automático de texto y asentamiento a la rejilla.
//
// Modelo único de ritmo vertical: `state.baselineStep` (px de diseño) es la fuente de verdad.
// El interlineado (`state.leading`) siempre se deriva como baselineStep / tamaño de cuerpo base.
// Tanto los botones de paso como el slider de interlineado terminan en `setRhythmStep`.

const STEP_MIN = 10;
const STEP_MAX = 28;
const STEP_CHOICES = [14, 16, 18, 20];
const MIN_SNAPPED_LEADING = 1.15;

const CLS_STEP_ON = "py-1 rounded bg-amber-500/20 text-[10px] font-mono text-amber-400 font-bold border border-amber-500/40";
const CLS_STEP_OFF = "py-1 rounded bg-zinc-800 text-[10px] font-mono text-zinc-300 hover:text-white";
const CLS_ALIGN_ON = "py-1.5 px-2 rounded-lg border border-amber-500 bg-amber-500/10 text-amber-400 font-medium flex items-center justify-center gap-1 text-[10.5px]";
const CLS_ALIGN_OFF = "py-1.5 px-2 rounded-lg border border-bordercol bg-zinc-900 text-zinc-300 hover:text-white font-medium flex items-center justify-center gap-1 text-[10.5px]";

const ALIGN_LABELS = {
    left: 'bandera izquierda',
    center: 'centrado',
    right: 'bandera derecha',
    justify: 'justificado',
    'justify-center': 'justificado centro',
    'justify-right': 'justificado derecha',
    'justify-all': 'justificado total'
};

const ALIGN_HINTS = {
    left: 'Margen derecho libre y espaciado uniforme entre palabras (0 ríos).',
    center: 'Líneas centradas simétricamente; ideal para epígrafes, citas o portadas.',
    right: 'Alineado al margen derecho (bandera izquierda); útil en columnas marginales.',
    justify: 'Justificado editorial clásico con la última línea apoyada a la izquierda (Auto-Guardia).',
    'justify-center': 'Bloque justificado con la línea final centrada (composición de libro y revista).',
    'justify-right': 'Bloque justificado con la línea final alineada a la derecha.',
    'justify-all': 'Fuerza la justificación incluso en la última línea (conviene vigilar el ancho).'
};

// ---- Ritmo vertical -----------------------------------------------------------------------------
function getScaleFactor() {
    return Math.max(0.72, Math.min(1.85, getSheetDesignSize().h / 680));
}

function getBodyFontBase() {
    if (typeof socialActive === 'function' && socialActive()) return 12.5;
    if (typeof infographicActive === 'function' && infographicActive() && INFOGRAPHIC_FORMATS[state.infographic.format].isIg) return 11.5;
    return Math.max(7.5, Math.min(13, 10.5 * getScaleFactor()));
}

function clampStep(n) {
    return Math.max(STEP_MIN, Math.min(STEP_MAX, Math.round(n)));
}

function deriveLeadingFromStep() {
    state.leading = parseFloat((state.baselineStep / getBodyFontBase()).toFixed(2));
}

/** Refleja el ritmo vertical actual en slider, etiquetas, botones y variables CSS. No renderiza. */
function syncRhythmUI() {
    const step = state.baselineStep;

    const rng = document.getElementById('rng-leading');
    if (rng) {
        const lo = parseFloat(rng.min), hi = parseFloat(rng.max);
        rng.value = Math.max(lo, Math.min(hi, state.leading));
    }
    const lblLeading = document.getElementById('lbl-leading');
    if (lblLeading) lblLeading.innerText = `${step}px (${state.leading.toFixed(2)}×)`;
    const lblStep = document.getElementById('lbl-baseline-step');
    if (lblStep) lblStep.innerText = `${step}px (${(step / 2).toFixed(1)}px sub)`;

    STEP_CHOICES.forEach(s => {
        const btn = document.getElementById(`btn-step-${s}`);
        if (btn) btn.className = s === step ? CLS_STEP_ON : CLS_STEP_OFF;
    });

    const root = document.documentElement.style;
    root.setProperty('--ed-leading', state.leading);
    root.setProperty('--ed-baseline-grid', `${step}px`);
    root.setProperty('--ed-baseline-subgrid', `${step / 2}px`);
    root.setProperty('--ed-margin', `${getContentInsets().top}px`);
}

function commitRhythm(save) {
    syncRhythmUI();
    if (isBrockmann()) applyGridMetricsToDom(); // los campos se derivan de la línea base: al cambiarla, cambian los márgenes
    applyBaselineGrid(state.showBaselineGrid, false);
    fitAllTextModules();
    updateQualityInspector();
    if (save) saveStateToLocalStorage();
}

function setBaselineStep(step, save = true) {
    state.baselineStep = clampStep(step);
    deriveLeadingFromStep();
    commitRhythm(save);
    if (save) showToast(`Línea base e interlineado sincronizados: ${state.baselineStep}px (${state.leading.toFixed(2)}×)`);
}

function onLeadingInput(value) {
    const leading = parseFloat(value);
    if (!Number.isFinite(leading)) return;
    state.baselineStep = clampStep(getBodyFontBase() * leading);
    deriveLeadingFromStep();
    commitRhythm(true);
}

// ---- Rejilla de línea base ----------------------------------------------------------------------
function toggleBaselineSubgrid() {
    state.showBaselineSubgrid = !state.showBaselineSubgrid;
    syncSubgridButton();
    applyBaselineGrid(state.showBaselineGrid, true);
    fitAllTextModules();
    showToast(state.showBaselineSubgrid ? "Submalla activa (1/2 paso)" : "Submalla oculta (solo paso principal)");
}

function syncSubgridButton() {
    const btn = document.getElementById('drawer-btn-subgrid');
    if (!btn) return;
    btn.className = state.showBaselineSubgrid
        ? "py-2 px-2.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400 hover:text-white flex items-center justify-center gap-1.5 text-xs transition-colors"
        : "py-2 px-2.5 rounded-lg border border-bordercol bg-zinc-900 text-zinc-500 hover:text-zinc-300 flex items-center justify-center gap-1.5 text-xs transition-colors";
}

function applySnapToDom() {
    const sheet = document.getElementById('a4-sheet');
    const leftPage = document.getElementById('spread-left-page');
    if (sheet) sheet.classList.toggle('snap-baseline-active', state.snapToBaseline);
    if (leftPage) leftPage.classList.toggle('snap-baseline-active', state.snapToBaseline);
    const chk = document.getElementById('chk-snap-baseline');
    if (chk) chk.checked = state.snapToBaseline;
}

function toggleBaselineSnap(checked) {
    state.snapToBaseline = !!checked;
    applySnapToDom();
    renderA4Page();
    updateQualityInspector();
    saveStateToLocalStorage();
    showToast(checked ? "Asentamiento a Línea Base ACTIVADO" : "Asentamiento libre");
}

function toggleBaselineGrid() {
    state.showBaselineGrid = !state.showBaselineGrid;
    applyBaselineGrid(state.showBaselineGrid, true);
    showToast(state.showBaselineGrid ? `Línea base (${state.baselineStep}px) activa` : "Línea base oculta");
}

function applyBaselineGrid(active, save = true) {
    const grid = document.getElementById('sheet-baseline-grid');
    const leftGrid = document.getElementById('spread-left-baseline-grid');
    const btn = document.getElementById('btn-baseline-toggle');
    const drawerBtn = document.getElementById('drawer-btn-baseline');
    const badge = document.getElementById('drawer-baseline-badge');

    const root = document.documentElement.style;
    root.setProperty('--ed-baseline-grid', `${state.baselineStep}px`);
    root.setProperty('--ed-baseline-subgrid', `${state.baselineStep / 2}px`);
    root.setProperty('--ed-margin', `${getContentInsets().top}px`);

    [grid, leftGrid].forEach(el => {
        if (!el) return;
        el.classList.toggle('opacity-0', !active);
        el.classList.toggle('opacity-100', active);
        el.classList.toggle('main-only', !state.showBaselineSubgrid);
    });

    [btn, drawerBtn].forEach(b => {
        if (!b) return;
        b.classList.toggle('border-amber-500', active);
        b.classList.toggle('text-amber-400', active);
    });
    if (badge) {
        if (active) {
            badge.innerText = state.showBaselineSubgrid ? `${state.baselineStep}+${state.baselineStep / 2}px` : `${state.baselineStep}px`;
            badge.className = "text-[9px] font-mono uppercase bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded";
        } else {
            badge.innerText = "OFF";
            badge.className = "text-[9px] font-mono uppercase bg-zinc-800 px-1.5 py-0.5 rounded text-zinc-300";
        }
    }

    applySnapToDom();
    updateQualityInspector();
    if (save) saveStateToLocalStorage();
}

// ---- Controles de microtipografía ----------------------------------------------------------------
function syncTypographyLabels() {
    const eff = effectiveMicro();
    document.getElementById('lbl-tracking').innerText = `${eff.tracking.toFixed(3)} em`;
    document.getElementById('lbl-wordspace').innerText = `${eff.wordSpacing.toFixed(2)} em`;
    const descEl = document.getElementById('font-style-desc');
    if (descEl && STYLE_DESCRIPTIONS[state.fontPair]) descEl.innerText = STYLE_DESCRIPTIONS[state.fontPair];

    const root = document.documentElement.style;
    root.setProperty('--ed-tracking', `${state.tracking}em`);
    root.setProperty('--ed-word-spacing', `${state.wordSpacing}em`);
}

function syncDropCapUI() {
    const chk = document.getElementById('chk-dropcap');
    const sel = document.getElementById('select-dropcap-style');
    const hint = document.getElementById('dropcap-auto-hint');
    const rawStyle = (typeof DROP_CAP_STYLES !== 'undefined' && DROP_CAP_STYLES.includes(state.dropCapStyle))
        ? state.dropCapStyle
        : 'auto';
    if (chk) chk.checked = !!state.dropCap;
    if (sel) sel.value = state.dropCap ? rawStyle : 'none';
    if (hint) {
        const res = typeof activeDropCapResolution === 'function'
            ? activeDropCapResolution()
            : { effective: state.dropCap ? '2line' : 'none', reason: '' };
        const labels = typeof DROP_CAP_LABELS !== 'undefined' ? DROP_CAP_LABELS : {};
        const effLabel = labels[res.effective] || res.effective;
        if (!state.dropCap || rawStyle === 'none') {
            hint.textContent = 'Desactivada: el párrafo arranca normal.';
        } else if (rawStyle === 'auto') {
            hint.textContent = `Auto ahora: ${effLabel}${res.reason ? ' (' + res.reason + ')' : ''}.`;
        } else {
            hint.textContent = `Manual: ${effLabel}.`;
        }
    }
}

function onDropCapStyleChange(val) {
    const allowed = typeof DROP_CAP_STYLES !== 'undefined'
        ? DROP_CAP_STYLES
        : ['auto', 'none', '2line', '3line', 'box', 'leadin'];
    const next = allowed.includes(val) ? val : 'auto';
    state.dropCapStyle = next;
    state.dropCap = next !== 'none';
    syncDropCapUI();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
}

/** Lee los controles tipográficos. El interlineado NO se lee aquí: lo gobierna el ritmo vertical. */
function applyTypographySettings() {
    state.fontPair = document.getElementById('select-font-pair').value;
    state.dropCap = document.getElementById('chk-dropcap').checked;
    if (state.dropCap && state.dropCapStyle === 'none') state.dropCapStyle = 'auto';
    const tracking = parseFloat(document.getElementById('rng-tracking').value);
    const wordSpacing = parseFloat(document.getElementById('rng-wordspace').value);
    const hyphens = document.getElementById('chk-hyphens').checked;
    const balance = document.getElementById('chk-balance').checked;

    const target = blockScopeActive() ? selectedTarget() : null;
    if (target && !target.isBridge) {
        // Solo el bloque (o subcampo) seleccionado: se guarda únicamente lo que el usuario ha cambiado.
        const eff = effectiveMicro();
        const st = activeStyleBucket(target, true);
        if (Math.abs(tracking - eff.tracking) > 1e-6) st.tracking = tracking;
        if (Math.abs(wordSpacing - eff.wordSpacing) > 1e-6) st.wordSpacing = wordSpacing;
        if (hyphens !== eff.hyphens) st.hyphens = hyphens;
        if (balance !== eff.balance) st.balance = balance;
        pruneBlockStyle(target.mod);
    } else {
        state.tracking = tracking;
        state.wordSpacing = wordSpacing;
        state.hyphens = hyphens;
        state.balance = balance;
    }

    if (typeof populateBlockFontSelect === 'function') populateBlockFontSelect();
    syncDropCapUI();
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
}

function syncAlignmentButtons() {
    const align = effectiveMicro().align;
    const ids = typeof TEXT_ALIGNS !== 'undefined' ? TEXT_ALIGNS : ['left', 'center', 'right', 'justify', 'justify-center', 'justify-right', 'justify-all'];
    ids.forEach(id => {
        const btn = document.getElementById('btn-align-' + id);
        if (btn) btn.className = align === id ? CLS_ALIGN_ON : CLS_ALIGN_OFF;
    });
    const hint = document.getElementById('align-mode-hint');
    if (hint) hint.textContent = ALIGN_HINTS[align] || '';
}

function setBodyAlignment(align) {
    const allowed = typeof TEXT_ALIGNS !== 'undefined' ? TEXT_ALIGNS : ['left', 'center', 'right', 'justify', 'justify-center', 'justify-right', 'justify-all'];
    const value = allowed.includes(align) ? align : 'left';
    const target = blockScopeActive() ? selectedTarget() : null;
    if (target && !target.isBridge) {
        const st = activeStyleBucket(target, true);
        st.align = value;
        pruneBlockStyle(target.mod);
    } else {
        state.bodyAlign = value;
    }
    syncTypoControls();
    syncAlignmentButtons();
    renderInspectorList();
    saveStateToLocalStorage();
    updateQualityInspector();
    renderA4Page();
}

// ---- Ajuste automático de texto ------------------------------------------------------------------
/**
 * Mayor tamaño de la serie start, start-step, … ≥ min que cabe. "Cabe" es monótono, así que se usa
 * búsqueda binaria (≈log₂ n recálculos de layout en vez de uno por cada décima de punto).
 */
function fitDescending(start, min, step, apply, fits) {
    if (isBrockmann()) return fitOnScale(start, min, apply, fits);
    apply(start);
    if (fits()) return start;
    const maxK = Math.max(1, Math.floor((start - min) / step));
    let lo = 1, hi = maxK, ans = maxK;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        apply(start - mid * step);
        if (fits()) { ans = mid; hi = mid - 1; } else { lo = mid + 1; }
    }
    const size = start - ans * step;
    apply(size);
    return size;
}

/**
 * Variante de fitDescending para la familia Müller-Brockmann: los únicos cuerpos posibles son los de la serie cerrada
 * (js/lib/brockmann.js), de mayor a menor entre min y start. Devuelve el mayor que cabe.
 */
function fitOnScale(start, min, apply, fits) {
    const sizes = scaleSizes(min, start);
    if (!sizes.length) sizes.push(Math.max(min, Math.min(start, snapToScale(start))));
    apply(sizes[0]);
    if (fits()) return sizes[0];
    let lo = 1, hi = sizes.length - 1, ans = sizes.length - 1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        apply(sizes[mid]);
        if (fits()) { ans = mid; hi = mid - 1; } else { lo = mid + 1; }
    }
    const size = sizes[Math.max(1, ans) < sizes.length ? ans : sizes.length - 1];
    apply(size);
    return size;
}

/** Ajusta el texto de todas las páginas visibles y asienta la primera línea base de cada bloque. */
function fitAllTextModules() {
    activePages().forEach(fitSheet);
    alignModuleTextsToBaseline();
    scheduleQualityMeasure();
    if (isBrockmann()) syncBrockmannInfo();
    if (typeof updateSocialAudit === 'function') updateSocialAudit();
    if (typeof updateInfographicAudit === 'function') updateInfographicAudit();
}

function fitSheet(page) {
    const sheet = pageEl(page, 'sheet');
    if (!sheet || sheet.clientHeight === 0 || sheet.clientWidth === 0) return;

    const scaleFactor = getScaleFactor();
    const bl = state.baselineStep;
    const subBl = state.showBaselineSubgrid ? (bl / 2) : bl;
    const snapActive = !!state.snapToBaseline;

    // El asentamiento anterior añade padding; se limpia para medir siempre desde cero.
    sheet.querySelectorAll('[data-fit-role]').forEach(el => { el.style.paddingTop = ''; });

    // Cada candidato de tamaño se evalúa YA asentado en la rejilla: el desplazamiento de línea base ocupa sitio.
    const sheetRect = sheet.getBoundingClientRect();
    const origin = getContentInsets(page).top;
    const settle = (el, stepUnit) => {
        if (!snapActive) return;
        el.style.paddingTop = '';
        const baseline = measureFirstBaseline(el, sheetRect);
        if (baseline !== null) el.style.paddingTop = baselineShift(baseline, stepUnit, origin).toFixed(2) + 'px';
    };
    const innerHeight = (box) => box.clientHeight - (parseFloat(getComputedStyle(box).paddingBottom) || 0);
    const modStyleOf = (key, field = null) => {
        const m = pageData(page).modules[key];
        if (!m) return {};
        const base = m.style || {};
        const sub = (field && m.fieldStyles && m.fieldStyles[field]) || {};
        return Object.assign({}, base, sub);
    };

    // 1. Titular principal (sin desborde horizontal ni vertical)
    const headlineEl = sheet.querySelector('[data-fit-role="headline"]');
    if (headlineEl && headlineEl.parentElement) {
        const container = headlineEl.parentElement;
        const st = modStyleOf('headline', 'text');
        const hasSize = st.size !== undefined;
        const hasLh = st.lineHeight !== undefined;
        if (hasSize) {
            headlineEl.style.fontSize = st.size + 'px';
            headlineEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? Math.max(bl * 2, Math.ceil(st.size / bl) * bl) + 'px' : '0.96');
            if (!hasLh) settle(headlineEl, bl);
        } else {
            const maxFont = Math.min(52, Math.max(16, Math.floor(container.clientHeight * 0.54 * scaleFactor)));
            fitDescending(maxFont, 10.5, 0.5,
                (s) => {
                    headlineEl.style.fontSize = s + 'px';
                    headlineEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? Math.max(bl * 2, Math.ceil(s / bl) * bl) + 'px' : '0.96');
                },
                () => { if (!hasLh) settle(headlineEl, bl); return !(headlineEl.scrollHeight > innerHeight(container) || headlineEl.scrollWidth > container.clientWidth); });
        }
    }

    // 2. Bajada / deck
    const deckEl = sheet.querySelector('[data-fit-role="deck-copy"]');
    if (deckEl && deckEl.parentElement) {
        const container = deckEl.parentElement;
        const st = modStyleOf('deck', 'text');
        const hasSize = st.size !== undefined;
        const hasLh = st.lineHeight !== undefined;
        if (hasSize) {
            deckEl.style.fontSize = st.size + 'px';
            deckEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? Math.max(bl, Math.ceil((st.size * 1.15) / subBl) * subBl) + 'px' : '1.24');
            if (!hasLh) settle(deckEl, subBl);
        } else {
            const kickerEl = container.querySelector('[data-fit-role="deck-kicker"]');
            const kickerHeight = kickerEl ? kickerEl.offsetHeight + 4 : 14;
            const availHeight = Math.max(20, container.clientHeight - kickerHeight - 2);
            const start = Math.min(20, Math.max(9.5, Math.floor(availHeight * 0.24 * scaleFactor)));
            fitDescending(start, 7.5, 0.25,
                (s) => {
                    deckEl.style.fontSize = s + 'px';
                    deckEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? Math.max(bl, Math.ceil((s * 1.15) / subBl) * subBl) + 'px' : '1.24');
                },
                () => { if (!hasLh) settle(deckEl, subBl); return !(deckEl.scrollHeight > availHeight || deckEl.scrollWidth > container.clientWidth + 1); });
            if (typeof infographicActive === 'function' && infographicActive() && !hasLh && deckEl.scrollHeight > availHeight + 0.5) {
                deckEl.style.paddingTop = '';
                fitDescending(7.5, 6.2, 0.2,
                    (s) => {
                        deckEl.style.fontSize = s + 'px';
                        deckEl.style.lineHeight = '1.18';
                    },
                    () => !(deckEl.scrollHeight > availHeight + 0.5 || deckEl.scrollWidth > container.clientWidth + 1));
            }
        }
    }

    // 3. Cita destacada
    const quoteEl = sheet.querySelector('[data-fit-role="quote-copy"]');
    if (quoteEl && quoteEl.parentElement) {
        const container = quoteEl.parentElement;
        const st = modStyleOf('quote', 'text');
        const hasSize = st.size !== undefined;
        const hasLh = st.lineHeight !== undefined;
        if (hasSize) {
            quoteEl.style.fontSize = st.size + 'px';
            quoteEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? Math.max(bl, Math.ceil((st.size * 1.15) / subBl) * subBl) + 'px' : '1.2');
            if (!hasLh) settle(quoteEl, subBl);
        } else {
            const citeEl = container.querySelector('cite');
            const citeHeight = citeEl ? citeEl.offsetHeight + 6 : 14;
            const availHeight = Math.max(20, container.clientHeight - citeHeight - 2);
            const start = Math.min(20, Math.max(9.5, Math.floor(availHeight * 0.25 * scaleFactor)));
            fitDescending(start, 7.5, 0.25,
                (s) => {
                    quoteEl.style.fontSize = s + 'px';
                    quoteEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? Math.max(bl, Math.ceil((s * 1.15) / subBl) * subBl) + 'px' : '1.2');
                },
                () => { if (!hasLh) settle(quoteEl, subBl); return !(quoteEl.scrollHeight > availHeight || quoteEl.scrollWidth > container.clientWidth + 1); });
        }
    }

    // 4. Colofón / Fuentes (usa subBl solo en infografía y un pase compacto de respaldo para evitar recortes en notas largas)
    const colophonEl = sheet.querySelector('[data-fit-role="colophon-copy"]');
    if (colophonEl && colophonEl.parentElement) {
        const container = colophonEl.parentElement;
        const st = modStyleOf('colophon', 'text');
        const hasSize = st.size !== undefined;
        const hasLh = st.lineHeight !== undefined;
        const isInfog = typeof infographicActive === 'function' && infographicActive();
        const colStep = isInfog ? subBl : bl;
        colophonEl.removeAttribute('data-compact-lh');
        if (hasSize) {
            colophonEl.style.fontSize = st.size + 'px';
            colophonEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? colStep + 'px' : '1.18');
            if (!hasLh) settle(colophonEl, colStep);
        } else {
            const titleEl = container.firstElementChild;
            const titleH = titleEl && titleEl !== colophonEl ? titleEl.offsetHeight + 4 : 16;
            const availHeight = Math.max(16, container.clientHeight - titleH - 2);
            const start = Math.max(7, Math.round(8 * scaleFactor));
            fitDescending(start, 6.0, 0.2,
                (s) => {
                    colophonEl.style.fontSize = s + 'px';
                    colophonEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? colStep + 'px' : '1.18');
                },
                () => { if (!hasLh) settle(colophonEl, colStep); return !(colophonEl.scrollHeight > availHeight + 0.5 || colophonEl.scrollWidth > container.clientWidth + 1); });
            if (!hasLh && colophonEl.scrollHeight > availHeight + 0.5) {
                // Respaldo compacto: si el interlineado de rejilla no alcanza para las fuentes, reducir interlineado sin recortar texto
                colophonEl.style.paddingTop = '';
                colophonEl.removeAttribute('data-infog-snapped');
                colophonEl.setAttribute('data-compact-lh', '1');
                fitDescending(start, 4.8, 0.15,
                    (s) => {
                        colophonEl.style.fontSize = s + 'px';
                        colophonEl.style.lineHeight = '1.16';
                    },
                    () => !(colophonEl.scrollHeight > availHeight + 0.5 || colophonEl.scrollWidth > container.clientWidth + 1));
            }
        }
    }

    // 5. Cuerpo de texto: asentado a la línea base; el tamaño se limita para no cerrar el interlineado.
    const bodyEl = sheet.querySelector('[data-fit-role="body-copy"]');
    if (bodyEl) {
        const cell = bodyEl.closest('.module-cell');
        const box = bodyEl.parentElement;
        if (cell && box) {
            const slot = pageData(page).currentSlots.body1;
            // En Redes el texto es breve y se lee en el móvil: dos columnas estrechas parten cada frase y silabean casi todas las líneas,
            // así que en Redes el cuerpo va siempre en una columna con todo el ancho de la caja.
            const socialOn = typeof socialActive === 'function' && socialActive();
            const canUseTwoCols = !!(slot && slot.cs >= 2 && slot.rs >= 2 && box.clientWidth >= 205 && !socialOn);
            const colSt = modStyleOf('body1', 'text');
            const colCount = colSt.columns !== undefined ? colSt.columns : (canUseTwoCols ? 2 : 1);
            const colGap = colSt.columnGap !== undefined ? colSt.columnGap : 14;
            bodyEl.style.columnCount = String(colCount);
            bodyEl.style.columnGap = colCount > 1 ? colGap + 'px' : '0px';

            const applyDropCapMetrics = (el, bodyPx, lhPx) => {
                const safeBody = Math.max(6, Number(bodyPx) || 10);
                const safeLh = Math.max(safeBody * 1.05, Number(lhPx) || safeBody * 1.38);
                const dc2Fs = Math.min(safeBody * 2.25, Math.max(safeBody * 1.85, safeLh * 1.22 + safeBody * 0.35));
                const dc2Lh = Math.min(safeLh * 1.75, Math.max(dc2Fs * 0.86, safeLh * 1.15));
                const dc3Fs = Math.min(safeBody * 3.15, Math.max(safeBody * 2.65, safeLh * 1.95 + safeBody * 0.35));
                const dc3Lh = Math.min(safeLh * 2.65, Math.max(dc3Fs * 0.84, safeLh * 2.05));
                const dcBoxH = Math.min(safeBody * 2.2, Math.max(safeBody * 1.75, safeLh * 1.25));
                const dcBoxFs = dcBoxH * 0.66;
                el.style.setProperty('--dc-2-fs', dc2Fs.toFixed(2) + 'px');
                el.style.setProperty('--dc-2-lh', dc2Lh.toFixed(2) + 'px');
                el.style.setProperty('--dc-3-fs', dc3Fs.toFixed(2) + 'px');
                el.style.setProperty('--dc-3-lh', dc3Lh.toFixed(2) + 'px');
                el.style.setProperty('--dc-box-h', dcBoxH.toFixed(2) + 'px');
                el.style.setProperty('--dc-box-fs', dcBoxFs.toFixed(2) + 'px');
            };

            const st = modStyleOf('body1', 'text');
            const hasSize = st.size !== undefined;
            const hasLh = st.lineHeight !== undefined;
            if (hasSize) {
                const lhPx = hasLh ? st.size * Number(st.lineHeight) : (snapActive ? bl : st.size * state.leading);
                bodyEl.style.fontSize = st.size + 'px';
                bodyEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? `${bl}px` : String(state.leading));
                applyDropCapMetrics(bodyEl, st.size, lhPx);
                if (!hasLh) settle(bodyEl, bl);
            } else {
                let start = getBodyFontBase();
                if (snapActive && !hasLh) start = Math.max(7, Math.min(start, bl / MIN_SNAPPED_LEADING));
                fitDescending(start, 7, 0.2,
                    (s) => {
                        const lhPx = hasLh ? s * Number(st.lineHeight) : (snapActive ? bl : s * state.leading);
                        bodyEl.style.fontSize = s + 'px';
                        bodyEl.style.lineHeight = hasLh ? String(st.lineHeight) : (snapActive ? `${bl}px` : String(state.leading));
                        applyDropCapMetrics(bodyEl, s, lhPx);
                    },
                    () => { if (!hasLh) settle(bodyEl, bl); return !(bodyEl.scrollHeight > box.clientHeight || bodyEl.scrollWidth > box.clientWidth + 2); });
            }
        }
    }

    // 6. Cabecera en carril vertical (Editorial Streetwear): escala al ancho/alto del carril sin desbordes salvo tamaño manual.
    const vpubEl = sheet.querySelector('[data-fit-role="vertical-pub"]');
    if (vpubEl && vpubEl.parentElement) {
        const st = modStyleOf('masthead', 'pub');
        if (st.size !== undefined) {
            vpubEl.style.fontSize = st.size + 'px';
            if (st.lineHeight !== undefined) vpubEl.style.lineHeight = String(st.lineHeight);
        } else {
            const container = vpubEl.parentElement;
            const maxFont = Math.min(34, Math.max(10, Math.floor(container.clientWidth * 0.72)));
            fitDescending(maxFont, 6, 0.5,
                (s) => { vpubEl.style.fontSize = s + 'px'; },
                () => !(vpubEl.scrollHeight > vpubEl.clientHeight + 1 || vpubEl.scrollHeight > container.clientHeight + 1 || vpubEl.scrollWidth > container.clientWidth + 1 || vpubEl.offsetWidth > container.clientWidth + 1));
        }
    }

    // 7. Módulos de infografía (KPIs, cronología, títulos y notas de gráfico): autoajuste sin recortes.
    fitInfographicModules(sheet);
}

function fitInfographicModules(sheet) {
    // Timeline / pasos
    sheet.querySelectorAll('[data-fit-role="infog-timeline"]').forEach(el => {
        if (!el.clientHeight || !el.clientWidth) return;
        let scale = 1.0;
        const apply = (k) => {
            el.style.setProperty('--infog-tl-title', (8.2 * k).toFixed(2) + 'px');
            el.style.setProperty('--infog-tl-detail', (6.8 * k).toFixed(2) + 'px');
        };
        apply(scale);
        const overflows = () => {
            if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return true;
            return Array.from(el.children).some(ch => ch.scrollHeight > ch.clientHeight + 1 || ch.scrollWidth > ch.clientWidth + 1);
        };
        while (scale > 0.56 && overflows()) {
            scale = Math.round((scale - 0.06) * 100) / 100;
            apply(scale);
        }
    });

    // Tarjetas KPI
    sheet.querySelectorAll('[data-fit-role="infog-kpi"]').forEach(el => {
        if (!el.clientHeight || !el.clientWidth) return;
        let scale = 1.0;
        const apply = (k) => { el.style.setProperty('--infog-kpi-scale', k.toFixed(2)); };
        apply(scale);
        const overflows = () => {
            if (el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1) return true;
            return Array.from(el.querySelectorAll('.infographic-kpi-card')).some(c => c.scrollHeight > c.clientHeight + 1 || c.scrollWidth > c.clientWidth + 1);
        };
        while (scale > 0.52 && overflows()) {
            scale = Math.round((scale - 0.06) * 100) / 100;
            apply(scale);
        }
    });

    // Títulos de gráfico y notas al pie (respetan tamaño manual de bloque o subcampo)
    sheet.querySelectorAll('[data-fit-role="infog-chart-title"]').forEach(el => {
        const cell = el.closest('.module-cell');
        if (el.hasAttribute('data-field-size') || (cell && cell.hasAttribute('data-size'))) return;
        const card = el.closest('.infographic-card');
        if (!card || !card.clientHeight) return;
        const maxH = Math.max(18, card.clientHeight * 0.24);
        let size = 8.4;
        el.style.fontSize = size + 'px';
        while (size > 5.8 && (el.offsetHeight > maxH || el.scrollWidth > el.clientWidth + 1)) {
            size -= 0.3;
            el.style.fontSize = size.toFixed(2) + 'px';
        }
    });
    sheet.querySelectorAll('[data-fit-role="infog-note"]').forEach(el => {
        const cell = el.closest('.module-cell');
        if (el.hasAttribute('data-field-size') || (cell && cell.hasAttribute('data-size'))) return;
        const card = el.closest('.infographic-card');
        if (!card || !card.clientHeight) return;
        const maxH = Math.max(12, card.clientHeight * 0.16);
        let size = 6.0;
        el.style.fontSize = size + 'px';
        while (size > 4.6 && (el.offsetHeight > maxH || el.scrollWidth > el.clientWidth + 1)) {
            size -= 0.2;
            el.style.fontSize = size.toFixed(2) + 'px';
        }
    });
}

/** ¿El bloque de cuerpo se sale de su caja? (tras añadir el desplazamiento de línea base) */
function bodyOverflows(el) {
    const box = el.parentElement;
    return !!box && (el.scrollHeight > box.clientHeight + 0.5 || el.scrollWidth > box.clientWidth + 2);
}

/**
 * Asienta la primera línea base de cada bloque en la rejilla. La posición de la línea base se MIDE sobre el texto
 * ya maquetado (primer carácter + ascenso real de la fuente), no se estima con proporciones.
 */
function alignModuleTextsToBaseline() {
    const step = state.baselineStep;
    const subStep = state.showBaselineSubgrid ? (step / 2) : step;

    activePages().forEach(page => {
        const sheet = pageEl(page, 'sheet');
        if (!sheet || sheet.clientHeight === 0) return;
        const sheetRect = sheet.getBoundingClientRect();
        const origin = getContentInsets(page).top;

        const isInfog = typeof infographicActive === 'function' && infographicActive();
        const targets = [
            { selector: '[data-fit-role="headline"]', stepUnit: step },
            { selector: '[data-fit-role="body-copy"]', stepUnit: step },
            { selector: '[data-fit-role="colophon-copy"]', stepUnit: isInfog ? subStep : step },
            { selector: '[data-fit-role="deck-copy"]', stepUnit: subStep },
            { selector: '[data-fit-role="quote-copy"]', stepUnit: subStep }
        ];
        targets.forEach(({ selector, stepUnit }) => {
            const el = sheet.querySelector(selector);
            if (!el) return;
            const cell = el.closest('.module-cell');
            if ((cell && cell.hasAttribute('data-lh')) || el.hasAttribute('data-field-lh')) { el.style.paddingTop = ''; return; }
            // No volver a desplazar el colofón ni la bajada si fitSheet usó el respaldo compacto (no cabría en rejilla)
            if (selector === '[data-fit-role="colophon-copy"]' && el.style.lineHeight === '1.16') return;
            if (selector === '[data-fit-role="deck-copy"]' && el.style.lineHeight === '1.18') return;
            el.style.paddingTop = '';
            if (!state.snapToBaseline) return;

            const settle = () => {
                el.style.paddingTop = '';
                const baseline = measureFirstBaseline(el, sheetRect);
                if (baseline === null) return;
                el.style.paddingTop = baselineShift(baseline, stepUnit, origin).toFixed(2) + 'px';
            };
            settle();

            // Guiones consecutivos limitados a 2 y, si el texto crece, se reduce el cuerpo hasta que vuelva a caber.
            if (selector.includes('body-copy') && !((cell && cell.hasAttribute('data-size')) || el.hasAttribute('data-field-size'))) {
                limitHyphenLadders(el, sheetRect);
                settle();
                let guard = 0;
                while (bodyOverflows(el) && guard++ < 12) {
                    const size = parseFloat(getComputedStyle(el).fontSize);
                    if (size <= 7) break;
                    el.style.fontSize = (size - 0.2) + 'px';
                    limitHyphenLadders(el, sheetRect);
                    settle();
                }
            }
        });
    });
}

// ---- Bloque seleccionado y alcance de los ajustes ------------------------------------------------------------
// Al pulsar un bloque de la hoja se selecciona; los ajustes de espaciado, silabeo, equilibrado, alineación y tipografía
// afectan solo a ese bloque (module.style). «Todo el documento» devuelve el comportamiento general.

function isMultiFieldModule(key) {
    return (BLOCK_TEXT_FIELD_META[key] || []).length > 1;
}

function fieldLabelOf(key, field) {
    const meta = (BLOCK_TEXT_FIELD_META[key] || []).find(f => f.field === field);
    return meta ? meta.label : field;
}

/** Devuelve el objeto mutable donde se guardan los estilos activos (subcampo o bloque completo). */
function activeStyleBucket(target, create = false) {
    if (!target || target.isBridge) return null;
    if (target.field && isMultiFieldModule(target.key)) {
        if (!create) return (target.mod.fieldStyles && target.mod.fieldStyles[target.field]) || null;
        if (!target.mod.fieldStyles) target.mod.fieldStyles = {};
        if (!target.mod.fieldStyles[target.field]) target.mod.fieldStyles[target.field] = {};
        return target.mod.fieldStyles[target.field];
    }
    if (!create) return target.mod.style || null;
    if (!target.mod.style) target.mod.style = {};
    return target.mod.style;
}

/** Vista combinada para controles: hereda estilo del bloque y superpone el del subcampo activo. */
function activeStyleView(target) {
    if (!target || target.isBridge) return {};
    const base = target.mod.style || {};
    const sub = activeStyleBucket(target, false);
    if (!sub || sub === base) return Object.assign({}, base);
    return Object.assign({}, base, sub);
}

/** Bloque seleccionado en las hojas visibles: { page, key, mod, field?, isBridge?, bridge? } o null. */
function selectedTarget() {
    const sel = ui.selected;
    if (!sel) return null;
    if (sel.bridgeId && typeof socialActive === 'function' && socialActive() && typeof socialIsContinuous === 'function' && socialIsContinuous() && typeof socialBridgeById === 'function') {
        const b = socialBridgeById(sel.bridgeId, { includeHidden: true });
        if (b && (b.fromSlide === state.social.cur || b.toSlide === state.social.cur)) {
            const rec = pageData(sel.page);
            const mod = rec && rec.modules ? rec.modules[sel.key] : null;
            if (mod) return { page: sel.page, key: sel.key, mod, field: null, isBridge: true, bridge: b };
        }
        return null;
    }
    if (zineActive()) {
        if (sel.panel !== `zine:${state.zine.cur}` && sel.panel !== state.zine.cur) return null;
    } else if (typeof socialActive === 'function' && socialActive()) {
        if (sel.panel !== `social:${state.social.cur}`) return null;
    } else if (typeof infographicActive === 'function' && infographicActive()) {
        if (sel.panel !== `infog:${state.infographic.cur}`) return null;
    } else if (sel.panel !== null) {
        return null;
    }
    if (!activePages().includes(sel.page)) return null;
    const mod = pageData(sel.page).modules[sel.key];
    if (!mod) return null;
    const validField = (sel.field && isMultiFieldModule(sel.key) && (BLOCK_TEXT_FIELD_META[sel.key] || []).some(f => f.field === sel.field))
        ? sel.field
        : null;
    return { page: sel.page, key: sel.key, mod, field: validField };
}

function blockScopeActive() {
    return ui.typoScope !== 'doc' && !!selectedTarget();
}

/** Valores en vigor para los controles: los propios del bloque/subcampo seleccionado o los del documento. */
function effectiveMicro() {
    const st = blockScopeActive() ? activeStyleView(selectedTarget()) : {};
    return {
        tracking: st.tracking !== undefined ? st.tracking : state.tracking,
        wordSpacing: st.wordSpacing !== undefined ? st.wordSpacing : state.wordSpacing,
        hyphens: st.hyphens !== undefined ? st.hyphens : state.hyphens,
        balance: st.balance !== undefined ? st.balance : state.balance,
        align: st.align !== undefined ? st.align : state.bodyAlign,
        font: st.font || (st.fontFamily ? `custom:${st.fontSource || 'system'}:${st.fontFamily}` : '')
    };
}

/** Quita el estilo propio de un módulo o de sus subcampos si ya no tiene ningún ajuste. */
function pruneBlockStyle(mod) {
    if (mod.style && !Object.keys(mod.style).length) delete mod.style;
    if (mod.fieldStyles) {
        Object.keys(mod.fieldStyles).forEach(f => {
            if (!mod.fieldStyles[f] || !Object.keys(mod.fieldStyles[f]).length) delete mod.fieldStyles[f];
        });
        if (!Object.keys(mod.fieldStyles).length) delete mod.fieldStyles;
    }
}

function describeStyleObject(st) {
    if (!st) return [];
    const parts = [];
    if (st.font) { const f = BLOCK_FONT_CHOICES.find(x => x.id === st.font); parts.push('tipografía ' + (f ? f.name : st.font)); }
    else if (st.fontFamily) { parts.push('tipografía ' + st.fontFamily + (st.fontSource === 'system' ? ' (sistema)' : ' (GF)')); }
    if (st.size !== undefined) parts.push('tamaño ' + st.size + ' pt');
    if (st.lineHeight !== undefined) parts.push('interl. ' + st.lineHeight.toFixed(2) + '×');
    if (st.weight !== undefined) parts.push('peso ' + st.weight);
    if (st.italic === true) parts.push('cursiva');
    if (st.italic === false) parts.push('redonda');
    if (st.underline) parts.push('subrayado');
    if (st.strike) parts.push('tachado');
    if (st.transform && st.transform !== 'none') parts.push(st.transform === 'uppercase' ? 'MAYÚS' : (st.transform === 'lowercase' ? 'minús' : 'Título'));
    if (st.tracking !== undefined) parts.push('letras ' + st.tracking.toFixed(3) + ' em');
    if (st.wordSpacing !== undefined) parts.push('palabras ' + st.wordSpacing.toFixed(2) + ' em');
    if (st.align) parts.push(ALIGN_LABELS[st.align] || st.align);
    if (st.hyphens !== undefined) parts.push('silabeo ' + (st.hyphens ? 'sí' : 'no'));
    if (st.balance !== undefined) parts.push('equilibrado ' + (st.balance ? 'sí' : 'no'));
    if (st.bg) parts.push('fondo ' + st.bg);
    if (st.fg) parts.push('texto ' + st.fg);
    if (st.pad !== undefined && st.pad > 0) parts.push('relleno ' + st.pad + 'px');
    if (st.radius !== undefined && st.radius > 0) parts.push('radio ' + st.radius + 'px');
    if (st.border) parts.push('borde');
    if (st.columns !== undefined) parts.push(st.columns + (st.columns === 1 ? ' columna' : ' columnas'));
    if (st.backdrop) parts.push('escudo ' + st.backdrop);
    return parts;
}

function blockStyleSummary(mod, modKey = null) {
    const parts = describeStyleObject(mod && mod.style);
    if (mod && mod.fieldStyles) {
        Object.keys(mod.fieldStyles).forEach(f => {
            const subParts = describeStyleObject(mod.fieldStyles[f]);
            if (subParts.length) parts.push(`${modKey ? fieldLabelOf(modKey, f) : f}: ${subParts.join(', ')}`);
        });
    }
    return parts;
}

const CLS_SCOPE_ON = 'py-1.5 rounded-lg border border-amber-500 bg-amber-500/10 text-amber-400 font-semibold text-[11px]';
const CLS_SCOPE_OFF = 'py-1.5 rounded-lg border border-bordercol bg-zinc-900 text-zinc-300 hover:text-white text-[11px] disabled:opacity-40 disabled:cursor-not-allowed';

/** Refleja el alcance, el bloque seleccionado y sus valores en los controles del panel. */
function syncTypoControls() {
    const target = selectedTarget();
    const block = blockScopeActive();
    const eff = effectiveMicro();
    const set = (id, prop, v) => { const el = document.getElementById(id); if (el) el[prop] = v; };
    set('rng-tracking', 'value', eff.tracking);
    set('rng-wordspace', 'value', eff.wordSpacing);
    set('chk-hyphens', 'checked', eff.hyphens);
    set('chk-balance', 'checked', eff.balance);
    const fontSel = document.getElementById('select-block-font');
    if (fontSel) {
        if (eff.font && !Array.from(fontSel.options).some(o => o.value === eff.font)) {
            const label = eff.font.startsWith('custom:') ? eff.font.split(':').slice(2).join(':') : eff.font;
            const opt = document.createElement('option');
            opt.value = eff.font;
            opt.textContent = label + ' (activa)';
            fontSel.appendChild(opt);
        }
        fontSel.value = eff.font;
        fontSel.disabled = !block;
    }
    syncTypographyLabels();
    syncAlignmentButtons();
    syncModulePickerOptions(target);
    renderBlockTextEditor(target);

    const btnBlock = document.getElementById('scope-block-btn');
    const btnDoc = document.getElementById('scope-doc-btn');
    if (btnBlock) {
        btnBlock.disabled = !target;
        btnBlock.className = block ? CLS_SCOPE_ON : CLS_SCOPE_OFF;
        btnBlock.textContent = target
            ? ('Solo ' + moduleTag(target.key, target.page) + (target.field ? ' · ' + fieldLabelOf(target.key, target.field) : ''))
            : 'Solo un bloque';
    }
    if (btnDoc) btnDoc.className = block ? CLS_SCOPE_OFF : CLS_SCOPE_ON;
    const hint = document.getElementById('scope-hint');
    if (hint) {
        if (!target) hint.textContent = 'Haz clic en un bloque o elígelo arriba para editar su texto, tamaño, color y estilo.';
        else if (block) {
            if (target.field) {
                const subOwn = describeStyleObject(activeStyleBucket(target, false));
                const fld = fieldLabelOf(target.key, target.field);
                hint.textContent = subOwn.length
                    ? `Ajustes propios de «${fld}»: ${subOwn.join(' · ')}.`
                    : `Editando subcampo «${fld}» (sigue al bloque/documento). Lo que cambies aquí solo afecta a esta caja.`;
            } else {
                const own = blockStyleSummary(target.mod, target.key);
                hint.textContent = own.length ? 'Ajustes propios: ' + own.join(' · ') + '.' : 'Sin ajustes propios: sigue al documento. Lo que cambies aquí solo afecta a este bloque.';
            }
        } else hint.textContent = 'Los cambios afectan a todos los bloques que no tengan ajustes propios.';
    }
    const hasOwnStyle = !!(target && (target.mod.style || target.mod.fieldStyles || (target.mod.crop && (target.mod.crop.x !== 50 || target.mod.crop.y !== 50 || target.mod.crop.zoom !== 1))));
    const reset = document.getElementById('scope-reset');
    if (reset) reset.classList.toggle('hidden', !(block && hasOwnStyle));
    const clear = document.getElementById('scope-clear');
    if (clear) clear.classList.toggle('hidden', !target);

    const isBridge = !!(target && target.isBridge && target.bridge);
    const st = (block && target && !isBridge) ? activeStyleView(target) : {};
    const canStyleText = !!(block && target && !isBridge);
    const paper = typeof paperTone === 'function' ? paperTone() : { bg: '#ffffff', fg: '#18181b' };

    // Controles de texto extendido (tamaño, interlineado propio, peso, flags, transform, alineación rápida, colores rápidos)
    const measuredSize = target && !isBridge ? measuredBlockFontSize(target.page, target.key, target.field) : 14;
    set('rng-block-size', 'value', st.size !== undefined ? st.size : Math.max(6, Math.min(96, Math.round(measuredSize * 2) / 2)));
    set('rng-block-size', 'disabled', !canStyleText);
    set('lbl-block-size', 'textContent', st.size !== undefined ? `${st.size} pt` : `Auto (${Math.round(measuredSize)} pt)`);
    set('rng-block-lh', 'value', st.lineHeight !== undefined ? st.lineHeight : Math.max(0.85, Math.min(2.2, state.leading)));
    set('rng-block-lh', 'disabled', !canStyleText);
    set('lbl-block-lh', 'textContent', st.lineHeight !== undefined ? `${st.lineHeight.toFixed(2)}×` : 'Auto');
    set('select-block-weight', 'value', st.weight !== undefined ? String(st.weight) : '');
    set('select-block-weight', 'disabled', !canStyleText);

    const FMT_ON = 'py-1 rounded border border-amber-500 bg-amber-500/20 text-amber-300 disabled:opacity-40';
    const FMT_OFF = 'py-1 rounded border border-bordercol bg-zinc-950 text-zinc-300 hover:text-white disabled:opacity-40';
    const syncFmt = (id, on, extra) => {
        const b = document.getElementById(id);
        if (!b) return;
        b.disabled = !canStyleText;
        b.className = (on ? FMT_ON : FMT_OFF) + ' ' + extra;
    };
    syncFmt('btn-fmt-bold', st.weight !== undefined && st.weight >= 700, 'font-bold text-[10.5px]');
    syncFmt('btn-fmt-italic', st.italic === true, 'italic text-[10.5px]');
    syncFmt('btn-fmt-underline', !!st.underline, 'underline text-[10.5px]');
    syncFmt('btn-fmt-strike', !!st.strike, 'line-through text-[10.5px]');
    syncFmt('btn-fmt-upper', st.transform === 'uppercase', 'text-[9.5px] font-mono');
    syncFmt('btn-fmt-lower', st.transform === 'lowercase', 'text-[9.5px] font-mono');
    syncFmt('btn-fmt-cap', st.transform === 'capitalize', 'text-[9.5px] font-mono');

    ['left', 'center', 'right', 'justify'].forEach(a => {
        const b = document.getElementById('btn-qalign-' + a);
        if (!b) return;
        const on = eff.align === a;
        b.className = on
            ? 'w-6 h-6 rounded border border-amber-500 bg-amber-500/20 text-amber-300 text-[10px]'
            : 'w-6 h-6 rounded border border-bordercol bg-zinc-950 text-zinc-300 hover:text-white text-[10px]';
    });

    set('block-fg-picker', 'value', st.fg || paper.fg);
    set('block-fg-picker', 'disabled', !canStyleText);
    set('block-bg-picker', 'value', st.bg || paper.bg);
    set('block-bg-picker', 'disabled', !canStyleText);
    const qc = document.getElementById('block-quick-colors');
    if (qc) qc.classList.toggle('opacity-45', !canStyleText);

    const cropBox = document.getElementById('photo-crop-controls');
    const isPhoto = !!(target && (target.key === 'heroImg' || target.key === 'secondaryImg'));
    if (cropBox) {
        cropBox.classList.toggle('hidden', !isPhoto);
        if (isPhoto) {
            const crop = target.mod.crop || { x: 50, y: 50, zoom: 1 };
            const cx = crop.x !== undefined ? crop.x : 50;
            const cy = crop.y !== undefined ? crop.y : 50;
            const cz = crop.zoom !== undefined ? crop.zoom : 1;
            set('rng-crop-x', 'value', cx);
            set('rng-crop-y', 'value', cy);
            set('rng-crop-zoom', 'value', cz);
            set('lbl-crop-x', 'textContent', Math.round(cx) + '%');
            set('lbl-crop-y', 'textContent', Math.round(cy) + '%');
            set('lbl-crop-zoom', 'textContent', Number(cz).toFixed(2).replace(/\.00$/, '') + '×');
        }
    }

    const bridgeBox = document.getElementById('social-bridge-controls');
    if (bridgeBox) {
        bridgeBox.classList.toggle('hidden', !isBridge);
        if (isBridge) {
            const b = target.bridge;
            const partner = state.social.cur === b.fromSlide ? b.toSlide : b.fromSlide;
            const isLeftHalf = state.social.cur === b.fromSlide;
            const maxRs = Math.max(1, 7 - b.r);
            set('lbl-bridge-title', 'textContent', `Foto puente ${b.fromSlide + 1}–${b.toSlide + 1}`);
            set('btn-bridge-partner', 'textContent', `Ir a placa ${partner + 1} ${isLeftHalf ? '→' : '←'}`);
            set('rng-bridge-row', 'value', b.r);
            set('lbl-bridge-row', 'textContent', String(b.r));
            const rsInput = document.getElementById('rng-bridge-rows');
            if (rsInput) { rsInput.max = String(maxRs); rsInput.value = String(b.rs); }
            set('lbl-bridge-rows', 'textContent', String(b.rs));
            set('lbl-bridge-left-name', 'textContent', `Placa ${b.fromSlide + 1}`);
            set('lbl-bridge-left-cols', 'textContent', `${b.leftCols} col`);
            set('rng-bridge-left-cols', 'value', b.leftCols);
            set('lbl-bridge-right-name', 'textContent', `Placa ${b.toSlide + 1}`);
            set('lbl-bridge-right-cols', 'textContent', `${b.rightCols} col`);
            set('rng-bridge-right-cols', 'value', b.rightCols);
            set('btn-bridge-toggle-hide', 'textContent', b.hidden ? 'Mostrar puente' : 'Ocultar puente');
        }
    }

    const colorBox = document.getElementById('block-color-controls');
    if (colorBox) {
        colorBox.classList.toggle('hidden', !block || isBridge);
        if (block && !isBridge && target) {
            const padVal = st.pad !== undefined ? st.pad : 0;
            set('rng-block-pad', 'value', padVal);
            set('lbl-block-pad', 'textContent', padVal + ' px');
            const radVal = st.radius !== undefined ? st.radius : 0;
            set('rng-block-radius', 'value', radVal);
            set('lbl-block-radius', 'textContent', radVal + ' px');
            set('chk-block-border', 'checked', !!st.border);
        }
    }

    // Columnas: solo el cuerpo de texto fluye en columnas.
    const colBox = document.getElementById('block-columns-controls');
    const isBody = !!(block && target && !isBridge && target.key === 'body1');
    if (colBox) {
        colBox.classList.toggle('hidden', !isBody);
        if (isBody) {
            const slot = pageData(target.page).currentSlots.body1;
            const auto = !!(slot && slot.cs >= 2 && slot.rs >= 2);
            document.querySelectorAll('[data-block-columns]').forEach(btn => {
                const v = btn.getAttribute('data-block-columns');
                const active = v === 'auto' ? st.columns === undefined : Number(v) === st.columns;
                btn.classList.toggle('border-amber-500', active);
                btn.classList.toggle('text-amber-400', active);
            });
            const gapVal = st.columnGap !== undefined ? st.columnGap : 14;
            set('rng-block-colgap', 'value', gapVal);
            set('lbl-block-colgap', 'textContent', gapVal + ' px');
            set('rng-block-colgap', 'disabled', st.columns === 1 || (st.columns === undefined && !auto));
        }
    }

    // Escudo de legibilidad (texto sobre foto)
    const shBox = document.getElementById('block-shield-controls');
    if (shBox) {
        const showSh = !!(block && target && !isBridge && !['heroImg', 'secondaryImg'].includes(target.key));
        shBox.classList.toggle('hidden', !showSh);
        if (showSh) {
            const cur = st.backdrop || 'auto';
            document.querySelectorAll('[data-block-shield]').forEach(btn => {
                const active = btn.getAttribute('data-block-shield') === cur;
                btn.classList.toggle('border-amber-500', active);
                btn.classList.toggle('text-amber-400', active);
            });
            const op = st.backdropOpacity !== undefined ? st.backdropOpacity : 0.62;
            const bl = st.backdropBlur !== undefined ? st.backdropBlur : 8;
            set('rng-shield-opacity', 'value', op);
            set('lbl-shield-opacity', 'textContent', Math.round(op * 100) + ' %');
            set('rng-shield-blur', 'value', bl);
            set('lbl-shield-blur', 'textContent', bl + ' px');
            set('rng-shield-opacity', 'disabled', cur === 'none');
            set('rng-shield-blur', 'disabled', cur !== 'frosted' && cur !== 'auto');
        }
    }
    const docShield = document.getElementById('select-photo-shield');
    if (docShield) docShield.value = state.photoTextShield || 'frosted';
}

function markSelectedCell() {
    const target = selectedTarget();
    document.querySelectorAll('.module-cell').forEach(cell => {
        const isCellSel = !!(target && !target.isBridge && pageOfElement(cell) === target.page && cell.getAttribute('data-mod-key') === target.key);
        cell.classList.toggle('is-selected', isCellSel);
        cell.querySelectorAll('.ed-editable-field[data-field]').forEach(el => {
            el.classList.toggle('is-active-field', isCellSel && !!target.field && el.getAttribute('data-field') === target.field);
        });
    });
    document.querySelectorAll('#social-continuity-layer .social-bridge-frame').forEach(el => {
        el.classList.toggle('is-selected', !!(target && target.isBridge && target.bridge && el.getAttribute('data-bridge-id') === target.bridge.id));
    });
}

function selectModule(page, key, extra = {}) {
    const bridgeId = extra && extra.bridgeId ? extra.bridgeId : null;
    const field = (extra && extra.field && isMultiFieldModule(key) && (BLOCK_TEXT_FIELD_META[key] || []).some(f => f.field === extra.field))
        ? extra.field
        : null;
    const panel = zineActive()
        ? `zine:${state.zine.cur}`
        : (typeof socialActive === 'function' && socialActive()
            ? `social:${state.social.cur}`
            : (typeof infographicActive === 'function' && infographicActive()
                ? `infog:${state.infographic.cur}`
                : null));
    const same = ui.selected && ui.selected.page === page && ui.selected.key === key && (ui.selected.bridgeId || null) === bridgeId && selectedTarget();
    ui.selected = { page, key, panel, bridgeId, field };
    if (!same) ui.typoScope = 'block';
    markSelectedCell();
    syncTypoControls();
}

function selectModuleField(field) {
    if (!ui.selected || ui.selected.bridgeId) return;
    const valid = (field && isMultiFieldModule(ui.selected.key) && (BLOCK_TEXT_FIELD_META[ui.selected.key] || []).some(f => f.field === field))
        ? field
        : null;
    ui.selected.field = valid;
    ui.typoScope = 'block';
    markSelectedCell();
    syncTypoControls();
}

function clearSelection() {
    if (!ui.selected) return;
    ui.selected = null;
    markSelectedCell();
    syncTypoControls();
}

function setTypoScope(scope) {
    ui.typoScope = scope === 'doc' ? 'doc' : 'block';
    syncTypoControls();
}

function setBlockFont(fontId) {
    if (fontId && fontId.startsWith('custom:') && typeof setBlockCustomFont === 'function') {
        const rest = fontId.slice('custom:'.length);
        const sep = rest.indexOf(':');
        const source = sep >= 0 ? rest.slice(0, sep) : 'system';
        const name = sep >= 0 ? rest.slice(sep + 1) : rest;
        setBlockCustomFont(name, source);
        return;
    }
    const target = blockScopeActive() ? selectedTarget() : null;
    if (!target || target.isBridge) return;
    const bucket = activeStyleBucket(target, false);
    const label = target.field ? `${moduleTag(target.key, target.page)} · ${fieldLabelOf(target.key, target.field)}` : moduleTag(target.key, target.page);
    if (fontId && BLOCK_FONT_CHOICES.some(f => f.id === fontId)) {
        const st = activeStyleBucket(target, true);
        st.font = fontId;
        delete st.fontFamily;
        delete st.fontSource;
        delete st.fontFallback;
    } else if (bucket) {
        delete bucket.font;
        delete bucket.fontFamily;
        delete bucket.fontSource;
        delete bucket.fontFallback;
        pruneBlockStyle(target.mod);
    }
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
    showToast(fontId ? `${label}: ${BLOCK_FONT_CHOICES.find(f => f.id === fontId).name}` : `${label}: tipografía del estilo general`);
}

function resetBlockStyle() {
    const target = selectedTarget();
    if (!target || target.isBridge) return;
    if (target.field && target.mod.fieldStyles && target.mod.fieldStyles[target.field]) {
        const fld = fieldLabelOf(target.key, target.field);
        delete target.mod.fieldStyles[target.field];
        pruneBlockStyle(target.mod);
        syncTypoControls();
        saveStateToLocalStorage();
        renderA4Page();
        renderInspectorList();
        showToast(`${moduleTag(target.key, target.page)} · ${fld}: vuelve al estilo del bloque`);
        return;
    }
    if (!target.mod.style && !target.mod.fieldStyles && !target.mod.crop) return;
    delete target.mod.style;
    delete target.mod.fieldStyles;
    delete target.mod.crop;
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
    showToast(`${moduleTag(target.key, target.page)}: vuelve a los ajustes del documento`);
}

// ---- Encuadre de fotografía (crop) y color/relleno por bloque ----------------------------------
function setBlockCrop(axis, value) {
    const target = selectedTarget();
    if (!target || (target.key !== 'heroImg' && target.key !== 'secondaryImg')) return;
    const prev = target.mod.crop || { x: 50, y: 50, zoom: 1 };
    const next = { x: prev.x ?? 50, y: prev.y ?? 50, zoom: prev.zoom ?? 1 };
    const v = parseFloat(value);
    if (!Number.isFinite(v)) return;
    if (axis === 'x') next.x = Math.max(0, Math.min(100, Math.round(v)));
    else if (axis === 'y') next.y = Math.max(0, Math.min(100, Math.round(v)));
    else if (axis === 'zoom') next.zoom = Math.max(1, Math.min(3, Math.round(v * 20) / 20));
    if (next.x === 50 && next.y === 50 && next.zoom === 1) delete target.mod.crop;
    else target.mod.crop = next;
    if (typeof populateBlockFontSelect === 'function') populateBlockFontSelect();
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
}

function setCropPreset(x, y) {
    const target = selectedTarget();
    if (!target || (target.key !== 'heroImg' && target.key !== 'secondaryImg')) return;
    const zoom = (target.mod.crop && target.mod.crop.zoom) || 1;
    if (x === 50 && y === 50 && zoom === 1) delete target.mod.crop;
    else target.mod.crop = { x, y, zoom };
    if (typeof populateBlockFontSelect === 'function') populateBlockFontSelect();
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
}

function resetBlockCrop() {
    const target = selectedTarget();
    if (!target || !target.mod.crop) return;
    delete target.mod.crop;
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
    showToast(`${moduleTag(target.key, target.page)}: encuadre restablecido`);
}

function setBlockColorStyle(patch) {
    if (ui.inlineSel && ui.inlineSel.end > ui.inlineSel.start && patch.pad === undefined && (patch.fg !== undefined || patch.bg !== undefined)) {
        const inlinePatch = {};
        if (patch.fg !== undefined) inlinePatch.fg = patch.fg;
        if (patch.bg !== undefined) inlinePatch.bg = patch.bg;
        if (applyInlineSelectionFormat(inlinePatch, ui.inlineSel)) return;
    }
    const target = blockScopeActive() ? selectedTarget() : null;
    if (!target || target.isBridge) return;
    const st = activeStyleBucket(target, true);
    if (patch.bg !== undefined) {
        if (patch.bg === null) delete st.bg;
        else { const hex = normalizeHex(patch.bg); if (hex) st.bg = hex; }
    }
    if (patch.fg !== undefined) {
        if (patch.fg === null) delete st.fg;
        else { const hex = normalizeHex(patch.fg); if (hex) st.fg = hex; }
    }
    if (patch.pad !== undefined) {
        const pad = Math.max(0, Math.min(24, Math.round(Number(patch.pad) || 0)));
        if (pad === 0) delete st.pad;
        else st.pad = pad;
    }
    pruneBlockStyle(target.mod);
    if (typeof populateBlockFontSelect === 'function') populateBlockFontSelect();
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
}

function resetBlockColors() {
    const target = blockScopeActive() ? selectedTarget() : null;
    if (!target || target.isBridge) return;
    const bucket = activeStyleBucket(target, false);
    if (!bucket) return;
    delete bucket.bg;
    delete bucket.fg;
    delete bucket.pad;
    pruneBlockStyle(target.mod);
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
    const label = target.field ? `${moduleTag(target.key, target.page)} · ${fieldLabelOf(target.key, target.field)}` : moduleTag(target.key, target.page);
    showToast(`${label}: color y relleno restablecidos`);
}

function applyBlockColorPreset(preset) {
    const target = blockScopeActive() ? selectedTarget() : null;
    if (!target) return;
    const light = typeof paperIsLight === 'function' ? paperIsLight() : true;
    const accent = normalizeHex(state.accentColor) || '#f59e0b';
    const [ar, ag, ab] = typeof hexToRgbArray === 'function' ? hexToRgbArray(accent) : [245, 158, 11];
    const accentFg = (0.299 * ar + 0.587 * ag + 0.114 * ab) / 255 >= 0.55 ? '#18181b' : '#ffffff';
    if (preset === 'invert') setBlockColorStyle({ bg: light ? '#18181b' : '#f4f4f5', fg: light ? '#fafafa' : '#18181b', pad: 8 });
    else if (preset === 'accent') setBlockColorStyle({ bg: accent, fg: accentFg, pad: 8 });
    else if (preset === 'subtle') setBlockColorStyle({ bg: light ? '#f4f4f5' : '#27272a', fg: light ? '#18181b' : '#fafafa', pad: 8 });
}

// ---- Editor unificado de texto y estilo (compacto, con 2 mini-pestañas) --------------------------
const BLOCK_TEXT_FIELD_META = {
    masthead: [{ field: 'pub', label: 'Publicación' }, { field: 'issue', label: 'Edición' }, { field: 'date', label: 'Fecha' }, { field: 'meta', label: 'Meta' }],
    headline: [{ field: 'text', label: 'Titular', multi: true, rows: 2 }],
    deck: [{ field: 'kicker', label: 'Volanta / Kicker' }, { field: 'text', label: 'Bajada', multi: true, rows: 3 }],
    body1: [{ field: 'text', label: 'Cuerpo de texto', multi: true, rows: 4 }],
    quote: [{ field: 'text', label: 'Cita', multi: true, rows: 2 }, { field: 'author', label: 'Autor' }],
    colophon: [{ field: 'title', label: 'Título' }, { field: 'text', label: 'Texto / Fuentes', multi: true, rows: 3 }],
    heroImg: [{ field: 'caption', label: 'Epígrafe de foto' }],
    secondaryImg: [{ field: 'caption', label: 'Epígrafe de foto' }],
    kpiStrip: [{ field: 'title', label: 'Título de KPIs' }],
    chartPrimary: [{ field: 'title', label: 'Título de gráfico' }, { field: 'subtitle', label: 'Subtítulo' }, { field: 'note', label: 'Nota / fuente', multi: true, rows: 2 }],
    chartSecondary: [{ field: 'title', label: 'Título de gráfico' }, { field: 'subtitle', label: 'Subtítulo' }, { field: 'note', label: 'Nota / fuente', multi: true, rows: 2 }],
    dataTimeline: [{ field: 'title', label: 'Título de secuencia' }]
};

const TEXT_ROLE_SELECTOR = {
    headline: '[data-fit-role="headline"]',
    deck: '[data-fit-role="deck-copy"]',
    body1: '[data-fit-role="body-copy"]',
    quote: '[data-fit-role="quote-copy"]',
    colophon: '[data-fit-role="colophon-copy"]',
    masthead: '.ed-masthead-pub'
};

function switchTextCardTab(tab) {
    const isText = tab !== 'space';
    const pText = document.getElementById('tcard-pane-text');
    const pSpace = document.getElementById('tcard-pane-space');
    const tText = document.getElementById('tcard-tab-text');
    const tSpace = document.getElementById('tcard-tab-space');
    if (pText) pText.classList.toggle('hidden', !isText);
    if (pSpace) pSpace.classList.toggle('hidden', isText);
    const ON = 'py-1 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/40 text-[10px] font-semibold';
    const OFF = 'py-1 rounded-md text-zinc-400 hover:text-zinc-200 border border-transparent text-[10px] font-medium';
    if (tText) tText.className = isText ? ON : OFF;
    if (tSpace) tSpace.className = isText ? OFF : ON;
}

function visibleEditableBlocks() {
    const out = [];
    activePages().forEach(page => {
        const slots = pageData(page).currentSlots || {};
        Object.keys(slots).forEach(key => {
            if (!slots[key]) return;
            out.push({ page, key, label: moduleTag(key, page) });
        });
    });
    return out;
}

function syncModulePickerOptions(target) {
    const sel = document.getElementById('scope-module-select');
    if (!sel) return;
    const list = visibleEditableBlocks();
    const curVal = target && !target.isBridge ? `${target.page}:${target.key}` : '';
    const html = '<option value="">Elegir bloque de la hoja…</option>' +
        list.map(it => `<option value="${it.page}:${it.key}">${escapeHtml(it.label)}</option>`).join('');
    if (sel.innerHTML !== html) sel.innerHTML = html;
    sel.value = curVal;
}

function selectModuleFromPicker(value) {
    if (!value) { clearSelection(); return; }
    const [page, key] = value.split(':');
    if (!page || !key) return;
    selectModule(page, key);
    if (typeof locateModule === 'function') locateModule(key, page);
}

function measuredBlockFontSize(page, key, field = null) {
    const sheet = pageEl(page, 'sheet');
    if (!sheet) return 14;
    const cell = sheet.querySelector(`.module-cell[data-mod-key="${key}"]`);
    if (!cell) return 14;
    let node = field ? cell.querySelector(`.ed-editable-field[data-field="${field}"]`) : null;
    if (!node && key === 'masthead') node = cell.querySelector('[data-fit-role="vertical-pub"]') || cell.querySelector('.ed-masthead-pub');
    if (!node && (key === 'heroImg' || key === 'secondaryImg')) node = cell.querySelector('[data-field="caption"]');
    if (!node && ['chartPrimary', 'chartSecondary', 'kpiStrip', 'dataTimeline'].includes(key)) node = cell.querySelector('[data-field="title"]');
    if (!node) {
        const sel = TEXT_ROLE_SELECTOR[key];
        node = (sel && cell.querySelector(sel)) || cell;
    }
    return parseFloat(getComputedStyle(node).fontSize) || 14;
}

const PILL_ON = 'px-2 py-0.5 rounded-full border border-amber-500 bg-amber-500/20 text-amber-300 text-[9.5px] font-semibold whitespace-nowrap';
const PILL_OFF = 'px-2 py-0.5 rounded-full border border-bordercol bg-zinc-900 text-zinc-400 hover:text-zinc-200 text-[9.5px] font-medium whitespace-nowrap';

function syncEditorScopePills(host, target) {
    host.querySelectorAll('[data-field-pill]').forEach(btn => {
        const pillField = btn.getAttribute('data-field-pill') || null;
        const active = (target.field || null) === pillField;
        btn.className = active ? PILL_ON : PILL_OFF;
    });
}

function renderBlockTextEditor(target) {
    const host = document.getElementById('block-text-editor');
    if (!host) return;
    const targetId = target ? `${target.page}:${target.key}` : '';
    if (host.contains(document.activeElement) && document.activeElement.getAttribute('data-edit-target') === targetId) {
        if (target && !target.isBridge) syncEditorScopePills(host, target);
        return; // no sobreescribir el textarea mientras la persona escribe
    }
    if (!target || target.isBridge) {
        const chips = visibleEditableBlocks().filter(b => !['heroImg', 'secondaryImg'].includes(b.key)).slice(0, 6);
        host.innerHTML = `<div class="rounded-lg border border-dashed border-zinc-700 bg-zinc-950/60 p-2 space-y-1.5">
            <p class="text-[10px] text-zinc-400 leading-snug">Elige un bloque para editar su texto aquí mismo o cambiar tamaño, color y formato:</p>
            <div class="flex flex-wrap gap-1">${chips.map(b => `<button type="button" onclick="selectModuleFromPicker('${b.page}:${b.key}')" class="px-2 py-0.5 rounded bg-zinc-800 hover:bg-amber-500 hover:text-black text-[10px] text-zinc-200 transition-colors">${escapeHtml(b.label)}</button>`).join('')}</div>
        </div>`;
        return;
    }
    const fields = BLOCK_TEXT_FIELD_META[target.key] || [];
    const multi = isMultiFieldModule(target.key);
    const isInfogDataMod = ['kpiStrip', 'chartPrimary', 'chartSecondary', 'dataTimeline'].includes(target.key);
    const scopeBar = multi
        ? `<div class="flex flex-wrap items-center gap-1 pb-1 border-b border-zinc-800/80 mb-1">` +
          `<button type="button" data-field-pill="" onclick="selectModuleField(null)" class="${!target.field ? PILL_ON : PILL_OFF}">Todo el bloque</button>` +
          fields.map(f => {
              const hasSub = !!(target.mod.fieldStyles && target.mod.fieldStyles[f.field] && Object.keys(target.mod.fieldStyles[f.field]).length);
              return `<button type="button" data-field-pill="${f.field}" onclick="selectModuleField('${f.field}')" class="${target.field === f.field ? PILL_ON : PILL_OFF}">${escapeHtml(f.label)}${hasSub ? ' •' : ''}</button>`;
          }).join('') +
          `</div>`
        : '';
    const inputs = fields.map(f => {
        const val = target.mod[f.field] || '';
        const rows = f.rows || (val.includes('\n') ? Math.min(4, val.split('\n').length + 1) : 1);
        const focusAttr = multi ? ` onfocus="if(selectedTarget() && selectedTarget().field !== '${f.field}') selectModuleField('${f.field}')"` : '';
        const common = `data-edit-target="${targetId}" data-edit-field="${f.field}"${focusAttr} oninput="onSidebarTextInput('${target.page}','${target.key}','${f.field}',this.value)" class="w-full bg-zinc-950 border border-bordercol rounded-md px-2 py-1 text-[11px] text-zinc-100 outline-none focus:border-amber-500 resize-y leading-snug"`;
        return `<label class="block space-y-0.5"><span class="text-[9.5px] font-mono uppercase tracking-wide text-zinc-400">${escapeHtml(f.label)}</span><textarea rows="${rows}" ${common}>${escapeHtml(val)}</textarea></label>`;
    }).join('');
    const dataBtn = isInfogDataMod
        ? `<button type="button" onclick="focusInfographicDataEditor()" class="w-full py-1 rounded-md border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 text-[10px] font-semibold"><i class="fa-solid fa-table-list mr-1"></i>Editar datos y series del gráfico</button>`
        : '';
    host.innerHTML = scopeBar + inputs + dataBtn;
}

function onSidebarTextInput(page, key, field, value) {
    const rec = pageData(page);
    const mod = rec && rec.modules ? rec.modules[key] : null;
    if (!mod) return;
    const oldText = typeof mod[field] === 'string' ? mod[field] : '';
    const nextText = normalizeEditableText(value).slice(0, 20000);
    if (mod.rich && Array.isArray(mod.rich[field]) && mod.rich[field].length && typeof rebaseRichRuns === 'function') {
        const rebased = rebaseRichRuns(oldText, nextText, mod.rich[field]);
        if (rebased.length) mod.rich[field] = rebased;
        else {
            delete mod.rich[field];
            if (!Object.keys(mod.rich).length) delete mod.rich;
        }
    }
    mod[field] = nextText;
    mod.customEdited = true;
    saveStateToLocalStorage();
    renderA4Page();
    updateQualityInspector();
}

function setBlockTextStyle(patch) {
    const target = blockScopeActive() ? selectedTarget() : null;
    if (!target || target.isBridge) return;
    const st = activeStyleBucket(target, true);
    const assign = (k, val, clearIf) => {
        if (!(k in patch)) return;
        if (val === null || val === undefined || clearIf) delete st[k];
        else st[k] = val;
    };
    if ('size' in patch) {
        const s = patch.size === null ? null : Math.max(6, Math.min(96, Math.round(Number(patch.size) * 2) / 2));
        assign('size', s, !Number.isFinite(s));
    }
    if ('lineHeight' in patch) {
        const lh = patch.lineHeight === null ? null : Math.max(0.8, Math.min(2.2, Math.round(Number(patch.lineHeight) * 100) / 100));
        assign('lineHeight', lh, !Number.isFinite(lh));
    }
    if ('weight' in patch) {
        const w = patch.weight === null ? null : Number(patch.weight);
        assign('weight', w, ![300, 400, 500, 600, 700, 800, 900].includes(w));
    }
    if ('italic' in patch) assign('italic', patch.italic, patch.italic === null);
    if ('underline' in patch) assign('underline', !!patch.underline, !patch.underline);
    if ('strike' in patch) assign('strike', !!patch.strike, !patch.strike);
    if ('border' in patch) assign('border', !!patch.border, !patch.border);
    if ('transform' in patch) {
        assign('transform', patch.transform, !['uppercase', 'lowercase', 'capitalize'].includes(patch.transform));
    }
    if ('radius' in patch) {
        const r = Math.max(0, Math.min(16, Math.round(Number(patch.radius) || 0)));
        assign('radius', r, r === 0);
    }
    if ('columns' in patch) {
        const c = patch.columns === null ? null : Math.round(Number(patch.columns));
        assign('columns', c, ![1, 2, 3].includes(c));
    }
    if ('columnGap' in patch) {
        const g = patch.columnGap === null ? null : Math.max(6, Math.min(32, Math.round(Number(patch.columnGap))));
        assign('columnGap', g, !Number.isFinite(g));
    }
    if ('backdrop' in patch) {
        const allowed = typeof BLOCK_BACKDROPS !== 'undefined' ? BLOCK_BACKDROPS : ['auto'];
        assign('backdrop', patch.backdrop, !allowed.includes(patch.backdrop) || patch.backdrop === 'auto');
    }
    if ('backdropOpacity' in patch) {
        const o = patch.backdropOpacity === null ? null : Math.max(0.15, Math.min(0.98, Math.round(Number(patch.backdropOpacity) * 100) / 100));
        assign('backdropOpacity', o, !Number.isFinite(o));
    }
    if ('backdropBlur' in patch) {
        const b = patch.backdropBlur === null ? null : Math.max(0, Math.min(20, Math.round(Number(patch.backdropBlur))));
        assign('backdropBlur', b, !Number.isFinite(b));
    }
    pruneBlockStyle(target.mod);
    if (typeof populateBlockFontSelect === 'function') populateBlockFontSelect();
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
}

function nudgeBlockFontSize(delta) {
    const target = blockScopeActive() ? selectedTarget() : null;
    if (!target || target.isBridge) return;
    const view = activeStyleView(target);
    const base = view.size !== undefined
        ? view.size
        : Math.round(measuredBlockFontSize(target.page, target.key, target.field));
    setBlockTextStyle({ size: Math.max(6, Math.min(96, base + delta)) });
}

function toggleBlockTextFlag(flag) {
    if (ui.inlineSel && ui.inlineSel.end > ui.inlineSel.start && ['bold', 'italic', 'underline', 'strike'].includes(flag)) {
        const map = { bold: 'b', italic: 'i', underline: 'u', strike: 'strike' };
        applyInlineSelectionFormat({ [map[flag]]: 'toggle' }, ui.inlineSel);
        return;
    }
    const target = blockScopeActive() ? selectedTarget() : null;
    if (!target || target.isBridge) return;
    const st = activeStyleView(target);
    if (flag === 'bold') {
        const isBold = st.weight !== undefined && st.weight >= 700;
        setBlockTextStyle({ weight: isBold ? 400 : 700 });
    } else if (flag === 'italic') {
        setBlockTextStyle({ italic: st.italic === true ? false : true });
    } else if (flag === 'underline') {
        setBlockTextStyle({ underline: !st.underline });
    } else if (flag === 'strike') {
        setBlockTextStyle({ strike: !st.strike });
    }
}

// ---- Formato inline por selección de texto (mini-barra flotante #inline-format-toolbar) --------
function plainOffsetBeforePoint(root, container, offset) {
    const range = document.createRange();
    range.setStart(root, 0);
    try {
        range.setEnd(container, offset);
    } catch (e) {
        return 0;
    }
    let count = 0;
    const walk = (node) => {
        if (!range.intersectsNode(node)) return false;
        if (node.nodeType === 3) {
            const raw = node.nodeValue || '';
            const end = node === container ? offset : raw.length;
            for (let i = 0; i < end; i++) {
                const ch = raw[i];
                if (ch === '\u00ad') continue;
                count++;
            }
            return node === container;
        }
        if (node.nodeType !== 1) return false;
        if (node.tagName === 'BR') {
            if (node === container) return true;
            count++;
            return false;
        }
        if (node === container) {
            const children = Array.from(node.childNodes).slice(0, offset);
            for (const ch of children) walk(ch);
            return true;
        }
        for (const ch of Array.from(node.childNodes)) {
            if (walk(ch)) return true;
        }
        return false;
    };
    walk(root);
    return count;
}

function captureInlineSelectionForElement(el) {
    if (!el || !el.closest || !el.hasAttribute || !el.hasAttribute('data-field')) return null;
    const cell = el.closest('.module-cell');
    if (!cell || !cell.closest('#a4-sheet, #spread-left-page')) return null;
    const sel = window.getSelection && window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    if (!el.contains(range.startContainer) || !el.contains(range.endContainer)) return null;
    const rawStart = plainOffsetBeforePoint(el, range.startContainer, range.startOffset);
    const rawEnd = plainOffsetBeforePoint(el, range.endContainer, range.endOffset);
    const start = Math.min(rawStart, rawEnd);
    const end = Math.max(rawStart, rawEnd);
    if (end <= start) return null;
    const rect = range.getBoundingClientRect();
    return {
        page: pageOfElement(cell),
        key: cell.getAttribute('data-mod-key'),
        field: el.getAttribute('data-field'),
        start,
        end,
        rect
    };
}

function restorePlainSelection(root, start, end) {
    if (!root || typeof document.createRange !== 'function') return null;
    let pos = 0;
    let sNode = null, sOff = 0, eNode = null, eOff = 0;
    const walk = (node) => {
        if (eNode) return;
        if (node.nodeType === 3) {
            const raw = node.nodeValue || '';
            for (let i = 0; i < raw.length; i++) {
                const ch = raw[i];
                if (ch === '\u00ad') continue;
                if (!sNode && pos === start) { sNode = node; sOff = i; }
                pos++;
                if (!eNode && pos === end) { eNode = node; eOff = i + 1; return; }
            }
            return;
        }
        if (node.nodeType !== 1) return;
        if (node.tagName === 'BR') {
            if (!sNode && pos === start && node.parentNode) {
                sNode = node.parentNode;
                sOff = Array.prototype.indexOf.call(node.parentNode.childNodes, node);
            }
            pos++;
            if (!eNode && pos === end && node.parentNode) {
                eNode = node.parentNode;
                eOff = Array.prototype.indexOf.call(node.parentNode.childNodes, node) + 1;
            }
            return;
        }
        for (const ch of Array.from(node.childNodes)) {
            walk(ch);
            if (eNode) return;
        }
    };
    walk(root);
    if (!sNode || !eNode) return null;
    try {
        const range = document.createRange();
        range.setStart(sNode, sOff);
        range.setEnd(eNode, eOff);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(range);
        return range;
    } catch (e) {
        return null;
    }
}

function hideInlineFormatToolbar() {
    const bar = document.getElementById('inline-format-toolbar');
    if (bar) bar.classList.add('hidden');
}

function showInlineFormatToolbar(info) {
    const bar = document.getElementById('inline-format-toolbar');
    if (!bar || !info || !info.rect) return;
    bar.classList.remove('hidden');
    const r = info.rect;
    const bw = bar.offsetWidth || 260;
    const bh = bar.offsetHeight || 34;
    const left = Math.max(8, Math.min(window.innerWidth - bw - 8, r.left + r.width / 2 - bw / 2));
    const top = r.top - bh - 8 >= 8 ? r.top - bh - 8 : Math.min(window.innerHeight - bh - 8, r.bottom + 8);
    bar.style.left = Math.round(left) + 'px';
    bar.style.top = Math.round(top) + 'px';
}

/** El selector de color nativo roba el foco y colapsa la selección: se guarda y se aplica al confirmar el color. */
function inlinePickerStart() {
    if (ui.inlineSel) ui.inlinePickerSel = Object.assign({}, ui.inlineSel);
    ui.inlineColorPicking = true;
}

function inlinePickerApply(prop, value) {
    const info = ui.inlinePickerSel;
    ui.inlineColorPicking = false;
    ui.inlinePickerSel = null;
    if (!info || !/^#[0-9a-f]{6}$/i.test(value)) return;
    applyInlineSelectionFormat({ [prop]: value }, info);
}

function updateInlineFormatToolbar() {
    if (ui.inlineColorPicking) return;
    const sel = window.getSelection && window.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) {
        ui.inlineSel = null;
        hideInlineFormatToolbar();
        return;
    }
    const anchor = sel.anchorNode && sel.anchorNode.nodeType === 1 ? sel.anchorNode : (sel.anchorNode && sel.anchorNode.parentElement);
    const el = anchor && anchor.closest ? anchor.closest('.ed-editable-field[data-field]') : null;
    if (!el || !el.closest('#a4-sheet, #spread-left-page')) {
        ui.inlineSel = null;
        hideInlineFormatToolbar();
        return;
    }
    const info = captureInlineSelectionForElement(el);
    if (!info) {
        ui.inlineSel = null;
        hideInlineFormatToolbar();
        return;
    }
    ui.inlineSel = info;
    showInlineFormatToolbar(info);
}

function applyInlineSelectionFormat(patch, explicitInfo = null) {
    const info = explicitInfo || ui.inlineSel;
    if (!info || info.end <= info.start) return false;
    const sheet = pageEl(info.page, 'sheet');
    const el = sheet && sheet.querySelector(`.module-cell[data-mod-key="${info.key}"] .ed-editable-field[data-field="${info.field}"]`);
    const mod = pageData(info.page).modules[info.key];
    if (!el || !mod || typeof applyInlineFormatToRuns !== 'function') return false;

    const extracted = extractPlainAndRunsFromElement(el);
    const nextRuns = applyInlineFormatToRuns(extracted.runs, extracted.text.length, info.start, info.end, patch);
    mod[info.field] = extracted.text;
    if (nextRuns.length) {
        mod.rich = mod.rich || {};
        mod.rich[info.field] = nextRuns;
    } else if (mod.rich && mod.rich[info.field]) {
        delete mod.rich[info.field];
        if (!Object.keys(mod.rich).length) delete mod.rich;
    }
    mod.customEdited = true;
    // El campo viejo se destruye al renderizar: su onblur reextraería el DOM sin el formato nuevo y lo borraría.
    el.onblur = null;
    el.removeAttribute('onblur');
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();

    const newSheet = pageEl(info.page, 'sheet');
    const newEl = newSheet && newSheet.querySelector(`.module-cell[data-mod-key="${info.key}"] .ed-editable-field[data-field="${info.field}"]`);
    if (newEl) {
        newEl.focus({ preventScroll: true });
        const restored = restorePlainSelection(newEl, info.start, Math.min(extracted.text.length, info.end));
        if (restored) {
            const nextInfo = Object.assign({}, info, { rect: restored.getBoundingClientRect() });
            ui.inlineSel = nextInfo;
            showInlineFormatToolbar(nextInfo);
            return true;
        }
    }
    ui.inlineSel = null;
    hideInlineFormatToolbar();
    return true;
}

function toggleBlockTransform(mode) {
    const target = blockScopeActive() ? selectedTarget() : null;
    if (!target || target.isBridge) return;
    const cur = activeStyleView(target).transform;
    setBlockTextStyle({ transform: cur === mode ? null : mode });
}

function setupBlockSelection() {
    const fontSelect = document.getElementById('select-block-font');
    if (fontSelect && !fontSelect.options.length) {
        if (typeof populateBlockFontSelect === 'function') populateBlockFontSelect();
        else fontSelect.innerHTML = '<option value="">Del estilo general</option>' + BLOCK_FONT_CHOICES.map(f => `<option value="${f.id}">${f.name} · ${f.kind}</option>`).join('');
    }
    const selectFromEl = (el) => {
        if (!el || !el.closest) return false;
        const cell = el.closest('.module-cell');
        if (cell && cell.closest('#a4-sheet, #spread-left-page')) {
            const key = cell.getAttribute('data-mod-key');
            const fieldEl = el.closest('.ed-editable-field[data-field]');
            const field = (fieldEl && cell.contains(fieldEl) && isMultiFieldModule(key))
                ? fieldEl.getAttribute('data-field')
                : null;
            selectModule(pageOfElement(cell), key, { field });
            return true;
        }
        return false;
    };
    // Clic en un bloque o subcampo: se selecciona sin re-renderizar (conserva foco y cursor).
    document.addEventListener('pointerdown', (e) => {
        const el = e.target;
        if (!el || !el.closest) return;
        if (selectFromEl(el)) return;
        const bridge = el.closest('.social-bridge-frame');
        if (bridge && bridge.closest('#a4-sheet')) {
            selectModule(bridge.getAttribute('data-bridge-page'), bridge.getAttribute('data-bridge-key'), { bridgeId: bridge.getAttribute('data-bridge-id') });
            return;
        }
        if (el.closest('#stage-scroll')) clearSelection();
    }, true);
    document.addEventListener('focusin', (e) => {
        const el = e.target;
        if (!el || !el.closest || !el.matches || !el.matches('.ed-editable-field[data-field]')) return;
        selectFromEl(el);
    });
    document.addEventListener('selectionchange', () => {
        if (window.__inlineSelTimer) clearTimeout(window.__inlineSelTimer);
        window.__inlineSelTimer = setTimeout(updateInlineFormatToolbar, 40);
    });
    document.addEventListener('pointerdown', (e) => {
        const t = e.target;
        if (t && t.closest && t.closest('#inline-format-toolbar')) return;
        ui.inlineColorPicking = false;
        ui.inlinePickerSel = null;
        if (!t || !t.closest || !t.closest('.ed-editable-field[data-field]')) {
            ui.inlineSel = null;
            hideInlineFormatToolbar();
        }
    });
}

/** Escudo de legibilidad general para los textos que caen sobre una foto. */
function setPhotoTextShield(value) {
    const allowed = typeof PHOTO_TEXT_SHIELDS !== 'undefined' ? PHOTO_TEXT_SHIELDS : ['frosted'];
    if (!allowed.includes(value)) return;
    state.photoTextShield = value;
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
}
