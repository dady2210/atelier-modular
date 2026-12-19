// Diseños favoritos: guardan tipografía, retícula, plantillas, papel y paleta (no textos ni fotos).
// Se guardan aparte del documento, en localStorage, con una miniatura.

const FAVORITES_KEY = 'atelier_modular_favorites_v1';
const THUMB_WIDTH = 150;

let favorites = [];

function loadFavorites() {
    try {
        const raw = localStorage.getItem(FAVORITES_KEY);
        favorites = raw ? sanitizeFavorites(JSON.parse(raw), projectCtx()) : [];
    } catch (err) {
        console.warn('Favoritos ilegibles; se empieza de cero:', err);
        favorites = [];
    }
}

function persistFavorites() {
    const hasIdb = typeof idbAvailable === 'function' && idbAvailable() && typeof idbSetKv === 'function';
    if (hasIdb) {
        idbSetKv('favorites', { items: favorites, updatedAt: Date.now() });
    }
    try {
        localStorage.setItem(FAVORITES_KEY, JSON.stringify(favorites));
        return true;
    } catch (err) {
        if (!hasIdb) {
            console.warn('No se pudieron guardar los favoritos:', err);
            showToast('Almacenamiento lleno: borra algún favorito');
            return false;
        }
        return true;
    }
}

function currentDesign() {
    return extractDesign(buildPayload());
}

const FAVORITE_STYLE_KEYS = [
    'fontPair', 'gridFamily', 'paperTheme', 'customPaperBg', 'accentColor', 'accentName',
    'imageFilter', 'tracking', 'leading', 'wordSpacing', 'bodyAlign', 'hyphens', 'balance',
    'dropCap', 'dropCapStyle', 'showBaselineSubgrid', 'snapToBaseline'
];

function favoriteDefaultName() {
    const prefix = zineActive() ? 'Fanzine · ' : (typeof socialActive === 'function' && socialActive() ? 'Redes · ' : (typeof infographicActive === 'function' && infographicActive() ? 'Infografía · ' : ''));
    return `${prefix}${fontPairLabel(state.fontPair)} · ${gridFamilyLabel(state.gridFamily)}`;
}

