// Mesa de Corte 3D: visor CSS 3D interactivo con plegado físico exacto A4→8 A7 (8 pasos), revista y mockup PNG 1600×1200.

const studio3d = {
    open: false,
    mode: 'sheet',
    surface: 'cutting_mat',
    sound: true,
    rotX: 28,
    rotY: -12,
    zoom: 1,
    lightDeg: 35,
    foldProgress: 0,
    bookletSpread: 0,
    foldPlaying: false,
    foldRaf: null,
    resizeBound: null,
    showPageTags: true,
    showPosterBack: true,
    magFlipPage: 0,
    magFlipFrac: 0,
    pages: [],
    poster: null,
    posterTiles: null,
    audioCtx: null
};

function studio3dPlayPaperSound(kind = 'fold') {
    if (!studio3d.sound) return;
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!studio3d.audioCtx) studio3d.audioCtx = new Ctx();
        const ctx = studio3d.audioCtx;
        if (ctx.state === 'suspended') ctx.resume();
        const dur = kind === 'flip' ? 0.14 : 0.09;
        const bufSize = Math.floor(ctx.sampleRate * dur);
        const buf = ctx.createBuffer(1, bufSize, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < bufSize; i++) {
            const env = Math.sin((i / bufSize) * Math.PI);
            ch[i] = (Math.random() * 2 - 1) * env * 0.06;
        }
        const src = ctx.createBufferSource();
        src.buffer = buf;
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = kind === 'flip' ? 1600 : 1100;
        filter.Q.value = 1.2;
        src.connect(filter);
        filter.connect(ctx.destination);
        src.start();
    } catch (err) { /* audio bloqueado o no disponible */ }
}

function detectStudio3DMode(override) {
    if (override === 'zine' && zineActive()) return 'zine';
    if (override === 'magazine' && typeof magazineActive === 'function' && magazineActive()) return 'magazine';
    if (zineActive()) return 'zine';
    if (typeof magazineActive === 'function' && magazineActive()) return 'magazine';
    return 'sheet';
}

function slicePosterIntoTiles(posterCanvas) {
    const tiles = [];
    const tw = posterCanvas.width / ZINE_COLS;
    const th = posterCanvas.height / ZINE_ROWS;
    for (let r = 0; r < ZINE_ROWS; r++) {
        const rowTiles = [];
        for (let c = 0; c < ZINE_COLS; c++) {
            const sub = document.createElement('canvas');
            sub.width = Math.max(1, Math.round(tw));
            sub.height = Math.max(1, Math.round(th));
            const sctx = sub.getContext('2d');
            sctx.imageSmoothingEnabled = true;
            sctx.imageSmoothingQuality = 'high';
            sctx.drawImage(posterCanvas, c * tw, r * th, tw, th, 0, 0, sub.width, sub.height);
            rowTiles.push(sub.toDataURL('image/png'));
        }
        tiles.push(rowTiles);
    }
    return tiles;
}

async function captureStudio3DPages(mode) {
    const pages = [];
    studio3d.poster = null;
    studio3d.posterTiles = null;
    if (mode === 'zine') {
        await zineWithPanels(async () => {
            for (let i = 0; i < ZINE_PAGE_COUNT; i++) {
                zineGoto(i);
                const { canvas } = await captureStageCanvas(2.0);
                pages.push({ label: `Pág. ${i + 1}`, url: canvas.toDataURL('image/png'), canvas });
            }
            zineGoto(ZINE_POSTER_INDEX);
            const { canvas: posterCanvas } = await captureStageCanvas(1.7);
            studio3d.poster = { label: 'Reverso', url: posterCanvas.toDataURL('image/png'), canvas: posterCanvas };
            studio3d.posterTiles = slicePosterIntoTiles(posterCanvas);
        });
    } else if (mode === 'magazine') {
        const spreads = magazineSpreads(state.magazine.count);
        await magazineWithSpreads(async () => {
            for (const sp of spreads) {
                magazineGotoSpread(sp.index);
                const { canvas } = await captureStageCanvas(0.95);
                pages.push({ label: sp.label, url: canvas.toDataURL('image/png'), canvas });
            }
        });
    } else if (typeof socialActive === 'function' && socialActive()) {
        await socialWithSlides(async () => {
            const takeCount = Math.min(4, state.social.count);
            for (let i = 0; i < takeCount; i++) {
                socialGoto(i);
                const { canvas } = await captureStageCanvas(1.0);
                pages.push({ label: `Placa ${i + 1}`, url: canvas.toDataURL('image/png'), canvas });
            }
        });
    } else {
        const { canvas } = await captureStageCanvas(1.15);
        pages.push({ label: state.viewMode === 'spread' ? 'Doble Pliego' : 'Hoja', url: canvas.toDataURL('image/png'), canvas });
    }
    return pages;
}

function stopStudio3DFoldPlay() {
    if (studio3d.foldRaf) {
        cancelAnimationFrame(studio3d.foldRaf);
        studio3d.foldRaf = null;
    }
    studio3d.foldPlaying = false;
    const btn = document.getElementById('btn-studio3d-play');
    if (btn) btn.textContent = '▶ Animar plegado';
}

