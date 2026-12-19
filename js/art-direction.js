// Controlador UI de ART DIRECTION ENGINE (Fase 2):
// Flujo guiado de 3 pasos (Analizar → 3 Direcciones Artísticas → Plan y Aplicar) + Modo Automático 1 clic.
// Toda la lógica creativa y de validación vive en js/lib/art-director.js y js/lib/design-spec.js.

const adState = {
    adapter: 'offline',
    variantSeed: 0,
    analysis: null,
    proposals: [],
    selectedIndex: 0,
    lastSpec: null
};

const AD_SESSION_API_KEY = 'atelier_ad_api_key_session';
const AD_ROLE_LABELS = {
    cover: 'Portada',
    opener: 'Apertura',
    feature: 'Artículo',
    photo_essay: 'Ensayo foto',
    data_spread: 'Datos / KPIs',
    quote_feature: 'Cita gráfica',
    manifesto: 'Manifiesto',
    editorial_mix: 'Mix editorial',
    rest: 'Descanso visual',
    closing: 'Cierre',
    back: 'Contraportada'
};
const AD_DENSITY_LABELS = {
    airy: 'Aireada',
    balanced: 'Equilibrada',
    dense: 'Densa / Datos',
    monumental: 'Monumental'
};

function openArtDirectionModal() {
    const modal = document.getElementById('art-direction-modal');
    if (!modal) return;
    if (typeof closeHeaderMenus === 'function') closeHeaderMenus();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    const modeSel = document.getElementById('ad-mode');
    if (modeSel && !adState.analysis) {
        if (typeof magazineActive === 'function' && magazineActive()) modeSel.value = 'magazine';
        else if (typeof socialActive === 'function' && socialActive()) modeSel.value = 'social';
        else if (typeof zineActive === 'function' && zineActive()) modeSel.value = 'zine';
        else if (typeof infographicActive === 'function' && infographicActive()) modeSel.value = 'infographic';
    }
    const rawEl = document.getElementById('ad-raw-text');
    if (rawEl && !rawEl.value.trim()) loadEditorContentIntoArtDirection({ silent: true });
    onAdAdapterChange(document.getElementById('ad-adapter')?.value || adState.adapter);
    if (!adState.analysis) runContentAnalysis({ silent: true });
    else renderArtDirectionState();
}

