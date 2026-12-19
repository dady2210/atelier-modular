'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fonts = require('../js/lib/fonts.js');
const { sanitizeProject, FONT_PAIRS } = require('../js/lib/project.js');

const CTX = {
    paperFormats: ['a4', 'a3', 'a4l'],
    gridFamilies: ['modular', 'riot', 'brockmann'],
    themes: ['architecture', 'music'],
    paperTones: ['white', 'black']
};

test('fonts: catálogo curado de 124 Google Fonts y 24 fuentes del sistema', () => {
    assert.ok(fonts.GOOGLE_FONTS_CATALOG.length >= 100);
    assert.equal(fonts.GOOGLE_FONTS_CATALOG.length, 124);
    assert.equal(fonts.SYSTEM_FONTS_CATALOG.length, 24);

    // No deben existir los nombres mal escritos antiguos
    assert.equal(fonts.findCatalogFont('Josephin Sans'), null);
    assert.ok(fonts.findCatalogFont('Josefin Sans'));
    assert.ok(fonts.findCatalogFont('Cormorant Infant'));

    for (const f of fonts.GOOGLE_FONTS_CATALOG) {
        assert.ok(fonts.isValidFontFamilyName(f.name), `nombre inválido: ${f.name}`);
        assert.ok(fonts.OFFLINE_FALLBACK_KEYS.includes(f.fallbackKey), `fallback inválido: ${f.fallbackKey}`);
    }
});

test('fonts: recommendFontsForTrend cubre las 8 tendencias y searchAllFonts incluye locales', () => {
    for (const trend of FONT_PAIRS) {
        const list = fonts.recommendFontsForTrend(trend, { limit: 40 });
        assert.ok(list.length >= 6, `tendencia ${trend} debe tener al menos 6 Google Fonts`);
        assert.ok(list.every(f => f.trends.includes(trend)));
    }
    const found = fonts.searchAllFonts('mi fuente', { source: 'system', localFonts: ['Mi Fuente Local', 'bad;font'] });
    assert.equal(found.length, 1);
    assert.equal(found[0].name, 'Mi Fuente Local');
    assert.equal(found[0].cat, 'local');
});

test('fonts: cssFontStackFor respeta el carácter en modo offline y rechaza inyección CSS', () => {
    const online = fonts.cssFontStackFor('Bodoni Moda', { offline: false });
    assert.match(online, /^'Bodoni Moda', /);
    assert.match(online, /Bodoni MT|Georgia/);

    const offlineSerif = fonts.cssFontStackFor('Bodoni Moda', { offline: true, isLoaded: false });
    assert.equal(offlineSerif.includes('Bodoni Moda'), false);
    assert.match(offlineSerif, /Bodoni MT|Didot|Georgia/);

    const offlineSys = fonts.cssFontStackFor('Georgia', { offline: true });
    assert.match(offlineSys, /^'Georgia', /);

    const offlineMono = fonts.cssFontStackFor('IBM Plex Mono', { offline: true });
    assert.match(offlineMono, /Consolas|Courier New/);

    assert.equal(fonts.isValidFontFamilyName('Inter; } body { display:none'), false);
    assert.equal(fonts.isValidFontFamilyName('<script>'), false);
    assert.equal(fonts.isValidFontFamilyName('Source Serif 4'), true);
});

test('fonts: pdfStandardFallbackFor elige Helvetica / TimesRoman / Courier con Bold/Italic', () => {
    assert.equal(fonts.pdfStandardFallbackFor('Playfair Display', 700, 'italic'), 'TimesRomanBoldItalic');
    assert.equal(fonts.pdfStandardFallbackFor('EB Garamond', 400, 'normal'), 'TimesRoman');
    assert.equal(fonts.pdfStandardFallbackFor('IBM Plex Mono', 700, 'normal'), 'CourierBold');
    assert.equal(fonts.pdfStandardFallbackFor('Space Grotesk', 400, 'italic'), 'HelveticaOblique');
    assert.equal(fonts.pdfStandardFallbackFor('Inter', 700, 'normal'), 'HelveticaBold');
});

test('fonts + project: sanitizeProject valida fontFamily/fontSource/fontFallback y trendFonts', () => {
    const ok = sanitizeProject({
        paperFormat: 'a4',
        trendFonts: {
            display: { name: 'Bodoni Moda', source: 'google', fallbackKey: 'high_contrast_serif' },
            body: { name: 'Georgia', source: 'system' },
            deck: 'IBM Plex Mono'
        },
        modules: {
            headline: {
                text: 'Prueba',
                style: {
                    fontFamily: 'Fraunces',
                    fontSource: 'google',
                    fontFallback: 'luxury_serif'
                }
            },
            body1: {
                text: 'Inyección',
                style: {
                    fontFamily: 'Evil; color:red',
                    fontSource: 'remote_bad',
                    fontFallback: 'missing'
                }
            }
        }
    }, CTX);
    assert.equal(ok.ok, true);
    assert.equal(ok.state.trendFonts.display.name, 'Bodoni Moda');
    assert.equal(ok.state.trendFonts.body.name, 'Georgia');
    assert.equal(ok.state.trendFonts.deck.name, 'IBM Plex Mono');
    assert.equal(ok.state.modules.headline.style.fontFamily, 'Fraunces');
    assert.equal(ok.state.modules.headline.style.fontSource, 'google');
    assert.equal(ok.state.modules.headline.style.fontFallback, 'luxury_serif');
    assert.equal(ok.state.modules.body1.style, undefined);
});
