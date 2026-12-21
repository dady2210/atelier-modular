// Persistencia en IndexedDB (sin límite práctico de ~5 MB de localStorage) y gestor de múltiples proyectos.
// Degrada en silencio si IndexedDB no está disponible en algún entorno privado o restringido.

const IDB_NAME = 'atelier_modular_db';
const IDB_VERSION = 2; // v2 (Fase 4): añade el almacén `references`; kv y projects no cambian
const IDB_KV_STORE = 'kv';
const IDB_PROJECTS_STORE = 'projects';
const IDB_REFERENCES_STORE = 'references';

let idbHandlePromise = null;
let idbBroken = false;
let projectsCache = [];
let activeProjectId = null;
let projectsFilterQuery = '';
let lastAutosaveBytes = 0;
const idbInflight = new Set();
let projectThumbTimer = null;

function idbAvailable() {
    return !idbBroken && typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function openAtelierDb() {
    if (!idbAvailable()) return Promise.resolve(null);
    if (idbHandlePromise) return idbHandlePromise;
    idbHandlePromise = new Promise((resolve) => {
        try {
            const req = indexedDB.open(IDB_NAME, IDB_VERSION);
            req.onupgradeneeded = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains(IDB_KV_STORE)) {
                    db.createObjectStore(IDB_KV_STORE, { keyPath: 'key' });
                }
                if (!db.objectStoreNames.contains(IDB_PROJECTS_STORE)) {
                    db.createObjectStore(IDB_PROJECTS_STORE, { keyPath: 'id' });
                }
                if (!db.objectStoreNames.contains(IDB_REFERENCES_STORE)) {
                    db.createObjectStore(IDB_REFERENCES_STORE, { keyPath: 'id' });
                }
            };
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => {
                idbBroken = true;
                resolve(null);
            };
            req.onblocked = () => resolve(null);
        } catch (err) {
            idbBroken = true;
            resolve(null);
        }
    });
    return idbHandlePromise;
}

function idbRun(storeName, mode, op) {
    const p = openAtelierDb().then((db) => {
        if (!db) return null;
        return new Promise((resolve) => {
            try {
                const tx = db.transaction(storeName, mode);
                const store = tx.objectStore(storeName);
                const req = op(store);
                let result = null;
                if (req && 'onsuccess' in req) {
                    req.onsuccess = () => { result = req.result; };
                    req.onerror = () => resolve(null);
                }
                tx.oncomplete = () => resolve(result);
                tx.onerror = () => resolve(null);
                tx.onabort = () => resolve(null);
            } catch (err) {
                resolve(null);
            }
        });
    });
    idbInflight.add(p);
    p.finally(() => idbInflight.delete(p));
    return p;
}

/** Biblioteca de referencias visuales propias (Fase 4): análisis, patrón y procedencia; nunca la imagen original. */
async function idbListReferences() {
    const rows = await idbRun(IDB_REFERENCES_STORE, 'readonly', (s) => s.getAll());
    return Array.isArray(rows) ? rows : [];
}

async function idbPutReference(record) {
    if (!record || !record.id) return null;
    return idbRun(IDB_REFERENCES_STORE, 'readwrite', (s) => s.put(record));
}

async function idbDeleteReference(id) {
    return idbRun(IDB_REFERENCES_STORE, 'readwrite', (s) => s.delete(id));
}

async function idbGetKv(key) {
    const row = await idbRun(IDB_KV_STORE, 'readonly', (s) => s.get(key));
    return row ? row : null;
}

async function idbSetKv(key, value) {
    const record = Object.assign({}, value, { key });
    const res = await idbRun(IDB_KV_STORE, 'readwrite', (s) => s.put(record));
    return res !== null;
}

async function idbDelKv(key) {
    await idbRun(IDB_KV_STORE, 'readwrite', (s) => s.delete(key));
}

async function idbSaveAutosave(payload, updatedAt = Date.now(), knownBytes = null) {
    if (!idbAvailable()) return false;
    if (Number.isFinite(knownBytes)) lastAutosaveBytes = knownBytes;
    return idbSetKv('autosave', {
        payload,
        updatedAt,
        activeProjectId: activeProjectId || null
    });
}

async function idbLoadAutosave() {
    return idbGetKv('autosave');
}

async function idbClearAutosave() {
    activeProjectId = null;
    await idbDelKv('autosave');
}

async function idbListProjects() {
    const rows = await idbRun(IDB_PROJECTS_STORE, 'readonly', (s) => s.getAll());
    if (!Array.isArray(rows)) return [];
    const clean = rows.map(r => sanitizeProjectRecord(r)).filter(Boolean);
    clean.sort((a, b) => b.updatedAt - a.updatedAt);
    projectsCache = clean;
    return clean;
}

