// Controlador tipográfico "Ritmo y Tensión" (BPM / Audio-reactivo) + Secuenciador Animado (GIF, WebM y ZIP).

const beatState = {
    bpm: 120,
    running: false,
    source: 'synth', // 'synth' | 'file' | 'mic'
    suspended: false,
    rafId: null,
    startMs: 0,
    lastBeatIdx: -1,
    taps: [],
    audioCtx: null,
    analyser: null,
    freqBuf: null,
    audioEl: null,
    micStream: null
};

const seqState = {
    open: false,
    capturing: false,
    recordingWebm: false,
    count: 'auto',          // 'auto' | 2..16
    mode: 'current_exact',  // 'current_exact' | 'current_templates' | 'templates_inks' | 'vanguard_families' | 'slides'
    aspect: 'actual',       // 'actual' | 'portrait' (4:5) | 'reel' (9:16)
    docSig: '',
    userCustomized: false,
    frames: [],             // [{ canvas, thumbUrl, label }]
    previewIdx: 0,
    previewTimer: null
};

function activeSequenceContext() {
    const isSocial = typeof socialActive === 'function' && socialActive();
    const isInfog = typeof infographicActive === 'function' && infographicActive();
    const isMag = typeof magazineActive === 'function' && magazineActive();
    const isZine = typeof zineActive === 'function' && zineActive();
    const magSpreads = isMag && typeof magazineSpreads === 'function'
        ? magazineSpreads(state.magazine.count).length
        : 0;
    return detectActiveSequencePreset({
        socialActive: isSocial,
        socialKind: isSocial && state.social ? state.social.kind : '',
        socialCount: isSocial && state.social ? state.social.count : 0,
        infographicActive: isInfog,
        infographicCount: isInfog && state.infographic ? state.infographic.count : 0,
        magazineActive: isMag,
        magazineSpreadCount: magSpreads,
        magazinePageCount: isMag && state.magazine ? state.magazine.count : 0,
        zineActive: isZine,
        zineCount: isZine ? ZINE_PAGE_COUNT : 0,
        paperFormat: state.paperFormat,
        viewMode: state.viewMode
    });
}

function activeSequenceDocSignature(preset) {
    const p = preset || activeSequenceContext();
    return `${p.kind}:${p.docCount}:${state.paperFormat}:${state.viewMode}`;
}

function resolveSequenceCount(preset) {
    const p = preset || activeSequenceContext();
    if (seqState.count === 'auto') return p.resolvedAutoCount;
    const n = parseInt(seqState.count, 10);
    return Math.max(2, Math.min(16, Number.isFinite(n) ? n : 4));
}

function isUsingCurrentSeqConfig(preset) {
    const p = preset || activeSequenceContext();
    const countMatch = p.docCount <= 1 || seqState.count === 'auto' || seqState.count === p.docCount;
    return seqState.mode === p.recommendedMode && seqState.aspect === p.recommendedAspect && countMatch;
}

function applyCurrentConfigToSequencer(fromButton = false) {
    const preset = activeSequenceContext();
    seqState.mode = preset.recommendedMode;
    seqState.count = preset.recommendedCount;
    seqState.aspect = preset.recommendedAspect;
    seqState.userCustomized = false;
    seqState.docSig = activeSequenceDocSignature(preset);
    if (fromButton) {
        stopSequencePreviewTimer();
        seqState.frames = [];
        renderSequencerModal();
        showToast('Configuración actual aplicada al secuenciador');
    }
}

function suspendBeatTransform(flag) {
    beatState.suspended = !!flag;
    const sheet = document.getElementById('a4-sheet');
    if (!sheet) return;
    if (flag || !beatState.running) {
        sheet.classList.remove('beat-reactive');
        sheet.style.removeProperty('--beat-scale');
        sheet.style.removeProperty('--beat-tilt');
    } else {
        sheet.classList.add('beat-reactive');
    }
}

function playSynthBeatClick() {
    if (beatState.source !== 'synth') return;
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!beatState.audioCtx) beatState.audioCtx = new Ctx();
        const ctx = beatState.audioCtx;
        if (ctx.state !== 'running') return; // Solo suena si el usuario ya interactuó con audio
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(110, ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(48, ctx.currentTime + 0.07);
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.08);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.09);
    } catch (err) { /* audio bloqueado */ }
}

function sampleAudioEnergy() {
    if (beatState.analyser && beatState.freqBuf) {
        beatState.analyser.getByteFrequencyData(beatState.freqBuf);
        let sum = 0;
        const bins = Math.min(24, beatState.freqBuf.length);
        for (let i = 0; i < bins; i++) sum += beatState.freqBuf[i];
        return Math.min(1, sum / (Math.max(1, bins) * 190));
    }
    return 0.65;
}

