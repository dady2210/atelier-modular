const test = require('node:test');
const assert = require('node:assert/strict');
const {
    normalizeFileTitle,
    isCandidatePhotoTitle,
    extractWikiCandidates,
    rankCandidateTitles,
    stripHtmlText,
    cleanPhotoTitle,
    parseCommonsImageInfo,
    distributePhotosToSlots
} = require('../js/lib/photosearch.js');
const { sanitizeProject } = require('../js/lib/project.js');

const ctx = { paperFormats: ['a4'], gridFamilies: ['modular'], themes: ['architecture'], paperTones: ['white'] };

test('isCandidatePhotoTitle filtra fotos reales y descarta iconos, firmas, logos, mapas y svg', () => {
    assert.equal(isCandidatePhotoTitle('File:Lady_Gaga_2025.jpg'), true);
    assert.equal(isCandidatePhotoTitle('Archivo:Concert_Portrait.PNG'), true);
    assert.equal(isCandidatePhotoTitle('File:Stage.webp'), true);
    assert.equal(isCandidatePhotoTitle('File:Commons-logo.svg'), false);
    assert.equal(isCandidatePhotoTitle('File:Lady_Gaga_signature.png'), false);
    assert.equal(isCandidatePhotoTitle('File:Flag_of_Argentina.png'), false);
    assert.equal(isCandidatePhotoTitle('File:Band_Logo.jpg'), false);
    assert.equal(isCandidatePhotoTitle('File:World_map_2020.png'), false);
});

test('extractWikiCandidates y rankCandidateTitles priorizan la imagen principal y palabras clave', () => {
    const wikiJson = {
        query: {
            pages: {
                20: {
                    index: 2,
                    pageimage: 'Tour_Poster.jpg',
                    images: [{ title: 'Archivo:Commons-logo.svg' }, { title: 'Archivo:Other_photo.png' }]
                },
                10: {
                    index: 1,
                    pageimage: 'Lady_Gaga_Portrait.jpg',
                    images: [{ title: 'Archivo:Bieber_tweet.png' }, { title: 'Archivo:Lady_Gaga_Stage.jpg' }]
                }
            }
        }
    };
    const { leads, rest } = extractWikiCandidates(wikiJson);
    assert.equal(leads[0], 'File:Lady Gaga Portrait.jpg');
    const ranked = rankCandidateTitles('Lady Gaga', leads, rest, 10);
    assert.equal(ranked[0], 'File:Lady Gaga Portrait.jpg');
    assert.ok(ranked.indexOf('File:Lady Gaga Stage.jpg') < ranked.indexOf('File:Bieber tweet.png'));
    assert.equal(ranked.includes('File:Commons-logo.svg'), false);
});

test('parseCommonsImageInfo filtra por dimensiones/MIME/proporción y ordena igual que la lista pedida', () => {
    const infoJson = {
        query: {
            pages: {
                1: {
                    title: 'File:Tiny.jpg',
                    imageinfo: [{ mime: 'image/jpeg', width: 200, height: 200, thumburl: 'https://x/t.jpg' }]
                },
                2: {
                    title: 'File:Banner.jpg',
                    imageinfo: [{ mime: 'image/jpeg', width: 2000, height: 200, thumburl: 'https://x/b.jpg' }]
                },
                3: {
                    title: 'File:Second.jpg',
                    imageinfo: [{
                        mime: 'image/jpeg', width: 1200, height: 800,
                        thumburl: 'https://thumb.wikimedia.org/second.jpg',
                        descriptionurl: 'https://commons.wikimedia.org/wiki/File:Second.jpg',
                        extmetadata: {
                            Artist: { value: '<a href="u">Ana Perez</a>' },
                            LicenseShortName: { value: 'CC BY-SA 4.0' }
                        }
                    }]
                },
                4: {
                    title: 'File:First_Hero.png',
                    imageinfo: [{
                        mime: 'image/png', width: 1000, height: 1200,
                        thumburl: 'https://thumb.wikimedia.org/first.png'
                    }]
                }
            }
        }
    };
    const items = parseCommonsImageInfo(infoJson, ['File:First Hero.png', 'File:Second.jpg', 'File:Tiny.jpg', 'File:Banner.jpg']);
    assert.equal(items.length, 2);
    assert.equal(items[0].title, 'First Hero');
    assert.equal(items[1].author, 'Ana Perez');
    assert.equal(items[1].license, 'CC BY-SA 4.0');
    assert.equal(stripHtmlText('<b>Uno</b> &amp; dos'), 'Uno & dos');
    assert.equal(cleanPhotoTitle('Archivo:Mi_foto_final_(2).JPG'), 'Mi foto final');
    assert.equal(normalizeFileTitle('Archivo:A_B.jpg'), 'File:A B.jpg');
});

test('distributePhotosToSlots reparte sin repetir hasta agotar la lista y cicla después', () => {
    const photos = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const targets = [
        { page: 'left', key: 'heroImg' },
        { page: 'left', key: 'secondaryImg' },
        { page: 'right', key: 'heroImg' },
        { page: 'right', key: 'secondaryImg' }
    ];
    const assigned = distributePhotosToSlots(photos, targets);
    assert.deepEqual(assigned.map(a => a.photo.id), [1, 2, 3, 1]);
    assert.deepEqual(distributePhotosToSlots([], targets), []);
});

test('sanitizeProject valida y conserva el campo credit en módulos de imagen', () => {
    const r = sanitizeProject({
        modules: {
            heroImg: {
                url: 'https://thumb.wikimedia.org/gaga.jpg',
                credit: {
                    title: 'Lady Gaga en directo',
                    author: 'Fotógrafo',
                    license: 'CC BY 4.0',
                    source: 'https://commons.wikimedia.org/wiki/File:Lady_Gaga.jpg'
                }
            },
            secondaryImg: {
                url: 'https://thumb.wikimedia.org/x.jpg',
                credit: { title: 'Mal', source: 'javascript:alert(1)' }
            }
        }
    }, ctx);
    assert.equal(r.ok, true);
    assert.equal(r.state.modules.heroImg.credit.title, 'Lady Gaga en directo');
    assert.equal(r.state.modules.secondaryImg.credit, undefined);
});
