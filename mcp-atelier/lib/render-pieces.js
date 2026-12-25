'use strict';

// Compone y exporta piezas de Redes con la propia aplicación en Chrome sin pantalla (la misma que usas a mano),
// de modo que lo que sale es exactamente lo que saldría del editor: mismo motor, mismo revisor, mismo exportador.
const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');
const DEFAULT_OUT = process.env.ATELIER_OUT_DIR ? path.resolve(process.env.ATELIER_OUT_DIR) : path.join(REPO, 'salida-atelier');

const FORMATOS = { ig_portrait: 'Instagram 4:5 (1080×1350)', ig_story: 'Historia 9:16 (1080×1920)', square: 'Cuadrado (1080×1080)' };
const CAMPOS_DIRECCION = { escuela: 'gridFamily', tipografia: 'fontPair', papel: 'paperTheme', acento: 'accentColor', fotos: 'imageFilter', densidad: 'density', capitular: 'dropCapStyle' };

const slug = (s, fallback = 'pieza') => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || fallback;

/** Subcarpeta segura dentro de la carpeta de salida: nunca fuera de ella (el nombre puede venir de un modelo leyendo contenido ajeno). */
function resolveOutDir(carpeta, baseDir = DEFAULT_OUT) {
    const base = path.resolve(baseDir);
    const name = String(carpeta || '').trim();
    if (!name) return path.join(base, 'semana-' + new Date().toISOString().slice(0, 10));
    if (path.isAbsolute(name) || /(^|[\\/])\.\.([\\/]|$)/.test(name)) throw new Error('«carpeta» debe ser un nombre dentro de la carpeta de salida, sin rutas absolutas ni «..».');
    const dir = path.resolve(base, ...name.split(/[\\/]+/).filter(Boolean).map(s => slug(s, 'carpeta')));
    if (dir !== base && !dir.startsWith(base + path.sep)) throw new Error('Carpeta fuera de la zona de salida.');
    return dir;
}

/** Normaliza y valida una pieza; devuelve lo que se manda a la página. */
function normalizePiece(raw, i, defaults = {}) {
    const p = raw && typeof raw === 'object' ? raw : {};
    const texto = String(p.texto || '').replace(/\r\n?/g, '\n').trim();
    if (texto.length < 30) throw new Error(`Pieza ${i + 1}: «texto» es obligatorio (mínimo 30 caracteres).`);
    const formato = p.formato || defaults.formato || 'ig_portrait';
    if (!FORMATOS[formato]) throw new Error(`Pieza ${i + 1}: «formato» debe ser ${Object.keys(FORMATOS).join(', ')}.`);
    const placas = p.placas === undefined ? (defaults.placas || 8) : parseInt(p.placas, 10);
    if (!Number.isFinite(placas) || placas < 1 || placas > 10) throw new Error(`Pieza ${i + 1}: «placas» va de 1 a 10 (límite del carrusel).`);
    const direccion = {};
    for (const [k, v] of Object.entries(Object.assign({}, defaults.direccion, p.direccion))) {
        if (!CAMPOS_DIRECCION[k]) throw new Error(`Pieza ${i + 1}: «direccion.${k}» no existe (usa ${Object.keys(CAMPOS_DIRECCION).join(', ')}).`);
        direccion[CAMPOS_DIRECCION[k]] = String(v);
    }
    const first = texto.split('\n').find(l => l.trim()) || '';
    const titulo = String(p.titulo || first).trim().slice(0, 120);
    const id = slug(p.id || `${String(i + 1).padStart(2, '0')}-${titulo}`);
    return { id, titulo, texto, formato, placas, propuesta: p.propuesta === undefined ? null : parseInt(p.propuesta, 10), semilla: parseInt(p.semilla, 10) || 0, direccion, fotos: p.fotos === 'banco' ? 'banco' : (defaults.fotos === 'banco' ? 'banco' : 'abstracto'), fuentes: Array.isArray(p.fuentes) ? p.fuentes.map(String).slice(0, 12) : [], leyenda: String(p.leyenda || '').slice(0, 2200) };
}

