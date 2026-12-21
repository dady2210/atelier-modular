// Búsqueda de fotografías por tema en Wikipedia / Wikimedia Commons (sin API key) y álbum local por lote.
// Todas las URL de Wikipedia/Wikimedia devuelven Access-Control-Allow-Origin: *, aptas para exportar PNG 300 DPI y PDF.

const webPhotoCache = new Map();
const webPhotoState = { query: '', items: [], loading: false, error: '' };
const userAlbum = [];
const ALBUM_MAX_BATCH = 30;
let albumSeq = 0;

async function wikiFetchJson(url) {
    const res = await fetch(url);
    const body = await res.text();
    if (!res.ok) throw new Error(`HTTP ${res.status} al consultar Wikipedia`);
    try {
        return JSON.parse(body);
    } catch (e) {
        if (/too many requests/i.test(body)) throw new Error('Límite temporal de consultas en Wikipedia; espera unos segundos');
        throw new Error('Respuesta inesperada de Wikipedia');
    }
}

async function wikiSearchCandidatesLang(lang, query) {
    const url = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=3&prop=pageimages|images&piprop=name&imlimit=30`;
    const json = await wikiFetchJson(url);
    return extractWikiCandidates(json);
}

/** Busca fotos reales sobre un tema en Wikipedia ES/EN y resuelve URLs CORS + créditos desde Commons. */
async function searchWebPhotos(query) {
    const clean = String(query || '').trim();
    if (!clean) return [];
    const cacheKey = clean.toLowerCase();
    if (webPhotoCache.has(cacheKey)) return webPhotoCache.get(cacheKey);

    const es = await wikiSearchCandidatesLang('es', clean);
    let leads = es.leads;
    let rest = es.rest;
    if (leads.length + rest.length < 8) {
        try {
            const en = await wikiSearchCandidatesLang('en', clean);
            leads = leads.concat(en.leads);
            rest = rest.concat(en.rest);
        } catch (err) {
            if (!leads.length && !rest.length) throw err;
        }
    }

    const ranked = rankCandidateTitles(clean, leads, rest, 18);
    if (!ranked.length) {
        webPhotoCache.set(cacheKey, []);
        return [];
    }

    const infoUrl = `https://es.wikipedia.org/w/api.php?action=query&format=json&origin=*&titles=${encodeURIComponent(ranked.join('|'))}&prop=imageinfo&iiprop=url|size|mime|extmetadata&iiurlwidth=1200`;
    const infoJson = await wikiFetchJson(infoUrl);
    const items = parseCommonsImageInfo(infoJson, ranked).map(it => Object.assign({}, it, {
        credit: { title: it.title, author: it.author, license: it.license, source: it.source }
    }));
    webPhotoCache.set(cacheKey, items);
    return items;
}

function resolveTargetSlot(targetKeyOpt, pageOpt) {
    if (targetKeyOpt && PHOTO_KEYS.includes(targetKeyOpt)) {
        return { page: pageOpt || 'right', key: targetKeyOpt };
    }
    const sel = typeof selectedTarget === 'function' ? selectedTarget() : null;
    if (sel && PHOTO_KEYS.includes(sel.key)) return { page: sel.page, key: sel.key };
    if (!pageOpt && typeof socialActive === 'function' && socialActive() && typeof socialIsContinuous === 'function' && socialIsContinuous() && !state.currentSlots.heroImg && typeof socialBridgesOnSlide === 'function') {
        const bridges = socialBridgesOnSlide(state.social.cur, { includeHidden: false });
        if (bridges.length) return { page: 'soc-' + bridges[0].photoSlide, key: bridges[0].photoSlot };
    }
    return { page: pageOpt || 'right', key: 'heroImg' };
}

function applyPhotoToSlot(photo, targetKeyOpt = null, pageOpt = null) {
    if (!photo || !photo.url) return false;
    const { page, key } = resolveTargetSlot(targetKeyOpt, pageOpt);
    const mod = pageData(page).modules[key];
    if (!mod) return false;
    if (mod.locked) { showToast(`${moduleTag(key, page)} está bloqueado`); return false; }

    mod.url = photo.url;
    delete mod.bankId;
    delete mod.crop;
    if (photo.credit) mod.credit = Object.assign({}, photo.credit);
    else delete mod.credit;
    mod.caption = `FIG. ${figureNumber(page, key)} — ${photo.title || 'Fotografía'}`;

    saveStateToLocalStorage();
    renderA4Page();
    if (typeof renderInspectorList === 'function') renderInspectorList();
    if (typeof renderImageCredits === 'function') renderImageCredits();
    if (typeof syncTypoControls === 'function') syncTypoControls();
    if (typeof maybeAutoChameleon === 'function') maybeAutoChameleon(photo.url);
    showToast(`Foto aplicada a ${moduleTag(key, page)}`);
    return true;
}

