'use strict';

const http = require('node:http');
const { getConfig, summarizeConfig } = require('./env.js');
const { decodeDataUrlToJpegBuffer } = require('./hosting.js');
const { verifyInstagramAccount, publishToInstagram } = require('./instagram.js');
const { saveDraft, listDrafts } = require('./drafts.js');

const DEFAULT_MAX_BODY_BYTES = 65 * 1024 * 1024;
const LOOPBACK_ORIGIN_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/i;

function isAllowedOrigin(origin) {
    if (!origin) return true;
    const o = String(origin).trim();
    if (o === 'null') return true; // Páginas locales abiertas desde file://
    return LOOPBACK_ORIGIN_RE.test(o);
}

function setCorsHeaders(req, res) {
    const origin = req.headers.origin;
    if (origin && isAllowedOrigin(origin)) {
        res.setHeader('Access-Control-Allow-Origin', origin);
    } else if (!origin) {
        res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    res.setHeader('Vary', 'Origin');
}

function sendJson(res, status, payload) {
    const body = JSON.stringify(payload);
    res.statusCode = status;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Length', Buffer.byteLength(body));
    res.end(body);
}

function readJsonBody(req, maxBytes = DEFAULT_MAX_BODY_BYTES) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        let total = 0;
        let finished = false;
        req.on('data', (chunk) => {
            if (finished) return;
            total += chunk.length;
            if (total > maxBytes) {
                finished = true;
                const err = new Error('El payload supera el tamaño máximo permitido (65 MB).');
                err.statusCode = 413;
                reject(err);
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => {
            if (finished) return;
            finished = true;
            const raw = Buffer.concat(chunks).toString('utf8').trim();
            if (!raw) {
                resolve({});
                return;
            }
            try {
                resolve(JSON.parse(raw));
            } catch {
                const err = new Error('El cuerpo de la petición no es un JSON válido.');
                err.statusCode = 400;
                reject(err);
            }
        });
        req.on('error', (err) => {
            if (finished) return;
            finished = true;
            reject(err);
        });
    });
}

function normalizeIncomingSlides(rawSlides, { requireBuffer = false } = {}) {
    if (!Array.isArray(rawSlides) || rawSlides.length === 0) {
        const err = new Error('Debes incluir al menos una placa en "slides".');
        err.statusCode = 400;
        throw err;
    }
    return rawSlides.map((s, idx) => {
        if (!s || typeof s !== 'object') {
            const err = new Error(`La placa ${idx + 1} no es válida.`);
            err.statusCode = 400;
            throw err;
        }
        const name = String(s.name || `placa-${String(idx + 1).padStart(2, '0')}.jpg`);
        const altText = String(s.altText || s.alt_text || '').trim();
        if (s.dataUrl) {
            try {
                return {
                    name,
                    altText,
                    buffer: decodeDataUrlToJpegBuffer(s.dataUrl, `placa ${idx + 1}`)
                };
            } catch (cause) {
                const err = new Error(cause.message);
                err.statusCode = 400;
                throw err;
            }
        }
        if (!requireBuffer && typeof s.url === 'string' && s.url.trim()) {
            return {
                name,
                altText,
                url: s.url.trim()
            };
        }
        const err = new Error(requireBuffer
            ? `La placa ${idx + 1} debe incluir dataUrl JPEG para guardarla como borrador.`
            : `La placa ${idx + 1} debe incluir dataUrl JPEG o url HTTPS.`);
        err.statusCode = 400;
        throw err;
    });
}

function createBridgeServer({
    getConfigFn = getConfig,
    fetchImpl = fetch,
    sleepImpl,
    pollIntervalMs = 1500,
    outboxDir
} = {}) {
    const server = http.createServer(async (req, res) => {
        const origin = req.headers.origin;
        if (origin && !isAllowedOrigin(origin)) {
            sendJson(res, 403, { ok: false, error: 'Origen no permitido por el puente local de Atelier Modular.' });
            return;
        }

        setCorsHeaders(req, res);

        if (req.method === 'OPTIONS') {
            res.statusCode = 204;
            res.end();
            return;
        }

        let pathname = '/';
        try {
            const u = new URL(req.url || '/', 'http://127.0.0.1');
            pathname = u.pathname;
        } catch {
            sendJson(res, 400, { ok: false, error: 'URL de petición inválida.' });
            return;
        }

        const cfg = getConfigFn();
        const resolvedOutbox = outboxDir || cfg.outboxDir;

        try {
            if (req.method === 'GET' && pathname === '/health') {
                sendJson(res, 200, {
                    ok: true,
                    service: 'atelier-instagram-bridge',
                    version: '1.0.0',
                    config: summarizeConfig(cfg)
                });
                return;
            }

            if (req.method === 'GET' && pathname === '/account') {
                const summary = summarizeConfig(cfg);
                if (!cfg.igAccessToken) {
                    sendJson(res, 200, {
                        ok: false,
                        configured: false,
                        error: 'Falta IG_ACCESS_TOKEN en mcp-instagram/.env.',
                        config: summary
                    });
                    return;
                }
                const info = await verifyInstagramAccount(cfg, { fetchImpl });
                sendJson(res, 200, Object.assign({}, info, { config: summary }));
                return;
            }

            if (req.method === 'GET' && pathname === '/drafts') {
                const drafts = listDrafts(resolvedOutbox);
                sendJson(res, 200, { ok: true, drafts });
                return;
            }

            if (req.method === 'POST' && pathname === '/drafts') {
                const body = await readJsonBody(req);
                const slides = normalizeIncomingSlides(body.slides, { requireBuffer: true });
                const draft = saveDraft(resolvedOutbox, {
                    mode: body.mode || (slides.length >= 2 ? 'carousel' : 'single'),
                    title: body.title || 'Carrusel Atelier',
                    caption: body.caption || '',
                    slides
                });
                sendJson(res, 201, { ok: true, draft });
                return;
            }

            if (req.method === 'POST' && pathname === '/publish') {
                const body = await readJsonBody(req);
                const slides = normalizeIncomingSlides(body.slides, { requireBuffer: false });
                let savedDraft = null;
                if (body.saveDraft === true && slides.every(s => Buffer.isBuffer(s.buffer))) {
                    savedDraft = saveDraft(resolvedOutbox, {
                        mode: body.mode || (slides.length >= 2 ? 'carousel' : 'single'),
                        title: body.title || 'Carrusel Atelier',
                        caption: body.caption || '',
                        slides
                    });
                }

                const result = await publishToInstagram({
                    slides,
                    caption: body.caption || '',
                    mode: body.mode,
                    dryRun: Boolean(body.dryRun),
                    keepTempImages: Boolean(body.keepTempImages),
                    cfg,
                    fetchImpl,
                    sleepImpl,
                    pollIntervalMs
                });
                sendJson(res, 200, Object.assign({}, result, savedDraft ? { draft: { id: savedDraft.id, slideCount: savedDraft.slideCount } } : {}));
                return;
            }

            sendJson(res, 404, { ok: false, error: `Ruta no encontrada: ${req.method} ${pathname}` });
        } catch (err) {
            const status = err && Number.isInteger(err.statusCode)
                ? err.statusCode
                : (/no tiene|supera|requiere|acepta|admite|invalida|inválida|inválido|Falta |no incluye|no es un buffer/i.test(String(err && err.message)) ? 400 : 502);
            sendJson(res, status, {
                ok: false,
                error: (err && err.message) || 'Error interno del puente local.'
            });
        }
    });

    return server;
}

module.exports = {
    DEFAULT_MAX_BODY_BYTES,
    isAllowedOrigin,
    createBridgeServer
};
