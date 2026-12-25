// Render del pliego. Todo texto del usuario pasa por escapeHtml y toda URL por attrUrl antes de llegar a innerHTML.
// Cada página ('right' / 'left') se renderiza con el mismo código a partir de pageData(page).

const po = (text, isHeading = false) => preventOrphans(text, isHeading, { balance: state.balance, hyphens: state.hyphens });
const pe = (text, isHeading = false) => escapeHtml(po(text, isHeading));
function currentEditorialMode() {
    if (typeof zineActive === 'function' && zineActive()) return 'zine';
    if (typeof socialActive === 'function' && socialActive()) return 'social';
    if (typeof infographicActive === 'function' && infographicActive()) return 'infographic';
    if (typeof magazineActive === 'function' && magazineActive()) return 'magazine';
    return 'editorial';
}

function activeDropCapResolution() {
    const args = {
        dropCap: state.dropCap,
        dropCapStyle: state.dropCapStyle || 'auto',
        fontPair: state.fontPair,
        gridFamily: state.gridFamily,
        paperFormat: state.paperFormat,
        mode: currentEditorialMode()
    };
    if (typeof resolveDropCapStyle === 'function') return resolveDropCapStyle(args);
    return { effective: state.dropCap ? '2line' : 'none', reason: '' };
}

const peRich = (mod, field, isHeading = false, opts = {}) => {
    const raw = (mod && typeof mod[field] === 'string') ? mod[field] : '';
    const runs = mod && mod.rich && Array.isArray(mod.rich[field]) ? mod.rich[field] : null;
    if (runs && runs.length && typeof renderRichTextHtml === 'function') {
        return renderRichTextHtml(raw, runs, {
            isHeading,
            balance: state.balance,
            hyphens: state.hyphens,
            dropCap: !!opts.dropCap,
            dropCapStyle: opts.dropCapStyle || null
        });
    }
    if (opts.dropCapStyle) {
        return opts.dropCapStyle === 'none' ? pe(raw, isHeading) : dropCapHtml(po(raw, isHeading), opts.dropCapStyle);
    }
    return opts.dropCap ? dropCapHtml(po(raw, isHeading)) : pe(raw, isHeading);
};

const FONT_STACKS = {
    highcontrast: { display: 'font-heavyblock', body: 'font-sans', deck: 'font-luxuryitalic italic' },
    brutalist_exp: { display: 'font-brutalist', body: 'font-grotesk', deck: 'font-grotesk font-medium' },
    hybrid_max: { display: 'font-grotesk', body: 'font-bodyserif', deck: 'font-luxuryitalic italic' },
    swiss: { display: 'font-sans', body: 'font-sans', deck: 'font-sans' },
    brutalist: { display: 'font-brutalist', body: 'font-grotesk', deck: 'font-grotesk' },
    avant: { display: 'font-display', body: 'font-bodyserif', deck: 'font-serif italic' },
    editorial: { display: 'font-editorial', body: 'font-sans', deck: 'font-luxuryitalic italic' }
};
const DEFAULT_FONT_STACK = { display: 'font-serif', body: 'font-bodyserif', deck: 'font-serif italic' };

const PAGE_LABELS = { right: 'Página derecha', left: 'Página izquierda' };

function imageFilterClass() {
    return state.imageFilter === 'bw' ? 'img-mode-bw' : (state.imageFilter === 'duotone' ? 'img-mode-duotone' : 'img-mode-normal');
}

// Nombre corto y numerado de cada bloque («Cuerpo 2»): se ve al pasar el ratón y el informe de calidad lo usa,
// así se sabe dónde mirar. El número es el de la página (pliego: izquierda 1, derecha 2; fanzine: página 1–8 o reverso).
const MODULE_SHORT_LABELS = {
    masthead: 'Cabecera', headline: 'Titular', deck: 'Bajada', heroImg: 'Foto principal',
    secondaryImg: 'Foto secundaria', body1: 'Cuerpo', quote: 'Cita', colophon: 'Colofón',
    kpiStrip: 'KPIs', chartPrimary: 'Gráfico 1', chartSecondary: 'Gráfico 2', dataTimeline: 'Cronología'
};

function pageTag(page) {
    if (zineActive()) {
        const index = isZinePageKey(page) ? zineIndexOfKey(page) : state.zine.cur;
        return index === ZINE_POSTER_INDEX ? 'reverso' : String(index + 1);
    }
    if (typeof magazineActive === 'function' && magazineActive()) {
        if (typeof isMagPageKey === 'function' && isMagPageKey(page)) return String(magIndexOfKey(page) + 1);
        const s = magCurrentSpread();
        const idx = page === 'left' ? s.left : s.right;
        return String((idx !== null ? idx : 0) + 1);
    }
    if (typeof socialActive === 'function' && socialActive()) {
        if (typeof isSocialPageKey === 'function' && isSocialPageKey(page)) return String(socialIndexOfKey(page) + 1);
        return String((state.social.cur || 0) + 1);
    }
    if (typeof infographicActive === 'function' && infographicActive()) {
        if (typeof infographicIsSpread === 'function' && infographicIsSpread()) return page === 'right' ? '2' : '1';
        if (typeof isInfographicPageKey === 'function' && isInfographicPageKey(page)) return String(infographicIndexOfKey(page) + 1);
        return String((state.infographic.cur || 0) + 1);
    }
    return state.viewMode === 'spread' && page === 'right' ? '2' : '1';
}

function moduleTag(key, page = 'right') {
    if (typeof socialActive === 'function' && socialActive() && typeof socialIsContinuous === 'function' && socialIsContinuous() && typeof socialBridgeForPhoto === 'function') {
        const b = socialBridgeForPhoto(page, key, { includeHidden: true });
        if (b) return `Foto puente ${b.fromSlide + 1}–${b.toSlide + 1}`;
    }
    return `${MODULE_SHORT_LABELS[key] || key} ${pageTag(page)}`;
}

// ---- Estilo propio de un bloque ---------------------------------------------------------------------------
// module.style = { tracking, wordSpacing, font, align, hyphens, balance }: sustituye a los ajustes del documento solo en ese bloque.

/** Contexto de render de un bloque: el del documento con sus ajustes propios de silabeo y equilibrado. */
function moduleRenderCtx(ctx, mod) {
    const st = mod && mod.style;
    if (!st) return ctx;
    const out = Object.assign({}, ctx);
    if (st.hyphens !== undefined) out.hyphensClass = st.hyphens ? 'ed-hyphens' : '';
    if (st.balance !== undefined) out.balanceClass = st.balance ? 'ed-balance' : '';
    return out;
}

/** Ejecuta un render con el silabeo y el equilibrado propios del bloque (los lee preventOrphans del estado). */
function withBlockState(mod, fn) {
    const st = mod && mod.style;
    if (!st || (st.hyphens === undefined && st.balance === undefined)) return fn();
    const saved = { hyphens: state.hyphens, balance: state.balance };
    if (st.hyphens !== undefined) state.hyphens = st.hyphens;
    if (st.balance !== undefined) state.balance = st.balance;
    try { return fn(); } finally { state.hyphens = saved.hyphens; state.balance = saved.balance; }
}

/** Marca la celda con los ajustes propios del bloque (el CSS los aplica solo a su texto) y con la selección. */
function applyBlockStyleToCell(cell, mod, page, key) {
    const st = (mod && mod.style) || {};
    const set = (attr, cssVar, value) => {
        if (value === undefined) { cell.removeAttribute(attr); cell.style.removeProperty(cssVar); return; }
        cell.setAttribute(attr, '1');
        cell.style.setProperty(cssVar, value);
    };
    set('data-tracking', '--mod-tracking', st.tracking === undefined ? undefined : st.tracking + 'em');
    set('data-wordspacing', '--mod-wordspacing', st.wordSpacing === undefined ? undefined : st.wordSpacing + 'em');
    set('data-size', '--mod-size', st.size === undefined ? undefined : st.size + 'px');
    set('data-lh', '--mod-lh', st.lineHeight === undefined ? undefined : String(st.lineHeight));
    set('data-weight', '--mod-weight', st.weight === undefined ? undefined : String(st.weight));
    set('data-transform', '--mod-transform', st.transform === undefined || st.transform === 'none' ? undefined : st.transform);
    set('data-radius', '--mod-radius', st.radius === undefined || st.radius === 0 ? undefined : st.radius + 'px');
    if (st.italic === true) cell.setAttribute('data-italic', '1');
    else if (st.italic === false) cell.setAttribute('data-italic', '0');
    else cell.removeAttribute('data-italic');
    if (st.underline) cell.setAttribute('data-underline', '1'); else cell.removeAttribute('data-underline');
    if (st.strike) cell.setAttribute('data-strike', '1'); else cell.removeAttribute('data-strike');
    if (st.border) cell.setAttribute('data-border', '1'); else cell.removeAttribute('data-border');
    const font = st.font ? BLOCK_FONT_CHOICES.find(f => f.id === st.font) : null;
    if (st.fontFamily && typeof cssFontStackFor === 'function') {
        const offline = typeof isFontOfflineMode === 'function' ? isFontOfflineMode() : false;
        const loaded = typeof isGoogleFontLoaded === 'function' ? isGoogleFontLoaded(st.fontFamily) : false;
        const stack = cssFontStackFor(st.fontFamily, { fallbackKey: st.fontFallback || null, offline, isLoaded: loaded });
        if (st.fontSource === 'google' && typeof ensureGoogleFontLoaded === 'function' && !offline && !loaded) {
            ensureGoogleFontLoaded(st.fontFamily);
        }
        set('data-font', '--mod-font', stack);
    } else {
        set('data-font', '--mod-font', font ? font.css : undefined);
    }
    set('data-bg', '--mod-bg', st.bg);
    set('data-fg', '--mod-fg', st.fg);
    set('data-pad', '--mod-pad', st.pad !== undefined ? st.pad + 'px' : undefined);
    if (st.align) cell.setAttribute('data-align', st.align); else cell.removeAttribute('data-align');
    const hasFieldStyles = !!(mod && mod.fieldStyles && Object.keys(mod.fieldStyles).some(f => mod.fieldStyles[f] && Object.keys(mod.fieldStyles[f]).length));
    const cropped = mod && mod.crop && (mod.crop.x !== 50 || mod.crop.y !== 50 || mod.crop.zoom !== 1);
    if (Object.keys(st).length || hasFieldStyles || cropped) cell.setAttribute('data-custom', '1'); else cell.removeAttribute('data-custom');
    applyFieldStylesToCell(cell, mod, page, key);
    const target = typeof selectedTarget === 'function' ? selectedTarget() : null;
    cell.classList.toggle('is-selected', !!(target && !target.isBridge && target.page === page && target.key === key));
}

