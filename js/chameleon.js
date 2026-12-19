// Camaleón Editorial: extracción de paleta WCAG + sugerencia tipográfica desde la fotografía activa.

let chameleonLastResult = null;

function focusStudioCard(cardId, tab = 'typo') {
    if (typeof switchPanelTab === 'function') switchPanelTab(tab);
    const drawer = document.getElementById('settings-drawer');
    if (drawer && drawer.classList.contains('translate-x-full') && typeof toggleSettingsDrawer === 'function') {
        toggleSettingsDrawer();
    }
    const card = document.getElementById(cardId);
    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

function activeChameleonPhotoUrl() {
    const sel = typeof selectedTarget === 'function' ? selectedTarget() : null;
    if (sel && (sel.key === 'heroImg' || sel.key === 'secondaryImg') && sel.mod && sel.mod.url) return sel.mod.url;
    const p = pageData('right');
    if (!p || !p.modules) return defaultPhoto(0).url;
    if (typeof socialActive === 'function' && socialActive() && typeof socialIsContinuous === 'function' && socialIsContinuous() && !(p.currentSlots && p.currentSlots.heroImg) && typeof socialBridgesOnSlide === 'function') {
        const bridges = socialBridgesOnSlide(state.social.cur, { includeHidden: false });
        if (bridges.length) {
            const bData = socialPageData(bridges[0].photoSlide);
            const bMod = bData && bData.modules ? bData.modules[bridges[0].photoSlot] : null;
            if (bMod && bMod.url) return bMod.url;
        }
    }
    if (p.modules.heroImg && p.modules.heroImg.url) return p.modules.heroImg.url;
    if (p.modules.secondaryImg && p.modules.secondaryImg.url) return p.modules.secondaryImg.url;
    return defaultPhoto(0).url;
}

async function extractChameleonFromUrl(url) {
    const img = await loadImageElement(url);
    const size = 96;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size).data;
    return extractPaletteFromPixels(data, size, size);
}

function renderChameleonPreview() {
    const box = document.getElementById('chameleon-preview');
    const badge = document.getElementById('chameleon-wcag-badge');
    const r = chameleonLastResult;
    if (!box) return;
    if (!r) {
        box.classList.add('hidden');
        box.innerHTML = '';
        if (badge) badge.textContent = 'WCAG ≥ 4.5';
        return;
    }
    if (badge) badge.textContent = `${r.contrastAccent}:1 OK`;
    box.classList.remove('hidden');
    const dots = r.swatches.map(hex => `<span class="w-4 h-4 rounded-full border border-white/20 shrink-0" style="background-color:${escapeHtml(hex)}" title="${escapeHtml(hex)}"></span>`).join('');
    box.innerHTML =
        `<div class="flex items-center justify-between gap-2">` +
            `<div class="flex items-center gap-1">${dots}</div>` +
            `<span class="text-[10px] font-mono text-zinc-300 truncate">${escapeHtml(r.mood)}</span>` +
        `</div>` +
        `<div class="grid grid-cols-3 gap-1.5 text-[9.5px] font-mono">` +
            `<div class="p-1.5 rounded bg-zinc-950 border border-zinc-800 flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm border border-white/20 shrink-0" style="background-color:${escapeHtml(r.paperBg)}"></span><span>Papel</span></div>` +
            `<div class="p-1.5 rounded bg-zinc-950 border border-zinc-800 flex items-center gap-1.5"><span class="w-3 h-3 rounded-sm border border-white/20 shrink-0" style="background-color:${escapeHtml(r.accent)}"></span><span>Tinta</span></div>` +
            `<div class="p-1.5 rounded bg-zinc-950 border border-zinc-800 truncate">${escapeHtml(r.fontPair)}</div>` +
        `</div>` +
        `<div class="grid grid-cols-2 gap-1.5 pt-0.5">` +
            `<button type="button" id="btn-chameleon-apply" onclick="applyChameleonResult({ includeTypo: true, includeRiso: false })" class="py-1.5 px-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold text-[10px]">Aplicar Paleta + Tipo</button>` +
            `<button type="button" onclick="applyChameleonResult({ includeTypo: true, includeRiso: true })" class="py-1.5 px-2 rounded-lg bg-pink-500/20 hover:bg-pink-500/30 border border-pink-500/40 text-pink-300 font-semibold text-[10px]">Aplicar + Riso</button>` +
        `</div>`;
}

async function extractChameleonFromActivePhoto(announce = false) {
    try {
        const url = activeChameleonPhotoUrl();
        const result = await extractChameleonFromUrl(url);
        chameleonLastResult = result;
        renderChameleonPreview();
        if (announce) showToast(`Camaleón: ${result.mood} (WCAG ${result.contrastAccent}:1)`);
        return result;
    } catch (err) {
        console.warn('Error en Camaleón Editorial:', err);
        if (announce) showToast('No se pudo analizar la foto activa');
        return null;
    }
}

function applyChameleonResult({ includeTypo = true, includeRiso = false } = {}) {
    const r = chameleonLastResult;
    if (!r) return false;
    state.paperTheme = r.paperTheme;
    state.customPaperBg = r.paperBg;
    state.accentColor = r.accent;
    state.accentName = r.accentName;

    if (includeTypo) {
        if (r.fontPair) state.fontPair = r.fontPair;
        if (r.gridFamily && GRID_FAMILIES[r.gridFamily] && typeof matrixAllowed === 'function') {
            state.gridFamily = r.gridFamily;
            ensureMatrixFor(state.gridFamily);
            relayoutAllPages();
        }
    }
    if (includeRiso && state.riso) {
        state.riso.enabled = true;
        state.riso.inks = Array.isArray(r.risoPair) ? r.risoPair.slice() : ['fluo_pink', 'federal_blue'];
    }

    applyAllFromState();
    saveStateToLocalStorage();
    showToast(`Estilo «${r.mood}» aplicado (${r.contrastAccent}:1 WCAG)`);
    return true;
}

async function maybeAutoChameleon(url) {
    const chk = document.getElementById('chk-chameleon-auto');
    if (!chk || !chk.checked || !url) return;
    try {
        chameleonLastResult = await extractChameleonFromUrl(url);
        renderChameleonPreview();
        applyChameleonResult({ includeTypo: true, includeRiso: false });
    } catch (err) {
        console.warn('Auto-Camaleón omitido:', err);
    }
}

function syncChameleonUI() {
    renderChameleonPreview();
}