function toggleStudio3DFoldPlay() {
    if (studio3d.foldPlaying) {
        stopStudio3DFoldPlay();
        return;
    }
    if (studio3d.foldProgress >= 99) {
        studio3d.foldProgress = 0;
        studio3d.bookletSpread = 0;
    }
    studio3d.foldPlaying = true;
    const btn = document.getElementById('btn-studio3d-play');
    if (btn) btn.textContent = '■ Pausar';

    let lastTs = performance.now();
    const speedPerSec = 9.5; // ~10.5s para recorrer los 8 pasos suavemente
    const step = (ts) => {
        if (!studio3d.open || !studio3d.foldPlaying) return;
        const dt = Math.min(0.08, (ts - lastTs) / 1000);
        lastTs = ts;
        const prevStage = zineFoldStageTransforms(studio3d.foldProgress).stageIndex;
        studio3d.foldProgress = Math.min(100, studio3d.foldProgress + dt * speedPerSec);
        const nextStage = zineFoldStageTransforms(studio3d.foldProgress).stageIndex;
        if (nextStage !== prevStage) studio3dPlayPaperSound('fold');
        const rng = document.getElementById('studio3d-fold-range');
        if (rng) rng.value = String(Math.round(studio3d.foldProgress));
        renderStudio3DScene();
        if (studio3d.foldProgress >= 100) {
            stopStudio3DFoldPlay();
            return;
        }
        studio3d.foldRaf = requestAnimationFrame(step);
    };
    studio3d.foldRaf = requestAnimationFrame(step);
}

function setStudio3DSurface(id) {
    if (!STUDIO3D_SURFACES[id]) return;
    studio3d.surface = id;
    renderStudio3DScene();
}

function studio3dSceneTransformCss() {
    return `scale(${studio3d.zoom.toFixed(2)}) rotateX(${studio3d.rotX}deg) rotateY(${studio3d.rotY}deg)`;
}

function setStudio3DZoom(val) {
    studio3d.zoom = Math.max(0.6, Math.min(2.2, Math.round((Number(val) || 1) * 100) / 100));
    const sc = document.querySelector('#studio3d-stage .studio3d-scene');
    if (sc) sc.style.transform = studio3dSceneTransformCss();
    const lbl = document.getElementById('studio3d-zoom-lbl');
    if (lbl) lbl.textContent = `${Math.round(studio3d.zoom * 100)}%`;
}

function stepStudio3DZoom(delta) {
    setStudio3DZoom(studio3d.zoom + delta);
}

function setStudio3DCamera(preset) {
    if (preset === 'top') {
        studio3d.rotX = 76;
        studio3d.rotY = 0;
    } else if (preset === 'back') {
        studio3d.rotX = 18;
        studio3d.rotY = 180;
    } else {
        studio3d.rotX = 28;
        studio3d.rotY = -12;
    }
    const sc = document.querySelector('#studio3d-stage .studio3d-scene');
    if (sc) sc.style.transform = studio3dSceneTransformCss();
}

function setStudio3DFoldProgress(val, opts = {}) {
    if (!opts.keepPlay && studio3d.foldPlaying) stopStudio3DFoldPlay();
    const prevStage = zineFoldStageTransforms(studio3d.foldProgress).stageIndex;
    studio3d.foldProgress = Math.max(0, Math.min(100, Number(val) || 0));
    const nextFold = zineFoldStageTransforms(studio3d.foldProgress);
    if (nextFold.stageIndex !== prevStage) studio3dPlayPaperSound('fold');
    if (!nextFold.bookletReady) studio3d.bookletSpread = 0;
    const rng = document.getElementById('studio3d-fold-range');
    if (rng) rng.value = String(Math.round(studio3d.foldProgress));
    renderStudio3DScene();
}

function toggleStudio3DPageTags() {
    studio3d.showPageTags = !studio3d.showPageTags;
    syncStudio3DZineToolbar(zineFoldStageTransforms(studio3d.foldProgress));
    renderStudio3DScene();
}

function toggleStudio3DPosterBack() {
    studio3d.showPosterBack = !studio3d.showPosterBack;
    syncStudio3DZineToolbar(zineFoldStageTransforms(studio3d.foldProgress));
    renderStudio3DScene();
}

function studio3dStepZineSpread(delta) {
    stopStudio3DFoldPlay();
    if (studio3d.foldProgress < 98) studio3d.foldProgress = 100;
    const next = Math.max(0, Math.min(ZINE_BOOKLET_SPREADS.length - 1, studio3d.bookletSpread + delta));
    if (next !== studio3d.bookletSpread) {
        studio3d.bookletSpread = next;
        studio3dPlayPaperSound('flip');
    }
    renderStudio3DScene();
}

function studio3dStepSpread(delta) {
    if (!studio3d.pages.length) return;
    studio3d.magFlipPage = Math.max(0, Math.min(studio3d.pages.length - 1, studio3d.magFlipPage + delta));
    studio3d.magFlipFrac = 0.5;
    studio3dPlayPaperSound('flip');
    renderStudio3DScene();
    setTimeout(() => {
        if (!studio3d.open) return;
        studio3d.magFlipFrac = 0;
        renderStudio3DScene();
    }, 180);
}

function setStudio3DLight(deg) {
    studio3d.lightDeg = Number(deg) || 0;
    renderStudio3DScene();
}

function toggleStudio3DSound() {
    studio3d.sound = !studio3d.sound;
    renderStudio3DModalShell();
}