const FIELD_STYLE_ATTRS = [
    'data-field-tracking', 'data-field-wordspacing', 'data-field-size', 'data-field-lh',
    'data-field-weight', 'data-field-transform', 'data-field-italic', 'data-field-underline',
    'data-field-strike', 'data-field-font', 'data-field-fg', 'data-field-bg',
    'data-field-pad', 'data-field-radius', 'data-field-border', 'data-field-align'
];
const FIELD_STYLE_VARS = [
    '--field-tracking', '--field-wordspacing', '--field-size', '--field-lh',
    '--field-weight', '--field-transform', '--field-font', '--field-fg',
    '--field-bg', '--field-pad', '--field-radius'
];

/** Aplica los ajustes propios por subcampo (`mod.fieldStyles[field]`) y marca el campo activo. */
function applyFieldStylesToCell(cell, mod, page, key) {
    const fieldStyles = (mod && mod.fieldStyles) || {};
    const target = typeof selectedTarget === 'function' ? selectedTarget() : null;
    const activeField = (target && !target.isBridge && target.page === page && target.key === key) ? target.field : null;

    cell.querySelectorAll('.ed-editable-field[data-field]').forEach(el => {
        FIELD_STYLE_ATTRS.forEach(a => el.removeAttribute(a));
        FIELD_STYLE_VARS.forEach(v => el.style.removeProperty(v));
        const field = el.getAttribute('data-field');
        el.classList.toggle('is-active-field', !!activeField && activeField === field);
        const fst = fieldStyles[field];
        if (!fst || !Object.keys(fst).length) return;
        const set = (attr, cssVar, value) => {
            if (value === undefined) return;
            el.setAttribute(attr, '1');
            el.style.setProperty(cssVar, value);
        };
        set('data-field-tracking', '--field-tracking', fst.tracking === undefined ? undefined : fst.tracking + 'em');
        set('data-field-wordspacing', '--field-wordspacing', fst.wordSpacing === undefined ? undefined : fst.wordSpacing + 'em');
        set('data-field-size', '--field-size', fst.size === undefined ? undefined : fst.size + 'px');
        set('data-field-lh', '--field-lh', fst.lineHeight === undefined ? undefined : String(fst.lineHeight));
        set('data-field-weight', '--field-weight', fst.weight === undefined ? undefined : String(fst.weight));
        set('data-field-transform', '--field-transform', fst.transform === undefined || fst.transform === 'none' ? undefined : fst.transform);
        set('data-field-radius', '--field-radius', fst.radius === undefined || fst.radius === 0 ? undefined : fst.radius + 'px');
        if (fst.italic === true) el.setAttribute('data-field-italic', '1');
        else if (fst.italic === false) el.setAttribute('data-field-italic', '0');
        if (fst.underline) el.setAttribute('data-field-underline', '1');
        if (fst.strike) el.setAttribute('data-field-strike', '1');
        if (fst.border) el.setAttribute('data-field-border', '1');
        const font = fst.font ? BLOCK_FONT_CHOICES.find(f => f.id === fst.font) : null;
        if (fst.fontFamily && typeof cssFontStackFor === 'function') {
            const offline = typeof isFontOfflineMode === 'function' ? isFontOfflineMode() : false;
            const loaded = typeof isGoogleFontLoaded === 'function' ? isGoogleFontLoaded(fst.fontFamily) : false;
            const stack = cssFontStackFor(fst.fontFamily, { fallbackKey: fst.fontFallback || null, offline, isLoaded: loaded });
            if (fst.fontSource === 'google' && typeof ensureGoogleFontLoaded === 'function' && !offline && !loaded) {
                ensureGoogleFontLoaded(fst.fontFamily);
            }
            set('data-field-font', '--field-font', stack);
        } else {
            set('data-field-font', '--field-font', font ? font.css : undefined);
        }
        set('data-field-bg', '--field-bg', fst.bg);
        set('data-field-fg', '--field-fg', fst.fg);
        set('data-field-pad', '--field-pad', fst.pad !== undefined ? fst.pad + 'px' : undefined);
        if (fst.align) el.setAttribute('data-field-align', fst.align);
    });
}

function renderLockButton(key, page) {
    const isLocked = pageData(page).modules[key].locked;
    const vis = (state.lockModeActive || isLocked) ? 'opacity-100' : 'opacity-0 group-hover:opacity-100';
    const tone = isLocked ? 'bg-amber-500 text-black font-bold' : 'bg-black/70 text-white hover:bg-amber-500 hover:text-black';
    return `<button onclick="event.stopPropagation(); toggleModuleLock('${key}', pageOfElement(this))" aria-label="${isLocked ? 'Desbloquear' : 'Bloquear'} módulo" class="lock-btn-overlay absolute z-30 ${vis} transition-opacity font-mono flex items-center ${tone}"><i class="fa-solid ${isLocked ? 'fa-lock' : 'fa-lock-open'}"></i></button>`;
}

// Un renderer por módulo: recibe el módulo y el contexto tipográfico común y devuelve el HTML interno de la celda.
// Los manejadores en línea resuelven la página con pageOfElement(this).
const MODULE_RENDERERS = {
    masthead: (mod, c) => `<div class="w-full h-full flex flex-col justify-between border-b-2 ${c.ruleColor} pb-1"><div class="flex items-baseline justify-between gap-2 ${c.metaFont} ed-meta uppercase ${c.mutedText}"><span data-field="issue" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('masthead','issue',this.innerText,this)" class="ed-editable-field inline-block">${peRich(mod, 'issue', true)}</span><span data-field="date" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('masthead','date',this.innerText,this)" class="ed-editable-field inline-block">${peRich(mod, 'date', true)}</span></div><div class="my-auto flex items-baseline justify-between gap-2"><h2 data-field="pub" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('masthead','pub',this.innerText,this)" class="ed-editable-field ${c.displayFont} font-black uppercase tracking-tighter leading-none ed-masthead-pub">${peRich(mod, 'pub', true)}</h2><span data-field="meta" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('masthead','meta',this.innerText,this)" class="ed-editable-field ${c.metaFont} ed-meta-sm uppercase ${c.mutedText} inline-block shrink-0">${peRich(mod, 'meta', true)}</span></div></div>`,

    headline: (mod, c) => {
        const hasRich = !!(mod.rich && Array.isArray(mod.rich.text) && mod.rich.text.length);
        const html = hasRich
            ? peRich(mod, 'text', true)
            : formatExperimentalHeadline(mod.text, state.fontPair, { balance: state.balance, hyphens: state.hyphens, edition: c.edition });
        return `<div class="w-full h-full flex flex-col ${state.snapToBaseline ? 'justify-start' : 'justify-center'} border-b ${c.subtleRuleColor} pb-1 overflow-hidden"><h1 data-field="text" data-fit-role="headline" contenteditable="true" onfocus="handleHeadlineFocus(this)" onblur="handleHeadlineBlur(this)" onkeydown="handleHeadlineKeyDown(event, this)" class="ed-editable-field ${c.displayFont} font-extrabold uppercase tracking-tight leading-[0.96] ed-no-break-words ${c.balanceClass}">${html}</h1></div>`;
    },

    deck: (mod, c) => `<div class="w-full h-full flex flex-col justify-start overflow-hidden py-0.5"><div data-field="kicker" data-fit-role="deck-kicker" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('deck','kicker',this.innerText,this)" class="ed-editable-field w-full ${c.metaFont} ed-meta font-bold uppercase text-amber-500 shrink-0 mb-0.5">${peRich(mod, 'kicker', true)}</div><p data-field="text" data-fit-role="deck-copy" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('deck','text',this.innerText,this)" class="ed-editable-field w-full ${c.deckFont} font-medium ${state.snapToBaseline ? 'mt-0.5' : 'my-auto'} ed-no-break-words ${c.balanceClass}">${peRich(mod, 'text', true)}</p></div>`,

    heroImg: (mod, c) => imageModule('heroImg', mod, c, 'pt-1'),
    secondaryImg: (mod, c) => imageModule('secondaryImg', mod, c, 'pt-0.5'),

    body1: (mod, c) => `<div class="w-full h-full overflow-hidden"><div data-field="text" data-fit-role="body-copy" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('body1','text',this.innerText,this)" class="ed-editable-field ${c.bodyFont} ed-text-flow ${c.alignClass} ${c.hyphensClass} w-full h-full">${peRich(mod, 'text', false, { dropCap: c.dropCap, dropCapStyle: c.dropCapStyle })}</div></div>`,

    quote: (mod, c) => `<div class="w-full h-full flex flex-col ${state.snapToBaseline ? 'justify-start pt-1' : 'justify-center'} border-l-2 ${c.ruleColor} pl-2.5 overflow-hidden"><blockquote data-field="text" data-fit-role="quote-copy" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('quote','text',this.innerText,this)" class="ed-editable-field w-full ${c.deckFont} font-semibold leading-tight ed-no-break-words ${c.balanceClass} mb-1">${peRich(mod, 'text', true)}</blockquote><div class="ed-quote-author-row ${c.metaFont} not-italic ed-meta uppercase ${c.mutedText} shrink-0">${String(mod.author || '').trim() ? '— ' : ''}<cite data-field="author" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('quote','author',this.innerText,this)" class="ed-editable-field inline-block not-italic">${peRich(mod, 'author', true)}</cite></div></div>`,

    colophon: (mod, c) => `<div class="w-full h-full flex flex-col justify-start border-t ${c.ruleColor} pt-1 overflow-hidden"><div data-field="title" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('colophon','title',this.innerText,this)" class="ed-editable-field w-full ${c.metaFont} ed-meta font-bold uppercase shrink-0 mb-0.5">${peRich(mod, 'title', true)}</div><p data-field="text" data-fit-role="colophon-copy" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('colophon','text',this.innerText,this)" class="ed-editable-field w-full ${c.metaFont} ed-meta ${c.mutedText} ${state.snapToBaseline ? 'mt-0.5' : 'my-auto'} leading-normal">${peRich(mod, 'text', true)}</p></div>`,

    kpiStrip: (mod, c) => {
        const ctx = typeof infographicRenderContext === 'function' ? infographicRenderContext() : { accent: state.accentColor || '#f59e0b', ink: paperColors().ink, paper: paperColors().paper, muted: '#52525b', style: 'editorial_swiss' };
        return renderKpiStripHtml(mod, Object.assign({}, ctx, { slot: c.slot || {} }));
    },

    chartPrimary: (mod, c) => renderInfographicChartModule(mod, c, 'chartPrimary'),
    chartSecondary: (mod, c) => renderInfographicChartModule(mod, c, 'chartSecondary'),

    dataTimeline: (mod, c) => {
        const ctx = typeof infographicRenderContext === 'function' ? infographicRenderContext() : { accent: state.accentColor || '#f59e0b', ink: paperColors().ink, muted: '#52525b', style: 'editorial_swiss' };
        return renderDataTimelineHtml(mod, Object.assign({}, ctx, { slot: c.slot || {} }));
    }
};