function closeArtDirectionModal() {
    const modal = document.getElementById('art-direction-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function onAdAdapterChange(val) {
    adState.adapter = ['offline', 'prompt_json', 'api'].includes(val) ? val : 'offline';
    const sel = document.getElementById('ad-adapter');
    if (sel) sel.value = adState.adapter;
    const pBox = document.getElementById('ad-adapter-prompt-box');
    const aBox = document.getElementById('ad-adapter-api-box');
    if (pBox) pBox.classList.toggle('hidden', adState.adapter !== 'prompt_json');
    if (aBox) aBox.classList.toggle('hidden', adState.adapter !== 'api');
    if (adState.adapter === 'api') {
        const keyEl = document.getElementById('ad-api-key');
        try { if (keyEl && !keyEl.value) keyEl.value = sessionStorage.getItem(AD_SESSION_API_KEY) || ''; } catch (e) { /* sin storage */ }
    }
}

function loadEditorContentIntoArtDirection(opts = {}) {
    const mods = (typeof state !== 'undefined' && state.modules) ? state.modules : {};
    const titleEl = document.getElementById('ad-title');
    const topicEl = document.getElementById('ad-topic');
    const rawEl = document.getElementById('ad-raw-text');
    const themeName = (typeof EDITORIAL_THEMES !== 'undefined' && EDITORIAL_THEMES[state.currentTheme])
        ? EDITORIAL_THEMES[state.currentTheme].name
        : state.currentTheme;
    if (topicEl) topicEl.value = themeName || '';
    if (titleEl && mods.headline && mods.headline.text) titleEl.value = mods.headline.text;
    const chunks = [];
    if (mods.deck && mods.deck.text) chunks.push(mods.deck.text);
    if (mods.body1 && mods.body1.text) chunks.push(mods.body1.text);
    if (mods.quote && mods.quote.text) {
        chunks.push(`${mods.quote.text}${mods.quote.author ? ' — ' + mods.quote.author : ''}`);
    }
    if (mods.kpiStrip && Array.isArray(mods.kpiStrip.items) && mods.kpiStrip.items.length) {
        chunks.push(mods.kpiStrip.items.map(it => `${it.label}: ${it.value}`).join('\n'));
    }
    if (mods.chartPrimary && Array.isArray(mods.chartPrimary.series) && mods.chartPrimary.series.length) {
        chunks.push(mods.chartPrimary.series.map(s => `${s.label}: ${s.value}`).join('\n'));
    }
    if (mods.dataTimeline && Array.isArray(mods.dataTimeline.steps) && mods.dataTimeline.steps.length) {
        chunks.push(mods.dataTimeline.steps.map(st => `${st.marker} — ${st.title}. ${st.detail}`).join('\n'));
    }
    if (rawEl) rawEl.value = chunks.filter(Boolean).join('\n\n');
    if (!opts.silent && typeof showToast === 'function') showToast('Contenido actual cargado en Dirección de Arte');
}

function readAdInputForm() {
    const mode = document.getElementById('ad-mode')?.value || 'magazine';
    const rawPages = parseInt(document.getElementById('ad-pages')?.value || '9', 10) || 9;
    const pageCount = mode === 'zine' ? 9 : Math.max(1, Math.min(16, rawPages));
    const paperFormat = document.getElementById('ad-format')?.value || (mode === 'social' ? 'ig_portrait' : (mode === 'zine' ? 'a7' : 'a4'));
    return {
        topic: document.getElementById('ad-topic')?.value || '',
        title: document.getElementById('ad-title')?.value || '',
        rawText: document.getElementById('ad-raw-text')?.value || '',
        objective: document.getElementById('ad-objective')?.value || '',
        audience: document.getElementById('ad-audience')?.value || '',
        mode,
        paperFormat,
        pageCount,
        theme: typeof state !== 'undefined' ? state.currentTheme : 'architecture',
        images: [state.modules && state.modules.heroImg, state.modules && state.modules.secondaryImg].filter(Boolean)
    };
}

function runContentAnalysis(opts = {}) {
    const input = readAdInputForm();
    adState.analysis = analyzeEditorialContent(input);
    adState.proposals = proposeArtDirections(adState.analysis, { variantSeed: adState.variantSeed });
    adState.selectedIndex = 0;
    rebuildPreviewSpec();
    renderArtDirectionState();
    if (!opts.silent && typeof showToast === 'function') {
        showToast(`Análisis listo: ${adState.analysis.opportunities.length} oportunidades gráficas detectadas`);
    }
}

function regenerateArtDirections() {
    if (!adState.analysis) runContentAnalysis({ silent: true });
    adState.variantSeed = (adState.variantSeed + 1) % 6;
    adState.proposals = proposeArtDirections(adState.analysis, { variantSeed: adState.variantSeed });
    adState.selectedIndex = 0;
    rebuildPreviewSpec();
    renderArtDirectionState();
    if (typeof showToast === 'function') showToast('Nuevas 3 direcciones artísticas generadas');
}

function selectArtDirectionProposal(idx) {
    if (!adState.proposals[idx]) return;
    adState.selectedIndex = idx;
    rebuildPreviewSpec();
    renderArtDirectionState();
}

function updateCustomArtDirection(field, value) {
    const cur = adState.proposals[adState.selectedIndex];
    if (!cur) return;
    adState.proposals[adState.selectedIndex] = customizeArtDirection(cur, { [field]: value });
    rebuildPreviewSpec();
    renderArtDirectionState();
}

function rebuildPreviewSpec() {
    const cur = adState.proposals[adState.selectedIndex];
    if (!adState.analysis || !cur) { adState.lastSpec = null; return null; }
    const input = readAdInputForm();
    const res = buildDesignSpecFromDirection(adState.analysis, cur, {
        mode: input.mode,
        pageCount: input.pageCount,
        paperFormat: input.paperFormat,
        ctx: typeof projectCtx === 'function' ? projectCtx() : {}
    });
    adState.lastSpec = res.ok ? res.spec : null;
    return res;
}

function renderMiniProposalPreview(p) {
    const bg = p.palette.paperBg || '#ffffff';
    const fg = (p.palette.paperTheme === 'black' || p.palette.paperTheme === 'navy') ? '#f4f4f5' : '#18181b';
    const acc = p.palette.accentColor || '#f59e0b';
    const isDark = p.palette.paperTheme === 'black' || p.palette.paperTheme === 'navy';
    const muted = isDark ? 'rgba(244,244,245,0.35)' : 'rgba(24,24,27,0.28)';
    const cols = p.grid.gridFamily === 'streetwear' ? '12px 1fr 1fr' : '1fr 1fr';
    const blockH = p.density === 'airy' ? '14px' : (p.density === 'dense' ? '26px' : '20px');
    const tilt = p.grid.gridFamily === 'constructivist' ? 'transform:rotate(-2deg);' : '';
    return `<div class="rounded-lg border border-zinc-700/80 overflow-hidden p-2 mb-2" style="background:${escapeHtml(bg)};color:${escapeHtml(fg)};min-height:74px;">` +
        `<div class="flex items-center justify-between text-[7px] font-mono uppercase pb-1 mb-1" style="border-bottom:1.5px solid ${escapeHtml(fg)};">` +
            `<span>${escapeHtml(p.grid.gridFamily)}</span>` +
            `<span style="color:${escapeHtml(acc)};font-weight:700;">${escapeHtml(p.typography.fontPair)}</span>` +
        `</div>` +
        `<div style="display:grid;grid-template-columns:${cols};gap:4px;${tilt}">` +
            `<div style="height:${blockH};background:${escapeHtml(acc)};border-radius:1px;"></div>` +
            `<div style="display:flex;flex-direction:column;gap:3px;justify-content:center;">` +
                `<div style="height:4px;width:90%;background:${escapeHtml(fg)};border-radius:1px;"></div>` +
                `<div style="height:3px;width:72%;background:${escapeHtml(muted)};border-radius:1px;"></div>` +
                `<div style="height:3px;width:54%;background:${escapeHtml(muted)};border-radius:1px;"></div>` +
            `</div>` +
            (p.grid.gridFamily === 'streetwear' ? `<div style="height:${blockH};background:${escapeHtml(muted)};border-radius:1px;"></div>` : '') +
        `</div>` +
    `</div>`;
}

function renderArtDirectionState() {
    const a = adState.analysis;
    const sumEl = document.getElementById('ad-analysis-summary');
    if (sumEl && a) {
        const oppChips = a.opportunities.map(o =>
            `<span class="px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-200" title="${escapeHtml(o.reason)}">${escapeHtml(o.label)} · ${Math.round(o.confidence * 100)}%</span>`
        ).join('');
        const statBadges = [
            `${a.wordCount} palabras`,
            `${a.metrics.length} KPIs`,
            `${a.comparisons.length} comparativas`,
            `${a.timeline.length} hitos`,
            `${a.quotes.length} citas`,
            `Dominio: ${a.domain}`,
            `Narrativa: ${a.narrative}`
        ].map(t => `<span class="text-[9.5px] font-mono text-zinc-400 bg-zinc-950/70 px-1.5 py-0.5 rounded border border-zinc-800">${escapeHtml(t)}</span>`).join('');
        sumEl.innerHTML =
            `<div class="flex flex-wrap gap-1 mb-1.5">${statBadges}</div>` +
            `<div class="flex flex-wrap gap-1.5">${oppChips}</div>`;
    }

    const gridEl = document.getElementById('ad-proposals-grid');
    if (gridEl) {
        gridEl.innerHTML = adState.proposals.map((p, idx) => {
            const active = idx === adState.selectedIndex;
            const ring = active ? 'border-amber-500 bg-amber-500/10' : 'border-zinc-800 bg-zinc-900/70 hover:border-zinc-600';
            return `<button type="button" data-ad-proposal="${idx}" onclick="selectArtDirectionProposal(${idx})" class="text-left rounded-xl border ${ring} p-2.5 transition-all flex flex-col gap-1">` +
                renderMiniProposalPreview(p) +
                `<div class="flex items-center justify-between gap-2">` +
                    `<span class="text-[11.5px] font-bold text-zinc-100 truncate">${escapeHtml(p.name)}</span>` +
                    `<span class="text-[9.5px] font-mono text-amber-400 shrink-0">${p.score}/100</span>` +
                `</div>` +
                `<p class="text-[10px] text-zinc-400 leading-snug line-clamp-2">${escapeHtml(p.description)}</p>` +
                `<div class="flex flex-wrap gap-1 pt-1 text-[9px] font-mono text-zinc-300">` +
                    `<span class="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800">${escapeHtml(p.grid.gridFamily)}</span>` +
                    `<span class="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800">${escapeHtml(p.typography.fontPair)}</span>` +
                    `<span class="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800">${escapeHtml(AD_DENSITY_LABELS[p.density] || p.density)}</span>` +
                    `<span class="px-1.5 py-0.5 rounded bg-zinc-950 border border-zinc-800">WCAG ${p.palette.wcagRatio}:1</span>` +
                `</div>` +
                `<div class="text-[9px] text-zinc-500 truncate mt-0.5">Fuentes sugeridas: ${escapeHtml((p.typography.trendFonts || []).join(', ') || p.typography.fontPair)}</div>` +
            `</button>`;
        }).join('');
    }

    // Sincronizar barra de personalización con la propuesta activa
    const cur = adState.proposals[adState.selectedIndex];
    if (cur) {
        const setVal = (id, v) => { const el = document.getElementById(id); if (el && v !== undefined) el.value = v; };
        setVal('ad-cust-grid', cur.grid.gridFamily);
        setVal('ad-cust-font', cur.typography.fontPair);
        setVal('ad-cust-paper', cur.palette.paperTheme);
        setVal('ad-cust-accent', cur.palette.accentColor);
        setVal('ad-cust-filter', cur.photoTreatment);
        setVal('ad-cust-density', cur.density);
        setVal('ad-cust-dropcap', cur.typography.dropCapStyle);
    }

    // Plan editorial de páginas
    const planEl = document.getElementById('ad-pages-plan');
    if (planEl && adState.lastSpec) {
        planEl.innerHTML = adState.lastSpec.pages.map(pg => {
            const mods = pg.elements.filter(e => e.type !== 'overprint').map(e => e.type).join(', ');
            return `<div class="rounded-lg bg-zinc-900/90 border border-zinc-800 px-2 py-1.5 text-[10px]">` +
                `<div class="flex items-center justify-between font-mono text-zinc-200"><span>Pág. ${pg.number}</span><span class="text-amber-400">${escapeHtml(AD_ROLE_LABELS[pg.role] || pg.role)}</span></div>` +
                `<div class="text-[9px] text-zinc-500 truncate mt-0.5">${escapeHtml(mods || 'Espacio libre')}</div>` +
            `</div>`;
        }).join('');
    }
}

function applySelectedArtDirectionToEditor() {
    if (!adState.analysis) runContentAnalysis({ silent: true });
    const built = rebuildPreviewSpec();
    if (!built || !built.ok || !built.compiled || !built.compiled.ok) {
        const msg = (built && built.errors && built.errors[0]) || 'No se pudo compilar la dirección artística';
        if (typeof showToast === 'function') showToast(msg);
        return false;
    }
    if (typeof saveNow === 'function') saveNow();
    mergeIntoState(built.compiled.payload);
    if (typeof applyAllFromState === 'function') applyAllFromState();
    if (typeof hydrateDocumentImages === 'function') hydrateDocumentImages();
    if (typeof applyBankImages === 'function') applyBankImages({ theme: state.currentTheme });
    if (typeof saveStateToLocalStorage === 'function') saveStateToLocalStorage();
    closeArtDirectionModal();
    if (typeof showToast === 'function') {
        showToast(`Dirección aplicada: ${built.spec.document.conceptName} (${built.spec.document.pageCount} pág.)`);
    }
    return true;
}

function runAutoArtDirection() {
    const rawEl = document.getElementById('ad-raw-text');
    if (rawEl && !rawEl.value.trim()) loadEditorContentIntoArtDirection({ silent: true });
    runContentAnalysis({ silent: true });
    const pick = selectAutoArtDirection(adState.proposals, adState.analysis);
    const idx = adState.proposals.findIndex(p => p.id === pick.proposal.id);
    adState.selectedIndex = idx >= 0 ? idx : 0;
    const ok = applySelectedArtDirectionToEditor();
    if (ok && typeof showToast === 'function') showToast(`Modo Automático: ${pick.proposal.name} (${pick.proposal.score}/100)`);
    return ok;
}

function copyArtDirectionPrompt() {
    if (!adState.analysis) runContentAnalysis({ silent: true });
    const input = readAdInputForm();
    const prompt = buildArtDirectionPrompt(adState.analysis, input);
    const out = document.getElementById('ad-prompt-output');
    if (out) out.value = prompt;
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(prompt).catch(() => {});
    }
    if (typeof showToast === 'function') showToast('Prompt JSON de Dirección de Arte copiado');
}

