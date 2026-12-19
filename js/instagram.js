// Modal «Publicar en Instagram» conectado al puente local HTTP (127.0.0.1:3847) y compatible con MCP.
// Soporta 3 modos de origen: Redes Sociales, Infografía (IG 4:5 / Carrusel / Historia / lámina encuadrada) y Fanzine (Portada o 8 páginas).
// Nunca pide ni guarda tokens en el navegador: las credenciales viven solo en mcp-instagram/.env.

const IG_BRIDGE_STORAGE_KEY = 'atelier_ig_bridge_url';

const igUi = {
    open: false,
    busy: false,
    bridgeOk: false,
    readyToPublish: false,
    lastAccount: null,
    lastConfig: null
};

function getInstagramSourceContext() {
    if (typeof socialActive === 'function' && socialActive()) {
        const s = state.social;
        const spec = SOCIAL_KINDS[normalizeSocialKind(s.kind)];
        return {
            source: 'social',
            label: spec.label,
            count: s.count,
            defaultMode: resolveInstagramPublishMode(s.kind, s.count),
            isExactIg: true,
            wPx: spec.wPx,
            hPx: spec.hPx,
            kind: s.kind,
            continuous: socialIsContinuous(),
            slidesData: () => Array.from({ length: s.count }, (_, i) => socialPageData(i))
        };
    }
    if (typeof infographicActive === 'function' && infographicActive()) {
        const inf = state.infographic;
        const spec = INFOGRAPHIC_FORMATS[normalizeInfographicFormat(inf.format)];
        const defaultMode = inf.format === 'ig_carousel' ? 'carousel' : (inf.format === 'ig_story' ? 'story' : 'single');
        return {
            source: 'infographic',
            label: spec.longLabel,
            count: inf.count,
            defaultMode,
            isExactIg: Boolean(spec.isIg),
            wPx: spec.isIg ? spec.wPx : 1080,
            hPx: spec.isIg ? spec.hPx : 1350,
            kind: defaultMode === 'carousel' ? 'carousel' : 'single',
            continuous: false,
            slidesData: () => Array.from({ length: inf.count }, (_, i) => infographicPageData(i))
        };
    }
    if (typeof zineActive === 'function' && zineActive()) {
        return {
            source: 'zine',
            label: 'Fanzine (8 páginas A7)',
            count: ZINE_PAGE_COUNT,
            defaultMode: 'carousel',
            isExactIg: false,
            wPx: 1080,
            hPx: 1350,
            kind: 'carousel',
            continuous: false,
            slidesData: () => Array.from({ length: ZINE_PAGE_COUNT }, (_, i) => zinePageData(i))
        };
    }
    return null;
}

function getStoredInstagramBridgeUrl() {
    try {
        const saved = localStorage.getItem(IG_BRIDGE_STORAGE_KEY);
        return normalizeBridgeUrl(saved || IG_DEFAULT_BRIDGE_URL);
    } catch {
        return IG_DEFAULT_BRIDGE_URL;
    }
}

function saveInstagramBridgeUrl(raw) {
    const normalized = normalizeBridgeUrl(raw);
    try { localStorage.setItem(IG_BRIDGE_STORAGE_KEY, normalized); } catch { /* ignorar */ }
    return normalized;
}

function getActiveBridgeUrlFromInput() {
    const input = document.getElementById('ig-bridge-url');
    const raw = input ? input.value : getStoredInstagramBridgeUrl();
    const normalized = normalizeBridgeUrl(raw);
    if (input) input.value = normalized;
    saveInstagramBridgeUrl(normalized);
    return normalized;
}

function setInstagramResultBox(html, tone = 'info') {
    const box = document.getElementById('ig-result-box');
    if (!box) return;
    if (!html) { box.classList.add('hidden'); box.innerHTML = ''; return; }
    const clsMap = {
        info: 'bg-zinc-950/80 border-zinc-700 text-zinc-200',
        ok: 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200',
        warn: 'bg-amber-500/10 border-amber-500/40 text-amber-200',
        error: 'bg-rose-500/10 border-rose-500/40 text-rose-200'
    };
    box.className = `rounded-xl border p-3 text-xs leading-relaxed space-y-1 ${clsMap[tone] || clsMap.info}`;
    box.innerHTML = html;
    box.classList.remove('hidden');
}

