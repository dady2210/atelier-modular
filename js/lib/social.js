// Lógica pura del modo Redes Sociales: formatos móviles (Carrusel 4:5, Historias 9:16, Serie y Reels),
// geometría de zonas seguras (incluyendo recorte 3:4 de perfil 1012×1350 px), reparto narrativo de textos
// y auditoría WCAG/Social Design de nivel profesional. Sin DOM; se prueba con Node.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function () {

    const SOCIAL_KINDS = {
        carousel: {
            id: 'carousel',
            label: 'Carrusel 4:5',
            short: 'Carrusel',
            format: 'ig_portrait',
            wPx: 1080,
            hPx: 1350,
            defaultCount: 5,
            counts: [3, 5, 7, 10],
            desc: 'Feed 4:5 (1080×1350 px) con zona segura central 1012×1350 px (34 px por lado libres para no cortarse en el recorte 3:4 del perfil).'
        },
        story_single: {
            id: 'story_single',
            label: 'Historia 9:16',
            short: 'Historia',
            format: 'ig_story',
            wPx: 1080,
            hPx: 1920,
            defaultCount: 1,
            counts: [1],
            desc: 'Historia individual 9:16 (1080×1920 px) libre de la barra superior (250 px) y caja inferior de mensajes/stickers (340 px).'
        },
        story_series: {
            id: 'story_series',
            label: 'Serie Historias',
            short: 'Serie 9:16',
            format: 'ig_story',
            wPx: 1080,
            hPx: 1920,
            defaultCount: 5,
            counts: [3, 5, 7],
            desc: 'Secuencia temática tipo revista en 9:16 (1080×1920 px): portada gancho, desarrollo escaneable y cierre con llamado a la acción.'
        },
        reel: {
            id: 'reel',
            label: 'Reel 9:16',
            short: 'Reel',
            format: 'ig_story',
            wPx: 1080,
            hPx: 1920,
            defaultCount: 3,
            counts: [1, 3, 5],
            desc: 'Portada y placas visuales 9:16 (1080×1920 px) adaptadas a la UI de Reels (top 14%, bottom 35%, rail derecho 150 px y encuadre 3:4 de perfil).'
        }
    };

    const SOCIAL_KIND_IDS = Object.keys(SOCIAL_KINDS);
    const MAX_SOCIAL_SLIDES = 10;

    const SOCIAL_CONTINUITY_STYLES = {
        swiss_flow: {
            id: 'swiss_flow',
            label: 'Pliego Suizo',
            desc: 'Filete editorial continuo, fotos puente sin costura y ritmo de revista.'
        },
        editorial_ribbon: {
            id: 'editorial_ribbon',
            label: 'Cinta Editorial',
            desc: 'Banda de tinta Pantone continua atravesando las placas con foto panorámica.'
        },
        diagonal_vanguard: {
            id: 'diagonal_vanguard',
            label: 'Eje Vanguardia',
            desc: 'Bloques arquitectónicos, marcas de registro en costuras y alto contraste.'
        },
        typo_bridge: {
            id: 'typo_bridge',
            label: 'Puente Tipográfico',
            desc: 'Tipografía monumental continua cruzando los cortes entre placas.'
        }
    };
    const SOCIAL_CONTINUITY_STYLE_IDS = Object.keys(SOCIAL_CONTINUITY_STYLES);

    // Coordenadas de diseño a escala 0.5× respecto a píxeles reales (540×675 → 1080×1350; 540×960 → 1080×1920).
    const SOCIAL_METRICS = {
        carousel: {
            paperFormat: 'ig_portrait',
            baselineStep: 18,
            gap: 10,
            safeInsets: { top: 26, right: 24, bottom: 26, left: 24 } // 24 pt * 2 = 48 px > 34 px de recorte perfil 3:4
        },
        story_single: {
            paperFormat: 'ig_story',
            baselineStep: 20,
            gap: 10,
            safeInsets: { top: 125, right: 28, bottom: 170, left: 28 } // 250 px arriba, 340 px abajo, 56 px laterales
        },
        story_series: {
            paperFormat: 'ig_story',
            baselineStep: 20,
            gap: 10,
            safeInsets: { top: 125, right: 28, bottom: 170, left: 28 }
        },
        reel: {
            paperFormat: 'ig_story',
            baselineStep: 18,
            gap: 10,
            safeInsets: { top: 135, right: 75, bottom: 335, left: 28 } // 270 px arriba, 670 px abajo, 150 px rail botones derecho
        }
    };

    function normalizeSocialKind(kind) {
        return SOCIAL_KINDS[kind] ? kind : 'carousel';
    }

    function normalizeSocialCount(kind, count) {
        const spec = SOCIAL_KINDS[normalizeSocialKind(kind)];
        if (spec.id === 'story_single') return 1;
        const n = parseInt(count, 10);
        if (!Number.isInteger(n)) return spec.defaultCount;
        return Math.max(1, Math.min(MAX_SOCIAL_SLIDES, n));
    }

    function normalizeContinuityStyle(style) {
        return SOCIAL_CONTINUITY_STYLES[style] ? style : 'swiss_flow';
    }

    function defaultContinuousFor(kind) {
        const k = normalizeSocialKind(kind);
        return k === 'carousel' || k === 'story_series';
    }

    function socialSupportsContinuity(kind, count) {
        return normalizeSocialCount(kind, count) > 1 && normalizeSocialKind(kind) !== 'story_single';
    }

    /** Rol narrativo de cada placa dentro de una secuencia social. */
    function socialSlideRole(index, count, kind = 'carousel') {
        if (count <= 1 || kind === 'story_single') return 'hero';
        if (index === 0) return 'hook';
        if (index === count - 1) return 'cta';
        return ['editorial', 'visual', 'quote'][(index - 1) % 3];
    }

    /** Rol coreografiado de cada placa en modo continuo (asegura pares puente cerrados antes del CTA). */
    function socialContinuousRole(index, count, kind = 'carousel') {
        if (count <= 1 || kind === 'story_single') return 'hero';
        if (index === count - 1) return 'cta';
        if (count === 2) return index === 0 ? 'hook_plain' : 'cta';
        const mod = index % 4;
        if (mod === 0) return index + 1 < count - 1 ? 'hook' : 'rhythm_break';
        if (mod === 1) return 'spread_right';
        if (mod === 2) return index + 1 < count - 1 ? 'panorama_left' : 'rhythm_break';
        return 'rhythm_break';
    }

    function normalizeBridgeOverride(raw, fallback = { r: 4, rs: 3, leftCols: 2, rightCols: 2, hidden: false }) {
        const def = fallback || { r: 4, rs: 3, leftCols: 2, rightCols: 2, hidden: false };
        const src = raw && typeof raw === 'object' ? raw : {};
        const clampInt = (v, min, max, d) => {
            const n = parseInt(v, 10);
            return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : d;
        };
        const r = clampInt(src.r, 1, 6, def.r);
        const rs = clampInt(src.rs, 1, 7 - r, Math.min(def.rs, 7 - r));
        const leftCols = clampInt(src.leftCols, 1, 4, def.leftCols);
        const rightCols = clampInt(src.rightCols, 1, 4, def.rightCols);
        const hidden = typeof src.hidden === 'boolean' ? src.hidden : !!def.hidden;
        return { r, rs, leftCols, rightCols, hidden };
    }

    function resolveSocialBridgeSpecs(count, kind = 'carousel', bridgeOverrides = null) {
        const k = normalizeSocialKind(kind);
        const n = normalizeSocialCount(k, count);
        if (k !== 'carousel' || n <= 1) return [];
        const ovMap = bridgeOverrides && typeof bridgeOverrides === 'object' ? bridgeOverrides : {};
        const specs = [];
        for (let i = 0; i < n - 1; i++) {
            const role = socialContinuousRole(i, n, k);
            let defaultSpec = null;
            let type = null;
            if (role === 'hook') {
                defaultSpec = { r: 4, rs: 3, leftCols: 2, rightCols: 2 };
                type = 'bottom';
            } else if (role === 'panorama_left') {
                defaultSpec = { r: 1, rs: 3, leftCols: 4, rightCols: 2 };
                type = 'top';
            }
            if (!defaultSpec) continue;
            const id = `bridge-${i}`;
            const norm = normalizeBridgeOverride(ovMap[id], Object.assign({}, defaultSpec, { hidden: false }));
            specs.push({
                id,
                type,
                fromSlide: i,
                toSlide: i + 1,
                photoSlide: i,
                photoSlot: 'heroImg',
                r: norm.r,
                rs: norm.rs,
                leftCols: norm.leftCols,
                rightCols: norm.rightCols,
                hidden: norm.hidden,
                defaultSpec,
                fromSlot: { c: 5 - norm.leftCols, cs: norm.leftCols, r: norm.r, rs: norm.rs },
                toSlot: { c: 1, cs: norm.rightCols, r: norm.r, rs: norm.rs }
            });
        }
        return specs;
    }

    /**
     * Calcula el lienzo panorámico completo (N × designW) con fotos puente, bandas editoriales,
     * marcas de registro en costuras, tipografía continua y bloques de cambio de ritmo.
     */
    function socialContinuityPlan({
        kind = 'carousel',
        count = 5,
        style = 'swiss_flow',
        designW = 540,
        designH,
        safeInsets,
        gap = 10,
        bridgeOverrides = null,
        includeHidden = false
    } = {}) {
        const k = normalizeSocialKind(kind);
        const n = normalizeSocialCount(k, count);
        const st = normalizeContinuityStyle(style);
        const h = designH || (k === 'carousel' ? 675 : 960);
        const totalW = designW * n;

        if (!socialSupportsContinuity(k, n)) {
            return {
                active: false,
                kind: k,
                count: n,
                style: st,
                totalW,
                designW,
                designH: h,
                bridges: [],
                bands: [],
                seams: [],
                rhythmSlides: [],
                watermark: null
            };
        }

        const ins = safeInsets || SOCIAL_METRICS[k].safeInsets;
        const gridX = ins.left;
        const gridY = ins.top;
        const gridW = designW - ins.left - ins.right;
        const gridH = h - ins.top - ins.bottom;
        const colW = (gridW - 3 * gap) / 4;
        const rowH = (gridH - 5 * gap) / 6;
        const colX = (c) => gridX + (c - 1) * (colW + gap);
        const rowY = (r) => gridY + (r - 1) * (rowH + gap);
        const spanW = (cs) => cs * colW + (cs - 1) * gap;
        const spanH = (rs) => rs * rowH + (rs - 1) * gap;

        const bridges = [];
        const seams = [];
        const rhythmSlides = [];

        for (let i = 0; i < n; i++) {
            if (i < n - 1) seams.push((i + 1) * designW);
            const role = socialContinuousRole(i, n, k);
            if (role === 'rhythm_break') rhythmSlides.push(i);
        }
        resolveSocialBridgeSpecs(n, k, bridgeOverrides).forEach(spec => {
            if (spec.hidden && !includeHidden) return;
            const x1 = spec.fromSlide * designW + colX(5 - spec.leftCols);
            const x2 = spec.toSlide * designW + colX(1) + spanW(spec.rightCols);
            bridges.push({
                id: spec.id,
                type: spec.type,
                fromSlide: spec.fromSlide,
                toSlide: spec.toSlide,
                photoSlide: spec.photoSlide,
                photoSlot: spec.photoSlot,
                r: spec.r,
                rs: spec.rs,
                leftCols: spec.leftCols,
                rightCols: spec.rightCols,
                hidden: spec.hidden,
                defaultSpec: Object.assign({}, spec.defaultSpec),
                fromSlot: Object.assign({}, spec.fromSlot),
                toSlot: Object.assign({}, spec.toSlot),
                x: x1,
                y: rowY(spec.r),
                w: x2 - x1,
                h: spanH(spec.rs)
            });
        });

        const bands = [];
        const topLineY = k === 'carousel' ? 21 : Math.max(ins.top - 4, 128);
        const botLineY = k === 'carousel' ? h - 21 : Math.min(h - ins.bottom + 4, h - 174);
        const midSeamY = k === 'carousel' ? rowY(4) - gap / 2 : h * 0.5;

        // Filetes editoriales superior e inferior en todas las variantes para sensación de pliego único
        bands.push({ id: 'top-rule', x: 18, y: topLineY, w: totalW - 36, h: 1, tone: 'ink', opacity: 0.24 });
        bands.push({ id: 'bot-rule', x: 18, y: botLineY, w: totalW - 36, h: 1, tone: 'ink', opacity: 0.24 });

        if (st === 'swiss_flow') {
            bands.push({ id: 'mid-hairline', x: gridX, y: midSeamY, w: totalW - gridX * 2, h: 1, tone: 'ink', opacity: 0.14 });
            seams.forEach((sx, idx) => {
                bands.push({ id: `tick-${idx}`, x: sx - 12, y: topLineY - 2, w: 24, h: 5, tone: 'accent', opacity: 0.85 });
            });
            if (k === 'story_series') {
                for (let i = 0; i < n; i++) {
                    bands.push({ id: `spine-${i}`, x: i * designW + 10, y: 128, w: 3, h: h - 306, tone: 'accent', opacity: 0.45 });
                }
            }
        } else if (st === 'editorial_ribbon') {
            const ry = k === 'carousel' ? midSeamY - 2 : ins.top - 5;
            bands.push({ id: 'ribbon-tint', x: 0, y: ry - 12, w: totalW, h: 28, tone: 'accent', opacity: 0.08 });
            bands.push({ id: 'ribbon-bar', x: 0, y: ry, w: totalW, h: 4, tone: 'accent', opacity: 0.85 });
            seams.forEach((sx, idx) => {
                bands.push({ id: `ribbon-node-${idx}`, x: sx - 14, y: ry - 5, w: 28, h: 14, tone: 'accent', opacity: 0.92 });
            });
        } else if (st === 'diagonal_vanguard') {
            seams.forEach((sx, idx) => {
                const by = idx % 2 === 0 ? topLineY + 18 : botLineY - 76;
                bands.push({ id: `arch-blk-${idx}`, x: sx - 56, y: by, w: 112, h: 58, tone: 'accent', opacity: 0.13 });
                bands.push({ id: `reg-h-${idx}`, x: sx - 18, y: midSeamY, w: 36, h: 1.5, tone: 'ink', opacity: 0.55 });
                bands.push({ id: `reg-v-${idx}`, x: sx - 0.75, y: midSeamY - 18, w: 1.5, h: 36, tone: 'ink', opacity: 0.55 });
            });
        } else if (st === 'typo_bridge') {
            seams.forEach((sx, idx) => {
                bands.push({ id: `typo-bar-${idx}`, x: sx - 28, y: topLineY - 1, w: 56, h: 3, tone: 'accent', opacity: 0.78 });
            });
        }

        const watermark = st === 'typo_bridge'
            ? {
                fontSize: k === 'carousel' ? 128 : 144,
                y: k === 'carousel' ? Math.round(h * 0.36) : Math.round(h * 0.39),
                opacity: 0.08
            }
            : null;

        return {
            active: true,
            kind: k,
            count: n,
            style: st,
            totalW,
            designW,
            designH: h,
            bridges,
            bands,
            seams,
            rhythmSlides,
            watermark
        };
    }

    /** Zonas de la retícula 4×6 ocupadas por fotos puente en una placa del carrusel continuo. */
    function socialBridgeGridSlots(slideIndex, count, kind = 'carousel', continuous = true, bridgeOverrides = null) {
        const k = normalizeSocialKind(kind);
        const n = normalizeSocialCount(k, count);
        if (!continuous || k !== 'carousel' || n <= 1) return [];
        const i = Math.max(0, Math.min(n - 1, parseInt(slideIndex, 10) || 0));
        const zones = [];
        resolveSocialBridgeSpecs(n, k, bridgeOverrides).forEach(spec => {
            if (spec.hidden) return;
            if (spec.fromSlide === i) zones.push(Object.assign({}, spec.fromSlot));
            else if (spec.toSlide === i) zones.push(Object.assign({}, spec.toSlot));
        });
        return zones;
    }

    /**
     * Adapta un diccionario de slots para evitar zonas prohibidas (p. ej. fotos puente del carrusel continuo).
     * 1) Prueba las 4 simetrías (normal, espejo H, espejo V, ambos) omitiendo fotos redundantes que choquen.
     * 2) Respaldo: conserva módulos sin colisión y reparte los bloques de texto en conflicto en la región libre.
     */
    function adaptSlotsToAvoidZones(slots, forbiddenZones, cols = 4, rows = 6, isLocked = null) {
        const cloneSlots = (obj) => {
            const out = {};
            Object.keys(obj || {}).forEach(k => { if (obj[k]) out[k] = Object.assign({}, obj[k]); });
            return out;
        };
        if (!slots || !Array.isArray(forbiddenZones) || !forbiddenZones.length) {
            return { slots: cloneSlots(slots), adapted: false };
        }
        const photoKeys = new Set(['heroImg', 'secondaryImg']);
        const overlap = (a, b) => a.c < b.c + b.cs && a.c + a.cs > b.c && a.r < b.r + b.rs && a.r + a.rs > b.r;
        const hitsZone = (s) => forbiddenZones.some(z => overlap(s, z));
        const transform = (s, mh, fv) => ({
            c: mh ? cols + 1 - (s.c + s.cs - 1) : s.c,
            cs: s.cs,
            r: fv ? rows + 1 - (s.r + s.rs - 1) : s.r,
            rs: s.rs
        });
        const keys = Object.keys(slots).filter(k => !!slots[k]);
        const lockedOf = (k) => !!(typeof isLocked === 'function' && isLocked(k));

        // 1) Probar las 4 simetrías conservando intención de la plantilla
        const symmetries = [[false, false], [true, false], [false, true], [true, true]];
        for (const [mh, fv] of symmetries) {
            const cand = {};
            let droppedPhoto = false;
            let valid = true;
            for (const k of keys) {
                if (lockedOf(k)) {
                    cand[k] = Object.assign({}, slots[k]);
                    continue;
                }
                const ts = transform(slots[k], mh, fv);
                if (hitsZone(ts)) {
                    if (photoKeys.has(k)) {
                        droppedPhoto = true;
                        continue;
                    }
                    valid = false;
                    break;
                }
                cand[k] = ts;
            }
            if (!valid) continue;
            const cKeys = Object.keys(cand);
            for (let i = 0; i < cKeys.length && valid; i++) {
                for (let j = i + 1; j < cKeys.length; j++) {
                    if (overlap(cand[cKeys[i]], cand[cKeys[j]])) { valid = false; break; }
                }
            }
            if (valid) {
                return { slots: cand, adapted: !(mh === false && fv === false && !droppedPhoto) };
            }
        }

        // 2) Respaldo: conservar módulos sin colisión y reubicar textos en conflicto en celdas libres
        const placed = {};
        const displaced = [];
        for (const k of keys) {
            const s = Object.assign({}, slots[k]);
            if (lockedOf(k)) {
                placed[k] = s;
                continue;
            }
            if (hitsZone(s)) {
                if (!photoKeys.has(k)) displaced.push({ key: k, slot: s });
                continue;
            }
            placed[k] = s;
        }

        const isFreeRect = (probe) => {
            if (probe.c < 1 || probe.r < 1 || probe.c + probe.cs - 1 > cols || probe.r + probe.rs - 1 > rows) return false;
            if (hitsZone(probe)) return false;
            return !Object.values(placed).some(p => overlap(probe, p));
        };

        // Determinar filas completamente libres de zonas prohibidas para repartir limpiamente los bloques desplazados
        const freeRows = [];
        for (let r = 1; r <= rows; r++) {
            const blocked = forbiddenZones.some(z => r >= z.r && r < z.r + z.rs && z.cs >= cols);
            if (!blocked) freeRows.push(r);
        }

        if (displaced.length > 0 && freeRows.length > 0) {
            // Intentar primero en toda la banda libre dividiendo por filas según cantidad de bloques
            const bandPlaced = {};
            Object.keys(placed).forEach(k => { if (lockedOf(k)) bandPlaced[k] = placed[k]; });
            const unlockedTexts = keys.filter(k => !lockedOf(k) && !photoKeys.has(k));
            const bandMinR = freeRows[0];
            const bandMaxR = freeRows[freeRows.length - 1];
            const bandH = bandMaxR - bandMinR + 1;

            if (unlockedTexts.length > 0 && bandH >= 1) {
                const count = unlockedTexts.length;
                const cand = Object.assign({}, bandPlaced);
                let okBand = true;
                if (count <= bandH) {
                    const baseRs = Math.floor(bandH / count);
                    let extra = bandH % count;
                    let curR = bandMinR;
                    for (const k of unlockedTexts) {
                        const rs = baseRs + (extra > 0 ? 1 : 0);
                        if (extra > 0) extra--;
                        const probe = { c: 1, cs: cols, r: curR, rs };
                        if (hitsZone(probe) || Object.values(bandPlaced).some(p => overlap(probe, p))) {
                            okBand = false;
                            break;
                        }
                        cand[k] = probe;
                        curR += rs;
                    }
                } else {
                    // Demasiados bloques para 1 por fila: empaquetar en 2 columnas dentro de la banda
                    const halfW = Math.floor(cols / 2);
                    let idx = 0;
                    for (let r = bandMinR; r <= bandMaxR && idx < count; r++) {
                        for (let colStart = 1; colStart <= cols && idx < count; colStart += halfW) {
                            const probe = { c: colStart, cs: halfW, r, rs: 1 };
                            if (!hitsZone(probe) && !Object.values(cand).some(p => overlap(probe, p))) {
                                cand[unlockedTexts[idx++]] = probe;
                            }
                        }
                    }
                    if (idx < count) okBand = false;
                }
                if (okBand) return { slots: cand, adapted: true };
            }
        }

        // Último recurso: buscar primer rectángulo libre para cada texto desplazado
        for (const item of displaced) {
            const tries = [
                [item.slot.cs, item.slot.rs],
                [Math.min(cols, 4), 1],
                [Math.min(cols, 2), Math.min(rows, 2)],
                [Math.min(cols, 2), 1],
                [1, Math.min(rows, 2)],
                [1, 1]
            ];
            let found = null;
            for (const [cs, rs] of tries) {
                for (let r = 1; r <= rows - rs + 1 && !found; r++) {
                    for (let c = 1; c <= cols - cs + 1 && !found; c++) {
                        const probe = { c, cs, r, rs };
                        if (isFreeRect(probe)) found = probe;
                    }
                }
                if (found) break;
            }
            if (found) placed[item.key] = found;
        }
        return { slots: placed, adapted: true };
    }

    /** Proyecta el plan panorámico en coordenadas locales [0..designW] de la placa `slideIndex`. */
    function socialContinuityForSlide(plan, slideIndex) {
        const w = plan.designW || 540;
        const n = Math.max(1, plan.count || 1);
        const idx = Math.max(0, Math.min(n - 1, parseInt(slideIndex, 10) || 0));
        const role = socialContinuousRole(idx, n, plan.kind);
        if (!plan.active) {
            return {
                active: false,
                slideIndex: idx,
                role,
                progressFrac: (idx + 1) / n,
                hasPrev: idx > 0,
                hasNext: idx < n - 1,
                isRhythmSlide: false,
                bridges: [],
                bands: [],
                watermark: null
            };
        }
        const x0 = idx * w;
        const x1 = x0 + w;
        const intersects = (el) => el.x < x1 && el.x + el.w > x0;
        const shift = (el) => Object.assign({}, el, { x: el.x - x0 });

        return {
            active: true,
            slideIndex: idx,
            role,
            progressFrac: (idx + 1) / n,
            hasPrev: idx > 0,
            hasNext: idx < n - 1,
            isRhythmSlide: plan.rhythmSlides.includes(idx),
            bridges: plan.bridges.filter(intersects).map(shift),
            bands: plan.bands.filter(intersects).map(shift),
            watermark: plan.watermark ? Object.assign({}, plan.watermark, { offsetX: -x0, totalW: plan.totalW }) : null
        };
    }

    /**
     * Geometría oficial de zonas seguras en unidades de diseño (escala 0.5× de 1080 px).
     * Devuelve { safeBox, dangerZones, profileCropBox, summary }.
     */
    function socialSafeZoneRects(kind, designW = 540, designH) {
        const k = normalizeSocialKind(kind);
        const h = designH || (k === 'carousel' ? 675 : 960);
        if (k === 'carousel') {
            const cropMargin = 17; // 17 pt × 2 = 34 px por lado (área visible 1012×1350 en grilla 3:4 del perfil)
            const m = SOCIAL_METRICS.carousel.safeInsets;
            return {
                safeBox: { x: m.left, y: m.top, w: designW - m.left - m.right, h: h - m.top - m.bottom },
                profileCropBox: { x: cropMargin, y: 0, w: designW - cropMargin * 2, h, label: 'Zona segura perfil 3:4 (1012×1350 px)' },
                dangerZones: [
                    { x: 0, y: 0, w: cropMargin, h, label: 'Recorte 3:4 izq. (34 px)' },
                    { x: designW - cropMargin, y: 0, w: cropMargin, h, label: 'Recorte 3:4 der. (34 px)' }
                ],
                summary: 'Carrusel 4:5 (1080×1350 px) · margen 3:4 de perfil 1012×1350 px (34 px por lado)'
            };
        }
        if (k === 'reel') {
            const m = SOCIAL_METRICS.reel.safeInsets;
            const cropMargin = 17;
            const cropH = 675; // 1350 px a 0.5×
            const cropY = Math.max(0, (h - cropH) / 2);
            return {
                safeBox: { x: m.left, y: m.top, w: designW - m.left - m.right, h: h - m.top - m.bottom },
                profileCropBox: { x: cropMargin, y: cropY, w: designW - cropMargin * 2, h: cropH, label: 'Portada en grilla 3:4 (1012×1350 px)' },
                dangerZones: [
                    { x: 0, y: 0, w: designW, h: m.top, label: 'UI superior Reels · 14% (270 px)' },
                    { x: 0, y: h - m.bottom, w: designW, h: m.bottom, label: 'Caption y audio · 35% (670 px)' },
                    { x: designW - m.right, y: m.top, w: m.right, h: h - m.top - m.bottom, label: 'Botones Reels (150 px)' }
                ],
                summary: 'Reel 9:16 (1080×1920 px) · UI top 270 px, bottom 670 px, rail der. 150 px + encuadre 3:4'
            };
        }
        const m = SOCIAL_METRICS.story_series.safeInsets;
        return {
            safeBox: { x: m.left, y: m.top, w: designW - m.left - m.right, h: h - m.top - m.bottom },
            profileCropBox: null,
            dangerZones: [
                { x: 0, y: 0, w: designW, h: m.top, label: 'Cabecera perfil IG (250 px)' },
                { x: 0, y: h - m.bottom, w: designW, h: m.bottom, label: 'Responder / Stickers (340 px)' }
            ],
            summary: 'Historia 9:16 (1080×1920 px) · área libre central 1080×1330 px (250 px sup. / 340 px inf.)'
        };
    }

    function firstSentences(text, limit = 2) {
        if (!text) return '';
        const clean = String(text).replace(/\s+/g, ' ').trim();
        const parts = clean.match(/[^.!?]+[.!?]+/g);
        if (!parts) return clean.slice(0, 140);
        return parts.slice(0, limit).join(' ').trim();
    }

    /**
     * Genera parches breves, jerárquicos y orientados a escaneo móvil para 1..N placas sociales.
     * En modo `opts.continuous` construye un arco narrativo conectado de estilo revista digital.
     */
    function planSocialTexts(theme, kind = 'carousel', count = 5, rng = Math.random, opts = {}) {
        const k = normalizeSocialKind(kind);
        const n = normalizeSocialCount(k, count);
        const isContinuous = !!(opts && opts.continuous && socialSupportsContinuity(k, n));
        const at = (arr, i) => (Array.isArray(arr) && arr.length ? arr[((i % arr.length) + arr.length) % arr.length] : null);
        const start = Math.floor(rng() * 1000);
        const sentences = theme.bodySentences || [];
        const totalStr = String(n).padStart(2, '0');
        const out = [];

        for (let i = 0; i < n; i++) {
            const role = isContinuous ? socialContinuousRole(i, n, k) : socialSlideRole(i, n, k);
            const idx = start + i;
            const num = String(i + 1).padStart(2, '0');
            const m = at(theme.mastheads, start);
            const h = at(theme.headlines, idx);
            const d = at(theme.decks, idx);
            const q = at(theme.quotes, idx);
            const c = at(theme.colophons, idx);

            let kicker;
            if (isContinuous) {
                if (role === 'hook' || role === 'hook_plain') {
                    kicker = k === 'carousel' ? `DESLIZÁ → ${num} / ${totalStr}` : `SERIE ${num} / ${totalStr}`;
                } else if (role === 'spread_right') {
                    kicker = `01 · CONTEXTO → ${num} / ${totalStr}`;
                } else if (role === 'panorama_left') {
                    kicker = `02 · CLAVE VISUAL → ${num} / ${totalStr}`;
                } else if (role === 'rhythm_break') {
                    kicker = `03 · MANIFIESTO → ${num} / ${totalStr}`;
                } else if (role === 'cta') {
                    kicker = `CIERRE · ${num} / ${totalStr}`;
                } else {
                    kicker = `${num} / ${totalStr}`;
                }
            } else if (role === 'hero') {
                kicker = k === 'reel' ? 'REEL · GANCHO 0–3S' : 'EDICIÓN ESPECIAL';
            } else if (role === 'hook') {
                kicker = k === 'carousel' ? `DESLIZÁ → ${num} / ${totalStr}` : k === 'reel' ? `GANCHO 0–3S · ${num}/${totalStr}` : `SERIE ${num} / ${totalStr}`;
            } else if (role === 'cta') {
                kicker = `CIERRE · ${num} / ${totalStr}`;
            } else {
                kicker = k === 'carousel' ? `DESLIZÁ → ${num} / ${totalStr}` : `${num} / ${totalStr}`;
            }

            const patch = {};
            if (m) {
                const contMeta = role === 'hook' || role === 'hook_plain'
                    ? 'DESLIZÁ →'
                    : (role === 'cta' ? 'GUARDA ↗' : 'SIGUE →');
                patch.masthead = {
                    pub: m.pub,
                    issue: isContinuous
                        ? `${k === 'carousel' ? 'EDICIÓN' : 'HISTORIA'} ${num}/${totalStr}`
                        : (k === 'carousel' ? `CARRUSEL ${num}/${totalStr}` : (k === 'reel' ? `REEL ${num}/${totalStr}` : `HISTORIA ${num}/${totalStr}`)),
                    date: m.date,
                    meta: isContinuous ? contMeta : (role === 'hook' ? 'DESLIZÁ →' : (role === 'cta' ? 'GUARDA ↗' : `${num} / ${totalStr}`))
                };
            }
            if (h) {
                patch.headline = {
                    text: role === 'cta' ? '¿QUÉ OPINAS? GUARDA ESTA PIEZA' : h
                };
            }
            const baseDeck = firstSentences(d || '', 1);
            patch.deck = {
                kicker,
                text: role === 'cta'
                    ? 'Comparte en tus historias o guarda el carrusel para volver cuando necesites inspiración.'
                    : (isContinuous && (role === 'hook' || role === 'hook_plain')
                        ? `${baseDeck} Deslizá para recorrer la edición →`.trim()
                        : baseDeck)
            };
            if (sentences.length) {
                patch.body1 = { text: firstSentences(at(sentences, idx), 2) };
            }
            if (q) patch.quote = { text: q.text, author: q.author };
            patch.colophon = role === 'cta'
                ? { title: 'LLAMADO A LA ACCIÓN', text: 'Guarda este post • Comparte con tu equipo creativo • Comenta tu clave favorita.' }
                : (c ? { title: c.title, text: firstSentences(c.text, 1) } : { title: 'SERIE', text: `${num} / ${totalStr}` });

            out.push(patch);
        }
        return out;
    }

    function parseHexRgb(hex) {
        if (typeof hex !== 'string') return null;
        const m = hex.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (!m) return null;
        let h = m[1];
        if (h.length === 3) h = h.split('').map(ch => ch + ch).join('');
        const n = parseInt(h, 16);
        return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }

    function relLuminance([r, g, b]) {
        const ch = (v) => {
            const c = v / 255;
            return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
    }

    /** Relación de contraste WCAG 2.1 entre dos colores hexadecimales (1..21). */
    function wcagContrastRatio(hexA, hexB) {
        const a = parseHexRgb(hexA);
        const b = parseHexRgb(hexB);
        if (!a || !b) return 1;
        const l1 = relLuminance(a);
        const l2 = relLuminance(b);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }

    /**
     * Evalúa una placa social según criterios universitarios de Diseño Multimedia y Social Media:
     * contraste WCAG, invasión de zonas seguras (incluida zona 3:4 1012×1350), cuerpo legible móvil,
     * jerarquía tipográfica y economía verbal.
     */
    function evaluateSocialAudit({
        kind = 'carousel',
        contrast = 21,
        intrusions = [],
        minBodyPx1080 = null,
        minHeadlinePx1080 = null,
        wordCount = 0,
        isFirstSlide = true,
        photoOverlaps = []
    }) {
        const k = normalizeSocialKind(kind);
        const maxWords = (k === 'story_single' || k === 'reel') ? 32 : 52;
        const ratio = (minHeadlinePx1080 && minBodyPx1080) ? (minHeadlinePx1080 / Math.max(1, minBodyPx1080)) : null;

        const bodyOk = minBodyPx1080 === null || minBodyPx1080 >= 22;
        const headlineOk = minHeadlinePx1080 === null || minHeadlinePx1080 >= 38;
        const hierarchyOk = ratio === null || ratio >= 1.65;

        const checks = [
            {
                id: 'safeZone',
                label: 'Zonas seguras',
                ok: intrusions.length === 0,
                detail: intrusions.length === 0
                    ? (k === 'carousel' && isFirstSlide ? 'Centrado en área 3:4 (1012×1350 px)' : 'Fuera de zonas de interfaz y recorte')
                    : `${intrusions.length} texto(s) invaden ${intrusions[0]}`
            },
            {
                id: 'contrast',
                label: 'Contraste WCAG',
                ok: contrast >= 4.5,
                detail: `${contrast.toFixed(1)}:1 (mínimo móvil recomendado 4.5:1)`
            },
            {
                id: 'mobileType',
                label: 'Escala móvil (1080w)',
                ok: bodyOk && headlineOk,
                detail: minBodyPx1080 !== null
                    ? `Cuerpo ${Math.round(minBodyPx1080)} px (mín. 22 px)`
                    : (minHeadlinePx1080 !== null ? `Titular ${Math.round(minHeadlinePx1080)} px (mín. 38 px)` : 'Sin texto medible')
            },
            {
                id: 'hierarchy',
                label: 'Jerarquía visual',
                ok: hierarchyOk,
                detail: ratio !== null
                    ? `Proporción titular/cuerpo ${ratio.toFixed(2)}× (ideal ≥ 1.65×)`
                    : 'Jerarquía limpia de pocos niveles'
            },
            {
                id: 'density',
                label: 'Síntesis verbal',
                ok: wordCount <= maxWords,
                detail: `${wordCount} palabras en placa (máx. móvil ~${maxWords})`
            }
        ];

        if (Array.isArray(photoOverlaps) && photoOverlaps.length > 0) {
            checks.push({
                id: 'photoOverlap',
                label: 'Texto sobre imagen',
                ok: false,
                detail: `${photoOverlaps.length} bloque(s) sobre foto (${photoOverlaps.map(o => o.label).join(', ')}) — protegido con placa legible`
            });
        }

        const passed = checks.filter(c => c.ok).length;
        return {
            score: Math.round((passed / checks.length) * 100),
            checks
        };
    }

    return {
        SOCIAL_KINDS,
        SOCIAL_KIND_IDS,
        SOCIAL_METRICS,
        MAX_SOCIAL_SLIDES,
        SOCIAL_CONTINUITY_STYLES,
        SOCIAL_CONTINUITY_STYLE_IDS,
        normalizeSocialKind,
        normalizeSocialCount,
        normalizeContinuityStyle,
        defaultContinuousFor,
        socialSupportsContinuity,
        socialSlideRole,
        socialContinuousRole,
        normalizeBridgeOverride,
        socialBridgeGridSlots,
        adaptSlotsToAvoidZones,
        socialSafeZoneRects,
        socialContinuityPlan,
        socialContinuityForSlide,
        planSocialTexts,
        wcagContrastRatio,
        evaluateSocialAudit
    };
});