function beatTick() {
    if (!beatState.running) return;
    if (!beatState.suspended) {
        const delayMs = bpmToDelayMs(beatState.bpm);
        const elapsed = performance.now() - beatState.startMs;
        const beatIdx = Math.floor(elapsed / delayMs);
        const phase = (elapsed % delayMs) / delayMs;
        if (beatIdx !== beatState.lastBeatIdx) {
            beatState.lastBeatIdx = beatIdx;
            playSynthBeatClick();
        }
        const energy = sampleAudioEnergy();
        const t = computeBeatTension(energy, phase);
        const sheet = document.getElementById('a4-sheet');
        if (sheet) {
            sheet.classList.add('beat-reactive');
            sheet.style.setProperty('--beat-scale', String(t.scale));
            sheet.style.setProperty('--beat-tilt', `${t.tiltDeg}deg`);
        }
        const led = document.getElementById('beat-led');
        if (led) {
            led.style.backgroundColor = phase < 0.28 ? '#34d399' : '#3f3f46';
        }
    }
    beatState.rafId = requestAnimationFrame(beatTick);
}

function setBeatBpm(val) {
    beatState.bpm = clampBpm(val);
    const lbl = document.getElementById('lbl-beat-bpm');
    if (lbl) lbl.textContent = `${beatState.bpm} BPM`;
    const rng = document.getElementById('rng-beat-bpm');
    if (rng && String(rng.value) !== String(beatState.bpm)) rng.value = beatState.bpm;
    if (seqState.open && seqState.frames.length) restartSequencePreviewTimer();
}

function tapBeatTempo() {
    const now = performance.now();
    beatState.taps = beatState.taps.filter(t => now - t < 2500);
    beatState.taps.push(now);
    if (beatState.taps.length >= 2) {
        let total = 0;
        for (let i = 1; i < beatState.taps.length; i++) total += beatState.taps[i] - beatState.taps[i - 1];
        const avg = total / (beatState.taps.length - 1);
        if (avg > 150) setBeatBpm(Math.round(60000 / avg));
    }
}

async function setAudioSource(src) {
    beatState.source = src;
    if (src === 'mic') {
        try {
            const Ctx = window.AudioContext || window.webkitAudioContext;
            if (!Ctx || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
                showToast('Micrófono no disponible; usando pulso interno');
                beatState.source = 'synth';
            } else {
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
                if (!beatState.audioCtx) beatState.audioCtx = new Ctx();
                const sourceNode = beatState.audioCtx.createMediaStreamSource(stream);
                beatState.analyser = beatState.audioCtx.createAnalyser();
                beatState.analyser.fftSize = 64;
                beatState.freqBuf = new Uint8Array(beatState.analyser.frequencyBinCount);
                sourceNode.connect(beatState.analyser);
                beatState.micStream = stream;
            }
        } catch (err) {
            showToast('Permiso de micrófono no concedido; usando BPM interno');
            beatState.source = 'synth';
        }
    }
    syncSequencerUI();
}

async function handleBeatAudioFile(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
        const Ctx = window.AudioContext || window.webkitAudioContext;
        if (!Ctx) return;
        if (!beatState.audioCtx) beatState.audioCtx = new Ctx();
        if (beatState.audioEl) { beatState.audioEl.pause(); }
        const audio = new Audio(URL.createObjectURL(file));
        audio.loop = true;
        const srcNode = beatState.audioCtx.createMediaElementSource(audio);
        beatState.analyser = beatState.audioCtx.createAnalyser();
        beatState.analyser.fftSize = 64;
        beatState.freqBuf = new Uint8Array(beatState.analyser.frequencyBinCount);
        srcNode.connect(beatState.analyser);
        beatState.analyser.connect(beatState.audioCtx.destination);
        beatState.audioEl = audio;
        beatState.source = 'file';
        await audio.play().catch(() => {});
        if (!beatState.running) toggleBeatPulse();
        else syncSequencerUI();
        showToast(`Audio cargado: ${file.name}`);
    } catch (err) {
        showToast('No se pudo analizar el audio');
    }
}

function toggleBeatPulse() {
    beatState.running = !beatState.running;
    if (beatState.running) {
        if (beatState.audioCtx && beatState.audioCtx.state === 'suspended') {
            beatState.audioCtx.resume().catch(() => {});
        }
        if (beatState.source === 'file' && beatState.audioEl) beatState.audioEl.play().catch(() => {});
        beatState.startMs = performance.now();
        beatState.lastBeatIdx = -1;
        beatState.rafId = requestAnimationFrame(beatTick);
        showToast(`Pulso tipográfico activo (${beatState.bpm} BPM)`);
    } else {
        if (beatState.rafId) cancelAnimationFrame(beatState.rafId);
        beatState.rafId = null;
        if (beatState.audioEl) beatState.audioEl.pause();
        suspendBeatTransform(false);
        const led = document.getElementById('beat-led');
        if (led) led.style.backgroundColor = '#3f3f46';
    }
    syncSequencerUI();
}

