// Formato inline seguro sobre texto plano: tramos `[{ start, end, b?, i?, u?, strike?, fg?, bg? }]`.
// Sin HTML crudo en estado. Funciona en navegador y Node (tests).
(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./text.js') : root);
    if (typeof module === 'object' && module.exports) {
        module.exports = api;
    } else {
        Object.assign(root, api);
    }
})(typeof self !== 'undefined' ? self : globalThis, function (textLib) {
    const MAX_RICH_RUNS = 200;
    const BOOL_PROPS = ['b', 'i', 'u', 'strike'];
    const COLOR_PROPS = ['fg', 'bg'];
    const ALL_PROPS = [...BOOL_PROPS, ...COLOR_PROPS];

    function normHex(value) {
        if (typeof value !== 'string') return null;
        const m = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
        if (!m) return null;
        let hex = m[1].toLowerCase();
        if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
        return '#' + hex;
    }

    function pickStyle(src) {
        const st = {};
        if (!src || typeof src !== 'object') return st;
        BOOL_PROPS.forEach(k => { if (src[k] === true) st[k] = true; });
        COLOR_PROPS.forEach(k => {
            const hex = normHex(src[k]);
            if (hex) st[k] = hex;
        });
        return st;
    }

    function hasAnyStyle(st) {
        return ALL_PROPS.some(k => st[k] !== undefined);
    }

    function sameStyle(a, b) {
        return ALL_PROPS.every(k => a[k] === b[k]);
    }

    /** Normaliza tramos: recorta a [0, textLength], resuelve solapamientos (último gana) y fusiona adyacentes idénticos. */
    function normalizeRichRuns(rawRuns, textLength) {
        if (!Array.isArray(rawRuns) || !rawRuns.length) return [];
        const len = Math.max(0, Math.floor(Number(textLength) || 0));
        if (!len) return [];

        const valid = [];
        for (const r of rawRuns) {
            if (!r || typeof r !== 'object') continue;
            const s = Math.max(0, Math.min(len, Math.floor(Number(r.start))));
            const e = Math.max(0, Math.min(len, Math.floor(Number(r.end))));
            if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) continue;
            const st = pickStyle(r);
            if (!hasAnyStyle(st)) continue;
            valid.push({ start: s, end: e, st });
            if (valid.length >= MAX_RICH_RUNS * 2) break;
        }
        if (!valid.length) return [];

        const cuts = new Set();
        valid.forEach(v => { cuts.add(v.start); cuts.add(v.end); });
        const points = Array.from(cuts).sort((a, b) => a - b);

        const out = [];
        for (let i = 0; i < points.length - 1; i++) {
            const a = points[i], b = points[i + 1];
            if (b <= a) continue;
            const merged = {};
            for (const v of valid) {
                if (v.start <= a && v.end >= b) Object.assign(merged, v.st);
            }
            if (!hasAnyStyle(merged)) continue;
            const prev = out[out.length - 1];
            if (prev && prev.end === a && sameStyle(prev, merged)) {
                prev.end = b;
            } else {
                out.push(Object.assign({ start: a, end: b }, merged));
            }
            if (out.length >= MAX_RICH_RUNS) break;
        }
        return out;
    }

    function sanitizeRichRuns(rawRuns, textLength) {
        return normalizeRichRuns(rawRuns, textLength);
    }

    /** Aplica un cambio inline a [start, end). Si `patch.toggle` es true o es un flag booleano sin valor, alterna sobre el rango. */
    function applyInlineFormatToRuns(runs, textLength, start, end, patch) {
        const len = Math.max(0, Math.floor(Number(textLength) || 0));
        const s = Math.max(0, Math.min(len, Math.floor(Number(start) || 0)));
        const e = Math.max(0, Math.min(len, Math.floor(Number(end) || 0)));
        const base = normalizeRichRuns(runs, len);
        if (e <= s || !patch || typeof patch !== 'object') return base;

        // Expandir a puntos de corte incluyendo [s, e]
        const cuts = new Set([0, len, s, e]);
        base.forEach(r => { cuts.add(r.start); cuts.add(r.end); });
        const points = Array.from(cuts).sort((a, b) => a - b);

        // Construir mapa actual por segmento
        const segs = [];
        for (let i = 0; i < points.length - 1; i++) {
            const a = points[i], b = points[i + 1];
            if (b <= a) continue;
            const found = base.find(r => r.start <= a && r.end >= b);
            segs.push({ start: a, end: b, st: found ? pickStyle(found) : {} });
        }

        if (patch.clear) {
            segs.forEach(seg => {
                if (seg.start >= s && seg.end <= e) seg.st = {};
            });
            return normalizeRichRuns(segs.map(seg => Object.assign({ start: seg.start, end: seg.end }, seg.st)), len);
        }

        const selSegs = segs.filter(seg => seg.start >= s && seg.end <= e);
        BOOL_PROPS.forEach(k => {
            if (!(k in patch)) return;
            let nextVal;
            if (patch[k] === 'toggle') nextVal = !selSegs.every(seg => seg.st[k] === true);
            else nextVal = patch[k] === true;
            selSegs.forEach(seg => {
                if (nextVal) seg.st[k] = true;
                else delete seg.st[k];
            });
        });
        COLOR_PROPS.forEach(k => {
            if (!(k in patch)) return;
            if (patch[k] === null || patch[k] === '') {
                selSegs.forEach(seg => { delete seg.st[k]; });
            } else {
                const hex = normHex(patch[k]);
                if (hex) selSegs.forEach(seg => { seg.st[k] = hex; });
            }
        });

        return normalizeRichRuns(segs.map(seg => Object.assign({ start: seg.start, end: seg.end }, seg.st)), len);
    }

    /** Reajusta offsets de `runs` cuando el texto plano cambia desde un <textarea> (preserva prefijo y sufijo comunes). */
    function rebaseRichRuns(oldText, newText, runs) {
        const oldS = String(oldText == null ? '' : oldText);
        const newS = String(newText == null ? '' : newText);
        const base = normalizeRichRuns(runs, oldS.length);
        if (!base.length) return [];
        if (oldS === newS) return base;

        let prefix = 0;
        const minLen = Math.min(oldS.length, newS.length);
        while (prefix < minLen && oldS[prefix] === newS[prefix]) prefix++;

        let suffix = 0;
        while (suffix < minLen - prefix && oldS[oldS.length - 1 - suffix] === newS[newS.length - 1 - suffix]) suffix++;

        const oldCutEnd = oldS.length - suffix;
        const delta = newS.length - oldS.length;

        const out = [];
        for (const r of base) {
            const st = pickStyle(r);
            let ns = r.start;
            let ne = r.end;
            if (r.end <= prefix) {
                // Antes del cambio: intacto
            } else if (r.start >= oldCutEnd) {
                ns += delta;
                ne += delta;
            } else {
                if (ns > prefix) ns = Math.min(prefix, ne);
                if (ne > oldCutEnd) ne += delta;
                else ne = Math.min(newS.length - suffix, Math.max(ns, prefix + Math.max(0, newS.length - oldS.length)));
                ns = Math.max(0, Math.min(newS.length, ns));
                ne = Math.max(0, Math.min(newS.length, ne));
            }
            if (ne > ns) out.push(Object.assign({ start: ns, end: ne }, st));
        }
        return normalizeRichRuns(out, newS.length);
    }

    function openRtSpan(st) {
        const attrs = ['class="ed-rt"'];
        const styles = [];
        if (st.b) attrs.push('data-rt-b="1"');
        if (st.i) attrs.push('data-rt-i="1"');
        if (st.u) attrs.push('data-rt-u="1"');
        if (st.strike) attrs.push('data-rt-s="1"');
        if (st.fg) { attrs.push('data-rt-fg="1"'); styles.push(`color:${st.fg}`, `--rt-fg:${st.fg}`); }
        if (st.bg) { attrs.push('data-rt-bg="1"'); styles.push(`background-color:${st.bg}`, `--rt-bg:${st.bg}`); }
        if (styles.length) attrs.push(`style="${styles.join(';')}"`);
        return `<span ${attrs.join(' ')}>`;
    }

    /**
     * Renderiza texto plano con tramos inline `runs` en HTML 100 % escapado, respetando `preventOrphans` (NBSP/SHY),
     * capitular (`dropCap` / `dropCapStyle`: 'none' | '2line' | '3line' | 'box' | 'leadin') y variantes de arranque.
     */
    function renderRichTextHtml(rawText, runs, opts = {}) {
        const escapeHtmlFn = opts.escapeHtmlFn || (textLib && textLib.escapeHtml) || ((v) => String(v));
        const preventOrphansFn = opts.preventOrphansFn || (textLib && textLib.preventOrphans);
        const normalizeEditableFn = (textLib && textLib.normalizeEditableText) || ((v) => String(v == null ? '' : v));
        const findLeadInEndFn = (textLib && textLib.findLeadInEnd) || (() => 0);
        const plain = normalizeEditableFn(rawText);
        if (!plain) return '';

        const normRuns = normalizeRichRuns(runs, plain.length);
        const formatted = preventOrphansFn
            ? preventOrphansFn(plain, !!opts.isHeading, { balance: opts.balance !== false, hyphens: opts.hyphens !== false })
            : plain;

        const explicitStyle = opts.dropCapStyle;
        const dcStyle = (explicitStyle === 'none' || explicitStyle === '2line' || explicitStyle === '3line' || explicitStyle === 'box' || explicitStyle === 'leadin')
            ? explicitStyle
            : (opts.dropCap ? 'default' : 'none');
        const isCharDrop = dcStyle === 'default' || dcStyle === '2line' || dcStyle === '3line' || dcStyle === 'box';
        const dcCls = dcStyle === 'default' ? 'ed-dropcap-char' : `ed-dropcap-char ed-dc-${dcStyle}`;

        if (!normRuns.length) {
            if (dcStyle === 'none') return escapeHtmlFn(formatted);
            const trimmed = formatted.replace(/^\n+/, '');
            if (!trimmed) return '';
            if (dcStyle === 'leadin') {
                const end = findLeadInEndFn(trimmed);
                if (!end) return escapeHtmlFn(trimmed);
                return `<span class="ed-leadin-words">${escapeHtmlFn(trimmed.slice(0, end))}</span>${escapeHtmlFn(trimmed.slice(end))}`;
            }
            const chars = Array.from(trimmed);
            return `<span class="${dcCls}">${escapeHtmlFn(chars[0])}</span>${escapeHtmlFn(chars.slice(1).join(''))}`;
        }

        // Construir array de estilo por carácter sobre `plain`
        const charStyle = new Array(plain.length).fill(null);
        for (const r of normRuns) {
            const st = pickStyle(r);
            for (let i = r.start; i < r.end && i < plain.length; i++) charStyle[i] = st;
        }

        const leadStart = dcStyle === 'leadin' ? formatted.search(/[^\n]/) : -1;
        const leadEnd = (dcStyle === 'leadin' && leadStart >= 0)
            ? leadStart + findLeadInEndFn(formatted.slice(leadStart))
            : 0;

        // Emparejar cada carácter de `formatted` (incluyendo SHY y NBSP) con su índice en `plain`
        const groups = [];
        let pi = 0;
        let lastStyle = null;
        let dropCapDone = !isCharDrop;
        const pushChar = (ch, st, isDrop, inLead) => {
            if (isDrop) {
                groups.push({ text: ch, st, isDrop: true, inLead: false });
                return;
            }
            const last = groups[groups.length - 1];
            if (last && !last.isDrop && last.inLead === inLead && (last.st === st || (last.st && st && sameStyle(last.st, st)))) {
                last.text += ch;
            } else {
                groups.push({ text: ch, st, isDrop: false, inLead });
            }
        };

        for (let fi = 0; fi < formatted.length; fi++) {
            const fch = formatted[fi];
            const inLead = dcStyle === 'leadin' && leadStart >= 0 && fi >= leadStart && fi < leadEnd;
            if (fch === '\u00ad') {
                pushChar(fch, lastStyle, false, inLead);
                continue;
            }
            const st = pi < plain.length ? charStyle[pi] : null;
            if (pi < plain.length) pi++;
            lastStyle = st;
            if (!dropCapDone && fch !== '\n') {
                dropCapDone = true;
                pushChar(fch, st, true, false);
            } else {
                pushChar(fch, st, false, inLead);
            }
        }

        const renderGroup = (g) => {
            const esc = escapeHtmlFn(g.text);
            if (g.isDrop) {
                return g.st
                    ? `<span class="${dcCls}">${openRtSpan(g.st)}${esc}</span></span>`
                    : `<span class="${dcCls}">${esc}</span>`;
            }
            return g.st ? `${openRtSpan(g.st)}${esc}</span>` : esc;
        };

        if (dcStyle !== 'leadin' || leadEnd <= leadStart) {
            return groups.map(renderGroup).join('');
        }
        let html = '';
        let leadOpen = false;
        for (const g of groups) {
            if (g.inLead && !leadOpen) {
                html += '<span class="ed-leadin-words">';
                leadOpen = true;
            } else if (!g.inLead && leadOpen) {
                html += '</span>';
                leadOpen = false;
            }
            html += renderGroup(g);
        }
        if (leadOpen) html += '</span>';
        return html;
    }

    return {
        MAX_RICH_RUNS,
        normalizeRichRuns,
        sanitizeRichRuns,
        applyInlineFormatToRuns,
        rebaseRichRuns,
        renderRichTextHtml
    };
});
