const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { sanitizeBlockStyle, sanitizeProject, extractDesign, sanitizeDesign, BLOCK_FONTS, TEXT_ALIGNS } = require('../js/lib/project.js');

const ctx = { paperFormats: ['a4'], gridFamilies: ['modular'], themes: ['architecture'], paperTones: ['white'] };
const quiet = () => {};

test('sanitizeBlockStyle conserva los ajustes válidos y redondea', () => {
    assert.deepEqual(sanitizeBlockStyle({ tracking: 0.0123456, wordSpacing: -0.02, font: 'inter', align: 'justify', hyphens: false, balance: true }, quiet),
        { tracking: 0.012, wordSpacing: -0.02, font: 'inter', align: 'justify', hyphens: false, balance: true });
});

test('sanitizeBlockStyle descarta lo inválido, avisa y no copia claves desconocidas', () => {
    const warnings = [];
    const out = sanitizeBlockStyle({ tracking: 5, wordSpacing: 'mucho', font: 'comic sans', align: 'diagonal', hyphens: 'sí', balance: 1, extra: 'x', __proto__: { a: 1 } }, (m) => warnings.push(m));
    assert.equal(out, null);
    assert.ok(warnings.length >= 5);
    assert.deepEqual(sanitizeBlockStyle({ tracking: 0.01, extra: 'x' }, quiet), { tracking: 0.01 });
    assert.equal(sanitizeBlockStyle('texto', quiet), null);
    assert.equal(sanitizeBlockStyle({}, quiet), null);
});

test('sanitizeBlockStyle y sanitizeProject aceptan las 7 alineaciones editoriales', () => {
    assert.equal(TEXT_ALIGNS.length, 7);
    for (const align of TEXT_ALIGNS) {
        assert.deepEqual(sanitizeBlockStyle({ align }, quiet), { align });
        const r = sanitizeProject({ bodyAlign: align }, ctx);
        assert.equal(r.state.bodyAlign, align);
    }
});

test('sanitizeBlockStyle respeta los rangos', () => {
    assert.deepEqual(sanitizeBlockStyle({ tracking: -0.08, wordSpacing: 0.15 }, quiet), { tracking: -0.08, wordSpacing: 0.15 });
    assert.equal(sanitizeBlockStyle({ tracking: -0.09 }, quiet), null);
    assert.equal(sanitizeBlockStyle({ wordSpacing: 0.16 }, quiet), null);
    assert.equal(sanitizeBlockStyle({ tracking: NaN }, quiet), null);
});

test('sanitizeProject conserva el estilo de un módulo y lo valida dentro del módulo', () => {
    const r = sanitizeProject({ modules: { body1: { text: 'hola', style: { tracking: 0.02, font: 'syne' } }, headline: { text: 'x', style: { font: 'nope' } } } }, ctx);
    assert.deepEqual(r.state.modules.body1.style, { tracking: 0.02, font: 'syne' });
    assert.equal(r.state.modules.headline.style, undefined);
    assert.ok(r.warnings.some(w => /headline\.style\.font/.test(w)));
});

test('las tipografías admitidas coinciden con las que ofrece la interfaz y con las que incrusta el PDF', () => {
    const sandbox = vm.createContext({});
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js/data/layouts.js'), 'utf8') + '\n;this.C = BLOCK_FONT_CHOICES;', sandbox);
    const choices = JSON.parse(JSON.stringify(sandbox.C));
    assert.deepEqual(choices.map(c => c.id).sort(), [...BLOCK_FONTS].sort());
    const { pickFontFace } = require('../js/lib/pdf-utils.js');
    for (const c of choices) assert.ok(pickFontFace(c.css, 400, 'normal'), c.id + ' sin cara PDF');
    for (const c of choices) assert.match(c.css, /^'[^']+',/);
});

test('sanitizeBlockStyle valida bg, fg y pad', () => {
    assert.deepEqual(sanitizeBlockStyle({ bg: '#112233', fg: '#fff', pad: 8 }, quiet),
        { bg: '#112233', fg: '#ffffff', pad: 8 });
    assert.equal(sanitizeBlockStyle({ bg: 'red', fg: '12345', pad: 99 }, quiet), null);
});