function newFavoriteId() {
    return 'fav_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

/** Miniatura JPEG de la vista actual (mejor esfuerzo: si falla, el favorito se queda sin imagen). */
async function makeFavoriteThumb() {
    const stage = state.viewMode === 'spread' ? getStageDesignSize() : getSheetDesignSize();
    const scale = (THUMB_WIDTH * (state.viewMode === 'spread' ? 1.6 : 1)) / stage.w;
    const { canvas } = await captureStageCanvas(scale);
    return canvas.toDataURL('image/jpeg', 0.7);
}

/**
 * Guarda el diseño actual como favorito. Devuelve el favorito (nuevo o el ya existente).
 * opts.quiet: no muestra el aviso (lo usa la presentación, que tiene su propio texto).
 */
async function saveFavorite(opts = {}) {
    flushSave();
    const design = currentDesign();
    const signature = stableStringify(design);
    const existing = favorites.find(f => stableStringify(f.design) === signature);
    if (existing) {
        if (!opts.quiet) showToast('Este diseño ya está en favoritos');
        return { favorite: existing, isNew: false };
    }

    const favorite = { id: newFavoriteId(), name: favoriteDefaultName().slice(0, 60), created: Date.now(), design, thumb: null };
    favorites.unshift(favorite);
    if (favorites.length > MAX_FAVORITES) favorites.length = MAX_FAVORITES;
    persistFavorites();
    renderFavoritesList();
    if (!opts.quiet) showToast(`★ Guardado en favoritos: ${favorite.name}`);

    // La miniatura llega después, sin bloquear al usuario.
    makeFavoriteThumb().then(thumb => {
        if (thumb.length > 120 * 1024) return;
        favorite.thumb = thumb;
        persistFavorites();
        renderFavoritesList();
    }).catch(err => console.warn('Sin miniatura para el favorito:', err));
    return { favorite, isNew: true };
}

function applyStyleKeysToState(design) {
    FAVORITE_STYLE_KEYS.forEach(k => {
        if (Object.prototype.hasOwnProperty.call(design, k)) state[k] = design[k];
    });
}

function applyFavoriteToZine(design) {
    applyStyleKeysToState(design);
    if (design.cols && design.rows && STANDARD_MATRICES.some(([c, r]) => c === design.cols && r === design.rows)) {
        state.cols = design.cols;
        state.rows = design.rows;
    } else {
        ensureMatrixFor(state.gridFamily);
    }
    if (design.zine) {
        for (let i = 0; i <= ZINE_PAGE_COUNT; i++) {
            const src = i === design.zine.cur ? design : (design.zine.panels && design.zine.panels[i]);
            const dst = zinePageData(i);
            if (!src || !dst) continue;
            if (src.currentTemplateIndex !== undefined) dst.currentTemplateIndex = src.currentTemplateIndex;
            if (src.mirrorHorizontal !== undefined) dst.mirrorHorizontal = !!src.mirrorHorizontal;
            if (src.currentSlots) dst.currentSlots = JSON.parse(JSON.stringify(src.currentSlots));
        }
        if (zineMetricKey(state.zine.cur) === zineMetricKey(design.zine.cur)) {
            if (design.baselineStep !== undefined) state.baselineStep = design.baselineStep;
            if (design.margin !== undefined) state.margin = design.margin;
            if (design.gap !== undefined) state.gap = design.gap;
        }
    } else {
        zineResetTemplates();
        relayoutAllPages();
    }
}

function applyFavorite(id, opts = {}) {
    const favorite = favorites.find(f => f.id === id);
    if (!favorite) return null;
    const result = sanitizeDesign(favorite.design, projectCtx());
    if (!result.ok) {
        showToast('Este favorito está dañado');
        return null;
    }
    const design = result.design;
    if (zineActive()) {
        applyFavoriteToZine(design);
    } else if (typeof socialActive === 'function' && socialActive()) {
        applyStyleKeysToState(design);
        ensureMatrixFor(state.gridFamily);
        socialResetTemplates();
        relayoutAllPages();
    } else if (typeof infographicActive === 'function' && infographicActive()) {
        applyStyleKeysToState(design);
        ensureMatrixFor(state.gridFamily);
        infographicResetTemplates();
        relayoutAllPages();
    } else if (design.zine || design.paperFormat === 'ig_portrait' || design.paperFormat === 'ig_story' || design.paperFormat === 'infog_tall' || design.paperFormat === 'infog_wide' || design.paperFormat === 'a3l' || design.paperFormat === 'a4l') {
        // Favorito de fanzine o redes aplicado fuera de ese modo: adopta estilo y tipografía sin cambiar el formato de hoja
        applyStyleKeysToState(design);
        ensureMatrixFor(state.gridFamily);
        state.currentTemplateIndex = 0;
        const tpls = currentFamilyTemplates();
        state.left.currentTemplateIndex = tpls.length > 1 ? 1 : 0;
        if (typeof magazineActive === 'function' && magazineActive()) magazineResetTemplates();
        relayoutAllPages();
    } else {
        mergeIntoState(design);
    }
    applyAllFromState();
    saveStateToLocalStorage();
    if (zineActive() && typeof zineSheetView !== 'undefined' && zineSheetView.open) zineRefreshSheetView();
    if (!opts.quiet) showToast(`Diseño aplicado: ${favorite.name}`);
    return favorite;
}

function deleteFavorite(id) {
    const index = favorites.findIndex(f => f.id === id);
    if (index < 0) return;
    const [removed] = favorites.splice(index, 1);
    persistFavorites();
    renderFavoritesList();
    showToast(`Favorito eliminado: ${removed.name}`);
}

function renameFavorite(id) {
    const favorite = favorites.find(f => f.id === id);
    if (!favorite) return;
    const name = prompt('Nombre del favorito:', favorite.name);
    if (name === null) return;
    const clean = normalizeText(name).slice(0, 60);
    if (!clean) return;
    favorite.name = clean;
    persistFavorites();
    renderFavoritesList();
}

function renderFavoritesList() {
    const count = document.getElementById('fav-count');
    if (count) count.textContent = String(favorites.length);
    const list = document.getElementById('favorites-list');
    if (!list) return;
    if (!favorites.length) {
        list.innerHTML = '<p class="text-[10.5px] text-zinc-500 leading-snug">Aún no hay favoritos. Guarda el diseño actual, o pulsa <kbd class="px-1 bg-zinc-800 border border-zinc-600 rounded font-mono text-amber-400">S</kbd> en el modo presentación.</p>';
        return;
    }
    list.innerHTML = favorites.map(f => {
        const thumb = f.thumb
            ? `<img src="${attrUrl(f.thumb)}" alt="" class="w-full h-full object-cover">`
            : '<i class="fa-regular fa-image text-zinc-600"></i>';
        const isZineFav = !!(f.design && f.design.zine);
        const zineBadge = isZineFav ? '<span class="px-1 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[8.5px] font-mono uppercase shrink-0">Fanzine</span>' : '';
        return `<div class="flex items-center gap-2 p-1.5 rounded-xl bg-zinc-900 border border-bordercol hover:border-zinc-600 transition-colors">` +
            `<button onclick="applyFavorite('${f.id}')" title="Aplicar este diseño" class="shrink-0 w-11 h-14 rounded-md overflow-hidden bg-zinc-800 border border-zinc-700 flex items-center justify-center">${thumb}</button>` +
            `<button onclick="applyFavorite('${f.id}')" class="min-w-0 flex-1 text-left"><span class="flex items-center gap-1.5"><span class="truncate text-[11px] font-semibold text-zinc-200">${escapeHtml(f.name)}</span>${zineBadge}</span>` +
            `<span class="block truncate text-[9.5px] font-mono text-zinc-500">${escapeHtml(PAPER_TONES[f.design.paperTheme] ? PAPER_TONES[f.design.paperTheme].name : '')} · ${escapeHtml(f.design.accentName || '')}</span></button>` +
            `<button onclick="renameFavorite('${f.id}')" aria-label="Renombrar" title="Renombrar" class="p-1.5 text-zinc-500 hover:text-white"><i class="fa-solid fa-pen text-[10px]"></i></button>` +
            `<button onclick="deleteFavorite('${f.id}')" aria-label="Eliminar" title="Eliminar" class="p-1.5 text-zinc-500 hover:text-red-400"><i class="fa-solid fa-trash text-[10px]"></i></button>` +
            `</div>`;
    }).join('');
}

/** Aplica el favorito siguiente (+1) o anterior (−1) de la lista; devuelve el aplicado. */
function stepFavorite(direction) {
    if (!favorites.length) return null;
    const signature = stableStringify(currentDesign());
    const current = favorites.findIndex(f => stableStringify(f.design) === signature);
    const next = current < 0 ? (direction > 0 ? 0 : favorites.length - 1) : (current + direction + favorites.length) % favorites.length;
    return applyFavorite(favorites[next].id, { quiet: true });
}
