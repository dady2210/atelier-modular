// Controlador de tipografías dinámicas: Google Fonts por tendencia, fuentes del sistema (queryLocalFonts + seguras)
// y pilas de respaldo fieles al estilo en modo offline.

const fontsNetState = {
    online: typeof navigator === 'undefined' ? true : navigator.onLine !== false,
    forceOffline: false,
    loadedGoogleFonts: new Set(),
    detectedLocalFonts: [],
    localFontHandles: new Map(),
    mode: 'block',      // 'block' | 'trend'
    role: 'display',    // 'display' | 'body' | 'deck'
    tab: 'trend',       // 'trend' | 'google' | 'system'
    roleFilter: 'all',  // 'all' | 'display' | 'body' | 'deck'
    query: '',
    localStatus: ''
};

function isFontOfflineMode() {
    return fontsNetState.forceOffline || !fontsNetState.online;
}

function isGoogleFontLoaded(name) {
    if (!name || fontsNetState.forceOffline) return false;
    const key = String(name).trim().toLowerCase();
    return fontsNetState.loadedGoogleFonts.has(key);
}

function toggleForceOfflineFonts(force) {
    fontsNetState.forceOffline = typeof force === 'boolean' ? force : !fontsNetState.forceOffline;
    if (typeof invalidateEmbeddedFontCss === 'function') invalidateEmbeddedFontCss();
    syncFontSystemUI();
    if (typeof populateBlockFontSelect === 'function') populateBlockFontSelect();
    if (typeof renderA4Page === 'function') renderA4Page();
    renderFontBrowserList();
    if (typeof showToast === 'function') {
        showToast(fontsNetState.forceOffline
            ? 'Modo Offline forzado: usando fuentes del sistema equivalentes al estilo'
            : (fontsNetState.online ? 'Modo Online activo: Google Fonts habilitadas' : 'Sin conexión: usando respaldos fieles al estilo'));
    }
}

function setupFontSystem() {
    if (typeof window !== 'undefined') {
        window.addEventListener('online', () => {
            fontsNetState.online = true;
            if (typeof invalidateEmbeddedFontCss === 'function') invalidateEmbeddedFontCss();
            syncFontSystemUI();
            if (typeof renderA4Page === 'function') renderA4Page();
        });
        window.addEventListener('offline', () => {
            fontsNetState.online = false;
            if (typeof invalidateEmbeddedFontCss === 'function') invalidateEmbeddedFontCss();
            syncFontSystemUI();
            if (typeof renderA4Page === 'function') renderA4Page();
        });
    }
    syncFontSystemUI();
    populateBlockFontSelect();
}

function syncFontSystemUI() {
    const badge = document.getElementById('font-net-badge');
    if (badge) {
        const offline = isFontOfflineMode();
        if (fontsNetState.forceOffline) {
            badge.textContent = 'Offline (forzado)';
            badge.className = 'px-1.5 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-300 font-mono text-[9px] cursor-pointer hover:bg-amber-500/25';
            badge.title = 'Clic para volver al modo automático online';
        } else if (offline) {
            badge.textContent = 'Offline';
            badge.className = 'px-1.5 py-0.5 rounded border border-rose-500/40 bg-rose-500/15 text-rose-300 font-mono text-[9px] cursor-pointer';
            badge.title = 'Sin internet: usando fuentes equivalentes del sistema';
        } else {
            badge.textContent = 'Online · GF';
            badge.className = 'px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300 font-mono text-[9px] cursor-pointer hover:bg-emerald-500/20';
            badge.title = 'Conectado: clic para simular modo Offline';
        }
    }
    const resetBtn = document.getElementById('btn-reset-trend-fonts');
    if (resetBtn) {
        const hasAny = Boolean(state.trendFonts && (state.trendFonts.display || state.trendFonts.body || state.trendFonts.deck));
        resetBtn.classList.toggle('hidden', !hasAny);
    }
}