function renderInfographicChartModule(mod, c, modKey = 'chartPrimary') {
    const ctx = typeof infographicRenderContext === 'function'
        ? infographicRenderContext()
        : { accent: state.accentColor || '#f59e0b', ink: paperColors().ink, paper: paperColors().paper, muted: '#52525b', isLight: paperIsLight(), style: 'editorial_swiss', palette: [state.accentColor || '#f59e0b', paperColors().ink] };
    const borderCls = ctx.style === 'data_zine' ? `border-2 ${c.ruleColor} p-1.5` : `border-t-2 ${c.ruleColor} pt-1`;
    const autoSub = (!mod.subtitle && mod.unit && typeof isCompactUnit === 'function' && !isCompactUnit(mod.unit))
        ? `Unidad: ${mod.unit}`
        : (mod.subtitle || '');
    const sub = autoSub ? `<div data-field="subtitle" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('${modKey}','subtitle',this.innerText,this)" class="ed-editable-field w-full font-mono text-[6.3px] uppercase tracking-wider leading-tight break-words" style="color:${ctx.muted};">${mod.subtitle ? peRich(mod, 'subtitle', true) : escapeHtml(autoSub)}</div>` : '';
    const note = mod.note ? `<div data-field="note" data-fit-role="infog-note" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('${modKey}','note',this.innerText,this)" class="ed-editable-field w-full infographic-note font-mono text-[5.9px] leading-tight mt-0.5 shrink-0 break-words" style="color:${ctx.muted};">${peRich(mod, 'note', true)}</div>` : '';
    const svg = renderInfographicChartSvg(mod, ctx);
    return `<div class="infographic-card w-full h-full flex flex-col min-h-0 overflow-hidden ${borderCls}">` +
        `<div class="shrink-0 mb-0.5 min-w-0">` +
            `<div data-field="title" data-fit-role="infog-chart-title" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('${modKey}','title',this.innerText,this)" class="ed-editable-field w-full infographic-chart-title text-[8.2px] font-bold uppercase tracking-tight leading-tight break-words" style="color:${ctx.ink};">${mod.title ? peRich(mod, 'title', true) : 'Gráfico'}</div>` +
            sub +
        `</div>` +
        `<div class="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden">${svg}</div>` +
        note +
    `</div>`;
}

function imageModule(key, mod, c, captionPad) {
    const crop = mod.crop || { x: 50, y: 50, zoom: 1 };
    const fx = crop.x !== undefined ? crop.x : 50;
    const fy = crop.y !== undefined ? crop.y : 50;
    const zoom = crop.zoom !== undefined ? crop.zoom : 1;
    const hoverCls = zoom > 1 ? '' : 'transition-transform duration-500 group-hover/img:scale-105';
    const cropStyle = `object-position:${fx}% ${fy}%;${zoom > 1 ? `transform:scale(${zoom});transform-origin:${fx}% ${fy}%;` : ''}`;
    return `<div class="w-full h-full flex flex-col min-h-0"><div ondblclick="triggerImageUpload('${key}', pageOfElement(this))" class="img-frame relative flex-1 min-h-0 w-full overflow-hidden cursor-pointer group/img ${c.imgFilterClass}"><img src="${attrUrl(mod.url)}" crossorigin="anonymous" alt="" data-focal-x="${fx / 100}" data-focal-y="${fy / 100}" data-zoom="${zoom}" style="${cropStyle}" class="w-full h-full object-cover ${hoverCls}"><button type="button" onclick="event.stopPropagation(); triggerImageUpload('${key}', pageOfElement(this))" title="Cambiar foto (o doble clic)" class="img-upload-btn bg-black/75 hover:bg-amber-500 hover:text-black text-white font-mono flex items-center"><i class="fa-solid fa-camera"></i>Cambiar</button></div><div data-field="caption" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('${key}','caption',this.innerText,this)" class="ed-editable-field w-full ${c.metaFont} ed-meta ${c.mutedText} ${captionPad} shrink-0 break-words leading-tight">${peRich(mod, 'caption', true)}</div></div>`;
}

function buildRenderContext(page) {
    const stack = FONT_STACKS[state.fontPair] || DEFAULT_FONT_STACK;
    const isWhite = paperIsLight();
    const align = (typeof TEXT_ALIGNS !== 'undefined' && TEXT_ALIGNS.includes(state.bodyAlign)) ? state.bodyAlign : 'left';
    const dc = activeDropCapResolution();
    return {
        displayFont: stack.display,
        bodyFont: stack.body,
        deckFont: stack.deck,
        metaFont: 'font-mono',
        ruleColor: isWhite ? 'border-zinc-900' : 'border-zinc-100',
        subtleRuleColor: isWhite ? 'border-zinc-300' : 'border-zinc-800',
        mutedText: isWhite ? 'text-zinc-600' : 'text-zinc-400',
        hyphensClass: state.hyphens ? 'ed-hyphens' : '',
        balanceClass: state.balance ? 'ed-balance' : '',
        alignClass: 'ed-align-' + align,
        dropCap: dc.effective !== 'none',
        dropCapStyle: dc.effective,
        imgFilterClass: imageFilterClass(),
        edition: pageData(page).currentTemplateIndex + 1
    };
}

/** Colores de papel y de separador (brutalismo: módulos sobre fondo de tinta con canal de 2 px). */
function paperColors() {
    const tone = paperTone();
    return { paper: tone.bg, ink: tone.fg };
}

/** Render del carril vertical de cabecera en la familia Editorial Streetwear. */
function renderStreetwearRailMasthead(mod, c, railOnLeft) {
    const borderCls = railOnLeft ? 'border-r-2 pr-1.5' : 'border-l-2 pl-1.5';
    return `<div class="street-vertical-rail w-full h-full flex flex-col items-center justify-between py-1 ${borderCls} ${c.ruleColor} overflow-hidden">` +
        `<div data-field="issue" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('masthead','issue',this.innerText,this)" class="ed-editable-field w-full ${c.metaFont} ed-meta-sm uppercase ${c.mutedText} text-center leading-tight shrink-0">${peRich(mod, 'issue', true)}</div>` +
        `<div class="flex-1 min-h-0 w-full flex items-center justify-center overflow-hidden my-1">` +
            `<h2 data-field="pub" data-fit-role="vertical-pub" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('masthead','pub',this.innerText,this)" class="ed-editable-field ${c.displayFont} street-vertical-pub">${peRich(mod, 'pub', true)}</h2>` +
        `</div>` +
        `<div class="shrink-0 w-full flex flex-col items-stretch gap-0.5 text-center">` +
            `<div data-field="date" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('masthead','date',this.innerText,this)" class="ed-editable-field w-full ${c.metaFont} ed-meta-sm uppercase ${c.mutedText} leading-tight">${peRich(mod, 'date', true)}</div>` +
            `<div data-field="meta" contenteditable="true" onkeydown="handleEditableKeyDown(event, this)" onblur="updateModuleField('masthead','meta',this.innerText,this)" class="ed-editable-field w-full ${c.metaFont} ed-meta-sm font-bold uppercase leading-tight">${peRich(mod, 'meta', true)}</div>` +
        `</div>` +
    `</div>`;
}