function importArtDirectionJsonReply() {
    const txt = document.getElementById('ad-json-input')?.value || '';
    if (!adState.analysis) runContentAnalysis({ silent: true });
    const parsed = parseExternalArtDirectionReply(txt, adState.analysis, typeof projectCtx === 'function' ? projectCtx() : {});
    if (!parsed.ok) {
        if (typeof showToast === 'function') showToast(parsed.errors[0] || 'JSON inválido');
        return false;
    }
    if (parsed.kind === 'spec') {
        adState.lastSpec = parsed.spec;
        const compiled = compileDesignSpecToProjectPatch(parsed.spec, typeof projectCtx === 'function' ? projectCtx() : {});
        if (!compiled.ok) {
            if (typeof showToast === 'function') showToast(compiled.errors[0] || 'DesignSpec no compatible');
            return false;
        }
        if (typeof saveNow === 'function') saveNow();
        mergeIntoState(compiled.payload);
        if (typeof applyAllFromState === 'function') applyAllFromState();
        if (typeof saveNow === 'function') saveNow();
        closeArtDirectionModal();
        if (typeof showToast === 'function') showToast('DesignSpec externo aplicado al editor');
        return true;
    }
    adState.proposals = parsed.proposals;
    adState.selectedIndex = 0;
    rebuildPreviewSpec();
    renderArtDirectionState();
    if (typeof showToast === 'function') showToast(`${parsed.proposals.length} propuestas externas importadas`);
    return true;
}