async function ensureGoogleFontLoaded(name) {
    const clean = typeof normalizeFontFamilyName === 'function' ? normalizeFontFamilyName(name) : null;
    if (!clean) return false;
    const cat = typeof findCatalogFont === 'function' ? findCatalogFont(clean) : null;
    if (cat && cat.source === 'system') return true;
    const key = clean.toLowerCase();
    if (fontsNetState.loadedGoogleFonts.has(key)) return true;
    if (isFontOfflineMode()) return false;

    const existing = document.querySelector(`link[data-gfont="${key.replace(/"/g, '')}"]`);
    if (!existing) {
        const weights = (cat && Array.isArray(cat.weights) && cat.weights.length) ? cat.weights : [400, 700];
        const italic = Boolean(cat && cat.italic);
        const url = googleFontStylesheetUrl(clean, weights, italic);
        if (!url) return false;
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = url;
        link.setAttribute('data-gfont', key);
        const loadedPromise = new Promise(resolve => {
            const t = setTimeout(() => resolve(false), 2500);
            link.addEventListener('load', () => { clearTimeout(t); resolve(true); }, { once: true });
            link.addEventListener('error', () => { clearTimeout(t); resolve(false); }, { once: true });
        });
        document.head.appendChild(link);
        const ok = await loadedPromise;
        if (!ok) return false;
    }

    try {
        if (document.fonts && document.fonts.load) {
            await Promise.race([
                document.fonts.load(`400 16px "${clean}"`),
                new Promise(r => setTimeout(r, 2500))
            ]);
        }
    } catch (e) { /* seguir con el respaldo CSS si falla */ }

    fontsNetState.loadedGoogleFonts.add(key);
    if (typeof invalidateEmbeddedFontCss === 'function') invalidateEmbeddedFontCss();
    if (typeof invalidateFontMetrics === 'function') invalidateFontMetrics();
    if (typeof fitAllTextModules === 'function') fitAllTextModules();
    if (typeof updateQualityInspector === 'function') updateQualityInspector();
    return true;
}

async function detectSystemFonts() {
    if (typeof window === 'undefined' || typeof window.queryLocalFonts !== 'function') {
        fontsNetState.localStatus = 'Este navegador no admite detección automática (queryLocalFonts). Usa las 24 fuentes seguras o escribe el nombre exacto de una fuente instalada.';
        renderFontBrowserList();
        if (typeof showToast === 'function') showToast('Detección automática no disponible en este navegador');
        return [];
    }
    try {
        fontsNetState.localStatus = 'Consultando fuentes instaladas…';
        renderFontBrowserList();
        const rawList = await window.queryLocalFonts();
        const seen = new Set();
        const out = [];
        fontsNetState.localFontHandles = new Map();
        for (const f of rawList || []) {
            const clean = typeof normalizeFontFamilyName === 'function' ? normalizeFontFamilyName(f && f.family) : null;
            if (!clean) continue;
            const k = clean.toLowerCase();
            if (!fontsNetState.localFontHandles.has(k)) fontsNetState.localFontHandles.set(k, []);
            fontsNetState.localFontHandles.get(k).push(f);
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(clean);
            if (out.length >= 400) break;
        }
        out.sort((a, b) => a.localeCompare(b));
        fontsNetState.detectedLocalFonts = out;
        fontsNetState.localStatus = `${out.length} fuentes del sistema detectadas.`;
        populateBlockFontSelect();
        renderFontBrowserList();
        if (typeof showToast === 'function') showToast(`${out.length} fuentes del equipo detectadas`);
        return out;
    } catch (err) {
        fontsNetState.localStatus = 'Permiso denegado o sin acceso a fuentes locales. Usa las 24 seguras o escribe el nombre exacto.';
        renderFontBrowserList();
        return [];
    }
}

function applyTrendFont(role, fontName, source = null) {
    if (!['display', 'body', 'deck'].includes(role)) return;
    const clean = typeof normalizeFontFamilyName === 'function' ? normalizeFontFamilyName(fontName) : null;
    if (!clean) {
        if (typeof showToast === 'function') showToast('Nombre de tipografía no válido');
        return;
    }
    const cat = typeof findCatalogFont === 'function' ? findCatalogFont(clean) : null;
    const src = source || (cat ? cat.source : 'system');
    const fbKey = inferFallbackKey(clean);
    state.trendFonts = Object.assign({}, state.trendFonts || {}, {
        [role]: { name: clean, source: src, fallbackKey: fbKey }
    });
    if (src === 'google') ensureGoogleFontLoaded(clean);
    syncFontSystemUI();
    saveStateToLocalStorage();
    renderA4Page();
    if (typeof showToast === 'function') {
        const lbl = role === 'display' ? 'Titulares' : (role === 'body' ? 'Cuerpo' : 'Bajada');
        showToast(`${lbl}: ${clean} (${src === 'system' ? 'Sistema' : 'Google Fonts'})`);
    }
}

