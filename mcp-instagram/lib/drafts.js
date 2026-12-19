'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { assertValidJpegBuffer } = require('./hosting.js');

const DRAFT_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,80}$/;

function sanitizeDraftId(id) {
    const val = String(id || '').trim();
    if (!DRAFT_ID_RE.test(val)) {
        throw new Error('ID de borrador inválido.');
    }
    return val;
}

function slugifyTitle(title) {
    const slug = String(title || 'carrusel')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 32);
    return slug || 'carrusel';
}

function timestampStamp(date = new Date()) {
    const pad = (n) => String(n).padStart(2, '0');
    return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function safeFileSegment(name, fallback) {
    const clean = String(name || fallback || 'slide')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40);
    return clean || fallback || 'slide';
}

function saveDraft(outboxDir, { mode = 'carousel', title = 'Carrusel Atelier', caption = '', slides = [] } = {}) {
    if (!Array.isArray(slides) || slides.length === 0) {
        throw new Error('El borrador necesita al menos una placa JPEG.');
    }
    if (slides.length > 10) {
        throw new Error('Instagram admite como máximo 10 placas por borrador.');
    }

    const baseOutbox = path.resolve(outboxDir);
    fs.mkdirSync(baseOutbox, { recursive: true });

    const now = new Date();
    const rand = crypto.randomBytes(2).toString('hex');
    const id = `${timestampStamp(now)}-${slugifyTitle(title)}-${rand}`;
    const draftDir = path.join(baseOutbox, id);
    fs.mkdirSync(draftDir, { recursive: true });

    const manifestSlides = [];
    for (let i = 0; i < slides.length; i++) {
        const s = slides[i];
        const buf = assertValidJpegBuffer(s && s.buffer, `placa ${i + 1}`);
        const num = String(i + 1).padStart(2, '0');
        const seg = safeFileSegment(s.name, `placa-${num}`);
        const file = `${num}-${seg}.jpg`;
        fs.writeFileSync(path.join(draftDir, file), buf);
        manifestSlides.push({
            file,
            name: String(s.name || seg),
            altText: String(s.altText || '').slice(0, 1000),
            bytes: buf.length
        });
    }

    const manifest = {
        id,
        createdAt: now.toISOString(),
        mode: String(mode || (slides.length >= 2 ? 'carousel' : 'single')),
        title: String(title || 'Carrusel Atelier'),
        caption: String(caption || ''),
        slides: manifestSlides
    };
    fs.writeFileSync(path.join(draftDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');

    return Object.assign({}, manifest, { dir: draftDir, slideCount: manifestSlides.length });
}

function listDrafts(outboxDir) {
    const baseOutbox = path.resolve(outboxDir);
    if (!fs.existsSync(baseOutbox)) return [];

    const entries = fs.readdirSync(baseOutbox, { withFileTypes: true });
    const drafts = [];
    for (const ent of entries) {
        if (!ent.isDirectory() || !DRAFT_ID_RE.test(ent.name)) continue;
        const manifestPath = path.join(baseOutbox, ent.name, 'manifest.json');
        if (!fs.existsSync(manifestPath)) continue;
        try {
            const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
            drafts.push({
                id: sanitizeDraftId(ent.name),
                createdAt: manifest.createdAt || '',
                mode: manifest.mode || 'carousel',
                title: manifest.title || ent.name,
                caption: manifest.caption || '',
                captionPreview: String(manifest.caption || '').slice(0, 120),
                slideCount: Array.isArray(manifest.slides) ? manifest.slides.length : 0,
                slides: Array.isArray(manifest.slides) ? manifest.slides : []
            });
        } catch {
            // Ignorar manifiestos corruptos
        }
    }
    drafts.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)) || b.id.localeCompare(a.id));
    return drafts;
}

function loadDraft(outboxDir, draftId = 'latest') {
    const baseOutbox = path.resolve(outboxDir);
    let targetId = String(draftId || 'latest').trim();
    if (targetId === 'latest') {
        const list = listDrafts(baseOutbox);
        if (!list.length) throw new Error('No hay borradores guardados en outbox/.');
        targetId = list[0].id;
    } else {
        targetId = sanitizeDraftId(targetId);
    }

    const draftDir = path.resolve(baseOutbox, targetId);
    if (path.dirname(draftDir) !== baseOutbox) {
        throw new Error('Ruta de borrador no permitida.');
    }
    const manifestPath = path.join(draftDir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
        throw new Error(`No existe el borrador "${targetId}".`);
    }

    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
    if (!Array.isArray(manifest.slides) || !manifest.slides.length) {
        throw new Error(`El borrador "${targetId}" no tiene placas.`);
    }

    const slides = manifest.slides.map((s, idx) => {
        const fileName = String(s.file || '');
        if (!fileName || fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
            throw new Error(`Nombre de archivo inválido en el manifiesto del borrador "${targetId}".`);
        }
        const fullPath = path.resolve(draftDir, fileName);
        if (path.dirname(fullPath) !== draftDir || !fs.existsSync(fullPath)) {
            throw new Error(`Falta la imagen "${fileName}" en el borrador "${targetId}".`);
        }
        const buffer = assertValidJpegBuffer(fs.readFileSync(fullPath), `placa ${idx + 1} (${fileName})`);
        return {
            name: s.name || fileName,
            file: fileName,
            altText: String(s.altText || ''),
            buffer
        };
    });

    return {
        id: targetId,
        createdAt: manifest.createdAt || '',
        mode: manifest.mode || (slides.length >= 2 ? 'carousel' : 'single'),
        title: manifest.title || targetId,
        caption: String(manifest.caption || ''),
        dir: draftDir,
        slides
    };
}

module.exports = {
    sanitizeDraftId,
    saveDraft,
    listDrafts,
    loadDraft
};
