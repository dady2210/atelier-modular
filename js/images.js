// Imágenes por temática: el banco (js/data/image-bank.js) se elige según el texto de cada hoja. Los píxeles de cada
// temática se cargan bajo demanda (js/data/images/<temática>.js) y se copian a los módulos como datos incrustados.
// Cada foto del banco lleva en su módulo la marca `bankId`: así se distingue de una foto del usuario aunque los píxeles
// de su temática aún no estén cargados (por ejemplo, justo después de recargar la página).
// Sin IA y sin red: mismo resultado en la web, en local y sin conexión.

const PHOTO_KEYS = ['heroImg', 'secondaryImg'];
const imageScripts = new Map();
let imageRequest = 0;

function themeImagesLoaded(theme) {
    return IMAGE_BANK.filter(i => i.theme === theme).every(i => IMAGE_DATA[i.id]);
}

/** Carga (una sola vez) los píxeles de una temática. */
function ensureThemeImages(theme) {
    if (themeImagesLoaded(theme)) return Promise.resolve();
    if (!imageScripts.has(theme)) {
        imageScripts.set(theme, new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = `js/data/images/${theme}.js`;
            script.onload = resolve;
            script.onerror = () => { imageScripts.delete(theme); reject(new Error('No se pudo cargar el banco de imágenes de ' + theme)); };
            document.head.appendChild(script);
        }));
    }
    return imageScripts.get(theme);
}

/** Entrada del banco a la que pertenece la foto de un módulo (por su marca), o null si es una foto del usuario. */
function bankImageOf(mod) {
    if (!mod || !mod.bankId) return null;
    return IMAGE_BANK.find(i => i.id === mod.bankId) || null;
}

/** Una foto se sustituye sola si viene del banco, está vacía o es uno de los antiguos enlaces por defecto de Unsplash. */
function isReplaceablePhoto(mod) {
    if (!mod || !mod.url) return true;
    return !!bankImageOf(mod) || mod.url.startsWith('https://images.unsplash.com/');
}

/** Texto que describe la hoja: titular (doble peso), bajada, cita, cuerpo y colofón. */
function pageTextForImages(page) {
    const m = pageData(page).modules;
    // Palabras clave de foto que dio la IA ([FOTO]): pesan el doble que el resto.
    const hints = ui.photoHints && ui.photoHints[page] ? ui.photoHints[page] + ' ' + ui.photoHints[page] + ' ' : '';
    return hints + [m.headline.text, m.headline.text, m.deck.text, m.quote.text, m.body1.text, m.colophon.title, m.masthead.pub]
        .filter(Boolean).join(' ');
}

/** Hojas cuyas fotos se eligen: las dos del pliego, las páginas de la revista o los 9 paneles del fanzine. */
function bankPageKeys() {
    if (zineActive()) return zinePageKeys();
    if (typeof magazineActive === 'function' && magazineActive()) return magazinePageKeys();
    if (typeof socialActive === 'function' && socialActive()) return socialPageKeys();
    if (typeof infographicActive === 'function' && infographicActive()) return infographicPageKeys();
    return PAGES;
}

const figureNumber = (page, key) => {
    let base = page === 'left' ? 2 : 0;
    if (isZinePageKey(page)) base = zineIndexOfKey(page) * 2;
    else if (typeof isMagPageKey === 'function' && isMagPageKey(page)) base = magIndexOfKey(page) * 2;
    else if (typeof isSocialPageKey === 'function' && isSocialPageKey(page)) base = socialIndexOfKey(page) * 2;
    return String(base + (key === 'heroImg' ? 1 : 2)).padStart(2, '0');
};

/**
 * Elige y coloca las imágenes de todas las hojas según su texto. Respeta los módulos bloqueados y no repite imágenes.
 *   · Automático (cambio de temática, renovar textos): elige dentro del banco de la temática y conserva las fotos del usuario.
 *   · replaceUserPhotos (botón «Imágenes según el texto»): busca en todo el banco (la temática solo desempata) y
 *     también sustituye las fotos del usuario.
 * Devuelve las elecciones aplicadas, o null si una petición posterior la sustituyó.
 */
