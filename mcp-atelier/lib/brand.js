'use strict';

// Kit de marca: se define una vez y se aplica a todas las piezas (estilo, nombre en cabecera, firma y hashtags de la leyenda).
const fs = require('node:fs');
const path = require('node:path');

const REPO = path.resolve(__dirname, '..', '..');
const BRAND_FILE = process.env.ATELIER_BRAND_FILE ? path.resolve(process.env.ATELIER_BRAND_FILE) : path.join(REPO, 'marca.json');

const ENUMS = {
    escuela: ['modular', 'vandegraaf', 'asymmetric_column', 'constructivist', 'brutalist', 'collage', 'streetwear', 'riot', 'brockmann'],
    tipografia: ['swiss', 'highcontrast', 'classic', 'avant', 'editorial', 'brutalist', 'brutalist_exp', 'hybrid_max'],
    papel: ['white', 'cream', 'blush', 'sage', 'black', 'navy'],
    densidad: ['airy', 'balanced', 'dense', 'monumental'],
    capitular: ['auto', 'none', '2line', '3line', 'box', 'leadin']
};

/** Valida y limpia una marca: solo conserva campos conocidos y con valores válidos. */
function sanitizeBrand(raw) {
    const b = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    if (b.nombre) out.nombre = String(b.nombre).trim().slice(0, 40);
    if (b.handle) out.handle = String(b.handle).trim().replace(/^@?/, '@').replace(/[^@\w.]/g, '').slice(0, 31);
    if (b.acento !== undefined) {
        if (!/^#[0-9a-f]{6}$/i.test(String(b.acento))) throw new Error('«marca.acento» debe ser un color #rrggbb.');
        out.acento = String(b.acento).toLowerCase();
    }
    for (const k of ['dorado', 'cian']) {
        if (b[k] === undefined) continue;
        if (!/^#[0-9a-f]{6}$/i.test(String(b[k]))) throw new Error(`«marca.${k}» debe ser un color #rrggbb.`);
        out[k] = String(b[k]).toLowerCase();
    }
    for (const k of Object.keys(ENUMS)) {
        if (b[k] === undefined) continue;
        if (!ENUMS[k].includes(String(b[k]))) throw new Error(`«marca.${k}» debe ser uno de: ${ENUMS[k].join(', ')}.`);
        out[k] = String(b[k]);
    }
    // «kit»: usar los activos de kit-marca/ (logo [K] como sello y esquinas de corchete en las placas con collage).
    if (b.kit !== undefined) out.kit = b.kit === true;
    if (b.fotos !== undefined) out.fotos = b.fotos === 'banco' ? 'banco' : 'abstracto';
    if (b.firma_leyenda) out.firma_leyenda = String(b.firma_leyenda).slice(0, 300);
    if (Array.isArray(b.hashtags)) out.hashtags = b.hashtags.map(h => String(h).trim().replace(/^#?/, '#').replace(/[^#\wáéíóúüñÁÉÍÓÚÜÑ]/g, '')).filter(h => h.length > 1).slice(0, 12);
    return out;
}

function loadBrand(file = BRAND_FILE) {
    try { return sanitizeBrand(JSON.parse(fs.readFileSync(file, 'utf8'))); } catch (e) { return null; }
}

function saveBrand(raw, file = BRAND_FILE) {
    const brand = sanitizeBrand(raw);
    fs.writeFileSync(file, JSON.stringify(brand, null, 2) + '\n', 'utf8');
    return brand;
}

/** Marca → valores por defecto de dirección de arte (lo que la pieza o la llamada digan explícitamente gana). */
function brandToDireccion(brand) {
    const d = {};
    if (!brand) return d;
    for (const k of ['escuela', 'tipografia', 'papel', 'acento', 'densidad', 'capitular']) if (brand[k]) d[k] = brand[k];
    return d;
}

/** Añade la firma y los hashtags de la marca a la leyenda, sin duplicarlos. */
function applyCaption(leyenda, brand) {
    if (!brand) return leyenda;
    let text = String(leyenda || '').trim();
    const extra = [];
    if (brand.firma_leyenda && !text.includes(brand.firma_leyenda)) extra.push(brand.firma_leyenda);
    const tags = (brand.hashtags || []).filter(h => !text.toLowerCase().includes(h.toLowerCase()));
    if (tags.length) extra.push(tags.join(' '));
    if (extra.length) text = (text ? text + '\n\n' : '') + extra.join('\n\n');
    return text.slice(0, 2200);
}

module.exports = { BRAND_FILE, sanitizeBrand, loadBrand, saveBrand, brandToDireccion, applyCaption };