// ---- Código que corre DENTRO de la página (se serializa: no puede usar nada de Node) ------------------------------
async function atelierRenderPiece(p, fmts) {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const set = (id, v) => { const el = document.getElementById(id); if (!el) throw new Error('Falta #' + id); el.value = v; };
    openArtDirectionModal();
    adState.anthology = null;
    adState.variantSeed = p.semilla || 0;
    set('ad-title', p.titulo); set('ad-topic', p.titulo); set('ad-raw-text', p.texto);
    set('ad-mode', 'social'); syncAdFormatToMode('social');
    set('ad-format', p.formato); adState.formatTouched = true;
    set('ad-pages', String(p.placas));
    runContentAnalysis({ silent: true });
    await wait(300);
    let idx = p.propuesta;
    if (!(idx >= 0 && idx < adState.proposals.length)) {
        const pick = selectAutoArtDirection(adState.proposals, adState.analysis);
        idx = Math.max(0, adState.proposals.findIndex(x => x.id === pick.proposal.id));
    }
    selectArtDirectionProposal(idx);
    for (const [campo, valor] of Object.entries(p.direccion || {})) updateCustomArtDirection(campo, valor);
    const cur = adState.proposals[adState.selectedIndex];
    const aviso = [];
    if (!applySelectedArtDirectionToEditor()) return { ok: false, error: 'No se pudo aplicar la dirección artística a esta pieza.' };
    await wait(1500);
    if (!socialActive()) return { ok: false, error: 'La aplicación no quedó en modo Redes.' };
    // Las fotos del banco no tienen relación con el tema de la pieza: por defecto se sustituyen por composiciones geométricas
    // en el color de acento (neutras y coherentes con un estilo suizo). Con fotos:'banco' se dejan las del banco.
    if (p.fotos !== 'banco') {
        const accent = (cur && cur.palette && cur.palette.accentColor) || '#2563eb';
        const shapes = [
            (g) => { g.fillStyle = accent; g.beginPath(); g.arc(520, 600, 430, 0, Math.PI * 2); g.fill(); g.fillStyle = '#111'; g.fillRect(980, 170, 450, 860); },
            (g) => { g.fillStyle = accent; g.fillRect(0, 0, 760, 1200); g.fillStyle = '#111'; g.beginPath(); g.arc(1080, 600, 330, 0, Math.PI * 2); g.fill(); },
            (g) => { g.fillStyle = '#111'; g.fillRect(140, 140, 1320, 120); g.fillStyle = accent; g.fillRect(140, 330, 780, 730); g.fillStyle = '#111'; g.fillRect(1010, 330, 450, 730); }
        ];
        const urls = shapes.map((draw) => {
            const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 1200;
            const g = cv.getContext('2d'); g.fillStyle = '#f4f4f5'; g.fillRect(0, 0, 1600, 1200); draw(g);
            return cv.toDataURL('image/jpeg', 0.92);
        });
        let n = 0;
        for (const page of bankPageKeys()) {
            for (const key of PHOTO_KEYS) {
                const mod = pageData(page).modules[key];
                if (!mod || mod.locked || !isReplaceablePhoto(mod)) continue;
                mod.url = urls[n++ % urls.length];
                delete mod.bankId; delete mod.credit;
                mod.caption = '';
            }
        }
        saveStateToLocalStorage();
        renderA4Page();
        if (typeof renderImageCredits === 'function') renderImageCredits();
        await wait(400);
    }
    const count = state.social.count;
    const sobrante = (adState.textFlow && adState.textFlow.leftoverChars) || 0;
    if (sobrante > 0) aviso.push(`Sobran ${sobrante} caracteres de texto que no caben en las ${count} placas.`);
    const recortes = (adState.textFlow && adState.textFlow.trimmed) || 0;
    if (recortes > 0) aviso.push(`Se recortaron ${recortes} titulares, bajadas o citas que no cabían en su caja.`);
    let measured = [];
    try { measured = await collectExportChecks(); } catch (e) { /* sin medición real */ }
    const review = reviewDocument(buildPayload(), { measured });
    const slides = [];
    const b64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); };
    window.__atelierOut = [];
    await socialWithSlides(async () => {
        for (let i = 0; i < count; i++) {
            socialGoto(i);
            await wait(150);
            const png = fmts.png ? await captureSocialSlidePngBytes() : null;
            const jpg = fmts.jpg ? await captureSocialSlideJpegDataUrl(0.94) : null;
            window.__atelierOut.push({ png: png ? b64(png.bytes) : null, jpg: jpg ? b64(jpg.bytes) : null });
            slides.push({ i, role: socialSlideRole(i, count, state.social.kind), width: (png || jpg).width, height: (png || jpg).height });
        }
    });
    flushSave();
    return {
        ok: true,
        propuesta: cur ? cur.name : '',
        escuela: cur && cur.grid ? cur.grid.gridFamily : '',
        placas: count,
        slides,
        sobrante,
        aviso,
        calidad: { puntaje: review.score, correcciones: adState.fixLog ? adState.fixLog.applied : 0, pendientes: (review.fixes || []).filter(f => !f.auto).slice(0, 6).map(f => ({ pagina: f.page, aviso: f.label })) },
        fuentesDetectadas: (adState.analysis.cleanup && adState.analysis.cleanup.sources) || [],
        sugerenciaTamano: adState.sizeHint ? adState.sizeHint.options.slice(0, 2).map(o => o.label) : [],
        proyecto: JSON.stringify({ generator: 'Atelier Modular Editorial Layout Engine', version: '3.0', date: new Date().toISOString(), state: buildPayload() })
    };
}