async function runApiArtDirection() {
    const endpoint = (document.getElementById('ad-api-endpoint')?.value || '').trim();
    const model = (document.getElementById('ad-api-model')?.value || 'gpt-4o-mini').trim();
    const key = (document.getElementById('ad-api-key')?.value || '').trim();
    try { if (key) sessionStorage.setItem(AD_SESSION_API_KEY, key); } catch (e) { /* sin storage */ }
    if (!endpoint || !/^https:\/\//i.test(endpoint)) {
        if (typeof showToast === 'function') showToast('Introduce una URL https:// válida o usa Local Offline');
        return false;
    }
    if (!adState.analysis) runContentAnalysis({ silent: true });
    try {
        if (typeof showToast === 'function') showToast('Consultando Director de Arte remoto…');
        const payload = buildApiRequestPayload(adState.analysis, { model, pageCount: readAdInputForm().pageCount, mode: readAdInputForm().mode });
        const headers = { 'Content-Type': 'application/json' };
        if (key) headers.Authorization = `Bearer ${key}`;
        const res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(payload) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        const content = (data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || JSON.stringify(data);
        const inp = document.getElementById('ad-json-input');
        if (inp) inp.value = content;
        return importArtDirectionJsonReply();
    } catch (err) {
        console.warn('API Dirección de Arte no disponible, degradando a Local Offline:', err);
        runContentAnalysis({ silent: true });
        if (typeof showToast === 'function') showToast('API no disponible; se usó el motor Local Offline');
        return false;
    }
}

function exportCurrentDesignSpecJson() {
    if (!adState.lastSpec) {
        if (typeof extractDesignSpecFromState === 'function') {
            adState.lastSpec = extractDesignSpecFromState(buildPayload(), { ctx: projectCtx() });
        } else {
            return;
        }
    }
    const blob = new Blob([JSON.stringify(adState.lastSpec, null, 2)], { type: 'application/json;charset=utf-8' });
    if (typeof downloadBlob === 'function') {
        downloadBlob(blob, `atelier-design-spec-${Date.now()}.json`);
    } else {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `atelier-design-spec-${Date.now()}.json`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    if (typeof showToast === 'function') showToast('DesignSpec .JSON exportado');
}