function resetTrendFonts() {
    if (!state.trendFonts) return;
    state.trendFonts = null;
    syncFontSystemUI();
    saveStateToLocalStorage();
    renderA4Page();
    if (typeof showToast === 'function') showToast('Tipografías de tendencia restablecidas');
}

function setBlockCustomFont(name, source = null) {
    const target = (typeof blockScopeActive === 'function' && blockScopeActive()) ? selectedTarget() : null;
    if (!target || target.isBridge) {
        if (typeof showToast === 'function') showToast('Selecciona primero un bloque de la hoja');
        return;
    }
    const st = typeof activeStyleBucket === 'function' ? activeStyleBucket(target, true) : (target.mod.style || (target.mod.style = {}));
    const label = target.field && typeof fieldLabelOf === 'function'
        ? `${moduleTag(target.key, target.page)} · ${fieldLabelOf(target.key, target.field)}`
        : moduleTag(target.key, target.page);
    if (!name) {
        delete st.font;
        delete st.fontFamily;
        delete st.fontSource;
        delete st.fontFallback;
        pruneBlockStyle(target.mod);
        syncTypoControls();
        saveStateToLocalStorage();
        renderA4Page();
        renderInspectorList();
        return;
    }
    const builtIn = BLOCK_FONT_CHOICES.find(f => f.id === String(name).trim().toLowerCase());
    if (builtIn) {
        st.font = builtIn.id;
        delete st.fontFamily;
        delete st.fontSource;
        delete st.fontFallback;
    } else {
        const clean = normalizeFontFamilyName(name);
        if (!clean) {
            if (typeof showToast === 'function') showToast('Nombre de tipografía no válido');
            return;
        }
        const cat = findCatalogFont(clean);
        const src = source || (cat ? cat.source : 'system');
        delete st.font;
        st.fontFamily = clean;
        st.fontSource = src;
        st.fontFallback = inferFallbackKey(clean);
        if (src === 'google') ensureGoogleFontLoaded(clean);
    }
    pruneBlockStyle(target.mod);
    populateBlockFontSelect();
    syncTypoControls();
    saveStateToLocalStorage();
    renderA4Page();
    renderInspectorList();
    if (typeof showToast === 'function') {
        showToast(`${label}: ${builtIn ? builtIn.name : st.fontFamily}`);
    }
}

function populateBlockFontSelect() {
    const sel = document.getElementById('select-block-font');
    if (!sel) return;
    const prevVal = sel.value;
    const builtInOpts = BLOCK_FONT_CHOICES
        .map(f => `<option value="${escapeHtml(f.id)}">${escapeHtml(f.name)} · ${escapeHtml(f.kind)}</option>`)
        .join('');
    const trendList = typeof recommendFontsForTrend === 'function'
        ? recommendFontsForTrend(state.fontPair || 'swiss', { limit: 16 })
        : [];
    const trendOpts = trendList
        .filter(f => !BLOCK_FONT_CHOICES.some(b => b.id === f.name.toLowerCase()))
        .map(f => `<option value="custom:google:${escapeHtml(f.name)}">${escapeHtml(f.name)} · ${escapeHtml(f.role)}</option>`)
        .join('');
    const sysOpts = (typeof SYSTEM_FONTS_CATALOG !== 'undefined' ? SYSTEM_FONTS_CATALOG : [])
        .map(f => `<option value="custom:system:${escapeHtml(f.name)}">${escapeHtml(f.name)} · ${escapeHtml(f.cat)}</option>`)
        .join('');
    const localOpts = fontsNetState.detectedLocalFonts
        .filter(n => !SYSTEM_FONTS_CATALOG.some(s => s.name.toLowerCase() === n.toLowerCase()))
        .map(n => `<option value="custom:system:${escapeHtml(n)}">${escapeHtml(n)} (PC)</option>`)
        .join('');

    sel.innerHTML =
        `<option value="">Del estilo general</option>` +
        `<optgroup label="Integradas (10 · PDF incrustado)">${builtInOpts}</optgroup>` +
        (trendOpts ? `<optgroup label="Google Fonts para esta tendencia">${trendOpts}</optgroup>` : '') +
        `<optgroup label="Sistema / Seguras (Offline)">${sysOpts}</optgroup>` +
        (localOpts ? `<optgroup label="Detectadas en este equipo">${localOpts}</optgroup>` : '');

    if (prevVal) sel.value = prevVal;
}