function syncSequencerUI() {
    const box = document.getElementById('bpm-controls');
    if (!box) return;
    const srcBtn = (id, lbl) => {
        const on = beatState.source === id;
        const onClick = id === 'file' ? "document.getElementById('beat-audio-input').click()" : `setAudioSource('${id}')`;
        return `<button type="button" onclick="${onClick}" class="py-1 px-1 rounded border text-[9.5px] ${on ? 'border-emerald-400 bg-emerald-500/15 text-emerald-300 font-bold' : 'border-bordercol bg-zinc-950 text-zinc-400 hover:text-white'}">${lbl}</button>`;
    };
    box.innerHTML =
        `<input type="file" id="beat-audio-input" accept="audio/*" onchange="handleBeatAudioFile(event)" class="hidden">` +
        `<div class="grid grid-cols-3 gap-1">${srcBtn('synth', 'Pulso BPM')}${srcBtn('file', 'Archivo MP3')}${srcBtn('mic', 'Micrófono')}</div>` +
        `<div class="flex items-center justify-between gap-2">` +
            `<span class="text-zinc-400">Tempo</span>` +
            `<div class="flex items-center gap-1.5">` +
                `<button type="button" onclick="tapBeatTempo()" class="px-1.5 py-0.5 rounded border border-bordercol bg-zinc-950 hover:border-emerald-400 text-zinc-300 font-mono text-[9.5px]">TAP</button>` +
                `<span id="lbl-beat-bpm" class="font-mono font-bold text-emerald-400">${beatState.bpm} BPM</span>` +
            `</div>` +
        `</div>` +
        `<input type="range" id="rng-beat-bpm" min="60" max="200" step="2" value="${beatState.bpm}" oninput="setBeatBpm(this.value)" class="w-full accent-emerald-400 h-1 bg-zinc-800 rounded cursor-pointer">` +
        `<div class="grid grid-cols-2 gap-1.5 pt-0.5">` +
            `<button type="button" id="btn-beat-pulse" onclick="toggleBeatPulse()" class="py-1.5 px-2 rounded-lg border font-bold text-[10px] ${beatState.running ? 'border-emerald-400 bg-emerald-500/20 text-emerald-300' : 'border-bordercol bg-zinc-950 text-zinc-200 hover:border-emerald-400'}">${beatState.running ? '■ Detener Pulso' : '▶ Pulso BPM'}</button>` +
            `<button type="button" id="btn-open-sequencer" onclick="openSequencerModal()" class="py-1.5 px-2 rounded-lg border border-amber-500/40 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 font-bold text-[10px]">Secuenciador Reel</button>` +
        `</div>`;
}

// ---- Modal Secuenciador Editorial (Captura multipaso → GIF / WebM / ZIP PNG) -------------------------
function stopSequencePreviewTimer() {
    if (seqState.previewTimer) {
        clearInterval(seqState.previewTimer);
        seqState.previewTimer = null;
    }
}

function drawSequencePreviewFrame(idx) {
    const canvas = document.getElementById('seq-preview-canvas');
    if (!canvas || !seqState.frames.length) return;
    const f = seqState.frames[idx % seqState.frames.length];
    if (canvas.width !== f.canvas.width || canvas.height !== f.canvas.height) {
        canvas.width = f.canvas.width;
        canvas.height = f.canvas.height;
    }
    const ctx = canvas.getContext('2d');
    ctx.drawImage(f.canvas, 0, 0);
    const lbl = document.getElementById('seq-preview-lbl');
    if (lbl) lbl.textContent = `Fotograma ${(idx % seqState.frames.length) + 1}/${seqState.frames.length} · ${f.label} · ${f.canvas.width}×${f.canvas.height} px · ${beatState.bpm} BPM`;
}

function restartSequencePreviewTimer() {
    stopSequencePreviewTimer();
    if (!seqState.open || !seqState.frames.length) return;
    seqState.previewIdx = 0;
    drawSequencePreviewFrame(0);
    seqState.previewTimer = setInterval(() => {
        if (!seqState.open || !seqState.frames.length) return;
        seqState.previewIdx = (seqState.previewIdx + 1) % seqState.frames.length;
        drawSequencePreviewFrame(seqState.previewIdx);
    }, bpmToDelayMs(beatState.bpm));
}

