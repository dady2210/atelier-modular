// Publication Integrity (Fase 7). Puro: sin DOM; se prueba con Node.
//
// Garantiza que una publicación (la generada por el Art Director o cualquier proyecto) pueda:
//   · GUARDARSE y REABRIRSE sin pérdida   · huella estructural del documento, página a página, y comparación
//   · IDA Y VUELTA JSON                   · proyecto → .json → sanitizeProject → proyecto, con diferencias localizadas
//   · EXPORTARSE                          · plan de salidas reales (JSON, PNG, PDF, ZIP de placas) con recuentos y avisos
//   · MANTENER LA ESTRUCTURA MULTIPÁGINA  · páginas, pliegos, placas y metadatos de dirección de arte coherentes
// No exporta nada por sí mismo: describe y verifica lo que el editor exporta con sus motores existentes.
(function (root, factory) {
    const isNode = typeof module === 'object' && module.exports;
    const api = factory(
        isNode ? require('./quality-reviewer.js') : root,
        isNode ? require('./magazine.js') : root,
        isNode ? require('./social.js') : root
    );
    if (isNode) module.exports = api;
    else Object.assign(root, api);
})(typeof self !== 'undefined' ? self : globalThis, function (qr, magLib, socialLib) {
    const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

    // ---- Huella estructural ---------------------------------------------------------------------------------------
    /** JSON canónico: claves ordenadas, números redondeados y datos binarios (data:) reducidos a su longitud. */
    function canonical(v) {
        if (v === undefined) return 'u';
        if (v === null) return 'n';
        if (typeof v === 'number') return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : 'n';
        if (typeof v === 'string') return JSON.stringify(v.startsWith('data:') ? 'data:' + v.length : v);
        if (typeof v === 'boolean') return v ? 't' : 'f';
        if (Array.isArray(v)) return '[' + v.map(canonical).join(',') + ']';
        if (isObj(v)) return '{' + Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => JSON.stringify(k) + ':' + canonical(v[k])).join(',') + '}';
        return 'x';
    }

    /** Hash FNV-1a de 32 bits en hexadecimal. */
    function hash(str) {
        let h = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
        return h.toString(16).padStart(8, '0');
    }

    const SYSTEM_KEYS = ['cols', 'rows', 'gap', 'margin', 'baselineStep', 'paperTheme', 'customPaperBg', 'accentColor', 'imageFilter', 'fontPair', 'trendFonts', 'tracking', 'leading', 'bodyAlign', 'paperFormat', 'gridFamily', 'currentTheme', 'photoTextShield', 'viewMode', 'currentTemplateIndex', 'mirrorHorizontal'];

    function pageSignature(record) {
        const r = isObj(record) ? record : {};
        const slots = isObj(r.currentSlots) ? r.currentSlots : {};
        const mods = isObj(r.modules) ? r.modules : {};
        const ovs = Array.isArray(r.overprints) ? r.overprints : [];
        // `id` y `label` son metadatos fijos del módulo: la importación los restaura desde el catálogo, no son contenido.
        const content = {};
        Object.keys(mods).forEach(k => { if (isObj(mods[k])) { const { id, label, ...rest } = mods[k]; content[k] = rest; } else content[k] = mods[k]; });
        const images = Object.keys(mods).filter(k => isObj(mods[k]) && (mods[k].imgSrc || mods[k].src || mods[k].image || mods[k].imageId)).length;
        return {
            slots: hash(canonical(slots)),
            modules: hash(canonical(content)),
            overprints: hash(canonical(ovs)),
            counts: { slots: Object.keys(slots).length, modules: Object.keys(mods).length, overprints: ovs.length, images }
        };
    }

    /** Huella de un documento: sistema, estructura multipágina, páginas y metadatos de dirección de arte. */
    function fingerprintDocument(doc) {
        const d = isObj(doc) ? doc : {};
        const mode = d.magazine ? 'magazine' : d.social ? 'social' : d.zine ? 'zine' : d.infographic ? 'infographic' : 'editorial';
        const recs = qr.resolvePageRecords(d);
        const pages = recs.map(({ number, record }) => Object.assign({ number }, pageSignature(record)));
        const extras = {};
        // La página izquierda solo forma parte de la publicación cuando se ve a doble página; si no, es un resto sin uso.
        if (isObj(d.left) && d.viewMode === 'spread') extras.left = pageSignature(d.left);
        const sys = {};
        SYSTEM_KEYS.forEach(k => { if (d[k] !== undefined) sys[k] = d[k]; });
        const ad = isObj(d.artDirection) ? d.artDirection : null;
        const structure = {
            mode,
            pageCount: pages.length,
            magazine: isObj(d.magazine) ? { count: d.magazine.count, spread: d.magazine.spread } : null,
            social: isObj(d.social) ? { kind: d.social.kind, count: d.social.count, continuous: !!d.social.continuous, bridges: hash(canonical(d.social.bridgeOverrides || {})) } : null,
            artDirection: ad ? { specId: ad.specId || '', conceptId: ad.conceptId || '', pageCount: ad.pageCount, pageRoles: hash(canonical(ad.pageRoles || [])), referenceIds: hash(canonical(ad.referenceIds || [])) } : null
        };
        const full = hash(canonical({ sys, structure, pages, extras, magPages: isObj(d.magazine) && Array.isArray(d.magazine.pages) ? d.magazine.pages.map(p => (p ? pageSignature(p) : null)) : null, socialSlides: isObj(d.social) && Array.isArray(d.social.slides) ? d.social.slides.map(p => (p ? pageSignature(p) : null)) : null }));
        return { id: full, mode, structure, system: hash(canonical(sys)), systemValues: sys, pages, extras, magPages: isObj(d.magazine) && Array.isArray(d.magazine.pages) ? d.magazine.pages.map(p => (p ? pageSignature(p) : null)) : null, socialSlides: isObj(d.social) && Array.isArray(d.social.slides) ? d.social.slides.map(p => (p ? pageSignature(p) : null)) : null };
    }

    /** Diferencias localizadas entre dos huellas. Vacío = idénticas. */
    function compareFingerprints(a, b) {
        const diffs = [];
        const add = (where, what) => diffs.push({ where, what });
        if (a.id === b.id) return diffs;
        if (a.mode !== b.mode) add('documento', `modo ${a.mode} → ${b.mode}`);
        if (a.structure.pageCount !== b.structure.pageCount) add('estructura', `páginas ${a.structure.pageCount} → ${b.structure.pageCount}`);
        if (a.system !== b.system) {
            const keys = Array.from(new Set([...Object.keys(a.systemValues), ...Object.keys(b.systemValues)])).filter(k => canonical(a.systemValues[k]) !== canonical(b.systemValues[k]));
            add('sistema de diseño', keys.length ? keys.join(', ') : 'cambia');
        }
        if (canonical(a.structure.social) !== canonical(b.structure.social)) add('redes sociales', 'ajustes de carrusel o puentes distintos');
        if (canonical(a.structure.magazine) !== canonical(b.structure.magazine)) add('revista', 'extensión o pliego distintos');
        if (canonical(a.structure.artDirection) !== canonical(b.structure.artDirection)) add('dirección de arte', 'metadatos (concepto, roles o referencias) distintos');
        const cmp = (label, pa, pb) => {
            const n = Math.max(pa.length, pb.length);
            for (let i = 0; i < n; i++) {
                const x = pa[i], y = pb[i];
                if (!x || !y) { if (x || y) add(`${label} ${i + 1}`, x ? 'desaparece' : 'aparece'); continue; }
                ['slots', 'modules', 'overprints'].forEach(k => {
                    if (x[k] === y[k]) return;
                    const what = { slots: 'posiciones', modules: 'contenido o estilos', overprints: 'sobreimpresiones' }[k];
                    const c = x.counts[k] !== y.counts[k] ? ` (${x.counts[k]} → ${y.counts[k]})` : '';
                    add(`${label} ${i + 1}`, what + c);
                });
            }
        };
        cmp('página', a.pages, b.pages);
        if (a.magPages && b.magPages) cmp('página guardada', a.magPages.map(p => p || { slots: '-', modules: '-', overprints: '-', counts: {} }), b.magPages.map(p => p || { slots: '-', modules: '-', overprints: '-', counts: {} }));
        if (a.socialSlides && b.socialSlides) cmp('placa guardada', a.socialSlides.map(p => p || { slots: '-', modules: '-', overprints: '-', counts: {} }), b.socialSlides.map(p => p || { slots: '-', modules: '-', overprints: '-', counts: {} }));
        if (a.extras.left && b.extras.left) cmp('página izquierda', [a.extras.left], [b.extras.left]);
        else if (!!a.extras.left !== !!b.extras.left) add('doble página', 'la página izquierda ' + (a.extras.left ? 'desaparece' : 'aparece'));
        if (!diffs.length) add('documento', 'diferencias menores en el resto del proyecto');
        return diffs;
    }

    // ---- Ida y vuelta ---------------------------------------------------------------------------------------------
    /** Envoltorio de archivo idéntico al que escribe `exportProjectJSON()`. */
    function projectEnvelope(doc, date = new Date().toISOString()) {
        return { generator: 'Atelier Modular Editorial Layout Engine', version: '3.0', date, state: doc };
    }

    /**
     * Guarda el documento como JSON, lo vuelve a leer con la misma validación que usa la importación y compara.
     *   lossless  — lo reabierto equivale a lo guardado
     *   stable    — repetir el ciclo no cambia nada más (idempotencia)
     */
    function verifyRoundTrip(doc, sanitize, ctx = {}) {
        const original = fingerprintDocument(doc);
        let text;
        try { text = JSON.stringify(projectEnvelope(doc)); } catch (e) { return { ok: false, lossless: false, stable: false, error: 'No se puede serializar: ' + e.message, diffs: [], bytes: 0 }; }
        const pass1 = sanitize(JSON.parse(text), ctx);
        if (!pass1 || !pass1.ok) return { ok: false, lossless: false, stable: false, error: (pass1 && pass1.warnings && pass1.warnings[0]) || 'El proyecto guardado no se puede reabrir', diffs: [], warnings: (pass1 && pass1.warnings) || [], bytes: text.length };
        const reopened = fingerprintDocument(pass1.state);
        const diffs = compareFingerprints(original, reopened);
        const pass2 = sanitize(JSON.parse(JSON.stringify(projectEnvelope(pass1.state))), ctx);
        const stable = !!(pass2 && pass2.ok) && fingerprintDocument(pass2.state).id === reopened.id;
        return { ok: true, lossless: diffs.length === 0, stable, diffs, warnings: pass1.warnings || [], original, reopened, bytes: text.length };
    }

    // ---- Plan de exportación --------------------------------------------------------------------------------------
    const PAPER_MM = { a4: [210, 297], a3: [297, 420], a5: [148, 210], a7: [74, 105], letter: [215.9, 279.4], tabloid: [279.4, 431.8], square: [200, 200], ig_portrait: [216, 270], ig_story: [152, 270], a4l: [297, 210], a3l: [420, 297] };

    /**
     * Qué se puede sacar de este documento y cuántas piezas serán. `ready` indica que la salida está implementada y
     * aplica; `note` aclara matices; `warnings` lo que conviene corregir antes.
     */
    function planExports(doc) {
        const d = isObj(doc) ? doc : {};
        const fp = fingerprintDocument(d);
        const mode = fp.mode;
        const outs = [];
        const warnings = [];
        const push = (o) => outs.push(Object.assign({ ready: true, warnings: [] }, o));
        const total = fp.structure.pageCount;
        const format = d.paperFormat || 'a4';
        const mm = PAPER_MM[format];

        push({ id: 'json', label: 'Proyecto (.json)', format: 'json', files: 1, detail: `${total} página${total === 1 ? '' : 's'}, editable y reabrible sin pérdida`, fn: 'exportProjectJSON' });

        if (mode === 'magazine') {
            const n = fp.structure.magazine && fp.structure.magazine.count || total;
            const spreads = magLib.magazineSpreads(n);
            push({ id: 'png', label: 'PNG de la publicación completa', format: 'zip', files: spreads.length, detail: `${spreads.length} pliego${spreads.length === 1 ? '' : 's'} a 300 DPI en un ZIP (${n} páginas)`, fn: 'exportPublicationPNGPack' });
            push({ id: 'png-current', label: 'PNG del pliego actual', format: 'png', files: 1, detail: 'solo el pliego visible', fn: 'exportPageAsPNG' });
            const sheets = magLib.saddleStitchSheets(n).length;
            push({ id: 'pdf', label: 'PDF de la revista', format: 'pdf', files: 1, detail: `${n} páginas; imposición a caballete opcional: ${sheets} caras`, fn: 'openPdfDialog' });
            if (n % 4 !== 0) warnings.push(`La revista tiene ${n} páginas: para encuadernar a caballete se completa hasta ${Math.ceil(n / 4) * 4} con caras en blanco`);
        } else if (mode === 'social') {
            const kind = fp.structure.social && fp.structure.social.kind;
            const spec = socialLib.SOCIAL_KINDS[kind] || socialLib.SOCIAL_KINDS.carousel;
            const count = fp.structure.social ? fp.structure.social.count : 1;
            push({ id: 'png', label: count > 1 ? 'Pack de placas (ZIP de PNG)' : 'PNG de la publicación', format: count > 1 ? 'zip' : 'png', files: count, detail: `${count} placa${count === 1 ? '' : 's'} de ${spec.wPx}×${spec.hPx} px, listas para publicar`, fn: 'exportSocialPNG' });
            push({ id: 'pdf', label: 'PDF de las placas', format: 'pdf', files: 1, detail: `${count} página${count === 1 ? '' : 's'}`, fn: 'openPdfDialog' });
        } else if (mode === 'zine') {
            push({ id: 'png', label: 'PNG del fanzine', format: 'png', files: 1, detail: 'hoja plegable de 9 paneles', fn: 'exportPageAsPNG' });
            push({ id: 'pdf', label: 'PDF del fanzine', format: 'pdf', files: 1, detail: 'hoja de imposición', fn: 'openPdfDialog' });
        } else if (mode === 'infographic') {
            const count = isObj(d.infographic) && d.infographic.count || 1;
            push({ id: 'png', label: count > 1 ? 'Pack de placas (ZIP de PNG)' : 'PNG de la infografía', format: count > 1 ? 'zip' : 'png', files: count, detail: `${count} pieza${count === 1 ? '' : 's'}`, fn: 'exportInfographicPNG' });
            push({ id: 'pdf', label: 'PDF de la infografía', format: 'pdf', files: 1, detail: `${count} página${count === 1 ? '' : 's'}`, fn: 'openPdfDialog' });
        } else {
            const spread = d.viewMode === 'spread';
            push({ id: 'png', label: 'PNG a 300 DPI', format: 'png', files: 1, detail: spread ? 'doble página' : 'página única', fn: 'exportPageAsPNG' });
            push({ id: 'pdf', label: 'PDF vectorial', format: 'pdf', files: 1, detail: spread ? '2 páginas' : '1 página', fn: 'openPdfDialog' });
        }
        push({ id: 'svg', label: 'SVG editable', format: 'svg', files: 1, detail: mode === 'editorial' ? 'página actual' : 'vista actual', fn: 'exportPageAsSVG' });

        const ad = fp.structure.artDirection;
        if (ad) {
            if (ad.pageCount !== undefined && ad.pageCount !== total) warnings.push(`La dirección de arte registra ${ad.pageCount} páginas pero el documento tiene ${total}`);
        }
        if (mm && mm[0] > 0) { /* formato conocido */ } else warnings.push('Formato de papel desconocido: el PDF usará A4');
        return { mode, pages: total, format, sizeMm: mm || null, outputs: outs, warnings, fingerprint: fp.id };
    }

    /** Veredicto global para el panel: combina ida y vuelta, plan y revisión de calidad si existe. */
    function summarizeIntegrity(round, plan, quality = null) {
        const items = [];
        const add = (level, text) => items.push({ level, text });
        if (!round.ok) add('error', round.error || 'El proyecto no se puede reabrir');
        else {
            add(round.lossless ? 'ok' : 'warn', round.lossless ? 'Guardar y reabrir conserva todo el contenido' : `Al reabrir cambia: ${round.diffs.slice(0, 3).map(x => x.where + ' (' + x.what + ')').join('; ')}${round.diffs.length > 3 ? '…' : ''}`);
            add(round.stable ? 'ok' : 'warn', round.stable ? 'El guardado es estable (repetirlo no cambia nada)' : 'El guardado no es estable: cada ciclo modifica el proyecto');
            if (round.warnings && round.warnings.length) add('warn', `${round.warnings.length} campo(s) se descartarían al reabrir`);
        }
        plan.warnings.forEach(w => add('warn', w));
        if (quality && Number.isFinite(quality.score)) {
            if (quality.summary && quality.summary.errors) add('warn', `La revisión de calidad tiene ${quality.summary.errors} error(es) sin corregir (${quality.score}/100)`);
            else add('ok', `Revisión de calidad: ${quality.score}/100 sin errores`);
        }
        const errors = items.filter(i => i.level === 'error').length;
        const warns = items.filter(i => i.level === 'warn').length;
        return { ready: errors === 0 && warns === 0, errors, warnings: warns, items };
    }

    return { fingerprintDocument, compareFingerprints, projectEnvelope, verifyRoundTrip, planExports, summarizeIntegrity, canonicalJson: canonical, hashString: hash };
});