// ---- Modal explorador de tipografías (#font-browser-modal) ------------------------------------
function openFontBrowser(mode = 'block', role = 'display') {
    const modal = document.getElementById('font-browser-modal');
    if (!modal) return;
    fontsNetState.mode = mode === 'trend' ? 'trend' : 'block';
    fontsNetState.role = ['display', 'body', 'deck'].includes(role) ? role : 'display';
    fontsNetState.tab = fontsNetState.mode === 'trend' ? 'trend' : 'trend';
    fontsNetState.query = '';
    const qInput = document.getElementById('font-browser-search');
    if (qInput) qInput.value = '';
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    syncFontBrowserHeader();
    renderFontBrowserList();
}

function closeFontBrowser() {
    const modal = document.getElementById('font-browser-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function switchFontBrowserTab(tab) {
    fontsNetState.tab = ['trend', 'google', 'system'].includes(tab) ? tab : 'trend';
    syncFontBrowserHeader();
    renderFontBrowserList();
}

function setFontBrowserRole(role) {
    fontsNetState.roleFilter = ['all', 'display', 'body', 'deck'].includes(role) ? role : 'all';
    syncFontBrowserHeader();
    renderFontBrowserList();
}

function onFontBrowserSearch(q) {
    fontsNetState.query = String(q || '');
    renderFontBrowserList();
}

function syncFontBrowserHeader() {
    const tabs = [
        ['trend', 'font-tab-trend'],
        ['google', 'font-tab-google'],
        ['system', 'font-tab-system']
    ];
    tabs.forEach(([id, elId]) => {
        const el = document.getElementById(elId);
        if (!el) return;
        const active = fontsNetState.tab === id;
        el.className = active
            ? 'px-2.5 py-1 rounded-md bg-amber-500/20 text-amber-300 border border-amber-500/50 text-[11px] font-semibold'
            : 'px-2.5 py-1 rounded-md text-zinc-400 hover:text-zinc-200 border border-transparent text-[11px] font-medium';
    });
    const modeNote = document.getElementById('font-browser-mode-note');
    if (modeNote) {
        const target = typeof selectedTarget === 'function' ? selectedTarget() : null;
        if (fontsNetState.mode === 'trend') {
            modeNote.textContent = `Aplicando al estilo general (${state.fontPair}) · elige Titular, Cuerpo o Bajada`;
        } else {
            modeNote.textContent = target && !target.isBridge
                ? `Aplicando al bloque seleccionado: ${moduleTag(target.key, target.page)}`
                : 'Selecciona un bloque para aplicar la fuente, o usa los botones Titular / Cuerpo / Bajada.';
        }
    }
    const localBar = document.getElementById('font-browser-local-bar');
    if (localBar) localBar.classList.toggle('hidden', fontsNetState.tab !== 'system');
    const roleBar = document.getElementById('font-browser-role-bar');
    if (roleBar) roleBar.classList.toggle('hidden', fontsNetState.tab === 'system');
    ['all', 'display', 'body', 'deck'].forEach(r => {
        const btn = document.getElementById('font-role-' + r);
        if (!btn) return;
        const on = fontsNetState.roleFilter === r;
        btn.className = on
            ? 'px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-[10px] font-mono'
            : 'px-2 py-0.5 rounded bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200 text-[10px] font-mono';
    });
}

function applyCustomSystemFontName(role = null) {
    const input = document.getElementById('font-browser-custom-input');
    const raw = input ? input.value.trim() : '';
    const clean = normalizeFontFamilyName(raw);
    if (!clean) {
        if (typeof showToast === 'function') showToast('Escribe un nombre de fuente válido (letras, números, espacios)');
        return;
    }
    if (role) applyTrendFont(role, clean, 'system');
    else if (fontsNetState.mode === 'trend') applyTrendFont(fontsNetState.role, clean, 'system');
    else setBlockCustomFont(clean, 'system');
    if (!fontsNetState.detectedLocalFonts.includes(clean)) {
        fontsNetState.detectedLocalFonts.push(clean);
        populateBlockFontSelect();
    }
    renderFontBrowserList();
}

function applyBrowserFont(name, source, role = null) {
    if (role) {
        applyTrendFont(role, name, source);
    } else if (fontsNetState.mode === 'trend') {
        applyTrendFont(fontsNetState.role, name, source);
    } else {
        setBlockCustomFont(name, source);
    }
}

function renderFontBrowserList() {
    const host = document.getElementById('font-browser-list');
    const status = document.getElementById('font-browser-local-status');
    if (status) status.textContent = fontsNetState.localStatus || '';
    if (!host) return;

    const offline = isFontOfflineMode();
    const role = fontsNetState.roleFilter === 'all' ? null : fontsNetState.roleFilter;
    const list = searchAllFonts(fontsNetState.query, {
        trend: state.fontPair || 'swiss',
        source: fontsNetState.tab === 'trend' ? 'trend' : (fontsNetState.tab === 'google' ? 'google' : 'system'),
        role,
        localFonts: fontsNetState.detectedLocalFonts,
        limit: 160
    });

    const banner = offline
        ? `<div class="col-span-full px-2.5 py-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 text-amber-200 text-[10.5px] font-mono">Modo Offline activo: cada tipografía remota usa automáticamente su equivalente del sistema fiel al estilo.</div>`
        : '';

    if (!list.length) {
        host.innerHTML = banner + `<div class="col-span-full text-center text-zinc-400 text-[11px] py-8">No hay fuentes que coincidan con «${escapeHtml(fontsNetState.query)}».</div>`;
        return;
    }

    const hasBlock = Boolean(typeof selectedTarget === 'function' && selectedTarget() && !selectedTarget().isBridge);
    host.innerHTML = banner + list.map(f => {
        const fbKey = f.fallbackKey || inferFallbackKey(f.name);
        const fb = OFFLINE_STYLE_FALLBACKS[fbKey] || OFFLINE_STYLE_FALLBACKS.neogrotesk;
        const previewCss = cssFontStackFor(f.name, { fallbackKey: fbKey, offline, isLoaded: isGoogleFontLoaded(f.name) });
        const safeName = escapeHtml(f.name);
        const jsName = escapeHtml(f.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
        const srcBadge = f.source === 'system'
            ? `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[8.5px]">${f.cat === 'local' ? 'PC' : 'Sistema'}</span>`
            : `<span class="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-mono text-[8.5px]">Google</span>`;
        const actions = (fontsNetState.mode === 'block' && hasBlock)
            ? `<button type="button" onclick="applyBrowserFont('${jsName}','${f.source}')" class="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold text-[9.5px]">Bloque</button>` +
              `<button type="button" onclick="applyBrowserFont('${jsName}','${f.source}','display')" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[9px]">T</button>` +
              `<button type="button" onclick="applyBrowserFont('${jsName}','${f.source}','body')" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[9px]">C</button>`
            : `<button type="button" onclick="applyBrowserFont('${jsName}','${f.source}','display')" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-amber-500 hover:text-black text-zinc-200 text-[9px]">Titular</button>` +
              `<button type="button" onclick="applyBrowserFont('${jsName}','${f.source}','body')" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-amber-500 hover:text-black text-zinc-200 text-[9px]">Cuerpo</button>` +
              `<button type="button" onclick="applyBrowserFont('${jsName}','${f.source}','deck')" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-amber-500 hover:text-black text-zinc-200 text-[9px]">Bajada</button>`;

        return `<div class="p-2.5 rounded-lg border border-zinc-800 bg-zinc-950/80 hover:border-amber-500/40 flex flex-col gap-1.5">
            <div class="flex items-center justify-between gap-1">
                <span class="text-[11px] font-semibold text-zinc-100 truncate">${safeName}</span>
                ${srcBadge}
            </div>
            <div class="text-[17px] leading-tight text-zinc-100 truncate py-0.5" style="font-family:${previewCss.replace(/"/g, '&quot;')};">Atelier Tipográfico 26</div>
            <div class="text-[9.5px] text-zinc-500 truncate" title="${escapeHtml(fb.css)}">Offline → ${escapeHtml(fb.label)}</div>
            <div class="flex items-center gap-1 pt-0.5">${actions}</div>
        </div>`;
    }).join('');
}