function seqTargetDimensions(aspectOverride) {
    const asp = aspectOverride || seqState.aspect;
    if (asp === 'actual' && (seqState.mode === 'current_exact' || seqState.mode === 'slides')) {
        if (typeof magazineActive === 'function' && magazineActive() && typeof magazineSpreads === 'function') {
            const spreads = magazineSpreads(state.magazine.count);
            if (spreads.some(s => s.left !== null)) {
                const sz = getSheetDesignSize();
                return computeSequenceDimensions(asp, sz.w * 2, sz.h);
            }
        }
        if (typeof zineActive === 'function' && zineActive() && typeof PAPER_FORMATS !== 'undefined' && PAPER_FORMATS.A7) {
            const a7 = PAPER_FORMATS.A7;
            return computeSequenceDimensions(asp, 540, Math.round(540 * (a7.hMm / a7.wMm)));
        }
    }
    const sz = state.viewMode === 'spread' ? getStageDesignSize() : getSheetDesignSize();
    return computeSequenceDimensions(asp, sz.w, sz.h);
}

function fitCanvasIntoFrame(srcCanvas, targetW, targetH, bgHex, motion = null) {
    const out = document.createElement('canvas');
    out.width = targetW;
    out.height = targetH;
    const ctx = out.getContext('2d');
    ctx.fillStyle = bgHex || '#111113';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const baseScale = Math.min(targetW / srcCanvas.width, targetH / srcCanvas.height);
    const pulseScale = (motion && Number.isFinite(motion.pulseScale) && motion.pulseScale !== 1)
        ? motion.pulseScale
        : 1;
    const sc = baseScale * pulseScale;
    const dw = Math.round(srcCanvas.width * sc);
    const dh = Math.round(srcCanvas.height * sc);
    ctx.drawImage(srcCanvas, Math.round((targetW - dw) / 2), Math.round((targetH - dh) / 2), dw, dh);
    return out;
}

function makeSeqThumbDataUrl(srcCanvas, maxDim = 180) {
    const sc = Math.min(1, maxDim / Math.max(srcCanvas.width, srcCanvas.height));
    const tw = Math.max(1, Math.round(srcCanvas.width * sc));
    const th = Math.max(1, Math.round(srcCanvas.height * sc));
    const tmp = document.createElement('canvas');
    tmp.width = tw;
    tmp.height = th;
    const ctx = tmp.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(srcCanvas, 0, 0, tw, th);
    return tmp.toDataURL('image/jpeg', 0.86);
}

