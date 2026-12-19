// Escenario: la hoja se compone siempre en un tamaño fijo (1 px = 1 pt) y la vista solo la escala.
// Pantalla, impresión y exportación comparten así exactamente la misma composición.

const PT_PER_MM = 72 / 25.4;
const SPINE_WIDTH = 8;
const FLOATING_BAR_SPACE = 76;
const ZINE_STRIP_SPACE = 96; // sitio arriba para la barra de páginas del fanzine
const view = { scale: 1, zoom: 1 }; // zoom: multiplicador sobre el ajuste a la ventana (1 = hoja entera visible)
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 6;
const ZOOM_STEP = 1.25;

function getSheetDesignSize(formatId = state.paperFormat) {
    const f = PAPER_FORMATS[formatId] || PAPER_FORMATS.a4;
    return { w: Math.round(f.wMm * PT_PER_MM), h: Math.round(f.hMm * PT_PER_MM) };
}

function getStageDesignSize() {
    const { w, h } = getSheetDesignSize();
    return { w: state.viewMode === 'spread' ? w * 2 + SPINE_WIDTH : w, h };
}

/** Ajusta el escenario al área disponible. Solo cambia el factor de vista; la composición no se toca. */
function layoutStage() {
    const area = document.getElementById('viewport-area');
    const box = document.getElementById('stage-box');
    const wrapper = document.getElementById('spread-wrapper');
    if (!area || !box || !wrapper) return;

    const sheet = getSheetDesignSize();
    const stage = getStageDesignSize();
    const root = document.documentElement.style;
    root.setProperty('--sheet-w', sheet.w + 'px');
    root.setProperty('--sheet-h', sheet.h + 'px');

    // Reserva sitio abajo para la barra flotante (salvo en presentación); se mide con los rellenos reales.
    const presenting = document.body.classList.contains('presenting');
    area.style.paddingBottom = presenting ? '' : FLOATING_BAR_SPACE + 'px';
    const hasTopStrip = !presenting && (zineActive() || (typeof magazineActive === 'function' && magazineActive()) || (typeof socialActive === 'function' && socialActive()) || (typeof infographicActive === 'function' && infographicActive()));
    area.style.paddingTop = hasTopStrip ? ZINE_STRIP_SPACE + 'px' : '';
    const cs = getComputedStyle(area);
    const padX = parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight);
    const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    const rulerX = state.showRulers && !presenting ? 28 : 0;
    const rulerY = state.showRulers && !presenting ? 22 : 0;
    const availW = Math.max(120, area.clientWidth - padX - rulerX);
    const availH = Math.max(120, area.clientHeight - padY - rulerY);
    const fit = Math.max(0.2, Math.min(presenting ? 6 : 2.5, availW / stage.w, availH / stage.h));
    if (presenting) view.zoom = 1;
    view.scale = fit * view.zoom;
    view.fit = fit;
    const uiScale = Math.max(0.06, Math.min(1.25, 1 / view.scale));
    root.setProperty('--ui-scale', uiScale.toFixed(4));
    // Con zoom la hoja se sale del área: el contenedor se desplaza y centra con «safe center» (no recorta el principio).
    const scroller = document.getElementById('stage-scroll');
    if (scroller) {
        const zoomed = view.zoom > 1.0001;
        scroller.style.overflow = zoomed ? 'auto' : 'hidden';
        scroller.style.justifyContent = zoomed ? 'safe center' : '';
        scroller.style.alignItems = zoomed ? 'safe center' : '';
    }
    syncZoomUI();

    box.style.width = Math.round(stage.w * view.scale) + 'px';
    box.style.height = Math.round(stage.h * view.scale) + 'px';
    wrapper.style.width = stage.w + 'px';
    wrapper.style.height = stage.h + 'px';
    wrapper.style.transform = `scale(${view.scale})`;

    updateRulersDimensions();
    renderBleedPreview();
    if (typeof renderSocialSafeOverlay === 'function') renderSocialSafeOverlay();
    if (typeof renderInfographicSafeOverlay === 'function') renderInfographicSafeOverlay();
}