const STREET_NUMS_ODD = ['04', '08', '12', '15', '19', '23'];
const STREET_NUMS_EVEN = ['27', '32', '34', '38', '40', '44'];
const COLLAGE_EDGES = ['a', 'b', 'c'];

function activeBridgeZonesForPage(page) {
    if (typeof socialActive !== 'function' || !socialActive() || typeof socialIsContinuous !== 'function' || !socialIsContinuous()) return [];
    if (page !== 'right' && !isSocialPageKey(page)) return [];
    const slideIdx = isSocialPageKey(page) ? socialIndexOfKey(page) : state.social.cur;
    return typeof socialCurrentBridgeZones === 'function'
        ? socialCurrentBridgeZones(slideIdx)
        : socialBridgeGridSlots(slideIdx, state.social.count, state.social.kind, true, state.social.bridgeOverrides);
}

/** Aplica a una celda de texto el escudo de legibilidad calculado por computeShieldStyle (no hace nada con «none»). */
function applyShieldToCell(cell, mod, kind, colors) {
    const shield = computeShieldStyle(kind, {
        paper: hexToRgbArray(colors.paper),
        ink: hexToRgbArray(colors.ink),
        opacity: mod.style && mod.style.backdropOpacity,
        blur: mod.style && mod.style.backdropBlur
    });
    if (!shield) return false;
    cell.classList.add('is-over-photo');
    cell.setAttribute('data-shield', shield.kind);
    const sv = (name, v) => { if (v) cell.style.setProperty(name, v); };
    sv('--shield-bg', shield.bg);
    sv('--shield-image', shield.image);
    sv('--shield-blur', shield.blur);
    sv('--shield-border', shield.border);
    sv('--shield-shadow', shield.textShadow);
    if (!(mod.style && mod.style.fg !== undefined)) { cell.setAttribute('data-fg', '1'); cell.style.setProperty('--mod-fg', shield.fg); }
    if (shield.pad && !(mod.style && mod.style.pad !== undefined)) cell.style.padding = '8px 10px';
    if (shield.pdfBg) cell.setAttribute('data-shield-pdf', shield.pdfBg);
    return true;
}

/** Quita el escudo que añadió la pasada geométrica (los de bloque o de rejilla no se tocan). */
function clearGeometricShield(cell) {
    cell.removeAttribute('data-shield-geo');
    cell.removeAttribute('data-shield');
    cell.removeAttribute('data-shield-pdf');
    cell.classList.remove('is-over-photo');
    ['--shield-bg', '--shield-image', '--shield-blur', '--shield-border', '--shield-shadow', '--mod-fg'].forEach(v => cell.style.removeProperty(v));
    cell.removeAttribute('data-fg');
    cell.style.padding = '';
}

/**
 * Segunda pasada con la geometría real: un texto que visualmente toca una foto (foto puente, foto libre detrás del texto
 * o un módulo de foto) recibe el escudo del documento aunque la rejilla no lo detecte (p. ej. fotos puente que sangran
 * más allá de sus celdas). Respeta los bloques con fondo propio, con escudo explícito y los de «Ninguno».
 */
function applyGeometricShields(page) {
    const sheet = pageEl(page, 'sheet');
    const grid = pageEl(page, 'grid');
    if (!sheet || !grid || typeof rectOverlapRatio !== 'function') return false;
    let changed = false;
    grid.querySelectorAll('.module-cell[data-shield-geo]').forEach(c => { clearGeometricShield(c); changed = true; });
    const kind = state.photoTextShield || 'frosted';
    if (kind === 'none') return changed;
    const photoEls = [
        ...sheet.querySelectorAll('#social-continuity-layer img, .module-cell[data-mod-key="heroImg"] img, .module-cell[data-mod-key="secondaryImg"] img'),
        ...sheet.querySelectorAll('.overprint-image img')
    ].filter(img => !img.closest('#overprint-layer-right, #overprint-layer-left') || img.closest('[id^="overprint-back-"]'));
    if (!photoEls.length) return changed;
    const rects = photoEls.map(i => i.getBoundingClientRect()).filter(r => r.width > 4 && r.height > 4);
    const colors = paperColors();
    const data = pageData(page);
    grid.querySelectorAll('.module-cell').forEach(cell => {
        const key = cell.getAttribute('data-mod-key');
        const mod = data.modules[key];
        if (!mod || cell.hasAttribute('data-shield') || cell.hasAttribute('data-opaque-surface') || key === 'heroImg' || key === 'secondaryImg') return;
        if (mod.style && mod.style.backdrop && mod.style.backdrop !== 'auto') return;
        if (cell.hasAttribute('data-bg')) return;
        const r = cell.getBoundingClientRect();
        if (rects.some(pr => rectOverlapRatio(r, pr) > 0.02) && applyShieldToCell(cell, mod, kind, colors)) {
            cell.setAttribute('data-shield-geo', '1');
            changed = true;
        }
    });
    return changed;
}