function zinePageImgHtml(pIdx, rotDeg = 0, showSpineEdge = false) {
    const p = studio3d.pages[pIdx];
    const url = p ? p.url : '';
    const badge = studio3d.showPageTags
        ? `<span class="zine3d-badge" style="${rotDeg ? `transform:rotate(${rotDeg}deg);top:3px;left:3px;bottom:auto;right:auto;` : ''}">P${pIdx + 1}</span>`
        : '';
    const spineGrad = showSpineEdge
        ? `<div class="absolute inset-y-0 left-0 w-4 bg-gradient-to-r from-black/22 to-transparent pointer-events-none"></div>`
        : '';
    return `<img src="${url}" alt="Pág. ${pIdx + 1}" class="w-full h-full object-cover block" style="${rotDeg ? `transform:rotate(${rotDeg}deg);` : ''}" draggable="false" />${spineGrad}${badge}`;
}

function zinePosterBackFaceHtml(row, col, foldedHorizontal = false) {
    if (studio3d.showPosterBack && studio3d.posterTiles) {
        const { posterRow, posterCol, rotDeg } = zinePosterTileForCell(row, col, foldedHorizontal);
        const tileUrl = studio3d.posterTiles[posterRow] && studio3d.posterTiles[posterRow][posterCol];
        if (tileUrl) {
            return (
                `<div class="zine3d-face zine3d-poster-back" style="transform:rotateY(180deg) translateZ(0.45px);">` +
                    `<img src="${tileUrl}" alt="Reverso" class="w-full h-full object-cover block" style="${rotDeg ? `transform:rotate(${rotDeg}deg);` : ''}" draggable="false" />` +
                `</div>`
            );
        }
    }
    return `<div class="zine3d-face zine3d-paper-back" style="transform:rotateY(180deg) translateZ(0.45px);"></div>`;
}

function renderSingleSidedCell(pIdx, rot180, width, height, row = 0, col = 0) {
    return (
        `<div class="zine3d-panel relative shrink-0" style="width:${width}px;height:${height}px;">` +
            `<div class="zine3d-face" style="transform:translateZ(0.45px);">${zinePageImgHtml(pIdx, rot180 ? 180 : 0, false)}</div>` +
            zinePosterBackFaceHtml(row, col, false) +
        `</div>`
    );
}

function renderDoubleSidedWing(frontIdx, backIdx, width, height, extraStyle = '', spineEdge = false) {
    return (
        `<div class="zine3d-wing absolute left-0 top-0" style="width:${width}px;height:${height}px;transform-origin:left center;${extraStyle}">` +
            `<div class="zine3d-face" style="transform:translateZ(0.5px);">${zinePageImgHtml(frontIdx, 0, spineEdge)}</div>` +
            `<div class="zine3d-face zine3d-paper-back" style="transform:rotateY(180deg) translateZ(0.5px);background:#fff;padding:0;border:1px solid rgba(0,0,0,0.16);">${zinePageImgHtml(backIdx, 0, spineEdge)}</div>` +
        `</div>`
    );
}