function setInstagramBridgeStatusHtml(html, tone = 'warn') {
    const box = document.getElementById('ig-bridge-status');
    if (!box) return;
    const clsMap = {
        ok: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200',
        warn: 'border-amber-500/40 bg-amber-500/10 text-amber-200',
        off: 'border-zinc-700 bg-zinc-950/80 text-zinc-300',
        error: 'border-rose-500/40 bg-rose-500/10 text-rose-200'
    };
    box.className = `rounded-xl border p-3 text-xs flex flex-wrap items-center justify-between gap-2 ${clsMap[tone] || clsMap.off}`;
    box.innerHTML = html;
}

function setInstagramBusy(busy, label) {
    igUi.busy = busy;
    ['ig-btn-publish', 'ig-btn-draft', 'ig-btn-pack'].forEach(id => {
        const btn = document.getElementById(id);
        if (btn) btn.disabled = busy;
    });
    const pubBtn = document.getElementById('ig-btn-publish');
    if (pubBtn) {
        pubBtn.innerHTML = busy && label
            ? `<i class="fa-solid fa-spinner fa-spin"></i> ${escapeHtml(label)}`
            : `<i class="fa-brands fa-instagram"></i> Publicar en Instagram`;
    }
}

function syncInstagramCaptionCounter() {
    const ta = document.getElementById('ig-caption');
    const counter = document.getElementById('ig-caption-counter');
    if (!ta || !counter) return;
    const info = validateInstagramCaption(ta.value);
    counter.textContent = `${info.chars} / ${IG_MAX_CAPTION_CHARS} · ${info.hashtags} hashtags`;
    counter.className = info.ok
        ? 'font-mono text-[10.5px] text-zinc-400'
        : 'font-mono text-[10.5px] text-rose-400 font-bold';
}

function suggestInstagramCaption() {
    const ctx = getInstagramSourceContext();
    if (!ctx) return;
    const ta = document.getElementById('ig-caption');
    if (!ta) return;
    const theme = EDITORIAL_THEMES[state.currentTheme];
    ta.value = buildSuggestedCaption({
        slides: ctx.slidesData(),
        themeName: theme ? theme.name : state.currentTheme,
        kind: ctx.kind,
        continuous: ctx.continuous,
        source: ctx.source
    });
    syncInstagramCaptionCounter();
    showToast('Copy sugerido desde el documento');
}

async function copyInstagramCaption() {
    const ta = document.getElementById('ig-caption');
    const text = ta ? ta.value : '';
    if (!text) { showToast('No hay copy para copiar'); return; }
    try { await navigator.clipboard.writeText(text); showToast('Copy copiado al portapapeles'); }
    catch { if (ta) { ta.select(); document.execCommand('copy'); } showToast('Copy seleccionado'); }
}

async function copyInstagramStartCommand() {
    const cmd = 'npm run ig:bridge';
    try { await navigator.clipboard.writeText(cmd); showToast(`Comando copiado: ${cmd}`); }
    catch { showToast(`Ejecutá en terminal: ${cmd}`); }
}

function updateInstagramModeUi() {
    const ctx = getInstagramSourceContext();
    const modeSel = document.getElementById('ig-mode');
    const captionWrap = document.getElementById('ig-caption-section');
    const summaryEl = document.getElementById('ig-slides-summary');
    if (!ctx || !modeSel) return;
    const mode = modeSel.value;
    if (captionWrap) captionWrap.classList.toggle('opacity-50', mode === 'story');
    if (summaryEl) {
        const effCount = mode === 'single' ? 1 : ctx.count;
        const contTxt = ctx.continuous ? ' · continuo' : '';
        const fitTxt = ctx.isExactIg ? '' : ' · encuadre 4:5 sin recortes';
        const srcBadge = ctx.source === 'zine' ? 'Fanzine · ' : (ctx.source === 'infographic' ? 'Infografía · ' : '');
        summaryEl.textContent = `${srcBadge}${effCount} ${effCount === 1 ? 'placa' : 'placas'} · ${ctx.wPx}×${ctx.hPx} px JPEG${contTxt}${fitTxt}`;
    }
}