function renderPage(page, firstRects = null) {
    const grid = pageEl(page, 'grid');
    if (!grid) return;
    grid.innerHTML = '';

    const family = state.gridFamily || 'modular';
    grid.setAttribute('data-grid-family', family);
    const tf = state.trendFonts || null;
    const isOff = typeof isFontOfflineMode === 'function' ? isFontOfflineMode() : false;
    const setTrendRole = (attr, cssVar, spec) => {
        if (!spec || !spec.name || typeof cssFontStackFor !== 'function') {
            grid.removeAttribute(attr);
            grid.style.removeProperty(cssVar);
            return;
        }
        const loaded = typeof isGoogleFontLoaded === 'function' ? isGoogleFontLoaded(spec.name) : false;
        if (spec.source === 'google' && typeof ensureGoogleFontLoaded === 'function' && !isOff && !loaded) {
            ensureGoogleFontLoaded(spec.name);
        }
        grid.setAttribute(attr, '1');
        grid.style.setProperty(cssVar, cssFontStackFor(spec.name, { fallbackKey: spec.fallbackKey || null, offline: isOff, isLoaded: loaded }));
    };
    setTrendRole('data-trend-display', '--trend-font-display', tf && tf.display);
    setTrendRole('data-trend-body', '--trend-font-body', tf && tf.body);
    setTrendRole('data-trend-deck', '--trend-font-deck', tf && tf.deck);
    if (typeof infographicActive === 'function' && infographicActive()) {
        grid.setAttribute('data-infographic-style', state.infographic.style || 'editorial_swiss');
    } else {
        grid.removeAttribute('data-infographic-style');
    }

    const data = pageData(page);
    const ctx = buildRenderContext(page);
    const tpl = pageTemplate(page);
    const brutalist = family === 'brutalist';
    const collage = family === 'collage';
    const streetwear = family === 'streetwear';
    const riot = family === 'riot';
    const colors = paperColors();
    const useEvenNums = parseInt(pageTag(page), 10) % 2 === 0;
    const streetNums = useEvenNums ? STREET_NUMS_EVEN : STREET_NUMS_ODD;
    let streetIdx = 0;

    const overPhotoKeys = new Set(findTextImageOverlaps(data.currentSlots, activeBridgeZonesForPage(page)));
    const isPhotoKey = (k) => k === 'heroImg' || k === 'secondaryImg';
    const orderedKeys = Object.keys(data.currentSlots).sort((a, b) => (isPhotoKey(a) === isPhotoKey(b) ? 0 : (isPhotoKey(a) ? -1 : 1)));

    orderedKeys.forEach((key, modIdx) => {
        const slot = data.currentSlots[key];
        const mod = data.modules[key];
        const renderer = MODULE_RENDERERS[key];
        if (!slot || !mod || !renderer) return;

        const cell = document.createElement('div');
        cell.className = 'module-cell group';
        cell.setAttribute('data-mod-key', key);
        cell.setAttribute('data-rect-key', `${page}:${key}`);
        cell.style.gridColumn = `${slot.c} / span ${slot.cs}`;
        cell.style.gridRow = `${slot.r} / span ${slot.rs}`;
        // Estirado a mano hasta el borde de la hoja: el módulo invade el margen por los lados que tocan la retícula.
        const oh = typeof normalizeOverhang === 'function' ? normalizeOverhang(slot, mod.overhang, state.cols, state.rows) : null;
        if (oh) {
            if (oh.t) cell.style.marginTop = -oh.t + 'px';
            if (oh.b) cell.style.marginBottom = -oh.b + 'px';
            if (oh.l) cell.style.marginLeft = -oh.l + 'px';
            if (oh.r) cell.style.marginRight = -oh.r + 'px';
            cell.setAttribute('data-overhang', '1');
        }
        if (brutalist) {
            if (!mod.style || !mod.style.bg) cell.style.background = colors.paper;
            if (!mod.style || mod.style.pad === undefined) cell.style.padding = '6px';
        }
        const mctx = Object.assign({}, moduleRenderCtx(ctx, mod), { slot });
        let contentHtml = withBlockState(mod, () => {
            if (streetwear && key === 'masthead' && tpl && tpl.railCol && slot.rs >= 4 && state.cols === 4) {
                const rail = data.mirrorHorizontal ? (5 - tpl.railCol) : tpl.railCol;
                return renderStreetwearRailMasthead(mod, mctx, rail === 1);
            }
            return renderer(mod, mctx);
        });

        let extraOverlay = '';
        if (collage) {
            cell.classList.add('collage-cell');
            const edge = COLLAGE_EDGES[modIdx % COLLAGE_EDGES.length];
            const isAccent = tpl && Array.isArray(tpl.accentScraps) && tpl.accentScraps.includes(key);
            const isInk = tpl && Array.isArray(tpl.inkScraps) && tpl.inkScraps.includes(key);
            const toneCls = isAccent ? 'is-accent-scrap' : (isInk ? 'is-ink-scrap' : 'is-paper-scrap');
            contentHtml = `<div class="collage-scrap collage-edge-${edge} ${toneCls}">${contentHtml}</div>`;
            if (tpl && Array.isArray(tpl.taped) && tpl.taped.includes(key)) {
                const tapeRot = modIdx % 2 === 0 ? -4 : 4.5;
                extraOverlay += `<span class="collage-tape" style="rotate:${tapeRot}deg" aria-hidden="true"></span>`;
            }
        } else if (streetwear && key !== 'masthead' && tpl && Array.isArray(tpl.indexModules) && tpl.indexModules.includes(key)) {
            const num = streetNums[streetIdx % streetNums.length];
            const accentCls = streetIdx % 2 === 1 ? 'is-accent' : '';
            streetIdx++;
            contentHtml = `<div class="street-cell-wrap w-full h-full flex flex-col min-h-0">` +
                `<div class="street-num-bar shrink-0 flex items-baseline gap-1.5"><span class="street-num ${cFontForStreet(mctx)} ${accentCls}">${num}</span><span class="street-rule flex-1"></span></div>` +
                `<div class="flex-1 min-h-0 w-full">${contentHtml}</div>` +
                `</div>`;
        } else if (riot && tpl) {
            const hasCustomPad = !!(mod.style && mod.style.pad !== undefined);
            if (Array.isArray(tpl.accentCells) && tpl.accentCells.includes(key)) {
                cell.classList.add('riot-accent');
                if (!hasCustomPad) cell.style.padding = '7px';
            } else if (Array.isArray(tpl.inkCells) && tpl.inkCells.includes(key)) {
                cell.classList.add('riot-ink');
                if (!hasCustomPad) cell.style.padding = '7px';
            }
            if (Array.isArray(tpl.framedCells) && tpl.framedCells.includes(key)) {
                cell.classList.add('riot-framed');
                if (!hasCustomPad && !cell.style.padding) cell.style.padding = '5px';
            }
            if (Array.isArray(tpl.crossCells) && tpl.crossCells.includes(key)) {
                extraOverlay += `<span class="riot-cross" aria-hidden="true">+</span>`;
            }
        }

        cell.innerHTML = renderLockButton(key, page) + editHandlesHtml(key, page) + extraOverlay + contentHtml;
        applyBlockStyleToCell(cell, mod, page, key);
        const hasOpaqueSurface = !!(mod.style && mod.style.bg)
            || brutalist
            || collage
            || (riot && tpl && ((Array.isArray(tpl.accentCells) && tpl.accentCells.includes(key)) || (Array.isArray(tpl.inkCells) && tpl.inkCells.includes(key))));
        // Escudo de legibilidad: el del bloque (backdrop) o, si es «auto», el del documento solo cuando cae sobre una foto.
        if (hasOpaqueSurface) cell.setAttribute('data-opaque-surface', '1');
        const blockShield = mod.style && mod.style.backdrop && mod.style.backdrop !== 'auto' ? mod.style.backdrop : null;
        const shieldKind = blockShield || (overPhotoKeys.has(key) ? (state.photoTextShield || 'frosted') : 'none');
        if (!hasOpaqueSurface && !isPhotoKey(key)) applyShieldToCell(cell, mod, shieldKind, colors);
        cell.style.setProperty('--handle-z', String(40 + 30 - Math.min(30, slot.cs * slot.rs)));
        const tilt = getModuleTilt(key, page);
        if (tilt) cell.style.rotate = `${tilt}deg`;

        grid.appendChild(cell);
    });
    renderPageGuides(page);
    if (typeof renderOverprintLayer === 'function') renderOverprintLayer(page);
    if (typeof applyRisoToSheet === 'function') applyRisoToSheet(page);
    if (page === 'right' && typeof renderSocialContinuity === 'function') renderSocialContinuity();
    applyGeometricShields(page);
    if (page === 'right' && typeof renderSocialSafeOverlay === 'function') renderSocialSafeOverlay();
    if (page === 'right' && typeof renderInfographicSafeOverlay === 'function') renderInfographicSafeOverlay();
    if (page === 'right' && typeof scheduleSocialStripRefresh === 'function') scheduleSocialStripRefresh();
}

function cFontForStreet(ctx) {
    return (ctx && ctx.displayFont) ? ctx.displayFont : 'font-heavyblock';
}

/** Renderiza todas las páginas visibles (una o dos según el modo) y reajusta el texto. */
function renderA4Page(firstRects = null) {
    activePages().forEach(page => renderPage(page));
    // Las páginas ocultas no conservan DOM antiguo (ni compiten en selectores ni se miden).
    PAGES.filter(p => !activePages().includes(p)).forEach(p => { const g = pageEl(p, 'grid'); if (g) g.innerHTML = ''; });
    fitAllTextModules();
    if (typeof syncDropCapUI === 'function') syncDropCapUI();
    updateQualityInspector();
    if (firstRects) playFlipTransition(firstRects);
}

// ---- Edición en línea ---------------------------------------------------------------------------
function extractInlineStyleFromEl(el, inherited) {
    const st = Object.assign({}, inherited || {});
    if (!el || el.nodeType !== 1) return st;
    const tag = el.tagName;
    if (el.hasAttribute('data-rt-b') || tag === 'B' || tag === 'STRONG') st.b = true;
    if (el.hasAttribute('data-rt-i') || tag === 'I' || tag === 'EM') st.i = true;
    if (el.hasAttribute('data-rt-u') || tag === 'U') st.u = true;
    if (el.hasAttribute('data-rt-s') || tag === 'S' || tag === 'DEL' || tag === 'STRIKE') st.strike = true;
    const fgVar = el.style && el.style.getPropertyValue('--rt-fg');
    if (fgVar) st.fg = fgVar.trim();
    const bgVar = el.style && el.style.getPropertyValue('--rt-bg');
    if (bgVar) st.bg = bgVar.trim();
    else if (tag === 'MARK' && !st.bg) st.bg = '#fde047';
    return st;
}

/** Extrae texto plano limpio + tramos `runs` de formato inline desde un elemento contenteditable. */
function extractPlainAndRunsFromElement(root) {
    const chars = [];
    const pushChar = (ch, st) => {
        if (ch === '\u00ad') return;
        if (ch === '\u00a0') ch = ' ';
        chars.push({ ch, st: st && Object.keys(st).length ? st : null });
    };
    const walk = (node, inherited, isRoot) => {
        if (node.nodeType === 3) {
            const raw = node.nodeValue || '';
            for (let i = 0; i < raw.length; i++) {
                const ch = raw[i];
                if (ch === '\r') {
                    if (raw[i + 1] === '\n') i++;
                    pushChar('\n', null);
                } else {
                    pushChar(ch, inherited);
                }
            }
            return;
        }
        if (node.nodeType !== 1) return;
        if (node.tagName === 'BR') {
            pushChar('\n', null);
            return;
        }
        const isBlock = !isRoot && /^(DIV|P|LI)$/.test(node.tagName);
        if (isBlock && chars.length && chars[chars.length - 1].ch !== '\n') pushChar('\n', null);
        const st = isRoot ? {} : extractInlineStyleFromEl(node, inherited);
        for (const child of Array.from(node.childNodes)) walk(child, st, false);
        if (isBlock && chars.length && chars[chars.length - 1].ch !== '\n') pushChar('\n', null);
    };
    walk(root, {}, true);

    // Normalizar espacios horizontales por línea conservando correspondencia exacta de estilo por carácter
    const lines = [];
    let cur = [];
    chars.forEach(c => {
        if (c.ch === '\n') { lines.push(cur); cur = []; }
        else cur.push(c);
    });
    lines.push(cur);

    const normLines = lines.map(line => {
        const tmp = [];
        for (const c of line) {
            const isWs = c.ch === ' ' || c.ch === '\t';
            if (isWs) {
                if (tmp.length && tmp[tmp.length - 1].ch !== ' ') tmp.push({ ch: ' ', st: c.st });
            } else {
                tmp.push(c);
            }
        }
        while (tmp.length && tmp[0].ch === ' ') tmp.shift();
        while (tmp.length && tmp[tmp.length - 1].ch === ' ') tmp.pop();
        return tmp;
    });

    // Colapsar >= 3 saltos de línea y recortar líneas vacías al inicio/final
    while (normLines.length && normLines[0].length === 0) normLines.shift();
    while (normLines.length && normLines[normLines.length - 1].length === 0) normLines.pop();
    const finalChars = [];
    let emptyStreak = 0;
    normLines.forEach((line, idx) => {
        if (line.length === 0) {
            emptyStreak++;
            if (emptyStreak > 1) return;
        } else {
            emptyStreak = 0;
        }
        if (idx > 0) finalChars.push({ ch: '\n', st: null });
        line.forEach(c => finalChars.push(c));
    });

    const text = finalChars.map(c => c.ch).join('').slice(0, 20000);
    const rawRuns = [];
    let curRun = null;
    for (let i = 0; i < text.length; i++) {
        const st = finalChars[i].st;
        if (!st) {
            if (curRun) { rawRuns.push(curRun); curRun = null; }
            continue;
        }
        if (curRun && JSON.stringify(curRun.st) === JSON.stringify(st)) {
            curRun.end = i + 1;
        } else {
            if (curRun) rawRuns.push(curRun);
            curRun = { start: i, end: i + 1, st };
        }
    }
    if (curRun) rawRuns.push(curRun);
    const runs = typeof normalizeRichRuns === 'function'
        ? normalizeRichRuns(rawRuns.map(r => Object.assign({ start: r.start, end: r.end }, r.st)), text.length)
        : [];
    return { text, runs };
}