async function idbGetProject(id) {
    if (!id) return null;
    const row = await idbRun(IDB_PROJECTS_STORE, 'readonly', (s) => s.get(id));
    return sanitizeProjectRecord(row);
}

async function idbPutProject(record) {
    const clean = sanitizeProjectRecord(record);
    if (!clean) return false;
    const res = await idbRun(IDB_PROJECTS_STORE, 'readwrite', (s) => s.put(clean));
    return res !== null;
}

async function idbDeleteProject(id) {
    if (!id) return;
    await idbRun(IDB_PROJECTS_STORE, 'readwrite', (s) => s.delete(id));
}

function syncProjectStorageBadge(docBytes = null) {
    if (Number.isFinite(docBytes) && docBytes > 0) lastAutosaveBytes = docBytes;
    const badge = document.getElementById('storage-engine-badge');
    if (badge) {
        const eng = idbAvailable() ? 'IndexedDB' : 'localStorage';
        const sizeTxt = lastAutosaveBytes > 0 ? ` · ${formatBytes(lastAutosaveBytes)}` : '';
        badge.textContent = eng + sizeTxt;
    }
    const countEl = document.getElementById('projects-count');
    if (countEl) countEl.textContent = String(projectsCache.length);
}

async function initProjectStorage() {
    const db = await openAtelierDb();
    if (!db) {
        syncProjectStorageBadge();
        return false;
    }
    try {
        const [auto, favRow] = await Promise.all([
            idbLoadAutosave(),
            idbGetKv('favorites'),
            idbListProjects()
        ]);
        let lsRaw = null;
        let lsTs = 0;
        try {
            lsRaw = localStorage.getItem(STORAGE_KEY);
            lsTs = parseInt(localStorage.getItem(STORAGE_TS_KEY) || '0', 10) || 0;
        } catch (e) { /* ignorar */ }

        if (auto && auto.payload && (!lsRaw || (auto.updatedAt || 0) > lsTs + 500)) {
            const result = sanitizeProject(auto.payload, projectCtx());
            if (result.ok) {
                if (auto.activeProjectId) activeProjectId = auto.activeProjectId;
                mergeIntoState(result.state);
                applyAllFromState();
                if (typeof hydrateDocumentImages === 'function') hydrateDocumentImages();
                try {
                    const serialized = JSON.stringify(buildPayload());
                    lastCommittedJson = serialized;
                    lastAutosaveBytes = serialized.length;
                } catch (e) { /* ignorar */ }
            }
        } else if (auto && auto.activeProjectId) {
            activeProjectId = auto.activeProjectId;
        }

        if (favRow && Array.isArray(favRow.items) && typeof sanitizeFavorites === 'function') {
            let lsFavs = [];
            try { lsFavs = JSON.parse(localStorage.getItem(FAVORITES_KEY) || '[]'); } catch (e) { lsFavs = []; }
            if (!lsFavs.length && favRow.items.length) {
                favorites = sanitizeFavorites(favRow.items, projectCtx());
                if (typeof renderFavoritesList === 'function') renderFavoritesList();
            }
        }

        if (typeof loadCustomPdfFontsFromIdb === 'function') {
            await loadCustomPdfFontsFromIdb();
        }
        syncProjectStorageBadge();
        if (!document.getElementById('projects-modal')?.classList.contains('hidden')) {
            renderProjectsList();
        }
        return true;
    } catch (err) {
        console.warn('No se pudo inicializar IndexedDB:', err);
        syncProjectStorageBadge();
        return false;
    }
}