function renderZine3DHtml(fold, shadowCss, stageW = 960, stageH = 540) {
    const { cellW: W, cellH: H, bookW, bookH } = computeZine3DMetrics(stageW, stageH);

    // Árbol D (Paso 7): Cierre de las 4 aletas en Libreto A7 + lectura interactiva 1→8
    if (fold.stageIndex === 7) {
        const c = fold.bookletCloseFrac;
        const ww = Math.round(W + (bookW - W) * c);
        const wh = Math.round(H + (bookH - H) * c);
        const spreadIdx = fold.bookletReady ? studio3d.bookletSpread : 0;
        const { angles, zOffsets } = zineBookletWingAngles(c, spreadIdx);
        const offsetX = zineBookletCenterOffsetX(ww, c, spreadIdx);
        const wings = [[0, 1], [2, 3], [4, 5], [6, 7]]; // [P1/P2, P3/P4, P5/P6, P7/P8]
        return (
            `<div class="zine3d-root relative" style="width:0;height:0;transform:translate3d(${offsetX}px,${Math.round(-wh / 2)}px,0);">` +
                wings.map(([fi, bi], k) =>
                    renderDoubleSidedWing(
                        fi, bi, ww, wh,
                        `transform:rotateY(${angles[k]}deg) translateZ(${zOffsets[k]}px);box-shadow:${k === 0 ? shadowCss : 'none'};`,
                        true
                    )
                ).join('') +
            `</div>`
        );
    }

    // Árbol C (Paso 6b): Apertura rígida exacta en rombo / cruz 3D (6 paneles = las 8 páginas completas)
    if (fold.stageIndex === 6 && fold.crossAngleDeg > 0) {
        const rad = (fold.crossAngleDeg * Math.PI) / 180;
        const c = Math.cos(rad);
        const s = Math.sin(rad);
        const zSep = (1 - s) * 0.6;
        const single = (pIdx, row, col, tx, tz, ry) =>
            `<div class="zine3d-panel absolute left-0 top-0" style="width:${W}px;height:${H}px;transform-origin:left center;transform:translate3d(${tx.toFixed(2)}px,0,${tz.toFixed(2)}px) rotateY(${ry.toFixed(2)}deg);">` +
                `<div class="zine3d-face" style="transform:translateZ(0.45px);">${zinePageImgHtml(pIdx, 0, true)}</div>` +
                zinePosterBackFaceHtml(row, col, true) +
            `</div>`;

        return (
            `<div class="zine3d-root relative" style="width:0;height:0;transform:translateY(${Math.round(-H / 2)}px);">` +
                renderDoubleSidedWing(0, 1, W, H, `transform:translate3d(${(W * c).toFixed(2)}px,0,0) rotateY(0deg);box-shadow:${shadowCss};`, true) +
                renderDoubleSidedWing(4, 5, W, H, `transform:translate3d(${(-W * c).toFixed(2)}px,0,0) rotateY(180deg);`, true) +
                single(7, 1, 2, 0, W * s + zSep, fold.crossAngleDeg) +
                single(6, 1, 1, -W * c, zSep, -fold.crossAngleDeg) +
                single(2, 0, 2, W * c, -zSep, 180 - fold.crossAngleDeg) +
                single(3, 0, 1, 0, -W * s - zSep, 180 + fold.crossAngleDeg) +
            `</div>`
        );
    }

    // Árbol B (Paso 2 y Paso 6a): Bisagra horizontal (fila superior gira atrás con tinta hacia afuera)
    if (fold.stageIndex === 2 || (fold.stageIndex === 6 && fold.crossAngleDeg === 0)) {
        const topRow = [4, 3, 2, 1]; // [5, 4, 3, 2] rotadas 180°
        const botRow = [5, 6, 7, 0]; // [6, 7, 8, 1] al derecho
        const slitGuide = fold.slitOpenFrac > 0
            ? `<div class="zine3d-window-slit" style="height:${Math.round(4 + fold.slitOpenFrac * 5)}px;"></div>`
            : `<div class="zine3d-crease-h"></div>`;
        return (
            `<div class="zine3d-root relative" style="width:${W * 4}px;height:${H * 2}px;box-shadow:${shadowCss};">` +
                `<div class="zine3d-hinge flex absolute left-0 top-0" style="width:${W * 4}px;height:${H}px;transform-origin:center bottom;transform:rotateX(${fold.hFoldDeg}deg);">` +
                    topRow.map((pi, ci) => renderSingleSidedCell(pi, true, W, H, 0, ci)).join('') +
                `</div>` +
                `<div class="zine3d-hinge flex absolute left-0" style="top:${H}px;width:${W * 4}px;height:${H}px;">` +
                    botRow.map((pi, ci) => renderSingleSidedCell(pi, false, W, H, 1, ci)).join('') +
                `</div>` +
                slitGuide +
            `</div>`
        );
    }

    // Árbol A (Pasos 0, 1, 3, 4, 5): Pliego vertical central, acordeón 4 columnas, corte cols 2–3 y ventana abierta
    const gapY = fold.stageIndex === 5 ? Math.round(fold.slitOpenFrac * 5) : 0;
    const renderCol = (topIdx, botIdx, colIdx, midGap = 0) =>
        `<div class="zine3d-panel flex flex-col shrink-0" style="width:${W}px;height:${H * 2}px;">` +
            `<div style="transform:translateY(${-midGap}px);transform-style:preserve-3d;">${renderSingleSidedCell(topIdx, true, W, H, 0, colIdx)}</div>` +
            `<div style="transform:translateY(${midGap}px);transform-style:preserve-3d;">${renderSingleSidedCell(botIdx, false, W, H, 1, colIdx)}</div>` +
        `</div>`;

    const slitOverlay = fold.stageIndex === 4 && fold.slitCutFrac > 0
        ? `<div class="zine3d-slit-cut" style="width:${(fold.slitCutFrac * W).toFixed(1)}px;">` +
              `<span class="zine3d-slit-scissors"><i class="fa-solid fa-scissors"></i></span>` +
          `</div>`
        : '';

    const windowOverlay = fold.stageIndex === 5
        ? `<div class="zine3d-window-slit" style="height:${Math.round(5 + fold.slitOpenFrac * 9)}px;"></div>`
        : '';

    const guides = fold.stageIndex <= 1 || fold.stageIndex === 3
        ? `<div class="zine3d-crease-h"></div>` +
          `<div class="zine3d-crease-v" style="left:${W}px;"></div>` +
          `<div class="zine3d-crease-v" style="left:${W * 2}px;"></div>` +
          `<div class="zine3d-crease-v" style="left:${W * 3}px;"></div>`
        : '';

    return (
        `<div class="zine3d-root relative flex" style="width:${W * 4}px;height:${H * 2}px;box-shadow:${fold.stageIndex === 4 ? 'none' : shadowCss};">` +
            `<div class="zine3d-hinge flex relative" style="width:${W * 2}px;height:${H * 2}px;transform-origin:right center;transform:rotateY(${fold.vFoldDeg}deg);">` +
                `<div class="zine3d-hinge shrink-0" style="width:${W}px;height:${H * 2}px;transform-origin:right center;transform:rotateY(${fold.wingFoldDeg}deg);">` +
                    renderCol(4, 5, 0, 0) +
                `</div>` +
                renderCol(3, 6, 1, gapY) +
            `</div>` +
            `<div class="zine3d-hinge flex relative" style="width:${W * 2}px;height:${H * 2}px;box-shadow:${fold.stageIndex === 4 ? shadowCss : 'none'};">` +
                renderCol(2, 7, 2, gapY) +
                `<div class="zine3d-hinge shrink-0" style="width:${W}px;height:${H * 2}px;transform-origin:left center;transform:rotateY(${-fold.wingFoldDeg}deg);">` +
                    renderCol(1, 0, 3, 0) +
                `</div>` +
                slitOverlay +
            `</div>` +
            windowOverlay +
            guides +
        `</div>`
    );
}

