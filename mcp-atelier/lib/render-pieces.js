'use strict';

// Compone y exporta piezas de Redes con la propia aplicación en Chrome sin pantalla (la misma que usas a mano),
// de modo que lo que sale es exactamente lo que saldría del editor: mismo motor, mismo revisor, mismo exportador.
const fs = require('node:fs');
const path = require('node:path');
const { buildVerification, renderReviewHtml } = require('./verify.js');
const { measurePlate, plateWarnings } = require('./png-measure.js');
const brandLib = require('./brand.js');
const figurasLib = require('./figuras.js');
const collageLib = require('./collage.js');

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

const IMG_TYPES = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const MAX_IMG_BYTES = 6 * 1024 * 1024;
const TRATAMIENTOS = ['ninguno', 'bn', 'duotono', 'trama', 'grano', 'alterno'];

/** Imágenes propias de una pieza: archivos locales png/jpg/webp (≤ 6 MB, máx. 6) que sustituyen a las fotos del banco. */
function loadImages(list, i, max = 6) {
    if (!list) return { urls: [], creditos: [] };
    if (!Array.isArray(list) || list.length > max) throw new Error(`Pieza ${i + 1}: «imagenes» admite hasta ${max} archivos.`);
    const urls = [], creditos = [];
    const baseDir = process.env.ATELIER_IMAGES_DIR ? path.resolve(process.env.ATELIER_IMAGES_DIR) : null;
    for (const it of list) {
        const item = typeof it === 'string' ? { ruta: it } : (it || {});
        const file = path.resolve(String(item.ruta || ''));
        const mime = IMG_TYPES[path.extname(file).toLowerCase()];
        if (!mime) throw new Error(`Pieza ${i + 1}: la imagen debe ser png, jpg o webp (${item.ruta}).`);
        if (baseDir && file !== baseDir && !file.startsWith(baseDir + path.sep)) throw new Error(`Pieza ${i + 1}: la imagen debe estar dentro de ATELIER_IMAGES_DIR.`);
        let st; try { st = fs.statSync(file); } catch (e) { throw new Error(`Pieza ${i + 1}: no existe la imagen ${item.ruta}.`); }
        if (!st.isFile() || st.size > MAX_IMG_BYTES) throw new Error(`Pieza ${i + 1}: la imagen debe ser un archivo de hasta 6 MB (${item.ruta}).`);
        urls.push(`data:${mime};base64,${fs.readFileSync(file).toString('base64')}`);
        creditos.push(`Imagen: ${[item.credito || path.basename(file), item.licencia].filter(Boolean).join(' — ')}`);
    }
    return { urls, creditos };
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
    // «Visual primero»: una imagen por placa (hasta 10) y el texto largo va a la leyenda del post, no a la placa.
    const visual = p.visual === true || (p.visual === undefined && defaults.visual === true);
    // Las imágenes propias van tal cual (a color): el filtro de fotos del estilo las dejaba en gris. El tratamiento se pide con «tratamiento».
    if (visual && !Object.assign({}, defaults.direccion, p.direccion).fotos) direccion.imageFilter = 'normal';
    const imgs = loadImages(p.imagenes, i, visual ? 10 : 6);
    const tratamiento = TRATAMIENTOS.includes(p.tratamiento) ? p.tratamiento : (TRATAMIENTOS.includes(defaults.tratamiento) ? defaults.tratamiento : 'ninguno');
    const respaldo = Array.isArray(p.respaldo) ? p.respaldo.slice(0, 60) : [];
    const leyenda = brandLib.applyCaption(String(p.leyenda || (visual ? texto : '')), defaults.marca);
    const figura = figurasLib.IDS.includes(p.figura) ? p.figura : null;
    const collage = collageLib.MODOS.includes(p.collage) ? p.collage : (collageLib.MODOS.includes(defaults.collage) ? defaults.collage : 'no');
    const marco = collageLib.MARCOS.includes(p.marco) ? p.marco : (collageLib.MARCOS.includes(defaults.marco) ? defaults.marco : 'ninguno');
    // Color de apoyo según el pilar (kit de marca): obra → dorado, herramienta → cian, proceso → solo el acento.
    const pilar = ['obra', 'herramienta', 'proceso'].includes(p.pilar) ? p.pilar : null;
    const apoyo = (defaults.marca && pilar && ({ obra: defaults.marca.dorado, herramienta: defaults.marca.cian })[pilar]) || null;
    const planCollage = collageLib.planCollage(placas, { marco, modo: collage, semilla: parseInt(p.semilla, 10) || 0 });
    let logoKit = null;
    if (defaults.marca && defaults.marca.kit) { try { logoKit = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'kit-marca', 'fuente', 'logo.json'), 'utf8')); } catch (e) { logoKit = null; } }
    const cabecera = (defaults.marca && defaults.marca.nombre) || null;
    const pie = (defaults.marca && defaults.marca.handle) || null;
    const portada = p.portada === 'banda' ? 'banda' : null;
    return { portada, logoKit, cabecera, pie, pilar, apoyo, planCollage, collage, marco, visual, tratamiento, figura, motivos: figurasLib.MOTIVOS, motivoPieza: figurasLib.elegirMotivo(titulo) || figurasLib.elegirMotivo(texto), id, titulo, tema: (defaults.marca && defaults.marca.nombre) || titulo, imagenes: imgs.urls, creditosImagenes: imgs.creditos, respaldo, texto, formato, placas, flujo: ['placas', 'continuo'].includes(p.flujo) ? p.flujo : 'auto', propuesta: p.propuesta === undefined || p.propuesta === null ? null : (/^\d+$/.test(String(p.propuesta).trim()) ? parseInt(p.propuesta, 10) : String(p.propuesta).trim().slice(0, 60)), semilla: parseInt(p.semilla, 10) || 0, direccion, fotos: p.fotos === 'banco' ? 'banco' : (p.fotos === 'abstracto' ? 'abstracto' : (defaults.fotos === 'banco' ? 'banco' : 'abstracto')), fuentes: Array.isArray(p.fuentes) ? p.fuentes.map(String).slice(0, 12) : [], leyenda: leyenda.slice(0, 2200) };
}