test('sanitizeBlockStyle valida tamaño, interlineado, peso, flags, transform, radio y borde', () => {
    assert.deepEqual(
        sanitizeBlockStyle({
            size: 23.7,
            lineHeight: 1.346,
            weight: 700,
            italic: true,
            underline: true,
            strike: false,
            transform: 'uppercase',
            radius: 6,
            border: true
        }, quiet),
        {
            size: 23.5,
            lineHeight: 1.35,
            weight: 700,
            italic: true,
            underline: true,
            strike: false,
            transform: 'uppercase',
            radius: 6,
            border: true
        }
    );
    assert.equal(sanitizeBlockStyle({ size: 2 }, quiet), null);
    assert.equal(sanitizeBlockStyle({ size: 120 }, quiet), null);
    assert.equal(sanitizeBlockStyle({ lineHeight: 0.4 }, quiet), null);
    assert.equal(sanitizeBlockStyle({ lineHeight: 3.1 }, quiet), null);
    assert.equal(sanitizeBlockStyle({ weight: 450 }, quiet), null);
    assert.equal(sanitizeBlockStyle({ transform: 'small-caps' }, quiet), null);
    assert.equal(sanitizeBlockStyle({ radius: 24 }, quiet), null);
    assert.equal(sanitizeBlockStyle({ italic: 'si', underline: 1, strike: 'no', border: 'yes' }, quiet), null);
});

test('sanitizeProject valida crop, customPaperBg y magazine', () => {
    const r = sanitizeProject({
        customPaperBg: '#e8e0d5',
        modules: {
            heroImg: { crop: { x: 25, y: 80, zoom: 1.75 } },
            secondaryImg: { crop: { x: 50, y: 50, zoom: 1 } }
        },
        magazine: { count: 8, spread: 2, saved: { viewMode: 'spread' }, pages: [{ currentTemplateIndex: 1 }] }
    }, ctx);
    assert.equal(r.ok, true);
    assert.equal(r.state.customPaperBg, '#e8e0d5');
    assert.deepEqual(r.state.modules.heroImg.crop, { x: 25, y: 80, zoom: 1.75 });
    assert.equal(r.state.modules.secondaryImg.crop, undefined, 'crop neutro (50,50,1) se omite');
    assert.equal(r.state.magazine.count, 8);
    assert.equal(r.state.magazine.spread, 2);
    assert.equal(r.state.magazine.pages.length, 8);

    const d = extractDesign({ gridFamily: 'modular', customPaperBg: '#101010', extra: 1 });
    assert.equal(d.customPaperBg, '#101010');
    assert.equal(sanitizeDesign(d, ctx).design.customPaperBg, '#101010');
});

test('sanitizeProject rechaza magazine simultáneo con zine y valida pageCount de revista (2..16)', () => {
    const both = sanitizeProject({ zine: { cur: 0 }, magazine: { count: 8 } }, ctx);
    assert.ok(both.state.zine);
    assert.equal(both.state.magazine, undefined);
    const mag9 = sanitizeProject({ magazine: { count: 9, spread: 4 } }, ctx);
    assert.equal(mag9.state.magazine.count, 9);
    assert.equal(mag9.state.magazine.spread, 4);
    assert.equal(mag9.state.magazine.pages.length, 9);
    const badCount = sanitizeProject({ magazine: { count: 1, spread: 99 } }, ctx);
    assert.equal(badCount.state.magazine.count, 4);
    assert.equal(badCount.state.magazine.spread, 0);
    const tooMany = sanitizeProject({ magazine: { count: 17, spread: 2 } }, ctx);
    assert.equal(tooMany.state.magazine.count, 4);
});

test('sanitizeProject valida fieldStyles por subcampo editable y descarta los inválidos', () => {
    const r = sanitizeProject({
        modules: {
            masthead: {
                pub: 'PUNTO',
                meta: 'CRÍTICA\nDOS',
                fieldStyles: {
                    meta: { size: 14, fg: '#ef4444', italic: true, align: 'left' },
                    pub: { weight: 900, font: 'syne' },
                    url: { size: 12 },
                    inexistente: { size: 12 }
                }
            },
            headline: {
                text: 'A\nB',
                fieldStyles: 'no-es-objeto'
            },
            heroImg: {
                fieldStyles: {
                    url: { size: 10 },
                    caption: { size: 11, align: 'center' }
                }
            }
        }
    }, ctx);
    assert.equal(r.ok, true);
    assert.deepEqual(r.state.modules.masthead.fieldStyles, {
        meta: { size: 14, fg: '#ef4444', italic: true, align: 'left' },
        pub: { weight: 900, font: 'syne' }
    });
    assert.equal(r.state.modules.masthead.meta, 'CRÍTICA\nDOS');
    assert.equal(r.state.modules.headline.fieldStyles, undefined);
    assert.deepEqual(r.state.modules.heroImg.fieldStyles, {
        caption: { size: 11, align: 'center' }
    });
    assert.ok(r.warnings.some(w => /masthead\.fieldStyles\.url/.test(w)));
    assert.ok(r.warnings.some(w => /masthead\.fieldStyles\.inexistente/.test(w)));
    assert.ok(r.warnings.some(w => /heroImg\.fieldStyles\.url/.test(w)));
});