function syncStudio3DZineToolbar(fold) {
    const infoEl = document.getElementById('studio3d-fold-label');
    if (infoEl) infoEl.textContent = `${fold.stageName} — ${fold.hint}`;

    const stepBtns = document.querySelectorAll('[data-zine-step]');
    stepBtns.forEach(btn => {
        const idx = Number(btn.getAttribute('data-zine-step'));
        const active = idx === fold.stageIndex;
        btn.className = active
            ? 'px-2 py-0.5 rounded bg-amber-500 text-black font-bold text-[10px]'
            : 'px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px]';
    });

    const tagBtn = document.getElementById('btn-studio3d-tags');
    if (tagBtn) {
        tagBtn.className = studio3d.showPageTags
            ? 'px-2 py-0.5 rounded border border-amber-400/60 bg-amber-500/15 text-amber-300 font-mono text-[10px]'
            : 'px-2 py-0.5 rounded border border-zinc-700 bg-zinc-900 text-zinc-400 font-mono text-[10px]';
    }

    const posterBtn = document.getElementById('btn-studio3d-poster');
    if (posterBtn) {
        posterBtn.textContent = studio3d.showPosterBack ? 'Reverso: Cartel' : 'Reverso: Blanco';
        posterBtn.className = studio3d.showPosterBack
            ? 'px-2 py-0.5 rounded border border-emerald-400/60 bg-emerald-500/15 text-emerald-300 font-mono text-[10px]'
            : 'px-2 py-0.5 rounded border border-zinc-700 bg-zinc-900 text-zinc-400 font-mono text-[10px]';
    }

    const readerBar = document.getElementById('studio3d-booklet-reader');
    if (readerBar) {
        if (fold.bookletReady) {
            readerBar.classList.remove('hidden');
            readerBar.classList.add('flex');
            const sp = ZINE_BOOKLET_SPREADS[studio3d.bookletSpread] || ZINE_BOOKLET_SPREADS[0];
            const spLbl = document.getElementById('studio3d-booklet-label');
            if (spLbl) spLbl.textContent = `${sp.label} (${sp.index + 1}/${ZINE_BOOKLET_SPREADS.length})`;
        } else {
            readerBar.classList.add('hidden');
            readerBar.classList.remove('flex');
        }
    }
}

function renderStudio3DScene() {
    const stage = document.getElementById('studio3d-stage');
    if (!stage || !studio3d.open) return;
    stage.className = `flex-1 min-h-0 rounded-xl border border-zinc-800 relative overflow-hidden flex items-center justify-center cursor-grab active:cursor-grabbing studio3d-viewport studio3d-surface-${studio3d.surface}`;

    const rad = (studio3d.lightDeg * Math.PI) / 180;
    const shX = Math.round(Math.cos(rad) * 22);
    const shY = Math.round(Math.sin(rad) * 18 + 14);
    const shadowCss = `${shX}px ${shY}px 36px rgba(0,0,0,0.62)`;
    const sceneTransform = studio3dSceneTransformCss();

    let bodyHtml = '';
    if (studio3d.mode === 'zine') {
        const fold = zineFoldStageTransforms(studio3d.foldProgress);
        const stW = stage.clientWidth || 960;
        const stH = stage.clientHeight || 540;
        bodyHtml =
            `<div class="studio3d-scene flex items-center justify-center" style="transform:${sceneTransform};">` +
                renderZine3DHtml(fold, shadowCss, stW, stH) +
            `</div>`;
        syncStudio3DZineToolbar(fold);
    } else {
        const cur = studio3d.pages[studio3d.magFlipPage] || studio3d.pages[0];
        const spine = magazineSpineShading(studio3d.magFlipFrac);
        const wCls = (state.viewMode === 'spread' || studio3d.mode === 'magazine') ? 'w-[34rem] max-w-[72vw] aspect-[1.42/1]' : 'w-80 max-w-[70vw] aspect-[210/297]';
        const spineShadow = (state.viewMode === 'spread' || studio3d.mode === 'magazine')
            ? `<div class="absolute inset-y-0 left-1/2 -translate-x-1/2 pointer-events-none" style="width:${spine.shadowSpread}px;background:linear-gradient(90deg,transparent,rgba(0,0,0,${spine.creaseOpacity}),transparent);"></div>`
            : '';
        bodyHtml =
            `<div class="studio3d-scene" style="transform:${sceneTransform};">` +
                `<div class="relative bg-white overflow-hidden rounded-sm ${wCls}" style="box-shadow:${shadowCss};">` +
                    `<img src="${cur ? cur.url : ''}" alt="" class="w-full h-full object-contain block" />` +
                    spineShadow +
                `</div>` +
            `</div>`;
    }

    stage.innerHTML = bodyHtml;
}