async function fetchBridgeJson(url, options = {}, timeoutMs = 2500) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const res = await fetch(url, Object.assign({}, options, { signal: ctrl.signal }));
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, data };
    } finally {
        clearTimeout(timer);
    }
}

async function checkInstagramBridge() {
    let baseUrl;
    try { baseUrl = getActiveBridgeUrlFromInput(); }
    catch (err) {
        igUi.bridgeOk = false;
        igUi.readyToPublish = false;
        setInstagramBridgeStatusHtml(`<span><i class="fa-solid fa-triangle-exclamation mr-1"></i>${escapeHtml(err.message)}</span>`, 'error');
        return false;
    }

    setInstagramBridgeStatusHtml(`<span><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Comprobando puente local en ${escapeHtml(baseUrl)}…</span>`, 'off');
    try {
        const health = await fetchBridgeJson(`${baseUrl}/health`, { method: 'GET' }, 2500);
        if (!health.ok || !health.data || !health.data.ok) {
            throw new Error((health.data && health.data.error) || `HTTP ${health.status}`);
        }
        const cfg = health.data.config || {};
        igUi.bridgeOk = true;
        igUi.lastConfig = cfg;
        igUi.readyToPublish = Boolean(cfg.readyToPublish);

        if (!cfg.readyToPublish) {
            const missingTxt = Array.isArray(cfg.missing) && cfg.missing.length ? cfg.missing.join(', ') : 'variables en .env';
            setInstagramBridgeStatusHtml(
                `<div><div class="font-bold text-amber-300"><i class="fa-solid fa-plug-circle-exclamation mr-1"></i>Puente encendido · falta configurar .env</div>` +
                `<div class="text-[11px] text-zinc-400">Falta: ${escapeHtml(missingTxt)}. Igual podés guardar borradores MCP o usar Dry Run.</div></div>` +
                `<button type="button" onclick="checkInstagramBridge()" class="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[10.5px] font-mono text-zinc-200">Reintentar</button>`,
                'warn'
            );
            return true;
        }

        let acctHtml = `API ${escapeHtml(cfg.apiHost || '')} · host ${escapeHtml(cfg.mediaHost || '')}`;
        try {
            const acct = await fetchBridgeJson(`${baseUrl}/account`, { method: 'GET' }, 5000);
            if (acct.ok && acct.data && acct.data.ok && acct.data.account) {
                igUi.lastAccount = acct.data.account;
                const userLabel = acct.data.account.username ? `@${acct.data.account.username}` : `ID ${acct.data.account.id}`;
                const q = acct.data.quota;
                const quotaTxt = q && q.usage !== null && q.total !== null ? ` · Cupo 24h: ${q.usage}/${q.total}` : '';
                acctHtml = `<b>${escapeHtml(userLabel)}</b> · Host ${escapeHtml(cfg.mediaHost || '')}${escapeHtml(quotaTxt)}`;
            } else if (acct.data && acct.data.error) {
                setInstagramBridgeStatusHtml(
                    `<div><div class="font-bold text-amber-300"><i class="fa-solid fa-triangle-exclamation mr-1"></i>Puente activo · error verificando cuenta</div>` +
                    `<div class="text-[11px] text-zinc-300">${escapeHtml(acct.data.error)}</div></div>` +
                    `<button type="button" onclick="checkInstagramBridge()" class="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[10.5px] font-mono text-zinc-200">Reintentar</button>`,
                    'warn'
                );
                return true;
            }
        } catch { /* mantener ready */ }

        setInstagramBridgeStatusHtml(
            `<div><div class="font-bold text-emerald-300"><i class="fa-solid fa-circle-check mr-1"></i>Puente conectado</div>` +
            `<div class="text-[11px] text-zinc-300">${acctHtml}</div></div>` +
            `<button type="button" onclick="checkInstagramBridge()" class="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[10.5px] font-mono text-zinc-200">Actualizar</button>`,
            'ok'
        );
        return true;
    } catch {
        igUi.bridgeOk = false;
        igUi.readyToPublish = false;
        igUi.lastAccount = null;
        setInstagramBridgeStatusHtml(
            `<div class="space-y-0.5"><div class="font-bold text-zinc-200"><i class="fa-solid fa-plug-circle-xmark text-zinc-400 mr-1"></i>Puente local apagado</div>` +
            `<div class="text-[11px] text-zinc-400">Iniciá <code class="text-amber-300">npm run ig:bridge</code> o <code class="text-amber-300">mcp-instagram\\iniciar-puente.bat</code>. Igual podés descargar el Pack JPEG.</div></div>` +
            `<div class="flex items-center gap-1.5">` +
            `<button type="button" onclick="copyInstagramStartCommand()" class="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[10.5px] font-mono text-zinc-200">Copiar cmd</button>` +
            `<button type="button" onclick="checkInstagramBridge()" class="px-2 py-1 rounded bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-[10.5px] font-mono text-zinc-200">Reintentar</button>` +
            `</div>`,
            'off'
        );
        return false;
    }
}

