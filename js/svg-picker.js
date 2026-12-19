// Selector e importador de gráficos SVG: catálogo local offline (180 pictogramas CC0/MIT),
// búsqueda online opcional en Iconify (incrusta el SVG en el proyecto para seguir offline)
// y carga/pegado de archivos .svg propios sanitizados.

const svgPickerState = {
    target: { kind: 'overprint' }, // { kind: 'overprint' } | { kind: 'chart', key: 'chartPrimary'|'chartSecondary' }
    tab: 'local',                  // 'local' | 'online' | 'upload'
    cat: 'all',
    query: '',
    onlineQuery: '',
    onlineResults: [],
    onlineBusy: false,
    onlineError: '',
    uploadPreview: null,
    uploadName: '',
    uploadStripped: false,
    uploadError: ''
};

function openSvgLibrary(target = { kind: 'overprint' }) {
    const modal = document.getElementById('svg-library-modal');
    if (!modal) return;
    svgPickerState.target = target && target.kind === 'chart'
        ? { kind: 'chart', key: target.key === 'chartSecondary' ? 'chartSecondary' : 'chartPrimary' }
        : { kind: 'overprint', itemId: target && target.itemId ? target.itemId : null };
    svgPickerState.tab = target && target.tab ? target.tab : 'local';
    svgPickerState.query = '';
    const sInput = document.getElementById('svg-lib-search');
    if (sInput) sInput.value = '';
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    renderSvgLibraryUI();
}