async function captureEditorialSequence() {
    if (seqState.capturing) return [];
    seqState.capturing = true;
    renderSequencerModal();

    const wasStripOpen = typeof socialStripView !== 'undefined' && !!socialStripView.open;
    if (wasStripOpen && typeof socialCloseStripView === 'function') {
        socialCloseStripView();
    }

    const wasSocial = typeof socialActive === 'function' && socialActive();
    const wasInfog = typeof infographicActive === 'function' && infographicActive();
    const wasZine = typeof zineActive === 'function' && zineActive();
    const wasMag = typeof magazineActive === 'function' && magazineActive();

    const preset = activeSequenceContext();
    const frameCount = resolveSequenceCount(preset);
    const isCurrentExact = seqState.mode === 'current_exact' || seqState.mode === 'slides';
    const isMultiCurrent = isCurrentExact && preset.docCount > 1;

    const vars = buildSequenceVariations(frameCount, { mode: seqState.mode });
    const dim = seqTargetDimensions();
    const frames = [];

    const snapshotRaw = !isCurrentExact ? JSON.parse(JSON.stringify(buildPayload())) : null;
    const origTplIdx = state.currentTemplateIndex;
    const origMirror = !!state.mirrorHorizontal;
    const origSocialCur = wasSocial && state.social ? state.social.cur : 0;
    const origInfogCur = wasInfog && state.infographic ? state.infographic.cur : 0;
    const origZineCur = wasZine && state.zine ? state.zine.cur : 0;
    const origMagSpread = wasMag && state.magazine ? state.magazine.spread : 0;

    try {
        if (typeof hydrateDocumentImages === 'function') await hydrateDocumentImages();
        if (document.fonts && document.fonts.ready) await document.fonts.ready;

        if (isCurrentExact && !isMultiCurrent) {
            const capBtn = document.getElementById('btn-seq-capture');
            if (capBtn) capBtn.textContent = 'Capturando diseño actual…';
            const stageSz = state.viewMode === 'spread' ? getStageDesignSize() : getSheetDesignSize();
            const captureScale = Math.min(4, computeSequenceCaptureScale(stageSz.w, stageSz.h, dim.w, dim.h) * 1.05);
            const { canvas: singleShot } = await captureStageCanvas(captureScale);
            const bgHex = paperTone().bg;
            for (let i = 0; i < vars.length; i++) {
                const v = vars[i];
                const label = i === 0 ? 'Diseño actual' : `Pulso ${i + 1}`;
                const framed = fitCanvasIntoFrame(singleShot, dim.w, dim.h, bgHex, { pulseScale: v.pulseScale || 1 });
                frames.push({ canvas: framed, thumbUrl: makeSeqThumbDataUrl(framed, 180), label });
            }
        } else {
            for (let i = 0; i < vars.length; i++) {
                const capBtn = document.getElementById('btn-seq-capture');
                if (capBtn) capBtn.textContent = `Capturando ${i + 1}/${vars.length}…`;
                const v = vars[i];
                let label = `Toma ${i + 1}`;
                if (isCurrentExact) {
                    if (wasSocial) {
                        const idx = i % state.social.count;
                        socialGoto(idx);
                        label = `Placa ${idx + 1}/${state.social.count}`;
                    } else if (wasInfog) {
                        const idx = i % state.infographic.count;
                        infographicGoto(idx);
                        label = `Placa ${idx + 1}/${state.infographic.count}`;
                    } else if (wasZine) {
                        const idx = i % ZINE_PAGE_COUNT;
                        zineGoto(idx);
                        label = `Pág. ${idx + 1}/${ZINE_PAGE_COUNT}`;
                    } else if (wasMag) {
                        const spreads = magazineSpreads(state.magazine.count);
                        const spIdx = i % spreads.length;
                        magazineGotoSpread(spIdx);
                        label = spreads[spIdx].label || `Pliego ${spIdx + 1}`;
                    }
                } else {
                    if (v.family && GRID_FAMILIES[v.family] && typeof matrixAllowed === 'function') {
                        state.gridFamily = v.family;
                        ensureMatrixFor(state.gridFamily);
                    }
                    const tpls = currentFamilyTemplates('right');
                    state.currentTemplateIndex = ((v.family ? 0 : origTplIdx) + v.templateOffset) % Math.max(1, tpls.length);
                    state.mirrorHorizontal = v.mirror ? !origMirror : origMirror;
                    if (v.accent) {
                        state.accentColor = v.accent;
                        state.accentName = 'Secuencia BPM';
                    }
                    relayoutAllPages();
                    applyAllFromState();
                    label = v.family
                        ? GRID_FAMILIES[v.family].short
                        : (seqState.mode === 'current_templates' ? `Plantilla ${i + 1}` : `Toma ${i + 1}`);
                }

                const stageSz = state.viewMode === 'spread' ? getStageDesignSize() : getSheetDesignSize();
                const captureScale = computeSequenceCaptureScale(stageSz.w, stageSz.h, dim.w, dim.h);
                const { canvas: shot } = await captureStageCanvas(captureScale);
                const framed = fitCanvasIntoFrame(shot, dim.w, dim.h, paperTone().bg);
                frames.push({ canvas: framed, thumbUrl: makeSeqThumbDataUrl(framed, 180), label });
            }
        }
        seqState.frames = frames;
    } catch (err) {
        console.error('Error capturando secuencia:', err);
        showToast('Error al capturar fotogramas de la secuencia');
    } finally {
        if (snapshotRaw) {
            const clean = sanitizeProject(snapshotRaw, projectCtx());
            if (clean.ok) mergeIntoState(clean.state);
            applyAllFromState();
        } else {
            if (wasSocial && state.social && state.social.cur !== origSocialCur) socialGoto(origSocialCur);
            else if (wasInfog && state.infographic && state.infographic.cur !== origInfogCur) infographicGoto(origInfogCur);
            else if (wasZine && state.zine && state.zine.cur !== origZineCur) zineGoto(origZineCur);
            else if (wasMag && state.magazine && state.magazine.spread !== origMagSpread) magazineGotoSpread(origMagSpread);
        }
        if (wasStripOpen && typeof socialOpenStripView === 'function') {
            socialOpenStripView();
        }
        seqState.capturing = false;
        if (seqState.open) {
            renderSequencerModal();
            restartSequencePreviewTimer();
        }
    }
    return frames;
}

function setSeqConfig(key, val) {
    if (key === 'count') {
        seqState.count = val === 'auto' ? 'auto' : parseInt(val, 10);
    } else {
        seqState[key] = val;
    }
    seqState.userCustomized = true;
    renderSequencerModal();
    if (seqState.frames.length) drawSequencePreviewFrame(seqState.previewIdx);
}