function renderStudio3DModalShell() {
    const host = document.getElementById('studio3d-modal');
    if (!host || !studio3d.open) return;

    const surfaceBtns = Object.keys(STUDIO3D_SURFACES).map(id =>
        `<button type="button" onclick="setStudio3DSurface('${id}')" class="px-2 py-1 rounded border text-[10.5px] font-mono ${studio3d.surface === id ? 'border-amber-400 bg-amber-500/20 text-amber-300 font-bold' : 'border-zinc-700 bg-zinc-900 text-zinc-300'}">${escapeHtml(STUDIO3D_SURFACES[id].label.split(' ')[0])}</button>`
    ).join('');

    const camBtns =
        `<div class="flex items-center gap-1 border-l border-zinc-800 pl-1.5">` +
            `<button type="button" onclick="setStudio3DCamera('iso')" class="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 hover:border-amber-400 text-[10px] font-mono text-zinc-300">3/4</button>` +
            `<button type="button" onclick="setStudio3DCamera('top')" class="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 hover:border-amber-400 text-[10px] font-mono text-zinc-300">Cenital</button>` +
            `<button type="button" onclick="setStudio3DCamera('back')" class="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 hover:border-amber-400 text-[10px] font-mono text-zinc-300">Reverso</button>` +
        `</div>` +
        `<div class="flex items-center gap-0.5 border-l border-zinc-800 pl-1.5">` +
            `<button type="button" id="btn-studio3d-zoom-out" onclick="stepStudio3DZoom(-0.2)" title="Alejar" class="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 hover:border-amber-400 text-[10px] font-mono text-zinc-300">−</button>` +
            `<button type="button" id="studio3d-zoom-lbl" onclick="setStudio3DZoom(1)" title="Restablecer zoom" class="px-1.5 py-1 rounded border border-zinc-800 bg-zinc-950 text-[10px] font-mono text-amber-300 min-w-[40px] text-center">${Math.round(studio3d.zoom * 100)}%</button>` +
            `<button type="button" id="btn-studio3d-zoom-in" onclick="stepStudio3DZoom(0.2)" title="Acercar" class="px-1.5 py-1 rounded border border-zinc-700 bg-zinc-900 hover:border-amber-400 text-[10px] font-mono text-zinc-300">+</button>` +
        `</div>`;

    const modeCtrl = studio3d.mode === 'zine'
        ? `<div class="space-y-2 border-t border-zinc-800 pt-2.5">` +
              `<div class="flex flex-wrap items-center gap-1.5">` +
                  `<span class="text-[10.5px] font-mono text-amber-400 uppercase mr-1">Plegado A4 → A7:</span>` +
                  ZINE_FOLD_STAGES.map(st =>
                      `<button type="button" data-zine-step="${st.index}" onclick="setStudio3DFoldProgress(${st.peakProgress})" class="px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[10px]">${escapeHtml(st.shortLabel)}</button>`
                  ).join('') +
              `</div>` +
              `<div class="flex flex-wrap items-center gap-2">` +
                  `<button type="button" id="btn-studio3d-play" onclick="toggleStudio3DFoldPlay()" class="px-2.5 py-1 rounded bg-emerald-500/20 border border-emerald-400/60 hover:bg-emerald-500/30 text-emerald-300 font-bold text-[10.5px]">${studio3d.foldPlaying ? '■ Pausar' : '▶ Animar plegado'}</button>` +
                  `<input type="range" id="studio3d-fold-range" min="0" max="100" step="1" value="${Math.round(studio3d.foldProgress)}" oninput="setStudio3DFoldProgress(this.value)" class="w-44 accent-amber-500 h-1.5 bg-zinc-800 rounded cursor-pointer">` +
                  `<button type="button" id="btn-studio3d-tags" onclick="toggleStudio3DPageTags()" class="px-2 py-0.5 rounded border border-amber-400/60 bg-amber-500/15 text-amber-300 font-mono text-[10px]">N.º Pág.</button>` +
                  `<button type="button" id="btn-studio3d-poster" onclick="toggleStudio3DPosterBack()" class="px-2 py-0.5 rounded border border-emerald-400/60 bg-emerald-500/15 text-emerald-300 font-mono text-[10px]">${studio3d.showPosterBack ? 'Reverso: Cartel' : 'Reverso: Blanco'}</button>` +
                  `<div id="studio3d-booklet-reader" class="hidden items-center gap-1.5 px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/10">` +
                      `<button type="button" id="btn-zine-prev" onclick="studio3dStepZineSpread(-1)" class="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[10px]">◀</button>` +
                      `<span id="studio3d-booklet-label" class="font-mono text-[10.5px] text-amber-300 font-bold min-w-[140px] text-center"></span>` +
                      `<button type="button" id="btn-zine-next" onclick="studio3dStepZineSpread(1)" class="px-1.5 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-[10px]">▶</button>` +
                  `</div>` +
                  `<span id="studio3d-fold-label" class="text-[10.5px] text-zinc-400 font-mono ml-auto"></span>` +
              `</div>` +
          `</div>`
        : (studio3d.pages.length > 1
            ? `<div class="flex items-center gap-2 border-t border-zinc-800 pt-2.5">` +
                  `<button type="button" onclick="studio3dStepSpread(-1)" class="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs">◀ Anterior</button>` +
                  `<span class="font-mono text-xs text-zinc-300">${escapeHtml(studio3d.pages[studio3d.magFlipPage]?.label || '')} (${studio3d.magFlipPage + 1}/${studio3d.pages.length})</span>` +
                  `<button type="button" onclick="studio3dStepSpread(1)" class="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs">Siguiente ▶</button>` +
              `</div>`
            : '');

    host.innerHTML =
        `<div class="w-full max-w-6xl mx-auto flex-1 min-h-0 bg-zinc-950 border border-zinc-800 rounded-2xl p-4 shadow-2xl flex flex-col gap-3">` +
            `<div class="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">` +
                `<div><span class="text-xs font-bold uppercase tracking-wider text-amber-400"><i class="fa-solid fa-cube mr-1.5"></i>Mesa de Corte 3D · Estudio Editorial</span>` +
                `<span class="block text-[10px] text-zinc-400 font-mono">Arrastra el lienzo para rotar 360° · Exporta mockup PNG 1600×1200 px para portfolio o redes</span></div>` +
                `<div class="flex flex-wrap items-center gap-1.5">` +
                    surfaceBtns +
                    camBtns +
                    `<label class="flex items-center gap-1 text-[10px] text-zinc-400 font-mono px-1.5">Luz <input type="range" min="0" max="360" value="${studio3d.lightDeg}" oninput="setStudio3DLight(this.value)" class="w-16 accent-amber-500 h-1"></label>` +
                    `<button type="button" onclick="toggleStudio3DSound()" class="px-2 py-1 rounded border border-zinc-700 bg-zinc-900 text-[10px] font-mono ${studio3d.sound ? 'text-emerald-300' : 'text-zinc-500'}">${studio3d.sound ? '🔊 Foley' : '🔇 Mudo'}</button>` +
                    `<button type="button" id="btn-studio3d-mockup" onclick="exportStudio3DMockupPNG()" class="px-3 py-1 rounded bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs">Exportar Mockup PNG</button>` +
                    `<button type="button" onclick="closeStudio3D()" class="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs">Cerrar</button>` +
                `</div>` +
            `</div>` +
            `<div id="studio3d-stage" class="flex-1 min-h-0"></div>` +
            modeCtrl +
        `</div>`;

    renderStudio3DScene();

    const stage = document.getElementById('studio3d-stage');
    if (stage) {
        stage.addEventListener('pointerdown', (e) => {
            const sx = e.clientX, sy = e.clientY;
            const rx0 = studio3d.rotX, ry0 = studio3d.rotY;
            const onMove = (ev) => {
                studio3d.rotY = Math.max(-180, Math.min(180, ry0 + (ev.clientX - sx) * 0.45));
                studio3d.rotX = Math.max(-20, Math.min(82, rx0 - (ev.clientY - sy) * 0.3));
                const sc = stage.querySelector('.studio3d-scene');
                if (sc) sc.style.transform = studio3dSceneTransformCss();
            };
            const onUp = () => {
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
            };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
        });
        stage.addEventListener('wheel', (e) => {
            e.preventDefault();
            stepStudio3DZoom(e.deltaY < 0 ? 0.12 : -0.12);
        }, { passive: false });
    }
    if (!studio3d.resizeBound) {
        studio3d.resizeBound = () => {
            if (studio3d.open && studio3d.mode === 'zine') renderStudio3DScene();
        };
        window.addEventListener('resize', studio3d.resizeBound);
    }
}