async function applyBankImages({ theme = state.currentTheme, pages = bankPageKeys(), announce = false, replaceUserPhotos = false } = {}) {
    const token = ++imageRequest;
    const bank = replaceUserPhotos ? IMAGE_BANK : IMAGE_BANK.filter(i => i.theme === theme);

    const used = new Set();
    const lockedIds = new Set();
    bankPageKeys().forEach(page => PHOTO_KEYS.forEach(key => {
        const mod = pageData(page).modules[key];
        if (mod && mod.locked && mod.bankId) { used.add(mod.bankId); lockedIds.add(mod.bankId); }
    }));

    const plan = [];
    for (const page of pages) {
        const data = pageData(page);
        const replaceable = (k) => !data.modules[k].locked && (replaceUserPhotos || isReplaceablePhoto(data.modules[k]));
        const isVisiblePhoto = (k) => !!(data.currentSlots[k] || (typeof isBridgePhotoTarget === 'function' && isBridgePhotoTarget(page, k)));
        const free = PHOTO_KEYS.filter(k => isVisiblePhoto(k) && replaceable(k));
        // Fotos que la plantilla de esta hoja no muestra (fanzine): también siguen a la temática, sin gastar fotos únicas.
        const hidden = PHOTO_KEYS.filter(k => !isVisiblePhoto(k) && replaceable(k));
        const taken = [];
        if (free.length) {
            // Con más hojas que fotos en el banco (fanzine) se admiten repeticiones entre hojas, nunca dentro de una.
            if (bank.filter(i => !used.has(i.id)).length < free.length) { used.clear(); lockedIds.forEach(id => used.add(id)); }
            const picks = pickImages(pageTextForImages(page), bank, { theme, count: free.length, exclude: [...used] });
            picks.forEach((p, i) => { used.add(p.image.id); taken.push(p.image.id); plan.push({ page, key: free[i], image: p.image, matched: p.matched }); });
        }
        if (hidden.length) {
            pickImages(pageTextForImages(page), bank, { theme, count: hidden.length, exclude: taken })
                .forEach((p, i) => plan.push({ page, key: hidden[i], image: p.image, matched: [] }));
        }
    }

    try {
        await Promise.all([...new Set(plan.map(p => p.image.theme))].map(ensureThemeImages));
    } catch (err) {
        console.warn(err);
        showToast('No se pudieron cargar las imágenes de la temática');
        return null;
    }
    if (token !== imageRequest) return null; // llegó una petición más reciente

    plan.forEach(p => {
        const mod = pageData(p.page).modules[p.key];
        mod.url = IMAGE_DATA[p.image.id];
        mod.bankId = p.image.id;
        delete mod.credit;
        mod.caption = `FIG. ${figureNumber(p.page, p.key)} — ${p.image.title}`;
    });
    saveStateToLocalStorage();
    renderA4Page();
    renderImageCredits();
    if (announce) {
        const words = [...new Set(plan.flatMap(p => p.matched))];
        showToast(words.length ? `Imágenes según el texto (coinciden: ${words.slice(0, 4).join(', ')})` : 'Imágenes de la temática (el texto no coincide con ninguna etiqueta)');
    }
    return plan;
}

/** Botón «Imágenes según el texto»: vuelve a elegir con el texto que hay ahora. */
function matchImagesToText() {
    return applyBankImages({ announce: true, replaceUserPhotos: true });
}

/**
 * Rellena los píxeles de cualquier foto del banco cuya `url` se omitió al guardar/serializar (en pliego,
 * fanzine o revista). Los temas ya cargados se resuelven al instante sin red ni re-render innecesario.
 */
async function hydrateDocumentImages() {
    const records = [state, state.left];
    if (typeof zineActive === 'function' && zineActive() && state.zine) {
        records.push(state.zine.saved && state.zine.saved.page, ...(state.zine.panels || []));
    }
    if (typeof magazineActive === 'function' && magazineActive() && state.magazine) {
        const sv = state.magazine.saved || {};
        records.push(sv.pageRight, sv.pageLeft, ...(state.magazine.pages || []));
    }
    if (typeof socialActive === 'function' && socialActive() && state.social) {
        const sv = state.social.saved || {};
        records.push(sv.pageRight, sv.pageLeft, ...(state.social.slides || []));
    }
    const pending = [];
    records.filter(Boolean).forEach(rec => {
        if (!rec.modules) return;
        PHOTO_KEYS.forEach(key => {
            const mod = rec.modules[key];
            if (mod && mod.bankId && !mod.url) pending.push(mod);
        });
    });
    if (!pending.length) return false;
    const themes = new Set(pending.map(mod => (bankImageOf(mod) || { theme: 'architecture' }).theme));
    try { await Promise.all([...themes].map(ensureThemeImages)); } catch (err) { console.warn(err); }
    let changed = false;
    pending.forEach(mod => {
        if (IMAGE_DATA[mod.bankId]) {
            mod.url = IMAGE_DATA[mod.bankId];
            changed = true;
        }
    });
    if (changed && typeof renderA4Page === 'function') {
        renderA4Page();
        renderImageCredits();
    }
    return changed;
}

// ---- Créditos ------------------------------------------------------------------------------------------------------
/** Imágenes del banco que se están usando en las hojas visibles. */
function imagesInUse() {
    const found = new Map();
    const keys = zineActive() ? zinePageKeys() : (typeof magazineActive === 'function' && magazineActive() ? magazinePageKeys() : (typeof socialActive === 'function' && socialActive() ? socialPageKeys() : activePages()));
    keys.forEach(page => PHOTO_KEYS.forEach(key => {
        const mod = pageData(page).modules[key];
        const img = bankImageOf(mod) || (mod && mod.credit);
        if (img) found.set(img.id || img.source || img.title, img);
    }));
    return [...found.values()];
}

function creditLine(img) {
    return `${img.title} — ${img.author} (${img.license}). ${img.source}`;
}

function renderImageCredits() {
    const box = document.getElementById('image-credits');
    if (!box) return;
    const used = imagesInUse();
    box.innerHTML = used.length
        ? used.map(i => `<li class="leading-snug"><span class="text-zinc-200">${escapeHtml(i.title)}</span> · ${escapeHtml(i.author)} · <span class="text-amber-400/90">${escapeHtml(i.license)}</span> · <a href="${attrUrl(i.source)}" target="_blank" rel="noopener noreferrer" class="underline hover:text-white">origen</a></li>`).join('')
        : '<li class="text-zinc-500">Las fotos de las hojas no proceden del banco (son tuyas).</li>';
}

async function copyImageCredits() {
    const used = imagesInUse();
    if (!used.length) { showToast('No hay imágenes del banco en uso'); return; }
    const text = 'Imágenes: ' + used.map(creditLine).join(' | ');
    try {
        await navigator.clipboard.writeText(text);
        showToast('Créditos copiados');
    } catch (err) {
        console.warn(err);
        showToast('No se pudo copiar al portapapeles');
    }
}