function openInstagramPublishModal() {
    const modal = document.getElementById('instagram-modal');
    if (!modal) return;
    igUi.open = true;
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    const ctx = getInstagramSourceContext();
    const emptyNotice = document.getElementById('ig-not-social-notice');
    const mainBody = document.getElementById('ig-main-body');
    if (emptyNotice) emptyNotice.classList.toggle('hidden', !!ctx);
    if (mainBody) mainBody.classList.toggle('hidden', !ctx);

    const urlInput = document.getElementById('ig-bridge-url');
    if (urlInput) urlInput.value = getStoredInstagramBridgeUrl();
    setInstagramResultBox('');
    if (!ctx) return;

    const modeSel = document.getElementById('ig-mode');
    if (modeSel) modeSel.value = ctx.defaultMode;
    updateInstagramModeUi();

    const ta = document.getElementById('ig-caption');
    if (ta && !ta.value.trim()) {
        const theme = EDITORIAL_THEMES[state.currentTheme];
        ta.value = buildSuggestedCaption({
            slides: ctx.slidesData(),
            themeName: theme ? theme.name : state.currentTheme,
            kind: ctx.kind,
            continuous: ctx.continuous,
            source: ctx.source
        });
    }
    syncInstagramCaptionCounter();
    checkInstagramBridge();
}

function closeInstagramPublishModal() {
    const modal = document.getElementById('instagram-modal');
    if (!modal) return;
    igUi.open = false;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function switchToSocialAndOpenInstagram(target = 'social') {
    closeInstagramPublishModal();
    if (target === 'infographic') {
        if (!infographicActive()) enterInfographic('ig_feed');
        else setInfographicFormat('ig_feed');
    } else if (target === 'zine') {
        if (!zineActive()) zineEnter();
    } else {
        if (!socialActive()) enterSocial('carousel');
    }
    openInstagramPublishModal();
}

// Encuadra una captura en un lienzo exacto (ej. 1080×1350) sin deformar ni recortar contenido.
async function encodeCanvasFramedJpeg(srcCanvas, targetW, targetH, { quality = 0.94, exact = false, pad = 36 } = {}) {
    let outCanvas = srcCanvas;
    if (!exact || srcCanvas.width !== targetW || srcCanvas.height !== targetH) {
        outCanvas = document.createElement('canvas');
        outCanvas.width = targetW;
        outCanvas.height = targetH;
        const cctx = outCanvas.getContext('2d');
        cctx.fillStyle = paperTone().bg || '#ffffff';
        cctx.fillRect(0, 0, targetW, targetH);
        const box = exact
            ? { x: 0, y: 0, w: targetW, h: targetH }
            : fitRectContain(srcCanvas.width, srcCanvas.height, targetW, targetH, pad);
        cctx.drawImage(srcCanvas, box.x, box.y, box.w, box.h);
    }
    let blob = await new Promise(resolve => outCanvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob) throw new Error('No se pudo generar el JPEG para Instagram');
    if (blob.size > 7.8 * 1024 * 1024) {
        const fb = await new Promise(resolve => outCanvas.toBlob(resolve, 'image/jpeg', 0.85));
        if (fb) blob = fb;
    }
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(reader.error || new Error('No se pudo codificar el JPEG'));
        reader.readAsDataURL(blob);
    });
    return { dataUrl, bytes, width: outCanvas.width, height: outCanvas.height };
}

