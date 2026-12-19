// Generación de composiciones con las reglas de Müller-Brockmann (lógica pura en js/lib/layoutgen.js).
// «Aleatorio» y el cambio de diseño en pantalla completa, en la familia Müller-Brockmann, ya no eligen una plantilla al azar:
// generan muchas composiciones sobre la retícula, las puntúan y se quedan con la mejor. Los módulos bloqueados no se mueven.

/** Medidas de un campo (en pt) para evaluar las proporciones de las imágenes. */
function brockmannFieldGrid() {
    const g = brockmannGrid();
    return { colW: g.colW, fieldH: g.fieldH, gap: g.gap };
}

/** Evaluación de la composición actual de una hoja: { score, criteria }. */
function evaluateBrockmannPage(page) {
    return scoreLayout(pageData(page).currentSlots, state.cols, state.rows, brockmannFieldGrid());
}

/**
 * ¿Cabe el contenido de un módulo en una ranura? Estimación conservadora con el cuerpo más pequeño que admite el ajuste de texto:
 * sin ella, el generador colocaba el colofón o la cabecera en un solo campo y su texto salía cortado.
 * Devuelve canHold(clave, ranura) para una hoja.
 */
function brockmannCanHold(page) {
    const data = pageData(page);
    const g = brockmannGrid();
    const step = state.baselineStep;
    // [cuerpo mínimo (pt), ancho medio de un carácter en em, líneas reservadas para el título o la firma del módulo]
    // (en esta familia el cuerpo más pequeño posible es el de la serie cerrada: 11 el titular, 8 la bajada y la cita, 7 el texto y el colofón)
    const spec = { headline: [11, 0.65, 0], deck: [8, 0.5, 1], body1: [7, 0.5, 0], quote: [8, 0.5, 1], colophon: [7, 0.6, 1] };
    const textOf = (key) => {
        const m = data.modules[key];
        if (!m) return 0;
        return String(m.text || '').length;
    };
    return (key, slot) => {
        const w = slot.cs * g.colW + (slot.cs - 1) * g.gap;
        const h = slot.rs * g.fieldH + (slot.rs - 1) * g.gap;
        if (key === 'masthead') return w >= String((data.modules.masthead || {}).pub || '').length * 10.5 + 4; // el nombre de la publicación va en una línea
        if (!spec[key]) return true;
        const [size, em, reserved] = spec[key];
        const pitch = key === 'headline' ? Math.max(step * 2, Math.ceil(size / step) * step) : step;
        const lines = Math.floor(h / pitch) - reserved;
        // al cortar por palabras se pierden de media ~6 caracteres por línea
        const perLine = Math.max(1, Math.floor(w / (size * em)) - 6);
        return lines >= 1 && lines * perLine * 0.95 >= textOf(key);
    };
}

/**
 * Genera y aplica una composición nueva en cada hoja visible (sin dibujar). Devuelve [{ page, score, criteria }]
 * o null si no hay manera de respetar los módulos bloqueados.
 */
function applyGeneratedLayouts() {
    const results = [];
    const grid = brockmannFieldGrid();
    for (const page of activePages()) {
        const data = pageData(page);
        const fixed = {};
        Object.keys(data.modules).forEach(key => {
            if (data.modules[key].locked && data.currentSlots[key]) fixed[key] = data.currentSlots[key];
        });
        // La imagen principal es parte de la composición (sin ella la puntuación premiaba páginas casi vacías): se exige.
        const base = { cols: state.cols, rows: state.rows, grid, modules: Object.keys(data.modules), required: ['headline', 'body1', 'heroImg'], fixed, tries: 220 };
        // Solo ranuras donde cabe el contenido; si con un texto enorme no hay ninguna, se genera sin esa condición.
        const result = generateLayout(Object.assign({ canHold: brockmannCanHold(page) }, base)) || generateLayout(base);
        if (!result) return null;
        data.currentSlots = result.slots;
        results.push({ page, score: result.score, criteria: result.criteria });
    }
    return results;
}

/** Botón «Generar composición» (y atajo R en esta familia). */
function generateBrockmannLayout() {
    if (!isBrockmann() || zineActive()) return;
    const firstRects = captureModuleRects();
    const results = applyGeneratedLayouts();
    if (!results) { showToast('No hay manera de componer respetando los módulos bloqueados: desbloquea alguno'); return; }
    applyGridMetricsToDom();
    renderA4Page(firstRects);
    renderInspectorList();
    syncPresetBadge();
    saveStateToLocalStorage();
    showToast('Composición generada: ' + results.map(r => `${r.score}/100`).join(' + '));
}