function collectPhotoTargets() {
    const pages = bankPageKeys();
    const visible = [], hidden = [];
    pages.forEach(p => {
        const data = pageData(p);
        PHOTO_KEYS.forEach(k => {
            const mod = data.modules[k];
            if (!mod || mod.locked) return;
            const slot = { page: p, key: k };
            const isBridge = typeof isBridgePhotoTarget === 'function' && isBridgePhotoTarget(p, k);
            if (data.currentSlots[k] || isBridge) visible.push(slot);
            else hidden.push(slot);
        });
    });
    return visible.concat(hidden);
}

function applyPhotoListToDocument(photos) {
    const assignments = distributePhotosToSlots(photos, collectPhotoTargets());
    if (!assignments.length) return 0;
    assignments.forEach(({ page, key, photo }) => {
        const mod = pageData(page).modules[key];
        if (!mod) return;
        mod.url = photo.url;
        delete mod.bankId;
        delete mod.crop;
        if (photo.credit) mod.credit = Object.assign({}, photo.credit);
        else delete mod.credit;
        mod.caption = `FIG. ${figureNumber(page, key)} — ${photo.title || 'Fotografía'}`;
    });
    saveStateToLocalStorage();
    renderA4Page();
    if (typeof renderInspectorList === 'function') renderInspectorList();
    if (typeof renderImageCredits === 'function') renderImageCredits();
    if (typeof syncTypoControls === 'function') syncTypoControls();
    return assignments.length;
}

// ---- UI: Buscador web (Wikipedia) ---------------------------------------------------------------
async function runWebPhotoSearch(customQuery) {
    const input = document.getElementById('web-photo-query');
    const query = String(customQuery !== undefined ? customQuery : (input ? input.value : '')).trim();
    if (!query) { showToast('Escribe un tema o personaje para buscar fotos'); return; }
    if (input && customQuery !== undefined) input.value = query;

    webPhotoState.query = query;
    webPhotoState.loading = true;
    webPhotoState.error = '';
    renderWebPhotoResults();

    try {
        webPhotoState.items = await searchWebPhotos(query);
        if (!webPhotoState.items.length) webPhotoState.error = `Sin fotografías libres para «${query}». Prueba con otro término.`;
    } catch (err) {
        console.warn('Búsqueda de fotos:', err);
        webPhotoState.items = [];
        webPhotoState.error = err && err.message ? err.message : 'No se pudo consultar Wikipedia (¿sin conexión?)';
    } finally {
        webPhotoState.loading = false;
        renderWebPhotoResults();
    }
}

function applyWebPhoto(index, targetKey = null) {
    const item = webPhotoState.items[index];
    if (item) applyPhotoToSlot(item, targetKey);
}

function applyWebPhotosToAll() {
    if (!webPhotoState.items.length) return;
    const count = applyPhotoListToDocument(webPhotoState.items);
    showToast(count ? `${count} fotografía${count === 1 ? '' : 's'} de «${webPhotoState.query}» aplicadas` : 'No hay módulos de foto libres');
}

function renderWebPhotoResults() {
    const status = document.getElementById('web-photo-status');
    const grid = document.getElementById('web-photo-results');
    const btnAll = document.getElementById('btn-web-apply-all');
    if (btnAll) btnAll.disabled = !webPhotoState.items.length || webPhotoState.loading;

    if (status) {
        if (webPhotoState.loading) status.innerHTML = `<span class="text-amber-400"><i class="fa-solid fa-spinner fa-spin mr-1"></i>Buscando fotografías de «${escapeHtml(webPhotoState.query)}»…</span>`;
        else if (webPhotoState.error) status.innerHTML = `<span class="text-rose-400">${escapeHtml(webPhotoState.error)}</span>`;
        else if (webPhotoState.items.length) status.textContent = `${webPhotoState.items.length} foto(s) para «${webPhotoState.query}». Clic = bloque activo/principal; «2ª» = secundaria.`;
        else status.textContent = 'Busca un artista, ciudad, movimiento o tema (p. ej. Lady Gaga, Bauhaus, Tokio).';
    }
    if (!grid) return;
    if (webPhotoState.loading || !webPhotoState.items.length) { grid.innerHTML = ''; return; }

    grid.innerHTML = webPhotoState.items.slice(0, 12).map((item, i) =>
        `<div class="group relative rounded-lg overflow-hidden bg-zinc-950 border border-bordercol hover:border-amber-500 transition-colors aspect-[4/3]">` +
        `<button type="button" onclick="applyWebPhoto(${i})" title="${escapeHtml(item.title)} (${item.w}×${item.h})" class="w-full h-full block cursor-pointer">` +
        `<img src="${attrUrl(item.thumb)}" loading="lazy" alt="${escapeHtml(item.title)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">` +
        `</button>` +
        `<button type="button" onclick="event.stopPropagation(); applyWebPhoto(${i}, 'secondaryImg')" title="Colocar en Foto Secundaria" class="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 hover:bg-amber-500 hover:text-black text-white font-mono text-[9px] opacity-0 group-hover:opacity-100 transition-opacity">2ª</button>` +
        `</div>`
    ).join('');
}