// ---- Código que corre DENTRO de la página (se serializa: no puede usar nada de Node) ------------------------------
async function atelierRenderPiece(p, fmts) {
    const wait = (ms) => new Promise(r => setTimeout(r, ms));
    const set = (id, v) => { const el = document.getElementById(id); if (!el) throw new Error('Falta #' + id); el.value = v; };
    openArtDirectionModal();
    adState.anthology = null;
    adState.variantSeed = p.semilla || 0;
    adState.compSeed = p.composicion === undefined || p.composicion === null ? null : p.composicion;
    set('ad-title', p.titulo); set('ad-topic', p.tema || p.titulo); set('ad-raw-text', p.texto);
    set('ad-mode', 'social'); syncAdFormatToMode('social');
    set('ad-format', p.formato); adState.formatTouched = true;
    set('ad-pages', String(p.placas));
    runContentAnalysis({ silent: true });
    await wait(300);
    // «Una idea por placa»: si los párrafos del texto casan con el número de placas, cada párrafo es una placa (titular = su primera frase).
    // flujo:'continuo' fuerza el reparto de un artículo largo; flujo:'placas' lo fuerza al revés.
    {
        const an = adState.analysis;
        const shown = [an.title, an.subtitle].map(x => String(x || '').replace(/\s+/g, ' ').trim());
        const cuerpo = (an.sections || []).filter(x => !shown.includes(String(x).replace(/\s+/g, ' ').trim())).length;
        const casa = p.placas > 1 && cuerpo >= (p.placas - 1) * 0.7 && cuerpo <= (p.placas - 1) * 1.3;
        an.perSlide = p.flujo === 'placas' || (p.flujo !== 'continuo' && casa);
        // «Visual primero»: imagen a sangre y titular corto en cada placa; el párrafo largo va a la leyenda. Siempre una idea por placa.
        an.visual = p.visual === true;
        an.visualCoverBand = an.visual && ((p.marco && p.marco !== 'ninguno') || p.portada === 'banda');
        if (an.visual) an.perSlide = true;
    }
    let idx = p.propuesta;
    // También se puede pedir por nombre («Editorial Suizo»): el orden de las propuestas cambia con el texto.
    if (typeof idx === 'string') idx = adState.proposals.findIndex(x => String(x.name).toLowerCase() === idx.toLowerCase());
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
    // Identidad en el marco de la placa: cabecera = nombre de la marca y pie = su handle (no los rótulos internos del motor).
    state.social.footerLabel = p.pie || ''; // no heredar el pie de la pieza anterior
    if (p.cabecera || p.pie) {
        if (p.cabecera) for (const page of bankPageKeys()) { const m = pageData(page).modules.masthead; if (m) m.pub = p.cabecera; }
        saveStateToLocalStorage();
        renderA4Page();
        await wait(300);
    }
    // Las fotos del banco no tienen relación con el tema de la pieza: por defecto se sustituyen por composiciones geométricas
    // en el color de acento (neutras y coherentes con un estilo suizo). Con fotos:'banco' se dejan las del banco.
    if (p.imagenes && p.imagenes.length) {
        // Tratamientos de imagen sobre el lienzo (sin IA): dan una misma mano a fotos de orígenes distintos.
        const acento = (cur && cur.palette && cur.palette.accentColor) || '#2563eb';
        const cargar = (src) => new Promise((ok, ko) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ko(new Error('imagen ilegible')); im.src = src; });
        const rgb = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); const v = m ? parseInt(m[1], 16) : 0x2563eb; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
        const tratar = async (src, modo) => {
            if (!modo || modo === 'ninguno') return src;
            const im = await cargar(src);
            const esc = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
            const w = Math.round(im.naturalWidth * esc), h = Math.round(im.naturalHeight * esc);
            const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
            const g = cv.getContext('2d'); g.drawImage(im, 0, 0, w, h);
            const dat = g.getImageData(0, 0, w, h), px = dat.data, ac = rgb(acento);
            const INKC = [14, 14, 16], PAPERC = [244, 242, 236];
            const lum = (i) => 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
            const pon = (i, c) => { px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2]; };
            const mezcla = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
            if (modo === 'bn' || modo === 'grano') {
                for (let i = 0; i < px.length; i += 4) {
                    let v = (lum(i) - 128) * 1.25 + 128;
                    if (modo === 'grano') v += (Math.random() - 0.5) * 46;
                    v = Math.max(0, Math.min(255, v)); pon(i, [v, v, v]);
                }
            } else if (modo === 'duotono') {
                // Sombras negras, medios en el acento, luces en papel: tres tintas como en un cartel serigrafiado.
                for (let i = 0; i < px.length; i += 4) {
                    const t = Math.max(0, Math.min(1, (lum(i) / 255 - 0.08) / 0.84));
                    pon(i, t < 0.5 ? mezcla(INKC, ac, t * 2) : mezcla(ac, PAPERC, (t - 0.5) * 2));
                }
            } else if (modo === 'trama') {
                // Semitono: puntos negros sobre papel; más grandes donde la imagen es oscura.
                const celda = Math.max(7, Math.round(Math.max(w, h) / 150));
                const cv2 = document.createElement('canvas'); cv2.width = w; cv2.height = h;
                const g2 = cv2.getContext('2d'); g2.fillStyle = 'rgb(' + PAPERC.join(',') + ')'; g2.fillRect(0, 0, w, h);
                g2.fillStyle = 'rgb(' + INKC.join(',') + ')';
                for (let y = 0; y < h; y += celda) for (let x = 0; x < w; x += celda) {
                    const i = (Math.min(h - 1, y + (celda >> 1)) * w + Math.min(w - 1, x + (celda >> 1))) * 4;
                    const osc = 1 - Math.max(0, Math.min(1, (lum(i) / 255 - 0.05) / 0.9));
                    const r = Math.sqrt(osc) * celda * 0.72;
                    if (r > 0.6) { g2.beginPath(); g2.arc(x + celda / 2, y + celda / 2, r, 0, Math.PI * 2); g2.fill(); }
                }
                return cv2.toDataURL('image/jpeg', 0.9);
            }
            g.putImageData(dat, 0, 0);
            return cv.toDataURL('image/jpeg', 0.9);
        };
        const modoDe = (k) => p.tratamiento === 'alterno' ? ['duotono', 'bn', 'trama'][k % 3] : (p.tratamiento || 'ninguno');
        const tratadas = {};
        const destinos = [];
        for (const page of bankPageKeys()) {
            for (const key of PHOTO_KEYS) {
                const mod = pageData(page).modules[key];
                if (!mod || mod.locked || !(isReplaceablePhoto(mod) || mod.figuraAtelier)) continue;
                if (p.visual && !((pageData(page).currentSlots || {})[key])) continue; // la imagen es de una caja visible de esa placa
                destinos.push(mod);
            }
        }
        // Una imagen por destino (se repiten en orden si faltan), con su tratamiento.
        const fuentes = [];
        for (let k = 0; k < destinos.length; k++) {
            const idxImg = k % p.imagenes.length, modo = modoDe(k);
            const clave = idxImg + '|' + modo;
            if (!(clave in tratadas)) tratadas[clave] = await tratar(p.imagenes[idxImg], modo);
            fuentes.push(tratadas[clave]);
        }
        // Collage: formas, tramas y marcos alrededor de la imagen (o una tira panorámica que cruza las placas).
        let finales = fuentes;
        if (p.collage && p.collage !== 'no' && window.__collage && fuentes.length) {
            finales = await window.__collage({ fuentes, plan: p.planCollage, acento, apoyo: p.apoyo, logo: p.logoKit, marcas: p.logoKit ? 'corchetes' : 'registro', panorama: p.collage === 'panorama', marco: p.marco, etiqueta: String((p.tema || 'KRON')).slice(0, 12).toUpperCase(), semilla: p.semilla || 0 });
        }
        destinos.forEach((mod, k) => {
            mod.url = finales[k];
            mod.figuraAtelier = true; // la portada conserva la imagen de la pieza anterior: así se puede volver a sustituir
            delete mod.bankId; delete mod.credit;
            mod.caption = '';
        });
        saveStateToLocalStorage();
        renderA4Page();
        if (typeof renderImageCredits === 'function') renderImageCredits();
        await wait(400);
    } else if (p.fotos !== 'banco') {
        const accent = (cur && cur.palette && cur.palette.accentColor) || '#2563eb';
        const INK = '#111', PAPER = '#f4f4f5';
        const fill = (g, c, x, y, w, h) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
        const disc = (g, c, x, y, r) => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); };
        const line = (g, c, w, x1, y1, x2, y2) => { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.moveTo(x1, y1); g.lineTo(x2, y2); g.stroke(); };
        // Un dibujo por motivo; cada uno cuenta de qué trata la placa (g, acento, inicial de la placa, inicial de la marca).
        const dibujos = {
            // La foto se recorta a cada caja (apaisada, vertical...): lo esencial vive en la zona central (x 350–1250, y 320–880)
            // y el resto es patrón que se puede cortar sin perder el sentido.
            reticula: (g, ac) => {
                const cw = 210, ch = 170, gap = 24;
                for (let r = -1; r < 7; r++) for (let c = -1; c < 8; c++) {
                    const x = c * (cw + gap) - 7, y = r * (ch + gap) + 30, k = (((c * 3 + r * 5) % 7) + 7) % 7;
                    if (k === 0) fill(g, ac, x, y, cw, ch); else if (k === 3) fill(g, INK, x, y, cw, ch); else { g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(x, y, cw, ch); }
                }
            },
            tipografia: (g, ac, letra) => {
                const base = 860;
                [base, base - 400, base - 540].forEach((y, i) => line(g, ac, i ? 4 : 8, 0, y, 1600, y));
                g.fillStyle = INK; g.font = '700 760px Helvetica, Arial, sans-serif'; g.textBaseline = 'alphabetic'; g.textAlign = 'center';
                g.fillText(letra || 'A', 800, base); g.textAlign = 'left';
                disc(g, ac, 1180, base - 70, 70);
            },
            ia: (g, ac) => {
                const capas = [[520, 2], [720, 4], [920, 5], [1120, 3], [1320, 1]].map(([x, k]) => Array.from({ length: k }, (_, i) => [x, 600 + (i - (k - 1) / 2) * 120]));
                for (let a = 0; a < capas.length - 1; a++) for (const p1 of capas[a]) for (const p2 of capas[a + 1]) line(g, INK, 3, p1[0], p1[1], p2[0], p2[1]);
                capas.forEach((cp, a) => cp.forEach((p, i) => disc(g, (a + i) % 3 === 0 ? ac : INK, p[0], p[1], a === 4 ? 78 : 34)));
                disc(g, PAPER, 1320, 600, 30);
            },
            proceso: (g, ac) => {
                const xs = [470, 690, 910, 1130], y = 560;
                line(g, INK, 10, 0, y, 1600, y);
                xs.forEach((x, i) => {
                    const r = 62 + i * 10;
                    disc(g, i === 3 ? ac : (i === 0 ? INK : PAPER), x, y, r);
                    if (i && i < 3) { g.strokeStyle = INK; g.lineWidth = 10; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.stroke(); }
                    fill(g, i === 3 ? INK : ac, x - 40, y + r + 50, 80, 20 + i * 38);
                });
            },
            jerarquia: (g, ac) => {
                [540, 380, 250, 150, 90].forEach((h, i) => fill(g, i === 0 ? ac : INK, 375 + i * 170, 880 - h, 140, h));
                fill(g, INK, 0, 880, 1600, 8);
            },
            color: (g, ac) => {
                const cols = [ac, INK, 'rgba(0,0,0,0)', ac, INK]; let x = 375;
                cols.forEach((c, i) => {
                    if (i === 2) { g.strokeStyle = INK; g.lineWidth = 4; g.strokeRect(x + 2, 322, 166, 556); }
                    else if (i === 3) { fill(g, ac, x, 320, 170, 560); g.globalAlpha = 0.5; fill(g, PAPER, x, 320, 170, 560); g.globalAlpha = 1; }
                    else fill(g, c, x, 320 + (i % 2) * 90, 170, 560 - (i % 2) * 90);
                    x += 170;
                });
                fill(g, ac, 0, 940, 1600, 12);
            },
            marca: (g, ac, letra, marca) => {
                disc(g, ac, 800, 600, 290); disc(g, PAPER, 800, 600, 225); disc(g, INK, 800, 600, 165);
                g.fillStyle = PAPER; g.font = '700 230px Helvetica, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
                g.fillText(marca || letra || 'K', 800, 615); g.textAlign = 'left';
                fill(g, ac, 1240, 170, 140, 140); fill(g, INK, 220, 890, 140, 140);
            },
            texto: (g, ac) => {
                const anchos = [800, 740, 800, 560, 780, 700, 800, 420];
                anchos.forEach((w, i) => { const y = 330 + i * 70; fill(g, i === 3 ? ac : INK, 400, y, w, 22); fill(g, ac, 350, y, 16, 22); });
                fill(g, ac, 400, 920, 240, 12);
            },
            base: [
                (g, ac) => { disc(g, ac, 520, 600, 430); fill(g, INK, 980, 170, 450, 860); },
                (g, ac) => { fill(g, ac, 0, 0, 760, 1200); disc(g, INK, 1080, 600, 330); },
                (g, ac) => { fill(g, INK, 140, 140, 1320, 120); fill(g, ac, 140, 330, 780, 730); fill(g, INK, 1010, 330, 450, 730); }
            ]
        };
        const motivoDe = (txt) => {
            const t = String(txt || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
            let best = null, bestN = 0;
            for (const m of p.motivos || []) { const c = (t.match(new RegExp(m.re, 'g')) || []).length; if (c > bestN) { best = m.id; bestN = c; } }
            return best;
        };
        const cache = {};
        const figura = (motivo, letra, espejo, k) => {
            const id = (motivo || 'base') + '|' + (motivo === 'tipografia' || motivo === 'marca' ? letra : '') + '|' + (espejo ? 1 : 0) + '|' + (motivo ? '' : k % 3);
            if (cache[id]) return cache[id];
            const cv = document.createElement('canvas'); cv.width = 1600; cv.height = 1200;
            const g = cv.getContext('2d'); g.fillStyle = PAPER; g.fillRect(0, 0, 1600, 1200);
            // El espejo da variedad entre placas, salvo en los motivos con una letra (saldría al revés).
            if (espejo && motivo !== 'tipografia' && motivo !== 'marca') { g.translate(1600, 0); g.scale(-1, 1); }
            const dibujo = motivo ? dibujos[motivo] : dibujos.base[k % 3];
            dibujo(g, accent, letra, (p.tema || '').trim().charAt(0).toUpperCase());
            return (cache[id] = cv.toDataURL('image/jpeg', 0.92));
        };
        let n = 0;
        const usados = [];
        for (const page of bankPageKeys()) {
            const m = pageData(page).modules;
            const titular = String((m.headline && m.headline.text) || '');
            const letra = (titular.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/) || ['A'])[0].toUpperCase();
            // Solo el texto que se ve en la placa: la bajada, la cita y el colofón de plantilla hablan de retículas aunque no se muestren.
            // «Visible» = módulos con caja en la placa (en la portada el texto lateral es la bajada, no el cuerpo).
            const enPlaca = pageData(page).currentSlots || {};
            const visible = titular + ' ' + titular + ' ' + ['deck', 'body1', 'quote'].filter(k => enPlaca[k] && m[k]).map(k => String(m[k].text || '')).join(' ');
            const motivo = p.figura || motivoDe(visible) || p.motivoPieza || null;
            for (const key of PHOTO_KEYS) {
                const mod = m[key];
                if (!mod || mod.locked || !(isReplaceablePhoto(mod) || mod.figuraAtelier)) continue;
                mod.url = figura(motivo, letra, n % 2 === 1, n);
                usados.push((motivo || 'base') + ' <= ' + visible.slice(0, 90));
                n++;
                delete mod.bankId; delete mod.credit;
                mod.figuraAtelier = true; // la portada conserva la figura de la pieza anterior: así se puede volver a sustituir
                mod.caption = '';
            }
        }
        window.__atelierFiguras = usados;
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
    // «Visual primero»: se mide cuánto de cada placa es imagen y cuántas palabras tiene el titular.
    let visual = null;
    if (p.visual) {
        const paginas = bankPageKeys().map(pg => ({ slots: pageData(pg).currentSlots || {}, head: String(((pageData(pg).modules || {}).headline || {}).text || '') }));
        let cols = 1, rows = 1;
        paginas.forEach(pg => Object.values(pg.slots).forEach(s => { cols = Math.max(cols, s.c + s.cs - 1); rows = Math.max(rows, s.r + s.rs - 1); }));
        const imagenPct = paginas.map(pg => (pg.slots.heroImg ? Math.round(100 * (pg.slots.heroImg.cs * pg.slots.heroImg.rs) / (cols * rows)) : 0));
        const palabras = paginas.map(pg => (pg.head.trim() ? pg.head.trim().split(/\s+/).length : 0));
        visual = { imagenPct, palabras, imagenMedia: Math.round(imagenPct.reduce((a, b) => a + b, 0) / Math.max(1, imagenPct.length)) };
        if (!(p.imagenes && p.imagenes.length)) aviso.push('Modo visual sin imágenes propias: se usan figuras vectoriales. Pasa «imagenes» con tus fotos o letterings para que la placa sea de verdad visual.');
        if (visual.imagenMedia < 60) aviso.push(`Modo visual: la imagen ocupa solo el ${visual.imagenMedia} % de las placas (mínimo 60 %).`);
        const largos = palabras.map((n, i) => ({ n, i })).filter(x => x.n > 9);
        if (largos.length) aviso.push(`Modo visual: titular de más de 9 palabras en la placa ${largos.map(x => x.i + 1).join(', ')}.`);
    }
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
        visual,
        sobrante,
        aviso,
        calidad: { puntaje: review.score, correcciones: adState.fixLog ? adState.fixLog.applied : 0, pendientes: (review.fixes || []).filter(f => !f.auto).slice(0, 6).map(f => ({ pagina: f.page, aviso: f.label })) },
        fuentesDetectadas: (adState.analysis.cleanup && adState.analysis.cleanup.sources) || [],
        sugerenciaTamano: adState.sizeHint ? adState.sizeHint.options.slice(0, 2).map(o => o.label) : [],
        // El proyecto puede pesar varios MB (imágenes embebidas): se deja en la página y Node lo trae en trozos.
        proyectoEnPagina: (window.__atelierProyecto = JSON.stringify({ generator: 'Atelier Modular Editorial Layout Engine', version: '3.0', date: new Date().toISOString(), state: buildPayload() }), true)
    };
}