async function captureAllInstagramSlidesJpeg({ mode, includeAltText = true } = {}) {
    const ctx = getInstagramSourceContext();
    if (!ctx) throw new Error('Activá Redes, Infografía o Fanzine antes de capturar.');
    const slides = [];

    if (ctx.source === 'social') {
        await socialWithSlides(async () => {
            const total = mode === 'single' ? 1 : state.social.count;
            for (let i = 0; i < total; i++) {
                socialGoto(mode === 'single' ? state.social.cur : i);
                const shot = await captureSocialSlideJpegDataUrl(0.94);
                const role = socialSlideRole(i, state.social.count, state.social.kind);
                slides.push({
                    name: `${String(i + 1).padStart(2, '0')}-${role}.jpg`,
                    dataUrl: shot.dataUrl,
                    bytes: shot.bytes,
                    width: shot.width,
                    height: shot.height,
                    altText: includeAltText ? buildSlideAltText(state.modules, i, total) : ''
                });
            }
        });
        return slides;
    }

    if (ctx.source === 'infographic') {
        await infographicWithSlides(async () => {
            const total = mode === 'single' ? 1 : state.infographic.count;
            const origin = state.infographic.cur;
            for (let i = 0; i < total; i++) {
                infographicGoto(mode === 'single' ? origin : i);
                const size = getSheetDesignSize();
                const scale = ctx.isExactIg ? (ctx.wPx / size.w) : Math.min(3.5, 1600 / Math.max(size.w, size.h));
                const { canvas } = await captureStageCanvas(scale);
                const shot = await encodeCanvasFramedJpeg(canvas, ctx.wPx, ctx.hPx, {
                    exact: ctx.isExactIg,
                    pad: ctx.isExactIg ? 0 : 28
                });
                slides.push({
                    name: `${String(i + 1).padStart(2, '0')}-infografia.jpg`,
                    dataUrl: shot.dataUrl,
                    bytes: shot.bytes,
                    width: shot.width,
                    height: shot.height,
                    altText: includeAltText ? buildSlideAltText(state.modules, i, total) : ''
                });
            }
        });
        return slides;
    }

    // Fanzine: captura la portada (single) o las 8 páginas A7 en orden de lectura (1..8) encuadradas en 4:5 (1080×1350)
    const origin = state.zine.cur;
    const total = mode === 'single' ? 1 : ZINE_PAGE_COUNT;
    try {
        if (typeof hydrateDocumentImages === 'function') await hydrateDocumentImages();
        if (document.fonts && document.fonts.ready) await document.fonts.ready;
        for (let i = 0; i < total; i++) {
            const targetIdx = mode === 'single' ? (origin < ZINE_PAGE_COUNT ? origin : 0) : i;
            zineGoto(targetIdx);
            const size = getSheetDesignSize();
            const scale = Math.min(5, 1300 / size.h);
            const { canvas } = await captureStageCanvas(scale);
            const shot = await encodeCanvasFramedJpeg(canvas, 1080, 1350, { exact: false, pad: 44 });
            slides.push({
                name: `${String(i + 1).padStart(2, '0')}-fanzine-p${targetIdx + 1}.jpg`,
                dataUrl: shot.dataUrl,
                bytes: shot.bytes,
                width: shot.width,
                height: shot.height,
                altText: includeAltText ? buildSlideAltText(state.modules, targetIdx, ZINE_PAGE_COUNT) : ''
            });
        }
    } finally {
        if (zineActive()) zineGoto(origin);
    }
    return slides;
}

