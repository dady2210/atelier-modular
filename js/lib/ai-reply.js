// Lectura tolerante de respuestas de una IA externa. Puro: sin DOM; se prueba con Node.
//
// Una IA real casi nunca devuelve el JSON "de manual": lo envuelve en texto ("Aquí tienes…") y en bloques ```json, deja comas
// finales, comentarios o comillas tipográficas, escribe "Black" en vez de "black" o "blanco y negro" en vez de "bw".
// Este módulo repara lo reparable y LO DICE (lista de reparaciones), y traduce cada valor a su opción válida o lo descarta
// avisando; nunca sustituye nada en silencio. Lo usan la importación de Prompt JSON y la sesión de estudio.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.AiReply = api;
})(typeof self !== 'undefined' ? self : globalThis, function () {
    /** Minúsculas, sin acentos ni signos: «Blanco y Negro» → «blancoynegro». */
    function compact(s) {
        return String(s === undefined || s === null ? '' : s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
    }

    /** Primer valor JSON completo (objeto o lista) dentro de un texto, respetando comillas; null si no hay. */
    function findJsonSpan(text, from = 0) {
        const start = text.slice(from).search(/[{[]/);
        if (start < 0) return null;
        return spanAt(text, from + start);
    }

    function spanAt(text, start) {
        const open = text[start], close = open === '{' ? '}' : ']';
        let depth = 0, inStr = false, quote = '', esc = false;
        for (let i = start; i < text.length; i++) {
            const ch = text[i];
            if (inStr) {
                if (esc) esc = false;
                else if (ch === '\\') esc = true;
                else if (ch === quote) inStr = false;
                continue;
            }
            if (ch === '"' || ch === '“' || ch === '”') { inStr = true; quote = ch === '“' ? '”' : ch; continue; }
            if (ch === open) depth++;
            else if (ch === close && --depth === 0) return text.slice(start, i + 1);
        }
        return text.slice(start); // sin cerrar: el intento de reparación lo cierra
    }

    function stripComments(s) {
        let out = '', inStr = false, esc = false;
        for (let i = 0; i < s.length; i++) {
            const ch = s[i], nx = s[i + 1];
            if (inStr) { out += ch; if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
            if (ch === '"') { inStr = true; out += ch; continue; }
            if (ch === '/' && nx === '/') { while (i < s.length && s[i] !== '\n') i++; out += '\n'; continue; }
            if (ch === '/' && nx === '*') { i += 2; while (i < s.length && !(s[i] === '*' && s[i + 1] === '/')) i++; i++; continue; }
            out += ch;
        }
        return out;
    }

    /** Cierra llaves/corchetes que la IA dejó abiertos (respuesta cortada por límite de longitud). */
    function closeOpen(s) {
        const stack = [];
        let inStr = false, esc = false;
        for (const ch of s) {
            if (inStr) { if (esc) esc = false; else if (ch === '\\') esc = true; else if (ch === '"') inStr = false; continue; }
            if (ch === '"') inStr = true;
            else if (ch === '{') stack.push('}');
            else if (ch === '[') stack.push(']');
            else if (ch === '}' || ch === ']') stack.pop();
        }
        let out = s.replace(/,\s*$/, '');
        if (inStr) out += '"';
        return out + stack.reverse().join('');
    }

    /**
     * Saca el JSON de la respuesta. Devuelve { ok, value, repairs[], error }.
     * Las reparaciones aplicadas se enumeran para mostrárselas al usuario.
     */
    function extractJson(raw) {
        if (typeof raw !== 'string' || !raw.trim()) return { ok: false, value: null, repairs: [], error: 'La respuesta está vacía.' };
        const repairs = [];
        let text = raw.replace(/^﻿/, '').trim();
        const fence = text.match(/```(?:json|JSON|javascript|js)?\s*\n?([\s\S]*?)```/);
        if (fence && /[{[]/.test(fence[1])) text = fence[1].trim();
        else if (/```/.test(text)) text = text.replace(/```(?:json)?/gi, '').trim();
        // Candidatos EXTERNOS (sin mirar dentro de cada uno): con texto alrededor puede haber llaves sueltas («{ raro }»).
        const spans = [];
        for (let from = 0; from < text.length;) {
            const s = findJsonSpan(text, from);
            if (s === null) break;
            spans.push(s);
            from = text.indexOf(s, from) + s.length;
        }
        if (!spans.length) return { ok: false, value: null, repairs, error: 'No hay ningún JSON en la respuesta.' };
        const attempt = (s) => { try { return { value: JSON.parse(s) }; } catch (e) { return { error: e.message }; } };
        const byLength = spans.slice().sort((x, y) => y.length - x.length);
        for (const s of byLength) {
            const r = attempt(s);
            if (!r.error) return { ok: true, value: r.value, repairs, error: '' };
        }
        // Ninguno es JSON estricto: se intenta reparar, del más largo al más corto.
        let lastError = '';
        for (const span of byLength) {
            let s = span;
            const steps = [];
            const apply = (label, fn) => { const next = fn(s); if (next !== s) { s = next; steps.push(label); } };
            apply('comillas tipográficas', (x) => x.replace(/[“”„]/g, '"').replace(/[‘’]/g, "'"));
            apply('comentarios', stripComments);
            apply('comas finales', (x) => x.replace(/,(\s*[}\]])/g, '$1'));
            apply('claves sin comillas', (x) => x.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*:)/g, '$1"$2"$3'));
            if (!/"/.test(s)) apply('comillas simples', (x) => x.replace(/'/g, '"'));
            apply('valores True/False/None', (x) => x.replace(/:\s*True\b/g, ': true').replace(/:\s*False\b/g, ': false').replace(/:\s*None\b/g, ': null'));
            let r = attempt(s);
            if (r.error) { apply('respuesta cortada, se cerraron llaves', closeOpen); r = attempt(s); }
            if (!r.error) return { ok: true, value: r.value, repairs: repairs.concat('JSON reparado (' + steps.join(', ') + ')'), error: '' };
            lastError = r.error;
        }
        return { ok: false, value: null, repairs, error: 'No se pudo leer el JSON: ' + lastError };
    }

    /**
     * Traduce `value` a una de las opciones permitidas.
     * Devuelve { value, how } con how = 'exact' | 'normalized' | 'alias' | 'alternative' (la IA copió «a | b | c» y se tomó la primera)
     * o { value: undefined, how: 'invalid' }.
     */
    function matchChoice(value, allowed, aliases = {}) {
        if (typeof value !== 'string' && typeof value !== 'number') return { value: undefined, how: 'invalid' };
        const raw = String(value).trim();
        if (allowed.includes(raw)) return { value: raw, how: 'exact' };
        const byCompact = new Map(allowed.map(a => [compact(a), a]));
        const c = compact(raw);
        if (byCompact.has(c)) return { value: byCompact.get(c), how: 'normalized' };
        const al = new Map(Object.entries(aliases).map(([k, v]) => [compact(k), v]));
        if (al.has(c)) return { value: al.get(c), how: 'alias' };
        if (/[|/]/.test(raw)) { // la IA devolvió la lista de opciones tal cual: «white | cream | black»
            const first = raw.split(/[|/]/).map(x => x.trim()).filter(Boolean)[0];
            const m = first ? matchChoice(first, allowed, aliases) : null;
            if (m && m.value !== undefined) return { value: m.value, how: 'alternative' };
        }
        return { value: undefined, how: 'invalid' };
    }

    const COLOR_NAMES = {
        rojo: '#dc2626', red: '#dc2626', carmesi: '#be123c', rosa: '#ec4899', pink: '#ec4899', magenta: '#d946ef', fucsia: '#d946ef',
        naranja: '#ea580c', orange: '#ea580c', amarillo: '#ca8a04', yellow: '#ca8a04', verde: '#16a34a', green: '#16a34a',
        turquesa: '#0d9488', teal: '#0d9488', cian: '#0891b2', cyan: '#0891b2', azul: '#2563eb', blue: '#2563eb', marino: '#1e3a8a',
        violeta: '#7c3aed', purple: '#7c3aed', morado: '#7c3aed', lila: '#a855f7', negro: '#111111', black: '#111111', gris: '#6b7280', gray: '#6b7280', grey: '#6b7280'
    };

    /** Color como #rrggbb en minúsculas, desde #rgb, rrggbb, rgb(r,g,b) o un nombre común; undefined si no se entiende. */
    function toHexColor(v) {
        if (typeof v !== 'string') return undefined;
        const s = v.trim().toLowerCase();
        let m = s.match(/^#?([0-9a-f]{6})$/);
        if (m) return '#' + m[1];
        m = s.match(/^#?([0-9a-f])([0-9a-f])([0-9a-f])$/);
        if (m) return '#' + m[1] + m[1] + m[2] + m[2] + m[3] + m[3];
        m = s.match(/^rgba?\(\s*(\d{1,3})\s*[, ]\s*(\d{1,3})\s*[, ]\s*(\d{1,3})/);
        if (m) return '#' + [m[1], m[2], m[3]].map(n => Math.max(0, Math.min(255, +n)).toString(16).padStart(2, '0')).join('');
        const named = COLOR_NAMES[compact(s)];
        return named || undefined;
    }

    /** Primera lista de objetos que se encuentre bajo alguna de las claves habituales (o la propia lista). */
    function findList(value, keys) {
        if (Array.isArray(value)) return value;
        if (!value || typeof value !== 'object') return null;
        for (const k of Object.keys(value)) {
            if (keys.map(compact).includes(compact(k)) && Array.isArray(value[k])) return value[k];
        }
        for (const k of keys) {
            const hit = Object.keys(value).find(x => compact(x) === compact(k));
            if (hit && value[hit] && typeof value[hit] === 'object' && !Array.isArray(value[hit])) return [value[hit]];
        }
        return null;
    }

    return { compact, findJsonSpan, extractJson, matchChoice, toHexColor, findList, COLOR_NAMES };
});
