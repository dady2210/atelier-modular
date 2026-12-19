'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
    MAX_PROJECT_NAME_LEN,
    makeProjectId,
    formatBytes,
    detectProjectMode,
    defaultProjectTitle,
    projectSummary,
    sanitizeProjectRecord
} = require('../js/lib/storage.js');

test('storage: makeProjectId y formatBytes', () => {
    const id1 = makeProjectId(1700000000000, 0.25);
    const id2 = makeProjectId(1700000000000, 0.75);
    assert.match(id1, /^proj_[a-z0-9]+_[a-z0-9]+$/);
    assert.notEqual(id1, id2);
    assert.equal(formatBytes(512), '512 B');
    assert.equal(formatBytes(2048), '2.0 KB');
    assert.equal(formatBytes(2.5 * 1024 * 1024), '2.50 MB');
});

test('storage: detectProjectMode, defaultProjectTitle y projectSummary', () => {
    const ed = { paperFormat: 'a4', currentTheme: 'architecture', viewMode: 'spread', modules: { headline: { text: 'La forma modular' } } };
    assert.equal(detectProjectMode(ed), 'Editorial');
    assert.equal(defaultProjectTitle(ed), 'La forma modular');
    const sumEd = projectSummary(ed);
    assert.equal(sumEd.mode, 'Editorial');
    assert.equal(sumEd.format, 'A4');
    assert.equal(sumEd.pages, 2);
    assert.ok(sumEd.bytes > 20);

    assert.equal(detectProjectMode({ zine: { cur: 0 } }), 'Fanzine');
    assert.equal(projectSummary({ zine: { cur: 0 } }).pages, 9);
    assert.equal(detectProjectMode({ magazine: { count: 12 } }), 'Revista');
    assert.equal(projectSummary({ magazine: { count: 12 } }).pages, 12);
    assert.equal(detectProjectMode({ social: { count: 5 } }), 'Redes');
    assert.equal(detectProjectMode({ infographic: { spread: true } }), 'Infografía');
    assert.equal(projectSummary({ infographic: { spread: true } }).pages, 2);
});

test('storage: sanitizeProjectRecord valida id, nombre, thumb y payload', () => {
    assert.equal(sanitizeProjectRecord(null), null);
    assert.equal(sanitizeProjectRecord({ id: 'bad id!', payload: {} }), null);
    assert.equal(sanitizeProjectRecord({ id: 'proj_1234', payload: 'no' }), null);

    const longName = 'A'.repeat(120);
    const valid = sanitizeProjectRecord({
        id: 'proj_abc123',
        name: longName,
        createdAt: 1000,
        updatedAt: 2000,
        thumb: 'data:image/jpeg;base64,/9j/4AAQSkZJRg==',
        payload: { paperFormat: 'a3', currentTheme: 'art', modules: { headline: { text: 'Test' } } }
    });
    assert.ok(valid);
    assert.equal(valid.name.length, MAX_PROJECT_NAME_LEN);
    assert.equal(valid.format, 'A3');
    assert.equal(valid.thumb, 'data:image/jpeg;base64,/9j/4AAQSkZJRg==');

    const badThumb = sanitizeProjectRecord({
        id: 'proj_badthumb',
        name: 'Sin thumb',
        thumb: 'javascript:alert(1)',
        payload: { paperFormat: 'a4' }
    });
    assert.equal(badThumb.thumb, null);
});