async function downloadInstagramJpegPack() {
    const ctx = getInstagramSourceContext();
    if (!ctx || igUi.busy) return null;
    setInstagramBusy(true, 'Generando JPEGs…');
    try {
        const mode = (document.getElementById('ig-mode') || {}).value || ctx.defaultMode;
        const caption = (document.getElementById('ig-caption') || {}).value || '';
        const slides = await captureAllInstagramSlidesJpeg({ mode, includeAltText: false });
        const stamp = Date.now();
        if (slides.length === 1) {
            downloadBlob(new Blob([slides[0].bytes], { type: 'image/jpeg' }), `atelier-${ctx.source}-${state.currentTheme}-${stamp}.jpg`);
        } else {
            const zipBytes = buildZip(slides.map(sl => ({ name: sl.name, bytes: sl.bytes })));
            downloadBlob(new Blob([zipBytes], { type: 'application/zip' }), `atelier-${ctx.source}-${state.currentTheme}-jpeg-${slides.length}placas-${stamp}.zip`);
        }
        if (caption.trim()) { try { await navigator.clipboard.writeText(caption); } catch { /* opcional */ } }
        setInstagramResultBox(
            `<div><b>Pack JPEG listo:</b> ${slides.length} ${slides.length === 1 ? 'archivo' : 'placas'} (${ctx.wPx}×${ctx.hPx} px JPEG)${caption.trim() ? ' · Copy copiado al portapapeles.' : ''}</div>`,
            'ok'
        );
        showToast(`Pack JPEG (${slides.length}) descargado`);
        return { ok: true, count: slides.length };
    } catch (err) {
        setInstagramResultBox(`<b>Error generando Pack JPEG:</b> ${escapeHtml((err && err.message) || String(err))}`, 'error');
        return { ok: false, error: err && err.message };
    } finally {
        setInstagramBusy(false);
    }
}

async function saveInstagramMcpDraft() {
    const ctx = getInstagramSourceContext();
    if (!ctx || igUi.busy) return null;
    let baseUrl;
    try { baseUrl = getActiveBridgeUrlFromInput(); }
    catch (err) { setInstagramResultBox(escapeHtml(err.message), 'error'); return null; }

    setInstagramBusy(true, 'Guardando borrador…');
    try {
        const mode = (document.getElementById('ig-mode') || {}).value || ctx.defaultMode;
        const caption = (document.getElementById('ig-caption') || {}).value || '';
        const includeAlt = Boolean((document.getElementById('ig-alt-text') || { checked: true }).checked);
        const theme = EDITORIAL_THEMES[state.currentTheme];
        const title = `${theme ? theme.name : state.currentTheme} ${ctx.source}`;

        const slides = await captureAllInstagramSlidesJpeg({ mode, includeAltText: includeAlt });
        const payload = {
            mode,
            title,
            caption,
            slides: slides.map(sl => ({ name: sl.name, dataUrl: sl.dataUrl, altText: sl.altText }))
        };

        const res = await fetchBridgeJson(`${baseUrl}/drafts`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }, 15000);
        if (!res.ok || !res.data || !res.data.ok) {
            throw new Error((res.data && res.data.error) || `HTTP ${res.status}`);
        }
        const draft = res.data.draft;
        setInstagramResultBox(
            `<div><b>Borrador MCP guardado:</b> <code class="text-emerald-300">${escapeHtml(draft.id)}</code> (${draft.slideCount} placas JPEG)</div>` +
            `<div class="text-[11px] text-zinc-400">Ahora podés pedirle al agente por MCP: <i>"Publicá el último borrador de Instagram"</i>.</div>`,
            'ok'
        );
        showToast(`Borrador MCP guardado (${draft.id})`);
        return res.data;
    } catch (err) {
        setInstagramResultBox(`<b>No se pudo guardar el borrador:</b> ${escapeHtml((err && err.message) || String(err))}`, 'error');
        return null;
    } finally {
        setInstagramBusy(false);
    }
}