async function exportSequenceGif() {
    if (!seqState.frames.length) await captureEditorialSequence();
    if (!seqState.frames.length) return null;
    const srcW = seqState.frames[0].canvas.width;
    const srcH = seqState.frames[0].canvas.height;
    const sc = Math.min(1, 540 / Math.max(srcW, srcH));
    const w = Math.max(2, Math.round(srcW * sc));
    const h = Math.max(2, Math.round(srcH * sc));
    const rgbaList = seqState.frames.map(f => {
        if (sc >= 1) return f.canvas.getContext('2d').getImageData(0, 0, w, h).data;
        const tmp = document.createElement('canvas');
        tmp.width = w;
        tmp.height = h;
        const tctx = tmp.getContext('2d');
        tctx.imageSmoothingEnabled = true;
        tctx.imageSmoothingQuality = 'high';
        tctx.drawImage(f.canvas, 0, 0, w, h);
        return tctx.getImageData(0, 0, w, h).data;
    });
    const bytes = encodeAnimatedGif(rgbaList, w, h, { delayCs: bpmToGifCs(beatState.bpm), loop: 0 });
    downloadBlob(new Blob([bytes], { type: 'image/gif' }), `atelier-reel-${beatState.bpm}bpm-${Date.now()}.gif`);
    showToast(`GIF animado exportado (${seqState.frames.length} fotogramas · ${w}×${h} px)`);
    return { kind: 'gif', frames: seqState.frames.length, width: w, height: h, bytes };
}

async function exportSequenceZip() {
    if (!seqState.frames.length) await captureEditorialSequence();
    if (!seqState.frames.length) return null;
    const entries = [];
    for (let i = 0; i < seqState.frames.length; i++) {
        const blob = await new Promise(r => seqState.frames[i].canvas.toBlob(r, 'image/png'));
        entries.push({ name: `frame-${String(i + 1).padStart(2, '0')}.png`, bytes: new Uint8Array(await blob.arrayBuffer()) });
    }
    const zipBytes = buildZip(entries);
    downloadBlob(new Blob([zipBytes], { type: 'application/zip' }), `atelier-secuencia-${Date.now()}.zip`);
    showToast(`ZIP exportado con ${entries.length} fotogramas PNG`);
    return { kind: 'zip', frames: entries.length, width: seqState.frames[0].canvas.width, height: seqState.frames[0].canvas.height, bytes: zipBytes };
}

async function exportSequenceWebm() {
    if (seqState.recordingWebm) return null;
    if (!seqState.frames.length) await captureEditorialSequence();
    if (!seqState.frames.length) return null;

    const w = seqState.frames[0].canvas.width;
    const h = seqState.frames[0].canvas.height;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    if (typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        showToast('WebM no soportado aquí; usa GIF o ZIP PNG');
        return null;
    }

    const mime = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(m => MediaRecorder.isTypeSupported(m)) || 'video/webm';
    const videoBitsPerSecond = Math.max(w, h) >= 1000 ? 14000000 : 8000000;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    // Pintar el primer fotograma real ANTES de iniciar MediaRecorder para un keyframe IDR nítido.
    ctx.drawImage(seqState.frames[0].canvas, 0, 0);

    const stream = canvas.captureStream(30);
    const track = stream.getVideoTracks()[0];
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond });
    const chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
    const stepMs = bpmToDelayMs(beatState.bpm);
    const webmBtn = document.getElementById('btn-seq-webm');

    seqState.recordingWebm = true;
    if (webmBtn) { webmBtn.disabled = true; webmBtn.textContent = 'Grabando HD…'; }

    try {
        showToast(`Grabando vídeo WebM HD (${w}×${h} px)…`);
        recorder.start(250);
        if (track && typeof track.requestFrame === 'function') track.requestFrame();
        const totalLoops = 2;
        const pumpMs = 33;
        for (let loop = 0; loop < totalLoops; loop++) {
            for (const f of seqState.frames) {
                const endAt = performance.now() + stepMs;
                while (performance.now() < endAt) {
                    ctx.drawImage(f.canvas, 0, 0);
                    if (track && typeof track.requestFrame === 'function') track.requestFrame();
                    const rem = endAt - performance.now();
                    if (rem <= 0) break;
                    await new Promise(r => setTimeout(r, Math.min(pumpMs, rem)));
                }
            }
        }
        const done = new Promise(resolve => { recorder.onstop = resolve; });
        recorder.stop();
        await done;

        const blob = new Blob(chunks, { type: 'video/webm' });
        downloadBlob(blob, `atelier-reel-${w}x${h}-${beatState.bpm}bpm-${Date.now()}.webm`);
        showToast(`Vídeo WebM HD exportado (${w}×${h} px · ${Math.round(blob.size / 1024)} KB)`);
        return { kind: 'webm', frames: seqState.frames.length, width: w, height: h, byteLength: blob.size };
    } finally {
        stream.getTracks().forEach(t => t.stop());
        seqState.recordingWebm = false;
        const btn = document.getElementById('btn-seq-webm');
        if (btn) { btn.disabled = false; btn.textContent = 'Exportar Vídeo WebM HD'; }
    }
}