// ---- Modal Gestor de Proyectos (#projects-modal) ------------------------------------------------
function openProjectsModal() {
    const modal = document.getElementById('projects-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const q = document.getElementById('projects-search-input');
    if (q) q.value = projectsFilterQuery;
    renderProjectsList();
    idbListProjects().then(() => {
        syncProjectStorageBadge();
        renderProjectsList();
    });
}

function closeProjectsModal() {
    const modal = document.getElementById('projects-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function filterProjectsList(query) {
    projectsFilterQuery = String(query || '').trim().toLowerCase();
    renderProjectsList();
}

function renderProjectsList() {
    const listEl = document.getElementById('projects-modal-list');
    const summaryEl = document.getElementById('projects-storage-summary');
    const updateBtn = document.getElementById('btn-project-save-current');
    const totalBytes = projectsCache.reduce((n, p) => n + (p.bytes || 0), 0);
    if (summaryEl) {
        const eng = idbAvailable() ? 'IndexedDB activo (sin límite de 5 MB)' : 'Modo respaldo localStorage';
        summaryEl.textContent = `${eng} · ${projectsCache.length} proyecto${projectsCache.length === 1 ? '' : 's'} · ${formatBytes(totalBytes)} guardados`;
    }
    if (updateBtn) {
        const cur = projectsCache.find(p => p.id === activeProjectId);
        updateBtn.innerHTML = cur
            ? `<i class="fa-solid fa-floppy-disk"></i> Actualizar «${escapeHtml(cur.name.slice(0, 22))}»`
            : `<i class="fa-solid fa-floppy-disk"></i> Guardar proyecto actual`;
    }
    syncProjectStorageBadge();
    if (!listEl) return;
    if (!idbAvailable()) {
        listEl.innerHTML = '<div class="col-span-full rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-[11px] text-amber-200">IndexedDB no está disponible en este contexto del navegador. Puedes seguir usando Guardar .JSON y Cargar .JSON.</div>';
        return;
    }
    const items = projectsFilterQuery
        ? projectsCache.filter(p => `${p.name} ${p.mode} ${p.format} ${p.theme}`.toLowerCase().includes(projectsFilterQuery))
        : projectsCache;
    if (!items.length) {
        listEl.innerHTML = `<div class="col-span-full rounded-xl border border-dashed border-zinc-700 bg-zinc-950/60 p-6 text-center text-[11px] text-zinc-400">${projectsCache.length ? 'No hay proyectos que coincidan con el filtro.' : 'Aún no hay proyectos guardados en IndexedDB. Pulsa «Guardar proyecto actual» para crear el primero.'}</div>`;
        return;
    }
    listEl.innerHTML = items.map(p => {
        const isActive = p.id === activeProjectId;
        const thumb = p.thumb
            ? `<img src="${attrUrl(p.thumb)}" alt="" class="w-full h-full object-cover">`
            : '<i class="fa-regular fa-file-lines text-zinc-600 text-lg"></i>';
        const d = new Date(p.updatedAt);
        const dateStr = isNaN(d.getTime()) ? '' : d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
        return `<div class="rounded-xl border ${isActive ? 'border-amber-500/70 bg-amber-500/5' : 'border-zinc-800 bg-zinc-950/70'} p-2.5 flex gap-2.5 items-start">` +
            `<button type="button" onclick="openSavedProject('${escapeHtml(p.id)}')" class="shrink-0 w-14 h-20 rounded-lg overflow-hidden bg-zinc-900 border border-zinc-700 flex items-center justify-center hover:border-amber-400" title="Abrir proyecto">${thumb}</button>` +
            `<div class="min-w-0 flex-1 space-y-1">` +
                `<div class="flex items-start justify-between gap-1.5">` +
                    `<button type="button" onclick="openSavedProject('${escapeHtml(p.id)}')" class="text-left text-[11.5px] font-bold text-zinc-100 hover:text-amber-300 truncate">${escapeHtml(p.name)}</button>` +
                    (isActive ? '<span class="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono text-[8.5px] uppercase shrink-0">Activo</span>' : '') +
                `</div>` +
                `<div class="flex flex-wrap items-center gap-1 text-[9.5px] font-mono text-zinc-400">` +
                    `<span class="px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-200">${escapeHtml(p.mode)}</span>` +
                    `<span>${escapeHtml(p.format)}</span><span>·</span><span>${p.pages} pág.</span><span>·</span><span>${formatBytes(p.bytes)}</span>` +
                `</div>` +
                `<div class="text-[9.5px] text-zinc-500">${escapeHtml(dateStr)}</div>` +
                `<div class="flex flex-wrap items-center gap-1 pt-0.5">` +
                    `<button type="button" onclick="openSavedProject('${escapeHtml(p.id)}')" class="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold text-[9.5px]">Abrir</button>` +
                    `<button type="button" onclick="duplicateSavedProject('${escapeHtml(p.id)}')" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[9.5px]" title="Duplicar">Duplicar</button>` +
                    `<button type="button" onclick="renameSavedProject('${escapeHtml(p.id)}')" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[9.5px]" title="Renombrar">Renombrar</button>` +
                    `<button type="button" onclick="exportSavedProjectJson('${escapeHtml(p.id)}')" class="px-1.5 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[9.5px]" title="Descargar .JSON">.JSON</button>` +
                    `<button type="button" onclick="deleteSavedProject('${escapeHtml(p.id)}')" class="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-rose-500/20 text-zinc-400 hover:text-rose-300 text-[9.5px]" title="Eliminar">Eliminar</button>` +
                `</div>` +
            `</div>` +
        `</div>`;
    }).join('');
}

async function saveCurrentProject({ asNew = false, name = null, quiet = false, skipThumb = false } = {}) {
    if (!idbAvailable()) {
        if (!quiet && typeof showToast === 'function') showToast('IndexedDB no disponible; usa Guardar .JSON');
        return null;
    }
    flushSave();
    const payload = buildPayload();
    const sum = projectSummary(payload);
    const existing = !asNew && activeProjectId ? projectsCache.find(p => p.id === activeProjectId) : null;
    let projectName = name;
    if (!projectName) {
        if (existing) projectName = existing.name;
        else {
            const defName = defaultProjectTitle(payload);
            const asked = quiet ? defName : prompt('Nombre del proyecto:', defName);
            if (asked === null) return null;
            projectName = asked.trim() || defName;
        }
    }
    const now = Date.now();
    const record = sanitizeProjectRecord({
        id: existing ? existing.id : makeProjectId(now),
        name: projectName,
        createdAt: existing ? existing.createdAt : now,
        updatedAt: now,
        bytes: sum.bytes,
        thumb: existing ? existing.thumb : null,
        payload
    });
    if (!record) return null;
    const ok = await idbPutProject(record);
    if (!ok) {
        if (!quiet && typeof showToast === 'function') showToast('No se pudo guardar en IndexedDB');
        return null;
    }
    activeProjectId = record.id;
    await idbSaveAutosave(payload, now, record.bytes);
    await idbListProjects();
    renderProjectsList();
    if (!quiet && typeof showToast === 'function') {
        showToast(existing ? `Proyecto actualizado: ${record.name}` : `Proyecto guardado: ${record.name}`);
    }
    if (projectThumbTimer) {
        clearTimeout(projectThumbTimer);
        projectThumbTimer = null;
    }
    if (!skipThumb && !(typeof exporting !== 'undefined' && exporting) && typeof makeFavoriteThumb === 'function') {
        projectThumbTimer = setTimeout(() => {
            projectThumbTimer = null;
            if (typeof exporting !== 'undefined' && exporting) return;
            makeFavoriteThumb().then(async (thumb) => {
                if (!thumb || thumb.length > MAX_THUMB_BYTES) return;
                record.thumb = thumb;
                await idbPutProject(record);
                await idbListProjects();
                renderProjectsList();
            }).catch(() => { /* miniatura opcional */ });
        }, 180);
    }
    return record;
}

async function openSavedProject(id) {
    const rec = await idbGetProject(id);
    if (!rec) {
        if (typeof showToast === 'function') showToast('No se encontró el proyecto');
        return false;
    }
    const result = sanitizeProject(rec.payload, projectCtx());
    if (!result.ok) {
        if (typeof showToast === 'function') showToast('El proyecto guardado está dañado');
        return false;
    }
    mergeIntoState(result.state);
    activeProjectId = rec.id;
    applyAllFromState();
    if (typeof hydrateDocumentImages === 'function') hydrateDocumentImages();
    saveNow();
    closeProjectsModal();
    renderProjectsList();
    if (typeof showToast === 'function') showToast(`Proyecto abierto: ${rec.name}`);
    return true;
}

async function duplicateSavedProject(id) {
    const rec = await idbGetProject(id);
    if (!rec) return null;
    const now = Date.now();
    const copy = sanitizeProjectRecord(Object.assign({}, rec, {
        id: makeProjectId(now),
        name: `${rec.name} (copia)`.slice(0, MAX_PROJECT_NAME_LEN),
        createdAt: now,
        updatedAt: now
    }));
    if (!copy) return null;
    await idbPutProject(copy);
    await idbListProjects();
    renderProjectsList();
    if (typeof showToast === 'function') showToast(`Duplicado: ${copy.name}`);
    return copy;
}

async function renameSavedProject(id) {
    const rec = await idbGetProject(id);
    if (!rec) return null;
    const nextName = prompt('Nuevo nombre del proyecto:', rec.name);
    if (nextName === null) return null;
    const clean = nextName.trim().slice(0, MAX_PROJECT_NAME_LEN);
    if (!clean) return null;
    rec.name = clean;
    rec.updatedAt = Date.now();
    await idbPutProject(rec);
    await idbListProjects();
    renderProjectsList();
    if (typeof showToast === 'function') showToast(`Renombrado: ${rec.name}`);
    return rec;
}

async function deleteSavedProject(id) {
    const rec = projectsCache.find(p => p.id === id);
    if (!rec) return;
    if (!confirm(`¿Eliminar el proyecto «${rec.name}» de IndexedDB?`)) return;
    await idbDeleteProject(id);
    if (activeProjectId === id) activeProjectId = null;
    await idbListProjects();
    renderProjectsList();
    if (typeof showToast === 'function') showToast(`Proyecto eliminado: ${rec.name}`);
}

async function exportSavedProjectJson(id) {
    const rec = await idbGetProject(id);
    if (!rec) return;
    const slug = rec.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 32) || 'proyecto';
    const data = {
        generator: 'Atelier Modular Editorial Layout Engine',
        version: '3.0',
        date: new Date(rec.updatedAt).toISOString(),
        state: rec.payload
    };
    downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `atelier-${slug}-${rec.id}.json`);
    if (typeof showToast === 'function') showToast(`Exportado .JSON: ${rec.name}`);
}