async function publishInstagramFromModal() {
    const ctx = getInstagramSourceContext();
    if (!ctx || igUi.busy) return null;
    let baseUrl;
    try { baseUrl = getActiveBridgeUrlFromInput(); }
    catch (err) { setInstagramResultBox(escapeHtml(err.message), 'error'); return null; }

    const mode = (document.getElementById('ig-mode') || {}).value || ctx.defaultMode;
    const caption = (document.getElementById('ig-caption') || {}).value || '';
    const dryRun = Boolean((document.getElementById('ig-dry-run') || {}).checked);
    const saveDraftOpt = Boolean((document.getElementById('ig-save-draft') || {}).checked);
    const includeAlt = Boolean((document.getElementById('ig-alt-text') || { checked: true }).checked);

    const capInfo = validateInstagramCaption(caption);
    if (!capInfo.ok) {
        setInstagramResultBox(`<b>Revisá el copy:</b> ${escapeHtml(capInfo.errors.join(' '))}`, 'error');
        return null;
    }
    const effCount = mode === 'single' ? 1 : ctx.count;
    if (mode === 'carousel' && (effCount < 2 || effCount > IG_MAX_CAROUSEL_ITEMS)) {
        setInstagramResultBox(`Un carrusel oficial de Instagram requiere entre 2 y ${IG_MAX_CAROUSEL_ITEMS} placas (tenés ${effCount}).`, 'error');
        return null;
    }

    setInstagramBusy(true, dryRun ? 'Validando…' : 'Capturando y publicando…');
    setInstagramResultBox(`<div><i class="fa-solid fa-spinner fa-spin mr-1.5"></i>Renderizando ${effCount} ${effCount === 1 ? 'placa' : 'placas'} JPEG y enviando al puente local…</div>`, 'info');
    try {
        const theme = EDITORIAL_THEMES[state.currentTheme];
        const title = `${theme ? theme.name : state.currentTheme} ${ctx.source}`;
        const slides = await captureAllInstagramSlidesJpeg({ mode, includeAltText: includeAlt });

        const payload = {
            mode,
            title,
            caption: mode === 'story' ? '' : caption,
            dryRun,
            saveDraft: saveDraftOpt,
            slides: slides.map(sl => ({ name: sl.name, dataUrl: sl.dataUrl, altText: sl.altText }))
        };

        const res = await fetchBridgeJson(`${baseUrl}/publish`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        }, 120000);
        if (!res.ok || !res.data || !res.data.ok) {
            throw new Error((res.data && res.data.error) || `HTTP ${res.status}`);
        }
        const d = res.data;
        if (d.dryRun) {
            const kb = Math.round((d.totalBytes || 0) / 1024);
            setInstagramResultBox(
                `<div><b>Modo prueba (Dry Run) OK:</b> ${d.slideCount} placas válidas (${escapeHtml(d.mode)}) · ${kb} KB totales · Copy ${d.captionLength} caracteres.</div>` +
                `<div class="text-[11px] text-zinc-400">Host configurado: <code>${escapeHtml(d.mediaHost || 'none')}</code> · Listo para publicar: ${d.readyToPublish ? '<b class="text-emerald-300">Sí</b>' : '<b class="text-amber-300">No</b>'}${d.draft ? ` · Borrador: <code>${escapeHtml(d.draft.id)}</code>` : ''}</div>`,
                'ok'
            );
            showToast('Validación Dry Run OK');
            return d;
        }

        const linkHtml = d.permalink && safeUrl(d.permalink)
            ? `<a href="${attrUrl(d.permalink)}" target="_blank" rel="noopener noreferrer" class="underline text-emerald-300 font-bold">Abrir publicación en Instagram ↗</a>`
            : '';
        const cleanTxt = Array.isArray(d.cleanedPublicIds) && d.cleanedPublicIds.length
            ? ` · ${d.cleanedPublicIds.length} temporal(es) borrado(s)`
            : '';
        const warnTxt = Array.isArray(d.cleanupWarnings) && d.cleanupWarnings.length
            ? `<div class="text-[10.5px] text-amber-300">Aviso limpieza temporal: ${escapeHtml(d.cleanupWarnings.join('; '))}</div>`
            : '';
        setInstagramResultBox(
            `<div><b>¡Publicado en Instagram!</b> Modo: ${escapeHtml(d.mode)} · ${d.slideCount} ${d.slideCount === 1 ? 'placa' : 'placas'} · Post ID: <code>${escapeHtml(d.postId || '')}</code>${escapeHtml(cleanTxt)}</div>` +
            (linkHtml ? `<div>${linkHtml}</div>` : '') +
            (d.draft ? `<div class="text-[11px] text-zinc-400">Copia guardada en MCP outbox: <code>${escapeHtml(d.draft.id)}</code></div>` : '') +
            warnTxt,
            'ok'
        );
        showToast('¡Publicado en Instagram!');
        return d;
    } catch (err) {
        setInstagramResultBox(`<b>Error al publicar:</b> ${escapeHtml((err && err.message) || String(err))}`, 'error');
        return null;
    } finally {
        setInstagramBusy(false);
    }
}