function brockmannScoreHtml() {
    if (!isBrockmann() || zineActive()) return '';
    const pages = activePages();
    return pages.map(page => {
        const r = evaluateBrockmannPage(page);
        const bars = r.criteria.map(c => {
            const pct = Math.round(c.value * 100);
            const tone = pct >= 75 ? 'bg-emerald-500' : pct >= 45 ? 'bg-amber-500' : 'bg-red-500';
            return `<li title="${escapeHtml(c.hint)}" class="grid grid-cols-[1fr_72px_30px] items-center gap-2 text-[10.5px] text-zinc-300"><span>${escapeHtml(c.label)}</span><span class="h-1.5 rounded bg-zinc-800 overflow-hidden"><span class="block h-full ${tone}" style="width:${pct}%"></span></span><span class="font-mono text-right text-zinc-400">${pct}</span></li>`;
        }).join('');
        const title = pages.length > 1 ? (page === 'left' ? 'Hoja izquierda' : 'Hoja derecha') : 'Composición';
        return `<div class="space-y-1.5"><div class="flex items-baseline justify-between"><span class="text-[10.5px] uppercase tracking-wider text-zinc-400 font-mono">${title}</span><span class="text-base font-bold text-zinc-100" data-brockmann-score="${page}">${r.score}<span class="text-[10px] text-zinc-500 font-normal">/100</span></span></div><ul class="space-y-1">${bars}</ul></div>`;
    }).join('<div class="border-t border-zinc-800 my-2"></div>');
}

const CRITERION_ADVICE = {
    alineacion: 'Los módulos no comparten bordes: llévalos a las mismas columnas y filas de campo.',
    blanco: 'Ajusta el blanco: lo habitual es dejar entre un 15 y un 40 % de campos vacíos.',
    jerarquia: 'Falta un elemento dominante: agranda la imagen o el titular y sube el titular.',
    equilibrio: 'El peso está centrado o cargado a un lado: reparte las masas en diagonal.',
    proporciones: 'Las imágenes ocupan campos de proporciones raras: busca 1:1, 3:2, 4:3 o 2:1.',
    lectura: 'El orden de lectura no es el natural: cabecera y titular arriba, luego bajada y texto.',
    cohesion: 'El blanco está disperso: junta los campos vacíos en una o dos zonas.'
};

/** Consejos de composición en el informe de calidad (solo en Müller-Brockmann): los criterios más flojos y cómo mejorarlos. */
function brockmannAdviceHtml() {
    if (!isBrockmann() || zineActive()) return '';
    const pages = activePages();
    const blocks = pages.map(page => {
        const r = evaluateBrockmannPage(page);
        const weak = r.criteria.filter(c => c.value < 0.6).sort((a, b) => a.value - b.value).slice(0, 3);
        const title = pages.length > 1 ? (page === 'left' ? 'Hoja izquierda' : 'Hoja derecha') : 'Composición';
        const list = weak.length
            ? `<ul class="space-y-1">${weak.map(c => `<li class="flex gap-1.5 text-[10.5px] text-sky-300 leading-snug"><i class="fa-solid fa-compass-drafting mt-0.5 shrink-0"></i><span><b>${escapeHtml(c.label)} ${Math.round(c.value * 100)}.</b> ${escapeHtml(CRITERION_ADVICE[c.id] || c.hint)}</span></li>`).join('')}</ul>`
            : '<p class="text-[10.5px] text-emerald-400 flex items-center gap-1.5"><i class="fa-solid fa-check-double"></i> Composición equilibrada según las reglas.</p>';
        return `<div class="space-y-1"><div class="flex items-baseline justify-between text-[10.5px] text-zinc-400"><span class="uppercase tracking-wider font-mono">${title}</span><span class="font-mono text-zinc-200">${r.score}/100</span></div>${list}</div>`;
    }).join('');
    return `<div class="pt-2 border-t border-zinc-800 space-y-1.5"><div class="flex items-center justify-between gap-2"><span class="text-[10px] uppercase tracking-wider text-zinc-500 font-mono">Müller-Brockmann</span><button type="button" onclick="generateBrockmannLayout()" class="px-1.5 py-0.5 rounded border border-zinc-700 hover:border-amber-500 text-zinc-300 text-[10px]">Generar composición</button></div>${blocks}</div>`;
}

/**
 * Estilo tipográfico suizo: sans neogrotesca (Inter) para todo, bandera izquierda, sin silabeo, sin capitular y sin ajustes
 * de espaciado. Cambia los valores del documento; los ajustes propios de cada bloque se conservan.
 */
function applySwissStyle() {
    state.fontPair = 'swiss';
    state.bodyAlign = 'left';
    state.hyphens = false;
    state.dropCap = false;
    state.dropCapStyle = 'none';
    state.balance = true;
    state.tracking = 0;
    state.wordSpacing = 0;
    applyAllFromState();
    saveStateToLocalStorage();
    showToast('Estilo suizo: Inter, bandera izquierda, sin silabeo ni capitular');
}