function handleEditableKeyDown(event, el) {
    if ((event.ctrlKey || event.metaKey) && !event.altKey) {
        const k = String(event.key || '').toLowerCase();
        if ((k === 'b' || k === 'i' || k === 'u') && typeof captureInlineSelectionForElement === 'function' && typeof applyInlineSelectionFormat === 'function') {
            const info = captureInlineSelectionForElement(el);
            if (info && info.end > info.start) {
                event.preventDefault();
                applyInlineSelectionFormat({ [k]: 'toggle' }, info);
                return;
            }
        }
    }
    if (event.key === 'Escape') {
        event.preventDefault();
        el.blur();
        return;
    }
    if (event.key === 'Enter') {
        event.preventDefault();
        let inserted = false;
        try {
            if (typeof document.execCommand === 'function') {
                inserted = document.execCommand('insertLineBreak');
            }
        } catch (_) {
            inserted = false;
        }
        if (!inserted) {
            const sel = window.getSelection && window.getSelection();
            if (sel && sel.rangeCount) {
                const range = sel.getRangeAt(0);
                range.deleteContents();
                const br = document.createElement('br');
                range.insertNode(br);
                const probe = range.cloneRange();
                probe.setStartAfter(br);
                probe.setEnd(el, el.childNodes.length);
                const tail = probe.toString();
                if (!tail && !br.nextSibling) {
                    const sentinel = document.createElement('br');
                    br.parentNode.insertBefore(sentinel, null);
                }
                const after = document.createRange();
                after.setStartAfter(br);
                after.collapse(true);
                sel.removeAllRanges();
                sel.addRange(after);
            }
        }
    }
}

function handleHeadlineFocus(el) {
    const mod = pageData(pageOfElement(el)).modules.headline;
    const isHybrid = ['highcontrast', 'brutalist_exp', 'hybrid_max'].includes(state.fontPair);
    const hasRich = !!(mod && mod.rich && Array.isArray(mod.rich.text) && mod.rich.text.length);
    if (isHybrid && mod && !hasRich) el.innerText = mod.text;
}

function handleHeadlineKeyDown(event, el) {
    handleEditableKeyDown(event, el);
}

function handleHeadlineBlur(el) {
    const extracted = extractPlainAndRunsFromElement(el);
    if (extracted.text) updateModuleField('headline', 'text', extracted.text, el);
    renderA4Page();
}

/** Guarda el texto limpio (sin guiones blandos ni espacios duros, conservando saltos de línea y formato inline). */
function updateModuleField(modKey, field, value, source) {
    const mod = pageData(source ? pageOfElement(source) : 'right').modules[modKey];
    if (!mod) return;
    const oldText = typeof mod[field] === 'string' ? mod[field] : '';
    const isEditableDom = !!(source && source.nodeType === 1 && source.isContentEditable && source.matches && source.matches('.ed-editable-field'));
    if (isEditableDom) {
        const extracted = extractPlainAndRunsFromElement(source);
        mod[field] = extracted.text;
        if (extracted.runs.length) {
            mod.rich = mod.rich || {};
            mod.rich[field] = extracted.runs;
        } else if (mod.rich && mod.rich[field]) {
            delete mod.rich[field];
            if (!Object.keys(mod.rich).length) delete mod.rich;
        }
    } else {
        const nextText = normalizeEditableText(value).slice(0, 20000);
        if (mod.rich && Array.isArray(mod.rich[field]) && mod.rich[field].length && typeof rebaseRichRuns === 'function') {
            const rebased = rebaseRichRuns(oldText, nextText, mod.rich[field]);
            if (rebased.length) mod.rich[field] = rebased;
            else {
                delete mod.rich[field];
                if (!Object.keys(mod.rich).length) delete mod.rich;
            }
        }
        mod[field] = nextText;
    }
    mod.customEdited = true;
    saveStateToLocalStorage();
    updateQualityInspector();
    fitAllTextModules();
    if (typeof renderBlockTextEditor === 'function' && typeof selectedTarget === 'function') {
        renderBlockTextEditor(selectedTarget());
    }
}

/** Edita un campo textual de una tarjeta KPI o paso de cronología directamente en la hoja. */
function updateInfographicItemField(modKey, idx, prop, value, source) {
    const mod = pageData(source ? pageOfElement(source) : 'right').modules[modKey];
    if (!mod) return;
    const limits = { value: 24, label: 60, delta: 24, marker: 12, title: 80, detail: 200 };
    const maxLen = limits[prop] || 120;
    const clean = normalizeEditableText(value).slice(0, maxLen);
    if (modKey === 'kpiStrip' && Array.isArray(mod.items) && mod.items[idx]) {
        mod.items[idx][prop] = clean;
    } else if (modKey === 'dataTimeline' && Array.isArray(mod.steps) && mod.steps[idx]) {
        mod.steps[idx][prop] = clean;
    } else {
        return;
    }
    mod.customEdited = true;
    saveStateToLocalStorage();
    updateQualityInspector();
    fitAllTextModules();
}

function toggleModuleLock(modKey, page = 'right') {
    const mod = pageData(page).modules[modKey];
    if (mod) {
        mod.locked = !mod.locked;
        saveStateToLocalStorage();
        renderA4Page();
        renderInspectorList();
    }
}

function inspectModule(key, page = 'right') {
    if (typeof selectModule === 'function') selectModule(page, key);
    if (pageData(page).currentSlots[key] && typeof locateModule === 'function') locateModule(key, page);
}