function closeSvgLibrary() {
    const modal = document.getElementById('svg-library-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function switchSvgLibraryTab(tab) {
    svgPickerState.tab = ['local', 'online', 'upload'].includes(tab) ? tab : 'local';
    renderSvgLibraryUI();
}

function setSvgCatalogCategory(cat) {
    svgPickerState.cat = cat || 'all';
    renderSvgLibraryUI();
}

function onSvgCatalogSearch(q) {
    svgPickerState.query = String(q || '');
    renderSvgLibraryCatalogGrid();
}

function applyChosenSvgToTarget({ iconId = null, customSvg = null } = {}) {
    const t = svgPickerState.target;
    if (t.kind === 'chart') {
        if (typeof infographicActive !== 'function' || !infographicActive()) {
            closeSvgLibrary();
            return;
        }
        const rec = pageData(typeof infogEditorTargetPage === 'function' ? infogEditorTargetPage() : 'right');
        const mod = rec && rec.modules ? rec.modules[t.key] : null;
        if (!mod) return;
        if (customSvg) {
            mod.customSvg = customSvg;
            delete mod.iconId;
        } else if (iconId) {
            mod.iconId = iconId;
            delete mod.customSvg;
        }
        if (typeof renderInfographicDataEditor === 'function') renderInfographicDataEditor();
        renderA4Page();
        saveStateToLocalStorage();
        closeSvgLibrary();
        if (typeof showToast === 'function') showToast(`Icono aplicado a ${t.key === 'chartSecondary' ? 'Gráfico 2' : 'Gráfico 1'}`);
        return;
    }

    // Capa Overprint
    if (t.itemId && typeof getPageOverprints === 'function') {
        const list = getPageOverprints(overprintUi.selectedPage || 'right');
        const it = list.find(x => x.id === t.itemId);
        if (it) {
            it.kind = 'svg';
            if (customSvg) { it.customSvg = customSvg; delete it.iconId; }
            else if (iconId) { it.iconId = iconId; delete it.customSvg; }
            renderOverprintLayer(overprintUi.selectedPage || 'right');
            syncOverprintUI();
            saveStateToLocalStorage();
            closeSvgLibrary();
            if (typeof showToast === 'function') showToast('Icono SVG actualizado');
            return;
        }
    }
    if (typeof addOverprint === 'function') {
        addOverprint('svg', customSvg ? { customSvg, text: '' } : { iconId, text: '' });
    }
    closeSvgLibrary();
}

function applyLocalSvgIcon(iconId) {
    applyChosenSvgToTarget({ iconId });
}

function clearInfographicChartIcon(key) {
    if (typeof infographicActive !== 'function' || !infographicActive()) return;
    const rec = pageData(typeof infogEditorTargetPage === 'function' ? infogEditorTargetPage() : 'right');
    const mod = rec && rec.modules ? rec.modules[key] : null;
    if (!mod) return;
    delete mod.iconId;
    delete mod.customSvg;
    if (typeof renderInfographicDataEditor === 'function') renderInfographicDataEditor();
    renderA4Page();
    saveStateToLocalStorage();
    if (typeof showToast === 'function') showToast('Icono vuelto a selección automática por palabras clave');
}

async function searchIconifyOnline() {
    const input = document.getElementById('svg-online-query');
    const q = input ? input.value.trim() : svgPickerState.onlineQuery.trim();
    svgPickerState.onlineQuery = q;
    if (!q) return;
    const offline = (typeof isFontOfflineMode === 'function' && isFontOfflineMode()) || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (offline) {
        svgPickerState.onlineError = 'Sin conexión (o modo Offline activo). Usa el Catálogo Offline (180 SVGs) o sube un archivo .svg.';
        svgPickerState.onlineResults = [];
        renderSvgOnlinePane();
        return;
    }
    svgPickerState.onlineBusy = true;
    svgPickerState.onlineError = '';
    renderSvgOnlinePane();
    try {
        const res = await fetch(iconifySearchUrl(q, 36));
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const json = await res.json();
        svgPickerState.onlineResults = parseIconifySearchResponse(json);
        if (!svgPickerState.onlineResults.length) svgPickerState.onlineError = `Sin resultados en Iconify para «${q}».`;
    } catch (err) {
        svgPickerState.onlineResults = [];
        svgPickerState.onlineError = 'No se pudo conectar con Iconify. Puedes usar el Catálogo Offline.';
    } finally {
        svgPickerState.onlineBusy = false;
        renderSvgOnlinePane();
    }
}

async function pickIconifyResult(iconId) {
    if (!isValidIconifyId(iconId)) return;
    const offline = (typeof isFontOfflineMode === 'function' && isFontOfflineMode()) || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (offline) {
        if (typeof showToast === 'function') showToast('Sin conexión: no se pudo descargar el SVG de Iconify');
        return;
    }
    try {
        const url = iconifySvgUrl(iconId);
        const res = await fetch(url);
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const raw = await res.text();
        const safe = sanitizeSvgMarkup(raw);
        if (!safe.ok) {
            if (typeof showToast === 'function') showToast(safe.error || 'SVG remoto no válido');
            return;
        }
        applyChosenSvgToTarget({ customSvg: { viewBox: safe.viewBox, inner: safe.inner, name: iconId } });
    } catch (err) {
        if (typeof showToast === 'function') showToast('Error descargando el icono de Iconify');
    }
}

function inspectRawSvgUpload(rawText, name = 'SVG propio') {
    const raw = String(rawText || '');
    if (!raw.trim()) {
        svgPickerState.uploadPreview = null;
        svgPickerState.uploadError = '';
        svgPickerState.uploadStripped = false;
        renderSvgUploadPane();
        return;
    }
    if (raw.length > 200 * 1024) {
        svgPickerState.uploadPreview = null;
        svgPickerState.uploadError = 'Archivo demasiado grande (máximo 200 KB).';
        renderSvgUploadPane();
        return;
    }
    const hadDangerous = /<script|<foreignObject|javascript:|\son[a-z]+\s*=/i.test(raw);
    const safe = sanitizeSvgMarkup(raw);
    if (!safe.ok) {
        svgPickerState.uploadPreview = null;
        svgPickerState.uploadError = safe.error || 'SVG no válido.';
        svgPickerState.uploadStripped = hadDangerous;
        renderSvgUploadPane();
        return;
    }
    svgPickerState.uploadPreview = { viewBox: safe.viewBox, inner: safe.inner, name: String(name || 'SVG propio').slice(0, 60) };
    svgPickerState.uploadName = svgPickerState.uploadPreview.name;
    svgPickerState.uploadError = '';
    svgPickerState.uploadStripped = hadDangerous;
    renderSvgUploadPane();
}

function handleSvgFileUpload(input) {
    const file = input && input.files && input.files[0];
    if (!file) return;
    if (file.size > 200 * 1024) {
        svgPickerState.uploadPreview = null;
        svgPickerState.uploadError = 'El archivo supera los 200 KB.';
        renderSvgUploadPane();
        return;
    }
    const reader = new FileReader();
    reader.onload = () => inspectRawSvgUpload(String(reader.result || ''), file.name.replace(/\.svg$/i, ''));
    reader.readAsText(file);
}

function applyUploadedSvg() {
    if (!svgPickerState.uploadPreview) return;
    applyChosenSvgToTarget({ customSvg: Object.assign({}, svgPickerState.uploadPreview) });
}

function renderSvgLibraryUI() {
    const targetLbl = document.getElementById('svg-lib-target-label');
    if (targetLbl) {
        targetLbl.textContent = svgPickerState.target.kind === 'chart'
            ? `Destino: ${svgPickerState.target.key === 'chartSecondary' ? 'Gráfico 2' : 'Gráfico 1'} (ISOTYPE / Anatomía / Viñetas)`
            : 'Destino: Capa Overprint (arrastrable y exportable en PDF/PNG)';
    }
    [['local', 'svg-tab-local'], ['online', 'svg-tab-online'], ['upload', 'svg-tab-upload']].forEach(([id, elId]) => {
        const btn = document.getElementById(elId);
        if (!btn) return;
        btn.className = svgPickerState.tab === id
            ? 'px-2.5 py-1 rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/50 text-[11px] font-semibold'
            : 'px-2.5 py-1 rounded-md text-zinc-400 hover:text-zinc-200 border border-transparent text-[11px] font-medium';
    });
    const pLocal = document.getElementById('svg-pane-local');
    const pOnline = document.getElementById('svg-pane-online');
    const pUpload = document.getElementById('svg-pane-upload');
    if (pLocal) pLocal.classList.toggle('hidden', svgPickerState.tab !== 'local');
    if (pOnline) pOnline.classList.toggle('hidden', svgPickerState.tab !== 'online');
    if (pUpload) pUpload.classList.toggle('hidden', svgPickerState.tab !== 'upload');

    if (svgPickerState.tab === 'local') {
        renderSvgCatalogCategories();
        renderSvgLibraryCatalogGrid();
    } else if (svgPickerState.tab === 'online') {
        renderSvgOnlinePane();
    } else {
        renderSvgUploadPane();
    }
}

function renderSvgCatalogCategories() {
    const host = document.getElementById('svg-lib-cats');
    if (!host) return;
    const all = [{ id: 'all', label: `Todos (${SVG_ICON_CATALOG.length})` }].concat(SVG_CATEGORIES);
    host.innerHTML = all.map(c => {
        const on = svgPickerState.cat === c.id;
        return `<button type="button" onclick="setSvgCatalogCategory('${c.id}')" class="px-2 py-0.5 rounded-full border text-[10px] font-mono whitespace-nowrap ${on ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400' : 'bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-zinc-200'}">${escapeHtml(c.label)}</button>`;
    }).join('');
}

function renderSvgLibraryCatalogGrid() {
    const host = document.getElementById('svg-lib-grid');
    if (!host) return;
    const list = searchSvgCatalog(svgPickerState.query, { category: svgPickerState.cat, limit: 200 });
    if (!list.length) {
        host.innerHTML = `<div class="col-span-full text-center text-zinc-400 text-[11px] py-8">No se encontraron pictogramas para «${escapeHtml(svgPickerState.query)}».</div>`;
        return;
    }
    host.innerHTML = list.map(it => {
        const iconSvg = renderSvgIconSnippet(it.id, { size: 28, color: '#f4f4f5' });
        return `<button type="button" onclick="applyLocalSvgIcon('${escapeHtml(it.id)}')" title="${escapeHtml(it.name)}" class="p-2 rounded-lg border border-zinc-800 bg-zinc-950/70 hover:border-cyan-400 hover:bg-zinc-900 flex flex-col items-center gap-1 text-center transition-colors">` +
            `<span class="w-7 h-7 flex items-center justify-center">${iconSvg}</span>` +
            `<span class="text-[9.5px] text-zinc-300 leading-tight truncate w-full">${escapeHtml(it.name)}</span>` +
        `</button>`;
    }).join('');
}

function renderSvgOnlinePane() {
    const host = document.getElementById('svg-online-results');
    if (!host) return;
    if (svgPickerState.onlineBusy) {
        host.innerHTML = `<div class="col-span-full text-center text-cyan-300 text-[11px] py-8">Buscando en Iconify (Lucide, Tabler, Ph, MDI, OpenMoji)…</div>`;
        return;
    }
    if (svgPickerState.onlineError) {
        host.innerHTML = `<div class="col-span-full text-center text-amber-300 text-[11px] py-6 px-3">${escapeHtml(svgPickerState.onlineError)}</div>`;
        return;
    }
    if (!svgPickerState.onlineResults.length) {
        host.innerHTML = `<div class="col-span-full text-center text-zinc-400 text-[11px] py-6">Busca por palabra en inglés o español (ej. <code>bird</code>, <code>music</code>, <code>rocket</code>, <code>heart</code>). Al elegir un icono se incrustará en el proyecto para seguir offline.</div>`;
        return;
    }
    host.innerHTML = svgPickerState.onlineResults.map(r =>
        `<button type="button" onclick="pickIconifyResult('${escapeHtml(r.id)}')" class="p-2 rounded-lg border border-zinc-800 bg-zinc-950/70 hover:border-cyan-400 flex flex-col items-center gap-1 text-center">` +
            `<img src="${escapeHtml(r.svgUrl)}" alt="${escapeHtml(r.name)}" class="w-7 h-7 object-contain" style="filter:invert(0.9);" />` +
            `<span class="text-[8.5px] font-mono text-zinc-400 truncate w-full">${escapeHtml(r.prefix)}</span>` +
            `<span class="text-[9px] text-zinc-200 truncate w-full">${escapeHtml(r.name)}</span>` +
        `</button>`
    ).join('');
}

function renderSvgUploadPane() {
    const preview = document.getElementById('svg-upload-preview');
    const applyBtn = document.getElementById('btn-apply-upload-svg');
    if (!preview) return;
    if (svgPickerState.uploadError) {
        preview.innerHTML = `<p class="text-[11px] text-rose-400">${escapeHtml(svgPickerState.uploadError)}</p>`;
        if (applyBtn) applyBtn.disabled = true;
        return;
    }
    if (!svgPickerState.uploadPreview) {
        preview.innerHTML = `<p class="text-[10.5px] text-zinc-500">Vista previa sanitizada (se eliminan automáticamente scripts, eventos y enlaces externos).</p>`;
        if (applyBtn) applyBtn.disabled = true;
        return;
    }
    const badge = svgPickerState.uploadStripped
        ? `<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 font-mono text-[9px]">Contenido inseguro eliminado</span>`
        : `<span class="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono text-[9px]">SVG limpio</span>`;
    preview.innerHTML =
        `<div class="flex items-center gap-3">` +
            `<div class="w-14 h-14 rounded-lg border border-zinc-700 bg-zinc-900 flex items-center justify-center shrink-0">${renderSvgIconSnippet(svgPickerState.uploadPreview, { size: 42, color: '#f4f4f5' })}</div>` +
            `<div class="min-w-0 space-y-1"><div class="text-[11px] font-semibold text-zinc-100 truncate">${escapeHtml(svgPickerState.uploadName)}</div>${badge}<div class="text-[9.5px] font-mono text-zinc-500">viewBox: ${escapeHtml(svgPickerState.uploadPreview.viewBox)}</div></div>` +
        `</div>`;
    if (applyBtn) applyBtn.disabled = false;
}