// ---- Vista de sangrado y marcas de corte --------------------------------------------------------
function setBleedPreview(mm) {
    const allowed = [0, 3, 5];
    const next = allowed.includes(Number(mm)) ? Number(mm) : 0;
    ui.bleedPreview = next;
    renderBleedPreview();
    [0, 3, 5].forEach(v => {
        const b = document.getElementById(`btn-bleed-${v}`);
        if (b) {
            b.className = v === next
                ? 'py-1 rounded border border-amber-500 bg-amber-500/10 text-amber-400 font-semibold'
                : 'py-1 rounded border border-bordercol bg-zinc-900 text-zinc-400 hover:text-white';
        }
    });
    const hdr = document.getElementById('btn-bleed-preview');
    if (hdr) {
        hdr.classList.toggle('border-rose-500', next > 0);
        hdr.classList.toggle('text-rose-400', next > 0);
    }
    const lbl = document.getElementById('drawer-bleed-badge');
    if (lbl) lbl.textContent = next ? `${next} mm` : 'OFF';
}

function cycleBleedPreview() {
    const order = [0, 3, 5];
    const next = order[(order.indexOf(ui.bleedPreview || 0) + 1) % order.length];
    setBleedPreview(next);
    showToast(next ? `Marcas de corte y sangrado: ${next} mm` : 'Marcas de sangrado ocultas');
}

