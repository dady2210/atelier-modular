'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    normalizeRichRuns,
    applyInlineFormatToRuns,
    rebaseRichRuns,
    renderRichTextHtml
} = require('../js/lib/richtext.js');
const { sanitizeProject } = require('../js/lib/project.js');

const CTX = { paperFormats: ['a4'], gridFamilies: ['modular'], themes: ['architecture'], paperTones: ['white'] };

test('richtext: normalizeRichRuns recorta, resuelve solapamientos y fusiona adyacentes', () => {
    const out = normalizeRichRuns([
        { start: -5, end: 4, b: true },
        { start: 4, end: 8, b: true },
        { start: 6, end: 10, i: true, fg: '#F00' },
        { start: 10, end: 10, u: true },
        { start: 12, end: 99, strike: true, fg: 'not-a-color' }
    ], 15);
    assert.deepEqual(out, [
        { start: 0, end: 6, b: true },
        { start: 6, end: 8, b: true, i: true, fg: '#ff0000' },
        { start: 8, end: 10, i: true, fg: '#ff0000' },
        { start: 12, end: 15, strike: true }
    ]);
});

test('richtext: applyInlineFormatToRuns soporta toggle, color y clear', () => {
    const len = 10;
    let runs = applyInlineFormatToRuns([], len, 2, 6, { b: 'toggle' });
    assert.deepEqual(runs, [{ start: 2, end: 6, b: true }]);

    // Expandir con negrita + color: si no todo [2,8) es bold, activa todo
    runs = applyInlineFormatToRuns(runs, len, 2, 8, { b: 'toggle', fg: '#e11d48' });
    assert.deepEqual(runs, [{ start: 2, end: 8, b: true, fg: '#e11d48' }]);

    // Todo [2,6) es bold → toggle quita solo b
    runs = applyInlineFormatToRuns(runs, len, 2, 6, { b: 'toggle' });
    assert.deepEqual(runs, [
        { start: 2, end: 6, fg: '#e11d48' },
        { start: 6, end: 8, b: true, fg: '#e11d48' }
    ]);

    // Clear en [2,8)
    runs = applyInlineFormatToRuns(runs, len, 2, 8, { clear: true });
    assert.deepEqual(runs, []);
});

test('richtext: rebaseRichRuns desplaza offsets al editar fuera del tramo', () => {
    const oldT = 'Hola mundo editorial';
    const runs = [{ start: 5, end: 10, b: true }]; // "mundo"
    const newT = 'Super Hola mundo editorial';
    const rebased = rebaseRichRuns(oldT, newT, runs);
    assert.equal(newT.slice(rebased[0].start, rebased[0].end), 'mundo');
    assert.equal(rebased[0].b, true);
});

test('richtext: renderRichTextHtml escapa HTML y preserva NBSP/SHY y dropCap', () => {
    const html = renderRichTextHtml('La <b>casa</b> tipográfica', [{ start: 3, end: 14, b: true, fg: '#e11d48' }], {
        isHeading: false,
        balance: true,
        hyphens: true,
        dropCap: true
    });
    assert.match(html, /^<span class="ed-dropcap-char">L<\/span>/);
    assert.equal(html.includes('<b>casa</b>'), false, 'no debe inyectar HTML crudo');
    assert.match(html, /&lt;b&gt;casa&lt;\/b&gt;/);
    assert.match(html, /class="ed-rt" data-rt-b="1" data-rt-fg="1" style="color:#e11d48;--rt-fg:#e11d48"/);
});

test('richtext + project: sanitizeProject valida mod.rich y descarta campos no permitidos', () => {
    const res = sanitizeProject({
        modules: {
            body1: {
                text: 'Texto de prueba',
                rich: {
                    text: [{ start: 0, end: 5, b: true, fg: '#e11d48' }, { start: 10, end: 50, i: true }],
                    url: [{ start: 0, end: 2, b: true }]
                }
            }
        }
    }, CTX);
    assert.equal(res.ok, true);
    assert.deepEqual(res.state.modules.body1.rich.text, [
        { start: 0, end: 5, b: true, fg: '#e11d48' },
        { start: 10, end: 15, i: true }
    ]);
    assert.equal(res.state.modules.body1.rich.url, undefined);
    assert.ok(res.warnings.some(w => /body1\.rich\.url/.test(w)));
});

test('richtext: renderRichTextHtml soporta dropCapStyle 2line, box y leadin con rich runs', () => {
    const html2 = renderRichTextHtml('La casa editorial', [{ start: 0, end: 2, fg: '#e11d48' }], {
        dropCap: true, dropCapStyle: '2line', balance: false, hyphens: false
    });
    assert.match(html2, /^<span class="ed-dropcap-char ed-dc-2line"><span class="ed-rt" data-rt-fg="1" style="color:#e11d48;--rt-fg:#e11d48">L<\/span><\/span>/);

    const htmlBox = renderRichTextHtml('Texto de prueba', [], {
        dropCap: true, dropCapStyle: 'box', balance: false, hyphens: false
    });
    assert.equal(htmlBox, '<span class="ed-dropcap-char ed-dc-box">T</span>exto de prueba');

    const htmlLead = renderRichTextHtml('La casa azul verde', [{ start: 3, end: 7, b: true }], {
        dropCap: true, dropCapStyle: 'leadin', balance: false, hyphens: false
    });
    assert.equal(htmlLead, '<span class="ed-leadin-words">La <span class="ed-rt" data-rt-b="1">casa</span> azul</span> verde');

    const htmlLeadCross = renderRichTextHtml('La casa azul verde', [{ start: 8, end: 18, fg: '#e11d48' }], {
        dropCap: true, dropCapStyle: 'leadin', balance: false, hyphens: false
    });
    assert.equal(
        htmlLeadCross,
        '<span class="ed-leadin-words">La casa <span class="ed-rt" data-rt-fg="1" style="color:#e11d48;--rt-fg:#e11d48">azul</span></span><span class="ed-rt" data-rt-fg="1" style="color:#e11d48;--rt-fg:#e11d48"> verde</span>'
    );
});