async function crearPiezas(args, deps = {}) {
    const rawPieces = Array.isArray(args.piezas) ? args.piezas : [];
    if (!rawPieces.length) throw new Error('«piezas» debe traer al menos una pieza.');
    if (rawPieces.length > 14) throw new Error('Máximo 14 piezas por llamada (usa varias llamadas para más).');
    // Marca: la de la llamada, o la guardada en marca.json; lo que la llamada o la pieza digan explícitamente gana.
    const marca = args.marca ? brandLib.sanitizeBrand(args.marca) : (deps.marca !== undefined ? deps.marca : brandLib.loadBrand());
    const defaults = { formato: args.formato, placas: args.placas, direccion: Object.assign({ capitular: 'none' }, brandLib.brandToDireccion(marca), args.direccion), fotos: args.fotos || (marca && marca.fotos), visual: args.visual === true ? true : undefined, tratamiento: args.tratamiento, collage: args.collage, marco: args.marco, marca };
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
    const review = [];
    // El PNG se captura siempre: con él se mide la placa real aunque se pida solo JPG.
    const pageFmts = { png: true, jpg: fmts.jpg };
    try {
        await b.goto(deps.appUrl || cdp.APP_URL);
        // Trae de la página un texto grande (PNG/JPG en base64, proyecto) en trozos: el WebSocket de Chrome no entrega de una vez mensajes de varios MB.
        const traer = async (expr) => {
            const len = await b.evaluate(`String(${expr} || '').length`);
            let out = '';
            for (let o = 0; o < len; o += 1000000) out += await b.evaluate(`String(${expr} || '').slice(${o}, ${o + 1000000})`);
            return out;
        };
        // Una pasada: compone la pieza con una semilla, saca cada placa y la mide. Devuelve también una penalización (menor = mejor).
        const pasada = async (p, semilla, composicion) => {
            let r;
            try {
                r = JSON.parse(await b.evaluate(`(async () => { window.__collage = (${collageLib.dibujarCollage.toString()}); return JSON.stringify(await (${atelierRenderPiece.toString()})(${JSON.stringify(Object.assign({}, p, { semilla, composicion }))}, ${JSON.stringify(pageFmts)})); })()`));
                if (r.ok) r.proyecto = await traer('window.__atelierProyecto');
            } catch (e) { r = { ok: false, error: e.message }; }
            if (!r.ok) return { r, penal: Infinity, semilla };
            const slides = [], medidas = [], blanco = [];
            for (const s of r.slides) {
                const got = { png: await traer(`window.__atelierOut[${s.i}].png`), jpg: await traer(`window.__atelierOut[${s.i}].jpg`) };
                const png = got.png ? Buffer.from(got.png, 'base64') : null;
                if (png) { try { const m = measurePlate(png); medidas.push(Object.assign({ placa: s.i + 1 }, m)); blanco.push(...plateWarnings(m, s.i + 1)); } catch (e) { /* sin medición de píxeles */ } }
                slides.push({ base: `${String(s.i + 1).padStart(2, '0')}-${s.role}`, role: s.role, png, jpg: got.jpg ? Buffer.from(got.jpg, 'base64') : null });
            }
            const sobran = (r.aviso || []).some(a => /Sobran/.test(a));
            // La semilla también cambia qué propuestas se ofrecen: si se pidió una por nombre y esta pasada cayó en otra, no vale (la marca no se negocia).
            const otra = typeof p.propuesta === 'string' && String(r.propuesta).toLowerCase() !== p.propuesta.toLowerCase();
            const penal = otra ? 1e6 : blanco.length * 10 + (sobran ? 15 : 0) + Math.max(0, 100 - ((r.calidad && r.calidad.puntaje) || 0));
            if (process.env.ATELIER_DEBUG) console.error('figuras', JSON.stringify(await b.evaluate('JSON.stringify(window.__atelierFiguras)')));
            if (process.env.ATELIER_DEBUG) console.error('pasada', p.id, 'comp', composicion, 'penal', penal, blanco.join(' / '), (r.aviso || []).join(' / '));
            return { r, slides, medidas, blanco, penal, semilla, composicion, sinDefectos: blanco.length === 0 && !sobran && !otra };
        };
        const intentosMax = Math.max(1, Math.min(8, parseInt(args.intentos, 10) || 6));
        for (const p of pieces) {
            const t0 = Date.now();
            // Autocorrección: si la medición de píxeles o el revisor detectan huecos o texto que sobra, se prueban otras semillas
            // (otra elección de plantillas) y se conserva la mejor. Con «intentos: 1» se desactiva.
            // Las candidatas varían la semilla de composición (otra elección de plantillas con la misma propuesta y la misma marca).
            const base = p.semilla || 0;
            let best = await pasada(p, base, null);
            let probadas = 1;
            while (best.r.ok && !best.sinDefectos && probadas < intentosMax) {
                const cand = await pasada(p, base, probadas);
                probadas++;
                if (cand.r.ok && cand.penal < best.penal) best = cand;
            }
            const r = best.r;
            if (!r.ok) { results.push({ id: p.id, ok: false, error: r.error }); continue; }
            const dir = path.join(outDir, p.id);
            fs.mkdirSync(dir, { recursive: true });
            const archivos = [];
            const jpgs = [];
            const { medidas, blanco } = best;
            for (const s of best.slides) {
                if (s.png && fmts.png) { fs.writeFileSync(path.join(dir, s.base + '.png'), s.png); archivos.push(s.base + '.png'); }
                if (s.jpg) { fs.writeFileSync(path.join(dir, s.base + '.jpg'), s.jpg); archivos.push(s.base + '.jpg'); jpgs.push({ name: s.role, buffer: s.jpg, altText: '' }); }
            }
            fs.writeFileSync(path.join(dir, 'proyecto.json'), r.proyecto, 'utf8');
            const fuentes = [...new Set([...p.fuentes, ...r.fuentesDetectadas])];
            const fuentesTxt = [...fuentes, ...p.creditosImagenes];
            fs.writeFileSync(path.join(dir, 'fuentes.txt'), fuentesTxt.length ? fuentesTxt.join('\n') + '\n' : 'Sin fuentes declaradas.\n', 'utf8');
            const verificacion = buildVerification(p.texto, p.respaldo);
            fs.writeFileSync(path.join(dir, 'verificacion.json'), JSON.stringify(verificacion, null, 2) + '\n', 'utf8');
            if (p.leyenda) fs.writeFileSync(path.join(dir, 'leyenda.txt'), p.leyenda + '\n', 'utf8');
            let borrador = null;
            if (args.borrador_instagram && jpgs.length && deps.saveDraft) {
                borrador = deps.saveDraft({ mode: jpgs.length >= 2 ? 'carousel' : 'single', title: p.titulo, caption: p.leyenda, slides: jpgs });
            }
            const listo = verificacion.completa && blanco.length === 0 && (r.calidad.puntaje || 0) >= 85 && !(r.aviso || []).some(a => /Sobran/.test(a));
            review.push({ id: p.id, titulo: p.titulo, placas: r.placas, visual: r.visual, propuesta: r.propuesta, calidad: r.calidad.puntaje, avisos: r.aviso, blanco, leyenda: p.leyenda, verificacion, listo, proyecto: (() => { try { return JSON.parse(r.proyecto); } catch (e) { return null; } })(), imagenes: archivos.filter(a => (fmts.png ? /\.png$/ : /\.jpg$/).test(a)) });
            results.push({
                id: p.id, ok: true, carpeta: dir, archivos: archivos.concat(['proyecto.json', 'fuentes.txt', 'verificacion.json'].concat(p.leyenda ? ['leyenda.txt'] : [])),
                verificacion: verificacion.resumen, listoParaPublicar: listo, medidas: medidas.map(m => ({ placa: m.placa, tinta: m.tinta, vacioInferior: m.vacioInferior })),
                placas: r.placas, formato: FORMATOS[p.formato], propuesta: r.propuesta, escuela: r.escuela,
                calidad: r.calidad, avisos: (r.aviso || []).concat(blanco), sugerenciaTamano: r.sugerenciaTamano, fuentes,
                borradorInstagram: borrador ? { id: borrador.id, dir: borrador.dir } : null,
                semilla: best.semilla, composicion: best.composicion === null ? undefined : best.composicion, intentos: probadas,
                segundos: Math.round((Date.now() - t0) / 100) / 10
            });
        }
    } finally {
        b.close();
    }
    let hoja = null;
    if (review.length) {
        hoja = path.join(outDir, 'revision.html');
        fs.writeFileSync(hoja, renderReviewHtml({ titulo: path.basename(outDir), fecha: new Date().toISOString().slice(0, 10), piezas: review, appUrl: process.env.ATELIER_URL || undefined }), 'utf8');
    }
    return { ok: results.every(r => r.ok), carpeta: outDir, hojaDeRevision: hoja, piezas: results };
}

module.exports = { crearPiezas, normalizePiece, resolveOutDir, atelierRenderPiece, FORMATOS, CAMPOS_DIRECCION, DEFAULT_OUT };