function renderBleedPreview() {
    const host = document.getElementById('bleed-marks-overlay');
    if (!host) return;
    const mm = ui.bleedPreview || 0;
    if (!mm) { host.innerHTML = ''; host.classList.add('hidden'); return; }
    host.classList.remove('hidden');
    const stage = getStageDesignSize();
    const sheet = getSheetDesignSize();
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;
    const pt = mm * PT_PER_MM;
    const ml = 12;
    const g = 3;
    const corners = [
        [-g, 0, -g - ml, 0], [0, -g, 0, -g - ml],
        [stage.w + g, 0, stage.w + g + ml, 0], [stage.w, -g, stage.w, -g - ml],
        [-g, stage.h, -g - ml, stage.h], [0, stage.h + g, 0, stage.h + g + ml],
        [stage.w + g, stage.h, stage.w + g + ml, stage.h], [stage.w, stage.h + g, stage.w, stage.h + g + ml]
    ];
    const spreadSpine = state.viewMode === 'spread'
        ? `<line x1="${sheet.w}" y1="-${pt}" x2="${sheet.w}" y2="${stage.h + pt}" stroke="#06b6d4" stroke-width="0.7" stroke-dasharray="3 3"/><line x1="${sheet.w + SPINE_WIDTH}" y1="-${pt}" x2="${sheet.w + SPINE_WIDTH}" y2="${stage.h + pt}" stroke="#06b6d4" stroke-width="0.7" stroke-dasharray="3 3"/>`
        : '';
    host.innerHTML = `<svg width="${stage.w}" height="${stage.h}" viewBox="0 0 ${stage.w} ${stage.h}" overflow="visible" class="block pointer-events-none">` +
        `<rect x="${-pt}" y="${-pt}" width="${stage.w + 2 * pt}" height="${stage.h + 2 * pt}" fill="none" stroke="rgba(244,63,94,0.85)" stroke-width="0.85" stroke-dasharray="4 3"/>` +
        `<rect x="0" y="0" width="${stage.w}" height="${stage.h}" fill="none" stroke="rgba(6,182,212,0.85)" stroke-width="0.8"/>` +
        spreadSpine +
        corners.map(([x1, y1, x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#fb7185" stroke-width="0.9"/>`).join('') +
        `<text x="2" y="${-pt - 4}" fill="#fda4af" font-size="7.5" font-family="JetBrains Mono, monospace">SANGRADO ${mm} MM · CORTE ${fmt.wMm}×${fmt.hMm} MM</text>` +
        `</svg>`;
}

// ---- Zoom ----------------------------------------------------------------------------------------------
function syncZoomUI() {
    const label = document.getElementById('zoom-label');
    if (label) label.textContent = Math.round(view.zoom * 100) + '%';
}

/**
 * Cambia el zoom (multiplicador del ajuste a la ventana). El punto bajo el cursor (o el centro) se queda donde estaba.
 * Solo toca la vista: la composición, el guardado y las exportaciones no cambian.
 */
function setZoom(next, clientX, clientY) {
    const zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, next));
    if (Math.abs(zoom - view.zoom) < 0.0001) return;
    const scroller = document.getElementById('stage-scroll');
    const box = document.getElementById('stage-box');
    if (!scroller || !box) return;
    const before = box.getBoundingClientRect();
    const sr = scroller.getBoundingClientRect();
    const px = clientX !== undefined ? clientX : sr.left + sr.width / 2;
    const py = clientY !== undefined ? clientY : sr.top + sr.height / 2;
    const ratio = zoom / view.zoom;
    const bx = px - before.left, by = py - before.top; // punto bajo el cursor, relativo a la hoja

    view.zoom = zoom;
    layoutStage();

    const after = box.getBoundingClientRect();
    scroller.scrollLeft += (after.left + bx * ratio) - px;
    scroller.scrollTop += (after.top + by * ratio) - py;
}

function zoomIn() { setZoom(view.zoom * ZOOM_STEP); }
function zoomOut() { setZoom(view.zoom / ZOOM_STEP); }
function zoomFit() {
    view.zoom = 1;
    layoutStage();
    const scroller = document.getElementById('stage-scroll');
    if (scroller) { scroller.scrollLeft = 0; scroller.scrollTop = 0; }
}

function setupZoomControls() {
    const scroller = document.getElementById('stage-scroll');
    if (!scroller) return;
    // Ctrl + rueda (y el pellizco del trackpad): zoom hacia el cursor. Sin Ctrl la rueda desplaza la hoja.
    scroller.addEventListener('wheel', (e) => {
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        setZoom(view.zoom * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY);
    }, { passive: false });
}

function setupStageObservers() {
    setupZoomControls();
    const area = document.getElementById('viewport-area');
    if (area && window.ResizeObserver) {
        new ResizeObserver(() => layoutStage()).observe(area);
    }
    window.addEventListener('resize', layoutStage);
    window.addEventListener('beforeprint', fitAllTextModules);
    window.addEventListener('afterprint', fitAllTextModules);
    // La métrica de las fuentes web cambia el ajuste de texto: se re-mide al cargarlas.
    if (document.fonts) {
        document.fonts.ready.then(() => { invalidateFontMetrics(); fitAllTextModules(); });
        document.fonts.addEventListener('loadingdone', () => { invalidateFontMetrics(); fitAllTextModules(); });
    }
}

// ---- Formato de papel ---------------------------------------------------------------------------
function applyPaperFormatToDom() {
    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;

    const badge = document.getElementById('paper-format-badge');
    if (badge) badge.innerText = fmt.name;
    const footer = document.getElementById('sidebar-format-footer');
    if (footer) footer.innerText = `100% Cobertura · ${fmt.name}`;
    const selHeader = document.getElementById('select-paper-format');
    if (selHeader) selHeader.value = state.paperFormat;
    const selDrawer = document.getElementById('drawer-select-paper-format');
    if (selDrawer) selDrawer.value = state.paperFormat;

    const hRatio = getSheetDesignSize().h / 842;
    const metaSize = Math.max(5.5, Math.min(10, 7.5 * Math.pow(hRatio, 0.34)));
    const metaSmSize = Math.max(5.0, Math.min(9.2, 7.0 * Math.pow(hRatio, 0.34)));
    const pubSize = Math.max(10.5, Math.min(22, 16 * Math.pow(hRatio, 0.42)));
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--ed-meta-size', metaSize.toFixed(2) + 'px');
    rootStyle.setProperty('--ed-meta-sm-size', metaSmSize.toFixed(2) + 'px');
    rootStyle.setProperty('--ed-pub-size', pubSize.toFixed(2) + 'px');

    let printStyle = document.getElementById('dynamic-print-paper-style');
    if (!printStyle) {
        printStyle = document.createElement('style');
        printStyle.id = 'dynamic-print-paper-style';
        document.head.appendChild(printStyle);
    }
    printStyle.textContent = `@page { size: ${fmt.wMm}mm ${fmt.hMm}mm; margin: 0; }`;

    if (typeof applyGridMetricsToDom === 'function') applyGridMetricsToDom(); // los márgenes del canon dependen del formato
    layoutStage();
}

function setPaperFormat(formatId) {
    if (zineActive()) { showToast('En el modo fanzine el formato es fijo (A7); sal del modo para cambiarlo'); applyPaperFormatToDom(); return; }
    if (typeof socialActive === 'function' && socialActive()) { showToast('En el modo Redes el formato se elige desde la barra superior (4:5 / 9:16)'); applyPaperFormatToDom(); return; }
    if (typeof infographicActive === 'function' && infographicActive()) { showToast('En el modo Infografía el formato se elige desde la barra superior'); applyPaperFormatToDom(); return; }
    const fmt = PAPER_FORMATS[formatId] || PAPER_FORMATS.a4;
    state.paperFormat = fmt.id;
    applyPaperFormatToDom();
    // El tamaño de la hoja cambia el cuerpo base: el ritmo vertical se rederiva (la línea base manda).
    deriveLeadingFromStep();
    syncRhythmUI();
    applyBaselineGrid(state.showBaselineGrid, false);
    renderA4Page();
    saveStateToLocalStorage();
    showToast(`Formato: ${fmt.label}`);
}

// ---- Reglas milimétricas ------------------------------------------------------------------------
function toggleRulers() {
    state.showRulers = !state.showRulers;
    applyRulers(state.showRulers, true);
    showToast(state.showRulers ? "Reglas milimétricas activas" : "Reglas ocultas");
}

function applyRulers(active, save = true) {
    const topRuler = document.getElementById('ruler-top-container');
    const leftRuler = document.getElementById('ruler-left-container');
    if (topRuler) topRuler.classList.toggle('hidden', !active);
    if (leftRuler) leftRuler.classList.toggle('hidden', !active);
    const btn = document.getElementById('btn-rulers-toggle');
    if (btn) {
        btn.classList.toggle('border-amber-500', active);
        btn.classList.toggle('text-amber-400', active);
    }
    const badge = document.getElementById('drawer-rulers-badge');
    if (badge) {
        badge.innerText = active ? "ON" : "OFF";
        badge.className = active ? "text-[9px] font-mono uppercase bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded" : "text-[9px] font-mono uppercase bg-zinc-800 px-1.5 py-0.5 rounded";
    }
    layoutStage();
    if (save) saveStateToLocalStorage();
}

let lastRulerKey = '';

function updateRulersDimensions() {
    if (!state.showRulers) return;
    const topBar = document.getElementById('ruler-top-bar');
    const leftContainer = document.getElementById('ruler-left-container');
    if (!topBar || !leftContainer) return;

    const fmt = PAPER_FORMATS[state.paperFormat] || PAPER_FORMATS.a4;
    const stage = getStageDesignSize();
    topBar.style.width = `${Math.round(stage.w * view.scale)}px`;
    leftContainer.style.height = `${Math.round(stage.h * view.scale)}px`;

    const isSpread = state.viewMode === 'spread';
    const maxW = isSpread ? fmt.wMm * 2 : fmt.wMm;
    const maxH = fmt.hMm;
    const key = `${maxW}|${maxH}`;
    if (key === lastRulerKey) return;
    lastRulerKey = key;

    const stepW = Math.round(maxW / 6);
    let topHtml = '';
    for (let w = 0; w < maxW; w += stepW) topHtml += `<span>${w}</span>`;
    topHtml += `<span>${maxW}mm</span>`;
    topBar.innerHTML = topHtml;

    const stepH = Math.round(maxH / 6);
    let leftHtml = '';
    for (let h = 0; h < maxH; h += stepH) leftHtml += `<span>${h}</span>`;
    leftHtml += `<span>${maxH}mm</span>`;
    leftContainer.innerHTML = leftHtml;
}

// ---- Doble pliego -------------------------------------------------------------------------------
function toggleSpreadView() {
    if (zineActive()) { showToast('El modo fanzine ya muestra una página cada vez; usa la barra de páginas'); return; }
    if (typeof magazineActive === 'function' && magazineActive()) { showToast('En modo revista los pliegos se cambian desde la barra de páginas'); return; }
    if (typeof socialActive === 'function' && socialActive()) { showToast('En el modo Redes cada placa se edita en formato único'); return; }
    if (typeof infographicActive === 'function' && infographicActive()) { toggleInfographicSpread(); return; }
    state.viewMode = state.viewMode === 'single' ? 'spread' : 'single';
    applySpreadMode(state.viewMode, true);
    showToast(state.viewMode === 'spread' ? "Modo Doble Pliego (Spread)" : "Página Individual");
}

function applySpreadMode(mode, save = true, render = true) {
    const isSpread = mode === 'spread';
    const leftPage = document.getElementById('spread-left-page');
    const spine = document.getElementById('spread-spine');
    const sheet = document.getElementById('a4-sheet');
    const wrapper = document.getElementById('spread-wrapper');
    const btn = document.getElementById('btn-spread-toggle');
    const lbl = document.getElementById('lbl-spread-view');
    const drawerBadge = document.getElementById('drawer-spread-badge');

    if (leftPage) leftPage.classList.toggle('hidden', !isSpread);
    if (spine) spine.classList.toggle('hidden', !isSpread);
    if (sheet) sheet.classList.toggle('spread-mode', isSpread);
    if (wrapper) wrapper.classList.toggle('spread-container-shadow', isSpread);

    if (btn) {
        btn.classList.toggle('border-emerald-500', isSpread);
        btn.classList.toggle('bg-emerald-500/10', isSpread);
        btn.classList.toggle('text-emerald-400', isSpread);
    }
    if (lbl) lbl.innerText = isSpread ? "Doble Pliego" : "Página Simple";
    if (drawerBadge) {
        drawerBadge.innerText = isSpread ? "Doble" : "Simple";
        drawerBadge.className = isSpread ? "text-[9px] font-mono uppercase bg-emerald-500/20 text-emerald-400 px-1.5 py-0.5 rounded" : "text-[9px] font-mono uppercase bg-zinc-800 px-1.5 py-0.5 rounded";
    }

    if (render) {
        layoutStage();
        renderA4Page();
        renderInspectorList();
    }
    if (typeof renderTemplatePicker === 'function') renderTemplatePicker();
    if (save) saveStateToLocalStorage();
}

// ---- Papel, candados, panel -----------------------------------------------------------------------
function applyPaperTheme() {
    const sheet = document.getElementById('a4-sheet');
    const leftPage = document.getElementById('spread-left-page');
    const dot = document.getElementById('paper-dot');
    const label = document.getElementById('paper-label');
    if (!sheet) return;

    const tone = paperTone();
    const isSpread = state.viewMode === 'spread';
    const spreadClass = isSpread ? 'spread-mode' : '';
    const snapClass = state.snapToBaseline ? 'snap-baseline-active' : '';
    const darkClass = tone.light ? '' : 'paper-black';

    sheet.className = `a4-canvas relative flex flex-col select-text overflow-hidden ${darkClass} ${spreadClass} ${snapClass}`;
    if (leftPage) {
        leftPage.className = `spread-left-page relative flex flex-col select-text overflow-hidden border-r border-zinc-300/40 ${darkClass} ${snapClass} ${isSpread ? '' : 'hidden'}`;
    }
    [sheet, leftPage].forEach(el => {
        if (!el) return;
        el.style.backgroundColor = tone.bg;
        el.style.color = tone.fg;
    });
    if (dot) {
        dot.className = 'w-3 h-3 rounded-full border border-zinc-400';
        dot.style.background = tone.bg;
    }
    if (label) label.innerText = 'Papel ' + tone.name;
    // El fondo de la retícula brutalista (los separadores) depende del papel.
    if (typeof applyGridMetricsToDom === 'function' && document.getElementById('editorial-grid')) applyGridMetricsToDom();
}

/** Recorre los papeles disponibles (tecla P). */
function togglePaperColor() {
    state.customPaperBg = null;
    const ids = Object.keys(PAPER_TONES);
    state.paperTheme = ids[(ids.indexOf(state.paperTheme) + 1) % ids.length];
    applyPaperTheme();
    renderPaletteControls();
    renderA4Page();
    saveStateToLocalStorage();
}

function toggleLockMode() {
    state.lockModeActive = !state.lockModeActive;
    const btn = document.getElementById('btn-lock-mode');
    if (btn) {
        btn.classList.toggle('border-amber-500', state.lockModeActive);
        btn.classList.toggle('text-amber-400', state.lockModeActive);
    }
    saveStateToLocalStorage();
    renderA4Page();
}

function toggleSettingsDrawer() {
    const drawer = document.getElementById('settings-drawer');
    if (drawer) drawer.classList.toggle('translate-x-full');
}

function switchPanelTab(tab) {
    ['typo', 'grid', 'content'].forEach(t => {
        const p = document.getElementById(`panel-${t}`);
        if (p) p.classList.toggle('hidden', t !== tab);
        const btn = document.getElementById(`ptab-${t}`);
        if (btn) {
            btn.className = t === tab
                ? "py-2.5 text-amber-500 border-b-2 border-amber-500"
                : "py-2.5 text-zinc-400 hover:text-zinc-200";
        }
    });
}