function renderInspectorList() {
    const container = document.getElementById('modules-inspector-list');
    if (!container) return;
    container.innerHTML = '';
    const pages = activePages();
    const sel = typeof selectedTarget === 'function' ? selectedTarget() : null;
    pages.forEach(page => {
        if (pages.length > 1) {
            const title = document.createElement('div');
            title.className = 'text-[10px] font-mono uppercase tracking-wider text-zinc-500 pt-1';
            title.textContent = PAGE_LABELS[page];
            container.appendChild(title);
        }
        const data = pageData(page);
        const modules = data.modules;
        const infogOn = typeof infographicActive === 'function' && infographicActive();
        const infogKeys = typeof INFOGRAPHIC_MODULE_KEYS !== 'undefined' ? INFOGRAPHIC_MODULE_KEYS : ['kpiStrip', 'chartPrimary', 'chartSecondary', 'dataTimeline'];
        const socialContOn = typeof socialActive === 'function' && socialActive() && typeof socialIsContinuous === 'function' && socialIsContinuous() && typeof socialBridgesOnSlide === 'function';
        const slideBridges = (socialContOn && page === 'right') ? socialBridgesOnSlide(state.social.cur, { includeHidden: true }) : [];
        const hiddenHeroIsBridge = slideBridges.some(b => b.photoSlide === state.social.cur && b.photoSlot === 'heroImg');
        slideBridges.forEach(b => {
            const bPage = `soc-${b.photoSlide}`;
            const bData = pageData(bPage);
            const bMod = bData && bData.modules ? bData.modules[b.photoSlot] : null;
            if (!bMod) return;
            const isSel = !!(sel && sel.isBridge && sel.bridge && sel.bridge.id === b.id);
            const edited = !!(bMod.crop && (bMod.crop.x !== 50 || bMod.crop.y !== 50 || bMod.crop.zoom !== 1)) || !!(state.social.bridgeOverrides && state.social.bridgeOverrides[b.id]);
            const card = document.createElement('div');
            card.className = `inspector-card p-2 rounded-xl bg-zinc-900 border ${isSel ? 'border-cyan-400' : 'border-cyan-500/35'} flex items-center justify-between gap-1.5 hover:border-cyan-400 transition-colors ${b.hidden ? 'is-hidden-mod' : ''}`;
            card.setAttribute('data-bridge-card', b.id);
            card.innerHTML =
                `<button type="button" onclick="focusBridgeCropControls('${escapeHtml(b.id)}', '${bPage}', '${b.photoSlot}')" class="min-w-0 flex-1 flex items-center gap-2 text-left text-cyan-200 hover:text-cyan-100" title="Seleccionar, encuadrar y ajustar foto puente entre placas ${b.fromSlide + 1} y ${b.toSlide + 1}">` +
                `<i class="fa-solid fa-images text-cyan-400 text-[10px] shrink-0"></i>` +
                `<span class="font-semibold text-xs truncate">Foto puente ${b.fromSlide + 1}–${b.toSlide + 1}</span>` +
                (edited ? '<span class="text-amber-400 text-[10px] shrink-0" title="Con ajustes propios">✎</span>' : '') +
                (b.hidden ? '<span class="text-[9px] font-mono text-zinc-500 shrink-0">(oculta)</span>' : '') +
                `</button>` +
                `<div class="flex items-center gap-1 shrink-0">` +
                `<button type="button" onclick="triggerImageUpload('${b.photoSlot}', '${bPage}')" aria-label="Cambiar foto puente ${b.fromSlide + 1}–${b.toSlide + 1}" class="p-1.5 rounded bg-zinc-800 text-zinc-300 hover:bg-amber-500 hover:text-black transition-colors" title="Cambiar imagen puente"><i class="fa-solid fa-camera text-[10px]"></i></button>` +
                `<button type="button" onclick="socialToggleBridgeHidden('${escapeHtml(b.id)}')" aria-label="${b.hidden ? 'Mostrar' : 'Ocultar'} foto puente" class="p-1.5 rounded transition-colors ${b.hidden ? 'bg-zinc-950 text-zinc-500 hover:text-cyan-300 border border-zinc-700' : 'bg-zinc-800 text-zinc-300 hover:text-white'}" title="${b.hidden ? 'Mostrar foto puente' : 'Ocultar foto puente'}"><i class="fa-solid ${b.hidden ? 'fa-eye-slash' : 'fa-eye'} text-[10px]"></i></button>` +
                `<button type="button" onclick="toggleModuleLock('${b.photoSlot}', '${bPage}')" aria-label="Bloquear o desbloquear foto puente" class="p-1.5 rounded transition-colors ${bMod.locked ? 'bg-amber-500 text-black font-bold' : 'bg-zinc-800 text-zinc-400 hover:text-white'}" title="${bMod.locked ? 'Foto puente bloqueada' : 'Foto puente libre'}"><i class="fa-solid ${bMod.locked ? 'fa-lock' : 'fa-lock-open'} text-[10px]"></i></button>` +
                `</div>`;
            container.appendChild(card);
        });
        Object.keys(modules).forEach(key => {
            if (!infogOn && infogKeys.includes(key) && !data.currentSlots[key]) return;
            if (key === 'heroImg' && hiddenHeroIsBridge && !data.currentSlots.heroImg) return;
            const mod = modules[key];
            const visible = !!data.currentSlots[key];
            const isSel = !!(sel && sel.page === page && sel.key === key);
            const edited = !!(mod.style && Object.keys(mod.style).length) || !!(mod.crop && (mod.crop.x !== 50 || mod.crop.y !== 50 || mod.crop.zoom !== 1));
            const card = document.createElement('div');
            card.className = `inspector-card p-2 rounded-xl bg-zinc-900 border ${isSel ? 'border-amber-500' : 'border-bordercol'} flex items-center justify-between gap-1.5 hover:border-zinc-700 transition-colors ${visible ? '' : 'is-hidden-mod'}`;
            card.innerHTML =
                `<button type="button" onclick="inspectModule('${key}', '${page}')" class="min-w-0 flex-1 flex items-center gap-2 text-left text-zinc-200 hover:text-amber-300" title="${visible ? 'Seleccionar y localizar en la hoja' : 'Módulo oculto'}">` +
                `<i class="fa-solid fa-grip-vertical text-zinc-600 text-[10px] shrink-0"></i>` +
                `<span class="font-semibold text-xs truncate">${escapeHtml(mod.label)}</span>` +
                (edited ? '<span class="text-amber-400 text-[10px] shrink-0" title="Con ajustes propios">✎</span>' : '') +
                (!visible ? '<span class="text-[9px] font-mono text-zinc-500 shrink-0">(oculto)</span>' : '') +
                `</button>` +
                `<div class="flex items-center gap-1 shrink-0">` +
                `<button type="button" onclick="toggleModuleVisibility('${key}', '${page}')" aria-label="${visible ? 'Ocultar' : 'Mostrar'} ${escapeHtml(mod.label)}" class="p-1.5 rounded transition-colors ${visible ? 'bg-zinc-800 text-zinc-300 hover:text-white' : 'bg-zinc-950 text-zinc-500 hover:text-amber-400 border border-zinc-700'}" title="${visible ? 'Ocultar de la hoja' : 'Mostrar en la hoja'}"><i class="fa-solid ${visible ? 'fa-eye' : 'fa-eye-slash'} text-[10px]"></i></button>` +
                `<button type="button" onclick="toggleModuleLock('${key}', '${page}')" aria-label="Bloquear o desbloquear ${escapeHtml(mod.label)}" class="p-1.5 rounded transition-colors ${mod.locked ? 'bg-amber-500 text-black font-bold' : 'bg-zinc-800 text-zinc-400 hover:text-white'}" title="${mod.locked ? 'Módulo bloqueado' : 'Módulo libre'}"><i class="fa-solid ${mod.locked ? 'fa-lock' : 'fa-lock-open'} text-[10px]"></i></button>` +
                `</div>`;
            container.appendChild(card);
        });
    });
}

// ---- Animación FLIP de módulos ---------------------------------------------------------------------
function allModuleCells() {
    return PAGES.flatMap(page => {
        const grid = pageEl(page, 'grid');
        return grid ? Array.from(grid.querySelectorAll('.module-cell[data-rect-key]')) : [];
    });
}

function captureModuleRects() {
    const rects = {};
    allModuleCells().forEach(el => { rects[el.getAttribute('data-rect-key')] = el.getBoundingClientRect(); });
    return rects;
}

function playFlipTransition(firstRects) {
    if (!firstRects) return;
    allModuleCells().forEach(el => {
        const first = firstRects[el.getAttribute('data-rect-key')];
        if (!first) return;
        const last = el.getBoundingClientRect();

        // Las medidas del navegador están escaladas por la vista; la transformación vive en unidades de diseño.
        const dx = (first.left - last.left) / view.scale;
        const dy = (first.top - last.top) / view.scale;
        const dw = first.width / Math.max(1, last.width);
        const dh = first.height / Math.max(1, last.height);

        if (Math.abs(dx) > 1 || Math.abs(dy) > 1 || Math.abs(dw - 1) > 0.02 || Math.abs(dh - 1) > 0.02) {
            el.style.transition = 'none';
            el.style.transformOrigin = 'top left';
            el.style.transform = `translate3d(${dx}px, ${dy}px, 0) scale(${dw}, ${dh})`;
            el.style.zIndex = '25';

            requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                    el.style.transition = 'transform 0.58s cubic-bezier(0.22, 1, 0.36, 1)';
                    el.style.transform = 'translate3d(0, 0, 0) scale(1, 1)';
                    setTimeout(() => {
                        el.style.transition = '';
                        el.style.transform = '';
                        el.style.zIndex = '';
                    }, 600);
                });
            });
        }
    });
}

// ---- Guías de retícula -------------------------------------------------------------------------------
function renderGuidesOverlay() {
    PAGES.forEach(renderPageGuides);
}