async function openStudio3D(modeOverride = null) {
    const host = document.getElementById('studio3d-modal');
    if (!host) return;
    stopStudio3DFoldPlay();
    studio3d.mode = detectStudio3DMode(modeOverride);
    studio3d.open = true;
    studio3d.zoom = 1;
    studio3d.magFlipPage = 0;
    studio3d.bookletSpread = 0;
    host.classList.remove('hidden');
    host.classList.add('flex');
    host.innerHTML = `<div class="m-auto bg-zinc-950 border border-zinc-800 rounded-xl px-5 py-3 text-xs font-mono text-zinc-300">Preparando escena 3D desde la edición real…</div>`;
    try {
        studio3d.pages = await captureStudio3DPages(studio3d.mode);
        if (!studio3d.open) return;
        renderStudio3DModalShell();
    } catch (err) {
        console.error('Error abriendo Mesa 3D:', err);
        closeStudio3D();
        showToast('No se pudo abrir la Mesa de Corte 3D');
    }
}

function closeStudio3D() {
    stopStudio3DFoldPlay();
    if (studio3d.resizeBound) {
        window.removeEventListener('resize', studio3d.resizeBound);
        studio3d.resizeBound = null;
    }
    studio3d.open = false;
    studio3d.poster = null;
    studio3d.posterTiles = null;
    const host = document.getElementById('studio3d-modal');
    if (host) {
        host.classList.add('hidden');
        host.classList.remove('flex');
        host.innerHTML = '';
    }
}