// ---- Álbum local por lote -----------------------------------------------------------------------
function cleanAlbumTitle(filename) {
    const stem = String(filename || 'Foto local').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
    return (stem || 'Foto local').slice(0, 70);
}

async function handleAlbumFiles(fileList) {
    const raw = Array.from(fileList || []).filter(f => f && /^image\//i.test(f.type));
    if (!raw.length) { showToast('Elige o arrastra archivos de imagen válidos'); return; }
    const batch = raw.slice(0, ALBUM_MAX_BATCH);
    if (raw.length > ALBUM_MAX_BATCH) showToast(`Se procesarán las primeras ${ALBUM_MAX_BATCH} imágenes`);

    showToast(`Optimizando ${batch.length} foto${batch.length === 1 ? '' : 's'}…`);
    let added = 0;
    for (const file of batch) {
        if (file.size > IMAGE_MAX_FILE_BYTES) continue;
        try {
            const url = await downscaleImageFile(file, 1400, 0.82);
            userAlbum.push({ id: ++albumSeq, title: cleanAlbumTitle(file.name), url });
            added++;
        } catch (err) {
            console.warn('Imagen omitida del álbum:', file.name, err);
        }
    }
    renderUserAlbum();
    showToast(added ? `${added} foto${added === 1 ? '' : 's'} añadidas al álbum` : 'No se pudo procesar ninguna imagen');
}

function placeAlbumPhoto(id, targetKey = null) {
    const photo = userAlbum.find(x => x.id === id);
    if (photo) applyPhotoToSlot(photo, targetKey);
}

function removeAlbumPhoto(id) {
    const idx = userAlbum.findIndex(x => x.id === id);
    if (idx !== -1) {
        userAlbum.splice(idx, 1);
        renderUserAlbum();
    }
}

function clearUserAlbum() {
    userAlbum.length = 0;
    renderUserAlbum();
    showToast('Álbum local vaciado');
}

function applyAlbumToAll() {
    if (!userAlbum.length) return;
    const count = applyPhotoListToDocument(userAlbum);
    showToast(count ? `${count} fotografía${count === 1 ? '' : 's'} del álbum repartidas` : 'No hay módulos de foto libres');
}

function renderUserAlbum() {
    const countEl = document.getElementById('album-count');
    const grid = document.getElementById('user-album-grid');
    const btnAll = document.getElementById('btn-album-apply-all');
    const btnClr = document.getElementById('btn-album-clear');
    if (countEl) countEl.textContent = String(userAlbum.length);
    if (btnAll) btnAll.disabled = !userAlbum.length;
    if (btnClr) btnClr.disabled = !userAlbum.length;
    if (!grid) return;

    if (!userAlbum.length) {
        grid.innerHTML = '';
        return;
    }
    grid.innerHTML = userAlbum.map(item =>
        `<div class="group relative rounded-lg overflow-hidden bg-zinc-950 border border-bordercol hover:border-amber-500 transition-colors aspect-[4/3]">` +
        `<button type="button" draggable="true" ondragstart="event.dataTransfer.setData('application/x-atelier-album', '${item.id}'); event.dataTransfer.effectAllowed = 'copy'" onclick="placeAlbumPhoto(${item.id})" title="${escapeHtml(item.title)} · arrástrala a la hoja" class="w-full h-full block cursor-pointer">` +
        `<img src="${attrUrl(item.url)}" alt="${escapeHtml(item.title)}" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300">` +
        `</button>` +
        `<button type="button" onclick="event.stopPropagation(); removeAlbumPhoto(${item.id})" aria-label="Quitar del álbum" title="Quitar del álbum" class="absolute top-1 right-1 w-4 h-4 rounded-full bg-black/80 hover:bg-rose-500 text-white text-[9px] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">×</button>` +
        `<button type="button" onclick="event.stopPropagation(); placeAlbumAsFreePhoto(${item.id})" title="Añadir como foto libre sobre la hoja" class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/80 hover:bg-amber-500 hover:text-black text-white font-mono text-[9px] opacity-0 group-hover:opacity-100 transition-opacity">＋libre</button>` +
        `<button type="button" onclick="event.stopPropagation(); placeAlbumPhoto(${item.id}, 'secondaryImg')" title="Colocar en Foto Secundaria" class="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/80 hover:bg-amber-500 hover:text-black text-white font-mono text-[9px] opacity-0 group-hover:opacity-100 transition-opacity">2ª</button>` +
        `</div>`
    ).join('');
}

function setupAlbumDropzone() {
    const drop = document.getElementById('album-dropzone');
    if (!drop) return;
    drop.addEventListener('dragover', (e) => {
        e.preventDefault();
        drop.classList.add('border-amber-500', 'bg-amber-500/10');
    });
    drop.addEventListener('dragleave', () => {
        drop.classList.remove('border-amber-500', 'bg-amber-500/10');
    });
    drop.addEventListener('drop', (e) => {
        e.preventDefault();
        drop.classList.remove('border-amber-500', 'bg-amber-500/10');
        if (e.dataTransfer && e.dataTransfer.files) handleAlbumFiles(e.dataTransfer.files);
    });
}