function renderPageGuides(page) {
    const guides = pageEl(page, 'guides');
    if (!guides) return;
    guides.innerHTML = '';

    const familyId = state.gridFamily || 'modular';
    const inset = getContentInsets(page);
    const padding = `${inset.top}px ${inset.right}px ${inset.bottom}px ${inset.left}px`;
    const useGrid = () => {
        guides.style.display = 'grid';
        guides.style.padding = padding;
        guides.style.gap = `${getGridGap()}px`;
        guides.style.gridTemplateColumns = getColumnTemplate(page);
        guides.style.gridTemplateRows = `repeat(${state.rows}, minmax(0, 1fr))`;
    };
    const useSvg = (svg) => {
        guides.style.display = 'block';
        guides.style.padding = '0';
        guides.style.gap = '0';
        guides.innerHTML = svg;
    };
    const f = (n) => n.toFixed(1);

    if (familyId === 'vandegraaf') {
        // Canon de Villard de Honnecourt / Van de Graaf: hoja en 9×9 y caja de texto de 6/9 × 6/9 (dimensiones reales).
        const { w, h } = getSheetDesignSize();
        const bx = inset.left, by = inset.top;
        const bw = w - inset.left - inset.right, bh = h - inset.top - inset.bottom;
        let ninths = '';
        for (let i = 1; i < 9; i++) {
            ninths += `<line x1="${f(w * i / 9)}" y1="0" x2="${f(w * i / 9)}" y2="${h}" stroke="rgba(6,182,212,0.28)" stroke-width="0.7" stroke-dasharray="2 3" />`;
            ninths += `<line x1="0" y1="${f(h * i / 9)}" x2="${w}" y2="${f(h * i / 9)}" stroke="rgba(6,182,212,0.28)" stroke-width="0.7" stroke-dasharray="2 3" />`;
        }
        useSvg(`<svg viewBox="0 0 ${w} ${h}" class="w-full h-full">` +
            `<line x1="0" y1="0" x2="${w}" y2="${h}" class="guide-diagonal-line" />` +
            `<line x1="0" y1="${h}" x2="${w}" y2="0" class="guide-diagonal-line" />` +
            ninths +
            `<rect x="${f(bx)}" y="${f(by)}" width="${f(bw)}" height="${f(bh)}" class="guide-canon-rect" />` +
            `<line x1="${f(bx)}" y1="${f(by)}" x2="${f(bx + bw)}" y2="${f(by + bh)}" stroke="rgba(245,158,11,0.5)" stroke-width="1" stroke-dasharray="4 3" />` +
            `<line x1="${f(bx)}" y1="${f(by + bh)}" x2="${f(bx + bw)}" y2="${f(by)}" stroke="rgba(245,158,11,0.5)" stroke-width="1" stroke-dasharray="4 3" />` +
            `<text x="${f(bx)}" y="${f(by - 5)}" fill="rgba(245,158,11,0.9)" font-size="6.5" font-family="monospace">CANON DE VILLARD (9×9) • CAJA 6/9 × 6/9</text>` +
            `</svg>`);
    } else if (familyId === 'asymmetric_column') {
        useGrid();
        const tpl = pageTemplate(page);
        let marginal = tpl.marginalCol || 4;
        if (pageData(page).mirrorHorizontal) marginal = 5 - marginal;
        for (let r = 1; r <= state.rows; r++) {
            for (let c = 1; c <= state.cols; c++) {
                const cell = document.createElement('div');
                const isMarginal = state.cols === 4 && c === marginal;
                if (isMarginal) {
                    cell.className = 'guide-marginal-col w-full h-full flex items-start justify-end p-1';
                    if (r === 1) cell.innerHTML = '<span class="text-[7.5px] font-mono text-amber-400/80 uppercase">Marginalia</span>';
                } else {
                    cell.className = 'guide-cell-cyan w-full h-full flex items-start p-1';
                    if (r === 1) cell.innerHTML = `<span class="text-[7.5px] font-mono text-cyan-400/60">Col ${c}</span>`;
                }
                guides.appendChild(cell);
            }
        }
    } else if (familyId === 'constructivist') {
        // Ejes de El Lissitzky en ángulo real: el lienzo SVG usa las dimensiones de la hoja (sin estirar).
        const { w, h } = getSheetDesignSize();
        const axis = getGridAxis(page) ?? -10;
        const rad = axis * Math.PI / 180;
        const dir = [Math.cos(rad), Math.sin(rad)];
        const norm = [-dir[1], dir[0]];
        const reach = Math.hypot(w, h);
        const axisLine = (cx, cy, stroke, width, dash) =>
            `<line x1="${f(cx - dir[0] * reach)}" y1="${f(cy - dir[1] * reach)}" x2="${f(cx + dir[0] * reach)}" y2="${f(cy + dir[1] * reach)}" stroke="${stroke}" stroke-width="${width}" stroke-dasharray="${dash}" />`;
        const offsets = [-0.30, -0.15, 0, 0.15, 0.30].map(k => [w / 2 + norm[0] * k * h, h / 2 + norm[1] * k * h]);
        const lines = offsets.map(([cx, cy], i) => axisLine(cx, cy, i === 2 ? 'rgba(239,68,68,0.75)' : 'rgba(239,68,68,0.38)', i === 2 ? 1.6 : 1, i === 2 ? '7 4' : '4 5')).join('');
        const perp = `<line x1="${f(w / 2 - norm[0] * reach)}" y1="${f(h / 2 - norm[1] * reach)}" x2="${f(w / 2 + norm[0] * reach)}" y2="${f(h / 2 + norm[1] * reach)}" stroke="rgba(6,182,212,0.45)" stroke-width="1" stroke-dasharray="3 4" />`;
        useSvg(`<svg viewBox="0 0 ${w} ${h}" class="w-full h-full">` + lines + perp +
            `<circle cx="${w / 2}" cy="${h / 2}" r="${f(w * 0.32)}" fill="none" stroke="rgba(245,158,11,0.55)" stroke-width="1" stroke-dasharray="3 3" />` +
            `<circle cx="${w / 2}" cy="${h / 2}" r="3" fill="rgba(239,68,68,0.9)" />` +
            `<text x="${inset.left + 2}" y="${h - inset.bottom + 4}" fill="rgba(239,68,68,0.9)" font-size="7" font-family="monospace">EJE ${axis}° • EL LISSITZKY</text>` +
            `</svg>`);
    } else if (familyId === 'brutalist') {
        // Sangre modular total: sin márgenes y canal fijo de 2 px.
        useGrid();
        for (let r = 1; r <= state.rows; r++) {
            for (let c = 1; c <= state.cols; c++) {
                const cell = document.createElement('div');
                cell.className = 'border-2 border-amber-500/40 bg-amber-500/5 w-full h-full p-1 flex items-start justify-between font-mono text-[7px] text-amber-500/80';
                cell.innerHTML = `<span>[${c},${r}]</span><span>+</span>`;
                guides.appendChild(cell);
            }
        }
    } else if (familyId === 'collage') {
        // Collage / Zine: zonas de recorte y marcas de montaje manual
        useGrid();
        const total = state.cols * state.rows;
        for (let i = 0; i < total; i++) {
            const cell = document.createElement('div');
            cell.className = 'border border-dashed border-rose-500/45 bg-rose-500/5 w-full h-full p-1 flex items-start justify-end font-mono text-[6.5px] text-rose-400/75';
            cell.innerHTML = i % 3 === 0 ? '✂' : '';
            guides.appendChild(cell);
        }
    } else if (familyId === 'streetwear') {
        // Editorial Streetwear: carril vertical destacado + módulos numerados
        useGrid();
        const tpl = pageTemplate(page);
        let rail = tpl && tpl.railCol ? tpl.railCol : 0;
        if (rail && pageData(page).mirrorHorizontal) rail = 5 - rail;
        for (let r = 1; r <= state.rows; r++) {
            for (let c = 1; c <= state.cols; c++) {
                const cell = document.createElement('div');
                const isRail = state.cols === 4 && c === rail;
                if (isRail) {
                    cell.className = 'guide-marginal-col w-full h-full flex items-start justify-center p-1';
                    if (r === 1) cell.innerHTML = '<span class="text-[7px] font-mono text-amber-400/80 uppercase">Carril</span>';
                } else {
                    cell.className = 'guide-cell-cyan w-full h-full flex items-start p-1';
                    if (r === 1) cell.innerHTML = `<span class="text-[7px] font-mono text-cyan-400/60">0${c}</span>`;
                }
                guides.appendChild(cell);
            }
        }
    } else if (familyId === 'riot') {
        // Swiss-Punk / Cartel Riot: retícula de registro de cartel + cruces de tensión
        const { w, h } = getSheetDesignSize();
        const bx = inset.left, by = inset.top;
        const bw = Math.max(10, w - inset.left - inset.right), bh = Math.max(10, h - inset.top - inset.bottom);
        useSvg(`<svg viewBox="0 0 ${w} ${h}" class="w-full h-full">` +
            `<rect x="${f(bx)}" y="${f(by)}" width="${f(bw)}" height="${f(bh)}" stroke="rgba(225,29,72,0.75)" stroke-width="1.6" fill="none" />` +
            `<line x1="${f(bx)}" y1="${f(by)}" x2="${f(bx + bw)}" y2="${f(by + bh)}" stroke="rgba(225,29,72,0.4)" stroke-width="0.9" stroke-dasharray="5 3" />` +
            `<line x1="${f(bx + bw)}" y1="${f(by)}" x2="${f(bx)}" y2="${f(by + bh)}" stroke="rgba(6,182,212,0.4)" stroke-width="0.9" stroke-dasharray="3 4" />` +
            `<line x1="${f(w / 2)}" y1="0" x2="${f(w / 2)}" y2="${h}" stroke="rgba(225,29,72,0.35)" stroke-width="0.8" />` +
            `<line x1="0" y1="${f(h / 2)}" x2="${w}" y2="${f(h / 2)}" stroke="rgba(225,29,72,0.35)" stroke-width="0.8" />` +
            `<text x="${f(bx + 3)}" y="${f(by + 10)}" fill="rgba(225,29,72,0.9)" font-size="7" font-family="monospace">SWISS-PUNK • CARTEL RIOT (+)</text>` +
            `</svg>`);
    } else {
        // Modular Suiza estándar
        useGrid();
        const total = state.cols * state.rows;
        for (let i = 0; i < total; i++) {
            const cell = document.createElement('div');
            cell.className = 'guide-cell-cyan w-full h-full';
            guides.appendChild(cell);
        }
    }
    paintMarginZone(guides, inset);
}

/**
 * Banda rayada entre el borde de la hoja y la retícula: es la zona a la que un módulo puede sobresalir (arrastrando su borde
 * más allá de la retícula). Solo se dibuja con las guías visibles, que es cuando se está maquetando.
 */
function paintMarginZone(guides, inset) {
    const { w, h } = getSheetDesignSize();
    const L = Math.max(0, inset.left), T = Math.max(0, inset.top), R = Math.max(0, inset.right), B = Math.max(0, inset.bottom);
    if (!(L || T || R || B) || w <= L + R || h <= T + B) return;
    const zone = document.createElement('div');
    zone.className = 'guide-margin-zone';
    zone.setAttribute('aria-hidden', 'true');
    zone.style.clipPath = `polygon(evenodd, 0 0, ${w}px 0, ${w}px ${h}px, 0 ${h}px, 0 0, ${L}px ${T}px, ${L}px ${h - B}px, ${w - R}px ${h - B}px, ${w - R}px ${T}px, ${L}px ${T}px)`;
    guides.appendChild(zone);
}
