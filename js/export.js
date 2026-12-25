// Exportación: PNG a 300 DPI (modern-screenshot) (filtros de imagen horneados en píxeles), proyecto .json (validado) e impresión.

const EXPORT_DPI = 300;
const MAX_EXPORT_DIMENSION = 8000;
const MAX_IMPORT_BYTES = 60 * 1024 * 1024;
let exporting = false;

function downloadBlob(blob, filename) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 4000);
}

let embeddedFontCss = null;

function invalidateEmbeddedFontCss() {
    embeddedFontCss = null;
}

async function fetchAsDataUrl(url) {
    const blob = await (await fetch(url)).blob();
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

/**
 * CSS @font-face con las tipografías web ya incrustadas (solo subconjunto latino, suficiente para español).
 * El navegador no deja leer las reglas de la hoja de Google Fonts, así que se descarga y se convierte una vez.
 */
async function getEmbeddedFontCss() {
    if ((typeof isFontOfflineMode === 'function' && isFontOfflineMode()) || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
        return '';
    }
    if (embeddedFontCss !== null) return embeddedFontCss;
    const parts = [];
    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"][href*="fonts.googleapis.com"]'));
    for (const link of links) {
        try {
            const css = await (await fetch(link.href)).text();
            for (const block of css.split(/(?=\/\*\s*[\w-]+\s*\*\/\s*@font-face)/)) {
                if (!block.includes('@font-face')) continue;
                const subset = (block.match(/^\/\*\s*([\w-]+)\s*\*\//) || [])[1];
                if (subset && subset !== 'latin') continue;
                const src = block.match(/url\((https:[^)]+)\)/);
                if (!src) continue;
                const dataUrl = await fetchAsDataUrl(src[1]);
                parts.push(block.replace(/^\/\*[^*]*\*\/\s*/, '').replace(src[1], () => dataUrl));
            }
        } catch (err) {
            console.warn('No se pudieron incrustar las fuentes de', link.href, err);
        }
    }
    embeddedFontCss = parts.join('\n');
    return embeddedFontCss;
}

const EXPORT_HIDDEN_IDS = new Set(['sheet-guides', 'sheet-baseline-grid', 'spread-left-baseline-grid', 'left-guides', 'bleed-marks-overlay', 'social-safe-overlay', 'studio3d-modal', 'sequencer-modal', 'instagram-modal', 'font-browser-modal', 'svg-library-modal', 'projects-modal', 'art-direction-modal', 'inline-format-toolbar']);

/** Excluye del PNG los elementos de edición (candados, guías, rejilla de línea base, botones de foto, marcas de sangrado y controles overprint). */
function exportNodeFilter(node) {
    if (node.nodeType !== 1) return true;
    return !(EXPORT_HIDDEN_IDS.has(node.id) || node.classList.contains('lock-btn-overlay') || node.classList.contains('img-upload-btn')
        || node.classList.contains('module-grip') || node.classList.contains('module-tag') || node.classList.contains('module-handle') || node.classList.contains('module-ghost')
        || node.classList.contains('social-bridge-ui')
        || node.classList.contains('overprint-controls') || node.classList.contains('overprint-handle') || node.classList.contains('overprint-snap-dot') || node.classList.contains('riso-sim-overlay'));
}

const EXPORT_TEXT_SKIP_CLASSES = ['ed-dropcap-char', 'maximalist-pill', 'collage-tape', 'riot-cross', 'street-num', 'social-bridge-frame', 'overprint-item', 'module-grip', 'module-tag', 'module-handle', 'lock-btn-overlay', 'img-upload-btn'];

/**
 * Marca en el DOM en vivo los elementos de texto de cabecera/etiqueta que caben en 1 sola línea real,
 * para que el clon SVG de modern-screenshot preserve nowrap y no los parta por redondeo subpíxel.
 */
function markLiveSingleLineTexts(root) {
    const marked = [];
    if (!root || !document.createRange) return marked;
    const candidates = root.querySelectorAll('[data-mod-key="masthead"] h2, [data-mod-key="masthead"] span, [data-fit-role="deck-kicker"], cite');
    const range = document.createRange();
    candidates.forEach(el => {
        if (!el || !el.textContent || !el.textContent.trim()) return;
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        range.selectNodeContents(el);
        const rects = Array.from(range.getClientRects()).filter(r => r.width > 0.5 && r.height > 0.5);
        if (!rects.length) return;
        const fs = parseFloat(cs.fontSize) || 10;
        let minTop = Infinity, maxTop = -Infinity;
        rects.forEach(r => { if (r.top < minTop) minTop = r.top; if (r.top > maxTop) maxTop = r.top; });
        if ((maxTop - minTop) < fs * 0.55) {
            el.setAttribute('data-export-nowrap', '1');
            marked.push(el);
        }
    });
    return marked;
}

/**
 * Callback real de modern-screenshot@4.6.0 (`onCloneNode(clonedRoot)`):
 * sustituye imágenes clonadas por su versión horneada, limpia contornos de edición
 * y descongela dimensiones subpíxel en textos autoajustables para evitar saltos de línea artificiales.
 */
function makeExportCloneHandler(baked) {
    const applyOne = (clone) => {
        if (clone.nodeType !== 1) return;
        if (clone.classList.contains('module-cell')) {
            clone.classList.remove('is-selected', 'is-locating');
            clone.style.outline = 'none';
            clone.style.outlineOffset = '0px';
            clone.style.transform = 'none';
            clone.style.transition = 'none';
        }
        if (clone.classList.contains('overprint-item')) {
            clone.classList.remove('is-selected');
            clone.style.outline = 'none';
        }
        if (clone.classList.contains('social-bridge-frame')) {
            clone.classList.remove('is-selected');
        }
        if (clone.classList.contains('img-mode-duotone') || clone.classList.contains('img-mode-bw') || clone.classList.contains('img-mode-normal')) {
            if (clone.querySelector('img[data-bake-id]') && baked.size) {
                clone.classList.remove('img-mode-duotone', 'img-mode-bw', 'img-mode-normal');
                clone.style.backgroundColor = 'transparent';
            }
        }
        if (clone.tagName === 'IMG') {
            if (clone.classList.contains('overprint-qr-img')) return;
            const url = baked.get(clone.getAttribute('data-bake-id'));
            if (!url) return;
            clone.removeAttribute('crossorigin');
            clone.setAttribute('src', url);
            clone.style.cssText = 'width:100%;height:100%;object-fit:fill;filter:none;mix-blend-mode:normal;transform:none;transition:none;';
            return;
        }
        if (clone.getAttribute('data-export-nowrap') === '1') {
            clone.removeAttribute('data-export-nowrap');
            clone.style.width = 'auto';
            clone.style.inlineSize = 'auto';
            clone.style.height = 'auto';
            clone.style.blockSize = 'auto';
            clone.style.whiteSpace = 'nowrap';
            return;
        }
        const fitRole = clone.getAttribute('data-fit-role');
        if (fitRole === 'body-copy' || fitRole === 'vertical-pub') return;
        const isTextTag = clone.tagName === 'H1' || clone.tagName === 'H2' || clone.tagName === 'P' || clone.tagName === 'BLOCKQUOTE' || clone.tagName === 'CITE' || clone.tagName === 'SPAN';
        if (isTextTag && clone.closest && clone.closest('.module-cell') && !EXPORT_TEXT_SKIP_CLASSES.some(cls => clone.classList.contains(cls))) {
            clone.style.height = 'auto';
            clone.style.blockSize = 'auto';
            if (!clone.classList.contains('w-full')) {
                clone.style.width = 'auto';
                clone.style.inlineSize = 'auto';
            }
        }
    };
    return (clonedRoot) => {
        if (!clonedRoot || clonedRoot.nodeType !== 1) return;
        applyOne(clonedRoot);
        if (clonedRoot.querySelectorAll) {
            clonedRoot.querySelectorAll('*').forEach(applyOne);
        }
    };
}

/** Cola de capturas: dos renders simultáneos del mismo DOM se pisarían los atributos temporales. */
let captureQueue = Promise.resolve();

/**
 * Renderiza la hoja (o el pliego) a un canvas con el motor del navegador.
 * Las imágenes se hornean aparte (filtros reales) y las fuentes se incrustan.
 * Devuelve { canvas, failedImages }.
 */
function captureStageCanvas(scale, opts = {}) {
    const run = async () => {
        if (typeof modernScreenshot === 'undefined') throw new Error('Librería de exportación no disponible');
        const isSpread = state.viewMode === 'spread';
        const targetId = isSpread ? 'spread-wrapper' : 'a4-sheet';
        const target = document.getElementById(targetId);
        if (!target) throw new Error('No hay hoja que exportar');

        const stage = isSpread ? getStageDesignSize() : getSheetDesignSize();
        const onDarkPaper = !paperIsLight();
        const imgs = Array.from(target.querySelectorAll('img'));
        const baked = new Map();
        let failedImages = 0;
        let markedNowrap = [];

        // El acabado de pantalla completa (grano, sombras, descalce de color) es solo para mirar: no se cuela en lo que se exporta.
        const finishClasses = ['print-finish-glossy', 'print-finish-newsprint', 'print-finish-off'].filter(c => document.body.classList.contains(c));
        const editorTexClasses = ['editor-tex-on', 'editor-tex-newsprint'].filter(c => document.body.classList.contains(c));
        const stripFinish = !opts.keepFinish && document.body.classList.contains('presenting');
        const stripEditorTex = !opts.keepFinish && editorTexClasses.length > 0;
        if (typeof suspendBeatTransform === 'function') suspendBeatTransform(true);
        if (stripFinish) {
            finishClasses.forEach(c => document.body.classList.remove(c));
            document.body.classList.add('print-finish-off');
        }
        if (stripEditorTex) {
            editorTexClasses.forEach(c => document.body.classList.remove(c));
        }

        try {
            if (document.fonts && document.fonts.ready) await document.fonts.ready;
            if (typeof hydrateDocumentImages === 'function') await hydrateDocumentImages();
            fitAllTextModules();
            const fontCss = await getEmbeddedFontCss();

            imgs.forEach((img, i) => img.setAttribute('data-bake-id', String(i)));
            const risoCfg = !opts.skipRiso && typeof activeRisoBakeConfig === 'function' ? activeRisoBakeConfig() : null;
            await Promise.all(imgs.map(async (img, i) => {
                if (img.classList.contains('overprint-qr-img') || img.classList.contains('riso-sim-overlay')) return;
                try {
                    const src = img.currentSrc || img.src || '';
                    const keepAlpha = (!risoCfg && state.imageFilter === 'normal' && src.startsWith('data:image/png')) || parseFloat(img.dataset.radius || '0') > 0 || img.dataset.fit === 'contain';
                    const url = await bakeImageElement(img, scale, state.imageFilter, state.accentColor, onDarkPaper, keepAlpha ? 'image/png' : 'image/jpeg', 0.94, risoCfg);
                    if (url) baked.set(String(i), url);
                } catch (err) {
                    failedImages++;
                    console.warn('Imagen sin procesar en la exportación:', err);
                }
            }));

            markedNowrap = markLiveSingleLineTexts(target);
            const canvas = await modernScreenshot.domToCanvas(target, {
                scale,
                width: stage.w,
                height: stage.h,
                backgroundColor: paperTone().bg,
                style: { transform: 'none', left: '0', top: '0' },
                font: fontCss ? { cssText: fontCss } : undefined,
                filter: exportNodeFilter,
                onCloneNode: makeExportCloneHandler(baked)
            });
            return { canvas, failedImages };
        } finally {
            imgs.forEach(img => img.removeAttribute('data-bake-id'));
            markedNowrap.forEach(el => el.removeAttribute('data-export-nowrap'));
            if (stripFinish) {
                document.body.classList.remove('print-finish-off');
                finishClasses.forEach(c => document.body.classList.add(c));
            }
            if (stripEditorTex) {
                editorTexClasses.forEach(c => document.body.classList.add(c));
            }
            if (typeof suspendBeatTransform === 'function') suspendBeatTransform(false);
        }
    };
    const result = captureQueue.then(run);
    captureQueue = result.catch(() => {});
    return result;
}

async function exportPageAsPNG() {
    if (typeof socialActive === 'function' && socialActive()) return exportSocialPNG();
    if (typeof infographicActive === 'function' && infographicActive()) return exportInfographicPNG();
    if (exporting) return;
    exporting = true;
    showToast("Generando PNG 300 DPI...");
    try {
        if (zineActive()) {
            const r = await exportZinePNG();
            showToast('PNG del fanzine ' + r.width + '×' + r.height + 'px a ' + EXPORT_DPI + ' DPI' + (r.poster ? ' + reverso' : '') + (r.failed ? ' (' + r.failed + ' imagen(es) sin tratamiento)' : ''));
            return;
        }
        const stage = state.viewMode === 'spread' ? getStageDesignSize() : getSheetDesignSize();
        const scale = computeExportScale(stage.w, stage.h, EXPORT_DPI, MAX_EXPORT_DIMENSION);
        const { canvas, failedImages } = await captureStageCanvas(scale);

        const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('No se pudo generar el PNG');
        const bytes = setPngDpi(new Uint8Array(await blob.arrayBuffer()), EXPORT_DPI);
        downloadBlob(new Blob([bytes], { type: 'image/png' }), 'atelier-modular-' + state.currentTheme + '-' + state.viewMode + '-' + Date.now() + '.png');

        const note = failedImages ? ' (' + failedImages + ' imagen(es) sin tratamiento)' : '';
        showToast('PNG ' + canvas.width + '×' + canvas.height + 'px a ' + EXPORT_DPI + ' DPI' + note);
    } catch (err) {
        console.error("Error al exportar PNG:", err);
        showToast("Error al exportar PNG");
    } finally {
        exporting = false;
    }
}

/**
 * Publicación completa en PNG: un ZIP con un PNG a 300 DPI por pliego de la revista (portada, pliegos y contraportada).
 * Recorre los pliegos con la navegación normal del editor y devuelve al usuario al pliego donde estaba.
 */
async function exportPublicationPNGPack() {
    if (typeof magazineActive !== 'function' || !magazineActive()) return exportPageAsPNG();
    if (exporting) return null;
    exporting = true;
    const startSpread = state.magazine.spread;
    try {
        const spreads = magazineSpreads(state.magazine.count);
        showToast(`Generando ${spreads.length} PNG de la publicación…`);
        const entries = [];
        let failed = 0;
        for (const sp of spreads) {
            magazineGotoSpread(sp.index);
            await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
            const stage = state.viewMode === 'spread' ? getStageDesignSize() : getSheetDesignSize();
            const scale = computeExportScale(stage.w, stage.h, EXPORT_DPI, MAX_EXPORT_DIMENSION);
            const { canvas, failedImages } = await captureStageCanvas(scale);
            failed += failedImages;
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            if (!blob) throw new Error('No se pudo generar el PNG del pliego ' + (sp.index + 1));
            const bytes = setPngDpi(new Uint8Array(await blob.arrayBuffer()), EXPORT_DPI);
            const tag = sp.left === null ? (sp.right === 0 ? 'portada' : 'contraportada') : 'paginas-' + (sp.left + 1) + '-' + (sp.right + 1);
            entries.push({ name: String(sp.index + 1).padStart(2, '0') + '-' + tag + '.png', bytes, width: canvas.width, height: canvas.height });
        }
        const zip = buildZip(entries.map(e => ({ name: e.name, bytes: e.bytes })));
        downloadBlob(new Blob([zip], { type: 'application/zip' }), 'atelier-revista-' + state.currentTheme + '-' + state.magazine.count + 'pag-' + Date.now() + '.zip');
        showToast(`ZIP descargado: ${entries.length} PNG a ${EXPORT_DPI} DPI` + (failed ? ` · ${failed} imagen(es) sin tratamiento` : ''));
        return { files: entries.length, names: entries.map(e => e.name), width: entries[0].width, height: entries[0].height, failedImages: failed, bytes: zip };
    } catch (err) {
        console.error('Error al exportar la publicación:', err);
        showToast('Error al exportar la publicación');
        return null;
    } finally {
        if (magazineActive() && state.magazine.spread !== startSpread) magazineGotoSpread(startSpread);
        exporting = false;
    }
}

function exportProjectJSON() {
    flushSave();
    const projectData = {
        generator: "Atelier Modular Editorial Layout Engine",
        version: "3.0",
        date: new Date().toISOString(),
        state: buildPayload()
    };
    downloadBlob(new Blob([JSON.stringify(projectData, null, 2)], { type: 'application/json' }),
        `atelier-proyecto-${state.currentTheme}-${Date.now()}.json`);
    showToast("Proyecto .JSON exportado");
}

function triggerProjectImport() {
    const input = document.getElementById('project-json-input');
    if (input) input.click();
}

function handleProjectImport(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
        showToast("El archivo es demasiado grande");
        return;
    }

    const reader = new FileReader();
    reader.onerror = () => showToast("No se pudo leer el archivo");
    reader.onload = (e) => {
        let parsed;
        try {
            parsed = JSON.parse(e.target.result);
        } catch (err) {
            showToast("El archivo no es un JSON válido");
            return;
        }

        importProjectObject(parsed);
    };
    reader.readAsText(file);
}

/** Valida un proyecto ya leído y lo carga en el editor. Sirve al importador de archivos y a la hoja de revisión del MCP. */
function importProjectObject(parsed) {
    const result = sanitizeProject(parsed, projectCtx());
    if (!result.ok) {
        showToast(result.warnings[0] || "Archivo JSON no compatible");
        return false;
    }
    if (result.warnings.length) console.warn('Campos descartados al importar:', result.warnings);

    mergeIntoState(result.state);
    applyAllFromState();
    if (typeof hydrateDocumentImages === 'function') hydrateDocumentImages();
    saveStateToLocalStorage();
    if (typeof saveNow === 'function') saveNow(); // queda en el historial: Ctrl+Z vuelve a lo que había
    showToast(result.warnings.length
        ? `Proyecto importado (${result.warnings.length} campo(s) descartado(s))`
        : "Proyecto importado exitosamente");
    return true;
}

/**
 * Entrega desde la hoja de revisión (revision.html del MCP): la hoja abre Atelier con ?abrir=revision, Atelier avisa que está
 * listo y la hoja le manda el proyecto. Solo se acepta de la ventana que nos abrió y tras confirmarlo, porque reemplaza el trabajo abierto.
 */
function setupReviewHandoff() {
    if (!window.opener || window.opener === window) return;
    if (new URLSearchParams(location.search).get('abrir') !== 'revision') return;
    window.addEventListener('message', (ev) => {
        if (ev.source !== window.opener) return;
        const d = ev.data;
        if (!d || d.type !== 'atelier-proyecto' || !d.proyecto || typeof d.proyecto !== 'object') return;
        const nombre = String(d.nombre || 'la pieza').slice(0, 80);
        if (!window.confirm(`¿Abrir «${nombre}» desde la hoja de revisión?\n\nReemplaza lo que tienes abierto (Ctrl+Z lo recupera).`)) return;
        importProjectObject(d.proyecto);
    });
    try { window.opener.postMessage({ type: 'atelier-listo' }, '*'); } catch (e) { /* la hoja ya no está */ }
}

function triggerPrint() {
    fitAllTextModules();
    setTimeout(() => window.print(), 60);
}