function renderSequencerModal() {
    const host = document.getElementById('sequencer-modal');
    if (!host || !seqState.open) return;

    const preset = activeSequenceContext();
    const usingCurrent = isUsingCurrentSeqConfig(preset);
    const actualDim = seqTargetDimensions('actual');
    const paperBg = paperTone().bg;
    const famLabel = (typeof GRID_FAMILIES !== 'undefined' && GRID_FAMILIES[state.gridFamily])
        ? GRID_FAMILIES[state.gridFamily].short
        : state.gridFamily;
    const accentHex = state.accentColor || '#f59e0b';

    const countValues = [4, 6, 8, 10, 12];
    if (typeof seqState.count === 'number' && !countValues.includes(seqState.count)) {
        countValues.push(seqState.count);
        countValues.sort((a, b) => a - b);
    }
    const countOptions =
        (preset.docCount > 1
            ? `<option value="auto" ${seqState.count === 'auto' ? 'selected' : ''}>Todas las actuales (${preset.docCount} ${preset.unitLabel})</option>`
            : '') +
        countValues.map(n => `<option value="${n}" ${seqState.count === n ? 'selected' : ''}>${n} tomas</option>`).join('');

    const thumbs = seqState.frames.map((f, i) =>
        `<button type="button" onclick="drawSequencePreviewFrame(${i})" class="shrink-0 w-16 space-y-0.5 text-center">` +
            `<img src="${f.thumbUrl || f.dataUrl || ''}" alt="" class="w-16 h-20 object-contain rounded border border-zinc-700 bg-black">` +
            `<span class="block text-[9px] font-mono text-zinc-400 truncate">${escapeHtml(f.label)}</span>` +
        `</button>`
    ).join('');

    host.innerHTML =
        `<div class="w-full max-w-4xl mx-auto my-auto bg-zinc-950 border border-zinc-800 rounded-2xl p-4 shadow-2xl space-y-3">` +
            `<div class="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">` +
                `<div><span class="text-xs font-bold uppercase tracking-wider text-emerald-400"><i class="fa-solid fa-film mr-1.5"></i>Secuenciador Editorial / Reel BPM</span>` +
                `<span class="block text-[10px] text-zinc-400 font-mono">Genera loops animados al pulso de ${beatState.bpm} BPM con tu diseño actual o variando plantillas, tintas y familias</span></div>` +
                `<button type="button" onclick="closeSequencerModal()" class="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs">Cerrar</button>` +
            `</div>` +
            `<div class="flex flex-wrap items-center justify-between gap-2 bg-zinc-900/80 border border-zinc-800 rounded-xl px-3 py-2 text-[10.5px]">` +
                `<div class="flex flex-wrap items-center gap-2 min-w-0 text-zinc-300 font-mono">` +
                    `<span class="flex items-center gap-1 shrink-0">` +
                        `<span class="inline-block w-3 h-3 rounded-sm border border-white/20" style="background:${escapeHtml(paperBg)}" title="Papel actual"></span>` +
                        `<span class="inline-block w-3 h-3 rounded-sm border border-white/20" style="background:${escapeHtml(accentHex)}" title="Tinta actual"></span>` +
                    `</span>` +
                    `<span class="font-bold text-zinc-100 truncate">Trabajo actual: ${escapeHtml(preset.sourceLabel)}</span>` +
                    `<span class="text-zinc-500">·</span>` +
                    `<span class="truncate">${escapeHtml(famLabel)}</span>` +
                    `<span class="text-zinc-500">·</span>` +
                    `<span class="text-zinc-400">${escapeHtml(accentHex)}</span>` +
                    `<span class="text-zinc-500">·</span>` +
                    `<span class="text-emerald-400">${beatState.bpm} BPM</span>` +
                `</div>` +
                `<button type="button" id="btn-seq-use-current" onclick="applyCurrentConfigToSequencer(true)" class="shrink-0 px-2.5 py-1 rounded-lg border font-semibold text-[10px] ${usingCurrent ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-300' : 'border-zinc-700 bg-zinc-800 hover:border-emerald-400 text-zinc-200'}">${usingCurrent ? '✓ Usando config. actual' : 'Usar configuración actual'}</button>` +
            `</div>` +
            `<div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">` +
                `<label class="space-y-1"><span class="text-[10px] text-zinc-400 font-mono uppercase">Fotogramas</span><select id="seq-count-select" onchange="setSeqConfig('count', this.value)" class="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-zinc-100">${countOptions}</select></label>` +
                `<label class="space-y-1"><span class="text-[10px] text-zinc-400 font-mono uppercase">Coreografía</span><select id="seq-mode-select" onchange="setSeqConfig('mode', this.value)" class="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-zinc-100"><option value="current_exact" ${seqState.mode === 'current_exact' || seqState.mode === 'slides' ? 'selected' : ''}>Configuración actual (Fiel al diseño)</option><option value="current_templates" ${seqState.mode === 'current_templates' ? 'selected' : ''}>Plantillas · Mi paleta actual</option><option value="templates_inks" ${seqState.mode === 'templates_inks' ? 'selected' : ''}>Plantillas + Tintas</option><option value="vanguard_families" ${seqState.mode === 'vanguard_families' ? 'selected' : ''}>Familias Vanguardia</option></select></label>` +
                `<label class="space-y-1"><span class="text-[10px] text-zinc-400 font-mono uppercase">Formato Loop</span><select id="seq-aspect-select" onchange="setSeqConfig('aspect', this.value)" class="w-full bg-zinc-900 border border-zinc-700 rounded-lg p-1.5 text-zinc-100"><option value="actual" ${seqState.aspect === 'actual' ? 'selected' : ''}>Proporción actual (${actualDim.w}×${actualDim.h} px)</option><option value="portrait" ${seqState.aspect === 'portrait' ? 'selected' : ''}>Carrusel 4:5 (1080×1350 HD)</option><option value="reel" ${seqState.aspect === 'reel' ? 'selected' : ''}>Reel / Story 9:16 (1080×1920 HD)</option></select></label>` +
                `<div class="flex items-end"><button type="button" id="btn-seq-capture" onclick="captureEditorialSequence()" ${seqState.capturing ? 'disabled' : ''} class="w-full py-1.5 px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-black font-bold text-xs">${seqState.capturing ? 'Capturando…' : 'Capturar Secuencia'}</button></div>` +
            `</div>` +
            `<div class="flex flex-col md:flex-row items-center gap-4 bg-black/50 rounded-xl border border-zinc-800/80 p-3 min-h-[260px]">` +
                `<div class="shrink-0 mx-auto text-center space-y-1">` +
                    `<canvas id="seq-preview-canvas" class="max-h-[42vh] max-w-full rounded-lg border border-zinc-700 bg-black mx-auto"></canvas>` +
                    `<div id="seq-preview-lbl" class="text-[10px] font-mono text-zinc-400">${seqState.frames.length ? '' : 'Pulsa «Capturar Secuencia» para generar la vista previa animada'}</div>` +
                `</div>` +
                (seqState.frames.length ? `<div class="flex-1 min-w-0 flex gap-2 overflow-x-auto pb-1">${thumbs}</div>` : '') +
            `</div>` +
            `<div class="flex flex-wrap items-center justify-end gap-2">` +
                `<button type="button" id="btn-seq-gif" onclick="exportSequenceGif()" class="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs">Exportar GIF Loop</button>` +
                `<button type="button" id="btn-seq-webm" onclick="exportSequenceWebm()" ${seqState.recordingWebm ? 'disabled' : ''} class="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 disabled:opacity-50 border border-zinc-700 text-zinc-100 font-semibold text-xs">${seqState.recordingWebm ? 'Grabando HD…' : 'Exportar Vídeo WebM HD'}</button>` +
                `<button type="button" id="btn-seq-zip" onclick="exportSequenceZip()" class="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 font-medium text-xs">ZIP Fotogramas PNG</button>` +
            `</div>` +
        `</div>`;
}

function openSequencerModal() {
    const host = document.getElementById('sequencer-modal');
    if (!host) return;
    const preset = activeSequenceContext();
    const sig = activeSequenceDocSignature(preset);
    if (!seqState.userCustomized || seqState.docSig !== sig) {
        if (seqState.docSig && seqState.docSig !== sig) seqState.frames = [];
        applyCurrentConfigToSequencer(false);
    }
    seqState.open = true;
    host.classList.remove('hidden');
    host.classList.add('flex');
    renderSequencerModal();
    if (seqState.frames.length) restartSequencePreviewTimer();
}

function closeSequencerModal() {
    stopSequencePreviewTimer();
    seqState.open = false;
    const host = document.getElementById('sequencer-modal');
    if (host) {
        host.classList.add('hidden');
        host.classList.remove('flex');
        host.innerHTML = '';
    }
}