/** Genera mockup PNG 1600×1200 px fotorrealista sobre mesa de estudio con luz y sombra en el lomo. */
async function exportStudio3DMockupPNG() {
    if (!studio3d.pages.length) return null;
    const W = 1600, H = 1200;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    if (studio3d.surface === 'cutting_mat') {
        ctx.fillStyle = '#0e3a2f';
        ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = 'rgba(167,243,208,0.14)';
        ctx.lineWidth = 1;
        for (let x = 0; x <= W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
        for (let y = 0; y <= H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
        ctx.strokeStyle = 'rgba(167,243,208,0.28)';
        for (let x = 0; x <= W; x += 200) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
        for (let y = 0; y <= H; y += 200) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    } else {
        const g = ctx.createRadialGradient(W * 0.4, H * 0.35, 80, W * 0.5, H * 0.5, W * 0.75);
        g.addColorStop(0, studio3d.surface === 'concrete' ? '#3f3f46' : '#242429');
        g.addColorStop(1, studio3d.surface === 'concrete' ? '#18181b' : '#09090b');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
    }

    const rad = (studio3d.lightDeg * Math.PI) / 180;
    const applyShadow = () => {
        ctx.shadowColor = 'rgba(0,0,0,0.58)';
        ctx.shadowBlur = 46;
        ctx.shadowOffsetX = Math.round(Math.cos(rad) * 26);
        ctx.shadowOffsetY = Math.round(Math.sin(rad) * 22 + 18);
    };

    const drawRotated = (fn) => {
        ctx.save();
        ctx.translate(W / 2, H / 2);
        ctx.rotate(-0.025);
        ctx.translate(-W / 2, -H / 2);
        fn();
        ctx.restore();
    };

    if (studio3d.mode === 'zine' && studio3d.foldProgress < 15 && studio3d.pages.length >= 8) {
        if (Math.abs(studio3d.rotY) > 90 && studio3d.showPosterBack && studio3d.poster) {
            // Reverso: cartel A4 apaisado completo
            const src = studio3d.poster.canvas;
            const scale = Math.min((W * 0.8) / src.width, (H * 0.78) / src.height);
            const dw = Math.round(src.width * scale);
            const dh = Math.round(src.height * scale);
            const dx = Math.round((W - dw) / 2);
            const dy = Math.round((H - dh) / 2);
            drawRotated(() => {
                applyShadow();
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(dx, dy, dw, dh);
            });
            drawRotated(() => ctx.drawImage(src, dx, dy, dw, dh));
        } else {
        // Hoja A4 apaisada plana impuesta (4×2: 5 4 3 2 boca abajo / 6 7 8 1 al derecho)
        const sheetW = 1280;
        const cellW = sheetW / 4;
        const cellH = Math.round(cellW * (297 / 210));
        const sheetH = cellH * 2;
        const dx = Math.round((W - sheetW) / 2);
        const dy = Math.round((H - sheetH) / 2);
        const topRow = [4, 3, 2, 1];
        const botRow = [5, 6, 7, 0];

        drawRotated(() => {
            applyShadow();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(dx, dy, sheetW, sheetH);
        });
        drawRotated(() => {
            topRow.forEach((pi, ci) => {
                ctx.save();
                ctx.translate(dx + ci * cellW + cellW / 2, dy + cellH / 2);
                ctx.rotate(Math.PI);
                ctx.drawImage(studio3d.pages[pi].canvas, -cellW / 2, -cellH / 2, cellW, cellH);
                ctx.restore();
            });
            botRow.forEach((pi, ci) => {
                ctx.drawImage(studio3d.pages[pi].canvas, dx + ci * cellW, dy + cellH, cellW, cellH);
            });
            ctx.strokeStyle = 'rgba(245,158,11,0.55)';
            ctx.setLineDash([8, 6]);
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(dx + cellW, dy + cellH);
            ctx.lineTo(dx + cellW * 3, dy + cellH);
            ctx.stroke();
        });
        }
    } else if (studio3d.mode === 'zine' && studio3d.foldProgress >= 95 && studio3d.pages.length >= 8) {
        const sp = ZINE_BOOKLET_SPREADS[studio3d.bookletSpread] || ZINE_BOOKLET_SPREADS[0];
        if (sp.left !== null && sp.right !== null) {
            const leftC = studio3d.pages[sp.left].canvas;
            const rightC = studio3d.pages[sp.right].canvas;
            const pw = Math.round(Math.min((W * 0.78) / 2, (H * 0.78) * (leftC.width / leftC.height)));
            const ph = Math.round(pw * (leftC.height / leftC.width));
            const dx = Math.round((W - pw * 2) / 2);
            const dy = Math.round((H - ph) / 2);
            drawRotated(() => {
                applyShadow();
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(dx, dy, pw * 2, ph);
            });
            drawRotated(() => {
                ctx.drawImage(leftC, dx, dy, pw, ph);
                ctx.drawImage(rightC, dx + pw, dy, pw, ph);
                const sg = ctx.createLinearGradient(dx + pw - 24, 0, dx + pw + 24, 0);
                sg.addColorStop(0, 'rgba(0,0,0,0)');
                sg.addColorStop(0.5, 'rgba(0,0,0,0.34)');
                sg.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = sg;
                ctx.fillRect(dx + pw - 24, dy, 48, ph);
            });
        } else {
            const src = studio3d.pages[sp.left !== null ? sp.left : sp.right].canvas;
            const scale = Math.min((W * 0.76) / src.width, (H * 0.76) / src.height);
            const dw = Math.round(src.width * scale);
            const dh = Math.round(src.height * scale);
            const dx = Math.round((W - dw) / 2);
            const dy = Math.round((H - dh) / 2);
            drawRotated(() => {
                applyShadow();
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(dx, dy, dw, dh);
            });
            drawRotated(() => ctx.drawImage(src, dx, dy, dw, dh));
        }
    } else {
        const src = (studio3d.mode === 'magazine' ? studio3d.pages[studio3d.magFlipPage] : studio3d.pages[0]).canvas;
        const scale = Math.min((W * 0.76) / src.width, (H * 0.76) / src.height);
        const dw = Math.round(src.width * scale);
        const dh = Math.round(src.height * scale);
        const dx = Math.round((W - dw) / 2);
        const dy = Math.round((H - dh) / 2);

        drawRotated(() => {
            applyShadow();
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(dx, dy, dw, dh);
        });
        drawRotated(() => {
            ctx.drawImage(src, dx, dy, dw, dh);
            if (studio3d.mode === 'magazine' || state.viewMode === 'spread') {
                const sg = ctx.createLinearGradient(dx + dw / 2 - 22, 0, dx + dw / 2 + 22, 0);
                sg.addColorStop(0, 'rgba(0,0,0,0)');
                sg.addColorStop(0.5, 'rgba(0,0,0,0.32)');
                sg.addColorStop(1, 'rgba(0,0,0,0)');
                ctx.fillStyle = sg;
                ctx.fillRect(dx + dw / 2 - 22, dy, 44, dh);
            }
        });
    }

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const bytes = setPngDpi(new Uint8Array(await blob.arrayBuffer()), 150);
    downloadBlob(new Blob([bytes], { type: 'image/png' }), `atelier-mockup3d-${studio3d.mode}-${Date.now()}.png`);
    showToast('Mockup 3D PNG (1600×1200 px) exportado');
    return { width: W, height: H, bytes };
}
