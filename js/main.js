// Arranque: sincroniza toda la interfaz desde el estado y conecta observadores.

function setControl(id, prop, value) {
    const el = document.getElementById(id);
    if (el) el[prop] = value;
}

/**
 * Lleva el estado completo a la interfaz y renderiza una sola vez.
 * Se usa al cargar, al importar un proyecto y al deshacer/rehacer (no cambia la composición).
 */
function applyAllFromState() {
    ensureMatrixFor(state.gridFamily);
    state.baselineStep = clampStep(state.baselineStep);
    deriveLeadingFromStep();

    setControl('select-font-pair', 'value', state.fontPair);
    setControl('rng-tracking', 'value', state.tracking);
    setControl('rng-wordspace', 'value', state.wordSpacing);
    setControl('chk-hyphens', 'checked', state.hyphens);
    setControl('chk-balance', 'checked', state.balance);
    setControl('chk-dropcap', 'checked', state.dropCap);
    setControl('select-dropcap-style', 'value', state.dropCap ? (state.dropCapStyle || 'auto') : 'none');
    if (typeof syncDropCapUI === 'function') syncDropCapUI();
    setControl('rng-gap', 'value', state.gap);
    setControl('rng-margin', 'value', state.margin);
    setControl('select-editorial-theme', 'value', state.currentTheme);

    const themeBadge = document.getElementById('theme-badge');
    if (themeBadge && EDITORIAL_THEMES[state.currentTheme]) themeBadge.innerText = EDITORIAL_THEMES[state.currentTheme].badge;

    const btnLock = document.getElementById('btn-lock-mode');
    if (btnLock) {
        btnLock.classList.toggle('border-amber-500', state.lockModeActive);
        btnLock.classList.toggle('text-amber-400', state.lockModeActive);
    }

    syncTypographyLabels();
    syncAlignmentButtons();
    syncTypoControls();
    syncMatrixButtons();
    applyPaperTheme();
    applyGridMetricsToDom();
    updateGridFamilyUI();
    applyPaperFormatToDom();
    syncRhythmUI();
    syncSubgridButton();
    applyAccentColor(state.accentColor, state.accentName, false);
    applyImageFilter(state.imageFilter, false);
    renderPaletteControls();
    applyBaselineGrid(state.showBaselineGrid, false);
    applyRulers(state.showRulers, false);
    if (zineActive() || (typeof socialActive === 'function' && socialActive())) {
        state.viewMode = 'single';
    } else if (typeof magazineActive === 'function' && magazineActive()) {
        const s = typeof magCurrentSpread === 'function' ? magCurrentSpread() : null;
        state.viewMode = (s && s.left !== null) ? 'spread' : 'single';
    } else if (typeof infographicActive === 'function' && infographicActive() && typeof ensureInfographicSpreadSync === 'function') {
        ensureInfographicSpreadSync();
    }
    applySpreadMode(state.viewMode, false, false);
    applyGuidesVisibility();

    renderA4Page();
    renderInspectorList();
    renderFavoritesList();
    renderImageCredits();
    syncZineUI();
    if (typeof syncMagazineUI === 'function') syncMagazineUI();
    if (typeof syncSocialUI === 'function') syncSocialUI();
    if (typeof syncInfographicUI === 'function') syncInfographicUI();
    if (typeof syncAbUI === 'function') syncAbUI();
    if (typeof syncRisoUI === 'function') syncRisoUI();
    if (typeof syncOverprintUI === 'function') syncOverprintUI();
    if (typeof syncChameleonUI === 'function') syncChameleonUI();
    if (typeof syncSequencerUI === 'function') syncSequencerUI();
    if (typeof applyEditorTextureClasses === 'function') applyEditorTextureClasses();
    if (typeof syncTextureUI === 'function') syncTextureUI();
    if (typeof syncFontSystemUI === 'function') syncFontSystemUI();
    if (typeof populateBlockFontSelect === 'function') populateBlockFontSelect();
    if (typeof renderTemplatePicker === 'function') renderTemplatePicker();
    layoutStage();
}

// DOMContentLoaded (no 'load'): la interfaz aparece sin esperar a fuentes e imágenes; el texto se reajusta al cargarlas.
document.addEventListener('DOMContentLoaded', () => {
    const hasSaved = loadStateFromLocalStorage();
    loadFavorites();
    if (typeof setupFontSystem === 'function') setupFontSystem();
    applyAllFromState();
    setupStageObservers();
    setupKeyboardShortcuts();
    setupBlockSelection();
    setupLayoutEditing();
    if (typeof setupAlbumDropzone === 'function') setupAlbumDropzone();
    if (typeof setupFreePhotoDrop === 'function') setupFreePhotoDrop();
    saveNow(); // primera entrada del historial = estado de partida
    hydrateDocumentImages();
    // La entrega desde la hoja de revisión espera a que el almacenamiento restaure su autoguardado: si no, lo pisaría.
    Promise.resolve(typeof initProjectStorage === 'function' ? initProjectStorage() : null)
        .catch(() => { /* sin almacenamiento persistente */ })
        .then(() => { if (typeof setupReviewHandoff === 'function') setupReviewHandoff(); });
    if (hasSaved) showToast("Sesión restaurada");
});