async function crearPiezas(args, deps = {}) {
    const rawPieces = Array.isArray(args.piezas) ? args.piezas : [];
    if (!rawPieces.length) throw new Error('«piezas» debe traer al menos una pieza.');
    if (rawPieces.length > 14) throw new Error('Máximo 14 piezas por llamada (usa varias llamadas para más).');
    const defaults = { formato: args.formato, placas: args.placas, direccion: args.direccion, fotos: args.fotos };
    const pieces = rawPieces.map((p, i) => normalizePiece(p, i, defaults));
    const ids = new Set();
    pieces.forEach(p => { let id = p.id, n = 2; while (ids.has(id)) id = `${p.id}-${n++}`; p.id = id; ids.add(id); });
    const outDir = resolveOutDir(args.carpeta, deps.outBase);
    const out = String(args.salida || 'ambos');
    const fmts = { png: out === 'png' || out === 'ambos', jpg: out === 'jpg' || out === 'ambos' };
    if (!fmts.png && !fmts.jpg) throw new Error('«salida» debe ser png, jpg o ambos.');
    fs.mkdirSync(outDir, { recursive: true });

    let cdp;
    try { cdp = deps.cdp || require('../../tests/e2e/cdp.js'); }
    catch (e) { throw new Error('No se pudo abrir Chrome sin pantalla: ' + e.message + ' (define CHROME_PATH con la ruta de chrome.exe).'); }
    const b = await cdp.launch({ width: 1440, height: 900 });
    const results = [];
    try {
        await b.goto(deps.appUrl || cdp.APP_URL);
        for (const p of pieces) {
            const t0 = Date.now();
            let r;
            try {
                r = JSON.parse(await b.evaluate(`(async () => JSON.stringify(await (${atelierRenderPiece.toString()})(${JSON.stringify(p)}, ${JSON.stringify(fmts)})))()`));
            } catch (e) { r = { ok: false, error: e.message }; }
            if (!r.ok) { results.push({ id: p.id, ok: false, error: r.error }); continue; }
            const dir = path.join(outDir, p.id);
            fs.mkdirSync(dir, { recursive: true });
            const archivos = [];
            const jpgs = [];
            for (const s of r.slides) {
                const got = JSON.parse(await b.evaluate(`JSON.stringify(window.__atelierOut[${s.i}])`));
                const base = `${String(s.i + 1).padStart(2, '0')}-${s.role}`;
                if (got.png) { fs.writeFileSync(path.join(dir, base + '.png'), Buffer.from(got.png, 'base64')); archivos.push(base + '.png'); }
                if (got.jpg) { const buf = Buffer.from(got.jpg, 'base64'); fs.writeFileSync(path.join(dir, base + '.jpg'), buf); archivos.push(base + '.jpg'); jpgs.push({ name: s.role, buffer: buf, altText: '' }); }
            }
            fs.writeFileSync(path.join(dir, 'proyecto.json'), r.proyecto, 'utf8');
            const fuentes = [...new Set([...p.fuentes, ...r.fuentesDetectadas])];
            fs.writeFileSync(path.join(dir, 'fuentes.txt'), fuentes.length ? fuentes.join('\n') + '\n' : 'Sin fuentes declaradas.\n', 'utf8');
            if (p.leyenda) fs.writeFileSync(path.join(dir, 'leyenda.txt'), p.leyenda + '\n', 'utf8');
            let borrador = null;
            if (args.borrador_instagram && jpgs.length && deps.saveDraft) {
                borrador = deps.saveDraft({ mode: jpgs.length >= 2 ? 'carousel' : 'single', title: p.titulo, caption: p.leyenda, slides: jpgs });
            }
            results.push({
                id: p.id, ok: true, carpeta: dir, archivos: archivos.concat(['proyecto.json', 'fuentes.txt'].concat(p.leyenda ? ['leyenda.txt'] : [])),
                placas: r.placas, formato: FORMATOS[p.formato], propuesta: r.propuesta, escuela: r.escuela,
                calidad: r.calidad, avisos: r.aviso, sugerenciaTamano: r.sugerenciaTamano, fuentes,
                borradorInstagram: borrador ? { id: borrador.id, dir: borrador.dir } : null,
                segundos: Math.round((Date.now() - t0) / 100) / 10
            });
        }
    } finally {
        b.close();
    }
    return { ok: results.every(r => r.ok), carpeta: outDir, piezas: results };
}

module.exports = { crearPiezas, normalizePiece, resolveOutDir, atelierRenderPiece, FORMATOS, CAMPOS_DIRECCION, DEFAULT_OUT };
